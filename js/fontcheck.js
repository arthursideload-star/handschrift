// Validates handwriting data (from a "Schrift laden" file or from IndexedDB) before the
// app uses it. A variant is { s: [stroke, …] }, a stroke a flat array x, y, p, x, y, p, …
// Anything malformed is dropped instead of crashing the layout or overwriting good letters.

// Grenzen: eine präparierte Schrift-Datei (oder Cloud-Zeile) mit Millionen Punkten würde sonst bei jedem Start den
// Tab einfrieren und sich in IndexedDB festsetzen. Echte Buchstaben liegen weit darunter.
export const LIMITS = { variants: 30, strokes: 200, strokeValues: 12000, keyLength: 4 };
const isStroke = (s) => Array.isArray(s) && s.length >= 3 && s.length <= LIMITS.strokeValues && s.every((n) => typeof n === 'number' && Number.isFinite(n));
const isVariant = (v) => !!v && typeof v === 'object' && Array.isArray(v.s) && v.s.length > 0 && v.s.length <= LIMITS.strokes && v.s.every(isStroke);
const isGlyphMap = (g) => !!g && typeof g === 'object' && !Array.isArray(g);

// -> { glyphs, kept, dropped }
export function cleanGlyphs(g) {
  const glyphs = {};
  let kept = 0;
  let dropped = 0;
  if (!isGlyphMap(g)) return { glyphs, kept, dropped };
  for (const [ch, list] of Object.entries(g)) {
    // Zeichen-Schlüssel sind einzelne Zeichen (ggf. mit Kombinationszeichen); „__proto__“, „constructor“ & Co. sind länger
    if (!ch || ch.length > LIMITS.keyLength || !Array.isArray(list)) {
      dropped++;
      continue;
    }
    const good = list.filter(isVariant).slice(0, LIMITS.variants);
    dropped += list.length - good.length;
    kept += good.length;
    if (good.length) glyphs[ch] = good;
  }
  return { glyphs, kept, dropped };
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
