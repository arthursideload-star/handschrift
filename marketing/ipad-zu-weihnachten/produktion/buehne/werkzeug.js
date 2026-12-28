// Kleine Werkzeuge für die Bühne: Kurven, Zufall, Formen, Text.

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
/** 0..1 innerhalb [a, b] */
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const easeOutCubic = (k) => 1 - (1 - k) ** 3;
export const easeInCubic = (k) => k * k * k;
export const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
export const easeOutQuint = (k) => 1 - (1 - k) ** 5;
export const easeOutExpo = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
export const easeInOutQuint = (k) => (k < 0.5 ? 16 * k ** 5 : 1 - (-2 * k + 2) ** 5 / 2);
export function easeOutBack(k, s = 1.70158) {
  const c3 = s + 1;
  return 1 + c3 * (k - 1) ** 3 + s * (k - 1) ** 2;
}
/** Federnd einschwingen (für „Pop“) */
export function easeOutElastic(k) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  return 2 ** (-10 * k) * Math.sin(((k * 10 - 0.75) * (2 * Math.PI)) / 3) + 1;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
}

export function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Bild lädt nicht: ' + src.slice(0, 80)));
    i.src = src;
  });
}

/** Anzahl Punkte eines Strichs (x, y, Druck je Punkt) */
export const pts = (s) => (s.length / 3) | 0;
