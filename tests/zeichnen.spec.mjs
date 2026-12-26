// Browser-Test: Schrift anlegen. Schnelltest, drei Felder, von selbst weiter, Rückgängig, Einzeln.
//   node tests/zeichnen.spec.mjs   (startet den Dev-Server selbst auf Port 4295)
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { glyphPolys } from './bots/lib/glyphs.mjs';
import { drawPolys, padGeometry } from './bots/lib/draw.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4295), BASE = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
const browser = await chromium.launch();
let failed = 0;
async function open(size = { width: 1200, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size, locale: 'de-DE' });
  await signedIn(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(BASE);
  await p.waitForFunction(() => document.body.dataset.auth === 'unlocked');
  await p.waitForSelector('#tab-font.active');
  await p.waitForTimeout(300);
  return p;
}
async function check(name, fn) {
  try {
    const p = await fn();
    assert.deepEqual(p.errors, []);
    await p.context().close();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '\n ', String(e.message).split('\n').slice(0, 6).join('\n  '));
  }
}
const cur = async (p) => (await p.locator('#cur-char').textContent()).trim();
const count = (p, c) => p.evaluate(async (c) => ((await (await import('/js/store.js')).get('font'))?.glyphs[c] || []).length, c);
// form: Jede Runde ein bisschen anders, wie von Hand. Punktgleiche Varianten legt die App zusammen (js/schriftformat.js)
const write = async (p, cells, form = 0) => {
  const g = await padGeometry(p);
  const c = await cur(p);
  for (const cell of cells) await drawPolys(p, glyphPolys(c, cell + form, 'print'), g, cell);
  return c;
};
const moved = (p, c) => p.waitForFunction((x) => document.getElementById('cur-char').textContent !== x, c, { timeout: 4500 });

await Promise.all([
  check('Drei Felder: speichert und geht von selbst weiter, Rückgängig holt alles zurück', async () => {
    const p = await open();
    assert.equal(await p.locator('#pad').getAttribute('data-cells'), '3');
    const c = await write(p, [0, 1, 2]);
    assert.equal(c, 'D');
    await moved(p, c);
    assert.equal(await count(p, 'D'), 3);
    await p.click('#pad-undo');
    assert.equal(await cur(p), 'D');
    await p.waitForTimeout(200);
    assert.equal(await count(p, 'D'), 0);
    await p.waitForTimeout(3200);
    assert.equal(await cur(p), 'D', 'nach Rückgängig nicht gleich wieder weg');
    return p;
  }),
  check('Zwei von drei Feldern: wartet; „Weiter“ speichert die zwei', async () => {
    const p = await open();
    const c = await write(p, [0, 1]);
    await p.waitForTimeout(3000);
    assert.equal(await cur(p), c);
    await p.click('#pad-save');
    await moved(p, c);
    assert.equal(await count(p, c), 2);
    return p;
  }),
  check('Einzelnes Feld leeren; ohne Haken geht nichts von selbst weiter', async () => {
    const p = await open();
    await p.uncheck('#auto-next');
    const c = await write(p, [0, 1, 2]);
    await p.waitForTimeout(3000);
    assert.equal(await cur(p), c);
    await p.locator('#pad-cells button').nth(1).click();
    await p.click('#pad-save');
    await p.waitForTimeout(300);
    assert.equal(await count(p, c), 2);
    return p;
  }),
  check('Handy: ein Feld, dreimal speichern; umschalten auf drei Felder bleibt gemerkt', async () => {
    const p = await open({ width: 390, height: 844 });
    assert.equal(await p.locator('#pad').getAttribute('data-cells'), '1');
    const c = await cur(p);
    for (let i = 0; i < 3; i++) {
      await write(p, [0], i);
      await p.click('#pad-save');
      await p.waitForTimeout(100);
    }
    await moved(p, c);
    assert.equal(await count(p, c), 3);
    await p.click('#pad-fields [data-v="row"]');
    await p.reload();
    await p.waitForSelector('#tab-write.active, #tab-font.active');
    await p.locator('.tabs [data-tab="font"]').click();
    assert.equal(await p.locator('#pad').getAttribute('data-cells'), '3');
    return p;
  }),
  check('Reiter wechseln verliert nichts', async () => {
    const p = await open();
    const c = await write(p, [0]);
    await p.click('.tabs [data-tab="write"]');
    await p.waitForTimeout(300);
    assert.equal(await count(p, c), 1);
    return p;
  }),
  check('Schnelltest: nach 14 Buchstaben steht der Satz da, danach geht es mit dem Rest weiter', async () => {
    const p = await open();
    const seen = [];
    for (let i = 0; i < 14; i++) {
      seen.push(await write(p, [0, 1, 2]));
      await p.click('#pad-save');
      await p.waitForTimeout(80);
    }
    assert.equal(seen.join(''), 'DasitmenHdchrf');
    await p.waitForSelector('#test-dialog[open]');
    await p.click('#test-dialog [data-more]');
    assert.equal(await cur(p), 'u', 'danach das Häufigste zuerst');
    return p;
  }),
]);
await browser.close();
srv.kill();
console.log(failed ? `${failed} fehlgeschlagen` : 'alles gut');
process.exit(failed ? 1 : 0);
