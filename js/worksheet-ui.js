// Arbeitsblatt-Reiter: Blatt (PDF/Foto) laden, ChatGPT-Lösung einfügen, Antworten werden mit der
// eigenen Handschrift unter die passenden Aufgaben gesetzt. Vorschau mit Antwort-Korrektur (antippen,
// verschieben, größer/kleiner, enger/breiter wie ein Textfeld in GoodNotes), Export als
// Bild, PDF und radierbare GoodNotes-Datei (das Blatt ist dann der Hintergrund).
import { analyzeSheet, fillSheet, layoutBox, initialBox, isTextBlock, PT_MM } from './worksheet.js';
import { loadWorksheet } from './pdfimport.js';
import { blattStatus } from './blatt-api.js';
import { getAccessToken } from './cloud.js';
import { drawStrokes } from './render.js';
import { buildPdf, pageContent } from './pdf.js';
import { buildGoodnotes } from './goodnotes.js';
import { countGlyphs } from './schriftformat.js';
import { deliverFiles, toast } from './util.js';
import { tidy } from './ersatz.js';
import { sampleGlyphs, loadSample, inkOf, canvasBlob, canvasBytes } from './ausgabe.js';
import { applyTransform, boxOf, fromBox, resizeBox, hitHandle, handlePos, HANDLES, scaleAbout, nudge, pickAt, norm, TEXT_HANDLES, textFrame, hitTextHandle, resizeText, textOp, snapBaseline } from './ws-transform.js';

const TEXT_KEY = 'handschrift.ws.text';
const $ = (id) => document.getElementById(id);
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ws = {
  sheet: null, // { name, kind, pages }
  anchors: [], // über alle Seiten
  regions: [], // pro Seite: [{...region}]
  layouts: new Map(), // id → { page, ...layoutAnswer }
  xf: new Map(), // id → { dx, dy, sx, sy } (mm): Verschieben/Strecken für Antworten aus mehreren Teilen (Lücken, Tabelle)
  box: new Map(), // id → { x, y, w, k } (mm): Textfeld-Rahmen für Antworten aus einem Textblock (bricht beim Ziehen um)
  pageOpts: null,
  sel: null, // id der gerade angetippten Antwort
  cssW: 600, // Anzeigebreite der Seiten in CSS-Pixeln
  notes: [],
  moveMode: false,
  run: 0, // laufende Nummer: nur das zuletzt gewählte Blatt darf ankommen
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
    ws.box.clear();
    layoutAll();
    draw();
  };
  initSelectionBar();
  initOverlay();
  // Server-Erkennung nur anbieten, wenn der Server sie eingerichtet hat; der Haken gilt je Foto (nicht gespeichert)
  blattStatus().then((st) => { if (st.configured) $('ws-ai-row').hidden = false; });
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
  const run = ++ws.run;
  const old = () => run !== ws.run; // inzwischen wurde ein anderes Blatt gewählt
  const info = $('ws-info');
  if (!info.dataset.busy) info.dataset.before = info.innerHTML;
  info.dataset.busy = '1';
  info.textContent = 'Das Blatt wird gelesen …';
  try {
    const isPhoto = !(file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    const wantAi = isPhoto && !$('ws-ai-row').hidden && $('ws-ai').checked;
    const ai = wantAi ? { token: await getAccessToken().catch(() => null) } : null;
    const sheet = await loadWorksheet(file, ({ status, progress }) => {
      if (!old()) info.textContent = `${status}${progress ? ` … ${Math.round(progress * 100)} %` : ' …'}`;
    }, { ai });
    if (old()) return;
    ws.sheet = sheet;
    ws.xf.clear();
    ws.box.clear();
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
      (sheet.ai ? (sheet.ai.used ? ` · KI hat ${sheet.ai.changed} Stellen korrigiert` : ` · <i>KI nicht erreichbar${sheet.ai.message ? ` (${esc(sheet.ai.message)})` : ''} – Erkennung auf dem Gerät</i>`) : '') +
      (sheet.pages.some((p) => p.deskew) ? ' · gerade gerückt' : '') +
      (ids.length ? `<br>Erkannte Aufgaben: ${esc(ids.join(', '))}${kindText ? ` · Antwortfelder: ${esc(kindText)}` : ''}` : '<br>Keine Aufgabennummern gefunden – die Lösung kommt unter den Text des Blattes, du kannst sie verschieben.') +
      (sheet.truncated ? '<br>Nur die ersten Seiten wurden geladen.' : '');
    $('ws-drop').hidden = true;
    ws.api.render();
    if (!$('ws-text').value.trim()) $('ws-text').focus();
    delete info.dataset.busy;
  } catch (err) {
    if (old()) return;
    delete info.dataset.busy;
    info.innerHTML = info.dataset.before; // kein „wird gelesen …“ stehen lassen, das bisherige Blatt gilt weiter
    throw err;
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
  ws.clean = tidy($('ws-text').value);
  if (!ws.sheet) return { missing: new Set() };
  const base = { font: state.font, size: (s.wsSize || 100) / 100 * (s.size / 100), messiness: s.messiness / 100, slant: s.slant, letterSpacing: s.letterSpacing / 100, wordSpacing: s.wordSpacing / 100, seed: s.seed, cursive: s.script === 'cursive', stripMd: s.stripMd, fallback: sampleGlyphs() };
  const res = fillSheet(ws.sheet, ws.analysis, ws.clean.text, base);
  ws.layouts = res.layouts;
  ws.notes = res.notes;
  ws.regions = res.regions;
  ws.pageOpts = res.pageOpts;
  for (const l of ws.layouts.values()) l.cap0 = l.cap;
  for (const [id, ov] of [...ws.box]) {
    const l = ws.layouts.get(id);
    if (l && isText(l)) reflow(id, ov);
    else ws.box.delete(id);
  }
  if (ws.sel && !ws.layouts.get(ws.sel)?.bb) {
    ws.sel = null;
    syncSelection();
  }
  ws.missing = res.missing;
  return { missing: res.missing };
}

// ------------------------------------------------------------------ Zeichnen
const xfOf = (id) => norm(ws.xf.get(id));
const isText = (lay) => isTextBlock(lay);
/** Rahmen der Antwort: bei Textblöcken das Textfeld (Breite wählbar), sonst der gestreckte Strich-Rahmen. */
const boxFor = (lay) => {
  if (!lay?.bb) return null;
  if (isText(lay)) return textFrame(ws.box.get(lay.id) || initialBox(lay), lay.bb.y1 + 0.8);
  return boxOf(lay.bb, xfOf(lay.id));
};
const strokesOf = (lay) => (!lay.bb || isText(lay) ? lay.strokes : applyTransform(lay.strokes, lay.bb, xfOf(lay.id)));
const handlesOf = (lay) => (isText(lay) ? TEXT_HANDLES : HANDLES);
const PAD = 1.2; // Abstand des Auswahlrahmens um den Text (mm)
const MIN_FRAME_H = 8; // mm: flache Antworten bekommen einen höheren Rahmen, damit Griffe und „Verschieben“ sich nicht überlagern
/** Rahmen, wie er gezeichnet und getroffen wird: mit Rand und Mindesthöhe. */
function selFrame(lay) {
  const b = boxFor(lay);
  if (!b) return null;
  let { x0, y0, x1, y1 } = { x0: b.x0 - PAD, y0: b.y0 - PAD, x1: b.x1 + PAD, y1: b.y1 + PAD };
  // mindestens 42 CSS-px hoch: oben/unten liegende Griffe (Trefferradius 13 px) lassen die Mitte zum Verschieben frei
  const lack = Math.max(MIN_FRAME_H, 42 * mmPerCss(lay.page)) - (y1 - y0);
  if (lack > 0) (y0 -= lack / 2), (y1 += lack / 2);
  return { x0, y0, x1, y1 };
}
/** Neu setzen einer Textfeld-Antwort in ihren Rahmen. */
function reflow(id, ov) {
  const base = ws.layouts.get(id);
  if (!base || !ws.pageOpts) return null;
  const lay = layoutBox(base, ov, ws.pageOpts(base.page));
  ws.layouts.set(id, lay);
  ws.box.set(id, ov);
  return lay;
}
/** Grundlinien der gedruckten Linien einer Seite (mm), auf die das Textfeld einrasten kann. */
function pageBaselines(pi) {
  const ys = [];
  for (const r of ws.regions[pi] || []) {
    for (const sl of r.slots || []) ys.push(sl.y);
    for (const y of r.baselines || []) ys.push(y);
    for (const b of r.blanks || []) ys.push(b.y);
  }
  return ys.map((y) => y / PT_MM - 0.45);
}
const mmPerCss = (pi) => (ws.sheet.pages[pi].wPt / PT_MM) / (ws.cssW || 600);

function drawPage(canvas, pi, pxPerMm, { overlay = true, withBg = true, choice = null } = {}) {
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
    drawStrokes(ctx, choice ? inkOf(strokesOf(lay), choice) : strokesOf(lay), pen, pxPerMm);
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
  const b = selFrame(lay);
  if (!b) return;
  const x = b.x0 * pxPerMm, y = b.y0 * pxPerMm, w = (b.x1 - b.x0) * pxPerMm, h = (b.y1 - b.y0) * pxPerMm;
  const cssPx = pxPerMm * k; // Canvas-Pixel pro CSS-Pixel
  ctx.save();
  ctx.fillStyle = 'rgba(43,74,203,.06)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(43,74,203,.95)';
  ctx.lineWidth = 1.5 * cssPx;
  ctx.strokeRect(x, y, w, h);
  const r = 6 * cssPx;
  for (const hd of handlesOf(lay)) {
    const q = handlePos(b, hd);
    ctx.beginPath();
    if (hd.hx && hd.hy) ctx.arc(q.x * pxPerMm, q.y * pxPerMm, r, 0, Math.PI * 2);
    else if (hd.hy === 0) ctx.roundRect(q.x * pxPerMm - r * 0.6, q.y * pxPerMm - r * 1.5, r * 1.2, r * 3, r * 0.5); // Seite: Breite
    else ctx.roundRect(q.x * pxPerMm - r * 1.5, q.y * pxPerMm - r * 0.6, r * 3, r * 1.2, r * 0.5);
    ctx.fillStyle = hd.hx && hd.hy ? '#fff' : 'rgba(43,74,203,.95)';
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
    wrap.querySelectorAll('canvas').forEach((c) => c.remove());
    positionOverlay();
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
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `Arbeitsblatt mit deinen Antworten, Seite ${i + 1} von ${ws.sheet.pages.length}`);
    c.style.width = `${width}px`;
  });
  canvases.slice(ws.sheet.pages.length).forEach((c) => c.remove());
  positionOverlay();
}

const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const OVERLAY_M = 14; // CSS-px: Rand der Ziehfläche um den Auswahlrahmen

function select(id) {
  ws.sel = id;
  syncSelection();
  draw();
}

function syncSelection() {
  const bar = $('ws-sel-bar');
  const lay = ws.sel && ws.layouts.get(ws.sel);
  if (bar) bar.hidden = !lay;
  const hint = $('ws-sel-hint');
  if (hint && lay) {
    hint.textContent = isText(lay)
      ? 'Ziehen verschiebt · Punkte an der Seite: Breite (Text bricht um) · Eckpunkte: Schriftgröße'
      : 'Ziehen verschiebt · Punkte ziehen: strecken oder stauchen';
  }
}

// Gemeinsamer Zustand für Zeiger auf Blatt und Ziehfläche
let drag = null; // { kind, id, h, start, grab, ov0, fr0, from, canvas, pid }
let tap = null; // Finger: erst beim Loslassen auswählen, damit Scrollen/Zoomen nichts markiert
const pageOf = (c) => +c.dataset.page;
const mmAt = (e, c) => {
  const r = c.getBoundingClientRect(), pg = ws.sheet.pages[pageOf(c)];
  const k = (pg.wPt / PT_MM) / r.width;
  return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k };
};
const handleAt = (lay, p, rad) => {
  const fr = selFrame(lay);
  return isText(lay) ? hitTextHandle(fr, p, rad) : hitHandle(fr, p, rad);
};
const insideSel = (lay, p) => {
  const b = selFrame(lay);
  return p.x >= b.x0 - 2 && p.x <= b.x1 + 2 && p.y >= b.y0 - 2 && p.y <= b.y1 + 2;
};
const canvasOf = (pi) => $('ws-pages').querySelectorAll('canvas')[pi];

function startDrag(kind, lay, p, h, c, e) {
  const fr0 = boxFor(lay);
  // Abstand zwischen angefasstem Punkt und Griffposition: der Griff springt nicht
  const grab = kind === 'resize' && h ? { x: handlePos(fr0, h).x - p.x, y: handlePos(fr0, h).y - p.y } : { x: 0, y: 0 };
  drag = { kind, id: lay.id, h, start: p, grab, from: xfOf(lay.id), ov0: ws.box.get(lay.id) || (isText(lay) ? initialBox(lay) : null), fr0, canvas: c, pid: e.pointerId };
}

function moveDrag(e) {
  const c = drag.canvas;
  const p = mmAt(e, c);
  const lay = ws.layouts.get(drag.id);
  if (!lay) return;
  const pp = { x: p.x + drag.grab.x, y: p.y + drag.grab.y };
  if (drag.ov0) {
    // Textfeld: verschieben / Breite / Schriftgröße, danach neu umbrechen
    let ov;
    if (drag.kind === 'move') {
      ov = { ...drag.ov0, x: drag.ov0.x + p.x - drag.start.x, y: drag.ov0.y + p.y - drag.start.y };
      if (lay.kind === 'lines' && !e.altKey) ov.y += snapBaseline(ov.y + lay.cap * 1.05, pageBaselines(lay.page));
    } else {
      ov = resizeText(drag.ov0, drag.fr0, drag.h, pp, lay.cap0 || lay.cap);
    }
    const nl = reflow(drag.id, ov);
    if (nl && drag.kind === 'resize' && drag.h.hy < 0) {
      // obere Ecke: die untere Kante bleibt stehen
      reflow(drag.id, { ...ov, y: ov.y + (drag.fr0.y1 - (nl.bb.y1 + 0.8)) });
    }
  } else if (drag.kind === 'move') {
    ws.xf.set(drag.id, { ...drag.from, dx: drag.from.dx + p.x - drag.start.x, dy: drag.from.dy + p.y - drag.start.y });
  } else {
    ws.xf.set(drag.id, fromBox(lay.bb, resizeBox(drag.fr0, drag.h, pp, { lockRatio: !e.shiftKey })));
  }
  draw();
}

/** Ziehfläche über der ausgewählten Antwort: nur hier ist touch-action „none“, der Rest des Blattes scrollt und zoomt weiter. */
function positionOverlay() {
  const ov = $('ws-sel-hit');
  if (!ov) return;
  const lay = ws.sel && ws.layouts.get(ws.sel);
  const c = lay && lay.bb && canvasOf(lay.page);
  if (!c) return void (ov.hidden = true);
  const fr = selFrame(lay), k = mmPerCss(lay.page);
  ov.hidden = false;
  ov.dataset.page = String(lay.page);
  ov.style.left = `${c.offsetLeft + fr.x0 / k - OVERLAY_M}px`;
  ov.style.top = `${c.offsetTop + fr.y0 / k - OVERLAY_M}px`;
  ov.style.width = `${(fr.x1 - fr.x0) / k + 2 * OVERLAY_M}px`;
  ov.style.height = `${(fr.y1 - fr.y0) / k + 2 * OVERLAY_M}px`;
}

function initOverlay() {
  const ov = $('ws-sel-hit');
  if (!ov) return;
  const canvas = () => canvasOf(+ov.dataset.page);
  ov.addEventListener('pointerdown', (e) => {
    const lay = ws.sel && ws.layouts.get(ws.sel);
    const c = canvas();
    if (!lay || !c || drag) return; // zweiter Finger: ignorieren
    const p = mmAt(e, c);
    const h = handleAt(lay, p, ((e.pointerType === 'mouse' ? 9 : 13)) * p.k);
    startDrag(h ? 'resize' : 'move', lay, p, h, c, e);
    ov.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  ov.addEventListener('pointermove', (e) => {
    if (drag) return drag.pid === e.pointerId ? moveDrag(e) : undefined;
    if (e.pointerType === 'touch') return;
    const lay = ws.sel && ws.layouts.get(ws.sel), c = canvas();
    if (!lay || !c) return;
    const p = mmAt(e, c);
    const h = handleAt(lay, p, 9 * p.k);
    ov.style.cursor = h ? CURSORS[h.id] : 'move';
  });
  const end = (e) => {
    if (drag && drag.pid === e.pointerId) drag = null;
  };
  ov.addEventListener('pointerup', end);
  ov.addEventListener('pointercancel', end);
}

function attachDrag(c) {
  const items = (pi) => [...ws.layouts.values()].filter((l) => l.page === pi && l.bb).map((l) => ({ id: l.id, box: boxFor(l) }));

  c.addEventListener('pointerdown', (e) => {
    if (!ws.sheet || drag) return;
    const p = mmAt(e, c);
    const touch = e.pointerType === 'touch';
    const hit = pickAt(items(pageOf(c)), p);
    if (!hit && !ws.moveMode && !ws.sel) return;
    // Finger: erst beim Loslassen auswählen/abwählen – so bleiben Scrollen und Zoomen möglich
    if (touch && !ws.moveMode) {
      tap = { id: hit ? hit.id : null, x: e.clientX, y: e.clientY, pid: e.pointerId };
      return;
    }
    if (!hit) {
      if (ws.sel) select(null);
      return;
    }
    if (ws.sel !== hit.id) select(hit.id);
    startDrag('move', ws.layouts.get(hit.id), p, null, c, e);
    c.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  c.addEventListener('pointermove', (e) => {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (drag) return drag.pid === e.pointerId && drag.canvas === c ? moveDrag(e) : undefined;
  });

  const end = (e) => {
    if (tap && e.type === 'pointerup' && tap.pid === e.pointerId) {
      const hit = tap.id;
      if (hit && hit !== ws.sel) select(hit);
      else if (!hit && ws.sel) select(null);
    }
    tap = null;
    if (drag && drag.pid === e.pointerId && drag.canvas === c) drag = null;
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

// Leiste für die ausgewählte Antwort: Knöpfe als Alternative zu den Griffen (Finger!) und zur Tastatur.
function initSelectionBar() {
  const bar = $('ws-sel-bar');
  if (!bar) return;
  // op: { scale } größer/kleiner · { width } enger/breiter · { move: [dx, dy] }
  const change = (op) => {
    const lay = ws.sel && ws.layouts.get(ws.sel);
    if (!lay || !lay.bb) return;
    if (isText(lay)) {
      const ov = textOp(ws.box.get(lay.id) || initialBox(lay), op);
      if (op.move && lay.kind === 'lines') ov.y += snapBaseline(ov.y + lay.cap * 1.05, pageBaselines(lay.page), 0.6);
      reflow(lay.id, ov);
    } else {
      const t = xfOf(lay.id);
      ws.xf.set(lay.id, op.scale ? scaleAbout(lay.bb, t, op.scale, op.scale) : op.width ? scaleAbout(lay.bb, t, op.width, 1) : nudge(t, op.move[0], op.move[1]));
    }
    draw();
  };
  const ACTIONS = {
    smaller: { scale: 0.92 },
    bigger: { scale: 1.09 },
    narrower: { width: 0.9 },
    wider: { width: 1.1 },
    left: { move: [-1, 0] },
    right: { move: [1, 0] },
    up: { move: [0, -1] },
    down: { move: [0, 1] },
  };
  const resetSel = () => {
    ws.xf.delete(ws.sel);
    ws.box.delete(ws.sel);
    layoutAll();
    draw();
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'done') return select(null);
    if (a === 'reset') return resetSel();
    if (ACTIONS[a]) change(ACTIONS[a]);
  });
  document.addEventListener('keydown', (e) => {
    if (!ws.sel || $('ws-pages').offsetParent === null) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 3 : 1;
    const k = e.key;
    let op = null;
    if (k === 'Escape') return select(null);
    if (k === 'ArrowLeft') op = { move: [-step, 0] };
    else if (k === 'ArrowRight') op = { move: [step, 0] };
    else if (k === 'ArrowUp') op = { move: [0, -step] };
    else if (k === 'ArrowDown') op = { move: [0, step] };
    else if (k === '+' || k === '=') op = ACTIONS.bigger;
    else if (k === '-') op = ACTIONS.smaller;
    else if (k === '[') op = ACTIONS.narrower;
    else if (k === ']') op = ACTIONS.wider;
    else if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault();
      return resetSel();
    }
    if (!op) return;
    e.preventDefault();
    change(op);
  });
}

/** Wird von main.render() aufgerufen, wenn der Reiter aktiv ist. */
export function renderWorksheet() {
  const { state } = ws.api;
  const notice = $('ws-notice');
  const hasFont = countGlyphs(state.font) > 0;
  const res = layoutAll();
  const msgs = [];
  if (!hasFont) msgs.push('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  if (!ws.sheet) msgs.push('Lade ein Arbeitsblatt (PDF oder Foto), dann erscheint es hier.');
  else if (!$('ws-text').value.trim()) msgs.push('Füg jetzt die Lösung ein, zum Beispiel aus ChatGPT.');
  msgs.push(...ws.notes);
  notice.hidden = !msgs.length;
  notice.innerHTML = msgs.map(esc).join('<br>');
  $('ws-drop').hidden = !!ws.sheet;
  $('ws-page-info').textContent = ws.sheet ? `${ws.sheet.pages.length} Seite${ws.sheet.pages.length === 1 ? '' : 'n'} · ${ws.layouts.size} Antwort${ws.layouts.size === 1 ? '' : 'en'} · Antwort antippen zum Anpassen` : '';
  draw();
  ws.api.showMissing($('ws-missing'), { missing: res.missing, cursive: state.settings.script === 'cursive', left: ws.clean });
}

// ------------------------------------------------------------------ Export
/** Alles da? Dann fehlende Zeichen klären (js/main.js: settleGaps); null = abgebrochen. */
async function ensureReady() {
  if (!ws.sheet) throw new Error('Lade zuerst ein Arbeitsblatt.');
  if (!countGlyphs(ws.api.state.font)) throw new Error('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  if (layoutAll().missing.size && !sampleGlyphs() && (await loadSample())) layoutAll();
  if (!ws.layouts.size) throw new Error('Füg zuerst die Lösung ein.');
  const settled = await ws.api.settleGaps({ missing: ws.missing });
  if (settled && !ws.sheet.pages.some((_, i) => pageStrokes(i, settled.choice).length)) throw new Error('Ohne die fehlenden Zeichen steht nichts auf dem Blatt. Zeichne sie zuerst oder nimm die Beispielschrift.');
  return settled;
}

const pageStrokes = (pi, choice) =>
  inkOf([...ws.layouts.values()].filter((l) => l.page === pi).flatMap((l) => strokesOf(l)), choice);

/** Das Blatt selbst als JPEG. Aus einer Kopie: canvasBlob gibt die Leinwand danach frei, das Blatt wird aber noch gebraucht. */
function jpegOf(canvas, q = 0.9) {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  c.getContext('2d').drawImage(canvas, 0, 0);
  return canvasBytes(c, 'image/jpeg', q);
}
const baseName = () => (ws.sheet.name || 'Arbeitsblatt').replace(/\.[A-Za-z0-9]+$/, '').replace(/[^\wÄÖÜäöüß\- ]+/g, '').trim().slice(0, 40) || 'Arbeitsblatt';

async function exportPng() {
  const settled = await ensureReady();
  if (!settled) return;
  const files = [];
  for (let i = 0; i < ws.sheet.pages.length; i++) {
    const pg = ws.sheet.pages[i];
    const c = document.createElement('canvas');
    drawPage(c, i, Math.min(10, 2200 / (pg.wPt / PT_MM)), { overlay: false, choice: settled.choice });
    files.push(new File([await canvasBlob(c)], `${baseName()}-geloest-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files, { notes: settled.notes });
}

async function exportPdf() {
  const settled = await ensureReady();
  if (!settled) return;
  const pen = penOf();
  const pages = [];
  for (let i = 0; i < ws.sheet.pages.length; i++) {
    const pg = ws.sheet.pages[i];
    const jpeg = await jpegOf(pg.canvas);
    const bgOp = `q ${pg.wPt.toFixed(2)} 0 0 ${pg.hPt.toFixed(2)} 0 0 cm /Im0 Do Q`;
    const ink = pageContent({ pageMm: { w: pg.wPt / PT_MM, h: pg.hPt / PT_MM }, paper: null, strokes: pageStrokes(i, settled.choice), pen, includePaper: false });
    pages.push({ wPt: pg.wPt, hPt: pg.hPt, content: `${bgOp}\n${ink}`, images: [{ jpeg, w: pg.canvas.width, h: pg.canvas.height }] });
  }
  const bytes = await buildPdf(pages);
  await deliverFiles([new File([bytes], `${baseName()}-geloest-${stamp()}.pdf`, { type: 'application/pdf' })], { pages: pages.length, notes: settled.notes });
}

async function exportGoodnotes() {
  const api = ws.api;
  const tpls = api.usableTemplates();
  if (!tpls.length) {
    api.showTab('gn');
    toast('Die eingebaute GoodNotes-Vorlage konnte nicht geladen werden (offline?). Mit Internet neu laden oder unter „GoodNotes“ eine eigene Vorlage hinzufügen.', 'error', 7000);
    return;
  }
  const settled = await ensureReady();
  if (!settled) return;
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
    const strokes = pageStrokes(i, settled.choice).map((s) => s.map((v, j) => (j % 3 === 0 ? v * k + ox : j % 3 === 1 ? v * k + oy : v)));
    const thumbC = document.createElement('canvas');
    drawPage(thumbC, i, 1.6, { overlay: false, choice: settled.choice });
    const thumb = await canvasBytes(thumbC, 'image/jpeg', 0.8);
    const blob = buildGoodnotes(tpl, strokes, pen, bgPdf, thumb);
    files.push(new File([blob], `${baseName()}-geloest-${stamp()}-${i + 1}.goodnotes`, { type: 'application/octet-stream' }));
  }
  await deliverFiles(files, { notes: settled.notes });
}
