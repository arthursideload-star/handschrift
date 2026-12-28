// Bausteine im Stil von Novaire: dunkle Bühne, Wort-für-Wort-Text mit Unschärfe, Sticker, Chips,
// Glas-Karten, Geräte-Rahmen, Tipp-Punkt, Lichtblitz und Lichtstreif. Alles deterministisch (nur von t abhängig).
export const W = 1080, H = 1920;
export const F = '"Inter Display", Inter, system-ui, sans-serif';
export const EMO = '"Noto Color Emoji"';
export const C = {
  bg: '#090c17', bg2: '#18203f', ink: '#1d2433', paper: '#f4f2ec', white: '#ffffff',
  blue: '#2b4acb', blueL: '#7b93ff', blueGlow: '#4d6bff', yellow: '#f5c542', rosa: '#f4a3a8',
  purple: '#a58bff', purpleD: '#7c5cf0', green: '#3ddc7a', greenD: '#22b35b', grey: '#9aa3bd', grey2: '#6b7391',
};

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const pop = (t, t0, d = 0.38, s = 1.9) => (t < t0 ? 0 : easeOutBack(clamp((t - t0) / d), s));
// Unschärfe der ganzen Gruppe beim Ausblenden (wird in wordLine mit der Wort-Unschärfe addiert).
export const G = { blur: 0 };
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
  return [noise1(t * 45, 1) * amp * k, noise1(t * 45, 7) * amp * k];
}
// Sichtbarkeit eines Blocks: rein ab a (Dauer din), raus ab b (Dauer dout). Gibt {in, out, vis}.
export function life(t, a, b = Infinity, din = 0.3, dout = 0.22) {
  const i = easeOut(clamp((t - a) / din));
  const o = easeIn(clamp((t - b) / dout));
  return { in: i, out: o, vis: t >= a && t <= b + dout };
}

export function font(weight, size, fam = F) { return `${weight} ${size}px ${fam}`; }

export function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function glow(ctx, x, y, r, color, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// ---------- Text ----------
export function measure(ctx, text, weight, size, ls = 0) {
  ctx.font = font(weight, size);
  ctx.letterSpacing = `${ls}px`;
  return ctx.measureText(text).width;
}

// Eine Zeile Wort für Wort: words = [{w, t, color?, glow?, grad?}]. Jedes Wort kommt aus der Unschärfe.
// Rückgabe: Breite der Zeile.
export function wordLine(ctx, t, words, { x = W / 2, y, size = 110, weight = 900, color = '#fff', align = 'center', ls, maxW = 800, blur = 16, rise = 0.2, d = 0.3, alpha = 1, shadow = 0.22 } = {}) {
  if (alpha <= 0.001) return 0;
  ls = ls ?? -size * 0.02;
  let s = size;
  const widthAt = (sz) => {
    ctx.font = font(weight, sz); ctx.letterSpacing = `${ls * sz / size}px`;
    const sp = ctx.measureText(' ').width;
    return words.reduce((a, w) => a + ctx.measureText(w.w).width, 0) + sp * (words.length - 1);
  };
  let tw = widthAt(s);
  if (tw > maxW) { s = s * maxW / tw; tw = widthAt(s); }
  ctx.font = font(weight, s); ctx.letterSpacing = `${ls * s / size}px`;
  const sp = ctx.measureText(' ').width;
  let cx = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const w of words) {
    const ww = ctx.measureText(w.w).width;
    const p = easeOut(clamp((t - w.t) / d));
    if (p > 0) {
      ctx.save();
      ctx.globalAlpha *= alpha * p;
      const b = (1 - p) * blur + G.blur;
      if (b > 0.4) ctx.filter = `blur(${b.toFixed(1)}px)`;
      const yy = y + (1 - p) * s * rise;
      let fill = w.color || color;
      if (w.grad) {
        const g = ctx.createLinearGradient(cx, 0, cx + ww, 0);
        w.grad.forEach((c, i) => g.addColorStop(i / (w.grad.length - 1), c));
        fill = g;
      }
      if (w.glow) { ctx.shadowColor = w.glow; ctx.shadowBlur = s * 0.45; }
      else if (shadow) { ctx.shadowColor = `rgba(255,255,255,${shadow * 0.5})`; ctx.shadowBlur = s * 0.25; }
      ctx.fillStyle = fill;
      ctx.fillText(w.w, cx, yy);
      if (w.glow) { ctx.shadowBlur = s * 0.15; ctx.fillText(w.w, cx, yy); }
      ctx.restore();
    }
    cx += ww + sp;
  }
  ctx.restore();
  return tw;
}

// Einfacher Text (ohne Wortzeiten).
export function text(ctx, str, x, y, { size = 40, weight = 700, color = '#fff', align = 'center', ls = 0, alpha = 1, glowColor = null, maxW = 0, fam = F, base = 'alphabetic' } = {}) {
  if (alpha <= 0.001) return 0;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = font(weight, size, fam);
  ctx.letterSpacing = `${ls}px`;
  let w = ctx.measureText(str).width;
  if (maxW && w > maxW) { size = size * maxW / w; ctx.font = font(weight, size, fam); w = maxW; }
  ctx.textAlign = align; ctx.textBaseline = base;
  ctx.fillStyle = color;
  if (glowColor) { ctx.shadowColor = glowColor; ctx.shadowBlur = size * 0.5; }
  ctx.fillText(str, x, y);
  ctx.restore();
  return w;
}

// Schräger Farb-Sticker mit fetter Schrift (Novaire „DAS IST WICHTIG.“).
export function sticker(ctx, str, cx, cy, { size = 120, bg = C.yellow, fg = C.ink, rot = -0.07, scale = 1, alpha = 1, glowA = 0.55, padX = 0.32, padY = 0.2 } = {}) {
  if (alpha <= 0.001 || scale <= 0.001) return;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;
  ctx.font = font(900, size); ctx.letterSpacing = `${-size * 0.025}px`;
  const tw = ctx.measureText(str).width;
  const w = tw + size * padX * 2, h = size * (0.95 + padY * 2);
  ctx.shadowColor = bg; ctx.shadowBlur = 60 * glowA;
  rrect(ctx, -w / 2, -h / 2, w, h, size * 0.16);
  ctx.fillStyle = bg; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.04);
  ctx.restore();
}

// Weißer Schild-Sticker mit Emoji (Novaire „😤 zu teuer“).
export function tag(ctx, emoji, str, x, y, { size = 40, rot = -0.05, scale = 1, alpha = 1, bg = '#fff', fg = C.ink } = {}) {
  if (alpha <= 0.001 || scale <= 0.001) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;
  ctx.font = font(800, size); ctx.letterSpacing = '-0.5px';
  const tw = ctx.measureText(str).width;
  ctx.font = `${size * 0.95}px ${EMO}`;
  const ew = emoji ? ctx.measureText(emoji).width + size * 0.3 : 0;
  const w = tw + ew + size * 0.8, h = size * 1.6;
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  rrect(ctx, -w / 2, -h / 2, w, h, size * 0.32);
  ctx.fillStyle = bg; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let xx = -w / 2 + size * 0.4;
  if (emoji) { ctx.font = `${size * 0.95}px ${EMO}`; ctx.fillText(emoji, xx, size * 0.05); xx += ew; }
  ctx.font = font(800, size); ctx.fillStyle = fg;
  ctx.fillText(str, xx, size * 0.06);
  ctx.restore();
}

// Nummern-Chip oben links (Novaire „1 Frage eins“).
export function chip(ctx, num, str, x, y, { color = C.blue, size = 34, alpha = 1, scale = 1 } = {}) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;
  ctx.font = font(800, size); ctx.letterSpacing = '0px';
  const tw = ctx.measureText(str).width;
  const h = size * 1.75, d = h - 12;
  const w = tw + d + size * 1.25;
  ctx.shadowColor = color; ctx.shadowBlur = 40;
  rrect(ctx, 0, -h / 2, w, h, h / 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(6 + d / 2, 0, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font(900, size);
  ctx.fillText(num, 6 + d / 2, size * 0.05);
  ctx.textAlign = 'left'; ctx.font = font(800, size);
  ctx.fillText(str, 6 + d + size * 0.45, size * 0.05);
  ctx.restore();
}

// Dunkle Glas-Karte.
export function card(ctx, x, y, w, h, { r = 34, alpha = 1, fill = 'rgba(20,25,44,0.94)', stroke = 'rgba(255,255,255,0.10)', glowColor = null, glowA = 0 } = {}) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
  rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowColor = 'transparent';
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke();
  if (glowColor && glowA > 0) {
    ctx.globalAlpha *= glowA;
    ctx.shadowColor = glowColor; ctx.shadowBlur = 40;
    ctx.lineWidth = 4; ctx.strokeStyle = glowColor; ctx.stroke();
  }
  ctx.restore();
}

// Bild (oder Ausschnitt) in ein Rechteck mit runden Ecken.
export function image(ctx, img, x, y, w, h, { r = 0, sx = 0, sy = 0, sw = img.width, sh = img.height, alpha = 1, shadow = 0 } = {}) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = shadow; ctx.shadowOffsetY = shadow * 0.35;
    rrect(ctx, x, y, w, h, r); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  rrect(ctx, x, y, w, h, r); ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

// Handy-Rahmen. screen(ctx, sx, sy, sw, sh) zeichnet den Bildschirminhalt.
export function phone(ctx, x, y, w, screen, { alpha = 1, scale = 1, rot = 0, cx, cy } = {}) {
  if (alpha <= 0.001) return;
  const bez = w * 0.028, sw = w - bez * 2, sh = sw / (1170 / 2532), h = sh + bez * 2;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (scale !== 1 || rot) { const ox = cx ?? x + w / 2, oy = cy ?? y + h / 2; ctx.translate(ox, oy); ctx.rotate(rot); ctx.scale(scale, scale); ctx.translate(-ox, -oy); }
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 30;
  rrect(ctx, x, y, w, h, w * 0.15); ctx.fillStyle = '#0c0e14'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3; ctx.strokeStyle = '#3a4054'; ctx.stroke();
  rrect(ctx, x + 3, y + 3, w - 6, h - 6, w * 0.145); ctx.lineWidth = 2; ctx.strokeStyle = '#1b1f2b'; ctx.stroke();
  ctx.save();
  rrect(ctx, x + bez, y + bez, sw, sh, w * 0.12); ctx.clip();
  screen(ctx, x + bez, y + bez, sw, sh);
  ctx.restore();
  rrect(ctx, x + w / 2 - w * 0.15, y + bez + w * 0.03, w * 0.3, w * 0.075, w * 0.04);
  ctx.fillStyle = '#000'; ctx.fill();
  ctx.restore();
  return { x, y, w, h, sx: x + bez, sy: y + bez, sw, sh };
}

// Statusleiste oben im Handy (Uhrzeit, Empfang, Akku) in der Farbe der Seite, damit die Kamera-Insel nichts verdeckt.
export function statusBar(ctx, x, y, w, h, bg, fg) {
  ctx.save();
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fg;
  ctx.font = font(700, h * 0.36); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText('9:41', x + w * 0.1, y + h * 0.58);
  const bx = x + w * 0.83, by = y + h * 0.46;
  for (let i = 0; i < 4; i++) ctx.fillRect(x + w * 0.7 + i * 7, by + 8 - i * 3, 4.5, 6 + i * 3);
  rrect(ctx, bx, by - 1, 34, 17, 5); ctx.lineWidth = 2; ctx.strokeStyle = fg; ctx.globalAlpha *= 0.9; ctx.stroke();
  rrect(ctx, bx + 3, by + 2, 24, 11, 3); ctx.fill();
  ctx.restore();
}

// Tablet-Rahmen (Querformat-Ausschnitt).
export function tablet(ctx, x, y, w, aspect, screen, { alpha = 1 } = {}) {
  if (alpha <= 0.001) return;
  const bez = w * 0.026, sw = w - bez * 2, sh = sw / aspect, h = sh + bez * 2;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 30;
  rrect(ctx, x, y, w, h, w * 0.05); ctx.fillStyle = '#0c0e14'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3; ctx.strokeStyle = '#3a4054'; ctx.stroke();
  ctx.save();
  rrect(ctx, x + bez, y + bez, sw, sh, w * 0.03); ctx.clip();
  screen(ctx, x + bez, y + bez, sw, sh);
  ctx.restore();
  ctx.restore();
  return { x, y, w, h, sx: x + bez, sy: y + bez, sw, sh };
}

// Tipp-Punkt mit Welle (Novaire). Erscheint kurz vor t0, drückt bei t0.
export function tap(ctx, t, t0, x, y, { from = [60, 90], color = '#fff' } = {}) {
  const a = t0 - 0.35, b = t0 + 0.45;
  if (t < a || t > b + 0.15) return;
  const m = easeOut(inv(a, t0, t));
  const px = x + from[0] * (1 - m), py = y + from[1] * (1 - m);
  const fadeOut = 1 - inv(b, b + 0.15, t);
  const press = t >= t0 ? 1 - 0.25 * Math.sin(Math.PI * inv(t0, t0 + 0.16, t)) : 1;
  ctx.save();
  const a0 = ctx.globalAlpha;
  if (t >= t0) {
    const k = inv(t0, t0 + 0.5, t);
    ctx.globalAlpha *= (1 - k) * 0.9;
    ctx.lineWidth = 5; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 18 + easeOut(k) * 80, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = a0 * fadeOut * clamp(m * 2);
  ctx.shadowColor = 'rgba(255,255,255,0.8)'; ctx.shadowBlur = 24;
  const g = ctx.createRadialGradient(px - 4, py - 4, 2, px, py, 22 * press);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c9cfdf');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, 21 * press, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Farbiger Lichtblitz über das ganze Bild.
export function flash(ctx, t, t0, color, { d = 0.45, peak = 0.55, x = W / 2, y = H * 0.42 } = {}) {
  if (t < t0 - 0.06 || t > t0 + d) return;
  const k = t < t0 ? inv(t0 - 0.06, t0, t) : 1 - easeOut(inv(t0, t0 + d, t));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = k * peak;
  const g = ctx.createRadialGradient(x, y, 0, x, y, 1500);
  g.addColorStop(0, color); g.addColorStop(0.6, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// Schräger Lichtstreif, der einmal durchs Bild fährt.
export function streak(ctx, t, t0, { d = 0.42, ang = -0.35, alpha = 0.55, width = 220, dir = 1 } = {}) {
  if (t < t0 || t > t0 + d) return;
  const k = easeInOut(inv(t0, t0 + d, t));
  const x = dir > 0 ? lerp(-700, W + 700, k) : lerp(W + 700, -700, k);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = alpha * Math.sin(Math.PI * k);
  ctx.translate(x, H / 2); ctx.rotate(ang);
  const g = ctx.createLinearGradient(-width, 0, width, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(220,228,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(-width, -1600, width * 2, 3200);
  ctx.restore();
}

export function sparkle(ctx, x, y, r, color = '#fff', rot = 0, alpha = 1) {
  if (alpha <= 0.001 || r <= 0.1) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.shadowColor = color; ctx.shadowBlur = r * 1.2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, rr = i % 2 === 0 ? r : r * 0.2;
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

// Weich ausblendender Bereich: zeichnet fn in eine eigene Ebene und blendet unten (y0..y1) aus.
let layer = null;
export function fadeBottom(ctx, y0, y1, fn) {
  if (!layer) { layer = document.createElement('canvas'); layer.width = W; layer.height = H; }
  const l = layer.getContext('2d');
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.filter = 'none';
  l.clearRect(0, 0, W, H);
  fn(l);
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  const g = l.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  l.fillStyle = g; l.fillRect(0, 0, W, H);
  l.globalCompositeOperation = 'source-over';
  ctx.drawImage(layer, 0, 0);
}
