// TikTok „Ihr entscheidet: Ästhetische Notizen oder Dark Mode?“ – alle Szenen.
// Jede Zeit hängt an einem Wort der Sprachaufnahme (data/vo.json, aus Fish-ASR), damit Bild und Stimme synchron sind.
import {
  W, H, F, EMO, C, G, clamp, lerp, inv, easeOut, easeIn, easeInOut, pop, rng, noise1, shake, font,
  rrect, glow, wordLine, text, sticker, tag, chip, card, image, phone, statusBar, tablet, tap, flash, streak, sparkle, fadeBottom,
} from './lib.js';

let A, P;
const T = {};
export const CUES = [];
export const SUBS = [];
const wt = (k, i) => P[k].words[i].t0;
const we = (k, i) => P[k].words[i].t1;
const cue = (t, type, gain = 1) => CUES.push({ t: Math.round(t * 1000) / 1000, type, gain });

// ------------------------------------------------------------------ Einstellungen
// Untertitel-Text pro Wort der Aufnahme ('' = mit dem Wort davor zusammengelegt).
const DISPLAY = {
  p1: 'Jetzt|dürft|ihr|entscheiden!|Wir|überlegen,|welche|Funktion|als|Nächstes|kommen|soll.',
  p2: 'Kurz|zu|uns:|deinehandschrift.com||macht|deinen|Text|zu|deiner|eigenen|Handschrift.|Auch|als|Mindmap,|Zeitstrahl|oder|radierbar|in|GoodNotes.',
  p3: 'Option|eins:|Ästhetische|Notizen.|Deine|Notizen|werden|farbig|und|besser|angeordnet.|Mit|Markern,|Kästen|und|Überschriften.|Pastell,|clean|oder|bunt.',
  p4: 'Option|zwei:|Dark|Mode.|Die|ganze|Seite|in|Dunkel.|Angenehm|für|die|Augen|und|perfekt|fürs|Lernen|am|Abend.',
  p5: 'Ihr|entscheidet!|Schreibt|in|die|Kommentare:|Ästhetische|Notizen|oder|Dark|Mode.|Ihr|habt|2|Tage|Zeit.|Die|Funktion|mit|den|meisten|Stimmen|setzen|wir|als|Nächstes|um!',
};
const NOTIZ_GRAD = ['#ff9ec0', '#ffd36b', '#7ee0b5', '#8ec5ff'];

export function init(assets, vo) {
  A = assets;
  // Farbe der obersten Pixelzeile der Handy-Aufnahmen (für die Statusleiste)
  A.top = {};
  for (const k of ['landingL', 'landingD', 'writeD']) {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const g = c.getContext('2d'); g.drawImage(A[k], 30, 6, 1, 1, 0, 0, 1, 1);
    const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
    A.top[k] = { bg: `rgb(${r},${gg},${b})`, fg: r + gg + b > 380 ? '#111' : '#f2f2f2' };
  }
  P = Object.fromEntries(vo.parts.map((p) => [p.key, p]));
  T.dur = vo.dur;
  T.s2 = P.p2.t0 - 0.12;
  T.s3 = wt('p3', 0) - 0.13;
  T.s4 = wt('p4', 0) - 0.15;
  T.s5 = wt('p5', 0) - 0.19;
  T.end = we('p5', 26) + 0.02;
  T.zack = T.end + 0.32;
  // Zeiten innerhalb der Teile
  T.stick = wt('p1', 3);
  T.tapToggle = (wt('p4', 6) + wt('p4', 8)) / 2;
  T.type1 = [wt('p5', 6), we('p5', 7)];
  T.del = [wt('p5', 8), wt('p5', 8) + 0.24];
  T.type2 = [wt('p5', 9), we('p5', 10)];
  T.send = we('p5', 10) + 0.22;
  buildSubs();
  buildCues();
}

// ------------------------------------------------------------------ Untertitel (Regel aus MASKOTTCHEN.md: fett, Großbuchstaben,
// weiß mit dunkler Kontur, das gesprochene Wort gelb). Sie stehen dort, wo das Bild den Satz nicht schon Wort für Wort zeigt.
let SUB_ON = [];
function buildSubs() {
  for (const p of Object.values(P)) {
    const toks = DISPLAY[p.key].split('|');
    if (toks.length !== p.words.length) throw new Error(`Untertitel ${p.key}: ${toks.length} Wörter, Aufnahme ${p.words.length}`);
    const words = [];
    toks.forEach((tk, i) => {
      if (tk === '') { words[words.length - 1].t1 = p.words[i].t1; return; }
      words.push({ w: tk, t0: p.words[i].t0, t1: p.words[i].t1 });
    });
    let cur = [];
    const flush = () => { if (cur.length) SUBS.push({ part: p.key, t0: cur[0].t0, t1: cur[cur.length - 1].t1, words: cur }); cur = []; };
    for (const w of words) {
      const len = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
      if (cur.length && (cur.length >= 3 || len > 20)) flush();
      cur.push(w);
      if (/[.,:!?]$/.test(w.w)) flush();
    }
    flush();
  }
  SUB_ON = [[wt('p2', 3), P.p2.t1], [wt('p3', 4), P.p3.t1], [wt('p4', 4), P.p4.t1]];
}
function subtitles(ctx, t) {
  const win = SUB_ON.find(([a, b]) => t >= a - 0.05 && t <= b + 0.35);
  if (!win) return;
  const list = SUBS.filter((s) => s.t0 >= win[0] - 0.01 && s.t0 <= win[1]);
  let idx = -1;
  for (let i = 0; i < list.length; i++) if (t >= list[i].t0 - 0.05) idx = i;
  if (idx < 0) return;
  const s = list[idx];
  const next = list[idx + 1];
  const endT = next ? next.t0 - 0.05 : s.t1 + 0.25;
  if (t > endT) return;
  const k = easeOut(clamp((t - (s.t0 - 0.05)) / 0.12));
  const size = 58, y = 1188;
  ctx.save();
  ctx.font = font(900, size); ctx.letterSpacing = '1px';
  const sp = ctx.measureText(' ').width;
  const up = s.words.map((w) => w.w.toUpperCase());
  let tw = up.reduce((a, w) => a + ctx.measureText(w).width, 0) + sp * (up.length - 1);
  const sc = Math.min(1, 840 / tw) * lerp(0.9, 1, k);
  ctx.translate(W / 2, y); ctx.scale(sc, sc);
  ctx.globalAlpha = clamp(k * 1.5);
  let x = -tw / 2;
  ctx.lineJoin = 'round'; ctx.textBaseline = 'alphabetic';
  up.forEach((w, i) => {
    const ww = ctx.measureText(w).width;
    const on = t >= s.words[i].t0 - 0.03 && (i === up.length - 1 ? t <= endT : t < s.words[i + 1].t0 - 0.03);
    ctx.lineWidth = 13; ctx.strokeStyle = '#05070f';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 14;
    ctx.strokeText(w, x, 0);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = on ? C.yellow : '#ffffff';
    ctx.fillText(w, x, 0);
    x += ww + sp;
  });
  ctx.restore();
}

// ------------------------------------------------------------------ Bühne
const SECTIONS = () => [[0, 'WAHL', '#3651d6'], [T.s2, 'KURZ', '#3651d6'], [T.s3, '01', '#c75a95'], [T.s4, '02', '#7c5cf0'], [T.s5, 'WAHL', '#22b35b'], [wt('p5', 11) - 0.1, '48H', '#3651d6'], [wt('p5', 16) - 0.1, 'WAHL', '#22b35b']];
let gridPat = null;
function stage(ctx, t) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const secs = SECTIONS();
  let i = 0; for (let j = 0; j < secs.length; j++) if (t >= secs[j][0]) i = j;
  const [s0, word, tint] = secs[i];
  const prev = i > 0 ? secs[i - 1] : null;
  const k = easeOut(clamp((t - s0) / 0.35));
  // Lichtkegel in der Mitte, Farbe je Teil
  const dark = darkness(t);
  const g = ctx.createRadialGradient(540, 820, 0, 540, 820, 1150);
  g.addColorStop(0, `rgba(30,38,78,${0.95 * (1 - dark)})`); g.addColorStop(1, 'rgba(9,12,23,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (prev && k < 1) glow(ctx, 540, 760, 900, prev[2], 0.16 * (1 - k) * (1 - dark));
  glow(ctx, 540, 760, 900, tint, 0.16 * k * (1 - dark));
  // Karo-Raster (unser Papier), ganz leise
  if (!gridPat) {
    const c = document.createElement('canvas'); c.width = c.height = 60;
    const g2 = c.getContext('2d'); g2.strokeStyle = 'rgba(150,170,255,0.055)'; g2.lineWidth = 1.5;
    g2.beginPath(); g2.moveTo(0.5, 0); g2.lineTo(0.5, 60); g2.moveTo(0, 0.5); g2.lineTo(60, 0.5); g2.stroke();
    gridPat = ctx.createPattern(c, 'repeat');
  }
  ctx.save(); ctx.fillStyle = gridPat; ctx.globalAlpha = 1 - dark * 0.7; ctx.translate(0, (t * 6) % 60); ctx.fillRect(0, -60, W, H + 60); ctx.restore();
  // Riesige Konturschrift dahinter
  const outline = (w, a, s) => {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(540, 1000); ctx.scale(s, s);
    ctx.font = font(900, w.length > 2 ? 470 : 640); ctx.letterSpacing = '-10px';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.085)';
    ctx.strokeText(w, 0, 0);
    ctx.restore();
  };
  if (prev && k < 1) outline(prev[1], 1 - k, 1.04);
  outline(word, k, 1 + 0.03 * clamp((t - s0) / 8));
  // Staub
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
  // Nachthimmel beim Dark Mode
  const night = clamp((t - (wt('p4', 14) - 0.2)) / 0.5) * (1 - clamp((t - (T.s5 - 0.2)) / 0.2));
  if (night > 0) {
    const r2 = rng(19);
    for (let n = 0; n < 22; n++) {
      const x = 60 + r2() * 960, y = 160 + r2() * 1000, ph = r2() * 6;
      sparkle(ctx, x, y, 4 + r2() * 8, '#dfe6ff', 0, night * (0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 3 + ph))));
    }
  }
  if (dark > 0) { ctx.fillStyle = `rgba(0,0,0,${0.4 * dark})`; ctx.fillRect(0, 0, W, H); }
  // Vignette
  const v = ctx.createRadialGradient(540, 860, 450, 540, 860, 1250);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
// „Licht aus“ bei „Dark Mode“
function darkness(t) {
  const a = wt('p4', 2);
  if (t < a - 0.05 || t > a + 1.6) return 0;
  return t < a ? inv(a - 0.05, a, t) : 1 - easeInOut(inv(a + 0.9, a + 1.6, t));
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
  const poses = [[0.25, A.zwinken], [T.s2 + 0.05, A.zzeigen], [T.s3 + 0.05, A.zstaunen], [T.s4 + 0.05, A.zcool], [T.s5 + 0.05, A.zjubeln]];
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

// ------------------------------------------------------------------ Hilfen für Gruppen
// Gruppe mit Unschärfe-Ausblendung (Novaire-Schnitt): sichtbar ab a, raus ab b.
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
// Element taucht mit Unschärfe und kleinem Federn auf.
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

// Nummern-Chip, der groß in der Mitte erscheint und dann nach oben links fliegt.
function optionChip(ctx, t, num, label, color, tIn, tFly, tOut) {
  if (t < tIn || t > tOut + 0.25) return;
  ctx.save();
  ctx.font = font(800, 34); ctx.letterSpacing = '0px';
  const w = ctx.measureText(label).width + 90;
  const m = easeInOut(inv(tFly, tFly + 0.38, t));
  const s = lerp(2.2, 1, m) * lerp(0.6, 1, pop(t, tIn, 0.35, 2));
  const x = lerp(540 - w * 2.2 / 2, 70, m), y = lerp(560, 222, m);
  const o = easeIn(clamp((t - tOut) / 0.2));
  chip(ctx, num, label, x, y, { color, scale: s, alpha: clamp((t - tIn) / 0.12) * (1 - o) });
  ctx.restore();
}

// Caveat-Notiz mit handgezeichnetem Pfeil (unsere Handschrift-Note).
function note(ctx, t, t0, t1, str, x, y, rot, arrow, color = '#e9ecf8', size = 64) {
  if (t < t0 || t > t1 + 0.25) return;
  const a = clamp((t - t0) / 0.2) * (1 - clamp((t - t1) / 0.25));
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y); ctx.rotate(rot);
  text(ctx, str, 0, 0, { size, weight: 700, fam: 'Caveat', color, align: 'center' });
  ctx.restore();
  if (arrow) {
    const p = easeOut(clamp((t - t0 - 0.1) / 0.35));
    const [x0, y0, cx1, cy1, x1, y1] = arrow;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    const N = 24;
    let px = x0, py = y0;
    ctx.moveTo(x0, y0);
    for (let i = 1; i <= N * p; i++) {
      const u = i / N;
      px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx1 + u * u * x1;
      py = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy1 + u * u * y1;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (p > 0.95) {
      const ang = Math.atan2(y1 - cy1, x1 - cx1);
      ctx.beginPath();
      ctx.moveTo(x1 - Math.cos(ang - 0.5) * 22, y1 - Math.sin(ang - 0.5) * 22); ctx.lineTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang + 0.5) * 22, y1 - Math.sin(ang + 0.5) * 22);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ================================================================== Teil 1: Einstieg
function mystery(ctx, t, x, y, num, color, t0) {
  appear(ctx, t, t0, x + 190, y + 115, (c) => {
    card(c, x, y, 380, 230, { r: 36, glowColor: color, glowA: 0.6 });
    chip(c, String(num), `Option ${num === 1 ? 'eins' : 'zwei'}`, x + 26, y + 50, { color, size: 26 });
    const bob = Math.sin(t * 3 + num) * 6;
    text(c, '?', x + 190, y + 190 + bob, { size: 120, weight: 900, color: num === 1 ? C.blueL : C.purple, glowColor: color });
  });
}
function part1(ctx, t) {
  group(ctx, t, 0, wt('p1', 4) - 0.22, (c) => {
    const [sx, sy] = shake(t, T.stick, 0.32, 16);
    c.translate(sx, sy);
    wordLine(c, t, words('p1', 0, ['Jetzt', 'dürft', 'ihr']), { y: 720, size: 128 });
    if (t >= T.stick) {
      const k = clamp((t - T.stick) / 0.18);
      sticker(c, 'entscheiden!', 540, 870, { size: 124, scale: lerp(1.8, 1, easeOut(k)), alpha: clamp(k * 3), rot: -0.06 });
    }
  });
  group(ctx, t, wt('p1', 4) - 0.05, T.s2 - 0.2, (c) => {
    wordLine(c, t, words('p1', 4, ['Wir', 'überlegen,']), { y: 395, size: 60, weight: 800, color: '#a7afc8', shadow: 0 });
    wordLine(c, t, words('p1', 6, ['welche', 'Funktion']), { y: 520, size: 112 });
    wordLine(c, t, words('p1', 8, ['als', { w: 'Nächstes', color: C.blueL, glow: C.blueGlow }]), { y: 645, size: 112 });
    wordLine(c, t, words('p1', 10, ['kommen', 'soll.']), { y: 770, size: 112 });
    mystery(c, t, 140, 850, 1, C.blue, wt('p1', 7) + 0.05);
    mystery(c, t, 560, 850, 2, C.purpleD, wt('p1', 9) + 0.05);
    appear(c, t, wt('p1', 10), 540, 965, (cc) => {
      rrect(cc, 490, 935, 100, 60, 30); cc.fillStyle = '#0d1122'; cc.fill(); cc.lineWidth = 2; cc.strokeStyle = 'rgba(255,255,255,0.25)'; cc.stroke();
      text(cc, 'oder', 540, 974, { size: 30, weight: 800, color: '#cfd5ea' });
    });
  });
}

// ================================================================== Teil 2: Website extrem kurz
function urlPill(ctx, t, t0, cx, cy) {
  appear(ctx, t, t0, cx, cy, (c) => {
    c.font = font(800, 46); c.letterSpacing = '-0.5px';
    const tw = c.measureText('deinehandschrift.com').width;
    const w = tw + 64 + 70, h = 92, x = cx - w / 2, y = cy - h / 2;
    card(c, x, y, w, h, { r: 46, glowColor: C.blueGlow, glowA: 0.5 });
    c.save(); rrect(c, x + 16, y + 14, 64, 64, 15); c.clip(); c.drawImage(A.logo, x + 16, y + 14, 64, 64); c.restore();
    text(c, 'deinehandschrift.com', x + 98, cy + 16, { size: 46, weight: 800, align: 'left', ls: -0.5 });
  }, { from: 0.7 });
}
function part2(ctx, t) {
  const outH = wt('p2', 12) - 0.14;
  const end = T.s3 - 0.2;
  group(ctx, t, T.s2, wt('p2', 3) - 0.12, (c) => {
    wordLine(c, t, words('p2', 0, ['Kurz', 'zu', 'uns:']), { y: 275, size: 76, weight: 800, color: '#c3c9de', shadow: 0 });
  }, { dout: 0.14, cy: 250 });
  group(ctx, t, wt('p2', 3), end, (c) => urlPill(c, t, wt('p2', 3), 540, 250));
  group(ctx, t, T.s2, outH, (c) => {
    wordLine(c, t, words('p2', 5, ['Dein', { w: 'Text.', t: wt('p2', 7) }]), { y: 395, size: 100 });
    wordLine(c, t, [{ w: 'In', t: wt('p2', 9) }, { w: 'deiner', t: wt('p2', 9) + 0.08 }], { y: 495, size: 100 });
    wordLine(c, t, [{ w: 'Handschrift.', t: wt('p2', 11), color: C.blueL, glow: C.blueGlow }], { y: 598, size: 106 });
    // iPad mit der echten Schreiben-Seite
    const a = wt('p2', 3) - 0.25;
    if (t >= a) {
      const e = easeOut(clamp((t - a) / 0.5));
      const z = easeInOut(inv(wt('p2', 11), wt('p2', 11) + 0.6, t));
      c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * 140);
      tablet(c, 150, 632, 780, 1.64, (cc, sx, sy, sw, sh) => {
        cc.drawImage(A.ipadWriteL, lerp(0, 600, z), lerp(0, 352, z), lerp(1640, 1040, z), lerp(1000, 634, z), sx, sy, sw, sh);
      });
      c.restore();
    }
  });
  // Kurz-Montage: Mindmap, Zeitstrahl, radierbar in GoodNotes
  group(ctx, t, outH, end, (c) => {
    const items = [
      { t0: wt('p2', 14) - 0.12, y: 350, img: A.mindL, emoji: '🧠', label: 'Mindmap' },
      { t0: wt('p2', 15) - 0.12, y: 640, img: A.timeL, emoji: '📅', label: 'Zeitstrahl' },
    ];
    items.forEach((it, i) => {
      appear(c, t, it.t0, 540, it.y + 120, (cc) => {
        image(cc, it.img, 140, it.y, 800, 220, { r: 26, sx: 0, sy: 0, sw: 980, sh: 269, shadow: 50 });
        tag(cc, it.emoji, it.label, 140 + 120 + i * 10, it.y - 8, { size: 38, rot: i ? 0.05 : -0.05, scale: pop(t, it.t0 + 0.08, 0.35) });
      });
    });
    const t3 = wt('p2', 17) - 0.12;
    appear(c, t, t3, 540, 985, (cc) => {
      rrect(cc, 140, 930, 800, 110, 26); cc.save(); cc.shadowColor = 'rgba(0,0,0,0.55)'; cc.shadowBlur = 50; cc.fillStyle = '#f4f2ec'; cc.fill(); cc.restore();
      cc.drawImage(A.exportBar, 160, 952, 760, 760 * 82 / 984);
      const gx = 160 + 760 * 0.825, gy = 952 + 760 * 82 / 984 / 2;
      tap(cc, t, wt('p2', 19), gx, gy);
      tag(cc, '✏️', 'radierbar in GoodNotes', 400, 920, { size: 38, rot: -0.04, scale: pop(t, t3 + 0.08, 0.35) });
    });
  });
}

// ================================================================== Teil 3: Option 1 – Ästhetische Notizen
const PG = { x: 290, y: 372, w: 500 };
PG.h = PG.w * 2100 / 1480;
const MM = PG.w / 148;
function ring(ctx, t, t0, mx, my, mw, mh, color = C.yellow) {
  if (t < t0) return;
  const p = easeOut(clamp((t - t0) / 0.4));
  const x = PG.x + mx * MM, y = PG.y + my * MM, w = mw * MM, h = mh * MM;
  ctx.save();
  ctx.globalAlpha *= clamp(p * 2);
  rrect(ctx, x - 8, y - 8, w + 16, h + 16, 18);
  const per = 2 * (w + h + 32);
  ctx.setLineDash([per * p, per]);
  ctx.lineWidth = 6; ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 24 + 8 * Math.sin(t * 6);
  ctx.stroke();
  ctx.restore();
}
function notesPage(ctx, img, cx, cy, w, rot, { alpha = 1, shadow = 60 } = {}) {
  const h = w * 2100 / 1480;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = shadow; ctx.shadowOffsetY = shadow * 0.4;
  rrect(ctx, -w / 2, -h / 2, w, h, 12); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip(); ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}
function part3(ctx, t) {
  const end = T.s4 - 0.2;
  optionChip(ctx, t, '1', 'Option eins', C.blue, wt('p3', 0), we('p3', 1) - 0.1, end);
  // Titel groß
  group(ctx, t, wt('p3', 2) - 0.05, we('p3', 3) - 0.08, (c) => {
    wordLine(c, t, words('p3', 2, ['Ästhetische']), { y: 690, size: 132 });
    wordLine(c, t, [{ w: 'Notizen', t: wt('p3', 3), grad: NOTIZ_GRAD, glow: 'rgba(255,170,210,0.9)' }], { y: 870, size: 180 });
    const s0 = wt('p3', 3) + 0.1;
    [[250, 760, 30, '#ffd36b'], [860, 790, 36, '#8ec5ff'], [800, 640, 22, '#ff9ec0'], [300, 905, 20, '#7ee0b5']].forEach(([x, y, r, col], i) => {
      sparkle(c, x, y, r * pop(t, s0 + i * 0.07, 0.4, 2.5), col, t * 0.8 + i);
    });
  });
  const tTitle = we('p3', 3) + 0.05;
  const tFan = wt('p3', 16) - 0.3;
  group(ctx, t, tTitle, end, (c) => {
    wordLine(c, t, [{ w: 'Ästhetische', t: tTitle }, { w: 'Notizen', t: tTitle + 0.06, grad: NOTIZ_GRAD, glow: 'rgba(255,170,210,0.8)' }], { y: 318, size: 78 });
  });
  // Seite: heute → neu
  group(ctx, t, tTitle + 0.05, end, (c) => {
    const a = tTitle + 0.05;
    const e = easeOut(clamp((t - a) / 0.45));
    // Wechsel in den Fächer
    const m = easeInOut(inv(tFan, tFan + 0.36, t));
    const cx = lerp(PG.x + PG.w / 2, 300, m), cy = lerp(PG.y + PG.h / 2 + (1 - e) * 160, 700, m);
    const w = lerp(PG.w, 330, m), rot = lerp(0, -0.09, m);
    const w1 = wt('p3', 7), w2 = we('p3', 10) - 0.25;
    const k = easeInOut(inv(w1, w2, t));
    c.save();
    c.globalAlpha *= e;
    if (m <= 0) {
      const pulse = 1 + 0.025 * [wt('p3', 12), wt('p3', 13), wt('p3', 15)].reduce((s, x) => s + Math.max(0, Math.sin(Math.PI * clamp((t - x) / 0.3))), 0);
      c.translate(cx, cy); c.scale(pulse, pulse); c.translate(-cx, -cy);
      // alt (echte App heute)
      notesPage(c, A.heute, cx, cy, w, 0);
      if (k > 0) {
        const yCut = PG.y + PG.h * k;
        c.save(); c.beginPath(); c.rect(0, 0, W, yCut); c.clip();
        notesPage(c, A.pastell, cx, cy, w, 0, { shadow: 0 });
        c.restore();
        if (k < 1) {
          const g = c.createLinearGradient(0, yCut - 30, 0, yCut + 30);
          g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,240,250,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          c.save(); c.shadowColor = '#ff9ec0'; c.shadowBlur = 40; c.fillStyle = g; c.fillRect(PG.x - 30, yCut - 30, PG.w + 60, 60); c.restore();
          for (let i = 0; i < 6; i++) sparkle(c, PG.x + 20 + ((i * 97 + t * 900) % (PG.w - 40)), yCut + Math.sin(i * 2 + t * 20) * 14, 10 + (i % 3) * 5, NOTIZ_GRAD[i % 4], t * 3 + i);
        }
      }
      // Marker, Kästen, Überschriften
      ring(c, t, wt('p3', 12), 11, 21, 54, 20, '#ff9ec0');
      ring(c, t, wt('p3', 13), 11, 109, 126, 35, C.yellow);
      ring(c, t, wt('p3', 15), 11, 46, 54, 13, '#a58bff');
      ring(c, t, wt('p3', 15) + 0.12, 11, 151, 66, 14, '#7ee0b5');
      tag(c, '🖍️', 'Marker', PG.x + 360, PG.y + 95, { size: 38, rot: 0.06, scale: pop(t, wt('p3', 12) + 0.05, 0.35) });
      tag(c, '🟨', 'Kästen', PG.x + 400, PG.y + 345, { size: 38, rot: -0.05, scale: pop(t, wt('p3', 13) + 0.05, 0.35) });
      tag(c, '✍️', 'Überschriften', PG.x + 420, PG.y + 520, { size: 38, rot: 0.04, scale: pop(t, wt('p3', 15) + 0.05, 0.35) });
    } else {
      notesPage(c, A.pastell, cx, cy, w, rot);
    }
    c.restore();
    // Hinweise heute / neu (Caveat)
    note(c, t, wt('p3', 4), w1 + 0.1, 'heute', 165, 560, -0.12, [175, 585, 215, 660, 275, 690]);
    note(c, t, w2 - 0.1, wt('p3', 11) - 0.05, 'neu!', 900, 520, 0.12, [890, 548, 870, 620, 805, 650], C.yellow, 76);
    // Fächer: Pastell, Clean, Bunt
    if (m > 0) {
      const cards = [[wt('p3', 17) - 0.05, A.clean, 532, 688, 340, 0], [wt('p3', 19) - 0.05, A.bunt, 762, 700, 330, 0.09]];
      cards.forEach(([t0, img, x, y, ww, r]) => {
        if (t < t0) return;
        const e2 = easeOut(clamp((t - t0) / 0.35));
        const s = lerp(0.8, 1, pop(t, t0, 0.4, 1.8));
        c.save(); c.globalAlpha *= e2;
        notesPage(c, img, x, y + (1 - e2) * 200, ww * s, r * e2);
        c.restore();
      });
      const lab = [[wt('p3', 16), '🌸', 'Pastell', 292, 1030, -0.06, '#ffd1e0'], [wt('p3', 17), '🤍', 'Clean', 532, 1022, 0.02, '#ffffff'], [wt('p3', 19), '🌈', 'Bunt', 772, 1030, 0.07, '#ffe27a']];
      lab.forEach(([t0, em, s, x, y, r, bg]) => tag(c, em, s, x, y, { size: 40, rot: r, bg, scale: pop(t, t0, 0.35, 2.2) }));
    }
  });
}

// ================================================================== Teil 4: Option 2 – Dark Mode
function moon(ctx, x, y, r, alpha = 1) {
  if (alpha <= 0.001 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = '#c9b8ff'; ctx.shadowBlur = r * 1.2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.arc(x + r * 0.45, y - r * 0.3, r * 0.82, 0, Math.PI * 2, true);
  ctx.fillStyle = '#f3eeff'; ctx.fill('evenodd');
  ctx.restore();
}
function toggleCard(ctx, t, x, y) {
  card(ctx, x, y, 540, 116, { r: 30 });
  moon(ctx, x + 56, y + 58, 22);
  text(ctx, 'Dark Mode', x + 98, y + 56, { size: 40, weight: 800, align: 'left' });
  text(ctx, 'Vorschau · Website', x + 98, y + 92, { size: 24, weight: 700, align: 'left', color: C.purple });
  const on = easeInOut(clamp((t - T.tapToggle) / 0.22));
  const tx = x + 400, ty = y + 27, tw = 112, th = 62;
  rrect(ctx, tx, ty, tw, th, th / 2);
  ctx.save();
  ctx.fillStyle = on > 0.5 ? C.purpleD : '#3a4157';
  if (on > 0) { ctx.shadowColor = C.purpleD; ctx.shadowBlur = 30 * on; }
  ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.arc(tx + th / 2 + (tw - th) * on, ty + th / 2, th / 2 - 6, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill();
  return [tx + tw / 2, ty + th / 2];
}
function part4(ctx, t) {
  const end = T.s5 - 0.2;
  optionChip(ctx, t, '2', 'Option zwei', C.purpleD, wt('p4', 0), we('p4', 1) - 0.12, end);
  const dm = wt('p4', 2);
  group(ctx, t, dm - 0.05, we('p4', 3) + 0.12, (c) => {
    moon(c, 540, 520, 70 * pop(t, dm, 0.45, 2.2), clamp((t - dm) / 0.15));
    wordLine(c, t, words('p4', 2, [{ w: 'Dark', glow: 'rgba(165,139,255,0.9)' }, { w: 'Mode', glow: 'rgba(165,139,255,0.9)' }]), { y: 820, size: 190 });
  });
  const tT = we('p4', 3) + 0.2;
  const tTab = wt('p4', 14) - 0.08;
  group(ctx, t, tT, end, (c) => {
    wordLine(c, t, [{ w: 'Dark', t: tT, glow: 'rgba(165,139,255,0.8)' }, { w: 'Mode', t: tT + 0.06, glow: 'rgba(165,139,255,0.8)' }], { y: 318, size: 84 });
  });
  // Schalter + Handy
  let tapPt = [740, 430];
  group(ctx, t, tT + 0.05, tTab, (c) => {
    appear(c, t, tT + 0.05, 540, 430, (cc) => { tapPt = toggleCard(cc, t, 270, 372); });
    const a = tT + 0.15;
    const e = easeOut(clamp((t - a) / 0.5));
    const swipe = easeInOut(inv(wt('p4', 9) - 0.05, wt('p4', 9) + 0.3, t));
    fadeBottom(c, 1000, 1110, (l) => {
      l.globalAlpha = e;
      l.translate(0, (1 - e) * 220);
      phone(l, 300, 520, 480, (cc, sx, sy, sw, sh) => {
        const sb = sw * 0.115;
        const draw = (img, off, k) => { cc.drawImage(img, sx + off, sy + sb, sw, sh); statusBar(cc, sx + off, sy, sw, sb, A.top[k].bg, A.top[k].fg); };
        if (swipe < 1) {
          draw(A.landingL, -swipe * sw, 'landingL');
          if (t >= T.tapToggle) {
            const r = easeInOut(clamp((t - T.tapToggle - 0.05) / 0.6)) * 1400;
            cc.save(); cc.beginPath(); cc.arc(tapPt[0], tapPt[1] - (1 - e) * 220, r, 0, Math.PI * 2); cc.clip();
            draw(A.landingD, -swipe * sw, 'landingD'); cc.restore();
          }
        }
        if (swipe > 0) draw(A.writeD, (1 - swipe) * sw, 'writeD');
      });
    });
    tap(c, t, T.tapToggle, tapPt[0], tapPt[1]);
    tag(c, '😌', 'Angenehm für die Augen', 540, 900, { size: 40, rot: -0.05, scale: pop(t, wt('p4', 12) - 0.05, 0.35, 2.2) });
  }, { cy: 700 });
  // iPad mit dunkler Mindmap
  group(ctx, t, tTab, end, (c) => {
    appear(c, t, tTab, 540, 730, (cc) => {
      const z = easeInOut(inv(tTab, end, t));
      tablet(cc, 140, 420, 800, 1.312, (x2, sx, sy, sw, sh) => {
        x2.drawImage(A.ipadMindD, lerp(0, 60, z), lerp(0, 46, z), lerp(1640, 1520, z), lerp(1250, 1158, z), sx, sy, sw, sh);
      });
      tag(cc, '🌙', 'Lernen am Abend', 560, 1035, { size: 42, rot: 0.04, scale: pop(t, wt('p4', 16) - 0.05, 0.35, 2.2) });
    }, { rise: 120 });
  });
}

// ================================================================== Teil 5: Abstimmung und Abschluss
function checkTile(ctx, t, t0, x, y, s) {
  const k = pop(t, t0, 0.4, 2.2);
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y); ctx.scale(k, k);
  ctx.shadowColor = C.green; ctx.shadowBlur = 60;
  rrect(ctx, -s / 2, -s / 2, s, s, s * 0.24); ctx.fillStyle = C.greenD; ctx.fill();
  ctx.shadowColor = 'transparent';
  const g = ctx.createLinearGradient(0, -s / 2, 0, s / 2); g.addColorStop(0, '#4be38a'); g.addColorStop(1, '#1fa955');
  ctx.fillStyle = g; ctx.fill();
  const p = easeOut(clamp((t - t0 - 0.12) / 0.3));
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  const pts = [[-0.24, 0.02], [-0.06, 0.2], [0.26, -0.16]];
  ctx.moveTo(pts[0][0] * s, pts[0][1] * s);
  if (p < 0.4) { const u = p / 0.4; ctx.lineTo(lerp(pts[0][0], pts[1][0], u) * s, lerp(pts[0][1], pts[1][1], u) * s); }
  else { ctx.lineTo(pts[1][0] * s, pts[1][1] * s); const u = (p - 0.4) / 0.6; ctx.lineTo(lerp(pts[1][0], pts[2][0], u) * s, lerp(pts[1][1], pts[2][1], u) * s); }
  ctx.stroke();
  ctx.restore();
}
function optionRow(ctx, t, t0, y, kind, active) {
  appear(ctx, t, t0, 540, y + 75, (c) => {
    const col = kind === 1 ? C.blueGlow : C.purpleD;
    card(c, 140, y, 800, 150, { r: 30, glowColor: col, glowA: active });
    // Vorschaubild
    c.save();
    if (kind === 1) {
      notesPage(c, A.mint, 222, y + 75, 84, -0.12, { shadow: 12 });
      notesPage(c, A.pastell, 210, y + 75, 88, 0.05, { shadow: 14 });
    } else {
      rrect(c, 172, y + 14, 92, 122, 16); c.clip();
      c.drawImage(A.landingD, 0, 0, 1170, 1552, 172, y + 14, 92, 122);
    }
    c.restore();
    text(c, kind === 1 ? '📝' : '🌙', 300, y + 92, { size: 46, fam: EMO, align: 'left' });
    text(c, kind === 1 ? 'Ästhetische Notizen' : 'Dark Mode', 368, y + 92, { size: 50, weight: 900, align: 'left', maxW: 540, ls: -1 });
  });
}
function typed(t) {
  const s1 = 'Ästhetische Notizen', s2 = 'Dark Mode';
  if (t < T.type1[0]) return '';
  if (t < T.del[0]) return s1.slice(0, Math.round(s1.length * clamp((t - T.type1[0]) / (T.type1[1] - T.type1[0]))));
  if (t < T.type2[0]) return s1.slice(0, Math.round(s1.length * (1 - clamp((t - T.del[0]) / (T.del[1] - T.del[0])))));
  return s2.slice(0, Math.round(s2.length * clamp((t - T.type2[0]) / (T.type2[1] - T.type2[0]))));
}
function voteBar(ctx, t, y, emoji, label, color, f) {
  text(ctx, emoji, 180, y, { size: 36, fam: EMO, align: 'left' });
  text(ctx, label, 236, y, { size: 38, weight: 800, align: 'left' });
  text(ctx, '?', 900, y, { size: 40, weight: 900, align: 'right', color: '#cfd5ea' });
  rrect(ctx, 180, y + 26, 720, 40, 20); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
  rrect(ctx, 180, y + 26, Math.max(40, 720 * f), 40, 20);
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 30;
  const g = ctx.createLinearGradient(180, 0, 900, 0); g.addColorStop(0, color); g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
}
function part5(ctx, t) {
  const tA = wt('p5', 0), tB = wt('p5', 2), tC = wt('p5', 11), tD = wt('p5', 16);
  group(ctx, t, tA - 0.1, tB - 0.18, (c) => {
    checkTile(c, t, tA, 540, 590, 170);
    wordLine(c, t, words('p5', 0, ['Ihr']), { y: 850, size: 124 });
    wordLine(c, t, words('p5', 1, [{ w: 'entscheidet!', color: C.yellow, glow: 'rgba(245,197,66,0.9)' }]), { y: 990, size: 150 });
  });
  group(ctx, t, tB - 0.05, tC - 0.15, (c) => {
    wordLine(c, t, words('p5', 2, ['Schreibt', 'in', 'die']), { y: 300, size: 84 });
    wordLine(c, t, words('p5', 5, [{ w: 'Kommentare:', color: C.blueL, glow: C.blueGlow }]), { y: 405, size: 106 });
    appear(c, t, tB + 0.25, 540, 560, (cc) => {
      card(cc, 140, 470, 800, 190, { r: 32 });
      const g = cc.createLinearGradient(170, 500, 214, 544); g.addColorStop(0, C.blueL); g.addColorStop(1, C.purpleD);
      cc.beginPath(); cc.arc(192, 522, 22, 0, Math.PI * 2); cc.fillStyle = g; cc.fill();
      text(cc, 'Du · Kommentar', 228, 532, { size: 28, weight: 700, color: C.grey, align: 'left' });
      const s = typed(t);
      const w = text(cc, s, 176, 618, { size: 50, weight: 800, align: 'left', ls: -0.5 });
      if (Math.floor(t * 2.4) % 2 === 0 || (t > T.type1[0] && t < T.type2[1])) { cc.fillStyle = '#fff'; cc.fillRect(180 + w, 578, 5, 50); }
      const sent = clamp((t - T.send) / 0.15);
      cc.save(); cc.shadowColor = sent > 0 ? C.green : C.blueGlow; cc.shadowBlur = 30;
      cc.beginPath(); cc.arc(880, 604, 36, 0, Math.PI * 2); cc.fillStyle = sent > 0 ? C.greenD : C.blue; cc.fill(); cc.restore();
      cc.fillStyle = '#fff'; cc.beginPath(); cc.moveTo(866, 588); cc.lineTo(898, 604); cc.lineTo(866, 620); cc.lineTo(872, 604); cc.closePath(); cc.fill();
      tap(cc, t, T.send, 880, 604);
    });
    optionRow(c, t, T.type1[0] - 0.05, 700, 1, t >= T.type1[0] && t < T.del[0] + 0.1 ? 1 : 0.15);
    appear(c, t, wt('p5', 8), 540, 880, (cc) => text(cc, 'oder', 540, 890, { size: 36, weight: 800, color: '#a7afc8' }));
    optionRow(c, t, T.type2[0] - 0.05, 912, 2, t >= T.type2[0] ? 1 : 0.15);
  });
  group(ctx, t, tC - 0.1, tD - 0.15, (c) => {
    wordLine(c, t, words('p5', 11, ['Ihr', 'habt']), { y: 520, size: 76, weight: 800, color: '#a7afc8', shadow: 0 });
    wordLine(c, t, [{ w: '2', t: wt('p5', 13), grad: ['#ffffff', '#a9b9ff'], glow: 'rgba(110,140,255,0.95)' }, { w: 'Tage', t: wt('p5', 14), grad: ['#ffffff', '#a9b9ff'], glow: 'rgba(110,140,255,0.95)' }], { y: 830, size: 300, ls: -12 });
    wordLine(c, t, words('p5', 15, ['Zeit.']), { y: 990, size: 100 });
  });
  group(ctx, t, tD - 0.1, T.end - 0.1, (c) => {
    wordLine(c, t, words('p5', 16, ['Die', 'Funktion', 'mit', 'den']), { y: 290, size: 64, weight: 800, color: '#a7afc8', shadow: 0 });
    wordLine(c, t, words('p5', 20, ['meisten', { w: 'Stimmen', color: C.green, glow: 'rgba(61,220,122,0.9)' }]), { y: 405, size: 104 });
    appear(c, t, wt('p5', 21), 540, 640, (cc) => {
      card(cc, 140, 470, 800, 330, { r: 32 });
      const k = clamp((t - wt('p5', 21)) / (T.end - wt('p5', 21)));
      const f1 = 0.16 + 0.34 * easeInOut(k) + 0.05 * Math.sin(t * 5.1) * (1 - k * 0.6);
      const f2 = 0.14 + 0.36 * easeInOut(k) + 0.05 * Math.sin(t * 5.1 + 2.4) * (1 - k * 0.6);
      voteBar(cc, t, 560, '📝', 'Ästhetische Notizen', C.blueGlow, f1);
      voteBar(cc, t, 700, '🌙', 'Dark Mode', C.purpleD, f2);
      // +1 Blasen
      [[0.15, 0], [0.32, 1], [0.48, 0], [0.62, 1], [0.78, 0], [0.9, 1]].forEach(([q, row], i) => {
        const tq = wt('p5', 21) + q * (T.end - wt('p5', 21));
        if (t < tq || t > tq + 0.7) return;
        const u = (t - tq) / 0.7;
        const fx = 180 + 720 * (row ? f2 : f1);
        text(cc, '+1', fx - 10, (row ? 726 : 586) - u * 70, { size: 34, weight: 900, color: row ? C.purple : C.blueL, alpha: 1 - u });
      });
    });
    wordLine(c, t, words('p5', 22, ['setzen', 'wir', 'als']), { y: 905, size: 84 });
    wordLine(c, t, words('p5', 25, [{ w: 'Nächstes', color: C.blueL, glow: C.blueGlow }, 'um!']), { y: 1030, size: 112 });
  });
  // Abschlusskarte
  group(ctx, t, T.end - 0.05, T.dur + 1, (c) => {
    appear(c, t, T.end, 540, 420, (cc) => {
      glow(cc, 540, 420, 220, 'rgba(77,107,255,0.6)');
      cc.save(); rrect(cc, 455, 335, 170, 170, 40); cc.clip(); cc.drawImage(A.logo, 455, 335, 170, 170); cc.restore();
    }, { from: 0.5 });
    appear(c, t, T.end + 0.12, 540, 600, (cc) => text(cc, 'deinehandschrift.com', 540, 610, { size: 56, weight: 800, ls: -0.5 }));
    wordLine(c, t, [{ w: 'Ihr', t: T.end + 0.2 }, { w: 'entscheidet.', t: T.end + 0.3, color: C.yellow, glow: 'rgba(245,197,66,0.85)' }], { y: 770, size: 120 });
    appear(c, t, T.end + 0.45, 540, 880, (cc) => {
      tag(cc, '📝', 'Ästhetische Notizen', 540, 890, { size: 46, rot: -0.03, bg: '#dfe6ff' });
      text(cc, 'oder', 540, 988, { size: 36, weight: 800, color: '#a7afc8' });
      tag(cc, '🌙', 'Dark Mode', 540, 1068, { size: 46, rot: 0.03, bg: '#e7deff' });
    });
  });
  // ZACK!
  if (t >= T.zack) {
    const k = clamp((t - T.zack) / 0.16);
    const [sx, sy] = shake(t, T.zack, 0.3, 12);
    ctx.save();
    ctx.translate(505 + sx, 1335 + sy); ctx.rotate(-0.1); ctx.scale(lerp(1.9, 1, easeOut(k)), lerp(1.9, 1, easeOut(k)));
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
  // leichter Kamera-Puls bei jedem Teilwechsel
  const starts = [T.s2, T.s3, T.s4, T.s5, T.end];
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
  subtitles(ctx, t);
  zack(ctx, t);
  // Übergänge: Lichtstreif + Farbblitz
  streak(ctx, t, T.s2 - 0.2); flash(ctx, t, T.s2, 'rgba(60,90,255,0.9)');
  streak(ctx, t, T.s3 - 0.2, { dir: -1 }); flash(ctx, t, T.s3, 'rgba(255,140,200,0.85)');
  streak(ctx, t, T.s4 - 0.2); flash(ctx, t, T.s4, 'rgba(140,100,255,0.9)');
  streak(ctx, t, T.s5 - 0.2, { dir: -1 }); flash(ctx, t, T.s5, 'rgba(60,220,120,0.8)');
  flash(ctx, t, T.stick, 'rgba(245,197,66,0.8)', { peak: 0.35, d: 0.3, y: 870 });
  flash(ctx, t, wt('p5', 13), 'rgba(110,140,255,0.9)', { peak: 0.35, d: 0.4, y: 760 });
  flash(ctx, t, T.end, 'rgba(60,90,255,0.9)', { peak: 0.4 });
  flash(ctx, t, T.zack, 'rgba(245,197,66,0.9)', { peak: 0.3, d: 0.3, y: 1335 });
  // ganz am Anfang aus Schwarz
  if (t < 0.12) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.12})`; ctx.fillRect(0, 0, W, H); }
}

// ------------------------------------------------------------------ Geräusche (für sound.py)
function buildCues() {
  cue(T.stick, 'hit'); cue(T.stick, 'pop', 0.7);
  cue(wt('p1', 7) + 0.05, 'pop'); cue(wt('p1', 9) + 0.05, 'pop'); cue(wt('p1', 10), 'tick');
  for (const s of [T.s2, T.s3, T.s4, T.s5]) cue(s - 0.2, 'whoosh');
  cue(T.s3 - 1.2, 'riser', 0.6); cue(T.s5 - 1.0, 'riser', 0.6);
  // Teil 2
  cue(wt('p2', 3), 'pop'); cue(wt('p2', 3) - 0.25, 'swoosh', 0.6); cue(wt('p2', 11), 'zoom', 0.6);
  cue(wt('p2', 12) - 0.14, 'whoosh', 0.6);
  cue(wt('p2', 14) - 0.12, 'card'); cue(wt('p2', 15) - 0.12, 'card'); cue(wt('p2', 17) - 0.12, 'card');
  cue(wt('p2', 19), 'click'); cue(wt('p2', 19) + 0.12, 'ding', 0.7);
  // Teil 3
  cue(wt('p3', 0), 'pop'); cue(we('p3', 1) - 0.1, 'swoosh', 0.5);
  cue(wt('p3', 3), 'hit', 0.8); cue(wt('p3', 3) + 0.1, 'sparkle', 0.8);
  cue(we('p3', 3) + 0.05, 'swoosh', 0.6);
  cue(wt('p3', 7), 'magic');
  cue(we('p3', 10) - 0.35, 'pop', 0.6);
  cue(wt('p3', 12), 'pop'); cue(wt('p3', 13), 'pop'); cue(wt('p3', 15), 'pop');
  cue(wt('p3', 16) - 0.3, 'swoosh', 0.6);
  cue(wt('p3', 16), 'card'); cue(wt('p3', 17) - 0.05, 'card'); cue(wt('p3', 19) - 0.05, 'card');
  // Teil 4
  cue(wt('p4', 0), 'pop'); cue(we('p4', 1) - 0.12, 'swoosh', 0.5);
  cue(wt('p4', 2), 'lightsoff');
  cue(we('p4', 3) + 0.2, 'swoosh', 0.6);
  cue(T.tapToggle, 'click'); cue(T.tapToggle + 0.02, 'switch'); cue(T.tapToggle + 0.08, 'darkwhoosh');
  cue(wt('p4', 9) - 0.05, 'swipe'); cue(wt('p4', 12) - 0.05, 'pop');
  cue(wt('p4', 14) - 0.08, 'swoosh'); cue(wt('p4', 14), 'sparkle', 0.6); cue(wt('p4', 16) - 0.05, 'pop');
  // Teil 5
  cue(wt('p5', 0), 'ding'); cue(wt('p5', 1), 'hit', 0.7);
  cue(wt('p5', 2) + 0.25, 'pop');
  const s1 = 'Ästhetische Notizen', s2 = 'Dark Mode';
  for (let i = 0; i < s1.length; i++) if (s1[i] !== ' ') cue(T.type1[0] + (T.type1[1] - T.type1[0]) * (i + 0.5) / s1.length, 'key', 0.5);
  cue(T.del[0] + 0.02, 'key', 0.5); cue(T.del[0] + 0.12, 'key', 0.45);
  for (let i = 0; i < s2.length; i++) if (s2[i] !== ' ') cue(T.type2[0] + (T.type2[1] - T.type2[0]) * (i + 0.5) / s2.length, 'key', 0.5);
  cue(T.type1[0] - 0.05, 'pop', 0.7); cue(T.type2[0] - 0.05, 'pop', 0.7);
  cue(T.send, 'click'); cue(T.send + 0.05, 'send');
  cue(wt('p5', 11) - 0.1, 'whoosh', 0.6); cue(wt('p5', 13), 'hit');
  cue(wt('p5', 16) - 0.1, 'whoosh', 0.6); cue(wt('p5', 21), 'pop');
  [0.15, 0.32, 0.48, 0.62, 0.78, 0.9].forEach((q) => cue(wt('p5', 21) + q * (T.end - wt('p5', 21)), 'tick', 0.5));
  cue(T.end - 0.05, 'whoosh'); cue(T.end, 'chime');
  cue(T.zack, 'zack');
  CUES.sort((a, b) => a.t - b.t);
}
