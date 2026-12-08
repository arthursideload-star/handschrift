// Foto → Handschrift: das erkannte Tafelbild als Dokument (ohne Browser, testbar).
//
// Ablauf:  Erkennung (KI: Zeilen + Anordnung, oder Tesseract: Zeilen)  →  Markup (Text, den man prüfen
// und korrigieren kann)  →  Blöcke  →  Handschrift-Layout (js/notes-layout.js).
//
// Grundsatz: Die Anordnung darf sich ändern, der Inhalt nie. Die KI liefert deshalb erst jede Zeile
// wortgetreu (`lines`) und danach nur die Gruppierung (`blocks` verweisen auf Zeilen-IDs). Der Text der
// Notizen kommt ausschließlich aus `lines` – eine Zeile, die die KI keinem Block zuordnet, wird an ihrer
// ursprünglichen Stelle wieder eingefügt (nichts geht verloren).
//
// Markup (eine Zeile = eine Zeile in den Notizen, Leerzeile = Leerzeile):
//   # Überschrift   ## Unterüberschrift   ### Zwischenüberschrift
//   - Stichpunkt    (zwei Leerzeichen davor je Ebene = Unterpunkt)
//   1. / 1) / a) / I. / (1)   nummerierter Punkt (die Nummer ist Inhalt und bleibt)
//   > Text          Kasten (Definition, Merksatz); aufeinanderfolgende > Zeilen = ein Kasten
//   $$ Formel $$    Formel in eigener Zeile, mittig
//   | a | b |       Tabelle; |---|---| unter der ersten Zeile = Kopfzeile
//   ---             Trennlinie (neuer Tafelbereich)
//   [Skizze: Titel | Beschriftung | …]   Platz für eine Zeichnung, mit ihren Beschriftungen
//   (zwei Leerzeichen) Text   eingerückt (z. B. Beispiel)
//   \# …            Zeile beginnt wirklich mit #, >, |, - … (kein Markup)
// Im Text:
//   [?Wort?]  unsicher gelesen (Vorschlag)     [?]  unleserlich
//   x² H₂O oder x^{2} H_{2}O   hoch-/tiefgestellt     __Wort__ unterstrichen   ~~Wort~~ durchgestrichen

import { normalizeChar } from './charset.js';

// ------------------------------------------------------------------ Zeichenstile (für layout.js)
export const SUP = 1, SUB = 2, UNDER = 4, STRIKE = 8, UNSURE = 16;

const SUP_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i', 'ˣ': 'x', 'ʸ': 'y',
  'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ʲ': 'j', 'ᵏ': 'k',
  'ˡ': 'l', 'ᵐ': 'm', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ᶻ': 'z',
  'ᴬ': 'A', 'ᴮ': 'B', 'ᴰ': 'D', 'ᴱ': 'E', 'ᴳ': 'G', 'ᴴ': 'H', 'ᴵ': 'I', 'ᴶ': 'J', 'ᴷ': 'K', 'ᴸ': 'L',
  'ᴹ': 'M', 'ᴺ': 'N', 'ᴼ': 'O', 'ᴾ': 'P', 'ᴿ': 'R', 'ᵀ': 'T', 'ᵁ': 'U', 'ⱽ': 'V', 'ᵂ': 'W',
};
const SUB_MAP = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h',
  'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j', 'ᵣ': 'r', 'ᵤ': 'u', 'ᵥ': 'v',
};
const FRACTIONS = { '½': '12', '⅓': '13', '⅔': '23', '¼': '14', '¾': '34', '⅕': '15', '⅙': '16', '⅛': '18', '⅜': '38', '⅝': '58', '⅞': '78' };

// LaTeX, wie ChatGPT es schreibt (\frac, \cdot …), in die Schreibweise der Notizen übersetzen.
const LATEX_SYMBOLS = {
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', uparrow: '↑', downarrow: '↓',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', sqrt: '√', degree: '°',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε', lambda: 'λ', mu: 'μ',
  pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', phi: 'φ', varphi: 'φ', omega: 'ω', Omega: 'Ω', theta: 'θ', tau: 'τ', eta: 'η',
  sum: 'Σ', int: '∫', in: '∈', angle: '∠', perp: '⊥', parallel: '∥', circ: '°', ldots: '...', dots: '...',
};

function needsParens(s) {
  return /[\s+\-−·×*/:=<>]/.test(s.trim());
}

/** LaTeX-Reste in lesbare Notizen-Schreibweise. `$…$` verschwindet, \frac{a}{b} → a/b bzw. (a+b)/(c). */
export function latexToText(s) {
  if (!/[\\$]/.test(s)) return s;
  let out = s.replace(/\\\(|\\\)|\\\[|\\\]/g, '').replace(/\$+/g, '');
  for (let i = 0; i < 4 && /\\frac\s*\{/.test(out); i++) {
    out = out.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${needsParens(a) ? `(${a})` : a}/${needsParens(b) ? `(${b})` : b}`);
  }
  out = out.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => (a.length > 1 ? `√(${a})` : `√${a}`));
  out = out.replace(/\\text\s*\{([^{}]*)\}|\\mathrm\s*\{([^{}]*)\}/g, (_, a, b) => a ?? b);
  out = out.replace(/\\(left|right|,|;|!|quad|qquad|displaystyle)\b/g, ' ');
  out = out.replace(/\\([A-Za-z]+)/g, (m, name) => LATEX_SYMBOLS[name] ?? m);
  return out.replace(/\s{2,}/g, ' ');
}

/**
 * Text einer Notizenzeile → reiner Text + Stil je Zeichen (für layout.js).
 * - [?Vorschlag?] → Vorschlag (Stil UNSURE), mit markUnsure zusätzlich „(?)“ dahinter; [?] → [?]
 * - x², H₂O, x^{n+1}, x^2, a_{1}, H_2 → Grundzeichen mit SUP/SUB
 * - __unterstrichen__, **fett** → UNDER;  ~~durchgestrichen~~ → STRIKE
 * - typografische Zeichen wie beim normalen Schreiben (charset.normalizeChar), Rechenzeichen bleiben
 * @returns {{ text: string, styles: Uint8Array, unsure: number }}
 */
export function renderInline(input, { markUnsure = true } = {}) {
  const src = latexToText(String(input ?? ''));
  const chars = [];
  const styles = [];
  let unsure = 0;
  const push = (str, st) => {
    for (const c of str) {
      for (const n of normalizeChar(c)) {
        chars.push(n);
        for (let k = 0; k < n.length; k++) styles.push(st); // je UTF-16-Einheit, wie text.length
      }
    }
  };
  let flags = 0; // UNDER / STRIKE durch Paare von __ ** ~~
  let i = 0;
  const n = src.length;
  // Gibt es zu einem öffnenden Marker auch einen schließenden? Sonst bleibt er Text („____“ als Lücke).
  const closes = (marker, from) => {
    const j = src.indexOf(marker, from);
    return j > from && !/^\s/.test(src[from]) && !/\s$/.test(src.slice(from, j));
  };
  while (i < n) {
    const c = src[i];
    // unsicher / unleserlich
    if (c === '[' && src[i + 1] === '?') {
      const end = src.indexOf('?]', i + 2);
      if (src.slice(i, i + 3) === '[?]') {
        push('[?]', flags | UNSURE);
        unsure++;
        i += 3;
        continue;
      }
      if (end > i + 2 && !src.slice(i + 2, end).includes('[')) {
        const guess = src.slice(i + 2, end);
        const sub = renderInline(guess, { markUnsure: false });
        for (let k = 0; k < sub.text.length; k++) (chars.push(sub.text[k]), styles.push(sub.styles[k] | flags | UNSURE));
        if (markUnsure) push('(?)', flags | UNSURE);
        unsure++;
        i = end + 2;
        continue;
      }
    }
    // Paare: __x__ / **x** unterstreichen, ~~x~~ durchstreichen
    const two = src.slice(i, i + 2);
    if (two === '__' || two === '**' || two === '~~') {
      const bit = two === '~~' ? STRIKE : UNDER;
      const open = !(flags & bit);
      if (!open || (closes(two, i + 2) && src[i + 2] !== two[0])) {
        flags ^= bit;
        i += 2;
        continue;
      }
    }
    // Hoch-/Tiefstellung mit ^{…} / _{…} oder einem Zeichen
    if ((c === '^' || c === '_') && i + 1 < n) {
      const st = c === '^' ? SUP : SUB;
      const prevOk = i > 0 && /[\p{L}\p{N})\]}'.]/u.test(src[i - 1]);
      if (src[i + 1] === '{') {
        const end = src.indexOf('}', i + 2);
        if (end > i + 1) {
          const inner = renderInline(src.slice(i + 2, end), { markUnsure });
          for (let k = 0; k < inner.text.length; k++) (chars.push(inner.text[k]), styles.push(inner.styles[k] | flags | st));
          unsure += inner.unsure;
          i = end + 1;
          continue;
        }
      } else if ((c === '^' || prevOk) && /[\p{L}\p{N}+\-−*]/u.test(src[i + 1]) && src[i + 1] !== '_') {
        // ^2, x^n, H_2, v_0 – genau ein Zeichen (bei ^ auch ein Vorzeichen mit Ziffer: 10^-3)
        let len = 1;
        if (/[+\-−]/.test(src[i + 1]) && /\p{N}/u.test(src[i + 2] || '')) {
          len = 2;
          while (/\p{N}/u.test(src[i + 1 + len] || '')) len++;
        } else if (/\p{N}/u.test(src[i + 1])) {
          while (/\p{N}/u.test(src[i + 1 + len] || '')) len++;
        }
        push(src.slice(i + 1, i + 1 + len), flags | st);
        i += 1 + len;
        continue;
      }
    }
    if (SUP_MAP[c]) push(SUP_MAP[c], flags | SUP);
    else if (SUB_MAP[c]) push(SUB_MAP[c], flags | SUB);
    else if (FRACTIONS[c]) {
      push(FRACTIONS[c][0], flags | SUP);
      push('/', flags);
      push(FRACTIONS[c][1], flags | SUB);
    } else push(c, flags);
    i++;
  }
  return { text: chars.join(''), styles: Uint8Array.from(styles), unsure };
}

// ------------------------------------------------------------------ Markup → Blöcke
const RE_HEADING = /^(#{1,6})\s+(.*)$/;
const RE_BULLET = /^([-*•–·▪◦])\s+(.*)$/;
const RE_NUMBER = /^((?:\d{1,3}|[IVX]{1,5})[.)]|[a-z]\)|\(\d{1,3}\)|\([a-z]\))\s+(.*)$/;
const RE_TABLE = /^\|.*\|?\s*$/;
const RE_TABLE_SEP = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const RE_FORMULA = /^\$\$(.*?)\$\$\s*$/;
const RE_RULE = /^(-{3,}|\*{3,}|_{3,})$/;
const RE_SKETCH = /^\[Skizze(?::\s*([^|\]]*))?((?:\|[^|\]]*)*)\]\s*$/i;

function splitCells(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

/** Eine Zeile (ohne Blockart) als Listen-/Textzeile deuten. */
function lineItem(raw, indentCols) {
  const level = Math.min(4, Math.floor(indentCols / 2));
  let rest = raw;
  if (rest.startsWith('\\')) return { kind: 'text', level, text: rest.slice(1) };
  const b = rest.match(RE_BULLET);
  if (b) return { kind: 'bullet', level, text: b[2] };
  const m = rest.match(RE_NUMBER);
  if (m) return { kind: 'number', level, label: m[1], text: m[2] };
  return { kind: 'text', level, text: rest };
}

/**
 * Markup → Blöcke für das Layout.
 * @returns {Array<
 *   {type:'heading', level, text, line} |
 *   {type:'lines', items:[{kind:'text'|'bullet'|'number', level, label?, text, line}]} |
 *   {type:'box', items:[…wie lines…]} |
 *   {type:'formula', lines:[{text, line}]} |
 *   {type:'table', rows:string[][], header:boolean, line} |
 *   {type:'sketch', title, labels:string[], line} |
 *   {type:'rule', line} | {type:'blank', line}
 * >}  (`line` = Zeilennummer im Markup, ab 0)
 */
export function parseMarkup(markup) {
  const src = String(markup ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  const last = () => blocks[blocks.length - 1];
  for (let li = 0; li < src.length; li++) {
    const rawLine = src[li].replace(/\s+$/, '');
    if (!rawLine.trim()) {
      if (blocks.length && last().type !== 'blank') blocks.push({ type: 'blank', line: li });
      continue;
    }
    const indentCols = rawLine.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length;
    const line = rawLine.trim();
    if (line.startsWith('\\')) {
      pushItem({ kind: 'text', level: Math.min(4, Math.floor(indentCols / 2)), text: line.slice(1), line: li });
      continue;
    }
    let m;
    if ((m = line.match(RE_HEADING))) {
      blocks.push({ type: 'heading', level: Math.min(3, m[1].length), text: m[2].trim(), line: li });
    } else if (RE_RULE.test(line)) {
      blocks.push({ type: 'rule', line: li });
    } else if ((m = line.match(RE_FORMULA))) {
      const t = m[1].trim();
      if (last() && last().type === 'formula') last().lines.push({ text: t, line: li });
      else blocks.push({ type: 'formula', lines: [{ text: t, line: li }] });
    } else if ((m = line.match(RE_SKETCH))) {
      const labels = (m[2] || '').split('|').map((s) => s.trim()).filter(Boolean);
      blocks.push({ type: 'sketch', title: (m[1] || '').trim(), labels, line: li });
    } else if (line.startsWith('>')) {
      const inner = line.replace(/^>\s?/, '');
      const innerIndent = inner.match(/^[ \t]*/)[0].length;
      const it = { ...lineItem(inner.trim(), innerIndent), line: li };
      if (last() && last().type === 'box') last().items.push(it);
      else blocks.push({ type: 'box', items: [it] });
    } else if (RE_TABLE.test(line) && line.length > 1) {
      if (RE_TABLE_SEP.test(line)) {
        if (last() && last().type === 'table' && last().rows.length === 1) last().header = true;
        continue;
      }
      const cells = splitCells(line);
      if (last() && last().type === 'table') last().rows.push(cells);
      else blocks.push({ type: 'table', rows: [cells], header: false, line: li });
    } else {
      pushItem({ ...lineItem(line, indentCols), line: li });
    }
  }
  if (blocks.length && last().type === 'blank') blocks.pop();
  // Tabellen: alle Zeilen gleich viele Spalten
  for (const b of blocks) {
    if (b.type !== 'table') continue;
    const cols = Math.max(...b.rows.map((r) => r.length));
    for (const r of b.rows) while (r.length < cols) r.push('');
  }
  return blocks;

  function pushItem(it) {
    if (last() && last().type === 'lines') last().items.push(it);
    else blocks.push({ type: 'lines', items: [it] });
  }
}

// ------------------------------------------------------------------ KI-Ergebnis → Markup
export const BLOCK_TYPES = ['heading', 'text', 'bullet', 'numbered', 'box', 'example', 'formula', 'table', 'sketch'];

const clean = (s) =>
  String(s ?? '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();

/** Zeile, die ohne Markup gemeint ist, aber wie Markup aussieht, schützen (\…). */
function escapeLine(t) {
  return /^(#|>|\||\$\$|\[Skizze|(-{3,}|\*{3,}|_{3,})$|[-*•–·▪◦]\s|\\)/i.test(t) ? `\\${t}` : t;
}
const stripBullet = (t) => t.replace(/^[-*•–·▪◦]\s+/, '');
const tableCells = (t) => (t.includes('|') ? splitCells(t) : t.split(/\t| {3,}/).map((c) => c.trim()));

/**
 * KI-Antwort (siehe scripts/tafel-handler.mjs) → Markup.
 * @param {{ lines: {id:number|string, text:string, area?:number}[], blocks: {type:string, level?:number, line_ids:(number|string)[], header?:boolean, title?:string}[] }} data
 * @returns {{ markup: string, recovered: number, dropped: number, lineCount: number }}
 *   recovered = Zeilen, die keinem Block zugeordnet waren (wieder eingefügt), dropped = doppelte/unbekannte Verweise
 */
export function aiToMarkup(data) {
  const lines = (Array.isArray(data?.lines) ? data.lines : [])
    .map((l, i) => ({ id: String(l?.id ?? `#${i}`), text: clean(l?.text), area: Number.isFinite(+l?.area) ? +l.area : null, order: i }))
    .filter((l) => l.text);
  const byId = new Map();
  for (const l of lines) if (!byId.has(l.id)) byId.set(l.id, l);
  const used = new Set();
  let dropped = 0;
  const groups = [];
  for (const b of Array.isArray(data?.blocks) ? data.blocks : []) {
    const type = BLOCK_TYPES.includes(b?.type) ? b.type : 'text';
    const ls = [];
    for (const raw of Array.isArray(b?.line_ids) ? b.line_ids : []) {
      const l = byId.get(String(raw));
      if (!l || used.has(l.id)) {
        dropped++;
        continue;
      }
      used.add(l.id);
      ls.push(l);
    }
    if (type === 'sketch' || ls.length) groups.push({ type, level: Math.max(1, Math.min(3, Math.round(+b?.level || 1))), header: b?.header !== false, title: clean(b?.title), lines: ls });
  }
  // Nicht zugeordnete Zeilen an ihrer Stelle einfügen: hinter die Gruppe mit der Zeile direkt davor
  const missing = lines.filter((l) => !used.has(l.id) && byId.get(l.id) === l);
  for (const l of missing) {
    let at = -1, best = -1;
    groups.forEach((g, gi) => {
      for (const x of g.lines) if (x.order < l.order && x.order > best) (best = x.order), (at = gi);
    });
    const g = { type: 'text', level: 1, header: false, title: '', lines: [l], recovered: true };
    // an eine Textgruppe direkt davor anhängen, sonst als eigene Gruppe
    if (at >= 0 && groups[at].type === 'text' && groups[at].lines[groups[at].lines.length - 1].order === best) groups[at].lines.push(l);
    else groups.splice(at + 1, 0, g);
  }
  const areas = new Set(lines.map((l) => l.area).filter((a) => a != null));
  const areaOf = (g) => (g.lines.length ? g.lines[0].area : null);
  const out = [];
  const blank = () => {
    if (out.length && out[out.length - 1] !== '') out.push('');
  };
  let prevArea = null, prevType = null;
  for (const g of groups) {
    const a = areaOf(g);
    if (areas.size > 1 && a != null && prevArea != null && a !== prevArea) {
      blank();
      out.push('---');
      out.push('');
    }
    if (a != null) prevArea = a;
    const spaced = ['heading', 'box', 'formula', 'table', 'sketch'].includes(g.type);
    if (spaced || (prevType && ['box', 'formula', 'table', 'sketch'].includes(prevType))) blank();
    switch (g.type) {
      case 'heading':
        out.push(`${'#'.repeat(g.level)} ${g.lines.map((l) => l.text).join(' ')}`);
        break;
      case 'bullet':
        for (const l of g.lines) out.push(`${'  '.repeat(g.level - 1)}- ${stripBullet(l.text)}`);
        break;
      case 'numbered':
        for (const l of g.lines) out.push(`${'  '.repeat(g.level - 1)}${RE_NUMBER.test(l.text) ? l.text : escapeLine(l.text)}`);
        break;
      case 'box':
        for (const l of g.lines) out.push(`> ${l.text}`);
        break;
      case 'example':
        for (const l of g.lines) out.push(`  ${escapeLine(l.text)}`);
        break;
      case 'formula':
        for (const l of g.lines) out.push(`$$ ${l.text.replace(/\$\$/g, '$')} $$`);
        break;
      case 'table': {
        const rows = g.lines.map((l) => tableCells(l.text).map((c) => c.replace(/\|/g, '/')));
        const cols = Math.max(...rows.map((r) => r.length));
        rows.forEach((r, ri) => {
          while (r.length < cols) r.push('');
          out.push(`| ${r.join(' | ')} |`);
          if (ri === 0 && g.header && rows.length > 1) out.push(`|${' --- |'.repeat(cols)}`);
        });
        break;
      }
      case 'sketch': {
        const title = (g.title || '').replace(/[|\]]/g, '/');
        const labels = g.lines.map((l) => l.text.replace(/[|\]]/g, '/'));
        out.push(`[Skizze${title ? `: ${title}` : ''}${labels.map((t) => ` | ${t}`).join('')}]`);
        break;
      }
      default:
        for (const l of g.lines) out.push(escapeLine(l.text));
    }
    prevType = g.type;
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return { markup: out.join('\n'), recovered: missing.length, dropped, lineCount: lines.length };
}

// ------------------------------------------------------------------ Tesseract-Zeilen → Markup
/**
 * Erkennung auf dem Gerät (PaddleOCR oder Tesseract): Wörter mit niedriger Sicherheit werden als [?…?] markiert,
 * fast sicher falsch gelesene (mittlere Sicherheit unter illegibleBelow) als [?], Absätze nach Abständen getrennt,
 * große Zeilen werden Überschriften, Aufzählungszeichen Stichpunkte.
 * @param {{text:string, x0,y0,x1,y1, conf?:number, words?:{text:string, conf?:number, mean?:number}[]}[]} lines
 * @param {{ unsureBelow?: number, illegibleBelow?: number }} [o]  Schwellen in Prozent (0–100)
 */
export function ocrLinesToMarkup(lines, { unsureBelow = 60, illegibleBelow = 0 } = {}) {
  const ls = (lines || [])
    .map((l) => {
      const words = l.words && l.words.length ? l.words : [{ text: l.text, conf: l.conf }];
      const parts = [];
      for (const w of words) {
        const t = clean(w.text);
        if (!t) continue;
        const conf = w.conf ?? 100;
        // illegibleBelow: mittlere Zeichensicherheit (mean) so niedrig, dass die Lesung fast immer falsch ist → als
        // unleserlich markieren statt einen geratenen Text auszugeben
        if (w.mean != null && w.mean < illegibleBelow) parts.push('[?]');
        else if (conf < 20 && !/[\p{L}\p{N}]{2}/u.test(t)) parts.push('[?]');
        else if (conf < unsureBelow && /[\p{L}\p{N}]/u.test(t)) parts.push(`[?${t.replace(/\?\]/g, '?')}?]`);
        else parts.push(t);
      }
      const text = parts.join(' ').replace(/(\[\?\]\s*){2,}/g, '[?] ');
      // h: Schrifthöhe der Zeile, wenn die Erkennung sie liefert (gedrehte Boxen: schräge Zeilen sind sonst zu hoch)
      return { text: text.trim(), h: Math.max(1, l.h ?? (l.y1 ?? 0) - (l.y0 ?? 0)), y0: l.y0 ?? 0, y1: l.y1 ?? 0, region: l.region };
    })
    .filter((l) => /[\p{L}\p{N}]/u.test(l.text.replace(/\[\?\]/g, '')));
  if (!ls.length) return '';
  const hs = ls.map((l) => l.h).sort((a, b) => a - b);
  const med = hs[Math.floor(hs.length / 2)];
  const out = [];
  ls.forEach((l, i) => {
    const prev = ls[i - 1];
    // neuer Absatz: große Lücke oder neuer Bereich der Tafel (Spalte/Tafelflügel)
    if (prev && (l.y0 - prev.y1 > med * 1.1 || (l.region != null && l.region !== prev.region))) out.push('');
    let t = l.text;
    const b = t.match(/^[•·*▪◦–-]\s*(.+)$/);
    if (l.h >= med * 1.4 && t.length <= 60 && !b) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      out.push(`${i === 0 ? '#' : '##'} ${t}`);
      return;
    }
    if (b && /^[•·*▪◦]/.test(t)) t = `- ${b[1]}`;
    else if (b && /^[–-]\s/.test(t)) t = `- ${b[1]}`;
    else t = escapeLine(t);
    out.push(t);
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ------------------------------------------------------------------ unsichere Stellen
const RE_UNSURE = /\[\?\]|\[\?((?:(?!\?\]|\[).)+)\?\]/g;

/**
 * Alle unsicheren/unleserlichen Stellen im Markup.
 * @returns {{ index:number, start:number, end:number, guess:string|null, line:number, context:string }[]}
 */
export function findUnsure(markup) {
  const s = String(markup ?? '');
  const out = [];
  let m;
  RE_UNSURE.lastIndex = 0;
  while ((m = RE_UNSURE.exec(s))) {
    const lineStart = s.lastIndexOf('\n', m.index - 1) + 1;
    let lineEnd = s.indexOf('\n', m.index);
    if (lineEnd < 0) lineEnd = s.length;
    const before = s.slice(Math.max(lineStart, m.index - 40), m.index);
    const after = s.slice(m.index + m[0].length, Math.min(lineEnd, m.index + m[0].length + 40));
    out.push({
      index: out.length,
      start: m.index,
      end: m.index + m[0].length,
      guess: m[1] != null ? m[1] : null,
      line: s.slice(0, m.index).split('\n').length - 1,
      context: `${before}…${after}`,
      before,
      after,
    });
  }
  return out;
}

/** Eine unsichere Stelle auflösen: Text einsetzen (null = als unleserlich [?] markiert lassen). */
export function resolveUnsure(markup, index, replacement) {
  const spot = findUnsure(markup)[index];
  if (!spot) return markup;
  const rep = replacement == null ? '[?]' : String(replacement);
  return markup.slice(0, spot.start) + rep + markup.slice(spot.end);
}

/** Alle Vorschläge übernehmen ([?x?] → x); unleserliche Stellen [?] bleiben. */
export function acceptAllUnsure(markup) {
  return String(markup ?? '').replace(RE_UNSURE, (m, g) => (g != null ? g : m));
}

// ------------------------------------------------------------------ Prüfungen
const squash = (s) => String(s).replace(/\s+/g, ' ').trim();

/**
 * Steht jede erkannte Zeile im Markup? (Schutz gegen verlorene Inhalte.)
 * Vergleicht ohne Leerraum-Unterschiede und ohne Markup-Zeichen am Zeilenanfang.
 * @returns {string[]} Zeilen, die fehlen
 */
export function missingLines(lines, markup) {
  const flat = squash(
    String(markup)
      .split('\n')
      .map((l) => l.replace(/^\s*(#{1,6}\s+|>\s?|\$\$|-\s+|\\)/, '').replace(/\$\$\s*$/, '').replace(/^\[Skizze:?/i, '').replace(/[|\]]/g, ' '))
      .join(' '),
  ).replace(/\s*\|\s*/g, ' ');
  const out = [];
  for (const l of lines || []) {
    const t = squash(String(l.text ?? '').replace(/[|\]]/g, ' ')).replace(/^[-*•–·▪◦]\s+/, '').replace(/\$\$/g, '$');
    if (t && !flat.includes(t)) out.push(l.text);
  }
  return out;
}

// ------------------------------------------------------------------ Vorschau als HTML (Anordnung)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Inline-Text als HTML: Hoch/Tief, Unterstreichung, unsichere Stellen hervorgehoben. */
export function inlineHtml(text) {
  const r = renderInline(text, { markUnsure: false });
  let html = '';
  let cur = -1;
  let buf = '';
  const flush = () => {
    if (!buf) return;
    let h = esc(buf);
    if (cur & SUP) h = `<sup>${h}</sup>`;
    if (cur & SUB) h = `<sub>${h}</sub>`;
    if (cur & UNDER) h = `<u>${h}</u>`;
    if (cur & STRIKE) h = `<s>${h}</s>`;
    if (cur & UNSURE) h = `<mark class="unsure">${h}</mark>`;
    html += h;
    buf = '';
  };
  for (let i = 0; i < r.text.length; i++) {
    if (r.styles[i] !== cur) {
      flush();
      cur = r.styles[i];
    }
    buf += r.text[i];
  }
  flush();
  return html;
}

function itemsHtml(items) {
  let html = '';
  for (const it of items) {
    const pad = `style="--lvl:${it.level}"`;
    if (it.kind === 'bullet') html += `<div class="pv-item pv-bullet" ${pad} data-line="${it.line}"><span class="pv-mark">•</span><span>${inlineHtml(it.text)}</span></div>`;
    else if (it.kind === 'number') html += `<div class="pv-item pv-number" ${pad} data-line="${it.line}"><span class="pv-mark">${esc(it.label)}</span><span>${inlineHtml(it.text)}</span></div>`;
    else html += `<div class="pv-item pv-text" ${pad} data-line="${it.line}">${inlineHtml(it.text)}</div>`;
  }
  return html;
}

/** Markup → HTML-Vorschau der Anordnung (getippt, nicht Handschrift). */
export function markupToHtml(markup) {
  let html = '';
  for (const b of parseMarkup(markup)) {
    switch (b.type) {
      case 'heading':
        html += `<div class="pv-h pv-h${b.level}" data-line="${b.line}">${inlineHtml(b.text)}</div>`;
        break;
      case 'lines':
        html += itemsHtml(b.items);
        break;
      case 'box':
        html += `<div class="pv-box" data-line="${b.items[0].line}">${itemsHtml(b.items)}</div>`;
        break;
      case 'formula':
        html += `<div class="pv-formula" data-line="${b.lines[0].line}">${b.lines.map((l) => `<div>${inlineHtml(l.text)}</div>`).join('')}</div>`;
        break;
      case 'table':
        html += `<table class="pv-table" data-line="${b.line}">${b.rows
          .map((r, ri) => `<tr>${r.map((c) => (b.header && ri === 0 ? `<th>${inlineHtml(c)}</th>` : `<td>${inlineHtml(c)}</td>`)).join('')}</tr>`)
          .join('')}</table>`;
        break;
      case 'sketch':
        html += `<div class="pv-sketch" data-line="${b.line}"><b>Skizze${b.title ? `: ${inlineHtml(b.title)}` : ''}</b>${b.labels.length ? `<div>${b.labels.map(inlineHtml).join(' · ')}</div>` : ''}</div>`;
        break;
      case 'rule':
        html += '<hr class="pv-rule">';
        break;
      case 'blank':
        html += '<div class="pv-blank"></div>';
        break;
    }
  }
  return html;
}

/** Alles, was geschrieben wird, als reiner Text (für Zählungen in Tests und die Vollständigkeitsprüfung). */
export function markupPlainText(markup, opts) {
  const parts = [];
  const add = (t) => parts.push(renderInline(t, opts).text);
  for (const b of parseMarkup(markup)) {
    if (b.type === 'heading') add(b.text);
    else if (b.type === 'lines' || b.type === 'box') for (const it of b.items) add(it.kind === 'number' ? `${it.label} ${it.text}` : it.text);
    else if (b.type === 'formula') b.lines.forEach((l) => add(l.text));
    else if (b.type === 'table') b.rows.forEach((r) => r.forEach(add));
    else if (b.type === 'sketch') (add(b.title), b.labels.forEach(add));
  }
  return parts.join('\n');
}
