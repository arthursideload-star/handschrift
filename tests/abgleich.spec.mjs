// Abgleich zwischen zwei Geräten, Kontowechsel, Abmelden, Löschen. Lauf: node tests/abgleich.spec.mjs [Teil des Namens]
// (Playwright + Chromium, kein Netz.) Zwei Geräte = zwei Browser-Profile mit EINER Datenbank (tests/fake-supabase.js, runDb).
import { spawn } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { runDb } from './fake-supabase.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 4401);
const BASE = `http://localhost:${PORT}/`;
const SHOTS = join(here, 'screenshots');
const CDN = /\/js\/vendor\/supabase\.js/;
const fakeSrc = await readFile(join(here, 'fake-supabase.js'), 'utf8');
const USERS = Object.fromEntries(['mia', 'tom'].map((n) => [`${n}@example.com`, { password: 'geheim123' }]));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
let browser;
let open = [];

/** Ein Gerät. db: gemeinsame Tabelle { user_id: Zeile } · login: gleich angemeldet · v87: nichts Neues auf dem Gerät */
async function device(db, { login = 'mia', local = {}, fake = {}, idb = null, viewport, lang, init } = {}) {
  const context = await browser.newContext({ viewport: viewport || { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  open.push(context);
  await context.exposeFunction('__fakeDb', (req) => runDb(db, req));
  const email = login && `${login}@example.com`;
  await context.addInitScript(({ email, local, fake, users, lang }) => {
    window.__FAKE = { users, ...fake };
    if (localStorage.getItem('__bereit')) return;
    localStorage.setItem('__bereit', '1');
    const set = {
      'handschrift.tourDone': '1',
      ...(lang ? { 'handschrift.lang': lang } : {}),
      ...(email ? { 'handschrift.auth': JSON.stringify({ access_token: 'fake', user: { id: `u-${email}`, email, identities: [{ provider: 'email' }] } }), 'handschrift.lastUser': JSON.stringify({ id: `u-${email}`, email }) } : {}),
      ...local,
    };
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
  }, { email, local, fake, users: USERS, lang });
  await context.route(CDN, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fakeSrc }));
  await context.route(/\/auth\/v1\/settings/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"external":{"google":true}}' }));
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const d = { context, page, errors: [], chat: [] };
  page.on('pageerror', (e) => d.errors.push(e.message));
  // Chat-Kopie auf dem Server: { code } oder null
  d.server = { code: null, status: 200 };
  await context.route(/\/api\/chat$/, (r) => {
    const m = r.request().method();
    d.chat.push(m);
    if (d.server.status !== 200) return r.fulfill({ status: d.server.status, contentType: 'application/json', body: '{"error":"unavailable"}' });
    if (m === 'PUT') d.server.code = 'c1';
    if (m === 'DELETE') d.server.code = null;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: d.server.code }) });
  });
  if (idb) {
    // Daten eines Geräts von früher, bevor die App das erste Mal startet
    await page.route(`${BASE}leer`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(`${BASE}leer`);
    await page.evaluate((idb) => new Promise((ok, no) => {
      const o = indexedDB.open('handschrift', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('kv');
      o.onsuccess = () => {
        const tx = o.result.transaction('kv', 'readwrite');
        for (const [k, v] of Object.entries(idb)) tx.objectStore('kv').put(v, k);
        tx.oncomplete = () => (o.result.close(), ok());
        tx.onerror = () => no(tx.error);
      };
    }), idb);
  }
  await page.goto(BASE);
  if (login && !init) await ready(page);
  return d;
}
const ready = (page) => page.waitForFunction(() => document.body.dataset.auth === 'unlocked' && document.getElementById('app-version').textContent !== '', null, { timeout: 15000 });

const v = (n) => ({ s: [[n, 0, 0.5, n, 1, 0.5]] });
const font = (print, cursive) => {
  const part = (o) => Object.fromEntries(Object.entries(o).map(([ch, list]) => [ch, list.map(v)]));
  return { version: 1, glyphs: part(print), ...(cursive ? { cursive: { glyphs: part(cursive) } } : {}) };
};
const nums = (g) => Object.fromEntries(Object.entries(g || {}).map(([ch, list]) => [ch, list.map((x) => x.s[0][0]).sort()]).sort());
/** Schrift → 'a1 a2 b3 | x4' (Druck | Schreib) */
const show = (f) => [f?.glyphs, f?.cursive?.glyphs].map((g) => Object.entries(nums(g)).flatMap(([ch, l]) => l.map((n) => ch + n)).join(' ')).join(' | ').replace(/ \| $/, '');

const change = (page, fn, arg) => page.evaluate(async ([src, arg]) => {
  const detail = { change: (f) => (new Function('f', 'arg', `return (${src})(f, arg)`)(f, arg), f) };
  window.dispatchEvent(new CustomEvent('font-changed', { detail }));
  await detail.done;
}, [fn.toString(), arg]);
/** Eine Variante „zeichnen“: ch, Nummer (Wiedererkennung), cursive */
const draw = (d, ch, n, cursive = false) => change(d.page || d, (f, a) => {
  const g = a.cursive ? (f.cursive ||= { glyphs: {} }).glyphs : f.glyphs;
  (g[a.ch] ||= []).push({ s: [[a.n, 0, 0.5, a.n, 1, 0.5]] });
}, { ch, n, cursive });
const erase = (d, ch, n) => change(d.page || d, (f, a) => {
  f.glyphs[a.ch] = f.glyphs[a.ch].filter((x) => x.s[0][0] !== a.n);
  if (!f.glyphs[a.ch].length) delete f.glyphs[a.ch];
}, { ch, n });

const stored = (d, key = 'font') => (d.page || d).evaluate(async (key) => (await import('/js/store.js')).get(key), key);
const online = (d, mode = '') => (d.page || d).evaluate((mode) => {
  window.__FAKE.db = mode;
  if (!mode) window.dispatchEvent(new Event('online'));
}, mode);
const sync = (d) => (d.page || d).evaluate(async () => (await import('/js/cloud.js')).syncNow());
const calls = (d, name) => (d.page || d).evaluate((name) => window.__sbCalls.filter((c) => c[0] === name), name);
async function until(what, fn, ms = 9000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    last = await fn();
    if (last === true) return;
    if (Date.now() > end) throw new Error(`${what} – zuletzt: ${JSON.stringify(last)}`);
    await new Promise((r) => setTimeout(r, 60));
  }
}
const shows = (get, want) => until(`soll „${want}“ zeigen`, async () => {
  const s = show(await get());
  return s === want || s;
});
const row = (db, who = 'mia') => db[`u-${who}@example.com`];
const cloudShows = (db, want, who) => shows(() => row(db, who)?.font, want);
const appShows = (d, want) => shows(() => (d.page || d).evaluate(async () => {
  let f;
  window.dispatchEvent(new CustomEvent('font-changed', { detail: { change: (x) => ((f = JSON.parse(JSON.stringify(x))), x) } }));
  return f;
}), want);
const mark = (d) => (d.page || d).evaluate(() => (window.__gleicheSeite = true));
const notReloaded = async (d) => assert.equal(await (d.page || d).evaluate(() => window.__gleicheSeite), true, 'die Seite wurde neu geladen');
const dialog = (d, id) => (d.page || d).locator(`#${id}`);
const press = (d, id, name) => dialog(d, id).getByRole('button', { name, exact: true }).click();
async function login(d, who) {
  const { page } = d;
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await page.getByLabel('E-Mail').fill(`${who}@example.com`);
  await page.getByLabel('Passwort', { exact: true }).fill('geheim123');
  await page.locator('.gate-submit').click();
}
async function signOut(d, how = 'Abmelden') {
  await d.page.locator('#account-btn').click();
  await d.page.locator('#account-dialog [data-act="signout"]').click();
  await dialog(d, 'signout-dialog').waitFor({ timeout: 8000 });
  await press(d, 'signout-dialog', how);
}
const shot = async (d, name) => {
  await d.page.waitForTimeout(250);
  await d.page.screenshot({ path: join(SHOTS, `abgleich-${name}.png`) });
};

// ------------------------------------------------------------------ zwei Geräte
test('Beide Geräte zeichnen: nichts geht verloren, kein Dialog, kein Neuladen, Schreibschrift dabei', async () => {
  const db = { 'u-mia@example.com': { user_id: 'u-mia@example.com', font: font({ a: [1] }), settings: null, template: null, updated_at: 't0' } };
  const a = await device(db);
  const b = await device(db);
  await appShows(a, 'a1');
  await appShows(b, 'a1');
  await mark(a);
  await mark(b);
  await online(a, 'offline');
  await online(b, 'offline');
  await draw(a, 'b', 2);
  await draw(a, 'x', 3, true);
  await draw(b, 'a', 4);
  await draw(b, 'x', 5, true);
  await online(a);
  await cloudShows(db, 'a1 b2 | x3');
  await online(b); // bis v87 überschrieb genau das hier Gerät A
  await cloudShows(db, 'a1 a4 b2 | x3 x5');
  await appShows(b, 'a1 a4 b2 | x3 x5');
  await sync(a);
  await appShows(a, 'a1 a4 b2 | x3 x5');
  for (const d of [a, b]) {
    await notReloaded(d);
    assert.equal(await d.page.locator('dialog[open]').count(), 0);
    assert.deepEqual(d.errors, []);
  }
});

test('Veralteter Tab zeichnet weiter, ohne vorher zu holen: das andere Gerät behält alles', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  const b = await device(db);
  await appShows(b, 'a1');
  await draw(b, 'b', 2);
  await cloudShows(db, 'a1 b2');
  await draw(a, 'c', 3); // A weiß nichts von b2 und lädt nach 1,5 s hoch
  await cloudShows(db, 'a1 b2 c3');
  await appShows(a, 'a1 b2 c3');
});

test('Löschen kommt auf dem anderen Gerät an, gleichzeitig Neues bleibt', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await draw(a, 'a', 2);
  await draw(a, 'b', 3);
  await cloudShows(db, 'a1 a2 b3');
  const b = await device(db);
  await appShows(b, 'a1 a2 b3');
  await erase(a, 'a', 1);
  await cloudShows(db, 'a2 b3');
  await draw(b, 'c', 4);
  await cloudShows(db, 'a2 b3 c4');
  await appShows(b, 'a2 b3 c4');
  await sync(a);
  await appShows(a, 'a2 b3 c4');
});

test('Zum ersten Mal auf zwei Geräten gleichzeitig (noch keine Zeile): beide Schriften kommen an', async () => {
  const db = {};
  const a = await device(db, { idb: { font: font({ a: [1] }) } });
  const b = await device(db, { idb: { font: font({ b: [2] }, { b: [3] }) } });
  await Promise.all([sync(a), sync(b)]);
  await sync(a);
  await cloudShows(db, 'a1 b2 | b3');
  await appShows(a, 'a1 b2 | b3');
  await appShows(b, 'a1 b2 | b3');
});

test('Zwei Uploads im selben Moment: der langsamere mischt neu, statt zu überschreiben', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  // Kurz bevor A schreibt, schreibt ein anderes Gerät
  let once = true;
  const d = await device(db);
  await appShows(d, 'a1');
  await d.page.exposeFunction('__dazwischen', () => {
    if (!once) return;
    once = false;
    const r = structuredClone(row(db).font);
    r.glyphs.z = [v(9)];
    runDb(db, { op: 'update', filter: { user_id: 'u-mia@example.com' }, payload: { font: r } });
  });
  await d.page.evaluate(() => {
    const real = window.__fakeDb;
    window.__fakeDb = async (req) => {
      if (req.op === 'update') await window.__dazwischen();
      return real(req);
    };
  });
  await draw(d, 'b', 2);
  await cloudShows(db, 'a1 b2 z9');
  await appShows(d, 'a1 b2 z9');
});

test('Antwort auf den Upload geht verloren: danach stimmt alles, nichts doppelt', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  await online(a, 'lost');
  await draw(a, 'b', 2);
  await cloudShows(db, 'a1 b2');
  await draw(a, 'c', 3);
  await online(a);
  await cloudShows(db, 'a1 b2 c3');
  await appShows(a, 'a1 b2 c3');
  assert.equal(await sync(a), true, 'alles gesichert');
});

test('Einstellungen: A ändert die Farbe, B die Größe, beides bleibt', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await a.page.evaluate(() => document.querySelector('[data-script] button[data-v="cursive"]').click());
  await until('Einstellungen in der Cloud', () => row(db)?.settings?.script === 'cursive');
  const b = await device(db);
  await until('B hat sie', async () => (await stored(b, 'settings'))?.script === 'cursive');
  await online(a, 'offline');
  await online(b, 'offline');
  const slide = (d, id, value) => d.page.evaluate(([id, value]) => {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [id, value]);
  await slide(a, 'set-size', 130);
  await slide(b, 'set-mess', 77);
  await a.page.waitForTimeout(500);
  await online(a);
  await until('A oben', () => row(db).settings.size === 130);
  await online(b);
  await until('beides oben', () => (row(db).settings.size === 130 && row(db).settings.messiness === 77) || row(db).settings);
  await until('B zeigt die Größe', async () => ((x) => x === '130' || [x])(await b.page.locator('#set-size').inputValue()));
});

test('Gerät von vor dem Update (v87, ohne gemerkten Stand) mit anderer Cloud: Vereinigung, kein „Zwei Versionen“', async () => {
  const id = 'u-mia@example.com';
  const db = { [id]: { user_id: id, font: font({ a: [1] }, { x: [7] }), settings: { size: 120 }, template: null, updated_at: 't5' } };
  const a = await device(db, { idb: { font: font({ a: [1, 2] }), cloudMeta: { userId: id, lastSyncedAt: 't3', dirty: { font: 4 }, seq: 4 } } });
  await cloudShows(db, 'a1 a2 | x7');
  await appShows(a, 'a1 a2 | x7');
  assert.equal(await a.page.locator('dialog[open]').count(), 0);
  assert.equal((await stored(a, 'settings')).size, 120);
});

test('Konto woanders geleert: fragt einmal, Escape hängt nicht, „Auch hier löschen“ und „Behalten“', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  delete db['u-mia@example.com'];
  sync(a).catch(() => {});
  await dialog(a, 'gone-dialog').waitFor();
  await shot(a, 'konto-geleert');
  await a.page.keyboard.press('Escape');
  await dialog(a, 'gone-dialog').waitFor({ state: 'detached' });
  await appShows(a, 'a1');
  assert.equal(row(db), undefined, 'ohne Antwort wird nichts hochgeladen');
  await a.page.reload();
  await dialog(a, 'gone-dialog').waitFor();
  await press(a, 'gone-dialog', 'Behalten und wieder hochladen');
  await cloudShows(db, 'a1');
  delete db['u-mia@example.com'];
  sync(a).catch(() => {});
  await dialog(a, 'gone-dialog').waitFor();
  await press(a, 'gone-dialog', 'Auch hier löschen');
  await appShows(a, '');
});

// ------------------------------------------------------------------ Kontowechsel
test('Anderes Konto auf demselben Gerät: sieht und lädt nichts vom Vorgänger, der bekommt alles zurück', async () => {
  const db = {};
  const d = await device(db, { local: { 'handschrift.text': 'Mias Tagebuch', 'handschrift.mindmap': 'Mias Mindmap', 'handschrift.ws.text': 'Mias Lösungen' } });
  await draw(d, 'a', 1);
  await cloudShows(db, 'a1');
  await online(d, 'offline');
  await draw(d, 'b', 2); // noch nicht gesichert
  await signOut(d);
  await d.page.locator('#gate-tab-login').waitFor();
  assert.equal(await d.page.locator('[data-local]').isVisible(), false, 'kein Hinweis auf fremde Buchstaben');
  await online(d);
  await login(d, 'tom');
  await ready(d.page);
  await appShows(d, '');
  const texts = () => d.page.evaluate(() => JSON.stringify(localStorage) + [...document.querySelectorAll('textarea')].map((x) => x.value).join());
  assert.doesNotMatch(await texts(), /Mias/);
  await draw(d, 'c', 3);
  await cloudShows(db, 'c3', 'tom');
  assert.equal(show(row(db).font), 'a1', 'Mias Zeile unverändert');
  await d.page.evaluate(() => (localStorage.setItem('handschrift.text', 'Toms Text')));
  await signOut(d);
  await d.page.locator('#gate-tab-login').waitFor();
  await login(d, 'mia');
  await until('Mia sieht wieder ihre Schrift', async () => (await d.page.evaluate(() => document.body?.dataset.auth).catch(() => '')) === 'unlocked');
  await cloudShows(db, 'a1 b2');
  await appShows(d, 'a1 b2');
  assert.match(await texts(), /Mias Tagebuch.*Mias Mindmap|Mias Mindmap.*Mias Tagebuch/s);
  assert.match(await texts(), /Mias Lösungen/);
  assert.doesNotMatch(await texts(), /Toms Text/);
  assert.equal(show(row(db, 'tom').font), 'c3');
});

test('Ohne Konto gezeichnete Buchstaben gehen ohne Frage ins neue Konto', async () => {
  const db = {};
  const d = await device(db, { login: null, idb: { font: font({ a: [1] }, { b: [2] }) } });
  await d.page.locator('[data-act="lp-login"]').click();
  await d.page.locator('[data-local]').filter({ hasText: '2 Zeichen' }).waitFor();
  await login(d, 'mia');
  await ready(d.page);
  await cloudShows(db, 'a1 | b2');
  assert.equal(await d.page.locator('dialog[open]').count(), 0);
});

const old = { font: font({ a: [1] }), cloudMeta: { userId: null, lastSyncedAt: null, dirty: {}, seq: 9 } }; // v87, abgemeldet
test('Vor dem Update abgemeldet, Besitzer unbekannt: einmal fragen. „Nein“ legt weg, „Ja“ übernimmt', async () => {
  const db = {};
  const d = await device(db, { login: null, idb: old, local: { 'handschrift.text': 'Text von früher' } });
  await d.page.locator('[data-act="lp-login"]').click();
  await login(d, 'tom');
  await dialog(d, 'owner-dialog').waitFor();
  await shot(d, 'besitzer-frage');
  await press(d, 'owner-dialog', 'Nein, nicht von mir');
  await ready(d.page);
  await sync(d);
  assert.equal(show(row(db, 'tom')?.font), '');
  await appShows(d, '');
  assert.notEqual(await d.page.evaluate(() => localStorage.getItem('handschrift.text')), 'Text von früher');
  // Tom wird nicht nochmal gefragt, Mia schon
  await signOut(d);
  await login(d, 'tom');
  await ready(d.page);
  assert.equal(await d.page.locator('dialog[open]').count(), 0);
  await signOut(d);
  await login(d, 'mia');
  await dialog(d, 'owner-dialog').waitFor();
  await press(d, 'owner-dialog', 'Ja, das ist von mir');
  await cloudShows(db, 'a1');
  await until('wieder da', async () => (await d.page.evaluate(() => localStorage.getItem('handschrift.text'))) === 'Text von früher');
});

test('Frage nach dem Besitzer mit Escape geschlossen: nichts hochgeladen, nichts verloren, beim nächsten Start wieder', async () => {
  const db = {};
  const d = await device(db, { login: null, idb: old });
  await d.page.locator('[data-act="lp-login"]').click();
  await login(d, 'mia');
  await dialog(d, 'owner-dialog').waitFor();
  await d.page.keyboard.press('Escape');
  await ready(d.page);
  await sync(d);
  assert.equal(show(row(db)?.font), '');
  await d.page.reload();
  await dialog(d, 'owner-dialog').waitFor();
  await press(d, 'owner-dialog', 'Ja, das ist von mir');
  await cloudShows(db, 'a1');
});

test('Vor dem Update abgemeldet: Der Gruß-Merker eines Kontos beweist nichts, es wird gefragt', async () => {
  const db = {};
  const d = await device(db, { login: null, idb: old, local: { 'handschrift.hallo': 'u-mia@example.com' } });
  await d.page.locator('[data-act="lp-login"]').click();
  await login(d, 'mia');
  await press(d, 'owner-dialog', 'Ja, das ist von mir');
  await cloudShows(db, 'a1');
});

// ------------------------------------------------------------------ Funde vor der Veröffentlichung von v88
test('Offener Tab von v87 speichert seine Schrift ohne das Neue: Das Neue bleibt überall', async () => {
  const db = {};
  const d = await device(db);
  await draw(d, 'a', 1);
  await draw(d, 'ä', 2);
  await sync(d);
  await cloudShows(db, 'a1 ä2');
  // So schreibt v87: die ganze Schrift, ohne Kennung, ohne die anderen Tabs zu benachrichtigen
  await d.page.evaluate(async (f) => (await import('/js/store.js')).set('font', f, { quiet: true }), font({ a: [1], ö: [3] }));
  await d.page.reload();
  await ready(d.page);
  await cloudShows(db, 'a1 ä2 ö3');
  assert.equal(show(await stored(d)), 'a1 ä2 ö3');
  // Danach gelten Löschungen wieder
  await erase(d, 'ö', 3);
  await sync(d);
  await cloudShows(db, 'a1 ä2');
});

test('Einstellung offline geändert, bevor je abgeglichen wurde: Sie gilt, der Rest kommt aus der Cloud', async () => {
  const db = { 'u-mia@example.com': { user_id: 'u-mia@example.com', font: font({ a: [1] }), settings: { size: 1.3, penWidth: 0.6, penWidthV: 2 }, template: null, updated_at: '2026-12-20T10:00:00.000Z' } };
  const d = await device(db, { fake: { db: 'offline' } });
  await d.page.evaluate(() => {
    const el = document.getElementById('set-size');
    el.value = Math.min(Number(el.max), Number(el.value) + 2 * Number(el.step || 1));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await until('gespeichert', async () => (await stored(d, 'settings')) != null);
  const mine = await stored(d, 'settings');
  await online(d);
  await sync(d);
  const now = await stored(d, 'settings');
  assert.equal(now.size, mine.size);
  assert.notEqual(now.size, 1.3);
  assert.equal(now.penWidth, 0.6);
});

test('Gerätespeicher antwortet nie: nach einer Weile „Neu laden“ statt ewigem Ladekreis', async () => {
  const d = await device({}, { init: () => { IDBFactory.prototype.open = () => ({}); } });
  await d.page.getByText('Das Laden hat nicht geklappt').waitFor({ timeout: 25_000 });
  assert.equal(await d.page.evaluate(() => document.body.dataset.auth), 'locked');
});

test('Gerätespeicher gesperrt: Die App geht, warnt aber beim Zeichnen, und alles kommt ins Konto', async () => {
  const db = {};
  const d = await device(db, { init: () => { IDBFactory.prototype.open = () => { throw new DOMException('gesperrt', 'SecurityError'); }; } });
  await ready(d.page);
  await draw(d, 'a', 1);
  await d.page.getByText('kein Speichern zu').waitFor();
  await sync(d);
  await cloudShows(db, 'a1');
});

// ------------------------------------------------------------------ Abmelden und Löschen
test('Abmelden sichert vorher; offline wird gewarnt; mit Löschen bleibt nichts auf dem Gerät', async () => {
  const db = {};
  const d = await device(db, { local: { 'handschrift.text': 'Geheimer Text' } });
  await draw(d, 'a', 1);
  await d.page.locator('#account-btn').click();
  await shot(d, 'konto');
  await d.page.locator('#account-dialog [data-act="signout"]').click(); // sofort, vor dem Upload nach 1,5 s
  await dialog(d, 'signout-dialog').getByText('Deine Schrift ist in deinem Konto gesichert.').waitFor();
  assert.equal(show(row(db).font), 'a1');
  await shot(d, 'abmelden');
  await press(d, 'signout-dialog', 'Abbrechen');
  await d.page.locator('#account-dialog [data-act="close"]').click();
  await online(d, 'offline');
  await draw(d, 'b', 2);
  await d.page.locator('#account-btn').click();
  await d.page.locator('#account-dialog [data-act="signout"]').click();
  await dialog(d, 'signout-dialog').getByText('Noch nicht alles von diesem Gerät').waitFor({ timeout: 8000 });
  await shot(d, 'abmelden-offline');
  await press(d, 'signout-dialog', 'Abmelden und Daten von diesem Gerät löschen');
  await dialog(d, 'wipe-dialog').getByText('geht verloren').waitFor();
  await Promise.all([d.page.waitForNavigation(), press(d, 'wipe-dialog', 'Löschen und abmelden')]);
  await d.page.locator('#auth-gate').waitFor();
  const left = await d.page.evaluate(async () => {
    const s = await import('/js/store.js');
    const v = await s.getAll(['font', 'settings', 'gnTemplate', 'cloudMeta', 'cloudBase', 'fontBackup', 'konto:u-mia@example.com']);
    return JSON.stringify(v) + JSON.stringify(localStorage);
  });
  assert.doesNotMatch(left, /glyphs|Geheimer|ownerId|mia@/);
  assert.equal(show(row(db).font), 'a1', 'das Konto bleibt');
});

test('„Alles löschen“: Cloud, Chat-Kopie, offene Striche und das andere Gerät', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  const b = await device(db);
  await appShows(b, 'a1');
  a.server.code = 'c1';
  await a.page.locator('[data-tab="font"]').first().click();
  const box = await a.page.locator('#pad').boundingBox();
  await a.page.mouse.move(box.x + 60, box.y + 60);
  await a.page.mouse.down();
  await a.page.mouse.move(box.x + 90, box.y + 140, { steps: 5 });
  await a.page.mouse.up();
  let asked = '';
  a.page.on('dialog', (x) => ((asked = x.message()), x.accept()));
  await a.page.locator('#font-reset').click();
  await cloudShows(db, '');
  await until('Chat-Kopie weg', () => a.server.code === null);
  assert.match(asked, /Konto.*ChatGPT/);
  await a.page.waitForTimeout(2500); // früher speicherte der Editor den offenen Strich nach der Pause
  await appShows(a, '');
  await sync(b);
  await appShows(b, '');
});

test('„Alles löschen“ ohne erreichbaren Chat-Server: wird nachgeholt', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  a.server = Object.assign(a.server, { code: 'c1', status: 502 });
  a.page.on('dialog', (x) => x.accept());
  await a.page.locator('[data-tab="font"]').first().click();
  await a.page.locator('#font-reset').click();
  await a.page.getByText('löschen wir, sobald du wieder online bist').waitFor();
  a.server.status = 200;
  await a.page.reload();
  await ready(a.page);
  await until('nachgeholt', () => a.server.code === null, 12000);
});

test('Verbindung auf einem anderen Gerät gelöscht: dieses legt sie nicht ungefragt neu an', async () => {
  const db = {};
  const d = await device(db, { local: { 'handschrift.chat': JSON.stringify({ user: 'u-mia@example.com', hash: 'alt' }) } });
  await draw(d, 'a', 1);
  await d.page.evaluate(async () => (await import('/js/chat-verbinden.js')).syncChat({ glyphs: { a: [{ s: [[0, 0, 0.5, 1, 1, 0.5]] }] } }, {}));
  assert.deepEqual(d.chat.filter((m) => m === 'PUT'), []);
});

test('Konto löschen: doppelt gefragt, erst Daten, dann Konto, Gerät leer', async () => {
  const db = {};
  const d = await device(db, { fake: { rpc: { delete_my_account: 'ok' } }, local: { 'handschrift.text': 'Geheim' } });
  await draw(d, 'a', 1);
  await cloudShows(db, 'a1');
  d.server.code = 'c1';
  await d.page.locator('#account-btn').click();
  await d.page.locator('#account-dialog [data-act="delete"]').click();
  await shot(d, 'loeschen-1');
  await press(d, 'delete-dialog', 'Weiter');
  await shot(d, 'loeschen-2');
  await press(d, 'delete-sure-dialog', 'Konto endgültig löschen');
  await dialog(d, 'deleted-dialog').getByText('Dein Konto ist gelöscht').waitFor();
  assert.equal(row(db), undefined);
  assert.equal(d.server.code, null);
  assert.equal((await calls(d, 'rpc')).filter((c) => c[1] === 'delete_my_account').length, 1);
  await Promise.all([d.page.waitForNavigation(), press(d, 'deleted-dialog', 'Fertig')]);
  await d.page.waitForTimeout(400);
  assert.equal(await d.page.evaluate(() => document.body.dataset.auth), 'locked');
  assert.doesNotMatch(await d.page.evaluate(() => JSON.stringify(localStorage)), /Geheim|mia@/);
  assert.equal(await stored(d), undefined);
});

test('Konto löschen ohne Server-Funktion: Daten weg, ehrlicher Hinweis; Fehler beim Chat bricht vorher ab', async () => {
  const db = {};
  const d = await device(db);
  await draw(d, 'a', 1);
  await cloudShows(db, 'a1');
  d.server = Object.assign(d.server, { code: 'c1', status: 502 });
  const go = async () => {
    await d.page.locator('#account-dialog [data-act="delete"]').click();
    await press(d, 'delete-dialog', 'Weiter');
    await press(d, 'delete-sure-dialog', 'Konto endgültig löschen');
  };
  await d.page.locator('#account-btn').click();
  await go();
  await d.page.locator('#account-dialog [data-error]').filter({ hasText: 'nicht geklappt' }).waitFor();
  assert.equal(show(row(db).font), 'a1', 'noch nichts gelöscht');
  d.server.status = 200;
  await go();
  await dialog(d, 'deleted-dialog').getByRole('link', { name: 'Kontaktformular' }).waitFor();
  await shot(d, 'geloescht-ohne-rpc');
  assert.equal(row(db), undefined);
  assert.equal(await d.page.evaluate(() => localStorage.getItem('handschrift.auth')), null, 'abgemeldet');
});

test('Meine Daten herunterladen: Schrift, Einstellungen und Texte in einer Datei', async () => {
  const d = await device({}, { local: { 'handschrift.text': 'Mein Text' } });
  await draw(d, 'a', 1);
  await d.page.locator('#account-btn').click();
  const [file] = await Promise.all([d.page.waitForEvent('download'), d.page.locator('#account-dialog [data-act="export"]').click()]);
  assert.match(file.suggestedFilename(), /^meine-daten-\d{4}-\d\d-\d\d\.json$/);
  const data = JSON.parse(await readFile(await file.path(), 'utf8'));
  assert.equal(show(data.schrift), 'a1');
  assert.equal(data.texte.text, 'Mein Text');
  assert.equal(data.konto.email, 'mia@example.com');
});

// ------------------------------------------------------------------ Tabs und Gerätespeicher
test('Zwei Tabs: beide zeichnen, beide haben alles; Löschen gilt im anderen Tab', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  const p2 = await a.context.newPage();
  await p2.goto(BASE);
  await ready(p2);
  await appShows(p2, 'a1');
  await Promise.all([draw(a, 'b', 2), draw(p2, 'c', 3), draw(p2, 'x', 4, true)]);
  await appShows(a, 'a1 b2 c3 | x4');
  await appShows(p2, 'a1 b2 c3 | x4');
  await erase(a, 'a', 1);
  await appShows(p2, 'b2 c3 | x4');
  await draw(p2, 'd', 5);
  await cloudShows(db, 'b2 c3 d5 | x4');
});

test('Zwei Tabs, einer wechselt das Konto: nichts vermischt sich', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  const p2 = await a.context.newPage();
  await p2.goto(BASE);
  await ready(p2);
  await online(p2, 'offline');
  await signOut(a);
  await login(a, 'tom');
  await ready(a.page);
  await draw(a, 'b', 2);
  await draw(p2, 'c', 3); // hier ist noch Mia offen
  await appShows(a, 'b2');
  await cloudShows(db, 'b2', 'tom');
  assert.equal(show((await stored(a, 'konto:u-mia@example.com')).font), 'a1 c3', 'für Mia aufgehoben');
});

test('Datenbank-Verbindung vom Browser geschlossen: nächste Speicherung klappt trotzdem', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await a.page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction;
    let once = true;
    IDBDatabase.prototype.transaction = function (...x) {
      if (once) {
        once = false;
        this.close(); // wie Safari nach einer Pause im Hintergrund: InvalidStateError
      }
      return real.apply(this, x);
    };
  });
  await draw(a, 'b', 2);
  await cloudShows(db, 'a1 b2');
  assert.deepEqual(a.errors, []);
});

test('Gerätespeicher voll: Meldung, die Cloud bekommt trotzdem alles', async () => {
  const db = {};
  const a = await device(db);
  await draw(a, 'a', 1);
  await cloudShows(db, 'a1');
  await a.page.evaluate(() => {
    window.__voll = true;
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...x) {
      if (window.__voll) throw new DOMException('voll', 'QuotaExceededError');
      return real.apply(this, x);
    };
  });
  await draw(a, 'b', 2);
  await a.page.getByText('Der Speicher auf diesem Gerät ist voll').waitFor();
  await cloudShows(db, 'a1 b2');
  await a.page.evaluate(() => (window.__voll = false));
  await draw(a, 'c', 3);
  await cloudShows(db, 'a1 b2 c3');
  await a.page.reload();
  await ready(a.page);
  await appShows(a, 'a1 b2 c3');
});

test('Neues vom anderen Gerät, während ein Strich offen ist: Seite, Text und Strich bleiben', async () => {
  const db = {};
  const a = await device(db);
  const b = await device(db);
  await a.page.locator('[data-tab="write"]').first().click();
  await a.page.locator('#text').fill('Angefangener Satz');
  await a.page.locator('[data-tab="font"]').first().click();
  await mark(a);
  const box = await a.page.locator('#pad').boundingBox();
  await a.page.evaluate(() => (document.getElementById('auto-next') || {}).checked = false);
  await a.page.mouse.move(box.x + 60, box.y + 60);
  await a.page.mouse.down();
  await a.page.mouse.move(box.x + 90, box.y + 140, { steps: 5 });
  await a.page.mouse.up();
  await draw(b, 'z', 9);
  await cloudShows(db, 'z9');
  await sync(a);
  await until('z ist da', async () => /z9/.test(show(await stored(a))) || show(await stored(a)));
  await notReloaded(a);
  assert.equal(await a.page.locator('#text').inputValue(), 'Angefangener Satz');
});

// ------------------------------------------------------------------ Links mit fertiger Anmeldung
const jwt = (o) => `kopf.${Buffer.from(JSON.stringify(o)).toString('base64url')}.unterschrift`;
const link = (who, type) => `${BASE}#access_token=${jwt({ sub: `u-${who}@example.com`, email: `${who}@example.com` })}&refresh_token=r&expires_in=3600&token_type=bearer${type ? `&type=${type}` : ''}`;

test('Fremder Link bei angemeldetem Konto: fragt, „Nein“ lässt alles, wie es ist', async () => {
  const db = {};
  const d = await device(db);
  await draw(d, 'a', 1);
  await cloudShows(db, 'a1');
  for (const type of ['', 'signup', 'recovery']) {
    await d.page.goto('about:blank');
    await d.page.goto(link('tom', type));
    await d.page.getByText('Als tom@example.com anmelden?').waitFor();
    if (!type) await shot(d, 'link-frage');
    await d.page.getByText('Gerade bist du hier als mia@example.com angemeldet.').waitFor();
    assert.doesNotMatch(d.page.url(), /access_token/);
    await d.page.waitForTimeout(400);
    assert.equal(await d.page.evaluate(() => document.body.dataset.auth), 'locked', 'die App wartet auf die Antwort');
    await d.page.locator('[data-act="link-no"]').click();
    await ready(d.page);
    assert.match(await d.page.evaluate(() => localStorage.getItem('handschrift.auth')), /mia@/);
  }
  await appShows(d, 'a1');
  assert.equal(row(db, 'tom'), undefined);
});

test('Link angenommen: erst Mias Offenes sichern, dann Toms Konto, nichts gemischt', async () => {
  const db = { 'u-tom@example.com': { user_id: 'u-tom@example.com', font: font({ t: [8] }), settings: null, template: null, updated_at: 't1' } };
  const d = await device(db);
  await draw(d, 'a', 1);
  await d.page.goto('about:blank');
  await d.page.goto(link('tom'));
  await d.page.locator('[data-act="link-yes"]').click();
  await ready(d.page);
  await appShows(d, 't8');
  await cloudShows(db, 'a1');
  assert.equal(show(row(db, 'tom').font), 't8');
});

test('Abgelaufener Link nach „Ja“: Meldung, das bisherige Konto bleibt', async () => {
  const d = await device({});
  await d.page.goto('about:blank');
  await d.page.goto(`${BASE}#access_token=kaputt&refresh_token=r&type=signup`);
  await d.page.getByText('Mit diesem Link anmelden?').waitFor();
  await d.page.locator('[data-act="link-yes"]').click();
  await ready(d.page);
  await d.page.getByText('abgelaufen oder wurde schon benutzt').waitFor();
  assert.match(await d.page.evaluate(() => localStorage.getItem('handschrift.auth')), /mia@/);
});

// ------------------------------------------------------------------ Google und ein fremdes Passwort
async function google(fake) {
  const db = {};
  const d = await device(db, { login: null, fake: { googleEmail: 'mia@example.com', identities: ['email', 'google'], ...fake } });
  await d.page.locator('[data-act="lp-login"]').click();
  await d.page.locator('[data-act="google"]').click();
  return d;
}
test('Google mit zusätzlichem Passwort: „Nein“ ersetzt es und meldet andere Geräte ab, danach keine Frage mehr', async () => {
  const d = await google();
  await dialog(d, 'password-dialog').waitFor();
  await shot(d, 'passwort-frage');
  await press(d, 'password-dialog', 'Nein oder weiß nicht, Passwort sperren');
  await ready(d.page);
  const [[, { password }]] = await calls(d, 'updateUser');
  assert.ok(password.length >= 32 && password.length <= 72);
  assert.deepEqual(await calls(d, 'signOut'), [['signOut', { scope: 'others' }]]);
  await signOut(d);
  await d.page.locator('[data-act="google"]').click();
  await ready(d.page);
  assert.equal(await d.page.locator('dialog[open]').count(), 0);
});

test('Google mit eigenem Passwort: „Ja“ ändert nichts. Lehnt der Server ab, wird es gesagt und wieder gefragt', async () => {
  let d = await google();
  await press(d, 'password-dialog', 'Ja, das Passwort ist von mir');
  await ready(d.page);
  assert.deepEqual(await calls(d, 'updateUser'), []);
  d = await google({ failPassword: true });
  await press(d, 'password-dialog', 'Nein oder weiß nicht, Passwort sperren');
  await dialog(d, 'password-dialog').getByText('konnte nicht gesperrt werden').waitFor();
  await press(d, 'password-dialog', 'Später');
  await ready(d.page);
  assert.equal(await d.page.evaluate(() => localStorage.getItem('handschrift.pwfrage')), null);
});

test('Nur Google: keine Frage', async () => {
  const d = await google({ identities: ['google'] });
  await ready(d.page);
  assert.equal(await d.page.locator('dialog[open]').count(), 0);
});

// ------------------------------------------------------------------ Lauf
await mkdir(SHOTS, { recursive: true });
const server = spawn('node', [join(here, '../scripts/dev-server.mjs'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 100; i++) {
  if (await fetch(BASE).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 100));
}
browser = await chromium.launch({ proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost' } }); // toter Proxy: nichts kann nach draußen
let failed = 0;
const only = process.argv[2] || '';
for (const t of tests.filter((x) => x.name.includes(only))) {
  open = [];
  try {
    await t.fn();
    console.log(`✓ ${t.name}`);
  } catch (err) {
    failed++;
    console.log(`✗ ${t.name}\n    ${String(err.stack || err).split('\n').slice(0, 6).join('\n    ')}`);
    await open.at(-1)?.pages()[0]?.screenshot({ path: join(SHOTS, `fehler-${failed}.png`) }).catch(() => {});
  }
  for (const c of open) await c.close().catch(() => {});
}
await browser.close();
server.kill();
console.log(failed ? `\n${failed} von ${tests.length} fehlgeschlagen` : '\nAlle bestanden');
process.exit(failed ? 1 : 0);
