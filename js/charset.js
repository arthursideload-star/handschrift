// Which characters the user can draw, and how typed text is normalised.

export const GROUPS = [
  { name: 'Kleinbuchstaben', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { name: 'Großbuchstaben', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: 'Umlaute & ß', chars: 'äöüÄÖÜß¨' },
  { name: 'Ziffern', chars: '0123456789' },
  { name: 'Satzzeichen', chars: '.,;:!?-()"\'/' },
  { name: 'Mathe & Sonstiges', chars: '+=%&*<>[]{}@€§#_°^|~' },
];

export const ALL_CHARS = GROUPS.flatMap((g) => [...g.chars]);

export const HINTS = {
  '¨': 'Nur die zwei Umlaut-Punkte – so hoch, wie sie über einem kleinen „a“ stehen. Daraus baut die App ä, ö, ü, Ä, Ö, Ü, falls du die nicht einzeln zeichnest.',
  '.': 'Punkt auf der Grundlinie.',
  ',': 'Komma an der Grundlinie.',
  '-': 'Bindestrich auf halber x-Höhe.',
  '"': 'Anführungszeichen oben.',
  "'": 'Apostroph oben.',
};

// Umlauts can be composed from the base letter plus the "¨" glyph.
export const COMPOSE = {
  ä: ['a', '¨', 0],
  ö: ['o', '¨', 0],
  ü: ['u', '¨', 0],
  Ä: ['A', '¨', -0.5],
  Ö: ['O', '¨', -0.5],
  Ü: ['U', '¨', -0.5],
};

const REPLACE = [
  [/\r\n?/g, '\n'],
  [/[“”„‟«»″]/g, '"'],
  [/[‘’‚‛′´`]/g, "'"],
  [/[–—−‐‑]/g, '-'],
  [/…/g, '...'],
  [/[  -​  　\t]/g, ' '],
  [/×/g, 'x'],
  [/·|⋅|∙/g, '*'],
  [/÷/g, ':'],
  // Symbols nobody can draw in "Meine Schrift" (they would silently disappear):
  // write them with characters from the set instead.
  [/²/g, '^2'],
  [/³/g, '^3'],
  [/¹/g, '^1'],
  [/⁰/g, '^0'],
  [/[⁴-⁹]/g, (c) => '^' + (c.charCodeAt(0) - 0x2070)],
  [/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080)],
  [/½/g, '1/2'],
  [/¼/g, '1/4'],
  [/¾/g, '3/4'],
  [/≈|≃|≅/g, '~'],
  [/≤|⩽/g, '<='],
  [/≥|⩾/g, '>='],
  [/≠/g, '=/='],
  [/±/g, '+/-'],
  [/∓/g, '-/+'],
  [/⇒|⟹|⇨/g, '=>'],
  [/⇔|⟺/g, '<=>'],
  [/→|⟶|➔|➜|➝/g, '->'],
  [/←|⟵/g, '<-'],
  [/∞/g, 'unendlich'],
  [/√/g, 'Wurzel '],
  [/π/g, 'pi'],
  [/Δ/g, 'Delta '],
  [/[µμ]/g, 'mu'],
  [/α/g, 'alpha'],
  [/β/g, 'beta'],
  [/λ/g, 'lambda'],
  [/Ω/g, 'Ohm'],
  [/∑/g, 'Summe '],
  [/∫/g, 'Integral '],
  [/‰/g, ' Promille'],
  [/[✓✔☑]/g, ''],
];

// ---------------------------------------------------------------- LaTeX (ChatGPT math)
const GREEK = {
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', Gamma: 'Gamma', delta: 'delta', Delta: 'Delta', epsilon: 'epsilon',
  varepsilon: 'epsilon', zeta: 'zeta', eta: 'eta', theta: 'theta', vartheta: 'theta', Theta: 'Theta', kappa: 'kappa',
  lambda: 'lambda', Lambda: 'Lambda', mu: 'mu', nu: 'nu', xi: 'xi', pi: 'pi', Pi: 'Pi', rho: 'rho', sigma: 'sigma',
  Sigma: 'Sigma', tau: 'tau', phi: 'phi', varphi: 'phi', Phi: 'Phi', chi: 'chi', psi: 'psi', Psi: 'Psi', omega: 'omega',
  Omega: 'Omega',
};
const LATEX_SYMBOLS = {
  cdot: '*', ast: '*', times: 'x', div: ':', pm: '+/-', mp: '-/+', approx: '~', sim: '~', simeq: '~', cong: '~',
  leq: '<=', le: '<=', leqslant: '<=', geq: '>=', ge: '>=', geqslant: '>=', neq: '=/=', ne: '=/=', equiv: '=',
  lt: '<', gt: '>', infty: 'unendlich', to: '->', rightarrow: '->', longrightarrow: '->', mapsto: '->', leftarrow: '<-',
  Rightarrow: '=>', Longrightarrow: '=>', implies: '=>', Leftrightarrow: '<=>', iff: '<=>', Leftarrow: '<=',
  degree: '°', circ: '°', percent: '%', ldots: '...', dots: '...', cdots: '...', mid: '|', vert: '|', in: ' in ',
  sum: 'Summe ', int: 'Integral ', prod: 'Produkt ', partial: 'd', nabla: 'Nabla', angle: 'Winkel ', perp: ' senkrecht ',
  parallel: ' parallel ', triangle: 'Dreieck ', cdotp: '*', colon: ':', setminus: '\\',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan', log: 'log',
  ln: 'ln', lg: 'lg', exp: 'exp', lim: 'lim', max: 'max', min: 'min', det: 'det', gcd: 'ggT',
};
// Commands whose argument is simply kept ("\text{cm}" → "cm").
const KEEP_ARG = new Set([
  'text', 'textrm', 'textbf', 'textit', 'textsf', 'texttt', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'mathbb',
  'mathcal', 'mathfrak', 'boldsymbol', 'bm', 'operatorname', 'boxed', 'fbox', 'underline', 'overline', 'emph', 'vec',
  'bar', 'hat', 'tilde', 'dot', 'ddot', 'widehat', 'widetilde', 'overrightarrow', 'mbox', 'hbox', 'textnormal',
  'displaystyle', 'textstyle', 'cancel', 'color', 'textcolor', 'underbrace', 'overbrace',
]);
// Commands that only change size/spacing – dropped.
const DROP = new Set(['left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'middle', 'nonumber', 'notag', 'limits', 'nolimits', 'displaystyle', 'textstyle', 'scriptstyle', 'label', 'tag']);
const SPACES = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad', 'enspace', 'thinspace', 'medspace', 'thickspace', 'hspace', 'space']);

/** Read one argument at i: {group}, \command or one character → [text, next index]. */
function latexArg(s, i) {
  while (s[i] === ' ') i++;
  if (s[i] === '{') {
    let depth = 0;
    for (let k = i; k < s.length; k++) {
      if (s[k] === '\\') { k++; continue; }
      if (s[k] === '{') depth++;
      else if (s[k] === '}' && --depth === 0) return [s.slice(i + 1, k), k + 1];
    }
    return [s.slice(i + 1), s.length];
  }
  if (s[i] === '\\') {
    const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
    return m ? [m[0], i + m[0].length] : ['', i + 1];
  }
  return i < s.length ? [s[i], i + 1] : ['', i];
}

const simple = (t) => /^(\d+([.,]\d+)?|[a-zA-Z])$/.test(t); // "12", "3,5", "x" need no brackets
const paren = (t) => (simple(t) ? t : `(${t})`);

/** LaTeX math → plain text that can be written by hand: "\frac{a+b}{2}" → "(a+b)/2". */
export function latexToText(src) {
  let s = String(src)
    .replace(/\\begin\{[a-zA-Z*]+\}(\{[^}]*\})?|\\end\{[a-zA-Z*]+\}/g, '')
    .replace(/\\\\(\[[^\]]*\])?/g, '\n') // line breaks of aligned/cases
    .replace(/\^\s*\\circ/g, '°')
    .replace(/\^\s*\{\s*\\circ\s*\}/g, '°');
  let out = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+\*?|.)/.exec(s.slice(i));
      if (!m) { i++; continue; }
      const name = m[1].replace(/\*$/, '');
      i += m[0].length;
      if (SPACES.has(name)) {
        if (name === 'hspace') i = latexArg(s, i)[1];
        out += ' ';
      } else if (DROP.has(name)) {
        // \left( → (  ;  \big| → |
      } else if (/^[dtc]?frac$/.test(name) || name === 'binom') {
        const [a, i1] = latexArg(s, i);
        const [b, i2] = latexArg(s, i1);
        i = i2;
        const A = latexToText(a).trim(), B = latexToText(b).trim();
        out += name === 'binom' ? `(${A} über ${B})` : `${paren(A)}/${paren(B)}`;
      } else if (name === 'sqrt') {
        let n = '';
        if (s[i] === '[') {
          const e = s.indexOf(']', i);
          n = s.slice(i + 1, e);
          i = e + 1;
        }
        const [a, i1] = latexArg(s, i);
        i = i1;
        out += `${n ? `${latexToText(n).trim()}. ` : ''}Wurzel(${latexToText(a).trim()})`;
      } else if (KEEP_ARG.has(name)) {
        if (name === 'color' || name === 'textcolor') i = latexArg(s, i)[1]; // colour name
        if (s[i] === '{' || name !== 'displaystyle') {
          const [a, i1] = latexArg(s, i);
          i = i1;
          out += latexToText(a);
        }
      } else if (name in LATEX_SYMBOLS) {
        out += LATEX_SYMBOLS[name];
      } else if (name in GREEK) {
        out += GREEK[name];
      } else if (/^[{}%&#_$]$/.test(name)) {
        out += name;
      } else if (/^[a-zA-Z]+$/.test(name)) {
        out += name; // unknown command: keep the word, lose the backslash
      }
      // separate a command word from a following letter: "\pi r" → "pi r", "\cdot x" ok
      if (/[a-zA-Z]$/.test(out) && /^[a-zA-Z]/.test(s.slice(i)) && s[i - 1] !== ' ') out += ' ';
      continue;
    }
    if (c === '^' || c === '_') {
      const [a, i1] = latexArg(s, i + 1);
      i = i1;
      const t = latexToText(a).trim();
      // subscripts are written inline ("x_{1}" → "x1"), exponents keep the ^
      if (c === '_' && /[a-zA-Z]{2,}\s*$/.test(out)) out = out.replace(/\s*$/, ' '); // "\lim_{x}" → "lim x"
      out += c === '_' ? t : `^${paren(t)}`;
      continue;
    }
    if (c === '{' || c === '}') { i++; continue; } // grouping braces
    if (c === '&') { i++; continue; } // alignment
    if (c === '~') { out += ' '; i++; continue; } // non-breaking space
    out += c;
    i++;
  }
  return out.replace(/[ \t]{2,}/g, ' ');
}

// Math in ChatGPT answers: $$…$$, \[…\], \(…\), $…$ (not "5 $ und 10 $").
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?=\S)([^$\n]+?)(?<=\S)\$(?!\d)/g;

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", ndash: '-', mdash: '-', hellip: '...' };

// Remove the Markdown / LaTeX decoration ChatGPT tends to add.
export function stripMarkdown(s) {
  s = s
    .replace(/【[^】]*】/g, '') // ChatGPT source markers
    .replace(/\[\^\d+\]/g, '') // footnote markers
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<sup>([^<]*)<\/sup>/gi, '^$1')
    .replace(/<\/?(p|b|i|u|em|strong|sub|span|div|small|mark|code|pre)(\s[^>]*)?>/gi, '')
    .replace(/&(nbsp|amp|lt|gt|quot|apos|#39|ndash|mdash|hellip);/g, (_, e) => ENTITIES[e])
    .replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}️‍⃣]/gu, '') // emojis
    .replace(MATH_RE, (_, a, b, c, d) => latexToText(a ?? b ?? c ?? d).trim());
  return s
    .split('\n')
    .map((line) => {
      let l = line;
      if (/^\s*(```|~~~)/.test(l)) return null; // code fences
      if (/\\[a-zA-Z]{2,}/.test(l)) l = latexToText(l); // LaTeX without $ … $ around it
      if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l)) return null; // table separator
      l = l.replace(/^\s*\|(.*)\|\s*$/, (_, inner) => inner.split('|').map((x) => x.trim()).join(' | ')); // table row
      l = l.replace(/^\s{0,3}#{1,6}\s+/, ''); // headings
      l = l.replace(/^\s*>\s?/, ''); // quotes
      l = l.replace(/^(\s*)[*+•]\s+/, '$1- '); // bullets
      l = l.replace(/^\s*([-*_])(\s*\1){2,}\s*$/, ''); // horizontal rules
      l = l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
      l = l.replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s.,;:!?)]|$)/g, '$1$2'); // *italic*
      l = l.replace(/`+([^`]*)`+/g, '$1');
      l = l.replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1'); // links
      l = l.replace(/(\S)[ \t]{2,}/g, '$1 '); // gaps left by removed markup (keep indentation)
      return l;
    })
    .filter((l) => l !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function normalizeText(text, { stripMd = true } = {}) {
  let s = (text || '').replace(/\r\n?/g, '\n');
  // Markdown/LaTeX first: it needs the original backticks and symbols.
  if (stripMd) s = stripMarkdown(s);
  for (const [re, rep] of REPLACE) s = s.replace(re, rep);
  return s.replace(/[ ]+\n/g, '\n').trim();
}
