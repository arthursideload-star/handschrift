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
import { matchGaps, matchTables, lineKey, sameLabel, ocrSame, wordPartsFor } from './ws-match.js';
import { crossAnswers, solveCrossword } from './ws-cross.js';
import { calcGroups, calcValues, placeCalc } from './ws-eq.js';
import { sameLine, wordGaps } from './ws-wort.js';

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
const UNIT_ONLY = /^\s*(?:mm|cm|dm|m|km|mm²|cm²|dm²|m²|km²|mm³|cm³|dm³|m³|ha|g|kg|mg|t|ml|cl|dl|l|s|min|h|ct|cent|€|euro|%|°|°C|m\/s|km\/h|kg\/m³)\s*$/i;

export function groupLines(items) {
  const its = items
    .filter((i) => i.str && i.str.trim() && Number.isFinite(i.x0) && Number.isFinite(i.y0))
    // doppelt gesetzte Zeichen (Schatten/Outline: „1“ zweimal an derselben Stelle) zählen einmal
    .filter((i, k, a) => !a.slice(0, k).some((o) => o.str === i.str && Math.abs(o.x0 - i.x0) < 0.6 && Math.abs(o.y0 - i.y0) < 0.6))
    .map((i) => ({ ...i, h: Math.max(1, i.y1 - i.y0), cy: (i.y0 + i.y1) / 2 }))
    .sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  const rows = [];
  // Foto mit genauen Wortkästen: nach der Grundlinie ordnen (Bildchen und Wahlsymbole in der Zeile sind höher und tiefer als die Schrift)
  const base = its.filter((i) => i.base != null).length > 0.6 * its.length, em = base ? median(its.filter((i) => i.em).map((i) => i.em)) : 0;
  if (base) for (const it of its.sort((a, b) => a.x0 - b.x0)) {
    const y = it.base ?? it.y1;
    let row = null, best = 1e9;
    for (const r of rows) {
      const l = r.ref || r.items[r.items.length - 1], d = Math.abs((l.base ?? l.y1) - y) + 0.004 * Math.max(0, it.x0 - l.x1);
      if (d < best && d < 0.42 * em + 0.1 * Math.max(0, Math.min(l.h, it.h) - em)) (best = d), (row = r);
    }
    if (row) row.items.push(it); else rows.push((row = { items: [it] }));
    if (/[\p{L}\p{N}]{2}/u.test(it.str)) row.ref = it; // (einzelne Zeichen eines Bildchens geben keine Grundlinie vor)
  } else for (const it of its) {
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
      const gap = parts[k].x0 - prev[prev.length - 1].x1;
      // zwei Aufgabenspalten nebeneinander: „2. Warum …?   5. Was ist …?“ (Lücke schon ab ca. 2 Zeilenhöhen)
      const twoCols = gap > 2 * h && /^\d{1,2}\s*[.)]/.test(parts[k].str.trim()) && /^\d{1,2}\s*[.)]/.test(groups[0][0].str.trim());
      // zwei Spalten mit Lücken nebeneinander: „7 : 4 = ______   16 : 7 = ______“
      const afterBlank = gap > 1.5 * h && /[_…]{3,}\s*$/.test(prev[prev.length - 1].str);
      if (gap > Math.max(5.5 * h, 60) || twoCols || afterBlank) groups.push([parts[k]]);
      else prev.push(parts[k]);
    }
    for (const g of groups) lines.push(...splitSubParts(makeLine(g)));
  }
  return lines.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

/** „a) … b) … c) …“ in einer Zeile (Teilaufgaben nebeneinander): jede Teilaufgabe wird eine eigene Zeile mit eigener Spalte. */
function splitSubParts(line) {
  const re = /(^|\s|[.!?])\(?([a-z])\)(?=[\s\S])/g;
  const marks = [];
  let m;
  while ((m = re.exec(line.raw))) marks.push({ at: m.index + m[1].length, letter: m[2] });
  if (marks.length < 2 || marks[0].at > 3 || line.raw.slice(0, marks[0].at).trim()) return [line];
  for (let i = 1; i < marks.length; i++) if (marks[i].letter.charCodeAt(0) !== marks[i - 1].letter.charCodeAt(0) + 1) return [line];
  let xs = marks.map((q) => xAtOffset(line, q.at));
  if (xs.some((x, i) => i && x - xs[i - 1] < 30)) return [line];
  // Foto-OCR verschluckt oft eine einzelne Buchstabenmarke („c)“): steht an der nächsten Spaltenposition ein Textstück
  // nach deutlicher Lücke, ist es die nächste Teilaufgabe
  for (let guard = 0; guard < 3; guard++) {
    const n = marks.length;
    const pitch = xs[n - 1] - xs[n - 2];
    const letter = String.fromCharCode(marks[n - 1].letter.charCodeAt(0) + 1);
    if (letter > 'z') break;
    const target = xs[n - 1] + pitch;
    const si = line.spans.findIndex((q, k) => k > 0 && q.at > marks[n - 1].at && Math.abs(q.x0 - target) <= 0.1 * pitch + 12 && q.x0 - (line.spans[k - 1].x1 ?? q.x0) >= 8);
    if (si < 0) break;
    marks.push({ at: line.spans[si].at, letter, virtual: true });
    xs = marks.map((q) => xAtOffset(line, q.at));
  }
  return marks.map((q, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].at : line.raw.length;
    const raw = line.raw.slice(q.at, end);
    // (Ende des eigenen Textes, nicht Anfang der nächsten Teilaufgabe: rechts daneben ist oft Platz für die Antwort)
    const x0 = xs[i], x1 = i + 1 < marks.length ? Math.min(xs[i + 1] - 2, Math.max(x0 + 4, xAtOffset(line, q.at + raw.trimEnd().length))) : line.x1;
    return {
      text: raw.replace(/\s+/g, ' ').trim(),
      raw,
      spans: [{ at: 0, x0, x1, len: raw.length }],
      parts: [{ str: raw.trim(), x0, x1, y0: line.y0, y1: line.y1 }],
      x0, x1, y0: line.y0, y1: line.y1, h: line.h,
    };
  });
}

function makeLine(parts) {
  // Foto-OCR liest „c)“ oft als „Cc)“ (Kringel davor): Buchstabe doppelt mit großem ersten → einfach
  const f = parts[0] && /^\(?([A-Z])([a-z])\)/.exec(parts[0].str);
  if (f && f[1].toLowerCase() === f[2]) parts = [{ ...parts[0], str: parts[0].str.replace(/^\(?[A-Z]/, '') }, ...parts.slice(1)];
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
    parts: parts.map((p) => ({ str: p.str, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, ...(p.keep ? { keep: true } : {}), ...(p.sure ? { sure: true } : {}), ...(p.base != null ? { base: p.base, em: p.em } : {}) })),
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

// relative Zeichenbreiten (Helvetica/Arial, 1000 = 1 em); Rest = 556
const CW = {};
const widths = [
  [222, 'il'], [278, 'fjt .,:;/\\!|\u00b7[]I'], [333, '()-`r\u201e\u201c\u201d'], [355, '"'],
  [500, 'cksvxyzJ'], [556, 'abdeghnopqu0123456789#$?_\u00e4\u00f6\u00fc\u2013L'], [584, '+='], [611, 'FTZ\u00df'],
  [667, 'ABEKPSVXY&'], [722, 'CDHNRUw\u00c4\u00dc'], [778, 'GOQ\u00d6'], [833, 'mM'], [889, '%'], [944, 'W'], [1000, '\u2014\u2026'], [1015, '@'],
];
for (const [w, chars] of widths) for (const c of chars) CW[c] = w;
export const charWidth = (c) => CW[c] ?? (c.charCodeAt(0) > 0x2000 ? 1000 : 556);

/** Zeichen der Zeile mit geschätzter x-Mitte: [{ ch, x }] */
export function charsOf(line) {
  const out = [];
  let prev = null;
  for (const p of line.parts || [{ str: line.raw, x0: line.x0, x1: line.x1 }]) {
    // Abstand zwischen zwei Stücken = Leerzeichen (wie in makeLine)
    if (prev && p.x0 - prev.x1 > 0.18 * line.h && out.length && out[out.length - 1].ch !== ' ' && !/^\s/.test(p.str)) out.push({ ch: ' ', x: (prev.x1 + p.x0) / 2 });
    // Zeichenmitte nach Schriftbreite (Helvetica-Verhältnisse) statt gleichmäßig: Unterstriche, „i“, „l“, „m“ …
    // sind sehr verschieden breit – gleichmäßig verteilt säße eine Lücke mitten in einem Wort
    const n = p.str.length;
    let tot = 0;
    for (let i = 0; i < n; i++) tot += charWidth(p.str[i]);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const w = charWidth(p.str[i]);
      out.push({ ch: p.str[i], x: p.x0 + ((p.x1 - p.x0) * (acc + w / 2)) / Math.max(1, tot) });
      acc += w;
    }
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
  // Rechenkästchen („9 3 6 : 4 =“, jede Ziffer in ihrem Kästchen): viele gleiche Kästchen ringsum, das sind keine Ankreuzfelder
  const karo = (p, y) => boxes.length >= 40 && boxes.filter((c) => Math.abs((c.x0 + c.x1) / 2 - p.x0) < 45 && Math.abs((c.y0 + c.y1) / 2 - y) < 45).length >= 15;
  const items = [];
  let dropped = 0;
  for (const l of lines) {
    for (const p of l.parts) {
      const y0 = p.y0 ?? l.y0, y1 = p.y1 ?? l.y1, h = Math.max(1, y1 - y0), w = Math.max(1, p.x1 - p.x0);
      // (sicher gelesenes Wort, das auf der Linie steht: „klug____“ als Beispiel)
      const onLine = !p.keep && segs.some((s) => s.y > y0 + 0.3 * h && s.y < y1 + 0.15 * h && Math.min(s.x1, p.x1) - Math.max(s.x0, p.x0) > 0.55 * w);
      const inBox = boxes.some((c) => Math.min(c.x1, p.x1) - Math.max(c.x0, p.x0) > 0.5 * w && Math.min(c.y1, y1) - Math.max(c.y0, y0) > 0.5 * h);
      if ((onLine || inBox) && !((p.sure || /^[a-z\d]\)$/.test(p.str.trim())) && karo(p, (y0 + y1) / 2))) {
        dropped++;
        continue;
      }
      items.push({ str: p.str, x0: p.x0, x1: p.x1, y0, y1, ...(p.keep ? { keep: true } : {}), ...(p.sure ? { sure: true } : {}), ...(p.base != null ? { base: p.base, em: p.em } : {}) });
    }
  }
  return dropped ? groupLines(items) : lines;
}

/**
 * Foto: falsch gelesene Aufzählungszeichen über die Reihenfolge berichtigen: „k) … 1) … m) …“ → „l)“, „n) … 0) … p)“ → „o)“, „l) 2) 3)“ → „1)“.
 * Zählt nur in einer Spalte untereinander und nur für Zeichen, die sich ähnlich sehen.
 */
export function fixLabels(lines) {
  // „Aufgab3:“, „Aufgabel:“ → „Aufgabe 3:“, „Aufgabe 1:“
  const head = (t) => t.replace(/^(Aufgab)e?\s*([1-9]\d?)(?=\s*(?:[:.)]|$))/, '$1e $2').replace(/^(Aufgab)e?\s*[lI|](?=\s*:)/, '$1e 1');
  lines = lines.map((l) => {
    const p = l.parts[0];
    if (!/^Aufgab/.test(l.text) || head(l.text) === l.text) return l;
    // („Aufgab“ + „3:“ als zwei Stücke gelesen)
    if (/^Aufgabe?$/.test(p.str) && l.parts[1] && /^\d{1,2}\s*[:.)]/.test(l.parts[1].str)) return { ...l, ...makeLine([{ ...p, str: 'Aufgabe', x1: Math.min(p.x1, l.parts[1].x0 - 2) }, ...l.parts.slice(1)].map((q) => ({ ...q, h: l.h }))) };
    return head(p.str) !== p.str || l.parts.length === 1 ? { ...l, ...makeLine([{ ...p, str: head(p.str) }, ...l.parts.slice(1)].map((q) => ({ ...q, h: l.h }))) } : l;
  });
  // „lch“, „lm“, „lst“: kein Wort beginnt mit l und einem Mitlaut – es ist ein großes I
  const gI = (t) => t.replace(/(^|[^\p{L}\d])l(?=[bcdfghkmnpqrstvwxz]\p{L}*(?![\p{L}\d]))(?![bn](?!\p{L}))/gu, '$1I');
  lines = lines.map((l) => (l.parts && l.parts.some((p) => gI(p.str) !== p.str) ? { ...l, ...makeLine(l.parts.map((p) => ({ ...p, str: gI(p.str), h: l.h }))) } : l));
  // „Aufgabe Ergänze die Verben …“: die Nummer wurde nicht gelesen, davor und dahinter steht sie
  {
    const kopf = lines.map((l, i) => { const m = /^Aufgabe(?:\s*(\d{1,2})\s*[:.)]|\s|$)/.exec(l.text); return m && { i, n: m[1] ? +m[1] : null }; }).filter(Boolean), da = kopf.filter((q) => q.n != null);
    kopf.forEach((q, k) => {
      const l = lines[q.i], [p, r] = l.parts, v = kopf[k - 1], n = kopf[k + 1];
      if (q.n != null || !da.length || p.str !== 'Aufgabe' || !r || r.x0 - p.x1 < 0.7 * l.h) return;
      const w = v && v.n != null ? v.n + 1 : n && n.n > 1 ? n.n - 1 : null;
      if (w == null || (n && n.n != null && n.n !== w + 1) || da.some((o) => o.n === w)) return;
      q.n = w;
      lines[q.i] = { ...l, ...makeLine([p, { ...p, str: `${w}:`, x0: p.x1 + 3, x1: r.x0 - 3 }, ...l.parts.slice(1)].map((o) => ({ ...o, h: l.h }))) };
    });
  }
  // „|14“, „114Du“, „1Du“: Tabellenrand vor der Nummer als „1“ gelesen, Wort dahinter klebt – darüber steht 13 oder darunter 15
  {
    const nr = lines.map((l) => { const p = (l.parts || [])[0], m = p && /^(\d{1,2})(?=\s|$)/.exec(p.str); return { l, n: m ? +m[1] : null }; });
    nr.forEach((q, k) => {
      const [p, r] = q.l.parts || [], neben = (w) => nr.some((o, j) => j !== k && o.n != null && Math.abs(o.l.x0 - q.l.x0) < 8 && Math.abs(o.l.y0 - q.l.y0) < 45 && o.n - w === (o.l.y0 < q.l.y0 ? -1 : 1));
      let ps = null;
      if (p && r && /^[1lI|]$/.test(p.str) && /^\d{1,2}$/.test(r.str) && r.x0 - p.x1 < 2 && neben(+r.str) && !neben(1)) ps = q.l.parts.slice(1);
      const v = p && /^[1lI|](\d{1,2})$/.exec(p.str);
      if (v && r && !neben(+p.str) && neben(+v[1])) ps = [{ ...p, str: v[1], x0: p.x0 + (p.x1 - p.x0) / p.str.length }, ...q.l.parts.slice(1)];
      // (Rand und „14Du“ als zwei Stücke)
      const rand = p && r && /^[1lI|]$/.test(p.str) && r.x0 - p.x1 < 2 && /^\d{1,2}\p{Lu}/u.test(r.str), k0 = rand ? 1 : 0, c = q.l.parts && q.l.parts[k0];
      const m = c && /^([1lI|]?)(\d{1,2})(\p{Lu}.*)$/u.exec(c.str);
      if (m) for (const [vor, z] of [[m[1], m[2]], ['', m[1] + m[2]]]) {
        if (ps || !/^\d+$/.test(z) || !neben(+z)) continue;
        const e = (c.x1 - c.x0) / c.str.length, x = c.x0 + e * vor.length;
        ps = [{ ...c, str: z, x0: x, x1: x + e * z.length }, { ...c, str: m[3], x0: x + e * (z.length + 0.4) }, ...q.l.parts.slice(k0 + 1)];
      }
      if (!ps) return;
      const l = { ...q.l, ...makeLine(ps.map((o) => ({ ...o, h: q.l.h }))) };
      lines[lines.indexOf(q.l)] = l;
      (q.l = l), (q.n = +ps[0].str);
    });
  }
  // Bunte Bildchen („?“ im grünen Kreis) liest die Texterkennung als „③“: Zahlen im Kreis zählen nur, wenn sie auf dem Blatt fortlaufen (①, ②, …)
  const kreis = lines.map((l) => { const m = /^\s*([①-⑳])\s*(\S?)/u.exec(l.text); return m && { l, n: m[1].codePointAt(0) - 0x245f, solo: !m[2] }; }).filter(Boolean);
  if (kreis.length && kreis.some((q, i) => q.n !== i + 1)) { const weg = new Set(kreis.filter((q) => q.solo).map((q) => q.l)); lines = lines.filter((l) => !weg.has(l)); }
  const SIEHT = { b: '6', c: 'eo', d: '03', g: '9aq8', i: '1l!|', j: 'i;', l: '1I|!i', o: '0', q: '9g', s: '5', z: '2', 1: 'lI|!i', 5: 's', 6: 'b', 9: 'gq', 0: 'o' };
  // „k) Tony and I play football together.l) Sally is …“: die nächste Teilaufgabe klebt am Satzende
  lines = lines.flatMap((l) => {
    const m = /^\(?([a-y])\)/.exec(l.raw || '');
    if (!m || !l.parts || l.parts.length < 3) return [l];
    const w = String.fromCharCode(m[1].charCodeAt(0) + 1);
    const k = l.parts.findIndex((p, i) => { const q = i > 0 && i < l.parts.length - 1 && /^(.*[.!?])?\(?(\S)\)$/.exec(p.str); return q && (q[1] || /[.!?]$/.test(l.parts[i - 1].str)) && (q[2] === w || (SIEHT[w] || '').includes(q[2])); });
    if (k < 0) return [l];
    const p = l.parts[k], q = /^(.*[.!?])?\(?\S\)$/.exec(p.str), cut = p.x0 + ((p.x1 - p.x0) * (q[1] || '').length) / p.str.length, h = (o) => ({ ...o, h: l.h });
    const L = [...l.parts.slice(0, k), ...(q[1] ? [{ ...p, str: q[1], x1: cut }] : [])], R = [{ ...p, str: `${w})`, x0: cut }, ...l.parts.slice(k + 1)];
    return [{ ...l, ...makeLine(L.map(h)) }, { ...l, ...makeLine(R.map(h)) }];
  });
  // „2,76 € ..... 4 Joghurts“: Punktlücken stehen untereinander, in den Zeilen darüber und darunter wurden die Punkte nicht gelesen
  for (const l0 of lines) for (const d of l0.parts && l0.parts.length > 2 ? l0.parts.slice(1, -1) : []) {
    if (!/^[.…·]{3,}$|^…+$/.test(d.str.trim()) || d.x1 - d.x0 < 10) continue;
    let y = l0.y0;
    for (const dir of [-1, 1]) for (let i = lines.indexOf(l0) + dir; lines[i]; i += dir) {
      // (Punkte am Zeichen davor klebend gelesen: „€....“)
      const g = (lines[i].parts || []).findIndex((p) => p.x0 < d.x0 - 2 && Math.abs(p.x1 - d.x1) < 4 && /[^.…·][.…·]{3,}$/.test(p.str));
      if (g >= 0) {
        const l = lines[i], p = l.parts[g];
        lines[i] = { ...l, ...makeLine([...l.parts.slice(0, g), { ...p, str: p.str.replace(/[.…·]+$/, ''), x1: d.x0 - 4 }, { ...p, str: d.str, x0: d.x0, x1: d.x1 }, ...l.parts.slice(g + 1)].map((q) => ({ ...q, h: l.h }))) };
        y = l.y0;
        continue;
      }
      const l = lines[i], ps = l.parts || [], k = ps.findIndex((p, j) => j > 0 && Math.abs(p.x0 - (l0.parts[l0.parts.indexOf(d) + 1] || {}).x0) < 4 && ps[j - 1].x1 <= d.x0 + 1 && ps[j - 1].x1 > d.x0 - 14);
      if (dir < 0 ? y - l.y0 > 30 : l.y0 - y > 30) break;
      if (k < 1) break;
      y = l.y0;
      lines[i] = { ...l, ...makeLine([...ps.slice(0, k), { ...ps[k - 1], str: d.str, x0: d.x0, x1: d.x1 }, ...ps.slice(k)].map((q) => ({ ...q, h: l.h }))) };
    }
    break;
  }
  // „5) …, 6) …, 7 kiTrniedre“: die Klammer hinter der nächsten Nummer wurde nicht gelesen
  {
    const nr = lines.map((l) => { const m = /^\(?(\d{1,2})([.)])/.exec(l.raw || ''); return m && { x: l.x0, y: l.y0, n: +m[1], end: m[2] }; }).filter(Boolean);
    lines = lines.map((l) => {
      const m = /^(\d{1,2})\s+\p{L}/u.exec(l.raw || ''), p = l.parts && l.parts[0];
      if (!m || !p || !p.str.startsWith(m[1])) return l;
      const col = nr.filter((q) => Math.abs(q.x - l.x0) < 6), v = col.filter((q) => q.y < l.y0).sort((a, b) => b.y - a.y), n = col.find((q) => q.y > l.y0);
      if (!v[1] || v[0].n !== +m[1] - 1 || v[1].n !== v[0].n - 1 || v[0].end !== v[1].end || (n && n.n !== +m[1] + 1)) return l;
      return { ...l, ...makeLine([{ ...p, str: m[1] + v[0].end + p.str.slice(m[1].length) }, ...l.parts.slice(1)].map((q) => ({ ...q, h: l.h }))) };
    });
  }
  const at = lines.map((l, i) => { const m = /^\(?(\d{1,2}|[a-zA-Z|!;])([.)])(?=\s|\S)/.exec(l.raw); return m && { i, x: l.x0, y: l.y0, c: m[1], end: m[2], pos: m[0].indexOf(m[1]) }; }).filter(Boolean);
  const val = (c) => (/^\d+$/.test(c) ? +c : /^[a-z]$/.test(c) ? 100 + c.charCodeAt(0) : null), str = (v) => (v > 100 ? String.fromCharCode(v - 100) : String(v));
  const like = (c, w) => c !== w && ((SIEHT[w] || '').includes(c) || c === '!');
  const set = (q, w) => {
    const l = lines[q.i], p = l.parts[0], k = p.str.indexOf(q.c);
    if (k < 0 || k > 1) return;
    const put = (t, n) => t.slice(0, n) + w + t.slice(n + q.c.length);
    lines[q.i] = { ...l, text: put(l.text, l.text.indexOf(q.c)), raw: put(l.raw, l.raw.indexOf(q.c)), parts: [{ ...p, str: put(p.str, k) }, ...l.parts.slice(1)] };
    q.c = w;
  };
  for (const q of [...at, ...at]) {
    const col = at.filter((o) => Math.abs(o.x - q.x) < 8 && o.end === q.end).sort((a, b) => a.y - b.y), k = col.indexOf(q);
    const a = col[k - 1] && val(col[k - 1].c), b = col[k + 1] && val(col[k + 1].c), a2 = col[k - 2] && val(col[k - 2].c), b2 = col[k + 2] && val(col[k + 2].c), v = val(q.c);
    if ((a != null && v === a + 1) || (b != null && v === b - 1)) continue;
    // davor und dahinter passen, oder zwei davor (letzte Zeile) bzw. zwei dahinter (erste Zeile)
    // (zwei Spalten nebeneinander: links a, c, e, rechts b, d, f)
    let w = null;
    for (const st of [1, 2]) w = w ?? (a != null && b === a + 2 * st ? a + st : a != null && a2 === a - st && a > 0 ? a + st : b != null && b2 === b + st ? b - st : null);
    // („k) …   I) …   m) …“ nebeneinander)
    if (w == null) {
      const row = at.filter((o) => Math.abs(o.y - q.y) < 5 && o.end === q.end).sort((m, n) => m.x - n.x), r = row.indexOf(q), at1 = (o) => (o ? val(o.c) : null);
      const l1 = at1(row[r - 1]), l2 = at1(row[r - 2]), r1 = at1(row[r + 1]);
      w = l1 != null && (r1 === l1 + 2 || l2 === l1 - 1) ? l1 + 1 : null;
    }
    if (w != null && w !== 0 && w !== 100 && like(q.c, str(w))) set(q, str(w));
  }
  return lines;
}

/** Schriftgröße des gedruckten Textes (pt), aus der Höhe der Textzeilen */
export function printedSize(pages) {
  const hs = [];
  // ganze Zeilenhöhe (Oberlänge bis Unterlänge): bei erkannten Fotos ist die Höhe einzelner Wörter zu klein
  for (const pg of pages) for (const l of pg.lines) if (hasLetters(l.text) && l.text.length > 6) hs.push(pg.ocr ? (l.y1 - l.y0) / 1.06 : l.h / 1.02);
  return hs.length ? clamp(median(hs), 7, 28) : 11.5;
}

// ------------------------------------------------------------------ 2. Aufgaben finden
const WORD = '(?:Aufgabe|Aufg\\.?|Teilaufgabe|Übung|Frage|Task|Exercise|Versuch|Experiment|Station|Nr\\.?|[AV](?=\\s?\\d))';
const RE_WORD = new RegExp(`^${WORD}\\s*(\\d{1,2})(?:\\.(\\d{1,2})(?!\\d))?\\s*(?:([a-z])(?:\\)|(?=[\\s:.)]|$)))?\\s*[:.)\\-–]?\\s*`, 'i');
const RE_WORD_NONUM = /^(?:Aufgabe|Übung|Task|Exercise)\s+(?:[Il|!]\s+)?(?![a-z]\)|[a-z]\s)(?=[A-Za-zÄÖÜäöü(])/i;
const RE_DOTNUM = /^(\d{1,2})\.(\d{1,2})\.?(?=\s|$)\s*/;
const RE_NUM_SUB = /^(\d{1,2})\s*([a-z])\s*[).]\s*/;
const RE_NUM = /^\(?(\d{1,2})\s*[.)]\s*(?=\S)/;
const RE_NUM_ONLY = /^\(?(\d{1,2})\s*[.)]?\s*$/;
const RE_NUM_TEXT = /^(\d{1,2})\s+(?=[A-ZÄÖÜ][a-zäöüß])/;
const RE_SUB = /^\(?([a-z])\s?\)\s*|^([a-z])\.\s+(?=\S)/;
// Foto-OCR verwechselt den Buchstaben vor „)“ gern („g)“ → „8)“, „c)“ → „€)“): für die gesuchte Teilaufgabe auch diese Zeichen gelten lassen
const SUB_CONF = { a: '@4', b: '6h', c: '€(¢<eo', d: '0', e: 'co€', f: 'tF', g: '89q', h: 'bn', i: 'l1|!', j: ';', l: 'I1|i', o: '0', s: '5' };
function subMatch(text, want) {
  const m = text.match(RE_SUB);
  if (m) return (m[1] || m[2]) === want ? m : null;
  const conf = SUB_CONF[want];
  const c = conf && text.match(/^\(?(\S)\s?\)\s*/);
  return c && conf.includes(c[1]) ? c : null;
}
const RE_WRITE_LINE = /^[\s_.·…\-–—=]{4,}$/;

export const isWriteLine = (t) => RE_WRITE_LINE.test(t) && /[_.\-–—·…=]{3,}/.test(t);

function candidateOf(line, pageW, maxX = 0.45, ocr = false) {
  const t = line.text;
  if (!t || isWriteLine(t) || line.x0 > pageW * maxX) return null;
  let m;
  const c = (main, dot, sub, len, w) => ({ main, dot, sub: sub ? sub.toLowerCase() : '', textX: lineTextX(line, len), w });
  if ((m = t.match(RE_WORD))) return c(+m[1], m[2] ? +m[2] : null, m[3], m[0].length, 1.25);
  // Foto: Symbol vor der Überschrift als Krümel gelesen („m Aufgabe 8:“)
  const crumb = ocr && t.match(/^(?:[^\s\d]{1,2}\s+){1,2}(?=\p{Lu}\p{L}{3,}\s*\d)/u);
  if (crumb && (m = t.slice(crumb[0].length).match(RE_WORD))) return c(+m[1], m[2] ? +m[2] : null, m[3], crumb[0].length + m[0].length, 1.25);
  if ((m = t.match(RE_DOTNUM))) return c(+m[1], +m[2], '', m[0].length, 1);
  if ((m = t.match(RE_NUM_SUB))) return c(+m[1], null, m[2], m[0].length, 1);
  if ((m = t.match(RE_NUM))) return c(+m[1], null, '', m[0].length, 1);
  if (CIRCLED.includes(t[0])) return c(CIRCLED.indexOf(t[0]) + 1, null, '', 1, 1);
  if ((m = t.match(RE_NUM_ONLY))) return { ...c(+m[1], null, '', m[0].length, 0.8), only: true };
  // Nummernspalte: „1      Was bedeutet …“ (Ziffer allein, Text weit rechts daneben)
  const p = line.parts;
  // („20 + 5 = “ aus den Zellen einer Rechentabelle ist keine Nummernspalte: dahinter steht kein Rechenzeichen)
  if (p && p.length > 1 && /^\(?\d{1,2}\)?$/.test(p[0].str.trim()) && p[1].x0 - p[0].x1 > 0.5 * line.h && !/^\s*[+\-−–×·*:/÷=<>]/.test(p[1].str)) {
    return { main: +p[0].str.replace(/\D/g, ''), dot: null, sub: '', textX: p[1].x0, w: 0.9 };
  }
  if ((m = t.match(RE_NUM_TEXT))) return { ...c(+m[1], null, '', m[0].length, 0.6), only: true, weak: true }; // „1 Löse die Gleichung.“ ohne Punkt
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

/**
 * Überschriften „1. … 2. … 3. …“ mit je eigener Nummernfolge darunter („1. 2. 3. 4. 5.“, dann „1. 2. 3.“ …) → Abschnitte.
 * Gibt Anker zurück (Überschriften „1“, „2“ …, Unterpunkte „1.1“, „1.2“ …) oder null.
 */
function restartSections(cands) {
  const plain = cands.filter((c) => c.dot == null && !c.sub && !c.only && !c.weak).sort((a, b) => a.page - b.page || a.y0 - b.y0);
  for (let st = 0; st < plain.length - 1; st++) {
    if (plain[st].main !== 1 || plain[st + 1].main !== 1) continue;
    const secs = [];
    let idx = st, k = 1;
    while (idx < plain.length && plain[idx].main === k) {
      const head = plain[idx++];
      const run = [];
      while (idx < plain.length && plain[idx].main === run.length + 1) run.push(plain[idx++]);
      if (!run.length) break;
      secs.push({ head, run });
      k++;
    }
    if (secs.length < 2) continue;
    const all = secs.flatMap((x) => x.run);
    if (all.length < 4) continue;
    const hx = secs.map((x) => x.head.x0), rx = all.map((c) => c.x0);
    if (Math.max(...hx) - Math.min(...hx) > 14 || Math.max(...rx) - Math.min(...rx) > 14) continue;
    const out = [];
    secs.forEach((x, si) => {
      out.push({ ...x.head, main: si + 1, dot: null, sub: '' });
      x.run.forEach((c, j) => out.push({ ...c, main: si + 1, dot: j + 1, sub: '' }));
    });
    return out;
  }
  return null;
}

/**
 * Überschriften ohne Punkt („1 Suche …“, „2 Bilde Sätze …“) mit eigener Nummernfolge darunter („1. … 6.“):
 * Die Überschriften sind die Aufgaben, die Nummern darunter ihre Unterpunkte (2.1, 2.2 …). Gibt Anker zurück oder null.
 */
function headedLists(cands) {
  const pos = (a, b) => a.page - b.page || a.y0 - b.y0;
  const heads = cands.filter((c) => ((c.weak && c.only) || c.w === 0.9) && c.dot == null && !c.sub).sort(pos);
  // (eine Nummer allein vor der Lücke „4. ______ , Moritz …“ zählt mit, wenn sie in der Spalte der Liste steht)
  const items = cands.filter((c) => !c.weak && c.dot == null && !c.sub && (c.w === 1 ? !c.only : c.only && c.w === 0.8)).sort(pos);
  if (heads.length < 2 || items.length < 3) return null;
  const chainH = [];
  for (const h of heads) if (h.main === chainH.length + 1) chainH.push(h);
  if (chainH.length < 2) return null;
  const out = [];
  let runs = 0, total = 0;
  chainH.forEach((h, k) => {
    const next = chainH[k + 1];
    out.push({ ...h, dot: null, sub: '' });
    const mine = items.filter((c) => pos(c, h) > 0 && (!next || pos(c, next) < 0));
    const run = [];
    for (const c of mine) if (c.main === run.length + 1 && (!c.only || (run.length && Math.abs(c.x0 - run[0].x0) <= 14))) run.push(c);
    if (run.length >= 2) {
      runs++;
      total += run.length;
      run.forEach((c, j) => out.push({ ...c, main: h.main, dot: j + 1, sub: '' }));
    }
  });
  if (!runs || total < 3) return null;
  const xs = out.map((c) => c.x0);
  if (Math.max(...xs) - Math.min(...xs) > 40) return null;
  return out;
}


/** Farbige Nummernkästchen am linken Rand (≈ quadratisch, 14–34 pt, fast voll) in der dunklen Belegung; mindestens zwei untereinander in einer Spalte */
function numberBadges(dark, wPt) {
  const { w, h, data } = dark, seen = new Uint8Array(w * h), out = [];
  for (let y0 = 0; y0 < h; y0++) for (let x0 = 0; x0 < Math.min(w, wPt * 0.25); x0++) {
    const i0 = y0 * w + x0;
    if (!data[i0] || seen[i0]) continue;
    const st = [i0];
    seen[i0] = 1;
    let n = 0, mx0 = x0, mx1 = x0, my0 = y0, my1 = y0;
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i - x) / w;
      n++;
      if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
      if (mx1 - mx0 > 60 || my1 - my0 > 60) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && data[j] && Math.abs((j % w) - x) <= 1) (seen[j] = 1), st.push(j);
    }
    const bw = mx1 - mx0 + 1, bh = my1 - my0 + 1;
    if (bw >= 14 && bw <= 34 && bh >= 14 && bh <= 34 && Math.abs(bw - bh) <= 6 && n >= 0.62 * bw * bh) out.push({ x0: mx0, x1: mx1 + 1, y0: my0, y1: my1 + 1 });
  }
  // eine Spalte: Kästchen mit etwa gleichem linken Rand, mindestens zwei
  return out.filter((b) => out.filter((q) => Math.abs(q.x0 - b.x0) <= 6).length >= 2).sort((a, b) => a.y0 - b.y0);
}

/** Findet Aufgabenanfänge. pages: [{ lines }] → [{ id, main, sub, page, line, textX }] in Lesereihenfolge */
export function detectAnchors(pages) {
  const cands = [];
  pages.forEach((pg, pi) => {
    const pageW = pg.wPt || 595;
    // Antwortzeilen hinter einem Ankreuzkästchen/-kreis („○ 3 h 40 min“) sind keine Aufgaben, auch wenn die Zeile mit einer Ziffer beginnt
    const boxes = ((pg.scan && pg.scan.cells) || []).filter((q) => q.x1 - q.x0 <= 16 && q.y1 - q.y0 <= 16 && Math.abs((q.x1 - q.x0) - (q.y1 - q.y0)) <= 4);
    const afterBox = (line) => boxes.some((q) => line.x0 - q.x1 >= -2 && line.x0 - q.x1 <= 14 && line.y1 > q.y0 + 1 && line.y0 < q.y1 - 1);
    pg.lines.forEach((line, li) => {
      const c = afterBox(line) ? null : candidateOf(line, pageW, 0.45, !!pg.ocr);
      // „1 Löse …“ (Zahl ohne Punkt) zählt nur als erste Aufgabe mit mindestens zwei Teilaufgaben a) b) darunter
      if (c && c.main >= 1) cands.push({ ...c, page: pi, line: li, x0: line.x0, y0: line.y0 });
      // Foto-OCR verschluckt oft die kleine Ziffer fett gedruckter Überschriften („EXERCISE Bilde das …“):
      // Wort ohne Nummer am Zeilenanfang → Nummer folgt aus der Reihenfolge (zuletzt gefundene Wort-Aufgabe + 1)
      else if (!c && pg.ocr && RE_WORD_NONUM.test(line.text) && line.x0 <= pageW * 0.45) {
        const m = line.text.match(RE_WORD_NONUM);
        cands.push({ main: null, dot: null, sub: '', textX: lineTextX(line, m[0].length), w: 1.1, unnum: true, page: pi, line: li, x0: line.x0, y0: line.y0 });
      }
    });
  });
  // Foto: die Ziffer im farbigen Kästchen vor der Überschrift („■1 ss oder ß?“) liest die Texterkennung nicht → Kästchen suchen, Nummer aus der Reihenfolge
  pages.forEach((pg, pi) => {
    if (!pg.ocr || !pg.scan || !pg.scan.dark) return;
    const bs = numberBadges(pg.scan.dark, pg.wPt || 595);
    if (bs.length < 2) return;
    const here = cands.filter((c) => c.page === pi && !c.unnum);
    if (here.length >= bs.length) return;
    for (const b of bs) {
      const li = pg.lines.findIndex((l) => l.x0 >= b.x0 - 4 && l.x0 - b.x1 < 120 && l.y0 < b.y1 - 2 && l.y1 > b.y0 + 2);
      if (li < 0 || cands.some((c) => c.page === pi && c.line === li)) continue;
      const l = pg.lines[li];
      cands.push({ main: null, dot: null, sub: '', textX: Math.max(l.x0, b.x1 + 4), w: 1.1, unnum: true, badge: true, page: pi, line: li, x0: b.x0, y0: l.y0 });
    }
  });
  cands.sort((a, b) => a.page - b.page || a.y0 - b.y0);
  if (cands.some((c) => c.unnum)) {
    let lastMain = 0;
    for (const c of cands) {
      if (c.unnum) c.main = ++lastMain;
      else if (c.w === 1.25 && c.dot == null) lastMain = c.main;
    }
    // „Exercise 3“ gelesen, aber davor nur eine fehlende Nummer → Nummern davor rückwärts zählen
    for (let i = cands.length - 1; i >= 0; i--) {
      const c = cands[i];
      if (!c.unnum) continue;
      const nx = cands.slice(i + 1).find((q) => q.w === 1.25 && q.dot == null);
      if (nx && c.main >= nx.main) c.main = Math.max(1, nx.main - cands.slice(i + 1).filter((q) => q.unnum && q.y0 < nx.y0).length - 1);
    }
  }
  // Nummerierung beginnt unter jeder Überschrift neu („1. Find out …“ → 1. 2. 3. 4. 5.; „2. Finish …“ → 1. 2. 3.): Abschnitte mit Unternummern 1.1, 1.2 …
  const rs = restartSections(cands);
  // längste stimmige Folge (1, 2, 3 … oder 4, 5, 6 … oder 1.1, 1.2, 2.1 …) in derselben Spalte
  const n = cands.length;
  const best = new Array(n).fill(-Infinity), from = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const ci = cands[i];
    const own = ci.w - 0.002 * ci.x0 - (ci.only ? 0.1 : 0);
    best[i] = own + ((ci.main === 1 && (ci.dot == null || ci.dot === 1)) || (ci.sub === 'a' && ci.main === 1) ? 0.3 : 0);
    for (let j = 0; j < i; j++) {
      let pen = step(cands[j], ci);
      // Seitenausschnitt: zwischen zwei Seiten fehlen Aufgaben („2.“ auf Seite 1, „5.“ auf Seite 2)
      if (pen == null && ci.page > cands[j].page && ci.dot == null && !ci.sub && cands[j].dot == null && !cands[j].sub && !ci.only && !cands[j].only && !ci.weak && !cands[j].weak && ci.main - cands[j].main >= 3 && ci.main - cands[j].main <= 4) pen = 0.7 + 0.1 * (ci.main - cands[j].main - 3);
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
  // (außer darunter stehen a) b) … Teilaufgaben – dann ist es „1 Löse …“ mit Teilaufgaben)
  // (nur „1 Löse …“ ohne Punkt: erst ab drei Aufgaben in Folge oder als erste Aufgabe mit mindestens zwei Teilaufgaben a) b) darunter)
  if (chain.length < 3 && chain.length && (chain.length === 1 ? chain[0].w < 1 : chain.every((c) => c.weak))) {
    const c0 = chain[0], ln0 = pages[c0.page].lines[c0.line];
    let subs = 0;
    for (const l of pages[c0.page].lines) if (l.y0 > ln0.y0 && /^\(?[a-d]\)\s/.test(l.text)) subs++;
    if (chain.length > 1 || c0.main !== 1 || subs < 2) chain.length = 0;
  }
  // eine einzelne hohe Zahl („25. 305“ – Foto-OCR liest eine Rechnung als Nummer) ist keine Aufgabe
  if (chain.length === 1 && chain[0].main >= 10 && chain[0].w < 1.25 && chain[0].dot == null) chain.length = 0;
  // eine einzelne „Aufgabe“ ganz unten auf der Seite („Seite (1) …“ in der Fußzeile) ist keine Aufgabe
  if (chain.length === 1 && pages[chain[0].page].hPt && pages[chain[0].page].lines[chain[0].line].y0 > pages[chain[0].page].hPt * 0.92) chain.length = 0;
  // zwei Zahlen ab 10 ohne Punkt („27“, „28“ aus Tabellenzellen eines Zahlenrätsels) sind keine Aufgabenliste
  if (chain.length && chain.length <= 2 && chain[0].main >= 10 && chain.every((c) => c.dot == null && !c.sub)) chain.length = 0;
  const hl = rs ? null : headedLists(cands);
  if (rs) (chain.length = 0), chain.push(...rs);
  else if (hl) (chain.length = 0), chain.push(...hl);
  // Weitere Spalten: „9. … 10. …“ rechts neben „1. … 8. …“ (gleiche Zeilenhöhe wie ein Anker links, Nummer = letzte + 1)
  if (chain.length >= 3) {
    const far = [];
    pages.forEach((pg, pi) => pg.lines.forEach((line, li) => {
      const c = candidateOf(line, pg.wPt || 595, 0.8);
      if (c && c.main >= 1 && c.dot == null && !c.sub && !c.only) far.push({ ...c, page: pi, line: li, x0: line.x0, y0: line.y0 });
    }));
    const yOf = (c) => pages[c.page].lines[c.line].y0;
    const plainMain = chain.filter((c) => c.dot == null && !c.sub);
    let last = plainMain[plainMain.length - 1];
    for (let guard = 0; guard < 4 && last; guard++) {
      const wantN = last.main + 1;
      const W = pages[last.page].wPt || 595;
      const first = far.find((f) => f.main === wantN && f.page === last.page && f.x0 > last.x0 + 0.15 * W && (chain.some((c) => c.page === f.page && Math.abs(yOf(c) - f.y0) < 4) || far.some((g) => g.page === f.page && g.x0 < f.x0 - 0.15 * W && Math.abs(g.y0 - f.y0) < 4)));
      if (!first) break;
      const col = [first];
      for (;;) {
        const prev = col[col.length - 1];
        const nx = far.find((f) => f.main === prev.main + 1 && f.page === prev.page && Math.abs(f.x0 - prev.x0) < 14 && f.y0 > prev.y0);
        if (!nx) break;
        col.push(nx);
      }
      if (col.length < 2) break;
      chain.push(...col);
      last = col[col.length - 1];
    }
  }
  const colXs = [];
  for (const c of chain) if (!colXs.some((x) => Math.abs(x - c.x0) < 20)) colXs.push(c.x0);
  colXs.sort((a, b) => a - b);
  const multiCol = colXs.length > 1 && colXs.every((x, i) => i === 0 || x - colXs[i - 1] > 0.15 * (pages[chain[0].page].wPt || 595));
  // Nur eingerückte Überschrift („Aufgabe 7“ mittig, „Aufgabe 8“ links): Reihenfolge läuft streng von oben nach unten → eine Spalte
  const yDown = chain.every((c, i) => i === 0 || chain[i - 1].page !== c.page || pages[c.page].lines[c.line].y0 > pages[c.page].lines[chain[i - 1].line].y0 + 4);
  const colIdx = (x) => (multiCol && !yDown ? colXs.findIndex((q) => Math.abs(q - x) < 20) : 0);
  const anchors = chain.map((c) => ({ id: idOf(c), main: c.main, sub: c.dot != null ? String(c.dot) : c.sub, page: c.page, line: c.line, textX: c.textX, ...(multiCol && !yDown ? { col: colIdx(c.x0) } : {}) }));
  // Teilaufgaben „a)“, „b)“ unter einer Aufgabe
  const out = [];
  const key = (a) => a.page * 1e5 + pages[a.page].lines[a.line].y0;
  const sorted = [...anchors].sort((a, b) => key(a) - key(b));
  sorted.forEach((a0, k) => {
    let a = a0;
    // „1. a) Erkläre …“: die Zeile der Aufgabe ist schon Teilaufgabe a
    const la = pages[a.page].lines[a.line];
    const ma = !a.sub && la.text.match(/^(?:\S+?\s*)?\d{1,2}\s*[.)]?\s*(a\)\s+)/i);
    if (ma) a = { ...a, id: `${a.main}a`, sub: 'a', textX: lineTextX(la, ma[0].length) };
    out.push(a);
    if (/\d$/.test(a.id) && a.sub) return; // 1.1-Stil hat keine Buchstaben darunter
    const stop = sorted[k + 1] ? key(sorted[k + 1]) : Infinity;
    // „a) … b) … c) …“ in einer Zeile nebeneinander (mehrere Spalten): Reihenfolge Zeile für Zeile, von links nach rechts
    if (!a.sub) {
      const cand = [];
      for (let pi = a.page; pi < pages.length; pi++) {
        const lines = pages[pi].lines;
        for (let li = pi === a.page ? a.line + 1 : 0; li < lines.length; li++) {
          const l = lines[li];
          if (pi * 1e5 + l.y0 >= stop) break;
          if (l.x0 < pages[a.page].lines[a.line].x0 - 6 || boxLeftOf(pages[pi], l)) continue;
          const m = l.text.match(RE_SUB);
          if (m) cand.push({ pi, li, l, letter: m[1] || m[2], len: m[0].length });
        }
      }
      // Zeilenbänder
      const bands = [];
      for (const c of cand.sort((p, q) => p.pi - q.pi || p.l.y0 - q.l.y0 || p.l.x0 - q.l.x0)) {
        const b = bands[bands.length - 1];
        if (b && b.pi === c.pi && Math.abs(b.y - c.l.y0) < 0.6 * c.l.h) b.items.push(c);
        else bands.push({ pi: c.pi, y: c.l.y0, items: [c] });
      }
      if (bands.some((b) => b.items.length >= 2)) {
        const seq = [];
        let w = 'a';
        for (const b of bands) for (const c of b.items.sort((p, q) => p.l.x0 - q.l.x0)) if (c.letter === w || (w === 'j' && c.letter === 'k')) (seq.push(c), (w = LETTERS[LETTERS.indexOf(c.letter) + 1]));
        if (seq.length >= 3 && seq.length >= cand.length * 0.7) {
          const xs = [];
          for (const c of seq) if (!xs.some((x) => Math.abs(x - c.l.x0) < 20)) xs.push(c.l.x0);
          xs.sort((p, q) => p - q);
          for (const c of seq) out.push({ id: `${a.main}${c.letter}`, main: a.main, sub: c.letter, page: c.pi, line: c.li, textX: lineTextX(c.l, c.len), scol: xs.findIndex((x) => Math.abs(x - c.l.x0) < 20) });
          return;
        }
      }
    }
    const want0 = a.sub && !/\d/.test(a.sub) ? LETTERS[LETTERS.indexOf(a.sub) + 1] : 'a';
    const colX = pages[a.page].lines[a.line].x0;
    const scanSubs = (minX) => {
      const got = [];
      let want = want0;
      for (let pi = a.page; pi < pages.length; pi++) {
        const lines = pages[pi].lines;
        for (let li = pi === a.page ? a.line + 1 : 0; li < lines.length; li++) {
          const l = lines[li];
          if (pi * 1e5 + l.y0 >= stop) break;
          if (l.x0 < minX || l.x0 > (pages[pi].wPt || 595) * 0.5) continue;
          if (boxLeftOf(pages[pi], l)) continue; // „☐ a) Mailand“ ist eine Antwortmöglichkeit, keine Teilaufgabe
          const m = subMatch(l.text, want);
          if (m) {
            got.push({ id: `${a.main}${want}`, main: a.main, sub: want, page: pi, line: li, textX: lineTextX(l, m[0].length), ...(a.col != null ? { col: a.col } : {}) });
            want = LETTERS[LETTERS.indexOf(want) + 1];
          }
        }
      }
      return got;
    };
    let subsFound = scanSubs(colX - 6);
    // Überschrift eingerückt („Aufgabe 2“ neben einem Symbol), die Teilaufgaben a) b) … stehen weiter links: dort suchen, wenn das mehr ergibt
    if (subsFound.length < 3) {
      const wide = scanSubs(colX - 45);
      if (wide.length >= 3 && wide.length > subsFound.length) subsFound = wide;
    }
    out.push(...subsFound);
  });
  return fillGaps(out.sort((a, b) => key(a) - key(b)), pages);
}

const idOf = (c) => (c.dot != null ? `${c.main}.${c.dot}` : `${c.main}${c.sub || ''}`);

// Steht links direkt vor der Zeile ein Ankreuzkästchen?
function boxLeftOf(page, l) {
  if (BOX_GLYPHS.test(l.text.slice(0, 2))) return true;
  const cells = page.scan ? page.scan.cells : [];
  return cells.some((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    if (!(w >= 6 && w <= 22 && h >= 6 && h <= 22 && c.x1 <= l.x0 + 2 && c.x1 >= l.x0 - 30 && Math.min(c.y1, l.y1) - Math.max(c.y0, l.y0) > 0.4 * h)) return false;
    // (Foto: im Raster fehlen einzelne Kästchen, dann zählt die Umgebung)
    if (page.ocr && cells.filter((d) => Math.abs(d.x1 - d.x0 - w) < 2.5 && Math.abs(d.y1 - d.y0 - h) < 2.5 && Math.abs(d.x0 - c.x0) < 5 * w && Math.abs(d.y0 - c.y0) < 5 * h).length >= 20) return false;
    // Kästchen eines Karo-/Rasterpapiers (Nachbarn mit gemeinsamer Kante) sind keine Ankreuzkästchen
    return !cells.some((d) => d !== c && (Math.abs(d.x0 - c.x1) < 2 || Math.abs(d.x1 - c.x0) < 2) && Math.min(d.y1, c.y1) - Math.max(d.y0, c.y0) > 0.6 * h);
  });
}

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
/**
 * Lineatur-Kästchen mitten im Satz (Grundschule: 3–4 eng gestapelte Linien gleicher Breite neben Text, „Der [____] trägt …“):
 * eine Lücke, geschrieben wird auf die vorletzte Linie.
 */
export function lineBoxes(page) {
  const scan = page.scan;
  if (!scan) return [];
  if (page._lineBoxes) return page._lineBoxes;
  const hs = [...scan.hsegs].filter((s) => s.x1 - s.x0 >= 30).sort((a, b) => a.y - b.y);
  const used = new Set(), boxes = [];
  // Grundschul-Lineatur über viele Zeilen, eng untereinander: je vier Linien (Mittelband etwas höher), Grundlinie = dritte
  for (const a of hs) {
    if (used.has(a)) continue;
    const col = hs.filter((b) => !used.has(b) && Math.abs(b.x0 - a.x0) < 3.5 && Math.abs(b.x1 - a.x1) < 3.5 && b.y >= a.y);
    if (col.length < 8 || col.length % 4) continue;
    const g = col.slice(1).map((c, i) => c.y - col[i].y);
    if (Math.max(...g) > 30 || g[1] < 1.25 * g[0] || Math.abs(g[0] - g[2]) > 2 || g.some((v, i) => i >= 4 && Math.abs(v - g[i - 4]) > 2.2)) continue;
    for (let i = 0; i < col.length; i += 4) boxes.push({ x0: a.x0, x1: a.x1, y0: col[i].y, y1: col[i + 3].y, y: col[i + 2].y, inline: false });
    col.forEach((c) => used.add(c));
  }
  for (const a of hs) {
    if (used.has(a)) continue;
    const chain = [a];
    for (const b of hs) {
      const last = chain[chain.length - 1];
      if (b === a || used.has(b) || b.y - last.y < 6 || b.y - last.y > 15) continue;
      const d0 = Math.abs(b.x0 - a.x0), d1 = Math.abs(b.x1 - a.x1);
      // (stößt der Zeigestrich einer Abbildung an die Linie, ist sie auf dieser Seite länger)
      if ((d0 < 3.5 && d1 < 3.5) || (chain.length >= 2 && ((d0 < 3.5 && b.x1 > a.x1 && d1 < 100) || (d1 < 3.5 && b.x0 < a.x0 && d0 < 100)))) chain.push(b);
    }
    if (chain.length < 3 || chain.length > 5) continue;
    const y0 = chain[0].y, y1 = chain[chain.length - 1].y;
    if (y1 - y0 > 55) continue;
    // (die letzten Zeilen eines Karofelds sind keine Lineatur)
    if ((scan.cells || []).filter((c) => c.x1 - c.x0 < 24 && c.y1 - c.y0 < 24 && c.y0 > y0 - 3 && c.y1 < y1 + 3 && c.x0 > a.x0 - 4 && c.x1 < a.x1 + 4).length >= 12) continue;
    // Text auf gleicher Höhe, links oder rechts direkt daneben
    const inline = page.lines.some((l) => l.y0 < y1 && l.y1 > y0 + 3 && l.y1 < y1 + 8 && ((l.x1 <= a.x0 + 2 && l.x1 > a.x0 - 40) || (l.x0 >= a.x1 - 2 && l.x0 < a.x1 + 40)) && !/[_…]{3,}/.test(l.text));
    // Schreiblineatur (4 Linien im Abstand von ~9–11 pt, Grundlinie = dritte): auch ohne Text daneben
    const gaps = chain.slice(1).map((c, i) => c.y - chain[i].y);
    const lineatur = chain.length >= 4 && Math.max(...gaps) <= 13 && Math.max(...gaps) - Math.min(...gaps) <= 2 && a.x1 - a.x0 >= 110;
    if (!inline && !lineatur) continue;
    chain.forEach((c) => used.add(c));
    boxes.push({ x0: a.x0, x1: a.x1, y0, y1, y: chain[chain.length - 2].y, inline });
  }
  // eine der vier Linien fehlt (auf dem Foto mit dem Zeigestrich verschmolzen): so breit und so hoch wie die anderen Lineatur-Kästchen
  if (page.ocr && boxes.length >= 2) for (const a of hs) {
    if (used.has(a)) continue;
    const m = boxes.find((b) => Math.abs(b.x1 - b.x0 - (a.x1 - a.x0)) < 5), H = m && m.y1 - m.y0;
    if (!m) continue;
    const rest = hs.filter((b) => b !== a && !used.has(b) && Math.abs(b.x0 - a.x0) < 3.5 && Math.abs(b.x1 - a.x1) < 3.5 && b.y > a.y && b.y < a.y + H + 2.5);
    if (rest.length !== 2 || Math.abs(rest[1].y - a.y - H) > 2.5 || ![1, 2].some((k) => Math.abs(rest[0].y - a.y - (k * H) / 3) < 2)) continue;
    [a, ...rest].forEach((c) => used.add(c));
    boxes.push({ x0: a.x0, x1: a.x1, y0: a.y, y1: rest[1].y, y: a.y + m.y - m.y0, inline: false });
  }
  return (page._lineBoxes = boxes);
}

function writeSegments(page) {
  const out = [];
  const scan = page.scan;
  const cells = scan ? scan.cells : [];
  // Tabellen-/Rasterrand: die Zellen unter/über der Linie decken sie größtenteils ab. Ein einzelnes kleines
  // Kästchen/Symbol (Wolke, Kreis < 30 pt) am Anfang einer Schreiblinie macht sie nicht zum Tabellenrand.
  const border = (s) => {
    let cover = 0, big = false;
    for (const c of cells) {
      if (!(Math.abs(c.y0 - s.y) < 2.5 || Math.abs(c.y1 - s.y) < 2.5)) continue;
      const ov = Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0);
      if (ov <= 0.6 * Math.min(c.x1 - c.x0, s.x1 - s.x0)) continue;
      cover += ov;
      if (c.x1 - c.x0 >= 30) big = true;
    }
    return big || cover >= 0.5 * (s.x1 - s.x0);
  };
  // Liegen Buchstaben auf der „Linie“, ist es ein Stück Schrift (z. B. die Unterkanten runder Buchstaben)
  // (Foto: die Lage einzelner Buchstaben ist nur geschätzt – ist im Bild über der Linie nichts, steht dort auch kein Text)
  const throughText = (s) =>
    !(page.ocr && page.scan && page.scan.dark && roomAbove(page, s.x0 + 3, s.x1 - 3, s.y, 12) >= 7) &&
    page.lines.some((l) => s.y > l.y0 - 1 && s.y < l.y1 + 1 && l.x1 > s.x0 && l.x0 < s.x1 && charsOf(l).filter((c) => c.x > s.x0 + 2 && c.x < s.x1 - 2 && !/[\s_.…·\-–—]/.test(c.ch)).length >= 2);
  // Oberkante eines (auch schief liegenden) Wortkärtchens: gleich darunter steht ein Wort, unter dem Wort die Unterkante
  const cards = scan ? page.lines.flatMap((l) => {
    const ps = (l.parts && l.parts.length ? l.parts : [l]).map((p) => ({ x0: p.x0, x1: p.x1, y0: l.y0, y1: l.y1 }));
    // (mehrere Kärtchen nebeneinander, ihre Kanten sind auf dem Foto eine Linie)
    const run = [];
    for (const p of ps) { const q = run[run.length - 1]; if (q && p.x0 - q.x1 < 26) q.x1 = Math.max(q.x1, p.x1); else run.push({ ...p }); }
    return ps.length > 1 ? [...ps, ...run] : ps;
  }) : [];
  const wordCard1 = (s) => cards.some((p) => s.y > p.y0 - 5 && s.y < p.y0 + 5 && Math.min(p.x1 + 6, s.x1) - Math.max(p.x0 - 6, s.x0) > 0.6 * (s.x1 - s.x0) && scan.hsegs.some((o) => o.y > p.y1 - 5 && o.y < p.y1 + 5 && Math.min(p.x1, o.x1) - Math.max(p.x0, o.x0) > 0.4 * Math.min(p.x1 - p.x0, o.x1 - o.x0) && o.x1 - o.x0 > 0.3 * (s.x1 - s.x0) && Math.min(s.x1, o.x1) - Math.max(s.x0, o.x0) >= (p.x1 - p.x0 < 80 ? -0.3 * (p.x1 - p.x0) : 0)));
  // (ein höher sitzendes Kärtchen in der Reihe: seine Unterkante ist auf dem Foto manchmal nicht zu sehen)
  const wordCard = (s) => wordCard1(s) || (!!page.ocr && s.x1 - s.x0 < 70 && cards.some((p) => s.y > p.y0 - 5 && s.y < p.y0 + 5 && Math.min(p.x1 + 6, s.x1) - Math.max(p.x0 - 6, s.x0) > 0.6 * (s.x1 - s.x0)) && scan.hsegs.some((o) => Math.abs(o.y - s.y) < 6 && o.x1 < s.x0 + 6 && o.x1 > s.x0 - 40 && wordCard1(o)));
  const boxes = lineBoxes(page);
  const inBox = (s) => boxes.some((b) => s.x0 > b.x0 - 4 && s.x1 < b.x1 + 4 && s.y > b.y0 - 3 && s.y < b.y1 + 3);
  const scanSegs = boxes.map((b) => ({ x0: b.x0, x1: b.x1, y: b.y, src: 'scan', box: true }));
  if (scan) {
    // Lücken mitten im Wort („Wei__en“, siehe withWordGaps) haben eigene Regeln: sie sind oft kürzer als eine Schreiblinie
    const words = page.wordParts ? wordGaps(page.wordParts.filter((q) => !inBox(q))) : [];
    words.forEach((s) => scanSegs.push({ ...s, src: 'scan', word: true }));
    for (const s0 of scan.hsegs) {
      if (words.some((s) => sameLine(s, s0))) continue;
      if (s0.x1 - s0.x0 < 20 || s0.above > 0.35 || inBox(s0) || border(s0)) continue;
      // Buchstaben, die die Linie berühren („Kat____e“: Unterkante von a und t hängt an der Lücke): Enden bis zum Textrand kürzen
      const s = { x0: s0.x0, x1: s0.x1, y: s0.y };
      let trimmed = false;
      for (const l of s0.x1 - s0.x0 < 80 ? page.lines : []) {
        if (s.y < l.y0 + 0.6 * l.h || s.y > l.y1 + 0.3 * l.h) continue; // nur Linien auf der Grundlinie dieser Zeile
        for (const p of l.parts || []) {
          if (p.x1 > s.x0 + 1 && p.x0 < s.x0 + 1 && p.x1 < s.x0 + 30 && p.x1 < s.x1 - 14) (s.x0 = p.x1 + 0.5), (trimmed = true);
          else if (p.x0 < s.x1 - 1 && p.x1 > s.x1 - 1 && p.x0 > s.x1 - 30 && p.x0 > s.x0 + 14) (s.x1 = p.x0 - 0.5), (trimmed = true);
        }
      }
      if (s.x1 - s.x0 < (trimmed ? 24 : 16) || throughText(s) || wordCard(s)) continue;
      // „______ . ______, il demande“: der Punkt zwischen zwei Lücken sitzt auf der Linie
      const dot = s.x1 - s.x0 > 80 && page.lines.find((l) => /^\s*[.,;:]\s*$/.test(l.text) && l.x0 > s.x0 + 30 && l.x1 < s.x1 - 30 && l.y0 < s.y && l.y1 > s.y - 6);
      if (dot) scanSegs.push({ x0: s.x0, x1: dot.x0 - 2, y: s.y, src: 'scan' }, { x0: dot.x1 + 3, x1: s.x1, y: s.y, src: 'scan' });
      else scanSegs.push({ x0: s.x0, x1: s.x1, y: s.y, src: 'scan' });
    }
  }
  // Fotos: ein einzelner kurzer Strich ohne Text auf seiner Höhe und ohne gleich lange Linien daneben oder darunter gehört zu einer Zeichnung (Uhr, Maschine)
  if (page.ocr) for (let i = scanSegs.length - 1; i >= 0; i--) {
    const s = scanSegs[i], w = s.x1 - s.x0;
    if (s.word || s.box || w >= 40 || page.lines.some((l) => /[\p{L}\d]/u.test(l.text) && l.y0 < s.y + 2 && l.y1 > s.y - 4 && l.x1 > s.x0 - 150 && l.x0 < s.x1 + 150)) continue;
    const g = page.scan && page.scan.hsegs.find((o) => Math.abs(o.y - s.y) < 0.1 && Math.abs(o.x0 - s.x0) < 1);
    if ((g && Math.max(g.above, g.below) > 0.2) || !scanSegs.some((o) => o !== s && Math.abs(o.x1 - o.x0 - w) < 0.25 * w && (Math.abs(o.y - s.y) < 3 || Math.abs(o.x0 - s.x0) < 6))) scanSegs.splice(i, 1);
  }
  // Unterstriche/Punkte im Text („_____“, „Antwort: ______“, „im Jahr ____ begann“)
  const textSegs = [];
  for (const l of page.lines) {
    const ch = charsOf(l);
    let s = -1;
    for (let i = 0; i <= ch.length; i++) {
      const on = i < ch.length && /[_…]/.test(ch[i].ch) || (i < ch.length && ch[i].ch === '.' && ((ch[i + 1] && /[.…]/.test(ch[i + 1].ch)) || (ch[i - 1] && /[.…]/.test(ch[i - 1].ch))));
      if (on && s < 0) s = i;
      if (!on && s >= 0) {
        if (i - s >= 4) {
          const x0 = ch[s].x - 2, x1 = ch[i - 1].x + 2;
          const y = /_/.test(ch[s].ch) ? l.y1 - 0.12 * l.h : l.y1 - 0.24 * l.h;
          if (x1 - x0 >= (i - s >= 5 ? 14 : 16)) textSegs.push({ x0, x1, y, src: 'text' });
        }
        s = -1;
      }
    }
  }
  // Das Bild verbindet Unterstriche über das Leerzeichen hinweg („____ ____“ = zwei Lücken): dann gelten die Lücken aus dem Text
  for (const s of scanSegs) {
    const inside = textSegs.filter((t) => Math.abs(t.y - s.y) < 4 && t.x0 > s.x0 - 3 && t.x1 < s.x1 + 3);
    if (inside.length < 2 || s.word) out.push(s);
  }
  for (const t of textSegs) {
    if (!out.some((o) => Math.abs(o.y - t.y) < 6.5 && Math.min(o.x1, t.x1) - Math.max(o.x0, t.x0) > 0.5 * (t.x1 - t.x0))) out.push(t);
  }
  // Lesereihenfolge: gleiche Zeile (±3 pt) von links nach rechts
  return out.sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x0 - b.x0 : a.y - b.y));
}

// Liegt die Linie in einer Textzeile? → Lücke (Text davor UND danach, oder Satzende) oder Linie mit Beschriftung („Antwort:“)
function classifySegment(seg, lines, contentW, tol = 2) {
  if (seg.word) {
    const { word, ...rest } = seg, c = classifySegment(rest, lines, contentW, tol);
    if (c.kind === 'blank' && (c.left || c.right)) return c;
    const line = c.line || lines.filter((l) => seg.y > l.y0 - 2 && seg.y < l.y1 + 0.5 * l.h).sort((p, q) => Math.min(Math.abs(p.x1 - seg.x0), Math.abs(p.x0 - seg.x1)) - Math.min(Math.abs(q.x1 - seg.x0), Math.abs(q.x0 - seg.x1)))[0];
    const t = `${seg.left} ${seg.right}`.trim();
    return { kind: 'blank', line: line || { text: t, raw: t, parts: [], x0: seg.x0, x1: seg.x1, y0: seg.y - 9, y1: seg.y + 2, h: 11 }, left: seg.left, right: seg.right };
  }
  if (seg.box) {
    // Lineatur-Kästchen im Satz: immer eine Lücke; Text davor/dahinter steht evtl. in getrennten Zeilenstücken
    const near = lines.filter((l) => l.y0 < seg.y + 4 && l.y1 > seg.y - 30);
    const L = near.filter((l) => l.x1 <= seg.x0 + 2 && l.x1 > seg.x0 - 40).sort((p, q) => q.x1 - p.x1)[0];
    const R = near.filter((l) => l.x0 >= seg.x1 - 2 && l.x0 < seg.x1 + 40).sort((p, q) => p.x0 - q.x0)[0];
    const ref = L || R;
    if (ref) return { kind: 'blank', line: ref, left: L ? textBefore(L, seg.x0) : '', right: R ? textAfter(R, seg.x1) : '' };
  }
  for (const l of lines) {
    if (seg.y < l.y0 - 1 || seg.y > l.y1 + 0.45 * l.h) continue;
    // (Zeile mit Listennummer: Pfeil „→“ zwischen Wort und Linie wird auf Fotos oft nicht gelesen, die Lücke wächst auf ~50 pt)
    if (l.x1 < seg.x0 - (/^\s*\(?\d{1,2}[.)]\s/.test(l.text) ? 55 : 30) || l.x0 > seg.x1 + 30) continue;
    const all = charsOf(l);
    const ch = all.filter((c) => !/[\s_.…·]/.test(c.ch));
    let left = ch.filter((c) => c.x < seg.x0 + 1), leftStr = null;
    // Text rechts hinter einer großen Lücke (Wortkasten am Rand auf gleicher Höhe) gehört nicht zur Lücke
    let right = ch.filter((c) => c.x > seg.x1 - 1);
    {
      const cut = right.findIndex((c, i) => i > 0 && c.x - right[i - 1].x > 3.5 * l.h);
      if (cut > 0) right = right.slice(0, cut);
    }
    // „Der Briefträger ______ ein Paket.“: Text vor der Linie steht in einem eigenen Zeilenstück
    if (!left.length) {
      // (Symbole/Bildchen zwischen Satzanfang und Lücke: das Zeilenstück davor kann bis ~110 pt entfernt enden)
      const L2 = lines.filter((o) => o !== l && o.x1 <= seg.x0 + 2 && o.x1 > seg.x0 - 110 && o.y0 < seg.y + 2 && o.y1 > seg.y - 0.9 * o.h && hasLetters(o.text)).sort((p, q) => q.x1 - p.x1)[0];
      if (L2) (left = charsOf(L2).filter((c) => !/[\s_.…·]/.test(c.ch))), (leftStr = textBefore(L2, seg.x0).replace(/^[\s,;:.!?]+/, ''));
    }
    const leftNear = left.filter((c) => c.x > seg.x0 - 60);
    // Satzzeichen direkt hinter der Linie („… im Jahr ____.“) → Lücke
    const punct = all.some((c) => /[.,;:!?)]/.test(c.ch) && c.x > seg.x1 - 3 && c.x < seg.x1 + 8);
    if (!left.length && !right.length && !punct) continue;
    if ((right.length && right.some((c) => c.x < seg.x1 + 40)) || punct) {
      // mit Wortabständen (PDF-Text): der Satzabgleich vergleicht Wörter; Foto-Texterkennung liefert die Abstände ohnehin selbst
      const spaced = (arr) => (arr.length ? all.filter((c) => c.x >= arr[0].x && c.x <= arr[arr.length - 1].x && !/[_.…·]/.test(c.ch)).map((c) => c.ch).join('').replace(/\s+/g, ' ').trim() : '');
      return { kind: 'blank', line: l, left: leftStr != null ? leftStr : spaced(left), right: spaced(right) };
    }
    if (leftNear.length) {
      const leftText = textBefore(l, seg.x0);
      const long = seg.x1 - seg.x0 > 0.35 * contentW;
      // Text direkt hinter der Linie steht in einem eigenen Zeilenstück („Klaus ______ mit dem Roller.“): Lücke im Satz
      const R2 = lines.find((o) => o !== l && o.x0 >= seg.x1 - tol && o.x0 < seg.x1 + 40 && o.y0 < seg.y + 2 && o.y1 > seg.y - 0.9 * o.h && (hasLetters(o.text) || /^\s*[€$%°]\s*[.,;]?\s*$/.test(o.text)));
      // („Anne: ____ are American.“ – ein Satz nach dem Namen; „Länge: ____ cm“ ist eine beschriftete Linie)
      if (R2 && (!/:\s*$/.test(leftText) || /^\p{Ll}{2,}\s+\p{L}{3}.*[.!?]$/u.test(R2.text.trim()) || /^[-–]\p{Ll}{4,}\s+\p{L}{3}/u.test(R2.text.trim()))) return { kind: 'blank', line: l, left: leftText, right: textAfter(R2, seg.x1) };
      if (/:\s*$/.test(leftText) || (long && leftText.split(/\s+/).length <= 3)) return { kind: 'line', label: leftText.trim(), line: l };
      return { kind: 'blank', line: l, left: leftText, right: '' };
    }
  }
  return { kind: 'line' };
}

function textBefore(l, x) {
  // (+3 pt: geschätzte Zeichenpositionen sind etwas ungenau)
  return charsOf(l).filter((c) => c.x < x + 3).map((c) => c.ch).join('').replace(/[_.…]{2,}.*$/, '').replace(/[_…]+$/, '').trimEnd();
}
function textAfter(l, x) {
  return charsOf(l).filter((c) => c.x > x).map((c) => c.ch).join('').replace(/^[_.…\s]+/, '').trimStart();
}

// freie Höhe über einer Linie/Lücke (bis zum nächsten Text/Bild darüber), höchstens `max` pt
export function roomAbove(page, x0, x1, y, max = 40) {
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
      // dicht über der Lücke (< 8 pt) zählt nur mehr als Rauschen/Randpixel des davorstehenden Worts
      if (occCount(occ, x0 + 1, y - d - 1, x1 - 1, y - d) >= (d < 8 ? Math.max(3, need) : need)) {
        room = d;
        break;
      }
    }
  }
  return Math.max(4, room);
}

const POINTS = /^\s*\/\s*\d+([.,]\d)?\s*(p\b|p\.|pkt|punkte|be\b|vp\b)/i;

// direkt unter der Linie eine gefüllte Fläche (Bild, Farbfläche)? → keine Schreiblinie
function filledBelow(page, s) {
  const occ = page.scan && page.scan.occ;
  if (!occ) return false;
  const seg = page.scan.hsegs.find((h) => Math.abs(h.y - s.y) < 1.5 && Math.min(h.x1, s.x1) - Math.max(h.x0, s.x0) > 0.6 * (s.x1 - s.x0));
  if (seg && seg.fillBelow > 9) return true;
  const x0 = s.x0 + 2, x1 = s.x1 - 2, y0 = s.y + 2.5, y1 = s.y + 8;
  const area = Math.max(1, (Math.ceil(x1) - Math.floor(x0)) * (Math.ceil(y1) - Math.floor(y0)));
  return occCount(occ, x0, y0, x1, y1) > 0.6 * area;
}

/** Foto: doppelter Rahmen – die innere Linie liegt noch in der Zelle. → Abstand oben und unten, ab dem der Inhalt beginnt */
function frameInset(m, c, ins) {
  if (!m || !m.data) return [ins, ins];
  const a = Math.round(c.x0 + 4), b = Math.round(c.x1 - 4);
  const full = (y) => { let n = 0; for (let x = a; x < b; x++) if (m.data[y * m.w + x]) n++; return n > 0.75 * (b - a); };
  const side = (from, d) => { let last = ins; for (let k = 0; k <= 6; k++) { const y = Math.round(from + d * k); if (y > 0 && y < m.h && full(y)) last = Math.max(last, k + 1.5); } return last; };
  return [side(c.y0, 1), side(c.y1 - 1, -1)];
}

/**
 * Foto: In einer Spalte gleich hoher Zellen ist eine doppelt oder dreimal so hoch, weil die Liniensuche eine Zwischenlinie (Doppelrahmen)
 * übersehen hat. Ist an der erwarteten Stelle durchgehend Tinte, wird die Zelle dort geteilt.
 */
function splitTall(page) {
  const { cells, dark: D } = page.scan;
  if (!page.ocr || !D || !D.data) return cells;
  const kx = D.w / (page.wPt || D.w), ky = D.h / (page.hPt || D.h);
  const strich = (c, y) => {
    const x0 = Math.round((c.x0 + 4) * kx), x1 = Math.round((c.x1 - 4) * kx);
    let n = 0;
    for (let x = x0; x < x1; x++) n += D.data[Math.round(y * ky) * D.w + x] ? 1 : 0;
    return n >= 0.85 * (x1 - x0);
  };
  return cells.flatMap((c) => {
    if (c.ring || c.x1 - c.x0 < 20) return [c];
    const hs = cells.filter((d) => d !== c && !d.ring && Math.abs(d.x0 - c.x0) < 3 && Math.abs(d.x1 - c.x1) < 3).map((d) => d.y1 - d.y0).sort((a, b) => a - b), h = hs[hs.length >> 1];
    const n = h >= 12 && hs.length >= 3 ? Math.round((c.y1 - c.y0) / h) : 1;
    if (n < 2 || n > 3 || Math.abs(c.y1 - c.y0 - n * h) > 0.12 * h) return [c];
    const ys = [];
    for (let k = 1; k < n; k++) {
      const m = c.y0 + (k * (c.y1 - c.y0)) / n, hit = [];
      for (let d = -4; d <= 4; d++) if (strich(c, m + d)) hit.push(m + d);
      if (!hit.length || hit.length > 6) return [c];
      ys.push((hit[0] + hit[hit.length - 1]) / 2);
    }
    return [c.y0, ...ys].map((y, i) => ({ ...c, y0: y, y1: ys[i] ?? c.y1 }));
  });
}

/** Ganze Seite vorbereiten: Linien, Kästen, Ankreuzkästchen */
export function pageFields(page) {
  if (page._fields) return page._fields;
  const lines = page.lines;
  const contentW = (page.wPt || 595) * 0.7;
  const nummern = lines.filter((l) => /^\s*\(?\d{1,2}[.)]\s*\p{L}{2}/u.test(l.text)), spalten = [];
  for (const l of nummern) if (!spalten.some((x) => Math.abs(x - l.x0) < 100) && nummern.filter((o) => Math.abs(o.x0 - l.x0) < 6).length >= 2) spalten.push(l.x0);
  // Zahlen einer senkrechten Achse: untereinander, von oben nach unten im gleichen Schritt kleiner („300, 200, 100“)
  const zahl = lines.flatMap((l) => (l.parts && l.parts.length ? l.parts : [{ str: l.text, x0: l.x0, x1: l.x1 }]).filter((p) => /^\d+([.,]\d+)?$/.test(p.str.trim())).map((p) => ({ n: +p.str.replace(',', '.'), x1: p.x1, y: (l.y0 + l.y1) / 2 }))).sort((a, b) => a.y - b.y);
  const achse = (s) => zahl.some((z) => {
    if (Math.abs(z.y - s.y) > 9 || z.x1 > s.x0 + 2 || z.x1 < s.x0 - 200) return false;
    const c = zahl.filter((o) => Math.abs(o.x1 - z.x1) < 4), i = c.indexOf(z), d = (k) => (c[k] && c[k + 1] ? c[k].n - c[k + 1].n : null);
    return [i - 2, i - 1, i].some((k) => k >= 0 && d(k) > 0 && Math.abs(d(k) - d(k + 1)) < 1e-6 && Math.abs(c[k + 1].y * 2 - c[k].y - c[k + 2].y) < 8);
  });
  // Schreiblinie = über ihr ist Platz zum Schreiben und unter ihr keine gefüllte Fläche (sonst: Oberkante
  // eines Bildes, Tabellenstrich …); Punktefelder am Rand („___ / 3 P.“) sind keine Antwortfelder
  const segs = writeSegments(page)
    .map((s) => ({ ...s, ...classifySegment(s, lines, contentW, page.ocr ? 8 : 2) }))
    // Zweispaltiges Blatt mit eigenen Nummern in jeder Spalte: Text aus der Nachbarspalte gehört nicht zur Linie
    .map((s) => {
      if (s.kind !== 'blank' || s.word || s.box || !s.line || spalten.length < 2) return s;
      const fremd = s.line.x1 < s.x0 - 8 ? spalten.some((x) => Math.abs(x - s.x0) < 8) && s.line.x0 < s.x0 - 100 && !(s.right || '').trim() : s.line.x0 > s.x1 + 12 && spalten.some((x) => Math.abs(x - s.line.x0) < 8) && !(s.left || '').trim();
      return fremd ? { ...s, kind: 'line', label: null, left: '', right: '' } : s;
    })
    // „besteht aus ……, ……“: die zweite Lücke schließt direkt an die erste an, ringsum steht kein Text mehr
    .map((s, i, all) => {
      const q = page.ocr && s.kind === 'line' && !s.label && s.x1 - s.x0 < 0.4 * contentW && all.find((o) => o !== s && o.kind === 'blank' && Math.abs(o.y - s.y) < 3 && s.x0 - o.x1 > -1 && s.x0 - o.x1 < 14);
      if (q) return { ...s, kind: 'blank', line: q.line, left: q.left, right: '' };
      // „____ . ____, il demande“: die erste von zwei Lücken am Zeilenanfang (der Punkt dazwischen ist nicht gelesen)
      const nb = s.kind === 'line' && !s.label && s.x1 - s.x0 < 0.4 * contentW && all.find((o) => o !== s && o.kind === 'blank' && o.right && !o.left && Math.abs(o.y - s.y) < 3 && o.x0 > s.x1 && o.x0 - s.x1 < 16);
      if (nb) return { ...s, kind: 'blank', line: nb.line, left: '', right: '.' };
      // „Lenis Füße sind ❄❄❄ ______“: Bildchen zwischen Satzanfang und Lücke (nur wenn das Blatt schon Lücken im Satz hat)
      if (!page.ocr || s.kind !== 'line' || s.label || s.x1 - s.x0 > 0.62 * contentW) return s;
      // „Welches ist der kälteste Monat?      ………“: Fragen links, die Linien rechts beginnen und enden untereinander
      const col = s.x1 - s.x0 < 0.62 * contentW && all.filter((o) => Math.abs(o.x0 - s.x0) < 4 && Math.abs(o.x1 - s.x1) < 4).length >= 2
        // (zweispaltiges Blatt: rechts stehen eigene Aufgaben über den Linien)
        && !lines.some((o) => Math.abs(o.x0 - s.x0) < 8 && /^\s*\(?\d{1,2}[.)]\s*\p{L}/u.test(o.text));
      if (!col && all.filter((o) => o.kind === 'blank' && o.left && o.right).length < 3) return s;
      const l = lines.filter((o) => o.x1 <= s.x0 + 2 && o.x1 > s.x0 - 115 && s.y > o.y0 + 0.4 * o.h && s.y < o.y1 + 0.35 * o.h && hasLetters(o.text) && (col || !/[.:!?]\s*$/.test(o.text))).sort((a, b) => b.x1 - a.x1)[0];
      if (!l || all.some((o) => o !== s && Math.abs(o.y - s.y) < 4 && o.x0 >= l.x1 - 2 && o.x0 < s.x0)) return s;
      return { ...s, kind: 'blank', line: l, left: textBefore(l, s.x0), right: '' };
    })
    // Gitterlinie eines Diagramms: links steht nur die Zahl der Achse („300“, darunter „200“, „100“)
    .filter((s) => !(s.kind === 'blank' && s.src === 'scan' && /^\d+([.,]\d+)?$/.test((s.left || '').trim()) && achse(s)))
    // (Foto: ein einzelner großer Buchstabe hinter einer Linie ohne Text davor ist ein verlesenes Bildchen)
    .map((s) => (page.ocr && s.kind === 'blank' && !s.word && !s.box && !(s.left || '').trim() && /^\p{Lu}$/u.test((s.right || '').trim()) ? { ...s, kind: 'line', label: null } : s))
    .filter((s) => !(s.kind === 'blank' && (POINTS.test(s.right || '') || /(punkte|pkt\.?|p\.)\s*:?\s*$/i.test(s.left || ''))))
    .filter((s) => !(s.kind === 'blank' && s.x1 - s.x0 > 0.6 * (page.wPt || 595) && !/=\s*$/.test(s.left || ''))) // Trennlinie unter einer Überschrift
    .filter((s) => !(s.kind === 'blank' && s.src === 'scan' && !s.box && (s.x1 - s.x0 < 70 || page.ocr === 'pp') && roomAbove(page, s.x0, s.x1, s.y, 12) < (page.ocr === 'pp' ? 5.5 : 4))) // kurze Linie unten in einer Abbildung (Foto-Rauschen), kein Platz darüber
    // Symbol (Glühbirne, Schneeflocke …) über dem Ende einer langen Linie: die Linie nur bis dorthin (oder ab dort) als Schreibfläche nehmen
    .map((s) => {
      if (s.src === 'text' || s.x1 - s.x0 < 70 || roomAbove(page, s.x0, s.x1, s.y, 12) >= 7) return s;
      // nur in einer Tabellenzeile (mehrere Linien auf gleicher Höhe)
      if (!page.scan || page.scan.hsegs.filter((h) => Math.abs(h.y - s.y) < 2 && h.x1 - h.x0 >= 30).length < 2) return s;
      const w = s.x1 - s.x0;
      for (let k = 1; k <= 4; k++) {
        const cut = k * 0.12 * w;
        if (w - cut < Math.max(45, 0.5 * w)) break;
        if (roomAbove(page, s.x0, s.x1 - cut, s.y, 12) >= 7) return { ...s, x1: s.x1 - cut, trimmed: true };
        if (roomAbove(page, s.x0 + cut, s.x1, s.y, 12) >= 7) return { ...s, x0: s.x0 + cut, trimmed: true };
      }
      return s;
    })
    .filter((s) => s.src === 'text' || s.box || ((s.kind === 'blank' || roomAbove(page, s.x0, s.x1, s.y, 12) >= 7) && (!filledBelow(page, s) || /[=:]\s*$/.test(s.label || s.left || ''))))
    // Trennlinie über der Fußzeile („Seite 1 – © …“) ist keine Schreiblinie
    .filter((s) => !(s.kind === 'line' && s.src !== 'text' && s.y > page.hPt * 0.9 && lines.some((l) => l.y0 > s.y && l.y0 < s.y + 30 && hasLetters(l.text))
      // (gleich breit wie die Schreiblinie darüber: letzte Antwortzeile, keine Trennlinie)
      && !(s.x1 - s.x0 < 0.6 * (page.wPt || 595) && page.scan && page.scan.hsegs.filter((h) => h.y < s.y - 10 && Math.abs(h.x1 - s.x1) < 4 && Math.abs(h.x0 - s.x0) < 60).length >= 2)));
  // Foto: kurze Striche in einer Zeichnung neben richtigen Schreiblinien
  if (page.ocr && segs.filter((s) => s.kind === 'line' && s.x1 - s.x0 >= 100).length >= 3) {
    const keep = segs.filter((s) => s.src === 'text' || s.box || s.x1 - s.x0 >= 45 || segs.filter((o) => o.kind === 'blank' && Math.abs(o.x1 - o.x0 - s.x1 + s.x0) < 4).length >= 3 || (s.kind === 'blank' && /\p{Ll}{3}/u.test(`${s.left || ''} ${s.right || ''}`)));
    segs.splice(0, segs.length, ...keep);
  }
  const cells = (page.scan ? splitTall(page) : []).map((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    // Fotos: Texterkennung liest in leeren/getönten Zellen Krümel („T“, „ETN“) – ohne Ziffer und mit ≤3 Zeichen kein Inhalt
    const junk = (l) => page.ocr && page.ocr !== 'pp' && !/\d/.test(l.text) && l.text.replace(/[^\p{L}\p{N}]/gu, '').length <= 3;
    // eine Zeile „27 − ▢ = 18“ läuft über die leere Zelle hinweg: zählt nur, wenn eines ihrer Textstücke in die Zelle ragt
    const hitsX = (l) => (l.parts && l.parts.length > 1 ? l.parts.some((q) => q.x0 < c.x1 - 2 && q.x1 > c.x0 + 2) : l.x0 < c.x1 - 2 && l.x1 > c.x0 + 2);
    // leer: kein dunkler Inhalt (Text, Bild) und höchstens ein Viertel helle Reste (Kantenglättung feiner Linien)
    const ins = Math.min(2.5, w * 0.2, h * 0.2);
    const cut = page.ocr && w > 24 && h > 14 ? frameInset(page.scan.dark || page.scan.occ, c, ins) : [ins, ins];
    const area = Math.max(1, (w - 2 * ins) * (h - 2 * ins));
    const occ = page.scan.occ ? occCount(page.scan.occ, c.x0 + ins, c.y0 + cut[0], c.x1 - ins, c.y1 - cut[1]) : 0;
    const dark = page.scan.dark ? occCount(page.scan.dark, c.x0 + ins, c.y0 + cut[0], c.x1 - ins, c.y1 - cut[1]) : occ;
    // Foto: Text ohne einen einzigen dunklen Bildpunkt in der Zelle ist Erkennungsmüll (getönte Zellen: „SEES“, „EEE“)
    const noDark = page.ocr && !!page.scan.dark && dark <= Math.max(2, 0.004 * w * h);
    const inner = noDark ? [] : lines.filter((l) => l.x0 < c.x1 - 2 && l.x1 > c.x0 + 2 && hitsX(l) && (l.y0 + l.y1) / 2 > c.y0 + 1 && (l.y0 + l.y1) / 2 < c.y1 - 1 && !junk(l));
    const empty = c.ring ? !inner.length : !inner.length && dark <= Math.max(2, 0.004 * w * h) && occ <= 0.25 * area;
    const check = w >= 7 && w <= 22 && h >= 7 && h <= 22 && Math.abs(w - h) < 0.35 * Math.max(w, h);
    // Text nur dieser Zelle (eine Zeile „20 + 5 =“ läuft über mehrere Zellen): Textstücke, deren Mitte in der Zelle liegt
    const ptext = inner.map((l) => (l.parts && l.parts.length ? l.parts.filter((q) => (q.x0 + q.x1) / 2 > c.x0 && (q.x0 + q.x1) / 2 < c.x1).map((q) => q.str).join(' ') : l.text)).join(' ').trim();
    // Zelle mit nur einer Einheit („cm“, „mm²“, „€“ hinter dem freien Platz): zählt als leer, geschrieben wird neben der Einheit
    if (!empty && !check && inner.length && UNIT_ONLY.test(ptext)) {
      const ux = inner.flatMap((l) => (l.parts && l.parts.length ? l.parts.filter((q) => (q.x0 + q.x1) / 2 > c.x0 && (q.x0 + q.x1) / 2 < c.x1) : [l]));
      const u0 = Math.min(...ux.map((q) => q.x0)), u1 = Math.max(...ux.map((q) => q.x1));
      const right = (u0 + u1) / 2 > (c.x0 + c.x1) / 2;
      const x0 = right ? c.x0 : Math.min(c.x1 - 6, u1 + 3), x1 = right ? Math.max(c.x0 + 6, u0 - 3) : c.x1;
      if (x1 - x0 >= 14) return { ...c, x0, x1, ox0: c.x0, ox1: c.x1, w: x1 - x0, h, empty: true, check, unit: ptext.trim(), text: '', ptext: '', noInk: true };
    }
    return { ...c, w, h, empty, check, text: inner.map((l) => l.text).join(' '), ptext, noInk: !inner.length && dark <= Math.max(2, 0.004 * w * h) };
  }).filter((c) => c.check || (c.w >= 14 && c.h >= 9)).filter((c) => !lineBoxes(page).some((b) => c.x0 > b.x0 - 4 && c.x1 < b.x1 + 4 && c.y0 > b.y0 - 4 && c.y1 < b.y1 + 4));
  // Kästchen als Schriftzeichen (☐) im Text
  for (const l of lines) {
    for (const c of charsOf(l)) {
      if (!BOX_GLYPHS.test(c.ch)) continue;
      const s = 0.75 * l.h;
      cells.push({ x0: c.x - s / 2, x1: c.x + s / 2, y0: l.y1 - 0.22 * l.h - s, y1: l.y1 - 0.22 * l.h, w: s, h: s, empty: true, check: true, glyph: true, text: '' });
    }
  }
  // Tabellen: Zellen berühren sich (gemeinsame Kante); einzelne Kästen und Ankreuzkästchen nicht
  const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 3;
  const touches = (c, d) =>
    ((Math.abs(d.y0 - c.y1) < 3 || Math.abs(d.y1 - c.y0) < 3) && ov(c.x0, c.x1, d.x0, d.x1)) ||
    ((Math.abs(d.x0 - c.x1) < 3 || Math.abs(d.x1 - c.x0) < 3) && ov(c.y0, c.y1, d.y0, d.y1));
  for (const c of cells) {
    if (c.glyph) continue;
    const adj = cells.some((d) => d !== c && !d.glyph && touches(c, d));
    if (adj) c.check = false; // Rechenkästchen, Tabelle
    c.table = adj && c.w >= 8 && c.h >= 8;
    // farbig hinterlegte Ergebniszelle einer Tabelle (hellgrün, hellgelb): keine Tinte, kein Text → leer
    if (c.table && !c.empty && c.noInk && !c.check && c.w >= 14 && c.h >= 14) (c.empty = true), (c.tinted = true);
  }
  const right = Math.min((page.wPt || 595) - 14, Math.max(...lines.map((l) => l.x1), ...segs.map((s) => s.x1), (page.wPt || 595) * 0.7));
  // Spalte gleich langer Linien im gleichmäßigen Abstand, von denen die meisten Lücken hinter einer Rechnung/einem Wort sind:
  // die übrigen Linien sind auch Lücken (die Texterkennung hat die Zeile davor nur nicht gelesen – Fotos)
  {
    const cand = segs.filter((q) => q.kind === 'blank' || (q.kind === 'line' && q.src !== 'text'));
    const used = new Set();
    for (const a of cand) {
      if (used.has(a)) continue;
      const col = cand.filter((q) => !used.has(q) && Math.abs(q.x0 - a.x0) < 10 && Math.abs(q.x1 - a.x1) < 12).sort((u, v) => u.y - v.y);
      col.forEach((q) => used.add(q));
      if (col.length < 5) continue;
      const nb = col.filter((q) => q.kind === 'blank').length;
      // umgekehrt: „lie__ | ________“ – jede Zeile hat schon eine Lücke im Wort, die lange Linie daneben ist überall eine Schreibzeile
      if (nb === 1 && col.filter((q) => segs.some((o) => o.kind === 'blank' && !col.includes(o) && Math.abs(o.y - q.y) < 7 && o.x1 < q.x0)).length >= 0.8 * col.length) { const q = col.find((o) => o.kind === 'blank'); q.kind = 'line'; q.label = null; continue; }
      if (nb < 2 || nb < 0.2 * col.length || nb === col.length) continue;
      const d = col.slice(1).map((q, i) => q.y - col[i].y);
      const med = median(d);
      if (!(med >= 12 && med <= 60) || d.filter((v) => Math.abs(v - med) <= 0.2 * med + 3).length < 0.8 * d.length) continue;
      for (const q of col) {
        if (q.kind !== 'line') continue;
        // nichts anderes als die Linie in der Zeile: links steht kein gelesener Text, also Lücke ohne bekannten Text davor
        const same = lines.some((l) => (l.y0 + l.y1) / 2 > q.y - 12 && (l.y0 + l.y1) / 2 < q.y + 2 && l.x1 > q.x0 + 10 && l.x0 < q.x1 - 10);
        if (same) continue;
        q.kind = 'blank';
        q.left = '';
        q.right = '';
        q.line = { text: '', parts: [], raw: '', x0: q.x0, x1: q.x0, y0: q.y - 10, y1: q.y, h: 10 };
      }
    }
  }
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
    // mehrere Spalten: nächste Aufgabe derselben Spalte, rechts begrenzt durch die nächste Spalte
    // Teilaufgaben in Spalten („a) … b) … c) …“ nebeneinander): Platz bis zur nächsten Zeile derselben Spalte
    const sc = a.scol != null;
    const nextA = sc ? sorted.slice(k + 1).find((b) => b.scol == null || b.scol === a.scol) : a.col != null ? sorted.slice(k + 1).find((b) => b.col === a.col) : sorted[k + 1];
    // (zweite „EXERCISE 4“ auf demselben Blatt: die Nummer gibt es schon, trotzdem beginnt dort eine neue Aufgabe)
    const again = lines.find((l, i) => i > a.line && !isAnchorLine.has(i) && l.y0 > start.y1 && RE_WORD.test(l.text) && /^\s*(?:Aufgabe|Übung|Task|Exercise)/i.test(l.text) && sorted.some((b) => String(b.main) === l.text.match(RE_WORD)[1] && lines[b.line].y0 < l.y0));
    const zoneEnd = Math.min(nextA ? lines[nextA.line].y0 - 2 : bottomLimit, again ? again.y0 - 2 : Infinity);
    const colRight = sc
      ? Math.min(Infinity, ...sorted.filter((b) => b.scol != null && b.scol > a.scol && b.main === a.main && Math.abs(lines[b.line].y0 - start.y0) < 0.8 * (start.y1 - start.y0)).map((b) => lines[b.line].x0 - 4))
      : a.col != null ? Math.min(Infinity, ...sorted.filter((b) => b.col > a.col).map((b) => lines[b.line].x0 - 4)) : Infinity;
    const colLeft = sc ? (a.scol > 0 ? start.x0 - 10 : -Infinity) : a.col > 0 ? start.x0 - 10 : -Infinity;
    const inCol = (s) => (a.col == null && !sc) || ((s.x0 + s.x1) / 2 < colRight + 2 && (s.x0 + s.x1) / 2 > colLeft);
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
    const right = Math.min(colRight, Math.max(F.right, x + 140));
    const base = { id: a.id, anchor: a, x, right, qBottom, question, zone };
    const inZone = (y) => y > zone.y0 - 1 && y < zone.y1;

    // a) Lücken im Text
    const blanks = F.segs.filter((s) => s.kind === 'blank' && inZone(s.y) && inCol(s));
    if (blanks.length) {
      // kurze Linien mitten im Lückentext-Absatz sind auch Lücken (Satzzeichen dahinter nicht erkannt)
      const ys = blanks.map((b) => b.y);
      const pitch = ys.length > 1 ? Math.max(12, median(ys.slice(1).map((y, i) => y - ys[i]).filter((d) => d > 4)) || 20) : 22;
      for (const s of F.segs) {
        if (s.kind !== 'line' || !inZone(s.y) || !inCol(s) || blanks.includes(s)) continue;
        if (s.x1 - s.x0 > 0.55 * (F.right - start.x0) || s.y < Math.min(...ys) - 3 || s.y > Math.max(...ys) + 1.5 * pitch) continue;
        if (!lines.some((l) => Math.abs((l.y1 - 0.22 * l.h) - s.y) < 0.6 * l.h + 3 && l.x1 > s.x1 + 3)) {
          const prevRow = lines.some((l) => s.y - l.y1 > 2 && s.y - l.y1 < 1.6 * pitch && l.x1 > s.x0);
          if (!prevRow) continue;
        }
        blanks.push({ ...s, kind: 'blank', line: lines.find((l) => Math.abs((l.y0 + l.y1) / 2 - s.y) < 1.2 * l.h) || s.line || { text: '', parts: [], raw: '', x0: s.x0, x1: s.x0, y0: s.y - 10, y1: s.y, h: 10 } });
      }
      blanks.sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x0 - b.x0 : a.y - b.y));
      const bl = blanks.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y, left: s.left != null && s.left !== '' ? s.left : textBefore(s.line, s.x0), right: s.right != null && s.right !== '' ? s.right : textAfter(s.line, s.x1), room: roomAbove(page, s.x0, s.x1, s.y, 30), line: s.line.text, under: lines.some((l) => l.y0 > s.y - 2 && l.y0 < s.y + 9 && Math.abs((l.x0 + l.x1) / 2 - (s.x0 + s.x1) / 2) < 14 && l.x0 > s.x0 && l.x1 < s.x1 && hasLetters(l.text)), next: (lines.filter((l) => l.y0 > s.y - 2 && l.y0 < s.y + 26 && hasLetters(l.text) && !isWriteLine(l.text)).sort((p, q) => p.y0 - q.y0)[0] || {}).text }));
      // Überschriften „TEXT 1 – …“ / „TEXT 2 – …“ zwischen den Lücken: jeder Text bekommt seinen Teil der Antwort
      const heads = lines.filter((l) => /^\s*(?:text|teil|part|abschnitt)\s*(\d{1,2}|[a-d])\b/i.test(l.text) && l.y0 > bl[0].y - 70 && l.y1 < bl[bl.length - 1].y).map((l) => ({ y: l.y0, key: l.text.match(/^\s*((?:text|teil|part|abschnitt)\s*(?:\d{1,2}|[a-d]))\b/i)[1].replace(/\s+/g, ' ').toLowerCase() }));
      regions.push(region({ ...base, kind: 'cloze', blanks: bl, heads: heads.length >= 2 ? heads : null, table: blankGridTable(page, bl) }, bl.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y - 14, y1: b.y + 3 }))));
      continue;
    }
    // b0) Optionstabelle: in der Zeile der Aufgabe stehen leere Zellen unter Spaltenköpfen („genau richtig | ungefähr richtig | völlig falsch“)
    // → Kreuz in die Zelle der gewählten Spalte
    {
      const mid = (start.y0 + start.y1) / 2;
      const row = F.cells.filter((c) => c.table && !c.check && c.empty && c.y0 < mid && c.y1 > mid && c.x0 > start.x0 - 2 && c.h <= 60);
      const head = (c) => F.cells.filter((d) => d.table && d.text && Math.abs(d.x0 - c.x0) < 4 && Math.abs(d.x1 - c.x1) < 4 && d.y1 <= c.y0 + 3).sort((u, v) => v.y1 - u.y1)[0];
      if (row.length >= 2) {
        const hs = row.map(head);
        const labels = hs.map((h) => (h ? (h.ptext || h.text).trim() : ''));
        if (labels.every((t) => t.length >= 2 && /[A-Za-zÄÖÜäöü]/.test(t)) && new Set(labels).size === labels.length && !row.some((c) => c.text)) {
          const checks = row.map((c, i) => {
            const sz = Math.min(11, c.h - 5, c.w - 5), cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
            return { x0: cx - sz / 2, x1: cx + sz / 2, y0: cy - sz / 2, y1: cy + sz / 2, w: sz, h: sz, label: labels[i], check: true, empty: true };
          });
          regions.push(region({ ...base, kind: 'checks', checks, altCells: tableOf(row) }, checks));
          continue;
        }
      }
    }
    // b) Ankreuzkästchen mit Beschriftung daneben
    const checks = F.cells.filter((c) => c.check && c.empty && inZone((c.y0 + c.y1) / 2) && c.y0 > start.y0 - 2).map((c) => ({ ...c, label: labelRight(lines, c) })).filter((c) => c.label);
    if (checks.length >= 2) {
      regions.push(region({ ...base, kind: 'checks', checks }, checks));
      continue;
    }
    // c) leere Tabellenzellen (Zeile der Aufgabe oder darunter)
    let tcells = F.cells.filter((c) => c.table && !c.check && c.y0 > qBottom - 4 - (c.y1 - c.y0) && c.y1 < zone.y1 + 4 && (c.y0 >= zone.y0 - 4 || (c.y0 < start.y0 && c.y1 > start.y1 - 2)));
    // Teilaufgaben nebeneinander auf Kästchenpapier: nur das Raster der eigenen Spalte
    if (sc) {
      const own = tcells.filter((c) => (c.x0 + c.x1) / 2 < colRight + 2 && (c.x0 + c.x1) / 2 > colLeft);
      if (gridOf(own)) tcells = own;
    }
    // Kästchenraster (Rechenkästchen): wie im Heft auf jeder zweiten Kästchenlinie schreiben
    let gridR = gridOf(tcells);
    // Im Raster steht schon eine fertige Rechnung, daneben sind Schreiblinien („Erkläre, wie Lara gerechnet hat“): auf die Linien schreiben
    if (gridR) {
      const beside = F.segs.filter((s) => s.kind === 'line' && s.x1 - s.x0 >= 120 && inZone(s.y) && (s.x0 > gridR.x1 - 4 || s.x1 < gridR.x0 + 4));
      const drin = lines.filter((l) => /\d/.test(l.text) && l.y0 > gridR.ys[0] - 2 && l.y1 < gridR.ys[gridR.ys.length - 1] + 4 && l.x0 > gridR.x0 - 4 && l.x0 < gridR.x1);
      if (beside.length >= 3 && drin.length >= 3) (gridR = null), (tcells = []);
    }
    if (gridR) {
      const step = gridR.ch < 17 ? 2 : 1;
      const slots = [];
      for (let k = step; k < gridR.ys.length; k += step) slots.push({ x0: gridR.x0 + gridR.cw * 0.6, x1: gridR.x1 - gridR.cw * 0.4, y: gridR.ys[k] });
      // Die gedruckte Rechnung steht selbst im Raster (Teilaufgaben auf Kästchenpapier): nicht in ihre Zeile schreiben
      if (sc && slots.length > 2 && gridR.ys[0] <= start.y0 + 2 && slots[0].y - start.y1 < 1.8 * (start.y1 - start.y0)) slots.shift();
      if (slots.length) {
        regions.push(region({ ...base, kind: 'lines', slots, pitch: gridR.ch * step, room: gridR.ch * step, baselines: slots.map((s) => s.y), grid: true }, [{ x0: gridR.x0, x1: gridR.x1, y0: gridR.ys[0], y1: gridR.ys[gridR.ys.length - 1] }]));
        continue;
      }
    }
    if (tcells.some((c) => c.empty) && tcells.some((c) => !c.empty)) {
      regions.push(region({ ...base, kind: 'cells', cells: tableOf(tcells) }, tcells.filter((c) => c.empty)));
      continue;
    }
    // Antwortzelle rechts neben der Frage (Tabelle „Frage | Antwort“)
    const side = F.cells.find((c) => !c.check && c.empty && c.y0 <= start.y0 + 2 && c.y1 >= start.y1 - 2 && c.x0 >= start.x0 + 20 && c.w >= 40);
    // d) Schreiblinien unter der Frage – oder in der Fragezeile selbst („1. laufen: ______“)
    const segs = [...lineSegs, ...extraRules].filter((s) => (s.x0 == null || inCol(s)) && ((s.y > qBottom + 2) || (s.label != null && qLines.includes(s.line))) && s.y < zone.y1 + 1 && (s.x0 == null || (s.x1 > Math.min(x, s.x0) + 20 && s.x0 < right - 20)));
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
      // Eine einzelne „Linie“ dicht unter der Frage (kaum Platz darüber), darunter viel freie Fläche:
      // das ist eher die Oberkante eines Kastens (Seiten nicht erkannt) → in die Fläche darunter schreiben
      if (sl.length === 1 && room < 16 && sl[0].label == null && page.scan) {
        const below = freeRects(page, F, Math.max(x, (sl[0].x0 ?? x) + 6), Math.min(right, (sl[0].x1 ?? right) - 6), sl[0].y + 3, zone.y1);
        if (below.length && below[0].y1 - below[0].y0 >= 40 && below[0].y0 < sl[0].y + 12) {
          regions.push(region({ ...base, kind: 'box', rects: [{ ...below[0], y0: below[0].y0 + 3 }] }, [below[0]]));
          continue;
        }
      }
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
    // Beispielzeile: auf der Antwortlinie in der Zeile der Aufgabe steht schon gedruckter Text („1. das Lie__ → die Lieder“)
    if (zone.y1 - qBottom < 4.5 * start.h && /[→=]\s*[A-Za-zÄÖÜäöüß]{2}/.test(start.text)) {
      regions.push({ ...base, kind: 'free', done: true, y0: qBottom, y1: qBottom, rects: [], baselines: null, spacing: null });
      continue;
    }
    // kein freier Platz unter der Aufgabe, aber rechts neben der kurzen Aufgabenzeile („a) Walter doesn't like school.  → He“)
    let rowEndRect = null;
    {
      const rowH = start.y1 - start.y0;
      const next = lines.filter((l) => l !== start && l.x0 > start.x0 + 10 && (l.y0 + l.y1) / 2 > start.y0 - 1 && (l.y0 + l.y1) / 2 < start.y1 + 1).map((l) => l.x0);
      // (stehen mehrere Spalten in einer Zeile: Ende des Textes in der eigenen Spalte)
      const own = (start.parts || []).filter((q) => q.x0 < colRight - 2 && q.x1 > start.x0);
      const endOwn = own.length ? Math.max(...own.map((q) => Math.min(q.x1, colRight))) : start.x1;
      const x1e = Math.min(colRight, page.wPt - 12, ...next.filter((v) => v > endOwn).map((v) => v - 3));
      const x0e = endOwn + 5;
      const busy = page.scan && page.scan.occ ? occCount(page.scan.occ, x0e, start.y0 + 1, Math.min(x1e, x0e + 30), start.y1 - 1) : 0;
      if (zone.y1 - qBottom < 1.7 * rowH && x1e - x0e >= 14 && busy <= 2) {
        regions.push(region({ ...base, kind: 'free', rowEnd: true, rects: [{ x0: x0e, x1: x1e, y0: start.y0 - 2, y1: start.y1 + 2 }] }, [{ x0: x0e, x1: x1e, y0: start.y0 - 2, y1: start.y1 + 2 }]));
        continue;
      }
      if ((a.col != null || sc) && x1e - x0e >= 30 && busy <= 2) rowEndRect = { x0: x0e, x1: x1e, y0: start.y0 - 2, y1: start.y1 + 2 };
    }
    // f) freier Platz: zuerst direkt unter der Frage, sonst der nächste freie Bereich (nicht über Bilder/Text)
    let rects = freeRects(page, F, x, right, qBottom, zone.y1);
    if (!rects.length && page.scan) rects = freeRects(page, F, x, right, qBottom, zone.y1, true);
    // Spalten nebeneinander: unter der Aufgabe nur ein schmaler Streifen (zwischen den Spalten), aber rechts neben der Aufgabenzeile ist Platz
    if (rowEndRect && rects.every((q) => q.x1 - q.x0 < 24)) {
      regions.push(region({ ...base, kind: 'free', rowEnd: true, rects: [rowEndRect] }, [rowEndRect]));
      continue;
    }
    if (rects.length) {
      regions.push(region({ ...base, kind: 'free', rects }, rects));
      continue;
    }
    regions.push({ ...base, kind: 'free', noRoom: true, y0: qBottom, y1: Math.max(qBottom, zone.y1), rects: [{ x0: x, x1: right, y0: qBottom, y1: Math.max(qBottom + 20, zone.y1) }], baselines: null, spacing: null });
  }
  return regions;
}

/**
 * Lücken, die wie eine Tabelle angeordnet sind (gepunktete Felder in Zeilen und Spalten, links die Zeilen-,
 * oben die Spaltenbeschriftung) → Tabellenmodell für fillTable, sonst null.
 */
function blankGridTable(page, bl) {
  if (bl.length < 4) return null;
  const rows = [];
  bl.forEach((b, i) => {
    const r = rows.find((q) => Math.abs(q.y - b.y) < 6);
    if (r) r.items.push({ b, i });
    else rows.push({ y: b.y, items: [{ b, i }] });
  });
  rows.sort((a, b) => a.y - b.y);
  const cols = [];
  for (const b of bl) {
    const c = cols.find((q) => Math.abs(q.x0 - b.x0) < 14);
    if (c) (c.n++, (c.x1 = Math.max(c.x1, b.x1)));
    else cols.push({ x0: b.x0, x1: b.x1, n: 1 });
  }
  cols.sort((a, b) => a.x0 - b.x0);
  if (rows.length < 2 || cols.length < 2 || cols.length > 8 || bl.length < rows.length * cols.length * 0.8) return null;
  const left = cols[0].x0;
  const lines = page.lines;
  // Zeilenbeschriftung: Text links vor der ersten Spalte, knapp über der Lücke
  const labelOf = (y) => lines.filter((l) => l.x1 <= left + 6 && (l.y0 + l.y1) / 2 > y - 36 && (l.y0 + l.y1) / 2 < y + 3).map((l) => l.text).join(' ').trim();
  const labels = rows.map((r) => labelOf(r.y));
  if (labels.filter(Boolean).length < Math.ceil(rows.length * 0.6)) return null;
  // Spaltenköpfe: nächste Textzeile über der ersten Zeile, über der Spalte
  const top = rows[0].y - 14;
  const heads = cols.map((c) => {
    const cand = lines.filter((l) => l.y1 <= top + 2 && l.y1 > top - 70 && l.x0 < c.x1 && l.x1 > c.x0 + 4 && l.x0 >= c.x0 - 40).sort((a, b) => b.y1 - a.y1)[0];
    return cand ? cand.text : '';
  });
  const mk = (x0, x1, y0, y1, empty, text, blankIdx) => ({ x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, empty, text, blankIdx });
  const table = [];
  if (heads.every(Boolean)) table.push({ y0: top - 20, cells: [mk(left - 120, left - 4, top - 20, top - 2, false, ''), ...cols.map((c, ci) => mk(c.x0, c.x1, top - 20, top - 2, false, heads[ci]))] });
  rows.forEach((r, ri) => {
    const cells = [mk(left - 120, left - 4, r.y - 14, r.y + 3, false, labels[ri])];
    for (const c of cols) {
      const it = r.items.find((q) => Math.abs(q.b.x0 - c.x0) < 14);
      cells.push(it ? mk(it.b.x0, it.b.x1, it.b.y - 14, it.b.y + 3, true, '', it.i) : mk(c.x0, c.x1, r.y - 14, r.y + 3, false, ''));
    }
    table.push({ y0: r.y - 14, cells });
  });
  return table;
}

function region(r, rects) {
  const bb = rects.length
    ? { x: Math.min(...rects.map((q) => q.x0)), right: Math.max(...rects.map((q) => q.x1)), y0: Math.min(...rects.map((q) => q.y0)), y1: Math.max(...rects.map((q) => q.y1)) }
    : { x: r.x, right: r.right, y0: r.qBottom, y1: r.zone.y1 };
  return { baselines: null, spacing: null, ...r, ...bb };
}

// Beschriftung rechts neben einem Kästchen
export function labelRight(lines, c) {
  for (const l of lines) {
    if (l.y1 < c.y0 - 2 || l.y0 > c.y1 + 2) continue;
    if (l.x1 < c.x1) continue;
    const t = charsOf(l).filter((q) => q.x > c.x1).map((q) => q.ch).join('');
    const cut = t.split(BOX_GLYPHS)[0].replace(/\s{3,}.*$/, '').trim();
    if (cut) return cut;
  }
  return '';
}

// Regelmäßiges Raster aus leeren, etwa quadratischen Kästchen (3–8 mm)? → { x0, x1, ys, cw, ch }
function gridOf(cells) {
  if (cells.length < 8 || cells.filter((c) => !c.empty).length > cells.length * 0.3) return null; // gedruckte Rechnungen im Raster machen einige Kästchen „nicht leer“
  const cw = median(cells.map((c) => c.w)), ch = median(cells.map((c) => c.h));
  if (cw < 8 || cw > 24 || ch < 8 || ch > 24 || Math.abs(cw - ch) > 0.3 * Math.max(cw, ch)) return null;
  if (cells.filter((c) => Math.abs(c.w - cw) < 2.5 && Math.abs(c.h - ch) < 2.5).length < cells.length * 0.8) return null;
  const ys = [];
  for (const y of [...cells.map((c) => c.y0), ...cells.map((c) => c.y1)].sort((a, b) => a - b)) if (!ys.length || y - ys[ys.length - 1] > ch * 0.5) ys.push(y);
  return { x0: Math.min(...cells.map((c) => c.x0)), x1: Math.max(...cells.map((c) => c.x1)), ys, cw, ch };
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
function freeRects(page, F, x, right, top, bottom, light = false) {
  // light: helle Inhalte (blasses Raster, Hintergrundfarbe) zählen nicht – nur dunkler Text und Bilder
  const occ = page.scan && (light ? page.scan.dark : page.scan.occ);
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
    .replace(new RegExp(`^\\s*[-*•]\\s+(?=(?:\\d{1,2}\\s*[.)]|[a-z]\\)|\\(?[a-z]\\)|${WORD}\\s?\\d|Aufgabe))`, 'i'), '');

const A_WORD = new RegExp(`^\\s*${WORD}\\s*(\\d{1,2})(?:\\.(\\d{1,2})(?!\\d))?\\s*(?:([a-z])(?:\\)|(?=[\\s:.)]|$)))?\\s*[:.)\\-–]?\\s*`, 'i');
const A_DOT = /^\s*\(?(\d{1,2})\.(\d{1,2})\.?\)?(?:\s*[:)\-–])?\s+/;
const A_NUM_SUB = /^\s*(\d{1,2})\s*([a-z])\s*[).:]\s*/;
const A_NUM = /^\s*\(?(\d{1,2})\s*[.):]\s+/;
const A_NUM_ONLY = /^\s*\(?(\d{1,2})\s*[.):]?\s*$/;
const A_SUB = /^\s*\(?([a-z])\)\s*|^\s*([a-z])[.:]\s+/;
const OUTRO = /\b(ich hoffe|viel erfolg|viel glück|viel spaß (?:beim|mit|dabei)|(?:super|toll|gut|prima|klasse) gemacht|(?:antworten?|lösung(?:en)?) kannst du|wenn du (möchtest|magst|willst)|falls du|lass(?:t)? mich wissen|sag (mir )?bescheid|soll ich (dir )?(noch|auch)|kann ich (dir )?(gern|auch|noch)|gerne helfe|melde dich)\b/i;

// Zeilen, die nur ChatGPT-Gerede sind: Einleitung („Hier sind die Lösungen:“), Zwischenüberschrift mit Doppelpunkt, Schlussfloskel
const CHAT_LINE = (l) => {
  const t = String(l).replace(/[*_#>`]/g, '').trim();
  return !t || OUTRO.test(t) || (/:\s*$/.test(t) && t.length < 110) || (t.split(/\s+/).length >= 3 && /^(hier|klar|gern|gerne|natürlich|okay|ok|super|sicher|alles klar|na klar)\b/i.test(t)) || /^(gern|gerne|klar|natürlich|okay|ok|super|sicher|bitte|prima|gut|los|sehr gern|na klar|alles klar)\s*[!.]*$/i.test(t);
};
/** Markdown-Tabelle (| a | b |) → Zeilen mit Zellen; `header` = erste Zeile ist Kopfzeile (Trennzeile folgt). */
export function mdTableRows(text) {
  const rows = [];
  let header = false;
  for (const l of String(text || '').replace(/\r/g, '').split('\n')) {
    if (!/^\s*\|.*\|?\s*$/.test(l) || !l.includes('|')) continue;
    if (/^\s*\|?[\s:|-]+\|?\s*$/.test(l) && /-{2,}/.test(l)) {
      if (rows.length === 1) header = true;
      continue;
    }
    rows.push(l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c).trim()));
  }
  // ohne Trennzeile: leere Ecke oben links und beschriftete Zeilen darunter = Kopfzeile
  if (!header && rows.length >= 3 && !rows[0][0] && rows[0].slice(1).every(Boolean) && rows.slice(1).every((r) => r[0])) header = true;
  return { rows, header };
}

/**
 * Zerlegt die ChatGPT-Antwort. `known` (Menge der Aufgaben-IDs vom Blatt) verhindert, dass
 * nummerierte Listen *innerhalb* einer Antwort als neue Aufgaben gelesen werden.
 * @returns {{ id:string, text:string, raw:string }[]}  id '0' = Text vor der ersten Aufgabe
 */
export function parseAnswers(raw, { known = null } = {}) {
  const out = [];
  let cur = null;
  let main = 0;
  let sec = null, lastSub = 0;
  const open = (id, first, line0) => {
    cur = { id, lines: first ? [first] : [], raws: [first ? line0 : ''], head: !first && /^\d+[a-z]$/.test(id) };
    out.push(cur);
  };
  // Foto nur einer Seite: Antworten zu „Exercise 4“ hinter der letzten Aufgabe des Blatts gehören nicht in die letzte Antwort
  const maxMain = known && known.size ? Math.max(...[...known].map((k) => parseInt(k, 10) || 0)) : 0;
  const ok = (id, strong) => !known || known.has(id) || (strong && known.size === 0) || (strong && maxMain > 0 && /^\d+$/.test(id) && +id > maxMain && +id <= maxMain + 12) || (/^\d+$/.test(id) && [...known].some((k) => k.startsWith(id) && /^(\.\d+|[a-z])$/.test(k.slice(id.length))));
  // Nutzt die Antwort Überschriften wie „Aufgabe 2“, sind einfache Nummern darunter Listen innerhalb der Antwort.
  const headRe = /^[\s#*_>-]*(?:Aufgabe|Aufg\.?|Übung|Frage|Task|Exercise)\s*\d/gim;
  const headCount = (String(raw || '').match(headRe) || []).length;
  // „Aufgabe 1: Setze ein“ und darunter 1) … 15): hat das Blatt viel mehr Aufgaben als die Antwort Überschriften, sind die Nummern die Aufgaben
  const numLines = known ? String(raw || '').split('\n').filter((l) => { const m = stripMd(l).match(/^\s*\(?(\d{1,2})\s*[.):]\s*\S/); return m && known.has(m[1]); }).length : 0;
  const headed = headCount > 0 && !(known && known.size >= 4 && known.size > headCount * 2 && numLines >= Math.min(known.size, 4));
  const src = String(raw || '').replace(/\r/g, '').replace(/^\s*\|?\s*:?-{3,}.*$/gm, (m) => (/\|/.test(m) ? '' : m));
  // Antwort ohne Abschnittsüberschrift: „1. … 2. … 11.“ gehört zu den Unterpunkten des ersten Abschnitts mit Unterpunkten (1.1 … 1.11)
  let impSec = null, impN = 0;
  if (known) {
    const secK = [...known].filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b).find((k) => [...known].some((q) => q.startsWith(`${k}.`) && /^\d+\.\d+$/.test(q)));
    if (secK != null) {
      const nk = [...known].filter((q) => q.startsWith(`${secK}.`) && /^\d+\.\d+$/.test(q)).length;
      const seq = src.split('\n').filter((l) => !/^\s*(?:#{1,6}\s*)?(?:\*\*|__)/.test(l)).map((l) => { const mm = stripMd(l).match(A_NUM); return mm ? +mm[1] : null; }).filter((v) => v != null).slice(0, nk);
      if (nk >= 2 && seq.length === nk && seq.every((v, i) => v === i + 1)) impSec = secK;
    }
  }
  for (const line00 of src.split('\n')) {
    // ChatGPT-Emojis: „1️⃣“ → „1.“, sonstige Bildzeichen weg (die eigene Schrift hat sie nicht)
    const line0 = line00.replace(/(\d{1,2})️?⃣\s*/g, '$1. ').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/[ \t]+$/, '');
    const line = stripMd(line0).replace(new RegExp(`^\\s*([${CIRCLED}])`), (_, c) => `${CIRCLED.indexOf(c) + 1}. `);
    let m;
    // Abschnitte mit eigener Nummerierung: „**2. Finish the sentences**“ (Überschrift) und darunter „1. … 2. …“ → 2.1, 2.2
    if (known && ((m = line.match(A_NUM)) || (/^\s*(?:#{1,6}\s*)?(?:\*\*|__)/.test(line0) && (m = line.match(A_NUM_ONLY))))) {
      const n = +m[1];
      if (impSec != null && impN < 30 && n === impN + 1 && known.has(`${impSec}.${n}`) && !/^\s*(?:#{1,6}\s*)?(?:\*\*|__)/.test(line0)) {
        impN = n;
        sec = impSec;
        lastSub = n;
        open(`${impSec}.${n}`, line.slice(m[0].length).trim(), line0);
        continue;
      }
      const kids = (x) => [...known].filter((k) => k.startsWith(`${x}.`) && /^\d+\.\d+$/.test(k)).length;
      const bold = /^\s*(?:#{1,6}\s*)?(?:\*\*|__)/.test(line0);
      if (sec != null && !bold && known.has(`${sec}.${n}`) && n === lastSub + 1) {
        lastSub = n;
        open(`${sec}.${n}`, line.slice(m[0].length).trim(), line0);
        continue;
      }
      if (known.has(String(n)) && kids(n) > 0 && (bold || n === (sec || 0) + 1)) {
        sec = n;
        lastSub = 0;
        main = n;
        open(String(n), '', line0); // Überschrift: der Titel ist keine Antwort
        continue;
      }
    }
    // „**1 Berechne.**“, „**2 – Lückentext**“: fette Überschrift mit Nummer ohne Punkt; der Titel ist keine Antwort
    const bm = known && !/^\s*(?:#{1,6}\s*)?(?:\*\*|__)\s*\d{1,2}\s*[.)]/.test(line0) && line0.match(/^\s*(?:#{1,6}\s*)?(?:\*\*|__)\s*(\d{1,2})\s*(?:[–—-]\s*|:\s*|\s)(?=[^\s*_])/);
    if ((m = line.match(A_WORD)) && ok(m[2] ? `${m[1]}.${m[2]}` : m[3] ? `${m[1]}${m[3].toLowerCase()}` : m[1], true)) {
      main = +m[1];
      const id = m[2] ? `${m[1]}.${m[2]}` : m[3] ? `${m[1]}${m[3].toLowerCase()}` : m[1];
      let rest = line.slice(m[0].length);
      // fett gesetzte Überschrift „**Aufgabe 1: Setze die Verben ein**“: der Titel ist keine Antwort
      if (/^\s*(#{1,6}\s|\*\*|__)/.test(line0) && (rest.trim().split(/\s+/).length >= 4 || /[:?]\s*$/.test(rest.trim()))) rest = '';
      if (/^\([^()]*\p{L}{4}[^()]*\)\s*:?$/u.test(rest.trim())) rest = ''; // „EXERCISE 4 (Gespräch)“
      openWithSub(id, rest, line0);
    } else if (bm && known.has(bm[1])) {
      main = +bm[1];
      open(bm[1], '', line0);
    } else if ((m = line.match(A_DOT)) && known && known.has(`${+m[1]}.${+m[2]}`)) {
      main = +m[1];
      open(`${+m[1]}.${+m[2]}`, line.slice(m[0].length).trim(), line0);
    } else if ((m = line.match(A_NUM_SUB)) && ok(`${m[1]}${m[2]}`, false)) {
      main = +m[1];
      open(`${m[1]}${m[2]}`, line.slice(m[0].length).trim(), line0);
    } else if (!(cur && cur.head && known && known.has(cur.id) && !/^\s*(#{1,6}\s|\*\*|__)/.test(line0)) && (!headed || /^\s*(#{1,6}\s|\*\*|__)/.test(line0) || A_NUM_ONLY.test(line)) && ((m = line.match(A_NUM)) || (m = line.match(A_NUM_ONLY))) && ok(m[1], false) && (known ? known.has(m[1]) || [...known].some((k) => k.startsWith(`${m[1]}`) && /^\d+(\.\d+|[a-z])$/.test(k) && k.replace(/(\.\d+|[a-z])$/, '') === m[1]) : !cur || +m[1] === main + 1 || !main)) {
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
    // (auch wenn der Block schon eine Teilaufgabe ist: „2. a) Rom b) Paris“ → 2a, 2b)
    const mainId = /^\d+[a-z]$/.test(b.id) ? b.id.slice(0, -1) : b.id;
    const subs = known ? [...known].filter((k) => k.startsWith(mainId) && /^[a-z]$/.test(k.slice(mainId.length))) : [];
    const parts = subs.length ? b.text.split(/(?:^|\s)(?=\(?[a-z]\)\s)/) : null;
    const marked = parts ? parts.filter((p) => { const mm = p.match(/^\(?([a-z])\)\s/); return mm && known.has(`${mainId}${mm[1]}`); }).length : 0;
    if (parts && parts.length > 1 && marked >= (b.id === mainId ? 2 : 1)) {
      for (const p of parts) {
        const mm = p.match(/^\(?([a-z])\)\s*/);
        if (mm && known.has(`${mainId}${mm[1]}`)) res.push({ id: `${mainId}${mm[1]}`, text: tidy(p.slice(mm[0].length)), raw: p });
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
  // „Aufgabe 2 – Kreuzworträtsel:“ und darunter a) b) c): die Überschrift allein (eine Zeile mit Doppelpunkt) ist keine Antwort
  const hasSubs = (id) => known && /^\d+$/.test(id) && [...known].some((k) => k.startsWith(id) && /^(\.\d+|[a-z])$/.test(k.slice(id.length)));
  return res.filter((b) => b.text.trim() && !(hasSubs(b.id) && !/\n/.test(b.text.trim()) && /^\s*(?:#{1,6}\s|\*\*).*?(?:\*\*)?\s*$/.test(b.raw.trim().split('\n')[0]) && b.raw.trim().split('\n').length === 1 && (/\*\*:?$/.test(b.raw.trim()) || /^#/.test(b.raw.trim())) && res.some((q) => q.id !== b.id && q.id.startsWith(b.id))) && !(hasSubs(b.id) && !/\n/.test(b.text.trim()) && /:\s*$/.test(b.text.trim()) && b.text.trim().split(/\s+/).length <= 5));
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
  // Überschrift der Aufgabe wiederholt („Weg zum Eisgeschäft“): kurze Zeile ohne Ziffern, deren Wörter alle in der Frage stehen
  const fw = words(first);
  if (lines.length > 1 && fw.length >= 1 && fw.length <= 8 && !/\d/.test(first) && fw.every((x) => q.has(x))) return lines.slice(1).join('\n').trim();
  return text;
}

// ------------------------------------------------------------------ 5. Handschrift setzen
const FIT = [1, 0.92, 0.85, 0.78, 0.7, 0.62];
const MIN_CAP = 2.3; // mm: kleiner schreibt niemand
const LIFT = 0.45; // mm: Grundlinie knapp über der gedruckten Linie
// Verkleinerungsstufen bei Platzmangel – weiter als FIT, solange die Schrift nicht unter MIN_CAP fällt
const fitSteps = (c, tight) => [...FIT, 0.55, 0.5, 0.45, 0.4, ...(tight ? [0.36, 0.32] : [])].filter((f, i) => i < FIT.length || c * f >= (tight ? MIN_TIGHT : MIN_CAP));
const MIN_TIGHT = 1.75; // mm: nur, wenn die Antwort sonst über gedruckten Text laufen würde

/** Handschrift-Großbuchstabenhöhe (mm) passend zum gedruckten Text des Blattes */
export function naturalCap(fsPt) {
  return clamp(0.367 * (fsPt || 11.5), 3.3, 5.2);
}

/**
 * Setzt `text` in ein Feld und gibt Striche in mm (absolut auf der Seite) zurück.
 * o: { font, size (1 = 100 %), messiness, slant, letterSpacing, wordSpacing, seed, cursive, stripMd, pageHmm, pageWmm, fsPt, raw }
 */
/** Tabellenzeilen als Text („| Holz | nein |“ → „Holz: nein“): senkrechte Striche gehören nicht in die Handschrift */
function plainRows(text) {
  return text.split('\n').filter((l) => !/^\s*\|?[\s:|-]*\|[\s:|-]*$/.test(l)).map((l) => {
    if (!/^\s*\|.*\|\s*$/.test(l) && !/\|\s*$/.test(l)) return l;
    const c = l.split('|').map((q) => q.trim()).filter(Boolean);
    return c.length === 2 && !/:$/.test(c[0]) ? `${c[0]}: ${c[1]}` : c.join(' – ');
  }).join('\n');
}
export function layoutAnswer(region, text, o) {
  const kind = region.kind || (region.spacing ? 'lines' : 'free'), norm0 = normalizeText(text, { stripMd: o.stripMd });
  const clean = (kind === 'free' || kind === 'lines') && norm0.includes('|') ? plainRows(norm0) : norm0;
  if (!clean.trim()) return null;
  const cap0 = naturalCap(o.fsPt) * o.size;
  // Optionstabelle, aber die Antwort ist Text statt einer Spaltenwahl (Sätze in den Zellen): Zellen beschriften
  if (kind === 'checks' && region.altCells && !(region.checks || []).some((c) => c.label && clean.toLowerCase().includes(String(c.label).trim().toLowerCase().slice(0, 6))) && (/\|/.test(clean) || clean.split(/\s+/).length >= 3)) {
    const rc = { ...region, kind: 'cells', cells: region.altCells };
    // die gedruckte Zeilenbeschriftung („b) I / sleep |“) steht schon im Blatt: überzählige erste Teile weglassen
    const nE = region.altCells.reduce((n, r) => n + r.cells.length, 0);
    const parts = clean.replace(/^\s*\||\|\s*$/g, '').split('|').map((x) => x.trim());
    const txt = parts.length > nE ? parts.slice(parts.length - nE).join(' | ') : clean;
    const ra = layoutCells(rc, txt, o, cap0);
    if (ra && ra.strokes.length) return { id: region.id, kind: 'cells', text: clean, ...ra, bb: bbox(ra.strokes) };
  }
  const r = kind === 'cloze' ? layoutCloze(region, clean, o, cap0)
    : kind === 'checks' ? layoutChecks(region, clean, o)
    : kind === 'cells' ? layoutCells(region, clean, o, cap0)
    : kind === 'lines' ? layoutLines(region, clean, o, cap0)
    : layoutFree(region, clean, o, cap0);
  if (!r || !r.strokes.length) return null;
  return { id: region.id, kind, text: clean, ...r, bb: bbox(r.strokes) };
}

const mm = (v) => v / PT_MM;

/** Antworten, die als zusammenhängender Text in einem Rahmen stehen (und beim Breiterziehen umbrechen können). */
export const isTextBlock = (lay) => !!lay && ['lines', 'free', 'box', 'cell'].includes(lay.kind) && !!lay.text && !!lay.rows?.length;

/** Ausgangsrahmen einer Antwort: { x, y (Oberkante), w, k } in mm; k = Schriftgröße relativ zum automatischen Wert. */
export function initialBox(lay) {
  const rows = lay.rows;
  const cap = lay.cap0 || lay.cap;
  const x0 = Math.min(...rows.map((r) => r.x0)), x1 = Math.max(...rows.map((r) => r.x1));
  return { x: x0 - 0.4, y: rows[0].y - cap * 1.05, w: x1 - x0 + 2, k: 1 };
}

/**
 * Setzt die Antwort neu in einen vom Nutzer gewählten Rahmen (wie ein Textfeld: Breite ändern → Zeilenumbruch,
 * Ecke ziehen → Schriftgröße). `o` = Layout-Optionen von fillSheet (out.pageOpts).
 */
export function layoutBox(lay, box, o0) {
  const o = seedOf(o0, lay.id);
  const cap = (lay.cap0 || lay.cap) * box.k;
  const spacing = Math.max(cap / 0.6, lay.kind === 'lines' && lay.pitch ? lay.pitch : 0);
  const first = box.y + cap * 1.05;
  const res = write(lay.text, o, { spacing, left: box.x, right: box.x + box.w, firstBaseline: first }, cap, lay.kind === 'lines' ? { calm: 0.4 } : {});
  const strokes = strokesOf(res);
  if (!strokes.length) return lay;
  return { ...lay, strokes, rows: res.rows, lines: res.lines, cap, cap0: lay.cap0 || lay.cap, overflow: false, bb: bbox(strokes), missing: res.missing, box: { ...box } };
}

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
    fallback: o.fallback,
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
  for (const f of fitSteps(cap, o0.tight)) {
    const c = cap * f;
    const res = write(text, o, { slots, spacing: extraSpacing, left: slots[0].left, right: slots[0].right, firstBaseline: slots[0].y }, c, { calm: 0.4 });
    best = { res, c, f };
    if (res.lines <= slots.length) break;
  }
  // Eine einzige Linie und die Antwort passt auch klein nicht darauf: zweizeilig schreiben, die erste Zeile in den freien Platz darüber
  if (best.res.lines > slots.length && slots.length === 1 && region.room >= 20 && !region.pitch && !region.fills) {
    const step = Math.min(room / 2, 6), up = [{ ...slots[0], y: slots[0].y - step }, slots[0]], c0 = Math.min(cap0, 0.6 * step);
    for (const f of fitSteps(c0, o0.tight)) {
      const c = c0 * f, res = write(text, o, { slots: up, spacing: step, left: up[0].left, right: up[0].right, firstBaseline: up[0].y }, c, { calm: 0.4 });
      if (res.lines <= 2) return { strokes: strokesOf(res), cap: c, rows: res.rows, lines: res.lines, overflow: false, missing: res.missing, extraRows: 0, pitch: null };
    }
  }
  const over = best.res.lines > slots.length;
  const lastY = best.res.rows.length ? best.res.rows[best.res.rows.length - 1].y : 0;
  return { strokes: strokesOf(best.res), cap: best.c, rows: best.res.rows, lines: best.res.lines, overflow: over && lastY + best.c * 0.45 > zoneBottom, missing: best.res.missing, extraRows: Math.max(0, best.res.lines - slots.length), pitch: pitch || null };
}

// Freier Platz / Kasten: von oben links im Feld, Zeilenabstand passend zur Schriftgröße
function layoutFree(region, text, o0, cap0) {
  const o = seedOf(o0, region.id);
  const rects = (region.rects && region.rects.length ? region.rects : [{ x0: region.x, x1: region.right, y0: region.y0, y1: region.y1 }]).map((q) => ({ left: mm(q.x0), right: mm(q.x1), top: mm(q.y0), bottom: mm(q.y1) }));
  const inBox = region.kind === 'box' || region.kind === 'cell';
  let pick = null;
  const fitsIn = (b) => b.used <= b.q.bottom + 0.3;
  for (const q of rects) {
    const h = q.bottom - q.top;
    const capFit = Math.min(cap0, Math.max(1.8, (h - 1.2) / 1.75));
    let best = null;
    for (const f of fitSteps(capFit, o0.tight)) {
      const c = capFit * f;
      const spacing = c / 0.6;
      const first = q.top + (inBox ? c * 1.05 : Math.max(c * 1.15, 1.4 + c));
      const res = write(text, o, { spacing, left: q.left + (inBox ? 0 : 0.6), right: q.right, firstBaseline: first }, c);
      const used = first + (res.lines - 1) * spacing + c * 0.45;
      best = { res, c, used, q, f: c / cap0 };
      if (used <= q.bottom + 0.3) break;
    }
    // erster Bereich, in den die Antwort in fast voller Größe passt; sonst der mit der größten Schrift, die passt
    if (fitsIn(best) && best.f >= 0.84) {
      pick = best;
      break;
    }
    if (!pick || (fitsIn(best) && (!fitsIn(pick) || best.f > pick.f)) || (!fitsIn(best) && !fitsIn(pick) && best.used - best.q.bottom < pick.used - pick.q.bottom)) pick = best;
  }
  return { strokes: strokesOf(pick.res), cap: pick.c, rows: pick.res.rows, lines: pick.res.lines, overflow: pick.used > pick.q.bottom + 0.5, missing: pick.res.missing };
}

// Lückentext: jede Lücke bekommt ihr Stück der Antwort
/** Steht die Lücke mitten im Wort („Wei____en“) und die Antwort ist das ganze Wort („Weizen“), kommt nur das Fehlende in die Lücke. */
function gapOnly(t, b) {
  if (!t || !b) return t;
  // „p % = 5 % (30 : 600)“ in der Lücke hinter „p% =“: nur, was hinter dem Gleichheitszeichen steht
  const eqm = /=\s*$/.test(String(b.left || '')) && t.match(/^([^=]{1,12})=\s*(\S.*)$/);
  if (eqm && normT(String(b.left)).endsWith(normT(eqm[1])) && normT(eqm[1])) t = eqm[2];
  // „727 ≈ 730“ hinter gedrucktem „727“ („≈“ wird auf Fotos als „=“ gelesen)
  const rnd = t.match(/^([\d.,]+)\s*(?=[≈≙]\s*\d)/);
  if (rnd && new RegExp(`(?:^|\\D)${rnd[1].replace(/[.]/g, '\\.')}\\s*[=≈~]?\\s*$`).test(String(b.left || ''))) return t.slice(rnd[0].length);
  const lo = t.toLowerCase();
  const lt = String(b.left || '').trim().split(/\s+/).pop().toLowerCase();
  // („____ (+ tôt) qu’en …“, die Klammer auf nicht gelesen: das Wort ist ein Hinweis, kein Teil des Satzes)
  const hint = /^[^()]{1,25}\)/.test(String(b.right || '').trim());
  const rt = hint ? '' : String(b.right || '').trim().split(/\s+/)[0].replace(/[.,;:!?)»“"]+$/, '').toLowerCase();
  const fullL = String(b.left || '').trim().toLowerCase();
  let a = 0, z = t.length;
  if (fullL.length >= 2 && lo.startsWith(fullL) && /\S$/.test(String(b.left)) ) a = fullL.length;
  else if (lt.length >= 2 && lo.startsWith(lt)) a = lt.length;
  // gedruckter Anfang ohne/mit anderen Leerzeichen („Beugung:ich“ ↔ „Beugung: ich sage“)
  const L2 = fullL.replace(/\s+/g, '');
  if (a === 0 && L2.length >= 4 && lo.replace(/\s+/g, '').startsWith(L2)) {
    let cnt = 0, i = 0;
    while (i < t.length && cnt < L2.length) (/\s/.test(t[i]) || cnt++, i++);
    a = i;
  }
  // ganzer Satzrest hinter der Lücke („… mit dem Roller.“) steht am Ende der Antwort: abschneiden
  const rFull = String(b.right || '').trim().replace(/[.,;:!?)»“"]+$/, '').toLowerCase();
  const tEnd = lo.replace(/[.,;:!?)»“"\s]+$/, '');
  if (rFull.split(/\s+/).length >= 2 && rFull.length >= 6 && tEnd.slice(a).endsWith(rFull) && tEnd.length - rFull.length > a) z = tEnd.length - rFull.length;
  else {
    const R2 = rFull.replace(/\s+/g, '');
    let k = 0, j = tEnd.length;
    while (R2.length >= 4 && j > a && k < R2.length) (/\s/.test(tEnd[j - 1]) || k++, j--);
    if (R2.length >= 4 && k === R2.length && tEnd.slice(j).replace(/\s+/g, '') === R2 && j > a) z = j;
    else if (rt.length >= 1 && /^[a-zäöüß]/i.test(rt) && lo.slice(a).endsWith(rt) && lo.length - rt.length > a) z = t.length - rt.length;
  }
  if (a === 0 && z === t.length && t.split(/\s+/).length >= 4) {
    // ganzer Satz, hinter der Lücke steht nur eine Einheit („… beträgt 9 €“ ↔ „____ €.“): die Zahl davor genügt
    const unit = String(b.right || '').trim().replace(/[.,;:!?]+$/, '');
    const m = /^(€|%|°C?|[a-zµ²³]{1,3})$/i.test(unit) && t.replace(/[.\s]+$/, '').match(/(-?\d+(?:[.,]\d+)*)\s*(?:€|%|°C?|[a-zµ²³]{1,3})?$/i);
    if (m) return m[1];
  }
  const out = t.slice(a, z).trim();
  return out && (a > 0 || z < t.length) && out.length < t.length ? out : t;
}
// Antwort mit „TEXT 1 …“ / „TEXT 2 …“-Abschnitten auf die gleichnamigen Lückentexte verteilen
function splitClozeByHeads(region, raw, text) {
  const heads = [...region.heads].sort((a, b) => a.y - b.y);
  const cut = (str) => {
    const at = heads.map((h) => {
      const m = new RegExp(`(^|\\n)[ \\t*#_>-]*${h.key.replace(' ', '\\s*')}\\b[^\\n]*`, 'i').exec(str);
      return m ? { start: m.index, end: m.index + m[0].length } : null;
    });
    if (at.some((q) => !q)) return null;
    for (let i = 1; i < at.length; i++) if (at[i].start <= at[i - 1].start) return null;
    return at.map((q, i) => str.slice(q.end, i + 1 < at.length ? at[i + 1].start : str.length).trim());
  };
  const subs = cut(text);
  if (!subs) return null;
  const subRaw = cut(raw) || subs;
  const items = region.blanks.map(() => '');
  let filled = 0;
  heads.forEach((h, k) => {
    const idx = region.blanks.map((b, i) => (b.y >= h.y - 2 && (k + 1 >= heads.length || b.y < heads[k + 1].y - 2) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length || !subs[k]) return;
    const p = splitCloze(subRaw[k], subs[k], idx.map((i) => region.blanks[i]), region.question);
    idx.forEach((i, j) => { items[i] = p.items[j] || ''; });
    filled += p.filled;
  });
  return filled ? { items, filled } : null;
}

const LEER = '\u0000'; // Lücke bleibt mit Absicht leer
const gapKey = (b) => `${Math.round(b.x0)}|${Math.round(b.y)}`;
function layoutCloze(region, text, o0, cap0) {
  let parts = null;
  // Liste von Rechnungen („7 : 4 = 1 Rest 3“): kein Tabellenmodell, die Rechnungen werden über ihre Zahlen zugeordnet
  const eqList = (() => {
    const rows = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
    return rows.length >= 4 && rows.filter((l) => /^[-•*\s]*[\d\s.,+\-−·*:/×÷]+=\s*\S/.test(l)).length >= rows.length * 0.85;
  })();
  if (region.table && !eqList) {
    // Lücken in einer Tabelle: Antwort nach Spalten-/Zeilenbeschriftung einsetzen
    const fills = cutLabels(fillTable(o0.raw || text, region.table, { sequential: false }).filter((f) => f.cell.blankIdx != null), region.table);
    if (fills.length >= Math.ceil(region.blanks.length / 2)) {
      const items = region.blanks.map(() => '');
      fills.forEach((f) => (items[f.cell.blankIdx] = f.value));
      parts = { items, filled: fills.length };
    }
  }
  // Inhaltsabgleich (ws-match.js): Wörter, die in der Antwort zwischen den gleichen Nachbarwörtern stehen wie die Lücke
  const pre = region.blanks.map((b) => (o0.pre && o0.pre.get(gapKey(b))) || '');
  const nPre = pre.filter(Boolean).length;
  const blankOut = (p) => (p ? { ...p, items: p.items.map((v) => (v === LEER ? '' : v)) } : p);
  // eine einzige Lücke, eine Zeile: nichts aufteilen („W = 48 g (320 g · 0,15)“)
  if (!parts && !nPre && region.blanks.length === 1 && /=\s*$/.test(region.blanks[0].left || '') && !/\n/.test(text.trim()) && text.length < 70 && (text.match(/=/g) || []).length <= 1) parts = { items: [text.trim()], filled: 1 };
  if (!parts && nPre === region.blanks.length) parts = { items: pre, filled: nPre };
  if (!parts && region.blanks.length - nPre >= 3) {
    // „Asien, Osten, Afrika, …“: eine Aufzählung mit genau so vielen Wörtern, wie noch Lücken offen sind
    const open = region.blanks.length - nPre;
    const list = String(text).split('\n').map((l) => l.replace(/^\s*(?:[-*•]\s+)?[^:,]{0,30}:\s*/, '').replace(/\.\s*$/, '').split(/\s*[,;]\s*/).filter(Boolean)).find((q) => q.length === open && q.every((w) => w.split(/\s+/).length <= 4));
    if (list) { let k = 0; const items = pre.map((v) => v || list[k++]); parts = { items, filled: items.length }; }
  }
  if (!parts && !nPre) {
    // Wortgleichung „____ + ____ → ____ + ____“: Striche ohne Pluszeichen daneben (Rand des Pfeils) sind keine Lücken
    const plus = region.blanks.map((b) => /^\s*\+/.test(b.right || '') || /\+\s*$/.test(b.left || ''));
    const n = plus.filter(Boolean).length, list = String(text).trim().split(/\s*(?:[,;+\n]|→|->)\s*/).filter(Boolean);
    // (Rand des Pfeils: das Wort im Pfeil steht mittig direkt darunter)
    const arrow = region.blanks.filter((b) => b.under);
    if (n >= 3 && arrow.length === 1 && list.length === region.blanks.length - 1) { let k = 0; parts = { items: region.blanks.map((b) => (b.under ? LEER : list[k++])), filled: region.blanks.length }; }
    else if (n >= 3 && n < region.blanks.length && list.length === n) { let k = 0; parts = { items: plus.map((q) => (q ? list[k++] : LEER)), filled: region.blanks.length }; }
  }
  if (!parts && region.heads) parts = splitClozeByHeads(region, o0.raw || text, text);
  if (!parts) parts = splitCloze(o0.raw || text, text, region.blanks, region.question);
  // eine vollständige Liste schlägt unsichere Treffer
  const same = (i) => normT(pre[i]) === normT(parts.items[i]);
  const listWins = nPre && parts.items !== pre && parts.filled === region.blanks.length && o0.pre.weak && region.blanks.every((b, i) => !pre[i] || same(i) || o0.pre.weak.has(gapKey(b)));
  if (nPre && parts.items !== pre && !listWins) {
    // Der Abgleich gilt; was er offen lässt, kommt aus der Reihenfolge – aber nur, wenn die sonst mit ihm übereinstimmt
    const k = (x, b) => normT(gapOnly(normalizeText(String(x || ''), { stripMd: true }), b));
    const both = region.blanks.map((b, i) => (pre[i] && parts.items[i] ? k(pre[i], b) === k(parts.items[i], b) : null)).filter((v) => v != null);
    const trust = !both.length || both.filter(Boolean).length >= both.length * 0.6;
    // (deckt der Abgleich nur wenige Lücken ab und widerspricht einer sonst vollständigen Liste, gilt die Liste)
    if (trust || nPre >= region.blanks.length * 0.4 || parts.filled < region.blanks.length * 0.8) {
      const items = region.blanks.map((b, i) => pre[i] || (trust ? parts.items[i] || '' : ''));
      parts = { items, filled: items.filter(Boolean).length };
    }
  }
  parts = blankOut(parts);
  const strokes = [];
  const rows = [];
  const pieces = [];
  const missing = new Set();
  let overflow = parts.filled < region.blanks.length, cap = cap0;
  region.blanks.forEach((b, i) => {
    const t0 = normalizeText(parts.items[i] || '', { stripMd: true }).replace(/\n+/g, ' ').trim();
    // („(verstar_) ____“: das ganze Wort gehört auf die Linie)
    let t = o0.pre && o0.pre.whole && o0.pre.whole.has(gapKey(b)) ? t0 : gapOnly(t0, b);
    if (!t) return;
    // „am größten ist Bax’ Freude …“: ab hier steht der Satz gedruckt in der nächsten Zeile
    if (b.next && normT(b.next).length >= 8 && normT(t).endsWith(normT(b.next))) {
      const w = t.split(/\s+/);
      let k = w.length;
      while (k > 0 && normT(w.slice(k).join(' ')).length < normT(b.next).length) k--;
      if (k > 0) t = w.slice(0, k).join(' ');
    }
    const o = seedOf(o0, `${region.id}#${i}`);
    // Erklärung in Klammern dahinter („48 g (320 g · 0,15)“) nur schreiben, wenn sie in die Lücke passt
    const short = t.replace(/\s*\([^()]*\)\s*$/, '');
    if (short && short !== t && t.length * 5 > (b.x1 - b.x0) + (b.cont ? b.cont.x1 - b.cont.x0 : 0)) {
      t = short;
      const u = String(b.right || '').trim().split(/\s+/)[0];
      if (u && u.length <= 3 && !/[\p{L}\d]\d/u.test(u) && t.endsWith(' ' + u)) t = t.slice(0, -u.length).trim();
    }
    const room = mm(b.room);
    const c0 = Math.min(cap0, Math.max(0.62 * cap0, 0.66 * room + 0.4));
    const slot = { left: mm(b.x0) + 1.3, right: mm(b.x1) - 0.4, y: mm(b.y) - LIFT };
    let best = null, squeeze = 1;
    const W = slot.right - slot.left;
    // Lücke + freie Linie darunter: die Antwort läuft auf der Linie weiter, wenn sie nicht in die Lücke passt
    const cont = b.cont ? { left: mm(b.cont.x0) + 1.3, right: mm(b.cont.x1) - 0.4, y: mm(b.cont.y) - LIFT } : null;
    if (cont) {
      for (const f of [...FIT, 0.55]) {
        const one = write(t, o, { slots: [{ ...slot, right: 1e6 }], spacing: 8, left: slot.left, right: 1e6, firstBaseline: slot.y }, c0 * f, { calm: 0.3, indentJitter: 0.2 });
        const w1 = one.rows[0] ? one.rows[0].x1 - slot.left : 0;
        if (one.lines <= 1 && w1 <= W * 1.02) { best = { res: one, c: c0 * f }; break; }
        const two = write(t, o, { slots: [slot, cont], spacing: cont.y - slot.y, left: slot.left, right: slot.right, firstBaseline: slot.y }, c0 * f, { calm: 0.3, indentJitter: 0.2 });
        best = { res: two, c: c0 * f };
        if (two.lines <= 2) break;
      }
    }
    for (const f of best ? [] : [...FIT, 0.55]) {
      // in einer Zeile schreiben; ist sie etwas zu breit, schmaler schreiben (wie von Hand) statt kleiner
      const res = write(t, o, { slots: [{ ...slot, right: 1e6 }], spacing: 8, left: slot.left, right: 1e6, firstBaseline: slot.y }, c0 * f, { calm: 0.3, indentJitter: 0.2 });
      const r0 = res.rows[0], w = r0 ? r0.x1 - slot.left : 0;
      best = { res, c: c0 * f };
      if (res.lines <= 1 && w <= W) break;
      if (res.lines <= 1 && w > 0 && W / w >= 0.74) { squeeze = W / w; break; }
      best.res = write(t, o, { slots: [slot], spacing: 8, left: slot.left, right: slot.right, firstBaseline: slot.y }, c0 * f, { calm: 0.3, indentJitter: 0.2 });
      if (best.res.lines <= 1) break;
    }
    if (squeeze < 1) {
      const sx = (v) => slot.left + (v - slot.left) * squeeze;
      best.res = { ...best.res, pages: best.res.pages.map((pg) => ({ ...pg, strokes: pg.strokes.map((st) => Object.assign(st.map((v, k) => (k % 3 === 0 ? sx(v) : v)), st.ghost && { ghost: true })) })), rows: best.res.rows.map((r) => ({ ...r, x0: sx(r.x0), x1: sx(r.x1), ...(r.strokes ? { strokes: r.strokes.map((st) => st.map((v, k) => (k % 3 === 0 ? sx(v) : v))) } : {}) })) };
    }
    if (best.res.lines > (cont ? 2 : 1)) {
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
export function splitCloze(raw, text, blanks, question = '') {
  const n = blanks.length;
  const done = (items) => ({ items, filled: items.filter((s) => s && s.trim()).length });
  // Nur „x = 6“ und mehrere Lücken (Rechenweg-Gerüst): der Wert gehört in die Lücke hinter „x =“
  if (n > 1) {
    const one = String(text).trim();
    const vm = !/\n/.test(one) && one.match(/(?:^|\s)([a-zA-Z])\s*=\s*([^=→⇒]*\S)\s*$/);
    if (vm) {
      let at = -1;
      blanks.forEach((b, i) => { const l = String(b.left || '').trim(), c = l.replace(/\s+/g, ''); if (new RegExp(`(^|\\s)${vm[1]}\\s*=\\s*$`, 'i').test(l) || (c.length <= 3 && new RegExp(`${vm[1]}=$`, 'i').test(c))) at = i; });
      if (at >= 0) return done(blanks.map((_, i) => (i === at ? stripEnd(vm[2]) : '')));
    }
  }
  // Gleichungsliste „7/10 m = 0,7 m; 4 9/100 hl = 4,09 hl; …“ mit genau so vielen Lücken: der Wert nach dem letzten „=“ gehört in die Lücke
  // (steht links der Lücke nur ein Teil der Rechnung, z. B. Brüche als Stapel, kann sie nicht über den Text links zugeordnet werden)
  if (n >= 2) {
    const ps = String(text).split(/\n|;/).map((l) => l.replace(/^\s*[-•*]?\s*(?:\(?[a-z]\)\s*)?/i, '').trim()).filter((l) => l && (!CHAT_LINE(l) || /[=≈]/.test(l)));
    const sp = ps.map((l) => l.split(/\s*[=≈]\s*/));
    if (ps.length === n && sp.every((q) => q.length >= 2 && q[0] && q[q.length - 1] && /\d/.test(q[q.length - 1]))) {
      const dg = (x) => String(x || '').replace(/[^\d]/g, '');
      const printed = sp.filter((q) => dg(q[0]).length >= 2 && blanks.some((b) => dg(b.left).endsWith(dg(q[0])))).length;
      if (printed < n / 2) {
        const res = sp.map((q, i) => {
          let v = q[q.length - 1].trim();
          const u = String(blanks[i].right || '').trim().split(/\s+/)[0];
          if (u && u.length <= 4 && !/\d/.test(u) && v.toLowerCase().endsWith(' ' + u.toLowerCase())) v = v.slice(0, v.length - u.length).trim();
          return stripEnd(v);
        });
        return done(res);
      }
    }
  }
  // Liste „a) x = 6, b) x = 1 …“ und viele Lücken (Rechenschritt-Raster): jeder Wert gehört in die Lücke hinter „x =“, in Leserichtung (Zeilen, dann Spalten)
  if (n >= 6) {
    const ls = String(text).split('\n').map((l) => l.replace(/^\s*[-•*]?\s*(?:\(?[a-z]\)\s*)?/i, '').trim()).filter(Boolean);
    const ms = ls.map((l) => l.match(/^([a-zA-Z])\s*=\s*([^=→⇒]*\S)$/));
    if (ls.length >= 3 && ms.every(Boolean) && new Set(ms.map((m) => m[1].toLowerCase())).size === 1) {
      const v = ms[0][1];
      // Foto: „x =“ wird oft als „Xx=“ gelesen – kurze Beschriftung, die auf „x =“ endet
      const re = new RegExp(`${v}\\s*=\\s*$`, 'i');
      const idx = blanks.map((b, i) => i).filter((i) => { const l = String(blanks[i].left || '').replace(/\s+/g, ''); return l.length <= 3 && re.test(l); });
      // fehlen am Ende einzelne Lücken (Blattrand/Foto), die ersten Werte der Reihe nach
      if (idx.length <= ls.length && idx.length >= Math.ceil(ls.length * 0.75)) {
        // Zeilenbänder (Foto: leicht schief) bilden, darin von links nach rechts
        const ys = idx.map((i) => blanks[i].y).sort((x, y) => x - y);
        const bandOf = (y) => { let b = 0, last = ys[0]; for (const q of ys) { if (q - last > 14) b++; last = q; if (q >= y) break; } return b; };
        idx.sort((i, j) => (bandOf(blanks[i].y) - bandOf(blanks[j].y)) || blanks[i].x0 - blanks[j].x0);
        const res = blanks.map(() => '');
        idx.forEach((bi, k) => { res[bi] = stripEnd(ms[k][2]); });
        return done(res);
      }
    }
  }
  // Liste von Rechnungen „7 : 4 = 1 Rest 3“, bei einem Teil der Lücken ist die gedruckte Rechnung nicht gelesen (Foto):
  // erkannte Rechnungen über die Ziffern zuordnen, die übrigen Lücken der Reihe nach (Spalten- oder Zeilenreihenfolge, wie die erkannten es zeigen)
  if (n >= 5) {
    const rows = String(text).split('\n').map((l) => l.replace(/^\s*[-•*]\s+/, '').trim()).filter(Boolean);
    const eq = rows.map((l) => l.match(/^([\d\s.,+\-−·*:/×÷]+?)\s*=\s*(.+)$/));
    const dig = (x) => String(x || '').replace(/[^\d]/g, '');
    const unknown = blanks.filter((b) => dig(b.left).length < 2).length;
    if (rows.length >= n * 0.8 && rows.length <= n * 1.1 && eq.filter(Boolean).length >= rows.length * 0.85 && unknown >= 1 && unknown < n) {
      const lev1 = (a, b) => a === b || (Math.abs(a.length - b.length) <= 1 && (() => { let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return Math.max(a.length, b.length) - i - j <= 1; })());
      const res = blanks.map(() => null);
      const taken = new Set();
      blanks.forEach((b, bi) => {
        const d = dig(b.left);
        if (d.length < 2) return;
        const cand = eq.map((m, i) => (m && !taken.has(i) && dig(m[1]) === d ? i : -1)).filter((i) => i >= 0);
        const cand2 = cand.length ? cand : eq.map((m, i) => (m && !taken.has(i) && lev1(dig(m[1]), d) ? i : -1)).filter((i) => i >= 0);
        if (cand2.length === 1) (res[bi] = cand2[0]), taken.add(cand2[0]);
      });
      const colMajor = blanks.map((b, i) => i).sort((i, j) => (Math.abs(blanks[i].x0 - blanks[j].x0) > 40 ? blanks[i].x0 - blanks[j].x0 : blanks[i].y - blanks[j].y));
      const rowMajor = blanks.map((b, i) => i).sort((i, j) => (Math.abs(blanks[i].y - blanks[j].y) > 3 ? blanks[i].y - blanks[j].y : blanks[i].x0 - blanks[j].x0));
      const score = (ord) => { let c = 0; const k = ord.filter((bi) => res[bi] != null); for (let a = 1; a < k.length; a++) if (res[k[a]] > res[k[a - 1]]) c++; return c; };
      // Blöcke (große Lücke zwischen den Zeilen): erst der Block, darin Spalte für Spalte
      const ysorted = [...new Set(blanks.map((b) => Math.round(b.y)))].sort((a, b) => a - b);
      const gaps = ysorted.slice(1).map((y, i) => y - ysorted[i]);
      const pit = gaps.length ? median(gaps) : 0;
      const blockOf = (b) => ysorted.filter((y, i) => i > 0 && y - ysorted[i - 1] > 1.8 * pit && y <= b.y + 2).length;
      const blockCol = blanks.map((b, i) => i).sort((i, j) => (blockOf(blanks[i]) - blockOf(blanks[j])) || (Math.abs(blanks[i].x0 - blanks[j].x0) > 40 ? blanks[i].x0 - blanks[j].x0 : blanks[i].y - blanks[j].y));
      let ord = rowMajor, bs = score(rowMajor);
      for (const o of [colMajor, blockCol]) if (score(o) > bs) (ord = o), (bs = score(o));
      const free = rows.map((_, i) => i).filter((i) => !taken.has(i));
      let at = 0;
      for (const bi of ord) if (res[bi] == null && at < free.length) res[bi] = free[at++];
      return done(res.map((i) => (i == null || !eq[i] ? '' : stripEnd(eq[i][2]))));
    }
  }
  // Markdown-Tabelle als Antwort: die Zellen sind die Antworten (Kopfzeile, Zeilenbeschriftung oder eine Spalte weglassen, bis es passt)
  const tbl = mdTableRows(raw);
  if (tbl.rows.length >= 2 && n > 1) {
    const body = tbl.header ? tbl.rows.slice(1) : tbl.rows;
    const ncol = Math.max(...body.map((r) => r.length));
    const tries = [body.flatMap((r) => r), body.flatMap((r) => r.slice(1)), tbl.rows.flatMap((r) => r)];
    for (let c = 0; c < ncol; c++) tries.push(body.map((r) => r[c] || ''));
    for (let c = ncol - 1; c > 0; c--) tries.push(body.flatMap((r) => r.slice(c)));
    // mehrere Spalten passen zur Lückenzahl (Lücke | fehlender Buchstabe | ganzes Wort): die Spalte nehmen, deren Einträge in die Lücken passen
    let bestCells = null, bestScore = -1;
    // Erste Spalte wiederholt die gedruckte Aufgabe („der Za__fen“): Zeile je Lücke über Wortanfang/-ende suchen
    // (so passt es auch, wenn auf dem Foto eine Lücke nicht erkannt wurde) und die Spalte mit den kürzesten Einträgen nehmen
    if (ncol >= 2 && body.length >= 3) {
      const nm = (x) => String(x || '').toLowerCase().replace(/_+/g, '').replace(/[^\p{L}\p{N}]/gu, '');
      // (mdTableRows entfernt Unterstriche als Markdown – die Lückenzeichen der ersten Spalte brauchen wir roh)
      const rawRows = String(raw || '').split('\n').filter((l) => /^\s*\|/.test(l) && !/^\s*\|?[\s:|-]+\|?\s*$/.test(l)).map((l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
      const rawBody = tbl.header ? rawRows.slice(1) : rawRows;
      if (rawBody.length === body.length) body.forEach((r, i) => (r[0] = rawBody[i][0]));
      const keyed = body.filter((r) => /_{2,}|…{1,}|\.{3,}/.test(r[0] || '')).length >= body.length * 0.6;
      if (keyed) {
        const rowOf = blanks.map((b) => {
          const L = nm(b.left), R = nm(b.right);
          if (L.length + R.length < 3) return -1;
          return body.findIndex((r) => {
            const key = nm(String(r[0] || '').replace(/_{2,}|…+|\.{3,}/g, '\u0001'));
            const parts = String(r[0] || '').toLowerCase().split(/_{2,}|…+|\.{3,}/).map(nm);
            return (!L || parts[0].endsWith(L.slice(-Math.max(3, Math.min(L.length, parts[0].length))))) && (!R || (parts[1] || '').startsWith(R.slice(0, Math.max(2, Math.min(R.length, (parts[1] || '').length))))) && key.length > 0;
          });
        });
        const hits = rowOf.filter((i) => i >= 0).length;
        if (hits >= n * 0.7) {
          let col = 1, best = Infinity;
          for (let c = 1; c < ncol; c++) {
            const avg = body.reduce((a, r) => a + String(r[c] || '').length, 0) / body.length;
            if (avg < best) (best = avg), (col = c);
          }
          return done(rowOf.map((i) => (i >= 0 ? stripEnd(body[i][col] || '') : '')));
        }
      }
    }
    // Tabelle steht hinter Antworten im Fließtext („nauta liber – Plural: …“ + Formentabelle): erst der Text in die ersten Lücken, die Zellen in die letzten
    if (n >= 4 && !/\|/.test(String(question))) {
      const prose = String(text).split('\n').map((l) => l.trim()).filter((l) => l && !/^\|/.test(l) && !/^[^:|]{1,40}[!:]$/.test(l) && (!CHAT_LINE(l) || /\S\s*:\s*\S/.test(l))).join('\n');
      for (const t of tries) {
        const cells = t.filter((x) => x && x.trim());
        const rest = n - cells.length;
        if (prose && cells.length >= 2 && rest >= 1 && rest <= 3) {
          const head = splitCloze(prose, prose, blanks.slice(0, rest), question);
          if (head.items.length === rest && head.items.every((x) => x && x.trim())) return done([...head.items, ...cells.map(stripEnd)]);
        }
      }
    }
    for (const t of tries) {
      const cells = t.filter((x) => x && x.trim());
      if (cells.length !== n) continue;
      const score = cells.reduce((a, c, i) => a + (stripEnd(c).length * 5.5 <= (blanks[i].x1 - blanks[i].x0) * 1.6 + 6 ? 1 : 0), 0) / n;
      if (score > bestScore + 1e-9) (bestScore = score), (bestCells = cells);
    }
    if (bestCells) return done(bestCells.map(stripEnd));
  }
  let lines = text.split('\n').filter((l) => !CHAT_LINE(l) || /\S\s*:\s*\S/.test(l)).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)]|\(?[a-z]\))\s+/, '').trim()).filter(Boolean);
  // eine Rechenzeile „Überschlag: 1 € + 3 € + 2 € + 3 € = 9 €“ bei vier Lücken: jeder Summand in seine Lücke
  if (n >= 2 && lines.length === 1) {
    const terms = lines[0].replace(/^[^:=+]{0,40}:\s*/, '').split(/\s*\+\s*/).map((x) => x.split(/\s*=\s*/)[0].trim());
    if (terms.length === n && terms.every((x) => x && x.length <= 14)) return done(terms);
  }
  // Beispiel schon gedruckt („sie vergisst“ steht auf der ersten Linie): diese Antwort weglassen, wenn danach genau die Lückenzahl übrig bleibt
  if (n >= 3 && lines.length > n) {
    const k = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const printed = blanks.map((b) => k(b.line)).join('|');
    const keep = lines.filter((l) => !(k(l).length >= 6 && printed.includes(k(l))));
    if (keep.length === n) lines = keep;
  }
  // Wortliste in einer Zeile („das Päckchen, stark, mäkeln, …“) bei vielen Teil-Wort-Lücken: ein Eintrag je Wort
  if (n > 3 && lines.length < 3) {
    const ex = lines.flatMap((l) => { const w = l.split(/\s*[,;]\s*/).filter(Boolean); return w.length >= Math.max(4, n * 0.5) && w.every((x) => x.split(/\s+/).length <= 3) ? w : [l]; });
    if (ex.length > lines.length) lines = ex;
  }
  // Teil-Wort-Lücken („Wei____en“) und Liste ganzer Wörter: jedes Wort in die Lücke, deren Wortanfang/-ende passt (Reihenfolge egal)
  if (n > 3 && lines.length >= 3) {
    const frag = (b) => ({ l: String(b.left || '').trim().split(/\s+/).pop().toLowerCase(), r: String(b.right || '').trim().split(/\s+/)[0].replace(/[.,;:!?)»“"]+$/, '').toLowerCase(), full: String(b.left || '').trim().toLowerCase() });
    const used = new Set();
    let hits = 0;
    const res = blanks.map((b) => {
      const f = frag(b);
      if (!f.l && !f.r) return '';
      for (let i = 0; i < lines.length; i++) {
        if (used.has(i) || /[,;]/.test(lines[i]) || lines[i].split(/\s+/).length > 3) continue;
        const it = lines[i].toLowerCase().replace(/[.,;]$/, '');
        const ok = (a) => (f.l.length >= 2 ? it.startsWith(a) : true) && (f.r.length >= 1 ? it.endsWith(f.r) : true);
        const a = f.full.length > f.l.length && it.startsWith(f.full) ? f.full : f.l;
        const mid = it.length - a.length - f.r.length;
        if (ok(a) && mid >= 1 && mid <= 5 && (a.length >= 2 || f.r.length >= 2)) { used.add(i); hits++; return lines[i]; }
      }
      return '';
    });
    if (hits >= 4 && hits >= Math.min(n * 0.6, lines.length * 0.75)) return done(res.map(stripEnd));
  }
  // Antworten stehen in anderer Reihenfolge (z. B. spaltenweise statt zeilenweise) und wiederholen die Aufgabe („7 : 4 = 1 Rest 3“): nach dem gedruckten Anfang zuordnen
  if (n > 1 && lines.length >= n * 0.6) {
    const norm = (x) => String(x).toLowerCase().replace(/[\s.,;:]+/g, '');
    const used = new Set();
    let hits = 0;
    const res = blanks.map((b) => {
      const L = norm(b.left || '');
      if (L.length < 3) return null;
      const i = lines.findIndex((l, k) => !used.has(k) && norm(l).startsWith(L) && norm(l).length > L.length);
      if (i < 0) return null;
      used.add(i);
      hits++;
      return lines[i];
    });
    if (hits >= n * 0.6) {
      const rest = lines.filter((_, k) => !used.has(k));
      return done(res.map((r) => stripEnd(r ?? rest.shift() ?? '')));
    }
  }
  if (lines.length === n && n > 1) return done(lines.map(stripEnd));
  const bold = [...String(raw).matchAll(/\*\*(.+?)\*\*|__(.+?)__/g)].map((m) => m[1] || m[2]).filter((b) => !/^\s*(?:(?:Aufgabe|Teilaufgabe|Nr\.?)\s*)?\(?\d{1,2}[.):]?[a-z]?\)?[.:]?\s*$/i.test(b));
  if (bold.length === n) return done(bold.map(stripEnd));
  // Satzvorlage: „… im Jahr ___ .“ ↔ „… im Jahr 1789.“
  const flat = normalizeText(text, { stripMd: true }).replace(/\s+/g, ' ');
  // ganzer gedruckter Satz als Vorlage (auch Lücken direkt hintereinander und am Satzanfang)
  const whole = matchWholeTemplate(flat, question, blanks);
  if (whole) return done(whole.map(stripEnd));
  // `left` ist der ganze Text der Zeile vor der Lücke: mehrere Lücken in einer Zeile → nur der Text seit der vorigen Lücke
  const segLeft = (i) => {
    const p = String(blanks[i].left || ''), q = i ? String(blanks[i - 1].left || '') : '';
    return q && p.length > q.length && p.startsWith(q) ? p.slice(q.length) : p;
  };
  // Lücke am Zeilenende: gedruckter Text dahinter steht am Anfang der nächsten Zeile (links der nächsten Lücke)
  const rightOf = (i) => {
    const b = blanks[i], nx = blanks[i + 1];
    // (nur ein Satzzeichen hinter der Lücke zählt als leer: „… sind ___ , / Lenis Füße sind ___“)
    return !/[\p{L}\p{N}]/u.test(String(b.right || '')) && nx && nx.y > b.y + 5 && segLeft(i + 1).trim() ? segLeft(i + 1) : b.right;
  };
  // Lücke am Zeilenanfang: gedruckter Text davor steht am Ende der Zeile davor (rechts der vorigen Lücke)
  const leftOf = (i) => {
    const l = segLeft(i), pv = blanks[i - 1];
    return !l.trim() && pv && pv.y < blanks[i].y - 5 && String(pv.right || '').trim() ? String(pv.right).replace(/\s*[(\[][^)\]]{1,30}[)\]]\s*$/, '') : l;
  };
  // der Reihe nach: eine Lücke sucht ihren Satzteil hinter dem der vorigen („aber“ kommt oft mehrfach vor)
  let cursor = 0;
  const found = blanks.map((b, i) => {
    let r = cursor ? matchTemplate(flat, leftOf(i), rightOf(i), 1, cursor) : null;
    if (r != null) return (cursor = matchTemplate.end), r;
    r = matchTemplate(flat, leftOf(i), rightOf(i));
    if (r != null && matchTemplate.end > cursor) cursor = matchTemplate.end;
    return r;
  });
  if (found.every(Boolean)) return done(found.map(stripEnd));
  // ganzer Satz als Antwort, das Adverb o. Ä. gehört nur in eine Lücke: übrige Lücken bleiben leer
  if (n >= 2 && !/\n/.test(String(text).trim())) {
    const f2 = blanks.map((b, i) => matchTemplate(flat, leftOf(i), rightOf(i), 0));
    if (f2.every((x) => x != null) && f2.some(Boolean) && f2.filter(Boolean).length >= 1) return done(f2.map((x) => stripEnd(x)));
  }
  // Foto-OCR: Text um die Lücken ohne Leerzeichen („istjaverrückt“) – Abgleich nur über Buchstaben und Ziffern
  const squeezed = matchSqueezed(flat, blanks);
  if (squeezed && squeezed.every(Boolean)) return done(squeezed.map(stripEnd));
  const sep = (lines.length ? normalizeText(lines.join(' '), { stripMd: true }).replace(/\s+/g, ' ') : flat).split(/\s*[;,]\s*|\s+\/\s+/).map((s) => s.trim()).filter(Boolean);
  if (sep.length === n) return done(sep.map(stripEnd));
  // „nauta liber – Plural: nautae liberi“: Gedankenstrich trennt die Lücken; Beschriftungen („Plural:“) und schon gedruckte Wörter vorne weglassen
  if (n >= 2 && !/\n/.test(String(text).trim())) {
    const dash = flat.split(/\s+[–—-]\s+/).map((s) => s.trim()).filter(Boolean);
    if (dash.length === n) {
      const lead = (s) => s.replace(/^[^:]{1,28}:\s+(?=\S)/, '');
      const res = dash.map((part, i) => {
        let t = lead(part);
        const lw = segLeft(i).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).pop();
        if (lw && lw.length >= 3 && t.toLowerCase().startsWith(lw.toLowerCase() + ' ')) t = t.slice(lw.length).trim();
        return t;
      });
      if (res.every(Boolean)) return done(res.map(stripEnd));
    }
  }
  if (squeezed && squeezed.filter(Boolean).length > found.filter(Boolean).length && squeezed.filter(Boolean).length >= Math.ceil(n / 2)) return done(squeezed.map((f) => (f ? stripEnd(f) : '')));
  if (n === 1) return done([stripEnd(lines.join(' '))]);
  if (found.filter(Boolean).length >= Math.ceil(n / 2)) return done(found.map((f) => (f ? stripEnd(f) : '')));
  if (lines.length > n && lines.length && n > 1) return done(lines.slice(0, n).map(stripEnd));
  return done((lines.length >= sep.length ? lines : sep).map(stripEnd));
}
// ChatGPT hängt gern Erklärungen an: „was (simple past – last night)“, „den Hund (Akkusativ)“ → nur die Antwort
const GRAM_NOTE = /\s*[(\[][^)\]]*\b(?:simple|present|past|future|perfect|progressive|signal\w*|zeitform|zeit|akkusativ|dativ|nominativ|genitiv|plural|singular|präteritum|perfekt|präsens|futur|grundform|steigerung|komparativ|superlativ)\b[^)\]]*[)\]]\s*$/i;
const stripEnd = (s) => String(s).trim().replace(GRAM_NOTE, '').replace(/^["„“']|["“”']$/g, '').replace(/[.;,]$/, (m) => (/\d\.$|[IVX]\.$/.test(s.trim()) ? m : '')).trim();

/**
 * Gedruckter Satz („____ ist ja verrückt, ____ wir uns …“) gegen die Antwort („Das ist ja verrückt, dass wir uns …“):
 * Der Text zwischen den Lücken ist fest, was an den Lücken steht, ist die Füllung. Mehrere Lücken direkt
 * hintereinander („____ ____ Auto“) teilen sich das Stück Wort für Wort.
 */
function matchWholeTemplate(flat, question, blanks) {
  const n = blanks.length;
  if (!question || !n) return null;
  const MARK = '\u0001';
  // erst die Lücken ersetzen (sonst hält die Markdown-Bereinigung „____ ____“ für Fettschrift), dann säubern
  const tpl = normalizeText(String(question).replace(/[_…]{3,}|\.{4,}|[_.…]{2,}/g, MARK).replace(/\u0001\s*[(\[][^)\]]{1,30}[)\]]/g, MARK), { stripMd: true }).replace(/\s+/g, ' ').trim();
  if ((tpl.match(/\u0001/g) || []).length !== n) return null;
  const quote = (s) => s.replace(/[„“”‚‘’»«]/g, '"').replace(/[–—]/g, '-');
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Zwischentexte: Wörter, Satzzeichen und Leerraum werden locker verglichen
  const lit = (t) => {
    // Wörter ohne Buchstaben/Ziffern (☺, Pfeile, Aufzählungszeichen) stehen nicht in der Antwort
    const w = quote(t).split(/\s+/).map((x) => x.replace(/^[^\wÄÖÜäöüß]+|[^\wÄÖÜäöüß]+$/g, '')).filter(Boolean).map(esc);
    return w.length ? w.join('[\\s"\',;:()-]*') : '';
  };
  const chunks = tpl.split(MARK).map((c) => c.trim());
  // Text vor der ersten Lücke: nur der letzte Satzteil zählt (davor steht oft die Arbeitsanweisung)
  const first = chunks[0].split(/(?<=[.!?:])\s+/).pop();
  const head = /[.!?:]$/.test(chunks[0]) ? '' : first;
  const sep = '[\\s"\',;:()-]*';
  const build = (qt) => {
  let re = head ? `${lit(head)}${sep}` : '(?:^|[.!?:]\\s+)';
  const groups = [];
  for (let i = 0; i < n; i++) {
    // aufeinanderfolgende Lücken (nur Leerraum dazwischen) = eine Gruppe
    if (i > 0 && chunks[i] === '') groups[groups.length - 1].push(i);
    else {
      groups.push([i]);
      re += `(${qt})`;
    }
    const next = i + 1 < n ? chunks[i + 1] : chunks[n].split(/(?<=[.!?])\s+/)[0];
    const l = next ? lit(next) : '';
    if (l) re += sep + l + sep;
    else if (next) re += '[\\s"\',;:()-]+'; // nur Satzzeichen zwischen zwei Lücken („“, “)
  }
  if (!lit(chunks[n].split(/(?<=[.!?])\s+/)[0])) re += '\\s*(?:[.!?;,]|$)';
  let m;
  try { m = quote(flat).match(new RegExp(re, 'i')); } catch { return null; }
  return m ? { m, groups } : null;
  };
  // erst jede Lücke gefüllt; sonst dürfen Lücken leer bleiben („… Pierre ___ vont ___ en ville“ ↔ „… Pierre vont ensemble en ville“)
  let hit = build('\\S.*?'), relaxed = false;
  if (!hit) { hit = build('.*?'); relaxed = true; }
  if (!hit) return null;
  const { m, groups } = hit;
  const out = new Array(n).fill('');
  groups.forEach((g, gi) => {
    const piece = (m[gi + 1] || '').trim();
    if (g.length === 1) { out[g[0]] = piece; return; }
    // mehrere Lücken: ein Wort je Lücke; sonst nach Breite der Lücken verteilen
    const words = piece.split(/\s+/).filter(Boolean);
    if (words.length === g.length) g.forEach((b, k) => (out[b] = words[k]));
    else {
      const wid = g.map((b) => Math.max(1, blanks[b].x1 - blanks[b].x0));
      const tot = wid.reduce((a, b) => a + b, 0);
      let wi = 0;
      g.forEach((b, k) => {
        const take = k === g.length - 1 ? words.length - wi : Math.max(1, Math.round((words.length * wid[k]) / tot));
        out[b] = words.slice(wi, wi + take).join(' ');
        wi += take;
      });
    }
  });
  return relaxed ? (out.some((x) => x) ? out : null) : out.every((x) => x) ? out : null;
}

/**
 * Lückentext gegen die Antwort, ohne Leerzeichen und Satzzeichen verglichen (Foto-OCR liest „ist ja verrückt“
 * als „istjaverrückt:“). Für jede Lücke: Ende des Textes links davor, Anfang des Textes rechts dahinter.
 */
function matchSqueezed(flat, blanks) {
  const keep = (c) => /[a-z0-9äöüß]/.test(c);
  const S = [], idx = [];
  const low = String(flat).toLowerCase();
  for (let i = 0; i < low.length; i++) if (keep(low[i])) (S.push(low[i]), idx.push(i));
  const str = S.join('');
  if (str.length < 8) return null;
  const sq = (t) => [...String(t || '').toLowerCase()].filter(keep).join('');
  // nur die Aufgabennummer links („2.“) ist kein Text
  const leftOf = (b) => (/^\s*\(?\d{1,2}[.)]?\s*$/.test(String(b.left || '')) ? '' : sq(b.left));
  const find = (ctx, from, fromEnd) => {
    // längstes passendes Stück (Lesefehler am Rand: kürzer versuchen)
    for (let k = Math.min(12, ctx.length); k >= Math.min(6, ctx.length); k--) {
      const piece = fromEnd ? ctx.slice(-k) : ctx.slice(0, k);
      const at = str.indexOf(piece, from);
      if (at >= 0) return { at, end: at + piece.length };
    }
    return null;
  };
  const words = (a, b) => String(flat).slice(a, b).replace(/^[\s,;:.!?"„“”'()-]+|[\s,;:.!?"„“”'()-]+$/g, '');
  const out = [];
  let cur = 0, prevR = 0;
  for (const b of blanks) {
    const L = leftOf(b), R = sq(b.right);
    let start;
    if (L) {
      const m = find(L, Math.max(0, cur - 2), true);
      if (!m) { out.push(''); continue; }
      start = m.end;
    } else start = out.length ? prevR : 0;
    let end;
    if (R) {
      const m = find(R, start + 1, false);
      if (!m) { out.push(''); continue; }
      end = m.at;
      prevR = m.end;
    } else {
      const stop = String(flat).slice(idx[start] ?? flat.length).search(/[.!?;]/);
      end = stop < 0 ? str.length : idx.findIndex((v) => v >= (idx[start] ?? 0) + stop);
      if (end < 0) end = str.length;
      prevR = end;
    }
    if (end <= start) { out.push(''); continue; }
    let fill = words(idx[start], end < idx.length ? idx[end] : flat.length);
    // ohne Text links: nur das letzte Wort vor dem rechten Text (davor steht der Rest des Satzes)
    if (!L && out.length) fill = fill.split(/\s+/).slice(-1)[0] || '';
    if (!fill || fill.length > 40) { out.push(''); continue; }
    out.push(fill);
    cur = end;
  }
  return out;
}

function matchTemplate(flat, left, right, minLen = 1, from = 0) {
  right = String(right || '').replace(/^\s*[(\[][^)\]]{1,30}[)\]]\s*/, ''); // Hinweis „(go)“ hinter der Lücke steht nicht in der Antwort
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tail = (s, k) => words2(s).slice(-k);
  const head = (s, k) => words2(s).slice(0, k);
  // Aufzählungszahl am Zeilenanfang („1. Mercredi …“) steht nicht in der Antwort
  const L = tail(String(left || '').replace(/^\s*(?:\d{1,2}[.)]|\(?[a-z]\))\s+/i, ''), 3), R = head(right, 2);
  if (!L.length && !R.length) return null;
  const sepRe = '[\\s,;:="„“\'()-]*';
  const pre = L.length ? L.map(esc).join(sepRe) + sepRe : '(?:^|[.!?]\\s+)';
  const post = R.length ? sepRe + R.map(esc).join(sepRe) : '\\s*(?:[.!?;,]|$)';
  const re = new RegExp(`${pre}(.{${minLen},60}?)${post}`, 'id');
  const m = from ? flat.slice(from).match(re) : flat.match(re);
  matchTemplate.end = m ? from + m.indices[1][1] : 0;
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
  // nur Buchstaben als Antwort: „b“, „a, c“
  if (/^\s*\(?[a-h]\)?[.)]?(\s*(,|und|&)\s*\(?[a-h]\)?[.)]?)*\s*$/i.test(text)) letters.push(...text.toLowerCase().match(/[a-h]/g));
  return checks.filter((c, i) => {
    const l = norm(c.label);
    const lm = c.label.match(/^\(?([a-h])\)/);
    if (lm && letters.includes(lm[1])) return true;
    if (l.trim().length < 2) return false;
    if (t.includes(l)) return true;
    const lw = l.trim().split(' ').filter((w) => w.length > 2 && !/^(und|oder|der|die|das|ein|eine)$/.test(w));
    // Zahlen der Beschriftung müssen alle in der Antwort stehen („3 h 40 min“ ≠ „3 h 30 min“)
    if (/\d/.test(l)) return false; // Beschriftungen mit Zahlen: nur die ganze Beschriftung zählt (sonst „30 min“ ↔ „17:30 Uhr … 45 min“)
    return lw.length > 0 && lw.every((w) => t.includes(` ${w} `));
  });
}

export function cross(c, o, i) {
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

/** Von Hand gezogener Verbindungsstrich (mm) */
function penLine(ax, ay, bx, by, seed) {
  const wob = wobble(mulberry32(seed), 0.25), out = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16, d = wob(t, 0);
    out.push(ax + (bx - ax) * t + d[0], ay + (by - ay) * t + d[1], 0.5);
  }
  return out;
}

/** „Einheit Volt (V)“ in der Zeile „Einheit (Wort und Abkürzung)“: das Wort steht schon links gedruckt */
function cutLabels(fills, rows) {
  const all = rows.flatMap((r) => r.cells);
  const cut = fills.map((f) => {
    const m = String(f.value).match(/^(\p{L}{5,})\s+(\S.*)$/u);
    if (!m) return null;
    const row = rows.find((r) => r.cells.includes(f.cell));
    const head = (row ? row.cells : all).concat(all.filter((c) => c.y0 < f.cell.y1 - 2 && c.y1 > f.cell.y0 + 2)).filter((c) => !c.empty && c !== f.cell && c.x0 < f.cell.x0).map((c) => c.text).join(' ');
    return !/\s\/\s/.test(head) && head.split(/[^\p{L}]+/u).some((w) => w.length >= m[1].length && w.toLowerCase().startsWith(m[1].toLowerCase())) ? m[2] : null;
  });
  return cut.filter(Boolean).length >= Math.max(2, 0.6 * fills.length) ? fills.map((f, i) => (cut[i] ? { ...f, value: cut[i] } : f)) : fills;
}

// Tabelle: leere Zellen aus einer Markdown-Tabelle (oder „Zeile: a, b“) füllen
function layoutCells(region, text, o0, cap0) {
  const fills = cutLabels(region.fills || fillTable(o0.raw || text, region.cells), region.cells);
  if (!fills.length) {
    // Antwort ist keine Tabelle: in die größte leere Zelle schreiben
    const empty = region.cells.flatMap((r) => r.cells).filter((c) => c.empty).sort((a, b) => b.w * b.h - a.w * a.h);
    if (empty.length) return layoutFree({ id: region.id, kind: 'cell', rects: [{ x0: empty[0].x0 + 5, x1: empty[0].x1 - 4, y0: empty[0].y0 + 2, y1: empty[0].y1 - 1.5 }] }, text, o0, cap0);
  }
  const strokes = [];
  const rows = [];
  const pieces = [];
  const missing = new Set();
  let cap = cap0, overflow = !fills.length;
  fills.forEach(({ cell, value }, i) => {
    // Tabelle aus Schreiblinien: auf die Linie schreiben
    if (cell.seg) {
      const r = layoutCloze({ id: `${region.id}#${i}`, blanks: [{ x0: cell.x0, x1: cell.x1, y: cell.y, left: '', right: '', room: Math.min(30, cell.h) }], question: '' }, value, { ...o0, raw: value, pre: null }, cap0);
      strokes.push(...r.strokes);
      pieces.push({ text: value, strokes: r.strokes });
      rows.push(...r.rows);
      r.missing.forEach((ch) => missing.add(ch));
      cap = Math.min(cap, r.cap);
      overflow = overflow || r.overflow;
      return;
    }
    const r = layoutFree({ id: `${region.id}#${i}`, kind: 'cell', rects: [{ x0: cell.x0 + 4, x1: cell.x1 - 3, y0: cell.y0 + 2, y1: cell.y1 - 1.5 }] }, value, o0, cap0);
    // in hohen Zellen mittig statt oben: wie von Hand in ein Tabellenfeld geschrieben
    const bb = bbox(r.strokes);
    if (bb) {
      const dy = (mm(cell.y0 + cell.y1) - (bb.y0 + bb.y1)) / 2;
      if (dy > 0.6) r.strokes = r.strokes.map((s) => Object.assign(s.map((v, k) => (k % 3 === 1 ? v + dy : v)), s.ghost && { ghost: true }));
    }
    strokes.push(...r.strokes);
    pieces.push({ text: value, strokes: r.strokes });
    rows.push(...r.rows);
    r.missing.forEach((ch) => missing.add(ch));
    cap = Math.min(cap, r.cap);
    overflow = overflow || r.overflow;
  });
  return { strokes, cap, rows, lines: rows.length, overflow, missing, pieces };
}

/** Tabelle als Raster: Spalten nach x geordnet, Kopfzeile (alle Zellen beschriftet) und Zeilenbeschriftung (1. Zelle) */
function tableModel(table) {
  const cells = table.flatMap((r) => r.cells);
  const xs = [];
  for (const c of [...cells].sort((a, b) => a.x0 - b.x0)) {
    const col = xs.find((q) => Math.abs(q.x0 - c.x0) < 5);
    if (col) col.n++;
    else xs.push({ x0: c.x0, n: 1 });
  }
  xs.sort((a, b) => a.x0 - b.x0);
  const colOf = (c) => xs.findIndex((q) => Math.abs(q.x0 - c.x0) < 5);
  const grid = table.map((r) => r.cells.map((c) => ({ c, col: colOf(c) })));
  const hasEmpty = (r) => r.cells.some((c) => c.empty);
  // Kopfzeile: oben, alle Zellen beschriftet, darunter mindestens eine Zeile mit leeren Zellen
  const head = table.length > 1 && table[0].cells.length > 1 && table[0].cells.every((c) => !c.empty) && table.slice(1).some(hasEmpty) ? table[0] : null;
  return { grid, head, nCols: xs.length };
}

const normT = (s) => normalizeText(s || '', { stripMd: true }).toLowerCase().replace(/[^a-zäöüß0-9]+/g, '');
// „Einheit Volt (V)“ ~ „Einheit (Wort und Abkürzung)“, „Großschreibung“ ~ „Großschreibung:“
function looseEq(a, b) {
  const na = normT(a), nb = normT(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (Math.min(na.length, nb.length) >= 5 && (na.includes(nb) || nb.includes(na))) return true;
  const wa = normalizeText(a, { stripMd: true }).toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length >= 4);
  const wb = new Set(normalizeText(b, { stripMd: true }).toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length >= 4));
  return wa.length > 0 && wb.size > 0 && wa.filter((w) => wb.has(w)).length >= Math.min(wa.length, wb.size) * 0.99 && wa.filter((w) => wb.has(w)).length >= 1;
}

// Antwort ohne Tabellenstrich: „Kopf: a, b, c“-Zeilen und lose Listen
function plainAnswer(raw) {
  const entries = [];
  const loose = [];
  for (const l0 of String(raw).split('\n')) {
    const l = normalizeText(l0.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s*/, ''), { stripMd: true }).trim();
    if (!l) continue;
    const m = l.match(/^([^:=→]{2,60}?)\s*(?::|=|→|->)\s*(.+)$/);
    const split = (t) => (/[,;]/.test(t) ? t.split(/\s*[,;]\s*/) : [t]).map((x) => x.trim()).filter(Boolean);
    if (m) entries.push({ label: m[1].trim(), values: split(m[2]) });
    else loose.push(...split(l));
  }
  return { entries, loose };
}

const wordsOf = (s) => normalizeText(s || '', { stripMd: true }).toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length >= 4);
function labelScore(value, label) {
  let best = 0;
  for (const a of wordsOf(value).slice(0, 3)) {
    for (const b of wordsOf(label)) {
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i++;
      best = Math.max(best, i);
    }
  }
  return best;
}

/** Spalten- oder Zeilenbeschriftung der Tabelle ↔ „Kopf: a, b, c“ in der Antwort */
function fillByHeaders(model, entries) {
  const out = [];
  const used = new Set();
  const take = (cell, value) => {
    if (cell.empty && value && !used.has(cell)) (used.add(cell), out.push({ cell, value }));
  };
  const nBody = model.grid.length;
  for (const e of entries) {
    if (!e.values.length) continue;
    // Spaltenkopf?
    let done = false;
    if (model.head) {
      const hc = model.head.cells.find((c) => looseEq(c.text, e.label));
      if (hc) {
        const col = model.grid[0].find((g) => g.c === hc).col;
        const cells = model.grid.slice(1).map((r) => ({ ...r.find((g) => g.col === col), label: (r.find((g) => !g.c.empty && g.col === 0) || { c: { text: '' } }).c.text })).filter((g) => g.c && g.c.empty);
        // Zeilenbeschriftung der Tabelle ↔ Anfang der Antwort („Einheit Volt (V)“ → Zeile „Einheit …“)
        const pairs = [];
        e.values.forEach((v, vi) => cells.forEach((g, ci) => { const sc = labelScore(v, g.label); if (sc >= 5) pairs.push({ vi, ci, sc }); }));
        pairs.sort((a, b) => b.sc - a.sc);
        const vu = new Set(), cu = new Set(), pick = new Map();
        for (const p of pairs) if (!vu.has(p.vi) && !cu.has(p.ci)) (vu.add(p.vi), cu.add(p.ci), pick.set(p.vi, p.ci));
        if (pick.size === e.values.length) pick.forEach((ci, vi) => take(cells[ci].c, e.values[vi]));
        else cells.forEach((g, i) => take(g.c, e.values[i]));
        done = cells.length > 0;
      }
    }
    if (done) continue;
    // Zeilenbeschriftung?
    for (let ri = model.head ? 1 : 0; ri < model.grid.length && !done; ri++) {
      const row = model.grid[ri];
      for (let i = 0; i < row.length && !done; i++) {
        if (row[i].c.empty || !looseEq(row[i].c.text, e.label)) continue;
        const cells = [];
        for (let j = i + 1; j < row.length && row[j].c.empty; j++) cells.push(row[j]);
        if (cells.length && !cells.every((g) => used.has(g.c))) {
          cells.forEach((g, k) => take(g.c, e.values[k]));
          done = true;
        }
      }
    }
  }
  return out;
}

/** Lose Liste („loved, stopped, …“) der Reihe nach in die leeren Zellen (zeilenweise) */
function fillSequential(model, items) {
  const empties = model.grid.flatMap((r) => r.filter((g) => g.c.empty)).map((g) => g.c);
  if (items.length < 2 || items.length > empties.length) return [];
  return items.map((value, i) => ({ cell: empties[i], value }));
}

// Rechenzeichen und Zahlen einer Gleichung als Folge von Zeichen: „27 – 9 = 18“ → ['27','-','9','=','18']
const EQ_OP = /[+\-−–×·*:/÷=]/;
function eqTokens(str) {
  const t = String(str || '').replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/[÷/]/g, ':').replace(/\s+/g, ' ').trim();
  if (!t || !/^[\d.,+\-*:=\s]+$/.test(t)) return null;
  const tok = [];
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)|([+\-*:=])/g)) tok.push(m[1] ? m[1].replace(',', '.') : m[2]);
  return tok.length >= 3 ? tok : null;
}
/**
 * Rechentabelle (Zahlenrätsel „27 − ▢ = 18“, jede Zeile eine Gleichung mit leerer Zelle) und Antwort als Liste von Gleichungen:
 * Jede Zeile bekommt die Gleichung, die an den gedruckten Stellen übereinstimmt; in die leere Zelle kommt die fehlende Zahl.
 */
/** Foto einer Rechentabelle: Rechenzeichen und einzelne Zahlen sind nicht gelesen. Jede Zeile bekommt die Gleichung, deren Zahlen an den lesbaren Stellen stimmen. */
function photoEquations(answers, sheetRows) {
  const rows = sheetRows.filter((r) => r.cells.length >= 3 && r.cells.filter((c) => c.empty).length === 1);
  if (rows.length < 3 || rows.length < 0.8 * sheetRows.length) return null;
  const digits = (c) => { const t = String(c.ptext || '').trim(); return /^\d+(?:[.,]\d+)?$/.test(t) ? t.replace(',', '.') : null; };
  const used = new Set(), out = [];
  const cand = rows.map((row, ri) => ({ row, ri, fit: answers.map((a, i) => ({ i, n: a.length === row.cells.length ? row.cells.reduce((m, c, k) => { const d = c.empty ? null : digits(c); return m < 0 || d == null || (d === '1' && !/^\d/.test(a[k])) ? m : d === a[k] ? m + 1 : -1; }, 0) : -1 })).filter((q) => q.n >= 1) }));
  for (const q of [...cand].sort((a, b) => a.fit.length - b.fit.length)) {
    const f = q.fit.filter((o) => !used.has(o.i)).sort((a, b) => b.n - a.n || Math.abs(a.i - q.ri) - Math.abs(b.i - q.ri))[0];
    if (!f) continue;
    used.add(f.i);
    q.row.cells.forEach((c, k) => { if (c.empty) out.push({ cell: c, value: answers[f.i][k] }); });
  }
  return out.length >= 3 && out.length >= 0.6 * Math.min(rows.length, answers.length) ? out : null;
}
function fillEquations(raw, sheetRows, photo = false) {
  const answers = String(raw).split('\n').map((l) => eqTokens(normalizeText(l.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)])\s+/, ''), { stripMd: true }))).filter((t) => t && t.includes('='));
  if (answers.length < 2) return null;
  const rowsOf = sheetRows.map((sr) => {
    return { sr, ok: sr.cells.every((c) => c.empty || /^[\s\d.,+\-−–×·*:/÷=]+$/.test(c.ptext ?? c.text ?? '')) && sr.cells.length >= 3 && sr.cells.some((c) => !c.empty) };
  });
  if (photo) return photoEquations(answers, sheetRows);
  if (rowsOf.filter((r) => r.ok).length < Math.max(2, 0.8 * sheetRows.length)) return null;
  const used = new Set();
  const out = [];
  const norm1 = (t) => String(t || '').replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/[÷/]/g, ':').replace(/\s+/g, '').replace(',', '.');
  for (const { sr, ok } of rowsOf) {
    if (!ok) continue;
    const cells = sr.cells.map((c) => ({ c, t: c.empty ? null : norm1(c.ptext ?? c.text) }));
    const at = answers.findIndex((a, i) => !used.has(i) && a.length === cells.length && cells.every((q, k) => q.t == null || q.t === a[k]));
    if (at < 0) continue;
    used.add(at);
    cells.forEach((q, k) => { if (q.t == null) out.push({ cell: q.c, value: answers[at][k] }); });
  }
  return out.length >= 0.5 * sheetRows.length ? out : null;
}


/**
 * Tabelle mit Einheiten in den Zellen („23 mm | ▢ mm“): jede Antwortzeile („Seite 23 mm → Umfang 92 mm“) gehört zu der Tabellenzeile,
 * deren ausgefüllte Zahlen darin vorkommen; die übrigen Zahlen der Zeile kommen der Reihe nach in die leeren Zellen mit Einheit.
 * Zwei Tabellen nebeneinander (große Lücke zwischen den Zellen) zählen als getrennte Zeilen.
 */
function fillUnitRows(raw, table) {
  const num = (t) => [...String(t || '').matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0]);
  const key = (n) => n.replace(',', '.').replace(/\.0+$/, '');
  const rows = [];
  for (const r of table) {
    const cells = [...r.cells].sort((a, b) => (a.ox0 ?? a.x0) - (b.ox0 ?? b.x0));
    let grp = [];
    const flush = () => { if (grp.length) rows.push(grp); grp = []; };
    for (const c of cells) {
      if (grp.length && (c.ox0 ?? c.x0) - (grp[grp.length - 1].ox1 ?? grp[grp.length - 1].x1) > 12) flush();
      grp.push(c);
    }
    flush();
  }
  const cand = rows.filter((g) => g.some((c) => c.empty && c.unit) && g.some((c) => !c.empty && num(c.ptext ?? c.text).length));
  if (cand.length < 2) return null;
  const lines = String(raw).split('\n').map((l) => normalizeText(l.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)]|[a-z]\))\s+/i, ''), { stripMd: true })).filter((l) => num(l).length >= 2);
  if (lines.length < 2) return null;
  const out = [], used = new Set();
  for (const g of cand) {
    const given = g.filter((c) => !c.empty).flatMap((c) => num(c.ptext ?? c.text)).map(key);
    const empties = g.filter((c) => c.empty && c.unit);
    const at = lines.findIndex((l, i) => {
      if (used.has(i)) return false;
      const ns = num(l).map(key);
      const rest = [...ns];
      for (const x of given) { const k = rest.indexOf(x); if (k < 0) return false; rest.splice(k, 1); }
      return rest.length === empties.length;
    });
    if (at < 0) continue;
    used.add(at);
    const rest = num(lines[at]).map((x) => x);
    for (const x of given) { const k = rest.findIndex((y) => key(y) === x); rest.splice(k, 1); }
    empties.forEach((c, i) => out.push({ cell: c, value: rest[i] }));
  }
  return out.length >= 2 ? out : null;
}

export function fillTable(raw, table, { sequential = true } = {}) {
  const norm = normT;
  let rows = String(raw).split('\n').filter((l) => /\|/.test(l)).map((l) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => normalizeText(c, { stripMd: true }).trim()));
  rows = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c) || !c));
  const isMd = rows.length > 0;
  const model = tableModel(table);
  if (!isMd) {
    const eq = fillEquations(raw, table.filter((r) => r.cells.some((c) => c.empty)), photoPage);
    if (eq) return eq;
    const fu = fillUnitRows(raw, table);
    if (fu) return fu;
    const pa = plainAnswer(raw);
    const byHead = fillByHeaders(model, pa.entries);
    if (byHead.length) return byHead;
  }
  if (!rows.length) {
    // „Forelle: Fisch, Kiemen“, „der Hund – the dog“, „Hund = dog“, „Hund → dog“
    rows = String(raw).split('\n').map((l) => normalizeText(l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, ''), { stripMd: true }))
      .map((l) => l.match(/^(.+?)\s*(?::|\s[-–—]\s|=|→|->)\s*(.+)$/))
      .filter(Boolean)
      .map((m) => [m[1].trim(), ...(/[,;]/.test(m[2]) && !/\s[-–—]\s/.test(m[0]) ? m[2].split(/[,;]/) : [m[2]]).map((s) => s.trim())]);
  }
  const out = [];
  const used = new Set();
  const sheetRows = table.filter((r) => r.cells.some((c) => c.empty));
  // keine Tabelle in der Antwort und keine beschrifteten Zeilen auf dem Blatt → Liste der Reihe nach einsetzen
  if (!isMd && !sheetRows.some((r) => r.cells.some((c) => !c.empty))) return !sequential ? [] : fillSequential(model, plainAnswer(raw).loose.concat(plainAnswer(raw).entries.flatMap((e) => [e.label, ...e.values])));
  // Tabelle mit mehreren Blöcken je Zeile („love | ____ | stop | ____“, zwei Tabellen nebeneinander „Zahl | Bruch | gekürzt“):
  // jeder Block = beschriftete Zelle + die leeren Zellen dahinter; die Antwortzeile mit gleichem Schlüssel liefert die Werte
  const segsOf = (sr) => {
    const segs = [];
    let cur = null;
    for (const c of sr.cells) {
      if (!c.empty) {
        if (cur && cur.empties.length) cur = null;
        if (!cur) segs.push((cur = { key: norm(c.text), empties: [] }));
      } else {
        if (!cur) segs.push((cur = { key: '', empties: [], noKey: true }));
        cur.empties.push(c);
      }
    }
    return segs.filter((q) => q.empties.length);
  };
  const wide = sheetRows.filter((sr) => segsOf(sr).length >= 2 && segsOf(sr).every((q) => !q.noKey));
  if (rows.length && rows.every((r) => r.length >= 2) && wide.length >= 2 && wide.length === sheetRows.length) {
    const near = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && Math.abs(a.length - b.length) <= 1 && (a.includes(b) || b.includes(a)));
    const res = [], blind = [];
    const all = wide.flatMap((sr) => segsOf(sr));
    const put = (q, ai) => {
      used.add(ai);
      const vals = rows[ai].slice(1);
      q.empties.forEach((c, k) => { if (vals[k] != null && String(vals[k]).trim()) res.push({ cell: c, value: vals[k] }); });
      return true;
    };
    let hit = 0;
    for (const q of all) {
      if (!q.key) { blind.push(q); continue; }
      const ai = rows.findIndex((r, i) => !used.has(i) && near(norm(r[0]), q.key));
      if (ai >= 0 && put(q, ai)) hit++;
    }
    // Schlüsselwort von der Foto-OCR nicht gelesen: übrige Antworten der Reihe nach (Lesereihenfolge)
    for (const q of blind) {
      const ai = rows.findIndex((r, i) => !used.has(i));
      if (ai >= 0 && put(q, ai)) hit++;
    }
    if (hit >= 0.5 * all.length && blind.length <= 0.5 * all.length) return res;
    used.clear();
  }
  sheetRows.forEach((sr, k) => {
    // Aufzählungszeichen („a)“, „1.“) vor der Beschriftung zählen nicht: Blatt „a) we / study“ ↔ Antwort „we / study“
    const nk = (s) => norm(String(s || '').replace(/^\s*\(?[a-z0-9]{1,2}[.)]\s+/i, ''));
    const key = nk((sr.cells.find((c) => !c.empty) || {}).text);
    let ai = key ? rows.findIndex((r, i) => !used.has(i) && r.some((c) => nk(c) === key)) : -1;
    if (ai < 0) ai = rows.findIndex((r, i) => !used.has(i) && !table.some((t) => t.cells.every((c) => !c.empty) && t.cells.some((c) => norm(c.text) === norm(r[0]))) && i >= 0);
    if (ai < 0) return;
    used.add(ai);
    const ar = rows[ai];
    const full = ar.length === sr.cells.length;
    let q = 0;
    let rest = ar.filter((c) => nk(c) !== key);
    // Zeilenbeschriftung nicht in der Zelle-Gruppe (Aufgabenmarke „a)“ liegt in der Beschriftungszelle): Antwortzeile hat eine Spalte mehr als leere Zellen → erste Spalte ist die Beschriftung
    if (!key) {
      const trimmed = ar.slice();
      while (trimmed.length && !String(trimmed[trimmed.length - 1]).trim()) trimmed.pop();
      if (trimmed.length === sr.cells.filter((c) => c.empty).length + 1) rest = trimmed.slice(1);
    }
    sr.cells.forEach((c, ci) => {
      if (!c.empty) return;
      const v = full ? ar[ci] : rest[q++];
      if (v && v.trim()) out.push({ cell: c, value: v });
    });
  });
  if (!out.length && !isMd && sequential) return fillSequential(model, plainAnswer(raw).loose.concat(plainAnswer(raw).entries.flatMap((e) => [e.label, ...e.values])));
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
  carryOver(sheet.pages, anchors, regions);
  // ohne erkennbare Aufgabennummern: Antwortfelder der Reihe nach (Lückentext, Linienblöcke, Kästen)
  const blocks = anchors.length ? [] : fieldBlocks(sheet.pages);
  return { anchors, regions, blocks, fsPt: printedSize(sheet.pages) };
}

const lineSlots = (segs, x, right) => segs.map((s) => ({ x0: s.x0 ?? x, x1: s.x1 ?? right, y: s.y }));
const pitchOf = (ys) => (ys.length > 1 ? median(ys.slice(1).map((y, i) => y - ys[i])) : null);
const HEADER_LABEL = /^\s*(name|vorname|nachname|datum|klasse|kurs|fach|schule|lehrer(in)?|note|punkte|unterschrift)\b/i;

/**
 * Letzte Aufgabe einer Seite ohne Platz, aber oben auf der nächsten Seite stehen Schreiblinien vor der
 * ersten Aufgabe? Dann gehört die Antwort dorthin.
 */
function carryOver(pages, anchors, regions) {
  for (let p = 0; p + 1 < pages.length; p++) {
    const mine = anchors.filter((a) => a.page === p);
    if (!mine.length) continue;
    const lastA = mine.reduce((a, b) => (pages[p].lines[b.line].y0 > pages[p].lines[a.line].y0 ? b : a));
    const ri = regions[p].findIndex((r) => r.id === lastA.id);
    const r = regions[p][ri];
    // (nur wenn die Aufgabe auf ihrer Seite kein eigenes Antwortfeld hat – Linien ohne Aufgabe oben auf der
    // nächsten Seite gehören dann zu ihr)
    if (!r || r.kind !== 'free') continue;
    const next = pages[p + 1];
    const firstY = Math.min(next.hPt, ...anchors.filter((a) => a.page === p + 1).map((a) => next.lines[a.line].y0));
    const F = pageFields(next);
    const segs = F.segs.filter((s) => s.kind === 'line' && s.y < firstY - 4 && s.y > 15);
    if (!segs.length) continue;
    const slots = lineSlots(segs, r.x, r.right);
    const ys = slots.map((s) => s.y), pitch = pitchOf(ys);
    regions[p].splice(ri, 1);
    regions[p + 1].push(region({ ...r, kind: 'lines', slots, pitch: pitch && pitch >= 10 && pitch <= 60 ? pitch : null, room: 30, baselines: ys, zone: { y0: 0, y1: firstY - 2 }, carried: true }, slots.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y - 20, y1: s.y + 3 }))));
  }
}

/**
 * Lücke am Zeilenende, darunter noch eine freie Schreiblinie („Wir (verpassen) den Zug … ........“ + volle Punktlinie):
 * passt die Antwort nicht in die Lücke, läuft sie auf dieser Linie weiter (b.cont).
 */
function attachCont(page, F, bl) {
  // freie Linie = Zeile nur aus Punkten/Unterstrichen (Punktlinie) oder eine gescannte Linie ohne Text
  const lines = [
    ...page.lines.filter((l) => !hasLetters(l.text) && /[._…]{8,}/.test(l.text)).map((l) => ({ x0: l.x0, x1: l.x1, y: l.y1 - 0.24 * l.h })),
    ...F.segs.filter((s) => s.kind === 'line').map((s) => ({ x0: s.x0, x1: s.x1, y: s.y })),
  ];
  const used = new Set();
  for (const b of bl) {
    const w = b.x1 - b.x0;
    const c = lines.filter((s) => !used.has(s) && s.y > b.y + 12 && s.y < b.y + 36 && s.x1 >= b.x1 - 6 && s.x0 <= b.x0 + 4 && s.x1 - s.x0 >= w * 1.15)
      .filter((s) => !bl.some((o) => o !== b && Math.abs(o.y - s.y) < 3 && o.x0 < s.x1 && o.x1 > s.x0))
      .filter((s) => !page.lines.some((l) => hasLetters(l.text) && l.y0 > b.y + 2 && l.y1 < s.y - 5 && l.x1 > s.x0 && l.x0 < s.x1))
      .sort((u, v) => u.y - v.y)[0];
    if (c) (used.add(c), (b.cont = { x0: c.x0, x1: c.x1, y: c.y }));
  }
  return bl;
}

/** Antwortfelder ohne Aufgabennummern, in Lesereihenfolge: [{ page, region }] (ids 1, 2, 3 …) */
function fieldBlocks(pages) {
  const out = [];
  pages.forEach((page, pi) => {
    const F = pageFields(page);
    const rs = [];
    const zone = { y0: 0, y1: page.hPt };
    const blanks = F.segs.filter((s) => s.kind === 'blank' && !HEADER_LABEL.test(String(s.left || '').replace(/^.*\s(?=\S+\s*:?$)/, ''))).sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x0 - b.x0 : a.y - b.y));
    // Lücken zu Abschnitten: zwischen zwei Lückenzeilen steht eine Überschrift/Anweisung ohne Lücke → neuer Abschnitt
    const hasBlankOn = (l) => blanks.some((b) => b.line === l || Math.abs((l.y0 + l.y1) / 2 - (b.y - 0.3 * l.h)) < 0.7 * l.h);
    const groupsB = [];
    for (const b of blanks) {
      const cur = groupsB[groupsB.length - 1];
      const lastY = cur ? cur[cur.length - 1].y : null;
      const prevRight = cur ? String(cur[cur.length - 1].right || '').trim() : '';
      // Satz läuft in der Zeile darunter weiter („… hat | einen buschigen Schwanz.“): kein neuer Abschnitt
      const continues = (l) => /^[a-zäöüß]/.test(l.text.trim()) && !/[.!?:]\s*$/.test(prevRight) && l.y0 - lastY < 2.5 * l.h;
      const sep = cur && b.y - lastY > 3 && page.lines.some((l) => l.y0 > lastY + 2 && l.y1 < b.y - 8 && hasLetters(l.text) && !hasBlankOn(l) && l.x0 < (page.wPt || 595) * 0.6 && !continues(l));
      if (cur && !sep) cur.push(b);
      else groupsB.push([b]);
    }
    for (const g of groupsB) {
      const bl = g.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y, left: s.left != null && s.left !== '' ? s.left : textBefore(s.line, s.x0), right: s.right != null && s.right !== '' ? s.right : textAfter(s.line, s.x1), room: roomAbove(page, s.x0, s.x1, s.y, 30), line: s.line.text }));
      attachCont(page, F, bl);
      const zoneG = { y0: Math.max(0, bl[0].y - 30), y1: Math.max(...bl.map((b) => (b.cont ? b.cont.y : b.y))) + 4 };
      rs.push(region({ id: '', kind: 'cloze', blanks: bl, table: blankGridTable(page, bl), anchor: null, x: Math.min(...bl.map((b) => b.x0)), right: F.right, qBottom: bl[0].y - 14, question: '', zone: zoneG }, bl.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y - 14, y1: b.y + 3 }))));
    }
    // Tabellen mit beschrifteten Zeilen/Spalten und leeren Zellen
    {
      const tc = F.cells.filter((c) => c.table && !c.check).sort((a, b) => a.y0 - b.y0);
      const tg = [];
      for (const c of tc) {
        const cur = tg[tg.length - 1];
        if (cur && c.y0 <= cur.bottom + 14) (cur.cells.push(c), (cur.bottom = Math.max(cur.bottom, c.y1)));
        else tg.push({ cells: [c], bottom: c.y1 });
      }
      for (const g of tg) {
        if (!g.cells.some((c) => c.empty) || !g.cells.some((c) => !c.empty) || gridOf(g.cells)) continue;
        const empties = g.cells.filter((c) => c.empty);
        rs.push(region({ id: '', kind: 'cells', cells: tableOf(g.cells), anchor: null, x: Math.min(...g.cells.map((c) => c.x0)), right: Math.max(...g.cells.map((c) => c.x1)), qBottom: g.cells[0].y0, question: '', zone }, empties));
      }
    }
    // Schreiblinien zu Blöcken: zwischen zwei Blöcken steht Text (eine Frage) oder ein großer Abstand
    const ls = F.segs.filter((s) => s.kind === 'line' && !(s.label && HEADER_LABEL.test(s.label))).sort((a, b) => a.y - b.y);
    let cur = null;
    const groups = [];
    for (const s of ls) {
      const textBetween = cur && page.lines.some((l) => l.y0 > cur.last.y + 2 && l.y1 < s.y - 2 && hasLetters(l.text));
      if (cur && !textBetween && s.y - cur.last.y < 45) {
        cur.segs.push(s);
        cur.last = s;
      } else groups.push((cur = { segs: [s], last: s }));
    }
    for (const g of groups) {
      if (g.segs.length === 1 && g.segs[0].x1 - g.segs[0].x0 < 80) continue; // kurze Einzellinie: Beschriftung an einer Abbildung
      // Schreibkästchen mit mehreren engen Linien (Grundschul-Lineatur): eine Antwortzeile auf der zweitletzten Linie
      const narrow = g.segs.length >= 3 && g.segs.length <= 5 && (pitchOf(g.segs.map((q) => q.y)) || 99) <= 16 && Math.max(...g.segs.map((q) => q.x1 - q.x0)) < 0.55 * (page.wPt || 595);
      if (narrow) g.segs = [g.segs[g.segs.length - 2]];
      const slots = lineSlots(g.segs, F.right * 0.1, F.right);
      const ys = slots.map((s) => s.y), pitch = pitchOf(ys);
      rs.push(region({ id: '', kind: 'lines', slots, pitch: pitch && pitch >= 10 && pitch <= 60 ? pitch : null, room: roomAbove(page, slots[0].x0, slots[0].x1, slots[0].y, 40), baselines: ys, anchor: null, x: slots[0].x0, right: slots[0].x1, qBottom: ys[0] - 20, question: '', zone }, slots.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y - 20, y1: s.y + 3 }))));
    }
    for (const c of F.cells) {
      if (c.check || !c.empty || c.table || c.w < 40 || c.h < 14) continue;
      rs.push(region({ id: '', kind: 'box', rects: [{ x0: c.x0 + 7, x1: c.x1 - 7, y0: c.y0 + 4, y1: c.y1 - 3 }], anchor: null, x: c.x0, right: c.x1, qBottom: c.y0, question: '', zone }, [c]));
    }
    // Ankreuzkästchen mit Beschriftung: Gruppen (Frage mit 2–6 Antworten untereinander) – ohne Aufgabennummern der Reihe nach
    {
      // (Beschriftung fehlt manchmal, weil die Foto-Erkennung die Zeile verschluckt: Kästchen zwischen beschrifteten gehören trotzdem zur Gruppe)
      const ck = F.cells.filter((c) => c.check && c.empty && !c.glyph).map((c) => ({ ...c, label: labelRight(page.lines, c) })).sort((a, b) => a.y0 - b.y0);
      const cg = [];
      for (const c of ck) {
        const cur = cg[cg.length - 1];
        if (cur && c.y0 - cur[cur.length - 1].y1 < 22 && Math.abs(c.x0 - cur[0].x0) < 12) cur.push(c);
        else cg.push([c]);
      }
      for (const g of cg) {
        if (g.length < 2 || g.length > 8 || g.filter((c) => c.label).length < 2) continue;
        rs.push(region({ id: '', kind: 'checks', checks: g, anchor: null, x: Math.min(...g.map((c) => c.x0)), right: F.right, qBottom: g[0].y0 - 4, question: '', zone }, g));
      }
    }
    rs.sort((a, b) => a.y0 - b.y0);
    for (const r of rs) out.push({ page: pi, region: r });
  });
  // Weder Linien noch Lücken noch Kästen (z. B. Blätter mit Bleistift-Symbol und freier Fläche): die freie Fläche unter jedem Aufgabentext
  // (gibt es schon Felder, nur unter Fragen („…?“), unter denen noch kein Feld liegt)
  {
    const had = out.length > 0;
    pages.forEach((page, pi) => {
      const F = pageFields(page);
      for (const z of textZones(page)) {
        if (had && (!/\?/.test(z.text) || out.some((b) => b.page === pi && b.region.y1 > z.y0 - 2 && b.region.y0 < z.y1 + 2))) continue;
        let rects = [];
        for (const dx of [0, 30, 60]) {
          rects = freeRects(page, F, z.x + dx, z.right, z.y0, z.y1);
          if (!rects.length && page.scan) rects = freeRects(page, F, z.x + dx, z.right, z.y0, z.y1, true);
          if (rects.length) break;
        }
        if (!rects.length) continue;
        const r = rects.reduce((a, b) => (b.y1 - b.y0 > a.y1 - a.y0 ? b : a));
        if (had && r.y1 - r.y0 < 28) continue;
        out.push({ page: pi, region: region({ id: '', kind: 'free', rects: [r], anchor: null, x: r.x0, right: r.x1, qBottom: z.y0, question: z.text, zone: { y0: z.y0, y1: z.y1 }, baselines: null, spacing: null }, [r]) });
      }
    });
    if (had) out.sort((a, b) => a.page - b.page || a.region.y0 - b.region.y0);
  }
  out.forEach((b, i) => (b.region.id = String(i + 1)));
  return out;
}

/** Aufgabentexte einer Seite (Zeilen mit kleinem Abstand zusammengefasst) und der Platz bis zum nächsten Text. */
function textZones(page) {
  const H = page.hPt, W = page.wPt || 595;
  const ls = page.lines.filter((l) => hasLetters(l.text) && l.y0 > H * 0.1 && l.y1 < H * 0.93).sort((a, b) => a.y0 - b.y0);
  const clusters = [];
  for (const l of ls) {
    const c = clusters[clusters.length - 1];
    if (c && l.y0 - c.y1 < 1.6 * (l.h || 11)) { c.y1 = Math.max(c.y1, l.y1); c.x0 = Math.min(c.x0, l.x0); c.x1 = Math.max(c.x1, l.x1); c.text += ' ' + l.text; }
    else clusters.push({ y0: l.y0, y1: l.y1, x0: l.x0, x1: l.x1, text: l.text });
  }
  const zones = [];
  const bottom = H * 0.93;
  clusters.forEach((c, i) => {
    const next = clusters[i + 1];
    const y1 = (next ? next.y0 : bottom) - 3;
    if (y1 - c.y1 < 40) return;
    // Erklärtext (Beispiele, „Merke dir“) ist keine Aufgabe
    if (!/[?:]|\b(berechne|rechne|löse|nenne|schreibe|ergänze|bestimme|beschreibe|erkläre|wie viel|wie viele|was|wer|wann|wo|warum|wieso)\b/i.test(c.text)) return;
    zones.push({ x: Math.max(18, c.x0), right: Math.min(W - 14, Math.max(c.x1, W * 0.8)), y0: c.y1 + 3, y1, text: c.text });
  });
  return zones;
}

/**
 * Antwort ist eine Tabelle „Wort | Lösung“ und die Wörter der ersten Spalte stehen links auf dem Blatt
 * (Wortliste mit Feldern rechts daneben): je Wort ein Lückenfeld aus den Lücken/Linien in seiner Zeile.
 * @returns {{ items: {id,text}[], total }|null}  (die erzeugten Felder werden in `regions` eingetragen)
 */
/**
 * Antworten ohne Aufgabennummern in der Form „Name: Lena“, „Datum: 14.03.2025“: gehört vor der Lücke/Linie das gleiche Wort
 * („Name: ______“), entsteht dort ein Feld und die Antwort steht darin. Gibt die zugeordneten Zeilen zurück.
 */
function labelFields(sheet, raw, regions) {
  const nm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const items = [];
  String(raw).replace(/\r/g, '').split('\n').forEach((ln) => {
    const m = ln.match(/^\s*(?:[-*•]|\d{1,2}[.)])?\s*\**([^\s:*|][^:*|]{1,39}?)\**\s*:\s*\**\s*(\S.{0,80}?)\s*$/);
    if (m && nm(m[1]).length >= 3) items.push({ ln, key: nm(m[1]), val: m[2].replace(/\*+/g, '').trim() });
  });
  if (items.length < 2) return null;
  const found = [];
  const taken = new Set();
  sheet.pages.forEach((page, pi) => {
    if (!page.lines) return;
    const F = pageFields(page);
    for (const sg of F.segs) {
      if ((sg.kind !== 'blank' && sg.kind !== 'line') || taken.has(sg)) continue;
      const ln = sg.line && sg.line.text != null ? sg.line : null;
      const left = nm(sg.left != null && sg.left !== '' ? sg.left : ln ? textBefore(ln, sg.x0) : '');
      if (!left) continue;
      const left2 = ln ? nm(charsOf(ln).filter((c) => c.x < sg.x0 + 3).map((c) => c.ch).join('').split(/[_.…]{2,}/).filter((q) => q.trim()).pop() || '') : '';
      const it = items.find((q) => !q.used && (left.endsWith(q.key) || (left2 && left2.endsWith(q.key))));
      if (!it) continue;
      it.used = true;
      taken.add(sg);
      found.push({ pi, sg, it, page });
    }
  });
  if (found.length < 2) return null;
  const out = [];
  found.forEach(({ pi, sg, it, page }, i) => {
    const bl = { x0: sg.x0, x1: sg.x1, y: sg.y, left: sg.left != null && sg.left !== '' ? sg.left : textBefore(sg.line, sg.x0), right: sg.right != null && sg.right !== '' ? sg.right : textAfter(sg.line, sg.x1), room: roomAbove(page, sg.x0, sg.x1, sg.y, 30), line: sg.line.text };
    const r = region({ id: `L${i + 1}`, kind: 'cloze', blanks: [bl], heads: null, table: null, anchor: null, x: sg.x0, right: sg.x1, qBottom: sg.y - 14, question: '', zone: { y0: sg.y - 14, y1: sg.y + 3 } }, [{ x0: sg.x0, x1: sg.x1, y0: sg.y - 14, y1: sg.y + 3 }]);
    regions[pi].push(r);
    out.push({ id: r.id, text: it.val });
  });
  return { items: out, lines: new Set(items.filter((q) => q.used).map((q) => q.ln)) };
}

function fillKeyedRows(sheet, raw, regions) {
  const tbl = mdTableRows(raw);
  const body = tbl.header ? tbl.rows.slice(1) : tbl.rows;
  if (body.length < 4 || Math.max(...body.map((r) => r.length)) < 2) return null;
  const nm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  // Spalten „Lücke | fehlender Buchstabe | ganzes Wort“: Buchstabe in die Lücke, das ganze Wort in die Zeile
  const letterWord = (r) => {
    const c = r.map((x) => String(x || '').trim());
    if (c.length < 3 || !/^\p{L}{1,2}$/u.test(c[1])) return null;
    const kn = c[0].toLowerCase().replace(/[^\p{L}]/gu, ''), wn = c[c.length - 1].toLowerCase().replace(/[^\p{L}]/gu, '');
    if (kn.length + c[1].length !== wn.length) return null;
    const w = c[c.length - 1];
    return w.toLowerCase().includes(c[1].toLowerCase()) && w.length > c[1].length ? { letter: c[1], word: w } : null;
  };
  const rows = body.map((r) => { const lw = letterWord(r); return { key: String(r[0] || '').trim(), lw, val: lw ? lw.word : r.slice(1).filter((c) => c && c.trim()).join(' ').trim() }; }).filter((r) => r.key && r.val);
  if (rows.length < 4) return null;
  let best = null;
  sheet.pages.forEach((page, pi) => {
    if (best || !page.lines) return;
    // erstes Wort jeder Zeile (Wörter der Tabelle können aus mehreren Wörtern bestehen)
    const firstOf = (l, n) => {
      const ch = charsOf(l);
      const toks = [];
      let cur = null;
      for (const c of ch) {
        if (c.ch === ' ') { cur = null; continue; }
        if (!cur) toks.push((cur = { str: '', x: c.x, x1: c.x }));
        cur.str += c.ch;
        cur.x1 = c.x;
      }
      const t = toks.slice(0, n);
      return t.length === n ? { str: t.map((q) => q.str).join(' '), x: t[0].x, x1: t[n - 1].x1 } : null;
    };
    const hits = [];
    const used = new Set();
    for (const r of rows) {
      const n = r.key.split(/\s+/).length;
      const l = page.lines.find((ln) => !used.has(ln) && ln.x0 < (page.wPt || 595) * 0.5 && (() => { const f = firstOf(ln, n); return f && nm(f.str) === nm(r.key); })());
      if (!l) continue;
      used.add(l);
      const f = firstOf(l, n);
      hits.push({ row: r, line: l, x: f.x, x1: f.x1 });
    }
    if (hits.length < Math.max(4, rows.length * 0.7)) return;
    const xs = hits.map((h) => h.line.x0).sort((a, b) => a - b);
    const leftX = xs[Math.floor(xs.length / 2)];
    if (hits.some((h) => Math.abs(h.line.x0 - leftX) > 10)) return;
    // alle Wörter der linken Spalte (auch die ohne Antwort: Salz, Samstag …)
    const keyLines = page.lines.filter((l) => Math.abs(l.x0 - leftX) <= 8 && hasLetters(l.text));
    const F = pageFields(page);
    const segs = F.segs.filter((sg) => sg.kind === 'blank' || sg.kind === 'line');
    const keyY = (l) => (l.y0 + l.y1) / 2;
    const bySeg = new Map();
    for (const sg of segs) {
      let bestK = null, bd = 20;
      for (const kl of keyLines) {
        const d = Math.abs(sg.y - 0.3 * kl.h - keyY(kl));
        if (d < bd && sg.x0 > leftX + 20) (bd = d), (bestK = kl);
      }
      if (bestK) (bySeg.get(bestK) || bySeg.set(bestK, []).get(bestK)).push(sg);
    }
    const items = [];
    const made = [];
    for (const h of hits) {
      // Schreiblinie dieser Zeile nicht erkannt (blass/unterbrochen), die Nachbarzeilen haben aber eine im gleichen Abstand: Linie ergänzen
      if (!(bySeg.get(h.line) || []).some((sg) => sg.x0 > h.x1 - 2)) {
        const tmpl = hits.map((q) => ({ q, sg: (bySeg.get(q.line) || []).find((sg) => sg.kind === 'line' && sg.x0 > q.x1 - 2) })).filter((t) => t.sg && t.q !== h);
        if (tmpl.length >= 3) {
          const offs = tmpl.map((t) => t.sg.y - keyY(t.q.line)).sort((u, v) => u - v);
          const off = offs[Math.floor(offs.length / 2)];
          const near = tmpl.filter((t) => Math.abs(t.sg.y - keyY(t.q.line) - off) < 3).sort((u, v) => Math.abs(keyY(u.q.line) - keyY(h.line)) - Math.abs(keyY(v.q.line) - keyY(h.line)))[0];
          if (near) (bySeg.get(h.line) || bySeg.set(h.line, []).get(h.line)).push({ ...near.sg, y: keyY(h.line) + off, line: null });
        }
      }
      const sgs = (bySeg.get(h.line) || []).filter((sg) => sg.x0 > h.x1 - 2).sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x0 - b.x0 : a.y - b.y));
      if (!sgs.length) continue;
      const strip = (t) => String(t || '').replace(new RegExp('^\\s*' + h.row.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '');
      const bl = sgs.map((sg, k) => ({
        x0: sg.x0, x1: sg.x1, y: sg.y,
        // zweite Lücke in derselben Zeile: nur der Text zwischen den beiden Lücken („ihr“), nicht alles davor
        left: k > 0 && sg.kind === 'blank' && sg.line && Math.abs(sgs[k - 1].y - sg.y) < 3
          ? charsOf(sg.line).filter((c) => c.x > sgs[k - 1].x1 - 1 && c.x < sg.x0 + 3).map((c) => c.ch).join('').replace(/_+/g, '').trim()
          : strip(sg.kind === 'blank' ? sg.left : sg.label || ''),
        right: sg.kind === 'blank' ? sg.right || '' : '',
        room: roomAbove(page, sg.x0, sg.x1, sg.y, 30),
        line: sg.line ? sg.line.text : '',
      }));
      const id = `kr${pi}_${items.length}`;
      made.push(region({ id, kind: 'cloze', blanks: bl, table: null, anchor: null, x: Math.min(...bl.map((b) => b.x0)), right: F.right, qBottom: bl[0].y - 14, question: '', zone: { y0: Math.max(0, bl[0].y - 30), y1: bl[bl.length - 1].y + 4 } }, bl.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y - 14, y1: b.y + 3 }))));
      items.push({ id, text: h.row.val });
    }
    if (items.length >= Math.max(4, rows.length * 0.6)) best = { pi, items, made, total: rows.length };
  });
  if (!best) return null;
  regions[best.pi].push(...best.made);
  return { items: best.items, total: best.total };
}

/**
 * Setzt die eingefügte Lösung in das Blatt.
 * @param sheet    { pages: [{ wPt, hPt, lines, rules, scan }] }
 * @param analysis Ergebnis von analyzeSheet (wird nicht verändert)
 * @param raw      Lösungstext (z. B. aus ChatGPT)
 * @param base     { font, size, messiness, slant, letterSpacing, wordSpacing, seed, cursive, stripMd }
 * @returns {{ layouts: Map<string, object>, notes: string[], missing: Set<string>, regions: object[][] }}
 */
function fillSheetCore(sheet, analysis, raw, base, pending, match) {
  const layouts = new Map();
  const notes = [];
  const missing = new Set();
  const regions = analysis.regions.map((rs) => [...rs]);
  const out = { layouts, notes, missing, regions, pageOpts: null };
  if (!sheet || !String(raw || '').trim()) return out;
  const ids = analysis.anchors.map((a) => a.id);
  const fsPt = analysis.fsPt || printedSize(sheet.pages);
  const pageOpts = (pg) => ({ ...base, fsPt, pageHmm: pg.hPt / PT_MM, pageWmm: pg.wPt / PT_MM });
  out.pageOpts = (pi) => pageOpts(sheet.pages[pi]);
  const put = (id, text, rawText) => {
    let pageIdx = -1, region = null;
    regions.forEach((rs, pi) => {
      const r = rs.find((x) => x.id === id);
      if (r && !region) (region = r), (pageIdx = pi);
    });
    if (!region || region.done) return;
    const pre = match && match.pages[pageIdx];
    // Zeilen, die schon in einem anderen Lückentext stehen, hier nicht noch einmal schreiben
    if (match && match.used.size && !(region.kind === 'cloze' && region.blanks.some((b) => pre.has(gapKey(b))))) {
      const keep = (s) => String(s || '').split('\n').filter((l) => !/^\s*\|[\s:|-]+$/.test(l) || match.tables.length === 0).filter((l) => !lineKey(l) || !match.used.has(lineKey(l))).join('\n').trim();
      const was = String(text).trim();
      text = keep(text);
      rawText = keep(rawText);
      // nur noch die Überschrift übrig („V1 Magnet“, „Tabelle:“)
      if (!text || (text !== was && text.split('\n').every((l) => !l.trim() || CHAT_LINE(l))) || (text !== was && !/\n/.test(text) && (text.split(/\s+/).length <= 5 || /:$/.test(text)) && !/[.!?]$/.test(text))) return;
    }
    const t = region.kind === 'cloze' || region.kind === 'checks' || region.kind === 'cells' ? text : dropQuestion(text, region.question);
    const opts = { ...pageOpts(sheet.pages[pageIdx]), raw: rawText, pre };
    const page = sheet.pages[pageIdx];
    const lab = tickOptions(page, region, text, opts) || listLines(page, region, t, opts) || labelledLines(sheet, analysis, pageIdx, region, t, opts, pending);
    const lay = lab || layoutAnswer(region, t, opts);
    if (!lay) return;
    // kein Platz an der Aufgabe (Zeilenende zu schmal / nichts frei): die Antwort mit Nummer in den größten freien Bereich der Seite
    if (lab) lay.id = id;
    else if (region.claimed || (lay.overflow && region.kind === 'free' && (region.rowEnd || region.noRoom))) pending.push({ pageIdx, region, t, opts });
    else if (['lines', 'free', 'box', 'cells'].includes(lay.kind) && !region.fills && ((page.ocr && region.kind === 'cells' ? shredded(lay) || onPrint(page, lay.strokes) > 0.3 : unfit(page, lay)) || crowded(page, region))) {
      // würde über Gedrucktes laufen oder in Silben zerfallen: enger schreiben, sonst an eine freie Stelle
      const alt = layoutAnswer(region, t, { ...opts, tight: true, letterSpacing: opts.letterSpacing * 0.85, wordSpacing: opts.wordSpacing * 0.8 });
      // gedruckter Text im Feld: darunter weiterschreiben; oder andere freie Linien dieser Aufgabe
      const tries = alt && !unfit(page, alt) && !crowded(page, region) ? [] : otherSlots(page, region).map((slots) => {
        const ys = slots.map((q) => q.y);
        const r = { ...region, kind: 'lines', slots, baselines: ys, pitch: pitchOf(ys), room: 20, x: slots[0].x0, right: slots[0].x1, y0: ys[0] - 18, y1: ys[ys.length - 1] + 3 };
        return layoutAnswer(r, t, opts);
      });
      const good = (crowded(page, region) ? [...tries, alt] : [alt, ...tries]).find((q) => q && !q.extraRows && !unfit(page, q)) || (alt && !unfit(page, alt) ? alt : null);
      if (good) Object.assign(lay, good, { kind: good.kind });
      else pending.push({ pageIdx, region, t, opts, drop: shredded(lay) || onPrint(page, lay.strokes) > 0.12 || rowsOnPrint(page, lay) > 0.3 });
    }
    lay.page = pageIdx;
    layouts.set(id, lay);
    lay.missing.forEach((c) => missing.add(c));
  };
  out.put = put;
  if (match) match.cross.forEach((t, k) => {
    const o = pageOpts(sheet.pages[t.page]), pieces = [];
    let capMin = 99;
    t.letters.forEach(({ cell, ch }, i) => {
      const cap = Math.min(naturalCap(fsPt) * o.size, mm(cell.h) * (cell.num ? 0.5 : 0.58)), off = cell.num ? 0.1 * mm(cell.h) : 0;
      const res = write(ch, seedOf(o, `K${k}#${i}`), { slots: [{ left: mm(cell.x0), right: 1e6, y: mm(cell.y1) - mm(cell.h) * 0.2 }], spacing: 8, left: mm(cell.x0), right: 1e6, firstBaseline: mm(cell.y1) - mm(cell.h) * 0.2 }, cap, { calm: 0.3, indentJitter: 0 });
      const st = strokesOf(res), bb = bbox(st);
      if (!bb) return;
      const dx = mm(cell.x0 + cell.x1) / 2 + off - (bb.x0 + bb.x1) / 2, dy = mm(cell.y0 + cell.y1) / 2 + off - (bb.y0 + bb.y1) / 2;
      pieces.push({ text: ch, strokes: st.map((s) => Object.assign(s.map((v, j) => (j % 3 === 0 ? v + dx : j % 3 === 1 ? v + dy : v)), s.ghost && { ghost: true })) });
      capMin = Math.min(capMin, cap);
      res.missing.forEach((c) => missing.add(c));
    });
    if (!pieces.length) return;
    const id = `K${k + 1}`, strokes = pieces.flatMap((q) => q.strokes);
    regions[t.page].push({ ...region({ id, kind: 'cells', cells: tableOf(t.letters.map((q) => q.cell)), anchor: null, question: '', qBottom: 0, zone: { y0: 0, y1: 0 } }, t.letters.map((q) => q.cell)), done: true });
    if (t.open.length) notes.push(`Im Kreuzworträtsel passt nicht eindeutig: ${t.open.join(', ')}. Prüf Schreibweise und Länge oder trag es selbst ein.`);
    layouts.set(id, { id, kind: 'cells', text: t.letters.map((q) => q.ch).join(' '), strokes, pieces, rows: [], lines: 0, cap: capMin, overflow: false, missing: new Set(), bb: bbox(strokes), page: t.page });
  });
  // Verbinden: ein leicht unruhiger Strich je Paar
  if (match) match.links.forEach((t, k) => {
    const id = `V${k + 1}`, o = pageOpts(sheet.pages[t.page]);
    const pieces = t.segs.map(([ax, ay, bx, by], i) => ({ text: t.text[i], strokes: [penLine(mm(ax), mm(ay), mm(bx), mm(by), seedOf(o, `${id}#${i}`).seed)] }));
    const strokes = pieces.flatMap((q) => q.strokes);
    const box = t.segs.map(([ax, ay, bx, by]) => ({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) }));
    regions[t.page].push({ ...region({ id, kind: 'free', anchor: null, question: '', qBottom: 0, zone: { y0: 0, y1: 0 } }, box), done: true });
    layouts.set(id, { id, kind: 'free', text: t.text.join('\n'), strokes, pieces, rows: [], lines: 0, cap: naturalCap(fsPt) * o.size, overflow: false, missing: new Set(), bb: bbox(strokes), page: t.page });
  });
  // Tabellen, die über ihre Beschriftungen gefunden wurden, zuerst füllen – egal unter welcher Nummer sie in der Antwort stehen
  if (match) match.tables.forEach((t, i) => {
    const set = new Set(t.cells);
    const at = regions[t.page].findIndex((r) => (r.kind === 'cells' && r.cells.some((q) => q.cells.some((c) => set.has(c)))) || (t.cells.some((c) => c.seg) && (r.slots || r.blanks || []).some((b) => t.cells.some((c) => c.seg && Math.abs(c.y - b.y) < 3 && Math.abs(c.x0 - b.x0) < 5))));
    const r0 = at >= 0 ? regions[t.page][at] : null;
    const own = r0 && !layouts.has(r0.id);
    const id = own ? r0.id : `T${i + 1}`;
    const r = region({ ...(own ? r0 : { id, anchor: null, question: '', qBottom: t.cells[0].y0, zone: { y0: 0, y1: sheet.pages[t.page].hPt } }), kind: 'cells', cells: tableOf(t.cells), fills: t.fills }, t.cells.filter((c) => c.empty));
    const lay = layoutAnswer(r, t.fills.map((f) => f.value).join(' | '), pageOpts(sheet.pages[t.page]));
    if (!lay) return;
    lay.page = t.page;
    layouts.set(id, lay);
    lay.missing.forEach((c) => missing.add(c));
    if (own) regions[t.page][at] = { ...r, done: true };
    else regions[t.page].push({ ...r, done: true });
  });
  // Kasten, der schon ein Beschriftungsfeld ist: keine zweite Antwort hineinschreiben
  if (match) match.tables.forEach((t) => regions[t.page].forEach((r) => {
    if (r.kind === 'box' && !r.done && !layouts.has(r.id) && t.fills.some(({ cell: c }) => Math.min(c.x1, r.right) - Math.max(c.x0, r.x) > 0.5 * (c.x1 - c.x0) && Math.min(c.y1, r.y1) - Math.max(c.y0, r.y0) > 0.5 * (c.y1 - c.y0))) r.claimed = true;
  }));
  // Tabelle „Wort | Lösung“, deren erste Spalte die links auf dem Blatt gedruckten Wörter wiederholt (Wortlisten mit Plural:/Beugung:/Steigerung:):
  // die Antwort gehört in die Lücken/Linien rechts neben dem jeweiligen Wort
  {
    const keyed = fillKeyedRows(sheet, raw, regions);
    if (keyed) {
      for (const k of keyed.items) put(k.id, k.text, k.text);
      notes.push(`Die Tabelle wurde über die Wörter links auf dem Blatt den Zeilen zugeordnet (${keyed.items.length} von ${keyed.total} Zeilen).`);
      return out;
    }
  }
  // Hat über den Inhalt schon jede Zeile ihren Platz, bleibt nichts mehr der Reihe nach zu verteilen
  if (!ids.length && match && match.used.size >= 3) {
    const ls = String(raw).replace(/\r/g, '').split('\n');
    const offen = ls.filter((l, i) => l.trim() && !/^\s*\|[\s:|-]+$/.test(l) && !(/^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(ls[i + 1] || '')) && !CHAT_LINE(l) && !/:\W*$/.test(l) && !/^\W*(?:merke|tipp|hinweis|erklärung|regel|note|tip)\b/i.test(l) && !match.used.has(lineKey(l)));
    if (!offen.length) return out;
  }
  if (!ids.length && analysis.blocks && analysis.blocks.length) {
    // keine Aufgabennummern auf dem Blatt: Antworten der Reihe nach in die Antwortfelder
    const blocks = analysis.blocks;
    blocks.forEach((b) => (regions[b.page] = []));
    blocks.forEach((b) => regions[b.page].push(b.region));
    // „… von oben nach unten: Himbeere, Walderdbeere, …“: genau ein Wort je Antwortfeld
    if (blocks.length >= 3 && blocks.every((b) => b.region.kind === 'lines' && (b.region.slots || []).length === 1)) {
      const rl = String(raw).replace(/\r/g, '').split('\n').map(stripMd).filter((l) => l.trim());
      const list = rl.map((l) => l.replace(/^[^,;]*:\s*/, '').replace(/\.\s*$/, '').split(/\s*[,;]\s*/).filter(Boolean)).filter((q) => q.length === blocks.length && q.every((w) => w.split(/\s+/).length <= 3));
      if (list.length === 1 && rl.length <= 3) {
        blocks.forEach((b, i) => put(b.region.id, list[0][i], list[0][i]));
        notes.push(`Auf dem Blatt stehen keine Aufgabennummern – die Wörter stehen der Reihe nach in den ${blocks.length} Antwortfeldern.`);
        return out;
      }
    }
    // Tabelle „Lücke | Buchstabe | Wort“: die erste Spalte wiederholt die gedruckten Lückenwörter – jeder Lückenblock holt sich seine Zeilen
    {
      // (Zeilen, die schon über den Inhalt ihren Platz haben, zählen nicht mehr)
      const tl = String(raw).replace(/\r/g, '').split('\n').filter((l) => /^\s*\|/.test(l) && !(match && /_{2}|…/.test(l) && match.used.has(lineKey(l))));
      const keyedRows = tl.filter((l) => /^\s*\|[^|]*(_{2,}|…|\.{3})/.test(l)).length;
      const clz = blocks.filter((b) => b.region.kind === 'cloze' && !b.region.table);
      if (clz.length && keyedRows >= 3 && keyedRows >= (tl.length - 2) * 0.6) {
        blocks.forEach((b) => { if (!clz.includes(b)) b.region.done = true; });
        for (const b of clz) put(b.region.id, tl.join('\n'), tl.join('\n'));
        notes.push('Auf dem Blatt stehen keine Aufgabennummern – die Tabelle wurde über die Lückenwörter den Lücken zugeordnet.');
        return out;
      }
    }
    // Antwort in Abschnitte mit fetter Überschrift („**Einkauf**“), die auch gedruckt auf dem Blatt steht: Abschnitt → Felder darunter
    const bySection = (() => {
      const nm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const wl = (x) => String(x || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
      // Überschrift der Antwort ↔ gedruckte Zeile: gleich, die eine enthält die andere oder fast alle Wörter kommen vor
      const same = (a, b) => {
        const x = nm(a), y = nm(b);
        if (x.length < 3 || y.length < 3) return false;
        if (x === y) return true;
        // x = gedruckte Zeile, y = Überschrift der Antwort: die Überschrift steht in der Zeile, oder die Zeile ist fast die ganze Überschrift
        if (y.length >= 10 && x.includes(y)) return true;
        if (x.length >= 10 && x.length >= y.length * 0.7 && y.includes(x)) return true;
        const wa = wl(a), wb = new Set(wl(b));
        return wa.length >= 2 && wa.filter((w) => wb.has(w)).length >= wa.length * 0.8 && wa.length >= Math.min(wb.size, 3);
      };
      const sheetHead = (title, b) => {
        const pg = sheet.pages[b.page];
        return pg.lines.filter((l) => l.y1 <= b.region.y0 + 2 && same(l.text, title)).sort((x, y) => y.y1 - x.y1)[0];
      };
      const secs = [];
      for (const ln of String(raw).replace(/\r/g, '').split('\n')) {
        let m = ln.match(/^\s*(?:#{1,4}\s*)?\*\*([^*]{2,60}?)\*\*:?\s*$/) || ln.match(/^\s*#{1,4}\s+(.{2,60}?)\s*$/);
        // schlichte Überschrift „Bestimme die Zeiten:“ – nur, wenn sie auch gedruckt auf dem Blatt steht
        if (!m) {
          const pm = ln.match(/^\s*([^|*:\d][^|*:]{4,70}?):\s*$/);
          if (pm && pm[1].trim().split(/\s+/).length <= 10 && blocks.some((b) => sheetHead(pm[1], b))) m = pm;
        }
        if (m) secs.push({ title: m[1], lines: [] });
        else if (secs.length) secs[secs.length - 1].lines.push(ln);
      }
      const use = secs.filter((q) => q.lines.join('').trim());
      if (use.length < 2 || use.length > blocks.length) return null;
      const heads = use.map((q) => {
        if (nm(q.title).length < 3) return null;
        for (const b of blocks) {
          const h = sheetHead(q.title, b);
          if (h) return { page: b.page, y: h.y1 };
        }
        return null;
      });
      if (heads.some((h) => !h) || new Set(heads.map((h) => `${h.page}:${h.y}`)).size !== use.length) return null;
      const order = use.map((_, i) => i).sort((i, j) => heads[i].page - heads[j].page || heads[i].y - heads[j].y);
      const res = blocks.map(() => null);
      order.forEach((si, k) => {
        const h = heads[si], nx = heads[order[k + 1]];
        const mine = blocks.map((b, bi) => [b, bi]).filter(([b]) => (b.page > h.page || (b.page === h.page && b.region.y0 >= h.y - 2)) && !(nx && (b.page > nx.page || (b.page === nx.page && b.region.y0 >= nx.y - 2))));
        const text = use[si].lines.join('\n').trim();
        const paras = text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
        mine.forEach(([b, bi], j) => (res[bi] = mine.length === 1 ? text : paras.length >= mine.length ? (j === mine.length - 1 ? paras.slice(j).join('\n') : paras[j]) : j === 0 ? text : ''));
      });
      return res.every((r) => r != null) ? res : null;
    })();
    if (bySection) {
      blocks.forEach((b, i) => bySection[i] && put(b.region.id, normalizeText(bySection[i], { stripMd: base.stripMd }), bySection[i]));
      notes.push('Die Antworten wurden über die Überschriften auf dem Blatt den Feldern zugeordnet.');
      return out;
    }
    // Eine Wortliste (Aufzählung) und ein Lückenfeld mit etwa gleich vielen Lücken: die ganze Liste gehört in dieses Feld
    {
      const big = blocks.filter((b) => b.region.kind === 'cloze' && b.region.blanks.length >= 4).sort((a, b) => b.region.blanks.length - a.region.blanks.length)[0];
      if (big) {
        const n = big.region.blanks.length;
        const items = String(raw).replace(/\r/g, '').split('\n').map((l) => stripMd(l).trim()).filter((l) => l && !CHAT_LINE(l)).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)]|\(?[a-z]\))\s+/, '').trim()).filter(Boolean);
        const flat = items.length >= 2 ? items : String(raw).split(/\s*[,;]\s*/).filter(Boolean);
        // (weitere Lücken weiter unten, durch Bilder getrennt: zusammen genau so viele wie Wörter)
        const cl = blocks.filter((b) => b.region.kind === 'cloze'), total = cl.reduce((a, b) => a + b.region.blanks.length, 0);
        if (cl.length > 1 && flat.length === total && flat.length !== n) {
          blocks.forEach((b) => { if (!cl.includes(b)) b.region.done = true; });
          let at = 0;
          for (const b of cl) { const t = flat.slice(at, (at += b.region.blanks.length)).join('\n'); put(b.region.id, t, t); }
          notes.push(`Auf dem Blatt stehen keine Aufgabennummern – die Wortliste steht in den ${total} Lücken.`);
          return out;
        }
        if (flat.length >= n * 0.6 && flat.length <= n * 1.5) {
          blocks.forEach((b) => { if (b !== big) b.region.done = true; });
          put(big.region.id, items.join('\n'), String(raw));
          notes.push(`Auf dem Blatt stehen keine Aufgabennummern – die Wortliste steht in den ${n} Lücken.`);
          return out;
        }
      }
    }
    let parts = parseAnswers(raw).filter((a) => a.id !== '0');
    const introText = parseAnswers(raw).filter((a) => a.id === '0').map((a) => a.text).join('\n').split('\n').filter((l) => !l.trim() || !CHAT_LINE(l)).join('\n');
    if (parts.length < 2) {
      const all = [introText, ...parts.map((p) => p.text)].filter(Boolean).join('\n');
      const paras = all.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      const lines = all.split('\n').map((p) => p.trim()).filter((l) => l && !CHAT_LINE(l));
      const seq = paras.length >= Math.min(2, blocks.length) ? paras : lines.length === blocks.length ? lines : [all];
      parts = seq.map((t, i) => ({ id: String(i + 1), text: t, raw: t }));
    }
    if (blocks.length === 1) parts = [{ id: '1', text: parts.map((p) => p.text).join('\n'), raw: String(raw) }];
    // mehr/weniger Absätze als Felder: Lückentext-Felder bekommen den Absatz, dessen Wörter zu den Wörtern um die Lücken passen
    let order = parts.map((_, i) => i);
    if (parts.length !== blocks.length && blocks.length > 1) {
      const ctx = (blk, text) => {
        if (blk.region.kind !== 'cloze') return 0;
        const t = new Set(words(text));
        let hit = 0, tot = 0;
        for (const b of blk.region.blanks) for (const w of [...words(b.left).slice(-3), ...words(b.right).slice(0, 3)]) (tot++, t.has(w) && hit++);
        return tot ? hit / tot : 0;
      };
      const assign = new Array(blocks.length).fill(-1);
      const taken = new Set();
      blocks.forEach((blk, bi) => {
        let best = -1, bs = 0.5;
        parts.forEach((p, pi) => { const sc = taken.has(pi) ? 0 : ctx(blk, p.text); if (sc > bs) (bs = sc, (best = pi)); });
        if (best >= 0) (assign[bi] = best, taken.add(best));
      });
      const rest = parts.map((_, i) => i).filter((i) => !taken.has(i));
      order = assign.map((a) => (a >= 0 ? a : rest.shift() ?? -1));
    }
    blocks.forEach((b, i) => { const p = parts[order[i]]; if (p) put(b.region.id, p.text, blocks.length === 1 ? String(raw) : p.raw); });
    // (die „Lücke“ war keine – ein Text zum Abschreiben passt nicht hinein: auf die Schreiblinien)
    if (!layouts.size) blocks.filter((b) => b.region.kind === 'lines').forEach((b, i) => { if (parts[i]) put(b.region.id, parts[i].text, parts[i].raw); });
    notes.push(blocks.length === 1
      ? 'Auf dem Blatt stehen keine Aufgabennummern – die Lösung steht im erkannten Antwortfeld.'
      : `Auf dem Blatt stehen keine Aufgabennummern – die Antworten stehen der Reihe nach in den ${blocks.length} erkannten Antwortfeldern.`);
    if (parts.length > blocks.length) notes.push(`Es gibt mehr Antworten (${parts.length}) als Antwortfelder (${blocks.length}); die übrigen fehlen.`);
    return out;
  }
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
  // Antwort ohne Nummern: Tabelle → Tabellenfeld, Liste/Absätze der Reihe nach auf die Felder (nach Anzahl der Lücken)
  function distributeUnnumbered(rawText) {
    const isSub = (o, id) => o !== id && o.startsWith(id) && /^(\.\d+|[a-z])$/.test(o.slice(id.length));
    const all = regions.flatMap((rs) => rs).filter((r) => ids.includes(r.id) && !r.done);
    let targets = ids.filter((id) => !ids.some((o) => isSub(o, id))).map((id) => all.find((r) => r.id === id)).filter(Boolean);
    const cap = (r) => (r.kind === 'cloze' ? (r.blanks || []).length : r.kind === 'cells' ? (r.cells || []).flatMap((row) => row.cells).filter((c) => c.empty).length : 1);
    const lines0 = String(rawText).replace(/\r/g, '').split('\n');
    const tableLines = lines0.filter((l) => /^\s*\|/.test(l));
    const out = [];
    let rest = lines0.filter((l) => !/^\s*\|/.test(l));
    if (tableLines.length >= 2) {
      const tg = targets.filter((r) => r.kind === 'cells' || (r.kind === 'cloze' && r.table)).sort((a, b) => cap(b) - cap(a))[0];
      // Tabelle, deren erste Spalte die gedruckten Lückenwörter wiederholt („der Za__fen | p“): jeder Lücken-Block sucht sich seine Zeilen selbst
      const keyedRows = tableLines.filter((l) => /^\s*\|[^|]*(_{2,}|…|\.{3})/.test(l)).length;
      const clz = targets.filter((r) => r.kind === 'cloze' && !r.table);
      if (!tg && clz.length && keyedRows >= 3 && keyedRows >= (tableLines.length - 2) * 0.6) {
        for (const r of clz) out.push({ id: r.id, text: tableLines.join('\n'), raw: tableLines.join('\n') });
        targets = targets.filter((r) => !clz.includes(r));
        rest = [];
      } else if (tg) {
        out.push({ id: tg.id, text: tableLines.join('\n'), raw: tableLines.join('\n') });
        targets = targets.filter((r) => r !== tg);
      } else {
        const { rows, header } = mdTableRows(tableLines.join('\n'));
        rest = [...rest, ...(header ? rows.slice(1) : rows).flat().filter(Boolean)];
      }
    }
    let items = rest.filter((l) => !CHAT_LINE(l) || /\S\s*:\s*\S/.test(l)).map((l) => stripMd(l).replace(/^\s*(?:[-*•]|\d{1,2}[.)]|\(?[a-z]\))\s+/, '').trim()).filter(Boolean);
    // eine Zeile „Herz, Lunge, Leber, Niere“ (Wortliste): jedes Wort für sich, wenn es zur Zahl der Felder passt
    if (items.length === 1 && /[,;]/.test(items[0])) {
      const parts = items[0].replace(/\.$/, '').split(/\s*[,;]\s*|\s+und\s+/).map((x) => x.trim()).filter(Boolean);
      const t0 = targets.reduce((a, r) => a + cap(r), 0);
      if (parts.length > 1 && (parts.length === t0 || parts.length === targets.length)) items = parts;
    }
    if (!items.length) return out.length ? out : null;
    const caps = targets.map(cap);
    const total = caps.reduce((a, b) => a + b, 0);
    if (!targets.length) return out.length ? out : null;
    if (items.length === total && total >= targets.length) {
      let at = 0;
      targets.forEach((r, i) => { const t = items.slice(at, at + caps[i]).join('\n'); at += caps[i]; out.push({ id: r.id, text: t, raw: t }); });
      return out;
    }
    if (items.length === targets.length) return [...out, ...targets.map((r, i) => ({ id: r.id, text: items[i], raw: items[i] }))];
    return out.length ? out : null;
  }
  const answers = parseAnswers(raw, { known: new Set(ids) });
  let intro = answers.find((a) => a.id === '0');
  const real = answers.filter((a) => a.id !== '0');
  if (!real.length && intro) {
    const lf = labelFields(sheet, raw, regions);
    if (lf) {
      for (const it of lf.items) put(it.id, it.text, it.text);
      const rest = String(raw).replace(/\r/g, '').split('\n').filter((l) => !lf.lines.has(l) && l.trim() && !CHAT_LINE(l));
      notes.push(`Die Angaben mit Beschriftung („Name: …“) wurden den passenden Feldern auf dem Blatt zugeordnet (${lf.items.length}).`);
      if (rest.length) intro = { ...intro, text: rest.join('\n'), raw: rest.join('\n') };
      else intro = null;
    }
  }
  if (!real.length && intro) {
    const dist = distributeUnnumbered(raw);
    if (dist) {
      real.push(...dist);
      intro = null;
      notes.push('Im Text stehen keine Aufgabennummern. Die Antworten wurden der Reihe nach auf die Felder des Blatts verteilt – prüf die Zuordnung.');
    }
  }
  if (!real.length && intro) {
    notes.push('Im Text stehen keine Aufgabennummern. Alles steht unter der ersten Aufgabe – schreib vor jede Antwort „1.“, „2.“ …, dann wird sie richtig zugeordnet.');
    real.push({ id: ids[0], text: intro.text, raw: intro.raw });
    intro = null;
  }
  const { placed, unmatched, lastId, raws } = matchAnswers(real, ids);
  const maxMainId = Math.max(0, ...ids.map((x) => parseInt(x, 10) || 0));
  for (const u of unmatched) {
    // Aufgabe hinter der letzten des Blatts (andere Seite): nicht in die letzte Antwort schreiben
    if (/^\d+$/.test(u.id) && +u.id > maxMainId && placed.size) {
      notes.push(`Zu „${u.id}“ gibt es keine passende Aufgabe auf dem Blatt (vielleicht steht sie auf einer anderen Seite). Der Text wird nicht geschrieben.`);
      continue;
    }
    const target = lastId || ids[ids.length - 1];
    placed.set(target, placed.has(target) ? `${placed.get(target)}\n${u.text}` : u.text);
    notes.push(`Zu „${u.id}“ gibt es keine passende Aufgabe auf dem Blatt. Der Text steht unter Aufgabe ${target}.`);
  }
  // typische Einleitung („Hier ist die Lösung:“, „Klar! …“) wird stillschweigend weggelassen
  const chatty = intro && (intro.text.length < 90 && (/:\s*$/.test(intro.text.trim()) || /^(hier|klar|gern|gerne|natürlich|okay|ok|super|alles klar|na klar|sicher)\b/i.test(intro.text.trim())));
  if (intro && !chatty && !OUTRO.test(intro.text)) notes.push('Der Text vor der ersten Aufgabennummer wird nicht geschrieben. Gehört er zu einer Aufgabe, schreib die Nummer davor.');
  // Hauptaufgabe mit Teilaufgaben, deren Text nur die Tabellenköpfe der Antworttabelle sind („| | will | going to |“): nicht schreiben
  const isSub0 = (o, id) => o !== id && o.startsWith(id) && /^(\.\d+|[a-z])$/.test(o.slice(id.length));
  for (const [id, text] of placed) {
    const tl0 = text.split('\n').map((l) => l.trim()).filter((l) => l && l !== '|');
    if (tl0.length && tl0.length <= 3 && tl0.every((l) => /^\|/.test(l)) && [...placed.keys()].some((o) => isSub0(o, id))) continue;
    put(id, text, raws.get(id));
  }
  // Hauptaufgaben mit Teilaufgaben (3 → 3a, 3b) brauchen keine eigene Antwort
  const isSubOf = (o, id) => o !== id && o.startsWith(id) && /^(\.\d+|[a-z])$/.test(o.slice(id.length));
  const doneIds = new Set(regions.flat().filter((r) => r.done).map((r) => r.id));
  const empty = ids.filter((id) => !layouts.has(id) && !doneIds.has(id) && !ids.some((o) => isSubOf(o, id) && layouts.has(o)));
  if (empty.length && layouts.size) notes.push(`Noch keine Antwort für: ${empty.join(', ')}.`);
  const over = [...layouts.values()].filter((l) => l.overflow && l.kind !== 'checks' && !pending.some((q) => q.region.id === l.id)).map((l) => l.id);
  if (over.length) notes.push(`Für Aufgabe ${over.join(', ')} ist auf dem Blatt wenig Platz. Die Schrift wurde verkleinert, schieb den Text bei Bedarf (✋ Verschieben).`);
  const noCross = [...layouts.values()].filter((l) => l.kind === 'checks' && !l.marked).map((l) => l.id);
  if (noCross.length) notes.push(`Bei Aufgabe ${noCross.join(', ')} passt keine Antwort zu einem Kästchen. Schreib die angekreuzte Antwort so, wie sie auf dem Blatt steht.`);
  return out;
}

/** In Silben zerfallen: viele Zeilen mit nur ein paar Zeichen (Feld viel zu schmal für die Antwort) */
const shredded = (lay) => { const n = (lay.rows || []).length; return n >= 4 && String(lay.text).replace(/\s+/g, '').length / n < 6 && String(lay.text).split(/\n/).length < n * 0.7; };
/** Anteil der Schrift, der auf gedrucktem Text oder Bildern liegt */
export function onPrint(page, strokes) {
  const dark = page.scan && (page.scan.dark || page.scan.occ);
  const boxes = page.lines.flatMap((l) => (isWriteLine(l.text) ? [] : l.parts && l.parts.length ? l.parts.filter((q) => /[\p{L}\p{N}]/u.test(q.str) && !/[_…]{3,}|\.{4,}/.test(q.str)).map((q) => ({ x0: q.x0, x1: q.x1, y0: l.y0 + 1.5, y1: l.y1 - 2 })) : [{ x0: l.x0, x1: l.x1, y0: l.y0 + 1.5, y1: l.y1 - 2 }]));
  let n = 0, hit = 0;
  for (const st of strokes) for (let i = 0; i < st.length; i += 3) {
    const x = st[i] * PT_MM, y = st[i + 1] * PT_MM;
    n++;
    if (x > page.wPt || y > page.hPt || x < 0 || y < 0 || boxes.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) || (dark && dark.data[Math.floor(y) * dark.w + Math.floor(x)])) hit++;
  }
  return n ? hit / n : 0;
}
/** Schreibzeilen, auf denen noch nichts Gedrucktes steht */
/**
 * „Traubenzucker, Sauerstoff, Kohlenstoffdioxid, Wasser“ und bei der Aufgabe stehen genau vier kurze Linien, mehrere davon nebeneinander
 * („____ + ____ → ____ + ____“): auf jede Linie ein Wort (nur Fotos; in PDFs sind das schon Lücken).
 */
function listLines(page, region, text, opts) {
  if (!page.ocr || !['lines', 'free'].includes(region.kind) || region.grid || region.fills) return null;
  const one = String(text || '').trim();
  if (!one || /\n/.test(one)) return null;
  const words = one.replace(/[.]$/, '').split(/\s*[,;]\s*|\s+[+→]\s+|\s+-+>\s+/).map((w) => w.trim()).filter(Boolean);
  if (words.length < 2 || words.length > 12 || words.some((w) => w.length > 28 || w.split(/\s+/).length > 3)) return null;
  const segs = writeSegments(page).filter((s) => s.y > (region.qBottom || region.y0) && s.y < region.y1 + 6 && s.x1 - s.x0 >= 40);
  // Ober- und Unterkante eines beschrifteten Kastens oder Pfeils sind keine Schreiblinien
  const own = segs.filter((s) => !segs.concat(page.scan.hsegs).some((o) => o !== s && Math.abs(o.x0 - s.x0) < 4 && Math.abs(o.x1 - s.x1) < 4 && Math.abs(o.y - s.y) > 9 && Math.abs(o.y - s.y) < 34 && page.lines.some((l) => hasLetters(l.text) && l.x0 > s.x0 - 2 && l.x1 < s.x1 + 2 && (l.y0 + l.y1) / 2 > Math.min(s.y, o.y) && (l.y0 + l.y1) / 2 < Math.max(s.y, o.y))));
  own.sort((a, b) => (Math.abs(a.y - b.y) < 6 ? a.x0 - b.x0 : a.y - b.y));
  if (own.length !== words.length || !own.some((s) => own.some((o) => o !== s && Math.abs(o.y - s.y) < 6))) return null;
  const cells = own.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y - 18, y1: s.y, w: s.x1 - s.x0, h: 18, empty: true, text: '', y: s.y, seg: s }));
  return layoutAnswer({ ...region, kind: 'cells', cells: tableOf(cells), fills: cells.map((cell, i) => ({ cell, value: words[i] })) }, words.join(' | '), opts);
}

const clearSlots = (page, slots) => slots.filter((s) => !page.lines.some((l) => /[\p{L}\d]/u.test(l.text) && !isWriteLine(l.text) && l.y0 < s.y - 1 && l.y1 > s.y - 10 && l.x1 > s.x0 + 2 && l.x0 < s.x1 - 2));
/** Auf den meisten Schreibzeilen des Felds steht schon etwas, daneben sind freie Linien */
const crowded = (page, region) => region.kind === 'lines' && region.slots && clearSlots(page, region.slots).length < 0.5 * region.slots.length && otherSlots(page, region).length > 0;
/** Andere Schreibzeilen für eine Aufgabe: das eigene Feld unterhalb des gedruckten Texts, dann weitere Liniengruppen im Bereich */
function otherSlots(page, region) {
  const out = [], own = region.slots || [];
  const free = clearSlots(page, own);
  if (free.length && free.length < own.length) out.push(free);
  if (!region.zone) return out;
  const more = pageFields(page).segs.filter((s) => s.kind === 'line' && !s.label && s.y > region.zone.y0 && s.y < region.zone.y1 && s.x1 - s.x0 > 100 && !own.some((q) => Math.abs(q.y - s.y) < 2 && Math.abs(q.x0 - s.x0) < 5));
  const cols = [];
  for (const s of more) { const c = cols.find((q) => Math.abs(q[0].x0 - s.x0) < 8); c ? c.push(s) : cols.push([s]); }
  for (const c of cols.filter((q) => q.length >= 2)) out.push(c.sort((a, b) => a.y - b.y).map((s) => ({ x0: s.x0, x1: s.x1, y: s.y })));
  return out;
}
const unfit = (page, lay) => shredded(lay) || onPrint(page, lay.strokes) > 0.06 || rowsOnPrint(page, lay) > 0.3;
/** Anteil der überzähligen Zeilen (unterhalb der Schreiblinien), die gedruckten Text kreuzen */
function rowsOnPrint(page, lay) {
  const rows = lay.rows || [];
  if (!lay.extraRows || lay.extraRows < 3 || rows.length < 4) return 0;
  const hit = rows.filter((r) => page.lines.some((l) => !isWriteLine(l.text) && l.y0 < r.y * PT_MM - 2 && l.y1 > r.y * PT_MM - 6 && l.x0 < r.x1 * PT_MM && l.x1 > r.x0 * PT_MM)).length;
  return hit / rows.length;
}

/** Gedruckter Text genau in diesem Rechteck (Zeilen über mehrere Spalten werden an der Zellgrenze getrennt) */
export function textIn(page, c) {
  return page.lines.filter((l) => (l.y0 + l.y1) / 2 > c.y0 && (l.y0 + l.y1) / 2 < c.y1 && l.x1 > c.x0 && l.x0 < c.x1).map((l) => {
    const ps = l.parts && l.parts.length ? l.parts : [{ x0: l.x0, x1: l.x1, str: l.text }];
    return ps.filter((q) => (q.x0 + q.x1) / 2 > c.x0 && (q.x0 + q.x1) / 2 < c.x1).map((q) => q.str).join(' ');
  }).join(' ').replace(/\s+/g, ' ').trim();
}

/** Buchstaben, die zwei Texte unterscheiden (Abstand nach Levenshtein), höchstens max + 1 */
function editDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = q;
  }
  return Math.min(max + 1, p[b.length]);
}

/** Foto: ein, zwei Buchstaben falsch gelesen – die Aussage, die eindeutig am nächsten kommt („kein“ und „ein“ bleiben unterscheidbar) */
function nearest(opt, k) {
  if (k.length < 14) return null;
  const max = Math.max(1, Math.floor(k.length * 0.05)), d = opt.map((o) => ({ o, d: editDist(o.k, k, max + 2) })).sort((a, b) => a.d - b.d);
  return d[0].d <= max && (!d[1] || d[1].d > d[0].d + 1) ? d[0].o : null;
}

/**
 * „Kreuze an“ ohne erkannte Kästchen: Die Antwort nennt die richtigen Aussagen oder „b) Akkusativ“. Gekreuzt wird das leere Feld
 * neben der gedruckten Aussage, sonst das Feld mit dem Buchstaben.
 */
function tickOptions(page, region, text, opts) {
  if (region.kind === 'checks' || region.fills || !region.zone) return null;
  const y0 = region.zone.y0 - 2, y1 = Math.max(region.zone.y1, region.y1 || 0) + 2;
  if (!page.lines.some((l) => l.y0 < y1 && /\bkreuz(?:e|t|en)?\b|\bankreuzen\b|\btick\b|\bcross the\b/i.test(l.text))) return null;
  const cells = pageFields(page).cells.filter((c) => (c.y0 + c.y1) / 2 > y0 && (c.y0 + c.y1) / 2 < y1 && c.x1 - c.x0 > 11 && c.y1 - c.y0 > 11).map((c) => ({ ...c, text: textIn(page, c) }));
  const sub = /^\d+[a-z]$/.test(region.id); // jede Möglichkeit ist eine eigene Teilaufgabe („1d“)
  const beside = (c) => cells.filter((q) => q !== c && Math.min(q.y1, c.y1) - Math.max(q.y0, c.y0) > 0.7 * (c.y1 - c.y0) && (Math.abs(q.x1 - c.x0) < 5 || Math.abs(q.x0 - c.x1) < 5) && q.x1 - q.x0 < 60);
  const opt = [];
  for (const c of cells) {
    const k = normT(c.text);
    if (k.length < 3) continue;
    const nb = beside(c), free = nb.filter((q) => !(q.text || '').trim()), tag = nb.find((q) => /^\(?[a-z]\s?[.)]?$/i.test((q.text || '').trim()));
    const box = free.length === 1 ? free[0] : tag;
    if (box) opt.push({ c, k, box, tag: tag ? tag.text.trim().replace(/[().]/g, '').toLowerCase() : null });
  }
  if (opt.length < (sub ? 1 : 2)) return null;
  const hit = [];
  for (const l of String(text).split('\n')) {
    const m = l.match(/^\s*(?:[-*•✓✔☑]\s*)?(?:\(?([a-z])\s?[.)]\s*)?(.*?)\s*$/i), k = normT(m[2]);
    const o = opt.find((q) => k.length >= 3 && q.k === k && (!m[1] || !q.tag || q.tag === m[1].toLowerCase())) || opt.find((q) => k.length >= 12 && q.k.length >= 12 && (q.k.startsWith(k) || k.startsWith(q.k))) || (m[1] && !k ? opt.find((q) => q.tag === m[1].toLowerCase()) : null) || (page.ocr ? nearest(opt, k) : null);
    if (o && !hit.includes(o)) hit.push(o);
  }
  if (!hit.length || (hit.length === opt.length && !sub)) return null;
  // (Linien einer Zeichnung sehen aus wie Lücken: nur wenn jede Zeile der Antwort eine der Aussagen ist)
  if (region.kind === 'cloze' && hit.length !== String(text).split('\n').filter((l) => hasLetters(l)).length) return null;
  const pieces = hit.map((o, i) => {
    const b = o.box, r = Math.min(b.x1 - b.x0, b.y1 - b.y0, 16) / 2, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    return { text: 'x', strokes: cross({ x0: cx - r, x1: cx + r, y0: cy - r, y1: cy + r }, opts, i) };
  });
  const strokes = pieces.flatMap((q) => q.strokes);
  return { id: region.id, kind: 'checks', marked: hit.length, text, strokes, pieces, rows: [], lines: 0, cap: 99, overflow: false, missing: new Set(), bb: bbox(strokes) };
}

/**
 * Beschriftete Schreiblinien („Beobachtung: ____“, „Gegeben: ____“, „Antwort: ____“) im Bereich der Aufgabe und Zeilen
 * „Beobachtung: …“ in der Antwort: jeder Teil kommt auf seine Linie, die Beschriftung wird nicht noch einmal geschrieben.
 */
function labelledLines(sheet, analysis, pageIdx, region, text, opts, pending) {
  // (Linie rechts neben einer Frage: sieht aus wie eine Lücke, ist aber eine Schreibzeile)
  const asked = region.kind === 'cloze' && region.blanks.length >= 2 && region.blanks.every((b) => /\?\s*$/.test(b.left || '') && !hasLetters(b.right || ''));
  // (Skala eines Diagramms neben den Schreiblinien: „100 ____ a“ ist keine Lücke im Satz)
  const skala = region.kind === 'cloze' && region.blanks.length === 1 && !hasLetters(region.blanks[0].right || '') && /\d\s*$/.test(region.blanks[0].left || '') && (String(text).match(/^\s*\d{1,2}[.)]\s*\p{L}[^\n:]{3,40}:\s*\S/gmu) || []).length >= 2;
  if ((!asked && !skala && !['lines', 'free', 'box', 'cells'].includes(region.kind)) || region.fills) return null;
  const page = sheet.pages[pageIdx], F = pageFields(page);
  const here = analysis.anchors.filter((a) => a.page === pageIdx).map((a) => ({ ...a, y: page.lines[a.line].y0 })).sort((a, b) => a.y - b.y);
  const me = here.find((a) => a.id === region.id);
  if (!me) return null;
  const nx = here.find((a) => a.y > me.y + 2 && (me.sub ? true : a.main !== me.main));
  const y0 = me.y - 2, y1 = nx ? nx.y : page.hPt;
  const segs = F.segs.filter((s) => (s.kind === 'line' || (asked && s.kind === 'blank')) && s.y > y0 && s.y < y1 + 1).sort((a, b) => a.y - b.y || a.x0 - b.x0);
  if (asked) for (const l of page.lines) {
    const y = l.y1 - 0.22 * l.h;
    if (l.y0 > y0 && l.y0 < y1 && isWriteLine(l.text) && !segs.some((s) => Math.abs(s.y - y) < 5)) segs.push({ x0: l.x0, x1: l.x1, y, kind: 'line' });
  }
  segs.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const num = (t) => (String(t).match(/^\s*\(?(\d{1,2})\s*[.)]/) || [])[1] || '';
  const bare = (t) => String(t).replace(/^\s*\(?\d{1,2}\s*[.)]\s*/, '').replace(/\([^)]*\)/g, '').replace(/:\s*$/, '').trim();
  const endOf = (l) => (/[._…]{4,}\s*$/.test(l.text) ? (charsOf(l).filter((c) => !/[\s._…]/.test(c.ch)).pop() || { x: l.x1 }).x : l.x1);
  const print = page.lines.filter((l) => l.y0 > y0 - 1 && l.y0 < y1 && hasLetters(l.text) && !isWriteLine(l.text));
  // Felder: Linie mit Beschriftung und die unbeschrifteten Linien direkt darunter
  const groups = [];
  for (const s of segs) {
    let label = s.label && /:\s*$/.test(s.label) ? s.label : null, start = null;
    if (!label) {
      // „Antwort:“ steht als eigenes Textstück links neben der Linie
      const l = page.lines.find((q) => /^[^:]{3,30}:\s*$/.test(q.text) && q.x1 < s.x0 + 6 && q.x1 > s.x0 - 90 && q.y0 < s.y && q.y1 > s.y - 1.4 * q.h);
      if (l) label = l.text;
    }
    if (label) { groups.push({ label, n: num(label), k: bare(label), slots: [s] }); continue; }
    // gedruckter Satzanfang oder eine Frage links auf der Linie bzw. direkt darüber
    const left = print.filter((l) => endOf(l) < s.x0 + 8 && Math.abs(l.y1 - 0.22 * l.h - s.y) < 6).sort((a, b) => b.x1 - a.x1)[0];
    const g = groups[groups.length - 1], last = g && g.slots[g.slots.length - 1];
    const above = !left && print.filter((l) => l.y1 < s.y + 2 && l.y1 > s.y - 32 && l.x0 < s.x1 && l.x1 > s.x0 - 5 && (!last || l.y0 > last.y - 2)).sort((a, b) => b.y1 - a.y1)[0];
    start = left || above;
    if (start) { groups.push({ start: start.text.replace(/[._…]{4,}\s*$/, ''), k: normT(start.text), slots: [s] }); continue; }
    if (!g) continue;
    if (s.y - last.y < 34 && s.x0 < last.x1 && s.x1 > last.x0 && (g.start || s.x0 < g.slots[0].x1 - 40) && Math.abs(s.x1 - g.slots[0].x1) < 40 && !page.lines.some((l) => hasLetters(l.text) && l.y0 > last.y && l.y1 < s.y + 4 && l.x1 > s.x0 && l.x0 < s.x1)) g.slots.push(s);
  }
  const starts0 = groups.filter((g) => g.start);
  // „Antwort:“ ohne Linie (Rechenkästchen, freier Platz): rechts daneben schreiben
  for (const l of print) {
    if (!/^[^:]{3,30}:\s*$/.test(l.text) || /^\s*\(?(?:[a-z]|\d{1,2})\s*[.)]/i.test(l.text) || groups.some((g) => g.label && g.slots.some((s) => Math.abs(s.y - (l.y1 - 0.22 * l.h)) < 8 && s.x0 > l.x0))) continue;
    if (starts0.some((g) => g.start === l.text)) continue; // Linien darunter
    const y = l.y1 - 0.22 * l.h, xr = Math.min(freeRightOf(page.scan && page.scan.occ, l.x1 + 6, F.right, y - 4), F.right, ...print.filter((q) => q !== l && q.x0 > l.x1 && q.y0 < y && q.y1 > y - 8).map((q) => q.x0 - 4));
    if (xr - l.x1 > 120) groups.push({ label: l.text, n: num(l.text), k: bare(l.text), slots: [{ x0: l.x1 + 4, x1: xr, y }], open: true });
  }
  // Tabelle: nur richtig beschriftete Linien zählen, sonst wird die Tabelle gefüllt
  if (region.kind === 'cells') groups.splice(0, groups.length, ...groups.filter((g) => g.label && !g.open));
  if (!groups.length) return null;
  const ENUM = /^\s*(?:[-*•]\s+)?(?:\(?(?:[A-Za-z]|\d{1,2})[.)]\s+)?/;
  const stem = (w) => w.toLowerCase().slice(0, 6), content = (t) => String(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 5 || /^\d+$/.test(w)).map(stem);
  const starts = groups.filter((g) => g.start);
  const byStart = (ln) => {
    const t = ln.replace(ENUM, ''), k = normT(t);
    const g = starts.filter((q) => !q.used && q.k.length >= 2 && k.startsWith(q.k) && k.length > q.k.length).sort((a, b) => b.k.length - a.k.length || a.slots[0].y - b.slots[0].y)[0];
    if (g) {
      const w = t.split(/\s+/);
      let n = 1;
      while (n < w.length && normT(w.slice(0, n).join(' ')).length < g.k.length) n++;
      return normT(w.slice(0, n).join(' ')) === g.k ? { g, rest: w.slice(n).join(' '), strong: g.k.length >= 10 } : null;
    }
    // „Kältester Monat: Januar“ ↔ „Welches ist der kälteste Monat des Jahres?“
    const m = t.match(/^([^:]{4,40}):\s*(\S.*)$/), a = content(m ? m[1] : t);
    if (!a.length) return null;
    const r = starts.filter((q) => !q.used && content(q.start).length >= 2).map((q) => { const c = content(q.start); return { q, n: m ? a.filter((w) => c.includes(w)).length / a.length : c.filter((w) => a.includes(w)).length / Math.max(4, c.length) }; }).sort((x, y) => y.n - x.n);
    return r.length && r[0].n >= (m ? 1 : 0.5) && !(r[1] && r[1].n === r[0].n) ? { g: r[0].q, rest: m ? m[2] : t, strong: false } : null;
  };
  const items = [];
  const lead = [];
  let strong = 0, weak = 0;
  const bullets = String(text).split('\n').filter((l) => /^\s*[-*•]\s/.test(l)).length >= 2;
  for (const ln of String(text).split('\n')) {
    if (!ln.trim()) continue;
    // „Frage: Wie viel Geld …?“ steht schon auf dem Blatt
    if (/:/.test(ln) && normT(ln).length >= 12 && print.some((l) => normT(l.text) === normT(ln))) continue;
    const m = ln.match(/^\s*(?:[-*•]\s+)?(?:[AV]?\s?\d{1,2}[a-z]?\s*[–-]\s*)?((?:\d{1,2}[.)]\s*)?[^:]{3,46}?)\s*:\s*(.*)$/);
    const g = m && groups.find((q) => q.label && !q.used && (!q.n || !num(m[1]) || q.n === num(m[1])) && sameLabel(q.k, bare(m[1])));
    const st = !g && starts.length ? byStart(ln) : null;
    if (g) (g.used = true), strong++, items.push({ g, t: m[2] ? [m[2]] : [] });
    else if (st) (st.g.used = true), st.strong ? strong++ : weak++, items.push({ g: st.g, t: [st.rest] });
    else if (m && items.length && bare(m[1]).split(/\s+/).length <= 3 && /^\p{Lu}/u.test(bare(m[1]))) items.push({ g: null, t: [ln.trim()] });
    else if (items.length && /^\s*[-*•]\s/.test(ln) && bullets) items.push({ g: null, t: [ln.trim()] });
    else if (items.length) items[items.length - 1].t.push(ln.trim());
    else lead.push(ln.trim());
  }
  // kurze Satzanfänge („Das ____“) und ähnliche Fragen zählen nur gemeinsam
  if (!strong && weak < Math.max(2, 0.6 * starts.length)) return null;
  const hit = items.filter((q) => q.g && q.t.join('').trim());
  if (!hit.length) return null;
  const out = { id: region.id, kind: 'cells', text, strokes: [], rows: [], lines: 0, pieces: [], cap: 99, overflow: false, missing: new Set() };
  const add = (lay, t) => {
    out.strokes.push(...lay.strokes);
    out.rows.push(...lay.rows);
    out.pieces.push({ text: t, strokes: lay.strokes });
    out.cap = Math.min(out.cap, lay.cap || 99);
    lay.missing.forEach((c) => out.missing.add(c));
  };
  const usedY = new Set();
  hit.forEach((q, i) => {
    const slots = q.g.slots.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y }));
    slots.forEach((s) => usedY.add(s.y));
    const ys = slots.map((s) => s.y), pitch = pitchOf(ys);
    const r = { id: `${region.id}#${i}`, kind: 'lines', slots, pitch, baselines: ys, room: roomAbove(page, slots[0].x0, slots[0].x1, slots[0].y, 30), x: slots[0].x0, right: slots[0].x1, y0: slots[0].y - 20, y1: ys[ys.length - 1] + 3, zone: { y0, y1: ys[ys.length - 1] + 3 } };
    const t = q.t.join(' ');
    let lay = layoutAnswer(r, t, opts);
    if (lay && (lay.extraRows || unfit(page, lay))) {
      const alt = layoutAnswer(r, t, { ...opts, tight: true, letterSpacing: opts.letterSpacing * 0.85, wordSpacing: opts.wordSpacing * 0.8 });
      if (alt && !alt.extraRows) lay = alt;
      else if (alt) {
        // zu lang für die Linie(n): ganze Antwort an eine freie Stelle, Beschriftung dazu
        pending.push({ pageIdx, region: { ...r, id: `${region.id}#${i}`, tag: q.g.label ? `${region.id}) ${bare(q.g.label)}:` : `${region.id})` }, t, opts, keep: () => add(alt, t) });
        return;
      }
    }
    if (lay) add(lay, t);
  });
  // übrige Teile („Rechnung: …“): auf die freien Linien/Kästchen der Aufgabe
  const rest = [...lead.filter((l) => !CHAT_LINE(l)), ...items.filter((q) => !q.g).map((q) => q.t.join('\n'))].join('\n');
  if (rest) {
    const free = clearSlots(page, region.slots || []).filter((s) => ![...usedY].some((y) => Math.abs(y - s.y) < 4 && segs.some((q) => Math.abs(q.y - y) < 1 && q.x0 < s.x1 && q.x1 > s.x0)));
    const r = region.kind === 'lines' ? (free.length ? { ...region, slots: free, baselines: free.map((s) => s.y) } : null) : region;
    const lay = r && !asked && layoutAnswer(r, rest, opts);
    if (lay && !unfit(page, lay)) add(lay, rest);
    else pending.push({ pageIdx, region: { ...region, id: `${region.id}#r`, tag: `${region.id})` }, t: rest, opts });
  }
  if (!out.strokes.length) return out.pieces.length || pending.length ? { ...out, cap: null, bb: null, strokes: [], pieces: [] } : null;
  return { ...out, lines: out.rows.length, bb: bbox(out.strokes) };
}

/** Bringt Antworten ohne Platz an der Aufgabe (Zeilenende zu schmal, nichts frei) mit Nummer in einen freien Bereich der Seite. */
function relocatePending(sheet, out, pending) {
  const pools = new Map();
  const done = [], gone = [];
  const mainId = (id) => String(id).split('#')[0];
  for (const { pageIdx, region, t, opts, keep, drop } of pending) {
    const page = sheet.pages[pageIdx];
    if (!pools.has(pageIdx)) {
      const lx = page.lines.length ? Math.min(...page.lines.map((l) => l.x0)) : 30;
      const F = pageFields(page);
      const x = Math.max(14, Math.min(lx, page.wPt * 0.25)), right = page.wPt - 14;
      let rs = freeRects(page, F, x, right, 8, page.hPt - 8);
      if (!rs.length && page.scan) rs = freeRects(page, F, x, right, 8, page.hPt - 8, true);
      // schon geschriebene Antworten dieser Seite sperren
      const bbs = [...out.layouts.values()].filter((l) => l.page === pageIdx && l.bb && !pending.some((q) => q.region.id === l.id)).map((l) => ({ y0: l.bb.y0 * PT_MM - 2, y1: l.bb.y1 * PT_MM + 3 }));
      // Antwortfelder der anderen Aufgaben (Linien, Kästen, Lücken) sind nicht frei
      for (const r of out.regions[pageIdx] || []) {
        if (r.done || pending.some((q) => q.region.id === r.id) || r.y1 == null || r.y0 == null || !(r.y1 > r.y0)) continue;
        if (r.kind === 'free' && !(r.rects && r.rects.length && r.y1 - r.y0 > 6)) continue;
        bbs.push({ y0: r.y0 - 2, y1: r.y1 + 2 });
      }
      let cur = rs;
      for (const b of bbs) {
        const nx = [];
        for (const r of cur) {
          if (b.y1 <= r.y0 || b.y0 >= r.y1) nx.push(r);
          else {
            if (b.y0 - r.y0 >= 16) nx.push({ ...r, y1: b.y0 });
            if (r.y1 - b.y1 >= 16) nx.push({ ...r, y0: b.y1 });
          }
        }
        cur = nx;
      }
      pools.set(pageIdx, cur);
    }
    const pool = pools.get(pageIdx);
    const order = pool.map((r, i) => [r, i]).sort((a, b) => (b[0].x1 - b[0].x0) * (b[0].y1 - b[0].y0) - (a[0].x1 - a[0].x0) * (a[0].y1 - a[0].y0));
    for (const [r, i] of order.slice(0, 3)) {
      const reg = { ...region, kind: 'free', rowEnd: false, noRoom: false, rects: [r], x: r.x0, right: r.x1, y0: r.y0, y1: r.y1, qBottom: r.y0 };
      const lay = layoutAnswer(reg, `${region.tag || `${region.id})`} ${t}`, opts);
      if (!lay || lay.overflow || shredded(lay) || onPrint(page, lay.strokes) > 0.03) continue;
      lay.page = pageIdx;
      lay.moved = true;
      const usedY = lay.bb.y1 * PT_MM + 3;
      pool.splice(i, 1);
      if (r.y1 - usedY >= 16) pool.push({ ...r, y0: usedY });
      out.layouts.set(region.id, lay);
      done.push(region.id);
      break;
    }
    if (done.includes(region.id)) continue;
    if (keep) keep();
    if (drop) out.layouts.delete(region.id), gone.push(region.id);
  }
  // Beschriftete Felder, deren Teil doch auf der Linie bleibt: Rahmen neu bestimmen; leere Einträge weg
  for (const [id, l] of out.layouts) {
    if (l.bb === null && !l.strokes.length) out.layouts.delete(id);
    else if (pending.some((q) => mainId(q.region.id) === id && q.keep)) l.bb = bbox(l.strokes);
  }
  const nice = (ids) => [...new Set(ids.map(mainId))];
  const stay = nice(pending.map((q) => q.region.id).filter((id) => !done.includes(id) && !gone.includes(id)));
  if (gone.length) out.notes.push(`Für Aufgabe ${nice(gone).join(', ')} gibt es auf der Seite keinen Platz. Der Text wurde nicht geschrieben.`);
  if (stay.length) out.notes.push(`Für Aufgabe ${stay.join(', ')} ist auf dem Blatt wenig Platz. Die Schrift wurde verkleinert, schieb den Text bei Bedarf (✋ Verschieben).`);
  if (done.length) out.notes.push(`Für Aufgabe ${nice(done).join(', ')} ist neben der Aufgabe kein Platz. Die Antwort steht mit Nummer an einer freien Stelle der Seite (✋ Verschieben).`);
}

/**
 * Tabellen nur aus Schreiblinien (ohne Kästen): Linien in mindestens zwei Spalten und drei Zeilen, darüber die Spaltenköpfe
 * → Zellen wie bei echten Tabellen (cell.y = Schreiblinie).
 */
export function lineTables(page) {
  if (page._lineTables) return page._lineTables;
  const segs = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 40);
  const rows = [];
  for (const s of segs) {
    const r = rows.find((q) => Math.abs(q.y - s.y) < 5);
    if (r) r.segs.push(s);
    else rows.push({ y: s.y, segs: [s] });
  }
  // Zeilen mit gleichen Spaltenanfängen gehören zusammen (auf einzelnen Linien steht schon ein gedrucktes Beispiel, die fehlen in segs)
  const out = [];
  let cur = null;
  for (const r of rows) {
    const near = (q) => cur.cols.find((c) => Math.abs(c.x0 - q.x0) < 12);
    const hit = cur ? r.segs.filter(near).length : 0;
    if (cur && (r.segs.length >= 2 || cur.cols.length === 1) && r.y - cur.rows[cur.rows.length - 1].y < 75 && hit >= 1 && hit >= r.segs.length - 1 && cur.cols.length + r.segs.length - hit <= 6) {
      cur.rows.push(r);
      for (const q of r.segs) { const c = near(q); if (c) c.x1 = Math.max(c.x1, q.x1); else cur.cols.push({ x0: q.x0, x1: q.x1 }); }
    } else out.push((cur = { rows: [r], cols: r.segs.map((q) => ({ x0: q.x0, x1: q.x1 })) }));
  }
  const res = [];
  for (const { rows: g, cols } of out) {
    if (g.length < 3) continue;
    const base = cols.sort((a, b) => a.x0 - b.x0);
    if (base.some((c, i) => i && base[i - 1].x1 > c.x0 + 6)) continue; // überlappende Linien: keine Spalten
    const pitch = median(g.slice(1).map((r, i) => r.y - g[i].y));
    const textIn = (x0, x1, y0, y1) => page.lines.flatMap((l) => (l.parts && l.parts.length ? l.parts.map((q) => ({ str: q.str, x0: q.x0, x1: q.x1, y: ((q.y0 ?? l.y0) + (q.y1 ?? l.y1)) / 2 })) : [{ str: l.text, x0: l.x0, x1: l.x1, y: (l.y0 + l.y1) / 2 }])).filter((q) => (q.x0 + q.x1) / 2 > x0 && (q.x0 + q.x1) / 2 < x1 && q.y > y0 && q.y < y1 && !/^[\s_.…]+$/.test(q.str)).sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x0 - b.x0 : a.y - b.y)).map((q) => q.str).join(' ').replace(/\s+/g, ' ').trim();
    const cells = [];
    const h = Math.min(pitch, 40);
    base.forEach((b, i) => {
      const x1 = i + 1 < base.length ? base[i + 1].x0 - 4 : Math.max(b.x1, b.x0 + 60);
      const head = textIn(b.x0 - 12, x1, g[0].y - h - 45, g[0].y - Math.min(h, 24));
      if (head) cells.push({ x0: b.x0, x1: b.x1, y0: g[0].y - h - 45, y1: g[0].y - h, w: b.x1 - b.x0, h: 30, empty: false, text: head, ptext: head });
    });
    for (const r of g) for (const s of r.segs) {
      const t = textIn(s.x0 - 3, s.x1 + 3, s.y - Math.min(h * 0.8, 18), s.y + 3);
      cells.push({ x0: s.x0, x1: s.x1, y0: r.y - h, y1: r.y, w: s.x1 - s.x0, h, empty: !t, text: t, ptext: t, y: s.y, seg: s });
    }
    for (const r of g) for (const c of base) {
      if (r.segs.some((s) => Math.abs(s.x0 - c.x0) < 12)) continue;
      const t = textIn(c.x0 - 3, c.x1 + 3, r.y - Math.min(h * 0.8, 24), r.y + 6);
      if (t) cells.push({ x0: c.x0, x1: c.x1, y0: r.y - h, y1: r.y, w: c.x1 - c.x0, h, empty: false, text: t, ptext: t });
    }
    let labels = 0;
    for (const r of g) {
      const t = textIn(base.length === 1 ? base[0].x0 - 50 : 0, base[0].x0 - 3, r.y - h * 0.8, r.y + 3);
      if (t && t.length < 60) labels++;
      if (t && t.length < 60) cells.push({ x0: 0, x1: base[0].x0 - 3, y0: r.y - h, y1: r.y, w: 50, h, empty: false, text: t, ptext: t });
    }
    if (base.length === 1 && labels < Math.max(3, g.length * 0.7)) continue;
    if (cells.some((c) => c.empty) && cells.some((c) => !c.empty)) res.push(cells);
  }
  return (page._lineTables = res);
}

/** Kreuzworträtsel: Gitter aus dem Bild, Wörter über Länge, Kreuzungen und Nummern einpassen (siehe ws-cross.js) */
function crosswords(sheet, raw) {
  const ans = crossAnswers(raw), out = [];
  if (ans.length < 3) return out;
  const grids = sheet.pages.reduce((n, p) => n + new Set(((p.scan && p.scan.cross) || []).map((c) => c.grid)).size, 0);
  // Mehrere Rätsel: Wörter des einen passen manchmal auch ins andere. Was beim ersten Durchgang offen bleibt, wird mit den übrigen Wörtern noch einmal versucht.
  const done = new Set();
  for (let n = 0, again = true; again && n < grids; n++) {
    again = false;
    sheet.pages.forEach((page, pi) => {
      const all = (page.scan && page.scan.cross) || [];
      for (const g of new Set(all.map((c) => c.grid))) {
        if (done.has(`${pi}|${g}`)) continue;
        const cells = all.filter((c) => c.grid === g).map((c) => ({ ...c, w: c.x1 - c.x0, h: c.y1 - c.y0, empty: true, table: true, text: '' }));
        const labels = page.lines.flatMap((l) => (l.parts && l.parts.length ? l.parts : [{ str: l.text, x0: l.x0, x1: l.x1 }]).map((q) => ({ m: String(q.str).trim().match(/^\(?(\d{1,2}|[a-z])[).:]?$/i), x0: q.x0, x1: q.x1, y0: l.y0, y1: l.y1 }))).filter((q) => q.m).map((q) => ({ ...q, id: q.m[1].toLowerCase() }));
        const r = solveCrossword(cells, ans.filter((a) => !out.some((o) => o.lines.includes(a.li))), labels, grids > 1);
        if (!r) continue;
        done.add(`${pi}|${g}`);
        again = true;
        // klein gedruckte Nummer oben links im Kästchen: der Buchstabe rückt etwas nach unten rechts
        for (const c of cells) c.num = occCount(page.scan.dark, c.x0 + 2.5, c.y0 + 2.5, c.x0 + 0.5 * c.w, c.y0 + 0.5 * c.h) > 2;
        out.push({ page: pi, letters: r.letters, lines: r.words.map((a) => a.li), open: [] });
      }
    });
  }
  // Was in keinem der Rätsel einen Platz fand, wird einmal gemeldet (nicht schon beim ersten: es kann zum nächsten gehören)
  if (out.length) {
    const last = out[out.length - 1], rest = ans.filter((a) => !out.some((o) => o.lines.includes(a.li)));
    last.open = rest.map((a) => a.w);
    last.lines = [...last.lines, ...rest.map((a) => a.li)];
  }
  return out;
}

/** Abbildung beschriften: so viele Schreibkästchen (Lineatur, frei im Bild) auf der Seite wie Wörter in einer Aufzählung → von oben nach unten */
function pictureLabels(sheet, analysis, raw) {
  const lists = String(raw).replace(/\r/g, '').split('\n').map((l, i) => ({ i, w: stripMd(l).replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').replace(/^.{0,60}?:\s*/, '').replace(/^[^,;]{0,40}?\b(?:unten|rechts|links|oben)\s+(?=\p{Lu}\p{Ll}+[,;])/u, '').replace(/[.\s]+$/, '').split(/\s*[,;]\s*/).filter(Boolean) })).filter((q) => q.w.length >= 3 && q.w.every((w) => w.split(/\s+/).length <= 3));
  const out = [];
  sheet.pages.forEach((page, pi) => {
    // freistehende leere Kästen an einer Abbildung (Beschriftungsfelder)
    const free = pageFields(page).cells.filter((c) => c.empty && !c.table && !c.check && !c.ring && !c.glyph && c.x1 - c.x0 >= 34 && c.x1 - c.x0 < 0.4 * page.wPt && c.y1 - c.y0 >= 12 && c.y1 - c.y0 < 60);
    const lb = lineBoxes(page).filter((b) => !b.inline);
    const bx = (lb.length >= 3 ? lb : free.map((c) => ({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, y: (c.y0 + c.y1) / 2 + 4, cell: c }))).sort((a, b) => (Math.abs(a.y - b.y) < 8 ? a.x0 - b.x0 : a.y - b.y));
    // ein Kasten, dessen Rand in der Abbildung verschwindet: obere und linke Kante beginnen in derselben Ecke
    if (lb.length < 3 && free.length >= 3 && page.scan && lists.some((o) => o.w.length > free.length && o.w.length <= free.length + 2)) {
      const h = median(free.map((c) => c.y1 - c.y0));
      for (const t of page.scan.hsegs) {
        if (t.x1 - t.x0 < 34 || t.x1 - t.x0 > 0.4 * page.wPt || pageFields(page).cells.some((c) => Math.min(c.x1, t.x1) - Math.max(c.x0, t.x0) > 10 && t.y > c.y0 - 3 && t.y < c.y1 + 3 && c.x1 - c.x0 < 0.6 * page.wPt)) continue;
        const v = (page.scan.vsegs || []).find((q) => Math.abs(q.x - t.x0) < 3 && Math.abs(q.y0 - t.y) < 3 && q.y1 - q.y0 >= 0.8 * h && q.y1 - q.y0 < 90);
        if (!v || page.lines.some((l) => l.x0 < t.x1 && l.x1 > t.x0 && l.y0 < v.y1 && l.y1 > t.y)) continue;
        const cell = { x0: t.x0, x1: t.x1, y0: t.y, y1: v.y1, w: t.x1 - t.x0, h: v.y1 - t.y, empty: true, text: '' };
        bx.push({ x0: cell.x0, x1: cell.x1, y0: cell.y0, y1: cell.y1, y: (cell.y0 + cell.y1) / 2 + 4, cell });
      }
      bx.sort((a, b) => (Math.abs(a.y - b.y) < 8 ? a.x0 - b.x0 : a.y - b.y));
    }
    if (bx.length < 3) return;
    // Aufgaben zwischen den Kästchen: normale Schreibzeilen, keine Abbildung
    if (lb.length >= 3 && (analysis.anchors || []).some((a) => a.page === pi && page.lines[a.line].y0 > bx[0].y && page.lines[a.line].y1 < bx[bx.length - 1].y)) return;
    if (new Set(bx.map((b) => Math.round(b.x0 / 12))).size < 2) return; // alle untereinander: Schreibzeilen
    // (stehen die Wörter auf der Seite – Wortkasten, Text –, gehört die Aufzählung hierher)
    const text = page.lines.map((l) => l.text).join(' ').toLowerCase();
    const q = lists.filter((o) => !o.used && o.w.length === bx.length).map((o) => ({ o, n: o.w.filter((w) => text.includes(w.toLowerCase())).length })).sort((a, b) => b.n - a.n).map((r) => r.o)[0];
    if (!q) return;
    q.used = true;
    const cells = bx.map((b) => b.cell || ({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, w: b.x1 - b.x0, h: b.y - b.y0 + 4, empty: true, text: '', y: b.y, seg: b }));
    out.push({ page: pi, cells, fills: cells.map((cell, i) => ({ cell, value: q.w[i] })), lines: [q.i] });
  });
  return out;
}

/**
 * „EXERCISE 3“ und darunter 1) … 8) – auf dem Blatt wie in der Antwort: die Nummern der Liste sind keine Aufgabennummern.
 * Gleiche Überschrift + gleiche Listennummer → das eine Feld (Lücke, Linie, Kästchen) in dieser Zeile.
 */
function sectionLists(sheet, analysis, raw) {
  const HEAD = new RegExp(`^\\s*(?:${WORD}\\s*(\\d{1,2}(?:\\.\\d{1,2})?)(?!\\d)\\s*([a-z](?![\\p{L}\\p{N}]))?|(\\d{1,2})\\s?([a-z])(?=[).:\\s]|$))`, 'iu');
  const ITEM = /^\s*\(?(\d{1,2}|[a-z])\s?[.)](?!\d)\s*(.*)$/;
  const keyOf = (t) => { const m = String(t).match(HEAD); return m ? `${(m[1] || m[3]).replace(/^0/, '')}${(m[2] || m[4] || '').toLowerCase()}` : null; };
  const ord = (x) => (/\d/.test(x) ? +x : x.charCodeAt(0) - 96);
  // Antwort: Abschnitte mit Liste (Überschrift mit Nummer oder ein Wort, das auch auf dem Blatt über der Liste steht: „FRIGHTEN“)
  const secs = [], rawLines = String(raw).replace(/\r/g, '').split('\n');
  const wk = (t) => String(t).replace(/[:*#]/g, '').trim().toLowerCase();
  rawLines.forEach((l0, i) => {
    const l = stripMd(l0), k = keyOf(l);
    const nx = rawLines.slice(i + 1).find((q) => q.trim());
    if (!k && nx && ITEM.test(stripMd(nx)) && !ITEM.test(l) && /^\p{L}[\p{L} -]{2,30}:?$/u.test(l.trim()) && l.trim().split(/\s+/).length <= 3) return secs.push({ k: `w:${wk(l)}`, items: [] });
    if (k && (/^\s*(?:#|\*\*|__)/.test(l0) || new RegExp(`^\\s*${WORD}`, 'i').test(l))) return secs.push({ k, items: [] });
    const m = l.match(ITEM), s = secs[secs.length - 1];
    if (!m || !s || !m[2].trim()) return;
    const letter = !/\d/.test(m[1]);
    if (s.items.length && s.items[0].letter !== letter) return;
    s.items.push({ n: ord(m[1]), letter, v: m[2].trim().replace(/(\S)\s+\([^()]*(?:→|->|:)[^()]*\)$/, '$1'), i }); // „sprichst (sprechen: e → i)“
  });
  const good = secs.filter((s) => s.items.length >= (s.k.startsWith('w:') ? 2 : 3) && s.items.every((q, j) => (q.v.split(/\s+/).length <= 14 || /=/.test(q.v)) && (!j || q.n > s.items[j - 1].n)));
  if (!good.length) return [];
  const known = new Set(analysis.anchors.map((a) => a.id));
  const out = [];
  sheet.pages.forEach((page, pi) => {
    const F = pageFields(page);
    const heads = [];
    page.lines.forEach((l) => { const k = keyOf(l.text); if (k) return heads.push({ k, y: l.y0 }); const w = good.find((q) => q.k.startsWith('w:') && new RegExp(`^${q.k.slice(2)}(?![\\p{L}\\p{N}])`, 'iu').test(l.text.trim())); if (w) heads.push({ k: w.k, y: l.y0 }); });
    heads.sort((a, b) => a.y - b.y);
    heads.forEach((h, hi) => {
      const sec = good.find((s) => !s.used && s.k === h.k);
      if (!sec) return;
      const letter = sec.items[0].letter;
      if (sec.items.every((q) => known.has(letter ? `${h.k}${String.fromCharCode(96 + q.n)}` : `${h.k}.${q.n}`))) return; // eigene Aufgabennummern
      const yEnd = (heads.slice(hi + 1).find((q) => q.y > h.y + 4) || { y: page.hPt }).y;
      const its = [];
      let last = 0;
      for (const l of page.lines.filter((q) => q.y0 > h.y + 2 && q.y0 < yEnd).sort((a, b) => a.y0 - b.y0)) {
        const m = l.text.match(ITEM) || (/^\s*\d{1,2}\s*$/.test(l.text) && [0, l.text.trim()]) || l.text.match(/^\s*(\d{1,2})\s+(?=\p{Lu})/u);
        if (m && /\d/.test(m[1]) === !letter && ord(m[1]) > last && ord(m[1]) <= last + 2) (last = ord(m[1])), its.push({ l, n: last });
      }
      // mehrere Spalten nebeneinander („a) … e) …“): die Nummern reihen sich spaltenweise
      if (sec.items.some((q) => !its.some((t) => t.n === q.n))) {
        const all = page.lines.filter((q) => q.y0 > h.y + 2 && q.y0 < yEnd).map((l) => ({ l, m: l.text.match(ITEM) })).filter((q) => q.m && /\d/.test(q.m[1]) === !letter).map(({ l, m }) => ({ l, n: ord(m[1]) }));
        if (new Set(all.map((q) => q.n)).size === all.length && sec.items.every((q) => all.some((t) => t.n === q.n))) its.splice(0, its.length, ...all.sort((a, b) => a.n - b.n));
      }
      if (sec.items.filter((q) => its.some((t) => t.n === q.n)).length < sec.items.length * 0.8) return;
      const fields = its.map(({ l }, j) => {
        const below = its.map((q) => q.l).filter((q) => q.y0 > l.y1 - 2 && Math.abs(q.x0 - l.x0) < 14).sort((a, b) => a.y0 - b.y0)[0];
        const y1 = below ? below.y0 : Math.min(yEnd, l.y1 + 3 * l.h);
        const xr = Math.min(Math.max(F.right + 4, Math.min(page.wPt - 34, l.x1 + 70)), ...its.map((q) => q.l).filter((q) => q.x0 > l.x1 && q.y0 < l.y1 && q.y1 > l.y0).map((q) => q.x0 - 6));
        const bl = F.segs.filter((s) => s.kind === 'blank' && s.y > l.y0 && s.y < y1 + 2 && s.x0 > l.x0 - 4 && s.x0 < xr);
        if (bl.length) return bl.length === 1 ? { x0: bl[0].x0, x1: bl[0].x1, y0: bl[0].y - 14, y1: bl[0].y, y: bl[0].y, seg: bl[0] } : null;
        const cy = (l.y0 + l.y1) / 2;
        const cs = F.cells.filter((c) => !(c.text || '').trim() && c.y0 < cy && c.y1 > cy && c.x1 - c.x0 > 9 && (c.x0 > l.x1 - 4 || c.x1 < l.x0 + 4));
        if (cs.length) return cs.length === 1 ? cs[0] : { cols: cs };
        // offene Kästchenreihe rechts: Linie unter der Zeile
        const ls = F.segs.filter((s) => s.kind === 'line' && (s.x0 > l.x1 || (s.x0 > l.x0 && /[_.…]{5,}\s*$/.test(l.text))) && s.y > cy && s.y < l.y1 + 1.1 * l.h).sort((a, b) => a.y - b.y);
        if (ls[0]) return { x0: ls[0].x0, x1: ls[0].x1, y0: ls[0].y - 18, y1: ls[0].y, y: ls[0].y, seg: ls[0] };
        // Rechnung „a) 7 − 2 =“ ohne Linie: der freie Platz hinter dem Gleichheitszeichen
        const y = l.y1 - 0.22 * l.h, free = Math.min(xr, freeRightOf(page.scan && page.scan.occ, l.x1 + 6, xr, y - 4));
        if (/=\s*$/.test(l.text) && free - l.x1 > 34) { const sg = { x0: l.x1 + 3, x1: free, y: y + 2 }; return { ...sg, y0: sg.y - 18, y1: sg.y, seg: sg, calc: true }; }
        return null;
      });
      if (fields.filter((f) => f && f.cols).length >= 2) fields.forEach((f, j) => { if (f && !f.cols && !f.seg) fields[j] = { cols: [f] }; });
      // mehrere Spalten zum Ankreuzen: die Antwort nennt die Spaltenüberschrift
      const headOf = (c) => normT(F.cells.filter((d) => d.y1 <= c.y0 + 3 && Math.min(d.x1, c.x1) - Math.max(d.x0, c.x0) > 0.7 * (c.x1 - c.x0)).map((d) => ({ y: d.y0, t: textIn(page, d) })).filter((d) => normT(d.t).length >= 3).sort((a, b) => a.y - b.y).map((d) => d.t)[0]);
      const fieldOf = (q) => {
        const f = fields[its.findIndex((t) => t.n === q.n)];
        if (!f) return null;
        if (f.cols) { const c = f.cols.find((d) => normT(q.v).length >= 3 && headOf(d) === normT(q.v)); return c ? (q.tick = true, c) : null; }
        return q.v.split(/\s+/).length > 6 && !f.calc && f.x1 - f.x0 < 110 ? null : f;
      };
      const hit = sec.items.filter(fieldOf);
      if (hit.length < sec.items.length * 0.7) return;
      sec.used = true;
      // (als Beispiel schon vorgedruckt: Satz oder Kreuz in dieser Zeile)
      const given = sec.items.filter((q) => { const t = its.find((o) => o.n === q.n); return !hit.includes(q) && t && (normT(t.l.text).includes(normT(q.v)) || hit.filter((o) => o.tick).length >= 2); });
      const used = [...new Set(hit.map(fieldOf))];
      const cells = used.map((f) => (f.seg ? { ...f, w: f.x1 - f.x0, h: f.y1 - f.y0, empty: true, text: '' } : f));
      const cellOf = new Map(used.map((f, j) => [f, cells[j]]));
      out.push({ page: pi, cells, fills: hit.map((q) => ({ cell: cellOf.get(fieldOf(q)), value: q.tick ? 'x' : fieldOf(q).calc && /=\s*\S/.test(q.v) ? q.v.replace(/^.*[=≈]\s*(?=\S)/, '') : q.v })), lines: [...hit, ...given].map((q) => q.i) });
    });
  });
  return out;
}

/**
 * „Verbinde …“ / „Connect …“: „Is Sally nice? → Yes, she is.“ oder „a – 2“ – beide Teile stehen schon auf dem Blatt,
 * dazwischen kommt ein Strich statt noch einmal der Text.
 */
function connections(sheet, raw) {
  const pairs = [];
  String(raw).replace(/\r/g, '').split('\n').forEach((l0, i) => {
    const l = stripMd(l0).trim();
    const m = l.match(/^(?:\(?([a-z]|\d{1,2})[.)]\s*)?(\S.{2,}?)\s*(?:→|->|⟶|=>|–|—)\s*(\S.{2,})$/) || l.match(/^()\(?([a-z]|\d{1,2})[.)]?\s*(?:→|->|⟶|=>|–|—|-|:)\s*\(?([a-z]|\d{1,2})[.)]?$/i);
    if (m) pairs.push({ i, a: m[2], b: m[3] });
  });
  if (pairs.length < 3) return [];
  const tag = (t) => (String(t).match(/^\s*\(?([A-Za-z]|\d{1,2})[.)]\s/) || [])[1];
  const core = (t) => normT(String(t).replace(/^\s*\(?(?:[A-Za-z]|\d{1,2})[.)]\s+/, ''));
  const out = [];
  sheet.pages.forEach((page, pi) => {
    const task = page.lines.find((l) => /\bverbinde|\bconnect the|\bdraw (?:a )?lines?|\bmatch the|mit (?:einer )?linien?\b/i.test(l.text));
    if (!task) return;
    const cells = pageFields(page).cells.filter((c) => (c.text || '').trim() && c.y0 > task.y0);
    const parts = page.lines.filter((l) => l.y0 > task.y0).flatMap((l) => (l.parts && l.parts.length ? l.parts.map((q) => ({ x0: q.x0, x1: q.x1, y0: l.y0, y1: l.y1, text: q.str })) : [{ x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1, text: l.text }]));
    // Foto: jedes Wort ist ein eigenes Stück – je Zelle zusammensetzen, sonst nach Abstand („a. therefore (A)   b. in fact (F)“)
    const groups = [];
    if (page.ocr) {
      for (const c of cells) {
        const w = parts.filter((q) => (q.x0 + q.x1) / 2 > c.x0 && (q.x0 + q.x1) / 2 < c.x1 && (q.y0 + q.y1) / 2 > c.y0 && (q.y0 + q.y1) / 2 < c.y1);
        if (w.length) groups.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, text: w.map((q) => q.text).join(' ') });
      }
      for (const l of page.lines.filter((q) => q.y0 > task.y0 && q.parts && q.parts.length > 1)) {
        let g = null;
        for (const q of [...l.parts].sort((u, v) => u.x0 - v.x0)) {
          if (g && q.x0 - g.x1 < 0.8 * l.h) (g.text += ' ' + q.str), (g.x1 = Math.max(g.x1, q.x1));
          else groups.push((g = { x0: q.x0, x1: q.x1, y0: l.y0, y1: l.y1, text: q.str }));
        }
      }
    }
    const els = [...groups, ...cells.map((c) => ({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, text: c.text })), ...parts];
    const find = (t) => { const k = core(t); return /^(?:[a-z]|\d{1,2})$/i.test(t) ? els.find((e) => String(tag(e.text) || '').toLowerCase() === t.toLowerCase()) : els.find((e) => k.length >= 3 && core(e.text) === k); };
    const got = pairs.filter((q) => !q.used).map((q) => ({ q, a: find(q.a), b: find(q.b) })).filter((r) => r.a && r.b && r.a !== r.b);
    if (got.length < 3) return;
    const lines = got.map(({ q, a, b }) => {
      const [l, r] = a.x1 <= b.x0 + 2 ? [a, b] : b.x1 <= a.x0 + 2 ? [b, a] : [null, null];
      const [t, u] = a.y1 <= b.y0 + 2 ? [a, b] : b.y1 <= a.y0 + 2 ? [b, a] : [null, null];
      const cx = (e) => (e.x0 + e.x1) / 2, cy = (e) => (e.y0 + e.y1) / 2;
      return { q, side: l && [l.x1 + 1, cy(l), r.x0 - 1, cy(r)], down: t && [cx(t), t.y1 + 1, cx(u), u.y0 - 1] };
    });
    // Spalten nebeneinander (Strich von Rand zu Rand) oder Reihen untereinander
    const L = got.map((r) => Math.max(Math.min(r.a.x1, r.b.x1))), sideBySide = lines.every((q) => q.side) && Math.max(...L) <= Math.min(...got.map((r) => Math.max(r.a.x0, r.b.x0))) + 2;
    if (!sideBySide && !lines.every((q) => q.down)) return;
    got.forEach(({ q }) => (q.used = true));
    out.push({ page: pi, segs: lines.map((q) => (sideBySide ? q.side : q.down)), lines: got.map(({ q }) => q.i), text: got.map(({ q }) => `${q.a} → ${q.b}`) });
  });
  return out;
}

/**
 * „- Pferd: das, ein / - Hund: der, ein …“ und auf dem Blatt eine Linie je Abbildung (mindestens zwei Spalten): je Zeile eine Linie in
 * Lesereihenfolge. Steht auf einer Linie schon ein Beispiel, das der Liste entspricht, wird diese Zeile übersprungen.
 */
function pictureLines(sheet, analysis, raw) {
  const lists = [];
  String(raw).replace(/\r/g, '').split('\n').forEach((l, i) => {
    const m = stripMd(l).match(/^\s*(?:[-*•]|\d{1,2}[.)])\s+([^:]{2,30}):\s*(\S.{0,40})$/), c = lists[lists.length - 1];
    if (!m) return;
    if (c && c.end === i - 1) c.push({ k: m[1], v: m[2], i }), (c.end = i);
    else lists.push(Object.assign([{ k: m[1], v: m[2], i }], { end: i }));
  });
  const out = [];
  for (const list of lists.filter((q) => q.length >= 4)) sheet.pages.some((page, pi) => {
    const flat = page.lines.map((l) => normT(l.text));
    if (list.filter((q) => flat.some((t) => t.includes(normT(q.k)))).length > list.length / 2) return false; // Beschriftung gedruckt: andere Regeln
    for (const r of analysis.regions[pi] || []) {
      if (r.kind !== 'lines' || !r.zone) continue;
      const sg = page.scan ? page.scan.hsegs.filter((h) => h.y > r.zone.y0 && h.y < r.zone.y1 && h.x1 - h.x0 > 70 && h.x1 - h.x0 < 0.45 * page.wPt && roomAbove(page, h.x0 + 4, h.x1 - 14, h.y, 12) >= 0) : [];
      const w = median(sg.map((q) => q.x1 - q.x0));
      const rows = sg.filter((q) => Math.abs(q.x1 - q.x0 - w) < 0.25 * w).sort((a, b) => (Math.abs(a.y - b.y) < 10 ? a.x0 - b.x0 : a.y - b.y));
      if (rows.length !== list.length || new Set(rows.map((q) => Math.round(q.x0 / 30))).size < 2) continue;
      const text = rows.map((q) => page.lines.filter((l) => l.x0 > q.x0 - 5 && l.x0 < q.x1 && l.y1 > q.y - 12 && l.y1 < q.y + 9 && hasLetters(l.text)).map((l) => normT(l.text)).join(''));
      if (text.some((t, i) => t && t !== normT(list[i].v))) continue;
      const cells = rows.map((q) => ({ x0: q.x0, x1: q.x1, y0: q.y - 20, y1: q.y, w: q.x1 - q.x0, h: 20, empty: true, text: '', y: q.y, seg: q }));
      out.push({ page: pi, cells: cells.filter((_, i) => !text[i]), fills: cells.map((cell, i) => ({ cell, value: list[i].v })).filter((_, i) => !text[i]), lines: list.map((q) => q.i) });
      return true;
    }
    return false;
  });
  return out;
}

/** Tabelle mit Überschrift und einer einzigen großen Zelle je Spalte („Wörter mit offener Silbe | …“): die Spalten der Antwort untereinander hinein */
function tallColumns(sheet, raw) {
  const lines = String(raw).replace(/\r/g, '').split('\n'), T = [];
  for (let i = 0; i < lines.length; i++) {
    const c = T[T.length - 1];
    if (!/^\s*\|/.test(lines[i])) continue;
    const row = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((q) => stripMd(q).trim());
    if (/^[\s:|-]+$/.test(lines[i])) { if (c) c.lines.push(i); continue; }
    if (c && c.end === i - 1 - (/^[\s:|-]+$/.test(lines[i - 1] || 'x') ? 1 : 0)) c.rows.push(row), c.lines.push(i), (c.end = i);
    else T.push({ rows: [row], lines: [i], end: i });
  }
  const out = [];
  for (const t of T.filter((q) => q.rows.length >= 3 && q.rows[0].length >= 2)) sheet.pages.some((page, pi) => {
    const cells = pageFields(page).cells.filter((c) => c.y1 - c.y0 > 60 && c.x1 - c.x0 > 70).map((c) => ({ c, ls: page.lines.filter((l) => (l.y0 + l.y1) / 2 > c.y0 && (l.y0 + l.y1) / 2 < c.y1 && (l.x0 + l.x1) / 2 > c.x0 && (l.x0 + l.x1) / 2 < c.x1).sort((a, b) => a.y0 - b.y0) }));
    // (die Überschrift steht in der Zelle selbst oder in einer eigenen Zelle direkt darüber)
    const above = (c) => pageFields(page).cells.find((d) => Math.abs(d.y1 - c.y0) < 4 && Math.abs(d.x0 - c.x0) < 6 && Math.abs(d.x1 - c.x1) < 6 && d.y1 - d.y0 < 45);
    const col = t.rows[0].map((h) => cells.find((q) => q.ls.length && q.ls.length <= 3 && sameLabel(h, q.ls[0].text) >= 1.5) || cells.find((q) => { const d = q.ls.length <= 2 && above(q.c); return d && sameLabel(h, textIn(page, d)) >= 1.5; }));
    if (col.some((q) => !q) || new Set(col).size !== col.length) return false;
    const made = [], fills = [];
    col.forEach((q, k) => {
      const top = Math.max(q.c.y0, ...q.ls.map((l) => l.y1)) + 2, vals = t.rows.slice(1).map((r) => r[k]).filter(Boolean);
      const pitch = Math.min(20, (q.c.y1 - 3 - top) / Math.max(1, vals.length));
      if (pitch < 9) return;
      vals.forEach((v, i) => {
        const y = top + pitch * (i + 1) - 2, sg = { x0: q.c.x0 + 4, x1: q.c.x1 - 4, y };
        const cell = { x0: sg.x0, x1: sg.x1, y0: y - pitch, y1: y, w: sg.x1 - sg.x0, h: pitch, empty: true, text: '', y, seg: sg };
        made.push(cell), fills.push({ cell, value: v });
      });
    });
    if (!fills.length) return false;
    out.push({ page: pi, cells: made, fills, lines: t.lines });
    return true;
  });
  return out;
}

/** Reihenfolge einer Liste über sichere Treffer (known: [{ s, pi }]): zeilen- oder spaltenweise, dazwischen und am Rand abgezählt. → [[Feld, Listenplatz]] | null */
function byOrder(zone, known, n) {
  // Blöcke übereinander (größerer Abstand dazwischen), in jedem Block spaltenweise
  const ys = [...new Set(zone.map((s) => Math.round(s.y)))].sort((a, b) => a - b), ds = ys.map((y, i) => (i ? y - ys[i - 1] : 0)).filter((d) => d > 8), step = ds.length ? median(ds) : 40;
  const block = (s) => ys.filter((y, i) => i && y - ys[i - 1] > 1.6 * step && s.y >= y - 1).length;
  const col = (a, b) => (Math.abs(a.x0 - b.x0) < 20 ? a.y - b.y : a.x0 - b.x0);
  const orders = [(a, b) => (Math.abs(a.y - b.y) < 6 ? a.x0 - b.x0 : a.y - b.y), col, (a, b) => block(a) - block(b) || col(a, b)].map((f) => [...zone].sort(f));
  let best = null;
  for (const S of orders) {
    const k = known.map((q) => ({ si: S.indexOf(q.s), pi: q.pi })).sort((a, b) => a.si - b.si);
    if (!k.every((q, j) => !j || q.pi > k[j - 1].pi)) continue;
    const put = k.map((q) => [S[q.si], q.pi]);
    for (let j = 1; j < k.length; j++) if (k[j].si - k[j - 1].si === k[j].pi - k[j - 1].pi) for (let d = 1; d < k[j].si - k[j - 1].si; d++) put.push([S[k[j - 1].si + d], k[j - 1].pi + d]);
    const a = k[0], z = k[k.length - 1];
    // Anfang und Ende: nur solange die Linien im selben Abstand weitergehen
    const pitch = zone.length > 1 ? median([...new Set(zone.map((s) => Math.round(s.y)))].sort((p, q) => p - q).map((y, j, r) => (j ? y - r[j - 1] : 0)).filter((d) => d > 8)) || 40 : 40;
    const next = (p, q) => Math.abs(p.y - q.y) < 1.5 * pitch || p.x0 !== q.x0;
    for (let d = 1; a.si - d >= 0 && a.pi - d >= 0 && next(S[a.si - d], S[a.si - d + 1]); d++) put.push([S[a.si - d], a.pi - d]);
    for (let d = 1; z.si + d < S.length && z.pi + d < n && next(S[z.si + d], S[z.si + d - 1]); d++) put.push([S[z.si + d], z.pi + d]);
    if (!best || put.length > best.length) best = put; // die Reihenfolge, bei der die Abstände aufgehen
  }
  return best;
}
const rawRows = (raw) => String(raw).replace(/\r/g, '').split('\n').map((l) => stripMd(l).trim());
/** Text direkt links neben einer Linie (gleiche Zeile) */
function leftText(page, s) {
  const near = page.lines.filter((l) => l.y0 < s.y && l.y1 > s.y - 1.3 * l.h && Math.abs(l.y1 - 0.22 * l.h - s.y) < 10);
  const ch = near.flatMap(charsOf).filter((c) => c.x < s.x0 + 3).sort((a, b) => a.x - b.x);
  let t = '', last = null;
  for (const c of ch) { if (last && c.x - last.x > 45) t = ''; t += c.ch; last = c; }
  return t.trim();
}
/** Foto: „7 : 4 = ____“ ↔ Liste „7 : 4 = 1 Rest 3“. Die Ziffern der lesbaren Aufgaben legen die Reihenfolge fest. */
function photoTasks(page, raw) {
  const L = [];
  rawRows(raw).forEach((l, i) => { const m = l.replace(/^(?:[-*•]\s*|\(?(?:\d{1,2}|[a-z])[.)]\s+)/, '').match(/^([\d\s.,+\-−–×·*:/÷]+)=\s*(\S.{0,24})$/); if (m) L.push({ i, k: m[1].replace(/\D/g, ''), v: m[2] }); });
  if (L.length < 5) return [];
  const segs = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 30);
  const known = [];
  for (const s of segs) {
    const d = leftText(page, s).replace(/\D/g, ''), hit = d.length >= 2 ? L.map((q, pi) => ({ q, pi })).filter(({ q }) => q.k === d) : [];
    if (hit.length === 1 && !known.some((o) => o.pi === hit[0].pi)) known.push({ s, pi: hit[0].pi });
  }
  if (known.length < 3) return [];
  const w = median(known.map((q) => q.s.x1 - q.s.x0)), zone = segs.filter((s) => Math.abs(s.x1 - s.x0 - w) < 0.25 * w);
  if (known.some((q) => !zone.includes(q.s))) return [];
  const put = byOrder(zone, known, L.length) || known.map((q) => [q.s, q.pi]);
  return [{ fills: put.map(([seg, pi]) => ({ seg, value: L[pi].v })), lines: put.map(([, pi]) => L[pi].i) }];
}
/**
 * Foto: „a) 54 · 4 = ____   b) 80 · 4 = ____“, einzelne Buchstaben nicht gelesen. Genau so viele gleich lange Lücken wie
 * Antworten a), b), c) …: die lesbaren Buchstaben zeigen, ob zeilen- oder spaltenweise gezählt wird.
 */
function photoLetters(page, raw) {
  const ls = rawRows(raw), runs = [];
  let run = null;
  ls.forEach((l, i) => {
    const m = l.replace(/\*\*/g, '').match(/^(?:aufgabe\s*\d+\s*[:.)]?\s*|(?:nr\.?\s*)?\d{1,2}\s*[.):]?\s*)?([a-z])\s*\)\s*(\S.{0,30})$/i);
    if (!m) return void (l && (run = null));
    const k = m[1].toLowerCase().charCodeAt(0) - 97;
    if (k === 0) runs.push((run = []));
    if (run && run.length === k) run.push({ i, v: m[2].trim() });
    else run = null;
  });
  const alle = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 28), segs = alle.filter((s) => s.x1 - s.x0 <= 170);
  const marks = [];
  for (const l of page.lines) {
    const ch = charsOf(l);
    ch.forEach((c, i) => { if (/[a-z]/.test(c.ch) && ch[i + 1] && ch[i + 1].ch === ')' && (!i || !/[\p{L}\p{N}]/u.test(ch[i - 1].ch) || c.x - ch[i - 1].x > 14)) marks.push({ k: c.ch.charCodeAt(0) - 97, x: c.x, y: l.y1 }); });
  }
  const found = [];
  for (const L of runs) {
    const n = L.length;
    if (n < 3) continue;
    for (const w0 of new Set(segs.map((s) => Math.round((s.x1 - s.x0) / 8)))) {
      const zone = segs.filter((s) => Math.abs(s.x1 - s.x0 - w0 * 8) <= 8).sort((a, b) => a.y - b.y || a.x0 - b.x0), rows = [];
      for (const s of zone) { const r = rows[rows.length - 1]; if (r && Math.abs(r[0].y - s.y) < 6) r.push(s); else rows.push([s]); }
      for (const r of rows) r.sort((a, b) => a.x0 - b.x0);
      for (let i = 0; i < rows.length; i++) for (let j = i, c = 0; j < rows.length; j++) {
        if (j > i && rows[j][0].y - rows[j - 1][0].y > 75) break;
        c += rows[j].length;
        if (c < n) continue;
        if (c > n) break;
        const W = rows.slice(i, j + 1), all = W.flat(), y0 = W[0][0].y - 45, y1 = W[W.length - 1][0].y + 8;
        // Lücken anderer Länge dazwischen: ein Lückentext, nicht eine Lücke je Buchstabe
        if (alle.filter((s) => s.y > W[0][0].y - 25 && s.y < y1 - 2 && !all.includes(s)).length >= 0.4 * n) continue;
        // zu jedem Buchstaben die nächste Lücke rechts daneben oder darunter
        const known = [];
        let bad = false;
        for (const q of marks) {
          if (q.y < y0 || q.y > y1) continue;
          const s = all.filter((o) => o.x1 > q.x + 10 && o.y > q.y - 8 && o.y < q.y + 45).sort((a, b) => Math.round((a.y - b.y) / 6) || a.x0 - b.x0)[0];
          if (!s) continue;
          if (q.k >= n || known.some((o) => o.s === s || o.k === q.k)) bad = true;
          else known.push({ s, k: q.k });
        }
        // (Wörter statt Ergebnisse: ein Lückentext mit mehreren Lücken je Teilaufgabe sieht ähnlich aus, dann müssen fast alle Buchstaben gelesen sein)
        if (bad || !known.length || (L.some((q) => /\p{L}{3}/u.test(q.v)) && known.length < 0.75 * n)) continue;
        const cols = [...all].sort((a, b) => (Math.abs(a.x0 - b.x0) > 40 ? a.x0 - b.x0 : a.y - b.y));
        const fits = [all, cols].filter((o) => known.every((q) => o[q.k] === q.s));
        if (!fits.length) continue; // passen beide Richtungen, gilt zeilenweise
        if (!found.some((f) => f.L === L && f.o[0] === fits[0][0])) found.push({ L, o: fits[0], n: known.length });
      }
    }
  }
  const out = [];
  for (const L of runs) {
    const f = found.filter((q) => q.L === L);
    if (f.length !== 1 || found.some((q) => q.L !== L && q.o.some((s) => f[0].o.includes(s)))) continue;
    const eq = f[0].o.some((s) => /=\s*$/.test(leftText(page, s)));
    const val = (v) => (eq ? v.replace(/^.*=\s*(?=\S)/, '') : v).replace(/(\S)\s+\([^()]*\)$/, '$1'); // Rechenweg in Klammern gehört nicht in die Lücke
    out.push({ fills: f[0].o.map((seg, k) => ({ seg, value: val(L[k].v) })), lines: L.map((q) => q.i), single: true });
  }
  return out;
}
/** Foto: Rechnungen a), b), c) mit Brüchen: hinter jedes „=“ aus dem Bild das passende Ergebnis (siehe ws-eq.js) */
function photoCalc(page, raw) {
  const eq = (page.scan && page.scan.eq) || [], groups = calcGroups(rawRows(raw));
  if (eq.length < 2 || !groups.length) return [];
  const F = pageFields(page), { segs, cells } = F, dark = page.scan.dark;
  const right = Math.max(F.right, page.wPt - Math.max(28, Math.min(90, ...page.lines.map((l) => l.x0)))); // rechts so viel Rand wie links
  const marks = [], texts = [];
  for (const l of page.lines) {
    const ch = charsOf(l);
    ch.forEach((c, i) => { if (/[a-z]/.test(c.ch) && ch[i + 1] && ch[i + 1].ch === ')' && (!i || !/[\p{L}\p{N}]/u.test(ch[i - 1].ch) || c.x - ch[i - 1].x > 14)) marks.push({ k: c.ch.charCodeAt(0) - 97, x: c.x, y: (l.y0 + l.y1) / 2 }); });
    if ((l.text.match(/\p{L}{3,}/gu) || []).length >= 2) texts.push({ y: (l.y0 + l.y1) / 2 });
  }
  // einzeln nachgelesene Buchstaben sind sicherer als die aus dem Fließtext
  for (const m of page.scan.marks || []) {
    if (m.k == null) continue;
    for (let i = marks.length - 1; i >= 0; i--) if (Math.abs(marks[i].x - m.x) < 12 && Math.abs(marks[i].y - m.y) < 8) marks.splice(i, 1);
    marks.push(m);
  }
  const spots = [];
  for (const e of eq) {
    const y = (e.y0 + e.y1) / 2;
    if (cells.some((c) => c.table && e.x0 > c.x0 - 1 && e.x1 < c.x1 + 1 && y > c.y0 && y < c.y1)) continue;
    const near = (s) => s.x0 > e.x1 - 4 && s.x0 < e.x1 + 16 && s.y > e.y1 - 3 && s.y < e.y1 + 17 && s.x1 - s.x0 >= 24;
    const line = segs.filter(near)[0] || page.scan.hsegs.filter(near)[0];
    if (line) { spots.push({ x0: e.x0, y, seg: line }); continue; }
    // ohne Linie: bis zum nächsten Gedruckten in der Zeile
    let x = e.x1 + 2;
    while (x < right && !occCount(dark, x, y - 6, x + 1, y + 6)) x++;
    if (x - e.x1 >= 18) spots.push({ x0: e.x0, y, seg: { x0: e.x1 + 3, x1: Math.max(e.x1 + 21, Math.min(x - 4, e.x1 + 190)), y: y + 4.5 } });
  }
  // „G = 320 g; p % = ___“: Angaben einer Textaufgabe, keine Rechnung mit einem Ergebnis
  for (let i = spots.length - 1; i >= 0; i--) {
    const q = spots[i], from = Math.max(0, ...spots.filter((o) => Math.abs(o.y - q.y) < 6 && o.x0 < q.x0).map((o) => o.x0 + 1), ...marks.filter((m) => Math.abs(m.y - q.y) < 8 && m.x < q.x0).map((m) => m.x));
    if (eq.some((e) => Math.abs((e.y0 + e.y1) / 2 - q.y) < 6 && e.x0 >= from && e.x0 < q.x0 - 4)) q.chain = true;
  }
  for (let i = spots.length - 1; i >= 0; i--) if (spots[i].chain) spots.splice(i, 1);
  // „=“ nicht erkannt: Wo in derselben Zeile oder Spalte ein Buchstabe steht, gehört auch eine Rechnung hin – sie endet, wo die Zeile frei wird
  const own = (page.scan.marks || []).filter((m) => m.k != null), colX = own.map((m) => m.x).filter((x, i, l) => l.findIndex((o) => Math.abs(o - x) < 5) === i).sort((a, b) => a - b);
  const rowY = [...(page.scan.marks || []), ...marks].filter((m) => colX.some((x) => Math.abs(x - m.x) < 6)).map((m) => m.y).filter((y, i, l) => l.findIndex((o) => Math.abs(o - y) < 6) === i);
  for (const y of spots.length ? rowY : []) colX.forEach((x, c) => {
    const lim = c + 1 < colX.length ? colX[c + 1] - 4 : right;
    if (spots.some((o) => Math.abs(o.y - y) < 9 && o.x0 > x && o.x0 < lim) || !occCount(dark, x, y - 6, x + 12, y + 6)) return;
    let end = x, gap = 0;
    for (let v = x; v < lim && gap < 26; v++) if (occCount(dark, v, y - 6, v + 1, y + 6)) (end = v + 1), (gap = 0); else gap++;
    if (end - x < 25 || lim - end < 18 || texts.some((t) => Math.abs(t.y - y) < 6)) return;
    const s = segs.find((q) => q.x0 > end - 4 && q.x0 < end + 16 && q.y > y - 2 && q.y < y + 17 && q.x1 - q.x0 >= 24);
    spots.push({ x0: end - 7, y, seg: s || { x0: end + 3, x1: Math.min(lim - 2, end + 190), y: y + 4.5 } });
  });
  // „1. Berechne.“, „Aufgabe 1.13 …“ (verlesene Brüche „1 1“ sind keine Aufgabennummern)
  const heads = [];
  for (const l of page.lines) { const m = l.text.match(/^\s*(?:(?:Aufgabe|Übung|Nr\.?)\s*(\d{1,2}(?:\.\d{1,2})?)\b|(\d{1,2}(?:\.\d{1,2})?)\s*[.):]?\s+(?=\p{Lu}\p{Ll}{2}))/iu); if (m) heads.push({ main: m[1] || m[2], y: (l.y0 + l.y1) / 2 }); }
  return placeCalc(groups, spots, marks, heads, texts).map(({ g, spots: o }) => {
    const v = calcValues(g.items, o.map((q) => q.seg.x1 - q.seg.x0));
    // „______ m“: die Einheit steht schon hinter der Linie
    const unit = (q) => page.lines.filter((l) => l.y0 < q.seg.y && l.y1 > q.y - 6).flatMap((l) => (l.parts && l.parts.length ? l.parts : [{ str: l.text, x0: l.x0 }])).filter((r) => r.x0 > q.seg.x1 - 3 && r.x0 < q.seg.x1 + 16).map((r) => String(r.str).trim().split(/\s/)[0])[0];
    o.forEach((q, k) => { const u = unit(q); if (u && UNIT_ONLY.test(u) && v[k].endsWith(` ${u}`)) v[k] = v[k].slice(0, -u.length).trim(); });
    return { fills: o.map((q, k) => ({ seg: q.seg, value: v[k] })), lines: g.items.map((q) => q.i), single: true };
  });
}
/** Foto: „Präsens: ______“ (Beschriftung ungenau gelesen) ↔ Zeile „Präsens: Er kommt.“ */
function photoLabels(page, raw) {
  const L = [];
  rawRows(raw).forEach((l, i) => { const m = l.replace(/^[-*•]\s*/, '').match(/^([^:|=]{2,40}?)\s*:\s*(\S.{0,60})$/); if (m && normT(m[1]).length >= 4) L.push({ i, k: normT(m[1]), v: m[2] }); });
  const uniq = L.filter((q) => L.filter((o) => o.k === q.k).length === 1);
  if (uniq.length < 3) return [];
  const spots = pageFields(page).segs.filter((s) => s.kind === 'line' && s.x1 - s.x0 >= 60).map((s) => ({ s, k: normT(leftText(page, s)) })).filter((q) => q.k.length >= 3);
  const got = [];
  for (const q of spots) {
    const c = uniq.filter((o) => o.k === q.k), f = c.length ? c : uniq.filter((o) => ocrSame(q.k, o.k));
    if (f.length === 1 && !got.some((o) => o.it === f[0])) got.push({ seg: q.s, it: f[0] });
  }
  return got.length >= 3 && got.length >= 0.6 * Math.min(uniq.length, spots.length) ? [{ fills: got.map((q) => ({ seg: q.seg, value: q.it.v })), lines: got.map((q) => q.it.i) }] : [];
}
/**
 * Foto: „h) you and your friends / do / sports together?  ________“ ↔ „h) Do you and your friends do sports together?“: Stichwörter links, der ganze Satz
 * gehört auf die Linie rechts. Geht der Stichwort-Text über zwei Zeilen, gehört auch die zweite Linie dazu.
 */
function promptSentences(page, raw) {
  const segs = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 120), out = [];
  if (segs.length < 4) return out;
  const wl = (t) => t.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean), LAB = /^\s*\(?([a-z]|\d{1,2})\s?[.)]\s*(?=\S)/;
  const ans = rawRows(raw).map((l, i) => { const m = l.replace(/^[-*•]\s*/, '').match(LAB); return m && { i, k: m[1], v: l.replace(/^[-*•]\s*/, '').slice(m[0].length).trim() }; }).filter((q) => q && q.v.split(/\s+/).length >= 3 && /[.!?]$/.test(q.v));
  if (ans.length < 3) return out;
  const col = segs.filter((s) => segs.filter((o) => Math.abs(o.x0 - s.x0) < 5).length >= 4);
  const rows = col.map((s) => ({ s, l: page.lines.filter((l) => l.x0 < s.x0 - 30 && s.y > l.y0 && s.y < l.y1 + 0.45 * l.h).sort((a, b) => a.x0 - b.x0)[0] })).filter((q) => q.l).sort((a, b) => a.s.y - b.s.y);
  const items = [];
  for (const { s, l } of rows) {
    const t = charsOf(l).filter((c) => c.x < s.x0 + 2).map((c) => c.ch).join('').replace(/[_…]+/g, ' ').trim(), m = t.match(LAB), last = items[items.length - 1];
    if (m) items.push({ k: m[1], t: t.slice(m[0].length), segs: [s], x: l.x0 });
    else if (last && s.y - last.segs[last.segs.length - 1].y < 34 && last.segs.length < 3) (last.t += ' ' + t), last.segs.push(s);
  }
  const got = [];
  for (const q of items) {
    const p = wl(q.t);
    if (p.length < 3) continue;
    const c = ans.filter((a) => a.k === q.k).map((a) => {
      const w = wl(a.v), hit = p.filter((x) => w.some((y) => x === y || (x.length >= 4 && y.length >= 4 && x.slice(0, 4) === y.slice(0, 4)))).length;
      return { a, w, r: hit / p.length };
    }).filter((o) => o.r >= 0.7 && (/\s\/\s|\s\/$/.test(q.t) || o.w[0] !== p[0])).sort((a, b) => b.r - a.r)[0];
    if (c && !got.some((o) => o.a === c.a)) got.push({ a: c.a, segs: q.segs });
  }
  if (got.length < 3) return out;
  for (const { a, segs: ss } of got) {
    // passt der Satz auf die erste Linie, bleibt die zweite frei; sonst am Wort umbrechen
    const w0 = ss[0].x1 - ss[0].x0, per = 6.2, ws = a.v.split(/\s+/);
    let first = a.v, rest = '';
    if (ss.length > 1 && a.v.length * per > w0) { let k = ws.length; while (k > 1 && ws.slice(0, k).join(' ').length * per > w0) k--; (first = ws.slice(0, k).join(' ')), (rest = ws.slice(k).join(' ')); }
    out.push({ fills: [{ seg: ss[0], value: first }, ...(rest ? [{ seg: ss[1], value: rest }] : [])], lines: [a.i], also: ss.slice(1) });
  }
  return out;
}

/** Foto: Überschrift steht auf dem Blatt, darunter genau so viele gleich endende Linien wie die Antwort nummerierte Zeilen hat (Nummern fehlen auf dem Blatt) */
function photoColumns(page, raw) {
  const ls = rawRows(raw), out = [], segs = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 40);
  for (let i = 0; i < ls.length; i++) {
    if (!/^1[.)]\s/.test(ls[i])) continue;
    const it = [];
    for (let j = i; j < ls.length; j++) { const m = ls[j].match(/^(\d{1,2})[.)]\s+(\S.*)$/); if (!m || +m[1] !== it.length + 1) break; it.push({ i: j, v: m[2] }); }
    const h = normT((ls.slice(0, i).reverse().find((l) => l) || '').replace(/:$/, ''));
    if (it.length < 4 || it.some((q) => q.v.split(/\s+/).length > 5) || h.length < 6) continue;
    const head = page.lines.find((l) => { const t = normT(l.text); return t === h || (t.length >= 6 && ocrSame(t, h)); });
    if (!head) continue;
    const below = segs.filter((s) => s.y > head.y1).sort((a, b) => a.y - b.y), col = [];
    for (const s of below) { if (!col.length || (Math.abs(s.x1 - col[0].x1) < 20 && s.y - col[col.length - 1].y < 45)) col.push(s); else break; }
    // (stehen die Nummern doch auf dem Blatt, zählen sie)
    if (col.length !== it.length || col.filter((s) => /^\(?\d{1,2}\s?[.)]/.test(leftText(page, s))).length >= 2) continue;
    out.push({ fills: col.map((seg, k) => ({ seg, value: it[k].v })), lines: it.map((q) => q.i) });
  }
  return out;
}

/** Foto: Die Bausteine sind nur teilweise lesbar. Sichere Treffer einer Aufzählung legen die Reihenfolge fest, dazwischen wird abgezählt. */
function photoList(page, spots, pool, keep) {
  const lcs = (a, b) => { let p = new Array(b.length + 1).fill(0); for (const c of a) { const q = [0]; for (let j = 1; j <= b.length; j++) q[j] = c === b[j - 1] ? p[j - 1] + 1 : Math.max(p[j], q[j - 1]); p = q; } return p[b.length]; };
  const segs = pageFields(page).segs.filter((s) => s.x1 - s.x0 >= 40);
  const lists = new Map();
  for (const o of pool) if (o.whole) (lists.get(o.i) || lists.set(o.i, []).get(o.i)).push(o);
  // Aufzählung mit einem Wort je Zeile
  for (const [i, P] of [...lists]) if (P.length === 1 && !(lists.get(i - 1) || []).length) { const run = []; for (let j = i; (lists.get(j) || []).length === 1; j++) run.push(...lists.get(j)); if (run.length >= 3) lists.set(`r${i}`, run); }
  for (const [i, P] of lists) {
    if (P.length < 3) continue;
    const known = [];
    for (const q of spots) {
      if (q.eq || keep.some((o) => o.s === q.s)) continue;
      const sc = P.map((o, pi) => ({ pi, v: Math.max(...q.ks.map((k) => (k.length >= 4 ? lcs(k, o.k) / Math.max(k.length, o.k.length) : 0))) })).sort((a, b) => b.v - a.v);
      if (sc[0].v >= 0.7 && sc[0].v - (sc[1] ? sc[1].v : 0) >= 0.1) known.push({ s: q.s, ...sc[0] });
    }
    for (const q of keep) if (q.i === i || typeof i === 'string') { const pi = P.findIndex((o) => o.v === q.value); if (pi >= 0) known.push({ s: q.s, pi, v: 1 }); }
    // je Wort der beste Treffer; nur der größte zusammenhängende Bereich zählt (gleiche Wörter kommen auch in anderen Aufgaben vor)
    const one = known.filter((q) => !known.some((o) => o !== q && o.pi === q.pi && (o.v > q.v || (o.v === q.v && o.s.y < q.s.y)))).sort((a, b) => a.s.y - b.s.y), cl = [];
    for (const q of one) { const c = cl[cl.length - 1]; if (c && q.s.y - c[c.length - 1].s.y < 100) c.push(q); else cl.push([q]); }
    known.splice(0, known.length, ...(cl.sort((a, b) => b.length - a.length)[0] || []));
    if (known.length < 2) continue;
    const y0 = Math.min(...known.map((q) => q.s.y)) - 60, y1 = Math.max(...known.map((q) => q.s.y)) + 60;
    const zone = segs.filter((s) => s.y > y0 && s.y < y1);
    const put = byOrder(zone, known, P.length);
    for (const [seg, pi] of put || []) if (!keep.some((o) => o.s === seg) && !keep.some((o) => o.i === P[pi].i && o.value === P[pi].v)) keep.push({ s: seg, value: P[pi].v, i: P[pi].i, exact: false });
  }
}

/**
 * Wortbausteine vor einer Schreiblinie oder Lücke: „Kuns_wer_ ____“ → „Kunstwerk“, „(er_te) ____“ → „erbte“ (dem gedruckten Wort fehlen 1–3
 * Buchstaben) und „Topf für Blumen = ____“ ↔ „Topf für Blumen = der Blumentopf“. → [{ page, seg, value, line }]
 */
function wordFragments(sheet, raw) {
  const pool = [], pairs = [];
  const sub = (a, b) => { let k = 0; for (const c of b) if (c === a[k]) k++; return k === a.length; };
  String(raw).replace(/\r/g, '').split('\n').forEach((l0, i) => {
    if (/^\s*\|/.test(l0)) {
      // „| der Za__fen | p | der Zapfen |“: das Wort mit Lücke steht auf dem Blatt, auf die Linie dahinter gehört das ganze Wort
      const c = l0.split('|').map((q) => q.replace(/\*\*/g, '').trim()).filter(Boolean), m = c.find((q) => /\p{L}[_…]|[_…]\p{L}/u.test(q)), k = m && normT(m.replace(/[_…]+/g, ''));
      const full = k && c.filter((q) => q !== m && normT(q).length > k.length && normT(q).length - k.length <= 3 && sub(k, normT(q)));
      if (full && full.length === 1) pairs.push({ k, v: full[0], i });
      return;
    }
    const l = stripMd(l0).replace(/^\s*(?:[-*•]|\(?(?:\d{1,2}|[a-z])[.)])\s+/, '');
    const eq = l.match(/^([^=]{3,60}?)\s*=\s*(\S[^=]{0,60})$/);
    if (eq && !/^[\d\s.,:+*/()·−-]+$/.test(eq[1])) pairs.push({ k: normT(eq[1]), v: eq[2].replace(/[.\s]+$/, '').trim(), i });
    const parts = l.replace(/^[^:]{0,40}:\s+/, '').split(/\s*[,;]\s*|\s+[–—-]\s+/).map((q) => q.replace(/[.!?]+$/, '').trim()).filter((q) => q && q.split(/\s+/).length <= 4);
    // „das Bad – die Bäder“: „das Ba__ → ________“ auf dem Blatt will die zweite Hälfte
    const two = l.match(/^([^–—→;:]{2,40}?)\s+(?:[–—→-]|->)\s+([^–—→;:]{2,40}?)[.\s]*$/);
    const words = l.split(/\s+/).map((q) => q.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter((q) => q.length >= 4);
    for (const v of new Set([...parts, ...words])) pool.push({ v, k: normT(v), i, whole: parts.includes(v), mate: two && normT(v) === normT(two[1]) ? two[2] : '' });
  });
  const out = [];
  sheet.pages.forEach((page, pi) => {
    const spots = [];
    for (const s of pageFields(page).segs) {
      if (s.x1 - s.x0 < 40 || s.word) continue;
      const near = page.lines.filter((l) => l.y0 < s.y && l.y1 > s.y - 1.3 * l.h && (Math.abs(l.y1 - 0.22 * l.h - s.y) < 9 || (/^[\s+=]*=\s*$/.test(l.text) && s.y > l.y0 && s.y < l.y1 + 8)));
      const ch = near.flatMap(charsOf).filter((c) => c.x < s.x0 + 2).sort((a, b) => a.x - b.x);
      // („schie__t“: der Strich mitten im Wort trennt nicht)
      const imWort = (c) => { const n = ch.slice(ch.indexOf(c)).find((q) => !/[_…]/.test(q.ch)); return !!n && /\p{Ll}/u.test(n.ch) && n.x - c.x < 32; };
      let txt = '', last = null;
      for (const c of ch) { if (last && c.x - last.x > 60) txt = ''; if (/[_…]/.test(c.ch)) { if (!/\p{L}$/u.test(txt) || !imWort(c)) txt = ''; last = c; continue; } txt += c.ch; last = c; }
      txt = txt.trim();
      const par = txt.match(/\(([^()]*)\)?\s*$/);
      const arrow = /(?:→|➔|➜|->)\s*$/.test(txt);
      const bare = (par ? par[1] : txt).replace(/=\s*$/, '').replace(/^\(?\d{1,2}[.)]\s+(?=\p{L})/u, '').replace(/\s*(?:→|➔|➜|->)\s*$/, '').trim();
      // (nur ein Wort oder ein kurzer Ausdruck, kein ganzer Satzanfang)
      const tail = bare.replace(/[?■□●•◦]/g, ' ').trim();
      if (!tail && !/=\s*$/.test(txt)) continue;
      // (kleine Buchstaben im Wahlsymbol davor – „d/t“, „g/k“ – gehören nicht zum Wort)
      const cut = [1, 2].map((n) => normT(tail.replace(new RegExp(`^(?:\\p{Ll}{1,2}\\s+){${n}}(?=\\p{L})`, 'u'), '')));
      spots.push({ s, k: normT(tail), ks: [normT(tail), ...cut], split: /\p{L}\s+\p{L}/u.test(tail), eq: /=\s*$/.test(txt), arrow, par: !!par, n: tail.split(/\s+/).length,
        // Foto: Klammer und Wahlsymbol davor sind oft nicht sauber gelesen („Sie interessierte sich für die td? Arbei) ____“) → nur das letzte Wort
        last: page.ocr && ch.length && s.x0 - ch.filter((c) => hasLetters(c.ch + c.ch)).pop()?.x > 14 && /\p{L}{3}[^\p{L}]*$/u.test(txt) ? normT((tail.match(/\p{L}+(?=[^\p{L}]*$)/u) || [''])[0]) : '' });
    }
    const got = [];
    for (const q of spots) {
      const p = pairs.filter((o) => o.k === q.k);
      if (p.length === 1) { got.push({ ...q, value: p[0].v, i: p[0].i, exact: true }); continue; }
      if (q.eq || (q.n > 5 && !q.last)) continue;
      const fits = (k) => pool.filter((o) => o.k.length - k.length >= (q.split && !o.v.includes(' ') ? 0 : 1) && o.k.length - k.length <= 3 && k.length >= 0.55 * o.k.length && o.k[0] === k[0] && sub(k, o.k));
      const c = (q.n > 5 ? [] : q.ks.filter((k) => k.length >= 3)).concat(q.last.length >= 4 ? [q.last] : []).map(fits).find((o) => o.length) || [];
      const best = c.filter((o) => o.whole).length ? c.filter((o) => o.whole) : c;
      if (new Set(best.map((o) => o.k)).size !== 1) continue;
      // („er wu_te ____“ ↔ „er wusste“: das ganze Stück der Antwort, wenn die übrigen Wörter davor gedruckt sind)
      const all = q.last && !best[0].v.includes(' ') ? pool.filter((o) => o.whole && o.v.includes(' ') && o.v.split(/\s+/).some((w) => normT(w) === best[0].k) && o.v.split(/\s+/).every((w) => normT(w) === best[0].k || q.k.includes(normT(w)))) : [];
      const o = all.length === 1 ? all[0] : best[0];
      got.push({ ...q, value: (q.arrow || page.ocr) && o.mate && !q.par ? o.mate : o.v, i: o.i });
    }
    // „Auto + Schlange = die Autoschlange“, auf dem Blatt nur Bilder vor dem Gleichheitszeichen: die übrigen Zeilen der Reihe nach
    {
      const rest = pairs.filter((o) => !got.some((q) => q.exact && q.i === o.i)), open = spots.filter((q) => q.eq && !q.k && !got.some((o) => o.s === q.s)).sort((a, b) => a.s.y - b.s.y || a.s.x0 - b.s.x0);
      if (open.length && rest.length === open.length && got.filter((q) => q.exact).length + open.length >= 2) open.forEach((q, j) => got.push({ ...q, value: rest[j].v, i: rest[j].i, exact: true }));
    }
    const uniq = got.filter((q) => got.filter((o) => o.value === q.value).length === 1);
    const ex = uniq.filter((q) => q.exact);
    // Bausteine erkennt man daran, dass sie gehäuft auftreten (im selben Bereich der Seite)
    const groups = (page.ocr ? [null] : [true, false]).map((par) => {
      const fr = uniq.filter((q) => !q.exact && (par == null || q.par === par));
      // zusammenhängende Bereiche
      const ys = fr.sort((a, b) => a.s.y - b.s.y), runs = [];
      ys.forEach((q) => { const r = runs[runs.length - 1]; if (r && q.s.y - r[r.length - 1].s.y < 110) r.push(q); else runs.push([q]); });
      return runs.filter((r) => { const y0 = r[0].s.y - 4, y1 = r[r.length - 1].s.y + 4; return r.length >= 3 && r.length >= 0.6 * spots.filter((q) => (par == null || q.par === par) && !q.exact && q.s.y > y0 && q.s.y < y1).length; }).flat();
    });
    const keep = [...(ex.length >= 2 ? ex : []), ...groups.flat()];
    if (page.ocr) photoList(page, spots, pool, keep);
    keep.forEach((q) => { if (!q.exact && q.last) q.s.whole = true; });
    keep.forEach((q) => out.push({ page: pi, seg: q.s, value: q.value, line: q.i, exact: q.exact }));
  });
  return out;
}

const blanksOf = (page) => pageFields(page).segs.filter((s) => s.kind === 'blank');
/** Zuordnung über den Inhalt für das ganze Blatt (siehe ws-match.js) */
function contentMatch(sheet, analysis, raw) {
  if (!sheet || !String(raw || '').trim()) return null;
  const tables = [...matchTables(sheet, (pg) => pageFields(pg).cells, raw, lineTables), ...pictureLabels(sheet, analysis, raw), ...sectionLists(sheet, analysis, raw), ...pictureLines(sheet, analysis, raw), ...tallColumns(sheet, raw)];
  const inTable = new Set(tables.flatMap((t) => t.cells.map((c) => c.seg).filter(Boolean)));
  const zelle = (s) => ({ x0: s.x0, x1: s.x1, y0: s.y - 18, y1: s.y, w: s.x1 - s.x0, h: 18, empty: true, text: '', y: s.y, seg: s });
  sheet.pages.forEach((page, pi) => {
    if (page.ocr) for (const q of promptSentences(page, raw)) {
      if (q.fills.some((f) => inTable.has(f.seg))) continue;
      const cells = q.fills.map((f) => zelle(f.seg));
      tables.push({ page: pi, cells, fills: q.fills.map((f, i) => ({ cell: cells[i], value: f.value })), lines: q.lines });
      [...q.fills.map((f) => f.seg), ...q.also].forEach((s) => inTable.add(s));
    }
  });
  const frag = wordFragments(sheet, raw).filter((q) => !inTable.has(q.seg));
  sheet.pages.forEach((_, pi) => {
    const own = frag.filter((q) => q.page === pi && (q.seg.kind === 'line' || (q.exact && q.seg.x1 - q.seg.x0 > 85)));
    if (!own.length) return;
    const cells = own.map(({ seg: s }) => ({ x0: s.x0, x1: s.x1, y0: s.y - 18, y1: s.y, w: s.x1 - s.x0, h: 18, empty: true, text: '', y: s.y, seg: s }));
    tables.push({ page: pi, cells, fills: own.map((q, i) => ({ cell: cells[i], value: q.value })), lines: [] });
    own.forEach((q) => inTable.add(q.seg));
  });
  sheet.pages.forEach((page, pi) => {
    const put = (q) => {
      if (q.fills.some((f) => inTable.has(f.seg))) return;
      const cells = q.fills.map(({ seg: s }) => ({ x0: s.x0, x1: s.x1, y0: s.y - 18, y1: s.y, w: s.x1 - s.x0, h: 18, empty: true, text: '', y: s.y, seg: s }));
      // (a), b), c) bleiben einzelne Antworten – jede lässt sich für sich antippen und verschieben)
      if (q.single) q.fills.forEach((f, i) => tables.push({ page: pi, cells: [cells[i]], fills: [{ cell: cells[i], value: f.value }], lines: [q.lines[i]] }));
      else tables.push({ page: pi, cells, fills: q.fills.map((f, i) => ({ cell: cells[i], value: f.value })), lines: q.lines });
      q.fills.forEach((f) => inTable.add(f.seg));
    };
    // (über das „=“ im Bild gefunden: sicherer als Tabellen und Beschriftungen aus verlesenem Text)
    const calc = photoCalc(page, raw), mine = new Set(calc.flatMap((q) => q.fills.map((f) => f.seg)));
    for (let k = tables.length - 1; k >= 0; k--) if (tables[k].page === pi && tables[k].cells.some((c) => [...mine].some((o) => o === c.seg || (Math.abs((c.seg ? c.seg.y : c.y1) - o.y) < 8 && Math.min(c.x1, o.x1) - Math.max(c.x0, o.x0) > 0.6 * Math.min(c.x1 - c.x0, o.x1 - o.x0))))) tables[k].cells.forEach((c) => inTable.delete(c.seg)), tables.splice(k, 1);
    calc.forEach(put);
    if (!page.ocr) return;
    // Rechentabelle: alle Gleichungen der Antwort auf einmal, egal unter welcher Nummer sie stehen
    const eqs = String(raw).split('\n').map((l) => eqTokens(normalizeText(l.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)])\s+/, ''), { stripMd: true }))).filter((t) => t && t.includes('='));
    if (eqs.length >= 3) {
      const cells = pageFields(page).cells.filter((c) => c.table && !c.check);
      const got = cells.length >= 9 && photoEquations(eqs, tableOf(cells));
      if (got) for (let k = tables.length - 1; k >= 0; k--) if (tables[k].page === pi && tables[k].cells.some((c) => cells.includes(c))) tables.splice(k, 1);
      if (got) tables.push({ page: pi, cells, fills: got, lines: String(raw).replace(/\r/g, '').split('\n').map((l, i) => (eqTokens(normalizeText(l.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)])\s+/, ''), { stripMd: true })) ? i : -1)).filter((i) => i >= 0) });
    }
    [...photoLetters(page, raw), ...photoTasks(page, raw), ...photoLabels(page, raw), ...photoColumns(page, raw)].forEach(put);
  });
  const m = matchGaps(sheet, (pg) => blanksOf(pg).filter((s) => !inTable.has(s) && !(pg.ocr && cueLine(pg, s))), String(raw).split('\n').map((l) => (OUTRO.test(l) && !/^\s*(?:\||\(?(?:\d{1,2}|[a-z])[.)])|[_=]/i.test(l) ? '' : l)).join('\n'), charsOf, frag.filter((q) => q.seg.kind === 'blank' && !inTable.has(q.seg)));
  // Zeilen, deren Wörter alle verteilt sind, nicht noch einmal schreiben
  {
    const rl = String(raw).replace(/\r/g, '').split('\n');
    for (const i of new Set(frag.map((q) => q.line))) { const v = frag.filter((q) => q.line === i).map((q) => normT(q.value)).join(''); if (frag.some((q) => q.line === i && q.exact) || v.length >= 0.45 * normT(stripMd(rl[i]).replace(/^[^:]{0,40}:\s+/, '')).length) m.used.add(lineKey(rl[i])); }
  }
  equalLines(sheet, raw, m, inTable, tables);
  nextLine(sheet, m, inTable, tables);
  wordRuns(sheet, raw, m, inTable, tables);
  const cross = crosswords(sheet, raw), links = connections(sheet, raw);
  if (!m.fills.size && !tables.length && !cross.length && !links.length) return null;
  const ls = String(raw).replace(/\r/g, '').split('\n');
  // (steht die gleiche Zeile noch einmal in einer anderen Aufgabe, bleibt sie dort stehen)
  // („Aufgabe 1.14“ ist eine Überschrift, nicht das Ergebnis „1/4“)
  const keys = ls.map((l) => (/^\s*(?:aufgabe|übung|nr\.?)?\s*\d{1,2}(?:\.\d{1,2})+\s*[:.)]?\s*$/i.test(stripMd(l)) ? '' : lineKey(l))), inTab = tables.flatMap((t) => t.lines.map((i) => keys[i]));
  for (const k of new Set(inTab)) if (inTab.filter((q) => q === k).length >= keys.filter((q) => q === k).length) m.used.add(k);
  for (const t of [...cross, ...links]) for (const i of t.lines) m.used.add(keys[i]);
  // Zeilen im selben Absatz, die nur Gedrucktes wiederholen („Anne: Really? Is it nice there?“), und Überschriften, unter denen alles schon verteilt ist
  const flat = sheet.pages.map((pg) => pg.lines.map((l) => normT(l.text)).join('')).join('|');
  for (let i = 0; i < ls.length; ) {
    let j = i;
    while (j < ls.length && ls[j].trim()) j++;
    const at = [...Array(j - i)].map((_, k) => i + k);
    const on = (k) => m.used.has(keys[k]);
    if (at.some(on)) {
      for (const k of at) if (!on(k) && ls[k].trim().split(/\s+/).length >= 4 && flat.includes(normT(ls[k]))) m.used.add(keys[k]);
      if (at.length > 1 && !on(i) && at.slice(1).every(on) && ls[i].trim().split(/\s+/).length <= 8 && !/^\s*(?:[-*•]\s|\(?(?:\d{1,2}|[a-z])[.)]\s)/.test(ls[i]) && !A_WORD.test(stripMd(ls[i]))) m.used.add(keys[i]);
    }
    i = j + 1;
  }
  m.used.delete('');
  return { tables, cross, links, used: m.used, pages: sheet.pages.map((pg) => {
    const map = new Map(blanksOf(pg).filter((s) => m.fills.has(s) || m.empty.has(s)).map((s) => [gapKey(s), m.fills.has(s) ? m.fills.get(s).value : LEER]));
    map.weak = new Set(blanksOf(pg).filter((s) => m.fills.has(s) && !m.fills.get(s).sure).map(gapKey));
    map.whole = new Set(blanksOf(pg).filter((s) => s.whole && m.fills.has(s)).map(gapKey));
    return map;
  }) };
}

/**
 * „Lückentext: Asien, Osten, Afrika, …“ – nur die Wörter, ohne Sätze und Nummern: genau ein Block mit so vielen freien Lücken → der Reihe nach.
 */
function wordRuns(sheet, raw, m, inTable, tables) {
  const ls = String(raw).replace(/\r/g, '').split('\n');
  ls.forEach((l0, i) => {
    const l = stripMd(l0).trim();
    if (!l || /^\|/.test(l) || /[.!?]\s+\p{L}/u.test(l) || m.used.has(lineKey(l0)) || tables.some((t) => t.lines.includes(i))) return;
    const it = l.replace(/^[^:]{3,40}:\s+/, '').replace(/^\(?(?:\d{1,2}|[a-z])[.)]\s+/i, '').replace(/\.$/, '').split(/\s*[,;|]\s*/).filter(Boolean);
    if (it.length < 4 || it.some((q) => q.split(/\s+/).length > 3 || q.length > 32 || /[:=]/.test(q))) return;
    // (die Wörter stehen gedruckt da, nur einzelne Buchstaben fehlen: schon über die Wortstücke gefüllt)
    if ([...m.fills].filter(([s, f]) => (s.word || f.partial) && it.some((q) => q.length > f.value.length && q.toLowerCase().includes(f.value.toLowerCase()))).length >= 4) return;
    const hits = [];
    for (const page of sheet.pages) {
      const free = blanksOf(page).filter((s) => !inTable.has(s) && !m.fills.has(s)).sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x0 - b.x0 : a.y - b.y));
      const runs = [];
      for (const s of free) { const r = runs[runs.length - 1]; if (r && s.y - r[r.length - 1].y < 42) r.push(s); else runs.push([s]); }
      // (eine der Lücken steht im Satz – keine Linien unter einem Bild)
      for (const r of runs) if (r.length === it.length && r.filter((s) => s.left || s.right).length >= 0.6 * r.length) hits.push(r);
    }
    if (hits.length !== 1) return;
    hits[0].forEach((s, k) => m.fills.set(s, { value: it[k], sure: true }));
    m.used.add(lineKey(l0));
  });
}

/** „you / watch / The Simpsons? ______“: rechts neben den Stichwörtern steht der ganze Satz, keine einzelnen Wörter */
function cueLine(page, s) {
  if (s.x1 - s.x0 < 120) return false;
  const t = leftText(page, s);
  return /\p{L}\s*\/\s*\p{L}/u.test(t) && t.split(/\s*\/\s*|\s+/).length <= 12;
}

/** Lücken, die über den Inhalt gefunden wurden, aber zu keiner beantworteten Aufgabe gehören (Text vor der ersten Nummer, andere Nummerierung) */
function restGaps(sheet, out, match) {
  sheet.pages.forEach((page, pi) => {
    const pre = match.pages[pi];
    if (!pre.size) return;
    const inRegion = new Set();
    for (const r of [...out.regions[pi]]) {
      if (r.kind !== 'cloze' || !r.blanks) continue;
      r.blanks.forEach((b) => inRegion.add(gapKey(b)));
      if (!out.layouts.has(r.id) && r.blanks.some((b) => pre.has(gapKey(b)))) out.put(r.id, r.blanks.map((b) => pre.get(gapKey(b)) || '').filter((v) => v && v !== LEER).join('\n'), '');
    }
    const rest = blanksOf(page).filter((s) => pre.has(gapKey(s)) && pre.get(gapKey(s)) !== LEER && !inRegion.has(gapKey(s)));
    if (!rest.length) return;
    const bl = rest.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y, left: s.left || '', right: s.right || '', room: roomAbove(page, s.x0, s.x1, s.y, 30), line: s.line ? s.line.text : '' }));
    const id = `G${pi + 1}`;
    out.regions[pi].push(region({ id, kind: 'cloze', blanks: bl, heads: null, table: null, anchor: null, x: bl[0].x0, right: pageFields(page).right, qBottom: bl[0].y - 14, question: '', zone: { y0: bl[0].y - 14, y1: bl[bl.length - 1].y + 4 } }, bl.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y - 14, y1: b.y + 3 }))));
    out.put(id, bl.map((b) => pre.get(gapKey(b))).join('\n'), '');
  });
}

let photoPage = false; // Foto statt PDF: Text kann falsch gelesen sein
export function fillSheet(sheet, analysis, raw, base) {
  const w = withWordGaps(sheet, raw);
  if (w) (sheet = w), (analysis = analyzeSheet(w));
  photoPage = sheet.pages.some((p) => p.ocr);
  const pending = [];
  const match = contentMatch(sheet, analysis, raw);
  const out = fillSheetCore(sheet, analysis, raw, base, pending, match);
  if (match && out.put) restGaps(sheet, out, match);
  delete out.put;
  if (pending.length) relocatePending(sheet, out, pending);
  dropDoubles(out.layouts);
  return out;
}

/**
 * Lücken mitten im Wort („Wei__en“): Die kurzen Striche sehen oft aus wie Teile von Text oder Tabellen. Erst wenn die Wörter der Lösung zu den
 * Wortstücken daneben passen, werden sie zu Schreibstellen – andere Blätter bleiben davon unberührt. → Kopie des Blatts oder null
 */
function withWordGaps(sheet, raw) {
  let any = false;
  const pages = sheet.pages.map((page) => {
    const parts = wordPartsFor(page, raw, charsOf);
    if (!parts.length) return page;
    any = true;
    const scan = page.scan, lines = scan.wordLines || [];
    const free = (m) => {
      if (!m || !m.data || !lines.length) return m;
      const data = m.data.slice();
      for (const s of lines) for (let y = Math.max(0, Math.floor(s.y - 1.5)); y <= Math.min(m.h - 1, Math.ceil(s.y + 1)); y++) data.fill(0, y * m.w + Math.max(0, Math.floor(s.x0)), y * m.w + Math.min(m.w, Math.ceil(s.x1)));
      return { ...m, data };
    };
    const hsegs = [...scan.hsegs.filter((o) => !lines.some((s) => sameLine(s, o))), ...lines].sort((a, b) => a.y - b.y || a.x0 - b.x0);
    return { ...page, _fields: null, _lineBoxes: null, _lineTables: null, wordParts: parts, rules: hsegs.map((s) => s.y), scan: { ...scan, hsegs, occ: free(scan.occ), dark: free(scan.dark) } };
  });
  return any ? { ...sheet, pages } : null;
}

/** Foto: „… temperatur der ____- / ________.“: die Lücke geht in der nächsten Zeile weiter. Passt das Wort nicht auf das kurze Stück, kommt es auf die Linie darunter. */
function nextLine(sheet, m, inTable, tables) {
  sheet.pages.forEach((page, pi) => {
    if (!page.ocr) return;
    const segs = pageFields(page).segs;
    for (const s of segs) {
      const f = m.fills.get(s), w = s.x1 - s.x0;
      if (!f || f.partial || f.value.length * 5.2 < w || page.lines.some((l) => hasLetters(l.text) && l.x0 > s.x1 - 2 && l.x0 < s.x1 + 60 && l.y0 < s.y && l.y1 > s.y - 6)) continue;
      const t = segs.find((o) => o.y - s.y > 12 && o.y - s.y < 36 && o.x0 < s.x0 - 40 && o.x1 - o.x0 > 1.2 * w && f.value.length * 5.2 < o.x1 - o.x0 + 6 && !m.fills.has(o) && !inTable.has(o) && !page.lines.some((l) => hasLetters(l.text) && l.y0 < o.y && l.y1 > o.y - 6 && l.x0 < o.x1 + 30 && l.x0 > o.x0 - 60));
      if (!t || segs.some((o) => o !== s && o !== t && o.y > s.y + 4 && o.y < t.y - 4)) continue;
      m.fills.delete(s);
      m.empty.add(s);
      const cell = { x0: t.x0, x1: t.x1, y0: t.y - 18, y1: t.y, w: t.x1 - t.x0, h: 18, empty: true, text: '', y: t.y, seg: t };
      tables.push({ page: pi, cells: [cell], fills: [{ cell, value: f.value }], lines: [] });
      inTable.add(t);
    }
  });
}

/**
 * Bilder statt Wörter („🚗 + 🐍 = ______“): Auf dem Foto ist davor nur das „=“ zu sehen. Bleiben genau so viele Zeilen „Auto + Schlange = die Autoschlange“
 * übrig, wie noch Linien hinter einem „=“ frei sind, gehören sie der Reihe nach zusammen.
 */
function equalLines(sheet, raw, m, inTable, tables) {
  const free = sheet.pages.flatMap((page, pi) => (!page.ocr ? [] : ((page.scan && page.scan.eq) || []).map((e) => {
    const h = e.y1 - e.y0, s = (page.scan.hsegs || []).filter((o) => o.x1 - o.x0 > 60 && o.x0 > e.x1 - 6 && o.x0 < e.x1 + 45 && o.y > e.y0 && o.y < e.y1 + Math.max(24, 4 * h)).sort((a, b) => a.y - b.y)[0];
    return s && { page: pi, y: e.y0, s };
  }).filter(Boolean))).filter((q, i, a) => a.findIndex((o) => o.s === q.s) === i);
  const taken = (q) => [...inTable, ...m.fills.keys()].some((o) => sameLine(o, q.s));
  const open = free.filter((q) => !taken(q)).sort((a, b) => a.page - b.page || a.y - b.y);
  if (!open.length) return;
  const rest = String(raw).replace(/\r/g, '').split('\n').map((l, i) => ({ i, m: /^(.*[^\s=].*?)\s=\s*([^=]+)$/.exec(stripMd(l).trim()), k: lineKey(l) })).filter((q) => q.m && !m.used.has(q.k) && !tables.some((t) => t.lines.includes(q.i)));
  if (rest.length !== open.length || rest.some((q) => q.m[2].length > 40)) return;
  open.forEach(({ page, s }, k) => {
    const cell = { x0: s.x0, x1: s.x1, y0: s.y - 18, y1: s.y, w: s.x1 - s.x0, h: 18, empty: true, text: '', y: s.y, seg: s };
    tables.push({ page, cells: [cell], fills: [{ cell, value: rest[k].m[2].trim() }], lines: [rest[k].i] });
    inTable.add(s);
  });
}

/** Dieselbe Antwort zweimal an derselben Stelle (über den Inhalt und über die Nummer gefunden): nur einmal schreiben. */
function dropDoubles(layouts) {
  const all = [];
  for (const [id, l] of layouts) (l.pieces || []).forEach((p) => { if (p.strokes && p.strokes.length) all.push({ id, l, p, k: normT(p.text || ''), b: bbox(p.strokes) }); });
  const gone = new Set();
  all.forEach((a, i) => {
    if (gone.has(a) || !a.k) return;
    for (const c of all.slice(i + 1)) {
      if (c.l === a.l || c.l.page !== a.l.page || gone.has(c)) continue;
      // (in ein Kästchen des Kreuzworträtsels gehört nur der eine Buchstabe)
      const cross = /^K\d/.test(a.id) !== /^K\d/.test(c.id);
      if (c.k !== a.k && !cross) continue;
      const w = Math.min(a.b.x1, c.b.x1) - Math.max(a.b.x0, c.b.x0), h = Math.min(a.b.y1, c.b.y1) - Math.max(a.b.y0, c.b.y0);
      if (cross ? w > 2 / PT_MM && h > 2 / PT_MM : w > 0.6 * Math.min(a.b.x1 - a.b.x0, c.b.x1 - c.b.x0) && h > 0.6 * Math.min(a.b.y1 - a.b.y0, c.b.y1 - c.b.y0)) gone.add(cross ? (/^K\d/.test(a.id) ? c : a) : a.l.pieces.length > c.l.pieces.length ? a : c); // die kleinere Antwort lässt sich einzeln verschieben
      if (gone.has(a)) break;
    }
  });
  for (const l of new Set([...gone].map((q) => q.l))) {
    // fast alles steht schon woanders: der Rest ist dann auch nur ein übrig gebliebenes Wort in einer fremden Lücke
    if ([...gone].filter((q) => q.l === l).length >= 0.6 * l.pieces.length) for (const q of all) if (q.l === l && all.some((o) => o.l !== l && o.k === q.k)) gone.add(q);
    const out = new Set([...gone].filter((q) => q.l === l).map((q) => q.p)), st = new Set([...out].flatMap((p) => p.strokes));
    l.pieces = l.pieces.filter((p) => !out.has(p));
    l.strokes = l.strokes.filter((s) => !st.has(s));
    if (!l.strokes.length) layouts.delete(l.id);
    else l.bb = bbox(l.strokes);
  }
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
