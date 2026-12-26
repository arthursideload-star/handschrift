// Anmeldung und Abgleich mit der ECHTEN Bibliothek (js/vendor/supabase.js) gegen eine Attrappe des Servers.
// Lauf: node tests/anmeldung-echt.spec.mjs [Teil des Namens]. Zeigt, was tests/fake-supabase.js nicht zeigen kann: ob die
// Bibliothek Links wirklich liegen lässt, bestehende Sitzungen behält und die bedingten Anfragen richtig verschickt.
// Der Browser hat einen toten Proxy: Eine Anfrage, die hier nicht beantwortet wird, erreicht nie den echten Server.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { runDb } from './fake-supabase.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 4406);
const BASE = `http://localhost:${PORT}/`;

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
let browser;
let context;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const uid = (who) => `${{ mia: 'aaaaaaaa', tom: 'bbbbbbbb' }[who]}-0000-4000-8000-000000000001`;
const user = (who, ways = ['email']) => ({
  id: uid(who), aud: 'authenticated', role: 'authenticated', email: `${who}@example.com`, created_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {},
  identities: ways.map((provider) => ({ id: provider, user_id: uid(who), provider, identity_data: {} })),
});
const token = (who) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid(who), email: `${who}@example.com`, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, session_id: `s-${who}` })}.unterschrift`;
const session = (who) => ({ access_token: token(who), refresh_token: `r-${who}`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: user(who) });
const link = (who, type) => `${BASE}#access_token=${token(who)}&expires_at=${Math.floor(Date.now() / 1000) + 3600}&expires_in=3600&refresh_token=r-${who}&token_type=bearer${type ? `&type=${type}` : ''}`;

/** GoTrue und PostgREST, so weit die App sie braucht. log: [Methode, Pfad + Abfrage, Konto im Token] */
async function device({ db = {}, local = {}, sessionMark = {}, ways } = {}) {
  context = await browser.newContext({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ local, sessionMark }) => {
    if (localStorage.getItem('__bereit')) return;
    localStorage.setItem('__bereit', '1');
    localStorage.setItem('handschrift.tourDone', '1');
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(sessionMark)) sessionStorage.setItem(k, v);
  }, { local, sessionMark });
  const d = { log: [], db, before: null };
  await context.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const who = (() => {
      try {
        return JSON.parse(Buffer.from(req.headers().authorization.split('.')[1], 'base64url')).email.split('@')[0];
      } catch (_) {
        return null;
      }
    })();
    const send = (status, body) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, body: body === undefined ? '' : JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return send(200, {});
    d.log.push([req.method(), url.pathname + url.search, who]);
    if (url.pathname === '/auth/v1/settings') return send(200, { external: { google: true, email: true } });
    if (url.pathname === '/auth/v1/user') return who ? send(200, user(who, ways)) : send(401, { message: 'invalid JWT' });
    if (url.pathname === '/auth/v1/logout') return send(204);
    if (url.pathname === '/auth/v1/token') return send(200, session(JSON.parse(req.postData()).email.split('@')[0]));
    if (url.pathname.startsWith('/rest/v1/rpc/')) return send(404, { code: 'PGRST202', message: 'Could not find the function' });
    if (url.pathname === '/rest/v1/fonts') {
      const filter = {};
      for (const [k, v] of url.searchParams) if (v.startsWith('eq.')) filter[k] = v.slice(3);
      const op = { GET: 'select', POST: 'insert', PATCH: 'update', DELETE: 'delete' }[req.method()];
      if (op !== 'select') await d.before?.(op);
      const payload = req.postDataJSON() || undefined;
      const mine = Object.fromEntries(Object.entries(d.db).filter(([id]) => who && id === uid(who))); // Row Level Security
      const { data, error } = runDb(op === 'insert' ? d.db : mine, { op, filter, payload });
      if (op === 'delete' && who) delete d.db[uid(who)];
      if (error) return send(409, error);
      const one = /pgrst\.object/.test(req.headers().accept || '');
      return one ? (data.length === 1 ? send(200, data[0]) : send(406, { code: 'PGRST116', details: `The result contains ${data.length} rows`, message: 'JSON object requested' })) : send(200, data);
    }
    return send(500, { message: `Attrappe kennt ${url.pathname} nicht` });
  });
  await context.route(/\/api\/chat$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"code":null}' }));
  d.page = await context.newPage();
  return d;
}
const signedIn = (who) => ({ 'handschrift.auth': JSON.stringify(session(who)), 'handschrift.lastUser': JSON.stringify({ id: uid(who), email: `${who}@example.com` }) });
const ready = (page) => page.waitForFunction(() => document.body?.dataset.auth === 'unlocked' && document.getElementById('app-version').textContent !== '', null, { timeout: 15000 });
const who = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('handschrift.auth') || 'null')?.user?.email || null);
const draw = (page, ch, n) => page.evaluate(async ([ch, n]) => {
  const detail = { change: (f) => ((f.glyphs[ch] ||= []).push({ s: [[n, 0, 0.5, n, 1, 0.5]] }), f) };
  window.dispatchEvent(new CustomEvent('font-changed', { detail }));
  await detail.done;
}, [ch, n]);
async function until(what, fn, ms = 9000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) throw new Error(what);
    await new Promise((r) => setTimeout(r, 60));
  }
}
const letters = (d, w) => Object.keys(d.db[uid(w)]?.font?.glyphs || {}).sort().join('');

test('Bestehende Sitzung aus v87 bleibt nach dem Update bestehen, auch mit fremdem # in der Adresse', async () => {
  const d = await device({ local: signedIn('mia') });
  await d.page.goto(BASE);
  await ready(d.page);
  assert.equal(await who(d.page), 'mia@example.com');
  await d.page.goto('about:blank');
  await d.page.goto(`${BASE}#irgendwas`);
  await ready(d.page);
  assert.equal(await who(d.page), 'mia@example.com');
  assert.deepEqual(d.log.filter((l) => /logout/.test(l[1])), []);
});

test('Fremder Link: Die Bibliothek fasst das Token nicht an, bis „Ja“ gesagt ist', async () => {
  for (const type of ['', 'signup', 'recovery', 'magiclink']) {
    const d = await device({ local: signedIn('mia') });
    await d.page.goto(link('tom', type));
    await d.page.getByText('Als tom@example.com anmelden?').waitFor();
    await d.page.waitForTimeout(700);
    assert.equal(await who(d.page), 'mia@example.com', type);
    assert.deepEqual(d.log.filter((l) => l[2] === 'tom'), [], 'keine Anfrage mit dem fremden Token');
    assert.doesNotMatch(d.page.url(), /access_token/);
    await d.page.locator('[data-act="link-no"]').click();
    await ready(d.page);
    assert.equal(await who(d.page), 'mia@example.com', type);
    await context.close();
  }
});

test('Fremder Link nach „Ja“: Sitzung wechselt, beide Konten bleiben getrennt', async () => {
  const d = await device({ local: signedIn('mia') });
  await d.page.goto(BASE);
  await ready(d.page);
  await draw(d.page, 'm', 1);
  await d.page.goto('about:blank');
  await d.page.goto(link('tom', 'signup'));
  await d.page.locator('[data-act="link-yes"]').click();
  await ready(d.page);
  assert.equal(await who(d.page), 'tom@example.com');
  await draw(d.page, 't', 2);
  await until('Toms Buchstabe oben', () => letters(d, 'tom') === 't');
  assert.equal(letters(d, 'mia'), 'm');
});

test('Neues Passwort über den Link aus der Mail, hier angefordert: ohne Rückfrage zum Formular', async () => {
  const d = await device({ local: { 'handschrift.maillink': JSON.stringify({ email: 'tom@example.com', at: Date.now() }) } });
  await d.page.goto(link('tom', 'recovery'));
  await d.page.getByRole('heading', { name: 'Neues Passwort' }).waitFor();
  assert.equal(await d.page.evaluate(() => document.body.dataset.auth), 'locked');
});

test('Neues Passwort über den Link in einem anderen Browser: erst Rückfrage, dann Formular', async () => {
  const d = await device();
  await d.page.goto(link('tom', 'recovery'));
  await d.page.locator('[data-act="link-yes"]').click();
  await d.page.getByRole('heading', { name: 'Neues Passwort' }).waitFor();
  assert.equal(await d.page.evaluate(() => document.body.dataset.auth), 'locked');
});

test('Zurück von Google: mit eigenem Merker ohne Rückfrage, ohne Merker nur nach Rückfrage', async () => {
  let d = await device({ sessionMark: { 'handschrift.google': String(Date.now()) } });
  await d.page.goto(link('mia'));
  await ready(d.page);
  assert.equal(await who(d.page), 'mia@example.com');
  assert.doesNotMatch(d.page.url(), /access_token/);
  await context.close();
  d = await device();
  await d.page.goto(link('mia'));
  await d.page.getByText('Als mia@example.com anmelden?').waitFor();
  assert.equal(await who(d.page), null);
});

test('Google mit fremdem Passwort: Passwort wird ersetzt, andere Sitzungen enden, die eigene bleibt', async () => {
  const d = await device({ ways: ['email', 'google'], sessionMark: { 'handschrift.google': String(Date.now()) } });
  await d.page.goto(link('mia'));
  await d.page.locator('#password-dialog').getByRole('button', { name: 'Nein oder weiß nicht, Passwort sperren' }).click();
  await ready(d.page);
  assert.equal(d.log.filter((l) => l[0] === 'PUT' && l[1].startsWith('/auth/v1/user')).length, 1);
  assert.deepEqual(d.log.filter((l) => /logout/.test(l[1])).map((l) => l[1]), ['/auth/v1/logout?scope=others']);
  assert.equal(await who(d.page), 'mia@example.com');
});

test('Bedingtes Update: Zeitpunkt samt Zeitzone kommt richtig an; ist jemand schneller, wird gemischt', async () => {
  const d = await device({ local: signedIn('mia') });
  await d.page.goto(BASE);
  await ready(d.page);
  await draw(d.page, 'a', 1);
  await until('erste Zeile', () => letters(d, 'mia') === 'a');
  await draw(d.page, 'b', 2);
  await until('zweite Fassung', () => letters(d, 'mia') === 'ab');
  const patch = d.log.find((l) => l[0] === 'PATCH');
  assert.match(patch[1], /user_id=eq\.aaaaaaaa.*updated_at=eq\.\d{4}-\d\d-\d\dT[\d%A:.]+%2B00%3A00/);
  let once = true;
  d.before = (op) => {
    if (op !== 'update' || !once) return;
    once = false;
    const font = structuredClone(d.db[uid('mia')].font);
    font.glyphs.z = [{ s: [[9, 9, 0.5]] }];
    runDb(d.db, { op: 'update', filter: { user_id: uid('mia') }, payload: { font } });
  };
  await draw(d.page, 'c', 3);
  await until('alles gemischt', () => letters(d, 'mia') === 'abcz');
});

// ------------------------------------------------------------------ Lauf
const server = spawn('node', [join(here, '../scripts/dev-server.mjs'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 100; i++) {
  if (await fetch(BASE).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 100));
}
browser = await chromium.launch({ proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost' } });
let failed = 0;
for (const t of tests.filter((x) => x.name.includes(process.argv[2] || ''))) {
  try {
    await t.fn();
    console.log(`✓ ${t.name}`);
  } catch (err) {
    failed++;
    console.log(`✗ ${t.name}\n    ${String(err.stack || err).split('\n').slice(0, 6).join('\n    ')}`);
  }
  await context?.close().catch(() => {});
}
await browser.close();
server.kill();
console.log(failed ? `\n${failed} fehlgeschlagen` : '\nAlle bestanden');
process.exit(failed ? 1 : 0);
