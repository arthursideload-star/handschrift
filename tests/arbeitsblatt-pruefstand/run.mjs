// Prüfstand für den Arbeitsblatt-Modus: realistische Arbeitsblätter (sheets.mjs, sheets2.mjs) werden als PDF
// gedruckt (und auf Wunsch als schiefes, ungleich beleuchtetes Foto), durch die App-Logik geschickt und
// automatisch bewertet: Antwort im richtigen Feld? Auf den Linien? Nichts über Gedrucktem?
//
//   node tests/arbeitsblatt-pruefstand/run.mjs [Name-Filter] [--all|--set2|--set3|--set4] [--photo|--only-photo] [--hard]
//        [--font datei.json] [--cursive] [--size=1.4] [--mess=0.9] [--dbg] [--out ordner]
//
// Bibliotheken (pdf.js, Tesseract) wie bei tests/worksheet.e2e.mjs aus OCR_LIB (Standard /tmp/ocrlib/node_modules).
// Ohne --font wird die einfache Testschrift aus tests/fixtures.mjs benutzt; für echte Sichtprüfung eine
// Einstrich-Schrift umwandeln (siehe makefont.mjs).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { SHEETS, CSS } from './sheets.mjs';
import { KEYS } from './keys.mjs';
import { SHEETS2 } from './sheets2.mjs';
import { SHEETS3, SHEETS4 } from './sheets3.mjs';
import { makeFont } from '../fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';
const require = createRequire(join(REPO, 'package.json'));
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const filter = args.find((a, i) => !a.startsWith('--') && !['--font', '--out'].includes(args[i - 1]));
const PHOTO = args.includes('--photo');
const NOPERSP = args.includes('--nopersp');
const ONLYPHOTO = args.includes('--only-photo');
const FONT = argVal('--font');
const CURSIVE = args.includes('--cursive');
if (!existsSync(join(NM, 'pdfjs-dist'))) {
  console.log('OCR_LIB nicht gefunden (npm i tesseract.js@5.1.1 tesseract.js-core@5.1.0 @tesseract.js-data/deu@1.0.0 pdfjs-dist@3.11.174)');
  process.exit(1);
}
const outDir = argVal('--out') || join(tmpdir(), 'arbeitsblatt-pruefstand');
mkdirSync(outDir, { recursive: true });
const PORT = +process.env.WS_PORT || 4330;
const TEIL = process.env.TEIL ? process.env.TEIL.split('/').map(Number) : null; // TEIL=0/4: nur jedes vierte Blatt (mehrere Läufe gleichzeitig, je eigener WS_PORT)
const BASE = `http://localhost:${PORT}/`;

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
  const pngs = [];
  sheet.pages.forEach((pg, pi) => {
    const pxPerMm = 6;
    const c = document.createElement('canvas');
    c.width = Math.round(pg.wPt / W.PT_MM * pxPerMm); c.height = Math.round(pg.hPt / W.PT_MM * pxPerMm);
    const ctx = c.getContext('2d');
    ctx.drawImage(pg.canvas, 0, 0, c.width, c.height);
    for (const l of res.layouts.values()) if (l.page === pi) drawStrokes(ctx, l.strokes, { type: 'ballpoint', color: '#1f2f6b', width: 0.35 }, pxPerMm);
    const k = pxPerMm / W.PT_MM;
    ctx.globalAlpha = 0.85;
    for (const r of res.regions[pi] || []) {
      ctx.strokeStyle = 'rgba(220,40,40,.6)'; ctx.lineWidth = 1; ctx.setLineDash([4,3]);
      ctx.strokeRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(220,40,40,.9)'; ctx.font = '13px sans-serif'; ctx.fillText(r.id, r.x * k - 14, r.y0 * k + 12);
      for (const b of r.baselines || []) { const y = typeof b === 'number' ? b : b.y; ctx.strokeStyle = 'rgba(20,160,60,.7)'; ctx.beginPath(); ctx.moveTo((b.x0 ?? r.x) * k, y * k); ctx.lineTo((b.x1 ?? r.right) * k, y * k); ctx.stroke(); }
    }
    pngs.push(c.toDataURL('image/png'));
  });
  return {
    ms,
    regionsDbg: res.regions.map((rs) => rs.map((r) => ({ id: r.id, kind: r.kind, blanks: r.blanks && r.blanks.map((b) => [b.x0|0, b.x1|0, +b.y.toFixed(1), b.left, b.right, +b.room.toFixed(1)]), room: r.room, slots: r.slots && r.slots.length, checks: r.checks && r.checks.map((c) => [c.x0|0, c.y0|0, c.label]), cellsInfo: r.cells && { n: r.cells.flatMap((q) => q.cells).length, empty: r.cells.flatMap((q) => q.cells).filter((c) => c.empty).length, full: r.cells.flatMap((q) => q.cells).filter((c) => !c.empty).slice(0, 5).map((c) => [c.x0|0, c.y0|0, c.w|0, c.h|0, c.text]) } }))),
    hsegs: sheet.pages.map((p) => (p.scan ? p.scan.hsegs.map((s) => { const o = p.scan.occ, d = p.scan.dark; let n = 0, nd = 0, a = 0; for (let y = Math.floor(s.y + 2.5); y < s.y + 8; y++) for (let x = Math.floor(s.x0 + 2); x < s.x1 - 2; x++) { a++; n += o.data[y * o.w + x]; nd += d.data[y * d.w + x]; } return [s.x0|0, s.x1|0, +s.y.toFixed(1), +s.thick.toFixed(1), +s.above.toFixed(2), +s.below.toFixed(2), 'occ↓' + (n / a).toFixed(2), 'dark↓' + (nd / a).toFixed(2), 'tone' + (s.fillBelow ?? -1).toFixed(0)]; }) : [])),
    cells: sheet.pages.map((p) => (p.scan ? p.scan.cells.map((c) => [c.x0|0, c.y0|0, c.x1|0, c.y1|0]) : [])),
    pages: sheet.pages.map((p) => ({ wPt: p.wPt, hPt: p.hPt, rules: p.rules, lines: p.lines.map((l) => ({ text: l.text, x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1 })), deskew: p.deskew || 0, map: p.map || null })),
    anchors: analysis.anchors.map((a) => ({ id: a.id, page: a.page, line: a.line })),
    notes: res.notes,
    segsDbg: sheet.pages.map((p) => { try { return W.pageFields(p).segs.map((s) => [s.kind, s.x0 | 0, s.x1 | 0, +s.y.toFixed(1), s.left || '', s.right || '']); } catch (e) { return String(e); } }),
    missing: [...res.missing],
    dbgShort: sheet.pages.map((p) => (p.scan && p.scan._dbg ? { h: p.scan._dbg.h.filter((s) => s.x1 - s.x0 < 18).map((s) => [s.x0|0, s.x1|0, +s.y.toFixed(1)]), v: p.scan._dbg.v.filter((s) => s.y1 - s.y0 < 18).map((s) => [+s.x.toFixed(1), s.y0|0, s.y1|0]) } : null)),
    layouts: [...res.layouts.values()].map((l) => ({ pieces: l.pieces ? l.pieces.map((p) => ({ text: p.text, strokes: p.strokes })) : null, id: l.id, page: l.page, strokes: l.strokes, cap: l.cap, rows: l.rows, overflow: l.overflow, text: l.text, kind: l.kind || null })),
    pngs,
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

// ---- Soll-Werte aus dem DOM (mm, je Seite)
async function measure(page) {
  return page.evaluate(() => {
    const MM = 25.4 / 96;
    const pages = [...document.querySelectorAll('.page')];
    const pr = pages.map((p) => p.getBoundingClientRect());
    const rel = (r) => {
      const cy = (r.top + r.bottom) / 2;
      let pi = pr.findIndex((p) => cy >= p.top && cy <= p.bottom);
      if (pi < 0) pi = 0;
      const p = pr[pi];
      return { page: pi, x0: (r.left - p.left) * MM, y0: (r.top - p.top) * MM, x1: (r.right - p.left) * MM, y1: (r.bottom - p.top) * MM };
    };
    const baselineOf = (el) => {
      const mk = document.createElement('span');
      mk.style.cssText = 'display:inline-block;width:0;height:0';
      el.prepend(mk);
      const y = mk.getBoundingClientRect().top;
      mk.remove();
      return y;
    };
    const lineY = (el) => {
      const r = el.getBoundingClientRect();
      const txt = el.textContent.trim();
      if (txt) {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        return { ...rel(r), y: (baselineOf(el) + 0.13 * fs - pr[rel(r).page].top) * MM };
      }
      const bw = parseFloat(getComputedStyle(el).borderBottomWidth) || 0;
      return { ...rel(r), y: (r.bottom - bw / 2 - pr[rel(r).page].top) * MM };
    };
    // Unterlängen dürfen unter die letzte Linie ragen (+2,5 mm)
    const fields = [...document.querySelectorAll('[data-field]')].map((el) => { const r = rel(el.getBoundingClientRect()); if (el.querySelector('[data-wline]') || el.dataset.wline != null) r.y1 += 2.5; return { id: el.dataset.field, cell: !!el.dataset.cell, ...r }; });
    const wlines = [...document.querySelectorAll('[data-wline]')].map((el) => ({ id: el.dataset.wline, ...lineY(el) }));
    const blanks = [...document.querySelectorAll('[data-blank]')].map((el, i) => ({ id: el.dataset.blank, ...lineY(el) }));
    const boxes = [...document.querySelectorAll('.cb')].map((el) => ({ id: el.dataset.box || null, ...rel(el.getBoundingClientRect()) }));
    const pics = [...document.querySelectorAll('.pic')].map((el) => rel(el.getBoundingClientRect()));
    const text = [];
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      if (!n.textContent.trim() || /^[\s_.…]+$/.test(n.textContent)) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width > 1) text.push(rel(r));
    }
    return { fields, wlines, blanks, boxes, pics, text, nPages: pages.length };
  });
}

// ---- Bewertung
function score(gt, out, keys) {
  const res = [];
  const pts = (l) => {
    const p = [];
    for (const s of l.strokes) for (let i = 0; i < s.length; i += 3) p.push([s[i], s[i + 1]]);
    return p;
  };
  const inR = (p, r, pad = 0) => p[0] >= r.x0 - pad && p[0] <= r.x1 + pad && p[1] >= r.y0 - pad && p[1] <= r.y1 + pad;
  const ids = [...new Set(gt.fields.map((f) => f.id))];
  const layouts = out.layouts.map((l) => ({ ...l, pts: pts(l) }));
  // Überlappung mit gedrucktem Text/Bildern (alle Antworten)
  let overlapPts = 0, totalPts = 0;
  for (const l of layouts) for (const p of l.pts) {
    totalPts++;
    const hit = gt.text.some((r) => r.page === l.page && inR(p, { x0: r.x0 + 0.4, y0: r.y0 + 0.6, x1: r.x1 - 0.4, y1: r.y1 - 0.6 })) || gt.pics.some((r) => r.page === l.page && inR(p, r, -0.3));
    if (hit) overlapPts++;
  }
  for (const id of ids) {
    const fr = gt.fields.filter((f) => f.id === id);
    const isCloze = gt.blanks.some((b) => b.id === id);
    const isCell = fr.some((f) => f.cell);
    const key = keys && keys[id];
    const row = { id, kind: isCloze ? 'lücke' : isCell ? 'tabelle' : gt.wlines.some((w) => w.id === id) ? 'linie' : fr.length && gt.pics.length ? 'frei' : 'frei/kasten', ok: true, why: [] };
    // Layouts, deren Punkte überwiegend in diesem Feld liegen
    const mine = layouts.filter((l) => {
      const inside = l.pts.filter((p) => fr.some((r) => r.page === l.page && inR(p, r, 2))).length;
      return l.pts.length && inside / l.pts.length > 0.5;
    });
    const all = mine.flatMap((l) => l.pts.map((p) => ({ p, page: l.page })));
    if (!mine.length) {
      row.ok = false;
      row.why.push('keine Antwort im Feld');
    } else {
      const inside = all.filter(({ p, page }) => fr.some((r) => r.page === page && inR(p, r, 1.5))).length / all.length;
      row.inside = Math.round(inside * 100);
      if (inside < 0.97) (row.ok = false), row.why.push(`nur ${row.inside}% im Feld`);
      const txt = mine.map((l) => l.text).join(' ');
      if (key) {
        const ks = Array.isArray(key) ? key : [key];
        const miss = ks.filter((k) => !txt.toLowerCase().includes(k.toLowerCase()));
        if (miss.length) (row.ok = false), row.why.push(`falscher Text (fehlt: ${miss.join(', ')})`);
      }
      const caps = mine.map((l) => l.cap).filter(Boolean);
      if (caps.length) row.cap = +Math.min(...caps).toFixed(2);
      // Linien: Grundlinien auf den Linien
      const wl = gt.wlines.filter((w) => w.id === id);
      if (wl.length && !isCloze) {
        const rows = mine.flatMap((l) => (l.rows || []).map((r) => ({ ...r, page: l.page })));
        let worst = 0, off = 0;
        for (const r of rows) {
          const d = Math.min(...wl.filter((w) => w.page === r.page).map((w) => Math.abs(w.y - r.y)));
          worst = Math.max(worst, d);
          if (d > 1.2) off++;
        }
        row.lineErr = +worst.toFixed(2);
        row.rows = `${rows.length}/${wl.length}`;
        if (off) (row.ok = false), row.why.push(`${off} Zeile(n) nicht auf einer Linie (max ${row.lineErr} mm)`);
        const pitch = wl.length > 1 ? Math.abs(wl[1].y - wl[0].y) : 9;
        if (row.cap && row.cap > pitch * 0.68) (row.ok = false), row.why.push(`zu groß für die Linien (${row.cap} mm bei ${pitch.toFixed(1)} mm)`);
      }
      if (row.cap && (row.cap < 2.4 || row.cap > 6)) (row.ok = false), row.why.push(`Schriftgröße ${row.cap} mm`);
      if (mine.some((l) => l.overflow)) row.why.push('(Überlauf gemeldet)');
    }
    // Lücken: jede Lücke einzeln
    if (isCloze) {
      const bl = gt.blanks.filter((b) => b.id === id);
      const fill = Array.isArray(key) ? key : [];
      let good = 0;
      bl.forEach((b, i) => {
        const area = { x0: b.x0 - 3, x1: b.x1 + 3, y0: b.y - 8, y1: b.y + 2.5 };
        const cand = layouts.flatMap((l) => (l.pieces ? l.pieces.map((pc) => ({ page: l.page, text: pc.text, pts: pts(pc) })) : [l]));
        const here = cand.filter((l) => l.page === b.page && l.pts.length && l.pts.filter((p) => inR(p, area)).length / l.pts.length > 0.8);
        if (here.length === 1 && (!fill[i] || here[0].text.toLowerCase().includes(fill[i].toLowerCase()))) good++;
      });
      row.blanks = `${good}/${bl.length}`;
      if (good < bl.length) (row.ok = false), row.why.push(`Lücken richtig gefüllt: ${good}/${bl.length}`);
    }
    res.push(row);
  }
  // Ankreuzen
  const want = gt.boxes.filter((b) => b.id);
  if (gt.boxes.length) {
    let good = 0, bad = 0;
    for (const b of gt.boxes) {
      const cand = layouts.flatMap((l) => (l.pieces ? l.pieces.map((pc) => ({ page: l.page, pts: pts(pc) })) : [l]));
      const marked = cand.some((l) => l.page === b.page && l.pts.filter((p) => inR(p, b, 0.5)).length >= 6 && l.pts.every((p) => inR(p, b, 2.5)));
      if (marked && b.id) good++;
      if (marked && !b.id) bad++;
    }
    res.push({ id: 'X', kind: 'kreuz', ok: good === want.length && !bad, why: good === want.length && !bad ? [] : [`Kreuze richtig ${good}/${want.length}, falsch ${bad}`] });
  }
  return { rows: res, overlap: totalPts ? overlapPts / totalPts : 0 };
}

// ---- Foto-Variante: drehen, Licht, Rauschen, JPEG (im Browser)
async function photoOf(ctxPage, pngB64, angle, hard = false) {
  return ctxPage.evaluate(async ([b64, angle, hard]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#6b6258'; g.fillRect(0, 0, W, H); // Tisch
    let src = img;
    if (hard && !window.__noPersp) {
      // echte Perspektive (Kamera leicht geneigt): Blattrechteck → Trapez, oben 3 % schmaler
      const { homography } = await import('/js/ws-scan.js');
      const T = [[W * 0.015, 0], [W * 0.985, 0], [W, H], [0, H]];
      const Hi = homography(T, [[0, 0], [W, 0], [W, H], [0, H]]);
      const s0 = document.createElement('canvas'); s0.width = W; s0.height = H;
      const sg0 = s0.getContext('2d'); sg0.drawImage(img, 0, 0);
      const sd = sg0.getImageData(0, 0, W, H).data;
      const t = document.createElement('canvas'); t.width = W; t.height = H;
      const tg = t.getContext('2d'); const td = tg.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const z = Hi[6] * x + Hi[7] * y + 1, u = Math.round((Hi[0] * x + Hi[1] * y + Hi[2]) / z), v = Math.round((Hi[3] * x + Hi[4] * y + Hi[5]) / z);
        const o = (y * W + x) * 4;
        if (u >= 0 && u < W && v >= 0 && v < H) { const i = (v * W + u) * 4; td.data[o] = sd[i]; td.data[o + 1] = sd[i + 1]; td.data[o + 2] = sd[i + 2]; }
        else { td.data[o] = 107; td.data[o + 1] = 98; td.data[o + 2] = 88; }
        td.data[o + 3] = 255;
      }
      tg.putImageData(td, 0, 0);
      src = t;
    }
    g.save();
    g.translate(W / 2, H / 2); g.rotate(angle * Math.PI / 180); g.scale(0.94, 0.94);
    g.drawImage(src, -W / 2, -H / 2);
    g.restore();
    if (hard) {
      // harter Schatten (Hand/Handy) über dem rechten unteren Viertel, weiche Kante
      const sg = g.createLinearGradient(W * 0.45, H * 0.45, W * 0.55, H * 0.55);
      sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(20,15,10,0.38)');
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
    }
    // Licht von oben links
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, 'rgba(255,250,235,0.0)'); gr.addColorStop(1, 'rgba(40,30,20,0.28)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const d = g.getImageData(0, 0, W, H);
    let z = 1; const zufall = () => (z = (z * 48271) % 2147483647) / 2147483647; // immer dasselbe Rauschen: Läufe sind vergleichbar
    for (let i = 0; i < d.data.length; i += 4) { const n = (zufall() - 0.5) * 18; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    g.putImageData(d, 0, 0);
    if (hard) {
      // niedrige Auflösung (altes Handy / weit weg fotografiert)
      const lo = document.createElement('canvas'); lo.width = Math.round(W * 0.62); lo.height = Math.round(H * 0.62);
      lo.getContext('2d').drawImage(c, 0, 0, lo.width, lo.height);
      return lo.toDataURL('image/jpeg', 0.75).split(',')[1];
    }
    return c.toDataURL('image/jpeg', 0.82).split(',')[1];
  }, [pngB64, angle, hard]);
}

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { cwd: REPO, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
const font = FONT ? JSON.parse(readFileSync(resolve(FONT), 'utf8')) : makeFont();
if (CURSIVE) font.cursive = { glyphs: font.glyphs };
const SZ = args.find((a) => a.startsWith('--size='));
const MS = args.find((a) => a.startsWith('--mess='));
const base = { size: SZ ? +SZ.slice(7) : 1, messiness: MS ? +MS.slice(7) : 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1234, cursive: CURSIVE, stripMd: true };
const summary = [];
try {
  const sctx = await browser.newContext({ viewport: { width: 794, height: 1123 } });
  const spage = await sctx.newPage();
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
  if (NOPERSP) await app.evaluate(() => (window.__noPersp = true));
  const LIST = args.includes('--set4') ? SHEETS4 : args.includes('--set3') ? SHEETS3 : args.includes('--set2') ? SHEETS2 : args.includes('--all') ? [...SHEETS, ...SHEETS2, ...SHEETS3] : SHEETS;
  for (const sh of LIST) {
    if (filter && !sh.name.includes(filter)) continue;
    if (TEIL && LIST.indexOf(sh) % TEIL[1] !== TEIL[0]) continue;
    await spage.emulateMedia({ media: 'print' });
    await spage.setContent(`<!doctype html><meta charset="utf-8"><style>${CSS}</style>${sh.html}`);
    await spage.evaluate(() => document.fonts.ready);
    const gt = await measure(spage);
    const variants = [];
    if (!ONLYPHOTO) {
      const pdf = await spage.pdf({ preferCSSPageSize: true, printBackground: true });
      variants.push({ tag: 'pdf', b64: pdf.toString('base64'), type: 'application/pdf', file: `${sh.name}.pdf` });
    }
    if ((PHOTO || ONLYPHOTO) && gt.nPages === 1) {
      await spage.emulateMedia({ media: 'screen' });
      const shotCtx = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
      const sp = await shotCtx.newPage();
      await sp.setContent(`<!doctype html><meta charset="utf-8"><style>${CSS}</style>${sh.html}`);
      const png = (await sp.screenshot({ fullPage: false })).toString('base64');
      await shotCtx.close();
      const HARD = args.includes('--hard');
      const angle = HARD ? -3.5 : 1.6;
      variants.push({ tag: 'foto', b64: await photoOf(app, png, angle, HARD), type: 'image/jpeg', file: `${sh.name}.jpg`, angle, hard: HARD });
    }
    for (const v of variants) {
      const out = await app.evaluate(([b64, name, type, raw, font, base]) => window.runBench(b64, name, type, raw, font, base), [v.b64, v.file, v.type, sh.answer, font, base]);
      out.pngs.forEach((u, i) => writeFileSync(join(outDir, `${sh.name}-${v.tag}-${i + 1}.png`), Buffer.from(u.split(',')[1], 'base64')));
      let g = gt;
      if (v.tag === 'foto') g = photoGt(gt, out, v.angle, v.hard);
      const sc = score(g, out, sh.keys || KEYS[sh.name]);
      if (sh.forbid) { const all = out.layouts.map((l) => l.text).join(' | '); const bad = sh.forbid.filter((f) => all.includes(f)); sc.rows.push({ id: 'T', kind: 'text', ok: !bad.length, why: bad.length ? [`unerwünschter Text: ${bad.join(', ')}`] : [] }); }
      const fails = sc.rows.filter((r) => !r.ok);
      summary.push({ sheet: sh.name, v: v.tag, ok: sc.rows.length - fails.length, n: sc.rows.length, overlap: sc.overlap });
      console.log(`\n== ${sh.name} [${v.tag}] ${fails.length ? '❌' : '✅'} ${sc.rows.length - fails.length}/${sc.rows.length}  Überlappung mit Druck ${(sc.overlap * 100).toFixed(1)}%  (${Math.round(out.ms)} ms)`);
      console.log('   Aufgaben erkannt:', out.anchors.map((a) => a.id).join(', ') || '–', v.tag === 'foto' ? `| entzerrt ${out.pages[0].map && out.pages[0].map.quad ? 'ja' : 'nein'}, Rest-Schräglage ${out.pages[0].deskew}° (Foto ${v.angle}°)` : '');
      if (v.tag === 'foto') writeFileSync(join(outDir, `${sh.name}-foto-input.jpg`), Buffer.from(v.b64, 'base64'));
      for (const r of sc.rows) console.log(`   ${r.ok ? '✓' : '✗'} ${r.id.padEnd(4)} ${String(r.kind).padEnd(8)} ${r.inside != null ? `im Feld ${r.inside}%` : ''} ${r.cap ? `cap ${r.cap}mm` : ''} ${r.rows ? `Zeilen ${r.rows}` : ''} ${r.lineErr != null ? `Linienfehler ${r.lineErr}mm` : ''} ${r.blanks ? `Lücken ${r.blanks}` : ''} ${r.why.join('; ')}`);
      if (out.notes.length) console.log('   Hinweise:', out.notes.join(' | '));
      if (args.includes('--dbg')) { console.log('   Regionen:', JSON.stringify(out.regionsDbg)); console.log('   hsegs:', JSON.stringify(out.hsegs)); console.log('   cells:', JSON.stringify(out.cells)); console.log('   segs:', JSON.stringify(out.segsDbg)); console.log('   short:', JSON.stringify(out.dbgShort)); console.log('   layouts:', JSON.stringify(out.layouts.map((l) => [l.id, l.kind, l.text.slice(0, 40), (l.rows || []).map((r) => +r.y.toFixed(1))]))); console.log('   lines:', JSON.stringify(out.pages[0].lines.map((l) => [l.text, l.x0|0, l.x1|0, +l.y0.toFixed(1), +l.y1.toFixed(1)]))); }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
const tot = summary.reduce((a, s) => a + s.ok, 0), all = summary.reduce((a, s) => a + s.n, 0);
console.log(`\nGESAMT: ${tot}/${all} Felder richtig (${Math.round((tot / all) * 100)}%), Blätter fehlerfrei: ${summary.filter((s) => s.ok === s.n).length}/${summary.length}, mittlere Überlappung ${(summary.reduce((a, s) => a + s.overlap, 0) / summary.length * 100).toFixed(2)}%`);
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));

// Soll-Werte für die Foto-Variante: Foto ist 0,94× verkleinert und um angle gedreht (um die Bildmitte);
// die App gibt Koordinaten in ihrem Bild-Raum (A4-Breite = 595 pt). Hat die App entzerrt, steht in out.pages[0].map
// die Abbildung Original-Foto → App-Bild: { angle (Grad), cx, cy (mm im Foto), crop?: { x0, y0, k } }.
function photoGt(gt, out, angle, hard = false) {
  const pg = out.pages[0];
  const Wmm = 210, Hmm = 297;
  const appW = pg.wPt / (72 / 25.4), appH = pg.hPt / (72 / 25.4);
  const map = pg.map || null;
  const tf = ([x, y]) => {
    if (map && map.quad) {
      // App hat das Blatt entzerrt (0,8 % Rand nach innen): Blatt-mm ≈ App-mm (bis auf eine kleine Restdrehung)
      let px = Wmm / 2 + (x - Wmm / 2) / 0.992, py = Hmm / 2 + (y - Hmm / 2) / 0.992;
      if (map.angle) {
        const b = (-map.angle * Math.PI) / 180, dx = px - map.cx, dy = py - map.cy;
        px = dx * Math.cos(b) - dy * Math.sin(b) + map.cx;
        py = dx * Math.sin(b) + dy * Math.cos(b) + map.cy;
      }
      return [px * (appW / Wmm), py * (appW / Wmm)];
    }
    // Blatt-mm → Foto-mm (bei hard: erst Perspektive)
    if (hard && !NOPERSP) x = Wmm / 2 + (x - Wmm / 2) * (0.97 + 0.03 * (y / Hmm));
    let X = (x - Wmm / 2) * 0.94, Y = (y - Hmm / 2) * 0.94;
    const a = (angle * Math.PI) / 180;
    let px = X * Math.cos(a) - Y * Math.sin(a) + Wmm / 2, py = X * Math.sin(a) + Y * Math.cos(a) + Hmm / 2;
    if (map) {
      // Foto-mm → App-mm: die App hat um -angle gedreht (um die Bildmitte)
      const b = (-map.angle * Math.PI) / 180;
      const dx = px - map.cx, dy = py - map.cy;
      px = dx * Math.cos(b) - dy * Math.sin(b) + map.cx;
      py = dx * Math.sin(b) + dy * Math.cos(b) + map.cy;
    }
    return [px * (appW / Wmm), py * (appW / Wmm)];
  };
  const rect = (r) => {
    const c = [tf([r.x0, r.y0]), tf([r.x1, r.y0]), tf([r.x0, r.y1]), tf([r.x1, r.y1])];
    return { ...r, x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), y1: Math.max(...c.map((p) => p[1])) };
  };
  const line = (w) => ({ ...rect(w), y: tf([(w.x0 + w.x1) / 2, w.y])[1] });
  return { ...gt, fields: gt.fields.map(rect), wlines: gt.wlines.map(line), blanks: gt.blanks.map(line), boxes: gt.boxes.map(rect), pics: gt.pics.map(rect), text: gt.text.map(rect) };
}
