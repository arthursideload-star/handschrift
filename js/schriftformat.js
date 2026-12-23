// Schrift platzsparend verpacken (Tausendstel, ohne Stiftdruck): so liegt js/beispielschrift.json im Repository, und so
// geht die eigene Schrift an die Chat-Verbindung (js/chat-verbinden.js → scripts/chat-handler.mjs → scripts/chat/widget.js).
// Verpackt: { Zeichen: [Variante: [Strich: [x, y, x, y, …]]] } · in der App: { glyphs: { Zeichen: [{ s: [[x, y, Druck, …]] }] } }

export function unpackGlyphs(raw) {
  const glyphs = {};
  for (const [ch, list] of Object.entries(raw || {})) {
    glyphs[ch] = list.map((v) => ({
      s: v.map((s) => {
        const o = [];
        for (let i = 0; i < s.length; i += 2) o.push(s[i] / 1000, s[i + 1] / 1000, 0.5);
        return o;
      }),
    }));
  }
  return glyphs;
}

export function packGlyphs(glyphs, variants = 3) {
  const raw = {};
  for (const [ch, list] of Object.entries(glyphs || {})) {
    const out = (list || []).slice(0, variants).map((v) => (v.s || []).map((s) => {
      const o = [];
      for (let i = 0; i + 1 < s.length; i += 3) o.push(Math.round(s[i] * 1000), Math.round(s[i + 1] * 1000));
      return o;
    }).filter((s) => s.length)).filter((v) => v.length);
    if (out.length) raw[ch] = out;
  }
  return raw;
}
