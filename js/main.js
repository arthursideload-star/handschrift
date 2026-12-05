import * as store from './store.js';
import { normalizeText, ALL_CHARS } from './charset.js';
import { PAPERS, PAPER_COLORS, PAGE_SIZES, LEGACY_PAPERS, DEFAULT_MARGIN, paperGeometry, paperOps, effectiveLineSpacing } from './paper.js';
import { layoutText } from './layout.js';
import { parseTimeline, parseMindmap, parseTable, layoutTimeline, layoutMindmap, layoutTable } from './diagrams.js';
import { renderPage, drawStrokes } from './render.js';
import { bbox } from './geom.js';
import { buildPdf, pageContent, PT_PER_MM } from './pdf.js';
import { analyzeTemplate, buildGoodnotes, diagnosticFiles, goodnotesPenHint } from './goodnotes.js';
import { describeGeo } from './gn-paper.js';
import {
  TEMPLATE_KINDS, TEMPLATE_LIMIT_BYTES, normalizeStored, toStored, totalBytes, detectKind, suggestName, pickTemplate, fixDefault,
} from './templates.js';
import { createEditor } from './editor.js';
import { startAuthGate } from './auth-gate.js';
import { cleanFont } from './fontcheck.js';
import { recognizeImage } from './ocr.js';
import { initWorksheet, renderWorksheet } from './worksheet-ui.js';
import './tour.js'; // first-visit tour, starts on 'handschrift:authed'
import { debounce, randomSeed, deliverFiles, toast, uuidUpper, canvasBlob, releaseCanvas } from './util.js';

const DEFAULTS = {
  paper: 'liniert',
  paperColor: 'weiss',
  pageFormat: 'a4',
  orientation: 'hoch',
  penType: 'ballpoint',
  inkColor: '#1f2f6b',
  penWidth: 0.3, // mm, full line diameter (GoodNotes "Dicke")
  penWidthV: 2, // settings migration marker
  size: 100,
  messiness: 35,
  slant: 0,
  letterSpacing: 100,
  wordSpacing: 100,
  lineSpacing: 0,
  margin: DEFAULT_MARGIN, // mm from the page edge to the text
  seed: 12345,
  script: 'print', // 'print' = Druckschrift, 'cursive' = Schreibschrift
  stripMd: true,
  keepGnBackground: false,
  gnPick: { write: 'auto', timeline: 'auto', mindmap: 'auto', table: 'auto' }, // GoodNotes template per tab
  // Zeitstrahl / Mindmap
  timelineDir: 'auto',
  timelineOrient: 'quer',
  timelinePaper: 'leer',
  timelineSize: 100,
  timelineColor: true,
  mindmapOrient: 'quer',
  mindmapPaper: 'leer',
  mindmapSize: 100,
  mindmapColor: true,
  tableOrient: 'hoch',
  tablePaper: 'leer',
  tableSize: 100,
  tableColor: true,
  tableHeader: true,
  wsSize: 100, // Arbeitsblatt: Schriftgröße in %
};

// Shown next to the logo so you can see which version is running (keep in sync with sw.js).
const APP_VERSION = 17;

const DIAGRAM_KINDS = ['timeline', 'mindmap', 'table'];
const DIAGRAM_NAMES = { timeline: 'Zeitstrahl', mindmap: 'Mindmap', table: 'Tabelle' };
const EXAMPLES = {
  tableTitle: 'Die Planeten',
  table: [
    'Planet | Abstand zur Sonne | Monde | Besonderheit',
    'Merkur | 58 Mio. km | 0 | kleinster Planet',
    'Venus | 108 Mio. km | 0 | heißester Planet',
    'Erde | 150 Mio. km | 1 | flüssiges Wasser',
    'Mars | 228 Mio. km | 2 | roter Planet',
    'Jupiter | 778 Mio. km | 95 | größter Planet',
  ].join('\n'),
  timelineTitle: 'Französische Revolution',
  timeline: [
    '1789: Sturm auf die Bastille',
    '1791: Erste Verfassung Frankreichs',
    '1793: Hinrichtung von Ludwig XVI.',
    '1794: Ende der Schreckensherrschaft',
    '1799: Napoleon übernimmt die Macht',
  ].join('\n'),
  mindmap: [
    'Französische Revolution',
    '- Ursachen',
    '  - Hunger und hohe Brotpreise',
    '  - Staatsschulden',
    '  - Ständegesellschaft',
    '- Verlauf',
    '  - Sturm auf die Bastille',
    '  - Erste Verfassung',
    '  - Schreckensherrschaft',
    '- Folgen',
    '  - Menschenrechte',
    '  - Ende des Absolutismus',
    '- Personen',
    '  - Robespierre',
    '  - Napoleon',
  ].join('\n'),
};

// GoodNotes-like pen thicknesses in mm (GoodNotes' slider runs from about 0.1 to 2.0 mm).
const PEN_WIDTHS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2];
const PEN_MIN = 0.1;
const PEN_MAX = 2;
const fmtMm = (v) => `${(Math.round(v * 100) / 100).toString().replace('.', ',')} mm`;
const clampPenWidth = (v) => {
  v = Number(v);
  return Number.isFinite(v) ? Math.min(PEN_MAX, Math.max(PEN_MIN, Math.round(v * 100) / 100)) : DEFAULTS.penWidth;
};

const INK_SWATCHES = [
  ['#1f2f6b', 'Blau'],
  ['#1c1c1e', 'Schwarz'],
  ['#0b5bd3', 'Hellblau'],
  ['#b3261e', 'Rot'],
  ['#1d7a46', 'Grün'],
  ['#6b2fa3', 'Lila'],
  ['#f2f2f2', 'Weiß'],
];

// Which glyph set "Meine Schrift" edits: Druckschrift or Schreibschrift (font.cursive).
let fontMode = 'print';
const editorFont = () => (fontMode === 'cursive' ? (state.font.cursive ||= { glyphs: {} }) : state.font);
const hasCursive = () => !!(state.font.cursive && Object.keys(state.font.cursive.glyphs || {}).length);

const state = {
  font: { version: 1, glyphs: {} },
  settings: { ...DEFAULTS },
  templates: [], // GoodNotes templates: { id, name, kind, isDefault, buffer, tpl (analysis) | null, error }
  result: null,
};

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ init
// Read font, settings and templates from the local store into `state`.
async function loadStored() {
  const [font, settings, storedTemplates] = await Promise.all([store.get('font'), store.get('settings'), store.get('gnTemplate')]);
  let checked = { valid: false, dropped: 0 };
  try { checked = cleanFont(font); } catch (err) { console.warn('Gespeicherte Schrift unbrauchbar', err); }
  if (checked.valid) state.font = checked.font;
  if (checked.dropped) console.warn(`Schrift: ${checked.dropped} beschädigte Varianten übersprungen`);
  if (settings) state.settings = { ...DEFAULTS, ...settings };
  state.settings.paper = LEGACY_PAPERS[state.settings.paper] || state.settings.paper;
  // Settings saved before the GoodNotes thickness presets: the old default 0.45 mm looked too fat.
  if (!settings || settings.penWidthV !== 2) {
    if (!settings || settings.penWidth === 0.45) state.settings.penWidth = DEFAULTS.penWidth;
    state.settings.penWidthV = 2;
  }
  state.settings.penWidth = clampPenWidth(state.settings.penWidth);
  if (!PAPERS[state.settings.paper]) state.settings.paper = DEFAULTS.paper;
  for (const k of DIAGRAM_KINDS) if (!PAPERS[state.settings[`${k}Paper`]]) state.settings[`${k}Paper`] = DEFAULTS[`${k}Paper`];
  if (!PAGE_SIZES[state.settings.pageFormat] && state.settings.pageFormat !== 'vorlage') state.settings.pageFormat = DEFAULTS.pageFormat;
  state.settings.gnPick = { ...DEFAULTS.gnPick, ...(state.settings.gnPick || {}) };
  await loadTemplates(storedTemplates);
}

async function init() {
  try {
    await loadStored();
  } catch (err) {
    console.warn('Speicher nicht verfügbar', err);
  }

  $('app-version').textContent = `Version ${APP_VERSION}`;
  buildSettingsUi();
  readIncomingText();
  DIAGRAM_KINDS.forEach(initDiagramTab);

  const editor = createEditor({
    getFont: editorFont,
    saveFont: () =>
      store.set('font', state.font).catch((err) => {
        console.warn('Speichern fehlgeschlagen', err);
        toast('Konnte nicht auf dem Gerät speichern (privater Modus?). Die Variante gilt bis zum Neuladen.', 'error', 6000);
      }),
    onChange: () => scheduleRender(),
  });
  state.editor = editor;
  $('font-mode').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) setFontMode(b.dataset.v);
  };
  setFontMode('print');
  // Schriftart in every tab (one shared setting)
  document.querySelectorAll('[data-script]').forEach((el) => {
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (b) update({ script: b.dataset.v });
    };
  });

  document.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => showTab(b.dataset.tab)),
  );
  showTab(Object.keys(state.font.glyphs).length ? 'write' : 'font');

  $('text').addEventListener('input', () => {
    localStorage.setItem('handschrift.text', $('text').value);
    scheduleRender();
  });
  $('paste').onclick = async () => {
    try {
      $('text').value = await navigator.clipboard.readText();
      $('text').dispatchEvent(new Event('input'));
    } catch (_) {
      toast('Einfügen nicht erlaubt – halte ins Textfeld gedrückt und wähle „Einsetzen“.');
    }
  };
  $('photo-btn').onclick = () => (photoJob ? photoJob.abort() : $('photo-file').click());
  $('photo-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) photoToText(f).catch((err) => (err && err.message === 'Abgebrochen.' ? toast('Abgebrochen.') : fail(err)));
  });
  $('clear-text').onclick = () => {
    $('text').value = '';
    $('text').dispatchEvent(new Event('input'));
  };
  $('reroll').onclick = () => {
    state.settings.seed = randomSeed();
    saveSettings();
    render();
  };
  $('export-png').onclick = guarded(() => exportPng(compute, 'Handschrift'));
  $('export-pdf').onclick = guarded(() => exportPdf(compute, 'Handschrift'));
  $('export-cut').onclick = guarded(() => exportCutout(compute, 'Handschrift'));
  $('export-gn').onclick = guarded(() => exportGoodnotes(writeForTemplate, 'Handschrift'));
  $('gn-template').addEventListener('change', (e) => addTemplates([...e.target.files]).catch(fail));
  initTemplateList();
  initWorksheet({
    state, update, render, scheduleRender, saveSettings, clampPenWidth, fail, showMissing, showTab, $,
    usableTemplates, pickTemplate, PAPERS,
  });
  $('gn-diag').onclick = () => exportDiagnostics().catch(fail);
  initPageDrop();
  $('font-export').onclick = () => exportFont().catch(fail);
  $('font-import').addEventListener('change', (e) => importFont(e.target.files[0]).catch(fail));
  $('font-reset').onclick = () => resetFont().catch(fail);
  // "#text=…" link opened/pasted while the app is already running
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#text=')) return;
    readIncomingText();
    $('text').dispatchEvent(new Event('input'));
    showTab('write');
  });

  const onResize = debounce(render, 150);
  new ResizeObserver(onResize).observe($('pages'));
  DIAGRAM_KINDS.forEach((k) => new ResizeObserver(onResize).observe(section(k).querySelector('.pages')));
  renderTemplateList();
  render();
  store.requestPersistence();
}

// Foto von Tafel/Heft → erkannter Text im Textfeld (zum Prüfen), danach läuft alles wie gewohnt.
let photoJob = null; // AbortController of the running recognition
async function photoToText(file) {
  const btn = $('photo-btn');
  const label = btn.textContent; // remembered before the job starts
  const ctl = new AbortController();
  photoJob = ctl;
  btn.textContent = 'Abbrechen';
  try {
    const r = await recognizeImage(
      file,
      ({ status, progress }) => {
        if (ctl.signal.aborted) return;
        const st = String(status || '');
        if (/recogniz|erkenn/i.test(st) && progress > 0) btn.textContent = `Abbrechen · Erkenne … ${Math.round(progress * 100)} %`;
        else if (/load|initializ|geladen/i.test(st)) btn.textContent = 'Abbrechen · Lade Texterkennung …';
        else btn.textContent = `Abbrechen · ${st} …`;
      },
      { signal: ctl.signal },
    );
    if (!r.text) throw new Error('Auf dem Foto konnte kein Text erkannt werden. Versuch es mit mehr Licht oder näher dran.');
    const ta = $('text');
    const cur = ta.value.trim();
    const isSample = cur === 'Hallo! Das hier ist meine eigene Handschrift.';
    ta.value = !cur || isSample ? r.text : `${ta.value.replace(/\s+$/, '')}\n\n${r.text}`;
    ta.dispatchEvent(new Event('input'));
    ta.focus();
    toast(`Text erkannt${r.inverted ? ' (Tafelbild)' : ''}. Lies ihn kurz durch und korrigiere Fehler direkt im Textfeld.`, 'ok', 7000);
  } finally {
    if (photoJob === ctl) photoJob = null;
    btn.textContent = label;
  }
}

function setFontMode(m) {
  fontMode = m === 'cursive' ? 'cursive' : 'print';
  document.body.dataset.fontMode = fontMode; // read by the Schreibblatt import (sheet-ui.js)
  document.querySelectorAll('#font-mode button').forEach((b) => b.classList.toggle('on', b.dataset.v === fontMode));
  $('font-mode-hint').hidden = fontMode !== 'cursive';
  state.editor.setMode(fontMode);
}

// Errors the user can cause (no text yet, file too big, …) carry a German message and are
// not bugs: they are shown in a toast but not logged as console errors.
const userError = (msg) => Object.assign(new Error(msg), { user: true });

function fail(err) {
  const expected = err && (err.user === true || err.constructor === Error);
  (expected ? console.warn : console.error)(err);
  toast(err && err.message ? err.message : String(err), 'error', 6000);
}

// ---- export buttons: one export at a time (double taps would start two)
let exporting = false;
const EXPORT_BUTTONS = '#export-png, #export-cut, #export-pdf, #export-gn, [data-export]';
function guarded(fn) {
  return async () => {
    if (exporting) return;
    exporting = true;
    document.querySelectorAll(EXPORT_BUTTONS).forEach((b) => (b.disabled = true));
    try {
      await fn();
    } catch (err) {
      fail(err);
    } finally {
      exporting = false;
      document.querySelectorAll(EXPORT_BUTTONS).forEach((b) => (b.disabled = false));
    }
  };
}

function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'font') state.editor.show();
  if (name === 'write' || name === 'worksheet' || DIAGRAM_KINDS.includes(name)) renderIfStale(name);
}

function readIncomingText() {
  let incoming = null;
  const h = location.hash;
  if (h.startsWith('#text=')) {
    const raw = h.slice(6); // the fragment is not form-encoded: a "+" stays a plus
    try {
      incoming = decodeURIComponent(raw);
    } catch (_) {
      // e.g. "#text=50% Rabatt" – a literal % is not valid percent-encoding: decode what we can
      incoming = raw.replace(/(%[0-9a-f]{2})+/gi, (m) => {
        try {
          return decodeURIComponent(m);
        } catch (_) {
          return m;
        }
      });
    }
  }
  const q = new URLSearchParams(location.search).get('text');
  if (q) incoming = q;
  if (incoming != null) {
    $('text').value = incoming;
    localStorage.setItem('handschrift.text', incoming);
    history.replaceState(null, '', location.pathname); // don't keep the text in the address bar
  } else {
    $('text').value = localStorage.getItem('handschrift.text') ?? $('text').value;
  }
}

// ------------------------------------------------------------------ settings UI
function buildSettingsUi() {
  const s = state.settings;
  const paperSel = $('set-paper');
  paperSel.innerHTML = Object.entries(PAPERS)
    .filter(([, v]) => !v.hidden)
    .map(([k, v]) => `<option value="${k}">${v.name}</option>`)
    .join('');
  paperSel.value = s.paper;
  paperSel.onchange = () => update({ paper: paperSel.value, lineSpacing: 0 });

  const colors = $('set-paper-color');
  colors.innerHTML = Object.entries(PAPER_COLORS)
    .map(([k, v]) => `<button type="button" data-v="${k}" title="${v.name}" style="--c:${v.bg}"></button>`)
    .join('');
  colors.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const patch = { paperColor: b.dataset.v };
    if (b.dataset.v === 'dunkel' && s.inkColor !== '#f2f2f2') patch.inkColor = '#f2f2f2';
    if (b.dataset.v !== 'dunkel' && s.inkColor === '#f2f2f2') patch.inkColor = DEFAULTS.inkColor;
    update(patch);
  };

  const ink = $('set-ink');
  ink.innerHTML =
    INK_SWATCHES.map(([c, n]) => `<button type="button" data-v="${c}" title="${n}" style="--c:${c}"></button>`).join('') +
    `<label class="swatch-custom" title="Eigene Farbe"><input type="color" id="set-ink-custom"></label>`;
  ink.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) update({ inkColor: b.dataset.v });
  };
  $('set-ink-custom').oninput = (e) => update({ inkColor: e.target.value });

  $('set-pen').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) update({ penType: b.dataset.v });
  };
  const fmtSel = $('set-format');
  fmtSel.innerHTML =
    Object.entries(PAGE_SIZES).map(([k, v]) => `<option value="${k}">${v.name} (${v.w.toString().replace('.', ',')} × ${v.h.toString().replace('.', ',')} mm)</option>`).join('') +
    '<option value="vorlage">Wie meine GoodNotes-Vorlage</option>';
  fmtSel.onchange = (e) => update({ pageFormat: e.target.value });
  $('set-orient').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) update(withFormatFree({ orientation: b.dataset.v }));
  };

  $('set-width-presets').innerHTML = PEN_WIDTHS.map((w) => `<button type="button" data-v="${w}" title="${fmtMm(w)}">${String(w).replace('.', ',')}</button>`).join('');
  $('set-width-presets').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const w = Number(b.dataset.v);
    $('set-width').value = w;
    $('set-width').parentElement.querySelector('output').textContent = fmtMm(w);
    update({ penWidth: w });
  };

  const ranges = [
    ['set-width', 'penWidth', fmtMm],
    ['set-size', 'size', (v) => `${v} %`],
    ['set-mess', 'messiness', (v) => `${v} %`],
    ['set-slant', 'slant', (v) => `${v}°`],
    ['set-letter', 'letterSpacing', (v) => `${v} %`],
    ['set-word', 'wordSpacing', (v) => `${v} %`],
    ['set-line', 'lineSpacing', (v) => (v ? `${String(effectiveLineSpacing(state.settings.paper, v)).replace('.', ',')} mm` : 'Auto')],
    ['set-margin', 'margin', (v) => `${v} mm`],
  ];
  for (const [id, key, fmt] of ranges) {
    const el = $(id);
    const out = el.parentElement.querySelector('output');
    el.value = s[key];
    out.textContent = fmt(Number(el.value));
    el.addEventListener('input', () => {
      out.textContent = fmt(Number(el.value));
      update({ [key]: Number(el.value) }, true);
    });
  }
  $('set-strip').checked = s.stripMd;
  $('set-strip').onchange = (e) => update({ stripMd: e.target.checked });
  $('set-keep-bg').checked = s.keepGnBackground;
  $('set-keep-bg').onchange = (e) => {
    update({ keepGnBackground: e.target.checked });
    renderTemplateList();
  };
  document.querySelectorAll('[data-gn-pick]').forEach((sel) => {
    sel.onchange = () => update({ gnPick: { ...state.settings.gnPick, [sel.dataset.gnPick]: sel.value } });
  });
  syncSettingsUi();
}

function syncSettingsUi() {
  const s = state.settings;
  $('set-paper').value = s.paper;
  document.querySelectorAll('#set-paper-color button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.paperColor));
  document.querySelectorAll('#set-ink button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.inkColor));
  document.querySelectorAll('#set-pen button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.penType));
  document.querySelectorAll('#set-width-presets button').forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.v) - s.penWidth) < 0.001));
  const fmt = $('set-format');
  const hasTpl = usableTemplates().length > 0;
  fmt.querySelector('option[value="vorlage"]').disabled = !hasTpl;
  if (!hasTpl && s.pageFormat === 'vorlage') s.pageFormat = DEFAULTS.pageFormat;
  fmt.value = s.pageFormat;
  document.querySelectorAll('#set-orient button').forEach((b) => {
    b.classList.toggle('on', b.dataset.v === s.orientation);
    b.disabled = false;
    b.title = s.pageFormat === 'vorlage' ? 'Die GoodNotes-Vorlage bestimmt das Format – ein Tipp stellt auf A4 um.' : '';
  });
  document.querySelectorAll('[data-script] button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.script));
  for (const k of DIAGRAM_KINDS) {
    document.querySelectorAll(`#${k}-orient button`).forEach((b) => {
      b.classList.toggle('on', b.dataset.v === s[`${k}Orient`]);
      b.disabled = false;
      b.title = s.pageFormat === 'vorlage' ? 'Die GoodNotes-Vorlage bestimmt das Format – ein Tipp stellt auf A4 um.' : '';
    });
    $(`${k}-paper`).value = s[`${k}Paper`];
    $(`${k}-color`).checked = !!s[`${k}Color`];
  }
  $('table-header').checked = !!s.tableHeader;
  document.querySelectorAll('#timeline-dir button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.timelineDir));
  syncTemplatePicks();
}

// Hoch/Quer only makes sense with a fixed paper format. When the format follows the
// GoodNotes template, choosing an orientation switches back to the default format.
function withFormatFree(patch) {
  if (state.settings.pageFormat !== 'vorlage') return patch;
  toast('Seitenformat auf A4 gestellt – bei „Wie meine GoodNotes-Vorlage“ bestimmt die Vorlage die Ausrichtung.');
  return { ...patch, pageFormat: DEFAULTS.pageFormat };
}

// Settings are written 300 ms after the last change – and right away when the page is
// hidden or closed, so the last tap is not lost.
let settingsTimer = 0;
let settingsDirty = false;
function flushSettings() {
  clearTimeout(settingsTimer);
  if (!settingsDirty) return;
  settingsDirty = false;
  store.set('settings', state.settings).catch((err) => console.warn('Einstellungen nicht gespeichert', err));
}
function saveSettings() {
  settingsDirty = true;
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(flushSettings, 300);
}
window.addEventListener('pagehide', flushSettings);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSettings());

// fast = slider drag: the slider shows its own value, so only save (debounced) and
// schedule one coalesced render; the full UI sync happens for discrete controls only.
function update(patch, fast = false) {
  Object.assign(state.settings, patch);
  saveSettings();
  if (fast) return scheduleRender();
  syncSettingsUi();
  render();
}

// ------------------------------------------------------------------ layout + preview
function pageSize(item, forTemplate) {
  if ((forTemplate || state.settings.pageFormat === 'vorlage') && item) return item.tpl.pageMm;
  const sz = PAGE_SIZES[state.settings.pageFormat] || PAGE_SIZES.a4;
  return state.settings.orientation === 'quer' ? { w: sz.h, h: sz.w } : { w: sz.w, h: sz.h };
}

// forTemplate: lay the text out on the GoodNotes template's page without touching the
// user's own paper format setting (used by the radierbar export).
function compute(forTemplate = false, preview = false) {
  const s = state.settings;
  const item = templateFor('write');
  const page = pageSize(item, forTemplate);
  const onTpl = !!item && (forTemplate || s.pageFormat === 'vorlage');
  const paper = paperFor('write', item, onTpl);
  showPaperSource(paper, item);
  const geo = paperGeometry(paper, page, s.lineSpacing || 0, s.margin);
  // endless runs of empty lines would only produce blank pages: at most 3 in a row
  const text = normalizeText($('text').value, { stripMd: s.stripMd }).replace(/\n{5,}/g, '\n\n\n\n');
  const capHeight = geo.spacing * 0.62 * (s.size / 100);
  const lo = {
    page,
    geo,
    capHeight,
    messiness: s.messiness / 100,
    slant: s.slant,
    letterSpacing: s.letterSpacing / 100,
    wordSpacing: s.wordSpacing / 100,
    seed: s.seed,
    cursive: s.script === 'cursive',
  };
  const res = preview ? layoutPreview(text, lo) : layoutText(text, state.font, lo);
  res.cursive = s.script === 'cursive';
  res.page = page;
  res.paper = paperOps(paper, s.paperColor, page, s.lineSpacing || 0, s.margin);
  res.pen = { type: s.penType, color: s.inkColor, width: clampPenWidth(s.penWidth) };
  res.text = text;
  res.template = onTpl ? item : null;
  return res;
}

// The preview only draws PREVIEW_MAX_PAGES pages, and a page never depends on the text
// after it (the layout runs front to back). So a long text is laid out only as far as
// those pages reach (cut at a space); the real page count follows lazily (scheduleCount).
// Exports always lay out the whole text with compute().
const PREVIEW_MAX_PAGES = 30;
let charsPerPage = 1800; // learned from the last layout, to guess how much text is enough
function layoutPreview(text, o) {
  const need = PREVIEW_MAX_PAGES + 1; // page 31 existing proves the first 30 are complete
  let k = Math.ceil(charsPerPage * need * 1.1);
  while (k < text.length) {
    const rel = text.slice(k).search(/\s/);
    if (rel < 0) break;
    const res = layoutText(text.slice(0, k + rel), state.font, o);
    charsPerPage = Math.max(200, (k + rel) / Math.max(1, res.pages.length));
    if (res.pages.length >= need) {
      res.pages.length = PREVIEW_MAX_PAGES;
      res.partial = true;
      return res;
    }
    k = Math.ceil(k * Math.min(4, (need / Math.max(1, res.pages.length)) * 1.15));
  }
  const res = layoutText(text, state.font, o);
  charsPerPage = Math.max(200, text.length / Math.max(1, res.pages.length));
  return res;
}

// Debounce adapts to what a render costs, so slow devices / long texts never queue
// renders faster than they can be drawn (a new render is only started after the quiet time).
let lastRenderMs = 0;
let renderTimer = 0;
let dirtySeq = 0; // bumped by every change that may alter a preview
const rendered = {}; // tab -> { seq, width }
function scheduleRender() {
  dirtySeq++;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    renderTimer = 0;
    render();
  }, Math.max(90, Math.min(700, Math.round(lastRenderMs * 1.5))));
}

function activeRenderTab() {
  if ($('tab-write').classList.contains('active')) return 'write';
  if ($('tab-worksheet').classList.contains('active')) return 'worksheet';
  return DIAGRAM_KINDS.find((k) => section(k).classList.contains('active')) || null;
}
const previewWrap = (tab) => (tab === 'write' ? $('pages') : DIAGRAM_KINDS.includes(tab) ? section(tab).querySelector('.pages') : null);

function render() {
  dirtySeq++;
  clearTimeout(renderTimer);
  renderTimer = 0;
  doRender();
}

function doRender() {
  const tab = activeRenderTab();
  if (!tab) return;
  const t0 = performance.now();
  try {
    if (tab === 'write') renderWrite();
    else if (tab === 'worksheet') renderWorksheet();
    else renderDiagram(tab);
    const wrap = previewWrap(tab);
    rendered[tab] = { seq: dirtySeq, width: wrap ? wrap.clientWidth : 0 };
  } catch (err) {
    console.error('Vorschau fehlgeschlagen', err);
    toast('Die Vorschau konnte nicht gezeichnet werden. Prüf deine Buchstaben unter „Meine Schrift“.', 'error', 6000);
  }
  lastRenderMs = performance.now() - t0;
}

// Tab switch: only draw again when something changed (or the preview width did).
function renderIfStale(tab) {
  const r = rendered[tab];
  const wrap = previewWrap(tab);
  if (r && r.seq === dirtySeq && (!wrap || r.width === wrap.clientWidth) && tab !== 'worksheet') return;
  doRender();
}

let countTimer = 0;
// Real page count (and missing letters) of a long text, computed when typing pauses.
function scheduleCount(res) {
  clearTimeout(countTimer);
  if (!res.partial) return;
  countTimer = setTimeout(() => {
    if (state.result !== res) return;
    const full = compute();
    if (state.result !== res) return;
    res.totalPages = full.pages.length;
    res.missing = full.missing;
    $('page-info').textContent = [pagesInfo(res), ...(res.notes || [])].join(' · ');
    showMissing($('missing'), res);
  }, 500);
}

function renderWrite() {
  const res = compute(false, true);
  state.result = res;
  showPages($('pages'), res);
  $('page-info').textContent = [pagesInfo(res), ...(res.notes || [])].join(' · ');
  showMissing($('missing'), res);
  scheduleCount(res);
}

// ---- preview: only pages near the viewport own a bitmap
// A long text can mean hundreds of pages; a full-resolution canvas for each one makes
// iPad Safari run out of memory. So: at most PREVIEW_MAX_PAGES placeholders (correct
// aspect ratio), painted when they scroll into view and released again when they leave.
const previews = new WeakMap(); // wrap -> { io, res, pxPerMm, visible: Set<canvas> }

function pagesInfo(res) {
  if (res.partial && res.totalPages == null) return `mehr als ${PREVIEW_MAX_PAGES} Seiten · Vorschau zeigt die ersten ${PREVIEW_MAX_PAGES} · zähle …`;
  const n = res.totalPages ?? res.pages.length;
  const info = `${n} Seite${n === 1 ? '' : 'n'}`;
  return n > PREVIEW_MAX_PAGES ? `${info} · Vorschau zeigt die ersten ${PREVIEW_MAX_PAGES} von ${n} Seiten` : info;
}

function paintPreview(st, c) {
  const p = st.res.pages[Number(c.dataset.idx)];
  if (p) renderPage(c, p, st.res.paper, st.res.pen, st.res.page, st.pxPerMm);
}

function previewState(wrap) {
  let st = previews.get(wrap);
  if (st) return st;
  st = { io: null, res: null, pxPerMm: 1, visible: new Set() };
  if (typeof IntersectionObserver === 'function') {
    st.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const c = e.target;
          if (e.isIntersecting) {
            st.visible.add(c);
            paintPreview(st, c);
          } else {
            st.visible.delete(c);
            releaseCanvas(c);
          }
        }
      },
      { rootMargin: '500px 0px' },
    );
  }
  previews.set(wrap, st);
  return st;
}

function showPages(wrap, res) {
  const width = Math.max(240, wrap.clientWidth - 2);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const st = previewState(wrap);
  st.res = res;
  st.pxPerMm = (width * dpr) / res.page.w;
  const height = (width * res.page.h) / res.page.w;
  const canvases = [...wrap.querySelectorAll('canvas')];
  const count = Math.min(res.pages.length, PREVIEW_MAX_PAGES);
  for (let i = 0; i < count; i++) {
    let c = canvases[i];
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'page';
      c.dataset.idx = String(i);
      wrap.append(c);
      if (st.io) st.io.observe(c);
    }
    c.style.width = `${width}px`;
    c.style.height = `${height}px`; // placeholder keeps the scroll height right while unpainted
    c.style.flex = 'none';
    if (!st.io || st.visible.has(c)) paintPreview(st, c);
  }
  canvases.slice(count).forEach((c) => {
    if (st.io) st.io.unobserve(c);
    st.visible.delete(c);
    c.remove();
  });
}

const printCount = () => Object.keys(state.font.glyphs).length;
// Is there anything to write with in the chosen style? (Schreibschrift needs only its own
// letters; digits and punctuation missing there are reported separately.)
const hasGlyphsFor = (cursive) => (cursive ? hasCursive() || printCount() > 0 : printCount() > 0);
// Characters that really vanish from the result (Schreibschrift falls back to Druckschrift).
const droppedChars = (res) =>
  [...res.missing]
    .filter((c) => !(state.font.glyphs[c] || []).length)
    .sort((a, b) => ALL_CHARS.indexOf(a) - ALL_CHARS.indexOf(b));

function showMissing(miss, res) {
  const mode = res.cursive ? 'cursive' : 'print';
  if (!hasGlyphsFor(res.cursive) && !hasCursive()) {
    miss.hidden = false;
    miss.innerHTML = `Du hast noch keine Buchstaben gezeichnet. <button type="button" class="link" data-go="font">Jetzt deine Schrift anlegen →</button>`;
  } else if (!res.cursive && !printCount()) {
    miss.hidden = false;
    miss.innerHTML = `Du hast nur Schreibschrift gezeichnet. <button type="button" class="link" data-use-cursive>Schreibschrift verwenden →</button>`;
  } else if (res.cursive && !hasCursive()) {
    miss.hidden = false;
    miss.innerHTML = `Du hast noch keine Schreibschrift gezeichnet – bis dahin siehst du deine Druckschrift. <button type="button" class="link" data-go="font">Schreibschrift anlegen →</button>`;
  } else if (res.missing.size) {
    miss.hidden = false;
    const chars = [...res.missing].sort((a, b) => ALL_CHARS.indexOf(a) - ALL_CHARS.indexOf(b));
    // digits and punctuation are only drawn in the Druckschrift editor
    const chip = (c) => `<button type="button" class="chip" data-char="${encodeURIComponent(c)}" data-mode="${res.cursive && /\p{L}/u.test(c) ? 'cursive' : 'print'}">${escapeHtml(c)}</button>`;
    miss.innerHTML =
      (res.cursive ? 'Diese Buchstaben fehlen noch in deiner Schreibschrift (solange nimmt die App die Druckschrift): ' : 'Diese Zeichen fehlen noch in deiner Schrift: ') +
      chars.map(chip).join(' ');
  } else {
    miss.hidden = true;
  }
  miss.onclick = (e) => {
    if (e.target.closest('[data-use-cursive]')) return update({ script: 'cursive' });
    const go = e.target.closest('[data-go]');
    const ch = e.target.closest('[data-char]');
    if (go || ch) {
      showTab('font');
      setFontMode(ch ? ch.dataset.mode : mode);
    }
    if (ch) state.editor.select(decodeURIComponent(ch.dataset.char));
  };
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function ensureContent(res) {
  if (!hasGlyphsFor(res.cursive) && !hasCursive()) throw userError('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  if (!res.cursive && !printCount()) throw userError('Du hast nur Schreibschrift gezeichnet – stell die Schriftart auf „Schreibschrift“.');
  if (!res.text.trim()) throw userError('Gib zuerst einen Text ein.');
}

const EXPORT_CONFIRM_PAGES = 50;

// Last checks before building files: missing letters would silently vanish from the
// result, and hundreds of pages can run a tablet out of memory. false = user said no.
function confirmExport(res, filesPerPage = false) {
  const dropped = droppedChars(res);
  if (dropped.length) {
    const list = dropped.slice(0, 20).join(', ') + (dropped.length > 20 ? ' …' : '');
    if (!confirm(`Diese Zeichen fehlen in deiner Schrift: ${list} – trotzdem exportieren?`)) return false;
  }
  const n = res.pages.length;
  if (n > EXPORT_CONFIRM_PAGES && !confirm(`Das sind ${n} Seiten${filesPerPage ? ` (${n} Dateien)` : ''} – das dauert lange und braucht viel Speicher. Trotzdem exportieren?`)) return false;
  return true;
}

// ------------------------------------------------------------------ exports
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

// Long exports: give the event loop a turn now and then (UI stays alive, toast repaints)
// and show "Seite 37 von 194 …". Progress is only shown for more than one page.
const tick = () => new Promise((r) => setTimeout(r));
function makeProgress(label, total) {
  let last = performance.now();
  let lastToast = 0;
  return async (i) => {
    const now = performance.now();
    if (total > 1 && now - lastToast > 120) {
      toast(`${label} Seite ${i} von ${total} …`, 'info', 60000);
      lastToast = now;
      await tick();
      last = performance.now();
    } else if (now - last > 40) {
      await tick();
      last = performance.now();
    }
  };
}

async function exportPng(computeFn, name) {
  const res = computeFn();
  ensureContent(res);
  if (!confirmExport(res, true)) return;
  const files = [];
  const progress = makeProgress('PNG:', res.pages.length);
  for (let i = 0; i < res.pages.length; i++) {
    await progress(i + 1);
    const c = renderPage(document.createElement('canvas'), res.pages[i], res.paper, res.pen, res.page, 8);
    let blob;
    try {
      blob = await canvasBlob(c, 'image/png');
    } finally {
      releaseCanvas(c);
    }
    files.push(new File([blob], `${name}-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files);
}

// Transparent PNG with only the handwriting, cropped to it – pastes into a GoodNotes
// page without a white paper block around it.
async function exportCutout(computeFn, name) {
  const res = computeFn();
  ensureContent(res);
  if (!confirmExport(res, true)) return;
  const files = [];
  const px = 10; // px per mm
  const progress = makeProgress('Schrift-PNG:', res.pages.length);
  for (let i = 0; i < res.pages.length; i++) {
    await progress(i + 1);
    const strokes = res.pages[i].strokes;
    const bb = bbox(strokes);
    if (!bb) continue;
    const pad = 1.5 + res.pen.width;
    const c = document.createElement('canvas');
    c.width = Math.ceil((bb.w + 2 * pad) * px);
    c.height = Math.ceil((bb.h + 2 * pad) * px);
    const ctx = c.getContext('2d');
    ctx.translate((pad - bb.x0) * px, (pad - bb.y0) * px);
    drawStrokes(ctx, strokes, res.pen, px);
    let blob;
    try {
      blob = await canvasBlob(c, 'image/png');
    } finally {
      releaseCanvas(c);
    }
    files.push(new File([blob], `${name}-Schrift-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files);
}

async function exportPdf(computeFn, name) {
  const res = computeFn();
  ensureContent(res);
  if (!confirmExport(res)) return;
  const pages = [];
  const progress = makeProgress('PDF:', res.pages.length);
  for (let i = 0; i < res.pages.length; i++) {
    await progress(i + 1);
    pages.push({
      wPt: res.page.w * PT_PER_MM,
      hPt: res.page.h * PT_PER_MM,
      content: pageContent({ pageMm: res.page, paper: res.paper, strokes: res.pages[i].strokes, pen: res.pen }),
    });
  }
  const packProgress = makeProgress('PDF wird gepackt:', pages.length);
  const bytes = await buildPdf(pages, packProgress);
  await deliverFiles([new File([bytes], `${name}-${stamp()}.pdf`, { type: 'application/pdf' })]);
}

// "Schreiben" for GoodNotes: the page must have the template's size.
// The user's own paper format stays as it is; only this export uses the template's page.
function writeForTemplate() {
  return compute(true);
}

async function exportGoodnotes(computeFn, name) {
  if (!usableTemplates().length) {
    showTab('gn');
    toast('Für den radierbaren Export brauchst du einmal eine GoodNotes-Vorlage.');
    return;
  }
  const res = computeFn();
  ensureContent(res);
  if (!res.template) throw userError('Keine passende GoodNotes-Vorlage gefunden.');
  if (!confirmExport(res, true)) return;
  const tpl = res.template.tpl;
  const penHint = goodnotesPenHint(res.pen);
  if (penHint) toast(penHint);
  const files = [];
  const progress = makeProgress('GoodNotes:', res.pages.length);
  for (let i = 0; i < res.pages.length; i++) {
    await progress(i + 1);
    let bg = null;
    if (!state.settings.keepGnBackground) {
      bg = await buildPdf([
        {
          wPt: tpl.ptSize.w,
          hPt: tpl.ptSize.h,
          content: pageContent({ pageMm: res.page, paper: res.paper, strokes: [], pen: res.pen, includeInk: false }),
        },
      ]);
    }
    const thumbCanvas = renderPage(document.createElement('canvas'), res.pages[i], res.paper, res.pen, res.page, 1.6);
    let thumb;
    try {
      thumb = new Uint8Array(await (await canvasBlob(thumbCanvas, 'image/jpeg', 0.8)).arrayBuffer());
    } finally {
      releaseCanvas(thumbCanvas);
    }
    const blob = buildGoodnotes(tpl, res.pages[i].strokes, res.pen, bg, thumb);
    files.push(new File([blob], `${name}-${stamp()}-${i + 1}.goodnotes`, { type: 'application/octet-stream' }));
  }
  await deliverFiles(files);
  const which = usableTemplates().length > 1 ? ` mit Vorlage „${res.template.name}“` : '';
  toast(
    files.length > 1
      ? `${files.length} GoodNotes-Dateien erstellt${which} (eine pro Seite). In GoodNotes über „Importieren“ öffnen.`
      : `GoodNotes-Datei erstellt${which}. In GoodNotes über „Importieren“ öffnen.`,
    'ok',
    6000,
  );
}

async function exportDiagnostics() {
  const item = templateFor('write');
  if (!item) return toast('Erst eine Vorlage laden.');
  const tpl = item.tpl;
  const res = compute();
  let strokes = res.pages[0] && res.pages[0].strokes.length ? res.pages[0].strokes : null;
  if (!strokes) strokes = [[20, 30, 0.5, 60, 40, 0.5, 100, 30, 0.5], [20, 50, 0.5, 100, 50, 0.5]];
  const bg = await buildPdf([
    { wPt: tpl.ptSize.w, hPt: tpl.ptSize.h, content: pageContent({ pageMm: res.page, paper: res.paper, strokes: [], pen: res.pen, includeInk: false }) },
  ]);
  const thumbCanvas = renderPage(document.createElement('canvas'), { strokes }, res.paper, res.pen, res.page, 1.6);
  const thumb = new Uint8Array(await (await canvasBlob(thumbCanvas, 'image/jpeg', 0.8)).arrayBuffer());
  releaseCanvas(thumbCanvas);
  const files = diagnosticFiles(tpl, strokes, res.pen, bg, thumb).map(
    ([name, blob]) => new File([blob], `Test-${name}.goodnotes`, { type: 'application/octet-stream' }),
  );
  await deliverFiles(files);
}

// ------------------------------------------------------------------ Zeitstrahl + Mindmap
const section = (kind) => $(`tab-${kind}`);
const textKey = (kind) => `handschrift.${kind}`;

function initDiagramTab(kind) {
  const sec = section(kind);
  const s = state.settings;
  const ta = $(`${kind}-text`);
  const titleEl = $(`${kind}-title`);
  ta.value = localStorage.getItem(textKey(kind)) ?? EXAMPLES[kind];
  if (titleEl) titleEl.value = localStorage.getItem(textKey(`${kind}.title`)) ?? EXAMPLES[`${kind}Title`];
  const changed = () => {
    localStorage.setItem(textKey(kind), ta.value);
    if (titleEl) localStorage.setItem(textKey(`${kind}.title`), titleEl.value);
    scheduleRender();
  };
  ta.addEventListener('input', changed);
  if (titleEl) titleEl.addEventListener('input', changed);

  sec.querySelector('[data-paste]').onclick = async () => {
    try {
      ta.value = await navigator.clipboard.readText();
      changed();
    } catch (_) {
      toast('Einfügen nicht erlaubt – halte ins Textfeld gedrückt und wähle „Einsetzen“.');
    }
  };
  sec.querySelector('[data-clear]').onclick = () => {
    ta.value = '';
    if (titleEl) titleEl.value = '';
    changed();
    ta.focus();
  };
  sec.querySelector('[data-example]').onclick = () => {
    ta.value = EXAMPLES[kind];
    if (titleEl) titleEl.value = EXAMPLES[`${kind}Title`];
    changed();
  };

  const paper = $(`${kind}-paper`);
  paper.innerHTML = Object.entries(PAPERS)
    .filter(([, v]) => !v.hidden)
    .map(([k, v]) => `<option value="${k}">${v.name}</option>`)
    .join('');
  paper.onchange = () => update({ [`${kind}Paper`]: paper.value });
  $(`${kind}-orient`).onclick = (e) => {
    const b = e.target.closest('button');
    if (b) update(withFormatFree({ [`${kind}Orient`]: b.dataset.v }));
  };
  if (kind === 'timeline') {
    $('timeline-dir').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) update({ timelineDir: b.dataset.v });
    };
  }
  const size = $(`${kind}-size`);
  const out = size.parentElement.querySelector('output');
  size.value = s[`${kind}Size`];
  out.textContent = `${size.value} %`;
  size.addEventListener('input', () => {
    out.textContent = `${size.value} %`;
    update({ [`${kind}Size`]: Number(size.value) }, true);
  });
  $(`${kind}-color`).onchange = (e) => update({ [`${kind}Color`]: e.target.checked });
  if (kind === 'table') $('table-header').onchange = (e) => update({ tableHeader: e.target.checked });
  sec.querySelector('[data-reroll]').onclick = () => {
    state.settings.seed = randomSeed();
    saveSettings();
    render();
  };

  const name = DIAGRAM_NAMES[kind];
  sec.querySelector('[data-export="png"]').onclick = guarded(() => exportPng(() => computeDiagram(kind), name));
  sec.querySelector('[data-export="pdf"]').onclick = guarded(() => exportPdf(() => computeDiagram(kind), name));
  sec.querySelector('[data-export="cut"]').onclick = guarded(() => exportCutout(() => computeDiagram(kind), name));
  sec.querySelector('[data-export="gn"]').onclick = guarded(() => exportGoodnotes(() => computeDiagram(kind, true), name));
}

function diagramPage(kind, item, forTemplate) {
  const s = state.settings;
  if (item && (forTemplate || s.pageFormat === 'vorlage')) return item.tpl.pageMm;
  const sz = PAGE_SIZES[s.pageFormat] || PAGE_SIZES.a4;
  return s[`${kind}Orient`] === 'quer' ? { w: sz.h, h: sz.w } : { w: sz.w, h: sz.h };
}

function computeDiagram(kind, forTemplate = false) {
  const s = state.settings;
  const item = templateFor(kind);
  const page = diagramPage(kind, item, forTemplate);
  const onTpl = !!item && (forTemplate || s.pageFormat === 'vorlage');
  const raw = $(`${kind}-text`).value;
  const o = {
    page,
    margin: s.margin,
    cap: 5 * (s[`${kind}Size`] / 100),
    colorful: !!s[`${kind}Color`],
    messiness: s.messiness / 100,
    slant: s.slant,
    letterSpacing: s.letterSpacing / 100,
    wordSpacing: s.wordSpacing / 100,
    seed: s.seed,
    cursive: s.script === 'cursive',
  };
  let res;
  if (kind === 'timeline') {
    const title = $('timeline-title').value;
    res = layoutTimeline(parseTimeline(raw), state.font, { ...o, title, direction: s.timelineDir });
    res.text = raw + title;
  } else if (kind === 'table') {
    const title = $('table-title').value;
    res = layoutTable(parseTable(raw), state.font, { ...o, title, header: s.tableHeader });
    res.text = raw + title;
  } else {
    res = layoutMindmap(parseMindmap(raw), state.font, o);
    res.text = raw;
  }
  if (!res.pages.length) res.pages = [{ strokes: [] }];
  res.cursive = o.cursive;
  res.page = page;
  res.paper = paperOps(paperFor(kind, item, onTpl), s.paperColor, page, 0, s.margin);
  res.pen = { type: s.penType, color: s.inkColor, width: clampPenWidth(s.penWidth) };
  res.template = onTpl ? item : null;
  return res;
}

function renderDiagram(kind) {
  const sec = section(kind);
  const res = computeDiagram(kind);
  showPages(sec.querySelector('.pages'), res);
  const info = [pagesInfo(res)];
  if (res.notes && res.notes.length) info.push(...res.notes);
  else if (res.shrunk) info.push('Schrift verkleinert, damit alles draufpasst');
  sec.querySelector('.page-info').textContent = info.join(' · ');
  showMissing(sec.querySelector('.missing'), res);
}

// ------------------------------------------------------------------ GoodNotes templates
// Several templates (one per paper). Stored under 'gnTemplate' as { version: 2, items }
// (see templates.js); the old single template { name, buffer } is migrated on load.
const TABS = ['write', ...DIAGRAM_KINDS];
const paperKeyOf = (tab) => (tab === 'write' ? state.settings.paper : state.settings[`${tab}Paper`]);
const usableTemplates = () => state.templates.filter((t) => t.tpl);

/** Template for an export from this tab: own choice, else matching paper kind, else Standard. */
function templateFor(tab) {
  return pickTemplate(usableTemplates(), PAPERS[paperKeyOf(tab)], (state.settings.gnPick || {})[tab]);
}

// With "Papier der Vorlage behalten" the text sits on the template's own ruling
// (detected from its paper PDF) – as long as we write on the template's page.
function paperFor(tab, item, onTemplatePage) {
  const geo = item && item.tpl.paperGeo;
  if (state.settings.keepGnBackground && geo && onTemplatePage) return geo;
  return paperKeyOf(tab);
}

function showPaperSource(paper, item) {
  const el = $('paper-from-tpl');
  if (!el) return;
  el.hidden = typeof paper !== 'object';
  if (!el.hidden) el.textContent = `Papier kommt aus deiner GoodNotes-Vorlage „${item.name}“ (${describeGeo(paper)}), weil „Papier der Vorlage behalten“ an ist.`;
}

async function analyzeItem(item) {
  try {
    item.tpl = await analyzeTemplate(item.buffer);
    item.error = '';
  } catch (err) {
    console.warn('Vorlage konnte nicht gelesen werden', err);
    item.tpl = null;
    item.error = err && err.message ? err.message : String(err);
  }
  return item;
}

async function loadTemplates(stored) {
  const { items, migrated } = normalizeStored(stored);
  await Promise.all(items.map(analyzeItem));
  let changed = migrated;
  for (const it of items) {
    if (it.kind == null) {
      it.kind = it.tpl ? detectKind(it.name, it.tpl) : '';
      changed = true;
    }
    if (migrated) it.name = suggestName(it.name, it.kind);
  }
  state.templates = items;
  // Write the list back quietly: the old single template becomes version 2.
  if (changed) await store.set('gnTemplate', toStored(items), { quiet: true }).catch(() => {});
}

async function saveTemplates() {
  fixDefault(state.templates);
  const value = toStored(state.templates);
  try {
    if (value) await store.set('gnTemplate', value);
    else await store.del('gnTemplate');
  } catch (err) {
    fail(new Error(err?.message && /zu groß/i.test(err.message) ? err.message : 'Die Vorlagen konnten auf diesem Gerät nicht gespeichert werden.'));
  }
}

function sameBytes(a, b) {
  if (!a || !b || a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

async function addTemplates(files) {
  const added = [];
  for (const file of files) {
    try {
      // check the size first: reading a huge file into memory is what we want to avoid
      if (totalBytes(state.templates) + file.size > TEMPLATE_LIMIT_BYTES) {
        toast(`„${file.name}“ passt nicht mehr: Alle Vorlagen zusammen dürfen höchstens 5,5 MB groß sein (Grenze für die Cloud). Lösch eine Vorlage, die du nicht brauchst.`, 'error', 8000);
        continue;
      }
      const buffer = await file.arrayBuffer();
      if (totalBytes(state.templates) + buffer.byteLength > TEMPLATE_LIMIT_BYTES) {
        toast(`„${file.name}“ passt nicht mehr: Alle Vorlagen zusammen dürfen höchstens 5,5 MB groß sein (Grenze für die Cloud). Lösch eine Vorlage, die du nicht brauchst.`, 'error', 8000);
        continue;
      }
      if (state.templates.some((t) => sameBytes(t.buffer, buffer)) || added.some((t) => sameBytes(t.buffer, buffer))) {
        toast('Diese Vorlage ist schon da.');
        continue;
      }
      const tpl = await analyzeTemplate(buffer);
      const kind = detectKind(file.name, tpl);
      const item = {
        id: uuidUpper(),
        name: suggestName(file.name, kind, state.templates.map((t) => t.name)),
        kind,
        isDefault: !state.templates.length,
        buffer,
        tpl,
        error: '',
      };
      state.templates.push(item);
      added.push(item);
    } catch (err) {
      toast(`„${file.name}“: ${err && err.message ? err.message : err}`, 'error', 7000);
    }
  }
  $('gn-template').value = '';
  if (!added.length) return;
  await saveTemplates();
  renderTemplateList();
  const switched = state.settings.pageFormat !== 'vorlage';
  if (switched) update({ pageFormat: 'vorlage' });
  else update({});
  toast(
    (added.length === 1 ? `Vorlage „${added[0].name}“ gespeichert.` : `${added.length} Vorlagen gespeichert.`) +
      (switched ? ' Seitenformat auf „Vorlage“ gestellt.' : ''),
    'ok',
    switched ? 6000 : undefined,
  );
}

function initTemplateList() {
  const list = $('gn-list');
  const itemOf = (el) => state.templates.find((t) => t.id === el.closest('[data-id]')?.dataset.id);
  list.addEventListener('change', (e) => {
    const item = itemOf(e.target);
    if (!item) return;
    if (e.target.classList.contains('gn-name')) {
      const name = e.target.value.trim().slice(0, 40);
      if (!name) {
        e.target.value = item.name;
        return;
      }
      item.name = name;
    } else if (e.target.classList.contains('gn-kind')) {
      item.kind = e.target.value;
    } else return;
    saveTemplates();
    renderTemplateList();
    update({});
  });
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    const item = btn && itemOf(btn);
    if (!item) return;
    if (btn.classList.contains('gn-default')) {
      state.templates.forEach((t) => (t.isDefault = t === item));
    } else if (btn.classList.contains('gn-del')) {
      if (!confirm(`Vorlage „${item.name}“ löschen?`)) return;
      state.templates = state.templates.filter((t) => t !== item);
      const pick = { ...state.settings.gnPick };
      for (const k of TABS) if (pick[k] === item.id) pick[k] = 'auto';
      state.settings.gnPick = pick;
    } else return;
    await saveTemplates();
    renderTemplateList();
    update(state.templates.length ? {} : { pageFormat: 'a4' });
  });
}

function renderTemplateList() {
  const list = $('gn-list');
  const has = usableTemplates().length > 0;
  document.querySelectorAll('#export-gn, [data-export="gn"]').forEach((b) => b.classList.toggle('needs-setup', !has));
  const mm = (v) => Math.round(v);
  const keepBg = state.settings.keepGnBackground;
  const kindOptions = (sel) =>
    Object.entries(TEMPLATE_KINDS)
      .map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v}</option>`)
      .join('');
  list.innerHTML = state.templates
    .map((t) => {
      const tpl = t.tpl;
      const meta = [];
      const warn = [];
      if (!tpl) warn.push(`Die Datei kann nicht gelesen werden: ${escapeHtml(t.error || 'unbekannter Fehler')}`);
      else {
        meta.push(`${mm(tpl.pageMm.w)} × ${mm(tpl.pageMm.h)} mm`);
        meta.push(tpl.paperGeo ? `Papier: ${describeGeo(tpl.paperGeo)}` : 'Papier nicht erkannt');
        meta.push(tpl.sample ? 'Muster-Strich ✓' : 'kein Muster-Strich');
        if (tpl.pageCount > 1) warn.push(`Hat ${tpl.pageCount} Seiten – benutzt wird nur Seite 1. Besser: Vorlage mit genau 1 Seite.`);
        if (!tpl.sample) warn.push('Kein Kugelschreiber-Strich drin. Geht meistens trotzdem – öffnet GoodNotes die Datei nicht, mach einen kleinen Strich und exportiere neu.');
        if (tpl.otherFormats.length) warn.push('Füller-/Pinsel-Striche der Vorlage werden beim Export entfernt.');
        if (!tpl.pdfAtt) warn.push('Kein Papier-PDF gefunden – das Papier der Vorlage bleibt immer drin.');
        else if (keepBg && !tpl.paperGeo) warn.push('Linien der Vorlage nicht erkannt – die Schrift liegt evtl. nicht genau auf den Linien.');
      }
      return `
      <li class="gn-item${t.isDefault ? ' is-default' : ''}" data-id="${escapeHtml(t.id)}">
        <div class="gn-item-head">
          <input type="text" class="gn-name" value="${escapeHtml(t.name)}" maxlength="40" aria-label="Name der Vorlage" enterkeyhint="done">
          <select class="gn-kind" aria-label="Papierart">${kindOptions(t.kind || '')}</select>
        </div>
        <div class="gn-item-meta muted" title="Format-Version ${tpl ? tpl.version : '–'}">${meta.join(' · ')}</div>
        <div class="gn-item-actions">
          <button type="button" class="btn small gn-default"${t.isDefault ? ' disabled' : ''}>${t.isDefault ? '★ Standard' : 'Als Standard'}</button>
          <button type="button" class="btn small ghost danger gn-del">Löschen</button>
        </div>
        ${warn.map((w) => `<p class="warn">${w}</p>`).join('')}
      </li>`;
    })
    .join('');
}

// The select next to each "GoodNotes radierbar" button (only with 2+ templates).
function syncTemplatePicks() {
  const items = usableTemplates();
  document.querySelectorAll('[data-gn-pick]').forEach((sel) => {
    const tab = sel.dataset.gnPick;
    sel.hidden = items.length < 2;
    if (sel.hidden) return;
    const auto = pickTemplate(items, PAPERS[paperKeyOf(tab)], 'auto');
    const choice = state.settings.gnPick[tab];
    const value = items.some((t) => t.id === choice) ? choice : 'auto';
    sel.innerHTML =
      `<option value="auto">Auto: ${escapeHtml(auto.name)}</option>` +
      items.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}${t.isDefault ? ' ★' : ''}</option>`).join('');
    sel.value = value;
  });
}

// ------------------------------------------------------------------ font backup
const MAX_FONT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_VARIANTS_PER_CHAR = 10; // when merging: more than this is clutter, not variety
const sameVariant = (a, b) => JSON.stringify(a.s) === JSON.stringify(b.s);

// New glyph map = base + the variants of `add` that are not in there yet (identical ones
// are skipped, so importing the same file twice changes nothing).
function mergeGlyphs(base, add) {
  const out = {};
  for (const [ch, list] of Object.entries(base || {})) out[ch] = [...list];
  for (const [ch, list] of Object.entries(add || {})) {
    if ([...ch].length !== 1) continue; // glyph keys are single characters
    const target = out[ch] || [];
    for (const v of list) {
      if (target.length >= MAX_VARIANTS_PER_CHAR) break;
      if (!target.some((t) => sameVariant(t, v))) target.push(v);
    }
    if (target.length) out[ch] = target;
  }
  return out;
}

function singleCharGlyphs(g) {
  const out = {};
  for (const [ch, list] of Object.entries(g || {})) if ([...ch].length === 1 && list && list.length) out[ch] = list;
  return out;
}
const countLetters = (f) =>
  Object.keys(singleCharGlyphs(f && f.glyphs)).length + Object.keys(singleCharGlyphs(f && f.cursive && f.cursive.glyphs)).length;

// Dropping a file anywhere on the page must never make the browser open/leave it.
function initPageDrop() {
  document.addEventListener('dragover', (e) => {
    if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    if (!e.dataTransfer || ![...(e.dataTransfer.types || [])].includes('Files')) return;
    const handled = e.defaultPrevented; // the worksheet drop zone already took it
    e.preventDefault();
    if (handled) return;
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    const json = files.find((f) => /\.json$/i.test(f.name));
    const tpls = files.filter((f) => /\.goodnotes$/i.test(f.name));
    if (json) importFont(json).catch(fail);
    else if (tpls.length) addTemplates(tpls).catch(fail);
    else toast('Datei hier nicht unterstützt');
  });
}

async function exportFont() {
  const json = JSON.stringify(state.font);
  await deliverFiles([new File([json], `meine-handschrift-${stamp()}.json`, { type: 'application/json' })]);
}

// Store first, then switch the in-memory font: a failed write must not leave the screen
// showing letters that are not saved.
async function commitFont(next, failMsg) {
  try {
    await store.set('font', next);
  } catch (err) {
    console.warn(err);
    throw userError(failMsg);
  }
  state.font = next;
  state.editor.refresh();
  scheduleRender();
}

async function importFont(file) {
  if (!file) return;
  $('font-import').value = '';
  if (file.size > MAX_FONT_FILE_BYTES) throw userError('Die Datei ist zu groß (über 5 MB) – das ist keine Handschrift-Datei.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (_) {
    throw userError('Das ist keine Handschrift-Datei.');
  }
  const { font: cleaned, kept, dropped, valid } = cleanFont(data);
  if (!valid) throw userError('Das ist keine Handschrift-Datei.');
  // Only keys of exactly one character are letters (the check in fontcheck.js keeps longer
  // keys); replacing and merging must both work on the same set.
  const font = { version: 1, glyphs: singleCharGlyphs(cleaned.glyphs) };
  if (cleaned.cursive) font.cursive = { glyphs: singleCharGlyphs(cleaned.cursive.glyphs) };
  if (!kept || !countLetters(font)) throw userError('Diese Datei enthält keine brauchbaren Buchstaben.');
  // Nothing there yet: nothing to replace, so do not ask.
  const replace = countLetters(state.font) === 0 || confirm('Vorhandene Buchstaben ersetzen? (Abbrechen = zusammenführen)');
  let next = font;
  if (!replace) {
    next = { version: 1, glyphs: mergeGlyphs(state.font.glyphs, font.glyphs) };
    if (state.font.cursive || font.cursive) next.cursive = { glyphs: mergeGlyphs(state.font.cursive && state.font.cursive.glyphs, font.cursive && font.cursive.glyphs) };
  }
  await commitFont(next, 'Die Schrift konnte auf diesem Gerät nicht gespeichert werden (privater Modus?). Es wurde nichts verändert.');
  toast(dropped ? `Schrift geladen – ${dropped} beschädigte Varianten übersprungen.` : 'Schrift geladen.', 'ok');
}

async function resetFont() {
  if (!confirm('Wirklich alle gezeichneten Buchstaben löschen? Das kann man nicht rückgängig machen – sichere sie vorher als Datei.')) return;
  await commitFont({ version: 1, glyphs: {} }, 'Die Schrift konnte auf diesem Gerät nicht gelöscht werden. Es wurde nichts verändert.');
}

// Cloud data replaced the local copy while the store only lives in memory (IndexedDB
// blocked): a page reload would lose it, so re-read it in place (see js/cloud.js).
document.addEventListener('handschrift:data-replaced', async () => {
  if (!state.editor) return;
  try {
    await loadStored();
  } catch (err) {
    console.warn(err);
  }
  syncSettingsUi();
  renderTemplateList();
  state.editor.refresh();
  render();
});

// Login first: init() only runs once someone is signed in (js/auth-gate.js, which also
// starts the cloud sync). Afterwards the event 'handschrift:authed' fires on document.
startAuthGate(init);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Neue Versionen meldet sw.js per postMessage; js/update-banner.js zeigt dann „Neu laden“.
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
    })
    .catch((err) => console.warn('Offline-Modus nicht verfügbar', err));
}

// Font replaced from outside the editor (e.g. GoodNotes Schreibblatt import in sheet-ui.js).
window.addEventListener('font-changed', (e) => {
  if (e.detail && e.detail.font) state.font = e.detail.font;
  if (state.editor) state.editor.refresh();
  scheduleRender();
});
