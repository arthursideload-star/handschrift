// Alles, was Zack auf die Seite malt: die Tintenspur, wenn er rennt, und handgezeichnete Kringel und Unterstreichungen,
// mit denen er auf etwas zeigt. Liegt als eigene Ebene (ein SVG über der Seite) und fängt keine Klicks.
// Bei „Bewegung reduzieren“ erscheint alles sofort und blendet nur aus.

const NS = 'http://www.w3.org/2000/svg';
const INK = '#2b4acb'; // Blau aus der Figurenbibel
const MARK = '#f5c542'; // Gelb (Textmarker)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let layer = null;
const marks = new Set();
function getLayer() {
  if (layer?.isConnected) return layer;
  layer = document.createElementNS(NS, 'svg');
  layer.setAttribute('class', 'zd');
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('focusable', 'false');
  document.body.append(layer);
  return layer;
}
const mk = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/** Kleine, wiederholbare Zufallszahlen (damit ein Kringel nicht bei jedem Neuzeichnen anders wackelt). */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ------------------------------------------------------------------ Spur beim Rennen
/** Zickzack-Spur hinter Zack. add(x, y) mit dem Fußpunkt, fade() lässt sie ausblenden und räumt auf. */
export function trail() {
  if (reduced()) return { add() {}, fade() {} };
  const path = mk('path', { fill: 'none', stroke: INK, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.9 });
  getLayer().append(path);
  const pts = [];
  let last = null;
  let side = 1;
  return {
    add(x, y) {
      if (last && Math.hypot(x - last[0], y - last[1]) < 20) return;
      if (last) { // quer zur Laufrichtung abwechselnd links und rechts: Zickzack
        const dx = x - last[0], dy = y - last[1];
        const d = Math.hypot(dx, dy) || 1;
        side = -side;
        pts.push([x - (dy / d) * 9 * side, y + (dx / d) * 9 * side]);
      } else pts.push([x, y]);
      last = [x, y];
      path.setAttribute('d', 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L'));
    },
    fade() {
      path.style.transition = 'opacity .9s ease .35s';
      path.style.opacity = '0';
      setTimeout(() => path.remove(), 1400);
    },
  };
}

// ------------------------------------------------------------------ Kringel und Unterstreichen
function circlePoints(w, h, seed) {
  const r = rng(seed);
  const rx = w / 2, ry = h / 2;
  const perim = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = clamp(Math.round((perim * 1.12) / 12), 36, 150); // etwa alle 12 px ein Punkt: glatt auch bei großen Kringeln
  const a0 = -Math.PI * (0.55 + r() * 0.2); // Start oben links
  const turns = 1.12; // ein bisschen über den Anfang hinaus
  const wob = [r() * 6.28, r() * 6.28];
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const a = a0 + k * turns * Math.PI * 2;
    const grow = 1 + k * 0.07 + Math.sin(a * 2 + wob[0]) * 0.02 + Math.sin(a * 3 + wob[1]) * 0.014; // Spirale mit leichtem Wackeln
    pts.push([w / 2 + Math.cos(a) * rx * grow, h / 2 + Math.sin(a) * ry * grow]);
  }
  return pts;
}
/** Von Hand gezogener Rahmen (für große Ziele wie Textfelder): im Uhrzeigersinn, Ecken leicht gerundet, am Ende ein Stück über den Anfang hinaus. */
function boxPoints(w, h, seed) {
  const r = rng(seed);
  const rad = Math.min(16, w / 8, h / 8);
  const jit = () => (r() - 0.5) * 3.2;
  const pts = [];
  const edge = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / 44));
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n + jit(), y0 + ((y1 - y0) * i) / n + jit()]);
  };
  const arc = (cx, cy, a0) => {
    for (let i = 0; i <= 5; i++) {
      const a = a0 + (i / 5) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rad + jit() * 0.4, cy + Math.sin(a) * rad + jit() * 0.4]);
    }
  };
  edge(rad, 0, w - rad, 0);
  arc(w - rad, rad, -Math.PI / 2);
  edge(w, rad, w, h - rad);
  arc(w - rad, h - rad, 0);
  edge(w - rad, h, rad, h);
  arc(rad, h - rad, Math.PI / 2);
  edge(0, h - rad, 0, rad);
  arc(rad, rad, Math.PI);
  pts.push([rad + 8, 2.5], [rad + w * 0.1, 3.5]); // Überstand
  return pts;
}
function underlinePoints(w, seed) {
  const r = rng(seed);
  const pts = [];
  const n = Math.max(8, Math.round(w / 14));
  for (let i = 0; i <= n; i++) pts.push([(i / n) * w, Math.sin(i * 1.3 + r() * 2) * 2.4 + (i / n) * 3]);
  return pts;
}
const toPath = (pts, ox = 0, oy = 0) => 'M' + pts.map(([x, y]) => `${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)}`).join(' L');

/**
 * Zeichnet eine Markierung um/unter ein Element und hält sie beim Scrollen am Element.
 *   kind: 'circle' | 'box' | 'underline' | 'auto' (Standard: Kringel um Kleines, Rahmen um Großes)
 * Gibt { remove() } zurück. Verschwindet nach ms (Standard 6 s) von selbst.
 */
export function mark(target, { kind = 'auto', ms = 6000, pad = 8 } = {}) {
  if (!target?.isConnected) return { remove() {} };
  const svg = getLayer();
  const g = mk('g');
  const hl = mk('path', { fill: 'none', stroke: MARK, 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.55 });
  const line = mk('path', { fill: 'none', stroke: INK, 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  g.append(hl, line);
  svg.append(g);

  const seed = Math.floor(Math.random() * 1e6);
  const r0 = target.getBoundingClientRect();
  if (kind === 'auto') kind = r0.width <= 260 && r0.height <= 90 ? 'circle' : 'box';
  const boxy = kind === 'box';
  const w = Math.max(30, r0.width) + pad * 2 + (kind === 'circle' ? 14 : 0);
  const h = Math.max(24, r0.height) + pad * 2 + (kind === 'circle' ? 10 : 0);
  const pts = kind === 'circle' ? circlePoints(w, h, seed) : boxy ? boxPoints(w - 8, h - 8, seed) : underlinePoints(Math.max(30, r0.width) + 8, seed);
  const d = toPath(pts);
  hl.setAttribute('d', d);
  line.setAttribute('d', d);
  const place = () => {
    const r = target.getBoundingClientRect();
    const x = kind === 'underline' ? r.left - 4 : r.left + r.width / 2 - w / 2 + (boxy ? 4 : 0);
    const y = kind === 'underline' ? r.bottom + 4 : r.top + r.height / 2 - h / 2 + (boxy ? 4 : 0);
    g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  };
  place();

  // Von Hand gezeichnet: der Strich wächst von seinem Anfang aus
  const len = line.getTotalLength?.() || 600;
  for (const p of [hl, line]) {
    p.style.strokeDasharray = String(len);
    p.style.strokeDashoffset = reduced() ? '0' : String(len);
  }
  if (!reduced()) {
    void svg.getBoundingClientRect();
    hl.style.transition = 'stroke-dashoffset .62s cubic-bezier(.4,.1,.3,1) .05s';
    line.style.transition = 'stroke-dashoffset .55s cubic-bezier(.4,.1,.3,1)';
    hl.style.strokeDashoffset = '0';
    line.style.strokeDashoffset = '0';
  }

  let raf = 0;
  const onMove = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; place(); });
  };
  addEventListener('scroll', onMove, { passive: true, capture: true });
  addEventListener('resize', onMove, { passive: true });
  let dead = false;
  let t1 = 0;
  const remove = () => {
    if (dead) return;
    dead = true;
    marks.delete(api);
    clearTimeout(t1);
    removeEventListener('scroll', onMove, true);
    removeEventListener('resize', onMove);
    cancelAnimationFrame(raf);
    g.style.transition = 'opacity .45s';
    g.style.opacity = '0';
    setTimeout(() => g.remove(), 500);
  };
  const api = { remove, el: g, get done() { return dead; } };
  marks.add(api);
  t1 = setTimeout(remove, ms);
  return api;
}

/** Alle Markierungen sofort weg (z. B. beim Tab-Wechsel). */
export function clearMarks() {
  for (const m of [...marks]) m.remove();
}
