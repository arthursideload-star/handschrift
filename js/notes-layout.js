// Foto → Handschrift: Tafel-Markup (js/board-doc.js) als Notizen in der eigenen Handschrift setzen.
//
// Jede Zeile des Markups wird mit layoutText auf einen eigenen Streifen geschrieben (Zeilen relativ zur
// Grundlinie 0) und dann Zeile für Zeile auf die Schreiblinien des Papiers gelegt – über beliebig viele
// Seiten. So wird nichts abgeschnitten: Text, der nicht passt, bricht um, und was unten nicht mehr
// passt, kommt auf die nächste Seite. Gestaltet wird nur die Darstellung (Überschriften, Stichpunkte,
// Kästen, Formeln, Tabellen, Platzhalter für Skizzen) – der Text selbst kommt unverändert aus dem Markup.

import { layoutText } from './layout.js';
import { parseMarkup, renderInline } from './board-doc.js';
import { extractMath, cleanLatex, prepareMarkup } from './mathtext.js';
import { handPath, handDot } from './diagrams.js';
import { mulberry32 } from './util.js';

const HEADING_SCALE = [1.3, 1.15, 1.0];
const TABLE_SCALE = 0.85; // etwas kleiner, damit zwischen den Tabellenzeilen Platz für die Linien bleibt

const move = (s, dx, dy) => {
  const o = new Array(s.length);
  for (let i = 0; i < s.length; i += 3) {
    o[i] = s[i] + dx;
    o[i + 1] = s[i + 1] + dy;
    o[i + 2] = s[i + 2];
  }
  if (s.color) o.color = s.color;
  if (s.ghost) o.ghost = true;
  return o;
};
const inkCount = (t) => {
  let n = 0;
  for (const c of t) if (c.trim()) n++;
  return n;
};

/** Zeichen mit Tinte, auch in Brüchen und Wurzeln. */
const inkOf = ({ text, atoms }) =>
  inkCount(text) + (atoms || []).reduce((n, a) => n - 1 + inkOf(a.a) + (a.b ? inkOf(a.b) : 0) + (a.n ? inkOf(a.n) : 0), 0);
/** Eine Textstelle: Brüche und Wurzeln heraus, dann die Stile des Markups. */
function inline(text, opts) {
  const { text: t, atoms } = extractMath(text);
  return { ...renderInline(cleanLatex(t), opts), atoms };
}

/**
 * @param {string} markup  Tafel-Markup
 * @param {object} font    eigene Schrift { glyphs, cursive? }
 * @param {object} o       { page:{w,h}, geo:{spacing,left,right,bottom,firstBaseline}, capHeight, messiness(0..1),
 *                           slant, letterSpacing, wordSpacing, seed, cursive, markUnsure? (Standard true), fallback? (Beispielschrift, s. layout.js),
 *                           formulaAlign? ('center' | 'left'), images? { [n]: { ratio: Höhe/Breite, scale: 0…1 der Textbreite } } }
 * @returns {{ pages:{strokes:number[][], images?:{n,x,y,w,h}[]}[], missing:Set<string>, substituted:Set<string>, sampled:Set<string>, lines:number,
 *             stats:{ chars:number, placed:number, unsure:number, blocks:number } }}
 *   stats.chars = Zeichen mit Tinte im Text, stats.placed = davon in Handschrift gesetzt
 *   (Rest = fehlende Glyphen, stehen in `missing`)
 */
export function layoutNotes(markup, font, o) {
  const geo = o.geo;
  const sp = geo.spacing;
  const cap = o.capHeight;
  const m = o.messiness ?? 0.35;
  const rng = mulberry32(((o.seed || 1) * 2654435761) >>> 0);
  const blocks = parseMarkup(prepareMarkup(markup));
  const missing = new Set();
  const substituted = new Set();
  const sampled = new Set();
  const stats = { chars: 0, placed: 0, unsure: 0, blocks: blocks.length };
  let calls = 0;
  let lineCount = 0;

  // ---- Schreiblinien: Seite für Seite von firstBaseline bis bottom
  const first = geo.firstBaseline;
  const perPage = Math.max(1, Math.floor((geo.bottom - first) / sp + 1e-6) + 1);
  const pages = [{ strokes: [] }];
  let pageIdx = 0;
  let slot = 0;
  const baseline = (s = slot) => first + s * sp;
  const free = () => perPage - slot;
  const newPage = () => {
    pages.push({ strokes: [] });
    pageIdx++;
    slot = 0;
  };
  /** k Zeilen sollen zusammen bleiben: lieber neue Seite (wenn sie dort überhaupt passen). */
  const keep = (k) => {
    if (free() <= 0 || (slot > 0 && free() < k && k <= perPage)) newPage();
  };
  const draw = (strokes, page = pageIdx) => {
    for (const s of strokes) if (s && s.length >= 3) pages[page].strokes.push(s);
  };
  const line = (pts, mm = m) => handPath(pts, rng, mm * 0.6);

  // ---- Text eines Elements auf einen Streifen setzen (Zeilen mit y = k · spacing)
  function strip(text, left, right, { scale = 1, align = 'left', jitter = 1, display = false } = {}) {
    const r = inline(text, { markUnsure: o.markUnsure !== false });
    stats.unsure += r.unsure;
    stats.chars += inkOf(r);
    if (!r.text.trim()) return [];
    const c = cap * scale;
    const res = layoutText(r.text, font, {
      page: o.page,
      geo: { spacing: sp, left, right: Math.max(left + c * 2.5, right), bottom: Infinity, firstBaseline: 0 },
      capHeight: c,
      messiness: m,
      slant: o.slant || 0,
      letterSpacing: o.letterSpacing ?? 1,
      wordSpacing: o.wordSpacing ?? 1,
      seed: ((o.seed || 1) + ++calls * 7919) >>> 0,
      cursive: !!o.cursive,
      styles: r.styles,
      atoms: r.atoms,
      symbols: true,
      fallback: o.fallback,
      align,
      display,
      indentJitter: jitter,
    });
    res.missing.forEach((ch) => missing.add(ch));
    res.substituted.forEach((ch) => substituted.add(ch));
    res.sampled.forEach((ch) => sampled.add(ch));
    stats.placed += res.placed;
    return res.rows;
  }

  /** Breite eines Texts in einer Zeile (zum Bemessen von Tabellenspalten; zählt nicht mit). */
  function measure(text, scale) {
    const r = inline(text, { markUnsure: o.markUnsure !== false });
    if (!r.text.trim()) return 0;
    const res = layoutText(r.text, font, {
      page: o.page,
      geo: { spacing: sp, left: 0, right: 1e7, bottom: Infinity, firstBaseline: 0 },
      capHeight: cap * scale,
      messiness: m,
      slant: o.slant || 0,
      letterSpacing: o.letterSpacing ?? 1,
      wordSpacing: o.wordSpacing ?? 1,
      seed: 1,
      cursive: !!o.cursive,
      styles: r.styles,
      atoms: r.atoms,
      symbols: true,
      fallback: o.fallback,
      indentJitter: 0,
    });
    return res.rows.reduce((a, row) => Math.max(a, row.x1), 0);
  }

  /** Eine Streifen-Zeile auf die nächste Schreiblinie legen. */
  function place(row) {
    const up = row?.up || 0;
    if (free() <= up) newPage();
    slot += up; // Platz über einer hohen Formel
    const y = baseline();
    if (row) draw(row.strokes.map((s) => move(s, 0, y - row.y)));
    const at = { page: pageIdx, slot, y, y0: y - up * sp, y1: y + (row?.down || 0) * sp };
    slot += 1 + (row?.down || 0);
    lineCount += 1 + up + (row?.down || 0);
    return at;
  }

  /** Rahmen um Zeilen (je Seite ein Stück; offene Kanten an Seitenumbrüchen). dashed → Skizzen-Platzhalter */
  function frame(spots, x0, x1, { dashed = false, top = cap + 0.2 * sp, bottom = 0.34 * sp } = {}) {
    if (!spots.length) return;
    const byPage = new Map();
    for (const s of spots) {
      const p = byPage.get(s.page) || { y0: s.y0, y1: s.y1 };
      p.y0 = Math.min(p.y0, s.y0);
      p.y1 = Math.max(p.y1, s.y1);
      byPage.set(s.page, p);
    }
    const keys = [...byPage.keys()];
    keys.forEach((pg, i) => {
      const { y0, y1 } = byPage.get(pg);
      const ya = y0 - top, yb = y1 + bottom;
      const segs = [
        [[x0, ya], [x0, yb]],
        [[x1, ya], [x1, yb]],
      ];
      if (i === 0) segs.push([[x0 - 0.6, ya], [x1 + 0.4, ya]]);
      if (i === keys.length - 1) segs.push([[x0 - 0.3, yb], [x1 + 0.6, yb]]);
      const out = [];
      for (const [a, b] of segs) {
        if (!dashed) {
          out.push(line([a, b]));
          continue;
        }
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.round(len / 4));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 0.55) / n;
          out.push(line([[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]], 0.15));
        }
      }
      draw(out, pg);
    });
  }

  // ---- Elemente
  const IND = cap * 1.7; // Einrückung je Ebene

  /** Text-, Stichpunkt- oder Nummernzeile; gibt die belegten Schreiblinien zurück. */
  function item(it, left, right) {
    const ind = left + it.level * IND;
    let textX = ind;
    let label = null;
    if (it.kind === 'bullet') textX = ind + cap * 1.05;
    else if (it.kind === 'number') {
      label = strip(it.label, ind, right, { jitter: 0.15 })[0] || null;
      const lw = label ? label.x1 - ind : cap;
      textX = ind + Math.max(cap * 1.5, lw + cap * 0.5);
    }
    const rows = strip(it.text, textX, right, { jitter: it.kind === 'text' && !it.level ? 1 : 0.35 });
    if (!rows.length && !label && it.kind === 'text') return [];
    const spots = [];
    (rows.length ? rows : [null]).forEach((row, i) => {
      const at = place(row);
      spots.push(at);
      if (i) return;
      if (it.kind === 'bullet') {
        const cy = at.y - cap * 0.3;
        draw(it.level ? [line([[ind + cap * 0.05, cy], [ind + cap * 0.55, cy + (rng() - 0.5) * 0.3]], 0.2)] : handDot(ind + cap * 0.3, cy, cap * 0.085, rng));
      } else if (label) draw(label.strokes.map((s) => move(s, 0, at.y - label.y)));
    });
    return spots;
  }

  function heading(b) {
    const scale = HEADING_SCALE[b.level - 1] || 1;
    const rows = strip(b.text, geo.left, geo.right, { scale, jitter: 0.3 });
    keep(Math.min(perPage, rows.length + 1)); // nie allein als letzte Zeile der Seite
    for (const row of rows) {
      const at = place(row);
      const uy = at.y + cap * scale * 0.2;
      draw([line([[row.x0 - cap * 0.1, uy], [row.x1 + cap * 0.15, uy + (rng() - 0.5) * 0.4]])], at.page);
    }
  }

  function box(b) {
    const x0 = geo.left + cap * 0.15, x1 = geo.right - cap * 0.15;
    const left = geo.left + cap * 0.75, right = geo.right - cap * 0.75;
    keep(Math.min(perPage, b.items.length, 3));
    const spots = b.items.flatMap((it) => item(it, left, right));
    frame(spots, x0, x1);
  }

  function formula(b) {
    const sets = b.lines.map((l) => strip(l.text, geo.left + cap, geo.right - cap, { align: o.formulaAlign || 'center', jitter: 0.15, display: true }));
    const need = (r) => r.reduce((a, row) => a + 1 + (row.up || 0) + (row.down || 0), 0);
    keep(Math.min(perPage, sets.reduce((a, r) => a + Math.max(1, need(r)), 0)));
    for (const rows of sets) for (const row of rows.length ? rows : [null]) place(row);
  }

  /** Bild am linken Rand, auf ganzen Schreiblinien; die Beschriftung steht von Hand darunter. */
  function image(b) {
    const im = o.images?.[b.n];
    if (!im) return;
    const maxH = Math.max(1, perPage - 1) * sp;
    let w = (geo.right - geo.left) * Math.min(1, Math.max(0.15, im.scale || 0.6));
    let h = w * im.ratio;
    if (h > maxH) [w, h] = [(w * maxH) / h, maxH];
    const rows = Math.ceil((h + 0.55 * sp) / sp);
    const caption = b.caption ? strip(b.caption, geo.left, geo.right, { scale: 0.85, jitter: 0.2 }) : [];
    keep(Math.min(perPage, rows + caption.length));
    (pages[pageIdx].images ||= []).push({ n: b.n, x: geo.left, y: baseline() - sp + 0.4 * sp, w, h });
    slot += rows;
    lineCount += rows;
    for (const row of caption) place(row);
  }

  function sketch(b) {
    const x0 = geo.left + cap * 0.15, x1 = geo.right - cap * 0.15;
    const left = geo.left + cap * 0.9, right = geo.right - cap * 0.9;
    const title = strip(`Skizze${b.title ? `: ${b.title}` : ''} (siehe Foto)`, left, right, { jitter: 0.2 });
    const labels = b.labels.length ? strip(b.labels.join(' · '), left, right, { jitter: 0.2 }) : [];
    keep(Math.min(perPage, title.length + labels.length));
    const spots = [...title, ...labels].map((row) => place(row));
    frame(spots, x0, x1, { dashed: true });
  }

  function table(b) {
    const cols = b.rows[0]?.length || 0;
    if (!cols) return;
    const tcap = cap * TABLE_SCALE;
    const pad = tcap * 0.45;
    const W = geo.right - geo.left;
    // Spaltenbreiten aus den gemessenen Textbreiten: natürliche Breite, wenn alles passt, sonst so verteilt,
    // dass möglichst kein Wort getrennt werden muss
    const slack = 2 * pad + tcap * 0.4;
    const longestWord = (t) => (t || '').split(/\s+/).reduce((a, w) => (w.length > a.length ? w : a), '');
    const nat = Array.from({ length: cols }, (_, c) => Math.max(tcap * 2, ...b.rows.map((r) => measure(r[c] || '', TABLE_SCALE) + slack)));
    const minW = Array.from({ length: cols }, (_, c) => Math.min(nat[c], Math.max(tcap * 2.2, ...b.rows.map((r) => measure(longestWord(r[c]), TABLE_SCALE) + slack))));
    let widths = nat;
    const sumNat = nat.reduce((a, v) => a + v, 0);
    if (sumNat > W) {
      const sumMin = minW.reduce((a, v) => a + v, 0);
      if (sumMin >= W) widths = minW.map((v) => (v * W) / sumMin);
      else {
        const extra = nat.map((v, c) => Math.max(0, v - minW[c]));
        const sumExtra = extra.reduce((a, v) => a + v, 0) || 1;
        widths = minW.map((v, c) => v + ((W - sumMin) * extra[c]) / sumExtra);
      }
    }
    const xs = [geo.left];
    for (const w of widths) xs.push(xs[xs.length - 1] + w);
    // Zellen setzen
    const laid = b.rows.map((r) => r.map((cell, c) => strip(cell, xs[c] + pad, xs[c + 1] - pad, { scale: TABLE_SCALE, jitter: 0.2 }).flatMap((row) => [...Array(row.up || 0).fill(null), row, ...Array(row.down || 0).fill(null)])));
    const heights = laid.map((cells) => Math.max(1, ...cells.map((rows) => rows.length)));
    const bands = []; // je Tabellenzeile: { page, y0 (erste Grundlinie), y1 (letzte), header }
    laid.forEach((cells, ri) => {
      const h = heights[ri];
      // Zeile zusammenhalten, Kopfzeile mit der ersten Datenzeile (sehr hohe Zeilen laufen über die Seite weiter)
      keep(Math.min(perPage, h + (ri === 0 && b.header && laid.length > 1 ? heights[1] : 0)));
      let startPage = pageIdx, y0 = null, y1 = null;
      for (let k = 0; k < h; k++) {
        if (free() <= 0) {
          if (y0 != null) bands.push({ page: startPage, y0, y1, header: b.header && ri === 0, open: true });
          newPage();
          startPage = pageIdx;
          y0 = null;
        }
        const y = baseline();
        for (const rows of cells) if (rows[k]) draw(rows[k].strokes.map((s) => move(s, 0, y - rows[k].y)));
        if (y0 == null) y0 = y;
        y1 = y;
        slot++;
        lineCount++;
      }
      bands.push({ page: startPage, y0, y1, header: b.header && ri === 0 });
    });
    // Linien je Seite: oben, zwischen den Zeilen, unten, senkrechte Spaltengrenzen
    const top = tcap + 0.2 * sp, bottom = 0.36 * sp;
    const byPage = new Map();
    for (const band of bands) {
      if (!byPage.has(band.page)) byPage.set(band.page, []);
      byPage.get(band.page).push(band);
    }
    for (const [pg, list] of byPage) {
      const yTop = list[0].y0 - top;
      const yBot = list[list.length - 1].y1 + bottom;
      const out = [line([[xs[0] - 0.5, yTop], [xs[cols] + 0.5, yTop]])];
      list.forEach((band, i) => {
        const yb = i < list.length - 1 ? band.y1 + bottom : yBot;
        out.push(line([[xs[0] - 0.4, yb], [xs[cols] + 0.6, yb]]));
        if (band.header && i < list.length - 1) out.push(line([[xs[0], yb + 0.7], [xs[cols], yb + 0.7]], 0.2));
      });
      for (const x of xs) out.push(line([[x, yTop - 0.3], [x, yBot + 0.4]], 0.4));
      draw(out, pg);
    }
  }

  // ---- Blöcke der Reihe nach
  // Kästen, Tabellen und Skizzen bekommen eine Leerzeile davor und danach (sonst berühren sich Rahmen und Text)
  const FRAMED = new Set(['box', 'table', 'sketch']);
  let prev = null;
  let gapAfter = false;
  for (const b of blocks) {
    if (b.type !== 'blank' && slot > 0 && free() > 0 && (gapAfter || (FRAMED.has(b.type) && prev && prev !== 'blank' && prev !== 'rule'))) slot++;
    gapAfter = false;
    switch (b.type) {
      case 'blank':
        if (slot > 0 && free() > 0 && prev !== 'blank') slot++;
        break;
      case 'rule':
        if (slot > 0) {
          if (free() <= 0) newPage();
          else {
            const y = baseline() - sp * 0.35;
            draw([line([[geo.left + cap, y], [geo.right - cap, y + (rng() - 0.5) * 0.6]])]);
            slot++;
          }
        }
        break;
      case 'heading':
        heading(b);
        break;
      case 'lines':
        for (const it of b.items) item(it, geo.left, geo.right);
        break;
      case 'box':
        box(b);
        break;
      case 'formula':
        formula(b);
        break;
      case 'table':
        table(b);
        break;
      case 'sketch':
        sketch(b);
        break;
      case 'image':
        image(b);
        break;
    }
    if (FRAMED.has(b.type)) gapAfter = true;
    prev = b.type;
  }
  // leere Seiten am Ende (nach einem Umbruch ohne Inhalt) weglassen
  while (pages.length > 1 && !pages[pages.length - 1].strokes.length && !pages[pages.length - 1].images) pages.pop();
  return { pages, missing, substituted, sampled, lines: lineCount, stats };
}
