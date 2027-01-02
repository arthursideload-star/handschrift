// Browser-Test: Pro und die Szenen. Ohne Schalter ist nichts davon da; mit Schalter läuft der ganze Kaufweg wie auf der
// Testseite: Limit → Paywall → Bezahlseite (gespieltes Stripe, tests/fake-stripe.mjs) → Szene → Konto → Kündigen, Widerruf.
//   node tests/pro.spec.mjs   (startet den Dev-Server selbst auf Port 4311; SHOTS=<Ordner> macht Bilder)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServer } from './server.mjs';
import { signedIn } from './login-helper.mjs';
import { ZENTRALE } from './fake-stripe.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4311), BASE = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
const browser = await chromium.launch();
const SHOTS = process.env.SHOTS;
const SZENEN = ['main', 'testwoche', 'limit', 'kuendigen', 'gekuendigt', 'neuermonat', 'erinnerung', 'geschenk', 'allezeichen', 'ersterexport', 'meilenstein'];
const GROESSEN = { handy: { width: 390, height: 844 }, klein: { width: 320, height: 568 }, ipad: { width: 1180, height: 820 }, hoch: { width: 820, height: 1180 } };
let failed = 0;
let nr = 0;
/** stand: Antwort des Servers vorgeben, statt den gespielten zu fragen */
async function open({ size = GROESSEN.handy, an = true, stand = null, ruhe = true, lang = 'de', weg = '', ctx = null } = {}) {
  if (!ctx) {
    ctx = await browser.newContext({ viewport: size, locale: 'de-DE', reducedMotion: ruhe ? 'reduce' : 'no-preference', permissions: ['clipboard-read', 'clipboard-write'] });
    const wer = `fake-${process.pid}-${++nr}`; // jede Prüfung hat ihr eigenes Konto
    await ctx.addInitScript(({ wer, an }) => {
      try {
        const email = 'test@example.com';
        localStorage.setItem('handschrift.auth', JSON.stringify({ access_token: wer, user: { id: `u-${email}`, email, identities: [{ provider: 'email' }] } }));
        if (an) localStorage.setItem('handschrift.pro.lokal', '1');
      } catch (_) { /* leere Seite */ }
    }, { wer, an });
    await signedIn(ctx);
    if (stand) await ctx.route('**/api/pro', (r) => r.fulfill({ json: { ...LEER, ...stand } }));
  }
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errors = [];
  p.geladen = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && /Szene|Pro |CSP|Content Security/.test(m.text()) && p.errors.push(m.text()));
  p.on('request', (r) => p.geladen.push(new URL(r.url()).pathname));
  await p.goto(`${BASE}?lang=${lang}${weg}`);
  await bereit(p);
  if (an) await gemerkt(p, (d) => d.stand);
  return p;
}
const LEER = { art: 'gratis', plan: null, bis: null, cent: null, bezahltAm: null, gekuendigt: false, problem: false, geschenk: false, og: false, testFrei: true, wartet: false, widerrufBis: null, zahl: { monat: new Date().toISOString().slice(0, 7), exporte: 0, fotos: 0 }, momente: [], kasse: 'test' };
const inTagen = (n) => new Date(Date.now() + n * 864e5).toISOString();
const bereit = async (p) => {
  await p.waitForFunction(() => document.body?.dataset.auth === 'unlocked');
  await p.waitForSelector('.tab.active');
};
/** Warten, bis der am Gerät gemerkte Stand { stand, offen } passt */
const gemerkt = async (p, fn) => {
  for (let i = 0; i < 80; i++) {
    const d = await p.evaluate(() => JSON.parse(localStorage.getItem('handschrift.pro') || '{}'));
    if (d.stand && fn(d)) return;
    await p.waitForTimeout(100);
  }
  assert.fail(`Stand kommt nicht: ${fn}`);
};
const bild = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const stand = (p) => p.evaluate(() => import('/js/pro-stand.js').then((m) => m.laden()));
const wand = (p, grund) => p.evaluate((g) => void import('/js/pro-paywall.js').then((m) => m.paywall(g)), grund);
const szeneDa = (p, name) => p.locator(`dialog.szene[data-szene="${name}"]`).waitFor({ timeout: 15000 });
/** Von der Paywall bis zurück in die App */
async function kaufen(p, plan) {
  await p.waitForSelector('#paywall[open]');
  await p.click(`[data-plan="${plan}"]`);
  await p.click('[data-weiter]');
  await p.check('[data-sofort]');
  await p.click('[data-bestellen]');
  await p.click('#zahlen');
  await bereit(p);
}
const passt = (p, sel) => p.$eval(sel, (d) => [...d.querySelectorAll('*')].filter((e) => !e.closest('svg, .pw-blatt, input') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth).map((e) => `${e.className || e.tagName} ${e.scrollWidth}>${e.clientWidth}`));
// Vier Prüfungen gleichzeitig, jede in ihrem eigenen Browser-Kontext
const laeuft = new Set();
const NUR = process.argv[2]; // node tests/pro.spec.mjs Sperren → nur diese Prüfungen
async function check(name, fn) {
  if (NUR && !name.includes(NUR)) return;
  while (laeuft.size >= 4) await Promise.race(laeuft);
  const p = pruefen(name, fn).finally(() => laeuft.delete(p));
  laeuft.add(p);
}
async function pruefen(name, fn) {
  let p;
  try {
    p = await fn();
    assert.deepEqual(p.errors, []);
    console.log('ok', name);
  } catch (err) {
    failed++;
    console.log('FEHLER', name, '\n  ', err.message);
  }
  await p?.context().close();
}

await check('Pro aus, Szenen an (so ist die echte Seite): keine Limits, keine Paywall, kein Abruf, nur die Szenen für alle', async () => {
  const p = await open({ an: false, weg: '&gutschein=EGAL' });
  await p.waitForTimeout(3600); // die Szenen laden 3 Sekunden nach dem Start (js/main.js)
  const export_ = (pages) => p.evaluate((n) => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf', files: 1, pages: n, written: true } })), pages);
  for (let i = 0; i < 6; i++) await export_(1);
  await p.waitForTimeout(2200);
  assert.equal(await p.locator('.szene, #paywall, .pro-rest').count(), 0);
  await p.click('#account-btn');
  await p.waitForSelector('#account-dialog[open]');
  await p.waitForTimeout(300);
  assert.equal(await p.locator('.pro-konto, .pro-marke').count(), 0);
  await p.click('#account-dialog [data-act="close"]');
  assert.equal(await p.evaluate(() => localStorage.getItem('handschrift.gutschein')), null);
  await export_(6);
  await szeneDa(p, 'meilenstein');
  await p.locator('dialog.szene button').first().click();
  await p.context().setOffline(true);
  await p.locator('.szene-karte').waitFor();
  assert.deepEqual(p.geladen.filter((u) => /css\/pro|api\/pro/.test(u)), []);
  return p;
});
for (const [g, size] of Object.entries(GROESSEN)) await check(`alle Szenen, ${g}`, async () => {
  const p = await open({ size });
  for (const name of SZENEN) {
    await p.evaluate((n) => { window.wahl = undefined; import('/js/szene.js').then((m) => m.szene(n)).then((w) => (window.wahl = w)); }, name);
    const d = p.locator(`dialog.szene[data-szene="${name}"]`);
    await d.waitFor();
    await p.waitForTimeout(120);
    const r = await d.evaluate((dlg) => {
      const root = dlg.firstElementChild.shadowRoot;
      const s = root.querySelector('.s');
      const kn = [...root.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
      return { rest: /\{\{|undefined|NaN/.test(s.innerHTML), laufen: root.getAnimations().filter((a) => a.playState === 'running').length, knopf: kn.length, drin: kn.every((k) => k.top >= 0 && k.bottom <= innerHeight && k.left >= 0 && k.right <= innerWidth), hoch: Math.min(...kn.map((k) => k.height)) };
    });
    assert.deepEqual({ rest: r.rest, laufen: r.laufen, drin: r.drin }, { rest: false, laufen: 0, drin: true }, name);
    assert.ok(r.knopf >= 1 && r.hoch >= 28, `${name}: Knopf ${r.knopf}/${r.hoch}`);
    await bild(p, `${g}-${name}`);
    await d.locator('button').first().click();
    await p.waitForFunction(() => window.wahl !== undefined);
    assert.equal(typeof (await p.evaluate(() => window.wahl)), 'string', name);
  }
  return p;
});
await check('Szene in Bewegung: Tippen spult vor, Escape schließt', async () => {
  const p = await open({ ruhe: false });
  await p.evaluate(() => void import('/js/szene.js').then((m) => m.szene('ersterexport')).then((w) => (window.wahl = w)));
  await p.waitForSelector('dialog.szene');
  await p.waitForTimeout(600);
  const laufend = () => p.$eval('dialog.szene', (d) => d.firstElementChild.shadowRoot.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations === 1).length);
  assert.ok(await laufend() > 10);
  await p.mouse.click(195, 300);
  await p.waitForTimeout(100);
  assert.equal(await laufend(), 0);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.wahl === null);
  return p;
});
await check('Kein Internet und wieder da: kleine Karte, App bleibt bedienbar', async () => {
  const p = await open();
  await p.waitForTimeout(800);
  await p.context().setOffline(true);
  await p.waitForSelector('.szene-karte[data-szene="keininternet"]');
  await bild(p, 'karte-aus');
  await p.context().setOffline(false);
  await p.waitForSelector('.szene-karte[data-szene="wiederonline"]');
  await bild(p, 'karte-an');
  assert.equal(await p.locator('dialog[open]').count(), 0);
  await p.locator('.szene-karte button[aria-label="Schließen"]').click();
  assert.equal(await p.locator('.szene-karte').count(), 0);
  return p;
});
for (const [g, size] of Object.entries(GROESSEN)) await check(`kaufen: Limit, Paywall, Bezahlseite, Testwoche, Konto, kündigen (${g})`, async () => {
  const p = await open({ size });
  // Fünf Exporte sind frei, der sechste hält an
  await p.evaluate(() => { for (let i = 0; i < 5; i++) document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf', files: 1, pages: 1, written: true } })); });
  await gemerkt(p, (d) => d.stand.zahl.exporte === 5 && !d.offen.length);
  await p.waitForTimeout(1800);
  if (await p.locator('dialog.szene').count()) await p.keyboard.press('Escape');
  await p.evaluate(() => document.getElementById('export-pdf').click());
  await szeneDa(p, 'limit');
  await p.locator('dialog.szene [data-wahl="pro"]').click();
  await p.waitForSelector('#paywall[open]');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-wall`);
  await p.click('[data-plan="immer"]');
  assert.match(await p.textContent('.pw-fuss'), /Weiter zur Bestellung.*49,99 €/s);
  await p.click('[data-plan="jahr"]');
  await p.click('[data-weiter]');
  await p.click('[data-bestellen]');
  assert.match(await p.textContent('.pw-fehlt'), /Häkchen/);
  await p.check('[data-sofort]');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-kasse`);
  await p.click('[data-bestellen]');
  // Bezahlseite: erst zurück (nichts passiert), dann wirklich
  await p.waitForSelector('#zahlen');
  assert.match(await p.textContent('body'), /Handschrift Pro, 1 Jahr.*gratis bis zum .* dann einmal 24,99 €/s);
  await p.click('#zurueck');
  await bereit(p);
  await p.waitForFunction(() => /Nichts bestellt/.test(document.getElementById('toast').textContent));
  assert.equal(new URL(p.url()).search.includes('pro='), false);
  assert.equal((await stand(p)).art, 'gratis');
  await wand(p, 'limit');
  await kaufen(p, 'jahr');
  await szeneDa(p, 'testwoche');
  assert.equal(new URL(p.url()).search.includes('sitzung'), false);
  await bild(p, `${g}-testwoche`);
  await p.locator('dialog.szene button').first().click();
  await gemerkt(p, (d) => d.stand.art === 'test' && !d.stand.momente.length);
  // Jetzt ist der Export frei, und die Szene kommt nach dem Neuladen nicht noch einmal
  await p.reload();
  await bereit(p);
  await p.waitForTimeout(4500);
  assert.equal(await p.locator('dialog.szene, #paywall').count(), 0);
  await p.click('#account-btn');
  await p.waitForSelector('.pro-konto');
  assert.match(await p.textContent('.pro-marke'), /Testwoche/);
  assert.match(await p.textContent('.pro-konto'), /Einmal 24,99 €.*Verträge hier kündigen.*Vertrag widerrufen/s);
  assert.deepEqual(await passt(p, '#account-dialog'), []);
  await bild(p, `${g}-konto-test`);
  await p.click('[data-pro="kuendigen"]');
  await szeneDa(p, 'kuendigen');
  await p.locator('dialog.szene [data-wahl="kuendigen"]').click();
  await szeneDa(p, 'gekuendigt');
  const s = await stand(p);
  assert.deepEqual([s.art, s.gekuendigt], ['test', true]);
  return p;
});
await check('Für immer kaufen: große Szene, dann Widerruf mit Geld zurück', async () => {
  const p = await open();
  await wand(p, 'konto');
  await kaufen(p, 'immer');
  await szeneDa(p, 'main');
  await p.locator('dialog.szene button').first().click();
  await p.click('#account-btn');
  await p.waitForSelector('.pro-immer');
  await bild(p, 'konto-immer');
  await p.click('[data-pro="widerrufen"]');
  await p.waitForSelector('#widerruf-dialog[open]');
  assert.match(await p.textContent('#widerruf-dialog'), /49,99 € zurück/);
  assert.match(await p.textContent('#widerruf-dialog'), /Die Bestätigung geht an \S+@\S+\./);
  await p.fill('#widerruf-dialog input', 'Kim Test');
  await bild(p, 'widerruf');
  await p.click('#widerruf-dialog .danger');
  await gemerkt(p, (d) => d.stand.art === 'gratis');
  return p;
});
await check('jemand anders zahlt: Link kopieren, auf einem fremden Gerät bezahlen, Pro geht hier von selbst an', async () => {
  const p = await open();
  await wand(p, 'konto');
  await p.click('[data-plan="immer"]');
  await p.click('[data-weiter]');
  await p.check('[data-sofort]');
  await p.click('[data-teilen]');
  await p.waitForSelector('.pw-adresse');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, 'link');
  const url = await p.inputValue('.pw-adresse');
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), url);
  const fremd = await browser.newPage({ viewport: GROESSEN.handy });
  await fremd.goto(url);
  assert.doesNotMatch(await fremd.textContent('body'), /test@example/, 'Mail des Kontos steht nicht auf der Bezahlseite');
  await fremd.click('#zahlen');
  await fremd.waitForSelector('text=Danke, das hat geklappt.');
  await bild(fremd, 'danke');
  await fremd.goto(`${BASE}pro-danke?abgebrochen`);
  await fremd.waitForSelector('text=Nichts bezahlt.');
  await fremd.close();
  await szeneDa(p, 'main');
  return p;
});
await check('Sperren: Arbeitsblatt, Mindmap, Zeitstrahl, ChatGPT und das vierte Foto; mit Pro alles frei', async () => {
  const p = await open({ stand: { zahl: { ...LEER.zahl, fotos: 3 } } });
  const wohin = async (sel) => {
    await p.evaluate((s) => { const b = document.querySelector(s); b.disabled = false; b.click(); }, sel); // ohne Inhalt ist der Knopf noch grau
    await p.waitForSelector('#paywall[open]').catch(() => assert.fail(`${sel}: keine Paywall`));
    const t = await p.textContent('#pw-titel');
    await p.click('[data-zu]');
    return t;
  };
  assert.match(await wohin('#photo-btn'), /Mehr Fotos/);
  await p.click('#account-btn');
  assert.match(await wohin('#account-dialog [data-chat]'), /ChatGPT/);
  for (const [sel, t] of [['#ws-export-pdf', /Blatt/], ['#tab-mindmap [data-export]', /Mindmap/], ['#tab-timeline [data-export]', /Zeitstrahl/]]) {
    if (await p.locator(sel).count()) assert.match(await wohin(sel), t);
  }
  assert.equal(await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:foto', { detail: 'start', cancelable: true }))), false);
  const q = await open({ stand: { art: 'pro', plan: 'jahr', bis: inTagen(300), cent: 2499, bezahltAm: inTagen(-65), zahl: { ...LEER.zahl, fotos: 9 } } });
  assert.equal(await q.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:foto', { detail: 'start', cancelable: true }))), true);
  await q.click('#account-btn');
  await q.click('#account-dialog [data-chat]');
  await q.waitForSelector('#chat-dialog[open]');
  assert.deepEqual(q.errors, []);
  await q.context().close();
  return p;
});
await check('Server antwortet nicht: nichts ist gesperrt, nichts springt auf', async () => {
  const ctx = await browser.newContext({ viewport: GROESSEN.handy, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('handschrift.pro.lokal', '1'); } catch (_) { /* leere Seite */ } });
  await signedIn(ctx);
  await ctx.route('**/api/pro**', (r) => r.fulfill({ status: 503, json: { error: 'x' } }));
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(BASE);
  await bereit(p);
  await p.waitForTimeout(5000);
  assert.equal(await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:foto', { detail: 'start', cancelable: true }))), true);
  await p.click('#account-btn');
  await p.click('#account-dialog [data-chat]');
  await p.waitForSelector('#chat-dialog[open]');
  assert.equal(await p.locator('dialog.szene, #paywall').count(), 0);
  return p;
});
await check('ohne Internet exportiert: zählt am Gerät mit und wird nachgetragen', async () => {
  const p = await open();
  await p.evaluate(() => import('/js/pro-stand.js')); // liegt auf der echten Seite im Service Worker
  await p.context().setOffline(true);
  await p.evaluate(() => { for (let i = 0; i < 2; i++) document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf', files: 1, pages: 1, written: true } })); });
  const hier = () => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('handschrift.pro')); return [d.stand.zahl.exporte, d.offen.length]; });
  await p.waitForTimeout(300);
  assert.deepEqual(await hier(), [0, 2]);
  await p.context().setOffline(false);
  assert.equal((await stand(p)).zahl.exporte, 2);
  assert.deepEqual(await hier(), [2, 0]);
  return p;
});
await check('Konto: Gratis, Zahlung unterwegs, Zahlung geplatzt, Jahr', async () => {
  for (const [name, s, text] of [
    ['gratis', { zahl: { ...LEER.zahl, exporte: 2 } }, /2 von 5.*7 Tage gratis testen/s],
    ['wartet', { wartet: true }, /Zahlung ist unterwegs/],
    ['problem', { problem: true, testFrei: false }, /nicht geklappt.*Pro ansehen/s],
    ['jahr', { art: 'pro', plan: 'jahr', cent: 2499, bis: inTagen(300), bezahltAm: inTagen(-65) }, /24,99 € am .*Endet von selbst/s],
  ]) {
    const p = await open({ stand: s });
    await p.click('#account-btn');
    await p.waitForSelector('.pro-konto');
    assert.match(await p.textContent('.pro-konto'), text, name);
    assert.deepEqual(await passt(p, '#account-dialog'), [], name);
    await bild(p, `konto-${name}`);
    if (name === 'jahr') return p;
    assert.deepEqual(p.errors, []);
    await p.context().close();
  }
});
await check('Erinnerung: Abbrechen in der Szene führt zum Kündigen', async () => {
  const p = await open({ stand: { art: 'test', plan: 'jahr', cent: 2499, bis: inTagen(1.8), momente: ['erinnerung'], testFrei: false } });
  await szeneDa(p, 'erinnerung');
  await bild(p, 'erinnerung');
  await p.context().route('**/api/pro/gesehen', (r) => r.fulfill({ json: { ...LEER, art: 'test', plan: 'jahr', cent: 2499, bis: inTagen(1.8) } }));
  await p.locator('dialog.szene [data-wahl="abbrechen"]').click();
  await szeneDa(p, 'kuendigen');
  return p;
});
const alleZeichen = (p) => p.evaluate(async () => {
  const { ALL_CHARS } = await import('/js/charset.js');
  const strich = { s: [[0, 0, 0.5, 20, -40, 0.5, 40, 0, 0.5]] };
  dispatchEvent(new CustomEvent('font-changed', { detail: { source: 'sheet', change: (f) => ({ ...f, glyphs: Object.fromEntries(ALL_CHARS.map((c) => [c, [strich]])) }) } }));
});
await check('Alle Zeichen fertig: Es kommt die Szene und führt zum Text', async () => {
  const p = await open();
  await p.waitForTimeout(500);
  await alleZeichen(p);
  await p.locator('dialog.szene[data-szene="allezeichen"] [data-wahl="schreiben"]').click();
  await p.waitForSelector('#tab-write.active');
  assert.equal(await p.locator('#test-dialog').count(), 0);
  return p;
});
await check('Alle Zeichen fertig: ohne Zack kommt der Dialog wie immer', async () => {
  const p = await open({ an: false });
  await p.evaluate(() => document.documentElement.classList.add('zack-off'));
  await p.waitForTimeout(500);
  await alleZeichen(p);
  await p.waitForSelector('#test-dialog[open]');
  assert.equal(await p.locator('dialog.szene').count(), 0);
  return p;
});
await check('altes Konto: Geschenk beim Start', async () => {
  const p = await open({ stand: { art: 'pro', plan: 'monat', geschenk: true, og: true, testFrei: false, bis: inTagen(30), momente: ['geschenk'] } });
  await szeneDa(p, 'geschenk');
  return p;
});
/** Code anlegen wie die Zentrale */
const code = async (daten) => {
  const r = await fetch(`${BASE}api/pro/codes`, { method: 'POST', headers: { authorization: `Bearer ${ZENTRALE}`, 'content-type': 'application/json' }, body: JSON.stringify(daten) });
  assert.equal(r.status, 200);
};
await check('Gratis-Code über den Link: Feld ist ausgefüllt, ein Tipp, Pro ist für immer an', async () => {
  await code({ code: 'FREUNDE-1', art: 'gratis', plan: 'immer', max: 1 });
  const p = await open({ weg: '&gutschein=freunde-1' });
  await p.waitForSelector('#paywall [name="code"]', { timeout: 15000 });
  assert.equal(new URL(p.url()).search.includes('gutschein'), false);
  assert.equal(await p.inputValue('[name="code"]'), 'freunde-1');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, 'code-link');
  await p.click('#paywall [type="submit"]');
  await szeneDa(p, 'main');
  await bild(p, 'code-gratis');
  await p.locator('dialog.szene button').first().click();
  await p.click('#account-btn');
  await p.waitForSelector('.pro-immer');
  assert.match(await p.textContent('.pro-konto'), /Geschenkt\. Für immer\./);
  assert.equal(await p.locator('[data-pro="code"], [data-pro="kuendigen"], [data-pro="widerrufen"]').count(), 0);
  await bild(p, 'konto-geschenkt');
  await p.reload();
  await bereit(p);
  await p.waitForTimeout(4500);
  assert.equal(await p.locator('dialog.szene, #paywall').count(), 0, 'danach ist Ruhe');
  return p;
});
for (const [g, size] of Object.entries(GROESSEN)) await check(`Rabatt-Code im Konto eingeben (${g})`, async () => {
  await code({ code: `MINUS-${g}`, art: 'rabatt', prozent: 20 });
  const p = await open({ size });
  await p.click('#account-btn');
  await p.click('[data-pro="code"]');
  await p.fill('[name="code"]', 'FALSCH');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#pw-codefehler');
  assert.match(await p.textContent('#pw-codefehler'), /gibt es nicht/);
  assert.equal(await p.evaluate(() => document.activeElement.name), 'code');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-code-falsch`);
  await p.fill('[name="code"]', `minus-${g}`);
  await p.keyboard.press('Enter');
  await p.waitForSelector('.pw-rabatt');
  assert.match(await p.textContent('#paywall'), /20 % weniger.*24,99 €.*19,99 €.*nur 1,67 € im Monat.*einmal 19,99 €/s);
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-rabatt`);
  await p.click('[data-weiter]');
  await p.check('[data-sofort]');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-bestellen-test`);
  await p.click('[data-testkarte]');
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), '4242424242424242');
  await p.click('[data-bestellen]');
  await p.waitForSelector('#zahlen');
  assert.match(await p.textContent('body'), /einmal 19,99 €/);
  return p;
});
await check('Zentrale: Code anlegen, Link kopieren, abschalten', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await ctx.route('**/rest/v1/rpc/*', (r) => r.fulfill({ status: 503, json: {} }));
  await p.addInitScript((token) => localStorage.setItem('handschrift.zentrale', JSON.stringify({ token, exp: '2099-01-01' })), ZENTRALE);
  await p.goto(`${BASE}dashboard/`);
  await p.waitForSelector('#codes:not([hidden])');
  await p.selectOption('#codeForm [name="was"]', 'rabatt');
  await p.fill('#codeForm [name="prozent"]', '95');
  await p.click('#codeForm [type="submit"]');
  await p.waitForFunction(() => /5 bis 90/.test(document.getElementById('codeMsg').textContent));
  await p.selectOption('#codeForm [name="was"]', 'jahr');
  await p.fill('#codeForm [name="max"]', '5');
  await p.fill('#codeForm [name="code"]', 'klasse-9b');
  await p.fill('#codeForm [name="notiz"]', 'Meine <b>Klasse</b>');
  await p.click('#codeForm [type="submit"]');
  const zeile = p.locator('.crow', { hasText: 'KLASSE-9B' });
  await zeile.waitFor();
  assert.match(await zeile.textContent(), /1 Jahr Pro, gratis · 0 von 5 benutzt · Meine <b>Klasse<\/b>/);
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), `${BASE}?gutschein=KLASSE-9B`);
  await p.locator('#codes').scrollIntoViewIfNeeded();
  await bild(p, 'zentrale-codes');
  await zeile.locator('[data-an]').click();
  await p.locator('.crow.aus', { hasText: 'KLASSE-9B' }).waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('#codes').scrollIntoViewIfNeeded();
  assert.deepEqual(await passt(p, '#codes'), []);
  await bild(p, 'zentrale-codes-handy');
  return p;
});
await check('auf Englisch: keine deutschen Reste', async () => {
  const p = await open({ lang: 'en' });
  const deutsch = await p.evaluate(async (namen) => {
    const { szene } = await import('/js/szene.js');
    const { lang } = await import('/js/sprache.js');
    if (lang() !== 'en') return ['Sprache ist nicht Englisch'];
    const reste = new Set();
    for (const n of namen) {
      const fertig = szene(n);
      while (!document.querySelector('dialog.szene')) await new Promise((r) => setTimeout(r, 30));
      const d = document.querySelector('dialog.szene');
      for (const x of (d.firstElementChild.shadowRoot.querySelector('.s').innerText + '\n' + d.getAttribute('aria-label')).split('\n')) reste.add(`${n}: ${x}`);
      d.close();
      await fertig;
    }
    return [...reste];
  }, SZENEN);
  await wand(p, 'arbeitsblatt');
  await p.waitForSelector('#paywall[open]');
  await p.waitForTimeout(200);
  const lies = async (sel) => deutsch.push(...(await p.$eval(sel, (d) => d.innerText)).split('\n'));
  await lies('#paywall');
  await p.click('[data-code]');
  await p.fill('[name="code"]', 'FALSCH');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#pw-codefehler');
  await p.waitForTimeout(100);
  await lies('#paywall');
  await p.click('[data-zurueck]');
  await p.click('[data-weiter]');
  await p.click('[data-bestellen]');
  await p.waitForTimeout(100);
  await lies('#paywall');
  await p.check('[data-sofort]');
  await p.click('[data-teilen]');
  await p.waitForSelector('.pw-adresse');
  await p.waitForTimeout(100);
  await lies('#paywall');
  await p.click('[data-zu]');
  for (const s of [{ rabatt: { code: 'X', prozent: 20 } }, { art: 'pro', plan: 'immer', geschenk: true }, { art: 'pro', plan: 'jahr', cent: 2499, bis: inTagen(300), bezahltAm: inTagen(-2), widerrufBis: inTagen(12) }, { art: 'test', plan: 'jahr', cent: 2499, bis: inTagen(5), widerrufBis: inTagen(12) }, { problem: true, testFrei: false }, { wartet: true }]) {
    await p.context().unroute('**/api/pro');
    await p.context().route('**/api/pro', (r) => r.fulfill({ json: { ...LEER, ...s } }));
    await stand(p);
    await p.click('#account-btn');
    await p.waitForSelector('.pro-konto');
    await p.waitForTimeout(100);
    await lies('.pro-konto');
    await lies('.pro-marke');
    if (s.widerrufBis) {
      await p.click('[data-pro="widerrufen"]');
      await p.waitForTimeout(100);
      await lies('#widerruf-dialog');
      await p.keyboard.press('Escape');
    } else await p.click('#account-dialog [data-act="close"]');
  }
  if (process.env.TEXTE) console.log(deutsch.join('\n'));
  assert.deepEqual(deutsch.filter((x) => !/^allezeichen: .$/.test(x) && /[äöüß]|\d €|\b(du|dein|deine|und|nicht|ist|das|die|der|noch|jetzt|von|bis|am|im|einmal|gratis)\b/i.test(x)), []);
  return p;
});
await Promise.all(laeuft);
await browser.close();
srv.kill();
process.exit(failed ? 1 : 0);
