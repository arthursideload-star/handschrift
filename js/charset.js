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

// Freiwillige Zeichen für „Foto → Handschrift“ (Formeln von der Tafel). Bewusst NICHT in GROUPS/ALL_CHARS:
// das Schreibblatt (sheet.js) und der Fortschritt zählen nur die Grundzeichen. Wer sie nicht zeichnet, bekommt
// Pfeile und Rechenzeichen aus den eigenen Glyphen zusammengesetzt und für den Rest eine Ersatzform (symbols.js).
export const EXTRA_CHARS = '→⇒πΔΣαβγδελμρσφωθ√∞';
export const EXTRA_GROUPS = [{ name: 'Formelzeichen (freiwillig)', chars: EXTRA_CHARS, optional: true }];

// Freiwillige Buchstabenpaare, die man oft in einem Zug schreibt. Sind sie gezeichnet, setzt js/layout.js sie
// abwechselnd mit den Einzelbuchstaben ein. Längere zuerst („sch“ vor „ch“).
export const PAIRS = ['sch', 'ch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'tt', 'll', 'ss', 'ff', 'mm', 'nn', 'th'];
EXTRA_GROUPS.push({ name: 'Buchstabenpaare (freiwillig)', chars: PAIRS, optional: true, pairs: true });
export const PAIR_HINT = 'Freiwillig – schreib das Paar in einem Zug, so wie du es im Heft machst. Dann sehen Wörter weniger nach Baukasten aus.';

export const HINTS = {
  '¨': 'Nur die zwei Umlaut-Punkte – so hoch, wie sie über einem kleinen „a“ stehen. Daraus baut die App ä, ö, ü, Ä, Ö, Ü, falls du die nicht einzeln zeichnest.',
  '.': 'Punkt auf der Grundlinie.',
  ',': 'Komma an der Grundlinie.',
  '-': 'Bindestrich auf halber x-Höhe.',
  '"': 'Anführungszeichen oben.',
  "'": 'Apostroph oben.',
  '→': 'Freiwillig. Ohne eigenen Pfeil setzt die App ihn aus deinem „-“ und „>“ zusammen.',
  '⇒': 'Freiwillig. Ohne eigenen Folgepfeil setzt die App ihn aus deinem „=“ und „>“ zusammen.',
};
export const EXTRA_HINT = 'Freiwillig – für Formeln von der Tafel (Foto → Handschrift). Solange du es nicht zeichnest, nimmt die App eine einfache Ersatzform.';

// Umlauts can be composed from the base letter plus the "¨" glyph.
export const COMPOSE = {
  ä: ['a', '¨', 0],
  ö: ['o', '¨', 0],
  ü: ['u', '¨', 0],
  Ä: ['A', '¨', -0.5],
  Ö: ['O', '¨', -0.5],
  Ü: ['U', '¨', -0.5],
};

// ×, · und ÷: als einfache Zeichen, außer die Formelzeichen dürfen bleiben (math)
const CALC = [
  [/(\d?)([½⅓⅔¼¾⅕⅙⅛⅜⅝⅞])/g, (_, d, f) => `${d ? `${d} ` : ''}${f.normalize('NFKC').replace('\u2044', '/')}`],
  [/×/g, 'x'],
  [/·|⋅/g, '*'],
  [/÷/g, ':'],
];
// Doppelbuchstaben und Ligaturen (stehen oft in Texten aus PDFs) schreibt man als zwei Buchstaben
const LETTERS = { æ: 'ae', œ: 'oe', Æ: 'Ae', Œ: 'Oe', ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' };
const REPLACE = [
  [/\r\n?/g, '\n'],
  [/[“”„‟«»″]/g, '"'],
  [/[‘’‚‛′´`]/g, "'"],
  [/[–—−‐‑]/g, '-'],
  [/[…⋯]/g, '...'],
  [/[‹›]/g, "'"],
  [/[⁄∕]/g, '/'],
  [/∗/g, '*'],
  [/[æœÆŒﬀ-ﬆ]/g, (c) => LETTERS[c]],
  [/ẞ/g, 'ß'],
  [/[  -​  　\t]/g, ' '],
];

// Remove the Markdown / LaTeX decoration ChatGPT tends to add.
export function stripMarkdown(s) {
  return s
    .split('\n')
    .map((line) => {
      let l = line;
      l = l.replace(/^\s{0,3}#{1,6}\s+/, ''); // headings
      l = l.replace(/^\s*>\s?/, ''); // quotes
      l = l.replace(/^(\s*)[*+•]\s+/, '$1- '); // bullets
      l = l.replace(/^\s*([-*_])(\s*\1){2,}\s*$/, ''); // horizontal rules
      l = l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
      l = l.replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s.,;:!?)]|$)/g, '$1$2'); // *italic*
      l = l.replace(/`+([^`]*)`+/g, '$1');
      l = l.replace(/!?\[([^\]]{1,300})\]\([^)]{0,2000}\)/g, '$1'); // links
      l = l.replace(/\\[()[\]]/g, ''); // \( \) \[ \]
      l = l.replace(/\$\$/g, '').replace(/\$(\S(?:[^$]*\S)?)\$/g, '$1'); // $Formel$; „5 $“ bleibt stehen
      l = l.replace(/\\cdot/g, '*').replace(/\\times/g, 'x').replace(/\\div/g, ':');
      l = l.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
      l = l.replace(/\\sqrt\{([^{}]*)\}/g, 'Wurzel($1)');
      l = l.replace(/\\(left|right|,|;|!|quad|qquad)/g, '');
      return l;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

function cutSpaces(l) {
  let n = l.length;
  while (n && l[n - 1] === ' ') n--;
  return l.slice(0, n);
}

export function normalizeText(text, { stripMd = true, math = false } = {}) {
  let s = String(text || '').normalize('NFC'); // „a“ + Punkte aus der Zwischenablage (Mac, PDF) → „ä“
  for (const [re, rep] of math ? REPLACE : [...REPLACE, ...CALC]) s = s.replace(re, rep);
  if (stripMd) s = stripMarkdown(s);
  return s.split('\n').map((l) => (l.endsWith(' ') ? cutSpaces(l) : l)).join('\n').trim();
}

// Zeichenweise Normalisierung für das Notizen-Layout (Foto → Handschrift): gleiche Regeln wie oben,
// aber Rechenzeichen (× · ÷) bleiben erhalten – die zeichnet die App aus den eigenen Glyphen
// (js/symbols.js), statt sie durch x, * oder : zu ersetzen. Gibt einen String zurück (… → ...).
const CHAR_MAP = new Map([
  ...[...'“”„‟«»″'].map((c) => [c, '"']),
  ...[...'‘’‚‛′´`'].map((c) => [c, "'"]),
  ...[...'–—−‐‑'].map((c) => [c, '-']),
  ['…', '...'],
  ['⋯', '...'],
  ...[...'‹›'].map((c) => [c, "'"]),
  ...[...'⁄∕'].map((c) => [c, '/']),
  ['∗', '*'],
  ['ẞ', 'ß'],
  ...Object.entries(LETTERS),
  ...[...'            ​  　\t'].map((c) => [c, ' ']),
]);
export function normalizeChar(ch) {
  return CHAR_MAP.get(ch) ?? ch;
}
