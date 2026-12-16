// Zeichen-Bausteine für „Schreib den Test nicht – Teil 1“: flache Vektorfiguren mit dunkler Kontur (wie Zack),
// Hände aus der Ich-Perspektive, Prüfungsblatt, Regel-Zettel. Alles wird pro Bild aus der Zeit t gezeichnet.
// Die Figuren sind eigene, allgemeine Typen (keine echten Personen, keine fremden Figuren).

export const W = 1080, H = 1920;
export const INK = '#1d2433';
export const COL = {
  blue: '#2b4acb', blueD: '#2139a8', blueL: '#6f8af0', pink: '#f4a3a8', wood: '#f1d3a8', yellow: '#f5c542',
  sky: '#dfe6fb', paper: '#f4f2ec', red: '#d0393b', green: '#2f8f5b',
};
export const FONT = { sub: '"Anton"', print: '"Oswald"', hand: '"Caveat"' };
const LW = 6;
const TAU = Math.PI * 2;

let c;
export function bind(ctx) { c = ctx; }
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const ease = (u) => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
export const easeOut = (u) => 1 - Math.pow(1 - clamp(u), 3);
export const easeIn = (u) => Math.pow(clamp(u), 3);
export const easeBack = (u) => { u = clamp(u); const k = 1.9; return 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2); };
export const ramp = (t, a, b) => clamp((t - a) / (b - a));
export function wob(t, seed = 0, f = 1) { // weiche Zufallsbewegung −1..1
  return (Math.sin(t * 1.3 * f + seed * 7.1) * 0.5 + Math.sin(t * 2.17 * f + seed * 3.3) * 0.3 + Math.sin(t * 3.71 * f + seed * 1.7) * 0.2);
}
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- Grundformen
export function poly(pts, close = true) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); if (close) c.closePath(); }
export function fs(fill, lw = LW, stroke = INK) {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
export function rr(x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
export function ell(x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU); }
export function seg(x1, y1, x2, y2, lw = LW, col = INK) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineWidth = lw; c.strokeStyle = col; c.lineCap = 'round'; c.stroke(); }
export function curve(pts, lw = LW, col = INK) { // weiche Linie durch Punkte
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
  const p = pts[pts.length - 1]; c.lineTo(p[0], p[1]);
  c.lineWidth = lw; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
export function txt(s, x, y, { size = 60, font = FONT.sub, weight = '400', fill = '#fff', stroke = null, lw = 10, align = 'center', base = 'middle', rot = 0, spacing = 0, alpha = 1 } = {}) {
  c.save(); c.globalAlpha *= alpha; c.translate(x, y); if (rot) c.rotate(rot);
  c.font = `${weight} ${size}px ${font}`; c.textAlign = align; c.textBaseline = base;
  if (spacing) c.letterSpacing = spacing + 'px';
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.strokeText(s, 0, 0); }
  if (fill) { c.fillStyle = fill; c.fillText(s, 0, 0); }
  c.restore();
}
export function measure(s, size, font = FONT.sub, weight = '400') { c.font = `${weight} ${size}px ${font}`; return c.measureText(s).width; }
export function wrap(s, size, maxW, font, weight = '400') {
  const words = s.split(' '); const out = []; let cur = '';
  for (const w of words) { const n = cur ? cur + ' ' + w : w; if (measure(n, size, font, weight) > maxW && cur) { out.push(cur); cur = w; } else cur = n; }
  if (cur) out.push(cur); return out;
}
function glow(x, y, r, col, a) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)'); c.save(); c.globalAlpha *= a; c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.restore(); }
export function vignette(a = 0.35, col = '0,0,0') {
  const g = c.createRadialGradient(W / 2, H * 0.46, H * 0.28, W / 2, H * 0.5, H * 0.75);
  g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- Figuren
// Figur von vorn, Füße bei (0,0), Kopfmitte bei (0,−760), Höhe ≈ 900 (s = 1).
export const CAST = {
  BRANDT: { skin: '#f0c6a2', hair: '#9c8f86', hairStyle: 'bun', top: '#2f6f73', topD: '#245659', shirt: '#f3eee5', legs: '#3a3f4f', glasses: 'rect', lips: true },
  EMIL: { skin: '#e2ab84', hair: '#3a2a22', hairStyle: 'curly', top: '#e07b2e', topD: '#bf6322', hood: true, legs: '#46506a', cheeks: true },
  NOAH: { skin: '#f3cfb0', hair: '#c8642c', hairStyle: 'short', top: '#a9b2bc', topD: '#8d96a1', hood: true, legs: '#384058', cheeks: true },
  VOSS: { skin: '#e3b997', hair: '#22252c', hairStyle: 'slick', top: '#30333b', topD: '#22242a', shirt: '#121317', legs: '#22242a', shades: true, badge: 'AUFSICHT', suit: true },
  HAHN: { skin: '#efc4a2', hair: '#ece9e2', hairStyle: 'bald', top: '#2c3d63', topD: '#212f4d', shirt: '#d3e2f2', tie: '#7a1f2b', legs: '#30364a', glasses: 'round', mustache: true, vest: true },
};
export const LEO = { skin: '#f2c29c', skinD: '#dea681', sleeve: '#8e2f3a', sleeveD: '#6f2230' };

const ARMS = { // Ellbogen und Hand für die rechte Bildseite; die linke wird gespiegelt
  down: [[150, -470], [148, -340]],
  hip: [[185, -470], [110, -380]],
  point: [[215, -600], [300, -690]],
  out: [[175, -500], [120, -420]],
  raise: [[185, -760], [165, -950]],
  grab: [[205, -560], [262, -520]],
  desk: [[160, -470], [80, -400]],
  cross: [[150, -480], [-70, -470]],
  read: [[150, -520], [40, -560]],
  type: [[170, -470], [60, -430]],
};
function arm(side, pose, col, colD, skin, hs = 1) {
  const sx = side; const sh = [125 * sx, -590];
  const [e, h] = ARMS[pose] || ARMS.down;
  const E = [e[0] * sx, e[1]], Hh = [h[0] * sx, h[1]];
  c.beginPath(); c.moveTo(sh[0], sh[1]); c.lineTo(E[0], E[1]); c.lineTo(Hh[0], Hh[1]);
  c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 66; c.strokeStyle = INK; c.stroke();
  c.lineWidth = 54; c.strokeStyle = col; c.stroke();
  if (pose === 'out' || pose === 'grab') { // offene Hand Richtung Kamera
    c.save(); c.translate(Hh[0], Hh[1]); c.scale(hs, hs);
    for (let i = 0; i < 4; i++) { rr(-34 + i * 18, -66 + Math.abs(i - 1.5) * 6, 17, 44, 8); fs(skin, 5); }
    ell(0, -10, 40, 38); fs(skin, 6); ell(-40, -8, 12, 24, -0.6); fs(skin, 5);
    c.restore();
  } else { ell(Hh[0], Hh[1], 31 * hs, 31 * hs); fs(skin, 6); }
}

export function person(sp, o = {}) {
  const { x = 0, y = 0, s = 1, mood = 'neutral', talk = 0, blink = false, look = [0, 0], armL = 'down', armR = 'down', lean = 0, back = false, walk = -1, squash = 1, alpha = 1, bodyOnly = false } = o;
  c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.scale(s, s * squash); if (lean) c.rotate(lean);
  // Beine
  const lift = walk >= 0 ? Math.sin(walk * TAU) : 0;
  rr(-95, -345, 82, 330 - Math.max(0, lift) * 30, 18); fs(sp.legs);
  rr(13, -345, 82, 330 - Math.max(0, -lift) * 30, 18); fs(sp.legs);
  ell(-56, -12 - Math.max(0, lift) * 30, 58, 24); fs('#2a2228', 6);
  ell(56, -12 - Math.max(0, -lift) * 30, 58, 24); fs('#2a2228', 6);
  // Arme hinter dem Körper (gesenkt)
  const armsBehind = back;
  if (armsBehind) { arm(-1, armL, sp.top, sp.topD, sp.skin); arm(1, armR, sp.top, sp.topD, sp.skin); }
  // Kapuze hinten
  if (sp.hood && !back) { ell(0, -625, 120, 46); fs(sp.topD); }
  // Rumpf
  c.beginPath(); c.moveTo(-105, -632); c.quadraticCurveTo(-145, -626, -142, -580); c.lineTo(-124, -330); c.lineTo(124, -330); c.lineTo(142, -580); c.quadraticCurveTo(145, -626, 105, -632); c.closePath();
  fs(sp.top);
  if (!back) {
    if (sp.suit) { poly([[-40, -632], [0, -470], [40, -632]]); fs(sp.shirt, 5); poly([[-40, -632], [-70, -560], [-28, -540], [0, -470]], false); fs(null, 5); poly([[40, -632], [70, -560], [28, -540], [0, -470]], false); fs(null, 5); }
    else if (sp.vest) { poly([[-62, -632], [0, -500], [62, -632]]); fs(sp.shirt, 5); poly([[-14, -612], [0, -600], [14, -612], [10, -520], [0, -500], [-10, -520]]); fs(sp.tie, 4); ell(-22, -470, 5, 5); fs(INK, 0); ell(-22, -420, 5, 5); fs(INK, 0); seg(-110, -560, -100, -350, 4, sp.topD); }
    else if (sp.hood) { curve([[-40, -630], [0, -600], [40, -630]], 6); seg(-22, -606, -26, -540, 4, '#fff'); seg(22, -606, 26, -540, 4, '#fff'); rr(-70, -450, 140, 80, 20); fs(sp.topD, 5); }
    else { poly([[-48, -632], [0, -560], [48, -632]]); fs(sp.shirt, 5); seg(-112, -590, -100, -360, 5, sp.topD); seg(112, -590, 100, -360, 5, sp.topD); }
    if (sp.badge) { seg(-30, -625, 30, -510, 3, '#c9302c'); seg(30, -625, 30, -510, 3, '#c9302c'); rr(-4, -515, 76, 52, 6); fs('#f4f2ec', 4); txt(sp.badge, 34, -490, { size: 13, font: FONT.print, weight: '700', fill: INK }); }
  }
  // Hals
  rr(-30, -680, 60, 60, 10); fs(sp.skin, 6);
  // Kopf
  head(sp, { mood, talk, blink, look, back });
  if (!armsBehind) { arm(-1, armL, sp.top, sp.topD, sp.skin); arm(1, armR, sp.top, sp.topD, sp.skin, armR === 'out' ? 1.7 : 1); }
  c.restore();
}

function hairBack(sp) {
  const h = sp.hair;
  if (sp.hairStyle === 'bun') { ell(0, -128, 42, 36); fs(h); c.beginPath(); c.moveTo(-104, 20); c.quadraticCurveTo(-120, -112, 0, -122); c.quadraticCurveTo(120, -112, 104, 20); c.closePath(); fs(h); }
  if (sp.hairStyle === 'curly') { for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.92 + i * 0.116); ell(Math.cos(a) * 98, Math.sin(a) * 108 - 6, 36, 34); fs(h, 6); } }
}
function hairFront(sp) {
  const h = sp.hair;
  switch (sp.hairStyle) {
    case 'bun': c.beginPath(); c.moveTo(-98, -12); c.quadraticCurveTo(-96, -108, 0, -114); c.quadraticCurveTo(96, -108, 98, -12); c.quadraticCurveTo(70, -76, 10, -66); c.quadraticCurveTo(-50, -84, -98, -12); c.closePath(); fs(h); seg(10, -100, 30, -72, 4, '#b9aea5'); break;
    case 'curly': for (let i = 0; i < 6; i++) { ell(-70 + i * 28, -86 + Math.abs(i - 2.5) * 6, 26, 24); fs(h, 5); } break;
    case 'short': c.beginPath(); c.moveTo(-100, -20); c.quadraticCurveTo(-104, -118, 0, -118); c.quadraticCurveTo(104, -118, 100, -20); c.lineTo(84, -58); c.lineTo(60, -74); c.lineTo(30, -62); c.lineTo(0, -80); c.lineTo(-30, -64); c.lineTo(-60, -76); c.lineTo(-84, -56); c.closePath(); fs(h); break;
    case 'slick': c.beginPath(); c.moveTo(-100, -18); c.quadraticCurveTo(-104, -120, 10, -120); c.quadraticCurveTo(104, -118, 100, -18); c.quadraticCurveTo(80, -84, -20, -84); c.quadraticCurveTo(-80, -80, -100, -18); c.closePath(); fs(h); curve([[-40, -110], [10, -96], [70, -100]], 4, '#4a4f5a'); break;
    case 'bald': ell(-92, -6, 22, 40); fs(h, 5); ell(92, -6, 22, 40); fs(h, 5); curve([[-30, -96], [0, -104], [26, -98]], 5, 'rgba(255,255,255,.6)'); break;
  }
}
function hairBackView(sp) { // Hinterkopf
  const h = sp.hair;
  if (sp.hairStyle === 'bald') { ell(0, -8, 98, 112); fs(sp.skin); ell(0, 40, 100, 60); fs(h, 0); return; }
  c.beginPath(); c.moveTo(-100, 40); c.quadraticCurveTo(-112, -118, 0, -120); c.quadraticCurveTo(112, -118, 100, 40); c.quadraticCurveTo(60, 96, 0, 92); c.quadraticCurveTo(-60, 96, -100, 40); c.closePath(); fs(h);
  if (sp.hairStyle === 'bun') { ell(0, -110, 40, 34); fs(h); }
  if (sp.hairStyle === 'long') { c.beginPath(); c.moveTo(-96, 20); c.lineTo(-104, 160); c.quadraticCurveTo(0, 190, 104, 160); c.lineTo(96, 20); c.closePath(); fs(h); }
  if (sp.hairStyle === 'pony') { ell(0, 70, 30, 70); fs(h); }
  if (sp.hairStyle === 'curly') for (let i = 0; i < 9; i++) { const a = Math.PI * (0.9 + i * 0.15); ell(Math.cos(a) * 92, Math.sin(a) * 100, 30, 28); fs(h, 5); }
}

export function head(sp, { mood = 'neutral', talk = 0, blink = false, look = [0, 0], back = false } = {}) {
  c.save(); c.translate(0, -760);
  if (back) { ell(-98, 6, 14, 22); fs(sp.skin, 5); ell(98, 6, 14, 22); fs(sp.skin, 5); ell(0, 0, 98, 112); fs(sp.skin); hairBackView(sp); c.restore(); return; }
  hairBack(sp);
  ell(-98, 4, 15, 24); fs(sp.skin, 5); ell(98, 4, 15, 24); fs(sp.skin, 5);
  ell(0, 0, 98, 112); fs(sp.skin);
  if (sp.cheeks) { c.save(); c.globalAlpha *= 0.35; ell(-60, 36, 18, 11); fs(COL.pink, 0); ell(60, 36, 18, 11); fs(COL.pink, 0); c.restore(); }
  // Augen
  const scared = mood === 'scared' || mood === 'shock';
  const ex = 38, ey = -8, erx = scared ? 26 : 22, ery = scared ? 31 : 26;
  if (!sp.shades) {
    if (blink) { curve([[-ex - 18, ey + 4], [-ex, ey + 10], [-ex + 18, ey + 4]], 6); curve([[ex - 18, ey + 4], [ex, ey + 10], [ex + 18, ey + 4]], 6); }
    else {
      for (const sx of [-1, 1]) {
        ell(sx * ex, ey, erx, ery); fs('#fff', 5);
        ell(sx * ex + look[0] * 9, ey + 3 + look[1] * 8, scared ? 8 : 10, scared ? 8 : 11); fs(INK, 0);
        ell(sx * ex + look[0] * 9 + 3, ey - 1 + look[1] * 8, 3, 3); fs('#fff', 0);
        if (mood === 'sinister' || mood === 'tired') { c.save(); ell(sx * ex, ey, erx, ery); c.clip(); c.fillStyle = sp.skin; c.fillRect(sx * ex - 30, ey - 40, 60, 38); c.restore(); seg(sx * ex - erx, ey - 2, sx * ex + erx, ey - 2, 5); }
      }
    }
  } else {
    rr(-78, -34, 68, 44, 12); fs('#15171c', 5); rr(10, -34, 68, 44, 12); fs('#15171c', 5); seg(-10, -18, 10, -18, 5);
    seg(-62, -24, -40, -24, 4, 'rgba(255,255,255,.35)'); seg(26, -24, 48, -24, 4, 'rgba(255,255,255,.35)');
  }
  // Brauen
  const B = { neutral: [[-62, -50], [-16, -54]], angry: [[-64, -58], [-14, -40]], worried: [[-62, -46], [-16, -62]], shock: [[-62, -66], [-16, -70]], scared: [[-62, -60], [-16, -72]], sinister: [[-64, -44], [-14, -40]], tired: [[-62, -48], [-16, -50]], smirk: [[-62, -52], [-16, -54]] }[mood] || [[-62, -50], [-16, -54]];
  const bc = sp.hairStyle === 'bald' ? '#8c877e' : INK;
  if (!sp.shades || mood === 'angry') { seg(B[0][0], B[0][1], B[1][0], B[1][1], 8, bc); seg(-B[0][0], B[0][1], -B[1][0], B[1][1], 8, bc); }
  if (sp.glasses === 'rect') { rr(-74, -36, 64, 50, 12); fs(null, 6); rr(10, -36, 64, 50, 12); fs(null, 6); seg(-10, -16, 10, -16, 5); }
  if (sp.glasses === 'round') { ell(-38, -8, 34, 32); fs(null, 6); ell(38, -8, 34, 32); fs(null, 6); seg(-6, -12, 6, -12, 5); }
  // Nase
  curve([[6, 8], [-6, 30], [8, 34]], 5, 'rgba(29,36,51,.75)');
  if (sp.mustache) { c.beginPath(); c.moveTo(-40, 56); c.quadraticCurveTo(-20, 34, 0, 46); c.quadraticCurveTo(20, 34, 40, 56); c.quadraticCurveTo(0, 50, -40, 56); fs(sp.hair, 5); }
  // Mund
  const my = sp.mustache ? 68 : 60;
  if (talk > 0.06) {
    const w = 22 + talk * 8 + (mood === 'shock' ? 6 : 0), h = 5 + talk * 24;
    ell(0, my + h * 0.3, w, h); fs('#5b1f2a', 5);
    c.save(); ell(0, my + h * 0.3, w, h); c.clip(); ell(0, my + h * 1.1, w * 0.7, h * 0.6); fs('#d9747c', 0); c.restore();
  } else if (mood === 'shock' || mood === 'scared') { ell(0, my + 6, 14, 12); fs('#5b1f2a', 5); }
  else if (mood === 'angry') { curve([[-24, my + 8], [0, my - 2], [24, my + 8]], 6); }
  else if (mood === 'worried') { curve([[-22, my + 6], [0, my], [22, my + 6]], 6); }
  else if (mood === 'sinister' || mood === 'smirk') { curve([[-26, my - 2], [4, my + 8], [28, my - 6]], 6); }
  else seg(-20, my + 2, 20, my + 2, 6);
  if (sp.lips && talk <= 0.06) { /* nichts */ }
  hairFront(sp);
  c.restore();
}

// Rückenansicht im Sitzen (Mitschüler): Kopf und Schultern
export function pupilBack(sp, x, y, s, o = {}) {
  c.save(); c.translate(x, y); c.scale(s, s); if (o.lean) c.rotate(o.lean);
  c.beginPath(); c.moveTo(-150, 0); c.quadraticCurveTo(-150, -160, -100, -170); c.lineTo(100, -170); c.quadraticCurveTo(150, -160, 150, 0); c.closePath(); fs(sp.top);
  if (sp.hood) { ell(0, -165, 90, 30); fs(sp.topD, 5); }
  rr(-28, -210, 56, 50, 10); fs(sp.skin, 5);
  c.translate(0, 470); head(sp, { back: true });
  c.restore();
}

// ---------------------------------------------------------------- Hände (Ich-Perspektive)
export function sleeve(x0, y0, x1, y1, w = 150) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineCap = 'round'; c.lineWidth = w + 12; c.strokeStyle = INK; c.stroke();
  c.lineWidth = w; c.strokeStyle = LEO.sleeve; c.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0), nx = Math.cos(a), ny = Math.sin(a);
  const cx = x1 - nx * w * 0.32, cy = y1 - ny * w * 0.32;
  c.beginPath(); c.moveTo(cx - ny * w * 0.5, cy + nx * w * 0.5); c.lineTo(cx + ny * w * 0.5, cy - nx * w * 0.5); c.lineWidth = 16; c.strokeStyle = LEO.sleeveD; c.lineCap = 'butt'; c.stroke();
}
// flache Hand auf dem Tisch, Finger nach oben (rot dreht um das Handgelenk)
export function handFlat(x, y, rot = 0, s = 1, mirror = false) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(mirror ? -s : s, s);
  const fing = [[-52, -150, 30, 96], [-18, -176, 31, 120], [16, -170, 31, 114], [50, -146, 28, 90]];
  for (const [fx, fy, fw, fh] of fing) { rr(fx - fw / 2, fy, fw, fh + 40, 15); fs(LEO.skin, 6); }
  c.beginPath(); c.moveTo(-74, -70); c.quadraticCurveTo(-80, 10, -40, 20); c.lineTo(50, 20); c.quadraticCurveTo(82, 0, 70, -80); c.quadraticCurveTo(0, -100, -74, -70); fs(LEO.skin, 6);
  c.beginPath(); c.moveTo(-70, -40); c.quadraticCurveTo(-130, -70, -138, -112); c.quadraticCurveTo(-122, -132, -100, -106); c.quadraticCurveTo(-84, -82, -50, -70); fs(LEO.skin, 6);
  curve([[-30, -80], [0, -88], [34, -82]], 4, 'rgba(29,36,51,.35)');
  c.restore();
}
// Faust (zum Klopfen), Knöchel nach oben
export function handFist(x, y, rot = 0, s = 1) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  rr(-80, -70, 160, 130, 46); fs(LEO.skin, 6);
  for (let i = 0; i < 4; i++) { rr(-76 + i * 38, -96, 38, 56, 18); fs(LEO.skin, 5); }
  c.beginPath(); c.moveTo(-80, 0); c.quadraticCurveTo(-40, -30, 10, -26); fs(null, 5);
  c.restore();
}
// Zeigefinger
export function handPoint(x, y, rot = 0, s = 1) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  rr(-20, -230, 40, 170, 20); fs(LEO.skin, 6);
  rr(-80, -90, 150, 120, 44); fs(LEO.skin, 6);
  for (let i = 0; i < 3; i++) { rr(-4 + i * 26 - 70 + 70, -96 + i * 8, 30, 50, 14); fs(LEO.skin, 5); }
  c.restore();
}
// Hand, die Zack wie einen Stift hält. Koordinaten in Zacks Rahmen (Spitze = 0,0, k = Größe/240).
export function gripBack(k) { ell(-6 * k, -26 * k, 66 * k, 44 * k); fs(LEO.skinD, 6); }
export function gripFront(k) {
  const fw = 112 * k, fh = 20 * k;
  for (let i = 0; i < 4; i++) { const y = -58 * k + i * 17 * k, w = fw - i * 12 * k; rr(-w / 2 + 6 * k, y, w, fh, fh / 2); fs(LEO.skin, 5); }
  c.beginPath(); c.moveTo(-66 * k, 4 * k); c.quadraticCurveTo(-80 * k, -46 * k, -44 * k, -70 * k); c.quadraticCurveTo(-26 * k, -76 * k, -22 * k, -62 * k); c.quadraticCurveTo(-40 * k, -40 * k, -36 * k, 2 * k); c.closePath(); fs(LEO.skin, 5);
}

// ---------------------------------------------------------------- Prüfungsblatt
export const QUESTIONS = [
  'Wo arbeitet dein Vater?', 'Wann ist deine Mutter abends zu Hause?', 'Wie lautet Mamas Handy-PIN?', 'Wer holt dich heute ab?',
  'Habt ihr eine Alarmanlage?', 'Wo versteckt ihr den Ersatzschlüssel?', 'Wann fahrt ihr in den Urlaub?',
];
export const NOTES = ['Keine Frage ehrlich beantworten!', 'Wer ist zuerst fertig?', 'Nur DEIN Raum.', 'Voss ist NICHT von hier.', 'Papa?!'];
// lokales Maß 700 × 990; notes = Liste [{i, u}] mit Schreibfortschritt u (0..1)
export function sheet(x, y, s = 1, rot = 0, { notes = [], back = false, shade = 0 } = {}) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.save(); c.globalAlpha *= 0.18; rr(-342, -483, 700, 990, 6); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(-350, -495, 700, 990, 6); fs('#fcfbf6', 4);
  if (back) { c.save(); c.globalAlpha = 0.12; c.scale(-1, 1); for (let i = 0; i < 9; i++) rr(-300, -400 + i * 70, 420 + (i % 3) * 60, 16, 6), fs(INK, 0); c.restore(); c.restore(); return; }
  txt('PRÜFUNG – KLASSE 9B', -310, -432, { size: 44, font: FONT.print, weight: '700', fill: INK, align: 'left' });
  txt('Seite 1/1', 310, -430, { size: 24, font: FONT.print, weight: '600', fill: '#6b7280', align: 'right' });
  seg(-310, -398, 310, -398, 4);
  txt('Name: Leo Berger', -310, -362, { size: 26, font: FONT.print, weight: '600', fill: '#4b5563', align: 'left' });
  txt('Zeit: 30 Min.', 310, -362, { size: 26, font: FONT.print, weight: '600', fill: '#4b5563', align: 'right' });
  QUESTIONS.forEach((q, i) => {
    const yy = -300 + i * 78;
    txt(`${i + 1}. ${q}`, -310, yy, { size: 30, font: FONT.print, weight: '600', fill: INK, align: 'left' });
    seg(-280, yy + 34, 310, yy + 34, 2, '#c3c7cf');
  });
  txt('Notizen:', -310, 268, { size: 26, font: FONT.print, weight: '600', fill: '#6b7280', align: 'left' });
  for (const n of notes) {
    const yy = 322 + n.i * 40; const s0 = `${n.i + 1}) ${NOTES[n.i]}`;
    c.save(); c.beginPath(); c.rect(-320, yy - 30, 660 * clamp(n.u), 60); c.clip();
    txt(s0, -300, yy, { size: 38, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left', rot: -0.012 });
    c.restore();
  }
  if (shade) { c.fillStyle = `rgba(20,24,40,${shade})`; c.fillRect(-350, -495, 700, 990); }
  c.restore();
}
// Wo die Spitze gerade schreibt (für Zacks Hand), in Blatt-Koordinaten
export function noteTip(i, u) { return [-300 + 600 * clamp(u) * 0.95, 330 + i * 40 + Math.sin(u * 60) * 6]; }

// ---------------------------------------------------------------- Regel-Zettel (statt Handy-Nachricht)
export function ruleCard(n, text, t, t0, t1, y = 262) {
  const a = ramp(t, t0, t0 + 0.35), out = ramp(t, t1 - 0.3, t1);
  if (a <= 0 || out >= 1) return;
  const pop = easeBack(a), w = 840, x = 120;
  const lines = wrap(text, 62, w - 90, FONT.hand, '700');
  const h = 128 + lines.length * 64;
  c.save(); c.globalAlpha *= 1 - out; c.translate(x + w / 2, y + h / 2 - (1 - pop) * 60 - easeIn(out) * 40); c.rotate(-0.018 + (1 - pop) * 0.05); c.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop); c.translate(-w / 2, -h / 2);
  c.save(); c.globalAlpha *= 0.25; rr(10, 14, w, h, 14); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(0, 0, w, h, 14); fs('#fbf7ea', 6);
  c.save(); c.globalAlpha *= 0.55; c.translate(w / 2, -6); c.rotate(0.03); rr(-80, -18, 160, 40, 4); c.fillStyle = '#e9dfb8'; c.fill(); c.restore();
  txt(`REGEL ${n}`, 44, 64, { size: 66, font: FONT.sub, fill: COL.red, align: 'left', spacing: 2 });
  // Zickzack-Spur (Zacks Zeichen) unter der Überschrift
  c.beginPath(); for (let i = 0; i <= 12; i++) c.lineTo(46 + i * 18, 104 + (i % 2 ? -7 : 7)); c.lineWidth = 6; c.strokeStyle = COL.blue; c.lineCap = 'round'; c.stroke();
  const u = ramp(t, t0 + 0.15, t0 + 0.15 + 0.32 * lines.length);
  lines.forEach((ln, i) => {
    const ui = clamp(u * lines.length - i); if (ui <= 0) return;
    c.save(); c.beginPath(); c.rect(30, 120 + i * 64, (w - 40) * ui, 70); c.clip();
    txt(ln, 46, 158 + i * 64, { size: 62, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left' });
    c.restore();
  });
  c.restore();
}

export { glow };
