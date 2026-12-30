// Browser-Test: Pro und die Szenen sind eingebaut, aber aus. Mit #vorschau (nur lokal und Testseite) läuft alles.
//   node tests/pro.spec.mjs   (startet den Dev-Server selbst auf Port 4311; SHOTS=<Ordner> macht Bilder)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServer } from './server.mjs';
import { signedIn } from './login-helper.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4311), BASE = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
const browser = await chromium.launch();
const SHOTS = process.env.SHOTS;
const SZENEN = ['main', 'testwoche', 'limit', 'kuendigen', 'gekuendigt', 'neuermonat', 'erinnerung', 'geschenk', 'allezeichen', 'ersterexport', 'meilenstein'];
const GROESSEN = { handy: { width: 390, height: 844 }, klein: { width: 320, height: 568 }, ipad: { width: 1180, height: 820 }, hoch: { width: 820, height: 1180 } };
let failed = 0;
async function open({ size = GROESSEN.handy, hash = '#vorschau', stand = null, ruhe = true, lang = 'de' } = {}) {
  const ctx = await browser.newContext({ viewport: size, locale: 'de-DE', reducedMotion: ruhe ? 'reduce' : 'no-preference' });
  await signedIn(ctx);
  if (stand) await ctx.addInitScript((s) => localStorage.getItem('handschrift.pro.vorschau') || localStorage.setItem('handschrift.pro.vorschau', JSON.stringify(s)), stand);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errors = [];
  p.geladen = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && /Szene|Pro |CSP|Content Security/.test(m.text()) && p.errors.push(m.text()));
  p.on('request', (r) => p.geladen.push(new URL(r.url()).pathname));
  await p.goto(`${BASE}?lang=${lang}${hash}`);
  await p.waitForFunction(() => document.body.dataset.auth === 'unlocked');
  await p.waitForSelector('.tab.active');
  if (hash === '#vorschau') await p.waitForSelector('#vorschau-btn');
  return p;
}
const bild = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const stand = (p) => p.evaluate(() => import('/js/pro-stand.js').then((m) => m.lesen()));
const wand = (p, grund) => p.evaluate((g) => void import('/js/pro-paywall.js').then((m) => m.paywall(g)), grund);
const passt = (p, sel) => p.$eval(sel, (d) => [...d.querySelectorAll('*')].filter((e) => !e.closest('svg, .pw-blatt') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth).map((e) => `${e.className || e.tagName} ${e.scrollWidth}>${e.clientWidth}`));
// Vier Prüfungen gleichzeitig, jede in ihrem eigenen Browser-Kontext
const laeuft = new Set();
async function check(name, fn) {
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

await check('aus: nichts von Pro lädt, nichts ist zu sehen, Export läuft wie immer', async () => {
  const p = await open({ hash: '' });
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf', files: 1, pages: 12, written: true } })));
  await p.context().setOffline(true);
  await p.waitForTimeout(3000);
  assert.deepEqual(p.geladen.filter((u) => /\/js\/(szene|pro-(?!schalter))|css\/pro/.test(u)), []);
  assert.equal(await p.locator('.szene, .szene-karte, #paywall, #vorschau-btn, .pro-konto, .pro-rest').count(), 0);
  return p;
});
await check('Schalter stehen auf aus, Vorschau nur auf Testseite und lokal', async () => {
  const p = await open({ hash: '' });
  const r = await p.evaluate(() => import('/js/pro-schalter.js').then((m) => [m.PRO_AN, m.SZENEN_AN, ...['deinehandschrift.com', 'www.deinehandschrift.com', 'arthursideload-star.github.io', 'test.deinehandschrift.com', 'localhost'].map(m.darfVorschau)]));
  assert.deepEqual(r, [false, false, false, false, false, true, true]);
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
for (const [g, size] of Object.entries(GROESSEN)) await check(`Paywall bis zur Testwoche, ${g}`, async () => {
  const p = await open({ size });
  await wand(p, 'arbeitsblatt');
  await p.waitForSelector('#paywall[open]');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await bild(p, `${g}-wall`);
  await p.click('[data-plan="immer"]');
  assert.match(await p.textContent('.pw-fuss'), /Weiter zur Bestellung.*49,99 €/s);
  await p.click('[data-plan="jahr"]');
  await p.click('[data-weiter]');
  assert.deepEqual(await passt(p, '#paywall'), []);
  await p.click('[data-bestellen]');
  assert.match(await p.textContent('.pw-fehlt'), /Häkchen/);
  await p.check('[data-sofort]');
  await bild(p, `${g}-kasse`);
  await p.click('[data-bestellen]');
  await p.waitForSelector('dialog.szene[data-szene="testwoche"]');
  assert.equal((await stand(p)).art, 'test');
  return p;
});
await check('Limit: sechster Export hält an, Szene, dann Paywall; Kündigen endet bei „gekündigt“', async () => {
  const p = await open();
  await p.evaluate(() => { for (let i = 0; i < 5; i++) document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf', files: 1, pages: 1, written: true } })); });
  assert.equal((await stand(p)).zahl.exporte, 5);
  await p.waitForTimeout(2200);
  if (await p.locator('dialog.szene').count()) await p.keyboard.press('Escape');
  await p.evaluate(() => document.getElementById('export-pdf').click());
  await p.locator('dialog.szene[data-szene="limit"] [data-wahl="pro"]').click();
  await p.waitForSelector('#paywall[open]');
  await p.click('[data-zu]');
  await p.evaluate(() => import('/js/pro-stand.js').then((m) => m.merken({ art: 'pro', plan: 'jahr', bis: new Date(Date.now() + 9e9).toISOString(), bezahltAm: new Date().toISOString() })));
  await p.click('#account-btn');
  await p.waitForSelector('.pro-konto');
  assert.match(await p.textContent('.pro-marke'), /Pro, 1 Jahr/);
  await bild(p, 'konto-pro');
  await p.click('[data-pro="kuendigen"]');
  await p.locator('dialog.szene[data-szene="kuendigen"] [data-wahl="kuendigen"]').click();
  await p.waitForSelector('dialog.szene[data-szene="gekuendigt"]');
  assert.equal((await stand(p)).gekuendigt, true);
  return p;
});
await check('Konto: Gratis und Für immer', async () => {
  const p = await open({ stand: { zahl: { monat: '', exporte: 0, fotos: 0 } } });
  await p.click('#account-btn');
  await p.waitForSelector('.pro-konto');
  assert.deepEqual(await passt(p, '#account-dialog'), []);
  await bild(p, 'konto-gratis');
  await p.click('#account-dialog [data-act="close"]');
  await p.evaluate(() => import('/js/pro-stand.js').then((m) => m.merken({ art: 'pro', plan: 'immer' })));
  await p.click('#account-btn');
  await p.waitForSelector('.pro-immer');
  await bild(p, 'konto-immer');
  return p;
});
const alleZeichen = (p) => p.evaluate(async () => {
  const { ALL_CHARS } = await import('/js/charset.js');
  const strich = { s: [[0, 0, 0.5, 20, -40, 0.5, 40, 0, 0.5]] };
  dispatchEvent(new CustomEvent('font-changed', { detail: { source: 'sheet', change: (f) => ({ ...f, glyphs: Object.fromEntries(ALL_CHARS.map((c) => [c, [strich]])) }) } }));
});
await check('Alle Zeichen fertig: mit Vorschau kommt die Szene und führt zum Text', async () => {
  const p = await open();
  await p.waitForTimeout(500);
  await alleZeichen(p);
  await p.locator('dialog.szene[data-szene="allezeichen"] [data-wahl="schreiben"]').click();
  await p.waitForSelector('#tab-write.active');
  assert.equal(await p.locator('#test-dialog').count(), 0);
  return p;
});
await check('Alle Zeichen fertig: ausgeschaltet kommt der Dialog wie immer', async () => {
  const p = await open({ hash: '' });
  await p.waitForTimeout(500);
  await alleZeichen(p);
  await p.waitForSelector('#test-dialog[open]');
  assert.equal(await p.locator('dialog.szene').count(), 0);
  return p;
});
await check('altes Konto: Geschenk beim Start, danach Pro bis in 30 Tagen', async () => {
  const p = await open({ stand: { og: true } });
  await p.waitForSelector('dialog.szene[data-szene="geschenk"]', { timeout: 15000 });
  await p.locator('dialog.szene button').first().click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('handschrift.pro.vorschau')).geschenk === true);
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
  await p.click('[data-weiter]');
  await p.click('[data-bestellen]');
  await p.waitForTimeout(100);
  await lies('#paywall');
  await p.click('[data-zu]');
  for (const s of [{}, { art: 'pro', plan: 'jahr', bis: '2027-05-04T00:00:00Z', bezahltAm: '2026-05-04T00:00:00Z' }]) {
    await p.evaluate((x) => import('/js/pro-stand.js').then((m) => m.merken(x)), s);
    await p.click('#account-btn');
    await p.waitForSelector('.pro-konto');
    await p.waitForTimeout(100);
    await lies('.pro-konto');
    await lies('.pro-marke');
    await p.click('#account-dialog [data-act="close"]');
  }
  if (process.env.TEXTE) console.log(deutsch.join('\n'));
  assert.deepEqual(deutsch.filter((x) => !/^allezeichen: .$/.test(x) && /[äöüß]|\d €|\b(du|dein|deine|und|nicht|ist|das|die|der|noch|jetzt|von|bis|am|im|einmal|gratis)\b/i.test(x)), []);
  return p;
});
await Promise.all(laeuft);
await browser.close();
srv.kill();
process.exit(failed ? 1 : 0);
