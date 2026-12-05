// Arbeitsblatt-Reiter: Blatt (PDF/Foto) laden, ChatGPT-Lösung einfügen, Antworten werden mit der
// eigenen Handschrift unter die passenden Aufgaben gesetzt. Vorschau mit Antwort-Korrektur (antippen,
// verschieben, größer/kleiner, enger/breiter wie ein Textfeld in GoodNotes), Export als
// Bild, PDF und radierbare GoodNotes-Datei (das Blatt ist dann der Hintergrund).
import { analyzeSheet, fillSheet, PT_MM } from './worksheet.js';
import { loadWorksheet } from './pdfimport.js';
import { drawStrokes } from './render.js';
import { buildPdf, pageContent } from './pdf.js';
import { buildGoodnotes } from './goodnotes.js';
import { deliverFiles, toast } from './util.js';
import { applyTransform, boxOf, fromBox, resizeBox, hitHandle, handlePos, HANDLES, scaleAbout, nudge, pickAt, norm } from './ws-transform.js';

const TEXT_KEY = 'handschrift.ws.text';
const $ = (id) => document.getElementById(id);
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ws = {
  sheet: null, // { name, kind, pages }
  anchors: [], // über alle Seiten
  regions: [], // pro Seite: [{...region}]
  layouts: new Map(), // id → { page, ...layoutAnswer }
  xf: new Map(), // id → { dx, dy, sx, sy } (mm), vom Nutzer korrigiert
  sel: null, // id der gerade angetippten Antwort
  cssW: 600, // Anzeigebreite der Seiten in CSS-Pixeln
  notes: [],
  moveMode: false,
  api: null,
};
export const worksheetState = ws;

export function initWorksheet(api) {
  ws.api = api;
  const ta = $('ws-text');
  ta.value = localStorage.getItem(TEXT_KEY) ?? '';
  ta.addEventListener('input', () => {
    localStorage.setItem(TEXT_KEY, ta.value);
    api.scheduleRender();
  });
  $('ws-load').onclick = () => $('ws-file').click();
  $('ws-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) openFile(f).catch(api.fail);
  });
  $('ws-paste').onclick = async () => {
    try {
      ta.value = await navigator.clipboard.readText();
      ta.dispatchEvent(new Event('input'));
    } catch (_) {
      toast('Einfügen nicht erlaubt – halte ins Textfeld gedrückt und wähle „Einsetzen“.');
    }
  };
  $('ws-clear').onclick = () => {
    ta.value = '';
    ta.dispatchEvent(new Event('input'));
  };
  const size = $('ws-size');
  size.value = api.state.settings.wsSize;
  size.addEventListener('input', () => {
    size.closest('.range').querySelector('output').textContent = `${size.value} %`;
    api.update({ wsSize: Number(size.value) }, true);
  });
  size.closest('.range').querySelector('output').textContent = `${size.value} %`;
  $('ws-debug').onchange = () => draw();
  $('ws-reroll').onclick = () => {
    api.state.settings.seed = Math.floor(Math.random() * 2 ** 31);
    api.saveSettings();
    api.render();
  };
  $('ws-move').onclick = () => {
    ws.moveMode = !ws.moveMode;
    $('ws-move').setAttribute('aria-pressed', String(ws.moveMode));
    $('ws-pages').classList.toggle('moving', ws.moveMode);
  };
  $('ws-reset-pos').onclick = () => {
    ws.xf.clear();
    draw();
  };
  initSelectionBar();
  $('ws-export-png').onclick = () => run(exportPng);
  $('ws-export-pdf').onclick = () => run(exportPdf);
  $('ws-export-gn').onclick = () => run(exportGoodnotes);
  const drop = $('ws-drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => (e.preventDefault(), drop.classList.add('over'))));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => (e.preventDefault(), drop.classList.remove('over'))));
  drop.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) openFile(f).catch(api.fail);
  });
  drop.addEventListener('click', () => $('ws-file').click());
  drop.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), $('ws-file').click()));
}

const run = (fn) => fn().catch(ws.api.fail);

async function openFile(file) {
  const btn = $('ws-load');
  const label = btn.textContent;
  btn.disabled = true;
  const info = $('ws-info');
  try {
    const sheet = await loadWorksheet(file, ({ status, progress }) => {
      info.textContent = `${status}${progress ? ` … ${Math.round(progress * 100)} %` : ' …'}`;
    });
    ws.sheet = sheet;
    ws.xf.clear();
    ws.sel = null;
    ws.analysis = analyzeSheet(sheet);
    ws.anchors = ws.analysis.anchors;
    ws.regions = ws.analysis.regions;
    const ids = ws.anchors.map((a) => a.id);
    const kinds = {};
    for (const r of ws.regions.flat()) if (r.kind && KIND_LABEL[r.kind]) kinds[KIND_LABEL[r.kind]] = (kinds[KIND_LABEL[r.kind]] || 0) + 1;
    const kindText = Object.entries(kinds).map(([k, n]) => `${n}× ${k}`).join(', ');
    info.innerHTML = `<b>${esc(sheet.name)}</b> · ${sheet.pages.length} Seite${sheet.pages.length === 1 ? '' : 'n'}` +
      (sheet.kind === 'photo' ? ' (Foto)' : '') +
      (sheet.pages.some((p) => p.deskew) ? ' · gerade gerückt' : '') +
      (ids.length ? `<br>Erkannte Aufgaben: ${esc(ids.join(', '))}${kindText ? ` · Antwortfelder: ${esc(kindText)}` : ''}` : '<br>Keine Aufgabennummern gefunden – die Lösung kommt unter den Text des Blattes, du kannst sie verschieben.') +
      (sheet.truncated ? '<br>Nur die ersten Seiten wurden geladen.' : '');
    $('ws-drop').hidden = true;
    ws.api.render();
    if (!$('ws-text').value.trim()) $('ws-text').focus();
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ------------------------------------------------------------------ Layout
function penOf() {
  const s = ws.api.state.settings;
  return { type: s.penType, color: s.inkColor, width: ws.api.clampPenWidth(s.penWidth) };
}

export function layoutAll() {
  const { state } = ws.api;
  const s = state.settings;
  ws.layouts = new Map();
  ws.notes = [];
  if (!ws.sheet) return { missing: new Set() };
  const base = { font: state.font, size: (s.wsSize || 100) / 100 * (s.size / 100), messiness: s.messiness / 100, slant: s.slant, letterSpacing: s.letterSpacing / 100, wordSpacing: s.wordSpacing / 100, seed: s.seed, cursive: s.script === 'cursive', stripMd: s.stripMd };
  const res = fillSheet(ws.sheet, ws.analysis, $('ws-text').value, base);
  ws.layouts = res.layouts;
  ws.notes = res.notes;
  ws.regions = res.regions;
  if (ws.sel && !ws.layouts.get(ws.sel)?.bb) {
    ws.sel = null;
    syncSelection();
  }
  return { missing: res.missing };
}

// ------------------------------------------------------------------ Zeichnen
const xfOf = (id) => norm(ws.xf.get(id));
const boxFor = (lay) => (lay?.bb ? boxOf(lay.bb, xfOf(lay.id)) : null);
const strokesOf = (lay) => (lay.bb ? applyTransform(lay.strokes, lay.bb, xfOf(lay.id)) : lay.strokes);
const mmPerCss = (pi) => (ws.sheet.pages[pi].wPt / PT_MM) / (ws.cssW || 600);

function drawPage(canvas, pi, pxPerMm, { overlay = true, withBg = true } = {}) {
  const pg = ws.sheet.pages[pi];
  const W = Math.round((pg.wPt / PT_MM) * pxPerMm), H = Math.round((pg.hPt / PT_MM) * pxPerMm);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  if (withBg) ctx.drawImage(pg.canvas, 0, 0, W, H);
  const pen = penOf();
  for (const lay of ws.layouts.values()) {
    if (lay.page !== pi) continue;
    ctx.save();
    drawStrokes(ctx, strokesOf(lay), pen, pxPerMm);
    const b = boxFor(lay);
    if (overlay && lay.overflow && b && ws.sel !== lay.id) {
      ctx.strokeStyle = 'rgba(224,130,30,.9)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect((b.x0 - 1.5) * pxPerMm, (b.y0 - 1.5) * pxPerMm, (b.x1 - b.x0 + 3) * pxPerMm, (b.y1 - b.y0 + 3) * pxPerMm);
    }
    ctx.restore();
  }
  if (overlay && ws.sel) {
    const lay = ws.layouts.get(ws.sel);
    if (lay && lay.page === pi) drawSelection(ctx, lay, pxPerMm, mmPerCss(pi));
  }
  if (overlay && $('ws-debug').checked) drawFields(ctx, pi, pxPerMm);
}

// Auswahlrahmen mit acht Griffen (Ecken: größer/kleiner, Seitenmitten: enger/breiter bzw. niedriger/höher)
function drawSelection(ctx, lay, pxPerMm, k) {
  const b = boxFor(lay);
  if (!b) return;
  const pad = 1.2;
  const x = (b.x0 - pad) * pxPerMm, y = (b.y0 - pad) * pxPerMm, w = (b.x1 - b.x0 + 2 * pad) * pxPerMm, h = (b.y1 - b.y0 + 2 * pad) * pxPerMm;
  const cssPx = pxPerMm * k; // Canvas-Pixel pro CSS-Pixel
  ctx.save();
  ctx.fillStyle = 'rgba(43,74,203,.06)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(43,74,203,.95)';
  ctx.lineWidth = 1.5 * cssPx;
  ctx.strokeRect(x, y, w, h);
  const r = 6 * cssPx;
  for (const hd of HANDLES) {
    const q = handlePos({ x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad }, hd);
    ctx.beginPath();
    if (hd.hx && hd.hy) ctx.arc(q.x * pxPerMm, q.y * pxPerMm, r, 0, Math.PI * 2);
    else ctx.roundRect(q.x * pxPerMm - r * (hd.hx ? 0.6 : 1.1), q.y * pxPerMm - r * (hd.hy ? 0.6 : 1.1), r * (hd.hx ? 1.2 : 2.2), r * (hd.hy ? 1.2 : 2.2), r * 0.5);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(43,74,203,.95)';
    ctx.lineWidth = 1.8 * cssPx;
    ctx.stroke();
  }
  ctx.restore();
}

// „Erkannte Aufgaben und Felder anzeigen“: Feld je Aufgabe, Linien/Lücken grün, Kästchen und Zellen blau
const KIND_LABEL = { lines: 'Linien', cloze: 'Lücken', checks: 'Ankreuzen', cells: 'Tabelle', box: 'Kasten', free: 'freier Platz', cell: 'Zelle' };
function drawFields(ctx, pi, pxPerMm) {
  const k = pxPerMm / PT_MM;
  const line = (x0, x1, y) => {
    ctx.beginPath();
    ctx.moveTo(x0 * k, y * k);
    ctx.lineTo(x1 * k, y * k);
    ctx.stroke();
  };
  for (const r of ws.regions[pi] || []) {
    ctx.save();
    ctx.fillStyle = 'rgba(43,74,203,.08)';
    ctx.strokeStyle = 'rgba(43,74,203,.6)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
    ctx.strokeRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
    ctx.setLineDash([]);
    // Etikett unten rechts im Feld (verdeckt weder Frage noch Antwort)
    const fs = Math.max(10, 2.6 * pxPerMm);
    ctx.font = `${fs}px system-ui`;
    const label = r.id === '0' ? 'Text' : `${r.id}${KIND_LABEL[r.kind] ? ` · ${KIND_LABEL[r.kind]}` : ''}`;
    const tw = ctx.measureText(label).width;
    const lx = r.right * k - tw - 8, ly = Math.max(r.y0 * k + 3, r.y1 * k - fs - 9);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect(lx - 4, ly, tw + 8, fs + 6);
    ctx.fillStyle = 'rgba(43,74,203,.95)';
    ctx.fillText(label, lx, ly + fs + 1);
    ctx.strokeStyle = 'rgba(29,122,70,.85)';
    ctx.lineWidth = 2;
    for (const s of r.slots || []) line(s.x0, s.x1, s.y);
    if (!r.slots) for (const y of r.baselines || []) line(r.x, r.right, y);
    for (const b of r.blanks || []) line(b.x0, b.x1, b.y);
    ctx.strokeStyle = 'rgba(43,74,203,.85)';
    for (const c of r.checks || []) ctx.strokeRect(c.x0 * k, c.y0 * k, (c.x1 - c.x0) * k, (c.y1 - c.y0) * k);
    for (const row of r.cells || []) for (const c of row.cells) if (c.empty) ctx.strokeRect(c.x0 * k + 2, c.y0 * k + 2, (c.x1 - c.x0) * k - 4, (c.y1 - c.y0) * k - 4);
    ctx.restore();
  }
}

function draw() {
  const wrap = $('ws-pages');
  if (!ws.sheet) {
    wrap.innerHTML = '';
    return;
  }
  const width = Math.max(240, wrap.clientWidth - 2);
  ws.cssW = width;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvases = [...wrap.querySelectorAll('canvas')];
  ws.sheet.pages.forEach((pg, i) => {
    let c = canvases[i];
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'page ws-page';
      c.dataset.page = String(i);
      wrap.append(c);
      attachDrag(c);
    }
    drawPage(c, i, (width * dpr) / (pg.wPt / PT_MM));
    c.style.width = `${width}px`;
  });
  canvases.slice(ws.sheet.pages.length).forEach((c) => c.remove());
}

const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

function select(id) {
  ws.sel = id;
  syncSelection();
  draw();
}

function syncSelection() {
  const bar = $('ws-sel-bar');
  if (bar) bar.hidden = !ws.sel;
  $('ws-pages').classList.toggle('editing', !!ws.sel);
}

function attachDrag(c) {
  let drag = null;
  let tap = null; // Finger: erst beim Loslassen auswählen, damit Scrollen nicht ständig etwas markiert
  const page = () => +c.dataset.page;
  const mmAt = (e) => {
    const r = c.getBoundingClientRect(), pg = ws.sheet.pages[page()];
    const k = (pg.wPt / PT_MM) / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k };
  };
  const items = (pi) => [...ws.layouts.values()].filter((l) => l.page === pi && l.bb).map((l) => ({ id: l.id, box: boxFor(l) }));
  const selLay = () => {
    const l = ws.sel && ws.layouts.get(ws.sel);
    return l && l.page === page() && l.bb ? l : null;
  };
  const start = (kind, lay, p, h) => {
    drag = { kind, id: lay.id, h, start: p, from: xfOf(lay.id), r0: boxFor(lay), moved: false };
  };

  c.addEventListener('pointerdown', (e) => {
    if (!ws.sheet) return;
    const p = mmAt(e);
    const pi = page();
    const touch = e.pointerType === 'touch';
    const sel = selLay();
    // 1) Griffe / Inneres der ausgewählten Antwort
    if (sel) {
      const b = boxFor(sel);
      const h = hitHandle({ x0: b.x0 - 1.2, y0: b.y0 - 1.2, x1: b.x1 + 1.2, y1: b.y1 + 1.2 }, p, (touch ? 13 : 9) * p.k);
      if (h) {
        start('resize', sel, p, h);
        c.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
      if (p.x >= b.x0 - 2 && p.x <= b.x1 + 2 && p.y >= b.y0 - 2 && p.y <= b.y1 + 2) {
        start('move', sel, p);
        c.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
    }
    // 2) andere Antwort antippen
    const hit = pickAt(items(pi), p);
    if (!hit && !ws.moveMode && !ws.sel) return;
    if (touch && !ws.moveMode && !ws.sel) {
      tap = { id: hit ? hit.id : null, x: e.clientX, y: e.clientY };
      return;
    }
    if (!hit) {
      if (ws.sel) select(null);
      return;
    }
    if (ws.sel !== hit.id) select(hit.id);
    start('move', ws.layouts.get(hit.id), p);
    c.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  c.addEventListener('pointermove', (e) => {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (!drag) {
      if (e.pointerType === 'touch') return;
      const sel = selLay();
      if (!sel || !ws.sheet) return (c.style.cursor = '');
      const p = mmAt(e), b = boxFor(sel);
      const h = hitHandle({ x0: b.x0 - 1.2, y0: b.y0 - 1.2, x1: b.x1 + 1.2, y1: b.y1 + 1.2 }, p, 9 * p.k);
      const inside = p.x >= b.x0 - 2 && p.x <= b.x1 + 2 && p.y >= b.y0 - 2 && p.y <= b.y1 + 2;
      c.style.cursor = h ? CURSORS[h.id] : inside ? 'move' : '';
      return;
    }
    const p = mmAt(e);
    const lay = ws.layouts.get(drag.id);
    if (!lay) return;
    drag.moved = true;
    if (drag.kind === 'move') {
      ws.xf.set(drag.id, { ...drag.from, dx: drag.from.dx + p.x - drag.start.x, dy: drag.from.dy + p.y - drag.start.y });
    } else {
      const r = resizeBox(drag.r0, drag.h, p, { lockRatio: !e.shiftKey });
      ws.xf.set(drag.id, fromBox(lay.bb, r));
    }
    draw();
  });

  const end = (e) => {
    if (tap && e.type === 'pointerup') {
      const hit = tap.id;
      tap = null;
      if (hit) select(hit);
      else if (ws.sel) select(null);
    }
    tap = null;
    drag = null;
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

// Leiste für die ausgewählte Antwort: Knöpfe als Alternative zu den Griffen (Finger!) und zur Tastatur.
function initSelectionBar() {
  const bar = $('ws-sel-bar');
  if (!bar) return;
  const change = (fn) => {
    const lay = ws.sel && ws.layouts.get(ws.sel);
    if (!lay || !lay.bb) return;
    ws.xf.set(lay.id, fn(lay, xfOf(lay.id)));
    draw();
  };
  const ACTIONS = {
    smaller: (l, t) => scaleAbout(l.bb, t, 0.92, 0.92),
    bigger: (l, t) => scaleAbout(l.bb, t, 1.09, 1.09),
    narrower: (l, t) => scaleAbout(l.bb, t, 0.92, 1),
    wider: (l, t) => scaleAbout(l.bb, t, 1.09, 1),
    left: (l, t) => nudge(t, -1, 0),
    right: (l, t) => nudge(t, 1, 0),
    up: (l, t) => nudge(t, 0, -1),
    down: (l, t) => nudge(t, 0, 1),
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'done') return select(null);
    if (a === 'reset') {
      ws.xf.delete(ws.sel);
      return draw();
    }
    if (ACTIONS[a]) change(ACTIONS[a]);
  });
  document.addEventListener('keydown', (e) => {
    if (!ws.sel || $('ws-pages').offsetParent === null) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 3 : 1;
    const k = e.key;
    let fn = null;
    if (k === 'Escape') return select(null);
    if (k === 'ArrowLeft') fn = (l, t) => nudge(t, -step, 0);
    else if (k === 'ArrowRight') fn = (l, t) => nudge(t, step, 0);
    else if (k === 'ArrowUp') fn = (l, t) => nudge(t, 0, -step);
    else if (k === 'ArrowDown') fn = (l, t) => nudge(t, 0, step);
    else if (k === '+' || k === '=') fn = ACTIONS.bigger;
    else if (k === '-') fn = ACTIONS.smaller;
    else if (k === '[') fn = ACTIONS.narrower;
    else if (k === ']') fn = ACTIONS.wider;
    else if (k === 'Delete' || k === 'Backspace') {
      ws.xf.delete(ws.sel);
      e.preventDefault();
      return draw();
    }
    if (!fn) return;
    e.preventDefault();
    change(fn);
  });
}

/** Wird von main.render() aufgerufen, wenn der Reiter aktiv ist. */
export function renderWorksheet() {
  const { state } = ws.api;
  const notice = $('ws-notice');
  const hasFont = Object.keys(state.font.glyphs).length > 0;
  const res = layoutAll();
  const msgs = [];
  if (!hasFont) msgs.push('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  if (!ws.sheet) msgs.push('Lade ein Arbeitsblatt (PDF oder Foto), dann erscheint es hier.');
  else if (!$('ws-text').value.trim()) msgs.push('Füg jetzt die Lösung ein, zum Beispiel aus ChatGPT.');
  msgs.push(...ws.notes);
  notice.hidden = !msgs.length;
  notice.innerHTML = msgs.map(esc).join('<br>');
  $('ws-drop').hidden = !!ws.sheet;
  $('ws-page-info').textContent = ws.sheet ? `${ws.sheet.pages.length} Seite${ws.sheet.pages.length === 1 ? '' : 'n'} · ${ws.layouts.size} Antwort${ws.layouts.size === 1 ? '' : 'en'}` : '';
  draw();
  ws.api.showMissing($('ws-missing'), { missing: res.missing, cursive: state.settings.script === 'cursive', text: $('ws-text').value });
}

// ------------------------------------------------------------------ Export
function ensureReady() {
  if (!ws.sheet) throw new Error('Lade zuerst ein Arbeitsblatt.');
  if (!Object.keys(ws.api.state.font.glyphs).length) throw new Error('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  layoutAll();
  if (!ws.layouts.size) throw new Error('Füg zuerst die Lösung ein.');
}

const pageStrokes = (pi) =>
  [...ws.layouts.values()]
    .filter((l) => l.page === pi)
    .flatMap((l) => strokesOf(l));

const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
const jpegOf = async (canvas, q = 0.9) => new Uint8Array(await (await toBlob(canvas, 'image/jpeg', q)).arrayBuffer());
const baseName = () => (ws.sheet.name || 'Arbeitsblatt').replace(/\.[A-Za-z0-9]+$/, '').replace(/[^\wÄÖÜäöüß\- ]+/g, '').trim().slice(0, 40) || 'Arbeitsblatt';

async function exportPng() {
  ensureReady();
  const files = [];
  for (let i = 0; i < ws.sheet.pages.length; i++) {
    const pg = ws.sheet.pages[i];
    const c = document.createElement('canvas');
    drawPage(c, i, Math.min(10, 2200 / (pg.wPt / PT_MM)), { overlay: false });
    files.push(new File([await toBlob(c, 'image/png')], `${baseName()}-geloest-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files);
}

async function exportPdf() {
  ensureReady();
  const pen = penOf();
  const pages = [];
  for (let i = 0; i < ws.sheet.pages.length; i++) {
    const pg = ws.sheet.pages[i];
    const jpeg = await jpegOf(pg.canvas);
    const bgOp = `q ${pg.wPt.toFixed(2)} 0 0 ${pg.hPt.toFixed(2)} 0 0 cm /Im0 Do Q`;
    const ink = pageContent({ pageMm: { w: pg.wPt / PT_MM, h: pg.hPt / PT_MM }, paper: null, strokes: pageStrokes(i), pen, includePaper: false });
    pages.push({ wPt: pg.wPt, hPt: pg.hPt, content: `${bgOp}\n${ink}`, images: [{ jpeg, w: pg.canvas.width, h: pg.canvas.height }] });
  }
  const bytes = await buildPdf(pages);
  await deliverFiles([new File([bytes], `${baseName()}-geloest-${stamp()}.pdf`, { type: 'application/pdf' })]);
}

async function exportGoodnotes() {
  const api = ws.api;
  const tpls = api.usableTemplates();
  if (!tpls.length) {
    api.showTab('gn');
    toast('Für den radierbaren Export brauchst du einmal eine GoodNotes-Vorlage.');
    return;
  }
  ensureReady();
  const item = api.pickTemplate(tpls, api.PAPERS.leer, 'auto');
  const tpl = item.tpl;
  const pen = penOf();
  const files = [];
  for (let i = 0; i < ws.sheet.pages.length; i++) {
    const pg = ws.sheet.pages[i];
    // Das Blatt wird in die Seite der GoodNotes-Vorlage eingepasst (gleiche Größe wie die Vorlage).
    const wMm = pg.wPt / PT_MM, hMm = pg.hPt / PT_MM;
    const k = Math.min(tpl.pageMm.w / wMm, tpl.pageMm.h / hMm);
    const ox = (tpl.pageMm.w - wMm * k) / 2, oy = (tpl.pageMm.h - hMm * k) / 2;
    const jpeg = await jpegOf(pg.canvas);
    const bgPdf = await buildPdf([{
      wPt: tpl.ptSize.w, hPt: tpl.ptSize.h,
      content: `q ${(wMm * k * PT_MM).toFixed(2)} 0 0 ${(hMm * k * PT_MM).toFixed(2)} ${(ox * PT_MM).toFixed(2)} ${((tpl.pageMm.h - oy - hMm * k) * PT_MM).toFixed(2)} cm /Im0 Do Q`,
      images: [{ jpeg, w: pg.canvas.width, h: pg.canvas.height }],
    }]);
    const strokes = pageStrokes(i).map((s) => s.map((v, j) => (j % 3 === 0 ? v * k + ox : j % 3 === 1 ? v * k + oy : v)));
    const thumbC = document.createElement('canvas');
    drawPage(thumbC, i, 1.6, { overlay: false });
    const thumb = await jpegOf(thumbC, 0.8);
    const blob = buildGoodnotes(tpl, strokes, pen, bgPdf, thumb);
    files.push(new File([blob], `${baseName()}-geloest-${stamp()}-${i + 1}.goodnotes`, { type: 'application/octet-stream' }));
  }
  await deliverFiles(files);
  toast(files.length > 1 ? `${files.length} GoodNotes-Dateien erstellt (eine pro Seite). In GoodNotes über „Importieren“ öffnen.` : 'GoodNotes-Datei erstellt. In GoodNotes über „Importieren“ öffnen.', 'ok', 6000);
}
