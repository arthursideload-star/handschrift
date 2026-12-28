// 2D-Einblendungen über dem 3D-Bild: Zack (exakt aus dem SVG-Rig, flach, ohne Effekte), Untertitel,
// Regel-Zettel, Titel, Schlusskarte mit Frage, P.S.-Hinweis und „ZACK!“.
import { bind, W, H, INK, COL, FONT, clamp, lerp, ease, easeOut, easeIn, easeBack, ramp, wob, txt, measure, wrap, rr, ell, fs, seg, ruleCard } from '../render/lib.js';
import { zackSVG, tipOf, ZACK_VIEW } from '../render/zack-figur.js';

let c;
export function initOverlay(ctx) { c = ctx; bind(ctx); }

export const RULES = [
  'Beantworte KEINE Frage ehrlich.',
  'Pass auf, wer zuerst fertig ist.',
  'Diese Prüfung gibt es nur in EINEM Raum. In DEINEM.',
  'Voss arbeitet NICHT an dieser Schule.',
  'Dein Vater hat das herausgefunden. Darum bist du in dieser Klasse.',
];

// ---------------------------------------------------------------- Zack
const ZCACHE = new Map();
let PENDING = new Set();
const zkey = (o) => JSON.stringify([o.pose, o.face, !!o.blink, o.look || [0, 0], o.ptr ?? null, !!o.trail, !!o.shadow]);
/** Zack zeichnen. (x, y) = Stiftspitze, size = Breite der 240er-Bildfläche in px. */
export function drawZack(o) {
  const key = zkey(o);
  const img = ZCACHE.get(key);
  if (!img) { PENDING.add(key); return false; }
  if (!(img instanceof Image)) return false;
  const pose = o.pose || 'hero', k = o.size / ZACK_VIEW;
  const [tx, ty] = tipOf(pose);
  c.save(); c.globalAlpha = o.alpha ?? 1; c.translate(o.x, o.y); c.rotate(o.rot || 0); c.scale(o.sx ?? 1, o.sy ?? 1);
  c.drawImage(img, -tx * k, -ty * k, o.size, o.size);
  c.restore();
  return true;
}
export async function loadPending() {
  const jobs = [];
  for (const key of PENDING) {
    if (ZCACHE.has(key)) continue;
    const [pose, face, blink, look, ptr, trail, shadow] = JSON.parse(key);
    const svg = zackSVG({ pose, face, blink, look, ptr: ptr ?? undefined, trail, shadow, px: 900 });
    const im = new Image(); ZCACHE.set(key, 'lädt');
    jobs.push(new Promise((ok) => { im.onload = () => { ZCACHE.set(key, im); ok(); }; im.onerror = () => { console.error('Zack-Bild fehlt', key); ok(); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }));
  }
  PENDING = new Set();
  await Promise.all(jobs);
}
export const hasPending = () => PENDING.size > 0;

/** Zickzack-Spur hinter Zack, wenn er sich bewegt (sein Markenzeichen). pts: Liste vergangener Spitzen-Positionen. */
export function trail(pts, a = 1) {
  if (pts.length < 2) return;
  c.save(); c.globalAlpha = a; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  pts.forEach(([x, y], i) => { const s = (i % 2 ? -1 : 1) * 14; if (i === 0) c.moveTo(x, y); else c.lineTo(x, y + s); });
  c.lineWidth = 9; c.strokeStyle = COL.blue; c.stroke();
  c.restore();
}

// ---------------------------------------------------------------- Untertitel
function lineWords(VO, Q, id) {
  // „…“ zählt nicht als Wort (Zeitstempel), wird aber ans vorige Wort gehängt, damit die Pause sichtbar bleibt
  const v = VO[id], words = [];
  for (const w of v.text.replace(/…/g, ' … ').split(/\s+/)) { if (!w) continue; if (w === '…') { if (words.length) words[words.length - 1] += '…'; } else words.push(w); }
  let times;
  if (v.words.length === words.length) times = v.words.map((w) => w[1]);
  else {
    const tot = words.reduce((a, w) => a + w.length + 1, 0); let acc = 0; const d = v.words.length ? v.words[v.words.length - 1][2] : v.dur;
    times = words.map((w) => { const s = acc / tot * d; acc += w.length + 1; return s; });
  }
  return words.map((w, i) => ({ w, t: Q[id].start + times[i] }));
}
export { lineWords };
function lastWord(ws, t) { let r = null; for (const w of ws) if (t >= w.t - 0.02) r = w; return r; }
export function subtitles(t, VO, Q, cy = 1150) {
  let cur = null;
  for (const id of Object.keys(VO)) { const q = Q[id]; if (q && t >= q.start - 0.04 && t < q.end + 0.2) cur = id; }
  if (!cur) return;
  const words = lineWords(VO, Q, cur);
  const chunks = []; let ch = [];
  words.forEach((w, i) => { ch.push(w); if (/[.?!]$/.test(w.w) && i < words.length - 1 && ch.length > 1) { chunks.push(ch); ch = []; } });
  if (ch.length) chunks.push(ch);
  let k = 0; chunks.forEach((cc, i) => { if (t >= cc[0].t - 0.05) k = i; });
  const show = chunks[k];
  const size = 70, maxW = 820, lh = 86, cx = 520;
  const lines = []; let ln = [];
  for (const w of show) { const test = [...ln, w].map((x) => x.w.toUpperCase()).join(' '); if (measure(test, size) > maxW && ln.length) { lines.push(ln); ln = [w]; } else ln.push(w); }
  if (ln.length) lines.push(ln);
  const pop = easeOut(ramp(t, show[0].t - 0.05, show[0].t + 0.1));
  const lw = lastWord(show, t);
  lines.forEach((L, li) => {
    const y = cy + (li - (lines.length - 1) / 2) * lh;
    const s = L.map((x) => x.w.toUpperCase()).join(' '); let x = cx - measure(s, size) / 2;
    for (const w of L) {
      const ws = w.w.toUpperCase(); const ww = measure(ws, size);
      const on = t >= w.t - 0.02;
      txt(ws, x + ww / 2, y + (1 - pop) * 16, { size, fill: on ? (lw === w ? COL.yellow : '#fff') : 'rgba(255,255,255,0.92)', stroke: INK, lw: 15, alpha: 0.4 + 0.6 * pop });
      x += ww + measure(' ', size);
    }
  });
}

// ---------------------------------------------------------------- Titel
export function titleCard(t, t0, t1) {
  const a = easeBack(ramp(t, t0, t0 + 0.4)), out = ramp(t, t1 - 0.35, t1);
  if (a <= 0 || out >= 1) return;
  c.save(); c.globalAlpha = 1 - out; c.translate(520, 330 - easeIn(out) * 60); c.rotate(-0.025); c.scale(0.8 + 0.2 * a, 0.8 + 0.2 * a);
  c.save(); c.globalAlpha *= 0.25; rr(-366, -114, 740, 240, 10); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(-376, -124, 740, 240, 10); fs('#fbfaf5', 6);
  c.save(); c.globalAlpha *= 0.45; for (let x = -360; x < 360; x += 34) seg(x, -120, x, 112, 1.5, '#cfd8e6'); c.restore();
  txt('SCHREIB DEN', -40, -44, { size: 92, font: FONT.sub, fill: INK, spacing: 2 });
  txt('TEST NICHT', -40, 56, { size: 92, font: FONT.sub, fill: INK, spacing: 2 });
  const st = easeBack(ramp(t, t0 + 0.45, t0 + 0.7));
  if (st > 0) { c.save(); c.translate(270, 60); c.rotate(0.2); c.scale(1.6 - 0.6 * st, 1.6 - 0.6 * st); c.globalAlpha *= clamp(st * 2); ell(0, 0, 88, 54); fs('rgba(255,255,255,.6)', 7, COL.red); txt('TEIL 1', 0, 4, { size: 46, font: FONT.sub, fill: COL.red }); c.restore(); }
  c.restore();
}

// ---------------------------------------------------------------- Regel-Zettel oben
export function rules(t, starts, ends) {
  for (let k = 0; k < 5; k++) ruleCard(k + 1, RULES[k], t, starts[k] + 0.02, ends[k], k === 4 ? 200 : 214);
}

// ---------------------------------------------------------------- Schluss: Frage an die Zuschauer, P.S., ZACK!
function wW(s, size) { c.font = `700 ${size}px ${FONT.hand}`; return c.measureText(s).width; }
export function endCard(t, t0, tPs, tFin, bg) {
  if (t < t0 - 0.4) return;
  const u = ramp(t, t0 - 0.4, t0);
  // dunkler Grund über dem eingefrorenen Bild
  c.save(); c.globalAlpha = 0.82 * u; c.fillStyle = '#1b1f29'; c.fillRect(0, 0, W, H); c.restore();
  if (t < t0) return;
  const pop = easeOut(ramp(t, t0, t0 + 0.4));
  c.save(); c.translate(540, 640 + (1 - pop) * 70); c.rotate(-0.015); c.globalAlpha = pop;
  c.save(); c.globalAlpha *= 0.3; rr(-410, -448, 840, 900, 8); c.fillStyle = '#000'; c.fill(); c.restore();
  rr(-420, -460, 840, 900, 8); fs('#fcfbf6', 6);
  c.save(); c.globalAlpha *= 0.5; for (let x = -400; x < 420; x += 40) seg(x, -440, x, 430, 1.5, '#cfd8e6'); for (let y = -440; y < 440; y += 40) seg(-410, y, 410, y, 1.5, '#cfd8e6'); c.restore();
  txt('PRÜFUNG – KLASSE 10B', -380, -400, { size: 46, font: FONT.print, weight: '700', fill: INK, align: 'left' });
  txt('Name: Leo Berger', -380, -352, { size: 28, font: FONT.print, weight: '600', fill: '#4b5563', align: 'left' });
  c.save(); c.translate(296, -382); c.rotate(0.18); ell(0, 0, 92, 56); fs(null, 7, COL.red); txt('TEIL 1', 0, 4, { size: 48, font: FONT.sub, fill: COL.red }); c.restore();
  ['4. Wann ist deine Mutter allein zu Hause?', '5. Wie lautet Mamas Handy-PIN?'].forEach((q, i) => txt(q, -380, -290 + i * 44, { size: 28, font: FONT.print, weight: '600', fill: '#9aa1ad', align: 'left' }));
  const w1 = ramp(t, t0 + 0.25, t0 + 1.0);
  c.save(); c.beginPath(); c.rect(-420, -222, 840 * w1, 200); c.clip();
  txt('6. WAS WÜRDEST', -380, -165, { size: 92, font: FONT.hand, weight: '700', fill: COL.red, align: 'left' });
  txt('DU TUN?', -300, -78, { size: 92, font: FONT.hand, weight: '700', fill: COL.red, align: 'left' });
  c.restore();
  const w2 = ramp(t, t0 + 0.9, t0 + 1.3), w3 = ramp(t, t0 + 1.2, t0 + 1.6);
  c.save(); c.globalAlpha *= w2;
  rr(-370, 16, 70, 70, 8); fs('#fff', 6, COL.green);
  txt('Papa anrufen', -270, 54, { size: 74, font: FONT.hand, weight: '700', fill: COL.green, align: 'left' });
  txt('(Emil retten)', -268, 112, { size: 40, font: FONT.hand, weight: '700', fill: '#4b5563', align: 'left' });
  c.restore();
  c.save(); c.globalAlpha *= w3;
  txt('ODER', 0, 182, { size: 48, font: FONT.sub, fill: COL.red });
  rr(-370, 230, 70, 70, 8); fs('#fff', 6, COL.blue);
  txt('Nicht anrufen', -270, 268, { size: 74, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left' });
  txt('(Papa schützen)', -268, 326, { size: 40, font: FONT.hand, weight: '700', fill: '#4b5563', align: 'left' });
  txt('Schreib’s in die Kommentare!', 0, 402, { size: 52, font: FONT.hand, weight: '700', fill: INK });
  c.restore();
  c.restore();
  // P.S. – kleiner Zettel unten rechts
  const ps = easeOut(ramp(t, tPs, tPs + 0.45));
  if (ps > 0) {
    c.save(); c.globalAlpha = ps; c.translate(640, 1300 + (1 - ps) * 40); c.rotate(0.02);
    c.save(); c.globalAlpha *= 0.3; rr(-290, -152, 600, 330, 10); c.fillStyle = '#000'; c.fill(); c.restore();
    rr(-300, -165, 600, 330, 10); fs('#fff6c9', 5);
    const lines = ['Übrigens: Bei jeweils 100 neuen', 'Nutzern auf §deinehandschrift.com§', 'kommt eine neue Folge! Probier die', 'Website aus und hilf uns, die', 'Geschichte weiterzuerzählen.'];
    lines.forEach((ln, i) => {
      const y = -110 + i * 56;
      if (ln.includes('§')) {
        const [a, b] = ln.split('§');
        const wa = wW(a, 44), wb = wW(b, 48);
        c.save(); c.globalAlpha *= 0.85; rr(-272 + wa - 6, y - 26, wb + 12, 52, 8); c.fillStyle = COL.yellow; c.fill(); c.restore();
        txt(a, -272, y, { size: 44, font: FONT.hand, weight: '700', fill: INK, align: 'left' });
        txt(b, -272 + wa, y, { size: 48, font: FONT.hand, weight: '700', fill: COL.blue, align: 'left' });
      } else txt(ln, -272, y, { size: 44, font: FONT.hand, weight: '700', fill: INK, align: 'left' });
    });
    c.restore();
  }
  // ZACK! ganz am Ende
  const z = easeBack(ramp(t, tFin - 0.85, tFin - 0.6));
  if (z > 0) {
    c.save(); c.translate(560, 1640); c.rotate(-0.08); c.scale(0.6 + 0.4 * z, 0.6 + 0.4 * z); c.globalAlpha = clamp(z * 2);
    txt('ZACK!', 0, 0, { size: 150, font: FONT.sub, fill: COL.yellow, stroke: INK, lw: 18, spacing: 4 });
    c.restore();
  }
}

/** kurzer Blitz/Abdunkeln über allem (für Übergänge) */
export function fadeBlack(a) { if (a <= 0) return; c.save(); c.globalAlpha = clamp(a); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.restore(); }
