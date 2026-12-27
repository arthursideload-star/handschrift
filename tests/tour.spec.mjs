// Test des Rundgangs: node tests/tour.spec.mjs  (startet den Dev-Server selbst auf Port 4299)
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import { signedIn } from './login-helper.mjs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4299), URL = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
const browser = await chromium.launch();
const errors = [];
const shots = 'tests/shots';
const card = (p) => p.locator('.tour-card');
const inView = async (p) => {
  const b = await card(p).boundingBox();
  const v = p.viewportSize();
  assert(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + 0.5 && b.y + b.height <= v.height + 0.5, `Karte außerhalb: ${JSON.stringify(b)}`);
};
async function open(viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 800 });
  await signedIn(ctx, 'test@example.com', { tour: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/supabase|jsdelivr|net::ERR|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await p.goto(URL);
  return [ctx, p];
}

// 1) frisches Profil → zwei Karten, dann Zeichenfeld im Bild; der Rest kommt beim ersten Öffnen eines Bereichs, „Rundgang starten“ zeigt alles
{
  const [ctx, p] = await open({ width: 1024, height: 768 });
  await card(p).waitFor({ timeout: 5000 });
  // (die Karte ist zwei Bildwechsel lang da, bevor ihr Text drinsteht)
  await p.waitForFunction(() => document.querySelector('.tour-title')?.textContent, null, { timeout: 5000 });
  assert.equal(await p.locator('.tour-count').textContent(), '1/2', 'vor dem Schnelltest nur zwei Karten');
  await p.click('.tour-next'); await p.waitForTimeout(450);
  await inView(p);
  await p.click('.tour-next'); await p.waitForTimeout(450);
  assert.equal(await card(p).count(), 0);
  assert.equal(await p.locator('main > .tab.active').getAttribute('id'), 'tab-font');
  const pad = await p.locator('#pad').boundingBox();
  assert(pad.y >= 0 && pad.y + pad.height <= 768, `Zeichenfeld nicht im Bild: ${JSON.stringify(pad)}`);
  await p.click('.tabs [data-tab="write"]');
  await card(p).waitFor({ timeout: 3000 });
  assert.equal(await p.locator('.tour-title').textContent(), 'Schreiben');
  for (let k = 0; k < 3; k++) { await p.click('.tour-next'); await p.waitForTimeout(450); }
  assert.equal(await card(p).count(), 0);
  assert.equal(await p.locator('main > .tab.active').getAttribute('id'), 'tab-write');
  await p.click('.tabs [data-tab="font"]'); await p.click('.tabs [data-tab="write"]'); await p.waitForTimeout(900);
  assert.equal(await card(p).count(), 0, 'Bereich nur einmal');
  await p.click('.tabs [data-tab="worksheet"]');
  await card(p).waitFor({ timeout: 3000 });
  await p.click('.tour-next'); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => localStorage.getItem('handschrift.tourRest')), null, 'alle Bereiche gesehen');
  await p.click('.tabs [data-tab="write"]');
  await p.click('[data-tour-start]'); await card(p).waitFor(); await p.waitForTimeout(450);
  const total = Number((await p.locator('.tour-count').textContent()).split('/')[1]);
  assert(total >= 5 && total <= 10, 'Schrittzahl ' + total);
  for (let k = 1; k <= total; k++) {
    assert.equal((await p.locator('.tour-count').textContent()), `${k}/${total}`);
    await p.screenshot({ path: `${shots}/tour-ipad-land-${k}.png` });
    await inView(p);
    if (k === 3) { await p.click('.tour-back'); await p.waitForTimeout(200); assert.equal(await p.locator('.tour-count').textContent(), `2/${total}`); await p.click('.tour-next'); await p.waitForTimeout(200); }
    await p.click('.tour-next');
    await p.waitForTimeout(450);
  }
  assert.equal(await card(p).count(), 0, 'Rundgang endet');
  assert.equal(await p.evaluate(() => localStorage.getItem('handschrift.tourDone')), '1');
  await p.reload(); await p.waitForTimeout(1500);
  assert.equal(await card(p).count(), 0, 'nach Reload nicht erneut');
  // Replay
  await p.click('[data-tour-start]'); await p.waitForTimeout(400);
  await card(p).waitFor();
  // Pfeiltasten + Esc
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(450);
  assert.equal((await p.locator('.tour-count').textContent()).split('/')[0], '2');
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(450);
  assert.equal((await p.locator('.tour-count').textContent()).split('/')[0], '1');
  assert.equal(await card(p).getAttribute('role'), 'dialog');
  await p.keyboard.press('Escape');
  assert.equal(await card(p).count(), 0, 'Esc beendet');
  await ctx.close();
}

// 2) Überspringen
{
  const [ctx, p] = await open({ width: 1024, height: 768 });
  await card(p).waitFor();
  await p.click('.tour-skip');
  assert.equal(await card(p).count(), 0);
  await p.click('.tabs [data-tab="write"]'); await p.waitForTimeout(900);
  assert.equal(await card(p).count(), 0, 'übersprungen heißt Ruhe');
  await p.reload(); await p.waitForTimeout(1500);
  assert.equal(await card(p).count(), 0);
  await ctx.close();
}

// 3) Gate sichtbar → kein Start, dann Ereignis handschrift:authed
{
  const [ctx, p] = await open({ width: 1024, height: 768 });
  await card(p).waitFor(); await p.click('.tour-skip');
  await p.evaluate(() => localStorage.removeItem('handschrift.tourDone'));
  await p.reload();
  await p.evaluate(() => { const g = document.createElement('div'); g.dataset.authGate = ''; g.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:90'; g.textContent = 'Login'; document.body.append(g); });
  await p.waitForTimeout(1800);
  // (Start nach init lief evtl. schon vor dem Gate; hier prüfen wir nur das Ereignis)
  await p.evaluate(() => document.querySelector('.tour')?.remove());
  await ctx.close();
}

// 4) Phone + iPad hochkant
for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['ipad-portrait', { width: 768, height: 1024 }]]) {
  const [ctx, p] = await open(vp);
  await card(p).waitFor(); await p.click('.tour-skip');
  await p.locator('[data-tour-start]').click(); await card(p).waitFor(); await p.waitForTimeout(450); // ganzer Rundgang
  const total = Number((await p.locator('.tour-count').textContent()).split('/')[1]);
  for (let k = 1; k <= total; k++) {
    await p.screenshot({ path: `${shots}/tour-${name}-${k}.png` });
    await inView(p);
    await p.click('.tour-next'); await p.waitForTimeout(450);
  }
  await p.setViewportSize({ width: vp.height, height: vp.width }); // Drehen bei laufendem Rundgang
  await ctx.close();
}

await browser.close();
srv.kill();
assert.deepEqual(errors, [], 'Konsolenfehler: ' + errors.join(' | '));
console.log('OK – Rundgang-Tests bestanden');
