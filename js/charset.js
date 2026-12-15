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

// Freiwillig: Akzente und Sonderbuchstaben für Französisch und Spanisch (auch Italienisch/Portugiesisch gehen damit).
// Genauso wenig im Haupttutorial. Die App baut é, ñ, ç … aus dem EIGENEN Buchstaben und einem Akzent zusammen
// (layout.js, splitAccent); der Akzent ist die eigene Glyphe, sonst eine einfache Ersatzform (symbols.js markStrokes).
// Wer einen Buchstaben ganz selbst zeichnet, bekommt genau den (eine eigene Glyphe gewinnt immer).
// Die Akzente sind eigene Zeichen (nicht „^“ und „~“ aus „Mathe“, die sitzen auf der Zeile): ´ ` ˆ ˜ ¸ ; „¨“ gehört zu den Umlauten.
export const ACCENT_MARKS = '´`ˆ˜¸';
export const ACCENT_LOWER = 'àáâçèéêëíîïñóôùúûÿœæ';
export const ACCENT_UPPER = 'ÀÁÂÇÈÉÊËÍÎÏÑÓÔÙÚÛŸŒÆ';
export const ACCENT_PUNCT = '¿¡';
export const ACCENT_HINT = 'Freiwillig – Französisch, Spanisch. Solange du den Buchstaben nicht selbst zeichnest, setzt die App ihn aus deinem Buchstaben und dem Akzent zusammen.';
export const OPTIONAL_GROUPS = [
  { name: 'Akzente (freiwillig)', chars: ACCENT_MARKS, optional: true, hint: 'Freiwillig – für é, è, ñ, ç … Nur der Akzent, so wie er über (bzw. unter) einem kleinen Buchstaben sitzt; das graue Beispiel zeigt die Stelle.' },
  { name: 'Französisch & Spanisch, klein (freiwillig)', chars: ACCENT_LOWER, optional: true, hint: ACCENT_HINT },
  { name: 'Französisch & Spanisch, groß (freiwillig)', chars: ACCENT_UPPER, optional: true, hint: `${ACCENT_HINT} Großbuchstabe bis zur oberen Linie, der Akzent darüber.` },
  { name: 'Spanische Satzzeichen (freiwillig)', chars: ACCENT_PUNCT, optional: true, hint: 'Freiwillig. Ohne eigenes Zeichen dreht die App dein „?“ bzw. „!“ um.' },
  ...EXTRA_GROUPS.map((g) => ({ ...g, hint: null })),
];
export const OPTIONAL_CHARS = OPTIONAL_GROUPS.map((g) => g.chars).join('');

export const HINTS = {
  '¨': 'Nur die zwei Umlaut-Punkte – so hoch, wie sie über einem kleinen „a“ stehen. Daraus baut die App ä, ö, ü, Ä, Ö, Ü, falls du die nicht einzeln zeichnest.',
  '.': 'Punkt auf der Grundlinie.',
  ',': 'Komma an der Grundlinie.',
  '-': 'Bindestrich auf halber x-Höhe.',
  '"': 'Anführungszeichen oben.',
  "'": 'Apostroph oben.',
  '→': 'Freiwillig. Ohne eigenen Pfeil setzt die App ihn aus deinem „-“ und „>“ zusammen.',
  '⇒': 'Freiwillig. Ohne eigenen Folgepfeil setzt die App ihn aus deinem „=“ und „>“ zusammen.',
  '´': 'Freiwillig. Nur der Akut – so hoch, wie er über einem kleinen „e“ steht (graues Beispiel). Daraus baut die App é, á, í, ó, ú und É, Á …',
  '`': 'Freiwillig. Nur der Gravis – so hoch, wie er über einem kleinen „e“ steht. Daraus baut die App è, à, ù und È, À …',
  'ˆ': 'Freiwillig. Nur der Zirkumflex („Dach“) – so hoch, wie er über einem kleinen „e“ steht. Daraus baut die App ê, â, î, ô, û und Ê, Â …',
  '˜': 'Freiwillig. Nur die Tilde – so hoch, wie sie über einem kleinen „n“ steht. Daraus baut die App ñ und Ñ.',
  '¸': 'Freiwillig. Nur die Cedille – so, wie sie unter einem „c“ hängt, also unter der dicken Grundlinie. Daraus baut die App ç und Ç.',
  'œ': 'Freiwillig. Ohne eigenes Zeichen setzt die App dein „o“ und „e“ eng zusammen.',
  'æ': 'Freiwillig. Ohne eigenes Zeichen setzt die App dein „a“ und „e“ eng zusammen.',
  'Œ': 'Freiwillig. Ohne eigenes Zeichen setzt die App dein „O“ und „E“ eng zusammen.',
  'Æ': 'Freiwillig. Ohne eigenes Zeichen setzt die App dein „A“ und „E“ eng zusammen.',
};
export const EXTRA_HINT = 'Freiwillig – für Formeln von der Tafel (Foto → Handschrift). Solange du es nicht zeichnest, nimmt die App eine einfache Ersatzform.';

// Akzentbuchstaben: Zerlegung in Buchstabe + Akzent-Zeichen (Schlüssel einer Glyphe), z. B. é → ['e', '´'], ñ → ['n', '˜'].
const ACCENT_OF = { '\u0300': '`', '\u0301': '´', '\u0302': 'ˆ', '\u0303': '˜', '\u0308': '¨', '\u0327': '¸' };
const accentCache = new Map();
export function splitAccent(ch) {
  if (accentCache.has(ch)) return accentCache.get(ch);
  const d = ch.normalize('NFD');
  const mark = d.length === 2 ? ACCENT_OF[d[1]] : null;
  const r = mark && /^[A-Za-z]$/.test(d[0]) ? [d[0], mark] : null;
  accentCache.set(ch, r);
  return r;
}
/** œ æ Œ Æ aus zwei Buchstaben (eng zusammengesetzt) und ¿ ¡ als umgedrehtes ? bzw. !. */
export const LIGATURE = { 'œ': 'oe', 'Œ': 'OE', 'æ': 'ae', 'Æ': 'AE' };
export const INVERTED = { '¿': '?', '¡': '!' };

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
  [/·|⋅/g, '*'],
  [/÷/g, ':'],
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
      l = l.replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1'); // links
      l = l.replace(/\\[()[\]]/g, ''); // \( \) \[ \]
      l = l.replace(/\$+/g, '');
      l = l.replace(/\\cdot/g, '*').replace(/\\times/g, 'x').replace(/\\div/g, ':');
      l = l.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
      l = l.replace(/\\sqrt\{([^{}]*)\}/g, 'Wurzel($1)');
      l = l.replace(/\\(left|right|,|;|!|quad|qquad)/g, '');
      return l;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function normalizeText(text, { stripMd = true } = {}) {
  let s = (text || '').normalize('NFC'); // e + ´ (zwei Zeichen, z. B. aus macOS/PDF) → é
  for (const [re, rep] of REPLACE) s = s.replace(re, rep);
  if (stripMd) s = stripMarkdown(s);
  return s.replace(/[ ]+\n/g, '\n').trim();
}

// Zeichenweise Normalisierung für das Notizen-Layout (Foto → Handschrift): gleiche Regeln wie oben,
// aber Rechenzeichen (× · ÷) bleiben erhalten – die zeichnet die App aus den eigenen Glyphen
// (js/symbols.js), statt sie durch x, * oder : zu ersetzen. Gibt einen String zurück (… → ...).
const CHAR_MAP = new Map([
  ...[...'“”„‟«»″'].map((c) => [c, '"']),
  ...[...'‘’‚‛′´`'].map((c) => [c, "'"]),
  ...[...'–—−‐‑'].map((c) => [c, '-']),
  ['…', '...'],
  ...[...'            ​  　\t'].map((c) => [c, ' ']),
]);
export function normalizeChar(ch) {
  return CHAR_MAP.get(ch) ?? ch;
}
