// Validates handwriting data (from a "Schrift laden" file or from IndexedDB) before the
// app uses it. A variant is { s: [stroke, …] }, a stroke a flat array x, y, p, x, y, p, …
// Anything malformed is dropped instead of crashing the layout or overwriting good letters.

// Glyph units: baseline 0, cap line -1, editor view about -0.35..1.85 x -1.45..0.75, pressure 0..1.
// Generous bounds – anything beyond is garbage that would turn into NaN/huge strokes.
const COORD_MIN = -5;
const COORD_MAX = 10;
const isStroke = (s) => Array.isArray(s) && s.length >= 3 && s.length % 3 === 0 && s.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= COORD_MIN && n <= COORD_MAX);
const isVariant = (v) => !!v && typeof v === 'object' && Array.isArray(v.s) && v.s.length > 0 && v.s.every(isStroke);
const isGlyphMap = (g) => !!g && typeof g === 'object' && !Array.isArray(g);

export const MAX_FONT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_GLYPH_KEYS = 5000;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// -> { glyphs, kept, dropped }; throws a German Error when there are too many glyph keys
export function cleanGlyphs(g) {
  const glyphs = Object.create(null);
  let kept = 0;
  let dropped = 0;
  if (!isGlyphMap(g)) return { glyphs: {}, kept, dropped };
  const keys = Object.keys(g);
  if (keys.length > MAX_GLYPH_KEYS) throw new Error(`Die Schriftdatei enthält zu viele Zeichen (mehr als ${MAX_GLYPH_KEYS}).`);
  for (const ch of keys) {
    const list = g[ch];
    if (!ch || BAD_KEYS.has(ch) || !Array.isArray(list)) {
      dropped++;
      continue;
    }
    const good = list.filter(isVariant);
    dropped += list.length - good.length;
    kept += good.length;
    if (good.length) glyphs[ch] = good;
  }
  return { glyphs: { ...glyphs }, kept, dropped };
}

// Whole font file / stored font -> { font, kept, dropped, valid }
// valid = false when it is not handwriting data at all (no glyph map).
export function cleanFont(data) {
  if (!data || typeof data !== 'object' || !isGlyphMap(data.glyphs)) return { font: null, kept: 0, dropped: 0, valid: false };
  const print = cleanGlyphs(data.glyphs);
  const font = { version: 1, glyphs: print.glyphs };
  let { kept, dropped } = print;
  if (data.cursive && isGlyphMap(data.cursive.glyphs)) {
    const c = cleanGlyphs(data.cursive.glyphs);
    font.cursive = { glyphs: c.glyphs };
    kept += c.kept;
    dropped += c.dropped;
  }
  return { font, kept, dropped, valid: true };
}
