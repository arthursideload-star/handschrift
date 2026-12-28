// Alles, was auf dem Schreibtisch liegt: Holz, iPad, Hände, Geschenkpapier, Vorlagen, Sticker.
// Flach gezeichnet mit dunkler Kontur, passend zu Zack (MASKOTTCHEN.md). Schwere Teile werden einmal vorgezeichnet.
import { clamp, lerp, rng, roundRect, makeCanvas } from './werkzeug.js';

export const F = {
  tinte: '#1d2433', blau: '#2b4acb', blauD: '#2139a8', blauL: '#6f8af0', rosa: '#f4a3a8', holz: '#f1d3a8', gelb: '#f5c542',
  himmel: '#dfe6fb', papier: '#f4f2ec', rot: '#d5383c', rotD: '#a8262f', rotL: '#e8595a', gruen: '#2f7d4f', gruenD: '#1f5a39', gruenL: '#4fa56f',
  haut: '#f0b58d', hautD: '#dc9570', nagel: '#fbd9c6', creme: '#fff8ea', grau: '#8a92a6', schirm: '#fdfdfb',
};
export const DISPLAY = 'IWDisplay';
export const HAND = 'IWCaveat';

export function box(x, y, w, h, r) { const p = new Path2D(); p.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); return p; }
export function flaeche(ctx, pfad, fuell, rand = F.tinte, b = 6) {
  if (rand) { ctx.lineWidth = b * 2; ctx.strokeStyle = rand; ctx.lineJoin = 'round'; ctx.stroke(pfad); }
  ctx.fillStyle = fuell; ctx.fill(pfad);
}

// ---------------------------------------------------------------- Schreibtisch
/** Holzplatte, größer als das Bild, damit die Kamera wandern kann. Ursprung liegt bei (-140, -140). */
export function holz() {
  const W = 1360, H = 2200, c = makeCanvas(W, H), g = c.getContext('2d'), r = rng(5);
  const ton = ['#cf9a66', '#c98f5b', '#d3a06e', '#c58a56', '#cd9561'];
  const h = 236;
  for (let i = 0, y = -60; y < H; y += h, i++) {
    g.fillStyle = ton[i % ton.length]; g.fillRect(0, y, W, h);
    g.save(); g.beginPath(); g.rect(0, y, W, h); g.clip();
    for (let k = 0; k < 15; k++) {
      const yy = y + r() * h, amp = 4 + r() * 10, ph = r() * 7, fr = 0.002 + r() * 0.004;
      g.beginPath();
      for (let x = -10; x <= W + 10; x += 14) g.lineTo(x, yy + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph) * amp * 0.25);
      g.strokeStyle = r() < 0.6 ? 'rgba(120,68,32,0.20)' : 'rgba(255,226,180,0.20)'; g.lineWidth = 1.5 + r() * 4.5; g.stroke();
    }
    if (i % 2) {
      const x = 120 + r() * (W - 240), yy = y + h * (0.35 + r() * 0.3);
      for (let k = 4; k > 0; k--) { g.beginPath(); g.ellipse(x, yy, 11 * k, 6.5 * k, 0.05, 0, 7); g.strokeStyle = 'rgba(110,60,28,0.26)'; g.lineWidth = 3.5; g.stroke(); }
      g.beginPath(); g.ellipse(x, yy, 8, 5, 0, 0, 7); g.fillStyle = 'rgba(96,50,22,0.55)'; g.fill();
    }
    g.restore();
    g.fillStyle = 'rgba(84,44,20,0.60)'; g.fillRect(0, y, W, 5);
    g.fillStyle = 'rgba(255,232,196,0.35)'; g.fillRect(0, y + 5, W, 3);
  }
  return c;
}

/** Weicher Schatten unter einem Gegenstand (vorgezeichnet, sonst wird jedes Bild langsam). */
export function schattenBild(w, h, r, blur = 34, a = 0.42) {
  const p = blur * 2.4, c = makeCanvas(w + 2 * p, h + 2 * p), g = c.getContext('2d');
  g.filter = `blur(${blur}px)`; g.fillStyle = `rgba(50,24,10,${a})`; g.fill(box(p, p, w, h, r));
  c.rand = p; return c;
}

// ---------------------------------------------------------------- iPad
export const PAD = { x: 178, y: 500, w: 744, h: 1000, rand: 27 };
PAD.sx = PAD.x + PAD.rand; PAD.sy = PAD.y + PAD.rand; PAD.sw = PAD.w - PAD.rand * 2; PAD.sh = PAD.h - PAD.rand * 2;
export const PM = { x: PAD.x + PAD.w / 2, y: PAD.y + PAD.h / 2 };

let padSchatten = null;
export function ipad(ctx, inhalt) {
  padSchatten ||= schattenBild(PAD.w, PAD.h, 60);
  ctx.drawImage(padSchatten, PAD.x - padSchatten.rand + 10, PAD.y - padSchatten.rand + 30);
  flaeche(ctx, box(PAD.x, PAD.y, PAD.w, PAD.h, 58), '#343b4e', F.tinte, 6);
  ctx.fillStyle = '#171c28'; ctx.fill(box(PAD.x + 7, PAD.y + 7, PAD.w - 14, PAD.h - 14, 52));
  ctx.save();
  ctx.clip(box(PAD.sx, PAD.sy, PAD.sw, PAD.sh, 34));
  ctx.translate(PAD.sx, PAD.sy);
  inhalt(ctx, PAD.sw, PAD.sh);
  ctx.restore();
  ctx.fillStyle = '#0c0f17'; ctx.beginPath(); ctx.arc(PM.x, PAD.y + 14, 5, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a4a78'; ctx.beginPath(); ctx.arc(PM.x + 1, PAD.y + 13, 2, 0, 7); ctx.fill();
}

// ---------------------------------------------------------------- Hände
/** Ein Glied: weiche Röhre durch Punkte [x, y, Radius] mit Kontur und Schattenseite unten rechts. */
function glied(g, punkte, farbe, dunkel, { o = 6, licht = [-7, -9], muster = null, schnitt = null } = {}) {
  const P = [];
  for (let i = 0; i < punkte.length - 1; i++) {
    const p0 = punkte[Math.max(0, i - 1)], p1 = punkte[i], p2 = punkte[i + 1], p3 = punkte[Math.min(punkte.length - 1, i + 2)];
    const n = Math.max(6, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
    for (let k = 0; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      P.push([0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  const W = g.canvas.width, H = g.canvas.height, l = makeCanvas(W, H), q = l.getContext('2d');
  q.setTransform(g.getTransform());
  const punkt = (e, dx = 0, dy = 0) => { q.beginPath(); for (const [x, y, r] of P) { q.moveTo(x + dx + r + e, y + dy); q.arc(x + dx, y + dy, r + e, 0, 7); } q.fill(); };
  q.fillStyle = dunkel; punkt(0);
  q.globalCompositeOperation = 'source-atop';
  q.fillStyle = farbe; punkt(0, licht[0], licht[1]);
  if (muster) muster(q);
  q.globalCompositeOperation = 'destination-over';
  if (o) { q.fillStyle = F.tinte; punkt(o); }
  if (schnitt) { q.globalCompositeOperation = 'destination-out'; q.translate(schnitt[0], schnitt[1]); q.rotate(schnitt[2]); q.fillRect(-900, -900, 900, 1800); }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(l, 0, 0); g.restore();
}
function nagel(g, x, y, rx, ry, rot) {
  g.save(); g.translate(x, y); g.rotate(rot); g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7);
  g.fillStyle = F.nagel; g.fill(); g.lineWidth = 3; g.strokeStyle = F.hautD; g.stroke(); g.restore();
}
/** Pulloverärmel mit Bündchen und Norwegermuster, von (x0,y0) am Handgelenk nach (x1,y1). */
function aermel(g, x0, y0, x1, y1, r0, r1) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  glied(g, [[x0, y0, r0], [x1, y1, r1]], F.rot, F.rotD, {
    licht: [-12, -14], schnitt: [x0, y0, a],
    muster: (q) => {
      q.save(); q.translate(x0, y0); q.rotate(a);
      for (const d of [70, 205, 560, 695, 1050, 1185]) {
        q.strokeStyle = F.creme; q.lineWidth = 7; q.lineJoin = 'miter';
        q.beginPath(); for (let k = -9; k <= 9; k++) q.lineTo(d + (k % 2 ? 16 : -16), k * 19); q.stroke();
        q.fillStyle = F.creme;
        for (let k = -8; k <= 8; k++) { q.beginPath(); q.arc(d + 42, k * 26, 5.5, 0, 7); q.fill(); q.beginPath(); q.arc(d - 42, k * 26 + 13, 5.5, 0, 7); q.fill(); }
      }
      q.restore();
    },
  });
  // Bündchen
  const bx = x0 - Math.cos(a) * 2, by = y0 - Math.sin(a) * 2, n = [-Math.sin(a), Math.cos(a)];
  glied(g, [[bx - n[0] * r0 * 0.72, by - n[1] * r0 * 0.72, 30], [bx + n[0] * r0 * 0.72, by + n[1] * r0 * 0.72, 30]], F.creme, '#e3d6bd', {
    licht: [-6, -7],
    muster: (q) => {
      q.save(); q.translate(bx, by); q.rotate(a); q.strokeStyle = 'rgba(160,130,90,0.55)'; q.lineWidth = 4;
      for (let k = -8; k <= 8; k++) { q.beginPath(); q.moveTo(-40, k * 17); q.lineTo(40, k * 17); q.stroke(); }
      q.restore();
    },
  });
}
function leinwand(w, h, ox, oy, k = 1) { const c = makeCanvas(w * k, h * k), g = c.getContext('2d'); g.scale(k, k); g.translate(ox, oy); c.ox = ox; c.oy = oy; c.k = k; return [c, g]; }

/** Rechte Hand, die etwas am Rand festhält. (0,0) = Daumenkuppe. unten: Teil hinter dem Gegenstand, oben: Daumen. */
export function handGriff() {
  const [u, g] = leinwand(1000, 1700, 160, 160);
  glied(g, [[76, -50, 34], [128, 34, 46], [192, 176, 86], [236, 330, 84], [256, 440, 76]], F.haut, F.hautD, { licht: [-9, -11] });
  aermel(g, 262, 446, 560, 1430, 98, 150);
  const [o, q] = leinwand(560, 620, 160, 160);
  // Daumen läuft außen in die Kontur der Hand über, innen verschwindet er in der Handfläche
  glied(q, [[0, 0, 33], [42, 46, 36], [92, 112, 43], [142, 184, 52], [196, 262, 72], [236, 330, 84], [256, 440, 76]], F.haut, F.hautD, { schnitt: [256, 398, -Math.PI / 2] });
  glied(q, [[122, 134, 32], [190, 188, 72], [222, 250, 74], [248, 330, 76], [262, 384, 72]], F.haut, F.haut, { o: 0, schnitt: [256, 398, -Math.PI / 2] });
  nagel(q, -9, -10, 19, 14, 0.82);
  return { unten: u, oben: o };
}

/** Rechte Hand mit weißem Stift. (0,0) = Stiftspitze. */
export function handStift() {
  const [c, g] = leinwand(1500, 2100, 90, 90);
  // kleiner Finger, Ringfinger, Handrücken
  glied(g, [[178, 300, 34], [236, 330, 42], [330, 372, 64]], F.haut, F.hautD);
  glied(g, [[132, 246, 34], [200, 262, 42], [300, 300, 60]], F.haut, F.hautD);
  glied(g, [[250, 150, 60], [318, 250, 92], [372, 360, 88], [412, 452, 80]], F.haut, F.hautD, { licht: [-10, -12] });
  // Mittelfinger unter dem Stift
  glied(g, [[92, 118, 30], [150, 168, 38], [226, 214, 48]], F.haut, F.hautD);
  // Stift
  g.save(); g.rotate(Math.atan2(118, 230));
  const stift = new Path2D('M0 0 L46 -13 L520 -19 Q540 -19 540 0 Q540 19 520 19 L46 13 Z');
  flaeche(g, stift, '#fbfbf8', F.tinte, 6);
  g.fillStyle = '#d9dde6'; g.fill(new Path2D('M46 4 L540 5 Q538 19 520 19 L46 13 Z'));
  g.fillStyle = '#9aa1b3'; g.fill(new Path2D('M0 0 L46 -13 L46 13 Z'));
  g.strokeStyle = F.tinte; g.lineWidth = 4; g.beginPath(); g.moveTo(46, -13); g.lineTo(46, 13); g.stroke();
  g.restore();
  // Zeigefinger auf dem Stift
  glied(g, [[84, 30, 28], [150, 32, 35], [226, 66, 44], [290, 150, 58]], F.haut, F.hautD);
  nagel(g, 74, 26, 17, 13, 0.1);
  // Daumen von unten
  glied(g, [[104, 88, 29], [150, 138, 36], [208, 204, 46], [286, 262, 62]], F.haut, F.hautD);
  nagel(g, 97, 79, 17, 13, 0.85);
  // Handrücken glätten: Übergänge der Finger ohne Kontur
  glied(g, [[290, 204, 44], [330, 282, 72], [372, 362, 72]], F.haut, F.haut, { o: 0 });
  aermel(g, 414, 458, 1120, 1900, 100, 170);
  return c;
}

/** Rechte Hand mit ausgestrecktem Zeigefinger. (0,0) = Fingerkuppe. */
export function handTipp() {
  const [c, g] = leinwand(1300, 1800, 90, 90);
  // eingerollte Finger als Knöchel rechts oben
  glied(g, [[404, 262, 44], [380, 330, 66]], F.haut, F.hautD);
  glied(g, [[366, 192, 46], [340, 270, 70]], F.haut, F.hautD);
  glied(g, [[312, 138, 47], [290, 220, 70]], F.haut, F.hautD);
  // Daumen links unten
  glied(g, [[150, 262, 30], [196, 304, 38], [276, 350, 56]], F.haut, F.hautD);
  nagel(g, 143, 255, 17, 13, 0.75);
  // Handrücken und Zeigefinger
  glied(g, [[268, 214, 66], [312, 300, 92], [352, 392, 86], [380, 470, 78]], F.haut, F.hautD, { licht: [-10, -12] });
  glied(g, [[4, 8, 30], [72, 66, 35], [150, 132, 43], [240, 212, 58]], F.haut, F.hautD);
  nagel(g, -4, 0, 18, 14, 0.76);
  glied(g, [[226, 200, 50], [286, 268, 74], [330, 340, 80]], F.haut, F.haut, { o: 0 });
  aermel(g, 386, 476, 950, 1600, 98, 165);
  return c;
}
/** Hand zeichnen, (x, y) = Ankerpunkt der Hand. */
export function hand(ctx, bild, x, y, { rot = 0, k = 1, spiegel = false, alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); if (spiegel) ctx.scale(-1, 1); ctx.rotate(rot); ctx.scale(k, k);
  ctx.drawImage(bild, -bild.ox, -bild.oy, bild.width / bild.k, bild.height / bild.k); ctx.restore();
}

// ---------------------------------------------------------------- Weihnachtliches
export function zweig(laenge = 420, seed = 1, kugeln = []) {
  const c = makeCanvas(laenge + 200, 340), g = c.getContext('2d'), r = rng(seed);
  g.translate(60, 170); g.lineCap = 'round';
  const kurve = (k) => [k * laenge, Math.sin(k * 2.2) * 34];
  for (const [farbe, b, anteil] of [[F.gruenD, 15, 1], [F.gruen, 9, 1], [F.gruenL, 4, 0.55]]) {
    const q = rng(seed * 7); g.strokeStyle = farbe; g.lineWidth = b;
    for (let i = 0; i < 46; i++) {
      const k = i / 46, [x, y] = kurve(k), l = (74 - 34 * k) * (0.8 + q() * 0.4) * (farbe === F.gruenD ? 1 : 0.94);
      for (const s of [-1, 1]) { const a = s * (0.78 + q() * 0.3); if (q() < anteil) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
    }
  }
  g.strokeStyle = '#6b4426'; g.lineWidth = 10; g.beginPath(); for (let k = 0; k <= 1; k += 0.05) g.lineTo(...kurve(k)); g.stroke();
  for (const [k, dy, rad, f, fl] of kugeln) {
    const [x, y] = kurve(k); const p = new Path2D(); p.arc(x, y + dy, rad, 0, 7); flaeche(g, p, f, F.tinte, 5);
    g.fillStyle = fl; g.beginPath(); g.ellipse(x - rad * 0.32, y + dy - rad * 0.36, rad * 0.3, rad * 0.2, -0.7, 0, 7); g.fill();
  }
  void r; return c;
}
function stern(n, R, r, rund = 0) { const p = new Path2D(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r : R; p.lineTo(Math.cos(a) * q, Math.sin(a) * q); } p.closePath(); void rund; return p; }
export function teller(voll = true) {
  const c = makeCanvas(460, 460), g = c.getContext('2d'); g.translate(230, 230);
  g.save(); g.filter = 'blur(16px)'; g.fillStyle = 'rgba(50,24,10,.4)'; g.beginPath(); g.arc(8, 20, 196, 0, 7); g.fill(); g.restore();
  const k = (r) => { const p = new Path2D(); p.arc(0, 0, r, 0, 7); return p; };
  flaeche(g, k(196), '#fbfaf6'); g.strokeStyle = F.rot; g.lineWidth = 9; g.stroke(k(176)); g.fillStyle = '#eceade'; g.fill(k(132));
  const keks = (x, y, rot, art, bruch) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    if (art === 'stern') { flaeche(g, stern(6, 62, 38), '#b87943', F.tinte, 5); g.fillStyle = '#fffdf6'; g.fill(stern(6, 49, 30)); }
    if (art === 'kipferl') { const p = new Path2D('M-58 22 Q-52 -46 0 -50 Q52 -46 58 22 Q40 34 30 14 Q22 -10 0 -12 Q-22 -10 -30 14 Q-40 34 -58 22Z'); flaeche(g, p, '#e9c58c', F.tinte, 5); g.fillStyle = 'rgba(255,255,255,.75)'; for (const [a, b] of [[-38, 2], [-22, -24], [2, -32], [24, -24], [40, 2], [-46, 14], [46, 14]]) { g.beginPath(); g.arc(a, b, 5, 0, 7); g.fill(); } }
    if (art === 'herz') { const p = new Path2D('M0 50 C-70 6 -56 -48 -26 -46 C-8 -46 0 -30 0 -24 C0 -30 8 -46 26 -46 C56 -48 70 6 0 50Z'); flaeche(g, p, '#8d5327', F.tinte, 5); g.strokeStyle = '#fffdf6'; g.lineWidth = 5; g.stroke(new Path2D('M0 36 C-52 4 -44 -34 -24 -34 C-8 -34 0 -20 0 -14 C0 -20 8 -34 24 -34 C44 -34 52 4 0 36Z')); }
    if (bruch) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#eceade'; }
    g.restore();
  };
  if (voll) { keks(-62, -52, 0.2, 'stern'); keks(58, -58, -0.4, 'kipferl'); keks(-54, 58, 0.5, 'herz'); keks(64, 50, 0.3, 'stern'); keks(4, 4, 2.5, 'kipferl'); } else {
    keks(-54, 40, 0.5, 'herz'); g.fillStyle = '#b87943'; const r = rng(4); for (let i = 0; i < 26; i++) { g.beginPath(); g.arc((r() - 0.5) * 200, (r() - 0.5) * 200, 2 + r() * 5, 0, 7); g.fill(); }
  }
  return c;
}
export function tasse() {
  const c = makeCanvas(400, 340), g = c.getContext('2d'); g.translate(160, 170);
  g.save(); g.filter = 'blur(14px)'; g.fillStyle = 'rgba(50,24,10,.4)'; g.beginPath(); g.arc(8, 18, 124, 0, 7); g.fill(); g.restore();
  const k = (r) => { const p = new Path2D(); p.arc(0, 0, r, 0, 7); return p; };
  g.lineCap = 'round'; g.strokeStyle = F.tinte; g.lineWidth = 46; g.beginPath(); g.moveTo(104, 24); g.lineTo(182, 44); g.stroke(); g.strokeStyle = F.gruen; g.lineWidth = 34; g.stroke();
  flaeche(g, k(122), F.gruen); g.fillStyle = F.gruenL; g.fill(k(112)); flaeche(g, k(96), '#6b3d22', F.tinte, 4); g.fillStyle = '#85502f'; g.beginPath(); g.ellipse(-16, -20, 62, 50, -0.4, 0, 7); g.fill();
  for (const [x, y, r] of [[-30, 14, 0.3], [22, -18, 1], [14, 36, -0.4]]) { g.save(); g.translate(x, y); g.rotate(r); flaeche(g, box(-19, -15, 38, 30, 10), '#fffaf0', F.tinte, 3); g.restore(); }
  return c;
}
/** Geschenkpapier-Muster als Fläche (rot, Sterne und Punkte) */
export function papierMuster(w, h) {
  const c = makeCanvas(w, h), g = c.getContext('2d'); g.fillStyle = F.rot; g.fillRect(0, 0, w, h);
  let z = 0;
  for (let y = 40; y < h + 60; y += 104, z++) for (let x = z % 2 ? 30 : 92; x < w + 60; x += 124) {
    g.save(); g.translate(x, y); g.rotate(((x * 7 + y) % 10) / 10 - 0.5);
    g.fillStyle = z % 4 === 1 ? F.gelb : F.creme; g.fill(stern(5, 25, 11)); g.restore();
    g.fillStyle = 'rgba(255,248,234,.75)'; g.beginPath(); g.arc(x + 62, y + 4, 6, 0, 7); g.fill();
  }
  return c;
}
export function schleife() {
  const c = makeCanvas(520, 400), g = c.getContext('2d'); g.translate(260, 180);
  const s = (m) => { g.save(); g.scale(m, 1);
    flaeche(g, new Path2D('M8 10 Q60 60 74 176 L112 142 L156 158 Q128 60 34 -4Z'), '#e0ab28');
    flaeche(g, new Path2D('M0 0 C40 -120 190 -130 214 -56 C232 6 120 60 0 14Z'), F.gelb);
    flaeche(g, new Path2D('M34 -6 C70 -70 150 -84 166 -48 C176 -12 104 18 34 6Z'), '#d49a1c', F.tinte, 3.5);
    g.restore(); };
  s(1); s(-1); flaeche(g, box(-34, -34, 68, 72, 22), '#ffd866'); return c;
}
export function zettel(zeilen, farbe = '#ffe27a', w = 190, h = 176) {
  const c = makeCanvas(w + 60, h + 60), g = c.getContext('2d'); g.translate(30, 26);
  g.save(); g.filter = 'blur(9px)'; g.fillStyle = 'rgba(40,20,10,.45)'; g.fillRect(6, 14, w, h); g.restore();
  flaeche(g, box(0, 0, w, h, 5), farbe, F.tinte, 5); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 0, w, 30);
  g.fillStyle = F.tinte; g.textAlign = 'center'; g.font = `700 64px ${HAND}`; zeilen.forEach((z, i) => g.fillText(z, w / 2, 88 + i * 58)); return c;
}

// ---------------------------------------------------------------- Vorlagen (Tag 2)
const VORLAGEN = [
  ['WOCHENPLAN', '#6f8af0', 'raster'], ['HABIT TRACKER', '#f4a3a8', 'punkte'], ['TO-DO', '#4fa56f', 'liste'], ['KALENDER 2027', '#d5383c', 'kalender'],
  ['VOKABELN', '#f5c542', 'spalten'], ['CORNELL', '#7c5cc4', 'cornell'], ['ESSENSPLAN', '#e88a3c', 'raster'], ['LERNPLAN', '#2b4acb', 'liste'],
  ['ZIELE 2027', '#2b9a9a', 'kreise'], ['STIMMUNG', '#c65a9b', 'punkte'], ['MATHE', '#4b5876', 'karo'], ['LESELISTE', '#9a6a42', 'liste'],
];
export function vorlagen() {
  return VORLAGEN.map(([titel, farbe, art]) => {
    const w = 230, h = 306, c = makeCanvas((w + 40) * 1.5, (h + 44) * 1.5), g = c.getContext('2d'); g.scale(1.5, 1.5); g.translate(20, 16);
    g.save(); g.filter = 'blur(8px)'; g.fillStyle = 'rgba(30,20,20,.4)'; g.fill(box(3, 9, w, h, 12)); g.restore();
    flaeche(g, box(0, 0, w, h, 14), '#fffdf8', F.tinte, 5);
    g.save(); g.clip(box(0, 0, w, h, 14)); g.fillStyle = farbe; g.fillRect(0, 0, w, 62);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; let fs = 30; g.font = `900 ${fs}px ${DISPLAY}`; while (g.measureText(titel).width > w - 24) g.font = `900 ${--fs}px ${DISPLAY}`; g.fillText(titel, w / 2, 33);
    g.strokeStyle = farbe; g.fillStyle = farbe; g.lineWidth = 3; g.globalAlpha = 0.75;
    const X = 18, Y = 82, B = w - 36, T = h - 100;
    const lin = (a, b, c1, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c1, d); g.stroke(); };
    if (art === 'raster') for (let r = 0; r < 4; r++) for (let q = 0; q < 2; q++) { g.globalAlpha = 0.28; g.fill(box(X + q * (B / 2 + 3), Y + r * (T / 4 + 1), B / 2 - 5, T / 4 - 8, 7)); }
    if (art === 'punkte') for (let r = 0; r < 8; r++) for (let q = 0; q < 7; q++) { g.globalAlpha = (r * 3 + q * 5) % 7 < 3 ? 0.8 : 0.22; g.beginPath(); g.arc(X + 14 + q * 28, Y + 12 + r * 25.5, 9, 0, 7); g.fill(); }
    if (art === 'liste') for (let r = 0; r < 7; r++) { g.globalAlpha = 0.75; g.stroke(box(X, Y + r * 29, 18, 18, 4)); g.globalAlpha = 0.35; lin(X + 30, Y + 10 + r * 29, X + B * (r % 3 ? 1 : 0.7), Y + 10 + r * 29); }
    if (art === 'kalender') for (let r = 0; r < 6; r++) for (let q = 0; q < 7; q++) { g.globalAlpha = q > 4 ? 0.6 : 0.25; g.fill(box(X + q * 28, Y + r * 34, 23, 27, 4)); }
    if (art === 'spalten') { g.globalAlpha = 0.7; lin(w / 2, Y - 8, w / 2, h - 14); g.globalAlpha = 0.35; for (let r = 0; r < 8; r++) lin(X, Y + 16 + r * 25, X + B, Y + 16 + r * 25); }
    if (art === 'cornell') { g.globalAlpha = 0.7; lin(X + 62, Y - 6, X + 62, h - 74); lin(X, h - 72, X + B, h - 72); g.globalAlpha = 0.28; for (let r = 0; r < 5; r++) lin(X + 74, Y + 14 + r * 26, X + B, Y + 14 + r * 26); }
    if (art === 'kreise') for (let r = 0; r < 3; r++) for (let q = 0; q < 2; q++) { g.globalAlpha = 0.35; g.beginPath(); g.arc(X + 48 + q * 98, Y + 32 + r * 69, 28, 0, 7); g.lineWidth = 9; g.stroke(); g.globalAlpha = 0.85; g.beginPath(); g.arc(X + 48 + q * 98, Y + 32 + r * 69, 28, -1.57, -1.57 + 1.2 + ((r * 2 + q) % 4)); g.stroke(); g.lineWidth = 3; }
    if (art === 'karo') { g.globalAlpha = 0.3; g.lineWidth = 2; for (let k = 0; k <= 10; k++) { lin(X + (k * B) / 10, Y - 8, X + (k * B) / 10, Y + T); } for (let k = 0; k <= 11; k++) lin(X, Y - 8 + k * 19.5, X + B, Y - 8 + k * 19.5); }
    g.restore(); c.b = w; c.hh = h; return c;
  });
}
export function vorlage(ctx, c, x, y, rot, k) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k); ctx.drawImage(c, -c.b / 2 - 20, -c.hh / 2 - 16, c.width / 1.5, c.height / 1.5); ctx.restore(); }

// ---------------------------------------------------------------- Fleißsticker (Tag 3)
export function fleiss() {
  const c = makeCanvas(840, 840), g = c.getContext('2d'); g.scale(2, 2); g.translate(210, 210);
  const k = (r) => { const p = new Path2D(); p.arc(0, 0, r, 0, 7); return p; };
  g.save(); g.filter = 'blur(10px)'; g.fillStyle = 'rgba(30,20,20,.4)'; g.beginPath(); g.arc(4, 12, 186, 0, 7); g.fill(); g.restore();
  flaeche(g, k(184), '#ffffff', F.tinte, 5); g.fillStyle = F.gruen; g.fill(k(170)); g.fillStyle = '#fff'; g.fill(k(112));
  g.fillStyle = '#fff'; g.font = `900 41px ${DISPLAY}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const bogen = (s, mitte, r, unten) => { g.letterSpacing = '0px'; const br = [...s].map((z) => g.measureText(z).width + 3), ges = br.reduce((a, b) => a + b, 0); let a = -ges / 2; [...s].forEach((z, i) => { const w = ((a + br[i] / 2) / r) * (unten ? -1 : 1) + mitte; a += br[i]; g.save(); g.rotate(w); g.translate(0, unten ? r : -r); g.fillText(z, 0, 2); g.restore(); }); };
  bogen('TOLL', 0, 141, false); bogen('GEMACHT!', 0, 141, true);
  for (const s of [-1, 1]) for (const a of [1.35, 1.72]) { g.save(); g.rotate(a * s); g.translate(0, -141); g.fillStyle = F.gelb; g.fill(stern(5, 15, 7)); g.restore(); }
  g.save(); g.scale(1.0, 1.0); g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = F.tinte; const st = stern(5, 82, 44); g.stroke(st); g.lineWidth = 24; g.strokeStyle = F.gelb; g.stroke(st); g.fillStyle = F.gelb; g.fill(st); g.restore();
  g.fillStyle = F.tinte; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 22, -8, 8, 11, 0, 0, 7); g.fill(); } g.lineWidth = 7; g.strokeStyle = F.tinte; g.lineCap = 'round'; g.beginPath(); g.arc(0, 10, 24, 0.35, Math.PI - 0.35); g.stroke();
  g.fillStyle = F.rosa; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 43, 12, 10, 7, 0, 0, 7); g.fill(); }
  c.r = 210; return c;
}
export { stern, clamp, lerp };
