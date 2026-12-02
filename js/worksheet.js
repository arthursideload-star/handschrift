// Arbeitsblatt-Modus, reine Logik (ohne Browser, deshalb testbar):
//  1. Textzeilen eines Blattes zusammensetzen (aus PDF-Text oder Foto-Erkennung)
//  2. Aufgabennummern auf dem Blatt finden ("1.", "Aufgabe 2", "3a)", "1.2", Nummernspalte …)
//  3. Je Aufgabe das Antwortfeld bestimmen: Lücken im Text, Schreiblinien, Kästen, Tabellenzellen,
//     Ankreuzkästchen oder freier Platz (ohne Bilder und Text) – aus Text und Seitenbild (ws-scan.js)
//  4. Die ChatGPT-Antwort in Antworten je Aufgabe zerlegen und zuordnen
//  5. Jede Antwort mit der eigenen Handschrift ins Feld setzen (layoutText): auf den Linien, in der
//     Größe passend zum Blatt
//
// Einheiten: Zeilen/Felder in pt (PDF-Punkte, y wächst nach unten, Ursprung oben links),
// Ergebnis-Striche in mm.

import { layoutText } from './layout.js';
import { normalizeText } from './charset.js';
import { bbox, wobble } from './geom.js';
import { mulberry32 } from './util.js';
import { occCount, freeRightOf } from './ws-scan.js';

export const PT_MM = 72 / 25.4;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const BOX_GLYPHS = /[☐□▢❑❒◻⬜]/;

// ------------------------------------------------------------------ 1. Zeilen
/**
 * items: [{ str, x0, y0, x1, y1 }] (pt, oben links) → Zeilen in Lesereihenfolge.
 * Stücke derselben Höhe mit großem Abstand (Spalten, „Name: … Datum: …“) werden getrennte Zeilen.
 */
export function groupLines(items) {
  const its = items
    .filter((i) => i.str && i.str.trim() && Number.isFinite(i.x0) && Number.isFinite(i.y0))
    .map((i) => ({ ...i, h: Math.max(1, i.y1 - i.y0), cy: (i.y0 + i.y1) / 2 }))
    .sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  const rows = [];
  for (const it of its) {
    const row = rows.find((r) => Math.abs(r.cy - it.cy) < 0.5 * Math.max(r.h, it.h));
    if (row) {
      row.items.push(it);
      row.cy = row.items.reduce((a, b) => a + b.cy, 0) / row.items.length;
      row.h = Math.max(row.h, it.h);
    } else rows.push({ items: [it], cy: it.cy, h: it.h });
  }
  const lines = [];
  for (const r of rows) {
    const parts = r.items.sort((a, b) => a.x0 - b.x0);
    const h = median(parts.map((p) => p.h));
    // in Spalten trennen (sehr großer Abstand)
    const groups = [[parts[0]]];
    for (let k = 1; k < parts.length; k++) {
      const prev = groups[groups.length - 1];
      if (parts[k].x0 - prev[prev.length - 1].x1 > Math.max(5.5 * h, 60)) groups.push([parts[k]]);
      else prev.push(parts[k]);
    }
    for (const g of groups) lines.push(makeLine(g));
  }
  return lines.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

function makeLine(parts) {
  const h = median(parts.map((p) => p.h));
  let text = '';
  const spans = []; // Textposition je Teil, um x an einer Zeichenstelle zu finden
  let prev = null;
  for (const p of parts) {
    if (prev && p.x0 - prev.x1 > 0.18 * h && !/\s$/.test(text)) text += ' ';
    spans.push({ at: text.length, x0: p.x0, x1: p.x1, len: p.str.length });
    text += p.str;
    prev = p;
  }
  return {
    text: text.replace(/\s+/g, ' ').trim(),
    raw: text,
    spans,
    parts: parts.map((p) => ({ str: p.str, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1 })),
    x0: Math.min(...parts.map((p) => p.x0)),
    x1: Math.max(...parts.map((p) => p.x1)),
    y0: Math.min(...parts.map((p) => p.y0)),
    y1: Math.max(...parts.map((p) => p.y1)),
    h,
  };
}

/** x-Position im Zeilentext ab Zeichenstelle `off` (in line.raw) */
function xAtOffset(line, off) {
  const span = [...line.spans].reverse().find((s) => s.at <= off);
  if (!span) return line.x0;
  const x1 = span.x1 ?? (line.spans.find((s) => s.at > span.at) || { x0: line.x1 }).x0;
  const len = span.len ?? Math.max(1, line.raw.length - span.at);
  return span.x0 + ((x1 - span.x0) * Math.min(len, off - span.at)) / Math.max(1, len);
}

/** Zeichen der Zeile mit geschätzter x-Mitte: [{ ch, x }] */
function charsOf(line) {
  const out = [];
  let prev = null;
  for (const p of line.parts || [{ str: line.raw, x0: line.x0, x1: line.x1 }]) {
    // Abstand zwischen zwei Stücken = Leerzeichen (wie in makeLine)
    if (prev && p.x0 - prev.x1 > 0.18 * line.h && out.length && out[out.length - 1].ch !== ' ' && !/^\s/.test(p.str)) out.push({ ch: ' ', x: (prev.x1 + p.x0) / 2 });
    const n = p.str.length;
    for (let i = 0; i < n; i++) out.push({ ch: p.str[i], x: p.x0 + ((p.x1 - p.x0) * (i + 0.5)) / Math.max(1, n) });
    prev = p;
  }
  return out;
}

const hasLetters = (t) => /[A-Za-zÄÖÜäöüß]{2}/.test(t);

/**
 * Texterkennung liest leere Lücken, Schreiblinien und Kästchen oft als „Wörter“ („ALL“, „— ——“, „O“).
 * Wörter, durch deren Mitte eine erkannte Linie läuft oder die in einem kleinen Kästchen stehen, fliegen raus.
 */
export function dropOcrNoise(lines, scan) {
  if (!scan) return lines;
  const segs = scan.hsegs.filter((s) => s.x1 - s.x0 >= 14);
  const boxes = scan.cells.filter((c) => c.x1 - c.x0 <= 24 && c.y1 - c.y0 <= 24);
  const items = [];
  let dropped = 0;
  for (const l of lines) {
    for (const p of l.parts) {
      const y0 = p.y0 ?? l.y0, y1 = p.y1 ?? l.y1, h = Math.max(1, y1 - y0), w = Math.max(1, p.x1 - p.x0);
      const onLine = segs.some((s) => s.y > y0 + 0.3 * h && s.y < y1 + 0.15 * h && Math.min(s.x1, p.x1) - Math.max(s.x0, p.x0) > 0.55 * w);
      const inBox = boxes.some((c) => Math.min(c.x1, p.x1) - Math.max(c.x0, p.x0) > 0.5 * w && Math.min(c.y1, y1) - Math.max(c.y0, y0) > 0.5 * h);
      if (onLine || inBox) {
        dropped++;
        continue;
      }
      items.push({ str: p.str, x0: p.x0, x1: p.x1, y0, y1 });
    }
  }
  return dropped ? groupLines(items) : lines;
}

/** Schriftgröße des gedruckten Textes (pt), aus der Höhe der Textzeilen */
export function printedSize(pages) {
  const hs = [];
  // ganze Zeilenhöhe (Oberlänge bis Unterlänge): bei erkannten Fotos ist die Höhe einzelner Wörter zu klein
  for (const pg of pages) for (const l of pg.lines) if (hasLetters(l.text) && l.text.length > 6) hs.push(pg.ocr ? (l.y1 - l.y0) / 1.06 : l.h / 1.02);
  return hs.length ? clamp(median(hs), 7, 28) : 11.5;
}

// ------------------------------------------------------------------ 2. Aufgaben finden
const WORD = '(?:Aufgabe|Aufg\\.?|Teilaufgabe|Übung|Frage|Task|Exercise|Nr\\.?|A(?=\\s?\\d))';
const RE_WORD = new RegExp(`^${WORD}\\s*(\\d{1,2})(?:\\.(\\d{1,2})(?!\\d))?\\s*(?:([a-z])(?:\\)|(?=[\\s:.)]|$)))?\\s*[:.)\\-–]?\\s*`, 'i');
const RE_DOTNUM = /^(\d{1,2})\.(\d{1,2})\.?(?=\s|$)\s*/;
const RE_NUM_SUB = /^(\d{1,2})\s*([a-z])\s*[).]\s*/;
const RE_NUM = /^\(?(\d{1,2})\s*[.)]\s*(?=\S)/;
const RE_NUM_ONLY = /^\(?(\d{1,2})\s*[.)]?\s*$/;
const RE_SUB = /^\(?([a-z])\)\s*|^([a-z])\.\s+(?=\S)/;
const RE_WRITE_LINE = /^[\s_.·…\-–—=]{4,}$/;

export const isWriteLine = (t) => RE_WRITE_LINE.test(t) && /[_.\-–—·…=]{3,}/.test(t);

function candidateOf(line, pageW) {
  const t = line.text;
  if (!t || isWriteLine(t) || line.x0 > pageW * 0.45) return null;
  let m;
  const c = (main, dot, sub, len, w) => ({ main, dot, sub: sub ? sub.toLowerCase() : '', textX: lineTextX(line, len), w });
  if ((m = t.match(RE_WORD))) return c(+m[1], m[2] ? +m[2] : null, m[3], m[0].length, 1.25);
  if ((m = t.match(RE_DOTNUM))) return c(+m[1], +m[2], '', m[0].length, 1);
  if ((m = t.match(RE_NUM_SUB))) return c(+m[1], null, m[2], m[0].length, 1);
  if ((m = t.match(RE_NUM))) return c(+m[1], null, '', m[0].length, 1);
  if (CIRCLED.includes(t[0])) return c(CIRCLED.indexOf(t[0]) + 1, null, '', 1, 1);
  if ((m = t.match(RE_NUM_ONLY))) return { ...c(+m[1], null, '', m[0].length, 0.8), only: true };
  // Nummernspalte: „1      Was bedeutet …“ (Ziffer allein, Text weit rechts daneben)
  const p = line.parts;
  if (p && p.length > 1 && /^\(?\d{1,2}\)?$/.test(p[0].str.trim()) && p[1].x0 - p[0].x1 > 0.5 * line.h) {
    return { main: +p[0].str.replace(/\D/g, ''), dot: null, sub: '', textX: p[1].x0, w: 0.9 };
  }
  return null;
}

// Gültiger Übergang in der Aufgabenfolge (→ Strafpunkte, oder null)
function step(a, b) {
  if (b.main === a.main + 1 && (b.dot == null || b.dot === 1) && (!b.sub || b.sub === 'a')) return 0;
  if (b.main === a.main + 2 && b.dot == null && !b.sub && a.dot == null) return 0.6;
  if (b.main === a.main && a.dot != null && b.dot === a.dot + 1) return 0;
  if (b.main === a.main && b.sub && LETTERS.indexOf(b.sub) === LETTERS.indexOf(a.sub || '`') + 1 && a.dot == null && b.dot == null) return 0;
  return null;
}

/** Findet Aufgabenanfänge. pages: [{ lines }] → [{ id, main, sub, page, line, textX }] in Lesereihenfolge */
export function detectAnchors(pages) {
  const cands = [];
  pages.forEach((pg, pi) => {
    const pageW = pg.wPt || 595;
    pg.lines.forEach((line, li) => {
      const c = candidateOf(line, pageW);
      if (c && c.main >= 1) cands.push({ ...c, page: pi, line: li, x0: line.x0 });
    });
  });
  // längste stimmige Folge (1, 2, 3 … oder 4, 5, 6 … oder 1.1, 1.2, 2.1 …) in derselben Spalte
  const n = cands.length;
  const best = new Array(n).fill(-Infinity), from = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const ci = cands[i];
    const own = ci.w - 0.002 * ci.x0 - (ci.only ? 0.1 : 0);
    best[i] = own + ((ci.main === 1 && (ci.dot == null || ci.dot === 1)) || (ci.sub === 'a' && ci.main === 1) ? 0.3 : 0);
    for (let j = 0; j < i; j++) {
      const pen = step(cands[j], ci);
      if (pen == null) continue;
      const col = Math.abs(cands[j].x0 - ci.x0) > 14 && cands[j].page === ci.page ? 0.8 : 0;
      const v = best[j] + own - pen - col;
      if (v > best[i]) (best[i] = v), (from[i] = j);
    }
  }
  let end = -1;
  for (let i = 0; i < n; i++) if (end < 0 || best[i] > best[end]) end = i;
  const chain = [];
  for (let i = end; i >= 0; i = from[i]) chain.unshift(cands[i]);
  // eine einzelne Zahl ohne Punkt („2“) ist keine Aufgabe
  if (chain.length === 1 && chain[0].w < 1) chain.length = 0;
  const anchors = chain.map((c) => ({ id: idOf(c), main: c.main, sub: c.dot != null ? String(c.dot) : c.sub, page: c.page, line: c.line, textX: c.textX }));
  // Teilaufgaben „a)“, „b)“ unter einer Aufgabe
  const out = [];
  const key = (a) => a.page * 1e5 + pages[a.page].lines[a.line].y0;
  const sorted = [...anchors].sort((a, b) => key(a) - key(b));
  sorted.forEach((a, k) => {
    out.push(a);
    if (/\d$/.test(a.id) && a.sub) return; // 1.1-Stil hat keine Buchstaben darunter
    const stop = sorted[k + 1] ? key(sorted[k + 1]) : Infinity;
    let want = a.sub && !/\d/.test(a.sub) ? LETTERS[LETTERS.indexOf(a.sub) + 1] : 'a';
    const colX = pages[a.page].lines[a.line].x0;
    for (let pi = a.page; pi < pages.length; pi++) {
      const lines = pages[pi].lines;
      for (let li = pi === a.page ? a.line + 1 : 0; li < lines.length; li++) {
        const l = lines[li];
        if (pi * 1e5 + l.y0 >= stop) break;
        if (l.x0 < colX - 6 || l.x0 > (pages[pi].wPt || 595) * 0.5) continue;
        const m = l.text.match(RE_SUB);
        if (m && (m[1] || m[2]) === want) {
          out.push({ id: `${a.main}${want}`, main: a.main, sub: want, page: pi, line: li, textX: lineTextX(l, m[0].length) });
          want = LETTERS[LETTERS.indexOf(want) + 1];
        }
      }
    }
  });
  return fillGaps(out.sort((a, b) => key(a) - key(b)), pages);
}

const idOf = (c) => (c.dot != null ? `${c.main}.${c.dot}` : `${c.main}${c.sub || ''}`);

// Foto-Erkennung liest Ziffern manchmal falsch („4.“ statt „1.“). Steht in der Anker-Spalte eine Zeile
// wie „4. Wann begann …“ genau dort, wo laut Nummernfolge eine Aufgabe fehlt, wird sie mit der fehlenden
// Nummer ergänzt.
const RE_CAND = /^[A-Za-z0-9|]{1,2}\s*[.)]\s*\S/;
function fillGaps(anchors, pages) {
  const mains = anchors.filter((a) => !a.sub);
  if (!mains.length) return anchors;
  const xs = mains.map((a) => pages[a.page].lines[a.line].x0).sort((p, q) => p - q);
  const colX = xs[Math.floor(xs.length / 2)];
  const have = new Set(anchors.map((a) => `${a.page}:${a.line}`));
  const pos = (pi, li) => pi * 1e5 + pages[pi].lines[li].y0;
  const cands = [];
  pages.forEach((pg, pi) =>
    pg.lines.forEach((l, li) => {
      if (have.has(`${pi}:${li}`) || isWriteLine(l.text) || !RE_CAND.test(l.text)) return;
      if (Math.abs(l.x0 - colX) > Math.max(10, (pg.wPt || 595) * 0.02)) return;
      cands.push({ pi, li, at: pos(pi, li), len: (l.text.match(/^[A-Za-z0-9|]{1,2}\s*[.)]\s*/) || [''])[0].length });
    }),
  );
  if (!cands.length) return anchors;
  const sorted = [...mains].sort((a, b) => pos(a.page, a.line) - pos(b.page, b.line));
  const added = [];
  for (let i = 0; i <= sorted.length; i++) {
    const lo = i ? pos(sorted[i - 1].page, sorted[i - 1].line) : -Infinity;
    const hi = i < sorted.length ? pos(sorted[i].page, sorted[i].line) : Infinity;
    const between = cands.filter((c) => c.at > lo && c.at < hi);
    const from = i ? sorted[i - 1].main + 1 : 1;
    const to = i < sorted.length ? sorted[i].main - 1 : from - 1; // hinter der letzten Aufgabe: nichts erraten
    if (between.length && between.length === to - from + 1) {
      between.forEach((c, k) => {
        const line = pages[c.pi].lines[c.li];
        added.push({ id: String(from + k), main: from + k, sub: '', page: c.pi, line: c.li, textX: lineTextX(line, c.len) });
      });
    }
  }
  return [...anchors, ...added].sort((a, b) => pos(a.page, a.line) - pos(b.page, b.line));
}

function lineTextX(line, len) {
  // trimmed text offset → raw offset (führende Leerzeichen sind bereits abgeschnitten)
  const lead = line.raw.length - line.raw.trimStart().length;
  let off = lead + len;
  while (off < line.raw.length && /\s/.test(line.raw[off])) off++;
  const x = xAtOffset(line, off);
  return Math.max(x, line.x0 + 0.6 * line.h);
}

// ------------------------------------------------------------------ 3. Felder
// Linien aus dem Seitenbild (scan.hsegs) oder – ohne Bild – aus Unterstrichen im Text.
function writeSegments(page) {
  const out = [];
  const scan = page.scan;
  const cells = scan ? scan.cells : [];
  const border = (s) => cells.some((c) => (Math.abs(c.y0 - s.y) < 2.5 || Math.abs(c.y1 - s.y) < 2.5) && Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0) > 0.6 * Math.min(c.x1 - c.x0, s.x1 - s.x0));
  // Liegen Buchstaben auf der „Linie“, ist es ein Stück Schrift (z. B. die Unterkanten runder Buchstaben)
  const throughText = (s) =>
    page.lines.some((l) => s.y > l.y0 - 1 && s.y < l.y1 + 1 && l.x1 > s.x0 && l.x0 < s.x1 && charsOf(l).filter((c) => c.x > s.x0 + 2 && c.x < s.x1 - 2 && !/[\s_.…·\-–—]/.test(c.ch)).length >= 2);
  if (scan) {
    for (const s of scan.hsegs) {
      if (s.x1 - s.x0 < 20 || s.above > 0.35 || border(s) || throughText(s)) continue;
      out.push({ x0: s.x0, x1: s.x1, y: s.y, src: 'scan' });
    }
  }
  // Unterstriche/Punkte im Text („_____“, „Antwort: ______“, „im Jahr ____ begann“)
  for (const l of page.lines) {
    const ch = charsOf(l);
    let s = -1;
    for (let i = 0; i <= ch.length; i++) {
      const on = i < ch.length && /[_…]/.test(ch[i].ch) || (i < ch.length && ch[i].ch === '.' && ((ch[i + 1] && ch[i + 1].ch === '.') || (ch[i - 1] && ch[i - 1].ch === '.')));
      if (on && s < 0) s = i;
      if (!on && s >= 0) {
        if (i - s >= 4) {
          const x0 = ch[s].x - 2, x1 = ch[i - 1].x + 2;
          const y = /_/.test(ch[s].ch) ? l.y1 - 0.12 * l.h : l.y1 - 0.24 * l.h;
          if (x1 - x0 >= 16 && !out.some((o) => Math.abs(o.y - y) < 4 && Math.min(o.x1, x1) - Math.max(o.x0, x0) > 0.5 * (x1 - x0))) out.push({ x0, x1, y, src: 'text' });
        }
        s = -1;
      }
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
}

// Liegt die Linie in einer Textzeile? → Lücke (Text davor UND danach, oder Satzende) oder Linie mit Beschriftung („Antwort:“)
function classifySegment(seg, lines, contentW) {
  for (const l of lines) {
    if (seg.y < l.y0 - 1 || seg.y > l.y1 + 0.45 * l.h) continue;
    if (l.x1 < seg.x0 - 30 || l.x0 > seg.x1 + 30) continue;
    const ch = charsOf(l).filter((c) => !/[\s_.…·]/.test(c.ch));
    const left = ch.filter((c) => c.x < seg.x0 + 1);
    const right = ch.filter((c) => c.x > seg.x1 - 1);
    const leftNear = left.filter((c) => c.x > seg.x0 - 60);
    if (!left.length && !right.length) continue;
    if (right.length && right.some((c) => c.x < seg.x1 + 40)) return { kind: 'blank', line: l, left: left.map((c) => c.ch).join(''), right: right.map((c) => c.ch).join('') };
    if (leftNear.length) {
      const leftText = textBefore(l, seg.x0);
      const long = seg.x1 - seg.x0 > 0.35 * contentW;
      if (/:\s*$/.test(leftText) || (long && leftText.split(/\s+/).length <= 3)) return { kind: 'line', label: leftText.trim(), line: l };
      return { kind: 'blank', line: l, left: leftText, right: '' };
    }
  }
  return { kind: 'line' };
}

function textBefore(l, x) {
  return charsOf(l).filter((c) => c.x < x).map((c) => c.ch).join('').replace(/[_.…]{2,}.*$/, '').trimEnd();
}
function textAfter(l, x) {
  return charsOf(l).filter((c) => c.x > x).map((c) => c.ch).join('').replace(/^[_.…\s]+/, '').trimStart();
}

// freie Höhe über einer Linie/Lücke (bis zum nächsten Text/Bild darüber), höchstens `max` pt
function roomAbove(page, x0, x1, y, max = 40) {
  const occ = page.scan && page.scan.occ;
  // Ränder nicht mitzählen (Satzzeichen direkt hinter einer Lücke, Beschriftung davor)
  const pad = Math.min(6, (x1 - x0) * 0.15);
  x0 += pad;
  x1 -= pad;
  let room = max;
  for (const l of page.lines) {
    if (l.x1 < x0 || l.x0 > x1 || l.y1 > y - 2) continue;
    room = Math.min(room, y - l.y1);
  }
  if (occ) {
    // einzelne Pünktchen (Rauschen) zählen nicht: erst ab 2 belegten Feldern in einer Zeile
    const need = Math.max(2, Math.round((x1 - x0) * 0.02));
    for (let d = 3; d < room; d += 1) {
      if (occCount(occ, x0 + 1, y - d - 1, x1 - 1, y - d) >= need) {
        room = d;
        break;
      }
    }
  }
  return Math.max(4, room);
}

/** Ganze Seite vorbereiten: Linien, Kästen, Ankreuzkästchen */
function pageFields(page) {
  if (page._fields) return page._fields;
  const lines = page.lines;
  const contentW = (page.wPt || 595) * 0.7;
  // Schreiblinie = über ihr ist Platz zum Schreiben (sonst: Rand eines Bildes, Tabellenstrich …)
  const segs = writeSegments(page).map((s) => ({ ...s, ...classifySegment(s, lines, contentW) })).filter((s) => s.kind === 'blank' || s.src === 'text' || roomAbove(page, s.x0, s.x1, s.y, 12) >= 7);
  const cells = (page.scan ? page.scan.cells : []).map((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    const inner = lines.filter((l) => l.x0 < c.x1 - 2 && l.x1 > c.x0 + 2 && (l.y0 + l.y1) / 2 > c.y0 + 1 && (l.y0 + l.y1) / 2 < c.y1 - 1);
    const occ = page.scan.occ ? occCount(page.scan.occ, c.x0 + 2.5, c.y0 + 2.5, c.x1 - 2.5, c.y1 - 2.5) : 0;
    const empty = !inner.length && occ <= Math.max(2, 0.004 * w * h);
    const check = w >= 7 && w <= 22 && h >= 7 && h <= 22 && Math.abs(w - h) < 0.35 * Math.max(w, h);
    return { ...c, w, h, empty, check, text: inner.map((l) => l.text).join(' ') };
  }).filter((c) => c.check || (c.w >= 14 && c.h >= 9));
  // Kästchen als Schriftzeichen (☐) im Text
  for (const l of lines) {
    for (const c of charsOf(l)) {
      if (!BOX_GLYPHS.test(c.ch)) continue;
      const s = 0.75 * l.h;
      cells.push({ x0: c.x - s / 2, x1: c.x + s / 2, y0: l.y1 - 0.22 * l.h - s, y1: l.y1 - 0.22 * l.h, w: s, h: s, empty: true, check: true, glyph: true, text: '' });
    }
  }
  // Tabellen: Zellen, die eine Reihe/Spalte mit anderen Zellen teilen
  for (const c of cells) {
    if (c.check || c.w < 14 || c.h < 9) continue;
    // Tabellenzellen berühren sich (gemeinsame Kante), einzelne Kästen untereinander nicht
    const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 3;
    c.table = cells.some((d) => d !== c && !d.check && (
      ((Math.abs(d.y0 - c.y1) < 3 || Math.abs(d.y1 - c.y0) < 3) && ov(c.x0, c.x1, d.x0, d.x1)) ||
      ((Math.abs(d.x0 - c.x1) < 3 || Math.abs(d.x1 - c.x0) < 3) && ov(c.y0, c.y1, d.y0, d.y1))));
  }
  const right = Math.min((page.wPt || 595) - 14, Math.max(...lines.map((l) => l.x1), ...segs.map((s) => s.x1), (page.wPt || 595) * 0.7));
  return (page._fields = { segs, cells, right });
}

/**
 * Antwortfeld je Aufgabe.
 * @param page  { wPt, hPt, lines, rules?: number[], scan?: (ws-scan.js) }
 * @param anchors Anker dieser Seite (Index in page.lines)
 * @returns [{ id, kind, x, right, y0, y1, slots?, blanks?, cells?, checks?, rects?, baselines, spacing, qBottom, question }] (pt)
 *   kind: 'lines' | 'cloze' | 'checks' | 'cells' | 'box' | 'free'
 */
export function computeRegions(page, anchors) {
  const { lines, wPt, hPt } = page;
  const F = pageFields(page);
  const isAnchorLine = new Set(anchors.map((a) => a.line));
  const bottomLimit = hPt - Math.max(18, hPt * 0.035);
  const sorted = [...anchors].sort((a, b) => lines[a.line].y0 - lines[b.line].y0);
  const regions = [];
  const lineSegs = F.segs.filter((s) => s.kind === 'line');
  // Textlinien ohne Bild (Unterstriche) — für Seiten ohne Bildauswertung auch die alten `rules`
  const extraRules = page.scan ? [] : (page.rules || []).map((y) => ({ x0: null, x1: null, y, kind: 'line' }));
  for (let k = 0; k < sorted.length; k++) {
    const a = sorted[k];
    const start = lines[a.line];
    const nextA = sorted[k + 1];
    const zoneEnd = nextA ? lines[nextA.line].y0 - 2 : bottomLimit;
    const zone = { y0: start.y0, y1: zoneEnd };
    const labelRow = (l) => lineSegs.some((s) => s.label != null && s.line === l);
    // Frage: alle dicht folgenden Textzeilen (Schreiblinien und „Antwort: ___“ zählen nicht dazu)
    let prev = start;
    const qLines = [start];
    for (let i = a.line + 1; i < lines.length; i++) {
      const l = lines[i];
      if (isAnchorLine.has(i) || l.y0 >= zone.y1) break;
      if (isWriteLine(l.text) || labelRow(l)) break;
      if (l.y0 - prev.y1 > 0.8 * Math.max(prev.h, l.h)) break; // Lücke = Platz für die Antwort
      if (l.y0 < prev.y0 + 0.3 * prev.h) continue; // gleiche Höhe (zweite Spalte)
      prev = l;
      qLines.push(l);
    }
    const qBottom = prev.y1;
    const question = qLines.map((l) => l.text).join(' ').replace(/^\S+\s*/, '');
    const x = a.textX;
    const right = Math.max(F.right, x + 140);
    const base = { id: a.id, anchor: a, x, right, qBottom, question, zone };
    const inZone = (y) => y > zone.y0 - 1 && y < zone.y1;

    // a) Lücken im Text
    const blanks = F.segs.filter((s) => s.kind === 'blank' && inZone(s.y));
    if (blanks.length) {
      const bl = blanks.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y, left: textBefore(s.line, s.x0), right: textAfter(s.line, s.x1), room: roomAbove(page, s.x0, s.x1, s.y, 30), line: s.line.text }));
      regions.push(region({ ...base, kind: 'cloze', blanks: bl }, bl.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y - 14, y1: b.y + 3 }))));
      continue;
    }
    // b) Ankreuzkästchen mit Beschriftung daneben
    const checks = F.cells.filter((c) => c.check && c.empty && inZone((c.y0 + c.y1) / 2) && c.y0 > start.y0 - 2).map((c) => ({ ...c, label: labelRight(lines, c) })).filter((c) => c.label);
    if (checks.length >= 2) {
      regions.push(region({ ...base, kind: 'checks', checks }, checks));
      continue;
    }
    // c) leere Tabellenzellen (Zeile der Aufgabe oder darunter)
    const tcells = F.cells.filter((c) => c.table && !c.check && c.y0 > qBottom - 4 - (c.y1 - c.y0) && c.y1 < zone.y1 + 4 && c.y0 >= zone.y0 - 4);
    if (tcells.some((c) => c.empty) && tcells.some((c) => !c.empty)) {
      regions.push(region({ ...base, kind: 'cells', cells: tableOf(tcells) }, tcells.filter((c) => c.empty)));
      continue;
    }
    // Antwortzelle rechts neben der Frage (Tabelle „Frage | Antwort“)
    const side = F.cells.find((c) => !c.check && c.empty && c.y0 <= start.y0 + 2 && c.y1 >= start.y1 - 2 && c.x0 >= start.x0 + 20 && c.w >= 40);
    // d) Schreiblinien unter der Frage
    const segs = [...lineSegs, ...extraRules].filter((s) => s.y > qBottom + 2 && s.y < zone.y1 + 1 && (s.x0 == null || (s.x1 > x + 20 && s.x0 < right - 20)));
    if (segs.length) {
      const sl = [];
      for (const s of segs) {
        const last = sl[sl.length - 1];
        if (last && s.y - last.y < 5) {
          if (s.x0 != null && last.x0 == null) Object.assign(last, { x0: s.x0, x1: s.x1 });
          continue;
        }
        sl.push({ x0: s.x0 == null ? null : s.x0, x1: s.x1 == null ? null : s.x1, y: s.y, label: s.label });
      }
      const ys = sl.map((s) => s.y);
      const pitch = ys.length > 1 ? median(ys.slice(1).map((y, i) => y - ys[i])) : null;
      const room = roomAbove(page, sl[0].x0 ?? x, sl[0].x1 ?? right, sl[0].y, 40);
      const slots = sl.map((s) => ({ x0: s.x0 ?? Math.max(x - 4, (lines[a.line].x0 || x)), x1: s.x1 ?? right, y: s.y }));
      const r = region({ ...base, kind: 'lines', slots, pitch: pitch && pitch >= 10 && pitch <= 60 ? pitch : null, room, baselines: ys, spacing: pitch && pitch >= 11 && pitch <= 40 ? pitch : null }, slots.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y - Math.min(pitch || room, 30), y1: s.y + 3 })));
      r.y0 = Math.min(r.y0, qBottom);
      regions.push(r);
      continue;
    }
    // e) leerer Kasten unter der Frage
    const box = F.cells.find((c) => !c.check && c.empty && !c.table && c.y0 > qBottom - 6 && c.y1 < zone.y1 + 6 && c.w >= 40 && c.h >= 14) || side;
    if (box) {
      regions.push(region({ ...base, kind: 'box', rects: [{ x0: box.x0 + 7, x1: box.x1 - 7, y0: box.y0 + 4, y1: box.y1 - 3 }] }, [box]));
      continue;
    }
    // f) freier Platz: zuerst direkt unter der Frage, sonst der nächste freie Bereich (nicht über Bilder/Text)
    const rects = freeRects(page, F, x, right, qBottom, zone.y1);
    if (rects.length) {
      regions.push(region({ ...base, kind: 'free', rects }, rects));
      continue;
    }
    regions.push({ ...base, kind: 'free', y0: qBottom, y1: Math.max(qBottom, zone.y1), rects: [{ x0: x, x1: right, y0: qBottom, y1: Math.max(qBottom + 20, zone.y1) }], baselines: null, spacing: null });
  }
  return regions;
}

function region(r, rects) {
  const bb = rects.length
    ? { x: Math.min(...rects.map((q) => q.x0)), right: Math.max(...rects.map((q) => q.x1)), y0: Math.min(...rects.map((q) => q.y0)), y1: Math.max(...rects.map((q) => q.y1)) }
    : { x: r.x, right: r.right, y0: r.qBottom, y1: r.zone.y1 };
  return { baselines: null, spacing: null, ...r, ...bb };
}

// Beschriftung rechts neben einem Kästchen
function labelRight(lines, c) {
  for (const l of lines) {
    if (l.y1 < c.y0 - 2 || l.y0 > c.y1 + 2) continue;
    if (l.x1 < c.x1) continue;
    const t = charsOf(l).filter((q) => q.x > c.x1).map((q) => q.ch).join('');
    const cut = t.split(BOX_GLYPHS)[0].replace(/\s{3,}.*$/, '').trim();
    if (cut) return cut;
  }
  return '';
}

// Tabellenzellen zu Reihen ordnen
function tableOf(cells) {
  const rows = [];
  for (const c of [...cells].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const r = rows.find((q) => Math.abs(q.y0 - c.y0) < 3);
    if (r) r.cells.push(c);
    else rows.push({ y0: c.y0, cells: [c] });
  }
  rows.forEach((r) => r.cells.sort((a, b) => a.x0 - b.x0));
  return rows;
}

/**
 * Freie Rechtecke unter der Frage: Zeilen (je 1 pt), in denen ab x genug Platz frei ist.
 * Belegt ist, was im Seitenbild schon steht (Text, Bilder), und jede Textzeile.
 */
function freeRects(page, F, x, right, top, bottom) {
  const occ = page.scan && page.scan.occ;
  const blocked = [...page.lines.map((l) => ({ x0: l.x0 - 2, x1: l.x1 + 2, y0: l.y0 - 1, y1: l.y1 + 1 })), ...F.cells.filter((c) => !c.empty || c.table).map((c) => ({ x0: c.x0 - 2, x1: c.x1 + 2, y0: c.y0 - 2, y1: c.y1 + 2 }))];
  const minW = Math.min(150, (right - x) * 0.45);
  const rowRight = (y) => {
    let r = occ ? freeRightOf(occ, x, right, y) - 4 : right;
    for (const b of blocked) if (y >= b.y0 && y <= b.y1 && b.x1 > x && b.x0 < r + 4) r = Math.min(r, b.x0 - 4);
    return r;
  };
  const rects = [];
  let s = null, minR = right, bad = 0;
  const y0 = Math.ceil(top + 1), y1 = Math.floor(bottom);
  for (let y = y0; y <= y1 + 1; y++) {
    const r = y <= y1 ? rowRight(y) : -1;
    const ok = r - x >= minW;
    if (ok) {
      if (s == null) (s = y), (minR = r);
      else minR = Math.min(minR, r);
      bad = 0;
    } else if (s != null && y <= y1 && ++bad <= 1) {
      continue; // einzelner Fleck (Staub)
    } else if (s != null) {
      const e = y - 1 - bad;
      if (e - s >= 14) rects.push({ x0: x, x1: minR, y0: s, y1: e });
      (s = null), (bad = 0);
    }
  }
  return rects;
}

// ------------------------------------------------------------------ 4. Antworten zerlegen
const stripMd = (s) =>
  s
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[-*•]\s+(?=(?:\d{1,2}\s*[.)]|[a-z]\)|\(?[a-z]\)|Aufgabe))/i, '');

const A_WORD = new RegExp(`^\\s*${WORD}\\s*(\\d{1,2})(?:\\.(\\d{1,2})(?!\\d))?\\s*(?:([a-z])(?:\\)|(?=[\\s:.)]|$)))?\\s*[:.)\\-–]?\\s*`, 'i');
const A_DOT = /^\s*\(?(\d{1,2})\.(\d{1,2})\.?\)?(?:\s*[:)\-–])?\s+/;
const A_NUM_SUB = /^\s*(\d{1,2})\s*([a-z])\s*[).:]\s*/;
const A_NUM = /^\s*\(?(\d{1,2})\s*[.):]\s+/;
const A_NUM_ONLY = /^\s*\(?(\d{1,2})\s*[.):]?\s*$/;
const A_SUB = /^\s*\(?([a-z])\)\s*|^\s*([a-z])[.:]\s+/;
const OUTRO = /\b(ich hoffe|viel erfolg|viel glück|wenn du (möchtest|magst|willst)|falls du|lass(?:t)? mich wissen|sag (mir )?bescheid|soll ich (dir )?(noch|auch)|kann ich (dir )?(gern|auch|noch)|gerne helfe|melde dich)\b/i;

/**
 * Zerlegt die ChatGPT-Antwort. `known` (Menge der Aufgaben-IDs vom Blatt) verhindert, dass
 * nummerierte Listen *innerhalb* einer Antwort als neue Aufgaben gelesen werden.
 * @returns {{ id:string, text:string, raw:string }[]}  id '0' = Text vor der ersten Aufgabe
 */
export function parseAnswers(raw, { known = null } = {}) {
  const out = [];
  let cur = null;
  let main = 0;
  const open = (id, first, line0) => {
    cur = { id, lines: first ? [first] : [], raws: [first ? line0 : ''] };
    out.push(cur);
  };
  const ok = (id, strong) => !known || known.has(id) || (strong && known.size === 0);
  // Nutzt die Antwort Überschriften wie „Aufgabe 2“, sind einfache Nummern darunter Listen innerhalb der Antwort.
  const headed = /^[\s#*_>-]*(?:Aufgabe|Aufg\.?|Übung|Frage|Task|Exercise)\s*\d/im.test(String(raw || ''));
  const src = String(raw || '').replace(/\r/g, '').replace(/^\s*\|?\s*:?-{3,}.*$/gm, (m) => (/\|/.test(m) ? '' : m));
  for (const line0 of src.split('\n')) {
    const line = stripMd(line0).replace(new RegExp(`^\\s*([${CIRCLED}])`), (_, c) => `${CIRCLED.indexOf(c) + 1}. `);
    let m;
    if ((m = line.match(A_WORD)) && ok(m[2] ? `${m[1]}.${m[2]}` : m[3] ? `${m[1]}${m[3].toLowerCase()}` : m[1], true)) {
      main = +m[1];
      const id = m[2] ? `${m[1]}.${m[2]}` : m[3] ? `${m[1]}${m[3].toLowerCase()}` : m[1];
      openWithSub(id, line.slice(m[0].length), line0);
    } else if ((m = line.match(A_DOT)) && known && known.has(`${+m[1]}.${+m[2]}`)) {
      main = +m[1];
      open(`${+m[1]}.${+m[2]}`, line.slice(m[0].length).trim(), line0);
    } else if ((m = line.match(A_NUM_SUB)) && ok(`${m[1]}${m[2]}`, false)) {
      main = +m[1];
      open(`${m[1]}${m[2]}`, line.slice(m[0].length).trim(), line0);
    } else if ((!headed || /^\s*(#{1,6}\s|\*\*|__)/.test(line0) || A_NUM_ONLY.test(line)) && ((m = line.match(A_NUM)) || (m = line.match(A_NUM_ONLY))) && ok(m[1], false) && (known ? known.has(m[1]) || [...known].some((k) => k.startsWith(`${m[1]}`) && /^\d+(\.\d+|[a-z])$/.test(k) && k.replace(/(\.\d+|[a-z])$/, '') === m[1]) : !cur || +m[1] === main + 1 || !main)) {
      main = +m[1];
      openWithSub(m[1], line.slice(m[0].length), line0);
    } else if (main && (m = line.match(A_SUB)) && (known ? known.has(`${main}${m[1] || m[2]}`) : true)) {
      open(`${main}${m[1] || m[2]}`, line.slice(m[0].length).trim(), line0);
    } else {
      if (!cur) {
        if (!line.trim()) continue;
        open('0', '', '');
      }
      cur.lines.push(line.trimEnd());
      cur.raws.push(line0.trimEnd());
    }
  }
  // „1. a) …“ in einer Zeile: Teilaufgabe direkt öffnen
  function openWithSub(id, rest, line0) {
    const r = rest.trim();
    const sm = r.match(/^\(?([a-z])\)\s*/);
    if (sm && known && known.has(`${id}${sm[1]}`)) return open(`${id}${sm[1]}`, r.slice(sm[0].length).trim(), line0);
    open(id, r, line0);
  }
  const blocks = out
    .map((b) => ({ id: b.id, text: tidy(b.lines.join('\n')), raw: b.raws.join('\n') }))
    .filter((b) => b.text.trim());
  // Teilantworten in einer Zeile: „3. a) Anwalt b) Rechte“
  const res = [];
  for (const b of blocks) {
    const subs = known ? [...known].filter((k) => k.startsWith(b.id) && /^[a-z]$/.test(k.slice(b.id.length))) : [];
    const parts = subs.length ? b.text.split(/(?:^|\s)(?=\(?[a-z]\)\s)/) : null;
    if (parts && parts.length > 1 && parts.filter((p) => /^\(?[a-z]\)\s/.test(p)).length >= 2) {
      for (const p of parts) {
        const mm = p.match(/^\(?([a-z])\)\s*/);
        if (mm && known.has(`${b.id}${mm[1]}`)) res.push({ id: `${b.id}${mm[1]}`, text: tidy(p.slice(mm[0].length)), raw: p });
        else if (p.trim()) res.push({ id: b.id, text: tidy(p), raw: p });
      }
    } else res.push(b);
  }
  // Schlusssatz („Ich hoffe, das hilft!“) gehört nicht zur letzten Antwort
  const last = res[res.length - 1];
  if (last && last.id !== '0') {
    const paras = last.text.split(/\n/);
    while (paras.length > 1 && (OUTRO.test(paras[paras.length - 1]) || !paras[paras.length - 1].trim())) paras.pop();
    last.text = paras.join('\n').trim();
  }
  return res.filter((b) => b.text.trim());
}

function tidy(s) {
  return s.replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n').replace(/^\s*(?:Antwort|Lösung|Loesung|Answer)\s*:\s*/i, '');
}

/** Ordnet Antworten den Aufgaben zu. → { placed: Map<id,text>, unmatched: {id,text}[] } */
export function matchAnswers(answers, anchorIds) {
  const ids = new Set(anchorIds);
  const placed = new Map();
  const raws = new Map();
  const unmatched = [];
  const add = (id, text, raw) => {
    placed.set(id, placed.has(id) ? `${placed.get(id)}\n${text}` : text);
    raws.set(id, raws.has(id) ? `${raws.get(id)}\n${raw ?? text}` : raw ?? text);
  };
  let lastId = null;
  for (const a of answers) {
    if (ids.has(a.id)) {
      add(a.id, a.text, a.raw);
      lastId = a.id;
      continue;
    }
    const mainId = a.id.replace(/(\.\d+|[a-z]+)$/, '');
    if (a.id !== '0' && ids.has(mainId)) {
      const tag = a.id.slice(mainId.length).replace(/^\./, '');
      add(mainId, /^[a-z]$/.test(tag) ? `${tag}) ${a.text}` : a.text, a.raw); // Teilantwort ohne eigene Zeile auf dem Blatt
      lastId = mainId;
      continue;
    }
    const firstSub = anchorIds.find((x) => x.replace(/(\.\d+|[a-z]+)$/, '') === a.id);
    if (firstSub) {
      add(firstSub, a.text, a.raw);
      lastId = firstSub;
      continue;
    }
    unmatched.push(a);
  }
  return { placed, unmatched, lastId, raws };
}

// Wiederholt die Antwort die Frage („Wann begann …? – Die Revolution begann 1789“)? Dann die Frage weglassen.
const words = (s) => normalizeText(s || '').toLowerCase().replace(/[^a-zäöüß0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
export function dropQuestion(text, question) {
  if (!question) return text;
  const q = new Set(words(question));
  if (q.size < 3) return text;
  const lines = text.split('\n');
  const first = lines[0];
  // „Frage? Antwort“ in einer Zeile
  const qm = first.match(/^(.{12,}?\?)\s*(?:[-–—:]\s*)?(.+)$/);
  const sim = (s) => {
    const w = words(s);
    return w.length ? w.filter((x) => q.has(x)).length / Math.max(w.length, Math.min(q.size, 6)) : 0;
  };
  if (qm && sim(qm[1]) >= 0.7) return [qm[2], ...lines.slice(1)].join('\n').trim();
  if (lines.length > 1 && /\?\s*$/.test(first) && sim(first) >= 0.7) return lines.slice(1).join('\n').trim();
  return text;
}

// ------------------------------------------------------------------ 5. Handschrift setzen
const FIT = [1, 0.92, 0.85, 0.78, 0.7, 0.62];
const LIFT = 0.45; // mm: Grundlinie knapp über der gedruckten Linie

/** Handschrift-Großbuchstabenhöhe (mm) passend zum gedruckten Text des Blattes */
export function naturalCap(fsPt) {
  return clamp(0.367 * (fsPt || 11.5), 3.3, 5.2);
}

/**
 * Setzt `text` in ein Feld und gibt Striche in mm (absolut auf der Seite) zurück.
 * o: { font, size (1 = 100 %), messiness, slant, letterSpacing, wordSpacing, seed, cursive, stripMd, pageHmm, pageWmm, fsPt, raw }
 */
export function layoutAnswer(region, text, o) {
  const clean = normalizeText(text, { stripMd: o.stripMd });
  if (!clean.trim()) return null;
  const kind = region.kind || (region.spacing ? 'lines' : 'free');
  const cap0 = naturalCap(o.fsPt) * o.size;
  const r = kind === 'cloze' ? layoutCloze(region, clean, o, cap0)
    : kind === 'checks' ? layoutChecks(region, clean, o)
    : kind === 'cells' ? layoutCells(region, clean, o, cap0)
    : kind === 'lines' ? layoutLines(region, clean, o, cap0)
    : layoutFree(region, clean, o, cap0);
  if (!r || !r.strokes.length) return null;
  return { id: region.id, kind, text: clean, ...r, bb: bbox(r.strokes) };
}

const mm = (v) => v / PT_MM;
function write(text, o, geo, cap, extra = {}) {
  return layoutText(text, o.font, {
    page: { w: o.pageWmm, h: o.pageHmm },
    geo: { bottom: 1e9, ...geo },
    capHeight: cap,
    messiness: o.messiness,
    slant: o.slant,
    letterSpacing: o.letterSpacing,
    wordSpacing: o.wordSpacing,
    seed: o.seed,
    cursive: o.cursive,
    ...extra,
  });
}
const strokesOf = (res) => res.pages.flatMap((p) => p.strokes);
const seedOf = (o, id) => ({ ...o, seed: (o.seed || 1) + hashStr(String(id)) });

// Auf Linien: jede Zeile auf ihrer Linie, so groß wie die Linien es erlauben
function layoutLines(region, text, o0, cap0) {
  const o = seedOf(o0, region.id);
  const slots = (region.slots || (region.baselines || []).map((y) => ({ x0: region.x, x1: region.right, y }))).map((s) => ({
    left: mm(s.x0 ?? region.x) + 1.2,
    right: mm(s.x1 ?? region.right) - 1,
    y: mm(s.y) - LIFT,
  }));
  if (!slots.length) return layoutFree(region, text, o0, cap0);
  const pitch = region.pitch || region.spacing ? mm(region.pitch || region.spacing) : null;
  const room = mm(region.room || 30);
  // Linienabstand ist verlässlich; der freie Platz über einer einzelnen Linie nur ungefähr → Untergrenze
  const capMax = pitch ? 0.56 * pitch : Math.max(0.72 * cap0, 0.62 * room);
  const cap = Math.min(cap0, capMax);
  const extraSpacing = pitch || cap / 0.58;
  const zoneBottom = mm(region.zone ? region.zone.y1 : region.y1);
  let best = null;
  for (const f of FIT) {
    const c = cap * f;
    const res = write(text, o, { slots, spacing: extraSpacing, left: slots[0].left, right: slots[0].right, firstBaseline: slots[0].y }, c, { calm: 0.4 });
    best = { res, c, f };
    if (res.lines <= slots.length) break;
  }
  const over = best.res.lines > slots.length;
  const lastY = best.res.rows.length ? best.res.rows[best.res.rows.length - 1].y : 0;
  return { strokes: strokesOf(best.res), cap: best.c, rows: best.res.rows, lines: best.res.lines, overflow: over && lastY + best.c * 0.45 > zoneBottom, missing: best.res.missing, extraRows: Math.max(0, best.res.lines - slots.length) };
}

// Freier Platz / Kasten: von oben links im Feld, Zeilenabstand passend zur Schriftgröße
function layoutFree(region, text, o0, cap0) {
  const o = seedOf(o0, region.id);
  const rects = (region.rects && region.rects.length ? region.rects : [{ x0: region.x, x1: region.right, y0: region.y0, y1: region.y1 }]).map((q) => ({ left: mm(q.x0), right: mm(q.x1), top: mm(q.y0), bottom: mm(q.y1) }));
  const inBox = region.kind === 'box' || region.kind === 'cell';
  let pick = null;
  for (const q of rects) {
    const h = q.bottom - q.top;
    const capFit = Math.min(cap0, Math.max(1.8, (h - 1.2) / 1.75));
    let best = null;
    for (const f of FIT) {
      const c = capFit * f;
      const spacing = c / 0.6;
      const first = q.top + (inBox ? c * 1.05 : Math.max(c * 1.15, 1.4 + c));
      const res = write(text, o, { spacing, left: q.left + (inBox ? 0 : 0.6), right: q.right, firstBaseline: first }, c);
      const used = first + (res.lines - 1) * spacing + c * 0.45;
      best = { res, c, used, q, f: c / cap0 };
      if (used <= q.bottom + 0.3) break;
    }
    const fits = best.used <= best.q.bottom + 0.3;
    if (fits && best.f >= 0.84) {
      pick = best;
      break;
    }
    if (!pick || (fits && !(pick.used <= pick.q.bottom + 0.3)) || ((fits || !(pick.used <= pick.q.bottom + 0.3)) && best.f > pick.f)) pick = best;
  }
  return { strokes: strokesOf(pick.res), cap: pick.c, rows: pick.res.rows, lines: pick.res.lines, overflow: pick.used > pick.q.bottom + 0.5, missing: pick.res.missing };
}

// Lückentext: jede Lücke bekommt ihr Stück der Antwort
function layoutCloze(region, text, o0, cap0) {
  const parts = splitCloze(o0.raw || text, text, region.blanks);
  const strokes = [];
  const rows = [];
  const pieces = [];
  const missing = new Set();
  let overflow = parts.filled < region.blanks.length, cap = cap0;
  region.blanks.forEach((b, i) => {
    const t = normalizeText(parts.items[i] || '', { stripMd: true }).replace(/\n+/g, ' ').trim();
    if (!t) return;
    const o = seedOf(o0, `${region.id}#${i}`);
    const room = mm(b.room);
    const c0 = Math.min(cap0, Math.max(0.62 * cap0, 0.66 * room + 0.4));
    const slot = { left: mm(b.x0) + 0.8, right: mm(b.x1) - 0.4, y: mm(b.y) - LIFT };
    let best = null;
    for (const f of [...FIT, 0.55]) {
      const res = write(t, o, { slots: [slot], spacing: 8, left: slot.left, right: slot.right, firstBaseline: slot.y }, c0 * f, { calm: 0.3, indentJitter: 0.2 });
      best = { res, c: c0 * f };
      if (res.lines <= 1) break;
    }
    if (best.res.lines > 1) {
      // passt nicht in die Lücke: in einer Zeile, über das Ende hinaus
      best = { res: write(t, o, { slots: [{ ...slot, right: 1e6 }], spacing: 8, left: slot.left, right: 1e6, firstBaseline: slot.y }, best.c, { calm: 0.3, indentJitter: 0.2 }), c: best.c };
      overflow = true;
    }
    cap = Math.min(cap, best.c);
    let st = strokesOf(best.res);
    // kurze Wörter nicht an den Anfang der Lücke kleben: etwas eingerückt, wie von Hand
    const row = best.res.rows[0];
    if (row && best.res.lines === 1) {
      const free = slot.right - row.x1;
      const dx = Math.max(0, Math.min(free * 0.3, 4));
      if (dx > 0.2) st = st.map((s) => s.map((v, k) => (k % 3 === 0 ? v + dx : v)));
    }
    strokes.push(...st);
    pieces.push({ text: t, strokes: st, blank: i });
    rows.push(...best.res.rows);
    best.res.missing.forEach((ch) => missing.add(ch));
  });
  return { strokes, cap, rows, lines: rows.length, overflow, missing, parts: parts.items, pieces };
}

/**
 * Antwort auf n Lücken verteilen. Reihenfolge der Versuche:
 * Liste (eine Zeile je Lücke) → **fett** markierte Wörter → ganze Sätze mit der Satzvorlage vergleichen →
 * Komma/Semikolon → eine Lücke = ganze Antwort.
 */
export function splitCloze(raw, text, blanks) {
  const n = blanks.length;
  const done = (items) => ({ items, filled: items.filter((s) => s && s.trim()).length });
  const lines = text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)]|\(?[a-z]\))\s+/, '').trim()).filter(Boolean);
  if (lines.length === n && n > 1) return done(lines.map(stripEnd));
  const bold = [...String(raw).matchAll(/\*\*(.+?)\*\*|__(.+?)__/g)].map((m) => m[1] || m[2]);
  if (bold.length === n) return done(bold.map(stripEnd));
  // Satzvorlage: „… im Jahr ___ .“ ↔ „… im Jahr 1789.“
  const flat = normalizeText(text, { stripMd: true }).replace(/\s+/g, ' ');
  const found = blanks.map((b) => matchTemplate(flat, b.left, b.right));
  if (found.every(Boolean)) return done(found.map(stripEnd));
  const sep = flat.split(/\s*[;,]\s*|\s+\/\s+/).map((s) => s.trim()).filter(Boolean);
  if (sep.length === n) return done(sep.map(stripEnd));
  if (n === 1) return done([stripEnd(lines.join(' '))]);
  if (found.filter(Boolean).length >= Math.ceil(n / 2)) return done(found.map((f) => (f ? stripEnd(f) : '')));
  if (lines.length > n && lines.length && n > 1) return done(lines.slice(0, n).map(stripEnd));
  return done((lines.length >= sep.length ? lines : sep).map(stripEnd));
}
const stripEnd = (s) => String(s).trim().replace(/^["„“']|["“”']$/g, '').replace(/[.;,]$/, (m) => (/\d\.$|[IVX]\.$/.test(s.trim()) ? m : '')).trim();

function matchTemplate(flat, left, right) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tail = (s, k) => words2(s).slice(-k);
  const head = (s, k) => words2(s).slice(0, k);
  const L = tail(left, 3), R = head(right, 2);
  if (!L.length && !R.length) return null;
  const sepRe = '[\\s,;:"„“\'()-]*';
  const pre = L.length ? L.map(esc).join(sepRe) + sepRe : '(?:^|[.!?]\\s+)';
  const post = R.length ? sepRe + R.map(esc).join(sepRe) : '\\s*(?:[.!?;,]|$)';
  const re = new RegExp(`${pre}(.{1,60}?)${post}`, 'i');
  const m = flat.match(re);
  return m ? m[1].trim() : null;
}
const words2 = (s) => normalizeText(s || '', { stripMd: true }).replace(/[_…]+/g, ' ').split(/\s+/).map((w) => w.replace(/^[^\wÄÖÜäöüß]+|[^\wÄÖÜäöüß]+$/g, '')).filter(Boolean);

// Ankreuzen: Kästchen, deren Beschriftung in der Antwort vorkommt, bekommen ein Kreuz
function layoutChecks(region, text, o0) {
  const want = pickChecks(text, region.checks);
  const pieces = want.map((c, i) => ({ text: c.label, strokes: cross(c, o0, i) }));
  return { strokes: pieces.flatMap((p) => p.strokes), cap: null, rows: [], lines: 0, overflow: !want.length, missing: new Set(), marked: want.length, pieces };
}

export function pickChecks(text, checks) {
  const norm = (s) => ` ${normalizeText(s, { stripMd: true }).toLowerCase().replace(/[^a-zäöüß0-9]+/g, ' ').trim()} `;
  const t = norm(text);
  const letters = [...text.matchAll(/(?:^|[\s,;(])([a-h])\)/g)].map((m) => m[1]);
  return checks.filter((c, i) => {
    const l = norm(c.label);
    const lm = c.label.match(/^\(?([a-h])\)/);
    if (lm && letters.includes(lm[1])) return true;
    if (l.trim().length < 2) return false;
    if (t.includes(l)) return true;
    const lw = l.trim().split(' ').filter((w) => w.length > 2 && !/^(und|oder|der|die|das|ein|eine)$/.test(w));
    return lw.length > 0 && lw.every((w) => t.includes(` ${w} `));
  });
}

function cross(c, o, i) {
  const rng = mulberry32((o.seed || 1) + 77 * (i + 1) + Math.round(c.x0 * 10));
  const x0 = mm(c.x0), x1 = mm(c.x1), y0 = mm(c.y0), y1 = mm(c.y1);
  const w = x1 - x0, h = y1 - y0;
  const j = () => (rng() - 0.5) * 0.12;
  const line = (ax, ay, bx, by) => {
    const out = [];
    const wob = wobble(rng, 0.02);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const d = wob(t, 0);
      out.push(ax + (bx - ax) * t + d[0] * w * 0.2, ay + (by - ay) * t + d[1] * h * 0.2 + Math.sin(t * Math.PI) * h * 0.03, 0.5);
    }
    return out;
  };
  return [
    line(x0 + w * (0.12 + j()), y0 + h * (0.1 + j()), x1 - w * (0.1 + j()), y1 - h * (0.12 + j())),
    line(x1 - w * (0.14 + j()), y0 + h * (0.12 + j()), x0 + w * (0.12 + j()), y1 - h * (0.1 + j())),
  ];
}

// Tabelle: leere Zellen aus einer Markdown-Tabelle (oder „Zeile: a, b“) füllen
function layoutCells(region, text, o0, cap0) {
  const fills = fillTable(o0.raw || text, region.cells);
  const strokes = [];
  const rows = [];
  const missing = new Set();
  let cap = cap0, overflow = !fills.length;
  fills.forEach(({ cell, value }, i) => {
    const r = layoutFree({ id: `${region.id}#${i}`, kind: 'cell', rects: [{ x0: cell.x0 + 5, x1: cell.x1 - 4, y0: cell.y0 + 2, y1: cell.y1 - 1.5 }] }, value, o0, cap0);
    strokes.push(...r.strokes);
    rows.push(...r.rows);
    r.missing.forEach((ch) => missing.add(ch));
    cap = Math.min(cap, r.cap);
    overflow = overflow || r.overflow;
  });
  return { strokes, cap, rows, lines: rows.length, overflow, missing };
}

export function fillTable(raw, table) {
  const norm = (s) => normalizeText(s || '', { stripMd: true }).toLowerCase().replace(/[^a-zäöüß0-9]+/g, '');
  let rows = String(raw).split('\n').filter((l) => /\|/.test(l)).map((l) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => normalizeText(c, { stripMd: true }).trim()));
  rows = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c) || !c));
  if (!rows.length) {
    // „Forelle: Fisch, Kiemen“
    rows = String(raw).split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')).filter((l) => /:/.test(l)).map((l) => {
      const [k, v] = l.split(/:(.*)/s);
      return [k.trim(), ...v.split(/[,;]/).map((s) => s.trim())];
    });
  }
  const out = [];
  const used = new Set();
  const sheetRows = table.filter((r) => r.cells.some((c) => c.empty));
  sheetRows.forEach((sr, k) => {
    const key = norm((sr.cells.find((c) => !c.empty) || {}).text);
    let ai = key ? rows.findIndex((r, i) => !used.has(i) && r.some((c) => norm(c) === key)) : -1;
    if (ai < 0) ai = rows.findIndex((r, i) => !used.has(i) && !table.some((t) => t.cells.every((c) => !c.empty) && t.cells.some((c) => norm(c.text) === norm(r[0]))) && i >= 0);
    if (ai < 0) return;
    used.add(ai);
    const ar = rows[ai];
    const full = ar.length === sr.cells.length;
    let q = 0;
    const rest = ar.filter((c) => norm(c) !== key);
    sr.cells.forEach((c, ci) => {
      if (!c.empty) return;
      const v = full ? ar[ci] : rest[q++];
      if (v && v.trim()) out.push({ cell: c, value: v });
    });
  });
  return out;
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 9973;
}

// ------------------------------------------------------------------ 6. Ganzes Blatt
/** Analysiert ein geladenes Blatt einmal: { anchors, regions (pro Seite), fsPt } */
export function analyzeSheet(sheet) {
  const anchors = detectAnchors(sheet.pages);
  const regions = sheet.pages.map((pg, i) => computeRegions(pg, anchors.filter((a) => a.page === i)));
  return { anchors, regions, fsPt: printedSize(sheet.pages) };
}

/**
 * Setzt die eingefügte Lösung in das Blatt.
 * @param sheet    { pages: [{ wPt, hPt, lines, rules, scan }] }
 * @param analysis Ergebnis von analyzeSheet (wird nicht verändert)
 * @param raw      Lösungstext (z. B. aus ChatGPT)
 * @param base     { font, size, messiness, slant, letterSpacing, wordSpacing, seed, cursive, stripMd }
 * @returns {{ layouts: Map<string, object>, notes: string[], missing: Set<string>, regions: object[][] }}
 */
export function fillSheet(sheet, analysis, raw, base) {
  const layouts = new Map();
  const notes = [];
  const missing = new Set();
  const regions = analysis.regions.map((rs) => [...rs]);
  const out = { layouts, notes, missing, regions };
  if (!sheet || !String(raw || '').trim()) return out;
  const ids = analysis.anchors.map((a) => a.id);
  const fsPt = analysis.fsPt || printedSize(sheet.pages);
  const pageOpts = (pg) => ({ ...base, fsPt, pageHmm: pg.hPt / PT_MM, pageWmm: pg.wPt / PT_MM });
  const put = (id, text, rawText) => {
    let pageIdx = -1, region = null;
    regions.forEach((rs, pi) => {
      const r = rs.find((x) => x.id === id);
      if (r && !region) (region = r), (pageIdx = pi);
    });
    if (!region) return;
    const t = region.kind === 'cloze' || region.kind === 'checks' || region.kind === 'cells' ? text : dropQuestion(text, region.question);
    const lay = layoutAnswer(region, t, { ...pageOpts(sheet.pages[pageIdx]), raw: rawText });
    if (!lay) return;
    lay.page = pageIdx;
    layouts.set(id, lay);
    lay.missing.forEach((c) => missing.add(c));
  };
  if (!ids.length) {
    const pg = sheet.pages[0];
    const region = fallbackRegion(pg);
    regions[0] = [region];
    const lay = layoutAnswer(region, normalizeText(raw, { stripMd: base.stripMd }), pageOpts(pg));
    if (lay) {
      lay.page = 0;
      layouts.set('0', lay);
      lay.missing.forEach((c) => missing.add(c));
    }
    return out;
  }
  const answers = parseAnswers(raw, { known: new Set(ids) });
  let intro = answers.find((a) => a.id === '0');
  const real = answers.filter((a) => a.id !== '0');
  if (!real.length && intro) {
    notes.push('Im Text stehen keine Aufgabennummern. Alles steht unter der ersten Aufgabe – schreib vor jede Antwort „1.“, „2.“ …, dann wird sie richtig zugeordnet.');
    real.push({ id: ids[0], text: intro.text, raw: intro.raw });
    intro = null;
  }
  const { placed, unmatched, lastId, raws } = matchAnswers(real, ids);
  for (const u of unmatched) {
    const target = lastId || ids[ids.length - 1];
    placed.set(target, placed.has(target) ? `${placed.get(target)}\n${u.text}` : u.text);
    notes.push(`Zu „${u.id}“ gibt es keine passende Aufgabe auf dem Blatt. Der Text steht unter Aufgabe ${target}.`);
  }
  if (intro && !OUTRO.test(intro.text) && intro.text.length > 0) notes.push('Der Einleitungstext vor der ersten Aufgabennummer (zum Beispiel „Hier ist die Lösung“) wird nicht geschrieben.');
  for (const [id, text] of placed) put(id, text, raws.get(id));
  // Hauptaufgaben mit Teilaufgaben (3 → 3a, 3b) brauchen keine eigene Antwort
  const isSubOf = (o, id) => o !== id && o.startsWith(id) && /^(\.\d+|[a-z])$/.test(o.slice(id.length));
  const empty = ids.filter((id) => !layouts.has(id) && !ids.some((o) => isSubOf(o, id) && layouts.has(o)));
  if (empty.length && layouts.size) notes.push(`Noch keine Antwort für: ${empty.join(', ')}.`);
  const over = [...layouts.values()].filter((l) => l.overflow && l.kind !== 'checks').map((l) => l.id);
  if (over.length) notes.push(`Für Aufgabe ${over.join(', ')} ist auf dem Blatt wenig Platz. Die Schrift wurde verkleinert, schieb den Text bei Bedarf (✋ Verschieben).`);
  const noCross = [...layouts.values()].filter((l) => l.kind === 'checks' && !l.marked).map((l) => l.id);
  if (noCross.length) notes.push(`Bei Aufgabe ${noCross.join(', ')} passt keine Antwort zu einem Kästchen. Schreib die angekreuzte Antwort so, wie sie auf dem Blatt steht.`);
  return out;
}

/** Fallback ohne erkannte Aufgaben: ab der ersten freien Stelle unter dem Text der Seite. */
export function fallbackRegion(page) {
  const last = page.lines.length ? Math.max(...page.lines.map((l) => l.y1)) : 40;
  const left = page.lines.length ? Math.min(...page.lines.map((l) => l.x0)) : 30;
  return {
    id: '0',
    kind: 'free',
    anchor: null,
    x: left,
    right: Math.min(page.wPt - 14, Math.max(...page.lines.map((l) => l.x1), page.wPt * 0.75)),
    y0: Math.min(last + 8, page.hPt - 60),
    y1: page.hPt - Math.max(18, page.hPt * 0.035),
    qBottom: last,
    baselines: null,
    spacing: null,
  };
}

// ------------------------------------------------------------------ Schreiblinien im Bild (alt, für Tests)
/**
 * Findet waagerechte Linien in einem Graustufenbild (z. B. Linien zum Schreiben).
 * @param gray Uint8Array (Breite*Höhe), 0 = schwarz  → y-Positionen in Bildpunkten
 */
export function findRulesInGray(gray, width, height, { minFrac = 0.28, dark = 150, maxThick = 6 } = {}) {
  const hits = [];
  for (let y = 0; y < height; y++) {
    let run = 0, best = 0, gap = 0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (gray[row + x] < dark) {
        run += 1 + gap;
        gap = 0;
        if (run > best) best = run;
      } else if (run && gap < 2) gap++;
      else (run = 0), (gap = 0);
    }
    if (best >= width * minFrac) hits.push(y);
  }
  const out = [];
  const flush = (a, b) => b - a + 1 <= maxThick && out.push((a + b) / 2); // dicke Flächen sind keine Linien
  let s = null, p = null;
  for (const y of hits) {
    if (s === null) s = p = y;
    else if (y - p <= 2) p = y;
    else (flush(s, p), (s = p = y));
  }
  if (s !== null) flush(s, p);
  return out;
}
