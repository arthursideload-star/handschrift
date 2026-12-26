// Browser-Test: Text-Links, Demo, Zurückholen, Zeichen nachzeichnen, Rückfrage, Englisch.
//   node tests/links.spec.mjs   (startet den Dev-Server selbst auf Port 4297, braucht Playwright, kein echtes Konto)
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { buildFont } from './bots/lib/glyphs.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4297), BASE = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
const browser = await chromium.launch();
const full = buildFont({ variants: 1 });
let failed = 0;

const link = (text, form) => `#text=${encodeURIComponent(text)}${form ? `&form=${form}` : ''}`;
const ready = (p) => p.waitForFunction(() => document.documentElement.dataset.appReady === '1');
async function open({ url = '', user = true, stored = {}, font = full, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 850 }, locale: 'de-DE' });
  if (user) await signedIn(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000); // nur eine Obergrenze: alle Schritte warten auf Zustände
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`${BASE}impressum.html`);
  await p.evaluate(async ({ stored, font }) => {
    for (const [k, v] of Object.entries(stored)) localStorage.setItem(k, v);
    if (font) await (await import('/js/store.js')).set('font', font);
  }, { stored, font: user ? font : null });
  if (init) await ctx.addInitScript(init);
  await p.goto(BASE + url);
  if (user) await ready(p);
  else await p.waitForSelector(url.startsWith('en/') ? '.demo-text' : '#lp-demo textarea'); // Demo ist aufgebaut
  return p;
}
async function check(name, fn) {
  try {
    const p = await fn();
    assert.deepEqual(p?.errors || [], []);
    await p?.context().close();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '\n ', String(e.message).split('\n').slice(0, 6).join('\n  '));
  }
}
const active = (p) => p.evaluate(() => document.querySelector('.tab.active').id);
const ls = (p, k) => p.evaluate((x) => localStorage.getItem(x), k);
async function draw(p) {
  const r = await p.locator('#pad').boundingBox();
  await p.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.45);
  await p.mouse.down();
  await p.mouse.move(r.x + r.width * 0.45, r.y + r.height * 0.6, { steps: 6 });
  await p.mouse.up();
  await p.locator('#tab-font .btn.primary', { hasText: /Speichern|Weiter/ }).click();
  await p.waitForTimeout(350);
}
const TABLE = '| A | B |\n|---|---|\n| 1 | 2 |';

await Promise.all([
  check('Englische Seite → App: Sprache und Text bleiben', async () => {
    const p = await open({ user: false, url: 'en/math' });
    await p.locator('.demo-cta').click();
    await p.waitForSelector('#lp-demo textarea');
    assert.equal(await p.evaluate(() => document.documentElement.lang), 'en');
    assert.match(await p.inputValue('#lp-demo textarea'), /frac/);
    assert.ok(!p.url().includes('text='));
    return p;
  }),
  check('Tabellen-Link ohne Konto: Demo zeigt ihn, nach dem Anmelden ist er in der Tabelle', async () => {
    const p = await open({ user: false, url: link(TABLE, 'tabelle') });
    assert.equal(await p.inputValue('#lp-demo textarea'), TABLE);
    await p.click('.demo-cta');
    await signedIn(p.context());
    await p.goto(BASE);
    await ready(p);
    assert.equal(await active(p), 'tab-font'); // noch keine Schrift
    await p.click('.tabs [data-tab="write"]');
    assert.equal(await active(p), 'tab-table');
    assert.equal(await p.inputValue('#table-text'), TABLE);
    return p;
  }),
  check('Demo: unveränderter Beispielsatz ersetzt keinen gespeicherten Text, eigener Text kommt mit', async () => {
    const p = await open({ user: false, stored: { 'handschrift.text': 'MEIN LANGER TEXT' } });
    await p.click('.demo-cta');
    assert.equal(await ls(p, 'handschrift.text'), 'MEIN LANGER TEXT');
    assert.equal(await ls(p, 'handschrift.link'), null);
    await p.fill('#lp-demo textarea', 'Selbst getippt');
    await p.click('.demo-cta');
    assert.match(await ls(p, 'handschrift.link'), /Selbst getippt/);
    return p;
  }),
  check('Link ersetzt Text, alter Text lässt sich zurückholen', async () => {
    const p = await open({ stored: { 'handschrift.text': 'MEIN LANGER TEXT' }, url: link('Neu aus dem Link') });
    assert.equal(await p.inputValue('#text'), 'Neu aus dem Link');
    await p.locator('#suggest button', { hasText: 'Alten Text' }).click();
    assert.equal(await p.inputValue('#text'), 'MEIN LANGER TEXT');
    assert.equal(await ls(p, 'handschrift.text'), 'MEIN LANGER TEXT');
    return p;
  }),
  check('Tabellen-Link und „Als Tabelle schreiben“: alte Tabelle lässt sich zurückholen', async () => {
    const p = await open({ stored: { 'handschrift.table': 'ALT | WICHTIG\n1 | 2', 'handschrift.table.title': 'Alt', 'handschrift.text': TABLE }, url: link('NEU | X\n3 | 4', 'tabelle') });
    const undo = p.locator('#tab-table .suggest button', { hasText: 'Alten Text' });
    assert.match(await p.inputValue('#table-text'), /NEU/);
    await undo.click();
    assert.match(await p.inputValue('#table-text'), /WICHTIG/);
    assert.equal(await p.inputValue('#table-title'), 'Alt');
    await p.click('#set-writemode [data-v="text"]');
    await p.evaluate(() => document.getElementById('text').dispatchEvent(new Event('paste')));
    await p.locator('#suggest button', { hasText: 'Als Tabelle' }).click();
    assert.equal(await p.inputValue('#table-text'), TABLE);
    await undo.click();
    assert.match(await p.inputValue('#table-text'), /WICHTIG/);
    return p;
  }),
  check('Link mit Form speichert keine Einstellungen und übersteht das Neuladen durch den Abgleich', async () => {
    const p = await open({ url: link('# Titel\n- eins', 'notizen') });
    await p.waitForTimeout(900);
    const notes = () => p.locator('#set-writemode [data-v="notes"]').getAttribute('aria-pressed');
    assert.equal(await notes(), 'true');
    assert.notEqual(await p.evaluate(async () => (await (await import('/js/store.js')).get('settings'))?.writeMode), 'notes');
    await p.reload();
    await ready(p);
    assert.equal(await notes(), 'true');
    return p;
  }),
  check('Schreibschrift: fehlende Ziffern landen in der Druckschrift, danach zurück zum Text', async () => {
    const font = structuredClone(full);
    for (const c of ['5', '7']) delete font.glyphs[c];
    font.cursive = { glyphs: { a: full.glyphs.a, b: full.glyphs.b } };
    const p = await open({ font, stored: { 'handschrift.text': 'ab 57' } });
    await p.locator('#tab-write [data-script] button', { hasText: 'Schreibschrift' }).click();
    await p.click('[data-draw-all]');
    await draw(p);
    await draw(p);
    assert.equal(await active(p), 'tab-write');
    const f = await p.evaluate(async () => (await import('/js/store.js')).get('font'));
    assert.ok(f.glyphs['5'] && f.glyphs['7'], 'in der Druckschrift');
    assert.ok(!f.cursive.glyphs['5'], 'nicht in der Schreibschrift');
    return p;
  }),
  check('Rückfrage: nicht beim leeren Schreibblatt, aber nach einem echten Export', async () => {
    const p = await open();
    await p.click('.tabs [data-tab="font"]');
    await p.locator('.sheet-panel summary').click();
    await Promise.all([p.waitForEvent('download'), p.click('.sheet-panel [data-act="pdf"]')]);
    await p.waitForTimeout(2000);
    assert.equal(await p.locator('#fb-card').count(), 0);
    await p.click('.tabs [data-tab="write"]');
    await Promise.all([p.waitForEvent('download'), p.click('#export-pdf')]);
    await p.waitForSelector('#fb-card');
    await p.click('.tabs [data-tab="worksheet"]');
    assert.equal(await p.locator('#fb-card').count(), 0, 'verschwindet beim Wechsel');
    return p;
  }),
  check('Bösartiger Link friert die App nicht ein', async () => {
    const t0 = Date.now();
    const p = await open({ url: link('\\frac{'.repeat(20000)) });
    assert.ok(Date.now() - t0 < 9000, `${Date.now() - t0} ms`);
    return p;
  }),
]);

await browser.close();
srv.kill();
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : 'Alles ok');
process.exit(failed ? 1 : 0);
