// Ansicht im Chat (ChatGPT, Claude …): zeichnet den Text als Handschrift direkt in die Unterhaltung.
// Läuft in einem abgeschotteten iframe ohne Netz (MCP Apps, Spezifikation 2026-01-26); alles Nötige ist eingebaut
// (scripts/chat/build.mjs). Der Text steckt im Link des Ergebnisses, die eigene Schrift in _meta – das sieht die KI nicht.
import { layoutNotes } from '../../js/notes-layout.js';
import { parseTimeline, layoutTimeline, parseMindmap, layoutMindmap, parseTable, layoutTable } from '../../js/diagrams.js';
import { paperGeometry, paperOps } from '../../js/paper.js';
import { renderPage } from '../../js/render.js';
import { bbox } from '../../js/geom.js';
import { detectForm, readLink } from '../../js/formen.js';
import { unpackGlyphs } from '../../js/schriftformat.js';

const SAMPLE = JSON.parse(document.getElementById('beispielschrift').textContent);
const T = {
  de: {
    wait: 'Ich schreibe …', liniert: 'Liniert', kariert: 'Kariert', leer: 'Blanko', again: 'Neu würfeln', open: 'Als PDF oder für GoodNotes', prev: 'Seite zurück', next: 'Seite weiter',
    page: (a, b) => `${a} von ${b}`, hold: 'Bild gedrückt halten zum Sichern. Auf dem iPad kannst du es auch direkt in GoodNotes ziehen.',
    sample: 'Das ist eine Beispielschrift. Deine eigene kommt hierher, wenn du in der App unter „Konto“ auf „Mit ChatGPT verbinden“ tippst.',
    unknown: 'Diese Verbindung gibt es nicht mehr, deshalb siehst du eine Beispielschrift. Hol dir in der App unter „Konto“ die neue Adresse.',
    missing: (l) => `Fehlt noch in deiner Schrift: ${l}`, fail: 'Das ließ sich hier nicht zeichnen. Öffne es in der App.', alt: 'Text in Handschrift', paper: 'Papier',
  },
  en: {
    wait: 'Writing …', liniert: 'Lined', kariert: 'Grid', leer: 'Blank', again: 'Shuffle', open: 'As PDF or for GoodNotes', prev: 'Previous page', next: 'Next page',
    page: (a, b) => `${a} of ${b}`, hold: 'Press and hold the picture to save it. On an iPad you can also drag it straight into GoodNotes.',
    sample: 'This is a sample handwriting. To see your own here, open the app, go to “Account” and tap “Connect to ChatGPT”.',
    unknown: 'This connection no longer exists, so you see a sample handwriting. Get the new address in the app under “Account”.',
    missing: (l) => `Still missing in your handwriting: ${l}`, fail: 'This could not be drawn here. Open it in the app.', alt: 'Text in handwriting', paper: 'Paper',
  },
};
const PX = 10; // Pixel je mm ≈ 254 dpi, scharf genug zum Drucken
const $ = (id) => document.getElementById(id);
const st = { url: '', text: '', form: null, font: null, own: false, unknown: false, pen: null, cursive: false, paper: null, seed: 7, page: 0, pages: [], missing: [] };
let t = T.de;
let anim = 0;

// ------------------------------------------------------------ Seiten berechnen

function layout() {
  const form = st.form || detectForm(st.text) || 'notes';
  st.paper ||= ['table', 'mindmap', 'timeline'].includes(form) ? 'leer' : 'liniert';
  const base = { messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: st.seed, cursive: st.cursive };
  if (['table', 'mindmap', 'timeline'].includes(form)) {
    const page = form === 'table' ? { w: 180, h: 250 } : { w: 250, h: 180 };
    const o = { ...base, page, margin: 8, cap: 5, colorful: true };
    let raw = st.text.trim();
    let title = '';
    if (form !== 'mindmap') raw = raw.replace(/^\s*#+\s*(.+)\n+/, (_, h) => ((title = h.trim()), ''));
    const res = form === 'table' ? layoutTable(parseTable(raw), st.font, { ...o, title, header: true })
      : form === 'timeline' ? layoutTimeline(parseTimeline(raw), st.font, { ...o, title, direction: 'auto' })
        : layoutMindmap(parseMindmap(raw), st.font, o);
    return { ...res, page, crop: 8 };
  }
  const page = { w: 148, h: 210 };
  const geo = paperGeometry(st.paper, page, 0, 9);
  return { ...layoutNotes(st.text, st.font, { ...base, page, geo, capHeight: geo.spacing * 0.62, symbols: true, markUnsure: false }), page, crop: geo.spacing };
}

function compute() {
  const res = layout();
  st.missing = [...(res.missing || [])].filter((c) => c.trim());
  st.pages = res.pages.filter((p) => p.strokes.length).map((p) => {
    // Nur so viel Papier zeigen, wie beschrieben ist – das spart Platz im Chat
    const bb = bbox(p.strokes) || { y1: 30 };
    const size = { w: res.page.w, h: Math.min(res.page.h, Math.max(38, Math.ceil(bb.y1 + res.crop))) };
    return { page: p, size, ops: paperOps(st.paper, 'weiss', size, 0, 9) };
  });
  st.page = Math.min(st.page, Math.max(0, st.pages.length - 1));
}

// ------------------------------------------------------------ Zeichnen

function show({ write = false } = {}) {
  cancelAnimationFrame(anim);
  const cur = st.pages[st.page];
  if (!cur) return fail();
  const canvas = $('blatt');
  const all = cur.page.strokes;
  const paint = (n) => renderPage(canvas, { ...cur.page, strokes: all.slice(0, n) }, cur.ops, st.pen, cur.size, PX);
  const done = () => {
    paint(all.length);
    const img = $('bild'); // als echtes Bild, damit Gedrückthalten und Ziehen gehen
    img.onload = () => {
      img.hidden = false;
      canvas.hidden = true;
      size();
    };
    img.alt = `${t.alt}: ${st.text.slice(0, 300)}`;
    img.src = canvas.toDataURL('image/png');
  };
  canvas.hidden = false;
  $('bild').hidden = true;
  $('warten').hidden = true;
  $('leiste').hidden = false;
  $('seiten').hidden = st.pages.length < 2;
  $('nr').textContent = t.page(st.page + 1, st.pages.length);
  $('zurueck').disabled = st.page === 0;
  $('vor').disabled = st.page === st.pages.length - 1;
  document.querySelectorAll('[data-paper]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paper === st.paper)));
  const own = st.own && st.missing.length ? t.missing(st.missing.slice(0, 12).join(' ')) : '';
  $('hinweis').textContent = [st.unknown ? t.unknown : st.own ? own : t.sample, t.hold].filter(Boolean).join(' ');
  if (!write || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const ms = Math.min(3500, 500 + all.length * 14);
  const t0 = performance.now();
  let last = -1;
  const step = (now) => {
    const n = Math.min(all.length, Math.ceil(((now - t0) / ms) * all.length));
    if (n >= all.length) return done();
    if (n !== last) paint((last = n));
    anim = requestAnimationFrame(step);
  };
  paint(0);
  size();
  anim = requestAnimationFrame(step);
  setTimeout(() => $('bild').hidden && (cancelAnimationFrame(anim), done()), ms + 800); // Tab im Hintergrund: nicht hängen bleiben
}

function fail() {
  $('warten').hidden = false;
  $('warten').textContent = t.fail;
  $('leiste').hidden = !st.url;
  $('blatt').hidden = $('bild').hidden = true;
  size();
}

function redraw(o) {
  try {
    compute();
    show(o);
  } catch (err) {
    console.error('Handschrift im Chat', err);
    fail();
  }
}

/** Die Schrift steckt je nach Chat direkt in _meta oder eingepackt (ChatGPT: toolResponseMetadata.mcp_tool_result._meta). */
function findOwn(x, depth = 0) {
  if (!x || typeof x !== 'object' || depth > 4) return null;
  if (x['deinehandschrift/schrift']?.g) return x['deinehandschrift/schrift'];
  for (const k of ['_meta', 'meta', 'mcp_tool_result', 'call_tool_result', 'result']) {
    const hit = findOwn(x[k], depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** Ergebnis des Werkzeugs: Link (mit dem Text), dazu versteckt die eigene Schrift. Darf mehrfach kommen, auch erst ohne Schrift. */
function result(data, meta) {
  if (!data?.url) return;
  const fresh = data.url !== st.url;
  const own = findOwn(meta);
  if (!fresh && (st.own || !own)) return;
  const hash = data.url.slice(data.url.indexOf('#'));
  const link = readLink(hash, '');
  if (!link) return;
  Object.assign(st, { url: data.url, text: link.text, form: link.form, unknown: data.handwriting === 'expired', page: 0 });
  if (own || data.handwriting !== 'own') return useFont(own);
  // Die eigene Schrift gibt es, sie kam aber nicht mit: kurz warten, dann selbst holen
  setTimeout(async () => {
    if (st.own || st.url !== data.url) return;
    const got = await loadLetters(link.text);
    if (!st.own && st.url === data.url) useFont(got);
  }, 400);
}

async function loadLetters(text) {
  const args = { text };
  const late = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Zeit')), 5000))]);
  for (const call of [() => request('tools/call', { name: 'load_letters', arguments: args }), () => window.openai?.callTool?.('load_letters', args)]) {
    try {
      const r = await late(call());
      if (r?.structuredContent?.font?.g) return r.structuredContent.font;
    } catch (_) {
      /* nächster Weg */
    }
  }
  return null;
}

function useFont(own) {
  st.own = !!own;
  st.font = { version: 1, glyphs: unpackGlyphs(own?.g || SAMPLE), ...(own?.c ? { cursive: { glyphs: unpackGlyphs(own.c) } } : {}) };
  st.cursive = !!own?.c && own.s === 'cursive';
  st.pen = { type: 'ballpoint', color: /^#[0-9a-f]{6}$/i.test(own?.p?.color) ? own.p.color : '#1f2f6b', width: Math.min(0.9, Math.max(0.2, Number(own?.p?.width) || 0.4)) };
  redraw({ write: true });
}

// ------------------------------------------------------------ Verbindung zum Chat

let nextId = 1;
const waiting = new Map();
const send = (msg) => parent.postMessage({ jsonrpc: '2.0', ...msg }, '*');
const request = (method, params) => new Promise((ok, no) => {
  const id = nextId++;
  waiting.set(id, { ok, no });
  send({ id, method, params });
});

let lastH = 0;
function size() {
  requestAnimationFrame(() => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (Math.abs(height - lastH) < 2) return;
    lastH = height;
    send({ method: 'ui/notifications/size-changed', params: { width: document.documentElement.clientWidth, height } });
    window.openai?.notifyIntrinsicHeight?.(height);
  });
}

function context(c = {}) {
  if (c.theme === 'dark' || c.theme === 'light') document.documentElement.dataset.theme = c.theme;
  const locale = c.locale || window.openai?.locale || navigator.language || 'de';
  t = /^de/i.test(locale) ? T.de : T.en;
  document.documentElement.lang = t === T.de ? 'de' : 'en';
  document.querySelectorAll('[data-t]').forEach((n) => (n.textContent = t[n.dataset.t]));
  document.querySelectorAll('[data-l]').forEach((n) => n.setAttribute('aria-label', t[n.dataset.l]));
  if (st.pages.length) show();
}

window.addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (!m || m.jsonrpc !== '2.0') return;
  if (m.id !== undefined && !m.method) {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    return m.error ? w?.no(m.error) : w?.ok(m.result);
  }
  if (m.method === 'ui/notifications/tool-result') result(m.params?.structuredContent, m.params?._meta);
  else if (m.method === 'ui/notifications/host-context-changed') context(m.params);
  else if (m.id !== undefined) send({ id: m.id, result: {} }); // ping, ui/resource-teardown
});

function openApp() {
  if (!st.url) return;
  request('ui/open-link', { url: st.url }).catch(() => window.openai?.openExternal?.({ href: st.url }) ?? window.open(st.url, '_blank', 'noopener'));
}

document.querySelectorAll('[data-paper]').forEach((b) => (b.onclick = () => ((st.paper = b.dataset.paper), redraw())));
$('neu').onclick = () => ((st.seed = (st.seed * 31 + 17) % 99991), redraw({ write: true }));
$('zurueck').onclick = () => (st.page--, show());
$('vor').onclick = () => (st.page++, show());
$('oeffnen').onclick = openApp;
context();
new ResizeObserver(size).observe(document.body);

// ChatGPT reicht die Daten zusätzlich über window.openai – falls die Nachricht schon weg war
const fromOpenai = () => window.openai?.toolOutput && result(window.openai.toolOutput, window.openai.toolResponseMetadata);
window.addEventListener('openai:set_globals', fromOpenai);
fromOpenai();

request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'deinehandschrift', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] } })
  .then((r) => {
    context(r?.hostContext);
    send({ method: 'ui/notifications/initialized', params: {} });
    size();
  })
  .catch(() => {});
