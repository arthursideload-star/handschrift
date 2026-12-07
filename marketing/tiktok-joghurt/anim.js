// „Joghurt“ – TikTok-Spot für deinehandschrift.com als 2D-Animation (Canvas, 1080×1920, 30 fps).
// render.mjs lädt diese Datei in Chromium, ruft renderFrame(t) für jedes Bild auf und gibt die Bilder an ffmpeg.
// Alle Bildschirme der App im Video sind echte Aufnahmen (capture-app.mjs), keine nachgebauten Oberflächen –
// außer dem Teilen-Hinweis des Handys (Betriebssystem) und dem Zeichen-Fortschritt in der Montage.
export const W = 1080, H = 1920, FPS = 30;
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => (t = clamp(t), t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeIn = (t) => Math.pow(clamp(t), 3);
const back = (t) => { const c1 = 1.70158, c3 = c1 + 1; t = clamp(t); return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i + seed * 91), hash(i + 1 + seed * 91), u) * 2 - 1; };
const BRAND = '#2b4acb';

// ------------------------------------------------------------------ Assets
const A = { img: {}, font: null, env: null };
function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(src)); i.src = src; });
}
export async function load(base) {
  const faces = [
    ['Chalk', 'fonts/Kalam-Bold.ttf', {}],
    ['Fredoka', 'fonts/Fredoka.ttf', { weight: '300 700' }],
    ['Hand', 'fonts/PatrickHand-Regular.ttf', {}],
  ];
  for (const [n, f, o] of faces) { const ff = new FontFace(n, `url(${f})`, o); await ff.load(); document.fonts.add(ff); }
  const imgs = {
    board: 'board-flat.png', s0: '0-meine-schrift-neu.png', s1: '1-foto.png', s2: '2-ausschnitt.png', s3: '3-erkennen.png',
    s4: '4c-gliederung.png', s5: '5-handschrift.png', page: '5-seite-gross.png', photo: 'board-photo.jpg',
  };
  for (const [k, f] of Object.entries(imgs)) A.img[k] = await loadImg(`${base}/app/${f}`);
  A.img.icon = await loadImg('../../icon.svg');
  A.font = await (await fetch('jonas-schrift.json')).json();
  A.env = await (await fetch(`${base}/voices/env.json`)).json();
  buildTimeline();
  prerender();
}

// ------------------------------------------------------------------ Figuren
const CH = {
  jonas: { skin: '#f3c9a4', skinS: '#dea27d', hair: '#6b4428', hairS: '#45291a', hairL: '#93653f', eye: '#4f7fb3', cloth: BRAND, clothS: '#1f379c', clothL: '#4a68e0', style: 'jonas', glasses: true, brow: '#4a2c1b' },
  lea: { skin: '#cf956a', skinS: '#b0754e', hair: '#2e1d14', hairS: '#1a0f0a', hairL: '#4d3326', eye: '#5a3418', cloth: '#f2b632', clothS: '#cf8f16', clothL: '#ffd065', style: 'lea', lashes: true, brow: '#22150e' },
  typ: { skin: '#e8b68b', skinS: '#cc976b', hair: '#17171b', hairS: '#09090b', hairL: '#2a2a31', eye: '#333', cloth: '#1e1e24', clothS: '#111114', clothL: '#33333c', style: 'typ', sunglasses: true, brow: '#141416' },
  lehrerin: { skin: '#f1c9a9', skinS: '#d9a888', hair: '#a6a6ae', hairS: '#7d7d86', hairL: '#c8c8cf', eye: '#4d6b55', cloth: '#8a4f7d', clothS: '#6c3a61', clothL: '#a86a9a', style: 'bun', glasses: true, brow: '#7d7d86' },
};
const KIDS = [
  { skin: '#f0c4a0', skinS: '#d9a581', hair: '#d9a441', hairS: '#b5842a', hairL: '#efc66a', eye: '#3c6e9e', cloth: '#e0533f', clothS: '#b63c2b', clothL: '#f07562', style: 'short', brow: '#a57a2c' },
  { skin: '#8d5a3b', skinS: '#734630', hair: '#1a1210', hairS: '#0d0908', hairL: '#2f2420', eye: '#3a2414', cloth: '#2f9e6e', clothS: '#227954', clothL: '#45bd89', style: 'curly', brow: '#140d0b' },
  { skin: '#f5d0b5', skinS: '#e0b090', hair: '#a8462b', hairS: '#82321d', hairL: '#c8623f', eye: '#4b7d45', cloth: '#8e5cd6', clothS: '#6d42b0', clothL: '#a77ee6', style: 'long', brow: '#82321d' },
  { skin: '#e2ad84', skinS: '#c98f66', hair: '#3a2a1e', hairS: '#22180f', hairL: '#57402f', eye: '#3a2a1e', cloth: '#f08a2a', clothS: '#c96d16', clothL: '#ffa54a', style: 'short', brow: '#22180f' },
  { skin: '#f3cfb1', skinS: '#ddb092', hair: '#e8d08a', hairS: '#c7ad63', hairL: '#f7e6ad', eye: '#5d84b0', cloth: '#21a3b8', clothS: '#178192', clothL: '#43c2d6', style: 'long', brow: '#b99c55' },
];

function facePath(c) {
  c.beginPath();
  c.moveTo(0, -126);
  c.bezierCurveTo(64, -126, 103, -86, 103, -20);
  c.bezierCurveTo(103, 46, 82, 96, 42, 119);
  c.bezierCurveTo(20, 131, -20, 131, -42, 119);
  c.bezierCurveTo(-82, 96, -103, 46, -103, -20);
  c.bezierCurveTo(-103, -86, -64, -126, 0, -126);
  c.closePath();
}

function blinkAt(t, seed) {
  // ca. alle 2,8–4 s ein Lidschlag von 0,14 s
  const period = 2.8 + hash(seed) * 1.2;
  const ph = ((t + hash(seed + 3) * period) % period) / 0.14;
  return ph < 1 ? Math.sin(ph * Math.PI) : 0;
}

function eye(c, ch, cx, side, p) {
  const open = p.open ?? 1;
  const blink = Math.max(p.blink || 0, p.lid || 0);
  const rx = 24, ry = 28 * open;
  c.save();
  c.translate(cx, 2);
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU);
  c.fillStyle = '#fff'; c.fill();
  c.save(); c.clip();
  const [lx, ly] = p.look || [0, 0];
  const ix = lx * 9, iy = ly * 8;
  const g = c.createRadialGradient(ix - 4, iy - 5, 2, ix, iy, 17);
  g.addColorStop(0, shade(ch.eye, 40)); g.addColorStop(1, ch.eye);
  c.fillStyle = g; c.beginPath(); c.arc(ix, iy, 16 * (p.iris || 1), 0, TAU); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.arc(ix, iy, 8 * (p.pupil || 1), 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(ix - 5, iy - 6, 5, 0, TAU); c.fill();
  c.beginPath(); c.arc(ix + 5, iy + 5, 2.2, 0, TAU); c.fill();
  if (p.sparkle) { // Glanzaugen
    c.globalAlpha = p.sparkle; star(c, ix + 6, iy - 6, 7); c.globalAlpha = 1;
  }
  // Oberlid
  if (blink > 0.01) {
    const y = -ry - 2 + (2 * ry + 4) * blink;
    c.fillStyle = ch.skin; c.fillRect(-rx - 4, -ry - 6, rx * 2 + 8, y + ry + 6);
    c.strokeStyle = '#3a271c'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(-rx, y); c.quadraticCurveTo(0, y + 3, rx, y); c.stroke();
  }
  if (p.lidLow) { // Unterlid (Schmunzeln, Skepsis)
    const y = ry - 2 * ry * p.lidLow;
    c.fillStyle = ch.skin; c.fillRect(-rx - 4, y, rx * 2 + 8, ry + 6);
    c.strokeStyle = shade(ch.skinS, -10); c.lineWidth = 3; c.beginPath(); c.moveTo(-rx, y + 2); c.quadraticCurveTo(0, y - 3, rx, y + 2); c.stroke();
  }
  c.restore();
  // Lidrand oben
  if (blink < 0.9) {
    c.strokeStyle = '#2a1b14'; c.lineWidth = ch.lashes ? 6 : 4.5; c.lineCap = 'round';
    const y0 = -ry - 2 + (2 * ry + 4) * blink;
    c.beginPath(); c.ellipse(0, 0, rx + 1, ry + 1, 0, Math.PI + 0.35, TAU - 0.35); if (blink < 0.05) c.stroke();
    if (blink >= 0.05) { c.beginPath(); c.moveTo(-rx, y0); c.quadraticCurveTo(0, y0 + 3, rx, y0); c.stroke(); }
    if (ch.lashes) { c.beginPath(); c.moveTo(side * (rx - 2), y0 + 4); c.lineTo(side * (rx + 9), y0 - 6); c.stroke(); }
  }
  c.restore();
}

function star(c, x, y, r) {
  c.save(); c.translate(x, y); c.fillStyle = '#fff'; c.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? r * 0.28 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  c.closePath(); c.fill(); c.restore();
}

function mouth(c, ch, m) {
  const o = clamp(m.o || 0), s = m.s ?? 0.2, w = m.w ?? 1;
  c.save(); c.translate(m.x || 0, 80);
  const hw = 31 * w + o * 7;
  if (m.shape === 'O') {
    c.fillStyle = '#5a1d22'; c.beginPath(); c.ellipse(0, 6, 11 + o * 6, 12 + o * 16, 0, 0, TAU); c.fill();
    c.strokeStyle = shade(ch.skinS, -25); c.lineWidth = 3; c.stroke();
  } else if (o < 0.08 && !m.teeth) {
    c.strokeStyle = shade(ch.skinS, -45); c.lineWidth = 5.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-hw, -s * 8); c.quadraticCurveTo(0, s * 20, hw, -s * 8 + (m.skew || 0)); c.stroke();
  } else {
    const top = -s * 8 - 2, bot = 8 + o * 50 + s * 8;
    c.beginPath(); c.moveTo(-hw, -s * 9);
    c.quadraticCurveTo(0, top + (m.teeth && o < 0.1 ? 0 : -2) + s * 6, hw, -s * 9 + (m.skew || 0));
    c.quadraticCurveTo(0, Math.max(bot, m.teeth ? 14 : 0) + s * 6, -hw, -s * 9);
    c.closePath();
    const mpath = new Path2D();
    mpath.moveTo(-hw, -s * 9);
    mpath.quadraticCurveTo(0, top + (m.teeth && o < 0.1 ? 0 : -2) + s * 6, hw, -s * 9 + (m.skew || 0));
    mpath.quadraticCurveTo(0, Math.max(bot, m.teeth ? 14 : 0) + s * 6, -hw, -s * 9);
    mpath.closePath();
    c.fillStyle = '#5a1d22'; c.fill(mpath);
    c.save(); c.clip(mpath);
    if (m.teeth || o > 0.25) { c.fillStyle = '#fbfbf6'; c.fillRect(-hw, -30, hw * 2, 30 + (m.teeth && o < 0.15 ? 30 : 8 + o * 4)); }
    if (m.teeth && o < 0.15) { c.strokeStyle = '#d9d4cc'; c.lineWidth = 2; c.beginPath(); c.moveTo(-hw, 4); c.lineTo(hw, 4); c.stroke(); }
    c.fillStyle = '#e0626d'; c.beginPath(); c.ellipse(0, bot + 6, hw * 0.6, 14, 0, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = shade(ch.skinS, -35); c.lineWidth = 3.5; c.lineJoin = 'round'; c.stroke(mpath);
  }
  c.restore();
}

function brows(c, ch, p) {
  c.strokeStyle = ch.brow; c.lineWidth = 11; c.lineCap = 'round';
  for (const side of [-1, 1]) {
    const by = -44 - (p.browY || 0) * 12 - (side === 1 ? p.browR || 0 : p.browL || 0) * 12;
    const a = p.browA || 0; // + = besorgt (innen hoch), − = entschlossen/böse
    c.beginPath();
    c.moveTo(side * 18, by - a * 13);
    c.quadraticCurveTo(side * 42, by - 9 - a * 3, side * 66, by + a * 5 + 3);
    c.stroke();
  }
}

function hairBack(c, ch, p, t) {
  if (ch.style === 'lea') {
    c.save(); c.translate(38, -146); c.rotate(Math.sin(t * 2.2) * 0.06 + (p.sway || 0));
    c.fillStyle = ch.hair;
    c.beginPath(); c.moveTo(-14, -8);
    c.bezierCurveTo(70, -60, 150, 0, 140, 120);
    c.bezierCurveTo(132, 210, 96, 260, 70, 300);
    c.bezierCurveTo(92, 230, 96, 150, 66, 90);
    c.bezierCurveTo(44, 50, 20, 30, 10, 14); c.closePath(); c.fill();
    c.strokeStyle = ch.hairL; c.lineWidth = 4; c.globalAlpha = 0.5;
    c.beginPath(); c.moveTo(30, -10); c.bezierCurveTo(100, -10, 125, 80, 110, 170); c.stroke(); c.globalAlpha = 1;
    c.restore();
    c.fillStyle = ch.hair; c.beginPath(); c.ellipse(0, -40, 112, 100, 0, Math.PI, TAU); c.fill();
  } else if (ch.style === 'typ') {
    const g = c.createLinearGradient(0, -200, 0, 180); g.addColorStop(0, ch.clothL); g.addColorStop(1, ch.cloth);
    c.fillStyle = g; c.beginPath(); c.moveTo(-170, 190);
    c.bezierCurveTo(-190, 20, -170, -170, 0, -205); c.bezierCurveTo(170, -170, 190, 20, 170, 190); c.closePath(); c.fill();
    c.fillStyle = '#0b0b0d'; c.beginPath(); c.moveTo(-122, 110);
    c.bezierCurveTo(-134, -60, -90, -172, 0, -176); c.bezierCurveTo(90, -172, 134, -60, 122, 110); c.closePath(); c.fill();
  } else if (ch.style === 'long') {
    c.fillStyle = ch.hair; c.beginPath(); c.moveTo(-118, -40); c.bezierCurveTo(-130, 80, -120, 170, -100, 200); c.lineTo(100, 200);
    c.bezierCurveTo(120, 170, 130, 80, 118, -40); c.closePath(); c.fill();
  } else if (ch.style === 'bun') {
    c.fillStyle = ch.hair; c.beginPath(); c.arc(0, -150, 48, 0, TAU); c.fill();
  } else if (ch.style === 'curly') {
    c.fillStyle = ch.hair; for (let i = 0; i < 11; i++) { const a = Math.PI + (i / 10) * Math.PI; c.beginPath(); c.arc(Math.cos(a) * 108, -30 + Math.sin(a) * 108, 34, 0, TAU); c.fill(); }
  }
}

function hairFront(c, ch, p, t) {
  const wind = p.wind || 0;
  const wv = (i) => wind * Math.sin(t * 14 + i * 1.7) * 10;
  const grad = (top, bottom) => { const g = c.createLinearGradient(0, top, 0, bottom); g.addColorStop(0, ch.hairL); g.addColorStop(0.35, ch.hair); g.addColorStop(1, ch.hairS); return g; };
  if (ch.style === 'jonas') {
    c.fillStyle = grad(-170, -30);
    c.beginPath(); c.moveTo(-106, 12);
    c.bezierCurveTo(-122, -60, -110, -140, -40, -160);
    c.bezierCurveTo(20, -178, 100, -160, 118, -96);
    c.bezierCurveTo(126, -60, 114, -20, 106, 12);
    const tufts = [[96, -30], [84, -62], [66, -34], [46, -70], [26, -40], [4, -74], [-18, -42], [-40, -72], [-60, -38], [-80, -66], [-96, -26]];
    for (let i = 0; i < tufts.length; i++) {
      const [x, y] = tufts[i];
      const prev = i ? tufts[i - 1] : [106, 12];
      c.quadraticCurveTo((prev[0] + x) / 2 + 6, (prev[1] + y) / 2 - 10 + wv(i), x + wv(i) * 0.6, y + wv(i + 2) * 0.5);
    }
    c.quadraticCurveTo(-104, -6, -106, 12); c.closePath(); c.fill();
    c.strokeStyle = ch.hairS; c.lineWidth = 4; c.globalAlpha = 0.55;
    for (const [x0, x1] of [[-30, -50], [10, 0], [50, 60], [80, 92]]) { c.beginPath(); c.moveTo(x0, -150); c.quadraticCurveTo((x0 + x1) / 2 + 12, -110, x1 + wv(x0), -62); c.stroke(); }
    c.globalAlpha = 0.35; c.strokeStyle = ch.hairL; c.lineWidth = 9; c.beginPath(); c.arc(-20, -60, 85, Math.PI * 1.18, Math.PI * 1.45); c.stroke(); c.globalAlpha = 1;
    // Wirbel
    c.strokeStyle = ch.hair; c.lineWidth = 10; c.lineCap = 'round';
    c.beginPath(); c.moveTo(4, -164); c.quadraticCurveTo(18 + wv(9), -214, 52 + wv(4), -196); c.stroke();
  } else if (ch.style === 'lea') {
    c.fillStyle = grad(-170, 40);
    c.beginPath(); c.moveTo(-110, 34);
    c.bezierCurveTo(-126, -70, -86, -164, 0, -164);
    c.bezierCurveTo(86, -164, 126, -70, 110, 34);
    c.bezierCurveTo(100, -20, 90, -70, 58, -100);
    c.bezierCurveTo(40, -116, 22, -118, 12, -116);
    c.bezierCurveTo(-30, -100, -76, -60, -92, -6);
    c.bezierCurveTo(-98, 10, -104, 24, -110, 34); c.closePath(); c.fill();
    c.strokeStyle = ch.hairL; c.lineWidth = 4; c.globalAlpha = 0.5;
    c.beginPath(); c.moveTo(10, -150); c.bezierCurveTo(-40, -130, -76, -80, -90, -20); c.stroke();
    c.beginPath(); c.moveTo(20, -150); c.bezierCurveTo(70, -130, 96, -80, 100, -20); c.stroke(); c.globalAlpha = 1;
    // Haargummi
    c.fillStyle = '#ff6fa6'; c.beginPath(); c.ellipse(40, -150, 26, 15, -0.3, 0, TAU); c.fill();
    c.fillStyle = '#ffa2c6'; c.beginPath(); c.ellipse(34, -155, 10, 5, -0.3, 0, TAU); c.fill();
  } else if (ch.style === 'typ') {
    c.fillStyle = ch.hair;
    c.beginPath(); c.moveTo(-104, -36);
    c.bezierCurveTo(-112, -112, -50, -152, 10, -150);
    c.bezierCurveTo(70, -148, 110, -110, 104, -48);
    const f = [[84, -74], [60, -52], [36, -82], [10, -58], [-18, -86], [-46, -60], [-74, -86], [-104, -36]];
    for (const [x, y] of f) c.lineTo(x, y);
    c.closePath(); c.fill();
    c.strokeStyle = ch.clothL; c.lineWidth = 28; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-124, 130); c.bezierCurveTo(-136, -70, -92, -178, 0, -182); c.bezierCurveTo(92, -178, 136, -70, 124, 130); c.stroke();
  } else if (ch.style === 'bun') {
    c.fillStyle = grad(-170, -20);
    c.beginPath(); c.moveTo(-106, 10); c.bezierCurveTo(-122, -90, -70, -150, 0, -150); c.bezierCurveTo(70, -150, 122, -90, 106, 10);
    c.bezierCurveTo(90, -60, 40, -90, 0, -92); c.bezierCurveTo(-40, -90, -90, -60, -106, 10); c.closePath(); c.fill();
  } else if (ch.style === 'short') {
    c.fillStyle = grad(-170, -30);
    c.beginPath(); c.moveTo(-104, -10); c.bezierCurveTo(-118, -120, -50, -160, 0, -158); c.bezierCurveTo(60, -160, 118, -120, 104, -10);
    c.bezierCurveTo(90, -70, 40, -80, -10, -78); c.bezierCurveTo(-50, -76, -90, -60, -104, -10); c.closePath(); c.fill();
  } else if (ch.style === 'long') {
    c.fillStyle = grad(-170, 60);
    c.beginPath(); c.moveTo(-112, 60); c.bezierCurveTo(-130, -90, -70, -162, 0, -162); c.bezierCurveTo(70, -162, 130, -90, 112, 60);
    c.bezierCurveTo(100, -40, 60, -96, 0, -100); c.bezierCurveTo(-60, -96, -100, -40, -112, 60); c.closePath(); c.fill();
  } else if (ch.style === 'curly') {
    c.fillStyle = ch.hair; for (let i = 0; i < 9; i++) { const x = -96 + i * 24; c.beginPath(); c.arc(x, -96 - Math.sin(i) * 10, 30, 0, TAU); c.fill(); }
  }
}

function glasses(c, ch, p) {
  if (ch.sunglasses) {
    for (const side of [-1, 1]) {
      c.save(); c.scale(side, 1);
      c.beginPath(); c.moveTo(8, -20); c.lineTo(86, -22); c.quadraticCurveTo(92, -20, 88, -8); c.quadraticCurveTo(82, 26, 52, 28); c.quadraticCurveTo(16, 30, 10, 8); c.quadraticCurveTo(6, -6, 8, -20); c.closePath();
      const g = c.createLinearGradient(0, -22, 0, 30); g.addColorStop(0, '#2b2b36'); g.addColorStop(1, '#060608');
      c.fillStyle = g; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 5; c.stroke();
      c.save(); c.clip(); c.globalAlpha = 0.28; c.fillStyle = '#fff';
      c.beginPath(); c.moveTo(30, -24); c.lineTo(46, -24); c.lineTo(22, 32); c.lineTo(8, 32); c.fill();
      if (p.glint >= 0 && p.glint <= 1) { c.globalAlpha = 0.9; const gx = lerp(-10, 110, p.glint); c.beginPath(); c.moveTo(gx, -24); c.lineTo(gx + 16, -24); c.lineTo(gx - 10, 32); c.lineTo(gx - 26, 32); c.fill(); }
      c.restore(); c.restore();
    }
    c.strokeStyle = '#000'; c.lineWidth = 6; c.beginPath(); c.moveTo(-10, -14); c.quadraticCurveTo(0, -20, 10, -14); c.stroke();
    c.beginPath(); c.moveTo(-88, -18); c.lineTo(-102, -14); c.moveTo(88, -18); c.lineTo(102, -14); c.stroke();
    return;
  }
  c.strokeStyle = '#26262e'; c.lineWidth = 6.5;
  for (const side of [-1, 1]) {
    c.beginPath(); c.arc(side * 42, 3, 35, 0, TAU);
    c.fillStyle = 'rgba(220,240,255,.10)'; c.fill(); c.stroke();
    if (p.glint >= 0 && p.glint <= 1) {
      c.save(); c.beginPath(); c.arc(side * 42, 3, 33, 0, TAU); c.clip();
      c.fillStyle = 'rgba(255,255,255,.85)'; const gx = side * 42 + lerp(-60, 60, p.glint);
      c.beginPath(); c.moveTo(gx, -40); c.lineTo(gx + 18, -40); c.lineTo(gx - 12, 46); c.lineTo(gx - 30, 46); c.fill(); c.restore();
    }
  }
  c.beginPath(); c.moveTo(-8, 0); c.quadraticCurveTo(0, -8, 8, 0); c.stroke();
  c.beginPath(); c.moveTo(-77, -2); c.lineTo(-101, -6); c.moveTo(77, -2); c.lineTo(101, -6); c.stroke();
}

function body(c, ch, p, t) {
  const g = c.createLinearGradient(-230, 0, 230, 0); g.addColorStop(0, ch.clothL); g.addColorStop(0.55, ch.cloth); g.addColorStop(1, ch.clothS);
  // Hals
  c.fillStyle = ch.skinS; c.fillRect(-32, 80, 64, 100);
  if (p.body === 'full') {
    const sw = Math.sin((p.walk || 0) * TAU), lift = Math.abs(Math.cos((p.walk || 0) * TAU));
    // Beine
    for (const side of [-1, 1]) {
      const k = side * sw;
      c.save(); c.translate(side * 52, 470); c.rotate(k * 0.35);
      c.fillStyle = ch.pants || '#2d3550'; roundRect(c, -40, 0, 80, 330, 30); c.fill();
      c.fillStyle = '#f4f4f4'; roundRect(c, -46, 300, 100, 52, 24); c.fill();
      c.restore();
    }
    // Arme
    for (const side of [-1, 1]) {
      c.save(); c.translate(side * 165, 210); c.rotate(-side * sw * 0.45 + side * 0.08 + (p.armRaise || 0) * side);
      c.fillStyle = side < 0 ? ch.clothL : ch.clothS; roundRect(c, -36, 0, 72, 270, 34); c.fill();
      c.fillStyle = ch.skin; c.beginPath(); c.arc(0, 285, 30, 0, TAU); c.fill();
      c.restore();
    }
    c.fillStyle = g; c.beginPath(); c.moveTo(-60, 150); c.bezierCurveTo(-150, 160, -200, 190, -205, 260); c.lineTo(-180, 500); c.lineTo(180, 500); c.lineTo(205, 260); c.bezierCurveTo(200, 190, 150, 160, 60, 150); c.closePath(); c.fill();
    c.translate(0, -lift * 8);
  } else {
    c.fillStyle = g; c.beginPath(); c.moveTo(-62, 152);
    c.bezierCurveTo(-150, 160, -210, 190, -222, 270); c.lineTo(-250, 760); c.lineTo(250, 760); c.lineTo(222, 270);
    c.bezierCurveTo(210, 190, 150, 160, 62, 152); c.closePath(); c.fill();
  }
  // Details je Kleidung
  if (ch.style === 'jonas' || ch.style === 'short' || ch.style === 'curly') {
    c.fillStyle = ch.clothS; c.beginPath(); c.moveTo(-100, 150); c.quadraticCurveTo(0, 230, 100, 150); c.quadraticCurveTo(0, 190, -100, 150); c.fill();
    if (ch.style === 'jonas') {
      c.strokeStyle = '#f4f4f4'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-26, 196); c.quadraticCurveTo(-34, 250, -30, 300); c.moveTo(26, 196); c.quadraticCurveTo(34, 250, 30, 300); c.stroke();
      c.fillStyle = '#f4f4f4'; c.beginPath(); c.arc(-30, 306, 7, 0, TAU); c.arc(30, 306, 7, 0, TAU); c.fill();
    }
  } else if (ch.style === 'lea') {
    c.fillStyle = '#fff8ec'; c.beginPath(); c.moveTo(-70, 150); c.lineTo(70, 150); c.lineTo(20, 360); c.lineTo(-20, 360); c.closePath(); c.fill();
    c.fillStyle = ch.skinS; c.beginPath(); c.moveTo(-36, 150); c.quadraticCurveTo(0, 190, 36, 150); c.fill();
    c.strokeStyle = ch.clothS; c.lineWidth = 6; c.beginPath(); c.moveTo(-70, 150); c.lineTo(-22, 380); c.moveTo(70, 150); c.lineTo(22, 380); c.stroke();
    c.fillStyle = '#fff3d6'; for (const y of [260, 330]) { c.beginPath(); c.arc(-34, y, 7, 0, TAU); c.fill(); }
  } else if (ch.style === 'typ') {
    c.strokeStyle = '#55555f'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-34, 180); c.lineTo(-40, 300); c.moveTo(34, 180); c.lineTo(40, 300); c.stroke();
  } else if (ch.style === 'bun') {
    c.fillStyle = '#f3e7c9'; c.beginPath(); c.moveTo(-60, 150); c.lineTo(60, 150); c.lineTo(0, 300); c.closePath(); c.fill();
  }
}

// Eine Figur: Kopf-Einheiten (Kopfbreite ≈ 206), Ursprung = Kopfmitte
export function person(c, who, p, t = 0) {
  const ch = typeof who === 'string' ? CH[who] : who;
  c.save();
  c.translate(p.x, p.y); c.scale(p.s, p.s);
  if (p.flip) c.scale(-1, 1);
  if (p.body !== 'none') { c.save(); c.rotate(p.bodyTilt || 0); body(c, ch, p, t); c.restore(); }
  c.translate(0, p.full ? 0 : 0);
  c.rotate(p.tilt || 0);
  hairBack(c, ch, p, t);
  // Ohren
  for (const side of [-1, 1]) {
    c.fillStyle = ch.skin; c.beginPath(); c.ellipse(side * 101, 14, 17, 27, 0, 0, TAU); c.fill();
    c.fillStyle = ch.skinS; c.beginPath(); c.ellipse(side * 103, 16, 8, 15, 0, 0, TAU); c.fill();
    if (ch.style === 'lea') { c.strokeStyle = '#e8c35a'; c.lineWidth = 4; c.beginPath(); c.arc(side * 104, 50, 9, 0, TAU); c.stroke(); }
  }
  facePath(c);
  const fg = c.createRadialGradient(-30, -50, 20, 0, 0, 150); fg.addColorStop(0, shade(ch.skin, 12)); fg.addColorStop(1, ch.skin);
  c.fillStyle = fg; c.fill();
  c.save(); facePath(c); c.clip();
  c.fillStyle = ch.skinS; c.globalAlpha = 0.35; c.beginPath(); c.ellipse(0, 150, 110, 50, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
  if (p.blush) {
    for (const side of [-1, 1]) { const bg = c.createRadialGradient(side * 60, 46, 2, side * 60, 46, 34); bg.addColorStop(0, `rgba(255,105,105,${0.55 * p.blush})`); bg.addColorStop(1, 'rgba(255,105,105,0)'); c.fillStyle = bg; c.fillRect(side * 60 - 40, 6, 80, 80); }
  }
  c.restore();
  // Nase
  c.strokeStyle = ch.skinS; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-1, 28); c.quadraticCurveTo(10, 46, -4, 52); c.stroke();
  for (const side of [-1, 1]) eye(c, ch, side * 42, side, p);
  if (!ch.sunglasses || p.browsOver) brows(c, ch, p);
  mouth(c, ch, p.mouth || {});
  if (p.pale) {
    c.save(); facePath(c); c.clip();
    c.fillStyle = `rgba(190,210,255,${0.5 * p.pale})`; c.fillRect(-120, -140, 240, 280);
    if (p.pale > 0.4) { c.strokeStyle = `rgba(70,90,200,${(p.pale - 0.4) * 1.4})`; c.lineWidth = 5; for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 18, -122); c.lineTo(i * 18, -122 + 50 + (i % 2) * 14); c.stroke(); } }
    c.restore();
  }
  hairFront(c, ch, p, t);
  if (ch.glasses || ch.sunglasses) glasses(c, ch, p);
  if (ch.sunglasses) brows(c, ch, { ...p, browY: (p.browY || 0) + 1.6 });
  if (p.sweat) { c.save(); c.translate(96, -60); c.scale(p.sweat, p.sweat); drop(c); c.restore(); }
  if (p.sweat2) { c.save(); c.translate(-100, -40); c.scale(p.sweat2 * 0.8, p.sweat2 * 0.8); drop(c); c.restore(); }
  c.restore();
}
function drop(c) {
  c.fillStyle = '#9fd6ff'; c.beginPath(); c.moveTo(0, -26); c.bezierCurveTo(14, -6, 18, 6, 0, 18); c.bezierCurveTo(-18, 6, -14, -6, 0, -26); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-4, 2, 3, 6, 0.3, 0, TAU); c.fill();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function hand(c, x, y, s, rot, skin, sleeve, sleeveDir = Math.PI / 2) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  if (sleeve) { c.save(); c.rotate(sleeveDir - Math.PI / 2); c.fillStyle = sleeve; roundRect(c, -46, 30, 92, 400, 40); c.fill(); c.restore(); }
  c.fillStyle = skin; roundRect(c, -38, -40, 76, 90, 32); c.fill();
  c.beginPath(); c.ellipse(-40, 0, 16, 30, -0.5, 0, TAU); c.fill();
  c.strokeStyle = shade(skin, -30); c.lineWidth = 3; for (const fx of [-14, 6, 24]) { c.beginPath(); c.moveTo(fx, -38); c.lineTo(fx, -22); c.stroke(); }
  c.restore();
}

// ------------------------------------------------------------------ Handschrift (Strichschrift von „Jonas“)
function glyphBox(st) {
  let x0 = Infinity, x1 = -Infinity;
  for (const s of st) for (let i = 0; i < s.length; i += 3) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); }
  return [x0, x1];
}
// Text als Striche; mess 0 = sauber, 1 = Krakelei. progress 0…1 = wie weit geschrieben.
function writeText(c, text, x, y, size, opt = {}) {
  const mess = opt.mess || 0, seed = opt.seed || 1, progress = opt.progress ?? 1;
  const items = [];
  let cx = 0;
  for (const [i, chr] of [...text].entries()) {
    if (chr === ' ') { cx += 0.42; continue; }
    const v = A.font.glyphs[chr]; if (!v) { cx += 0.4; continue; }
    const st = v[i % v.length].s; const [x0, x1] = glyphBox(st);
    items.push({ st, dx: cx - x0, i });
    cx += x1 - x0 + 0.1 + mess * 0.12 * hash(i + seed);
  }
  const total = items.length;
  c.save(); c.translate(x, y); c.scale(size, size);
  c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = opt.color || '#1d2a6b'; c.lineWidth = (opt.width || 0.075);
  items.forEach((it, k) => {
    const pk = clamp(progress * total - k); if (pk <= 0) return;
    const rot = mess * (hash(it.i * 3 + seed) - 0.5) * 0.7 + mess * 0.25, sc = 1 + mess * (hash(it.i * 5 + seed) - 0.35) * 0.6, dy = mess * (hash(it.i * 7 + seed) - 0.5) * 0.35 - mess * 0.06 * k;
    c.save(); c.translate(it.dx * (1 - mess * 0.18), dy); c.rotate(rot); c.scale(sc * (1 + mess * 0.5), sc * (1 - mess * 0.15));
    let allPts = 0; for (const s of it.st) allPts += s.length / 3;
    let budget = pk * allPts;
    for (const s of it.st) {
      if (budget <= 0) break;
      c.beginPath();
      const n = s.length / 3;
      for (let j = 0; j < n && j < budget; j++) {
        const jx = mess * noise(j * 0.35 + it.i * 13, seed) * 0.035, jy = mess * noise(j * 0.35 + it.i * 17 + 5, seed) * 0.05;
        const px = s[j * 3] + jx, py = s[j * 3 + 1] + jy;
        if (j === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke(); budget -= n;
    }
    c.restore();
  });
  c.restore();
  return cx * size;
}
function textWidth(text) { return writeTextMeasure(text); }
function writeTextMeasure(text) {
  let cx = 0;
  for (const [i, chr] of [...text].entries()) {
    if (chr === ' ') { cx += 0.42; continue; }
    const v = A.font.glyphs[chr]; if (!v) { cx += 0.4; continue; }
    const [x0, x1] = glyphBox(v[i % v.length].s); cx += x1 - x0 + 0.1;
  }
  return cx;
}

// ------------------------------------------------------------------ Hintergründe (vorgerendert)
const BG = {};
function off(w, h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; }
function blurred(src, px) { const cv = off(src.width, src.height); const c = cv.getContext('2d'); c.filter = `blur(${px}px)`; c.drawImage(src, 0, 0); return cv; }

function drawClassroomWall(c, w, h, variant) {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f3e8d6'); g.addColorStop(1, '#e2cfb2'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (variant === 'window') {
    // Fenster
    const wx = 120, wy = 360, ww = 760, wh = 1150;
    const sky = c.createLinearGradient(0, wy, 0, wy + wh); sky.addColorStop(0, '#8fc8f2'); sky.addColorStop(1, '#e6f5ff'); c.fillStyle = sky; c.fillRect(wx, wy, ww, wh);
    c.fillStyle = '#7fbf6a'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(wx + i * 100, wy + wh - 120 + Math.sin(i * 2) * 40, 130, 0, TAU); c.fill(); }
    c.fillStyle = '#5fa452'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(wx + 50 + i * 140, wy + wh - 40, 110, 0, TAU); c.fill(); }
    const sun = c.createRadialGradient(wx + 560, wy + 260, 10, wx + 560, wy + 260, 420); sun.addColorStop(0, 'rgba(255,255,235,.95)'); sun.addColorStop(1, 'rgba(255,255,235,0)'); c.fillStyle = sun; c.fillRect(wx, wy, ww, wh);
    c.strokeStyle = '#fbfbf7'; c.lineWidth = 34; c.strokeRect(wx, wy, ww, wh); c.lineWidth = 22;
    c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh); c.moveTo(wx, wy + wh * 0.42); c.lineTo(wx + ww, wy + wh * 0.42); c.stroke();
    c.fillStyle = 'rgba(255,250,225,.16)'; c.beginPath(); c.moveTo(wx + ww, wy); c.lineTo(w, wy + 500); c.lineTo(w, h); c.lineTo(wx + ww, wy + wh); c.fill();
    c.fillStyle = '#efe4cf'; c.fillRect(wx - 40, wy + wh + 10, ww + 80, 40);
    // Pinnwand
    c.fillStyle = '#c99b64'; c.fillRect(980, 520, 380, 460);
    const cols = ['#ff8a80', '#ffd54f', '#81d4fa', '#a5d6a7', '#ce93d8'];
    for (let i = 0; i < 6; i++) { c.fillStyle = cols[i % 5]; c.save(); c.translate(1020 + (i % 3) * 110, 560 + Math.floor(i / 3) * 200); c.rotate((hash(i) - 0.5) * 0.2); c.fillRect(0, 0, 90, 120); c.restore(); }
  } else {
    // Tafel
    c.fillStyle = '#7a5a3a'; c.fillRect(60, 330, 1320, 900);
    c.drawImage(A.img.board, 0, 0, 1600, 1000, 90, 360, 1260, 788);
    c.fillStyle = '#5e4429'; c.fillRect(60, 1210, 1320, 30);
    // Uhr
    c.fillStyle = '#fff'; c.beginPath(); c.arc(1180, 190, 80, 0, TAU); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 10; c.stroke();
    c.lineWidth = 8; c.beginPath(); c.moveTo(1180, 190); c.lineTo(1180, 130); c.moveTo(1180, 190); c.lineTo(1220, 210); c.stroke();
  }
  // Holzpaneel / Tischreihen unten
  c.fillStyle = '#d6bf9a'; c.fillRect(0, h - 520, w, 520);
  c.fillStyle = '#c9a777'; for (let i = 0; i < 4; i++) { c.fillRect(-40 + i * 420, h - 470, 360, 60); c.fillStyle = i % 2 ? '#c9a777' : '#bf9b69'; }
}

function prerender() {
  const w = 1400, h = 2400;
  for (const v of ['window', 'board']) {
    const cv = off(w, h); drawClassroomWall(cv.getContext('2d'), w, h, v);
    BG[v] = blurred(cv, 16); BG[v + 'Sharp'] = cv;
  }
  // Flur
  const hv = off(w, h); hall(hv.getContext('2d'), w, h); BG.hall = blurred(hv, 14); BG.hallSharp = hv;
  // Tisch-Oberfläche
  const dv = off(1400, 1400); desk(dv.getContext('2d'), 1400, 1400); BG.desk = dv;
  // Filmkorn
  const gv = off(256, 256); const gc = gv.getContext('2d'); const id = gc.createImageData(256, 256);
  for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 10; }
  gc.putImageData(id, 0, 0); BG.grain = gv;
}

function hall(c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#dfe5ea'); g.addColorStop(1, '#c4ccd4'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  // Boden
  c.fillStyle = '#9aa6b2'; c.beginPath(); c.moveTo(0, h); c.lineTo(w, h); c.lineTo(w * 0.62, h * 0.62); c.lineTo(w * 0.38, h * 0.62); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 4; for (let i = 0; i < 8; i++) { const y = h * 0.62 + Math.pow(i / 8, 2) * h * 0.38; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  // Spinde links/rechts
  for (const side of [0, 1]) {
    for (let i = 0; i < 5; i++) {
      const x0 = side ? w - (i + 1) * 110 * (1 - i * 0.12) : i * 110 * (1 - i * 0.12);
      const ww = 100 * (1 - i * 0.12), top = h * 0.2 + i * 70, bot = h * 0.85 - i * 90;
      c.fillStyle = side ? '#3d7fd9' : '#4a8ae0'; c.fillRect(x0, top, ww, bot - top);
      c.strokeStyle = '#2c5fa8'; c.lineWidth = 5; c.strokeRect(x0, top, ww, bot - top);
      c.fillStyle = '#2c5fa8'; for (let k = 0; k < 4; k++) c.fillRect(x0 + ww * 0.2, top + 40 + k * 18, ww * 0.6, 6);
    }
  }
  // Deckenlichter
  c.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { const ww = 300 - i * 60; c.fillRect(w / 2 - ww / 2, 80 + i * 110, ww, 30 - i * 5); }
}

function desk(c, w, h) {
  const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#e2c08f'); g.addColorStop(1, '#c99f68'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(120,80,40,.12)'; c.lineWidth = 3;
  for (let i = 0; i < 60; i++) { const y = i * 26 + hash(i) * 10; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 100) c.lineTo(x, y + Math.sin(x * 0.01 + i) * 6); c.stroke(); }
}

function drawBg(c, key, cam = { x: 0, y: 0 }, par = 0.35) {
  const im = BG[key];
  c.drawImage(im, -(im.width - W) / 2 - cam.x * par, -(im.height - H) / 2 - cam.y * par);
}
function vignette(c, a = 0.45) {
  const g = c.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.5, H * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
function tint(c, color, a) { c.fillStyle = color; c.globalAlpha = a; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }

// ------------------------------------------------------------------ Requisiten
function phone(c, x, y, w, rot, screenFn, opt = {}) {
  const h = w * 2.2;
  c.save(); c.translate(x, y); c.rotate(rot);
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 40; c.shadowOffsetY = 20;
  c.fillStyle = '#16161c'; roundRect(c, -w / 2, -h / 2, w, h, w * 0.14); c.fill();
  c.shadowColor = 'transparent';
  const m = w * 0.04, sx = -w / 2 + m, sy = -h / 2 + m, sw = w - 2 * m, sh = h - 2 * m;
  c.save(); roundRect(c, sx, sy, sw, sh, w * 0.11); c.clip();
  c.fillStyle = '#fff'; c.fillRect(sx, sy, sw, sh);
  c.translate(sx, sy); screenFn(c, sw, sh);
  c.restore();
  c.fillStyle = '#16161c'; roundRect(c, -w * 0.16, -h / 2 + m + 8, w * 0.32, w * 0.07, w * 0.035); c.fill();
  c.restore();
}
// Browserleiste (die App ist eine Website) + echter App-Screenshot darunter
function browserScreen(img, opt = {}) {
  return (c, w, h) => {
    const bar = h * 0.062;
    c.fillStyle = '#f2f2f4'; c.fillRect(0, 0, w, bar);
    c.fillStyle = '#e3e3e8'; roundRect(c, w * 0.06, bar * 0.42, w * 0.88, bar * 0.46, bar * 0.23); c.fill();
    c.fillStyle = '#222'; c.font = `600 ${bar * 0.25}px Inter`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('🔒 deinehandschrift.com', w / 2, bar * 0.65);
    const s = w / img.width, sy = opt.scroll || 0;
    c.save(); c.beginPath(); c.rect(0, bar, w, h - bar); c.clip();
    c.drawImage(img, 0, bar - sy * s, w, img.height * s);
    if (opt.after) opt.after(c, w, h, bar, s);
    c.restore();
  };
}
function tap(c, x, y, p) {
  if (p <= 0 || p >= 1) return;
  c.save(); c.globalAlpha = 1 - p; c.strokeStyle = '#fff'; c.lineWidth = 10; c.beginPath(); c.arc(x, y, 30 + p * 90, 0, TAU); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(x, y, 34 * (1 - p * 0.5), 0, TAU); c.fill(); c.restore();
}
function heftCover(c, x, y, w, rot, opt = {}) {
  const h = w * 1.38;
  c.save(); c.translate(x, y); c.rotate(rot);
  c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 30; c.shadowOffsetY = 14;
  c.fillStyle = '#2f6fd6'; roundRect(c, -w / 2, -h / 2, w, h, 16); c.fill(); c.shadowColor = 'transparent';
  c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(-w / 2, -h / 2, w * 0.08, h);
  const lw = w * 0.72, lh = w * 0.42, ly = -h * 0.12;
  c.fillStyle = '#fbfaf5'; roundRect(c, -lw / 2, ly, lw, lh, 10); c.fill();
  c.fillStyle = '#7a7a80'; c.font = `600 ${w * 0.05}px Inter`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillText('Name:', -lw / 2 + w * 0.04, ly + lh * 0.38); c.fillText('Fach:', -lw / 2 + w * 0.04, ly + lh * 0.82);
  c.strokeStyle = '#c9c9cf'; c.lineWidth = 2; c.beginPath(); c.moveTo(-lw / 2 + w * 0.17, ly + lh * 0.4); c.lineTo(lw / 2 - w * 0.04, ly + lh * 0.4); c.moveTo(-lw / 2 + w * 0.17, ly + lh * 0.84); c.lineTo(lw / 2 - w * 0.04, ly + lh * 0.84); c.stroke();
  writeText(c, 'Jonas', -lw / 2 + w * 0.2, ly + lh * 0.36, w * 0.11, { mess: 1.2, seed: 4, width: 0.09, color: '#1a1a55' });
  writeText(c, 'Bio', -lw / 2 + w * 0.2, ly + lh * 0.8, w * 0.08, { mess: 0.9, seed: 9, width: 0.1, color: '#1a1a55' });
  c.restore();
}
function tintenkiller(c, x, y, s, rot) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.fillStyle = '#f5f5f5'; roundRect(c, -18, -140, 36, 230, 16); c.fill();
  c.fillStyle = '#2445b5'; roundRect(c, -20, -150, 40, 70, 16); c.fill();
  c.fillStyle = '#2445b5'; c.font = '700 20px Inter'; c.save(); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText('KILLER', -10, 8); c.restore();
  c.fillStyle = '#cfcfcf'; c.fillRect(-12, 88, 24, 24);
  c.restore();
}
function notebookPage(c, x, y, w, h, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 30; c.shadowOffsetY = 12;
  c.fillStyle = '#fffef9'; c.fillRect(-w / 2, -h / 2, w, h); c.shadowColor = 'transparent';
  c.strokeStyle = '#c7d6ea'; c.lineWidth = 3; for (let ly = -h / 2 + 110; ly < h / 2; ly += 64) { c.beginPath(); c.moveTo(-w / 2, ly); c.lineTo(w / 2, ly); c.stroke(); }
  c.strokeStyle = '#f0a0a0'; c.beginPath(); c.moveTo(-w / 2 + 90, -h / 2); c.lineTo(-w / 2 + 90, h / 2); c.stroke();
  c.restore();
}

// ------------------------------------------------------------------ Zeitachse
// Szenen der Reihe nach: d = Dauer (s), lines = [[Zeilen-ID, Start in der Szene]], sfx = [[Name, Start]]
const SHOTS = [];
const LINES = {};
let TOTAL = 0;
const MUSIC = {"S01": "intro", "S02": "intro", "S03": "intro", "S04": "intro", "S05": "stop", "S06": "sad", "S07": "stop", "S08": "stop", "S09": "stop", "S10": "agent", "S11": "agent", "S12": "stop", "S13": "agent", "S14": "agent", "S15": "agent", "S16": "montage", "S17": "glow", "S18": "glow", "S19": "glow", "S20": "cool", "S21": "cool", "S22": "cool", "S23": "cool", "S24": "cool", "S25": "stop", "S26": "stop", "S27": "cool", "S28": "cool", "S29": "cool", "S30": "cool"};
function S(id, d, lines, sfx, draw, extra = {}) { SHOTS.push({ id, d, lines, sfx, draw, music: MUSIC[id] || null, ...extra }); }

function buildTimeline() {
  let t = 0;
  for (const s of SHOTS) {
    s.start = t;
    for (const [lid, off] of s.lines) LINES[lid] = { ...A.env[lid], id: lid, start: t + off, shot: s.id };
    t += s.d;
  }
  TOTAL = t;
}
export function timeline() {
  return {
    total: TOTAL,
    shots: SHOTS.map((s) => ({ id: s.id, start: +s.start.toFixed(3), d: s.d, music: s.music || null, sfx: s.sfx.map(([n, o, v]) => ({ name: n, at: +(s.start + o).toFixed(3), vol: v ?? 1 })) })),
    lines: Object.values(LINES).map((l) => ({ id: l.id, start: +l.start.toFixed(3), dur: l.dur, who: l.who })),
  };
}
// Mundöffnung einer Zeile zur Zeit t (0…1)
function talk(lid, t) {
  const l = LINES[lid]; if (!l) return 0;
  const k = (t - l.start) * 30; if (k < 0 || k >= l.env.length) return 0;
  const i = Math.floor(k), f = k - i;
  const v = lerp(l.env[i] || 0, l.env[i + 1] || 0, f);
  return v < 0.12 ? 0 : v;
}
const speaking = (lid, t) => { const l = LINES[lid]; return l && t >= l.start && t <= l.start + l.dur; };

// ------------------------------------------------------------------ Szenen
// Hilfen für Kamera: Zoom um Punkt, Wackeln
function camera(c, zoom, cx = W / 2, cy = H / 2, rot = 0, sx = 0, sy = 0) {
  c.translate(W / 2 + sx, H / 2 + sy); c.rotate(rot); c.scale(zoom, zoom); c.translate(-cx, -cy);
}
const shake = (t, amt, seed = 1) => [noise(t * 30, seed) * amt, noise(t * 30, seed + 7) * amt];

// S01 – Hook: Jonas ganz nah, nervös
S('S01', 2.45, [['L01', 0.1]], [], (c, lt, T) => {
  drawBg(c, 'window', { x: -lt * 20, y: 0 });
  const z = lerp(1, 1.06, lt / 2.45);
  c.save(); camera(c, z, 540, 900);
  const o = talk('L01', T);
  person(c, 'jonas', { x: 560, y: 980, s: 3.7, tilt: -0.04 + Math.sin(lt * 3) * 0.01, look: [0.85, 0.15], blink: blinkAt(T, 1), browA: 0.9, browY: 0.2,
    mouth: { o: o * 0.55, s: -0.15, teeth: true, w: 0.9 }, blush: 0.9, sweat: 0.9 + Math.sin(lt * 6) * 0.05 }, T);
  c.restore();
  vignette(c, 0.35);
});

// S02 – Lea, freundlich
S('S02', 1.05, [['L02', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'board', { x: 40 - lt * 30, y: 0 });
  const o = talk('L02', T);
  const down = seg(lt, 0.55, 0.85);
  person(c, 'lea', { x: 520, y: 1000, s: 3.0, tilt: 0.03, look: [lerp(-0.4, -0.2, down), lerp(0, 0.9, down)], blink: blinkAt(T, 2), browY: 0.3, lid: down * 0.25,
    mouth: { o: o * 0.7, s: 0.8 }, blush: 0.35 }, T);
  tintenkiller(c, 860, 1480, 1.6, -0.5);
  hand(c, 860, 1560, 1.7, -0.2, CH.lea.skin, CH.lea.cloth, Math.PI * 0.6);
  vignette(c, 0.3);
});

// S03 – Insert: Name auf dem Heft (Krakelei)
S('S03', 0.75, [], [['zoom', 0]], (c, lt, T) => {
  c.drawImage(BG.desk, -160, -200);
  const z = lerp(1.1, 1.7, easeOut(lt / 0.75));
  c.save(); camera(c, z, 520, 960);
  heftCover(c, 540, 1000, 820, -0.06);
  tintenkiller(c, 960, 1350, 1.2, 0.9);
  c.restore();
  // Lupe-Effekt / Fokusrahmen
  vignette(c, 0.4);
});

// S04 – „Hier, Joghurt!“
S('S04', 0.92, [['L03', 0.06]], [], (c, lt, T) => {
  drawBg(c, 'board', { x: -20, y: 0 });
  const o = talk('L03', T);
  const fwd = easeOut(lt / 0.3);
  person(c, 'lea', { x: 520, y: 1010, s: 3.05, tilt: -0.05, look: [-0.5, 0], blink: 0, browY: 0.5, mouth: { o: o * 0.8, s: 1 }, blush: 0.4, lidLow: 0.2 }, T);
  tintenkiller(c, lerp(900, 640, fwd), lerp(1500, 1450, fwd), lerp(1.6, 2.6, fwd), -0.35);
  hand(c, lerp(880, 640, fwd), lerp(1580, 1560, fwd), lerp(1.7, 2.6, fwd), -0.1, CH.lea.skin, CH.lea.cloth, Math.PI * 0.55);
  vignette(c, 0.3);
});

// S05 – Jonas friert ein: „Joghurt?“
S('S05', 1.0, [['L04', 0.28]], [['freeze', 0.12]], (c, lt, T) => {
  const hit = lt > 0.12;
  drawBg(c, 'window', { x: 0, y: 0 });
  const z = hit ? lerp(1.18, 1.26, seg(lt, 0.12, 1)) : 1;
  const [sx, sy] = hit && lt < 0.3 ? shake(lt, 14) : [0, 0];
  c.save(); camera(c, z, 540, 860, 0, sx, sy);
  const o = talk('L04', T);
  person(c, 'jonas', { x: 540, y: 980, s: 3.6, look: [0.6, 0], open: hit ? 1.25 : 1, iris: hit ? 0.75 : 1, browY: hit ? 1.2 : 0.4, browA: hit ? 0.4 : 0,
    mouth: hit ? { o: o * 0.6, shape: o > 0.1 ? 'O' : null, s: -0.4, w: 0.6 } : { o: 0, s: 1, teeth: true, w: 1.1 }, blush: hit ? 0 : 1, pale: hit ? seg(lt, 0.12, 0.4) : 0 }, T);
  c.restore();
  if (hit) tint(c, '#9fb6ff', 0.12 * seg(lt, 0.12, 0.3));
  vignette(c, 0.4);
});

// S06 – „Drei Jahre …“
S('S06', 2.7, [['L05', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'board', { x: lt * 15, y: 0 });
  tint(c, '#5068a8', 0.18);
  const o = talk('L05', T);
  // Tisch
  c.fillStyle = '#c99f68'; c.fillRect(0, 1480, W, 440); c.fillStyle = '#b08652'; c.fillRect(0, 1480, W, 26);
  person(c, 'jonas', { x: 540, y: 1150, s: 2.4, tilt: 0.12, look: [-0.3, 0.6], lid: 0.45, blink: blinkAt(T, 4), browA: 1.1, browY: -0.1, mouth: { o: o * 0.5, s: -0.7 }, blush: 0 }, T);
  hand(c, 650, 1450, 1.4, 0.4, CH.jonas.skin, CH.jonas.cloth, Math.PI * 0.8);
  heftCover(c, 300, 1700, 420, 0.15);
  // Regenwölkchen über dem Kopf
  const cy = 520 + Math.sin(lt * 2) * 8;
  c.fillStyle = '#8d97ad'; for (const [dx, r] of [[-70, 60], [0, 80], [80, 60], [30, 55]]) { c.beginPath(); c.arc(540 + dx, cy, r, 0, TAU); c.fill(); }
  c.strokeStyle = '#7fb2ff'; c.lineWidth = 6; c.lineCap = 'round';
  for (let i = 0; i < 6; i++) { const ph = (lt * 1.6 + i / 6) % 1; const x = 470 + i * 28; c.globalAlpha = 1 - ph; c.beginPath(); c.moveTo(x, cy + 70 + ph * 200); c.lineTo(x - 6, cy + 100 + ph * 200); c.stroke(); }
  c.globalAlpha = 1;
  vignette(c, 0.5);
});

// S07 – Gong, alle stürmen raus
S('S07', 2.9, [['L06', 0.12]], [['bell', 0], ['stampede', 0.35]], (c, lt, T) => {
  const [sx, sy] = lt < 0.5 ? shake(lt, 10 * (1 - lt / 0.5)) : [0, 0];
  c.save(); c.translate(sx, sy);
  c.drawImage(BG.boardSharp, -160, -60, 1400, 2400);
  // Boden
  c.fillStyle = '#b9c0c8'; c.fillRect(0, 1200, W, 720);
  // Tür rechts
  c.fillStyle = '#e8e2d6'; c.fillRect(890, 500, 240, 720); c.fillStyle = '#7d5a3c'; c.fillRect(905, 520, 200, 700);
  // Lehrerin an der Tafel
  const o = talk('L06', T);
  person(c, 'lehrerin', { x: 120, y: 820, s: 0.85, body: 'full', look: [0.6, 0], mouth: { o: o * 0.8, s: 0 }, browY: 0.5, blink: blinkAt(T, 6) }, T);
  // Schwamm in der Hand
  c.fillStyle = '#f2d14b'; roundRect(c, 215, 880, 60, 40, 10); c.fill();
  // Kinder rennen raus (von links hinten nach rechts zur Tür)
  for (let i = 0; i < 7; i++) {
    const k = KIDS[i % KIDS.length];
    const st = 0.3 + i * 0.16, ph = seg(lt, st, st + 0.9);
    if (ph <= 0 || ph >= 1) { if (ph <= 0) person(c, k, { x: 300 + (i % 4) * 160, y: 1010 + Math.floor(i / 4) * 70, s: 0.48, body: 'full', look: [0, 0] }, T); continue; }
    const x = lerp(300 + (i % 4) * 160, 1010, easeIn(ph)), y = lerp(1010 + Math.floor(i / 4) * 70, 960, ph);
    c.save(); c.globalAlpha = 1; person(c, k, { x, y, s: 0.48, body: 'full', walk: lt * 3 + i * 0.3, look: [1, 0], mouth: { o: 0.5, s: 0.8 }, tilt: 0.15 }, T); c.restore();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 5; for (let j = 0; j < 3; j++) { c.beginPath(); c.moveTo(x - 140 - j * 30, y - 60 + j * 40); c.lineTo(x - 80 - j * 30, y - 60 + j * 40); c.stroke(); }
  }
  // Tisch-Vordergrund mit Jonas
  c.fillStyle = '#c99f68'; c.fillRect(120, 1580, 840, 70); c.fillStyle = '#9b7447'; c.fillRect(160, 1650, 30, 270); c.fillRect(890, 1650, 30, 270);
  person(c, 'jonas', { x: 540, y: 1330, s: 1.25, tilt: 0.05, look: [0, 0.8], lid: 0.4, browA: 1, mouth: { o: 0, s: -0.5 }, blink: blinkAt(T, 4) }, T);
  c.restore();
  vignette(c, 0.35);
});

// S08 – Insert: seine Mitschrift (unleserlich)
S('S08', 0.9, [], [['trombone', 0.02]], (c, lt, T) => {
  c.drawImage(BG.desk, -160, -200);
  const z = lerp(1.05, 1.15, lt / 0.9);
  c.save(); camera(c, z, 540, 960, -0.02);
  notebookPage(c, 540, 960, 900, 1300, -0.03);
  c.save(); c.translate(540, 960); c.rotate(-0.03);
  writeText(c, 'Photosynthese', -340, -420, 86, { mess: 0.9, seed: 3, width: 0.07 });
  writeText(c, 'Pflanzen stellen Zucker', -340, -290, 62, { mess: 1.0, seed: 5, width: 0.08 });
  writeText(c, 'Ort: Chloroplasten', -340, -160, 62, { mess: 1.05, seed: 8, width: 0.08 });
  writeText(c, 'braucht Licht', -340, -30, 62, { mess: 1.1, seed: 11, width: 0.08 });
  writeText(c, 'Wasser + Kohlendioxid', -340, 130, 58, { mess: 1.15, seed: 13, width: 0.08 });
  writeText(c, 'Glucose + Sauerst', -300, 250, 58, { mess: 1.2, seed: 17, width: 0.08 });
  c.restore();
  c.restore();
  // rotes Fragezeichen
  const p = back(seg(lt, 0.25, 0.55));
  c.save(); c.translate(860, 1380); c.scale(p, p); c.rotate(0.2); c.fillStyle = '#e53935'; c.font = '900 260px Inter'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 0, 0); c.restore();
  vignette(c, 0.4);
});

// S09 – Flur: der Typ taucht hinter der Tür auf
S('S09', 1.25, [['L07', 0.5]], [['sting', 0.45]], (c, lt, T) => {
  const appear = seg(lt, 0.4, 0.55);
  const [sx, sy] = lt > 0.45 && lt < 0.8 ? shake(lt, 16) : [0, 0];
  c.save(); c.translate(sx, sy);
  drawBg(c, 'hall', { x: 0, y: 0 }, 0);
  // Tür (Klassenraum) in der Mitte
  c.fillStyle = '#efe9dc'; c.fillRect(280, 520, 520, 1000); c.fillStyle = '#f7f1e3'; c.fillRect(320, 560, 440, 960);
  const jumpY = lt > 0.48 ? -Math.sin(seg(lt, 0.48, 0.75) * Math.PI) * 80 : 0;
  const walk = Math.min(lt, 0.48);
  person(c, 'jonas', { x: 420, y: 980 + walk * 40 + jumpY, s: 1.05 + walk * 0.25, body: 'full', walk: walk * 1.6, look: lt > 0.45 ? [1, -0.2] : [0, 0.6], lid: lt > 0.45 ? 0 : 0.4,
    open: lt > 0.45 ? 1.3 : 1, browA: lt > 0.45 ? 0.6 : 1, browY: lt > 0.45 ? 1.4 : 0, mouth: lt > 0.45 ? { o: talk('L07', T) * 0.9 + 0.3, shape: 'O' } : { o: 0, s: -0.5 }, pale: lt > 0.45 ? 0.6 : 0, sweat: lt > 0.45 ? 1 : 0 }, T);
  // Typ von rechts, groß im Vordergrund
  person(c, 'typ', { x: lerp(1500, 960, easeOut(appear)), y: 1100, s: 2.0, tilt: -0.12, mouth: { o: 0, s: 0.25, skew: -6 }, browA: -0.3 }, T);
  c.restore();
  vignette(c, 0.45);
});

// S10 – „Keine Pause für dich.“ (Untersicht, Gegenlicht)
S('S10', 1.4, [['L08', 0.1]], [], (c, lt, T) => {
  drawBg(c, 'hall', { x: 30, y: -60 });
  tint(c, '#1a1d2e', 0.45);
  const rim = c.createRadialGradient(540, 500, 50, 540, 600, 700); rim.addColorStop(0, 'rgba(255,240,210,.55)'); rim.addColorStop(1, 'rgba(255,240,210,0)'); c.fillStyle = rim; c.fillRect(0, 0, W, H);
  const o = talk('L08', T);
  const z = lerp(1, 1.08, lt / 1.4);
  c.save(); camera(c, z, 540, 1000);
  person(c, 'typ', { x: 540, y: 980, s: 3.1, tilt: 0.04, mouth: { o: o * 0.45, s: 0.2, skew: -4 }, browA: -0.6, glint: seg(lt, 0.9, 1.25) }, T);
  c.restore();
  vignette(c, 0.6);
});

// S11 – „Handy. Tafel. Jetzt.“
S('S11', 1.85, [['L10', 0.06]], [['hit', 0.08], ['hit', 0.6], ['hit', 1.15]], (c, lt, T) => {
  drawBg(c, 'board', { x: -40, y: 0 });
  tint(c, '#20243a', 0.25);
  const o = talk('L10', T);
  // drei harte Zoomstufen zu den drei Wörtern
  const step = lt < 0.55 ? 0 : lt < 1.1 ? 1 : 2;
  const z = [1, 1.12, 1.26][step];
  c.save(); camera(c, z, 520, 900);
  person(c, 'typ', { x: 600, y: 1000, s: 2.7, tilt: -0.06, mouth: { o: o * 0.5, s: 0 }, browA: -0.7 }, T);
  c.restore();
  // Jonas reicht zitternd das Handy (unten links)
  phone(c, 230 + Math.sin(lt * 50) * 4, 1650, 260, 0.25, (cc, w, h) => { cc.fillStyle = '#222'; cc.fillRect(0, 0, w, h); });
  hand(c, 250, 1820, 1.5, 0.2, CH.jonas.skin, CH.jonas.cloth, Math.PI * 0.6);
  vignette(c, 0.45);
});

// S12 – Zeitlupe: Schwamm kommt, KLICK
S('S12', 1.25, [], [['slowmo', 0], ['shutter', 0.62], ['squeak', 0.82]], (c, lt, T) => {
  const flash = lt > 0.62 ? Math.max(0, 1 - (lt - 0.62) / 0.18) : 0;
  c.save(); camera(c, 1.02 + lt * 0.03, 540, 960);
  c.drawImage(A.img.board, 0, 0, 1600, 1000, -520, 380, 2100, 1312);
  // Schwamm + Arm von links (Zeitlupe), nach dem Klick: Wischen
  const before = seg(lt, 0, 0.62), after = seg(lt, 0.66, 1.25);
  const sxp = lerp(-260, 120, easeOut(before)) + after * 900;
  if (after > 0) { c.fillStyle = 'rgba(40,82,66,.92)'; c.fillRect(-520, 760, 140 + sxp + 520, 240); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(-520, 760, 140 + sxp + 520, 20); }
  c.fillStyle = '#8a4f7d'; roundRect(c, -900, 810, sxp + 900, 120, 60); c.fill();
  c.fillStyle = '#f1c9a9'; c.beginPath(); c.arc(sxp + 40, 870, 70, 0, TAU); c.fill();
  c.fillStyle = '#f2d14b'; roundRect(c, sxp + 50, 790, 190, 150, 24); c.fill(); c.fillStyle = '#3c8d5a'; roundRect(c, sxp + 50, 900, 190, 40, 14); c.fill();
  c.restore();
  // Handy im Vordergrund mit Kamera-Sucher
  phone(c, 600, 1560, 520, -0.05, (cc, w, h) => {
    cc.fillStyle = '#000'; cc.fillRect(0, 0, w, h);
    cc.drawImage(A.img.board, 0, 0, 1600, 1000, -w * 0.15, h * 0.28, w * 1.3, w * 0.81);
    cc.strokeStyle = '#ffd54f'; cc.lineWidth = 6; cc.strokeRect(w * 0.3, h * 0.33, w * 0.4, w * 0.3);
    cc.fillStyle = '#fff'; cc.beginPath(); cc.arc(w / 2, h * 0.86, 52, 0, TAU); cc.fill(); cc.strokeStyle = '#ccc'; cc.lineWidth = 6; cc.beginPath(); cc.arc(w / 2, h * 0.86, 62, 0, TAU); cc.stroke();
  });
  hand(c, 820, 1820, 1.8, -0.3, CH.jonas.skin, CH.jonas.cloth, Math.PI * 0.7);
  if (lt < 0.62) { c.fillStyle = 'rgba(255,255,255,.9)'; c.font = '900 64px Inter'; c.textAlign = 'left'; c.fillText('0,5×', 40, 120); }
  if (flash) { c.fillStyle = `rgba(255,255,255,${flash})`; c.fillRect(0, 0, W, H); }
  if (lt > 0.62) { const p = back(seg(lt, 0.62, 0.85)); c.save(); c.translate(540, 420); c.scale(p, p); c.rotate(-0.1); textPop(c, 'KLICK!', 0, 0, 150, '#ffd54f'); c.restore(); }
  vignette(c, 0.35);
});

// S13 – Handy: echte App (Foto → Handschrift)
S('S13', 2.3, [['L11', 0.15]], [['tap', 0.75], ['whoosh', 1.25]], (c, lt, T) => {
  drawBg(c, 'hall', { x: -lt * 30, y: 0 });
  tint(c, '#0e1430', 0.35);
  const sc = lt < 1.2 ? 's2' : 's4';
  phone(c, 540, 995, 640, 0.02, browserScreen(A.img[sc], {
    after: (cc, w, h, bar, s) => {
      if (sc === 's2') tap(cc, w * 0.78, bar + 810 * 3 * s, seg(lt, 0.75, 1.15));
    },
  }));
  hand(c, 830, 1530, 1.85, -0.35, CH.typ.skin, CH.typ.cloth, Math.PI * 0.75);
  // Untertitel-Schritt
  const label = lt < 1.2 ? '① Tafel erkannt' : '② Text erkannt';
  pill(c, label, 540, 190, 48);
  vignette(c, 0.4);
});

// S14 – „Meine Schrift kann nicht mal ich lesen.“
S('S14', 1.7, [['L12', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'window', { x: 20, y: 0 });
  const o = talk('L12', T);
  person(c, 'jonas', { x: 560, y: 1000, s: 2.9, tilt: 0.06, look: [-0.3, 0.1], blink: blinkAt(T, 8), browA: 0.7, browY: 0.2, lidLow: 0.1, mouth: { o: o * 0.55, s: -0.3 }, blush: 0.2 }, T);
  // hält die Krakel-Seite hoch
  c.save(); c.translate(260, 1580); c.rotate(-0.12);
  notebookPage(c, 0, 0, 420, 520, 0);
  writeText(c, 'Photosynthese', -170, -150, 46, { mess: 0.9, seed: 3 });
  writeText(c, 'Pflanzen stellen', -170, -70, 36, { mess: 1.0, seed: 5 });
  writeText(c, 'Ort Chloropl', -170, 0, 36, { mess: 1.05, seed: 8 });
  c.restore();
  hand(c, 380, 1760, 1.5, -0.2, CH.jonas.skin, CH.jonas.cloth, Math.PI * 0.6);
  vignette(c, 0.35);
});

// S15 – „Jeden Buchstaben dreimal. Einmal im Leben ordentlich.“
S('S15', 2.85, [['L13', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'hall', { x: 10, y: -30 });
  tint(c, '#1a1d2e', 0.3);
  const o = talk('L13', T);
  person(c, 'typ', { x: 540, y: 1000, s: 2.9, tilt: -0.03 + Math.sin(lt) * 0.02, mouth: { o: o * 0.45, s: 0.25, skew: -4 }, browA: -0.4 }, T);
  // drei Finger
  const f = lt < 1.0 ? 1 : lt < 1.5 ? 3 : 1;
  c.save(); c.translate(860, 1420); c.rotate(0.1);
  c.fillStyle = CH.typ.cloth; roundRect(c, -80, 80, 160, 500, 60); c.fill();
  c.fillStyle = CH.typ.skin; roundRect(c, -70, -40, 140, 130, 50); c.fill();
  for (let i = 0; i < f; i++) { roundRect(c, -52 + i * 38, -170, 32, 150, 16); c.fill(); }
  c.restore();
  vignette(c, 0.45);
});

// S16 – Montage: echte „Meine Schrift“-Seite, Buchstaben werden gezeichnet
const MONT = 'aabcdefghklmnoprstuwzäöüß';
S('S16', 1.5, [], [['montage', 0]], (c, lt, T) => {
  c.fillStyle = '#efe7da'; c.fillRect(0, 0, W, H);
  // Speedlines
  c.strokeStyle = 'rgba(43,74,203,.12)'; c.lineWidth = 14;
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU + lt * 0.5; c.beginPath(); c.moveTo(540 + Math.cos(a) * 300, 960 + Math.sin(a) * 300); c.lineTo(540 + Math.cos(a) * 1400, 960 + Math.sin(a) * 1400); c.stroke(); }
  const idx = Math.min(MONT.length - 1, Math.floor((lt / 1.5) * MONT.length * 1.0));
  const ch = MONT[idx];
  const local = ((lt / 1.5) * MONT.length) % 1;
  phone(c, 540, 860, 760, -0.03, (cc, w, h) => {
    const img = A.img.s0, s = w / img.width;
    cc.drawImage(img, 0, -40 * s * 3, w, img.height * s);
    const u = s * 3; // CSS-Pixel des Screenshots → Bildschirm
    const oy = -40 * u;
    // aktuelles Zeichen (Kachel + Hilfsbuchstabe) – so wechselt die App von Zeichen zu Zeichen
    cc.fillStyle = '#1e2433'; roundRect(cc, 12 * u, 213 * u + oy, 64 * u, 64 * u, 10 * u); cc.fill();
    cc.fillStyle = '#fff'; cc.font = `500 ${40 * u}px Inter`; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.fillText(ch, 44 * u, 247 * u + oy);
    cc.fillStyle = '#fbfbfa'; cc.fillRect(72 * u, 375 * u + oy, 220 * u, 150 * u);
    cc.fillStyle = 'rgba(232,242,236,1)'; cc.fillRect(72 * u, 446 * u + oy, 220 * u, 80 * u);
    // gezeichneter Buchstabe (dreimal hintereinander, Strich für Strich)
    const v = A.font.glyphs[ch]; if (!v) return;
    const rep = Math.floor(local * 3), pk = (local * 3) % 1;
    const st = v[rep % 3].s; const [x0] = glyphBox(st);
    cc.save(); cc.translate(90 * u - x0 * 162 * u, 527 * u + oy); cc.scale(162 * u, 162 * u);
    cc.strokeStyle = '#1d2a6b'; cc.lineWidth = 0.05; cc.lineCap = 'round'; cc.lineJoin = 'round';
    let n = 0; for (const s2 of st) n += s2.length / 3; let budget = clamp(pk * 1.4) * n;
    let lastX = 0, lastY = 0;
    for (const s2 of st) { if (budget <= 0) break; cc.beginPath(); for (let j = 0; j < s2.length / 3 && j < budget; j++) { const px = s2[j * 3], py = s2[j * 3 + 1]; if (j) cc.lineTo(px, py); else cc.moveTo(px, py); lastX = px; lastY = py; } cc.stroke(); budget -= s2.length / 3; }
    cc.restore();
    // Stift
    cc.save(); cc.translate(90 * u + (lastX - x0) * 162 * u, 527 * u + oy + lastY * 162 * u); cc.rotate(0.5);
    cc.fillStyle = '#f2f2f2'; roundRect(cc, -12, -260, 24, 260, 10); cc.fill(); cc.fillStyle = '#bbb'; cc.beginPath(); cc.moveTo(-12, -10); cc.lineTo(12, -10); cc.lineTo(0, 10); cc.fill(); cc.restore();
    // Zähler
    cc.fillStyle = BRAND; roundRect(cc, w - 230, 300 * u + oy, 200, 80, 40); cc.fill();
    cc.fillStyle = '#fff'; cc.font = '800 44px Inter'; cc.fillText(`${rep + 1}/3`, w - 130, 340 * u + oy);
  });
  // Jonas-Kopf im Kreis: konzentriert, Zunge raus, Schweiß
  c.save(); c.beginPath(); c.arc(220, 1640, 190, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.clip();
  c.fillStyle = '#ffe9a8'; c.fillRect(0, 1400, 500, 500);
  person(c, 'jonas', { x: 220, y: 1690, s: 1.45, tilt: Math.sin(lt * 20) * 0.05, look: [0.6, 0.7], browA: -0.6, browY: -0.3, mouth: { o: 0.2, s: 0.1, w: 0.7 }, sweat: 1, sweat2: 1, blush: 0.6 }, T);
  c.fillStyle = '#e0626d'; c.beginPath(); c.ellipse(240, 1810, 16, 22, 0.4, 0, TAU); c.fill();
  c.restore();
  c.strokeStyle = BRAND; c.lineWidth = 12; c.beginPath(); c.arc(220, 1640, 190, 0, TAU); c.stroke();
  pill(c, 'Jedes Zeichen 3× zeichnen – einmal', 640, 1840, 40);
});

// S17 – Glow-up: „In Handschrift umwandeln“ → Lernzettel in seiner Schrift
S('S17', 1.85, [], [['tap', 0.22], ['choir', 0.38]], (c, lt, T) => {
  const reveal = seg(lt, 0.4, 1.6);
  // Strahlen
  c.fillStyle = '#1b2257'; c.fillRect(0, 0, W, H);
  const rg = c.createRadialGradient(540, 900, 50, 540, 900, 1100); rg.addColorStop(0, '#ffe7a3'); rg.addColorStop(0.5, '#f5b94a'); rg.addColorStop(1, '#2b2a6b');
  c.globalAlpha = reveal > 0 ? 1 : 0.0; c.fillStyle = rg; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
  if (reveal > 0) {
    c.save(); c.translate(540, 900); c.rotate(lt * 0.4); c.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(1400, -120); c.lineTo(1400, 120); c.fill(); }
    c.restore();
  }
  if (lt < 0.4) {
    phone(c, 540, 930, 700, 0, browserScreen(A.img.s4, { after: (cc, w, h, bar, s) => tap(cc, w * 0.62, bar + 812 * 3 * s, seg(lt, 0.22, 0.4)) }));
  } else {
    // echte Seite aus der App (oberer Teil), Zeile für Zeile aufgedeckt
    const img = A.img.page, cropH = img.height * 0.29;
    const pw = 1040, ph = pw * cropH / img.width;
    const sc = lerp(0.6, 1, back(seg(lt, 0.4, 0.75))) * lerp(1, 1.06, seg(lt, 0.75, 1.85));
    c.save(); c.translate(540, 900); c.scale(sc, sc); c.rotate(-0.015);
    c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 60; c.shadowOffsetY = 30;
    c.fillStyle = '#fff'; c.fillRect(-pw / 2, -ph / 2, pw, ph); c.shadowColor = 'transparent';
    // Papier (Linien) ganz, Schrift von oben nach unten aufdecken
    c.save(); c.beginPath(); c.rect(-pw / 2, -ph / 2, pw, ph * reveal); c.clip();
    c.drawImage(img, 0, 0, img.width, cropH, -pw / 2, -ph / 2, pw, ph);
    c.restore();
    c.strokeStyle = '#d6e1ef'; c.lineWidth = 2;
    for (let ly = -ph / 2 + ph * reveal + 8; ly < ph / 2; ly += 31) { c.beginPath(); c.moveTo(-pw / 2, ly); c.lineTo(pw / 2, ly); c.stroke(); }
    // Schreib-Glitzern an der Aufdeckkante
    if (reveal < 1) for (let i = 0; i < 6; i++) { c.save(); c.globalAlpha = 0.9; star(c, -pw / 2 + hash(i + Math.floor(lt * 12)) * pw, -ph / 2 + ph * reveal, 22); c.restore(); }
    c.restore();
    for (let i = 0; i < 18; i++) { const a = hash(i) * TAU, r = 300 + ((lt * 300 + i * 80) % 700); c.globalAlpha = clamp(1 - r / 1000); star(c, 540 + Math.cos(a) * r, 900 + Math.sin(a) * r, 10 + hash(i + 4) * 16); }
    c.globalAlpha = 1;
    pill(c, '③ in DEINER Handschrift', 540, 1480, 50);
  }
  vignette(c, 0.3);
});

// S18 – „Das ist … meine Schrift?“
S('S18', 1.15, [['L14', 0.06]], [], (c, lt, T) => {
  const rg = c.createRadialGradient(540, 700, 50, 540, 800, 1200); rg.addColorStop(0, '#fff0bf'); rg.addColorStop(1, '#e5a23b'); c.fillStyle = rg; c.fillRect(0, 0, W, H);
  c.save(); c.translate(540, 760); c.rotate(lt * 0.3); c.fillStyle = 'rgba(255,255,255,.22)';
  for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(0, 0); c.lineTo(1400, -110); c.lineTo(1400, 110); c.fill(); } c.restore();
  const o = talk('L14', T);
  person(c, 'jonas', { x: 540, y: 1000, s: 3.2, tilt: -0.03, look: [0, -0.3], open: 1.2, sparkle: 1, browY: 1.2, mouth: { o: o * 0.7 + 0.1, s: 0.6 }, blush: 0.6, wind: 1 }, T);
  vignette(c, 0.25);
});

// S19 – „Nur lesbar.“
S('S19', 1.0, [['L15', 0.05]], [['ting', 0.5]], (c, lt, T) => {
  drawBg(c, 'hall', { x: -20, y: 0 });
  tint(c, '#1a1d2e', 0.3);
  const o = talk('L15', T);
  person(c, 'typ', { x: 540, y: 1000, s: 3.0, tilt: 0.05, mouth: { o: o * 0.4, s: 0.5, skew: -8 }, browA: -0.2, glint: seg(lt, 0.45, 0.8) }, T);
  vignette(c, 0.45);
});

// S20 – „Wer ist Joghurt?“
S('S20', 1.15, [['L16', 0.06]], [['ting', 0.12]], (c, lt, T) => {
  drawBg(c, 'window', { x: 0, y: 0 });
  const sun = c.createLinearGradient(0, 0, W, H); sun.addColorStop(0, 'rgba(255,214,120,.45)'); sun.addColorStop(1, 'rgba(255,214,120,0)'); c.fillStyle = sun; c.fillRect(0, 0, W, H);
  const o = talk('L16', T);
  const z = lerp(1.0, 1.08, lt / 1.15);
  c.save(); camera(c, z, 540, 900);
  person(c, 'jonas', { x: 540, y: 1000, s: 3.3, tilt: 0.08, look: [0.5, 0], lid: 0.42, browL: -0.3, browR: 0.7, mouth: { o: o * 0.5, s: 0.7, skew: -10 }, blush: 0.1, glint: seg(lt, 0.1, 0.4), wind: 0.3 }, T);
  c.restore();
  vignette(c, 0.3);
});

// S21 – Nach der Pause: Lea an der gewischten Tafel
S('S21', 2.25, [['L17', 0.12]], [['sticker', 0]], (c, lt, T) => {
  // gewischte Tafel
  c.fillStyle = '#e8dcc8'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#7a5a3a'; c.fillRect(-40, 280, 1160, 980);
  const bg = c.createLinearGradient(0, 300, W, 1240); bg.addColorStop(0, '#2f5747'); bg.addColorStop(1, '#264839'); c.fillStyle = bg; c.fillRect(-10, 310, 1100, 920);
  c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 120; c.lineCap = 'round';
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-50, 420 + i * 230); c.bezierCurveTo(300, 380 + i * 230, 700, 470 + i * 230, 1150, 400 + i * 230); c.stroke(); }
  const o = talk('L17', T);
  const [sx, sy] = shake(lt, 4);
  person(c, 'lea', { x: 540 + sx, y: 1180 + sy, s: 2.6, tilt: 0.05, look: [-0.2, -0.2], open: 1.2, browA: 1, browY: 1, mouth: { o: o * 0.8 + 0.05, s: -0.4 }, blush: 0.2, sweat: 1, sway: Math.sin(lt * 8) * 0.1 }, T);
  for (const side of [-1, 1]) hand(c, 540 + side * 330, 1560 - Math.abs(Math.sin(lt * 6)) * 40, 1.6, side * 0.4, CH.lea.skin, CH.lea.cloth, Math.PI / 2 - side * 0.5);
  sticker(c, 'Nach der Pause …', 540, 180, back(seg(lt, 0, 0.3)));
  vignette(c, 0.35);
});

// S22 – „Brauchst du Hilfe?“
S('S22', 0.95, [['L18', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'window', { x: -10, y: 0 });
  const sun = c.createLinearGradient(0, 0, W, H); sun.addColorStop(0, 'rgba(255,214,120,.35)'); sun.addColorStop(1, 'rgba(255,214,120,0)'); c.fillStyle = sun; c.fillRect(0, 0, W, H);
  const o = talk('L18', T);
  person(c, 'jonas', { x: 560, y: 1000, s: 3.0, tilt: -0.06, look: [-0.6, 0], lid: 0.3, browR: 0.6, mouth: { o: o * 0.55, s: 0.6, skew: -6 }, blush: 0 }, T);
  phone(c, 830, 1640, 300, -0.2, browserScreen(A.img.s5, {}));
  hand(c, 860, 1820, 1.5, -0.3, CH.jonas.skin, CH.jonas.cloth, Math.PI * 0.7);
  vignette(c, 0.3);
});

// S23 – Teilen-Hinweis auf Leas Handy, dann Lea: „Jonas … schöner Name.“
S('S23', 1.85, [['L19', 0.25]], [['notif', 0.02]], (c, lt, T) => {
  if (lt < 0.75) {
    c.fillStyle = '#e9e2d6'; c.fillRect(0, 0, W, H);
    phone(c, 540, 960, 760, 0.02, (cc, w, h) => {
      const g = cc.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffb86b'); g.addColorStop(1, '#ff6fa6'); cc.fillStyle = g; cc.fillRect(0, 0, w, h);
      const p = back(seg(lt, 0.02, 0.3));
      cc.save(); cc.translate(w / 2, h * 0.42); cc.scale(p, p);
      cc.fillStyle = 'rgba(255,255,255,.96)'; roundRect(cc, -w * 0.44, -h * 0.2, w * 0.88, h * 0.42, 40); cc.fill();
      cc.fillStyle = '#111'; cc.textAlign = 'center'; cc.textBaseline = 'middle';
      cc.font = '700 38px Inter'; cc.fillText('Jonas möchte etwas teilen', 0, -h * 0.15);
      // PDF-Vorschau = echte Seite
      cc.save(); cc.translate(-w * 0.13, -h * 0.11); const img = A.img.page; const tw = w * 0.26, th = tw * 1.41;
      cc.shadowColor = 'rgba(0,0,0,.25)'; cc.shadowBlur = 16; cc.drawImage(img, 0, 0, tw, th); cc.restore();
      cc.font = '600 30px Inter'; cc.fillStyle = '#333'; cc.fillText('Lernzettel_Photosynthese.pdf', 0, h * 0.1);
      cc.fillStyle = '#e5e5ea'; roundRect(cc, -w * 0.4, h * 0.13, w * 0.38, 70, 35); cc.fill();
      cc.fillStyle = BRAND; roundRect(cc, w * 0.02, h * 0.13, w * 0.38, 70, 35); cc.fill();
      cc.font = '700 30px Inter'; cc.fillStyle = '#333'; cc.fillText('Ablehnen', -w * 0.21, h * 0.13 + 35); cc.fillStyle = '#fff'; cc.fillText('Annehmen', w * 0.21, h * 0.13 + 35);
      cc.restore();
      tap(cc, w * 0.71, h * 0.42 + h * 0.13 + 35, seg(lt, 0.45, 0.75));
    });
    hand(c, 300, 1720, 1.8, 0.3, CH.lea.skin, CH.lea.cloth, Math.PI * 0.4);
  } else {
    drawBg(c, 'board', { x: 0, y: 0 });
    const o = talk('L19', T);
    person(c, 'lea', { x: 540, y: 1000, s: 3.1, tilt: 0.08, look: [0.5, 0.1], lid: 0.25, browY: 0.5, mouth: { o: o * 0.6, s: 0.9 }, blush: 0.9 }, T);
    for (let i = 0; i < 5; i++) { const ph = (lt * 0.8 + i / 5) % 1; c.globalAlpha = 1 - ph; heart(c, 220 + i * 160, 700 - ph * 300, 30 + hash(i) * 20); }
    c.globalAlpha = 1;
  }
  vignette(c, 0.3);
});

// S24 – „Danke … Lisa.“
S('S24', 1.55, [['L20', 0.06]], [], (c, lt, T) => {
  drawBg(c, 'window', { x: 10, y: 0 });
  const o = talk('L20', T);
  person(c, 'jonas', { x: 540, y: 1000, s: 3.1, tilt: -0.05, look: [-0.5, 0.2], blink: blinkAt(T, 9), lid: 0.2, browY: 0.3, mouth: { o: o * 0.5, s: 0.7 }, blush: 1, sweat: 0.6 }, T);
  vignette(c, 0.3);
});

// S25 – „Ich heiß Lea.“
S('S25', 0.95, [['L21', 0.08]], [], (c, lt, T) => {
  drawBg(c, 'board', { x: 0, y: 0 });
  const o = talk('L21', T);
  person(c, 'lea', { x: 540, y: 1000, s: 3.2, look: [0.3, 0], lid: 0.55, browA: -0.3, mouth: { o: o * 0.45, s: -0.1 }, blush: 0 }, T);
  vignette(c, 0.35);
});

// S26 – Jonas friert wieder ein (Rückgriff auf S05)
S('S26', 0.6, [], [['scratch', 0]], (c, lt, T) => {
  drawBg(c, 'window', { x: 0, y: 0 });
  const [sx, sy] = shake(lt, 12);
  c.save(); camera(c, 1.22, 540, 860, 0, sx, sy);
  person(c, 'jonas', { x: 540, y: 980, s: 3.6, look: [-0.6, 0], open: 1.25, iris: 0.75, browY: 1.2, browA: 0.4, mouth: { o: 0.2, shape: 'O' }, pale: 1, sweat: 1, sweat2: 1 }, T);
  c.restore();
  tint(c, '#9fb6ff', 0.14);
  vignette(c, 0.45);
});

// S27 – „Komm, Joghurt. Wir lernen zusammen.“ – sie hakt sich ein, beide gehen
S('S27', 1.45, [['L22', 0.06]], [], (c, lt, T) => {
  drawBg(c, 'board', { x: lt * 40, y: 0 });
  const o = talk('L22', T);
  const go = seg(lt, 0.9, 1.45);
  const x0 = lerp(0, 220, easeIn(go));
  person(c, 'jonas', { x: 330 + x0, y: 1080, s: 2.0, tilt: 0.04, look: [1, 0], blink: blinkAt(T, 3), mouth: { o: 0, s: 0.9 }, blush: 1, body: 'bust' }, T);
  person(c, 'lea', { x: 760 + x0, y: 1060, s: 2.05, tilt: -0.08, look: [-0.8, 0], lid: 0.3, mouth: { o: o * 0.7 + 0.05, s: 1 }, blush: 0.5, flip: true }, T);
  hand(c, 560 + x0, 1500, 1.4, 1.2, CH.lea.skin, CH.lea.cloth, -0.3);
  vignette(c, 0.3);
});

// S28 – Produktbild: Handy mit dem Lernzettel liegt auf dem Tisch, die Klasse staunt
S('S28', 1.35, [], [['whoosh', 0]], (c, lt, T) => {
  c.drawImage(BG.board, -160 + lt * 20, -300);
  // staunende Mitschüler (unscharf)
  c.save(); c.filter = 'blur(7px)';
  for (let i = 0; i < 4; i++) person(c, KIDS[i], { x: 150 + i * 260, y: 760 + (i % 2) * 40, s: 0.9, look: [0.3, 0.5], open: 1.3, mouth: { o: 0.6, shape: 'O' }, browY: 1.2 }, T);
  c.restore();
  c.save(); c.translate(0, 1150);
  c.drawImage(BG.desk, 0, 0, 1400, 1400, -60, 0, 1200, 900);
  c.restore();
  const sc = lerp(1.08, 1, easeOut(lt / 1.35));
  c.save(); camera(c, sc, 540, 1250);
  phone(c, 540, 1300, 620, -0.08, browserScreen(A.img.s5, {}));
  c.restore();
  vignette(c, 0.4);
});

// S29 – So geht's (echte Screens): Schrift zeichnen → Tafel fotografieren → Lernzettel
const DEMO = [
  ['s0', '1  Schrift einmal zeichnen'],
  ['s2', '2  Tafel fotografieren'],
  ['s5', '3  Lernzettel in deiner Schrift'],
];
S('S29', 2.7, [], [['swipe', 0], ['swipe', 0.9], ['swipe', 1.8]], (c, lt, T) => {
  c.fillStyle = '#f4efe6'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#d9e3f0'; c.lineWidth = 3; for (let y = 140; y < H; y += 70) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  const i = Math.min(2, Math.floor(lt / 0.9)), k = (lt - i * 0.9) / 0.9;
  const [img, label] = DEMO[i];
  const slide = 1 - easeOut(seg(k, 0, 0.25));
  phone(c, 540 + slide * 900, 900, 680, 0, browserScreen(A.img[img], {}));
  c.fillStyle = '#111'; c.font = '900 66px Inter'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(label, 540 + slide * 900, 1700);
  c.fillStyle = BRAND; for (let j = 0; j < 3; j++) { c.globalAlpha = j === i ? 1 : 0.25; c.beginPath(); c.arc(480 + j * 60, 1810, 14, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
});

// S30 – Abschluss: URL wird in „Jonas' Handschrift“ geschrieben
S('S30', 2.2, [['L23', 0.15]], [['pop', 0.05]], (c, lt, T) => {
  c.fillStyle = '#fffef9'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#d4e0ef'; c.lineWidth = 3; for (let y = 160; y < H; y += 80) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.strokeStyle = '#f2b0b0'; c.beginPath(); c.moveTo(110, 0); c.lineTo(110, H); c.stroke();
  const p = back(seg(lt, 0, 0.3));
  c.save(); c.translate(540, 620); c.scale(p, p); c.drawImage(A.img.icon, -110, -110, 220, 220); c.restore();
  const text = 'deinehandschrift.com';
  const size = 92, wdt = writeTextMeasure(text) * size;
  writeText(c, text, 540 - wdt / 2, 960, size, { progress: easeOut(seg(lt, 0.1, 1.2)), width: 0.08, color: BRAND });
  c.globalAlpha = seg(lt, 1.0, 1.4);
  c.fillStyle = '#222'; c.font = '700 50px Inter'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('Tafelfoto → Lernzettel', 540, 1120);
  c.fillText('in deiner eigenen Handschrift', 540, 1190);
  c.globalAlpha = 1;
});

// ------------------------------------------------------------------ Texte, Sticker, Untertitel
function textPop(c, txt, x, y, size, color = '#fff') {
  c.font = `900 ${size}px Inter`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = size * 0.16; c.strokeStyle = '#111'; c.strokeText(txt, x, y); c.fillStyle = color; c.fillText(txt, x, y);
}
function pill(c, txt, x, y, size) {
  c.font = `800 ${size}px Inter`; const w = c.measureText(txt).width + size * 1.2;
  c.fillStyle = 'rgba(17,17,24,.82)'; roundRect(c, x - w / 2, y - size * 0.85, w, size * 1.7, size * 0.85); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, y + 2);
}
function sticker(c, txt, x, y, p) {
  if (p <= 0) return;
  c.save(); c.translate(x, y); c.scale(p, p); c.rotate(-0.04);
  c.font = '700 64px Fredoka'; const w = c.measureText(txt).width + 80;
  c.fillStyle = '#ffe14d'; roundRect(c, -w / 2, -60, w, 120, 30); c.fill(); c.strokeStyle = '#111'; c.lineWidth = 8; c.stroke();
  c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 0, 4); c.restore();
}
function heart(c, x, y, r) {
  c.save(); c.translate(x, y); c.fillStyle = '#ff4d79'; c.beginPath(); c.moveTo(0, r * 0.9);
  c.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.6, -r * 1.3, 0, -r * 0.4); c.bezierCurveTo(r * 0.6, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9); c.fill(); c.restore();
}
// Wort-für-Wort-Untertitel (Zeitstempel aus der Spracherkennung)
const CAPY = { S13: 1800 };
function captions(c, t) {
  // nur die zuletzt begonnene Zeile zeigen – sonst überlappen kurz aufeinanderfolgende Zeilen
  let l = null;
  for (const x of Object.values(LINES)) {
    if (x.id === 'L23') continue;
    if (t < x.start - 0.02 || t > x.start + x.dur + 0.15) continue;
    if (!l || x.start > l.start) l = x;
  }
  if (l) {
    const words = l.words.length ? l.words : [{ w: l.text, a: 0, b: l.dur }];
    let cur = null;
    for (const w of words) if (t - l.start >= w.a - 0.04) cur = w;
    if (!cur) cur = words[0];
    const age = t - l.start - cur.a;
    const pop = 0.85 + 0.15 * back(clamp(age / 0.12));
    const txt = cur.w.toUpperCase().replace(/[.,!?]/g, '') + (/[?]$/.test(l.text) && cur === words[words.length - 1] ? '?' : '');
    c.save(); c.translate(540, CAPY[LINES[l.id].shot] || 1545); c.scale(pop, pop);
    const col = { jonas: '#ffffff', lea: '#ffe14d', typ: '#7de3ff', lehrerin: '#ffb3e6' }[l.who] || '#fff';
    textPop(c, txt, 0, 0, 92, col);
    c.restore();
  }
}

// ------------------------------------------------------------------ Bild für Zeit t
export function renderFrame(c, t) {
  c.save();
  c.clearRect(0, 0, W, H);
  let shot = SHOTS[SHOTS.length - 1];
  for (const s of SHOTS) if (t >= s.start && t < s.start + s.d) { shot = s; break; }
  const lt = t - shot.start;
  c.save(); shot.draw(c, lt, t); c.restore();
  captions(c, t);
  // Filmkorn (statisch – wanderndes Korn bläht die Datei auf)
  c.globalAlpha = 1; c.fillStyle = c.createPattern(BG.grain, 'repeat'); c.fillRect(0, 0, W, H);
  c.restore();
  return shot.id;
}
export const total = () => TOTAL;
