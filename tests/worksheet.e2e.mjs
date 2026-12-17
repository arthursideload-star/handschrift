// Browser-Test Arbeitsblatt-Modus + Foto-Erkennung + Download. Run: node tests/worksheet.e2e.mjs [screenshot-dir]
// Die Bibliotheken pdf.js und Tesseract kommen im Betrieb vom CDN. Hier werden die CDN-Adressen auf lokale npm-Pakete
// umgeleitet (OCR_LIB = Ordner mit node_modules von tesseract.js, tesseract.js-core, @tesseract.js-data/deu, pdfjs-dist).
// Ohne diesen Ordner wird der Test übersprungen.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { makeTemplate, appPaperPdf, makeFont } from './fixtures.mjs';
import { readNotebook, analyzeTemplate } from '../js/goodnotes.js';

const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';
if (!existsSync(join(NM, 'pdfjs-dist'))) {
  console.log('übersprungen: OCR_LIB nicht gefunden (npm i tesseract.js@5.1.1 tesseract.js-core@5.1.0 @tesseract.js-data/deu@1.0.0 pdfjs-dist@3.11.174)');
  process.exit(0);
}
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 4312;
const BASE = `http://localhost:${PORT}/`;
const shots = process.argv[2] || (await mkdtemp(join(tmpdir(), 'hs-ws-')));
await mkdir(shots, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), 'hs-wsdata-'));

const cdn = (u) => {
  let m;
  if ((m = u.match(/^\/npm\/tesseract\.js@5\.1\.1\/dist\/(.+)$/))) return `${NM}/tesseract.js/dist/${m[1]}`;
  if ((m = u.match(/^\/npm\/tesseract\.js-core@5\.1\.0\/(.+)$/))) return `${NM}/tesseract.js-core/${m[1]}`;
  if ((m = u.match(/^\/npm\/@tesseract\.js-data\/deu@1\.0\.0\/4\.0\.0_best_int\/(.+)$/))) return `${NM}/@tesseract.js-data/deu/4.0.0_best_int/${m[1]}`;
  if ((m = u.match(/^\/npm\/pdfjs-dist@3\.11\.174\/build\/(.+)$/))) return `${NM}/pdfjs-dist/build/${m[1]}`;
  return null;
};
const routeCdn = (ctx) => ctx.route('https://cdn.jsdelivr.net/**', (route) => {
  const f = cdn(new URL(route.request().url()).pathname);
  if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
  const ct = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
  route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': ct, 'access-control-allow-origin': '*' } });
});

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const browser = await chromium.launch();
const errors = [];
let failed = false;
const step = (m) => console.log('•', m);
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  await signedIn(ctx);
  // Zack (Maskottchen) aus: seine Begrüßungs-Sprechblase erscheint zeitabhängig nach der Anmeldung und kann sonst die
  // Zieh-Punkte der Antwortfelder verdecken (Test soll nicht vom Zeitpunkt abhängen). Zack prüft tests/zack.spec.mjs.
  await ctx.addInitScript(() => { try { localStorage.setItem('handschrift.zack', 'off'); } catch (_) { /* ignore */ } });
  await routeCdn(ctx);
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---- Arbeitsblatt als echtes Text-PDF (aus HTML gedruckt)
  const html = `<html><body style="font:15px Helvetica,Arial,sans-serif;margin:0;padding:60px 56px">
   <h2 style="margin:0 0 30px">Geschichte – Die Französische Revolution</h2>
   <p style="margin:0 0 150px"><b>1.</b> Wann begann die Französische Revolution und womit?</p>
   <p style="margin:0 0 150px"><b>2.</b> Nenne drei Ursachen der Revolution.<br>Denke dabei an Steuern, Hunger und Stände.</p>
   <p style="margin:0 0 40px"><b>3.</b> Beantworte die folgenden Fragen:</p>
   <p style="margin:0 0 90px">a) Wer war Robespierre?</p>
   <p style="margin:0">b) Was bedeutet „Menschenrechte“?</p></body></html>`;
  const pdfPage = await ctx.newPage();
  await pdfPage.setContent(html);
  await pdfPage.pdf({ path: join(dir, 'Arbeitsblatt.pdf'), format: 'A4' });
  await pdfPage.close();

  // ---- Seed: Schrift + GoodNotes-Vorlage "Leer" (A4)
  await page.goto(BASE);
  const tplBytes = await makeTemplate({ pdf: await appPaperPdf('leer', { w: 210, h: 297 }), pageMm: { w: 210, h: 297 } });
  await page.evaluate(([font, buf]) => new Promise((resolve, reject) => {
    const req = indexedDB.open('handschrift', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(font, 'font');
      tx.objectStore('kv').put({ name: 'Leer.goodnotes', buffer: new Uint8Array(buf).buffer }, 'gnTemplate');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    };
  }), [makeFont(), [...tplBytes]]);
  await page.reload();
  await page.waitForSelector('#app-version');

  step('Reiter Arbeitsblatt öffnen, PDF laden');
  await page.click('[data-tab="worksheet"]');
  assert.equal(await page.isVisible('#ws-drop'), true);
  await page.setInputFiles('#ws-file', join(dir, 'Arbeitsblatt.pdf'));
  await page.waitForFunction(() => /Erkannte Aufgaben/.test(document.getElementById('ws-info').textContent), null, { timeout: 60000 });
  const info = await page.textContent('#ws-info');
  assert.match(info, /Erkannte Aufgaben: 1, 2, 3, 3a, 3b/, info);
  assert.equal(await page.isVisible('#ws-drop'), false);

  step('ChatGPT-Lösung einfügen');
  await page.fill('#ws-text', [
    'Hier ist die Lösung:', '', '**Aufgabe 1**', 'Die Revolution begann 1789 mit dem Sturm auf die Bastille.', '',
    '**Aufgabe 2**', '- Hohe Steuern für das Volk', '- Hunger durch schlechte Ernten', '- Die ungerechte Ständegesellschaft', '',
    '**Aufgabe 3**', 'a) Robespierre war ein Anwalt und führender Politiker.', 'b) Die Rechte, die jedem Menschen von Geburt an zustehen.',
  ].join('\n'));
  await page.waitForTimeout(600);
  const pageInfo = await page.textContent('#ws-page-info');
  assert.match(pageInfo, /1 Seite · 4 Antworten/, pageInfo);
  await page.check('#ws-debug');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, 'ws-vorschau-debug.png'), fullPage: true });
  await page.uncheck('#ws-debug');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, 'ws-vorschau.png'), fullPage: true });

  step('Antwort antippen, verschieben, Breite ziehen (Umbruch), Schrift skalieren');
  {
    // Textfeld-Verhalten: die längste Antwort (mehrere Wörter), damit der Umbruch sichtbar wird
    const geo = () => page.evaluate(async () => {
      const m = await import('/js/worksheet-ui.js');
      const ws = m.worksheetState;
      const lay = [...ws.layouts.values()].filter((l) => l.bb && l.rows?.length).sort((a, b) => b.text.length - a.text.length)[0];
      const c = document.querySelector('#ws-pages canvas');
      const r = c.getBoundingClientRect(), pg = ws.sheet.pages[0];
      const ov = ws.box.get(lay.id) || null;
      return { id: lay.id, bb: lay.bb, lines: lay.lines, cap: lay.cap, rows: lay.rows, ov, r: { x: r.left, y: r.top }, k: r.width / (pg.wPt / (72 / 25.4)), sel: ws.sel, xf: ws.xf.get(lay.id) || null };
    });
    await page.evaluate(() => document.querySelector('#ws-pages canvas').scrollIntoView({ block: 'start' }));
    let g = await geo();
    const X = (mm) => g.r.x + mm * g.k, Y = (mm) => g.r.y + mm * g.k;
    await page.mouse.click(X((g.bb.x0 + g.bb.x1) / 2), Y((g.bb.y0 + g.bb.y1) / 2));
    g = await geo();
    assert.equal(g.sel, g.id, 'Antippen wählt die Antwort');
    assert.equal(await page.isVisible('#ws-sel-bar'), true);
    await page.screenshot({ path: join(shots, 'ws-auswahl.png') });
    // verschieben
    const mx = (g.bb.x0 + g.bb.x1) / 2, my = (g.bb.y0 + g.bb.y1) / 2;
    await page.mouse.move(X(mx), Y(my));
    await page.mouse.down();
    await page.mouse.move(X(mx) + 40, Y(my) + 20, { steps: 4 });
    await page.mouse.up();
    let n = await geo();
    assert.ok(n.ov && n.bb.x0 > g.bb.x0 + 5, `verschoben: ${JSON.stringify(n.ov)}`);
    // rechten Seitenpunkt nach links ziehen → schmaler → mehr Zeilen, Schrift gleich groß
    const before = n;
    const fr = { x1: n.ov.x + n.ov.w, ym: (n.ov.y + n.bb.y1) / 2 };
    await page.mouse.move(X(fr.x1 + 1.2), Y(fr.ym));
    await page.mouse.down();
    await page.mouse.move(X(fr.x1 + 1.2) - (before.ov.w * before.k) * 0.6, Y(fr.ym), { steps: 6 });
    await page.mouse.up();
    n = await geo();
    assert.ok(n.ov.w < before.ov.w * 0.6, `schmaler: ${before.ov.w} → ${n.ov.w}`);
    assert.ok(n.lines > before.lines, `bricht in mehr Zeilen um: ${before.lines} → ${n.lines}`);
    assert.ok(Math.abs(n.cap - before.cap) < 1e-9, 'Schriftgröße bleibt');
    await page.screenshot({ path: join(shots, 'ws-umbruch.png') });
    // Knopf „Breiter“ → weniger Zeilen
    for (let i = 0; i < 6; i++) await page.click('#ws-sel-bar [data-act="wider"]');
    const w2 = await geo();
    assert.ok(w2.lines < n.lines, `breiter: ${n.lines} → ${w2.lines}`);
    // Schrift größer per Knopf
    await page.click('#ws-sel-bar [data-act="bigger"]');
    const b2 = await geo();
    assert.ok(b2.cap > w2.cap * 1.05 && b2.ov.k > 1.05, `größer: k=${b2.ov.k}`);
    await page.screenshot({ path: join(shots, 'ws-korrigiert.png') });
    await page.click('#ws-sel-bar [data-act="reset"]');
    const r0 = await geo();
    assert.equal(r0.ov, null, 'Zurück setzt die Antwort zurück');
    assert.equal(r0.lines, g.lines);
    await page.click('#ws-sel-bar [data-act="done"]');
    assert.equal((await geo()).sel, null);
    assert.equal(await page.isVisible('#ws-sel-bar'), false);
    // Korrektur bleibt beim Export erhalten: erneut verschieben
    await page.evaluate(async () => {
      const m = await import('/js/worksheet-ui.js');
      const ws = m.worksheetState;
      const lay = [...ws.layouts.values()].find((l) => l.bb && l.rows?.length);
      ws.box.set(lay.id, { x: lay.bb.x0 + 10, y: lay.bb.y0 - 2, w: 60, k: 1 });
    });
  }

  const download = async (sel) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(sel)]);
    const p = join(dir, dl.suggestedFilename());
    await dl.saveAs(p);
    return { name: dl.suggestedFilename(), bytes: new Uint8Array(await readFile(p)), path: p };
  };

  step('Export Bild / PDF / GoodNotes');
  const png = await download('#ws-export-png');
  assert.match(png.name, /^Arbeitsblatt-geloest-\d+-1\.png$/);
  await writeFile(join(shots, 'ws-export.png'), png.bytes);
  const pdf = await download('#ws-export-pdf');
  assert.match(new TextDecoder('latin1').decode(pdf.bytes.slice(0, 8)), /^%PDF-1\.4/);
  assert.ok(pdf.bytes.length > 20000, 'PDF enthält das Seitenbild');
  assert.match(new TextDecoder('latin1').decode(pdf.bytes), /\/Subtype \/Image/);
  const gn = await download('#ws-export-gn');
  assert.match(gn.name, /\.goodnotes$/);
  const nb = await readNotebook(gn.bytes.buffer);
  assert.ok(nb.pages[0].strokes.length > 50, `Striche: ${nb.pages[0].strokes.length}`);
  const tpl = await analyzeTemplate(gn.bytes.buffer);
  assert.ok(Math.abs(tpl.pageMm.w - 210) < 0.5 && Math.abs(tpl.pageMm.h - 297) < 0.5);
  // Der Hintergrund ist jetzt das Arbeitsblatt (PDF mit Bild)
  const { readZip } = await import('../js/zip.js');
  const entries = await readZip(gn.bytes.buffer);
  const bg = entries.find((e) => tpl.pdfAtt && e.name === tpl.pdfAtt.path);
  assert.ok(bg && new TextDecoder('latin1').decode(bg.data).includes('/Subtype /Image'), 'Arbeitsblatt als Hintergrund-PDF');
  // Antworten sitzen im richtigen Bereich: unterste Striche nicht über den Blattrand hinaus
  const gnScale = tpl.gnSize.w / tpl.pageMm.w;
  const ys = nb.pages[0].strokes.flatMap((st) => st.paths.flatMap((p) => [p.start[1], ...p.segs.map((g) => g[3])])).map((v) => v / gnScale);
  assert.ok(Math.min(...ys) > 20 && Math.max(...ys) < 290, `y ${Math.min(...ys)}…${Math.max(...ys)}`);

  step('Verschieben-Modus');
  await page.click('#ws-move');
  assert.equal(await page.getAttribute('#ws-move', 'aria-pressed'), 'true');
  const box = await page.locator('#ws-pages canvas').first().boundingBox();
  const before = await page.locator('#ws-pages canvas').first().evaluate((c) => c.toDataURL().length);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.28, { steps: 4 });
  await page.mouse.up();
  await page.click('#ws-reset-pos');
  await page.click('#ws-move');

  step('Arbeitsblatt als Foto (Texterkennung)');
  // hochauflösendes Bild mit wenig Schrift (Regressionstest: die Kontrastanpassung machte so ein Bild früher komplett schwarz)
  const ctx2 = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  const sheetShot = await ctx2.newPage();
  await sheetShot.setContent(html);
  await sheetShot.screenshot({ path: join(dir, 'blatt-foto.png') });
  await ctx2.close();
  await page.setInputFiles('#ws-file', join(dir, 'blatt-foto.png'));
  await page.waitForFunction(() => /\(Foto\)/.test(document.getElementById('ws-info').textContent), null, { timeout: 90000 });
  const info2 = await page.textContent('#ws-info');
  assert.match(info2, /Erkannte Aufgaben: 1, 2, 3, 3a, 3b/, info2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(shots, 'ws-foto.png'), fullPage: true });
  assert.match(await page.textContent('#ws-page-info'), /Antwort/);

  step('Foto mit KI-Prüfung über den Server (Attrappe)');
  await page.evaluate(() => { document.getElementById('ws-ai-row').hidden = false; document.getElementById('ws-ai').checked = true; });
  let aiCalls = 0, aiBody = null;
  await page.route('**/api/blatt-ocr', async (route) => {
    aiCalls++;
    aiBody = JSON.parse(route.request().postData());
    if (aiCalls === 1) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fixes: [{ i: 0, t: 'Aufgabe' }], extra: [], notes: '', quota: { used: 1, limit: 30 } }) });
    return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'limit', message: 'Heute sind keine Erkennungen mehr frei.' }) });
  });
  await page.evaluate(() => { document.getElementById('ws-info').textContent = ''; });
  await page.setInputFiles('#ws-file', join(dir, 'blatt-foto.png'));
  await page.waitForFunction(() => /KI hat/.test(document.getElementById('ws-info').textContent), null, { timeout: 90000 });
  assert.equal(aiBody.image.media_type, 'image/jpeg');
  assert.ok(aiBody.words.length > 3 && aiBody.words.every((w) => Number.isInteger(w.i) && w.b.length === 4), 'Wortliste mit Rahmen');
  assert.match(await page.textContent('#ws-info'), /Erkannte Aufgaben: 1, 2, 3, 3a, 3b/);
  // Limit erreicht → Erkennung auf dem Gerät bleibt, Blatt wird trotzdem geladen
  await page.evaluate(() => { document.getElementById('ws-info').textContent = ''; document.getElementById('ws-drop').hidden = false; });
  await page.setInputFiles('#ws-file', join(dir, 'blatt-foto.png'));
  await page.waitForFunction(() => /KI nicht erreichbar/.test(document.getElementById('ws-info').textContent), null, { timeout: 90000 });
  assert.match(await page.textContent('#ws-info'), /Erkannte Aufgaben: 1, 2, 3, 3a, 3b/);
  await page.unroute('**/api/blatt-ocr');
  await page.evaluate(() => { document.getElementById('ws-ai').checked = false; });

  step('Foto → Handschrift, Erkennung auf dem Gerät (Schreiben-Reiter)');
  await page.click('[data-tab="write"]');
  const photo = await ctx.newPage();
  await photo.setContent('<body style="margin:0;padding:40px;background:#2c3b34;color:#eee;font:36px sans-serif"><p>Die Französische Revolution</p><p>1789 begann mit dem Sturm auf die Bastille.</p></body>');
  await photo.screenshot({ path: join(dir, 'tafel.png') });
  await photo.close();
  await page.fill('#text', '');
  await page.click('#photo-btn');
  await page.setInputFiles('.board-dialog input[data-file]:not([capture])', join(dir, 'tafel.png'));
  await page.waitForSelector('.board-dialog [data-pane="crop"]:not([hidden])', { timeout: 30000 });
  await page.click('.board-dialog [data-method] button[data-v="device"]').catch(() => {}); // KI hier nicht eingerichtet → ohnehin vorausgewählt
  await page.click('.board-dialog [data-act="run"]');
  await page.waitForSelector('.board-dialog [data-pane="review"]:not([hidden])', { timeout: 90000 });
  await page.click('.board-dialog [data-act="done"]');
  await page.waitForFunction(() => /Revolution/.test(document.getElementById('text').value), null, { timeout: 10000 });
  const t = await page.inputValue('#text');
  assert.match(t, /1789 begann mit dem Sturm auf die Bastille/);
  step('Foto-Text: ' + JSON.stringify(t));

  assert.deepEqual(errors, [], 'keine Konsolenfehler: ' + errors.join(' | '));
  console.log('✅ Arbeitsblatt-Test bestanden. Screenshots:', shots);
} catch (err) {
  failed = true;
  console.error('❌', err);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
