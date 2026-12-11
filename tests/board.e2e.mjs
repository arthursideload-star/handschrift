// Browser-Test „Foto → Handschrift“ (Playwright, vorinstalliert). Run: node tests/board.e2e.mjs [screenshot-dir]
// Startet den Dev-Server, erzeugt ein schräg fotografiertes Tafelbild und spielt den ganzen Assistenten durch:
// Foto → Ausschnitt (automatisch erkannte Ecken) → Erkennen → Prüfen (unsichere Stellen) → Handschrift (Modus Notizen).
// Die KI (/api/tafel) wird hier simuliert: geprüft wird, was die App schickt und wie sie mit Antworten und Fehlern umgeht.
// Die Erkennung auf dem Gerät (Standard, PaddleOCR im Browser) läuft echt, wenn models/ da ist (node scripts/fetch-models.mjs).
// Echte Fotos siehe tests/tafel-real/, KI mit Schlüssel siehe tests/tafel-pruefstand/.
// Optional: FONT=/pfad/schrift.json für realistischere Screenshots (sonst eine einfache Testschrift).
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { makeFont } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const PORT = 4313;
const BASE = `http://localhost:${PORT}/`;
const shots = process.argv[2] || (await mkdtemp(join(tmpdir(), 'hs-board-')));
await mkdir(shots, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), 'hs-boarddata-'));
const font = process.env.FONT ? JSON.parse(readFileSync(process.env.FONT, 'utf8')) : makeFont();

// Tafelinhalt: Zeilen mit Position (Anteil der Tafelfläche) – daraus entstehen Foto und simulierte KI-Antwort
const LINES = [
  { text: 'Energieerhaltung', html: '<u>Energieerhaltung</u>', box: [0.05, 0.05, 0.42, 0.14], size: 54 },
  { text: 'Energie kann nicht erzeugt oder vernichtet werden.', html: '• Energie kann nicht erzeugt oder vernichtet werden.', box: [0.05, 0.19, 0.6, 0.25] },
  { text: 'Sie wird nur umgewandelt.', html: '• Sie wird nur umgewandelt.', box: [0.05, 0.27, 0.34, 0.33] },
  { text: 'Merke: E_{ges} = E_{pot} + E_{kin} = konst.', html: '<span style="border:3px solid #eee;padding:4px 10px">Merke: E<sub>ges</sub> = E<sub>pot</sub> + E<sub>kin</sub> = konst.</span>', box: [0.05, 0.38, 0.55, 0.46] },
  { text: 'E_{pot} = m · g · h', html: 'E<sub>pot</sub> = m · g · h', box: [0.12, 0.52, 0.36, 0.58] },
  { text: 'E_{kin} = ½ · m · v²', html: 'E<sub>kin</sub> = ½ · m · v²', box: [0.12, 0.61, 0.36, 0.67] },
  { text: 'Form | Formel', html: 'Form&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Formel', box: [0.05, 0.74, 0.4, 0.8] },
  { text: 'Lageenergie | m · g · h', html: 'Lageenergie&nbsp;&nbsp;&nbsp;m · g · h', box: [0.05, 0.82, 0.4, 0.87] },
  { text: 'Bewegungsenergie | ½ m v²', html: 'Bewegungsenergie&nbsp;½ m v²', box: [0.05, 0.89, 0.4, 0.94] },
  { text: 'Bsp.: Fadenpendel [?schwingt?]', html: 'Bsp.: Fadenpendel schwingt', box: [0.62, 0.36, 0.95, 0.42], size: 30 },
  { text: 'h₁ → h₂ [?]', html: 'h<sub>1</sub> → h<sub>2</sub> <span style="opacity:.25">ℓ∂</span>', box: [0.62, 0.45, 0.85, 0.51], size: 30 },
];
const BLOCKS = [
  { type: 'heading', level: 1, line_ids: [1] },
  { type: 'bullet', level: 1, line_ids: [2, 3] },
  { type: 'box', level: 1, line_ids: [4] },
  { type: 'formula', level: 1, line_ids: [5, 6] },
  { type: 'table', level: 1, line_ids: [7, 8, 9], header: true },
  { type: 'example', level: 1, line_ids: [10, 11] },
];

function aiAnswer(w, h) {
  return {
    content_type: 'tafel',
    lines: LINES.map((l, i) => ({ id: i + 1, text: l.text, area: i >= 9 ? 2 : 1, box: [l.box[0] * w, l.box[1] * h, l.box[2] * w, l.box[3] * h].map(Math.round) })),
    blocks: BLOCKS.map((b) => ({ header: false, title: '', ...b })),
    notes: 'Rechts unten eine Stelle verwischt.',
    model: 'test',
    fallback: false,
    usage: { input_tokens: 9000, output_tokens: 3000 },
    quota: { used: 1, limit: 30 },
  };
}

const boardHtml = `<html><body style="margin:0;width:1600px;height:1200px;background:linear-gradient(#d9d3c4,#b8b1a0);overflow:hidden;perspective:1800px">
<div style="position:absolute;left:150px;top:170px;width:1300px;height:820px;background:#2f4a3c;border:22px solid #7a5a3a;border-radius:4px;
  transform:rotateY(14deg) rotateX(4deg) rotate(-2deg);transform-origin:50% 50%;box-shadow:0 30px 60px rgba(0,0,0,.35)">
  <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 75% 30%,rgba(255,255,255,.18),transparent 45%),linear-gradient(90deg,rgba(0,0,0,.25),transparent 40%)"></div>
  ${LINES.map((l) => `<div style="position:absolute;left:${l.box[0] * 100}%;top:${l.box[1] * 100}%;color:#f2f2ea;font:${l.size || 34}px 'Comic Sans MS','Segoe Print',cursive,sans-serif;white-space:nowrap">${l.html}</div>`).join('')}
</div></body></html>`;

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const browser = await chromium.launch();
const errors = [];
let failed = false;
const step = (msg) => console.log('•', msg);

/** Kontext mit Anmeldung, Schrift und simulierter KI. mode: 'ok' | 'limit' | 'slow' | 'off' */
async function setup(ctxOpts, api) {
  const ctx = await browser.newContext(ctxOpts);
  await signedIn(ctx);
  await ctx.route('**/api/tafel', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: { configured: api.mode !== 'off', limit: 30 } });
    const body = req.postDataJSON();
    api.requests.push(body);
    if (api.mode === 'limit') return route.fulfill({ status: 429, json: { error: 'limit', message: 'Du hast heute schon 30 Fotos erkennen lassen. Morgen geht es weiter.' } });
    if (api.mode === 'slow') await new Promise((r) => setTimeout(r, 4000));
    try {
      await route.fulfill({ json: aiAnswer(body.images[0].w, body.images[0].h) });
    } catch {
      /* abgebrochen */
    }
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE);
  await page.evaluate(
    (f) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('handschrift', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => {
          const tx = req.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(f, 'font');
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        };
      }),
    font,
  );
  await page.reload();
  await page.waitForSelector('#app-version');
  return { ctx, page };
}

const pane = (page, name) => page.locator(`.board-dialog [data-pane="${name}"]`);
async function openAndPick(page, file) {
  await page.click('#photo-btn');
  await pane(page, 'pick').waitFor({ state: 'visible' });
  await page.setInputFiles('.board-dialog input[data-file]:not([capture])', file);
  await pane(page, 'crop').waitFor({ state: 'visible', timeout: 30000 });
}

try {
  // ---- Testfoto: schräg fotografierte grüne Tafel mit Lichtfleck
  const shotCtx = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
  const sp = await shotCtx.newPage();
  await sp.setContent(boardHtml);
  const photoFile = join(dir, 'tafel.jpg');
  await sp.screenshot({ path: photoFile, type: 'jpeg', quality: 85 });
  await shotCtx.close();

  // =========================================================== Desktop: kompletter Ablauf
  const api = { mode: 'ok', requests: [] };
  const { ctx, page } = await setup({ viewport: { width: 1366, height: 900 } }, api);
  step('Dialog öffnen, Foto wählen');
  await page.fill('#text', '');
  await page.click('#photo-btn');
  await pane(page, 'pick').waitFor({ state: 'visible' });
  await page.screenshot({ path: join(shots, '1-foto.png') });
  await page.setInputFiles('.board-dialog input[data-file]:not([capture])', photoFile);
  await pane(page, 'crop').waitFor({ state: 'visible', timeout: 30000 });
  const info = await page.textContent('.board-dialog [data-crop-info]');
  step('Ausschnitt: ' + info);
  assert.match(info, /Grüne Tafel erkannt/);
  assert.equal(await page.locator('.board-dialog .bd-handle').count(), 4);
  // Standard: kostenlose Erkennung auf dem Gerät; die KI nur, wenn man sie wählt
  await page.waitForFunction(() => !document.querySelector('.board-dialog [data-method] button[data-v="ai"]').disabled);
  assert.equal(await page.getAttribute('.board-dialog [data-method] button[data-v="device"]', 'class'), 'on');
  assert.match(await page.textContent('.board-dialog [data-method-hint]'), /Kostenlos und ohne Upload/);
  await page.click('.board-dialog [data-method] button[data-v="ai"]');
  assert.equal(await page.getAttribute('.board-dialog [data-method] button[data-v="ai"]', 'class'), 'on');
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(shots, '2-ausschnitt.png') });

  step('Ecke per Tastatur verschieben, dann zurück auf erkannte Ecken');
  const before = await page.getAttribute('.board-dialog [data-quad] polygon', 'points');
  await page.focus('.board-dialog .bd-handle[data-i="0"]');
  await page.keyboard.press('ArrowLeft');
  assert.notEqual(await page.getAttribute('.board-dialog [data-quad] polygon', 'points'), before);
  await page.click('.board-dialog [data-act="detected"]');
  assert.equal(await page.getAttribute('.board-dialog [data-quad] polygon', 'points'), before);

  step('Erkennen (KI simuliert)');
  await page.click('.board-dialog [data-act="run"]');
  await pane(page, 'review').waitFor({ state: 'visible', timeout: 60000 });
  assert.equal(api.requests.length, 1);
  const sent = api.requests[0];
  assert.ok(sent.images.length >= 1 && sent.images.length <= 5, 'Bildanzahl ' + sent.images.length);
  assert.equal(sent.board, 'green');
  for (const im of sent.images) {
    assert.equal(im.media_type, 'image/jpeg');
    assert.ok(im.w <= 2576 && im.h <= 2576, `Bildgröße ${im.w}×${im.h}`);
    assert.ok(Math.ceil(im.w / 28) * Math.ceil(im.h / 28) <= 4784, `Bild-Tokens ${im.w}×${im.h}`);
    assert.ok(im.data.length < 5 * 1024 * 1024 * 1.34, 'Bild unter 5 MB');
  }
  step(`gesendet: ${sent.images.map((im) => `${im.w}×${im.h} (${Math.round((im.data.length * 0.75) / 1024)} KB)`).join(', ')}`);

  const summary = await page.textContent('.board-dialog [data-summary]');
  step('Prüfen: ' + summary);
  assert.match(summary, /^11 Zeilen erkannt · 1 unsicher · 1 unleserlich/);
  assert.match(await page.textContent('.board-dialog [data-notes]'), /verwischt/);
  assert.equal(await page.locator('.board-dialog [data-unsure] li').count(), 2);
  const preview = await page.textContent('.board-dialog [data-preview]');
  for (const l of ['Energieerhaltung', 'Merke:', 'Lageenergie', 'Fadenpendel']) assert.ok(preview.includes(l), l);
  assert.equal(await page.locator('.board-dialog [data-preview] .pv-table tr').count(), 3);
  assert.equal(await page.locator('.board-dialog [data-preview] .pv-box').count(), 1);
  assert.equal(await page.locator('.board-dialog [data-preview] .pv-formula').count(), 1);
  assert.equal(await page.locator('.board-dialog [data-preview] .pv-h1').count(), 1);

  step('Zeile im Foto zeigen');
  await page.click('.board-dialog [data-preview] .pv-h1');
  assert.equal(await page.isVisible('.board-dialog [data-hl]'), true);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(shots, '3-pruefen.png') });

  step('Unsichere Stellen klären');
  // 1. Vorschlag übernehmen
  await page.click('.board-dialog [data-unsure] li:first-child [data-act="ok"]');
  assert.equal(await page.locator('.board-dialog [data-unsure] li').count(), 1);
  // 2. unleserliche Stelle: Text selbst eintragen
  await page.fill('.board-dialog [data-unsure] li:first-child .bd-fix', 'ℓ');
  await page.press('.board-dialog [data-unsure] li:first-child .bd-fix', 'Enter');
  assert.equal(await page.isVisible('.board-dialog [data-unsure-box]'), false);
  assert.match(await page.textContent('.board-dialog [data-summary]'), /keine unsicheren Stellen/);

  step('Text bearbeiten');
  await page.click('.board-dialog [data-view] button[data-v="edit"]');
  const markup = await page.inputValue('.board-dialog [data-markup]');
  assert.match(markup, /^# Energieerhaltung/);
  assert.match(markup, /Fadenpendel schwingt$/m);
  assert.match(markup, /h₁ → h₂ ℓ/);
  await page.fill('.board-dialog [data-markup]', markup.replace('Sie wird nur umgewandelt.', 'Sie wird nur umgewandelt (Energieformen).'));
  await page.click('.board-dialog [data-view] button[data-v="layout"]');
  assert.match(await page.textContent('.board-dialog [data-preview]'), /Energieformen/);

  step('In Handschrift umwandeln');
  await page.click('.board-dialog [data-act="done"]');
  await page.waitForFunction(() => !document.querySelector('.board-dialog').open);
  const text = await page.inputValue('#text');
  assert.match(text, /^# Energieerhaltung/);
  assert.match(text, /Energieformen/);
  assert.equal(await page.getAttribute('#set-writemode button[data-v="notes"]', 'class'), 'on');
  assert.equal(await page.isVisible('#notes-help'), true);
  await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, '4-handschrift.png'), fullPage: true });
  await page.locator('#pages canvas').first().screenshot({ path: join(shots, '4-seite1.png') });
  step(`Seiten: ${await page.locator('#pages canvas').count()} · ${await page.textContent('#page-info')}`);

  step('Umschalten Fließtext ↔ Notizen');
  await page.click('#set-writemode button[data-v="text"]');
  assert.equal(await page.isVisible('#notes-help'), false);
  await page.click('#set-writemode button[data-v="notes"]');

  step('Zweites Foto anhängen');
  await openAndPick(page, photoFile);
  await page.click('.board-dialog [data-act="run"]');
  await pane(page, 'review').waitFor({ state: 'visible', timeout: 60000 });
  assert.equal(await page.isVisible('.board-dialog [data-append-wrap]'), true);
  await page.check('.board-dialog [data-append]');
  await page.click('.board-dialog [data-act="accept-all"]');
  await page.click('.board-dialog [data-act="done"]');
  await page.waitForFunction(() => !document.querySelector('.board-dialog').open);
  assert.equal((await page.inputValue('#text')).match(/# Energieerhaltung/g).length, 2);

  step('Abbrechen während der Erkennung');
  api.mode = 'slow';
  await openAndPick(page, photoFile);
  await page.click('.board-dialog [data-act="run"]');
  await page.waitForSelector('.board-dialog [data-progress] li[data-i="1"][data-state="active"]');
  await page.waitForTimeout(1300);
  assert.match(await page.textContent('.board-dialog [data-progress] li[data-i="1"] .bd-step-extra'), /\d s/);
  await page.screenshot({ path: join(shots, '5-erkennen.png') });
  await page.click('.board-dialog [data-act="cancel"]');
  await pane(page, 'crop').waitFor({ state: 'visible' });
  await page.waitForTimeout(4200); // späte Antwort darf nichts mehr auslösen
  assert.equal(await pane(page, 'crop').isVisible(), true);

  step('Fehler: Tageslimit');
  api.mode = 'limit';
  await page.click('.board-dialog [data-act="run"]');
  await page.waitForSelector('.board-dialog [data-error]:not([hidden])');
  assert.match(await page.textContent('.board-dialog [data-error]'), /30 Fotos/);
  assert.equal(await page.isVisible('.board-dialog [data-act="retry"]'), false);
  assert.equal(await page.isVisible('.board-dialog [data-act="device"]'), true);
  await page.screenshot({ path: join(shots, '6-fehler.png') });
  await page.click('.board-dialog [data-act="cancel"]');
  await pane(page, 'crop').waitFor({ state: 'visible' });
  await page.click('.board-dialog [data-act="close"]');
  assert.equal(await page.evaluate(() => document.querySelector('.board-dialog').open), false);
  await ctx.close();

  // =========================================================== KI nicht eingerichtet
  step('KI nicht eingerichtet → nur die Erkennung auf dem Gerät');
  const apiOff = { mode: 'off', requests: [] };
  const off = await setup({ viewport: { width: 1280, height: 860 } }, apiOff);
  await openAndPick(off.page, photoFile);
  await off.page.waitForFunction(() => document.querySelector('.board-dialog [data-method] button[data-v="ai"]').disabled);
  assert.equal(await off.page.getAttribute('.board-dialog [data-method] button[data-v="device"]', 'class'), 'on');
  assert.match(await off.page.textContent('.board-dialog [data-method-hint]'), /Kostenlos und ohne Upload/);
  await off.ctx.close();

  // =========================================================== Erkennung auf dem Gerät (echt)
  if (existsSync(new URL('../models/ppocrv6-small-rec.onnx', import.meta.url))) {
    step('Erkennung auf dem Gerät: PaddleOCR im Browser, Modelle von der eigenen Seite');
    const apiDev = { mode: 'ok', requests: [] };
    const dv = await setup({ viewport: { width: 1366, height: 900 } }, apiDev);
    const foreign = [];
    dv.page.on('request', (r) => /jsdelivr|huggingface/.test(r.url()) && /onnx|ort[.-]/.test(r.url()) && foreign.push(r.url()));
    await openAndPick(dv.page, photoFile);
    assert.equal(await dv.page.getAttribute('.board-dialog [data-method] button[data-v="device"]', 'class'), 'on');
    // Vorladen beim Ecken-Prüfen (nur Download + Speichern)
    await dv.page.waitForFunction(() => /geladen –/.test(document.querySelector('.board-dialog [data-ocr-load]')?.textContent || ''), null, { timeout: 120000 });
    const t0 = Date.now();
    await dv.page.click('.board-dialog [data-act="run"]');
    await pane(dv.page, 'review').waitFor({ state: 'visible', timeout: 180000 });
    step(`erkannt in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${await dv.page.textContent('.board-dialog [data-summary]')}`);
    assert.equal(apiDev.requests.length, 0, 'nichts an den Server geschickt');
    assert.deepEqual(foreign, [], 'Modelle kamen von der eigenen Seite');
    assert.match(await dv.page.textContent('.board-dialog [data-notes]'), /Erkannt auf dem Gerät \(kostenlos/);
    // der zweite, genauere Erkenner hat mitgelesen (sonst stünde hier ein Hinweis)
    assert.doesNotMatch(await dv.page.textContent('.board-dialog [data-notes]'), /zweite Erkenner/);
    await dv.page.click('.board-dialog [data-view] button[data-v="edit"]');
    const md = await dv.page.inputValue('.board-dialog [data-markup]');
    step('erkannt: ' + md.replace(/\n/g, ' ⏎ ').slice(0, 160));
    for (const w of ['Energieerhaltung', 'umgewandelt', 'Fadenpendel']) assert.ok(md.includes(w), `„${w}“ erkannt`);
    await dv.page.screenshot({ path: join(shots, '7-geraet-pruefen.png') });
    // zweites Mal: alles aus dem Browser-Speicher, kein Download
    await dv.page.click('.board-dialog [data-act="back-crop"]');
    await dv.page.click('.board-dialog [data-act="run"]');
    await pane(dv.page, 'review').waitFor({ state: 'visible', timeout: 180000 });
    assert.equal(await dv.page.evaluate(async () => (await caches.open('ocr-modelle-v1')).keys().then((k) => k.length)), 5, 'fünf Dateien im Speicher (Laufzeit-Code, WebAssembly, Detektor, zwei Erkenner)');
    assert.doesNotMatch(await dv.page.textContent('.board-dialog [data-notes]'), /zweite Erkenner/);
    await dv.ctx.close();
  } else step('Erkennung auf dem Gerät übersprungen: models/ fehlt (node scripts/fetch-models.mjs)');

  // =========================================================== Handy + Tablet
  for (const [name, dev] of [
    ['iphone', devices['iPhone 13']],
    ['ipad', devices['iPad (gen 7)']],
  ]) {
    step(`${name}: Ablauf`);
    const a = { mode: 'ok', requests: [] };
    const m = await setup({ ...dev }, a);
    await m.page.click('[data-tab="write"]').catch(() => {});
    await m.page.click('#photo-btn');
    await pane(m.page, 'pick').waitFor({ state: 'visible' });
    await m.page.screenshot({ path: join(shots, `${name}-1-foto.png`) });
    await m.page.setInputFiles('.board-dialog input[data-file]:not([capture])', photoFile);
    await pane(m.page, 'crop').waitFor({ state: 'visible', timeout: 30000 });
    await m.page.waitForTimeout(200);
    await m.page.screenshot({ path: join(shots, `${name}-2-ausschnitt.png`) });
    // Ecken müssen im sichtbaren Bereich liegen und groß genug zum Tippen sein
    for (const h of await m.page.locator('.board-dialog .bd-handle').all()) {
      const b = await h.boundingBox();
      assert.ok(b.width >= 44 && b.height >= 44, 'Griff zu klein');
      assert.ok(b.x + b.width / 2 >= 0 && b.x + b.width / 2 <= dev.viewport.width, 'Griff außerhalb');
    }
    // Ziehen mit dem Finger (Pointer-Ereignisse)
    const h0 = await m.page.locator('.board-dialog .bd-handle[data-i="2"]').boundingBox();
    const p0 = await m.page.getAttribute('.board-dialog [data-quad] polygon', 'points');
    await m.page.mouse.move(h0.x + 22, h0.y + 22);
    await m.page.mouse.down();
    await m.page.mouse.move(h0.x + 2, h0.y - 10, { steps: 4 });
    await m.page.mouse.up();
    assert.notEqual(await m.page.getAttribute('.board-dialog [data-quad] polygon', 'points'), p0);
    await m.page.click('.board-dialog [data-act="detected"]');
    await m.page.waitForFunction(() => !document.querySelector('.board-dialog [data-method] button[data-v="ai"]').disabled);
    await m.page.click('.board-dialog [data-method] button[data-v="ai"]');
    await m.page.click('.board-dialog [data-act="run"]');
    await pane(m.page, 'review').waitFor({ state: 'visible', timeout: 60000 });
    await m.page.waitForTimeout(250);
    await m.page.screenshot({ path: join(shots, `${name}-3-pruefen.png`) });
    // weiter unten in der Gliederung tippen: das Foto bleibt oben sichtbar und zeigt die Zeile
    await m.page.locator('.board-dialog [data-preview] .pv-table').scrollIntoViewIfNeeded();
    await m.page.locator('.board-dialog [data-preview] .pv-table').click();
    await m.page.waitForTimeout(300);
    const hl = await m.page.locator('.board-dialog [data-hl]').boundingBox();
    assert.ok(hl && hl.y >= 0 && hl.y + hl.height <= dev.viewport.height, 'markierte Zeile im Foto nicht sichtbar');
    await m.page.screenshot({ path: join(shots, `${name}-3b-pruefen-unten.png`) });
    // der Knopf „In Handschrift umwandeln“ muss ohne Scrollen erreichbar sein
    const done = await m.page.locator('.board-dialog [data-act="done"]').boundingBox();
    assert.ok(done.y + done.height <= dev.viewport.height + 1, 'Umwandeln-Knopf nicht sichtbar');
    // keine waagerechte Scrollleiste im Dialog
    assert.equal(await m.page.evaluate(() => { const p = document.querySelector('.board-dialog [data-pane="review"]'); return p.scrollWidth <= p.clientWidth + 1; }), true, 'waagerecht scrollbar');
    await m.page.click('.board-dialog [data-act="done"]');
    await m.page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0);
    await m.page.waitForTimeout(300);
    await m.page.screenshot({ path: join(shots, `${name}-4-handschrift.png`) });
    await m.ctx.close();
  }

  assert.deepEqual(errors, [], 'keine Konsolenfehler: ' + errors.join(' | '));
  console.log('✅ Foto → Handschrift bestanden. Screenshots:', shots);
} catch (err) {
  failed = true;
  console.error('❌', err);
  if (errors.length) console.error('Konsolenfehler:', errors.join(' | '));
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
