// Browser test for several GoodNotes templates (Playwright, preinstalled).
// Run: node tests/e2e.mjs [screenshot-dir]
// Starts the dev server itself, builds .goodnotes fixtures, drives the app and checks
// the exported files with the app's own GoodNotes reader.
import { spawn } from 'node:child_process';
import { signedIn } from './login-helper.mjs';
import { mkdtemp, writeFile, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { makeTemplate, appPaperPdf, foreignPaperPdf, makeFont } from './fixtures.mjs';
import { analyzeTemplate, readNotebook } from '../js/goodnotes.js';
import { readZip } from '../js/zip.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = Number(process.env.E2E_PORT) || 4311;
const BASE = `http://localhost:${PORT}/`;
const shots = process.argv[2] || (await mkdtemp(join(tmpdir(), 'hs-shots-')));
await mkdir(shots, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), 'hs-tpl-'));
const A4 = { w: 210, h: 297 };
const STD = { w: 210, h: 280 };

// ---- fixtures: one template per paper; "Gepunktet" in GoodNotes Standard size
const files = {
  'Notizbuch.goodnotes': await makeTemplate({ pdf: foreignPaperPdf('grid', { step: 5, offset: 1 }), pageMm: A4 }), // old single template (kariert)
  'Liniert.goodnotes': await makeTemplate({ pdf: foreignPaperPdf('lines', { step: 8, top: 32 }), pageMm: A4 }),
  'Gepunktet.goodnotes': await makeTemplate({ pdf: await appPaperPdf('punkte', STD), pageMm: STD }),
  'Leer.goodnotes': await makeTemplate({ pdf: await appPaperPdf('leer', A4), pageMm: A4 }),
  'Cornell Notizen.goodnotes': await makeTemplate({ pdf: foreignPaperPdf('cornell', { step: 7, top: 30 }), pageMm: A4 }),
};
for (const [n, b] of Object.entries(files)) await writeFile(join(dir, n), b);

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const browser = await chromium.launch();
const errors = [];
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  await signedIn(ctx);
  await ctx.addInitScript(() => {
    // force plain downloads instead of the share sheet
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());

  const step = (msg) => console.log('•', msg);
  const idb = (fn, arg) => page.evaluate(
    ([src, a]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('handschrift', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          const r = new Function('st', 'a', src)(st, a);
          tx.oncomplete = () => resolve(r && r.result !== undefined ? r.result : null);
          tx.onerror = () => reject(tx.error);
        };
      }),
    [fn, arg],
  );

  // ---- seed: font + OLD single template (version 1) → migration
  await page.goto(BASE);
  const oldBuf = [...files['Notizbuch.goodnotes']];
  await idb(
    `st.put(a.font, 'font');
     st.put({ ...a.settings }, 'settings');
     st.put({ name: 'Notizbuch.goodnotes', buffer: new Uint8Array(a.buf).buffer }, 'gnTemplate');`,
    { font: makeFont(), buf: oldBuf, settings: { paper: 'liniert' } },
  );
  await page.reload();
  await page.waitForSelector('#app-version');
  assert.match(await page.textContent('#app-version'), /\d+/);
  step('migration of the old single template');
  await page.click('[data-tab="gn"]');
  await page.waitForSelector('#gn-list .gn-item');
  let names = await page.$$eval('#gn-list .gn-name', (els) => els.map((e) => e.value));
  assert.deepEqual(names, ['Kariert']);
  assert.equal(await page.$eval('#gn-list .gn-item', (e) => e.classList.contains('is-default')), true);
  assert.equal(await page.$eval('#gn-list .gn-kind', (e) => e.value), 'kariert');
  const stored = await idb(`return st.get('gnTemplate');`);
  assert.equal(stored.version, 2);
  assert.equal(stored.items[0].id, 'legacy');
  assert.equal(stored.items[0].kind, 'kariert');
  await page.screenshot({ path: join(shots, '01-migriert.png') });

  step('add four templates at once (multi-select)');
  await page.setInputFiles('#gn-template', ['Liniert.goodnotes', 'Gepunktet.goodnotes', 'Leer.goodnotes', 'Cornell Notizen.goodnotes'].map((n) => join(dir, n)));
  await page.waitForFunction(() => document.querySelectorAll('#gn-list .gn-item').length === 5);
  names = await page.$$eval('#gn-list .gn-name', (els) => els.map((e) => e.value));
  assert.deepEqual(names, ['Kariert', 'Liniert', 'Gepunktet', 'Leer', 'Cornell Notizen']);
  const kinds = await page.$$eval('#gn-list .gn-kind', (els) => els.map((e) => e.value));
  assert.deepEqual(kinds, ['kariert', 'liniert', 'gepunktet', 'leer', 'cornell']);
  const meta = await page.$$eval('#gn-list .gn-item-meta', (els) => els.map((e) => e.textContent));
  assert.match(meta[2], /210 × 280 mm/);
  assert.match(meta[2], /Punkte 5 mm/);
  assert.match(meta[0], /Kästchen 5 mm/);
  assert.match(meta[4], /Cornell/);
  await page.screenshot({ path: join(shots, '02-fuenf-vorlagen.png'), fullPage: true });

  step('rename, change kind, set Standard, delete');
  const item = (i) => `#gn-list .gn-item:nth-child(${i})`;
  await page.fill(`${item(1)} .gn-name`, 'Mathe kariert');
  await page.press(`${item(1)} .gn-name`, 'Enter');
  await page.$eval(`${item(1)} .gn-name`, (e) => e.dispatchEvent(new Event('change', { bubbles: true })));
  await page.click(`${item(2)} .gn-default`);
  await page.waitForFunction(() => document.querySelector('#gn-list .gn-item:nth-child(2)').classList.contains('is-default'));
  assert.equal(await page.$eval(item(1), (e) => e.classList.contains('is-default')), false);
  await page.selectOption(`${item(5)} .gn-kind`, 'liniert');
  await page.selectOption(`${item(5)} .gn-kind`, 'cornell');
  await page.click(`${item(4)} .gn-del`); // "Leer"
  await page.waitForFunction(() => document.querySelectorAll('#gn-list .gn-item').length === 4);

  step('reload: everything persisted');
  await page.reload();
  await page.click('[data-tab="gn"]');
  await page.waitForFunction(() => document.querySelectorAll('#gn-list .gn-item').length === 4);
  names = await page.$$eval('#gn-list .gn-name', (els) => els.map((e) => e.value));
  assert.deepEqual(names, ['Mathe kariert', 'Liniert', 'Gepunktet', 'Cornell Notizen']);
  assert.equal(await page.$eval(item(2), (e) => e.classList.contains('is-default')), true);

  // ---- exports
  const download = async (selector) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(selector)]);
    const path = join(dir, dl.suggestedFilename());
    await dl.saveAs(path);
    return new Uint8Array(await readFile(path));
  };
  const setPaper = async (key) => {
    await page.selectOption('#set-paper', key);
    await page.waitForTimeout(150);
  };
  const checkGn = async (bytes, expKind, expPage, label) => {
    const nb = await readNotebook(bytes.buffer);
    assert.ok(nb.pages[0].strokes.length > 20, `${label}: strokes`);
    const tpl = await analyzeTemplate(bytes.buffer);
    assert.ok(Math.abs(tpl.pageMm.w - expPage.w) < 0.5 && Math.abs(tpl.pageMm.h - expPage.h) < 0.5, `${label}: page ${JSON.stringify(tpl.pageMm)}`);
    if (expKind) assert.equal(tpl.paperGeo && tpl.paperGeo.kind, expKind, `${label}: paper ${JSON.stringify(tpl.paperGeo)}`);
    return tpl;
  };

  await page.click('[data-tab="write"]');
  await page.fill('#text', 'Hallo! Das ist ein Test auf kariertem Papier. Die Grundlinien sollen auf den Linien liegen, auch in der zweiten und dritten Zeile.');
  assert.equal(await page.isVisible('[data-gn-pick="write"]'), true);

  step('keep background OFF: chosen paper goes into the .goodnotes file');
  for (const [key, kind, pg, tplName] of [
    ['kariert', 'grid', A4, 'Mathe kariert'],
    ['liniert', 'lines', A4, 'Liniert'],
    ['punkte', 'dots', STD, 'Gepunktet'],
    ['leer', 'blank', A4, 'Liniert'], // no "Leer" any more → Standard (Liniert)
    ['cornell', 'lines', A4, 'Cornell Notizen'],
  ]) {
    await setPaper(key);
    const label = await page.$eval('[data-gn-pick="write"]', (s) => s.options[s.selectedIndex].text);
    assert.match(label, new RegExp(`^Auto: ${tplName}$`), `${key}: auto pick ${label}`);
    const bytes = await download('#export-gn');
    const tpl = await checkGn(bytes, kind, pg, key);
    if (key === 'cornell') assert.equal(tpl.paperGeo.cornell, true);
    await writeFile(join(shots, `10-papier-${key}.png`), await download('#export-png'));
  }

  step('own template choice wins over the automatic one and is remembered');
  await setPaper('kariert');
  const ids = await page.$$eval('[data-gn-pick="write"] option', (o) => o.map((x) => [x.value, x.textContent]));
  const dotsId = ids.find(([, t]) => /Gepunktet/.test(t))[0];
  await page.selectOption('[data-gn-pick="write"]', dotsId);
  let bytes = await download('#export-gn');
  await checkGn(bytes, 'grid', STD, 'kariert paper on dotted template');
  await page.waitForTimeout(500); // settings are saved debounced (300 ms)
  assert.equal((await idb(`return st.get('settings');`)).gnPick.write, dotsId);
  await page.reload();
  await page.waitForSelector('[data-gn-pick="write"]:not([hidden])');
  assert.equal(await page.$eval('[data-gn-pick="write"]', (s) => s.value), dotsId);
  await page.selectOption('[data-gn-pick="write"]', 'auto');

  step('keep background ON: template paper stays, text on its ruling');
  await page.click('[data-tab="gn"]');
  await page.check('#set-keep-bg');
  await page.click('[data-tab="write"]');
  await page.selectOption('#set-format', 'vorlage'); // write on the template's own page (the export itself no longer switches the format)
  for (const [key, srcName, kind] of [
    ['kariert', 'Notizbuch.goodnotes', 'grid'],
    ['liniert', 'Liniert.goodnotes', 'lines'],
    ['punkte', 'Gepunktet.goodnotes', 'dots'],
    ['cornell', 'Cornell Notizen.goodnotes', 'lines'],
  ]) {
    await setPaper(key);
    assert.equal(await page.isVisible('#paper-from-tpl'), true, `${key}: hint visible`);
    bytes = await download('#export-gn');
    await checkGn(bytes, kind, srcName === 'Gepunktet.goodnotes' ? STD : A4, `${key} keep`);
    const outPdf = (await readZip(bytes.buffer)).find((e) => e.name.startsWith('attachments/')).data;
    const srcPdf = (await readZip(files[srcName].buffer)).find((e) => e.name.startsWith('attachments/')).data;
    assert.deepEqual(Buffer.from(outPdf), Buffer.from(srcPdf), `${key}: template PDF unchanged`);
    await writeFile(join(shots, `20-vorlagenpapier-${key}.png`), await download('#export-png'));
  }
  await page.click('[data-tab="gn"]');
  await page.uncheck('#set-keep-bg');

  step('image + PDF export (kariert, gepunktet)');
  await page.click('[data-tab="write"]');
  await page.selectOption('#set-format', 'a4');
  for (const key of ['kariert', 'punkte']) {
    await setPaper(key);
    const png = await download('#export-png');
    await writeFile(join(shots, `30-bild-${key}.png`), png);
    const pdf = await download('#export-pdf');
    assert.equal(new TextDecoder().decode(pdf.subarray(0, 5)), '%PDF-');
    await writeFile(join(shots, `31-pdf-${key}.pdf`), pdf);
  }

  step('GoodNotes export keeps the user\'s paper format; Hoch/Quer stay usable');
  await page.click('[data-tab="write"]');
  await page.selectOption('#set-format', 'a4');
  await download('#export-gn');
  assert.equal(await page.$eval('#set-format', (e) => e.value), 'a4', 'format restored after GoodNotes export');
  assert.equal(await page.$$eval('#set-orient button', (bs) => bs.some((b) => b.disabled)), false, 'orientation buttons enabled');
  await page.click('#set-orient button[data-v="quer"]');
  assert.equal(await page.$eval('#set-orient button[data-v="quer"]', (b) => b.classList.contains('on')), true);
  await page.click('#set-orient button[data-v="hoch"]');

  step('diagrams: template select in Zeitstrahl, Mindmap, Tabelle');
  for (const kind of ['timeline', 'mindmap', 'table']) {
    await page.click(`[data-tab="${kind}"]`);
    await page.selectOption(`#${kind}-paper`, 'punkte');
    await page.waitForTimeout(150);
    assert.equal(await page.isVisible(`[data-gn-pick="${kind}"]`), true);
    const lab = await page.$eval(`[data-gn-pick="${kind}"]`, (s) => s.options[s.selectedIndex].text);
    assert.match(lab, /Gepunktet/);
    bytes = await download(`#tab-${kind} [data-export="gn"]`);
    await checkGn(bytes, 'dots', STD, kind);
  }

  step('delete all → GoodNotes button asks for a template again');
  await page.click('[data-tab="gn"]');
  while (await page.$('#gn-list .gn-del')) {
    const n = await page.$$eval('#gn-list .gn-item', (e) => e.length);
    await page.click('#gn-list .gn-item:first-child .gn-del');
    await page.waitForFunction((k) => document.querySelectorAll('#gn-list .gn-item').length === k - 1, n);
  }
  assert.equal(await idb(`return st.get('gnTemplate');`), null);
  await page.click('[data-tab="write"]');
  assert.equal(await page.isVisible('[data-gn-pick="write"]'), false);
  assert.equal(await page.$eval('#export-gn', (b) => b.classList.contains('needs-setup')), true);

  step('only Schreibschrift drawn: export works');
  const base = makeFont();
  await idb(`st.put(a, 'font');`, { version: 1, glyphs: {}, cursive: { glyphs: base.glyphs } });
  await page.reload();
  await page.waitForSelector('#app-version');
  await page.click('[data-tab="write"]');
  await page.click('#tab-write [data-script] button[data-v="cursive"]');
  await page.fill('#text', 'Hallo Welt');
  await page.waitForTimeout(300);
  const cursivePng = await download('#export-png');
  assert.equal(Buffer.from(cursivePng.subarray(1, 4)).toString(), 'PNG', 'cursive-only PNG export');
  await page.click('#tab-write [data-script] button[data-v="print"]');
  await page.waitForTimeout(200);
  assert.match(await page.textContent('#missing'), /nur Schreibschrift/i, 'hint when print style has no letters');

  step('300 pages of text: only a few preview canvases, none of them huge in number');
  await idb(`st.put(a, 'font');`, makeFont());
  await page.reload();
  await page.waitForSelector('#app-version');
  await page.click('[data-tab="write"]');
  await page.click('#tab-write [data-script] button[data-v="print"]');
  await page.evaluate(() => {
    // (page.fill with 70 KB of text is very slow in Playwright – set the value directly)
    const t = document.getElementById('text');
    t.value = 'Hallo\n'.repeat(12000);
    t.dispatchEvent(new Event('input'));
  });
  await page.waitForFunction(() => /\d{3} Seiten/.test(document.querySelector('#page-info').textContent), null, { timeout: 60000 });
  const info = await page.textContent('#page-info');
  assert.match(info, /Vorschau zeigt die ersten \d+ von \d{3} Seiten/);
  const nCanvas = await page.$$eval('#pages canvas', (c) => c.length);
  assert.ok(nCanvas <= 40, `preview canvases: ${nCanvas}`);
  await page.waitForTimeout(300);
  const painted = await page.$$eval('#pages canvas', (c) => c.filter((x) => x.width > 0).length);
  assert.ok(painted >= 1 && painted <= 10, `painted preview canvases: ${painted}`);

  assert.deepEqual(errors, [], 'no console errors');
  console.log(`\nAlles ok. Screenshots: ${shots}`);
} catch (err) {
  failed = true;
  console.error(err);
  if (errors.length) console.error('Console errors:', errors);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
