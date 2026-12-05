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
  [/[\u00AD\uFEFF\u200B-\u200D\u2060]/g, ''], // invisible: soft hyphen, BOM, zero-width chars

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
      l = l.replace(/^(\s*)[*•]\s+/, '$1- '); // bullets
      l = l.replace(/^\s*([-*_])(\s*\1){2,}\s*$/, ''); // horizontal rules
      // Emphasis only when the marks hug the words ("**fett**", "*kursiv*"): maths such as
      // "5 *3 * 2 = 30" or "2**3 + 4**5" must survive.
      l = l.replace(/(^|[^\w*])\*\*(\S(?:.*?\S)?)\*\*(?![\w*])/g, '$1$2');
      l = l.replace(/(^|[^\w_])__(\S(?:.*?\S)?)__(?![\w_])/g, '$1$2');
      l = l.replace(/(^|[\s(])\*(?!\s)([^*\n]*?[^*\s])\*(?=[\s.,;:!?)]|$)/g, '$1$2'); // *italic*
      l = l.replace(/`+([^`]*)`+/g, '$1');
      l = l.replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1'); // links
      l = l.replace(/\\[()[\]]/g, ''); // \( \) \[ \]
      // $...$ / $$...$$ only when it wraps LaTeX-like content; "10$" or "5$ und 10$" stay
      l = l.replace(/\$\$?(\S(?:[^$\n]*?\S)?)\$\$?/g, (m, inner) => (/[A-Za-z\\=^_{}]/.test(inner) ? inner : m));
      l = l.replace(/\\cdot/g, '*').replace(/\\times/g, 'x').replace(/\\div/g, ':');
      l = l.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
      l = l.replace(/\\sqrt\{([^{}]*)\}/g, 'Wurzel($1)');
      l = l.replace(/\\(left|right|,|;|!|quad|qquad)/g, '');
      return l;
    })
    .join('\n')
    .replace(/\n{5,}/g, '\n\n\n\n'); // keep up to 3 blank lines
}

export function normalizeText(text, { stripMd = true } = {}) {
  let s = text || '';
  for (const [re, rep] of REPLACE) s = s.replace(re, rep);
  if (stripMd) s = stripMarkdown(s);
  return s.replace(/[ ]+\n/g, '\n').replace(/^(?:[ ]*\n)+/, '').trimEnd();
}
