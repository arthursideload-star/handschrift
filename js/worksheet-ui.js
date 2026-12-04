// Arbeitsblatt-Reiter: Blatt (PDF/Foto) laden, ChatGPT-Lösung einfügen, Antworten werden mit der
// eigenen Handschrift unter die passenden Aufgaben gesetzt. Vorschau mit Verschieben, Export als
// Bild, PDF und radierbare GoodNotes-Datei (das Blatt ist dann der Hintergrund).
import { detectAnchors, computeRegions, parseAnswers, matchAnswers, layoutAnswer, fallbackRegion, baseId, PT_MM } from './worksheet.js';
import { loadWorksheet } from './pdfimport.js';
import { drawStrokes } from './render.js';
import { buildPdf, pageContent } from './pdf.js';
import { buildGoodnotes, goodnotesPenHint } from './goodnotes.js';
import { deliverFiles, toast } from './util.js';
import { normalizeText } from './charset.js';

const TEXT_KEY = 'handschrift.ws.text';
const $ = (id) => document.getElementById(id);
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ws = {
  sheet: null, // { name, kind, pages }
  anchors: [], // über alle Seiten
  regions: [], // pro Seite: [{...region}]
  layouts: new Map(), // id → { page, ...layoutAnswer }
  offsets: new Map(), // id → { dx, dy } (mm), vom Nutzer verschoben
  notes: [],
  moveMode: false,
  api: null,
  loadToken: 0, // zählt Ladevorgänge: ein langsamerer, älterer darf einen neueren nicht überschreiben
  abort: null,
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
  ws.loadLabel = $('ws-load').textContent;
  $('ws-load').onclick = () => (ws.abort ? ws.abort.abort() : $('ws-file').click());
  setExportEnabled(false);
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
    if (!ta.value && ws.sheet) {
      // zweiter Klick bei leerem Textfeld: auch das geladene Blatt entfernen
      ws.sheet = null;
      ws.anchors = [];
      ws.regions = [];
      ws.offsets.clear();
      $('ws-info').textContent = 'PDF oder Foto vom Arbeitsblatt. Bei einem Foto: gerade von oben, gutes Licht.';
    }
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
    ws.offsets.clear();
    draw();
  };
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

function setExportEnabled(on) {
  for (const id of ['ws-export-png', 'ws-export-pdf', 'ws-export-gn']) {
    const b = $(id);
    if (b) b.disabled = !on;
  }
}

async function openFile(file) {
  if (ws.abort) ws.abort.abort(); // ein älterer, noch laufender Ladevorgang wird abgebrochen
  const token = ++ws.loadToken;
  const btn = $('ws-load');
  const abort = new AbortController();
  ws.abort = abort;
  btn.textContent = 'Abbrechen';
  const info = $('ws-info');
  try {
    const sheet = await loadWorksheet(file, ({ status, progress }) => {
      if (token === ws.loadToken) info.textContent = `${status}${progress ? ` … ${Math.round(progress * 100)} %` : ' …'}`;
    }, { signal: abort.signal });
    if (token !== ws.loadToken) return;
    ws.sheet = sheet;
    ws.offsets.clear();
    ws.anchors = detectAnchors(sheet.pages);
    ws.regions = sheet.pages.map((pg, i) => computeRegions(pg, ws.anchors.filter((a) => a.page === i)));
    const ids = ws.anchors.map((a) => a.id);
    info.innerHTML = `<b>${esc(sheet.name)}</b> · ${sheet.pages.length} Seite${sheet.pages.length === 1 ? '' : 'n'}` +
      (sheet.kind === 'photo' ? ' (Foto)' : '') +
      (ids.length ? `<br>Erkannte Aufgaben: ${esc(ids.map(labelOf).join(', '))}` : '<br>Keine Aufgabennummern gefunden – die Lösung kommt unter den Text des Blattes, du kannst sie verschieben.') +
      (sheet.truncated ? '<br>Nur die ersten Seiten wurden geladen.' : '');
    $('ws-drop').hidden = true;
    ws.api.render();
    if (!$('ws-text').value.trim()) $('ws-text').focus();
  } catch (e) {
    if (token === ws.loadToken) {
      info.textContent = ws.sheet ? `Das Blatt „${ws.sheet.name}“ ist weiter geladen. ${e && e.message ? e.message : 'Laden fehlgeschlagen.'}` : (e && e.message) || 'Laden fehlgeschlagen.';
    }
    if (token !== ws.loadToken) return; // überholter Ladevorgang: Fehler still verwerfen
    throw e;
  } finally {
    if (token === ws.loadToken) {
      ws.abort = null;
      btn.textContent = ws.loadLabel;
    }
  }
}

/** „1@2“ → „1 (Seite 2)“ */
const labelOf = (id) => String(id).replace(/@(\d+)$/, ' (Seite $1)');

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
  const missing = new Set();
  if (!ws.sheet) return { missing };
  const raw = $('ws-text').value;
  if (!raw.trim()) return { missing };
  const base = { font: state.font, size: (s.wsSize || 100) / 100 * (s.size / 100), messiness: s.messiness / 100, slant: s.slant, letterSpacing: s.letterSpacing / 100, wordSpacing: s.wordSpacing / 100, seed: s.seed, cursive: s.script === 'cursive', stripMd: s.stripMd };
  const ids = ws.anchors.map((a) => a.id);
  const put = (id, text) => {
    // Region finden (Seite + Region)
    let pageIdx = -1, region = null;
    ws.regions.forEach((rs, pi) => {
      const r = rs.find((x) => x.id === id);
      if (r && !region) (region = r), (pageIdx = pi);
    });
    if (!region) return;
    const pg = ws.sheet.pages[pageIdx];
    const lay = layoutAnswer(region, text, { ...base, pageHmm: pg.hPt / PT_MM, pageWmm: pg.wPt / PT_MM });
    if (!lay) return;
    lay.page = pageIdx;
    ws.layouts.set(id, lay);
    lay.missing.forEach((c) => missing.add(c));
  };
  if (!ids.length) {
    const pg = ws.sheet.pages[0];
    const region = fallbackRegion(pg);
    ws.regions[0] = [region];
    ws.anchors = [];
    const lay = layoutAnswer(region, normalizeText(raw, { stripMd: s.stripMd }), { ...base, pageHmm: pg.hPt / PT_MM, pageWmm: pg.wPt / PT_MM });
    if (lay) {
      lay.page = 0;
      ws.layouts.set('0', lay);
      lay.missing.forEach((c) => missing.add(c));
      if (lay.overflow) ws.notes.push('Die Lösung ist länger als der freie Platz auf der ersten Seite und läuft unten aus dem Blatt. Kürze den Text oder verkleinere die Schrift (Größe-Regler).');
    }
    return { missing };
  }
  const answers = parseAnswers(raw, { known: new Set(ids.map(baseId)), cycleEnd: cycleEndOf(ws.anchors), cycleCount: cycleCountOf(ws.anchors), stripMd: s.stripMd });
  for (const h of answers.hints || []) {
    ws.notes.push(h.type === 'list'
      ? `Die Liste „${h.line} …“ am Ende von Aufgabe ${h.n} wurde als Aufzählung innerhalb der Antwort gelesen, nicht als Neustart auf der nächsten Seite. Falls es die nächste Seite ist, schreib „Aufgabe 1“ davor.`
      : `Die „1.“ nach Aufgabe ${h.n} wurde als Neustart der Nummerierung auf der nächsten Seite gelesen. Falls es eine Aufzählung innerhalb der Antwort ist, setz davor einen Satz mit Doppelpunkt.`);
  }
  if (ids.some((id) => id.includes('@'))) ws.notes.push('Die Nummerierung beginnt auf einer späteren Seite neu. Schreib die Antworten in der Reihenfolge des Blattes, jede Nummer noch einmal, dann werden sie der richtigen Seite zugeordnet.');
  let intro = answers.find((a) => a.id === '0');
  const real = answers.filter((a) => a.id !== '0');
  if (!real.length && intro) {
    // keine Nummern im Text: alles unter die erste Aufgabe
    ws.notes.push('Im Text stehen keine Aufgabennummern. Alles steht unter der ersten Aufgabe – schreib vor jede Antwort „1.“, „2.“ …, dann wird sie richtig zugeordnet.');
    real.push({ id: ids[0], text: intro.text });
    intro = null;
  }
  const { placed, unmatched, lastId } = matchAnswers(real, ids);
  for (const u of unmatched) {
    const target = u.after || lastId || ids[0];
    placed.set(target, placed.has(target) ? `${placed.get(target)}\n${u.text}` : u.text);
    ws.notes.push(`Zu „${u.id}“ gibt es keine passende Aufgabe auf dem Blatt. Der Text steht unter Aufgabe ${labelOf(target)}.`);
  }
  if (intro) ws.notes.push('Der Einleitungstext vor der ersten Aufgabennummer (zum Beispiel „Hier ist die Lösung“) wird nicht geschrieben.');
  for (const [id, text] of placed) put(id, text);
  // Hauptaufgaben mit Teilaufgaben (3 → 3a, 3b) brauchen keine eigene Antwort
  const empty = ids.filter((id) => !ws.layouts.has(id) && !ids.some((o) => o !== id && o.startsWith(id) && /[a-z]$/.test(o) && ws.layouts.has(o)));
  if (empty.length && ws.layouts.size) ws.notes.push(`Noch keine Antwort für: ${empty.map(labelOf).join(', ')}.`);
  const over = [...ws.layouts.values()].filter((l) => l.overflow).map((l) => l.id);
  if (over.length) ws.notes.push(`Für Aufgabe ${over.map(labelOf).join(', ')} ist auf dem Blatt wenig Platz. Die Schrift wurde verkleinert, schieb den Text bei Bedarf (✋ Verschieben).`);
  return { missing };
}

// ------------------------------------------------------------------ Zeichnen
const offOf = (id) => ws.offsets.get(id) || { dx: 0, dy: 0 };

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
    const { dx, dy } = offOf(lay.id);
    ctx.save();
    ctx.translate(dx * pxPerMm, dy * pxPerMm);
    drawStrokes(ctx, lay.strokes, pen, pxPerMm);
    if (overlay && lay.overflow && lay.bb) {
      ctx.strokeStyle = 'rgba(224,130,30,.9)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect((lay.bb.x0 - 1.5) * pxPerMm, (lay.bb.y0 - 1.5) * pxPerMm, (lay.bb.x1 - lay.bb.x0 + 3) * pxPerMm, (lay.bb.y1 - lay.bb.y0 + 3) * pxPerMm);
    }
    ctx.restore();
  }
  if (overlay && $('ws-debug').checked) {
    const k = pxPerMm / PT_MM;
    for (const r of ws.regions[pi] || []) {
      ctx.fillStyle = 'rgba(43,74,203,.10)';
      ctx.strokeStyle = 'rgba(43,74,203,.7)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
      ctx.strokeRect(r.x * k, r.y0 * k, (r.right - r.x) * k, Math.max(2, (r.y1 - r.y0) * k));
      ctx.fillStyle = 'rgba(43,74,203,.95)';
      ctx.font = `${Math.max(11, 3.2 * pxPerMm)}px system-ui`;
      ctx.fillText(r.id === '0' ? 'Text' : `Aufgabe ${r.id}`, r.x * k + 4, r.y0 * k + 3.4 * pxPerMm);
      for (const y of r.baselines || []) {
        ctx.strokeStyle = 'rgba(29,122,70,.8)';
        ctx.beginPath();
        ctx.moveTo(r.x * k, y * k);
        ctx.lineTo(r.right * k, y * k);
        ctx.stroke();
      }
    }
  }
}

function draw() {
  const wrap = $('ws-pages');
  if (!ws.sheet) {
    wrap.innerHTML = '';
    return;
  }
  const width = Math.max(240, wrap.clientWidth - 2);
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

function attachDrag(c) {
  let drag = null;
  const mmAt = (e) => {
    const r = c.getBoundingClientRect(), pg = ws.sheet.pages[+c.dataset.page];
    const k = (pg.wPt / PT_MM) / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };
  c.addEventListener('pointerdown', (e) => {
    if (!ws.moveMode) return;
    const p = mmAt(e);
    const pi = +c.dataset.page;
    const hit = [...ws.layouts.values()].reverse().find((l) => {
      if (l.page !== pi || !l.bb) return false;
      const o = offOf(l.id);
      return p.x >= l.bb.x0 + o.dx - 3 && p.x <= l.bb.x1 + o.dx + 3 && p.y >= l.bb.y0 + o.dy - 3 && p.y <= l.bb.y1 + o.dy + 3;
    });
    if (!hit) return;
    drag = { id: hit.id, start: p, from: { ...offOf(hit.id) } };
    c.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  c.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = mmAt(e);
    ws.offsets.set(drag.id, { dx: drag.from.dx + p.x - drag.start.x, dy: drag.from.dy + p.y - drag.start.y });
    draw();
  });
  const end = () => (drag = null);
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

function cycleEndOf(anchors) {
  const first = anchors.filter((a) => !a.ns && !a.sub).map((a) => a.main);
  return anchors.some((a) => a.ns) ? Math.max(0, ...first) : 0;
}

/** Anzahl der Hauptaufgaben im späteren Namensraum (erste Seite mit Neustart) */
function cycleCountOf(anchors) {
  const sp = anchors.find((a) => a.ns);
  if (!sp) return 0;
  return anchors.filter((a) => a.ns === sp.ns && !a.sub).length;
}

/** Fragt vor dem Export nach, wenn eine Antwort nicht auf das Blatt passt. → false = abbrechen */
function confirmOverflow() {
  const over = [...ws.layouts.values()].filter((l) => l.overflow).map((l) => labelOf(l.id));
  if (!over.length) return true;
  return window.confirm(`Antwort zu Aufgabe ${over.join(', ')} passt nicht – trotzdem exportieren?`);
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
  setExportEnabled(!!ws.sheet);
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
    .flatMap((l) => {
      const { dx, dy } = offOf(l.id);
      return l.strokes.map((s) => s.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)));
    });

const toBlob = (c, type, q) =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht erzeugt werden (zu wenig Speicher?). Versuch es mit weniger Seiten oder lade die Seite neu.'))), type, q),
  );
const jpegOf = async (canvas, q = 0.9) => new Uint8Array(await (await toBlob(canvas, 'image/jpeg', q)).arrayBuffer());
const baseName = () => (ws.sheet.name || 'Arbeitsblatt').replace(/\.[A-Za-z0-9]+$/, '').replace(/[^\wÄÖÜäöüß\- ]+/g, '').trim().slice(0, 40) || 'Arbeitsblatt';

async function exportPng() {
  ensureReady();
  if (!confirmOverflow()) return;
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
  if (!confirmOverflow()) return;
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
  if (!confirmOverflow()) return;
  const item = api.pickTemplate(tpls, api.PAPERS.leer, 'auto');
  const tpl = item.tpl;
  const pen = penOf();
  const penHint = goodnotesPenHint(pen);
  if (penHint) toast(penHint);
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
