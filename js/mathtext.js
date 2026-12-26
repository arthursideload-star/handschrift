// Formeln in Handschrift: LaTeX, wie ChatGPT es schreibt, wird zu gesetzten Brüchen, Wurzeln und Hochzahlen.
//
// Der Text bleibt ein normaler String. Was höher als eine Zeile ist (Bruch, Wurzel, Vektorpfeil), wird durch EIN
// Platzhalterzeichen ersetzt (privater Unicode-Bereich ab U+E000), das auf einen Eintrag in `atoms` zeigt. So laufen
// Zeilenumbruch, Listen, Tabellen usw. unverändert weiter, erst js/layout.js zeichnet den Platzhalter aus.
//
// Lauf (run) = { text, styles, atoms }: styles wie in js/board-doc.js (SUP/SUB), atoms =
//   { t:'frac', a:run, b:run } | { t:'sqrt', a:run, n:run|null } | { t:'over', a:run, kind:'line'|'arrow' }

import { latexToText, SUP, SUB } from './board-doc.js';
import { normalizeText } from './charset.js';

const ATOM0 = 0xe000;
const MAX_ATOMS = 2000;
const MAX_ARG = 2000; // Zeichen in einer Klammer; sonst wird es bei tausenden offenen Klammern quälend langsam
const MAX_DEPTH = 6;
const SUP_ON = '\ue800', SUB_ON = '\ue801', OFF = '\ue802';
const PUA = /[\ue000-\ue8ff]/g;

/** Platzhalter → Eintrag in atoms (sonst null). */
export function atomAt(ch, atoms) {
  if (!atoms || !atoms.length) return null;
  const i = ch.charCodeAt(0) - ATOM0;
  return i >= 0 && i < atoms.length ? atoms[i] : null;
}

const VULGAR = { '½': '12', '⅓': '13', '⅔': '23', '¼': '14', '¾': '34', '⅕': '15', '⅙': '16', '⅛': '18', '⅜': '38', '⅝': '58', '⅞': '78' };
const FUNCTIONS = new Set('sin cos tan cot arcsin arccos arctan sinh cosh tanh log ln lg exp lim min max sup inf det dim ker mod gcd deg arg'.split(' '));
const DOUBLE = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ' };
const MORE = {
  ast: '*', star: '*', bullet: '·', colon: ':', mid: '|', vert: '|', lvert: '|', rvert: '|', longrightarrow: '→', Longrightarrow: '⇒',
  longleftarrow: '←', gets: '←', land: 'und', lor: 'oder', cdots: '...', vdots: ':', quad: ' ', qquad: ' ', partial: 'd', prime: "'",
  lbrace: '(', rbrace: ')', lbrack: '[', rbrack: ']', rightleftharpoons: '⇌', equiv: '=', sim: '~', simeq: '≈', cong: '≈', propto: '~',
  triangle: 'Δ', Phi: 'φ', Theta: 'θ', Pi: 'π', Lambda: 'λ', Gamma: 'γ', vartheta: 'θ', varrho: 'ρ', hbar: 'h', ell: 'l',
};

/** Ende der Klammer, die bei s[i] === open aufgeht (Position der schließenden), sonst -1. */
function matching(s, i, open, close) {
  let d = 0;
  const last = Math.min(s.length, i + MAX_ARG);
  for (let k = i; k < last; k++) {
    if (s[k] === '\\') k++;
    else if (s[k] === open) d++;
    else if (s[k] === close && --d === 0) return k;
  }
  return -1;
}

/** Ein LaTeX-Argument ab i: {…}, \befehl oder ein Zeichen → { v, end } oder null. */
function argAt(s, i) {
  while (s[i] === ' ') i++;
  if (i >= s.length || s[i] === '\n') return null;
  if (s[i] === '{') {
    const e = matching(s, i, '{', '}');
    return e < 0 ? null : { v: s.slice(i + 1, e), end: e + 1 };
  }
  if (s[i] === '\\') {
    const m = /^\\[A-Za-z]+/.exec(s.slice(i, i + 24));
    return m ? { v: m[0], end: i + m[0].length } : null;
  }
  return /[\p{L}\p{N}]/u.test(s[i]) ? { v: s[i], end: i + 1 } : null;
}

/** Hohe Bausteine (Bruch, Wurzel, Strich/Pfeil darüber) durch Platzhalter ersetzen; `atoms` wird ergänzt. */
export function extractMath(src, atoms = [], depth = 0) {
  const s = String(src ?? '');
  if (depth >= MAX_DEPTH || !/[\\√½⅓⅔¼¾⅕⅙⅛⅜⅝⅞]/.test(s)) return { text: s, atoms };
  let out = '';
  let i = 0;
  const put = (atom, end) => {
    atoms.push(atom);
    out += String.fromCharCode(ATOM0 + atoms.length - 1);
    i = end;
  };
  while (i < s.length) {
    const c = s[i];
    if (atoms.length < MAX_ATOMS && c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(s.slice(i, i + 24));
      const cmd = m ? m[1] : '';
      const at = m ? i + m[0].length : i;
      if (/^[dtc]?frac$/.test(cmd)) {
        const a = argAt(s, at);
        const b = a && argAt(s, a.end);
        if (b) {
          put({ t: 'frac', a: parseRun(a.v, depth + 1), b: parseRun(b.v, depth + 1) }, b.end);
          continue;
        }
      } else if (cmd === 'sqrt') {
        let n = null, j = at;
        while (s[j] === ' ') j++;
        if (s[j] === '[') {
          const e = matching(s, j, '[', ']');
          if (e > 0) (n = s.slice(j + 1, e)), (j = e + 1);
        }
        const a = argAt(s, j);
        if (a) {
          put({ t: 'sqrt', a: parseRun(a.v, depth + 1), n: n ? parseRun(n, depth + 1) : null }, a.end);
          continue;
        }
      } else if (/^(vec|overrightarrow|overline|bar)$/.test(cmd)) {
        const a = argAt(s, at);
        if (a) {
          put({ t: 'over', kind: /^(vec|overr)/.test(cmd) ? 'arrow' : 'line', a: parseRun(a.v, depth + 1) }, a.end);
          continue;
        }
      }
    } else if (atoms.length < MAX_ATOMS && c === '√') {
      // √(a+b), √16, √x – so steht es in kopierten Lösungen
      const j = i + 1;
      if (s[j] === '(') {
        const e = matching(s, j, '(', ')');
        if (e > j + 1 && !s.slice(j, e).includes('\n')) {
          put({ t: 'sqrt', a: parseRun(s.slice(j + 1, e), depth + 1), n: null }, e + 1);
          continue;
        }
      }
      const m = /^(\d+(?:[.,]\d+)?|\p{L})/u.exec(s.slice(j, j + 24));
      if (m) {
        put({ t: 'sqrt', a: parseRun(m[0], depth + 1), n: null }, j + m[0].length);
        continue;
      }
    }
    if (VULGAR[c] && atoms.length < MAX_ATOMS) {
      put({ t: 'frac', a: parseRun(VULGAR[c][0], depth + 1), b: parseRun(VULGAR[c][1], depth + 1) }, i + 1);
      continue;
    }
    out += c;
    i++;
  }
  return { text: out, atoms };
}

/** LaTeX-Reste, die latexToText nicht kennt (\sin, \mathbb{R}, \text{…}, \, …). Brüche sind hier schon ersetzt. */
export function cleanLatex(s) {
  if (!s.includes('\\')) return s;
  let o = s.replace(/\\mathbb\s*\{?([NZQRC])\}?/g, (_, c) => DOUBLE[c]);
  o = o.replace(/\\(?:text|textbf|textit|mathrm|mathbf|mathit|mathsf|operatorname|boxed)\s*\{([^{}]*)\}/g, '$1');
  o = o.replace(/\\(?:left|right|big|Big|bigg|Bigg|bigl|bigr|displaystyle|limits|nolimits)(?![A-Za-z])\s*\.?/g, '');
  o = o.replace(/\\[,;:! ]/g, ' ').replace(/\\([%&_#])/g, '$1').replace(/\\\{/g, '(').replace(/\\\}/g, ')');
  o = o.replace(/\\([A-Za-z]+)/g, (m, n) => (FUNCTIONS.has(n) ? `${n} ` : (MORE[n] ?? m)));
  o = latexToText(o);
  return o.replace(/\\([A-Za-z]+)/g, '$1'); // unbekannter Befehl: lieber das Wort als einen Backslash schreiben
}

const SCRIPT_RE = /([\^_])(?:\{([^{}]*)\}|([+\-−]?\d+|[\p{L}\p{N}*'\ue000-\ue7ff]))/gu;
const markScripts = (s) => s.replace(SCRIPT_RE, (_, c, a, b) => (c === '^' ? SUP_ON : SUB_ON) + (a ?? b) + OFF);

/** Marken → Stil je Zeichen. */
function toStyles(s) {
  if (!/[\ue800-\ue802]/.test(s)) return { text: s, styles: null };
  let text = '';
  const styles = [];
  let st = 0;
  for (const c of s) {
    if (c === SUP_ON) st = SUP;
    else if (c === SUB_ON) st = SUB;
    else if (c === OFF) st = 0;
    else {
      text += c;
      for (let k = 0; k < c.length; k++) styles.push(st);
    }
  }
  return { text, styles: Uint8Array.from(styles) };
}

/** Inhalt eines Bruchs/einer Wurzel. */
export function parseRun(src, depth = 0) {
  const { text, atoms } = extractMath(src, [], depth);
  const t = markScripts(cleanLatex(text).replace(/[$\n]/g, ' '))
    .replace(/[{}]/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/[’′]/g, "'")
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { ...toStyles(t), atoms };
}

/** Mehrzeilige \[ … \] und $$ … $$ (so gibt ChatGPT Formeln aus) auf je eine Zeile bringen; Umgebungen auflösen. */
export function displayMath(src, wrap = (l) => `$$ ${l} $$`) {
  const block = (body) =>
    body
      .replace(/\\(?:begin|end)\s*\{[a-z*]+\}(?:\{[^{}]*\})?/g, ' ')
      .split(/\\\\(?:\[[^\]]*\])?/)
      .map((l) => l.replace(/(^|[^\\])&/g, '$1').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .map(wrap)
      .join('\n');
  return src
    .replace(/\\\[([\s\S]{1,4000}?)\\\]/g, (_, b) => `\n${block(b)}\n`)
    .replace(/\$\$([^$]{1,4000})\$\$/g, (m, b) => (b.includes('\n') || /\\\\|\\begin/.test(b) ? `\n${block(b)}\n` : m))
    .replace(/\n{3,}/g, '\n\n');
}

const cleanInput = (raw) => String(raw ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(PUA, '');

/** Form „Notizen“: nur die Blockformeln vorbereiten, den Rest macht js/notes-layout.js zeilenweise. */
export const prepareMarkup = (raw) => displayMath(cleanInput(raw)).trim();

/**
 * Form „Text“: Formatierung von ChatGPT entfernen, Formeln behalten.
 * @returns {{ text:string, styles:Uint8Array|null, atoms:object[] }}
 */
export function prepareText(raw, { stripMd = true } = {}) {
  const src = cleanInput(raw);
  if (!stripMd) return { text: normalizeText(src, { stripMd: false }), styles: null, atoms: [] };
  const { text, atoms } = extractMath(displayMath(src, (l) => `$$${l}$$`));
  let s = text.replace(/\$\$([^$]+)\$\$|\\\(([^\n]+?)\\\)|\$([^$\n]+)\$/g, (m, a, b, c) => {
    // „5 $ und 10 $“ ist keine Formel
    if (c != null && (/^\s|\s$/.test(c) || !/[\\^_=+\-*/<>\d\ue000-\ue7ff]|^\p{L}$/u.test(c))) return m;
    return markScripts(cleanLatex(a ?? b ?? c)).replace(/[{}]/g, '');
  });
  s = s.split('\n').map(cleanLatex).join('\n');
  // getippt: x^2, 10^-3, x^{n+1} (Unterstriche bleiben, „datei_name“ ist keine Formel)
  s = s.replace(/([\p{L}\p{N})\]])\^(?:\{([^{}\n]*)\}|([+\-−]?\d+|\p{L}))/gu, (_, p, a, b) => `${p}${SUP_ON}${a ?? b}${OFF}`);
  return { ...toStyles(normalizeText(s, { stripMd: true, math: true })), atoms };
}
