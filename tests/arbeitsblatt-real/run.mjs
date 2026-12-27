// Prüfstand mit ECHTEN Arbeitsblättern (sheets.mjs): Seiten ausschneiden → App-Logik (Scan, Aufgaben, Felder,
// Handschrift) → Überlagerungsbild + Kennzahlen. Es gibt keine automatische „Soll-Position“ (die PDFs sind fremd),
// darum: Bilder ansehen (Antworten blau, erkannte Felder rot gestrichelt, Grundlinien grün) + Überlappung mit Gedrucktem.
//
//   node tests/arbeitsblatt-real/run.mjs [Name-Filter] [--photo] [--hard] [--font f.json] [--out Ordner] [--dbg]
// Voraussetzungen: node tests/arbeitsblatt-real/fetch.mjs (PDFs), OCR_LIB (siehe Prüfstand Arbeitsblatt), poppler-utils.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { SHEETS as BASE_SHEETS } from './sheets.mjs';
import { readdirSync } from 'node:fs';
import { makeFont } from '../fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';
const SRC = process.env.WS_REAL || join(HERE, 'pdfs');
const require = createRequire(join(REPO, 'package.json'));
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const argVal = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const filter = args.find((a, i) => !a.startsWith('--') && !['--font', '--out'].includes(args[i - 1]));
const PHOTO = args.includes('--photo'), HARD = args.includes('--hard'), DBG = args.includes('--dbg');
const FONT = argVal('--font');
const outDir = argVal('--out') || join(tmpdir(), 'arbeitsblatt-real');
mkdirSync(outDir, { recursive: true });
if (!existsSync(join(NM, 'pdfjs-dist'))) { console.log('OCR_LIB nicht gefunden (npm i tesseract.js@5.1.1 tesseract.js-core@5.1.0 @tesseract.js-data/deu@1.0.0 pdfjs-dist@3.11.174)'); process.exit(1); }
const PORT = Number(process.env.WS_PORT) || 4331, BASE = `http://localhost:${PORT}/`;

// Weitere Blätter: manifests/*.json = [{ name, fach, src (PDF in pdfs/), pages, kind }], Antworten in answers/<name>.txt
const MAN = join(HERE, 'manifests');
const SHEETS = [...BASE_SHEETS, ...(existsSync(MAN) ? readdirSync(MAN).filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(readFileSync(join(MAN, f), 'utf8'))) : [])];

const harness = `<!doctype html><meta charset="utf-8"><body><script type="module">
import { loadWorksheet } from '/js/pdfimport.js';
import * as W from '/js/worksheet.js';
import { drawStrokes } from '/js/render.js';
window.runBench = async (b64, name, type, raw, font, base) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const file = new File([bytes], name, { type });
  const t0 = performance.now();
  const sheet = await loadWorksheet(file);
  const analysis = W.analyzeSheet(sheet);
  const res = W.fillSheet(sheet, analysis, raw, { ...base, font });
  const ms = performance.now() - t0;
  const pngs = [], ink = [];
  const PX = 6;
  sheet.pages.forEach((pg, pi) => {
    const c = document.createElement('canvas');
    c.width = Math.round(pg.wPt / W.PT_MM * PX); c.height = Math.round(pg.hPt / W.PT_MM * PX);
    const ctx = c.getContext('2d');
    ctx.drawImage(pg.canvas, 0, 0, c.width, c.height);
    // Gedrucktes (ohne lange waagerechte Linien) merken
    const id = ctx.getImageData(0, 0, c.width, c.height), w = c.width, h = c.height;
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) dark[i] = (id.data[i * 4] + id.data[i * 4 + 1] + id.data[i * 4 + 2]) / 3 < 120 ? 1 : 0;
    for (let y = 0; y < h; y++) { let x = 0; while (x < w) { if (!dark[y * w + x]) { x++; continue; } let e = x; while (e < w && dark[y * w + e]) e++; if (e - x >= 24) for (let k = x; k < e; k++) dark[y * w + k] = 2; x = e; } }
    const hit = (x, y) => { x = Math.round(x); y = Math.round(y); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && dark[yy * w + xx] === 1) return true; } return false; };
    for (const l of res.layouts.values()) if (l.page === pi) {
      let n = 0, o = 0;
      for (const s of l.strokes) for (let i = 0; i < s.length; i += 3) { n++; if (hit(s[i] * PX, s[i + 1] * PX)) o++; }
      ink.push({ id: l.id, page: pi, n, over: n ? o / n : 0 });
    }
    for (const l of res.layouts.values()) if (l.page === pi) drawStrokes(ctx, l.strokes, { type: 'ballpoint', color: '#1f2f9b', width: 0.45 }, PX);
    const k = PX / W.PT_MM;
    for (const r of res.regions[pi] || []) {
      ctx.strokeStyle = 'rgba(220,40,40,.65)'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.strokeRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(220,40,40,.95)'; ctx.font = 'bold 14px sans-serif'; ctx.fillText(r.id, Math.max(2, r.x * k - 14), r.y0 * k + 12);
      for (const b of r.baselines || []) { const y = typeof b === 'number' ? b : b.y; ctx.strokeStyle = 'rgba(20,160,60,.75)'; ctx.beginPath(); ctx.moveTo((b.x0 ?? r.x) * k, y * k); ctx.lineTo((b.x1 ?? r.right) * k, y * k); ctx.stroke(); }
    }
    pngs.push(c.toDataURL('image/png'));
  });
  return {
    ms, ink, pngs, notes: res.notes, missing: [...res.missing],
    anchors: analysis.anchors.map((a) => ({ id: a.id, page: a.page })),
    regions: res.regions.map((rs, pi) => rs.map((r) => ({ id: r.id, kind: r.kind, page: pi, lines: (r.baselines || []).length, blanks: r.blanks ? r.blanks.length : 0, slotDbg: r.slots ? r.slots.map((q) => [Math.round(q.x0), Math.round(q.x1), Math.round(q.y), q.label || '']) : null, blankDbg: r.blanks ? r.blanks.map((b) => [Math.round(b.x0), Math.round(b.x1), Math.round(b.y), b.left, b.right]) : null, cells: r.cells ? r.cells.flatMap((q) => q.cells).length : 0, cellDbg: r.cells ? r.cells.map((q) => q.cells.map((c) => [Math.round(c.x0), Math.round(c.y0), Math.round(c.x1), Math.round(c.y1), c.empty ? 'leer' : (c.text || '').slice(0, 14)])) : null, checks: r.checks ? r.checks.length : 0, room: r.room }))),
    layouts: [...res.layouts.values()].map((l) => ({ id: l.id, page: l.page, text: l.text, cap: l.cap, rows: l.rows ? l.rows.length : 0, overflow: l.overflow, kind: l.kind || null })),
    cellsDbg: sheet.pages.map((pg) => { try { return W.pageFields(pg).cells.map((c) => [Math.round(c.x0), Math.round(c.y0), Math.round(c.x1), Math.round(c.y1), (c.empty ? 'E' : '') + (c.table ? 'T' : '') + (c.check ? 'C' : '') + (c.noInk ? 'N' : '') + (c.tinted ? 't' : '')]).slice(0, 80); } catch (e) { return String(e); } }),
    vsDbg: sheet.pages[0].scan ? sheet.pages[0].scan.vsegs.filter((g) => g.y1 > Number(window.__HSY0 ?? 480) && g.y0 < Number(window.__HSY1 ?? 700)).map((g) => [Math.round(g.x), Math.round(g.y0), Math.round(g.y1)]) : [],
    hsDbg: sheet.pages[0].scan ? sheet.pages[0].scan.hsegs.filter((g) => g.y > (Number(window.__HSY0 ?? 480)) && g.y < (Number(window.__HSY1 ?? 700))).map((g) => [Math.round(g.x0), Math.round(g.x1), +g.y.toFixed(1), +(g.above || 0).toFixed(2)]) : [],
    segDbg: W.pageFields(sheet.pages[0]).segs.map((g) => [g.kind, Math.round(g.x0), Math.round(g.x1), Math.round(g.y), g.label || g.left || '', g.right || '']),
    anchorsDbg: analysis.anchors.map((a) => [a.id, a.scol, a.col, Math.round(a.textX), sheet.pages[a.page].lines[a.line].text.slice(0, 40)]),
    linesDbg: sheet.pages[0].lines.slice(0, 60).map((l) => [Math.round(l.x0), Math.round(l.y0), l.text.slice(0, 50)]),
    freeDbg: analysis.anchors.filter((a) => a.id === (window.__DBG_ID || '1')).map((a) => { const pg = sheet.pages[a.page]; const l = pg.lines[a.line]; return { line: l.parts.map((q) => [q.str, Math.round(q.x0), Math.round(q.x1), Math.round(q.y0), Math.round(q.y1)]), segs: pg.scan ? pg.scan.hsegs.filter((g) => g.y > l.y0 - 8 && g.y < l.y1 + 10).map((g) => [Math.round(g.x0), Math.round(g.x1), Math.round(g.y)]) : [] }; }),
    pages: sheet.pages.map((p) => ({ wPt: p.wPt, hPt: p.hPt, rules: p.rules, nlines: p.lines.length, deskew: p.deskew || 0, quad: !!(p.map && p.map.quad), scan: p.scan ? { h: p.scan.hsegs.length, cells: p.scan.cells.length } : null })),
  };
};
window.benchReady = true;
</script>`;

const cdn = (u) => {
  let m;
  if ((m = u.match(/^\/npm\/tesseract\.js@5\.1\.1\/dist\/(.+)$/))) return `${NM}/tesseract.js/dist/${m[1]}`;
  if ((m = u.match(/^\/npm\/tesseract\.js-core@5\.1\.0\/(.+)$/))) return `${NM}/tesseract.js-core/${m[1]}`;
  if ((m = u.match(/^\/npm\/@tesseract\.js-data\/deu@1\.0\.0\/4\.0\.0_best_int\/(.+)$/))) return `${NM}/@tesseract.js-data/deu/4.0.0_best_int/${m[1]}`;
  if ((m = u.match(/^\/npm\/pdfjs-dist@3\.11\.174\/build\/(.+)$/))) return `${NM}/pdfjs-dist/build/${m[1]}`;
  return null;
};

function cut(src, pages, dst) {
  const tmp = join(outDir, '_p'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const files = pages.map((p) => { const f = join(tmp, `p${p}.pdf`); execFileSync('pdfseparate', ['-f', String(p), '-l', String(p), src, f]); return f; });
  if (files.length === 1) writeFileSync(dst, readFileSync(files[0]));
  else execFileSync('pdfunite', [...files, dst]);
}

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { cwd: REPO, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
const font = FONT ? JSON.parse(readFileSync(resolve(FONT), 'utf8')) : makeFont();
const base = { size: 1, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1234, cursive: false, stripMd: true };
const summary = [];
try {
  const actx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await actx.route('https://cdn.jsdelivr.net/**', (route) => {
    const f = cdn(new URL(route.request().url()).pathname);
    if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
    const ct = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': ct, 'access-control-allow-origin': '*' } });
  });
  await actx.route(`${BASE}__bench.html`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: harness }));
  const app = await actx.newPage();
  app.on('pageerror', (e) => console.error('pageerror', e));
  app.on('console', (m) => m.type() === 'error' && console.error('console', m.text()));
  await app.goto(`${BASE}__bench.html`);
  await app.waitForFunction(() => window.benchReady);
  for (const sh of SHEETS) {
    if (filter && !filter.split(',').some((f) => sh.name.includes(f))) continue;
    const src = join(SRC, sh.src);
    if (!existsSync(src)) { console.log(`\n== ${sh.name}: Quelle fehlt (${sh.src}) – erst fetch.mjs`); continue; }
    const pdf = join(outDir, `${sh.name}.pdf`);
    cut(src, sh.pages, pdf);
    const ansFile = join(HERE, 'answers', `${sh.name}.txt`);
    if (!existsSync(ansFile)) { console.log(`\n== ${sh.name}: keine Antwortdatei`); continue; }
    const raw = readFileSync(ansFile, 'utf8');
    let b64 = readFileSync(pdf).toString('base64'), type = 'application/pdf', file = `${sh.name}.pdf`;
    if (PHOTO) {
      // Foto-Variante: erste Seite rendern und wie ein schiefes, schlecht beleuchtetes Handyfoto verfälschen
      const png = join(outDir, `${sh.name}-raw`);
      execFileSync('pdftoppm', ['-r', process.env.PHOTO_DPI || '150', '-png', '-f', '1', '-l', '1', pdf, png]);
      const rawPng = readFileSync(`${png}-1.png`);
      b64 = await app.evaluate(async ([pngB64, hard]) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + pngB64; await img.decode();
        const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.fillStyle = '#6b6258'; g.fillRect(0, 0, W, H);
        g.save(); g.translate(W / 2, H / 2); g.rotate((hard ? -3 : 1.5) * Math.PI / 180); g.scale(0.94, 0.94); g.drawImage(img, -W / 2, -H / 2); g.restore();
        const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(255,250,235,0)'); gr.addColorStop(1, 'rgba(40,30,20,0.3)');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        const d = g.getImageData(0, 0, W, H); let z = 1; const zufall = () => (z = (z * 48271) % 2147483647) / 2147483647; for (let i = 0; i < d.data.length; i += 4) { const n = (zufall() - 0.5) * 18; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0);
        return c.toDataURL('image/jpeg', 0.8).split(',')[1];
      }, [rawPng.toString('base64'), HARD]);
      type = 'image/jpeg'; file = `${sh.name}.jpg`;
    }
    let out;
    try { out = await app.evaluate(([b, n, t, r, f, ba]) => window.runBench(b, n, t, r, f, ba), [b64, file, type, raw, font, base]); }
    catch (e) { console.log(`\n== ${sh.name}: FEHLER ${String(e.message || e).slice(0, 300)}`); summary.push({ sheet: sh.name, err: true }); continue; }
    const tag = PHOTO ? (HARD ? 'hart' : 'foto') : 'pdf';
    out.pngs.forEach((u, i) => writeFileSync(join(outDir, `${sh.name}-${tag}-${i + 1}.png`), Buffer.from(u.split(',')[1], 'base64')));
    const nAns = raw.split('\n').filter((l) => /^\s*(\d+|[A-Za-z])[.)]/.test(l)).length;
    const over = out.ink.length ? out.ink.reduce((a, b) => a + b.over * b.n, 0) / Math.max(1, out.ink.reduce((a, b) => a + b.n, 0)) : 0;
    // Quote: Antworten der Lösungsdatei, die platziert wurden, ohne Überlauf und mit < 3 % Tinte über Gedrucktem
    const lines = raw.split('\n').filter((l) => l.trim());
    const expected = Math.max(1, nAns || lines.length);
    const okN = out.layouts.filter((l) => !l.overflow && ((out.ink.find((i) => i.id === l.id) || { over: 0 }).over < 0.03)).length;
    const quote = { ok: Math.min(okN, expected), total: expected };
    summary.push({ sheet: sh.name, anchors: out.anchors.length, layouts: out.layouts.length, over, ms: out.ms, quote });
    console.log(`\n== ${sh.name} (${sh.fach}: ${sh.kind}) [${tag}]  Aufgaben ${out.anchors.length}  platziert ${out.layouts.length}  über Gedrucktem ${(over * 100).toFixed(1)}%  ${Math.round(out.ms)} ms`);
    console.log('   Felder:', out.regions.flat().map((r) => `${r.id}:${r.kind}${r.lines ? '/' + r.lines + 'L' : ''}${r.blanks ? '/' + r.blanks + 'Lü' : ''}${r.cells ? '/' + r.cells + 'Z' : ''}${r.checks ? '/' + r.checks + 'K' : ''}`).join(' '));
    for (const l of out.layouts) { const o = out.ink.find((i) => i.id === l.id); console.log(`   ${String(l.id).padEnd(5)} S${l.page + 1} ${String(l.kind || '').padEnd(8)} cap ${l.cap ? l.cap.toFixed(1) : '-'}mm  Zeilen ${l.rows}  Druck ${o ? (o.over * 100).toFixed(0) : '-'}%${l.overflow ? '  ÜBERLAUF' : ''}  «${String(l.text).slice(0, 50).replace(/\n/g, ' ')}»`); }
    if (DBG) console.log('   Segs', JSON.stringify(out.segDbg)), console.log('   HS', JSON.stringify(out.hsDbg)), console.log('   VS', JSON.stringify(out.vsDbg));
    if (DBG) console.log('   Anker', JSON.stringify(out.anchorsDbg)), console.log('   Zeilen', JSON.stringify(out.linesDbg));
    if (DBG) console.log('   CellsPage', JSON.stringify(out.cellsDbg));
    if (DBG && out.freeDbg) console.log('   Anker1', JSON.stringify(out.freeDbg));
    if (DBG) for (const r of out.regions.flat()) if (r.cellDbg) console.log('   Zellen', r.id, JSON.stringify(r.cellDbg));
    if (DBG) for (const r of out.regions.flat()) if (r.slotDbg) console.log('   Slots', r.id, JSON.stringify(r.slotDbg));
    if (DBG) for (const r of out.regions.flat()) if (r.blankDbg) console.log('   Lücken', r.id, JSON.stringify(r.blankDbg));
    if (out.missing.length) console.log('   OHNE Platz:', out.missing.join(', '));
    if (out.notes.length) console.log('   Hinweise:', out.notes.join(' | '));
  }
} finally {
  await browser.close();
  server.kill();
}
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
const qa = summary.filter((x) => x.quote).reduce((a, x) => [a[0] + x.quote.ok, a[1] + x.quote.total], [0, 0]);
console.log(`\nQUOTE (platziert, ohne Überlauf, nicht über Gedrucktem): ${qa[0]}/${qa[1]} = ${qa[1] ? Math.round(100 * qa[0] / qa[1]) : 0} %`);
console.log(`Bilder: ${outDir}`);
