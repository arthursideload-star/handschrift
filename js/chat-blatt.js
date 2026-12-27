// Handschrift-Seiten aus einem Chat: dieselbe Berechnung für die Ansicht im Chat (scripts/chat/widget.js) und für die
// Seite /datei (js/datei.js), die daraus Bild, PDF oder GoodNotes-Datei macht. Alles passiert auf dem Gerät.
import { layoutNotes } from './notes-layout.js';
import { parseTimeline, layoutTimeline, parseMindmap, layoutMindmap, parseTable, layoutTable } from './diagrams.js';
import { PAPERS, paperGeometry, paperOps } from './paper.js';
import { renderPage, CREDIT_MM } from './render.js';
import { bbox } from './geom.js';
import { detectForm } from './formen.js';
import { buildPdf, pageContent, pdfText, PT_PER_MM } from './pdf.js';
import { buildGoodnotes } from './goodnotes.js';
import { cleanSettings, unpackGlyphs } from './schriftformat.js';

export const PX = 10; // Pixel je mm ≈ 254 dpi, scharf genug zum Drucken
const DIAGRAMS = ['table', 'mindmap', 'timeline'];
const A4 = { w: 210, h: 297 };

/** Regler neben den Knöpfen, Bereiche wie auf der Website. zeile: mm, 0 = wie das Papier · rand: mm */
export const REGLER = {
  chaos: { min: 0, max: 100, step: 1, std: 35 },
  gross: { min: 50, max: 160, step: 1, std: 100 },
  zeile: { min: 4, max: 16, step: 0.5, std: 0 },
  rand: { min: 3, max: 30, step: 1, std: 8 },
};
export const reglerOf = (r = {}) => Object.fromEntries(Object.entries(REGLER).map(([k, d]) => {
  const v = Number(r?.[k]);
  return [k, !Number.isFinite(v) || r[k] === null || (k === 'zeile' && v === 0) ? d.std : Math.min(d.max, Math.max(d.min, v))];
}));
/** Womit eine Seite startet: die Einstellungen, die der Nutzer auf der Website gewählt hat */
export const startRegler = (o) => reglerOf({ ...o.mein, ...(DIAGRAMS.includes(formOf(o)) ? { gross: o.mein?.formen[formOf(o)].gross } : {}) });

/** Bild im Text: eine Zeile ![Beschriftung](bild:1), die Bilddaten stehen in o.images[1] */
export const IMAGE_LINE = /^!\[([^\]\n]*)\]\(bild:(\d+)\)$/gm;

/**
 * KI-Texte sind manchmal nach 60 bis 80 Zeichen fest umbrochen. Mitten im Satz umbrochene Zeilen wieder verbinden,
 * sonst bleibt rechts auf jeder Zeile Platz frei. Gedichte, Listen und Überschriften bleiben, wie sie sind.
 */
export function unwrap(text) {
  const plain = (l) => /^[\p{L}\p{N}„“"'(]/u.test(l) && !/^(?:\d+|[a-z])[.)]\s/i.test(l) && !l.includes('|');
  const out = [];
  for (const line of String(text).split('\n')) {
    const prev = out[out.length - 1];
    if (prev !== undefined && prev.length >= 40 && !/[.!?:;…]["“”']?$/.test(prev.trimEnd()) && plain(line) && (plain(prev) || /^\s*(?:[-*•]|\d+[.)])\s/.test(prev)) && !/^#/.test(prev)) out[out.length - 1] = `${prev.trimEnd()} ${line.trim()}`;
    else out.push(line);
  }
  return out.join('\n');
}

/** Verpackte Schrift (KV-Format: g, c, s, p) → was Layout und Stift brauchen */
export const HEX = /^#[0-9a-f]{6}$/i;
/** Verpackte Schrift öffnen → { font, cursive, pen, mein: Einstellungen der Website } */
export function openFont(raw) {
  return {
    font: { version: 1, glyphs: unpackGlyphs(raw.g, raw.d), ...(raw.c ? { cursive: { glyphs: unpackGlyphs(raw.c, raw.dc) } } : {}) },
    cursive: !!raw.c && raw.s === 'cursive',
    pen: { type: raw.p?.type === 'fountain' ? 'fountain' : 'ballpoint', color: HEX.test(raw.p?.color) ? raw.p.color : '#1f2f6b', width: Math.min(2, Math.max(0.1, Number(raw.p?.width) || 0.4)) },
    mein: cleanSettings(raw.e),
  };
}

export const formOf = (o) => (/^!\[[^\]\n]*\]\(bild:/m.test(o.text) ? 'notes' : o.form || detectForm(o.text) || 'notes');
export const paperOf = (o) => o.paper || (DIAGRAMS.includes(formOf(o)) ? o.mein?.formen[formOf(o)].papier || 'leer' : o.mein?.papier || 'liniert');
const sheetOf = (o) => o.mein?.blatt || 'weiss';

/** Seite für den Chat. o.hoch: höchstens so hoch wie breit × hoch (Handy: kurze Blätter statt einer Karte, die den Bildschirm füllt) */
const small = (o, w, h) => ({ w, h: o.hoch ? Math.min(h, Math.max(60, Math.round(w * o.hoch))) : h });

/** @param o { text, form, paper, seed, font, cursive, mein?, regler?, images?, hoch? }  @param size Seite in mm; ohne: kleine Seite für den Chat */
function layout(o, size) {
  const form = formOf(o);
  const r = reglerOf(o.regler);
  const base = { messiness: r.chaos / 100, slant: o.mein?.neigung ?? 0, letterSpacing: (o.mein?.buchstabe ?? 100) / 100, wordSpacing: (o.mein?.wort ?? 100) / 100, seed: o.seed, cursive: o.cursive };
  if (DIAGRAMS.includes(form)) {
    const page = size || (form === 'table' ? small(o, 180, 250) : small(o, 250, 180));
    const d = { ...base, page, margin: r.rand, cap: (5 * r.gross) / 100, colorful: o.mein?.formen[form].bunt ?? true };
    let raw = o.text.trim();
    let title = '';
    if (form !== 'mindmap') raw = raw.replace(/^\s*#+\s*(.+)\n+/, (_, h) => ((title = h.trim()), ''));
    const res = form === 'table' ? layoutTable(parseTable(raw), o.font, { ...d, title, header: true })
      : form === 'timeline' ? layoutTimeline(parseTimeline(raw), o.font, { ...d, title, direction: 'auto' })
        : layoutMindmap(parseMindmap(raw), o.font, d);
    return { ...res, page, crop: 8 };
  }
  const page = size || small(o, 148, 210);
  const geo = paperGeometry(paperOf(o), page, r.zeile, r.rand);
  const res = layoutNotes(unwrap(o.text), o.font, { ...base, page, geo, capHeight: (geo.spacing * 0.62 * r.gross) / 100, symbols: true, markUnsure: false, formulaAlign: 'left', images: o.images });
  for (const p of res.pages) for (const im of p.images || []) Object.assign(im, { bitmap: o.images[im.n].bitmap, credit: o.images[im.n].credit });
  return { ...res, page, crop: geo.spacing, lines: geo.spacing };
}

const used = (p) => p.strokes.length || p.images?.length;
/** Papier passend zu Zeilenabstand und Rand (die Linien liegen dort, wo geschrieben wird) */
const paperFor = (o, size) => paperOps(paperOf(o), sheetOf(o), size, reglerOf(o.regler).zeile, reglerOf(o.regler).rand);

/** Seiten für die Ansicht: nur so viel Papier, wie beschrieben ist – das spart Platz im Chat. */
export function chatPages(o) {
  const res = layout(o);
  return {
    lines: res.lines || 0, // Zeilenabstand in mm, 0 = gibt es bei dieser Form nicht
    missing: [...(res.missing || [])].filter((c) => c.trim()),
    pages: res.pages.filter(used).map((p) => {
      const low = Math.max(bbox(p.strokes)?.y1 || 0, ...(p.images || []).map((im) => im.y + im.h)) || 30;
      const size = { w: res.page.w, h: Math.min(res.page.h, Math.max(38, Math.ceil(low + res.crop))) };
      return { page: p, size, ops: paperFor(o, size) };
    }),
  };
}

/** Adresse eines Bilds unter /api/chat-bild/ (scripts/chat-bilder.mjs) */
export const IMAGE_SRC = /^(?:[\w-]{22}|w\/[\w-]{10,900})$/;

/** Dateiname aus der ersten Zeile: „# Vulkane“ → Vulkane */
export function fileName(text) {
  const line = String(text).replace(IMAGE_LINE, '').split('\n').map((l) => l.replace(/^[\s#>*|-]+/, '').replace(/[*_=~^|{}$\\]+/g, ' ')).find((l) => /[\p{L}\p{N}]/u.test(l)) || '';
  const name = line.replace(/[/:*?"<>|\u0000-\u001f.]+/g, ' ').replace(/\s+/g, ' ').trim();
  return ([...name].slice(0, 40).join('').trim() || 'Handschrift').replace(/[ ,;–-]+$/, '');
}

const toBlob = (canvas, type, q) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Bild leer'))), type, q));
const newCanvas = () => document.createElement('canvas');

/** Bilddatei verkleinern und auf Weiß setzen → { bitmap (Leinwand), ratio } */
export async function loadBitmap(blob, max = 1400) {
  const src = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const bitmap = newCanvas();
  bitmap.width = Math.max(1, Math.round(src.width * k));
  bitmap.height = Math.max(1, Math.round(src.height * k));
  const ctx = bitmap.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, bitmap.width, bitmap.height);
  ctx.drawImage(src, 0, 0, bitmap.width, bitmap.height);
  src.close?.();
  return { bitmap, ratio: bitmap.height / bitmap.width };
}
export const bitmapJpeg = async (bitmap) => new Uint8Array(await (await toBlob(bitmap, 'image/jpeg', 0.86)).arrayBuffer());

/**
 * @param kind 'png' | 'pdf' | 'goodnotes'
 * @param o    { text, form, paper, seed, font, cursive, pen, regler?, images?: { [n]: { bitmap, ratio, scale, credit } } }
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
  const pages = res.pages.filter(used);
  if (!pages.length) throw new Error('leer');
  const ops = paperFor(o, res.page);
  const jpegs = new Map();
  for (const p of pages) for (const im of p.images || []) if (!jpegs.has(im.bitmap)) jpegs.set(im.bitmap, await bitmapJpeg(im.bitmap));
  const base = { pageMm: res.page, paper: ops, pen: o.pen };
  // Reihenfolge wie auf der Leinwand: Papier, Bilder, Schrift
  const pdfPage = (p, ink) => ({
    wPt: res.page.w * PT_PER_MM,
    hPt: res.page.h * PT_PER_MM,
    images: (p.images || []).map((im) => ({ jpeg: jpegs.get(im.bitmap), w: im.bitmap.width, h: im.bitmap.height })),
    content: [
      pageContent({ ...base, strokes: [], includeInk: false }),
      ...(p.images || []).map((im, k) => `q ${[im.w, 0, 0, im.h, im.x, res.page.h - im.y - im.h].map((v) => (v * PT_PER_MM).toFixed(2)).join(' ')} cm /Im${k} Do Q${im.credit ? `\n${pdfText(im.x, im.y + im.h + CREDIT_MM * 1.15, CREDIT_MM * PT_PER_MM, im.credit, '#7a7f8c', res.page.h)}` : ''}`),
      ink ? pageContent({ ...base, strokes: p.strokes, includePaper: false }) : '',
    ].join('\n'),
  });
  if (kind === 'pdf') return [new File([await buildPdf(pages.map((p) => pdfPage(p, true)))], `${name}.pdf`, { type: 'application/pdf' })];
  // GoodNotes: Papier und Bilder als Hintergrund, Schrift als echte Tinte (radierbar, mit dem Lasso verschiebbar)
  return Promise.all(pages.map(async (p, i) => {
    const bg = await buildPdf([{ ...pdfPage(p, false), wPt: tpl.ptSize.w, hPt: tpl.ptSize.h }]);
    const thumb = await toBlob(renderPage(newCanvas(), p, ops, o.pen, res.page, 1.6), 'image/jpeg', 0.8);
    const blob = buildGoodnotes(tpl, p.strokes, o.pen, bg, new Uint8Array(await thumb.arrayBuffer()));
    return new File([blob], `${name}${num(i, pages.length)}.goodnotes`, { type: 'application/octet-stream' });
  }));
}

/** Link zur Seite /datei; alles steht hinter dem „#“ und geht damit nie an den Server. */
export function fileLink(base, kind, o) {
  const p = new URLSearchParams({ art: kind, papier: paperOf(o), wurf: String(o.seed), ...(o.form ? { form: o.form } : {}), ...(o.ticket ? { t: o.ticket } : {}), ...(o.lang ? { l: o.lang } : {}) });
  const r = reglerOf(o.regler);
  if (HEX.test(o.pen?.color)) p.set('f', o.pen.color.slice(1));
  p.set('r', Object.keys(REGLER).map((k) => r[k]).join('_'));
  const pics = Object.entries(o.images || {}).filter(([n, im]) => im.src && o.text.includes(`](bild:${n})`)).map(([n, im]) => [Number(n), im.src, Math.round(im.scale * 100) / 100, im.credit || '']);
  if (pics.length) p.set('b', JSON.stringify(pics));
  return `${base}/datei#${String(p).replace(/\+/g, '%20')}&text=${encodeURIComponent(o.text)}`;
}

export function readFileLink(hash) {
  const p = new URLSearchParams(String(hash).replace(/^#/, '').replace(/\+/g, '%2B'));
  const one = (k, list) => (list.includes(p.get(k)) ? p.get(k) : null);
  const text = (p.get('text') || '').slice(0, 7000);
  if (!text.trim()) return null;
  const rv = (p.get('r') || '').split('_');
  const images = {};
  try {
    for (const [n, src, scale, credit] of JSON.parse(p.get('b') || '[]').slice(0, 12)) if (Number.isInteger(n) && IMAGE_SRC.test(src)) images[n] = { src, scale: Number(scale) || 0.6, credit: String(credit || '').slice(0, 160) };
  } catch {
    /* ohne Bilder */
  }
  const color = `#${p.get('f') || ''}`;
  return { text, ...(HEX.test(color) ? { color } : {}), art: one('art', ['png', 'pdf', 'goodnotes']) || 'pdf', paper: one('papier', Object.keys(PAPERS)), form: one('form', DIAGRAMS), seed: Math.min(99999, Math.max(1, parseInt(p.get('wurf'), 10) || 7)), ticket: p.get('t') || '', lang: p.get('l') === 'en' ? 'en' : 'de', regler: reglerOf(rv.length === 4 ? Object.fromEntries(Object.keys(REGLER).map((k, i) => [k, rv[i]])) : {}), images };
}
