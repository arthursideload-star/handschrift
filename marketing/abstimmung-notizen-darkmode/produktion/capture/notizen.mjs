// Vorschau „Ästhetische Notizen“: derselbe Notizen-Text wie im Modus „Notizen (Tafelbild)“ der App
// (capture/notizen-texte.json), aber farbig und besser angeordnet – vier Designs (A5).
// Alle Handschrift kommt aus dem echten Layout-Code der App (js/layout.js, js/diagrams.js) mit der Testschrift der
// Startseiten-Beispiele (tests/bots/lib/glyphs.mjs, wie scripts/beispiele.mjs). Neu ist nur die Gestaltung:
// Farben, Anordnung, Textmarker, Kästen, Washi-Tape, Sterne. Es kommt kein Wort dazu und keins fällt weg
// (wird am Ende jedes Designs geprüft). Ausgabe: render/assets/notizen/<name>.svg und .png
//   node capture/notizen.mjs
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('../../../../', import.meta.url).pathname.replace(/\/$/, '');
const { layoutText } = await import(`${REPO}/js/layout.js`);
const { handPath } = await import(`${REPO}/js/diagrams.js`);
const { paperOps } = await import(`${REPO}/js/paper.js`);
const { normalizeText } = await import(`${REPO}/js/charset.js`);
const { toQuads } = await import(`${REPO}/js/geom.js`);
const { buildFont } = await import(`${REPO}/tests/bots/lib/glyphs.mjs`);

const OUT = new URL('../render/assets/notizen/', import.meta.url).pathname;
const TEXTS = JSON.parse(readFileSync(new URL('./notizen-texte.json', import.meta.url), 'utf8'));
mkdirSync(OUT, { recursive: true });
const FONT = buildFont({ variants: 3 });
const PAGE = { w: 148, h: 210 };
const f2 = (v) => Math.round(v * 100) / 100;

function rngOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pathD = (strokes) => strokes.map((s) => { const q = toQuads(s); return `M${f2(q.start[0])} ${f2(q.start[1])}` + q.segs.map(([cx, cy, x, y]) => `Q${f2(cx)} ${f2(cy)} ${f2(x)} ${f2(y)}`).join(''); }).join('');
const ink = (strokes, color, w) => `<path d="${pathD(strokes)}" fill="none" stroke="${color}" stroke-width="${f2(w)}" stroke-linecap="round" stroke-linejoin="round"/>`;

// Handschrift setzen. y = Grundlinie der ersten Zeile.
let USED = [];
function hw(text, { x, y, w = 124, cap = 3.4, color = '#1d2433', seed = 1, spacing, pen, align = 'left', mess = 0.3, deco = false }) {
  if (!deco) USED.push(text);
  const geo = { left: x, right: x + w, firstBaseline: y, spacing: spacing ?? cap * 2.05, bottom: 209 };
  const r = layoutText(normalizeText(text, {}), FONT, { page: PAGE, geo, capHeight: cap, messiness: mess, slant: 0, letterSpacing: 1, wordSpacing: 1, seed, align, symbols: true });
  if (r.missing.size) console.warn('fehlt:', [...r.missing].join(''), 'in', text);
  const rows = r.rows.filter((q) => q.page === 0 || q.page === undefined);
  return {
    svg: ink(r.pages[0].strokes, color, pen ?? Math.max(0.3, cap * 0.105)),
    x0: Math.min(...rows.map((q) => q.x0)), x1: Math.max(...rows.map((q) => q.x1)),
    last: rows.length ? rows[rows.length - 1].y : y, rows,
  };
}
// Textmarker hinter einer Zeile (leicht schief, weiche Enden).
function marker(x0, x1, base, cap, color, seed = 1, { op = 0.62, thick = 0.95, lift = 0.36 } = {}) {
  const r = rngOf(seed); const y = base - cap * lift; const h = cap * thick; const tilt = (r() - 0.5) * 0.8;
  const a = [x0 - 1.6, y - h / 2 + tilt], b = [x1 + 1.8, y - h / 2 - tilt + (r() - 0.5) * 0.5], c = [x1 + 2.4, y + h / 2 - tilt], d = [x0 - 1.0, y + h / 2 + tilt + (r() - 0.5) * 0.4];
  return `<path d="M${f2(a[0])} ${f2(a[1])} L${f2(b[0])} ${f2(b[1])} Q${f2(c[0] + 0.8)} ${f2((b[1] + c[1]) / 2)} ${f2(c[0])} ${f2(c[1])} L${f2(d[0])} ${f2(d[1])} Q${f2(a[0] - 0.9)} ${f2((a[1] + d[1]) / 2)} ${f2(a[0])} ${f2(a[1])}Z" fill="${color}" opacity="${op}" style="mix-blend-mode:multiply"/>`;
}
const line = (pts, color, w, seed = 1, m = 0.3) => ink([handPath(pts, rngOf(seed), m)], color, w);
function box(x, y, w, h, { fill = 'none', stroke = '#1d2433', sw = 0.45, rx = 3, seed = 1, dash = false } = {}) {
  const r = rngOf(seed); const o = () => (r() - 0.5) * 0.9;
  const sides = [
    [[x - 0.6, y + o() * 0.4], [x + w + 0.8, y + o() * 0.4]],
    [[x + w + o() * 0.4, y - 0.5], [x + w + o() * 0.4, y + h + 0.7]],
    [[x + w + 0.6, y + h + o() * 0.4], [x - 0.9, y + h + o() * 0.4]],
    [[x + o() * 0.4, y + h + 0.5], [x + o() * 0.4, y - 0.8]],
  ];
  const border = sides.map((s, i) => ink([handPath(s, rngOf(seed * 7 + i), 0.35)], stroke, sw)).join('');
  const bg = fill !== 'none' ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(rx, 1.2)}" fill="${fill}"/>` : '';
  return bg + (dash ? `<g stroke-dasharray="1.6 1.4">${border}</g>` : border);
}
function wobbleEllipse(cx, cy, rx, ry, seed = 1) {
  const r = rngOf(seed); const a0 = -2.2 + r() * 0.5; const n = 60; const p = r() * 6.28; const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; const a = a0 + (Math.PI * 2 + 0.28) * t; const k = 1 + 0.03 * Math.sin(3 * a + p) + 0.04 * t; out.push(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, 0.5); }
  return out;
}
const ellipse = (cx, cy, rx, ry, { fill = 'none', stroke = '#1d2433', sw = 0.45, seed = 1 } = {}) =>
  (fill !== 'none' ? `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>` : '') + ink([wobbleEllipse(cx, cy, rx, ry, seed)], stroke, sw);
function star(cx, cy, R, color, { fill = 'none', seed = 1, sw = 0.45, points = 5 } = {}) {
  const pts = []; for (let i = 0; i <= points * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / points; const rr = i % 2 ? R * 0.45 : R; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  const poly = `<polygon points="${pts.map((p) => p.map(f2).join(',')).join(' ')}" fill="${fill}"/>`;
  return (fill !== 'none' ? poly : '') + ink([handPath(pts, rngOf(seed), 0.2, 0.6)], color, sw);
}
function sparkle(cx, cy, R, color, sw = 0.45) {
  const s = R * 0.22; const pts = [[cx, cy - R], [cx + s, cy - s], [cx + R, cy], [cx + s, cy + s], [cx, cy + R], [cx - s, cy + s], [cx - R, cy], [cx - s, cy - s], [cx, cy - R]];
  return `<polygon points="${pts.map((p) => p.map(f2).join(',')).join(' ')}" fill="${color}" stroke="${color}" stroke-width="${sw}" stroke-linejoin="round"/>`;
}
const check = (x, y, color, s = 1, seed = 1) => line([[x, y], [x + 1.3 * s, y + 1.5 * s], [x + 4 * s, y - 2.4 * s]], color, 0.55 * s, seed, 0.1);
function heart(cx, cy, s, color) {
  return `<path d="M${cx} ${cy + s * 0.9} C ${cx - s * 1.6} ${cy - s * 0.2}, ${cx - s * 0.7} ${cy - s * 1.4}, ${cx} ${cy - s * 0.45} C ${cx + s * 0.7} ${cy - s * 1.4}, ${cx + s * 1.6} ${cy - s * 0.2}, ${cx} ${cy + s * 0.9}Z" fill="${color}"/>`;
}
function arrow(pts, color, w = 0.45, seed = 1) {
  const p = handPath(pts, rngOf(seed), 0.25, 0.8); const n = p.length / 3; const tx = p[(n - 1) * 3], ty = p[(n - 1) * 3 + 1]; const px = p[(n - 4) * 3], py = p[(n - 4) * 3 + 1];
  const ang = Math.atan2(ty - py, tx - px); const head = [-0.5, 0.5].map((d) => [[tx - Math.cos(ang + d) * 2.2, ty - Math.sin(ang + d) * 2.2], [tx, ty]]);
  return ink([p], color, w) + head.map((h, i) => line(h, color, w, seed + i, 0.05)).join('');
}
function washi(x, y, w, h, rot, color, pattern = 'dots', id = 'w') {
  // Klebeband mit gezackten (gerissenen) Enden
  const n = 6, poly = [];
  for (let i = 0; i <= n; i++) poly.push([i % 2 ? 0.9 : 0, (h * i) / n]);
  for (let i = n; i >= 0; i--) poly.push([w - (i % 2 ? 0.9 : 0), (h * i) / n]);
  const pts = poly.map((p) => p.map(f2).join(',')).join(' ');
  const pat = pattern === 'dots'
    ? Array.from({ length: Math.floor(w / 3.2) }, (_, i) => Array.from({ length: 3 }, (_, j) => `<circle cx="${f2(2 + i * 3.2 + (j % 2) * 1.6)}" cy="${f2(h * (0.22 + j * 0.28))}" r="0.55" fill="#fff" opacity="0.8"/>`).join('')).join('')
    : Array.from({ length: Math.ceil(w / 2.6) + 4 }, (_, i) => `<path d="M${f2(i * 2.6 - h)} ${h} L${f2(i * 2.6)} 0" stroke="#fff" stroke-width="0.7" opacity="0.55"/>`).join('');
  return `<g transform="translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2})"><clipPath id="${id}"><polygon points="${pts}"/></clipPath><g clip-path="url(#${id})"><rect width="${w}" height="${h}" fill="${color}" opacity="0.88"/>${pat}</g></g>`;
}
function sticker(x, y, w, h, rot, fill, text, { color = '#fff', cap = 3.2, seed = 1 } = {}) {
  const t = hw(text, { x: 0, y: 0, w: w - 4, cap, color, seed, align: 'center' });
  const ty = h / 2 + cap / 2;
  return `<g transform="translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2})" filter="url(#shadow)"><rect x="-0.9" y="-0.9" width="${w + 1.8}" height="${h + 1.8}" rx="${h / 2 + 0.9}" fill="#fff"/><rect width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/><g transform="translate(2 ${ty})">${t.svg}</g></g>`;
}
function paper(kind, bg, color = 'weiss', tint) {
  const p = paperOps(kind, color, PAGE, 0, 8);
  const ops = p.ops.map((o) => (o.t === 'line' ? `<line x1="${f2(o.x1)}" y1="${f2(o.y1)}" x2="${f2(o.x2)}" y2="${f2(o.y2)}" stroke="${tint || o.color}" stroke-width="${o.width}"/>` : `<circle cx="${f2(o.x)}" cy="${f2(o.y)}" r="${o.r}" fill="${tint || o.color}"/>`)).join('');
  return `<rect width="148" height="210" fill="${bg}"/>${ops}`;
}
const DEFS = `<defs><filter id="shadow" x="-20%" y="-40%" width="140%" height="190%"><feDropShadow dx="0" dy="0.5" stdDeviation="0.6" flood-color="#1d2433" flood-opacity="0.22"/></filter></defs>`;
const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 210" width="1480" height="2100">${DEFS}${body}</svg>\n`;

// Zeile „Begriff: Rest“ – Begriff farbig, Rest dahinter in einer zweiten Farbe.
function termLine(term, rest, { x, y, cap = 3.2, termColor, restColor = '#5f5b70', seed = 1, w = 110 }) {
  const a = hw(term, { x, y, cap, color: termColor, seed, w });
  const b = hw(rest, { x: a.x1 + cap * 0.62, y, cap, color: restColor, seed: seed + 50, w: x + w - a.x1 - cap * 0.62 });
  return a.svg + b.svg;
}
// „Begriff: Rest“ am ersten Doppelpunkt teilen (Doppelpunkt bleibt am Begriff).
const splitTerm = (s) => { const i = s.indexOf(':'); return i < 0 ? [s, ''] : [s.slice(0, i + 1), s.slice(i + 1).trim()]; };

// ---- Notizen-Markup (wie js/board-doc.js, nur die hier benutzten Formen) → Blöcke
function parse(markup) {
  const out = [];
  for (const raw of markup.split('\n')) {
    if (!raw.trim()) continue;
    if (raw.startsWith('## ')) out.push({ t: 'h2', text: raw.slice(3) });
    else if (raw.startsWith('# ')) out.push({ t: 'h1', text: raw.slice(2) });
    else if (raw.startsWith('- ')) out.push({ t: 'li', text: raw.slice(2) });
    else if (raw.startsWith('> ')) out.push({ t: 'box', text: raw.slice(2) });
    else if (raw.startsWith('|')) {
      if (/^\|[\s|:-]+\|$/.test(raw.trim())) continue; // |---|---|
      const cells = raw.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const last = out[out.length - 1];
      if (last && last.t === 'table') last.rows.push(cells); else out.push({ t: 'table', rows: [cells] });
    } else if (raw.startsWith('  ')) out.push({ t: 'indent', text: raw.trim() });
    else out.push({ t: 'p', text: raw });
  }
  return out;
}
// Wortprüfung: geschriebene Wörter == Wörter im Notizen-Text (Doppelpunkte und Markup-Zeichen zählen nicht)
const words = (s) => s.toLowerCase().replace(/[#>|:]/g, ' ').replace(/-{3,}/g, ' ').split(/\s+/).map((w) => w.replace(/^[.,!?]+|[.,!?]+$/g, '')).filter((w) => w && w !== '-');
function checkWords(name, markup) {
  const want = words(markup.split('\n').filter((l) => !/^\|[\s|:-]+\|$/.test(l.trim())).map((l) => l.replace(/^(#+|-|>)\s/, '')).join(' ')).sort();
  const got = words(USED.join(' ')).sort();
  const miss = want.filter((w, i, a) => got.filter((g) => g === w).length < a.slice(0, i + 1).filter((x) => x === w).length);
  const extra = got.filter((w, i, a) => want.filter((g) => g === w).length < a.slice(0, i + 1).filter((x) => x === w).length);
  if (miss.length || extra.length) throw new Error(`${name}: fehlt [${miss.join(', ')}] zu viel [${extra.join(', ')}]`);
  console.log(name, 'Wörter geprüft:', got.length, '= Notizen-Text');
}

// ======================================================================= 1) Pastell – Biologie (Punktraster)
function pastell(B) {
  const PLUM = '#4b3b6b', GREY = '#6a6680';
  const [h1, hA, ...rest] = B;
  const lis = rest.filter((b) => b.t === 'li'), boxB = rest.find((b) => b.t === 'box'), hB = rest.filter((b) => b.t === 'h2')[0], table = rest.find((b) => b.t === 'table');
  const out = [paper('punkte', '#fffdf9', 'weiss', '#e4dccd')];
  out.push(washi(10, 4, 36, 9, -7, '#f6b8c8', 'dots', 'wa'), washi(104, 3, 34, 9, 6, '#a8dfc8', 'stripes', 'wb'));
  const t = hw(h1.text, { x: 14, y: 36, cap: 11, color: PLUM, seed: 5, pen: 1.0 });
  out.push(marker(t.x0, t.x1, 36, 11, '#f7c3d1', 2, { thick: 0.62, lift: 0.18 }), t.svg);
  out.push(sparkle(t.x1 + 7, 25, 2.8, '#f2b6c6'), sparkle(t.x1 + 13, 32, 1.6, '#c9b8f0'));
  const a = hw(hA.text, { x: 14, y: 55, cap: 5.4, color: PLUM, seed: 7, pen: 0.58 });
  out.push(marker(a.x0, a.x1, 55, 5.4, '#d9cdf6', 3), a.svg);
  const cols = [['#f7c3d1', '#c25b7f'], ['#ffd9b8', '#c9733a'], ['#bfe8d6', '#3e8f72'], ['#d9cdf6', '#7458b8']];
  lis.forEach((li, i) => {
    const y = 68 + i * 10.2; const [dot, c] = cols[i % 4]; const [term, r] = splitTerm(li.text);
    out.push(`<rect x="14" y="${y - 6.2}" width="120" height="8.6" rx="4.3" fill="${dot}" opacity="0.28"/>`, `<circle cx="18.6" cy="${y - 1.9}" r="1.7" fill="${dot}"/>`);
    out.push(termLine(term, r, { x: 23, y, cap: 3.5, termColor: c, restColor: GREY, seed: 11 + i, w: 108 }));
  });
  // Merke-Kasten: Begriff als Überschrift, Satz darunter
  const [mk, mt] = splitTerm(boxB.text);
  out.push(box(12, 110, 124, 33, { fill: '#fff4c9', stroke: '#e6be4f', sw: 0.5, seed: 12 }));
  out.push(star(17.4, 117.8, 2.3, '#e6a93a', { fill: '#ffd86b', seed: 2 }), hw(mk, { x: 21.5, y: 120, cap: 4.3, color: '#c25b7f', seed: 31, pen: 0.52 }).svg);
  out.push(hw(mt, { x: 17, y: 128.6, cap: 3.3, color: PLUM, seed: 33, w: 114, spacing: 7 }).svg);
  const b = hw(hB.text, { x: 14, y: 160, cap: 5, color: PLUM, seed: 41, pen: 0.55 });
  out.push(marker(b.x0, b.x1, 160, 5, '#bfe8d6', 5), b.svg);
  // Tabelle als zwei farbige Spalten-Karten
  const [head, ...rows] = table.rows;
  [[12, '#e4f5ed', '#3e8f72', '#9ad4bd'], [76, '#fde7ee', '#c25b7f', '#f0b3c4']].forEach(([x, tint, c, rule], ci) => {
    out.push(`<rect x="${x}" y="166" width="60" height="38" rx="5" fill="${tint}"/>`);
    out.push(hw(head[ci], { x: x + 5, y: 174.5, cap: 3.5, color: c, seed: 43 + ci, w: 52, pen: 0.42 }).svg, line([[x + 5, 177.2], [x + 55, 176.9]], rule, 0.4, 4 + ci, 0.1));
    rows.forEach((r, ri) => out.push(`<circle cx="${x + 6.6}" cy="${184.4 + ri * 7 - 1.1}" r="1.05" fill="${c}"/>`, hw(r[ci], { x: x + 9.5, y: 184.4 + ri * 7, cap: 3, color: GREY, seed: 51 + ci * 5 + ri, w: 49 }).svg));
  });
  out.push(heart(136, 160.5, 2, '#f6a7bd'), sparkle(129, 156, 1.5, '#c9b8f0'));
  return wrap(out.join(''));
}

// ======================================================================= 2) Clean – Geschichte (Cornell-Aufteilung, Verlauf als Zeitstrahl)
function clean(B) {
  const INK = '#1c1c1e', BLUE = '#2b4acb', GREY = '#c8c8cd';
  const out = [`<rect width="148" height="210" fill="#ffffff"/>`];
  const h1 = B[0]; const sections = []; let boxB;
  for (const b of B.slice(1)) { if (b.t === 'h2') sections.push({ h: b.text, li: [] }); else if (b.t === 'li') sections[sections.length - 1].li.push(b.text); else if (b.t === 'box') boxB = b; }
  const t = hw(h1.text, { x: 12, y: 27, cap: 7, color: INK, seed: 4, pen: 0.66 });
  out.push(t.svg, line([[12, 32], [136, 31.7]], BLUE, 0.7, 3, 0.15), line([[12, 33.6], [136, 33.4]], BLUE, 0.3, 5, 0.15));
  out.push(line([[40, 42], [40.2, 166]], GREY, 0.3, 6, 0.1));
  const tops = [48, 92, 136];
  sections.forEach((s, si) => {
    const y0 = tops[si];
    out.push(hw(s.h, { x: 12, y: y0, cap: 3.9, color: BLUE, seed: 10 + si, w: 27, pen: 0.45 }).svg);
    if (/^\d{4} /.test(s.li[0] || '')) {
      // Stichpunkte „Jahr Ereignis“ als Zeitstrahl
      out.push(arrow([[45, y0 + 9], [137, y0 + 8.7]], INK, 0.5, 7));
      s.li.forEach((li, i) => {
        const x = 57 + i * 31.5; const yr = li.slice(0, 4), ev = li.slice(5);
        out.push(`<circle cx="${x}" cy="${y0 + 8.9}" r="1.7" fill="${BLUE}"/>`, hw(yr, { x: x - 10, y: y0 + 4, cap: 3.3, color: BLUE, seed: 50 + i, w: 20, align: 'center' }).svg);
        out.push(hw(ev, { x: x - 16, y: y0 + 16.5, cap: 2.6, color: INK, seed: 60 + i, w: 32, align: 'center', spacing: 5.4 }).svg);
      });
    } else {
      s.li.forEach((li, ni) => {
        const y = y0 + ni * 8.6;
        out.push(line([[45, y - 1.6], [47.4, y - 1.7]], BLUE, 0.4, 20 + si * 3 + ni, 0.05), hw(li, { x: 50, y, cap: 3.35, color: INK, seed: 30 + si * 3 + ni, w: 86 }).svg);
      });
    }
    if (si < 2) out.push(line([[12, y0 + 35], [136, y0 + 34.8]], '#e6e6ea', 0.3, 40 + si, 0.1));
  });
  const [fz, ft] = splitTerm(boxB.text);
  out.push(`<rect x="12" y="176" width="124" height="22" rx="2" fill="#f2f5ff"/>`, line([[12, 176], [12, 198]], BLUE, 1.1, 9, 0.05));
  out.push(hw(fz, { x: 17, y: 184.5, cap: 3.3, color: BLUE, seed: 70, w: 40, pen: 0.42 }).svg, hw(ft, { x: 17, y: 193, cap: 3.6, color: INK, seed: 71, w: 116 }).svg);
  return wrap(out.join(''));
}

// ======================================================================= 3) Bunt – Englisch (Karteikarten je Typ)
function bunt(B) {
  const INK = '#1d2433';
  const out = [paper('kariert', '#ffffff', 'weiss', '#dbe4f1')];
  out.push(`<defs><linearGradient id="rb" x1="0" x2="1"><stop offset="0" stop-color="#ffe066"/><stop offset="0.5" stop-color="#ff9ec0"/><stop offset="1" stop-color="#8ec5ff"/></linearGradient></defs>`);
  const h1 = B[0]; const cards = []; let boxB;
  for (const b of B.slice(1)) { if (b.t === 'h2') cards.push({ h: b.text }); else if (b.t === 'p') cards[cards.length - 1].rule = b.text; else if (b.t === 'indent') cards[cards.length - 1].ex = b.text; else if (b.t === 'box') boxB = b; }
  const t = hw(h1.text, { x: 14, y: 30, cap: 11, color: INK, seed: 3, pen: 1.0 });
  out.push(marker(t.x0, t.x1, 30, 11, 'url(#rb)', 4, { thick: 0.62, lift: 0.18, op: 0.75 }), t.svg);
  out.push(star(t.x1 + 10, 20, 3.6, '#f5b700', { fill: '#ffe066', seed: 3 }), sparkle(t.x1 + 18, 29, 2, '#ff6f9f'), sparkle(130, 14, 1.6, '#3b82f6'));
  const pal = [['#22a861', '#e2f7ea', '#16784a'], ['#ff8a3d', '#ffefe2', '#c25a12'], ['#8b5cf6', '#f0eaff', '#6438c9']];
  cards.forEach((cd, i) => {
    const [c, tint, dark] = pal[i % 3]; const y = 41 + i * 46; const [lab, note] = splitTerm(cd.h);
    out.push(box(12, y, 124, 40, { fill: tint, stroke: c, sw: 0.6, seed: 20 + i, rx: 4 }));
    const chipW = 9 + lab.replace(':', '').length * 2.6;
    out.push(sticker(16, y + 4.5, chipW, 8.6, -3, c, lab.replace(/:$/, ''), { cap: 3.1, seed: 30 + i }));
    out.push(hw(note, { x: 16 + chipW + 5, y: y + 11, cap: 2.9, color: dark, seed: 40 + i, w: 120 - chipW - 9 }).svg);
    out.push(hw(cd.rule, { x: 17, y: y + 23.5, cap: 3.4, color: INK, seed: 50 + i, w: 116 }).svg, line([[17, y + 27.8], [40, y + 27.6]], c, 0.45, 60 + i, 0.1));
    out.push(hw(cd.ex, { x: 17, y: y + 35, cap: 3.2, color: dark, seed: 70 + i, w: 116 }).svg);
  });
  const [tp, tt] = splitTerm(boxB.text);
  out.push(box(12, 183, 124, 18, { fill: '#fff6c2', stroke: '#f2c230', sw: 0.5, seed: 90, rx: 5 }));
  const a = hw(tp, { x: 17, y: 194.5, cap: 3.9, color: '#e0457b', seed: 91, w: 30, pen: 0.48 });
  out.push(a.svg, hw(tt, { x: a.x1 + 2, y: 194.5, cap: 3.9, color: INK, seed: 92, w: 116 - (a.x1 - 17) }).svg);
  out.push(heart(131, 187.5, 1.8, '#ff8fb1'), sparkle(124, 205, 1.6, '#ffb000'), sparkle(20, 206, 1.4, '#22a861'));
  return wrap(out.join(''));
}

// ======================================================================= 4) Mint – Erdkunde (farbige Zonen-Leiste, Beispiele als Kacheln)
function mint(B) {
  const TEAL = '#1f5f5b', GREY = '#4f5f5d';
  const h1 = B[0]; const zones = []; const ex = []; let boxB, h2; let after = false;
  for (const b of B.slice(1)) { if (b.t === 'h2') { h2 = b; after = true; } else if (b.t === 'li') (after ? ex : zones).push(b.text); else if (b.t === 'box') boxB = b; }
  const out = [paper('liniert', '#fbfdfc', 'weiss', '#d3e6df')];
  out.push(washi(100, 4, 38, 9, 5, '#f6deb0', 'stripes', 'wc'));
  const t = hw(h1.text, { x: 14, y: 33, cap: 8.4, color: TEAL, seed: 2, pen: 0.8, w: 124 });
  out.push(marker(t.x0, t.x1, 33, 8.4, '#9fdcc4', 6, { thick: 0.62, lift: 0.18 }), t.svg);
  const zc = [['#f9c5c5', '#c24d4d'], ['#f6deb0', '#a8742a'], ['#c8eedd', '#2f8a68'], ['#c9e4f7', '#3a7cb0']];
  zones.forEach((z, i) => {
    const y = 47 + i * 14.5; const [fill, c] = zc[i % 4]; const [term, r] = splitTerm(z);
    out.push(`<rect x="12" y="${y}" width="124" height="12" rx="3" fill="${fill}"/>`, `<rect x="12" y="${y}" width="3.2" height="12" rx="1.6" fill="${c}"/>`);
    out.push(termLine(term, r, { x: 19.5, y: y + 8.1, cap: 3.5, termColor: c, restColor: GREY, seed: 20 + i, w: 112 }));
  });
  const [mh, mt] = splitTerm(boxB.text);
  out.push(box(12, 110, 124, 25, { fill: '#effaf5', stroke: '#6cc3a2', sw: 0.45, seed: 31, dash: true }));
  out.push(star(17.6, 116.6, 2.1, '#3e9f7d', { fill: '#bfe8d6', seed: 4 }), hw(mh, { x: 21.5, y: 118.8, cap: 3.3, color: '#2f8a68', seed: 32, w: 60, pen: 0.42 }).svg, hw(mt, { x: 17, y: 128.2, cap: 3.7, color: TEAL, seed: 33, w: 116 }).svg);
  const b = hw(h2.text, { x: 14, y: 153, cap: 4.8, color: TEAL, seed: 40, pen: 0.52 });
  out.push(marker(b.x0, b.x1, 153, 4.8, '#c9e4f7', 7), b.svg);
  ex.forEach((n, i) => {
    const x = 12 + (i % 2) * 63, y = 161 + Math.floor(i / 2) * 16; const [fill, c] = zc[i % 4];
    out.push(`<rect x="${x}" y="${y}" width="61" height="12.5" rx="6.25" fill="${fill}"/>`, hw(n, { x: x + 2, y: y + 8.2, cap: 3.4, color: c, seed: 50 + i, w: 57, align: 'center' }).svg);
  });
  out.push(sparkle(131, 201, 2.4, '#6cc3a2'), sparkle(123, 205, 1.4, '#f6b8c8'), sparkle(17, 202, 1.6, '#f6deb0'));
  return wrap(out.join(''));
}

const DESIGNS = { pastell, clean, bunt, mint };
for (const [name, fn] of Object.entries(DESIGNS)) {
  USED = [];
  const svg = fn(parse(TEXTS[name].markup));
  checkWords(name, TEXTS[name].markup);
  writeFileSync(`${OUT}/${name}.svg`, svg);
}

// Rastern (für den Renderer): 10 px/mm, 1480 × 2100
const require = createRequire('/opt/node22/lib/node_modules/');
let pw; try { pw = require('playwright'); } catch { pw = await import('playwright'); }
const br = await pw.chromium.launch();
const pg = await br.newPage({ viewport: { width: 1480, height: 2100 } });
for (const name of Object.keys(DESIGNS)) {
  await pg.goto(`file://${OUT}/${name}.svg`);
  await pg.screenshot({ path: `${OUT}/${name}.png` });
  console.log('notizen', name);
}
await br.close();
