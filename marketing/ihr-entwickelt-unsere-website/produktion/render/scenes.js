// TikTok „Deinehandschrift.com wird jetzt eure Website!“ – alle Szenen.
// Gleicher Novaire-Baukasten wie marketing/abstimmung-notizen-darkmode (lib.js unverändert übernommen).
// Jede Zeit hängt an einem Wort der Sprachaufnahme (data/vo.json, aus Fish-ASR), damit Bild und Stimme synchron sind.
import {
  W, H, EMO, C, G, clamp, lerp, inv, easeOut, easeIn, easeInOut, pop, rng, noise1, shake, font,
  rrect, glow, wordLine, text, sticker, tag, chip, card, phone, statusBar, tap, flash, streak, sparkle, fadeBottom,
} from './lib.js';

let A, P;
const T = {};
export const CUES = [];
export const SUBS = [];
const wt = (k, i) => P[k].words[i].t0;
const we = (k, i) => P[k].words[i].t1;
const cue = (t, type, gain = 1) => CUES.push({ t: Math.round(t * 1000) / 1000, type, gain });

// Schreibweise pro Wort der Aufnahme ('' = mit dem Wort davor zusammengelegt). Für die SRT-Datei.
const DISPLAY = {
  p1: 'deinehandschrift.com||wird|jetzt|eure|Website!',
  p2: 'Wir|entwickeln|sie|ab|jetzt|mit|euch|weiter.|Neue|Funktionen|haben|wir|schon|im|Kopf.|Aber|ihr|dürft|auch|komplett|eigene|Ideen|vorschlagen.|Einfach|in|die|Kommentare!',
  p3: 'Gemeinsam|machen|wir|sie|zu|eurer|persönlichen|Lieblings-App.|',
  p4: 'Und|das|Beste:|Wer|die|beste|Idee|hat,|bekommt|ein|eigenes|Maskottchen|auf|unserer|Website.|Wie|es|aussieht,|entscheidest|du!',
  p5: 'Also|los:|Schreibt|eure|Idee|jetzt|in|die|Kommentare!',
};
const GOLD = ['#fff3c4', '#f5c542', '#ffb547'];
const GOLD_GLOW = 'rgba(245,197,66,0.95)';
const AVATARS = [['😀', '#3651d6'], ['🤓', '#7c5cf0'], ['😎', '#22b35b'], ['🥳', '#c75a95'], ['🤩', '#e0a526'], ['😍', '#e5868f'], ['🧐', '#2b8fcb'], ['😄', '#9a5cf0']];

export function init(assets, vo) {
  A = assets;
  A.top = {};
  for (const k of ['landingL']) {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const g = c.getContext('2d'); g.drawImage(A[k], 30, 6, 1, 1, 0, 0, 1, 1);
    const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
    A.top[k] = { bg: `rgb(${r},${gg},${b})`, fg: r + gg + b > 380 ? '#111' : '#f2f2f2' };
  }
  P = Object.fromEntries(vo.parts.map((p) => [p.key, p]));
  T.dur = vo.dur;
  T.s2 = wt('p2', 0) - 0.12;
  T.s3 = wt('p3', 0) - 0.13;
  T.s4 = wt('p4', 0) - 0.15;
  T.s5 = wt('p5', 0) - 0.16;
  T.end = we('p5', 8) + 0.02;
  T.stick = wt('p1', 4);
  T.reveal = wt('p4', 11);
  // Takt der Musik (sound.py rechnet genauso): Sticker „eure Website!“ und Enthüllung des Maskottchens liegen auf Taktanfängen,
  // „ZACK!“ auf dem ersten Taktanfang nach dem letzten Wort.
  const nb = Math.max(1, Math.round((T.reveal - T.stick) / 1.875));
  T.bar = (T.reveal - T.stick) / nb;
  T.zack = T.stick + Math.ceil((we('p5', 8) + 0.27 - T.stick) / T.bar) * T.bar;
  // Unterabschnitte
  T.p2b = wt('p2', 8) - 0.12; T.p2c = wt('p2', 15) - 0.12; T.p2d = wt('p2', 23) - 0.12;
  T.p4b = wt('p4', 3) - 0.1; T.web = wt('p4', 12) - 0.06; T.p4c = wt('p4', 15) - 0.1;
  T.type = [wt('p2', 24), wt('p2', 26) + 0.2];
  T.send = wt('p2', 26) + 0.3;
  T.taps = [wt('p4', 15) + 0.1, (wt('p4', 17) + wt('p4', 18)) / 2, wt('p4', 18) + 0.08, wt('p4', 19), we('p4', 19) + 0.12];
  buildSubs();
  buildCues();
}

// ------------------------------------------------------------------ Untertitel-Daten (für final/untertitel.srt).
// Im Bild steht jeder Satz groß Wort für Wort (wie bei Novaire), daher keine zusätzliche Untertitelzeile.
function buildSubs() {
  for (const p of Object.values(P)) {
    const toks = DISPLAY[p.key].split('|');
    if (toks.length !== p.words.length) throw new Error(`Untertitel ${p.key}: ${toks.length} Wörter, Aufnahme ${p.words.length}`);
    const ws = [];
    toks.forEach((tk, i) => {
      if (tk === '') { ws[ws.length - 1].t1 = p.words[i].t1; return; }
      ws.push({ w: tk, t0: p.words[i].t0, t1: p.words[i].t1 });
    });
    let cur = [];
    const flush = () => { if (cur.length) SUBS.push({ part: p.key, t0: cur[0].t0, t1: cur[cur.length - 1].t1, words: cur }); cur = []; };
    for (const w of ws) {
      const len = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
      if (cur.length && (cur.length >= 3 || len > 20)) flush();
      cur.push(w);
      if (/[.,:!?]$/.test(w.w)) flush();
    }
    flush();
  }
}

// ------------------------------------------------------------------ Bühne
const SECTIONS = () => [[0, 'EURE', '#3651d6'], [T.s2, 'WIR', '#3651d6'], [T.p2b, 'IDEEN', '#7c5cf0'], [T.p2c, 'DEINE', '#c9a227'],
  [T.p2d, 'IHR', '#3651d6'], [T.s3, 'APP', '#c75a95'], [T.s4, 'PREIS', '#c9a227'], [T.p4c, 'DU', '#c9a227'], [T.s5, 'JETZT', '#3651d6']];
let gridPat = null;
function stage(ctx, t) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const secs = SECTIONS();
  let i = 0; for (let j = 0; j < secs.length; j++) if (t >= secs[j][0]) i = j;
  const [s0, word, tint] = secs[i];
  const prev = i > 0 ? secs[i - 1] : null;
  const k = easeOut(clamp((t - s0) / 0.35));
  const g = ctx.createRadialGradient(540, 820, 0, 540, 820, 1150);
  g.addColorStop(0, 'rgba(30,38,78,0.95)'); g.addColorStop(1, 'rgba(9,12,23,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (prev && k < 1) glow(ctx, 540, 760, 900, prev[2], 0.16 * (1 - k));
  glow(ctx, 540, 760, 900, tint, 0.16 * k);
  if (!gridPat) {
    const c = document.createElement('canvas'); c.width = c.height = 60;
    const g2 = c.getContext('2d'); g2.strokeStyle = 'rgba(150,170,255,0.055)'; g2.lineWidth = 1.5;
    g2.beginPath(); g2.moveTo(0.5, 0); g2.lineTo(0.5, 60); g2.moveTo(0, 0.5); g2.lineTo(60, 0.5); g2.stroke();
    gridPat = ctx.createPattern(c, 'repeat');
  }
  ctx.save(); ctx.fillStyle = gridPat; ctx.translate(0, (t * 6) % 60); ctx.fillRect(0, -60, W, H + 60); ctx.restore();
  // Riesige Konturschrift dahinter (auf höchstens 1250 px Breite)
  const outline = (w, a, s) => {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(540, 1000); ctx.scale(s, s);
    let fs = w.length > 2 ? 470 : 640;
    ctx.font = font(900, fs); ctx.letterSpacing = '-10px';
    const mw = ctx.measureText(w).width;
    if (mw > 1250) { fs *= 1250 / mw; ctx.font = font(900, fs); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.085)';
    ctx.strokeText(w, 0, 0);
    ctx.restore();
  };
  if (prev && k < 1) outline(prev[1], 1 - k, 1.04);
  outline(word, k, 1 + 0.03 * clamp((t - s0) / 8));
  const r = rng(7);
  ctx.save();
  for (let n = 0; n < 28; n++) {
    const x0 = r() * W, sp = 12 + r() * 30, ph = r() * 10;
    const y = H - ((t * sp + r() * H) % (H + 100));
    const a = 0.10 + 0.12 * (0.5 + 0.5 * Math.sin(t * 1.3 + ph));
    ctx.fillStyle = `rgba(190,205,255,${a})`;
    ctx.beginPath(); ctx.arc(x0 + noise1(t * 0.3 + n, 3) * 30, y, 1.5 + r() * 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // „Und das Beste:“ – Bühne kurz dunkler, dann goldener Schimmer bis zum Ende des Preis-Teils
  const dim = clamp((t - T.s4) / 0.25) * (1 - clamp((t - (T.reveal - 0.05)) / 0.3));
  if (dim > 0) { ctx.fillStyle = `rgba(0,0,0,${0.35 * dim})`; ctx.fillRect(0, 0, W, H); }
  const gold = clamp((t - T.reveal) / 0.3) * (1 - clamp((t - (T.s5 - 0.2)) / 0.3));
  if (gold > 0) {
    const r2 = rng(23);
    for (let n = 0; n < 18; n++) {
      const x = 60 + r2() * 960, y = 160 + r2() * 1100, ph = r2() * 6;
      sparkle(ctx, x, y, 4 + r2() * 7, '#ffe7a0', 0, gold * (0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3 + ph))));
    }
  }
  const v = ctx.createRadialGradient(540, 860, 450, 540, 860, 1250);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

// ------------------------------------------------------------------ Zack (nur Zack, unten links, eine Pose pro Teil)
const zcache = {};
function zackSticker(img, size) {
  const key = img.src + size;
  if (zcache[key]) return zcache[key];
  const pad = 14, n = size + pad * 2;
  const base = document.createElement('canvas'); base.width = base.height = n;
  const b = base.getContext('2d'); b.drawImage(img, pad, pad, size, size);
  const sil = document.createElement('canvas'); sil.width = sil.height = n;
  const s = sil.getContext('2d');
  const d = b.getImageData(0, 0, n, n);
  for (let i = 0; i < d.data.length; i += 4) { const on = d.data[i + 3] > 128; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = on ? 255 : 0; }
  s.putImageData(d, 0, 0);
  const out = document.createElement('canvas'); out.width = out.height = n;
  const o = out.getContext('2d');
  for (let a = 0; a < 16; a++) o.drawImage(sil, Math.cos(a / 16 * Math.PI * 2) * 7, Math.sin(a / 16 * Math.PI * 2) * 7);
  o.drawImage(base, 0, 0);
  return (zcache[key] = { c: out, pad });
}
function zack(ctx, t) {
  const poses = [[0.25, A.zwinken], [T.s2 + 0.05, A.zzeigen], [T.s3 + 0.05, A.zhero], [T.s4 + 0.05, A.zstaunen], [T.s5 + 0.05, A.zjubeln]];
  let i = -1; for (let j = 0; j < poses.length; j++) if (t >= poses[j][0]) i = j;
  if (i < 0) return;
  const [t0, img] = poses[i];
  const k = pop(t, t0, 0.42, 2.4);
  const s = i === 0 ? k : lerp(0.8, 1, k);
  const size = 230, cx = 150, bottom = 1445;
  let jump = 0;
  if (t > T.zack) jump = -Math.abs(Math.sin((t - T.zack) * 7)) * 40 * Math.exp(-(t - T.zack) * 1.6);
  const bob = Math.sin(t * 2.4) * 5 + jump;
  const z = zackSticker(img, size);
  glow(ctx, cx, bottom - 110, 190, 'rgba(111,138,240,0.35)', clamp(k));
  ctx.save();
  ctx.translate(cx, bottom + bob); ctx.rotate(Math.sin(t * 1.7) * 0.025); ctx.scale(s, s);
  ctx.drawImage(z.c, -size / 2 - z.pad, -size - z.pad);
  ctx.restore();
}

// ------------------------------------------------------------------ Hilfen
function group(ctx, t, a, b, fn, { din = 0, dout = 0.2, blurOut = 24, scaleOut = 1.06, cx = W / 2, cy = 760 } = {}) {
  if (t < a || t > b + dout) return;
  const o = easeIn(clamp((t - b) / dout));
  const i = din ? easeOut(clamp((t - a) / din)) : 1;
  ctx.save();
  ctx.globalAlpha = (1 - o) * i;
  const s = 1 + (scaleOut - 1) * o;
  if (s !== 1) { ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); }
  G.blur = o * blurOut;
  if (G.blur > 0.4) ctx.filter = `blur(${G.blur.toFixed(1)}px)`;
  fn(ctx);
  ctx.restore();
  G.blur = 0;
}
function appear(ctx, t, t0, cx, cy, fn, { d = 0.32, from = 0.86, rise = 40 } = {}) {
  if (t < t0) return;
  const p = clamp((t - t0) / d);
  const e = easeOut(p), s = lerp(from, 1, pop(t, t0, d + 0.08, 1.6));
  ctx.save();
  ctx.globalAlpha *= e;
  const b = (1 - e) * 14 + G.blur;
  if (b > 0.4) ctx.filter = `blur(${b.toFixed(1)}px)`;
  ctx.translate(cx, cy + (1 - e) * rise); ctx.scale(s, s); ctx.translate(-cx, -cy);
  fn(ctx);
  ctx.restore();
}
const words = (k, from, list) => list.map((w, i) => (typeof w === 'string' ? { w, t: wt(k, from + i) } : { ...w, t: w.t ?? wt(k, from + i) }));
const GREY = { size: 62, weight: 800, color: '#a7afc8', shadow: 0 };
function slam(ctx, t, t0, str, cx, cy, opts = {}) {
  if (t < t0) return;
  const k = clamp((t - t0) / 0.18);
  sticker(ctx, str, cx, cy, { ...opts, scale: lerp(1.8, 1, easeOut(k)) * (opts.scale ?? 1), alpha: clamp(k * 3) });
}
function logoTile(ctx, cx, cy, s, glowA = 0.6) {
  glow(ctx, cx, cy, s * 1.3, 'rgba(77,107,255,0.6)', glowA);
  ctx.save(); rrect(ctx, cx - s / 2, cy - s / 2, s, s, s * 0.235); ctx.clip(); ctx.drawImage(A.logo, cx - s / 2, cy - s / 2, s, s); ctx.restore();
}
function urlPill(ctx, t, t0, cx, cy, size = 46) {
  appear(ctx, t, t0, cx, cy, (c) => {
    c.font = font(800, size); c.letterSpacing = '-0.5px';
    const tw = c.measureText('deinehandschrift.com').width;
    const ic = size * 1.4, w = tw + ic + size * 1.5, h = size * 2, x = cx - w / 2, y = cy - h / 2;
    card(c, x, y, w, h, { r: h / 2, glowColor: C.blueGlow, glowA: 0.55 });
    c.save(); rrect(c, x + size * 0.35, y + (h - ic) / 2, ic, ic, ic * 0.24); c.clip(); c.drawImage(A.logo, x + size * 0.35, y + (h - ic) / 2, ic, ic); c.restore();
    text(c, 'deinehandschrift.com', x + ic + size * 0.75, cy + size * 0.35, { size, weight: 800, align: 'left', ls: -0.5 });
  }, { from: 0.6 });
}
function avatar(ctx, x, y, r, i, alpha = 1) {
  if (alpha <= 0.001) return;
  const [em, col] = AVATARS[i % AVATARS.length];
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = col; ctx.shadowBlur = 30;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
  ctx.font = `${r * 1.15}px ${EMO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(em, x, y + r * 0.08);
  ctx.restore();
}
// Caveat-Notiz mit handgezeichnetem Pfeil.
function note(ctx, t, t0, t1, str, x, y, rot, arrow, color = '#e9ecf8', size = 64) {
  if (t < t0 || t > t1 + 0.25) return;
  const a = clamp((t - t0) / 0.2) * (1 - clamp((t - t1) / 0.25));
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y); ctx.rotate(rot);
  text(ctx, str, 0, 0, { size, weight: 700, fam: 'Caveat', color, align: 'center', glowColor: color === C.yellow ? 'rgba(245,197,66,0.6)' : null });
  ctx.restore();
  if (!arrow) return;
  const p = easeOut(clamp((t - t0 - 0.1) / 0.35));
  const [x0, y0, cx1, cy1, x1, y1] = arrow;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0);
  const N = 24;
  for (let i = 1; i <= N * p; i++) {
    const u = i / N;
    ctx.lineTo((1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx1 + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy1 + u * u * y1);
  }
  ctx.stroke();
  if (p > 0.95) {
    const ang = Math.atan2(y1 - cy1, x1 - cx1);
    ctx.beginPath();
    ctx.moveTo(x1 - Math.cos(ang - 0.5) * 26, y1 - Math.sin(ang - 0.5) * 26); ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - Math.cos(ang + 0.5) * 26, y1 - Math.sin(ang + 0.5) * 26);
    ctx.stroke();
  }
  ctx.restore();
}
function confetti(ctx, t, t0, x, y, { n = 80, seed = 3, power = 1, cols = ['#f5c542', '#ffffff', '#6f8af0', '#f4a3a8', '#7ee0b5', '#a58bff'] } = {}) {
  const dt = t - t0;
  if (dt < 0 || dt > 2.4) return;
  const r = rng(seed), kd = 2.4;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI / 2 + (r() - 0.5) * 2.6, sp = (700 + r() * 1100) * power;
    const dx = Math.cos(ang) * sp * (1 - Math.exp(-kd * dt)) / kd;
    const dy = Math.sin(ang) * sp * (1 - Math.exp(-kd * dt)) / kd + 520 * dt * dt;
    const rot = r() * 6 + dt * (4 + r() * 8), w = 10 + r() * 10, h = 6 + r() * 6;
    ctx.globalAlpha = 1 - clamp((dt - 1.4) / 1.0);
    ctx.save(); ctx.translate(x + dx + Math.sin(dt * 6 + i) * 12, y + dy); ctx.rotate(rot); ctx.scale(1, Math.abs(Math.cos(dt * 7 + i)) + 0.2);
    ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  ctx.restore();
}
function commentBox(ctx, t, y, str, tType, tSend) {
  card(ctx, 140, y, 800, 190, { r: 32, glowColor: C.blueGlow, glowA: 0.35 });
  const g = ctx.createLinearGradient(170, y + 30, 214, y + 74); g.addColorStop(0, C.blueL); g.addColorStop(1, C.purpleD);
  ctx.beginPath(); ctx.arc(192, y + 52, 22, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  text(ctx, 'Du · Kommentar', 228, y + 62, { size: 28, weight: 700, color: C.grey, align: 'left' });
  const n = Math.round(str.length * clamp((t - tType[0]) / (tType[1] - tType[0])));
  const s = t < tType[0] ? '' : str.slice(0, n);
  const w = s ? text(ctx, s, 176, y + 148, { size: 50, weight: 800, align: 'left', ls: -0.5 }) : 0;
  if (Math.floor(t * 2.4) % 2 === 0 || (t > tType[0] && t < tType[1])) { ctx.fillStyle = '#fff'; ctx.fillRect(180 + w, y + 108, 5, 50); }
  const sent = clamp((t - tSend) / 0.15);
  ctx.save(); ctx.shadowColor = sent > 0 ? C.green : C.blueGlow; ctx.shadowBlur = 30;
  ctx.beginPath(); ctx.arc(880, y + 134, 36, 0, Math.PI * 2); ctx.fillStyle = sent > 0 ? C.greenD : C.blue; ctx.fill(); ctx.restore();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(866, y + 118); ctx.lineTo(898, y + 134); ctx.lineTo(866, y + 150); ctx.lineTo(872, y + 134); ctx.closePath(); ctx.fill();
  tap(ctx, t, tSend, 880, y + 134);
}

// ------------------------------------------------------------------ Das Gewinner-Maskottchen (Platzhalter: der Gewinner bestimmt das Aussehen)
// Flach, dunkle Kontur, weiße Augen, weiße Handschuhe – dieselbe Machart wie Zack, aber ausdrücklich eine offene Vorlage.
const VARIANTS = [
  { body: '#5fd3a8', shade: '#3fb68b', shape: 'blob', acc: 'antenna' },
  { body: '#f4a3a8', shade: '#e5868f', shape: 'round', acc: 'ears' },
  { body: '#f5c542', shade: '#dba92a', shape: 'tall', acc: 'crown' },
  { body: '#a58bff', shade: '#8a6cf0', shape: 'blob', acc: 'horns' },
  { body: '#ff9f5a', shade: '#e9823b', shape: 'round', acc: 'leaf' },
];
function bodyPath(ctx, shape, w, h) {
  ctx.beginPath();
  if (shape === 'round') ctx.ellipse(0, -h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'tall') rrect(ctx, -w * 0.44, -h, w * 0.88, h, w * 0.36);
  else {
    ctx.moveTo(-w / 2, -h * 0.5);
    ctx.bezierCurveTo(-w / 2, -h * 1.08, w / 2, -h * 1.08, w / 2, -h * 0.5);
    ctx.lineTo(w / 2, -h * 0.16); ctx.quadraticCurveTo(w / 2, 0, w / 2 - h * 0.16, 0);
    ctx.lineTo(-w / 2 + h * 0.16, 0); ctx.quadraticCurveTo(-w / 2, 0, -w / 2, -h * 0.16);
    ctx.closePath();
  }
}
function mascot(ctx, t, cx, by, size, vi, { alpha = 1, scale = 1, rim = 0 } = {}) {
  if (alpha <= 0.001 || scale <= 0.001) return;
  const myst = vi < 0, v = myst ? { body: '#141a31', shade: '#0e1326', shape: 'blob', acc: null } : VARIANTS[vi % VARIANTS.length];
  const w = size * 0.74, h = size * 0.8, lw = Math.max(3, size * 0.022);
  const sq = 1 + Math.sin(t * 5.2) * 0.02;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, by); ctx.scale(scale / sq, scale * sq);
  // Bodenschatten
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 2, w * 0.55, w * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = C.ink; ctx.lineWidth = lw;
  const top = v.shape === 'round' ? -h : v.shape === 'tall' ? -h : -h * 0.92;
  // Zubehör hinter dem Körper
  const fillStroke = (col) => { ctx.fillStyle = col; ctx.fill(); ctx.stroke(); };
  if (v.acc === 'ears') for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * w * 0.12, top + h * 0.12); ctx.lineTo(s * w * 0.36, top - h * 0.2); ctx.lineTo(s * w * 0.44, top + h * 0.2); ctx.closePath(); fillStroke(v.body); }
  if (v.acc === 'horns') for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * w * 0.14, top + h * 0.1); ctx.quadraticCurveTo(s * w * 0.3, top - h * 0.22, s * w * 0.4, top - h * 0.12); ctx.quadraticCurveTo(s * w * 0.36, top + h * 0.06, s * w * 0.32, top + h * 0.16); ctx.closePath(); fillStroke('#fff3c4'); }
  if (v.acc === 'antenna') { ctx.beginPath(); ctx.moveTo(0, top + 4); ctx.quadraticCurveTo(w * 0.1, top - h * 0.12, w * 0.04, top - h * 0.2); ctx.stroke(); ctx.beginPath(); ctx.arc(w * 0.04, top - h * 0.22, size * 0.045, 0, Math.PI * 2); fillStroke(C.yellow); }
  if (v.acc === 'leaf') { ctx.beginPath(); ctx.moveTo(0, top + 6); ctx.quadraticCurveTo(w * 0.28, top - h * 0.26, w * 0.34, top - h * 0.06); ctx.quadraticCurveTo(w * 0.12, top - h * 0.02, 0, top + 6); fillStroke('#5fd3a8'); }
  // Arme (dunkle Linien, weiße Handschuhe), einer winkt
  const wave = Math.sin(t * 8) * 0.25;
  const arms = [[-1, -0.55 + wave], [1, 0.35]];
  for (const [s, a] of arms) {
    const x0 = s * w * 0.46, y0 = -h * 0.42;
    const x1 = x0 + s * size * 0.2 * Math.cos(a), y1 = y0 - size * 0.2 * Math.sin(a) * (s < 0 ? 1.4 : -0.6);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = lw * 1.6; if (myst) ctx.strokeStyle = C.yellow; ctx.stroke(); ctx.strokeStyle = C.ink; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(x1, y1, size * 0.06, 0, Math.PI * 2); fillStroke('#ffffff');
  }
  // Körper
  bodyPath(ctx, v.shape, w, h);
  ctx.save();
  if (myst || rim) { ctx.shadowColor = GOLD_GLOW; ctx.shadowBlur = 50; }
  ctx.fillStyle = v.body; ctx.fill();
  ctx.restore();
  ctx.save(); bodyPath(ctx, v.shape, w, h); ctx.clip();
  ctx.fillStyle = v.shade; ctx.fillRect(-w / 2 - 2, -h - 10, w * 0.2, h + 20);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(w * 0.3, -h - 10, w * 0.06, h + 20);
  ctx.restore();
  bodyPath(ctx, v.shape, w, h);
  if (myst) { ctx.save(); ctx.strokeStyle = C.yellow; ctx.lineWidth = lw * 1.3; ctx.shadowColor = GOLD_GLOW; ctx.shadowBlur = 30 + 10 * Math.sin(t * 6); ctx.stroke(); ctx.restore(); }
  else ctx.stroke();
  if (v.acc === 'crown') {
    const cy = top + 2, cw = w * 0.42;
    ctx.beginPath(); ctx.moveTo(-cw / 2, cy); ctx.lineTo(-cw / 2, cy - h * 0.16); ctx.lineTo(-cw / 4, cy - h * 0.07); ctx.lineTo(0, cy - h * 0.2); ctx.lineTo(cw / 4, cy - h * 0.07); ctx.lineTo(cw / 2, cy - h * 0.16); ctx.lineTo(cw / 2, cy); ctx.closePath();
    fillStroke('#ffe07a');
  }
  if (myst) {
    ctx.font = font(900, h * 0.56); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.save(); ctx.shadowColor = GOLD_GLOW; ctx.shadowBlur = 40; ctx.fillStyle = C.yellow; ctx.fillText('?', 0, -h * 0.46 + Math.sin(t * 4) * 4); ctx.restore();
  } else {
    // Gesicht: weiße Augen, dunkle Pupillen, Wangen, Grinsen; blinzelt ab und zu
    const ey = -h * 0.58, ex = w * 0.17, er = w * 0.1;
    const blink = (t % 2.7) < 0.12 ? 0.15 : 1;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(s * ex, ey, er, er * 1.2 * blink, 0, 0, Math.PI * 2); fillStroke('#ffffff');
      if (blink > 0.5) { ctx.beginPath(); ctx.arc(s * ex + er * 0.25, ey + er * 0.15, er * 0.5, 0, Math.PI * 2); ctx.fillStyle = C.ink; ctx.fill(); }
    }
    ctx.fillStyle = 'rgba(244,163,168,0.85)';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * w * 0.3, -h * 0.42, w * 0.07, w * 0.045, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(w * 0.02, -h * 0.44, w * 0.12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.lineWidth = lw * 1.1; ctx.stroke();
  }
  ctx.restore();
}
function pedestal(ctx, cx, y, w, alpha = 1) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const h = w * 0.16, d = w * 0.13;
  const g = ctx.createLinearGradient(0, y, 0, y + d + h / 2);
  g.addColorStop(0, '#232b52'); g.addColorStop(1, '#0d1122');
  ctx.beginPath(); ctx.ellipse(cx, y + d, w / 2, h / 2, 0, 0, Math.PI); ctx.lineTo(cx - w / 2, y); ctx.ellipse(cx, y, w / 2, h / 2, 0, Math.PI, 0, true); ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, y, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2a3463'; ctx.fill();
  ctx.shadowColor = GOLD_GLOW; ctx.shadowBlur = 30; ctx.lineWidth = 4; ctx.strokeStyle = C.yellow; ctx.stroke();
  ctx.restore();
}
function spotlight(ctx, cx, y0, y1, w0, w1, alpha) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, 'rgba(255,226,150,0.0)'); g.addColorStop(0.35, 'rgba(255,226,150,0.22)'); g.addColorStop(1, 'rgba(255,226,150,0.30)');
  ctx.beginPath(); ctx.moveTo(cx - w0 / 2, y0); ctx.lineTo(cx + w0 / 2, y0); ctx.lineTo(cx + w1 / 2, y1); ctx.lineTo(cx - w1 / 2, y1); ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}
function bulb(ctx, t, cx, by, s, alpha = 1, crownK = 0) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  glow(ctx, cx, by - s * 0.55, s * 0.9, 'rgba(255,214,90,0.8)', 0.8 + 0.2 * Math.sin(t * 7));
  ctx.font = `${s}px ${EMO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText('💡', cx, by + s * 0.08 + Math.sin(t * 3) * 6);
  if (crownK > 0) {
    ctx.font = `${s * 0.5}px ${EMO}`;
    ctx.globalAlpha *= clamp(crownK * 3);
    ctx.fillText('👑', cx + s * 0.04, lerp(by - s * 1.9, by - s * 0.86, Math.min(1, crownK)));
  }
  ctx.restore();
}

// ================================================================== Teil 1: Einstieg (Vorgabe, wörtlich)
function part1(ctx, t) {
  group(ctx, t, 0, T.s2 - 0.2, (c) => {
    const [sx, sy] = shake(t, T.stick, 0.32, 16);
    c.translate(sx, sy);
    const e = easeOut(clamp(t / 0.7));
    const bump = 1 + 0.05 * Math.sin(Math.PI * clamp((t - T.stick) / 0.26));
    fadeBottom(c, 1300, 1460, (l) => {
      l.globalAlpha = e;
      l.translate(sx, sy + (1 - e) * 320);
      if (t >= T.stick) glow(l, 540, 1100, 520, 'rgba(245,197,66,0.55)', clamp((t - T.stick) / 0.2) * 0.8);
      phone(l, 300, 810, 480, (cc, x, y, sw, sh) => {
        const sb = sw * 0.115;
        cc.drawImage(A.landingL, x, y + sb, sw, sh);
        statusBar(cc, x, y, sw, sb, A.top.landingL.bg, A.top.landingL.fg);
      }, { scale: bump, cx: 540, cy: 1100 });
    });
    urlPill(c, t, wt('p1', 0), 540, 300, 58);
    wordLine(c, t, words('p1', 2, ['wird', 'jetzt']), { y: 530, size: 124 });
    slam(c, t, T.stick, 'eure Website!', 540, 685, { size: 116, rot: -0.06 });
  });
}

// ================================================================== Teil 2: Idee – gemeinsam, eigene Ideen, Kommentare
function community(ctx, t, tLogo, tAv, cx = 540, cy = 860) {
  appear(ctx, t, tLogo, cx, cy, (c) => logoTile(c, cx, cy, 220), { from: 0.6 });
  const n = AVATARS.length;
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n + t * 0.25;
    pos.push([cx + Math.cos(a) * 330, cy + Math.sin(a) * 300]);
  }
  for (let i = 0; i < n; i++) {
    const t0 = tAv - 0.15 + i * 0.07;
    if (t < t0) continue;
    const k = clamp((t - t0) / 0.25);
    const [x, y] = pos[i];
    ctx.save();
    ctx.globalAlpha *= k * 0.5;
    ctx.strokeStyle = 'rgba(123,147,255,0.8)'; ctx.lineWidth = 3; ctx.setLineDash([10, 12]); ctx.lineDashOffset = -t * 60;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lerp(x, cx, 0.62), lerp(y, cy, 0.62)); ctx.stroke();
    ctx.restore();
    // kleine Lichtpunkte wandern zur Website (Beiträge)
    const u = ((t - t0) * 0.9 + i * 0.13) % 1;
    glow(ctx, lerp(x, cx, u * 0.62), lerp(y, cy, u * 0.62), 18, 'rgba(255,255,255,0.9)', k * (1 - u));
    avatar(ctx, x, y, 58 * pop(t, t0, 0.35, 2.2), i, k);
  }
}
function ideaCard(ctx, t, t0, y, kind) {
  appear(ctx, t, t0, 540, y + 75, (c) => {
    card(c, 140, y, 800, 150, { r: 30, glowColor: C.purpleD, glowA: 0.35 });
    c.save();
    rrect(c, 166, y + 16, 118, 118, 18); c.clip();
    if (kind === 'notes') c.drawImage(A.pastell, 0, 0, 1480, 1480, 166, y + 16, 118, 118);
    else if (kind === 'dark') c.drawImage(A.landingD, 0, 120, 1170, 1170, 166, y + 16, 118, 118);
    else { c.fillStyle = '#1b2140'; c.fillRect(166, y + 16, 118, 118); }
    c.restore();
    if (kind === 'secret') text(c, '🔒', 225, y + 98, { size: 54, fam: EMO });
    const label = kind === 'notes' ? 'Ästhetische Notizen' : kind === 'dark' ? 'Dark Mode' : 'Streng geheim';
    if (kind === 'secret') { c.save(); c.filter = `blur(${6 + G.blur}px)`; text(c, 'Neue Funktion', 316, y + 92, { size: 50, weight: 900, align: 'left', ls: -1, color: '#c9cfe6' }); c.restore(); }
    else text(c, label, 316, y + 92, { size: 50, weight: 900, align: 'left', maxW: 560, ls: -1 });
    if (kind === 'secret') tag(c, '🤫', 'geheim', 800, y + 20, { size: 30, rot: 0.08, scale: pop(t, t0 + 0.1, 0.35, 2.2) });
  });
}
function yourIdea(ctx, t, t0) {
  appear(ctx, t, t0, 540, 840, (c) => {
    const x = 170, y = 640, w = 740, h = 400;
    c.save();
    rrect(c, x, y, w, h, 40); c.fillStyle = 'rgba(40,34,14,0.55)'; c.fill();
    c.setLineDash([26, 18]); c.lineDashOffset = -t * 80;
    c.lineWidth = 6; c.strokeStyle = C.yellow; c.shadowColor = GOLD_GLOW; c.shadowBlur = 26 + 10 * Math.sin(t * 6); c.stroke();
    c.restore();
    const b = pop(t, t0 + 0.08, 0.45, 2.4);
    glow(c, 540, 780, 200, 'rgba(255,214,90,0.7)', b * (0.8 + 0.2 * Math.sin(t * 7)));
    c.save(); c.translate(540, 790); c.scale(b, b); c.font = `150px ${EMO}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('💡', 0, 0); c.restore();
    const str = 'Deine Idee …';
    const n = Math.round(str.length * clamp((t - t0 - 0.2) / 0.6));
    const tw = text(c, str.slice(0, n), 540, 960, { size: 96, weight: 700, fam: 'Caveat', color: '#fff6d8' });
    if (Math.floor(t * 2.6) % 2 === 0) { c.fillStyle = C.yellow; c.fillRect(540 + tw / 2 + 8, 895, 6, 78); }
    c.save(); c.shadowColor = GOLD_GLOW; c.shadowBlur = 30;
    c.beginPath(); c.arc(x + w - 10, y + 10, 40, 0, Math.PI * 2); c.fillStyle = C.yellow; c.fill(); c.restore();
    c.strokeStyle = C.ink; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + w - 10 - 18, y + 10); c.lineTo(x + w - 10 + 18, y + 10); c.moveTo(x + w - 10, y + 10 - 18); c.lineTo(x + w - 10, y + 10 + 18); c.stroke();
  });
}
function commentRow(ctx, t, t0, y, i) {
  appear(ctx, t, t0, 540, y + 55, (c) => {
    card(c, 140, y, 800, 112, { r: 28 });
    avatar(c, 200, y + 56, 34, i + 2);
    c.fillStyle = 'rgba(255,255,255,0.22)';
    rrect(c, 258, y + 30, 150 + i * 40, 16, 8); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.42)';
    rrect(c, 258, y + 62, 380 - i * 70, 20, 10); c.fill();
    text(c, '💡', 300 + 380 - i * 70 + 4, y + 82, { size: 34, fam: EMO, align: 'left' });
    const likes = Math.floor(clamp((t - t0) / 1.2) * (40 + i * 25));
    text(c, '♥', 860, y + 58, { size: 40, weight: 900, color: '#ff5d7a' });
    text(c, String(likes), 860, y + 96, { size: 24, weight: 800, color: C.grey });
  }, { rise: 60 });
}
function part2(ctx, t) {
  // a) mit euch weiter
  group(ctx, t, T.s2, T.p2b - 0.06, (c) => {
    wordLine(c, t, words('p2', 0, ['Wir', 'entwickeln', 'sie', 'ab', 'jetzt']), { y: 300, ...GREY });
    wordLine(c, t, words('p2', 5, ['mit', { w: 'euch', color: C.blueL, glow: C.blueGlow }, 'weiter.']), { y: 425, size: 124 });
    community(c, t, wt('p2', 0), wt('p2', 6));
  });
  // b) Neue Funktionen haben wir schon im Kopf
  group(ctx, t, T.p2b, T.p2c - 0.06, (c) => {
    wordLine(c, t, words('p2', 8, ['Neue', { w: 'Funktionen', color: C.purple, glow: 'rgba(165,139,255,0.9)' }]), { y: 330, size: 116 });
    wordLine(c, t, words('p2', 10, ['haben', 'wir', 'schon', 'im', 'Kopf.']), { y: 430, ...GREY });
    ideaCard(c, t, wt('p2', 9), 520, 'notes');
    ideaCard(c, t, wt('p2', 11), 700, 'dark');
    ideaCard(c, t, wt('p2', 13), 880, 'secret');
  });
  // c) Aber ihr dürft auch komplett eigene Ideen vorschlagen
  group(ctx, t, T.p2c, T.p2d - 0.06, (c) => {
    wordLine(c, t, words('p2', 15, ['Aber', 'ihr', 'dürft', 'auch']), { y: 300, ...GREY });
    wordLine(c, t, words('p2', 19, ['komplett', 'eigene']), { y: 425, size: 120 });
    wordLine(c, t, words('p2', 21, [{ w: 'Ideen', color: C.yellow, glow: GOLD_GLOW }, 'vorschlagen!']), { y: 548, size: 112 });
    yourIdea(c, t, wt('p2', 18));
    for (let i = 0; i < 5; i++) sparkle(c, [230, 860, 820, 260, 540][i], [680, 700, 1010, 1000, 620][i], 26 * pop(t, wt('p2', 21) + i * 0.06, 0.4, 2.5), ['#ffd36b', '#ffffff', '#ffd36b', '#ffffff', '#ffe7a0'][i], t + i);
  });
  // d) Einfach in die Kommentare
  group(ctx, t, T.p2d, T.s3 - 0.2, (c) => {
    wordLine(c, t, words('p2', 23, ['Einfach', 'in', 'die']), { y: 300, ...GREY, size: 70 });
    wordLine(c, t, words('p2', 26, [{ w: 'Kommentare!', color: C.blueL, glow: C.blueGlow }]), { y: 430, size: 128 });
    appear(c, t, T.p2d + 0.05, 540, 595, (cc) => commentBox(cc, t, 500, 'Meine Idee: …', T.type, T.send));
    commentRow(c, t, T.send + 0.04, 730, 0);
    commentRow(c, t, T.send + 0.14, 862, 1);
  });
}

// ================================================================== Teil 3: Lieblings-App
function part3(ctx, t) {
  group(ctx, t, T.s3, T.s4 - 0.2, (c) => {
    wordLine(c, t, words('p3', 0, ['Gemeinsam', 'machen', 'wir', 'sie']), { y: 300, ...GREY });
    wordLine(c, t, words('p3', 4, ['zu', 'eurer', 'persönlichen']), { y: 425, size: 108, maxW: 880 });
    const ic = { x: 540, y: 900 };
    const tIn = wt('p3', 0);
    appear(c, t, tIn, ic.x, ic.y, (cc) => {
      const beat = 1 + 0.06 * Math.max(0, Math.sin(Math.PI * clamp((t - wt('p3', 7)) / 0.3)));
      cc.save(); cc.translate(ic.x, ic.y); cc.scale(beat, beat); cc.translate(-ic.x, -ic.y);
      logoTile(cc, ic.x, ic.y, 260, 0.8);
      cc.restore();
      text(cc, 'Handschrift', ic.x, ic.y + 190, { size: 40, weight: 700, color: '#e9ecf8' });
    }, { from: 0.6 });
    // Die Community fliegt in die App
    const n = AVATARS.length;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / n + t * 0.25;
      const t0 = tIn - 0.05, t1 = wt('p3', 2) + i * 0.09;
      const m = easeIn(inv(t1, t1 + 0.42, t));
      if (m >= 1) continue;
      const x = lerp(ic.x + Math.cos(a) * 340, ic.x, m), y = lerp(ic.y + Math.sin(a) * 310, ic.y, m);
      avatar(c, x, y, 54 * lerp(1, 0.4, m), i, clamp((t - t0) / 0.2) * (1 - m * 0.6));
    }
    // Herzen steigen auf
    if (t >= wt('p3', 7)) {
      const r = rng(5);
      for (let i = 0; i < 14; i++) {
        const t0 = wt('p3', 7) + r() * 0.6, dt = t - t0;
        const x0 = ic.x + (r() - 0.5) * 300, sp = 260 + r() * 220, sz = 34 + r() * 30;
        if (dt < 0 || dt > 1.4) continue;
        text(c, '❤️', x0 + Math.sin(dt * 5 + i) * 30, ic.y - 60 - dt * sp, { size: sz, fam: EMO, alpha: 1 - dt / 1.4 });
      }
    }
    slam(c, t, wt('p3', 7), 'Lieblings-App', 540, 590, { size: 112, bg: C.rosa, rot: -0.05 });
    if (t >= wt('p3', 7) + 0.08) {
      const k = pop(t, wt('p3', 7) + 0.08, 0.4, 2.6);
      c.save(); c.translate(ic.x + 125, ic.y - 125); c.scale(k, k); c.rotate(0.15);
      c.font = `110px ${EMO}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('❤️', 0, 0);
      c.restore();
    }
  });
}

// ================================================================== Teil 4: Der Preis – eigenes Maskottchen
function variantAt(t) {
  let v = -1;
  T.taps.forEach((tq, i) => { if (t >= tq + 0.04) v = i; });
  return v;
}
function editor(ctx, t, y) {
  card(ctx, 140, y, 800, 140, { r: 30, glowColor: C.yellow, glowA: 0.3 });
  text(ctx, '🎨', 200, y + 92, { size: 56, fam: EMO });
  const sel = variantAt(t);
  const pts = [];
  VARIANTS.forEach((v, i) => {
    const x = 330 + i * 130, cy = y + 70;
    const on = i === sel;
    const s = on ? 1 + 0.15 * (1 - clamp((t - T.taps[i] - 0.04) / 0.25)) : 1;
    ctx.save();
    if (on) { ctx.shadowColor = v.body; ctx.shadowBlur = 30; }
    ctx.beginPath(); ctx.arc(x, cy, 38 * s, 0, Math.PI * 2); ctx.fillStyle = v.body; ctx.fill();
    ctx.restore();
    ctx.lineWidth = on ? 7 : 3; ctx.strokeStyle = on ? '#ffffff' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(x, cy, 38 * s + (on ? 6 : 0), 0, Math.PI * 2); ctx.stroke();
    pts.push([x, cy]);
  });
  T.taps.forEach((tq, i) => tap(ctx, t, tq, pts[i][0], pts[i][1]));
}
function part4(ctx, t) {
  // a) Und das Beste:
  group(ctx, t, T.s4, T.p4b - 0.06, (c) => {
    wordLine(c, t, words('p4', 0, ['Und', 'das']), { y: 760, size: 96, weight: 800, color: '#c3c9de', shadow: 0 });
    wordLine(c, t, words('p4', 2, [{ w: 'Beste:', grad: GOLD, glow: GOLD_GLOW }]), { y: 990, size: 230, ls: -8 });
    const s0 = wt('p4', 2) + 0.05;
    [[230, 820, 30], [870, 880, 36], [800, 700, 22], [280, 1030, 22]].forEach(([x, y, r], i) => sparkle(c, x, y, r * pop(t, s0 + i * 0.07, 0.4, 2.5), '#ffe7a0', t * 0.8 + i));
  }, { cy: 880 });
  // b) Wer die beste Idee hat, bekommt ein eigenes Maskottchen (auf unserer Website)
  group(ctx, t, T.p4b, T.p4c - 0.06, (c) => {
    wordLine(c, t, words('p4', 3, ['Wer', 'die', 'beste', 'Idee', 'hat,']), { y: 285, ...GREY, size: 64 });
    wordLine(c, t, words('p4', 8, ['bekommt', 'ein', 'eigenes']), { y: 395, size: 92 });
    wordLine(c, t, words('p4', 11, [{ w: 'Maskottchen', grad: GOLD, glow: GOLD_GLOW }]), { y: 548, size: 150, ls: -5, maxW: 900 });
  });
  // Podest mit Glühbirne (beste Idee) → Enthüllung des Maskottchens
  group(ctx, t, T.p4b, T.web, (c) => {
    const e = easeOut(clamp((t - T.p4b) / 0.4));
    spotlight(c, 540, 560, 1190, 160, 520, e * (t >= T.reveal ? 1 : 0.75));
    pedestal(c, 540, 1185, 460, e);
    const rv = clamp((t - T.reveal) / 0.12);
    bulb(c, t, 540, 1175, 230, e * (1 - rv), inv(wt('p4', 5), wt('p4', 5) + 0.35, t));
    if (t >= T.reveal) {
      mascot(c, t, 540, 1182, 380, -1, { scale: pop(t, T.reveal, 0.45, 2.2) });
      confetti(c, t, T.reveal, 540, 950, { n: 90, seed: 9 });
      if (t >= T.reveal + 0.12) {
        const k = clamp((t - T.reveal - 0.12) / 0.18);
        sticker(c, '🏆 GEWINN!', 730, 735, { size: 62, bg: C.yellow, rot: 0.08, scale: lerp(1.8, 1, easeOut(k)), alpha: clamp(k * 3) });
      }
    }
  }, { cy: 950, dout: 0.18 });
  // auf unserer Website: das Maskottchen steht auf der echten Startseite
  group(ctx, t, T.web, T.p4c - 0.06, (c) => {
    const e = easeOut(clamp((t - T.web) / 0.4));
    fadeBottom(c, 1300, 1450, (l) => {
      l.globalAlpha = e; l.translate(0, (1 - e) * 260);
      phone(l, 230, 640, 500, (cc, x, y, sw, sh) => {
        const sb = sw * 0.115;
        cc.drawImage(A.landingL, x, y + sb, sw, sh);
        statusBar(cc, x, y, sw, sb, A.top.landingL.bg, A.top.landingL.fg);
        glow(cc, x + sw * 0.7, y + 560, 170, 'rgba(245,197,66,0.55)');
        mascot(cc, t, x + sw * 0.7, y + 640, 230, -1, { scale: pop(t, T.web + 0.15, 0.45, 2.2) });
      });
    });
    note(c, t, T.web + 0.3, T.p4c, 'deins!', 860, 905, 0.12, [855, 935, 850, 1010, 735, 1060], C.yellow, 72);
  }, { cy: 950 });
  // c) Wie es aussieht, entscheidest du!
  group(ctx, t, T.p4c, T.s5 - 0.2, (c) => {
    wordLine(c, t, words('p4', 15, ['Wie', 'es', 'aussieht,']), { y: 290, ...GREY, size: 68 });
    wordLine(c, t, words('p4', 18, ['entscheidest', { w: 'du!', grad: GOLD, glow: GOLD_GLOW }]), { y: 420, size: 118, maxW: 880 });
    const e = easeOut(clamp((t - T.p4c) / 0.35));
    spotlight(c, 540, 470, 965, 140, 460, e);
    pedestal(c, 540, 960, 420, e);
    const v = variantAt(t);
    const last = v >= 0 ? T.taps[v] + 0.04 : T.p4c;
    const sw = v >= 0 ? pop(t, last, 0.3, 2.6) : e;
    mascot(c, t, 540, 958, 360, v, { scale: lerp(0.75, 1, sw), rim: v >= 0 ? 0 : 1 });
    if (v >= 0) for (let i = 0; i < 4; i++) sparkle(c, 540 + Math.cos(i * 1.6 + v) * 220, 760 + Math.sin(i * 1.6 + v) * 150, 22 * (1 - clamp((t - last) / 0.4)), '#ffffff', t + i);
    appear(c, t, T.p4c + 0.1, 540, 1110, (cc) => editor(cc, t, 1040));
    tag(c, '✏️', 'Name', 230, 650, { size: 36, rot: -0.07, scale: pop(t, T.taps[1], 0.35, 2.2) });
    tag(c, '😎', 'Stil', 840, 720, { size: 36, rot: 0.07, scale: pop(t, T.taps[2], 0.35, 2.2) });
  });
}

// ================================================================== Teil 5: Aufruf + Ende
function bubbleIcon(ctx, t, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = C.blueGlow; ctx.shadowBlur = 60;
  rrect(ctx, -s / 2, -s * 0.38, s, s * 0.72, s * 0.22); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-s * 0.22, s * 0.3); ctx.lineTo(-s * 0.3, s * 0.52); ctx.lineTo(-s * 0.02, s * 0.32); ctx.closePath(); ctx.fill();
  ctx.shadowColor = 'transparent';
  for (let i = 0; i < 3; i++) {
    const b = Math.max(0, Math.sin(t * 7 - i * 0.9));
    ctx.beginPath(); ctx.arc((i - 1) * s * 0.22, -s * 0.02 - b * s * 0.05, s * 0.07, 0, Math.PI * 2); ctx.fillStyle = C.blue; ctx.fill();
  }
  ctx.restore();
}
const ARROW = [730, 1070, 880, 1072, 936, 1160];
function part5(ctx, t) {
  group(ctx, t, T.s5, T.end - 0.08, (c) => {
    wordLine(c, t, words('p5', 0, ['Also', 'los:']), { y: 300, ...GREY, size: 72 });
    wordLine(c, t, words('p5', 2, ['Schreibt', 'eure', { w: 'Idee', color: C.yellow, glow: GOLD_GLOW }, 'jetzt']), { y: 420, size: 100, maxW: 880 });
    wordLine(c, t, words('p5', 6, ['in', 'die', { w: 'Kommentare!', color: C.blueL, glow: C.blueGlow }]), { y: 545, size: 104, maxW: 880 });
    appear(c, t, wt('p5', 2), 540, 830, (cc) => bubbleIcon(cc, t, 540, 820, 250 * (1 + 0.04 * Math.sin(t * 6))), { from: 0.5 });
    tag(c, '🏆', 'Gewinn: dein eigenes Maskottchen', 540, 1000, { size: 36, rot: -0.03, bg: '#ffe9a8', scale: pop(t, wt('p5', 4), 0.35, 2.2) });
  });
  note(ctx, t, wt('p5', 6), T.dur, 'hier!', 780, 1048, -0.1, ARROW, C.yellow, 80);
  // Endbild
  group(ctx, t, T.end - 0.05, T.dur + 1, (c) => {
    appear(c, t, T.end, 540, 380, (cc) => logoTile(cc, 540, 380, 160), { from: 0.5 });
    appear(c, t, T.end + 0.1, 540, 540, (cc) => text(cc, 'deinehandschrift.com', 540, 550, { size: 56, weight: 800, ls: -0.5 }));
    wordLine(c, t, [{ w: 'Eure', t: T.end + 0.16 }, { w: 'Idee.', t: T.end + 0.24, color: C.yellow, glow: GOLD_GLOW }], { y: 695, size: 120 });
    wordLine(c, t, [{ w: 'Eure', t: T.end + 0.32 }, { w: 'App.', t: T.end + 0.4, color: C.blueL, glow: C.blueGlow }], { y: 820, size: 120 });
    appear(c, t, T.end + 0.5, 540, 930, (cc) => tag(cc, '🏆', 'Beste Idee = eigenes Maskottchen', 540, 930, { size: 36, rot: 0.02, bg: '#ffe9a8' }));
  });
  if (t >= T.zack) {
    const k = clamp((t - T.zack) / 0.16);
    const [sx, sy] = shake(t, T.zack, 0.3, 12);
    ctx.save();
    ctx.translate(520 + sx, 1300 + sy); ctx.rotate(-0.1); ctx.scale(lerp(1.9, 1, easeOut(k)), lerp(1.9, 1, easeOut(k)));
    ctx.globalAlpha = clamp(k * 3);
    ctx.font = font(900, 150); ctx.letterSpacing = '2px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 26; ctx.strokeStyle = '#05070f'; ctx.strokeText('ZACK!', 6, 10);
    ctx.lineWidth = 16; ctx.strokeStyle = C.ink; ctx.strokeText('ZACK!', 0, 0);
    ctx.shadowColor = 'rgba(245,197,66,0.9)'; ctx.shadowBlur = 40;
    ctx.fillStyle = C.yellow; ctx.fillText('ZACK!', 0, 0);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ Bild
export function renderFrame(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
  stage(ctx, t);
  const starts = [T.s2, T.s3, T.s4, T.reveal, T.s5, T.end];
  let z = 1;
  for (const s of starts) if (t >= s && t < s + 0.5) z = 1 + 0.035 * (1 - easeOut((t - s) / 0.5));
  ctx.save();
  ctx.translate(540, 760); ctx.scale(z, z); ctx.translate(-540, -760);
  if (t < T.s2 + 0.3) part1(ctx, t);
  if (t > T.s2 - 0.3 && t < T.s3 + 0.3) part2(ctx, t);
  if (t > T.s3 - 0.3 && t < T.s4 + 0.3) part3(ctx, t);
  if (t > T.s4 - 0.3 && t < T.s5 + 0.3) part4(ctx, t);
  if (t > T.s5 - 0.3) part5(ctx, t);
  ctx.restore();
  zack(ctx, t);
  // Übergänge: Lichtstreif + Farbblitz
  flash(ctx, t, 0.15, 'rgba(60,90,255,0.9)', { peak: 0.35, d: 0.4, y: 300 });
  streak(ctx, t, T.s2 - 0.2); flash(ctx, t, T.s2, 'rgba(60,90,255,0.9)');
  for (const s of [T.p2b, T.p2c, T.p2d]) streak(ctx, t, s - 0.15, { d: 0.34, alpha: 0.4, dir: -1 });
  flash(ctx, t, wt('p2', 21), 'rgba(245,197,66,0.8)', { peak: 0.3, d: 0.35, y: 790 });
  streak(ctx, t, T.s3 - 0.2, { dir: -1 }); flash(ctx, t, T.s3, 'rgba(255,140,200,0.85)');
  flash(ctx, t, wt('p3', 7), 'rgba(255,120,170,0.85)', { peak: 0.35, d: 0.35, y: 600 });
  streak(ctx, t, T.s4 - 0.2); flash(ctx, t, T.s4, 'rgba(245,197,66,0.6)', { peak: 0.3 });
  flash(ctx, t, wt('p4', 2), 'rgba(245,197,66,0.8)', { peak: 0.3, d: 0.35, y: 950 });
  flash(ctx, t, T.reveal, 'rgba(255,214,110,0.95)', { peak: 0.75, d: 0.6, y: 1000 });
  streak(ctx, t, T.p4c - 0.15, { d: 0.34, alpha: 0.45, dir: -1 });
  streak(ctx, t, T.s5 - 0.2, { dir: -1 }); flash(ctx, t, T.s5, 'rgba(60,90,255,0.9)');
  flash(ctx, t, T.stick, 'rgba(245,197,66,0.8)', { peak: 0.4, d: 0.3, y: 690 });
  flash(ctx, t, T.end, 'rgba(60,90,255,0.9)', { peak: 0.4 });
  flash(ctx, t, T.zack, 'rgba(245,197,66,0.9)', { peak: 0.3, d: 0.3, y: 1300 });
  if (t < 0.1) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.1})`; ctx.fillRect(0, 0, W, H); }
}

// ------------------------------------------------------------------ Geräusche (für sound.py)
function buildCues() {
  cue(0.05, 'swoosh', 0.8); cue(wt('p1', 0), 'pop'); cue(wt('p1', 2), 'tick');
  cue(T.stick, 'hit'); cue(T.stick, 'pop', 0.7);
  for (const s of [T.s2, T.s3, T.s4, T.s5]) cue(s - 0.2, 'whoosh');
  for (const s of [T.p2b, T.p2c, T.p2d, T.p4c]) cue(s - 0.15, 'whoosh', 0.55);
  // Teil 2
  cue(wt('p2', 0), 'pop', 0.8);
  for (let i = 0; i < AVATARS.length; i++) cue(wt('p2', 6) - 0.15 + i * 0.07, 'tick', 0.7);
  cue(wt('p2', 9), 'card'); cue(wt('p2', 11), 'card'); cue(wt('p2', 13), 'card'); cue(wt('p2', 13) + 0.1, 'pop', 0.5);
  cue(wt('p2', 18), 'magic'); cue(wt('p2', 21), 'sparkle'); cue(wt('p2', 21), 'hit', 0.45);
  cue(T.p2d + 0.05, 'pop', 0.7);
  const str = 'Meine Idee: …';
  for (let i = 0; i < str.length; i++) if (str[i] !== ' ') cue(T.type[0] + (T.type[1] - T.type[0]) * (i + 0.5) / str.length, 'key', 0.5);
  cue(T.send, 'click'); cue(T.send + 0.05, 'send'); cue(T.send + 0.06, 'card', 0.7); cue(T.send + 0.16, 'card', 0.6);
  // Teil 3
  cue(wt('p3', 0), 'pop');
  for (let i = 0; i < AVATARS.length; i++) cue(wt('p3', 2) + i * 0.09 + 0.4, 'pop', 0.4);
  cue(wt('p3', 7), 'hit', 0.8); cue(wt('p3', 7) + 0.08, 'ding', 0.8); cue(wt('p3', 7) + 0.1, 'sparkle', 0.6);
  // Teil 4
  cue(wt('p4', 2), 'hit', 0.6); cue(wt('p4', 2) + 0.05, 'sparkle', 0.7);
  cue(T.p4b, 'swoosh', 0.6); cue(wt('p4', 5), 'ding', 0.7);
  cue(T.reveal - 1.3, 'riser', 1.0);
  cue(T.reveal, 'hit', 1.1); cue(T.reveal, 'magic', 1.0); cue(T.reveal + 0.05, 'chime', 0.9); cue(T.reveal + 0.12, 'pop');
  cue(T.web, 'swoosh', 0.7); cue(T.web + 0.15, 'pop', 0.7); cue(T.web + 0.3, 'swoosh', 0.4);
  T.taps.forEach((tq, i) => { cue(tq, 'click'); cue(tq + 0.04, 'pop', 0.8); if (i % 2 === 0) cue(tq + 0.04, 'sparkle', 0.4); });
  cue(T.taps[1], 'pop', 0.5); cue(T.taps[2], 'pop', 0.5);
  // Teil 5
  cue(wt('p5', 2), 'pop'); cue(wt('p5', 4), 'pop', 0.7); cue(wt('p5', 6), 'swoosh', 0.5);
  cue(T.end - 0.05, 'whoosh'); cue(T.end, 'chime');
  cue(T.zack, 'zack');
  CUES.sort((a, b) => a.t - b.t);
}
