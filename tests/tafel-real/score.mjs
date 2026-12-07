// Bewertung einer Tafel-Erkennung gegen eine manuelle Referenz (tests/tafel-real/refs/*.txt).
//
// Tafeln haben keine eindeutige Lesereihenfolge (Spalten, Skizzen, Randnotizen). Deshalb wird nicht Zeile
// gegen Zeile verglichen, sondern ähnlich der „Flexible Character Accuracy“ (Clausner et al., ICDAR 2019/2020):
// immer das am besten passende Stück aus Referenz und Erkennung wird ausgerichtet (lokale Ausrichtung, Levenshtein-
// Operationen), Reste bleiben im Topf und dürfen mit anderen Zeilen gepaart werden. So kostet eine geteilte oder
// zusammengelegte Zeile keine Zeichenfehler – das misst getrennt die Struktur-Bewertung.
//
// Referenzformat (eine Zeile = eine geschriebene Zeile innerhalb eines Bereichs):
//   # Kommentar
//   ## Bereich: Name            neuer Bereich (Spalte, Tafelflügel …); „(ungeordnet)“ = Reihenfolge egal
//   Text                        Pflichtzeile
//   ? Text                      optionale Zeile (Skizzenbeschriftung, Kreidereste, Text am Rand)
//   ?re Muster                  optionale Stelle als regulärer Ausdruck (z. B. Unterschrift ohne Namen)
//   {a|b}                       gleichwertige Schreibweisen innerhalb einer Zeile
//   \{ \}                       geschweifte Klammer als Zeichen (Mengen: L = \{ x | x > 0 \})
//
// Kennzahlen (Zeichen ohne Leerzeichen):
//   CER  = (Ersetzungen + Auslassungen + Einfügungen) / Zeichen der Pflichtzeilen
//   WER  = (max(Nref, Nerk) − exakt gleiche Wörter) / Nref        (Wortbeutel, Satzzeichen am Rand ignoriert)
//   fehlend   = Pflichtwörter, von denen weniger als die Hälfte gelesen wurde
//   erfunden  = erkannte Wörter ohne Gegenstück in der Referenz – getrennt: unmarkiert / als unsicher markiert
//   falsch    = gepaarte, aber falsch gelesene Wörter – getrennt: unmarkiert / als unsicher markiert
//   Struktur  = zusammengelegte Zeilen, Bereichs-Mischungen (Spalten vermengt), geteilte Zeilen, Reihenfolgefehler

// ------------------------------------------------------------------ Normalisierung
const MAP = new Map();
const put = (chars, to) => {
  for (const c of chars) MAP.set(c, to);
};
put('“”„‟«»″"〝〞', '"');
put("‘’‚‛′´`ʼʹ'", "'");
put('–—−‐‑‒﹣－', '-');
put('…', '...');
put('×✕✖', 'x');
put('⋅∙•', '·');
put('⟹⇒⟾', '⇒');
put('⟶→⟼', '→');
put('⟵←', '←');
put('              　\t', ' ');
put('​‌‍﻿', '');
const SUPSUB = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')',
  'ⁿ': 'n', 'ⁱ': 'i', 'ˣ': 'x', 'ʸ': 'y', 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ʲ': 'j', 'ᵏ': 'k',
  'ˡ': 'l', 'ᵐ': 'm', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ᶻ': 'z',
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')',
  'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j',
  '𝕃': 'L', 'ℝ': 'R', 'ℕ': 'N', 'ℙ': 'P', 'ℤ': 'Z', 'ℚ': 'Q', 'ℂ': 'C', '𝔸': 'A',
};
for (const [k, v] of Object.entries(SUPSUB)) MAP.set(k, v);

/** Text (+ Markierung je Zeichen) normalisieren. → { text, marks } mit genau einer Markierung je UTF-16-Einheit. */
export function normalize(text, marks = null) {
  const src = String(text ?? '').normalize('NFC');
  let out = '';
  const m = [];
  let i = 0;
  for (const c of src) {
    const flag = marks ? marks[i] || 0 : 0;
    i += c.length;
    const t = MAP.has(c) ? MAP.get(c) : c;
    for (let k = 0; k < t.length; k++) m.push(flag);
    out += t;
  }
  // Leerraum zusammenfassen (Markierungen mitführen)
  let res = '';
  const rm = [];
  for (let k = 0; k < out.length; k++) {
    const sp = /\s/.test(out[k]);
    if (sp && (res === '' || res[res.length - 1] === ' ')) continue;
    res += sp ? ' ' : out[k];
    rm.push(m[k]);
  }
  while (res.endsWith(' ')) (res = res.slice(0, -1)), rm.pop();
  return { text: res, marks: rm };
}
export const norm = (s) => normalize(s).text;

// ------------------------------------------------------------------ Referenz lesen
function expandVariants(line) {
  const parts = [];
  // \{ und \} sind Zeichen der Tafel (Mengenklammern), keine Varianten – sonst würde „L = { x | x > 0 }“ zu drei
  // Varianten „L =  x “, „ x > 0 “ … und die Referenz verlöre Zeichen
  let rest = line.replace(/\\\{/g, '').replace(/\\\}/g, '');
  const re = /\{([^{}]*\|[^{}]*)\}/;
  let m;
  let out = [''];
  while ((m = rest.match(re))) {
    const pre = rest.slice(0, m.index);
    out = out.map((o) => o + pre);
    const alts = m[1].split('|');
    const next = [];
    for (const o of out) for (const a of alts) next.push(o + a);
    out = next.slice(0, 32);
    rest = rest.slice(m.index + m[0].length);
  }
  out = out.map((o) => (o + rest).replace(//g, '{').replace(//g, '}'));
  parts.push(...out);
  return parts;
}

/**
 * @returns {{ lines: {variants:string[], optional:boolean, region:number}[], regions:{name:string, unordered:boolean}[], patterns: RegExp[] }}
 */
export function parseRef(text) {
  const lines = [];
  const regions = [{ name: 'Tafel', unordered: false }];
  const patterns = [];
  let region = 0;
  let used = false;
  for (const raw of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.replace(/\s+$/, '');
    if (!l.trim()) continue;
    const rm = l.match(/^##\s*Bereich:\s*(.*)$/);
    if (rm) {
      const name = rm[1].trim();
      const r = { name: name.replace(/\s*\(ungeordnet\)\s*$/, ''), unordered: /\(ungeordnet\)\s*$/.test(name) };
      if (!used) regions[region] = r;
      else regions.push(r), (region = regions.length - 1);
      used = false;
      continue;
    }
    if (l.startsWith('#')) continue;
    if (l.startsWith('?re ')) {
      patterns.push(new RegExp(l.slice(4).trim(), 'gu'));
      continue;
    }
    const optional = l.startsWith('? ');
    const body = optional ? l.slice(2) : l;
    lines.push({ variants: expandVariants(body.trim()), optional, region });
    used = true;
  }
  return { lines, regions, patterns };
}

// ------------------------------------------------------------------ Ausrichtung
/** Lokale Ausrichtung (Smith-Waterman): +1 gleich, −1 ungleich/Lücke. → bestes Stück mit Operationen. */
export function localAlign(a, b) {
  const n = a.length, m = b.length;
  if (!n || !m) return null;
  const W = m + 1;
  const H = new Int32Array((n + 1) * W);
  const D = new Uint8Array((n + 1) * W); // 0 Start, 1 diagonal, 2 hoch (Auslassung), 3 links (Einfügung)
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) {
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const d = H[(i - 1) * W + j - 1] + (ai === b.charCodeAt(j - 1) ? 1 : -1);
      const u = H[(i - 1) * W + j] - 1;
      const l = H[i * W + j - 1] - 1;
      let v = 0, dir = 0;
      if (d > v) (v = d), (dir = 1);
      if (u > v) (v = u), (dir = 2);
      if (l > v) (v = l), (dir = 3);
      H[i * W + j] = v;
      D[i * W + j] = dir;
      if (v > best) (best = v), (bi = i), (bj = j);
    }
  }
  if (best <= 0) return null;
  const ops = [];
  let i = bi, j = bj;
  while (i > 0 && j > 0 && H[i * W + j] > 0) {
    const dir = D[i * W + j];
    if (dir === 1) ops.push(a[i - 1] === b[j - 1] ? 'M' : 'S'), i--, j--;
    else if (dir === 2) ops.push('D'), i--;
    else if (dir === 3) ops.push('I'), j--;
    else break;
  }
  ops.reverse();
  // Ränder erweitern, wo es nichts kostet: „Nome“/„Name“ ist eine Ersetzung, nicht „me“ + Rest.
  // (gleiches Zeichen, Fehler + gleiches Zeichen, oder ein letzter Fehler genau am Ende beider Stücke)
  let a0 = i, b0 = j, a1 = bi, b1 = bj;
  for (;;) {
    if (a0 > 0 && b0 > 0 && a[a0 - 1] === b[b0 - 1]) (ops.unshift('M'), a0--, b0--);
    else if (a0 > 1 && b0 > 1 && a[a0 - 2] === b[b0 - 2]) (ops.unshift('M', 'S'), (a0 -= 2), (b0 -= 2));
    else if (a0 === 1 && b0 === 1) (ops.unshift('S'), a0--, b0--);
    else break;
  }
  for (;;) {
    if (a1 < n && b1 < m && a[a1] === b[b1]) (ops.push('M'), a1++, b1++);
    else if (a1 + 1 < n && b1 + 1 < m && a[a1 + 1] === b[b1 + 1]) (ops.push('S', 'M'), (a1 += 2), (b1 += 2));
    else if (a1 === n - 1 && b1 === m - 1) (ops.push('S'), a1++, b1++);
    else break;
  }
  return { score: best, a0, a1, b0, b1, ops };
}

/** Zeile vorbereiten: normalisiert, Wörter mit Positionen in der Zeichenkette ohne Leerzeichen. */
function prep(text, marks) {
  const n = normalize(text, marks);
  let s = '';
  const sm = [];
  const words = [];
  let cur = null;
  for (let k = 0; k < n.text.length; k++) {
    const c = n.text[k];
    if (c === ' ') {
      if (cur) words.push(cur), (cur = null);
      continue;
    }
    if (!cur) cur = { text: '', s0: s.length, s1: s.length, marked: false };
    cur.text += c;
    s += c;
    sm.push(n.marks[k] || 0);
    cur.s1 = s.length;
    if (n.marks[k]) cur.marked = true;
  }
  if (cur) words.push(cur);
  return { norm: n.text, s, marks: sm, words };
}

// ------------------------------------------------------------------ Erkennung (Markup) → Zeilen
/**
 * Markup der App → Zeilen mit Markierung je Zeichen (1 = als unsicher markiert). [?] zählt als Platzhalter.
 * @param {string} markup
 * @param {{ parseMarkup: Function, renderInline: Function }} doc  Funktionen aus js/board-doc.js
 */
export function markupToLines(markup, { parseMarkup, renderInline }) {
  const out = [];
  const add = (t) => {
    const r = renderInline(t, { markUnsure: false });
    let text = r.text;
    const marks = Array.from(r.styles, (st) => (st & 16 ? 1 : 0));
    let placeholders = 0;
    let k;
    while ((k = text.indexOf('[?]')) >= 0) {
      text = text.slice(0, k) + ' ' + text.slice(k + 3);
      marks.splice(k, 3, 0);
      placeholders++;
    }
    out.push({ text, marks, placeholders });
  };
  for (const b of parseMarkup(markup)) {
    if (b.type === 'heading') add(b.text);
    else if (b.type === 'lines' || b.type === 'box') for (const it of b.items) add(it.kind === 'number' ? `${it.label} ${it.text}` : it.text);
    else if (b.type === 'formula') b.lines.forEach((l) => add(l.text));
    else if (b.type === 'table') b.rows.forEach((r) => add(r.join(' ')));
    else if (b.type === 'sketch') [b.title, ...b.labels].filter(Boolean).forEach(add);
  }
  return out;
}

// ------------------------------------------------------------------ Bewertung
const edgePunct = /^[.,;:!?"'()[\]{}]+|[.,;:!?"'()[\]{}]+$/g;
const bagWord = (w) => w.replace(edgePunct, '');

/**
 * @param {string} refText  Inhalt der Referenzdatei
 * @param {{text:string, marks?:number[], placeholders?:number}[]} hypLines  erkannte Zeilen in Ausgabereihenfolge
 */
export function score(refText, hypLines) {
  const ref = parseRef(refText);
  // optionale Muster aus der Erkennung entfernen
  let patternChars = 0;
  const hyps = hypLines.map((h) => {
    let n = normalize(h.text, h.marks);
    let text = n.text, marks = n.marks.slice();
    for (const re of ref.patterns) {
      re.lastIndex = 0;
      text = text.replace(re, (m, ...rest) => {
        const off = rest[rest.length - 2];
        patternChars += m.replace(/\s/g, '').length;
        for (let k = 0; k < m.length; k++) marks[off + k] = -1;
        return ' '.repeat(m.length);
      });
    }
    marks = marks.map((v) => (v < 0 ? 0 : v));
    return { ...prep(text, marks), placeholders: h.placeholders || 0 };
  });
  // Schreibweise je Referenzzeile: die zur Erkennung passendste Variante
  const refs = ref.lines.map((l, idx) => {
    let bestV = l.variants[0], bestScore = -1;
    if (l.variants.length > 1) {
      for (const v of l.variants) {
        const vs = prep(v).s;
        let sc = 0;
        for (const h of hyps) {
          const al = localAlign(vs, h.s);
          if (al && al.score > sc) sc = al.score;
        }
        if (sc > bestScore) (bestScore = sc), (bestV = v);
      }
    }
    return { idx, ...l, chosen: bestV, ...prep(bestV) };
  });

  // Zustände je Zeichen: Referenz 0 offen, 1 richtig, 2 ersetzt, 3 ausgelassen (in einer Ausrichtung)
  //                      Erkennung 0 offen, 1 richtig, 2 falsch (ersetzt/eingefügt), 3 optional
  const refState = refs.map((r) => new Uint8Array(r.s.length));
  const hypState = hyps.map((h) => new Uint8Array(h.s.length));
  const hypToRef = hyps.map((h) => new Int32Array(h.s.length).fill(-1)); // Referenzzeile je Zeichen
  const links = []; // { r, h, chars, hPos }
  let S = 0, Dl = 0, I = 0, M = 0;

  let frags = { ref: refs.map((r, i) => ({ i, s0: 0, s1: r.s.length })).filter((f) => f.s1 > 0), hyp: hyps.map((h, i) => ({ i, s0: 0, s1: h.s.length })).filter((f) => f.s1 > 0) };
  const cache = new Map();
  const key = (rf, hf) => `${rf.i}:${rf.s0}:${rf.s1}|${hf.i}:${hf.s0}:${hf.s1}`;
  const alignFrag = (rf, hf) => {
    const k = key(rf, hf);
    if (!cache.has(k)) cache.set(k, localAlign(refs[rf.i].s.slice(rf.s0, rf.s1), hyps[hf.i].s.slice(hf.s0, hf.s1)));
    return cache.get(k);
  };
  for (let guard = 0; guard < 5000; guard++) {
    let best = null;
    for (const rf of frags.ref) {
      const minScore = Math.min(2, rf.s1 - rf.s0);
      for (const hf of frags.hyp) {
        const al = alignFrag(rf, hf);
        if (!al || al.score < Math.min(minScore, hf.s1 - hf.s0)) continue;
        // Gleichstand: Pflichtzeile vor optionaler, dann längeres Stück
        const rank = al.score * 4 + (refs[rf.i].optional ? 0 : 2) + Math.min(1, (al.a1 - al.a0) / 100);
        if (!best || rank > best.rank) best = { rank, rf, hf, al };
      }
    }
    if (!best) break;
    const { rf, hf, al } = best;
    const r = refs[rf.i];
    let ri = rf.s0 + al.a0, hi = hf.s0 + al.b0;
    let chars = 0;
    const hFirst = hi;
    for (const op of al.ops) {
      if (op === 'M' || op === 'S') {
        if (r.optional) hypState[hf.i][hi] = 3;
        else {
          refState[rf.i][ri] = op === 'M' ? 1 : 2;
          hypState[hf.i][hi] = op === 'M' ? 1 : 2;
          if (op === 'M') M++;
          else S++;
        }
        hypToRef[hf.i][hi] = rf.i;
        chars++;
        ri++, hi++;
      } else if (op === 'D') {
        if (!r.optional) (refState[rf.i][ri] = 3), Dl++;
        ri++;
      } else {
        if (r.optional) hypState[hf.i][hi] = 3;
        else (hypState[hf.i][hi] = 2), I++;
        hypToRef[hf.i][hi] = rf.i;
        hi++;
      }
    }
    links.push({ r: rf.i, h: hf.i, chars, hPos: hFirst, optional: r.optional });
    const nf = { ref: frags.ref.filter((f) => f !== rf), hyp: frags.hyp.filter((f) => f !== hf) };
    if (al.a0 > 0) nf.ref.push({ i: rf.i, s0: rf.s0, s1: rf.s0 + al.a0 });
    if (rf.s0 + al.a1 < rf.s1) nf.ref.push({ i: rf.i, s0: rf.s0 + al.a1, s1: rf.s1 });
    if (al.b0 > 0) nf.hyp.push({ i: hf.i, s0: hf.s0, s1: hf.s0 + al.b0 });
    if (hf.s0 + al.b1 < hf.s1) nf.hyp.push({ i: hf.i, s0: hf.s0 + al.b1, s1: hf.s1 });
    frags = nf;
  }

  // Zeichen
  const required = refs.filter((r) => !r.optional);
  const N = required.reduce((a, r) => a + r.s.length, 0);
  let missingChars = 0;
  for (const r of required) for (const st of refState[r.idx]) if (st === 0) missingChars++;
  let extraUnmarked = 0, extraMarked = 0;
  hyps.forEach((h, i) => hypState[i].forEach((st, k) => st === 0 && (h.marks[k] ? extraMarked++ : extraUnmarked++)));
  const errors = S + Dl + I + missingChars + extraUnmarked + extraMarked;

  // Wörter der Referenz
  const missingWords = [];
  let refWords = 0, refWordsCorrect = 0;
  for (const r of required) {
    for (const w of r.words) {
      refWords++;
      const st = refState[r.idx].subarray(w.s0, w.s1);
      const covered = st.filter((v) => v === 1 || v === 2).length;
      if (st.every((v) => v === 1)) refWordsCorrect++;
      if (covered < (w.s1 - w.s0) / 2) missingWords.push(w.text);
    }
  }
  // Wörter der Erkennung
  const invented = [], wrong = [];
  let hypWords = 0, hypCorrect = 0, markedCorrect = 0, markedWrong = 0, unmarkedWrong = 0;
  const hypBag = [];
  const hypWordList = []; // je erkanntem Wort in Ausgabereihenfolge: ok | falsch | erfunden | optional (für die Kalibrierung)
  hyps.forEach((h, i) => {
    for (const w of h.words) {
      const st = hypState[i].subarray(w.s0, w.s1);
      const len = w.s1 - w.s0;
      const optional = st.filter((v) => v === 3).length;
      const open0 = st.filter((v) => v === 0).length;
      hypWordList.push({ line: i, text: w.text, state: optional >= len / 2 ? 'optional' : open0 >= len / 2 ? 'erfunden' : st.every((v) => v === 1) ? 'ok' : 'falsch' });
      if (optional >= len / 2) continue;
      hypWords++;
      hypBag.push(bagWord(w.text));
      const open = st.filter((v) => v === 0).length;
      if (open >= len / 2) {
        if (/[\p{L}\p{N}]/u.test(w.text)) invented.push({ text: w.text, marked: w.marked });
        continue;
      }
      const ok = st.every((v) => v === 1);
      if (ok) {
        hypCorrect++;
        if (w.marked) markedCorrect++;
        continue;
      }
      // Gegenstück in der Referenz: Zeichen der zugeordneten Referenzzeile
      const ri = [...hypToRef[i].subarray(w.s0, w.s1)].find((v) => v >= 0);
      wrong.push({ text: w.text, marked: w.marked, ref: ri >= 0 ? refContext(refs[ri], refState[ri]) : '' });
      if (w.marked) markedWrong++;
      else unmarkedWrong++;
    }
  });
  // Wortbeutel-WER
  const bag = new Map();
  for (const r of required) for (const w of r.words) {
    const t = bagWord(w.text);
    if (t) bag.set(t, (bag.get(t) || 0) + 1);
  }
  const nRefBag = [...bag.values()].reduce((a, b) => a + b, 0);
  let common = 0;
  let nHypBag = 0;
  for (const t of hypBag) {
    if (!t) continue;
    nHypBag++;
    const c = bag.get(t) || 0;
    if (c > 0) common++, bag.set(t, c - 1);
  }
  const wer = nRefBag ? (Math.max(nRefBag, nHypBag) - common) / nRefBag : 0;

  // Struktur
  const strong = links.filter((l) => !l.optional && (l.chars >= 2 || l.chars >= refs[l.r].s.length / 2));
  const refsOfHyp = new Map(), hypsOfRef = new Map();
  for (const l of strong) {
    if (!refsOfHyp.has(l.h)) refsOfHyp.set(l.h, new Set());
    refsOfHyp.get(l.h).add(l.r);
    if (!hypsOfRef.has(l.r)) hypsOfRef.set(l.r, new Set());
    hypsOfRef.get(l.r).add(l.h);
  }
  let merged = 0, crossRegion = 0, split = 0;
  for (const set of refsOfHyp.values()) {
    merged += Math.max(0, set.size - 1);
    crossRegion += Math.max(0, new Set([...set].map((r) => refs[r].region)).size - 1);
  }
  for (const set of hypsOfRef.values()) split += Math.max(0, set.size - 1);
  // Reihenfolge innerhalb geordneter Bereiche: Anker = Ausrichtung mit den meisten Zeichen
  const anchor = new Map();
  for (const l of strong) {
    const a = anchor.get(l.r);
    if (!a || l.chars > a.chars) anchor.set(l.r, l);
  }
  let pairs = 0, discordant = 0;
  ref.regions.forEach((reg, ri) => {
    if (reg.unordered) return;
    const ls = required.filter((r) => r.region === ri && anchor.has(r.idx)).map((r) => anchor.get(r.idx));
    for (let a = 0; a < ls.length; a++) {
      for (let b = a + 1; b < ls.length; b++) {
        pairs++;
        const ka = ls[a].h * 1e6 + ls[a].hPos, kb = ls[b].h * 1e6 + ls[b].hPos;
        if (ka > kb) discordant++;
      }
    }
  });
  const linesFound = required.filter((r) => {
    const st = refState[r.idx];
    return st.filter((v) => v === 1 || v === 2).length >= st.length / 2;
  }).length;

  return {
    refChars: N,
    cer: N ? errors / N : 0,
    wer,
    edits: { sub: S, del: Dl + missingChars, ins: I + extraUnmarked + extraMarked },
    refLines: required.length,
    linesFound,
    refWords,
    refWordsCorrect,
    missingWords,
    hypWords,
    hypCorrect,
    invented,
    inventedUnmarked: invented.filter((w) => !w.marked).length,
    inventedMarked: invented.filter((w) => w.marked).length,
    wrong,
    wrongUnmarked: unmarkedWrong,
    wrongMarked: markedWrong,
    markedCorrect,
    placeholders: hyps.reduce((a, h) => a + h.placeholders, 0),
    patternChars,
    hypWordList,
    structure: { merged, crossRegion, split, orderPairs: pairs, orderErrors: discordant, order: pairs ? discordant / pairs : 0 },
  };
}

function refContext(r, st) {
  // Wort(e) der Referenzzeile mit Fehlern – kurz für die Fehlerliste
  const bad = r.words.filter((w) => ![...st.subarray(w.s0, w.s1)].every((v) => v === 1)).map((w) => w.text);
  return (bad.length ? bad : r.words.map((w) => w.text)).slice(0, 3).join(' ');
}

/** Kurzfassung der Fehler für Tabellen. */
/** Zusammenfassung eines Messlaufs: Mittel über alle Bilder (CER je Bild gemittelt und über alle Zeichen). */
export function summarize(R) {
  const sum = (f) => R.reduce((a, r) => a + f(r), 0);
  const chars = sum((r) => r.score.refChars);
  return {
    images: R.length,
    cerMean: sum((r) => Math.min(1, r.score.cer)) / R.length,
    cerChars: sum((r) => r.score.cer * r.score.refChars) / chars,
    werMean: sum((r) => Math.min(1, r.score.wer)) / R.length,
    linesFound: sum((r) => r.score.linesFound) / sum((r) => r.score.refLines),
    missingWords: sum((r) => r.score.missingWords.length),
    refWords: sum((r) => r.score.refWords),
    inventedUnmarked: sum((r) => r.score.inventedUnmarked),
    inventedMarked: sum((r) => r.score.inventedMarked),
    wrongUnmarked: sum((r) => r.score.wrongUnmarked),
    wrongMarked: sum((r) => r.score.wrongMarked),
    crossRegion: sum((r) => r.score.structure.crossRegion),
    merged: sum((r) => r.score.structure.merged),
    split: sum((r) => r.score.structure.split),
    orderErrors: sum((r) => r.score.structure.orderErrors),
    orderPairs: sum((r) => r.score.structure.orderPairs),
    msOcr: sum((r) => r.ms.ocr) / R.length,
  };
}

export const summaryLine = (S) =>
  `Σ ${S.images} Bilder · CER Ø ${(S.cerMean * 100).toFixed(1)} % (über Zeichen ${(S.cerChars * 100).toFixed(1)} %) · WER Ø ${(S.werMean * 100).toFixed(1)} % · Zeilen gefunden ${(S.linesFound * 100).toFixed(0)} % · fehlende Wörter ${S.missingWords}/${S.refWords} · erfunden ${S.inventedUnmarked} (+${S.inventedMarked} markiert) · falsch ${S.wrongUnmarked} (+${S.wrongMarked} markiert) · Spalten vermengt ${S.crossRegion} · Reihenfolge ${S.orderErrors}/${S.orderPairs} · Ø ${(S.msOcr / 1000).toFixed(1)} s`;

export function errorSummary(res, max = 6) {
  const parts = [];
  if (res.missingWords.length) parts.push(`fehlt: ${res.missingWords.slice(0, max).join(', ')}${res.missingWords.length > max ? ` (+${res.missingWords.length - max})` : ''}`);
  const wu = res.wrong.filter((w) => !w.marked);
  if (wu.length) parts.push(`falsch: ${wu.slice(0, max).map((w) => `${w.text}→${w.ref}`).join(', ')}${wu.length > max ? ` (+${wu.length - max})` : ''}`);
  const iu = res.invented.filter((w) => !w.marked);
  if (iu.length) parts.push(`erfunden: ${iu.slice(0, max).map((w) => w.text).join(', ')}${iu.length > max ? ` (+${iu.length - max})` : ''}`);
  return parts.join('; ') || '–';
}
