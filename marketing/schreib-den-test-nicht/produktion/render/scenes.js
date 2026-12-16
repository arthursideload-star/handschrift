// Die Einstellungen (Ich-Perspektive). Jede Funktion zeichnet ein ganzes Bild 1080 × 1920.
// S = Zustand des Bildes aus stage.js: { t, Q (Zeitmarken), talk(spk), blink(seed), zack(o), zackState }
import {
  W, H, INK, COL, FONT, CAST, LEO, bind, clamp, lerp, ease, easeOut, easeIn, easeBack, ramp, wob, rng,
  poly, fs, rr, ell, seg, curve, txt, wrap, glow, vignette, person, pupilBack, sleeve, handFlat, handFist, handPoint,
  gripBack, gripFront, sheet, noteTip,
} from './lib.js';

let c;
export function bindScenes(ctx) { c = ctx; bind(ctx); }

// ---------------------------------------------------------------- Zack in Leos linker Hand
// tip = Stiftspitze in der Faust, size = Breite der 240er-Bildfläche
export function zackHand(S, { x, y, size, rot = 0, from = null, state = null }) {
  const k = size / 240, cs = Math.cos(rot), sn = Math.sin(rot);
  const wx = x + (-30 * k) * cs - (26 * k) * sn, wy = y + (-30 * k) * sn + (26 * k) * cs;
  const [fx, fy] = from || [x - 300 * k / 2.2, H + 160];
  sleeve(fx, fy, wx, wy, 128 * k);
  c.save(); c.translate(x, y); c.rotate(rot); gripBack(k); c.restore();
  S.zack({ ...(state || S.zackState), x, y, size, rot });
  c.save(); c.translate(x, y); c.rotate(rot); gripFront(k); c.restore();
}

// ---------------------------------------------------------------- Klassenzimmer, Blick nach vorn
const PUPILS = (() => {
  const r = rng(11), hairs = ['#2b211c', '#6b4a32', '#d9b46a', '#1d1d22', '#8a4b2a', '#b98b55', '#3c2e2a'];
  const tops = ['#5b7bb8', '#d06a6a', '#6aa07a', '#e0b84c', '#8f6fb0', '#4f8f9c', '#c77d4e', '#7c8794', '#e27fa0'];
  const st = ['short', 'long', 'pony', 'curly', 'short', 'long', 'bun'];
  return Array.from({ length: 12 }, (_, i) => ({ skin: ['#f2cfb2', '#e2ab84', '#c98d65', '#f6d9c0', '#8d5a3f'][Math.floor(r() * 5)], hair: hairs[i % hairs.length], hairStyle: st[i % st.length], top: tops[i % tops.length], topD: '#00000033', hood: r() > 0.6 }));
})();
const ROWS = [
  { y: 1112, s: 0.36, xs: [305, 420, 660, 775] },
  { y: 1262, s: 0.5, xs: [250, 415, 665, 830] },
  { y: 1488, s: 0.72, xs: [140, 370, 710, 940] },
];
function deskRow(xs, y, s) {
  for (const [a, b] of [[xs[0], xs[1]], [xs[2], xs[3]]]) {
    const x0 = a - 110 * s, x1 = b + 110 * s;
    poly([[x0, y - 46 * s], [x1, y - 46 * s], [x1 + 26 * s, y + 18 * s], [x0 - 26 * s, y + 18 * s]]); fs('#e6e0d4', 5);
    rr(x0 - 26 * s, y + 18 * s, x1 - x0 + 52 * s, 60 * s, 4); fs('#cfc5b3', 5);
  }
}
function ceilingLights(alpha = 1) {
  const q = [[-320, -160], [1400, -160], [960, 400], [120, 400]];
  const P = (u, v) => [lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v)];
  for (const [v0, v1] of [[0.42, 0.56], [0.74, 0.83]]) for (const [u0, u1] of [[0.27, 0.43], [0.57, 0.73]]) {
    const pts = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
    const cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
    glow(cx, cy + 30, 200, 'rgba(255,248,220,0.9)', 0.5 * alpha);
    poly(pts); fs('#fffbe9', 4);
  }
}
function classroomRoom(t, { door = 0 } = {}) {
  c.fillStyle = '#ebe4d4'; c.fillRect(0, 0, W, H);
  poly([[0, 0], [W, 0], [W, 140], [960, 400], [120, 400], [0, 140]]); fs('#f4f2ec', 0);
  poly([[0, 140], [120, 400], [120, 1060], [0, 1330]]); fs('#e3dccb', 0);
  poly([[W, 140], [960, 400], [960, 1060], [W, 1330]]); fs('#e3dccb', 0);
  seg(120, 400, 960, 400, 4, '#cfc6b3'); seg(120, 400, 120, 1060, 4, '#cfc6b3'); seg(960, 400, 960, 1060, 4, '#cfc6b3');
  ceilingLights();
  // Fenster rechts
  poly([[W, 330], [1000, 452], [1000, 880], [W, 968]]); fs('#bcd9ef', 5);
  for (let i = 0; i < 7; i++) { const v = i / 7; seg(1000, lerp(452, 600, v), W, lerp(330, 520, v), 4, '#f0eee8'); }
  // Boden
  poly([[0, 1330], [120, 1060], [960, 1060], [W, 1330], [W, H], [0, H]]); fs('#cbbc9f', 0);
  for (let i = -7; i <= 7; i++) seg(540 + i * 66, 1060, 540 + i * 330, H, 3, '#bba98b');
  for (const y of [1110, 1190, 1300, 1460, 1700]) seg(0, y, W, y, 3, '#bba98b');
  seg(120, 1060, 960, 1060, 5, '#a8987c');
  // Uhr
  ell(540, 455, 40, 40); fs('#fff', 6);
  const mins = 58 + Math.min(1.5, t / 40);
  seg(540, 455, 540 + Math.sin(mins / 60 * Math.PI * 2) * 30, 455 - Math.cos(mins / 60 * Math.PI * 2) * 30, 4);
  seg(540, 455, 540 + Math.sin((10 + mins / 60) / 12 * Math.PI * 2) * 20, 455 - Math.cos((10 + mins / 60) / 12 * Math.PI * 2) * 20, 6);
  // Tafel
  rr(250, 525, 580, 300, 8); fs('#9aa0a8', 0); rr(262, 537, 556, 276, 4); fs('#fbfbf7', 5);
  txt('PRÜFUNG – 30 MIN', 540, 600, { size: 64, font: FONT.hand, weight: '700', fill: COL.red });
  curve([[330, 640], [540, 632], [750, 642]], 5, COL.red);
  txt('Klasse 9B · Dienstag', 540, 694, { size: 42, font: FONT.hand, weight: '700', fill: INK });
  txt('Abgabe: 11:00 Uhr', 540, 752, { size: 40, font: FONT.hand, weight: '700', fill: INK });
  rr(300, 818, 480, 14, 4); fs('#b7bcc4', 4);
  // Tür
  rr(140, 690, 166, 372, 4); fs('#7b8088', 5);
  if (door > 0) {
    rr(150, 700, 146, 362, 2); fs('#3b3732', 0);
    glow(223, 900, 140, 'rgba(255,250,235,0.8)', 0.5 * door);
    const w = 146 * (1 - 0.82 * door);
    poly([[150, 700], [150 + w, 700 - 26 * door], [150 + w, 1062 + 30 * door], [150, 1062]]); fs('#a8703f', 5);
  } else {
    rr(150, 700, 146, 362, 2); fs('#a8703f', 5); rr(176, 730, 50, 120, 4); fs('#d9e4ea', 4); ell(276, 890, 9, 9); fs('#d3d8e2', 4);
  }
  // Pult
  poly([[640, 1000], [900, 1000], [922, 1072], [618, 1072]]); fs('#b98a5e', 5);
  rr(624, 1072, 292, 86, 4); fs('#9b6f47', 5);
  rr(680, 978, 120, 22, 4); fs('#f4f2ec', 4); rr(820, 966, 36, 34, 6); fs('#5b7bb8', 4);
}

export function sceneFront(S, o = {}) {
  const t = S.t, Q = S.Q;
  const doorOpen = clamp(ramp(t, Q.vossIn - 0.35, Q.vossIn + 0.05) - ramp(t, Q.exitDone - 0.2, Q.exitDone + 0.3));
  classroomRoom(t, { door: doorOpen });
  // Frau Brandt
  const angry = t > Q.front2 - 0.2 && t < Q.r2;
  person(CAST.BRANDT, { x: 600 + wob(t, 2) * 6, y: 1082, s: 0.6, mood: angry ? 'angry' : 'neutral', talk: S.talk('BRANDT'), blink: S.blink(3), look: angry ? [0, 0.4] : [wob(t, 5) * 0.6, 0.2], armR: angry ? 'point' : 'down', armL: 'down' });
  // Voss und Noah
  const vIn = Q.vossIn, ex = Q.exit;
  const noahStand = ramp(t, Q.noahUp, Q.noahUp + 0.35);
  let vx = null, vy, vs, vBack = false, vWalk = -1, nx = 415, ny = lerp(1490, 1300, easeOut(noahStand)), ns = 0.5, nWalk = -1, nAlpha = 1, vAlpha = 1;
  if (t > vIn - 0.1 && t < Q.exitDone + 0.4) {
    const u1 = ease(ramp(t, vIn, vIn + 1.0));
    vx = lerp(223, 520, u1); vy = lerp(1062, 1300, u1); vs = lerp(0.42, 0.55, u1); vWalk = u1 < 1 ? t * 1.6 : -1;
    if (t > ex) {
      const u2 = ease(ramp(t, ex, Q.exitDone));
      vx = lerp(520, 210, u2); vy = lerp(1300, 1062, u2); vs = lerp(0.55, 0.42, u2); vBack = true; vWalk = t * 1.6;
      nx = lerp(415, 250, u2); ny = lerp(1300, 1066, u2); ns = lerp(0.5, 0.4, u2); nWalk = t * 1.6 + 0.5;
      vAlpha = nAlpha = 1 - ramp(t, Q.exitDone - 0.25, Q.exitDone);
    }
  }
  if (t > Q.exitDone + 0.1) nAlpha = 0;
  // hintere Reihe (Lehrerin steht dahinter)
  ROWS.forEach((row, ri) => {
    row.xs.forEach((x, i) => {
      const sp = PUPILS[ri * 4 + i];
      if (ri === 1 && i === 1) return; // Noahs Platz, kommt gleich
      pupilBack(sp, x + wob(t, ri * 4 + i) * 3, row.y - 8 * row.s, row.s, { lean: wob(t * 0.7, i + ri) * 0.03 });
    });
    if (ri === 1) {
      if (vx !== null && !vBack) person(CAST.VOSS, { x: vx, y: vy, s: vs, mood: 'sinister', talk: S.talk('VOSS'), walk: vWalk, armR: t > vIn + 0.9 ? 'grab' : 'down', alpha: vAlpha });
      if (nAlpha > 0) person(CAST.NOAH, { x: nx, y: ny, s: ns, back: true, walk: nWalk, armR: t > Q.noahUp && t < ex ? 'raise' : 'down', alpha: nAlpha });
      if (vx !== null && vBack) person(CAST.VOSS, { x: vx, y: vy, s: vs, back: true, walk: vWalk, alpha: vAlpha });
    }
    deskRow(row.xs, row.y, row.s);
  });
  // eigener Tisch
  poly([[-20, 1660], [W + 20, 1660], [W + 20, H], [-20, H]]); fs('#e2dccf', 6);
  sheet(600, 2120, 0.82, -0.05, { notes: S.notes });
  sleeve(1120, 2140, 900, 1860, 150); handFlat(880, 1860, -0.35, 1.0);
  zackHand(S, { x: 255, y: 1790, size: 360, rot: -0.12 + wob(t, 9) * 0.03 });
}

// ---------------------------------------------------------------- Blick auf den eigenen Tisch
export const DESK_SHEET = { x: 560, y: 890, s: 1.06, rot: -0.025 };
export function sheetToScreen(px, py, P = DESK_SHEET) {
  const cs = Math.cos(P.rot), sn = Math.sin(P.rot);
  return [P.x + P.s * (px * cs - py * sn), P.y + P.s * (px * sn + py * cs)];
}
export function sceneDesk(S, o = {}) {
  const t = S.t;
  c.fillStyle = '#ddd5c6'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#bfae92'; c.fillRect(0, 0, W, 150); seg(0, 150, W, 150, 6, '#a7997f');
  for (let i = 0; i < 9; i++) seg(0, 260 + i * 200, W, 230 + i * 200, 2, 'rgba(0,0,0,.035)');
  // Lineal
  c.save(); c.translate(120, 260); c.rotate(-0.5); rr(-20, -30, 420, 60, 6); fs('#f2cf5b', 5); for (let i = 0; i < 20; i++) seg(i * 20, -30, i * 20, i % 5 ? -14 : -2, 3); c.restore();
  sheet(DESK_SHEET.x, DESK_SHEET.y, DESK_SHEET.s, DESK_SHEET.rot, { notes: S.notes });
  sleeve(1180, 2080, 960, 1640, 160); handFlat(950, 1620, -0.42, 1.12);
  const w = S.writing;
  if (w) {
    const [px, py] = noteTip(w.i, w.u); const [x, y] = sheetToScreen(px, py);
    zackHand(S, { x, y: y + Math.sin(t * 40) * 3, size: 470, rot: -0.42 + Math.sin(t * 22) * 0.04, from: [x - 360, H + 200] });
  } else {
    const lift = o.lift || 0;
    zackHand(S, { x: 300 + wob(t, 4) * 8, y: 1610 - lift * 60 + wob(t, 6) * 6, size: 520, rot: -0.14 + wob(t, 7) * 0.03 });
  }
}

// ---------------------------------------------------------------- Emil am Fenster
function windowView(x, y, w, h, { inside = 0 } = {}) {
  c.save(); rr(x, y, w, h, 4); c.clip();
  c.fillStyle = '#bfdcf2'; c.fillRect(x, y, w, h);
  ell(x + w * 0.2, y + 120, 110, 40); fs('#fff', 0); ell(x + w * 0.3, y + 100, 80, 40); fs('#fff', 0);
  rr(x - 20, y + h * 0.38, w + 40, h, 0); fs('#e4d2b2', 5);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { const wx = x + 30 + i * (w - 40) / 6, wy = y + h * 0.43 + r * 120; rr(wx, wy, (w - 40) / 6 - 26, 86, 4); fs(inside ? '#f4ecc9' : '#86a7c2', 4); }
  for (const [tx, ty, tr] of [[x + 40, y + h * 0.62, 90], [x + w - 70, y + h * 0.58, 110]]) { rr(tx - 12, ty, 24, 200, 4); fs('#7a5536', 4); ell(tx, ty - 20, tr, tr * 0.9); fs('#5e9e5a', 5); }
  c.restore();
}
export function sceneEmil(S, o = {}) {
  const t = S.t;
  c.fillStyle = '#e9e2d2'; c.fillRect(0, 0, W, H);
  rr(70, 170, 940, 860, 6); fs('#f7f7f4', 6);
  windowView(98, 198, 884, 804);
  seg(540, 198, 540, 1002, 22, '#f7f7f4'); seg(540, 198, 540, 1002, 4, '#d8d6cf');
  for (let i = 0; i < 8; i++) seg(98, 210 + i * 24, 982, 210 + i * 24, 12, '#ecebe5');
  seg(98, 400, 982, 400, 8, '#d8d6cf');
  rr(190, 1040, 700, 150, 10); fs('#f1f1ee', 5); for (let i = 0; i < 14; i++) seg(220 + i * 48, 1056, 220 + i * 48, 1176, 4, '#d9d9d4');
  const mood = o.mood || 'worried';
  person(CAST.EMIL, { x: 560 + wob(t, 12) * 6, y: 1700, s: 1.15, mood, talk: S.talk('EMIL'), blink: S.blink(5), look: o.look || [-0.2, 0.1], armL: 'desk', armR: o.armR || 'desk', lean: wob(t, 13) * 0.012 });
  poly([[40, 1340], [1040, 1340], [1110, 1450], [-30, 1450]]); fs('#e6e0d4', 6);
  c.fillStyle = '#cfc5b3'; c.fillRect(-30, 1450, W + 60, 500); seg(-30, 1450, W + 30, 1450, 6);
  c.save(); c.translate(560, 1392); c.scale(1, 0.32); c.rotate(0.06); rr(-210, -140, 420, 280, 6); fs('#fcfbf6', 6 / 0.6); c.restore();
  if (o.show) { // Leo hält ihm das Blatt mit Zacks Notiz hin
    const u = easeOut(ramp(t, o.show, o.show + 0.35));
    sleeve(1200, 2200, 900, lerp(2000, 1640, u), 170);
    sheet(lerp(900, 760, u), lerp(2100, 1520, u), 0.62, 0.2, { notes: S.notes });
    handFist(880, lerp(2050, 1680, u), -0.6, 0.85);
  }
  zackHand(S, { x: 240 + wob(t, 14) * 8, y: 1790, size: 380, rot: -0.1 + wob(t, 15) * 0.03 });
}

// ---------------------------------------------------------------- Aus dem Fenster: Parkplatz, Lieferwagen
export function sceneWindow(S, o = {}) {
  const t = S.t, Q = S.Q, t0 = Q.window;
  const pan = ease(ramp(t, Q.r3 + 0.2, Q.r3 + 1.1));
  c.fillStyle = '#bfdcf2'; c.fillRect(0, 0, W, H);
  c.save(); c.translate(0, pan * 760);
  // Gebäude gegenüber (normaler Unterricht)
  rr(-40, -980, W + 80, 1450, 0); fs('#e4d2b2', 6);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
    const wx = 60 + i * 250, wy = -900 + r * 420; rr(wx, wy, 210, 300, 6); fs('#f4ecc9', 5);
    seg(wx + 105, wy, wx + 105, wy + 300, 6, '#e9e4d7');
    rr(wx + 26, wy + 40, 150, 60, 3); fs('#5f7f6a', 3); // Tafel
    const tx = wx + 40 + ((r + i) % 3) * 40; ell(tx, wy + 140, 12, 14); fs('#d9a982', 3); rr(tx - 14, wy + 154, 28, 50, 6); fs(['#7c5fa8', '#3e7d8f', '#c0584e'][(r + i) % 3], 3);
    for (let k = 0; k < 4; k++) { ell(wx + 30 + k * 48, wy + 250, 14, 15); fs(['#3a2a22', '#c8642c', '#1d1d22', '#d9b46a'][(k + i + r) % 4], 3); }
  }
  // Boden, Parkplatz
  rr(-40, 470, W + 80, 1600, 0); fs('#6f737b', 6);
  for (let i = 0; i < 7; i++) seg(80 + i * 160, 560, 20 + i * 180, 900, 7, '#e9e9e4');
  seg(-20, 1120, W + 20, 1120, 7, '#e9e9e4');
  for (const [tx, ty, tr] of [[60, 520, 120], [1010, 480, 140]]) { rr(tx - 14, ty, 28, 160, 4); fs('#7a5536', 4); ell(tx, ty - 30, tr, tr * 0.85); fs('#5e9e5a', 6); }
  // Lieferwagen (ohne Aufschrift)
  const vanX = 300;
  rr(vanX, 760, 520, 250, 46); fs('#2c3039', 6);
  rr(vanX + 30, 790, 150, 90, 14); fs('#151922', 5); rr(vanX + 420, 790, 70, 90, 14); fs('#151922', 5);
  const doorClose = ease(ramp(t, t0 + 2.7, t0 + 3.0));
  rr(vanX + 200, 790, 190, 205, 6); fs('#0d0f14', 5);
  rr(vanX + 200 + 190 * (1 - doorClose) * 0.95, 790, 190, 205, 6); fs('#353a45', 5);
  ell(vanX + 110, 1010, 54, 54); fs('#15171c', 6); ell(vanX + 410, 1010, 54, 54); fs('#15171c', 6);
  ell(vanX + 110, 1010, 20, 20); fs('#8d929c', 4); ell(vanX + 410, 1010, 20, 20); fs('#8d929c', 4);
  // Voss bringt Noah zum Wagen
  const u = ease(ramp(t, t0, t0 + 2.3));
  const noahIn = ramp(t, t0 + 2.2, t0 + 2.6);
  if (noahIn < 1) person(CAST.NOAH, { x: lerp(470, 590, u), y: lerp(1420, 1000, u), s: lerp(0.2, 0.15, u), back: true, walk: u < 1 ? t * 2 : -1, alpha: 1 - noahIn });
  person(CAST.VOSS, { x: lerp(560, 700, u), y: lerp(1450, 1010, u), s: lerp(0.23, 0.17, u), back: u < 1, walk: u < 1 ? t * 2 + 0.5 : -1, mood: 'sinister' });
  c.restore();
  // Spiegelungen, Rahmen
  c.save(); c.globalAlpha = 0.1; poly([[200, 0], [420, 0], [60, 1400], [-160, 1400]]); fs('#fff', 0); poly([[640, 0], [700, 0], [380, 1400], [320, 1400]]); fs('#fff', 0); c.restore();
  rr(-20, -20, 90, H + 40, 0); fs('#f7f7f4', 6); rr(1010, -20, 90, H + 40, 0); fs('#f7f7f4', 6);
  rr(-20, -20, W + 40, 80, 0); fs('#f7f7f4', 6);
  rr(-20, 1440, W + 40, 60, 0); fs('#f7f7f4', 6); rr(-20, 1500, W + 40, 500, 0); fs('#e3dccb', 6);
  // Klopfen an die Scheibe
  const kn = S.knock(t);
  sleeve(1150, 2100, 800, 1380 - kn * 40, 170); handFist(760 + kn * 8, 1300 - kn * 50, -0.25, 1.05 + kn * 0.06);
  zackHand(S, { x: 230, y: 1800, size: 360, rot: -0.15 + wob(t, 16) * 0.03 });
}

// ---------------------------------------------------------------- Frau Brandt am Tisch
export function sceneBrandt(S, o = {}) {
  const t = S.t;
  c.fillStyle = '#ebe4d4'; c.fillRect(0, 0, W, H);
  rr(120, 300, 840, 420, 8); fs('#9aa0a8', 0); rr(132, 312, 816, 396, 4); fs('#fbfbf7', 5);
  txt('PRÜFUNG – 30 MIN', 540, 420, { size: 96, font: FONT.hand, weight: '700', fill: COL.red });
  txt('Abgabe: 11:00 Uhr', 540, 560, { size: 64, font: FONT.hand, weight: '700', fill: INK });
  glow(860, 120, 320, 'rgba(255,248,220,0.9)', 0.5); rr(700, 40, 340, 90, 8); fs('#fffbe9', 5);
  c.fillStyle = '#cbbc9f'; c.fillRect(0, 1250, W, 700); seg(0, 1250, W, 1250, 5, '#a8987c');
  person(CAST.BRANDT, { x: 540 + wob(t, 21) * 5, y: 2080, s: 1.48, mood: o.mood || 'angry', talk: S.talk('BRANDT'), blink: S.blink(7), look: o.look || [0, 0.45], armR: o.armR || 'out', armL: 'down', lean: o.lean || 0 });
  poly([[-20, 1690], [W + 20, 1690], [W + 20, H], [-20, H]]); fs('#e2dccf', 6);
  sheet(560, 2160, 0.85, -0.04, { notes: S.notes });
  zackHand(S, { x: 250, y: 1800, size: 380, rot: -0.1 + wob(t, 22) * 0.03 });
}

// ---------------------------------------------------------------- Flur (Fluchtpunkt-Perspektive)
const F = 560;
function proj(X, Y, z, vp) { return [vp[0] + X * F / z, vp[1] + Y * F / z]; }
function hallway(camZ, vp, { signs = [], doors = [] } = {}) {
  const zn = 0.35, zf = 26, HX = 2.0, FY = 1.6, CY = -1.5;
  c.fillStyle = '#efe9db'; c.fillRect(0, 0, W, H);
  // Ende des Flurs
  const a = proj(-HX, CY, zf, vp), b = proj(HX, FY, zf, vp);
  rr(a[0], a[1], b[0] - a[0], b[1] - a[1], 0); fs('#f2eee4', 3);
  const wa = proj(-0.9, -0.9, zf, vp), wb = proj(0.9, 0.5, zf, vp); rr(wa[0], wa[1], wb[0] - wa[0], wb[1] - wa[1], 2); fs('#dcecf7', 3);
  const quad = (p) => poly(p.map(([X, Y, z]) => proj(X, Y, z, vp)));
  quad([[-HX, CY, zn], [HX, CY, zn], [HX, CY, zf], [-HX, CY, zf]]); fs('#f7f5f0', 0);
  quad([[-HX, FY, zn], [HX, FY, zn], [HX, FY, zf], [-HX, FY, zf]]); fs('#d8d0c1', 0);
  for (const sx of [-1, 1]) {
    quad([[sx * HX, CY, zn], [sx * HX, CY, zf], [sx * HX, 0.45, zf], [sx * HX, 0.45, zn]]); fs('#efe9db', 0);
    quad([[sx * HX, 0.45, zn], [sx * HX, 0.45, zf], [sx * HX, FY, zf], [sx * HX, FY, zn]]); fs('#a9c4b4', 0);
    const p1 = proj(sx * HX, 0.45, zn, vp), p2 = proj(sx * HX, 0.45, zf, vp); seg(p1[0], p1[1], p2[0], p2[1], 4, '#8aa898');
    const q1 = proj(sx * HX, FY, zn, vp), q2 = proj(sx * HX, FY, zf, vp); seg(q1[0], q1[1], q2[0], q2[1], 5, '#9b917f');
  }
  // Bodenfugen und Deckenlichter (laufen mit)
  for (let k = Math.floor(camZ); k < camZ + zf; k++) {
    const z = k - camZ + 1; if (z < zn) continue;
    const l = proj(-HX, FY, z, vp), r = proj(HX, FY, z, vp); seg(l[0], l[1], r[0], r[1], 2, '#c6bca9');
  }
  for (let k = Math.floor(camZ / 3) * 3; k < camZ + zf; k += 3) {
    const z0 = k - camZ + 1.5, z1 = z0 + 1.2; if (z0 < zn) continue;
    quad([[-0.35, CY, z0], [0.35, CY, z0], [0.35, CY, z1], [-0.35, CY, z1]]); fs('#fffbe9', 3);
  }
  // Türen und Schilder, von hinten nach vorn
  const items = [...doors.map((d) => ({ ...d, kind: 'door' })), ...signs.map((s) => ({ ...s, kind: 'sign' }))].map((d) => ({ ...d, z: d.z - camZ })).filter((d) => d.z > zn).sort((p, q) => q.z - p.z);
  for (const d of items) {
    const sx = d.side;
    if (d.kind === 'door') {
      quad([[sx * HX, -0.75, d.z], [sx * HX, -0.75, d.z + 1.0], [sx * HX, FY, d.z + 1.0], [sx * HX, FY, d.z]]); fs('#7b8088', 4);
      quad([[sx * HX, -0.65, d.z + 0.08], [sx * HX, -0.65, d.z + 0.92], [sx * HX, FY, d.z + 0.92], [sx * HX, FY, d.z + 0.08]]); fs('#a8703f', 4);
      quad([[sx * HX, -0.45, d.z + 0.3], [sx * HX, -0.45, d.z + 0.6], [sx * HX, 0.3, d.z + 0.6], [sx * HX, 0.3, d.z + 0.3]]); fs('#d9e4ea', 3);
    } else {
      quad([[sx * HX, -0.55, d.z], [sx * HX, -0.55, d.z + 1.1], [sx * HX, -0.2, d.z + 1.1], [sx * HX, -0.2, d.z]]); fs(d.col || '#2f8f5b', 4);
      const m = proj(sx * HX, -0.375, d.z + 0.55, vp), sc = F / (d.z + 0.55) / 560;
      c.save(); c.translate(m[0], m[1]); c.transform(1, -sx * 0.3, 0, 1, 0, 0); txt(d.text, 0, 0, { size: 64 * sc * 1.05, font: FONT.print, weight: '700', fill: '#fff' }); c.restore();
    }
  }
}
function hallPerson(sp, X, z, vp, o) {
  const [x, y] = proj(X, 1.6, z, vp); const s = 1.78 * F / (z * 900);
  person(sp, { x, y, s, ...o });
}
export function sceneHall(S, o = {}) {
  const t = S.t, Q = S.Q;
  const stop = Q.vossTurn;
  const camZ = (Math.min(t, stop) - Q.hall) * 1.15 + Math.max(0, Math.min(t - stop, 0.4)) * 0.6;
  const walking = t < stop;
  const bob = walking ? Math.sin((t - Q.hall) * Math.PI * 2 * 1.7) : 0;
  const vp = [540 + wob(t, 31) * 10, 760 + bob * 9];
  hallway(camZ, vp, {
    doors: [{ side: -1, z: 3 }, { side: 1, z: 5.5 }, { side: -1, z: 9 }, { side: 1, z: 12 }, { side: -1, z: 15 }],
    signs: [{ side: -1, z: 4.2, text: '← KRANKENZIMMER', col: '#2f8f5b' }, { side: 1, z: 7, text: 'SPORTHALLE →', col: '#3c5aa8' }],
  });
  // Voss geht vorweg, bleibt stehen, dreht sich um, kommt näher
  const turn = ramp(t, stop, stop + 0.25), step = ease(ramp(t, stop + 0.3, stop + 0.9));
  const vz = lerp(2.6, 1.45, step) + (camZ * 0);
  const front = turn > 0.5;
  hallPerson(CAST.VOSS, 0.15, vz, vp, { back: !front, mood: 'sinister', talk: S.talk('VOSS'), walk: walking ? (t - Q.hall) * 1.7 : -1, armR: t > Q.L18.start + 0.3 ? 'out' : 'down', squash: front ? 1 : 1 - Math.sin(turn * Math.PI) * 0.03 });
  // Leo zeigt den richtigen Weg
  const pt = ramp(t, Q.L17.start - 0.2, Q.L17.start + 0.15) - ramp(t, Q.L17.end, Q.L17.end + 0.3);
  if (pt > 0) { sleeve(1180, 2150, lerp(1150, 860, ease(pt)), lerp(1900, 1460, ease(pt)), 170); handPoint(lerp(1120, 840, ease(pt)), lerp(1880, 1440, ease(pt)), -1.05, 1.0); }
  zackHand(S, { x: 250 + bob * 6, y: 1790 + Math.abs(bob) * 10, size: 400, rot: -0.12 + bob * 0.03 });
  vignette(0.25);
}
export function sceneHallRun(S, o = {}) {
  const t = S.t, Q = S.Q, t0 = Q.run;
  const v = ease(ramp(t, t0 - 0.1, t0 + 0.4));
  const camZ = (t - t0) * 4.6 * v + 0;
  const bob = Math.sin((t - t0) * Math.PI * 2 * 2.9);
  const vp = [540 + bob * 14, 760 + Math.abs(bob) * 26];
  c.save(); c.translate(W / 2, H / 2); c.rotate(bob * 0.025); c.translate(-W / 2, -H / 2);
  hallway(camZ, vp, {
    doors: [{ side: 1, z: 2 }, { side: -1, z: 4.5 }, { side: 1, z: 8 }, { side: -1, z: 11 }, { side: 1, z: 14 }],
    signs: [{ side: 1, z: 9.5, text: 'SCHULLEITUNG →', col: '#c0392b' }, { side: -1, z: 6, text: 'MENSA', col: '#3c5aa8' }],
  });
  hallPerson(CAST.EMIL, -0.6 + bob * 0.04, 1.8 + (t - t0) * 0.3, vp, { back: true, walk: (t - t0) * 2.9 });
  c.restore();
  zackHand(S, { x: 260 + bob * 14, y: 1780 + Math.abs(bob) * 30, size: 400, rot: -0.15 + bob * 0.08 });
  // Tempo-Striche
  c.save(); c.globalAlpha = 0.35 * v; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.3, r0 = 520 + ((t * 900 + i * 97) % 300); seg(540 + Math.cos(a) * r0, 760 + Math.sin(a) * r0, 540 + Math.cos(a) * (r0 + 160), 760 + Math.sin(a) * (r0 + 160), 5, '#fff'); } c.restore();
  vignette(0.35);
}

// ---------------------------------------------------------------- Büro der Schulleitung
function office(t) {
  c.fillStyle = '#e6dccb'; c.fillRect(0, 0, W, H);
  rr(40, 280, 340, 470, 6); fs('#f7f7f4', 6); c.save(); rr(58, 298, 304, 434, 2); c.clip(); c.fillStyle = '#bfdcf2'; c.fillRect(58, 298, 304, 434);
  ell(140, 600, 140, 120); fs('#5e9e5a', 5); ell(300, 650, 120, 110); fs('#4f8a4c', 5); c.restore();
  seg(210, 298, 210, 732, 10, '#f7f7f4');
  rr(740, 260, 320, 1000, 6); fs('#8a5f3e', 6);
  for (let r = 0; r < 4; r++) { seg(752, 500 + r * 230, 1048, 500 + r * 230, 10, '#6e4a30'); for (let i = 0; i < 7; i++) { rr(760 + i * 40, 300 + r * 230, 34, 190, 3); fs(['#c0392b', '#2b4acb', '#f5c542', '#2f8f5b'][(i + r) % 4], 4); } }
  rr(430, 330, 220, 160, 4); fs('#f4f2ec', 6); txt('URKUNDE', 540, 380, { size: 26, font: FONT.print, weight: '700', fill: INK }); for (let i = 0; i < 3; i++) seg(470, 420 + i * 20, 610, 420 + i * 20, 3, '#c3c7cf');
  c.fillStyle = '#5d7c62'; c.fillRect(0, 1300, W, 700); seg(0, 1300, W, 1300, 6, '#4a6550');
}
export function sceneHahn(S, o = {}) {
  const t = S.t, Q = S.Q;
  const z = o.zoom || 1;
  c.save(); c.translate(540, 860); c.scale(z, z); c.translate(-540, -860);
  office(t);
  const reading = t > Q.doorOpen + 0.35 && t < Q.L23.end;
  const mood = o.mood || (reading ? 'shock' : 'neutral');
  person(CAST.HAHN, { x: 540 + wob(t, 41) * 5, y: 1800, s: 1.26, mood, talk: S.talk('HAHN'), blink: S.blink(9), look: reading ? [0.5, 0.9] : (o.look || [0, 0.2]), armL: reading ? 'read' : 'down', armR: o.armR || (reading ? 'down' : 'down') });
  c.restore();
  if (reading) { // Leo hält das Blatt hoch
    const u = easeOut(ramp(t, Q.doorOpen + 0.35, Q.doorOpen + 0.75));
    sleeve(1200, 2200, 920, lerp(2100, 1620, u), 170);
    sheet(lerp(900, 770, u), lerp(2000, 1380, u), 0.5, 0.12, { back: true });
    handFist(880, lerp(2050, 1640, u), -0.5, 0.85);
  }
  zackHand(S, { x: 250 + wob(t, 42) * 6, y: 1800, size: 400, rot: -0.1 + wob(t, 43) * 0.03 });
}
// Tür zur Schulleitung; danach geht sie auf und zeigt das Büro
export function sceneDoor(S, o = {}) {
  const t = S.t, Q = S.Q;
  const open = ease(ramp(t, Q.doorOpen - 0.1, Q.doorOpen + 0.45));
  if (open > 0) sceneHahn(S, { mood: 'neutral', look: [0, 0.1] });
  else { c.fillStyle = '#efe9db'; c.fillRect(0, 0, W, H); c.fillStyle = '#a9c4b4'; c.fillRect(0, 1180, W, 800); }
  if (open < 1) {
    const w = 760 * (1 - open);
    c.save(); c.globalAlpha = 1 - ramp(open, 0.85, 1);
    if (open === 0) { rr(150, 150, 780, 1800, 6); fs('#7b8088', 6); }
    poly([[160, 160 - 60 * open], [160 + w, 160 + 40 * open], [160 + w, 1990 - 40 * open], [160, 1990 + 60 * open]]); fs('#9a6a43', 6);
    if (w > 200) {
      c.save(); c.translate(160, 0); c.scale(w / 760, 1);
      rr(140, 360, 480, 560, 10); fs('#d8e3ea', 6); for (let i = 0; i < 6; i++) seg(160, 400 + i * 90, 600, 380 + i * 90, 3, 'rgba(255,255,255,.6)');
      rr(180, 1010, 400, 130, 8); fs('#f4f2ec', 5); txt('SCHULLEITUNG', 380, 1055, { size: 44, font: FONT.print, weight: '700', fill: INK }); txt('Hr. Hahn', 380, 1105, { size: 34, font: FONT.print, weight: '600', fill: '#4b5563' });
      rr(640, 1130, 90, 30, 10); fs('#d3d8e2', 5);
      c.restore();
    }
    c.restore();
  }
  const kn = S.knock(t);
  if (open < 0.6) { const away = ramp(open, 0, 0.6); sleeve(1150, 2150, 780, 1460 - kn * 50 + away * 500, 170); handFist(600 + kn * 6, 1300 - kn * 60 + away * 500, -0.2, 1.1 + kn * 0.08); }
  zackHand(S, { x: 250, y: 1800, size: 380, rot: -0.1 + wob(t, 44) * 0.03 });
}

// ---------------------------------------------------------------- Bildschirm: Elternkartei
const FAMS = ['Becker', 'Schulz', 'Yilmaz', 'Wagner', 'Berger', 'Krause', 'Neumann', 'Richter', 'Hoffmann'];
export function sceneMonitor(S, o = {}) {
  const t = S.t, Q = S.Q;
  const z = 1 + ramp(t, Q.monitor, Q.monitor + 4) * 0.06;
  c.save(); c.translate(540, 760); c.scale(z, z); c.translate(-540, -760);
  c.fillStyle = '#d8ccb8'; c.fillRect(0, 0, W, H);
  rr(30, 300, 1020, 800, 26); fs('#1f232b', 6);
  c.save(); rr(64, 334, 952, 700, 6); c.clip(); c.fillStyle = '#f5f7fb'; c.fillRect(64, 334, 952, 700);
  c.fillStyle = '#2f4b7c'; c.fillRect(64, 334, 952, 70);
  txt('SchulNetz · Elternkartei · Klasse 9B', 90, 370, { size: 32, font: FONT.print, weight: '600', fill: '#fff', align: 'left' });
  txt('10:59', 990, 370, { size: 30, font: FONT.print, weight: '600', fill: '#fff', align: 'right' });
  const hl = ramp(t, Q.r5 + 0.6, Q.r5 + 0.9);
  FAMS.forEach((n, i) => {
    const cx = 86 + (i % 3) * 214, cy = 424 + Math.floor(i / 3) * 200;
    rr(cx, cy, 200, 186, 10); fs(['#fde6d8', '#e2f0e6', '#e3e8fb', '#fbe3ec', '#eef0d8', '#e0f1f3', '#f3e5fa', '#fff1cf', '#e8ecef'][i], 4);
    for (let k = 0; k < 3; k++) { const hx = cx + 50 + k * 50, hy = cy + 66 - (k === 1 ? 0 : -10) * 0.6; ell(hx, hy, 17 - (k === 2 ? 4 : 0), 17 - (k === 2 ? 4 : 0)); fs(['#f2cfb2', '#e2ab84', '#c98d65'][(i + k) % 3], 3); rr(hx - 22, hy + 18, 44, 44, 14); fs(['#5b7bb8', '#d06a6a', '#6aa07a', '#e0b84c', '#8f6fb0'][(i + k) % 5], 3); }
    txt('Fam. ' + n, cx + 100, cy + 148, { size: 26, font: FONT.print, weight: '700', fill: INK });
    rr(cx + 30, cy + 166, 140, 8, 4); fs('#c3c7cf', 0);
    if (n === 'Berger' && hl > 0) { c.save(); c.globalAlpha = hl; rr(cx - 4, cy - 4, 208, 194, 12); fs(null, 8, COL.red); c.restore(); }
  });
  rr(744, 424, 254, 590, 10); fs('#fff', 6, COL.red);
  txt('PLAN', 871, 480, { size: 52, font: FONT.sub, fill: COL.red }); txt('9B', 871, 560, { size: 76, font: FONT.sub, fill: INK });
  txt('24 Schüler', 871, 640, { size: 34, font: FONT.print, weight: '600', fill: INK });
  txt('Abholung', 871, 730, { size: 36, font: FONT.print, weight: '700', fill: COL.red });
  txt('11:30', 871, 820, { size: 92, font: FONT.sub, fill: COL.red });
  txt('Kleinbus', 871, 920, { size: 36, font: FONT.print, weight: '600', fill: INK });
  c.restore();
  rr(470, 1100, 140, 140, 4); fs('#2a2e36', 6); rr(320, 1230, 440, 40, 10); fs('#2a2e36', 6);
  c.fillStyle = '#7a5236'; c.fillRect(0, 1270, W, 700); seg(0, 1270, W, 1270, 6);
  rr(200, 1340, 640, 130, 14); fs('#3a3f4a', 6); for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { rr(222 + i * 50, 1356 + r * 36, 40, 28, 5); fs('#565c69', 3); }
  c.restore();
  zackHand(S, { x: 250 + wob(t, 45) * 6, y: 1800, size: 400, rot: -0.1 + wob(t, 46) * 0.03 });
}

// ---------------------------------------------------------------- Voss packt Emil
export function sceneGrab(S, o = {}) {
  const t = S.t, Q = S.Q, t0 = Q.grab;
  office(t);
  const g = ease(ramp(t, t0 - 0.05, t0 + 0.35));
  person(CAST.VOSS, { x: lerp(980, 720, g), y: 1840, s: 1.32, mood: 'sinister', blink: false, armL: 'down', armR: 'down' });
  const jolt = Math.sin(ramp(t, t0 + 0.25, t0 + 0.55) * Math.PI) * 18;
  person(CAST.EMIL, { x: 430 - jolt, y: 1800, s: 1.2, mood: 'scared', talk: S.talk('EMIL'), blink: S.blink(17), look: [-0.6, 0], armL: 'down', armR: 'down', lean: -jolt * 0.002 });
  if (g > 0.6) { // Hand auf Emils Schulter
    const hx = 590 - jolt, hy = 1090;
    c.beginPath(); c.moveTo(hx + 150, hy + 30); c.lineTo(hx + 20, hy); c.lineWidth = 70; c.strokeStyle = INK; c.lineCap = 'round'; c.stroke(); c.lineWidth = 58; c.strokeStyle = CAST.VOSS.top; c.stroke();
    for (let i = 0; i < 4; i++) { rr(hx - 44 + i * 22, hy - 10, 22, 60, 10); fs(CAST.VOSS.skin, 5); }
    ell(hx, hy - 6, 40, 34); fs(CAST.VOSS.skin, 6);
  }
  zackHand(S, { x: 250 + wob(t, 47) * 8, y: 1800, size: 380, rot: -0.1 + wob(t, 48) * 0.04 });
}

// ---------------------------------------------------------------- Blick nach unten: Zack ganz nah
export function sceneZackClose(S, o = {}) {
  const t = S.t;
  c.fillStyle = '#5d7c62'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 10; i++) seg(0, i * 220 + 40, W, i * 220, 3, 'rgba(0,0,0,.06)');
  ell(330, 300, 150, 80, 0.2); fs('#2a2228', 6); ell(760, 290, 150, 80, -0.2); fs('#2a2228', 6);
  rr(220, -100, 220, 360, 60); fs('#3f5a85', 6); rr(640, -100, 220, 360, 60); fs('#3f5a85', 6);
  const z = 1 + ramp(t, S.Q.tilt, S.Q.tilt + 1.4) * 0.08;
  c.save(); c.translate(540, 1100); c.scale(z, z); c.translate(-540, -1100);
  zackHand(S, { x: 540, y: 1560, size: 820, rot: -0.04 + wob(t, 49) * 0.01, from: [300, H + 400] });
  c.restore();
  vignette(0.55);
}

// ---------------------------------------------------------------- Schlussbild: Frage 8 + Hinweis
export function sceneEnd(S, o = {}) {
  const t = S.t, Q = S.Q, t0 = Q.end;
  c.fillStyle = '#272b34'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) seg(0, 120 + i * 230, W, 90 + i * 230, 3, 'rgba(255,255,255,.035)');
  const pop = easeOut(ramp(t, t0, t0 + 0.4));
  c.save(); c.translate(530, 660 + (1 - pop) * 60); c.rotate(-0.015);
  c.save(); c.globalAlpha *= 0.3; rr(-410, -458, 840, 940, 8); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(-420, -470, 840, 940, 8); fs('#fcfbf6', 6);
  c.save(); c.globalAlpha = 0.5; for (let x = -400; x < 420; x += 40) seg(x, -450, x, 450, 1.5, '#cfd8e6'); for (let y = -450; y < 460; y += 40) seg(-410, y, 410, y, 1.5, '#cfd8e6'); c.restore();
  txt('PRÜFUNG – KLASSE 9B', -380, -410, { size: 46, font: FONT.print, weight: '700', fill: INK, align: 'left' });
  txt('Name: Leo Berger', -380, -362, { size: 28, font: FONT.print, weight: '600', fill: '#4b5563', align: 'left' });
  c.save(); c.translate(296, -392); c.rotate(0.18); ell(0, 0, 92, 56); fs(null, 7, COL.red); txt('TEIL 1', 0, 4, { size: 48, font: FONT.sub, fill: COL.red }); c.restore();
  ['6. Wo versteckt ihr den Ersatzschlüssel?', '7. Wann fahrt ihr in den Urlaub?'].forEach((q, i) => txt(q, -380, -300 + i * 44, { size: 28, font: FONT.print, weight: '600', fill: '#9aa1ad', align: 'left' }));
  const w1 = ramp(t, t0 + 0.25, t0 + 1.0);
  c.save(); c.beginPath(); c.rect(-420, -230, 840 * w1, 200); c.clip();
  txt('8. WAS WÜRDEST', -380, -175, { size: 92, font: FONT.hand, weight: '700', fill: COL.red, align: 'left' });
  txt('DU TUN?', -300, -88, { size: 92, font: FONT.hand, weight: '700', fill: COL.red, align: 'left' });
  c.restore();
  const w2 = ramp(t, t0 + 0.9, t0 + 1.3), w3 = ramp(t, t0 + 1.2, t0 + 1.6);
  c.save(); c.globalAlpha = w2;
  rr(-370, 6, 70, 70, 8); fs('#fff', 6, COL.green);
  txt('Papa finden', -270, 44, { size: 76, font: FONT.hand, weight: '700', fill: COL.green, align: 'left' });
  txt('(Emil retten)', -268, 104, { size: 40, font: FONT.hand, weight: '700', fill: '#4b5563', align: 'left' });
  c.restore();
  c.save(); c.globalAlpha = w3;
  txt('ODER', 0, 176, { size: 48, font: FONT.sub, fill: COL.red });
  rr(-370, 226, 70, 70, 8); fs('#fff', 6, COL.blue);
  txt('Schweigen', -270, 264, { size: 76, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left' });
  txt('(Papa schützen)', -268, 324, { size: 40, font: FONT.hand, weight: '700', fill: '#4b5563', align: 'left' });
  txt('Schreib’s in die Kommentare!', 0, 410, { size: 52, font: FONT.hand, weight: '700', fill: INK });
  c.restore();
  c.restore();
  // Zack steht unten links auf dem Tisch und spricht
  S.zack({ ...S.zackState, x: 185, y: 1548, size: 330, rot: wob(t, 51) * 0.03 });
  // P.S. – Hinweis zur nächsten Folge
  const ps = easeOut(ramp(t, Q.ps, Q.ps + 0.45));
  if (ps > 0) {
    c.save(); c.globalAlpha = ps; c.translate(628, 1282 + (1 - ps) * 40); c.rotate(0.02);
    c.save(); c.globalAlpha *= 0.3; rr(-290, -152, 600, 330, 10); c.fillStyle = '#000'; c.fill(); c.restore();
    rr(-300, -165, 600, 330, 10); fs('#fff6c9', 5);
    const lines = ['Übrigens: Bei jeweils 100 neuen', 'Nutzern auf §deinehandschrift.com§', 'kommt eine neue Folge! Probier die', 'Website aus und hilf uns, die', 'Geschichte weiterzuerzählen.'];
    lines.forEach((ln, i) => {
      const y = -110 + i * 56;
      if (ln.includes('§')) {
        const [a, b] = ln.split('§');
        const wa = wrapW(a, 44);
        const wb = wrapW(b, 48);
        c.save(); c.globalAlpha *= 0.85; rr(-272 + wa - 6, y - 26, wb + 12, 52, 8); c.fillStyle = COL.yellow; c.fill(); c.restore();
        txt(a, -272, y, { size: 44, font: FONT.hand, weight: '700', fill: INK, align: 'left' });
        txt(b, -272 + wa, y, { size: 48, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left' });
      } else txt(ln, -272, y, { size: 44, font: FONT.hand, weight: '700', fill: INK, align: 'left' });
    });
    c.restore();
  }
}
function wrapW(s, size) { c.font = `700 ${size}px ${FONT.hand}`; return c.measureText(s).width; }

// ---------------------------------------------------------------- Titel
export function titleCard(t, t0, t1) {
  const a = easeBack(ramp(t, t0, t0 + 0.4)), out = ramp(t, t1 - 0.35, t1);
  if (out >= 1) return;
  c.save(); c.globalAlpha = 1 - out; c.translate(520, 380 - easeIn(out) * 60); c.rotate(-0.025); c.scale(0.8 + 0.2 * a, 0.8 + 0.2 * a);
  c.save(); c.globalAlpha *= 0.25; rr(-366, -114, 740, 240, 10); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(-376, -124, 740, 240, 10); fs('#fbfaf5', 6);
  c.save(); c.globalAlpha = 0.45; for (let x = -360; x < 360; x += 34) seg(x, -120, x, 112, 1.5, '#cfd8e6'); c.restore();
  txt('SCHREIB DEN', -40, -44, { size: 92, font: FONT.sub, fill: INK, spacing: 2 });
  txt('TEST NICHT', -40, 56, { size: 92, font: FONT.sub, fill: INK, spacing: 2 });
  const st = easeBack(ramp(t, t0 + 0.45, t0 + 0.7));
  if (st > 0) { c.save(); c.translate(270, 60); c.rotate(0.2); c.scale(1.6 - 0.6 * st, 1.6 - 0.6 * st); c.globalAlpha *= clamp(st * 2); ell(0, 0, 88, 54); fs('rgba(255,255,255,.6)', 7, COL.red); txt('TEIL 1', 0, 4, { size: 46, font: FONT.sub, fill: COL.red }); c.restore(); }
  c.restore();
}
