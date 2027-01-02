import * as store from './store.js';
import { ALL_CHARS, EXTRA_CHARS } from './charset.js';
import { prepareText } from './mathtext.js';
import { detectForm, FORM_NAMES } from './formen.js';
import { LINK_KEY, CHAT_KEY } from './link.js';
import { PAPERS, PAPER_COLORS, PAGE_SIZES, LEGACY_PAPERS, DEFAULT_MARGIN, paperGeometry, paperOps } from './paper.js';
import { layoutText } from './layout.js';
import { layoutNotes } from './notes-layout.js';
import { parseTimeline, parseMindmap, parseTable, layoutTimeline, layoutMindmap, layoutTable } from './diagrams.js';
import { renderPage, drawStrokes } from './render.js';
import { writeNext } from './anim.js';
import { bbox } from './geom.js';
import { buildPdf, pageContent, PT_PER_MM } from './pdf.js';
import { analyzeTemplate, buildGoodnotes, diagnosticFiles } from './goodnotes.js';
import { describeGeo } from './gn-paper.js';
import {
  TEMPLATE_KINDS, TEMPLATE_LIMIT_BYTES, normalizeStored, toStored, totalBytes, detectKind, suggestName, pickTemplate, fixDefault,
} from './templates.js';
import { createEditor, TEST_TEXT } from './editor.js';
import { cleanFont } from './fontcheck.js';
import { countGlyphs } from './schriftformat.js';
import { hashOf } from './mischen.js';
import { sharedDoc } from './geraet.js';
import { syncNow } from './cloud.js';
import { initBoard } from './board-ui.js';
import { initWorksheet, renderWorksheet } from './worksheet-ui.js';
import { t } from './sprache.js';
import { openShareText } from './nachher.js'; // Ergebniskarte, Rückfrage nach dem Export, Freunde einladen, Seiten zählen
import './tour.js'; // first-visit tour, starts on 'handschrift:authed'
import './sheet-ui.js';
import './theme-ui.js';
// Zack, das Maskottchen (schwebender Begleiter). Dynamisch geladen: fällt er aus, läuft die App trotzdem.
import('./zack-companion.js').then((m) => m.initCompanion()).catch((err) => console.warn('Zack konnte nicht starten', err));
import('./zack-friends.js').then((m) => m.initFriends()).catch((err) => console.warn('Karo und Gummi konnten nicht starten', err));
// Große Szenen mit Zack für alle, und Pro (auf der echten Seite noch aus, js/pro-schalter.js).
import { gutscheinMerken, proAn, szenenAn } from './pro-schalter.js';
if (proAn()) gutscheinMerken();
if (proAn() || szenenAn()) document.addEventListener('handschrift:authed', (e) => {
  const los = () => import('./pro-anlaesse.js').then((m) => m.starten(e.detail?.user)).catch((err) => console.warn('Pro konnte nicht starten', err));
  // Nur für die Szenen eilt es nicht: Der Start bleibt schnell, und der Wechsel auf eine neue Version (js/neue-version.js) wartet nicht darauf
  if (proAn()) los();
  else setTimeout(los, 3000);
}, { once: true });
import { debounce, randomSeed, deliverFiles, toast, uuidUpper, setOn } from './util.js';
import { tidy } from './ersatz.js';
import { sampleGlyphs, loadSample, inSample, askGaps, gapChoice, forgetGapChoice, inkOf, canvasBlob, canvasBytes } from './ausgabe.js';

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
  writeMode: 'text', // 'text' = Fließtext, 'notes' = Notizen mit Gliederung (Foto → Handschrift, js/notes-layout.js)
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
const APP_VERSION = 100;
const SAMPLE_TEXT = 'Hallo! Das hier ist meine eigene Handschrift.';

// Nur Buchstaben aus dem Schnelltest: Wer danach zum ersten Mal schreibt, sieht einen Text ohne fehlende Zeichen.
const isSample = (text) => [t(SAMPLE_TEXT), TEST_TEXT].includes(text);
const starterText = () => {
  const glyphs = { ...state.font.glyphs, ...(state.settings.script === 'cursive' ? state.font.cursive?.glyphs : null) };
  const has = (text) => [...text.replace(/\s/g, '')].every((c) => glyphs[c]?.length);
  return !has(t(SAMPLE_TEXT)) && has(TEST_TEXT) ? TEST_TEXT : t(SAMPLE_TEXT);
};

const DIAGRAM_KINDS = ['timeline', 'mindmap', 'table'];
const TABS = ['write', ...DIAGRAM_KINDS]; // alles, was im Menü unter „Schreiben“ liegt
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
  builtin: null, // built-in Standard template (templates/standard.goodnotes), same shape + builtin: true; never saved or synced
  result: null,
};

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ init
// Schrift, Einstellungen und Vorlagen liegen in `state` und auf dem Gerät. Gespeichert wird nie blind, sondern gemischt mit dem,
// was ein anderer Tab oder die Cloud inzwischen abgelegt hat (js/geraet.js). Neues von dort kommt über write() ohne Neuladen an.
const docs = {
  font: sharedDoc('font', {
    read: () => state.font,
    write: (font) => {
      state.font = cleanFont(font).font;
      state.editor?.refresh();
      render();
    },
  }),
  settings: sharedDoc('settings', {
    read: () => state.settings,
    write: (settings) => {
      Object.assign(state.settings, readSettings(settings)); // dasselbe Objekt: Die Oberfläche hält es fest
      syncSettingsUi();
      render();
    },
  }),
  gnTemplate: sharedDoc('gnTemplate', {
    read: () => toStored(state.templates),
    prepare: analyzeAll,
    write: (value) => {
      state.templates = readTemplates(value).items;
      renderTemplateList();
      syncTemplatePicks();
      render();
    },
  }),
};

function readSettings(stored) {
  const s = { ...DEFAULTS, ...(stored || {}) };
  s.paper = LEGACY_PAPERS[s.paper] || s.paper;
  // Settings saved before the GoodNotes thickness presets: the old default 0.45 mm looked too fat.
  if (stored?.penWidthV !== 2) {
    if (!stored || stored.penWidth === 0.45) s.penWidth = DEFAULTS.penWidth;
    s.penWidthV = 2;
  }
  s.penWidth = clampPenWidth(s.penWidth);
  if (!PAPERS[s.paper]) s.paper = DEFAULTS.paper;
  for (const k of DIAGRAM_KINDS) if (!PAPERS[s[`${k}Paper`]]) s[`${k}Paper`] = DEFAULTS[`${k}Paper`];
  if (!Object.prototype.hasOwnProperty.call(PAGE_SIZES, s.pageFormat) && s.pageFormat !== 'vorlage') s.pageFormat = DEFAULTS.pageFormat;
  s.gnPick = { ...DEFAULTS.gnPick, ...(s.gnPick || {}) };
  return s;
}

// Read font, settings and templates from the local store into `state`.
async function loadStored() {
  const { font, settings, gnTemplate } = await store.getAll(['font', 'settings', 'gnTemplate']).catch((err) => {
    throw Object.assign(new Error('Speicher nicht lesbar', { cause: err }), { speicher: true });
  });
  const checked = cleanFont(font);
  if (checked.valid) state.font = checked.font;
  if (checked.dropped) console.warn(`Schrift: ${checked.dropped} beschädigte Varianten übersprungen`);
  docs.font.loaded(font);
  state.settings = readSettings(settings);
  docs.settings.loaded({ ...DEFAULTS, ...(settings || {}) }); // was hier nur ergänzt wurde, ist keine Änderung des Nutzers
  docs.gnTemplate.loaded(gnTemplate);
  await Promise.all([loadTemplates(gnTemplate), loadBuiltinTemplate()]);
}

/** Einmal nach dem Anmelden, aufgerufen von js/auth-gate.js. */
export async function init() {
  try {
    await loadStored();
  } catch (err) {
    if (err?.speicher) throw err; // js/auth-gate.js zeigt „Neu laden“
    console.warn('Vorlagen nicht geladen', err);
  }

  $('app-version').textContent = `Version ${APP_VERSION}`;
  buildSettingsUi();
  const linked = takeIncoming();
  DIAGRAM_KINDS.forEach(initDiagramTab);

  const editor = createEditor({
    getFont: editorFont,
    saveFont: () =>
      docs.font.save().catch((err) => {
        console.warn('Speichern fehlgeschlagen', err);
        toast('Konnte nicht auf dem Gerät speichern (privater Modus?). Die Variante gilt bis zum Neuladen.', 'error', 6000);
      }),
    onChange: () => scheduleRender(),
    onTestDone: () => import('./schnelltest.js').then((m) => m.showTestResult({ font: editorFont(), cursive: fontMode === 'cursive', onWrite: startWriting })).catch(fail),
    onMilestone: showDone,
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
    b.addEventListener('click', (e) => {
      if (b.tagName === 'A') e.preventDefault(); // Link im Fuß
      // „Schreiben“ im Menü führt zurück zu der Form, in der man zuletzt war (nochmal tippen: zum Text)
      const toLast = b.closest('.tabs') && b.dataset.tab === 'write' && !TABS.includes(currentTab);
      showTab(toLast ? lastForm : b.dataset.tab);
      if (b.dataset.tab === 'gn') scrollTo(0, 0);
    }),
  );
  document.querySelector('[data-gn-open]').onclick = () => document.querySelector('[data-tab="gn"]').click();
  document.querySelector('[data-gn-back]').onclick = () => showTab(lastForm);
  const hasFont = countGlyphs(state.font) > 0;
  if (DIAGRAM_KINDS.includes(linked?.form)) lastForm = linked.form; // ohne Schrift geht es erst zu „Meine Schrift“, „Schreiben“ führt dann hierher
  showTab(!hasFont ? 'font' : lastForm);
  if (linked) showIncoming(linked);
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-chat]')) return;
    e.preventDefault();
    document.getElementById('account-dialog')?.close();
    openChat();
  });
  // Handy: Einstellungen stehen eingeklappt unter der Vorschau (css/app.css, .ctl-set)
  document.querySelectorAll('.set-toggle').forEach((b) => {
    b.onclick = () => {
      const open = b.parentElement.classList.toggle('open');
      b.setAttribute('aria-expanded', String(open));
      const parts = b.parentElement.querySelectorAll('details');
      if (open && parts.length === 1) parts[0].open = true; // nur ein Abschnitt: nicht zweimal aufklappen
    };
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-share-text]')) return;
    const kind = DIAGRAM_KINDS.includes(currentTab) ? currentTab : null;
    const title = kind && $(`${kind}-title`)?.value.trim();
    openShareText(kind
      ? { text: `${title ? `# ${title}\n` : ''}${$(`${kind}-text`).value}`, form: kind }
      : { text: $('text').value, form: state.settings.writeMode === 'notes' ? 'notes' : 'text' }).catch(fail);
  });
  if (sessionStorage.getItem(CHAT_KEY)) {
    sessionStorage.removeItem(CHAT_KEY);
    openChat();
  }
  setTimeout(updateChat, 8000);

  $('text').addEventListener('input', (e) => {
    localStorage.setItem('handschrift.text', $('text').value);
    if (e.inputType !== 'insertFromPaste') hideSuggest(); // tippt weiter: Vorschlag ist erledigt
    scheduleRender();
  });
  $('text').addEventListener('paste', () => setTimeout(() => suggestForm(), 0));
  $('paste').onclick = async () => {
    try {
      $('text').value = await navigator.clipboard.readText();
      $('text').dispatchEvent(new Event('input'));
      suggestForm();
    } catch (_) {
      toast('Einfügen nicht erlaubt – halte ins Textfeld gedrückt und wähle „Einsetzen“.');
    }
  };
  initDocImport();
  // Foto → Handschrift: Assistent (Foto, Ausschnitt, Erkennen, Prüfen) → Text im Modus „Notizen“
  const board = initBoard({
    toast,
    hasText: () => {
      const cur = $('text').value.trim();
      return !!cur && !isSample(cur);
    },
    onDone: (markup, { append, unsure }) => {
      const ta = $('text');
      writeNext();
      ta.value = append ? `${ta.value.replace(/\s+$/, '')}\n\n${markup}` : markup;
      localStorage.setItem('handschrift.text', ta.value);
      update({ writeMode: 'notes' });
      showTab('write');
      const pages = state.result ? state.result.pages.length : 0;
      toast(
        `Fertig – ${pages} Seite${pages === 1 ? '' : 'n'} in deiner Handschrift.` + (unsure ? ` ${unsure} unsichere Stelle${unsure === 1 ? ' ist' : 'n sind'} in der Handschrift mit (?) bzw. [?] markiert.` : ''),
        'ok',
        7000,
      );
    },
  });
  $('photo-btn').onclick = () => board.open();
  document.querySelectorAll('#set-writemode button').forEach(
    (b) =>
      (b.onclick = () => {
        hideSuggest();
        Object.assign(state.settings, { writeMode: b.dataset.v });
        showTab('write');
        update({});
      }),
  );
  $('clear-text').onclick = () => {
    $('text').value = '';
    $('text').dispatchEvent(new Event('input'));
  };
  $('reroll').onclick = () => {
    state.settings.seed = randomSeed();
    saveSettings();
    render();
  };
  $('export-png').onclick = () => exportPng(compute, 'Handschrift').catch(fail);
  $('export-pdf').onclick = () => exportPdf(compute, 'Handschrift').catch(fail);
  $('export-cut').onclick = () => exportCutout(compute, 'Handschrift').catch(fail);
  $('export-gn').onclick = () => exportGoodnotes(writeForTemplate, 'Handschrift').catch(fail);
  $('gn-template').addEventListener('change', (e) => addTemplates([...e.target.files]).catch(fail));
  initTemplateList();
  initWorksheet({
    state, update, render, scheduleRender, saveSettings, clampPenWidth, fail, showMissing, showTab, $,
    usableTemplates, pickTemplate, PAPERS, settleGaps,
  });
  $('gn-diag').onclick = () => exportDiagnostics().catch(fail);
  $('font-export').onclick = exportFont;
  $('font-import').addEventListener('change', (e) => importFont(e.target.files[0]).catch(fail));
  $('font-reset').onclick = resetFont;

  const onResize = debounce(render, 150);
  new ResizeObserver(onResize).observe($('pages'));
  DIAGRAM_KINDS.forEach((k) => new ResizeObserver(onResize).observe(section(k).querySelector('.pages')));
  renderTemplateList();
  render();
  store.requestPersistence();
  takeStored(); // Kam während des Starts etwas aus der Cloud oder einem anderen Tab an?
}

function setFontMode(m) {
  state.editor.leave(); // Angefangenes gehört noch zur bisherigen Schrift
  fontMode = m === 'cursive' ? 'cursive' : 'print';
  document.body.dataset.fontMode = fontMode; // read by the Schreibblatt import (sheet-ui.js)
  document.querySelectorAll('#font-mode button').forEach((b) => setOn(b, b.dataset.v === fontMode));
  $('font-mode-hint').hidden = fontMode !== 'cursive';
  state.editor.setMode(fontMode);
}

function fail(err) {
  console.error(err);
  toast(err && err.message ? err.message : String(err), 'error', 6000);
}

// Unter „Schreiben“ liegen fünf Formen: Text und Notizen (tab-write), Tabelle, Mindmap, Zeitstrahl.
let currentTab = '';
let lastForm = 'write';

// Schrift und Einstellungen für „Mit ChatGPT verbinden“ aktuell halten (tut nur etwas, wenn es eine Verbindung gibt)
const updateChat = () => ((chatDirty = false), import('./chat-verbinden.js').then((m) => m.syncChat(state.font, state.settings)).catch(() => {}));
const openChat = () => import('./chat-verbinden.js').then((m) => m.openChatDialog(state.font, state.settings)).catch(fail);

function showTab(name) {
  if (currentTab === 'font' && name !== 'font') {
    state.editor.leave();
    updateChat();
  }
  currentTab = name;
  const writing = TABS.includes(name);
  if (writing) lastForm = name;
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const on = b.dataset.tab === name || (writing && b.dataset.tab === 'write' && !!b.closest('.tabs'));
    b.classList.toggle('active', on);
    if (b.closest('.tabs')) on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  $('forms').hidden = !writing;
  $('forms').dataset.form = name;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  syncForms();
  if (name === 'font') state.editor.show();
  if (writing || name === 'worksheet') render();
}

function syncForms() {
  const form = lastForm === 'write' ? (state.settings.writeMode === 'notes' ? 'notes' : 'text') : lastForm;
  document.querySelectorAll('#forms button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.v || b.dataset.tab) === form)));
}

// ------------------------------------------------------------------ Text aus einem Link (#text=…&form=…)
// Gesichert wird er schon vor der Anmeldung (js/link.js). Der gespeicherte Text des Nutzers wird erst in takeIncoming()
// ersetzt und lässt sich dort zurückholen.
const readJson = (storage, key) => {
  try {
    return JSON.parse(storage.getItem(key));
  } catch (_) {
    return null;
  }
};

/**
 * Nach dem Anmelden: Text aus dem Link übernehmen. Gibt { form, undo } zurück (oder null); show() zeigt danach die Hinweise.
 * Lädt der erste Abgleich mit der Cloud die Seite gleich neu, gelten Form und „Alten Text zurückholen“ noch einmal.
 */
function takeIncoming() {
  const AGAIN = 'handschrift.linkAgain';
  const link = readJson(localStorage, LINK_KEY);
  localStorage.removeItem(LINK_KEY);
  let r = null;
  if (link && typeof link.text === 'string') {
    const diagram = DIAGRAM_KINDS.includes(link.form);
    const keys = diagram ? [textKey(link.form), textKey(`${link.form}.title`)] : ['handschrift.text'];
    const old = keys.map((k) => [k, localStorage.getItem(k)]);
    const known = [link.text, t(SAMPLE_TEXT), TEST_TEXT, diagram && t(EXAMPLES[link.form])];
    r = { form: link.form, undo: old[0][1]?.trim() && !known.includes(old[0][1]) ? old : null };
    localStorage.setItem(keys[0], link.text);
    if (diagram && link.form !== 'mindmap') localStorage.setItem(keys[1], '');
    sessionStorage.setItem(AGAIN, JSON.stringify({ ...r, at: Date.now() }));
  } else {
    const again = readJson(sessionStorage, AGAIN);
    sessionStorage.removeItem(AGAIN);
    if (again && Date.now() - again.at < 20000) r = again;
  }
  $('text').value = localStorage.getItem('handschrift.text') ?? starterText();
  // Nicht speichern: Das würde als Änderung an den Einstellungen gelten und sich mit dem ersten Cloud-Abgleich beißen
  if (r && (r.form === 'text' || r.form === 'notes')) {
    state.settings.writeMode = r.form;
    syncSettingsUi();
  }
  return r;
}

function showIncoming({ form, undo }) {
  const kind = DIAGRAM_KINDS.includes(form) ? form : null;
  if (!kind && !form) suggestForm(undo && (() => restoreTexts(undo)));
  else if (undo) offerUndo(kind, undo);
}

/** Leiste „Alten Text zurückholen“, wenn ein Link oder Vorschlag einen gespeicherten Text ersetzt hat. */
function offerUndo(kind, old) {
  showSuggest('Hier stand vorher ein anderer Text.', [
    ['Alles klar', () => {}, true],
    ['Alten Text zurückholen', () => restoreTexts(old)],
  ], kind);
}

function restoreTexts(old) {
  for (const [key, value] of old) {
    const el = $(key === 'handschrift.text' ? 'text' : key.replace('handschrift.', '').replace('.title', '-title').replace(/^(\w+)$/, '$1-text'));
    if (!el || value == null) continue;
    el.value = value;
    localStorage.setItem(key, value);
  }
  scheduleRender();
}

// ------------------------------------------------------------------ Vorschlag unter dem Textfeld
// „Das sieht nach einer Tabelle aus.“ [Als Tabelle schreiben] [Als Text lassen]
const SUGGEST = {
  table: 'Das sieht nach einer Tabelle aus.',
  timeline: 'Das sieht nach einem Zeitstrahl aus.',
  mindmap: 'Das sieht nach Stichpunkten mit Unterpunkten aus.',
  notes: 'Dein Text hat Überschriften, Stichpunkte oder Formeln.',
};

function hideSuggest() {
  $('suggest').hidden = true;
}

function showSuggest(text, actions, kind = null) {
  let box = $('suggest');
  if (kind) {
    const ta = $(`${kind}-text`);
    box = ta.parentElement.querySelector('.suggest') || document.createElement('div');
    box.className = 'suggest';
    box.setAttribute('role', 'status');
    ta.after(box);
  }
  box.innerHTML = `<p>${escapeHtml(text)}</p><div class="row wrap"></div>`;
  for (const [label, fn, primary] of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn small${primary ? ' primary' : ' ghost'}`;
    b.textContent = label;
    b.onclick = () => {
      box.hidden = true;
      fn();
    };
    box.lastElementChild.append(b);
  }
  box.hidden = false;
}

function useForm(form) {
  if (!DIAGRAM_KINDS.includes(form)) {
    showTab('write');
    return update({ writeMode: form });
  }
  let body = $('text').value;
  const old = [textKey(form), textKey(`${form}.title`)].map((k) => [k, localStorage.getItem(k)]);
  // Eine einzelne Zeile vor der Tabelle ist ihre Überschrift
  if (form === 'table') {
    const lines = body.split('\n');
    const i = lines.findIndex((l) => l.trim());
    if (i >= 0 && !/[|\t]/.test(lines[i])) {
      $('table-title').value = lines[i].replace(/^#+\s*|\*\*/g, '').trim();
      body = lines.slice(i + 1).join('\n');
    } else $('table-title').value = '';
  }
  if (form === 'timeline') $('timeline-title').value = '';
  $(`${form}-text`).value = body.trim();
  $(`${form}-text`).dispatchEvent(new Event('input'));
  showTab(form);
  if (old[0][1]?.trim() && ![body.trim(), t(EXAMPLES[form])].includes(old[0][1])) offerUndo(form, old);
}

function suggestForm(undo = null) {
  const form = detectForm($('text').value);
  const mode = state.settings.writeMode === 'notes' ? 'notes' : 'text';
  if (!form || form === mode) return undo ? showSuggest('Hier stand vorher ein anderer Text.', [['Alles klar', () => {}, true], ['Alten Text zurückholen', undo]]) : hideSuggest();
  const actions = [[`Als ${FORM_NAMES[form]} schreiben`, () => useForm(form), true]];
  if (form === 'mindmap' && mode !== 'notes') actions.push(['Als Notizen', () => useForm('notes')]);
  actions.push([mode === 'notes' ? 'So lassen' : 'Als Text lassen', () => {}]);
  if (undo) actions.push(['Alten Text zurückholen', undo]);
  showSuggest(SUGGEST[form], actions);
}

// ------------------------------------------------------------------ Word- und PDF-Dateien (js/doc-import.js)
function initDocImport() {
  const input = $('doc-file');
  input.onchange = () => {
    const f = input.files[0];
    input.value = '';
    if (f) importDoc(f).catch(fail);
  };
  const area = $('tab-write');
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  area.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    area.classList.add('dropping');
  });
  area.addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
  area.addEventListener('dragleave', (e) => {
    if (hasFiles(e) && --depth <= 0) {
      depth = 0;
      area.classList.remove('dropping');
    }
  });
  area.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    area.classList.remove('dropping');
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (f.type.startsWith('image/')) return toast('Für Fotos nimm den Knopf „Foto“: dort wählst du den Ausschnitt und prüfst den Text.');
    importDoc(f).catch(fail);
  });
}

async function importDoc(file) {
  toast(`„${file.name}“ wird gelesen …`, 'info', 20000);
  const { readDocument } = await import('./doc-import.js');
  const doc = await readDocument(file, {
    onProgress: ({ status }) => status && toast(status, 'info', 20000),
  });
  if (!doc.markup.trim()) throw new Error(doc.warnings[0] || 'In der Datei steht kein Text, den ich lesen kann.');
  const before = { text: $('text').value, mode: state.settings.writeMode };
  const put = (text, writeMode) => {
    $('text').value = text;
    localStorage.setItem('handschrift.text', text);
    showTab('write');
    update({ writeMode });
  };
  put(doc.markup, doc.structured ? 'notes' : 'text');
  const pages = state.result ? state.result.pages.length : 0;
  toast(`Fertig: ${pages} Seite${pages === 1 ? '' : 'n'} in deiner Handschrift.`, 'ok');
  const undo = before.text.trim() && !isSample(before.text.trim());
  if (doc.warnings.length || undo) {
    showSuggest([`„${doc.name || file.name}“ ist geladen.`, ...doc.warnings].join(' '), [
      ['Alles klar', () => {}, true],
      ...(undo ? [['Alten Text zurückholen', () => put(before.text, before.mode)]] : []),
    ]);
  } else hideSuggest();
}

// ------------------------------------------------------------------ settings UI
const percent = (v) => `${v} %`;
const RANGES = [
  ['set-width', 'penWidth', fmtMm],
  ['set-size', 'size', percent],
  ['set-mess', 'messiness', percent],
  ['set-slant', 'slant', (v) => `${v}°`],
  ['set-letter', 'letterSpacing', percent],
  ['set-word', 'wordSpacing', percent],
  ['set-line', 'lineSpacing', (v) => (v ? `${String(v).replace('.', ',')} mm` : 'Auto')],
  ['set-margin', 'margin', (v) => `${v} mm`],
];
// Regler der anderen Reiter: Sie melden Änderungen selbst, hier wird nur angezeigt, was aus der Cloud oder einem anderen Tab kommt
const OTHER_RANGES = [...DIAGRAM_KINDS.map((k) => [`${k}-size`, `${k}Size`, percent]), ['ws-size', 'wsSize', percent]];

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
    .map(([k, v]) => `<button type="button" data-v="${k}" title="${v.name}" aria-label="${v.name}" style="--c:${v.bg}"></button>`)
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
    INK_SWATCHES.map(([c, n]) => `<button type="button" data-v="${c}" title="${n}" aria-label="${n}" style="--c:${c}"></button>`).join('') +
    `<label class="swatch-custom" title="Eigene Farbe"><input type="color" id="set-ink-custom" aria-label="Eigene Farbe"></label>`;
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
    if (b) update({ orientation: b.dataset.v });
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

  for (const [id, key, fmt] of RANGES) {
    const el = $(id);
    const out = el.parentElement.querySelector('output');
    el.addEventListener('input', () => {
      out.textContent = fmt(Number(el.value));
      update({ [key]: Number(el.value) }, true);
    });
  }
  $('set-strip').onchange = (e) => update({ stripMd: e.target.checked });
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
  document.querySelectorAll('#set-paper-color button').forEach((b) => setOn(b, b.dataset.v === s.paperColor));
  document.querySelectorAll('#set-ink button').forEach((b) => setOn(b, b.dataset.v === s.inkColor));
  document.querySelectorAll('#set-pen button').forEach((b) => setOn(b, b.dataset.v === s.penType));
  document.querySelectorAll('#set-width-presets button').forEach((b) => setOn(b, Math.abs(Number(b.dataset.v) - s.penWidth) < 0.001));
  const fmt = $('set-format');
  const hasTpl = usableTemplates().length > 0;
  fmt.querySelector('option[value="vorlage"]').disabled = !hasTpl;
  if (!hasTpl && s.pageFormat === 'vorlage') s.pageFormat = DEFAULTS.pageFormat;
  fmt.value = s.pageFormat;
  document.querySelectorAll('#set-orient button').forEach((b) => {
    setOn(b, b.dataset.v === s.orientation);
    b.disabled = s.pageFormat === 'vorlage';
  });
  document.querySelectorAll('[data-script] button').forEach((b) => setOn(b, b.dataset.v === s.script));
  const notes = s.writeMode === 'notes';
  document.querySelectorAll('#set-writemode button').forEach((b) => setOn(b, b.dataset.v === (notes ? 'notes' : 'text')));
  $('set-strip').closest('label').style.display = notes ? 'none' : ''; // .check setzt display, hidden allein reicht nicht
  $('notes-help').hidden = !notes;
  syncForms();
  for (const k of DIAGRAM_KINDS) {
    document.querySelectorAll(`#${k}-orient button`).forEach((b) => {
      setOn(b, b.dataset.v === s[`${k}Orient`]);
      b.disabled = s.pageFormat === 'vorlage';
    });
    $(`${k}-paper`).value = s[`${k}Paper`];
    $(`${k}-color`).checked = !!s[`${k}Color`];
  }
  $('table-header').checked = !!s.tableHeader;
  $('set-strip').checked = !!s.stripMd;
  $('set-keep-bg').checked = !!s.keepGnBackground;
  for (const [id, key, fmt] of [...RANGES, ...OTHER_RANGES]) {
    const el = $(id);
    el.value = s[key];
    el.parentElement.querySelector('output').textContent = fmt(Number(el.value));
  }
  document.querySelectorAll('#timeline-dir button').forEach((b) => setOn(b, b.dataset.v === s.timelineDir));
  syncTemplatePicks();
}

let settingsOpen = false; // geändert, aber noch nicht abgelegt
const storeSettings = () => {
  if (!settingsOpen) return undefined;
  settingsOpen = false;
  return docs.settings.save().catch((err) => console.warn('Einstellungen nicht gespeichert', err));
};
const settingsLater = debounce(storeSettings, 300);
const saveSettings = () => ((settingsOpen = true), settingsLater());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && storeSettings());
// Vor dem Abmelden oder Neuladen: Angefangenes sofort ablegen (js/cloud.js, js/neue-version.js)
document.addEventListener('handschrift:sichern', (e) => {
  if (!state.editor) return;
  state.editor.leave();
  storeSettings();
  e.detail.wait(Promise.all(Object.values(docs).map((d) => d.idle())));
});
let chatDirty = false;
const chatLater = debounce(() => chatDirty && updateChat(), 8000);
const chatSoon = () => ((chatDirty = true), chatLater());
// Wer gleich zu ChatGPT wechselt, soll dort schon die neuen Einstellungen und Buchstaben haben
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && state.editor && (chatDirty || currentTab === 'font') && updateChat());

function update(patch, fast = false) {
  Object.assign(state.settings, patch);
  syncSettingsUi();
  saveSettings();
  chatSoon();
  if (fast) scheduleRender();
  else render();
}

// ------------------------------------------------------------------ layout + preview
function pageSize(item) {
  if (state.settings.pageFormat === 'vorlage' && item) return item.tpl.pageMm;
  const sz = PAGE_SIZES[state.settings.pageFormat] || PAGE_SIZES.a4;
  return state.settings.orientation === 'quer' ? { w: sz.h, h: sz.w } : { w: sz.w, h: sz.h };
}

function compute() {
  const s = state.settings;
  const item = templateFor('write');
  const page = pageSize(item);
  const onTpl = !!item && s.pageFormat === 'vorlage';
  const paper = paperFor('write', item, onTpl);
  showPaperSource(paper, item);
  const geo = paperGeometry(paper, page, s.lineSpacing || 0, s.margin);
  const notes = s.writeMode === 'notes';
  // Notizen: Gliederung (Überschriften, Stichpunkte, Formeln …) bleibt, Zeichen werden einzeln normalisiert.
  // Fließtext: Brüche, Wurzeln und Hochzahlen aus LaTeX/ChatGPT werden zu Bausteinen (js/mathtext.js)
  const clean = tidy($('text').value); // Emojis und unsichtbare Zeichen weg, der Hinweis steht über der Vorschau
  const prep = notes ? { text: clean.text.replace(/\r\n?/g, '\n').trim() } : prepareText(clean.text, { stripMd: s.stripMd });
  const text = prep.text;
  const capHeight = geo.spacing * 0.62 * (s.size / 100);
  const opts = {
    page,
    geo,
    capHeight,
    messiness: s.messiness / 100,
    slant: s.slant,
    letterSpacing: s.letterSpacing / 100,
    wordSpacing: s.wordSpacing / 100,
    seed: s.seed,
    cursive: s.script === 'cursive',
    fallback: sampleGlyphs(), // fehlende Zeichen blass aus der Beispielschrift (js/ausgabe.js)
  };
  const res = notes ? layoutNotes(text, state.font, opts) : layoutText(text, state.font, { ...opts, styles: prep.styles, atoms: prep.atoms, symbols: true });
  res.cursive = s.script === 'cursive';
  res.page = page;
  res.paper = paperOps(paper, s.paperColor, page, s.lineSpacing || 0, s.margin);
  res.pen = { type: s.penType, color: s.inkColor, width: clampPenWidth(s.penWidth) };
  res.text = text;
  res.raw = $('text').value;
  res.left = clean;
  res.template = onTpl ? item : null;
  return res;
}

const scheduleRender = debounce(() => render(), 90);

function render() {
  try {
    if ($('tab-write').classList.contains('active')) return renderWrite();
    if ($('tab-worksheet').classList.contains('active')) return renderWorksheet();
    for (const k of DIAGRAM_KINDS) if (section(k).classList.contains('active')) return renderDiagram(k);
  } catch (err) {
    console.error('Vorschau fehlgeschlagen', err);
    toast('Die Vorschau konnte nicht gezeichnet werden. Prüf deine Buchstaben unter „Meine Schrift“.', 'error', 6000);
  }
}

function renderWrite() {
  const res = compute();
  state.result = res;
  showPages($('pages'), res);
  $('page-info').textContent = `${res.pages.length} Seite${res.pages.length === 1 ? '' : 'n'}`;
  showMissing($('missing'), res);
  showResume();
}

/** „Ersten Text schreiben“ nach dem Schnelltest: eigener Text bleibt, der Beispielsatz wird passend zu den fertigen Zeichen. */
function startWriting() {
  if (!$('text').value.trim() || isSample($('text').value.trim())) $('text').value = starterText();
  showTab('write');
  scheduleRender();
}

/** Etappe geschafft (js/editor.js): einmal je Gerät und Schrift ein Dialog mit Schriftprobe und den nächsten Schritten. */
const DONE_KEY = 'handschrift.fertig';
function showDone(step) {
  const id = `${fontMode}:${step}`;
  const seen = readJson(localStorage, DONE_KEY) || [];
  if (seen.includes(id)) return false;
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...seen, id])); } catch (_) { /* privater Modus */ }
  const onText = () => {
    startWriting();
    $('text').focus();
    $('text').select();
  };
  const dialog = () => import('./schnelltest.js').then((m) => m.showFontDone({
    step, font: editorFont(), print: state.font.glyphs, cursive: fontMode === 'cursive',
    onText,
    onSheet: () => {
      showTab('worksheet');
      $('ws-load').click();
    },
    onGoodnotes: () => {
      startWriting();
      $('export-gn').click();
    },
  }));
  // Großes Finale: „Ersten Text schreiben“ geht direkt zum Text, ohne Zack oder mit „Schrift ansehen“ kommt der Dialog
  const finale = step === 'alle' && szenenAn() ? import('./pro-anlaesse.js').then((m) => m.alleZeichen()).catch(() => null) : null;
  (finale ? finale.then((w) => (w === 'schreiben' ? onText() : dialog())) : dialog()).catch(fail);
  return true;
}

// „Weiterzeichnen“: Schrift angefangen, aber nicht fertig – ein Tipp führt genau dorthin, wo man aufgehört hat.
let resumeOff = false;
function showResume() {
  const box = $('resume');
  const open = ALL_CHARS.filter((c) => !(state.font.glyphs[c] || []).length);
  const drawn = ALL_CHARS.length - open.length;
  box.hidden = resumeOff || !drawn || !open.length || !$('missing').hidden;
  if (box.hidden) return;
  const pct = Math.round((drawn / ALL_CHARS.length) * 100);
  box.innerHTML = `<span class="resume-bar" style="--p:${pct}%" aria-hidden="true"></span><span>Deine Schrift ist zu ${pct} % fertig. Es fehlen noch ${open.length} Zeichen.</span><button type="button" class="btn small" data-resume>Weiterzeichnen</button><button type="button" class="resume-x" data-later aria-label="Ausblenden">×</button>`;
  box.querySelector('[data-resume]').onclick = () => {
    showTab('font');
    setFontMode('print');
  };
  box.querySelector('[data-later]').onclick = () => {
    resumeOff = true;
    box.hidden = true;
  };
}

// Vorschau: Jede Seite hat ihren Platz, gezeichnet sind aber nur die Seiten in der Nähe des Bildschirms. 30 Seiten auf
// einmal wären auf dem iPad über 300 MB. Die erste Seite ist immer da (Zack schreibt darauf, js/zack-writes.js).
const views = new WeakMap(); // .pages → { res, px, near: Set der Leinwände in der Nähe, io }
function viewOf(wrap) {
  let v = views.get(wrap);
  if (v) return v;
  v = { res: null, px: 1, near: new Set(), io: null };
  if ('IntersectionObserver' in window) {
    v.io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) v.near.add(e.target);
        else v.near.delete(e.target);
        paintPage(v, e.target);
      }
    }, { rootMargin: '900px 0px' });
  }
  views.set(wrap, v);
  return v;
}
function paintPage(v, c) {
  const i = Number(c.dataset.i);
  const page = v.res?.pages[i];
  if (!page || !c.isConnected) return;
  if (i === 0 || !v.io || v.near.has(c)) {
    if (c.painted !== v.res) renderPage(c, page, v.res.paper, v.res.pen, v.res.page, v.px);
    c.painted = v.res;
  } else if (c.painted) {
    c.width = c.height = 0; // Speicher frei, der Platz bleibt (aspect-ratio)
    c.painted = null;
  }
}
function showPages(wrap, res) {
  const width = Math.max(240, wrap.clientWidth - 2);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const v = viewOf(wrap);
  v.res = res;
  v.px = (width * dpr) / res.page.w;
  const canvases = [...wrap.querySelectorAll('canvas')];
  const start = (res.raw ?? res.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  res.pages.forEach((p, i) => {
    let c = canvases[i];
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'page';
      c.width = c.height = 0; // leer, bis die Seite in die Nähe kommt
      c.setAttribute('role', 'img');
      c.dataset.i = i;
      wrap.append(c);
      v.io?.observe(c);
    }
    c.setAttribute('aria-label', `Seite ${i + 1} von ${res.pages.length}${start && !i ? `: ${start}` : ''}`);
    c.style.width = `${width}px`;
    c.style.aspectRatio = `${res.page.w} / ${res.page.h}`;
    paintPage(v, c);
  });
  canvases.slice(res.pages.length).forEach((c) => {
    v.io?.unobserve(c);
    v.near.delete(c);
    c.width = c.height = 0;
    c.remove();
  });
  // Zack (js/zack-companion.js) kann die erste Seite nach dem Einfügen eines Textes Strich für Strich neu schreiben
  document.dispatchEvent(new CustomEvent('handschrift:preview', { detail: { res, canvas: wrap.querySelector('canvas'), wrap } }));
}

const isLetter = (c) => /^\p{L}+$/u.test(c) && !EXTRA_CHARS.includes(c);

const inOrder = (chars) => [...chars].sort((a, b) => (ALL_CHARS.indexOf(a) + 1 || 999) - (ALL_CHARS.indexOf(b) + 1 || 999));
const canDraw = (c) => ALL_CHARS.includes(c) || EXTRA_CHARS.includes(c);

/**
 * Was fehlt, sortiert nach dem, was man tun kann: draw = selbst zeichnen, unknown = kennt die App nicht (Lücke),
 * subst = Formelzeichen in Ersatzform, sampled = in der Vorschau blass aus der Beispielschrift.
 */
function gapsOf(res) {
  const own = (c) => !!(state.font.glyphs[c] || []).length;
  const lost = [...res.missing].filter((c) => c.trim());
  const subst = [...(res.substituted || [])];
  // Punkt, Minus oder Plus sind keine Formelzeichen: Sie fehlen einfach noch in der Schrift
  const draw = inOrder(new Set([...lost, ...subst].filter((c) => (lost.includes(c) ? canDraw(c) : ALL_CHARS.includes(c)))));
  const rest = lost.filter((c) => !own(c));
  return {
    draw,
    subst: subst.filter((c) => !ALL_CHARS.includes(c)),
    sampled: inOrder(rest.filter((c) => (sampleGlyphs() ? inSample(c) : canDraw(c)))),
    unknown: rest.filter((c) => (sampleGlyphs() ? !inSample(c) : !canDraw(c))),
  };
}

/** Fehlende Zeichen der Reihe nach zeichnen, danach zurück zum Text. */
function drawMissing(chars) {
  const back = currentTab;
  const mode = state.settings.script === 'cursive' ? 'cursive' : 'print';
  const done = () => {
    showTab(back);
    // Erst nachsehen, dann melden: Es kann trotzdem noch etwas fehlen (übersprungen oder nicht zu zeichnen)
    const box = back === 'write' ? $('missing') : back === 'worksheet' ? $('ws-missing') : section(back)?.querySelector('.missing');
    if (!box || box.hidden || box.dataset.state !== 'chars') toast('Alle Zeichen da. Dein Text ist jetzt komplett in deiner Schrift.', 'ok');
    else toast('Gespeichert. Was noch fehlt, steht über der Vorschau.', 'ok');
  };
  const draw = (m, list, next) => {
    if (!list.length) return next();
    setFontMode(m);
    state.editor.queue(list, next);
  };
  showTab('font');
  if (mode === 'cursive') draw('cursive', chars.filter(isLetter), () => draw('print', chars.filter((c) => !isLetter(c)), done));
  else draw('print', chars, done);
}

/** Zeile „Weggelassen: 😀 🎉“ (Emojis und unsichtbare Zeichen, js/ersatz.js) */
function leftOutHtml(left) {
  if (!left || (!left.omitted.length && !left.hidden)) return '';
  const emojis = left.omitted.length ? `<span>Emojis kann ich nicht von Hand schreiben, sie fallen weg: </span><span translate="no">${left.omitted.slice(0, 12).map(escapeHtml).join(' ')}</span>` : '';
  const hidden = left.hidden ? `<span>${left.hidden === 1 ? '1 unsichtbares Zeichen' : `${left.hidden} unsichtbare Zeichen`} aus dem Text entfernt.</span>` : '';
  return `<div class="miss-row">${[emojis, hidden].filter(Boolean).join(' ')}</div>`;
}

function showMissing(miss, res) {
  const glyphCount = countGlyphs(state.font);
  const mode = res.cursive ? 'cursive' : 'print';
  const chip = (c) => `<button type="button" class="chip" data-char="${encodeURIComponent(c)}" aria-label="${escapeHtml(c)} zeichnen">${escapeHtml(c)}</button>`;
  const rows = [];
  let status = '';
  const gaps = gapsOf(res);
  // Zustand für Zack (js/zack-companion.js): kein Text parsen müssen
  delete miss.dataset.chars;
  if (!glyphCount) {
    status = 'nofont';
    rows.push(`Du hast noch keine Buchstaben gezeichnet. <button type="button" class="link" data-go="font">Jetzt deine Schrift anlegen →</button>`);
  } else if (res.cursive && !hasCursive()) {
    status = 'nocursive';
    rows.push(`Du hast noch keine Schreibschrift gezeichnet – bis dahin siehst du deine Druckschrift. <button type="button" class="link" data-go="font">Schreibschrift anlegen →</button>`);
  } else {
    const { draw, subst, sampled, unknown } = gaps;
    if (draw.length || sampled.length || unknown.length) {
      status = 'chars';
      if (draw.length) miss.dataset.chars = draw.join('');
    } else if (subst.length) status = 'subst';
    if (sampled.length && !sampleGlyphs()) loadSample().then((ok) => ok && scheduleRender());
    if (draw.length) {
      const all = draw.length > 1 ? ` <button type="button" class="btn small" data-draw-all>Diese ${draw.length} jetzt zeichnen</button>` : '';
      rows.push(`<span>${res.cursive ? 'Diese Buchstaben fehlen noch in deiner Schreibschrift (solange nimmt die App die Druckschrift):' : 'Diese Zeichen fehlen noch in deiner Schrift:'}</span> ${draw.map(chip).join(' ')}${all}`);
    }
    if (sampled.length) {
      const pick = gapChoice();
      rows.push(pick
        ? `<span>${pick === 'gaps' ? 'Beim Export bleiben dort Lücken.' : 'Beim Export ergänzt die App sie mit der Beispielschrift.'}</span> <button type="button" class="link" data-ask-again>Ändern</button>`
        : '<span>In der Vorschau stehen sie blass in einer Beispielschrift.</span>');
    }
    if (unknown.length) rows.push(`<span>Diese Zeichen kennt die App nicht, dort bleibt eine Lücke:</span> <span translate="no">${unknown.slice(0, 20).map(escapeHtml).join(' ')}</span>`);
    if (subst.length) {
      const own = subst.some((c) => EXTRA_CHARS.includes(c));
      rows.push(`<span>${own ? 'Diese Formelzeichen stehen in einer einfachen Ersatzform da. Unter „Meine Schrift → Formelzeichen“ kannst du sie selbst zeichnen:' : 'Diese Formelzeichen stehen in einer einfachen Ersatzform da:'}</span> ${subst.map((c) => (EXTRA_CHARS.includes(c) ? chip(c) : `<span translate="no">${escapeHtml(c)}</span>`)).join(' ')}`);
    }
  }
  const left = leftOutHtml(res.left);
  if (status) miss.dataset.state = status;
  else delete miss.dataset.state;
  const html = rows.map((r) => `<div class="miss-row">${r}</div>`).join('') + left;
  miss.hidden = !html;
  if (miss.dataset.html !== html) { // nicht bei jedem Tastendruck neu bauen: der Fokus auf einem Zeichen bliebe sonst nicht stehen
    miss.innerHTML = html;
    miss.dataset.html = html;
  }
  miss.onclick = (e) => {
    const go = e.target.closest('[data-go]');
    const ch = e.target.closest('[data-char]');
    if (e.target.closest('[data-draw-all]')) return drawMissing(gaps.draw);
    if (e.target.closest('[data-ask-again]')) {
      forgetGapChoice();
      toast('Vor dem nächsten Export fragt die App wieder nach.', 'ok');
      return render();
    }
    if (go || ch) {
      showTab('font');
      // Ziffern, Satz- und Formelzeichen gibt es nur in der Druckschrift
      const c = ch && decodeURIComponent(ch.dataset.char);
      setFontMode(c && (EXTRA_CHARS.includes(c) || !isLetter(c)) ? 'print' : mode);
    }
    if (ch) state.editor.select(decodeURIComponent(ch.dataset.char));
  };
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ------------------------------------------------------------------ exports
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const someInk = (pages) => pages.some((p) => p.strokes.length);

/** Fehlende Zeichen klären: { choice, notes } oder null (abgebrochen bzw. es geht erst ans Zeichnen). */
async function settleGaps(res) {
  if (res.missing.size && !sampleGlyphs()) await loadSample();
  const gaps = gapsOf(res);
  const known = gapChoice();
  const choice = await askGaps(gaps);
  if (gapChoice() !== known) scheduleRender(); // gemerkt: der Hinweis über der Vorschau nennt jetzt die Wahl
  if (choice === 'draw') drawMissing(gaps.draw.length ? gaps.draw : gaps.sampled);
  if (!choice || choice === 'draw') return null;
  const n = gaps.sampled.length;
  const notes = !n ? [] : [choice === 'gaps' ? 'Wo Zeichen fehlen, ist eine Lücke.' : n === 1 ? '1 Zeichen ist aus der Beispielschrift.' : `${n} Zeichen sind aus der Beispielschrift.`];
  return { choice, notes };
}

/**
 * Seiten für eine Datei: prüft, ob überhaupt etwas zu schreiben ist, und klärt fehlende Zeichen (js/ausgabe.js).
 * @returns {Promise<object|null>}  Ergebnis wie compute(), Striche nur noch echte Tinte; null = abgebrochen oder erst zeichnen
 */
async function inkFor(computeFn) {
  if (!countGlyphs(state.font)) throw new Error('Leg zuerst unter „Meine Schrift“ deine Buchstaben an.');
  let res = computeFn();
  if (!res.text.trim()) throw new Error(res.left?.omitted?.length ? 'In deinem Text stehen nur Emojis. Die kann ich nicht von Hand schreiben, gib bitte noch ein paar Wörter ein.' : 'Gib zuerst einen Text ein.');
  if (res.missing.size && !sampleGlyphs() && (await loadSample())) res = computeFn();
  if (!someInk(res.pages)) throw new Error('Die Zeichen in deinem Text kennt die App nicht. Es gibt noch nichts zu exportieren.');
  const settled = await settleGaps(res);
  if (!settled) return null;
  const { choice, notes } = settled;
  const pages = res.pages.map((p) => ({ ...p, strokes: inkOf(p.strokes, choice) }));
  if (!someInk(pages)) throw new Error('Ohne die fehlenden Zeichen ist die Seite leer. Zeichne sie zuerst oder nimm die Beispielschrift.');
  if (res.fitted) notes.push('Das Seitenformat passt jetzt zu GoodNotes.');
  return { ...res, pages, notes };
}

async function exportPng(computeFn, name) {
  const res = await inkFor(computeFn);
  if (!res) return;
  const files = [];
  for (let i = 0; i < res.pages.length; i++) {
    const blob = await canvasBlob(renderPage(document.createElement('canvas'), res.pages[i], res.paper, res.pen, res.page, 8));
    files.push(new File([blob], `${name}-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files, { notes: res.notes });
}

// Transparent PNG with only the handwriting, cropped to it – pastes into a GoodNotes
// page without a white paper block around it.
async function exportCutout(computeFn, name) {
  const res = await inkFor(computeFn);
  if (!res) return;
  const files = [];
  const px = 10; // px per mm
  for (let i = 0; i < res.pages.length; i++) {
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
    files.push(new File([await canvasBlob(c)], `${name}-Schrift-${stamp()}-${i + 1}.png`, { type: 'image/png' }));
  }
  await deliverFiles(files, { notes: res.notes });
}

async function exportPdf(computeFn, name) {
  const res = await inkFor(computeFn);
  if (!res) return;
  const pages = res.pages.map((p) => ({
    wPt: res.page.w * PT_PER_MM,
    hPt: res.page.h * PT_PER_MM,
    content: pageContent({ pageMm: res.page, paper: res.paper, strokes: p.strokes, pen: res.pen }),
  }));
  const bytes = await buildPdf(pages);
  await deliverFiles([new File([bytes], `${name}-${stamp()}.pdf`, { type: 'application/pdf' })], { pages: pages.length, notes: res.notes });
}

// "Schreiben" for GoodNotes: the page must have the template's size.
let fitted = false; // dieser Export hat das Seitenformat umgestellt (steht auf der Ergebniskarte)
function writeForTemplate() {
  if (state.settings.pageFormat !== 'vorlage') {
    update({ pageFormat: 'vorlage' });
    fitted = true;
  }
  return Object.assign(compute(), { fitted });
}

async function exportGoodnotes(computeFn, name) {
  if (!usableTemplates().length) {
    showTab('gn');
    toast('Die eingebaute GoodNotes-Vorlage konnte nicht geladen werden (offline?). Mit Internet neu laden oder hier eine eigene Vorlage hinzufügen.', 'error', 7000);
    return;
  }
  fitted = false;
  const res = await inkFor(computeFn);
  if (!res) return;
  if (!res.template) throw new Error('Keine passende GoodNotes-Vorlage gefunden.');
  const tpl = res.template.tpl;
  const files = [];
  for (let i = 0; i < res.pages.length; i++) {
    let bg = null;
    if (!state.settings.keepGnBackground || res.template.builtin) {
      bg = await buildPdf([
        {
          wPt: tpl.ptSize.w,
          hPt: tpl.ptSize.h,
          content: pageContent({ pageMm: res.page, paper: res.paper, strokes: [], pen: res.pen, includeInk: false }),
        },
      ]);
    }
    const thumb = await canvasBytes(renderPage(document.createElement('canvas'), res.pages[i], res.paper, res.pen, res.page, 1.6), 'image/jpeg', 0.8);
    const blob = buildGoodnotes(tpl, res.pages[i].strokes, res.pen, bg, thumb);
    files.push(new File([blob], `${name}-${stamp()}-${i + 1}.goodnotes`, { type: 'application/octet-stream' }));
  }
  if (usableTemplates().length > 1) res.notes.push(`Vorlage: „${res.template.name}“.`);
  await deliverFiles(files, { notes: res.notes });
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
  strokes = inkOf(strokes, 'sample');
  const thumb = await canvasBytes(renderPage(document.createElement('canvas'), { strokes }, res.paper, res.pen, res.page, 1.6), 'image/jpeg', 0.8);
  const files = diagnosticFiles(tpl, strokes, res.pen, bg, thumb).map(
    ([name, blob]) => new File([blob], `Test-${name}.goodnotes`, { type: 'application/octet-stream' }),
  );
  await deliverFiles(files, { written: false });
}

// ------------------------------------------------------------------ Zeitstrahl + Mindmap
const section = (kind) => $(`tab-${kind}`);
const textKey = (kind) => `handschrift.${kind}`;

function initDiagramTab(kind) {
  const sec = section(kind);
  const s = state.settings;
  const ta = $(`${kind}-text`);
  const titleEl = $(`${kind}-title`);
  ta.value = localStorage.getItem(textKey(kind)) ?? t(EXAMPLES[kind]);
  if (titleEl) titleEl.value = localStorage.getItem(textKey(`${kind}.title`)) ?? t(EXAMPLES[`${kind}Title`]);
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
    ta.value = t(EXAMPLES[kind]);
    if (titleEl) titleEl.value = t(EXAMPLES[`${kind}Title`]);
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
    if (b && !b.disabled) update({ [`${kind}Orient`]: b.dataset.v });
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
  sec.querySelector('[data-export="png"]').onclick = () => exportPng(() => computeDiagram(kind), name).catch(fail);
  sec.querySelector('[data-export="pdf"]').onclick = () => exportPdf(() => computeDiagram(kind), name).catch(fail);
  sec.querySelector('[data-export="cut"]').onclick = () => exportCutout(() => computeDiagram(kind), name).catch(fail);
  sec.querySelector('[data-export="gn"]').onclick = () => exportGoodnotes(() => computeDiagram(kind, true), name).catch(fail);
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
  const typed = $(`${kind}-text`).value;
  const title = $(`${kind}-title`) ? tidy($(`${kind}-title`).value).text : '';
  const clean = tidy(typed);
  const raw = clean.text;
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
    fallback: sampleGlyphs(),
  };
  let res;
  if (kind === 'timeline') {
    res = layoutTimeline(parseTimeline(raw), state.font, { ...o, title, direction: s.timelineDir });
    res.text = raw + title;
  } else if (kind === 'table') {
    res = layoutTable(parseTable(raw), state.font, { ...o, title, header: s.tableHeader });
    res.text = raw + title;
  } else {
    res = layoutMindmap(parseMindmap(raw), state.font, o);
    res.text = raw;
  }
  if (!res.pages.length) res.pages = [{ strokes: [] }];
  res.raw = typed + title;
  res.left = clean;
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
  const info = [`${res.pages.length} Seite${res.pages.length === 1 ? '' : 'n'}`];
  if (res.shrunk) info.push('Schrift verkleinert, damit alles draufpasst');
  if (res.cut) info.push(`Die letzten ${res.cut} Einträge passen nicht mehr aufs Blatt`);
  sec.querySelector('.page-info').textContent = info.join(' · ');
  showMissing(sec.querySelector('.missing'), res);
}

// ------------------------------------------------------------------ GoodNotes templates
// Several templates (one per paper). Stored under 'gnTemplate' as { version: 2, items }
// (see templates.js); the old single template { name, buffer } is migrated on load.
const paperKeyOf = (tab) => (tab === 'write' ? state.settings.paper : state.settings[`${tab}Paper`]);
const ownTemplates = () => state.templates.filter((t) => t.tpl);
// Own templates win; without any, the built-in Standard template makes "GoodNotes radierbar" work for everyone.
const usableTemplates = () => {
  const own = ownTemplates();
  return own.length ? own : state.builtin ? [state.builtin] : [];
};

/** Template for an export from this tab: own choice, else matching paper kind, else Standard. */
function templateFor(tab) {
  return pickTemplate(usableTemplates(), PAPERS[paperKeyOf(tab)], (state.settings.gnPick || {})[tab]);
}

// With "Papier der Vorlage behalten" the text sits on the template's own ruling
// (detected from its paper PDF) – as long as we write on the template's page.
function paperFor(tab, item, onTemplatePage) {
  const geo = item && !item.builtin && item.tpl.paperGeo; // the built-in template's paper is always replaced by the chosen one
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

// Built-in Standard template: a tiny real GoodNotes note (schema 24, one pen stroke). It only provides the file
// skeleton – the paper is always drawn by the app. Offline/missing file → null, own templates still work.
async function loadBuiltinTemplate() {
  try {
    const res = await fetch('templates/standard.goodnotes');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = await res.arrayBuffer();
    const tpl = await analyzeTemplate(buffer);
    state.builtin = { id: 'builtin', name: 'Standard-Vorlage', kind: '', isDefault: true, builtin: true, buffer, tpl, error: '' };
  } catch (err) {
    console.warn('Eingebaute GoodNotes-Vorlage nicht geladen', err);
    state.builtin = null;
  }
}

// Gelesene Vorlagen nach Prüfsumme: Kommt dieselbe Datei aus der Cloud oder einem anderen Tab, muss sie nicht nochmal gelesen werden
const analysed = new Map(); // Prüfsumme → { tpl, error }
async function analyzeAll(stored) {
  for (const it of normalizeStored(stored).items) {
    const hash = hashOf(it.buffer);
    if (analysed.has(hash)) continue;
    const { tpl, error } = await analyzeItem(it);
    analysed.set(hash, { tpl, error });
  }
}

/** Gespeicherte Form → Vorlagen für die App (vorher analyzeAll); changed: alte Form, die einmal neu gespeichert werden sollte */
function readTemplates(stored) {
  const { items, migrated } = normalizeStored(stored);
  let changed = migrated;
  for (const it of items) {
    Object.assign(it, analysed.get(hashOf(it.buffer)) || { tpl: null, error: '' });
    if (it.kind == null) {
      it.kind = it.tpl ? detectKind(it.name, it.tpl) : '';
      changed = true;
    }
    if (migrated) it.name = suggestName(it.name, it.kind);
  }
  return { items, changed };
}

async function loadTemplates(stored) {
  await analyzeAll(stored);
  const { items, changed } = readTemplates(stored);
  state.templates = items;
  if (changed) await docs.gnTemplate.save().catch(() => {}); // the old single template becomes version 2
}

async function saveTemplates() {
  fixDefault(state.templates);
  try {
    await docs.gnTemplate.save();
  } catch (err) {
    fail(new Error('Die Vorlagen konnten auf diesem Gerät nicht gespeichert werden.'));
  }
}

async function addTemplates(files) {
  const added = [];
  for (const file of files) {
    try {
      const buffer = await file.arrayBuffer();
      if (totalBytes(state.templates) + buffer.byteLength > TEMPLATE_LIMIT_BYTES) {
        toast(`„${file.name}“ passt nicht mehr: Alle Vorlagen zusammen dürfen höchstens 5,5 MB groß sein (Grenze für die Cloud). Lösch eine Vorlage, die du nicht brauchst.`, 'error', 8000);
        continue;
      }
      const tpl = await analyzeTemplate(buffer);
      analysed.set(hashOf(buffer), { tpl, error: '' });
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
  if (state.settings.pageFormat !== 'vorlage') update({ pageFormat: 'vorlage' });
  else update({});
  toast(added.length === 1 ? `Vorlage „${added[0].name}“ gespeichert.` : `${added.length} Vorlagen gespeichert.`, 'ok');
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
  const note = $('gn-builtin');
  if (note) note.hidden = !(state.builtin && !ownTemplates().length);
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
function exportFont() {
  const json = JSON.stringify(state.font);
  deliverFiles([new File([json], `meine-handschrift-${stamp()}.json`, { type: 'application/json' })]);
}

async function importFont(file) {
  if (!file) return;
  $('font-import').value = '';
  if (file.size > 12 * 1024 * 1024) throw new Error('Die Datei ist zu groß für eine Handschrift-Datei.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (_) {
    throw new Error('Das ist keine Handschrift-Datei.');
  }
  const { font, kept, dropped, valid } = cleanFont(data);
  if (!valid) throw new Error('Das ist keine Handschrift-Datei.');
  if (!kept) throw new Error('In der Datei sind keine brauchbaren Buchstaben.');
  const replace = confirm('Vorhandene Buchstaben ersetzen? (Abbrechen = zusammenführen)');
  // Keep the previous letters once, in case the file was not what the user expected.
  await store.set('fontBackup', state.font, { quiet: true }).catch(() => {});
  if (replace) {
    state.font = font;
  } else {
    for (const [ch, list] of Object.entries(font.glyphs)) (state.font.glyphs[ch] ||= []).push(...list);
    for (const [ch, list] of Object.entries((font.cursive && font.cursive.glyphs) || {})) ((state.font.cursive ||= { glyphs: {} }).glyphs[ch] ||= []).push(...list);
  }
  await docs.font.save();
  state.editor.refresh();
  toast(dropped ? `Schrift geladen – ${dropped} beschädigte Varianten übersprungen.` : 'Schrift geladen.', 'ok');
}

async function resetFont() {
  if (!confirm('Wirklich alle gezeichneten Buchstaben löschen? Auch in deinem Konto und in der Kopie für ChatGPT und Claude. Das kann man nicht rückgängig machen – sichere sie vorher als Datei.')) return;
  const btn = $('font-reset');
  btn.disabled = true;
  try {
    state.editor.discard(); // auch Striche, die noch nicht gespeichert sind
    // Erst holen, was andere Geräte zuletzt gezeichnet haben, sonst käme das nach dem Löschen wieder an
    await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 4000))]);
    await docs.font.idle();
    state.font = { version: 1, glyphs: {} };
    state.editor.refresh();
    await docs.font.save({ replace: true });
    render();
    const { deleteChat } = await import('./chat-verbinden.js');
    const ok = await deleteChat({ later: true }).then(() => true, () => false);
    toast(ok ? 'Alle Buchstaben sind gelöscht.' : 'Deine Buchstaben sind gelöscht. Die Kopie für ChatGPT und Claude löschen wir, sobald du wieder online bist.', ok ? 'ok' : 'info', 7000);
  } catch (err) {
    fail(err);
  } finally {
    btn.disabled = false;
  }
}

// Neues aus der Cloud oder einem anderen Tab übernehmen, ohne die Seite zu laden. Was hier gerade offen ist, bleibt stehen.
async function takeStored(keys = Object.keys(docs)) {
  if (!state.editor) return;
  // Vorlagen zuerst: Die Einstellungen können sich auf eine beziehen
  for (const k of ['gnTemplate', 'settings', 'font'].filter((x) => keys.includes(x))) await docs[k].refresh().catch((err) => console.warn('Neuer Stand nicht übernommen', err));
}
document.addEventListener('handschrift:data-replaced', (e) => takeStored(e.detail?.keys));
store.onOtherTab(takeStored);
let fullToldAt = 0;
store.onFull((keys) => {
  const locked = store.isMemoryOnly();
  if (!keys.some((k) => k in docs) || Date.now() - fullToldAt < (locked ? 5 * 60_000 : 60_000)) return;
  fullToldAt = Date.now();
  if (locked) return toast('Dieser Browser lässt gerade kein Speichern zu (privater Modus?). Bleib online, dann kommt alles in dein Konto. Sonst ist es nach dem Neuladen weg.', 'error', 12000);
  toast('Der Speicher auf diesem Gerät ist voll. Bleib online, dann kommt alles in dein Konto. Mach danach Platz frei.', 'error', 9000);
});

// Font changed from outside the editor (GoodNotes Schreibblatt import in sheet-ui.js). Der Absender wartet auf detail.done.
window.addEventListener('font-changed', (e) => {
  state.editor?.leave();
  state.font = e.detail.change(state.font);
  e.detail.done = docs.font.save();
  state.editor?.refresh();
  scheduleRender();
  if (e.detail?.source === 'sheet' && fontMode === 'print' && ALL_CHARS.every((c) => state.font.glyphs[c]?.length)) showDone('alle');
});
