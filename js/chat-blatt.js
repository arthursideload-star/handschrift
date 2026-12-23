// Handschrift-Seiten aus einem Chat: dieselbe Berechnung für die Ansicht im Chat (scripts/chat/widget.js) und für die
// Seite /datei (js/datei.js), die daraus Bild, PDF oder GoodNotes-Datei macht. Alles passiert auf dem Gerät.
import { layoutNotes } from './notes-layout.js';
import { parseTimeline, layoutTimeline, parseMindmap, layoutMindmap, parseTable, layoutTable } from './diagrams.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { bbox } from './geom.js';
import { detectForm } from './formen.js';
import { buildPdf, pageContent, PT_PER_MM } from './pdf.js';
import { buildGoodnotes } from './goodnotes.js';
import { unpackGlyphs } from './schriftformat.js';

export const PX = 10; // Pixel je mm ≈ 254 dpi, scharf genug zum Drucken
const DIAGRAMS = ['table', 'mindmap', 'timeline'];
const A4 = { w: 210, h: 297 };

/** Verpackte Schrift (KV-Format: g, c, s, p) → was Layout und Stift brauchen */
export function openFont(raw) {
  return {
    font: { version: 1, glyphs: unpackGlyphs(raw.g), ...(raw.c ? { cursive: { glyphs: unpackGlyphs(raw.c) } } : {}) },
    cursive: !!raw.c && raw.s === 'cursive',
    pen: { type: 'ballpoint', color: /^#[0-9a-f]{6}$/i.test(raw.p?.color) ? raw.p.color : '#1f2f6b', width: Math.min(0.9, Math.max(0.2, Number(raw.p?.width) || 0.4)) },
  };
}

export const formOf = (o) => o.form || detectForm(o.text) || 'notes';
export const paperOf = (o) => o.paper || (DIAGRAMS.includes(formOf(o)) ? 'leer' : 'liniert');

/** @param o { text, form, paper, seed, font, cursive }  @param size Seite in mm; ohne: kleine Seite für den Chat */
function layout(o, size) {
  const form = formOf(o);
  const base = { messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: o.seed, cursive: o.cursive };
  if (DIAGRAMS.includes(form)) {
    const page = size || (form === 'table' ? { w: 180, h: 250 } : { w: 250, h: 180 });
    const d = { ...base, page, margin: size ? 12 : 8, cap: 5, colorful: true };
    let raw = o.text.trim();
    let title = '';
    if (form !== 'mindmap') raw = raw.replace(/^\s*#+\s*(.+)\n+/, (_, h) => ((title = h.trim()), ''));
    const res = form === 'table' ? layoutTable(parseTable(raw), o.font, { ...d, title, header: true })
      : form === 'timeline' ? layoutTimeline(parseTimeline(raw), o.font, { ...d, title, direction: 'auto' })
        : layoutMindmap(parseMindmap(raw), o.font, d);
    return { ...res, page, crop: 8 };
  }
  const page = size || { w: 148, h: 210 };
  const geo = paperGeometry(paperOf(o), page, 0, size ? 12 : 9);
  return { ...layoutNotes(o.text, o.font, { ...base, page, geo, capHeight: geo.spacing * 0.62, symbols: true, markUnsure: false }), page, crop: geo.spacing };
}

/** Seiten für die Ansicht: nur so viel Papier, wie beschrieben ist – das spart Platz im Chat. */
export function chatPages(o) {
  const res = layout(o);
  return {
    missing: [...(res.missing || [])].filter((c) => c.trim()),
    pages: res.pages.filter((p) => p.strokes.length).map((p) => {
      const bb = bbox(p.strokes) || { y1: 30 };
      const size = { w: res.page.w, h: Math.min(res.page.h, Math.max(38, Math.ceil(bb.y1 + res.crop))) };
      return { page: p, size, ops: paperOps(paperOf(o), 'weiss', size, 0, 9) };
    }),
  };
}

/** Dateiname aus der ersten Zeile: „# Vulkane“ → Vulkane */
export function fileName(text) {
  const line = String(text).split('\n').map((l) => l.replace(/^[\s#>*|-]+/, '').replace(/[*_=~^|{}$\\]+/g, ' ')).find((l) => /[\p{L}\p{N}]/u.test(l)) || '';
  const name = line.replace(/[/:*?"<>|\u0000-\u001f.]+/g, ' ').replace(/\s+/g, ' ').trim();
  return ([...name].slice(0, 40).join('').trim() || 'Handschrift').replace(/[ ,;–-]+$/, '');
}

const toBlob = (canvas, type, q) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Bild leer'))), type, q));
const newCanvas = () => document.createElement('canvas');

/**
 * @param kind 'png' | 'pdf' | 'goodnotes'
 * @param o    { text, form, paper, seed, font, cursive, pen }
 * @param tpl  nur GoodNotes: analyzeTemplate(templates/standard.goodnotes)
 * @returns {Promise<File[]>}
 */
export async function chatFiles(kind, o, tpl) {
  const name = fileName(o.text);
  const num = (i, all) => (all > 1 ? ` ${i + 1}` : '');
  if (kind === 'png') {
    const { pages } = chatPages(o);
    if (!pages.length) throw new Error('leer');
    return Promise.all(pages.map(async (p, i) => new File([await toBlob(renderPage(newCanvas(), p.page, p.ops, o.pen, p.size, PX), 'image/png')], `${name}${num(i, pages.length)}.png`, { type: 'image/png' })));
  }
  const landscape = ['mindmap', 'timeline'].includes(formOf(o));
  const res = layout(o, kind === 'goodnotes' ? tpl.pageMm : landscape ? { w: A4.h, h: A4.w } : A4);
  const pages = res.pages.filter((p) => p.strokes.length);
  if (!pages.length) throw new Error('leer');
  const ops = paperOps(paperOf(o), 'weiss', res.page, 0, 12);
  const pdfPage = (strokes, ink) => ({ wPt: res.page.w * PT_PER_MM, hPt: res.page.h * PT_PER_MM, content: pageContent({ pageMm: res.page, paper: ops, strokes, pen: o.pen, includeInk: ink }) });
  if (kind === 'pdf') return [new File([await buildPdf(pages.map((p) => pdfPage(p.strokes, true)))], `${name}.pdf`, { type: 'application/pdf' })];
  // GoodNotes: Papier als Hintergrund, Schrift als echte Tinte (radierbar, mit dem Lasso verschiebbar)
  const bg = await buildPdf([{ ...pdfPage([], false), wPt: tpl.ptSize.w, hPt: tpl.ptSize.h }]);
  return Promise.all(pages.map(async (p, i) => {
    const thumb = await toBlob(renderPage(newCanvas(), p, ops, o.pen, res.page, 1.6), 'image/jpeg', 0.8);
    const blob = buildGoodnotes(tpl, p.strokes, o.pen, bg, new Uint8Array(await thumb.arrayBuffer()));
    return new File([blob], `${name}${num(i, pages.length)}.goodnotes`, { type: 'application/octet-stream' });
  }));
}

/** Link zur Seite /datei; alles steht hinter dem „#“ und geht damit nie an den Server. */
export function fileLink(base, kind, o) {
  const p = new URLSearchParams({ art: kind, papier: paperOf(o), wurf: String(o.seed), ...(o.form ? { form: o.form } : {}), ...(o.ticket ? { t: o.ticket } : {}), ...(o.lang ? { l: o.lang } : {}) });
  return `${base}/datei#${p}&text=${encodeURIComponent(o.text)}`;
}

export function readFileLink(hash) {
  const p = new URLSearchParams(String(hash).replace(/^#/, '').replace(/\+/g, '%2B'));
  const one = (k, list) => (list.includes(p.get(k)) ? p.get(k) : null);
  const text = (p.get('text') || '').slice(0, 7000);
  if (!text.trim()) return null;
  return { text, art: one('art', ['png', 'pdf', 'goodnotes']) || 'pdf', paper: one('papier', ['liniert', 'kariert', 'leer']), form: one('form', DIAGRAMS), seed: Math.min(99999, Math.max(1, parseInt(p.get('wurf'), 10) || 7)), ticket: p.get('t') || '', lang: p.get('l') === 'en' ? 'en' : 'de' };
}
