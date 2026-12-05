// Shared helpers: easing, randomness, comic drawing primitives.
export const W = 1080, H = 1920;
export const INK = '#10131a';
export const C = {
  blue: '#2b4acb', blueDark: '#1a2f8f', blueLight: '#6f8cff', paper: '#f4f2ec', ink: '#1d2433',
  yellow: '#ffd23f', yellowDeep: '#f5a623', red: '#e63946', white: '#ffffff', night: '#0d1330', night2: '#1c2756',
};

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeOutElastic = (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);
// pop: 0 before t0, overshoot to 1 over d seconds
export const pop = (t, t0, d = 0.35) => (t < t0 ? 0 : easeOutBack(clamp((t - t0) / d), 2.2));
export const fade = (t, a, b, c, d) => (t < a || t > d ? 0 : t < b ? (t - a) / (b - a) : t <= c ? 1 : 1 - (t - c) / (d - c));

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
export const noise1 = (x, seed = 0) => {
  const f = (n) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), fr = x - i, u = fr * fr * (3 - 2 * fr);
  return lerp(f(i), f(i + 1), u) * 2 - 1;
};

export function shake(t, t0, dur, amp) {
  if (t < t0 || t > t0 + dur) return [0, 0];
  const k = 1 - (t - t0) / dur;
  return [noise1(t * 40, 1) * amp * k, noise1(t * 40, 7) * amp * k];
}

// ---- drawing primitives ----
export function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fillStroke(ctx, fill, lw = 8, stroke = INK) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
}

let halftoneCache = {};
export function halftone(ctx, color, step = 18, r = 3.2) {
  const k = color + step + r;
  if (!halftoneCache[k]) {
    const c = document.createElement('canvas');
    c.width = step * 2; c.height = step * 2;
    const g = c.getContext('2d');
    g.fillStyle = color;
    for (const [x, y] of [[0, 0], [step, step], [step * 2, 0], [0, step * 2], [step * 2, step * 2]]) {
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    halftoneCache[k] = ctx.createPattern(c, 'repeat');
  }
  return halftoneCache[k];
}

// radial halftone gradient: dots grow toward the edges
export function halftoneVignette(ctx, cx, cy, color, maxR = 9, step = 22, inner = 380, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let y = -step; y < H + step; y += step) {
    const off = (Math.round(y / step) % 2) * step * 0.5;
    for (let x = -step + off; x < W + step; x += step) {
      const d = Math.hypot(x - cx, y - cy);
      const r = clamp((d - inner) / 700) * maxR;
      if (r > 0.6) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.restore();
}

export function speedLines(ctx, cx, cy, t, { n = 70, color = 'rgba(255,255,255,0.85)', inner = 420, seed = 3, width = 14, spin = 0.3 } = {}) {
  const r = rng(seed);
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.08 + t * spin;
    const flick = 0.5 + 0.5 * Math.sin(t * 23 + i * 1.7);
    const r0 = inner + r() * 180 + flick * 60;
    const r1 = 1800;
    const w = (r() * 0.6 + 0.4) * width * 0.001 * (1 + flick);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a - w * 6) * r1, cy + Math.sin(a - w * 6) * r1);
    ctx.lineTo(cx + Math.cos(a + w * 6) * r1, cy + Math.sin(a + w * 6) * r1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// parallel motion streaks along an angle
export function streaks(ctx, t, ang, { n = 26, color = 'rgba(255,255,255,0.9)', seed = 5, speed = 2600, len = 520 } = {}) {
  const r = rng(seed);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(ang);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const y = (r() - 0.5) * 2600;
    const L = len * (0.5 + r());
    const x = (((r() * 4000 + t * speed) % 4000) - 2000);
    ctx.lineWidth = 3 + r() * 9;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L, y); ctx.stroke();
  }
  ctx.restore();
}

export function starburst(ctx, cx, cy, r0, r1, n, fill, lw = 10, rot = 0, jitterSeed = 0) {
  const r = rng(jitterSeed + 11);
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i / (n * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? r1 * (0.85 + r() * 0.3) : r0 * (0.9 + r() * 0.2);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  fillStroke(ctx, fill, lw);
}

export function glow(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// comic text with thick outline + offset shadow
export function comicText(ctx, text, x, y, { size = 120, font = 'Bangers', fill = C.yellow, stroke = INK, lw = 16, shadow = 10, rot = 0, scale = 1, align = 'center', spacing = 2, alpha = 1, skew = 0, gradient = null } = {}) {
  if (scale <= 0.001 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.font = `${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (shadow) {
    ctx.fillStyle = stroke;
    ctx.strokeStyle = stroke; ctx.lineWidth = lw;
    ctx.strokeText(text, shadow * 0.8, shadow);
    ctx.fillText(text, shadow * 0.8, shadow);
  }
  ctx.strokeStyle = stroke; ctx.lineWidth = lw;
  ctx.strokeText(text, 0, 0);
  if (gradient) {
    const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
    gradient.forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// image with comic frame (thick outline + hard drop shadow)
export function framedImage(ctx, img, x, y, w, h, { r = 18, lw = 9, shadow = 14, sx = 0, sy = 0, sw = img.width, sh = img.height, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  rrect(ctx, x + shadow, y + shadow, w, h, r);
  ctx.fillStyle = INK; ctx.fill();
  rrect(ctx, x, y, w, h, r);
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
  rrect(ctx, x, y, w, h, r);
  fillStroke(ctx, null, lw);
  ctx.restore();
}

// draw image to cover a box (crop source to aspect)
export function coverRect(img, w, h, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  return { sx: (img.width - sw) * fx, sy: (img.height - sh) * fy, sw, sh };
}

export function sparkle(ctx, x, y, r, color = '#fff', rot = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.22;
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}
