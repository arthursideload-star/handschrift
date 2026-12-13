// Nimmt die App-Szenen für das TikTok-Video auf: echte App im Browser (Playwright), lokaler Dev-Server,
// Testkonto aus tests/fake-supabase.js (kein echtes Konto, nichts geht an die echte Datenbank).
//
//   node video/aufnahme.mjs              alle Szenen
//   node video/aufnahme.mjs tafel ...    nur diese Szenen (schrift, liste, aufsatz, mindmap, zeitstrahl, vokabeln,
//                                        arbeitsblatt, tafel)
//
// Ergebnis in video/out/aufnahme/:
//   *.png             Bildschirmfotos der App (820 × 1180 CSS-Pixel, Pixeldichte 2 – wie ein iPad hochkant)
//   seiten/*.json     Seiten, wie die App sie berechnet (Papier, Stift, Striche) – die Bühne zeichnet sie mit dem
//                     Zeichner der App (js/render.js) in jeder Größe scharf und Strich für Strich
//   aufnahme.json     Lage der wichtigen Elemente in den Bildschirmfotos (für Kamerafahrten) und weitere Angaben
//
// Die Handschrift ist eine Ersatzschrift aus freien Schriften (video/schrift/), bis echte Buchstaben da sind.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { signedIn } from '../tests/login-helper.mjs';
import { LISTE, AUFSATZ, MINDMAP, ZEITSTRAHL, VOKABELN, LOESUNG } from './inhalte/inhalte.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'video/out/aufnahme');
const SEITEN = join(OUT, 'seiten');
const PORT = 4317;
const BASE = `http://localhost:${PORT}/`;
const VIEW = { width: 820, height: 1180 };
const DSF = 2;

const want = new Set(process.argv.slice(2));
const run = (name) => !want.size || want.has(name);
mkdirSync(SEITEN, { recursive: true });
const metaFile = join(OUT, 'aufnahme.json');
const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : { shots: {}, seiten: {}, extra: {} };
const saveMeta = () => writeFileSync(metaFile, JSON.stringify(meta, null, 1));

// ------------------------------------------------------------------ Vorbereitung
const fontFile = join(ROOT, 'video/out/schrift.json');
if (!existsSync(fontFile)) {
  await new Promise((res, rej) => spawn(process.execPath, [join(ROOT, 'video/schrift/bau-schrift.mjs')], { stdio: 'inherit' }).on('exit', (c) => (c ? rej(new Error('bau-schrift')) : res())));
}
const FONT = JSON.parse(readFileSync(fontFile, 'utf8'));

const server = spawn(process.execPath, [join(ROOT, 'scripts/dev-server.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
const log = (...a) => console.log('•', ...a);
const errors = [];

async function newApp({ font = FONT, view = VIEW } = {}) {
  const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: DSF, acceptDownloads: true, locale: 'de-DE' });
  await signedIn(ctx);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('handschrift.zack', 'off'); // Zack, Karo, Gummi aus: in der Bühne spielt Zack selbst
      localStorage.setItem('handschrift.zackIntro', '1');
    } catch (_) { /* egal */ }
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { value: undefined });
    window.__res = null;
    window.__resN = 0;
    document.addEventListener('handschrift:preview', (e) => { window.__res = e.detail.res; window.__resN++; });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE);
  if (font) {
    await page.evaluate((f) => new Promise((resolve, reject) => {
      const req = indexedDB.open('handschrift', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(f, 'font');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      };
    }), font);
    await page.reload();
  }
  await page.waitForSelector('#app-version');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  return { ctx, page };
}

/** Wartet, bis die Vorschau nach einer Änderung neu gezeichnet ist (und dann eine Weile still bleibt). */
async function settle(page, action) {
  const n0 = await page.evaluate(() => window.__resN);
  await action();
  await page.waitForFunction((n) => window.__resN > n, n0, { timeout: 20000 }).catch(() => {});
  let n = -1;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(350);
    const m = await page.evaluate(() => window.__resN);
    if (m === n) break;
    n = m;
  }
}

const setRange = (page, sel, v) => page.$eval(sel, (el, val) => {
  el.value = String(val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, v);
const selectByText = (page, sel, re) => page.$eval(sel, (el, src) => {
  const rx = new RegExp(src, 'i');
  const o = [...el.options].find((x) => rx.test(x.textContent));
  if (!o) throw new Error(`Option ${src} fehlt: ${[...el.options].map((x) => x.textContent).join(' | ')}`);
  el.value = o.value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, re.source);
const setChecked = (page, sel, on) => page.$eval(sel, (el, v) => { if (el.checked !== v) el.click(); }, on);

/** Rechtecke (CSS-Pixel im Bildschirmfoto) der genannten Elemente. */
async function rects(page, sels) {
  return page.evaluate((s) => {
    const out = {};
    for (const [k, q] of Object.entries(s)) {
      const el = document.querySelector(q);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out[k] = { x: +r.left.toFixed(1), y: +r.top.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
    }
    return out;
  }, sels);
}

async function shot(page, name, sels = {}) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  meta.shots[name] = { file: `${name}.png`, w: VIEW.width, h: VIEW.height, dsf: DSF, rects: await rects(page, sels) };
  saveMeta();
}

/** Die zuletzt gezeichnete Seite (erste Seite) als JSON – genau das, was die App zeichnet. */
async function seite(page, name) {
  const data = await page.evaluate(() => {
    const r = window.__res;
    if (!r) return null;
    const p = r.pages[0];
    const rd = (v) => Math.round(v * 1000) / 1000;
    return {
      page: r.page, paper: r.paper, pen: r.pen, cursive: !!r.cursive, pages: r.pages.length,
      strokes: p.strokes.map((s) => ({ c: s.color || null, p: Array.from(s, rd) })),
    };
  });
  if (!data) throw new Error(`keine Seite für ${name}`);
  writeFileSync(join(SEITEN, `${name}.json`), JSON.stringify(data));
  meta.seiten[name] = { file: `seiten/${name}.json`, w: data.page.w, h: data.page.h, strokes: data.strokes.length };
  saveMeta();
  return data;
}

async function tab(page, name) {
  await page.click(`[data-tab="${name}"]`);
  await page.waitForTimeout(500);
}
const scriptBtn = (tabName, v) => `#tab-${tabName} [data-script] [data-v="${v}"]`;

// ------------------------------------------------------------------ Szenen
async function szeneSchrift() {
  log('Schrift anlegen (leere Schrift, Zeichnen auf der Fläche)');
  const { ctx, page } = await newApp({ font: null });
  await tab(page, 'font');
  await page.click('#font-mode [data-v="print"]');
  await page.waitForTimeout(400);
  const sels = { pad: '#pad', progress: '#font-progress', charset: '#charset', mode: '#font-mode', variants: '#variants', save: '#pad-save', cur: '#cur-char' };
  await shot(page, 'schrift-leer', sels);
  // Felix-Buchstaben aus der Ersatzschrift mit der Maus auf die Fläche zeichnen (wie mit dem Finger/Stift)
  const VIEWG = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 };
  const padGeo = await page.$eval('#pad', (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; });
  const s = Math.min(padGeo.width / (VIEWG.x1 - VIEWG.x0), padGeo.height / (VIEWG.y1 - VIEWG.y0));
  const ox = (padGeo.width - (VIEWG.x1 - VIEWG.x0) * s) / 2, oy = (padGeo.height - (VIEWG.y1 - VIEWG.y0) * s) / 2;
  const toClient = (x, y) => [padGeo.left + ox + (x - VIEWG.x0) * s, padGeo.top + oy + (y - VIEWG.y0) * s];
  const frames = [];
  let fi = 0;
  const grab = async () => {
    const name = `schrift-z${String(fi++).padStart(2, '0')}`;
    await shot(page, name, sels);
    frames.push(name);
  };
  async function drawGlyph(ch, variant, every) {
    const strokes = FONT.glyphs[ch][variant % FONT.glyphs[ch].length].s;
    let k = 0;
    for (const st of strokes) {
      const pts = [];
      for (let i = 0; i < st.length; i += 3) pts.push(toClient(st[i] + 0.05, st[i + 1]));
      await page.mouse.move(pts[0][0], pts[0][1]);
      await page.mouse.down();
      for (const [x, y] of pts.slice(1)) {
        await page.mouse.move(x, y);
        if (every && ++k % every === 0) await grab();
      }
      await page.mouse.up();
    }
  }
  await drawGlyph('a', 0, 4);
  await grab();
  await page.click('#pad-save');
  await page.waitForTimeout(250);
  await grab();
  await drawGlyph('a', 1, 7);
  await page.click('#pad-save');
  await page.waitForTimeout(250);
  await grab();
  await drawGlyph('a', 2, 9);
  await page.click('#pad-save'); // nach drei Varianten geht es von selbst zum nächsten Zeichen
  await page.waitForTimeout(350);
  await grab();
  await drawGlyph('b', 0, 5);
  await grab();
  meta.extra.schriftFrames = frames;
  saveMeta();
  await ctx.close();

  // Zeitraffer: Fortschritt mit immer mehr fertigen Zeichen (echte App-Zustände), dann Schreibschrift
  const order = Object.keys(FONT.glyphs);
  const charsets = await (async () => {
    const { ctx: c2, page: p2 } = await newApp({ font: null });
    const all = await p2.evaluate(async () => { const m = await import('/js/charset.js'); return m.GROUPS.flatMap((g) => [...g.chars]); });
    await c2.close();
    return all;
  })();
  const part = (k) => {
    const keep = new Set(charsets.slice(0, Math.round(charsets.length * k)));
    return { ...FONT, glyphs: Object.fromEntries(order.filter((ch) => keep.has(ch)).map((ch) => [ch, FONT.glyphs[ch]])), cursive: { glyphs: {} } };
  };
  for (const [k, name] of [[0.35, 'schrift-35'], [0.7, 'schrift-70'], [1, 'schrift-voll']]) {
    const { ctx: c3, page: p3 } = await newApp({ font: k === 1 ? FONT : part(k) });
    await tab(p3, 'font');
    await p3.click('#font-mode [data-v="print"]');
    await p3.waitForTimeout(400);
    // Fortschritt und Zeichenliste stehen unter der Zeichenfläche: dorthin scrollen
    await p3.evaluate(() => document.getElementById('font-progress').scrollIntoView({ block: 'start' }));
    await p3.waitForTimeout(300);
    await shot(p3, name, sels);
    if (k === 1) {
      await p3.evaluate(() => scrollTo(0, 0));
      await p3.waitForTimeout(200);
      await p3.click('#font-mode [data-v="cursive"]');
      await p3.waitForTimeout(500);
      await shot(p3, 'schrift-schreibschrift', { ...sels, hint: '#font-mode-hint' });
    }
    await c3.close();
  }
}

async function schreibenGrund(page, { mode, script, size, format = /^A5/, paper = /Liniert.*Mittel/ }) {
  await tab(page, 'write');
  await settle(page, () => page.click(`#set-writemode [data-v="${mode}"]`));
  await settle(page, () => page.click(scriptBtn('write', script)));
  await settle(page, () => selectByText(page, '#set-format', format));
  await settle(page, () => page.click('#set-orient [data-v="hoch"]'));
  await settle(page, () => selectByText(page, '#set-paper', paper));
  await settle(page, () => page.click('#set-pen [data-v="ballpoint"]'));
  await settle(page, () => setRange(page, '#set-size', size));
  await settle(page, () => setRange(page, '#set-mess', 25));
}

const WRITE_SELS = { text: '#text', pages: '#pages canvas', strip: '#set-strip', bar: '#tab-write .preview-bar', png: '#export-png', cut: '#export-cut', pdf: '#export-pdf', gn: '#export-gn', mode: '#set-writemode', photo: '#photo-btn' };

async function szeneListe(page) {
  log('Liste „Bis morgen:“');
  await schreibenGrund(page, { mode: 'notes', script: 'print', size: 120 });
  await settle(page, () => page.fill('#text', LISTE));
  await seite(page, 'liste');
}

async function szeneAufsatz(page) {
  log('Aufsatz');
  await schreibenGrund(page, { mode: 'text', script: 'print', size: 118 });
  await settle(page, () => page.fill('#text', AUFSATZ));
  await page.$eval('#text', (el) => { el.scrollTop = 0; el.setSelectionRange(0, 0); el.blur(); });
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'aufsatz-ui', WRITE_SELS);
  await seite(page, 'aufsatz');
  await settle(page, () => selectByText(page, '#set-paper', /Kariert/));
  await seite(page, 'aufsatz-kariert');
  await settle(page, () => page.click('#set-pen [data-v="fountain"]'));
  await seite(page, 'aufsatz-fueller');
  await settle(page, () => setRange(page, '#set-mess', 85));
  await seite(page, 'aufsatz-unordentlich');
  // zurück für die Export-Szene: liniert, Kugelschreiber, normal
  await settle(page, () => setRange(page, '#set-mess', 25));
  await settle(page, () => page.click('#set-pen [data-v="ballpoint"]'));
  await settle(page, () => selectByText(page, '#set-paper', /Liniert.*Mittel/));
  await seite(page, 'aufsatz-export');
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'export-ui', WRITE_SELS);
}

async function szeneMindmap(page) {
  log('Mindmap');
  await tab(page, 'mindmap');
  await settle(page, () => page.click(scriptBtn('mindmap', 'print')));
  await settle(page, () => page.click('#mindmap-orient [data-v="quer"]'));
  await settle(page, () => setChecked(page, '#mindmap-color', true));
  await settle(page, () => setRange(page, '#mindmap-size', 115));
  await settle(page, () => page.fill('#mindmap-text', MINDMAP));
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'mindmap-ui', { text: '#mindmap-text', pages: '#tab-mindmap .pages canvas', color: '#mindmap-color' });
  await seite(page, 'mindmap');
}

async function szeneZeitstrahl(page) {
  log('Zeitstrahl');
  await tab(page, 'timeline');
  await settle(page, () => page.click(scriptBtn('timeline', 'print')));
  await settle(page, () => page.fill('#timeline-title', ZEITSTRAHL.titel));
  await settle(page, () => setRange(page, '#timeline-size', 110));
  await settle(page, () => setChecked(page, '#timeline-color', true));
  await settle(page, () => page.click('#timeline-dir [data-v="waagerecht"]'));
  await settle(page, () => page.click('#timeline-orient [data-v="quer"]'));
  await settle(page, () => page.fill('#timeline-text', ZEITSTRAHL.text));
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'zeitstrahl-ui', { text: '#timeline-text', pages: '#tab-timeline .pages canvas', dir: '#timeline-dir' });
  await seite(page, 'zeitstrahl-waagerecht');
  await settle(page, () => page.click('#timeline-dir [data-v="senkrecht"]'));
  await settle(page, () => page.click('#timeline-orient [data-v="hoch"]'));
  await seite(page, 'zeitstrahl-senkrecht');
}

async function szeneVokabeln(page) {
  log('Vokabeln');
  await tab(page, 'table');
  await settle(page, () => page.click(scriptBtn('table', 'print')));
  await settle(page, () => page.fill('#table-title', VOKABELN.titel));
  await settle(page, () => setChecked(page, '#table-header', true));
  await settle(page, () => setChecked(page, '#table-color', false));
  await settle(page, () => page.click('#table-orient [data-v="hoch"]'));
  await settle(page, () => setRange(page, '#table-size', 115));
  await settle(page, () => page.fill('#table-text', VOKABELN.text));
  await page.$eval('#table-text', (el) => { el.scrollTop = 0; el.blur(); });
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'vokabeln-ui', { text: '#table-text', pages: '#tab-table .pages canvas', header: '#table-header' });
  await seite(page, 'vokabeln');
}

async function szeneArbeitsblatt(page) {
  log('Arbeitsblatt (eigenes PDF)');
  const pdfFile = join(OUT, 'Arbeitsblatt-Mathe.pdf');
  const pp = await browser.newPage();
  await pp.goto(`${BASE}video/inhalte/arbeitsblatt.html`);
  await pp.pdf({ path: pdfFile, preferCSSPageSize: true, printBackground: true });
  await pp.close();
  await tab(page, 'worksheet');
  await settle(page, () => page.click(scriptBtn('worksheet', 'print')));
  await page.setInputFiles('#ws-file', pdfFile);
  await page.waitForFunction(() => /Erkannte Aufgaben/.test(document.getElementById('ws-info').textContent), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const wsSels = { info: '#ws-info', text: '#ws-text', pages: '#ws-pages canvas', bar: '#tab-worksheet .preview-bar', selbar: '#ws-sel-bar' };
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'ws-leer', wsSels);
  await page.fill('#ws-text', LOESUNG);
  await page.waitForTimeout(1500);
  const info = await page.textContent('#ws-page-info');
  if (!/6 Antworten/.test(info)) throw new Error(`Arbeitsblatt: ${info}`);
  await page.$eval('#ws-text', (el) => { el.scrollTop = 0; el.blur(); });
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'ws-fertig', wsSels);
  // leeres Blatt und gelöstes Blatt in hoher Auflösung (Export „Bild“ der App)
  const geo = await page.evaluate(async () => {
    const m = await import('/js/worksheet-ui.js');
    const ws = m.worksheetState;
    const pg = ws.sheet.pages[0];
    return {
      blatt: pg.canvas.toDataURL('image/png'), wPt: pg.wPt, hPt: pg.hPt,
      answers: [...ws.layouts.values()].map((l) => ({ id: l.id, text: l.text, bb: l.bb })),
    };
  });
  writeFileSync(join(OUT, 'ws-blatt.png'), Buffer.from(geo.blatt.split(',')[1], 'base64'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ws-export-png')]);
  await dl.saveAs(join(OUT, 'ws-export.png'));
  const PT_MM = 72 / 25.4;
  meta.extra.arbeitsblatt = { mmW: geo.wPt / PT_MM, mmH: geo.hPt / PT_MM, exportPxPerMm: Math.min(10, 2200 / (geo.wPt / PT_MM)), answers: geo.answers };
  saveMeta();
  // eine Antwort antippen und verschieben („20“ in die Mitte der Lücke)
  const pos = () => page.evaluate(async () => {
    const m = await import('/js/worksheet-ui.js');
    const ws = m.worksheetState;
    const lay = ws.layouts.get('1b');
    const c = document.querySelector('#ws-pages canvas');
    const r = c.getBoundingClientRect(), pg = ws.sheet.pages[0];
    const k = r.width / (pg.wPt / (72 / 25.4));
    return { x: r.left + ((lay.bb.x0 + lay.bb.x1) / 2) * k, y: r.top + ((lay.bb.y0 + lay.bb.y1) / 2) * k, k, sel: ws.sel };
  });
  let p = await pos();
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(400);
  await shot(page, 'ws-auswahl', { ...wsSels, ziel: '#ws-sel-hit' });
  meta.extra.wsTap = { x: p.x, y: p.y };
  p = await pos();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 6 * p.k, p.y - 0.6 * p.k, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const p2 = await pos();
  meta.extra.wsMove = { from: { x: p.x, y: p.y }, to: { x: p2.x, y: p2.y } };
  await shot(page, 'ws-verschoben', { ...wsSels, ziel: '#ws-sel-hit' });
  saveMeta();
}

async function szeneTafel(page) {
  log('Tafelbild (selbst gebaute Tafel → Erkennung auf dem Gerät)');
  const jpg = join(OUT, 'tafel.jpg');
  const tp = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  await tp.goto(`${BASE}video/inhalte/tafel.html`);
  await tp.evaluate(() => document.fonts.ready);
  await tp.waitForTimeout(300);
  await tp.screenshot({ path: jpg, type: 'jpeg', quality: 90 });
  await tp.close();
  await schreibenGrund(page, { mode: 'notes', script: 'cursive', size: 112 });
  await page.click('#photo-btn');
  await page.setInputFiles('.board-dialog input[data-file]:not([capture])', jpg);
  await page.waitForSelector('.board-dialog [data-pane="crop"]:not([hidden])');
  await page.waitForTimeout(700);
  const dSels = { dlg: '.board-dialog', crop: '.board-dialog [data-crop]', run: '.board-dialog [data-act="run"]', method: '.board-dialog [data-method]', steps: '.board-dialog .bd-steps' };
  await shot(page, 'tafel-ecken', dSels);
  meta.extra.tafelQuad = await page.evaluate(() => {
    const hs = [...document.querySelectorAll('.board-dialog .bd-handle')];
    return hs.map((h) => { const r = h.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  });
  await page.click('.board-dialog [data-act="run"]');
  await page.waitForSelector('.board-dialog [data-pane="review"]:not([hidden])', { timeout: 300000 });
  await page.waitForTimeout(600);
  const markup = await page.inputValue('.board-dialog [data-markup]');
  const summary = await page.textContent('.board-dialog [data-summary]');
  meta.extra.tafel = { markup, summary };
  if (!/keine unsicheren/.test(summary)) throw new Error(`Tafel: ${summary}\n${markup}`);
  await shot(page, 'tafel-pruefen', { ...dSels, preview: '.board-dialog [data-preview]', summary: '.board-dialog [data-summary]', done: '.board-dialog [data-act="done"]' });
  await settle(page, () => page.click('.board-dialog [data-act="done"]'));
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 0));
  await shot(page, 'tafel-ui', WRITE_SELS);
  await seite(page, 'tafel');
  saveMeta();
}

// ------------------------------------------------------------------ Ablauf
try {
  if (run('schrift')) await szeneSchrift();
  const appScenes = ['liste', 'aufsatz', 'mindmap', 'zeitstrahl', 'vokabeln', 'arbeitsblatt', 'tafel'].filter(run);
  if (appScenes.length) {
    const { ctx, page } = await newApp();
    // Strichstärke 0,5 mm (eine Voreinstellung der App): im Video auf dem Handy besser zu lesen als 0,3 mm.
    // Die Einstellung gilt für alle Bereiche (Schreiben, Mindmap, Zeitstrahl, Tabelle, Arbeitsblatt).
    await tab(page, 'write');
    await page.click('#set-width-presets [data-v="0.5"]');
    await page.waitForTimeout(300);
    const fns = { liste: szeneListe, aufsatz: szeneAufsatz, mindmap: szeneMindmap, zeitstrahl: szeneZeitstrahl, vokabeln: szeneVokabeln, arbeitsblatt: szeneArbeitsblatt, tafel: szeneTafel };
    for (const s of appScenes) await fns[s](page);
    await ctx.close();
  }
  meta.erstellt = new Date().toISOString();
  saveMeta();
  if (errors.length) console.log('Fehler in der App:', errors);
  console.log(`fertig: ${OUT}`);
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) process.exitCode = 1;
