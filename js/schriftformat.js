// Schrift platzsparend verpacken (Tausendstel, ohne Stiftdruck): so liegt js/beispielschrift.json im Repository, und so
// geht die eigene Schrift an die Chat-Verbindung (js/chat-verbinden.js → scripts/chat-handler.mjs → scripts/chat/widget.js).
// Verpackt: { Zeichen: [Variante: [Strich: [x, y, x, y, …]]] } · in der App: { glyphs: { Zeichen: [{ s: [[x, y, Druck, …]] }] } }
// Außerdem steht hier alles, was man mit einer Schrift aus der App macht, ohne sie zu zeichnen: zählen, vergleichen, mischen.
// Eine Schrift hat zwei Teile: glyphs (Druckschrift) und cursive.glyphs (Schreibschrift). Wer nur glyphs anfasst, verliert die
// Schreibschrift. Deshalb bitte überall diese Funktionen nehmen.

/** press: Stiftdruck in Hundertsteln, gleich aufgebaut wie raw, eine Zahl je Punkt (nur beim Füller nötig) */
export function unpackGlyphs(raw, press) {
  const glyphs = {};
  for (const [ch, list] of Object.entries(raw || {})) {
    glyphs[ch] = list.map((v, vi) => ({
      s: v.map((s, si) => {
        const d = press?.[ch]?.[vi]?.[si];
        const o = [];
        for (let i = 0; i < s.length; i += 2) o.push(s[i] / 1000, s[i + 1] / 1000, d ? (d[i / 2] ?? 50) / 100 : 0.5);
        return o;
      }),
    }));
  }
  return glyphs;
}

export const MAX_VARIANTS = 10; // so viele erlaubt die App je Zeichen
/** Nur wenn die Schrift verpackt größer als max Zeichen ist: überall gleich viele Varianten weglassen, nie Zeichen */
export function thin(raw, max) {
  let out = raw;
  for (let n = MAX_VARIANTS - 1; n > 0 && JSON.stringify(out).length > max; n--) {
    out = { ...raw };
    for (const k of ['g', 'c', 'd', 'dc']) if (raw[k]) out[k] = Object.fromEntries(Object.entries(raw[k]).map(([ch, list]) => [ch, list.slice(0, n)]));
  }
  return out;
}

function packWith(glyphs, variants, point) {
  const raw = {};
  for (const [ch, list] of Object.entries(glyphs || {})) {
    const out = (list || []).slice(0, variants).map((v) => (v.s || []).map((s) => {
      const o = [];
      for (let i = 0; i + 1 < s.length; i += 3) o.push(...point(s, i));
      return o;
    }).filter((s) => s.length)).filter((v) => v.length);
    if (out.length) raw[ch] = out;
  }
  return raw;
}
export const packGlyphs = (glyphs, variants = MAX_VARIANTS) => packWith(glyphs, variants, (s, i) => [Math.round(s[i] * 1000), Math.round(s[i + 1] * 1000)]);
export const packPressure = (glyphs, variants = MAX_VARIANTS) => packWith(glyphs, variants, (s, i) => [Math.min(100, Math.max(0, Math.round((s[i + 2] ?? 0.5) * 100)))]);

// ------------------------------------------------------------------ Einstellungen der Website
export const KINDS = ['table', 'mindmap', 'timeline'];
const PAPER_KEYS = ['leer', 'liniert-eng', 'liniert', 'liniert-weit', 'kariert-eng', 'kariert', 'kariert-weit', 'punkte-eng', 'punkte', 'punkte-weit'];
const RANGES = { chaos: [0, 100, 35], gross: [50, 160, 100], zeile: [0, 16, 0], rand: [3, 30, 8], neigung: [-20, 25, 0], buchstabe: [20, 250, 100], wort: [40, 250, 100] };

/** state.settings der App → { chaos, gross, zeile, rand, neigung, buchstabe, wort, papier, blatt, formen } */
export const packSettings = (s) => cleanSettings({
  chaos: s.messiness, gross: s.size, zeile: s.lineSpacing, rand: s.margin, neigung: s.slant, buchstabe: s.letterSpacing, wort: s.wordSpacing, papier: s.paper, blatt: s.paperColor,
  formen: Object.fromEntries(KINDS.map((k) => [k, { gross: s[`${k}Size`], bunt: s[`${k}Color`], papier: s[`${k}Paper`] }])),
});

/** Nur bekannte Felder mit gültigen Werten; alles andere wird zum Standard. Läuft auch auf dem Server. */
export function cleanSettings(e) {
  const o = {};
  const num = (v, [min, max, std]) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : std);
  for (const [k, r] of Object.entries(RANGES)) o[k] = num(e?.[k], r);
  o.papier = PAPER_KEYS.includes(e?.papier) ? e.papier : 'liniert';
  o.blatt = ['weiss', 'gelb', 'grau', 'dunkel'].includes(e?.blatt) ? e.blatt : 'weiss';
  o.formen = Object.fromEntries(KINDS.map((k) => {
    const f = e?.formen?.[k];
    return [k, { gross: num(f?.gross, RANGES.gross), bunt: f?.bunt !== false, papier: PAPER_KEYS.includes(f?.papier) ? f.papier : 'leer' }];
  }));
  return o;
}

// ------------------------------------------------------------------ Schrift der App: zählen, vergleichen, mischen
const goodKey = (ch) => ch.length > 0 && ch.length <= 4; // wie fontcheck.js; „__proto__“ & Co. sind länger
const isMap = (g) => !!g && typeof g === 'object' && !Array.isArray(g);
const PARTS = [(f) => f?.glyphs, (f) => f?.cursive?.glyphs]; // Druckschrift, Schreibschrift
const chars = (glyphs) => (isMap(glyphs) ? Object.keys(glyphs).filter((ch) => goodKey(ch) && Array.isArray(glyphs[ch]) && glyphs[ch].length) : []);

const keys = new WeakMap();
/** Woran man eine Variante wiedererkennt: an ihren Strichen (Varianten werden nie nachträglich verändert). */
export function variantKey(v) {
  if (!v || typeof v !== 'object') return JSON.stringify(v ?? null);
  let k = keys.get(v);
  if (k === undefined) keys.set(v, (k = JSON.stringify(v.s ?? v)));
  return k;
}

/** Anzahl gezeichneter Zeichen, Druck- und Schreibschrift zusammen */
export const countGlyphs = (font) => PARTS.reduce((n, part) => n + chars(part(font)).length, 0);

/** Kopie, die sich nicht mitverändert, wenn in der App weitergezeichnet wird (die Varianten selbst werden geteilt) */
export function copyFont(font) {
  const copy = (glyphs) => Object.fromEntries(chars(glyphs).map((ch) => [ch, [...glyphs[ch]]]));
  const cursive = copy(font?.cursive?.glyphs);
  return { version: 1, glyphs: copy(font?.glyphs), ...(Object.keys(cursive).length ? { cursive: { glyphs: cursive } } : {}) };
}

/** Gleiche Zeichen mit den gleichen Varianten? Die Reihenfolge der Zeichen ist egal (Postgres sortiert sie um). */
export function sameFont(a, b) {
  return PARTS.every((part) => {
    const x = part(a);
    const y = part(b);
    const list = chars(x);
    return list.length === chars(y).length && list.every((ch) => Array.isArray(y?.[ch]) && x[ch].length === y[ch].length && x[ch].every((v, i) => variantKey(v) === variantKey(y[ch][i])));
  });
}

/**
 * Zwei Stände einer Schrift mischen, Variante für Variante.
 *   base   letzter gemeinsamer Stand (null: unbekannt, dann bleibt alles aus beiden)
 *   mine   der eigene Stand · theirs  der andere (Cloud, anderer Tab)
 *   trust  true: Was gegenüber base bei theirs fehlt, wurde dort wirklich gelöscht. false: Dazwischen kann eine alte App
 *          fremde Buchstaben einfach überschrieben haben. Dann bleibt das Fehlende erhalten.
 * Eigene Löschungen (in base, nicht mehr in mine) gelten immer.
 */
export function mergeFonts(base, mine, theirs, trust = true) {
  const [print, cursive] = PARTS.map((part) => {
    const b = part(base);
    const m = part(mine);
    const o = part(theirs);
    const out = {};
    for (const ch of new Set([...chars(o), ...chars(m)])) {
      const ks = (g) => new Set((Array.isArray(g?.[ch]) ? g[ch] : []).map(variantKey));
      const inBase = ks(b);
      const inMine = ks(m);
      const inTheirs = ks(o);
      const list = (o?.[ch] || []).filter((v) => inMine.has(variantKey(v)) || !inBase.has(variantKey(v))); // sonst: hier gelöscht
      const seen = new Set(inTheirs);
      for (const v of m?.[ch] || []) {
        const k = variantKey(v);
        if (seen.has(k) || (trust && inBase.has(k))) continue; // schon drin bzw. dort gelöscht
        seen.add(k);
        list.push(v);
      }
      if (list.length) out[ch] = list;
    }
    return out;
  });
  return { version: 1, glyphs: print, ...(Object.keys(cursive).length ? { cursive: { glyphs: cursive } } : {}) };
}
