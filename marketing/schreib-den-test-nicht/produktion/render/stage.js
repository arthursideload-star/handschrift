// Bühne für „Schreib den Test nicht – Teil 1“: Zeitplan aus den gemessenen Sprachaufnahmen (data/vo.json),
// Einstellungen und Übergänge, Untertitel, Regel-Zettel, Geräusch-Zeitpunkte für audio/mix.py.
import { W, H, INK, COL, FONT, clamp, lerp, ease, easeOut, ramp, wob, txt, wrap, measure, ruleCard, vignette } from './lib.js';
import * as SC from './scenes.js';
import { zackSVG, tipOf, ZACK_VIEW } from './zack-figur.js';

let c, canvas, VO, TL, EVENTS, offA, offB, cA, cB;
const FPS = 30;

export const RULES = [
  'Beantworte KEINE Frage ehrlich.',
  'Pass auf, wer zuerst fertig ist.',
  'Diese Prüfung gibt es nur in EINEM Raum. In DEINEM.',
  'Voss arbeitet NICHT an dieser Schule.',
  'Dein Vater hat das herausgefunden. Darum bist du in dieser Klasse.',
];

// ---------------------------------------------------------------- Zeitplan
export function buildTimeline(vo) {
  let t = 0; const Q = {};
  const line = (id, gap = 0.12) => { t += gap; Q[id] = { start: t, end: t + vo[id].dur }; t = Q[id].end; };
  const cue = (n, gap = 0) => { t += gap; Q[n] = t; };
  const wait = (d) => { t += d; };
  cue('start'); wait(0.3);
  line('L01', 0);
  cue('desk1', 0.06); line('L02', 0.16);
  cue('emil1', 0.05); line('L03', 0.14);
  cue('desk2', 0.08); cue('zackWake', 0.25); line('L04', 0.28); cue('r1', 0.0); wait(0.85);
  cue('emil2'); line('L06', 0.22);
  cue('front2', 0.0); line('L07', 0.1);
  cue('r2', 0.08); wait(0.7);
  cue('front3'); cue('noahUp', 0.1); line('L08', 0.1); cue('vossIn', 0.04); line('L09', 0.7); cue('exit', 0.04); wait(0.25);
  Q.exitDone = Q.exit + 1.25;
  cue('emil3'); line('L10', 0.1);
  cue('window', 0.06); line('L11', 0.35); wait(0.0);
  cue('r3', 0.05); wait(1.2);
  cue('brandt1'); line('L14', 0.1);
  cue('emil4', 0.04); line('L15', 0.1);
  cue('brandt2', 0.04); line('L16', 0.08);
  cue('hall', 0.15); line('L17', 0.35); cue('vossTurn', 0.04); line('L18', 0.26); cue('r4', 0.0); wait(0.7); line('L19', 0); cue('run', 0.02); wait(0.85);
  cue('door'); line('L20', 0.3); cue('doorOpen', 0.03); line('L22', 0.75); line('L23', 0.06);
  cue('monitor', 0.08); line('L25', 0.3); cue('r5', 0.05); wait(0.9);
  cue('hahn2'); line('L26', 0.06); line('L27', 0.16);
  cue('grab', 0.1); line('L29', 0.3);
  cue('hahn3', 0.06); line('L31', 0.1); line('L33', 0.14); line('L34', 0.18); cue('tilt', 0.1); wait(1.0);
  cue('end'); line('L35', 0.3); cue('ps', 0.1); wait(3.0); cue('fin');
  Q.total = t;
  return Q;
}

const SHOTS = [
  ['start', 'front'], ['desk1', 'desk', 'tiltDown'], ['emil1', 'emil', 'panRight', { mood: 'worried', look: [-0.3, 0.3] }],
  ['desk2', 'desk', 'panLeft'], ['emil2', 'emil', 'panRight', { show: 'emil2', mood: 'shock', look: [0.4, 0.8] }], ['front2', 'front', 'panLeft'],
  ['r2', 'desk', 'tiltDown'], ['front3', 'front', 'tiltUp'], ['emil3', 'emil', 'panRight', { mood: 'scared', look: [0.9, -0.3] }],
  ['window', 'window', 'panRight'], ['brandt1', 'brandt', 'panLeft', { armR: 'out', mood: 'angry' }], ['emil4', 'emil', 'panRight', { armR: 'raise', mood: 'worried', look: [-0.9, -0.1] }],
  ['brandt2', 'brandt', 'panLeft', { armR: 'down', mood: 'neutral', look: [-0.9, 0.1] }], ['hall', 'hall', 'fade'], ['run', 'hallRun', 'panRight'],
  ['door', 'door', 'cut'], ['monitor', 'monitor', 'panRight'], ['hahn2', 'hahn', 'panLeft', { hahn2: true }], ['grab', 'grab', 'panRight'],
  ['hahn3', 'hahn', 'panLeft', { hahn3: true }], ['tilt', 'zackClose', 'tiltDown'], ['end', 'end', 'fade'],
];
const SCENE = { front: SC.sceneFront, desk: SC.sceneDesk, emil: SC.sceneEmil, window: SC.sceneWindow, brandt: SC.sceneBrandt, hall: SC.sceneHall, hallRun: SC.sceneHallRun, door: SC.sceneDoor, monitor: SC.sceneMonitor, hahn: SC.sceneHahn, grab: SC.sceneGrab, zackClose: SC.sceneZackClose, end: SC.sceneEnd };
const TR = { cut: 0.08, fade: 0.36, panRight: 0.3, panLeft: 0.3, tiltDown: 0.3, tiltUp: 0.3 };

// ---------------------------------------------------------------- Sprecher: Lippen, Untertitel
function activeLine(t, spk) {
  for (const [id, v] of Object.entries(VO)) { const q = TL[id]; if (v.spk === spk && t >= q.start && t < q.end) return id; }
  return null;
}
function talk(t, spk) {
  const id = activeLine(t, spk); if (!id) return 0;
  const e = VO[id].env, i = (t - TL[id].start) * FPS, i0 = Math.floor(i), f = i - i0;
  const v = lerp(e[i0] || 0, e[i0 + 1] || 0, f);
  return clamp(Math.pow(v, 0.7) * 1.1);
}
function lineWords(id) {
  const v = VO[id], words = v.text.replace(/…/g, '… ').split(/\s+/).filter((w) => w && w !== '…');
  let times;
  if (v.words.length === words.length) times = v.words.map((w) => w[1]);
  else { // nach Zeichen verteilen
    const tot = words.reduce((a, w) => a + w.length + 1, 0); let acc = 0; const d = v.words.length ? v.words[v.words.length - 1][2] : v.dur;
    times = words.map((w) => { const s = acc / tot * d; acc += w.length + 1; return s; });
  }
  return words.map((w, i) => ({ w, t: TL[id].start + times[i] }));
}
function subtitles(t) {
  let cur = null;
  for (const id of Object.keys(VO)) { const q = TL[id]; if (t >= q.start - 0.04 && t < q.end + 0.22) cur = id; }
  if (!cur) return;
  const words = lineWords(cur);
  // in Sätze teilen, damit höchstens zwei Zeilen zu sehen sind
  const chunks = []; let ch = [];
  words.forEach((w, i) => { ch.push(w); if (/[.?!]$/.test(w.w) && i < words.length - 1 && ch.length > 1) { chunks.push(ch); ch = []; } });
  if (ch.length) chunks.push(ch);
  let k = 0; chunks.forEach((cc, i) => { if (t >= cc[0].t - 0.05) k = i; });
  const show = chunks[k];
  const size = 70, maxW = 800, lh = 84, cx = 500, cy = 1236;
  const lines = []; let ln = [];
  for (const w of show) { const test = [...ln, w].map((x) => x.w.toUpperCase()).join(' '); if (measure(test, size) > maxW && ln.length) { lines.push(ln); ln = [w]; } else ln.push(w); }
  if (ln.length) lines.push(ln);
  const pop = easeOut(ramp(t, show[0].t - 0.05, show[0].t + 0.1));
  lines.forEach((L, li) => {
    const y = cy + (li - (lines.length - 1) / 2) * lh;
    const s = L.map((x) => x.w.toUpperCase()).join(' '); let x = cx - measure(s, size) / 2;
    for (const w of L) {
      const ws = w.w.toUpperCase(); const ww = measure(ws, size);
      const on = t >= w.t - 0.02;
      txt(ws, x + ww / 2, y + (1 - pop) * 16, { size: on ? size : size, fill: on ? (lastWord(show, t) === w ? COL.yellow : '#fff') : 'rgba(255,255,255,0.92)', stroke: INK, lw: 14, alpha: 0.4 + 0.6 * pop });
      x += ww + measure(' ', size);
    }
  });
}
function lastWord(ws, t) { let r = null; for (const w of ws) if (t >= w.t - 0.02) r = w; return r; }

// ---------------------------------------------------------------- Zack: Gesicht und Haltung über die Zeit
const ZCACHE = new Map(); let PENDING = new Set();
function zkey(o) { return JSON.stringify([o.pose, o.face, !!o.blink, o.look || [0, 0], o.ptr ?? null, !!o.mirror]); }
function zackDraw(o) {
  const key = zkey(o);
  const img = ZCACHE.get(key);
  if (!img) { PENDING.add(key); return; }
  if (!(img instanceof Image)) return;
  const pose = o.pose || 'zeigen', size = o.size, k = size / ZACK_VIEW;
  const [tx, ty] = tipOf(pose);
  c.save(); c.translate(o.x, o.y); c.rotate(o.rot || 0);
  c.drawImage(img, -tx * k, -ty * k, size, size);
  c.restore();
}
async function loadPending() {
  const jobs = [];
  for (const key of PENDING) {
    if (ZCACHE.has(key)) continue;
    const [pose, face, blink, look, ptr, mirror] = JSON.parse(key);
    const svg = zackSVG({ pose, face, blink, look, ptr: ptr ?? undefined, mirror, px: 900 });
    const im = new Image(); ZCACHE.set(key, 'lädt');
    jobs.push(new Promise((ok) => { im.onload = () => { ZCACHE.set(key, im); ok(); }; im.onerror = () => { console.error('Zack-Bild fehlt', key); ok(); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }));
  }
  PENDING = new Set();
  await Promise.all(jobs);
}
function zackState(t) {
  const Q = TL, tk = talk(t, 'ZACK');
  const blinkAw = ((t * 0.43 + 0.31) % 1) < 0.05;
  const z = { pose: 'zeigen', face: 'smirk', blink: blinkAw, look: [0, 0], ptr: -40 };
  const during = (a, b) => t >= a && t < b;
  const write = (i) => { const r = Q['r' + (i + 1)]; return during(r, r + 1.0); };
  if (t < Q.zackWake) { z.face = 'benommen'; z.blink = true; z.ptr = 60; }
  else if (t < Q.L04.start) { z.face = t < Q.zackWake + 0.2 ? 'benommen' : 'staunen'; z.blink = false; z.look = [0, -3]; }
  else if (during(Q.L04.start, Q.L04.end + 0.1)) { z.face = tk > 0.25 ? 'offen' : 'smirk'; z.look = [0, -3]; z.ptr = -70; }
  else if ([0, 1, 2, 3, 4].some(write)) { z.face = 'konzentriert'; z.ptr = 30; }
  else if (during(Q.L07.start, Q.L07.end)) { z.face = 'oops'; z.look = [3, 0]; }
  else if (during(Q.noahUp, Q.window + 3)) { z.face = 'staunen'; z.pose = 'zeigen'; z.ptr = -60; z.look = [4, -2]; }
  else if (during(Q.brandt1, Q.hall)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(Q.L19.start - 0.05, Q.run + 0.5)) { z.face = 'offen'; z.pose = 'staunen'; z.blink = false; }
  else if (during(Q.run, Q.door + 1)) { z.face = 'staunen'; z.pose = 'staunen'; }
  else if (during(Q.L22.start, Q.r5)) { z.face = 'staunen'; z.look = [3, -3]; }
  else if (during(Q.L26.start, Q.L27.end)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(Q.grab, Q.hahn3)) { z.face = 'staunen'; z.pose = 'staunen'; }
  else if (during(Q.L34.start, Q.tilt + 0.5)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(Q.tilt + 0.5, Q.end)) { z.face = 'oops'; z.look = [0, -4]; z.blink = t > Q.tilt + 1.05 && t < Q.tilt + 1.13; z.ptr = 20; }
  else if (t >= Q.end) { z.pose = 'zeigen'; z.ptr = -35; z.face = tk > 0.25 ? 'offen' : (t > Q.L35.end ? 'zwinkern' : 'smirk'); z.look = [2, -2]; }
  if (z.pose !== 'zeigen') delete z.ptr;
  if (!['smirk', 'zwinkern', 'staunen', 'konzentriert', 'oops', 'offen', 'benommen'].includes(z.face)) z.blink = false;
  return z;
}

// ---------------------------------------------------------------- Bildzustand
function knockTimes() {
  const w = TL.L11.start, d = TL.L20.start;
  return [w - 0.08, w + 0.2, w + 0.6, w + 0.84, d - 0.45, d - 0.26, d - 0.07, d + 0.8, d + 1.0];
}
let KNOCKS = [];
function knock(t) { let v = 0; for (const k of KNOCKS) if (t >= k && t < k + 0.16) v = Math.max(v, Math.sin(Math.PI * (t - k) / 0.16)); return v; }
function notesAt(t) {
  const out = [];
  for (let i = 0; i < 5; i++) { const r = TL['r' + (i + 1)]; if (t > r) out.push({ i, u: ramp(t, r + 0.05, r + 0.95) }); }
  return out;
}
function writingAt(t) {
  for (let i = 0; i < 5; i++) { const r = TL['r' + (i + 1)]; if (t >= r && t < r + 1.0) return { i, u: ramp(t, r + 0.05, r + 0.95) }; }
  return null;
}
function state(t) {
  return {
    t, Q: TL, talk: (spk) => talk(t, spk), blink: (seed) => ((t + seed * 1.37) % 3.3) < 0.12,
    zack: zackDraw, zackState: zackState(t), notes: notesAt(t), writing: writingAt(t), knock,
  };
}
function shotIndex(t) { let k = 0; SHOTS.forEach((s, i) => { if (t >= TL[s[0]]) k = i; }); return k; }
function drawShot(i, t) {
  const [, name, , opt = {}] = SHOTS[i];
  const S = state(t);
  const o = { ...opt };
  if (typeof o.show === 'string') o.show = TL[o.show] + 0.05;
  if (o.hahn2) { o.zoom = 1 + ease(ramp(t, TL.L27.start, TL.L27.end + 0.3)) * 0.12; o.mood = t > TL.L27.start ? 'sinister' : 'worried'; o.look = [0, 0.15]; }
  if (o.hahn3) { o.zoom = 1.08 + ease(ramp(t, TL.L34.start, TL.L34.end)) * 0.14; o.mood = t > TL.L34.start ? 'sinister' : 'smirk'; o.armR = 'down'; }
  if (name === 'desk' && TL.zackWake <= t && t < TL.L04.end) o.lift = ease(ramp(t, TL.zackWake, TL.zackWake + 0.4));
  SCENE[name](S, o);
}

// ---------------------------------------------------------------- Bild zur Zeit t
export function frame(t) {
  const i = shotIndex(t);
  const next = SHOTS[i + 1];
  // Übergang zur nächsten Einstellung, falls sie gleich beginnt
  let trans = null;
  if (next) { const d = TR[next[2] || 'cut']; const ts = TL[next[0]]; if (t >= ts - d * 0.5) trans = { from: i, to: i + 1, u: ramp(t, ts - d * 0.5, ts + d * 0.5), kind: next[2] || 'cut' }; }
  const cur = SHOTS[i]; if (!trans && i > 0) { const d = TR[cur[2] || 'cut']; const ts = TL[cur[0]]; if (t < ts + d * 0.5) trans = { from: i - 1, to: i, u: ramp(t, ts - d * 0.5, ts + d * 0.5), kind: cur[2] || 'cut' }; }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  const hand = (fn) => { // Handkamera: leichtes Wackeln
    const isEnd = SHOTS[shotIndex(t)][1] === 'end';
    const a = isEnd ? 0.3 : 1;
    c.save(); c.translate(W / 2, H / 2); c.rotate(wob(t, 71, 0.7) * 0.004 * a); c.scale(1.025, 1.025); c.translate(-W / 2 + wob(t, 72, 0.8) * 5 * a, -H / 2 + wob(t, 73, 0.9) * 5 * a);
    fn(); c.restore();
  };
  if (!trans || trans.kind === 'cut') hand(() => drawShot(trans && trans.u >= 0.5 ? trans.to : (trans ? trans.from : i), t));
  else {
    const u = ease(trans.u);
    SC.bindScenes(cA); cA.setTransform(1, 0, 0, 1, 0, 0); cA.fillStyle = '#000'; cA.fillRect(0, 0, W, H); { const sv = c; c = cA; hand(() => drawShot(trans.from, t)); c = sv; }
    SC.bindScenes(cB); cB.setTransform(1, 0, 0, 1, 0, 0); cB.fillStyle = '#000'; cB.fillRect(0, 0, W, H); { const sv = c; c = cB; hand(() => drawShot(trans.to, t)); c = sv; }
    SC.bindScenes(c);
    if (trans.kind === 'fade') {
      c.globalAlpha = 1; c.drawImage(u < 0.5 ? offA : offB, 0, 0);
      c.fillStyle = `rgba(0,0,0,${1 - Math.abs(u - 0.5) * 2})`; c.fillRect(0, 0, W, H);
    } else {
      const dir = { panRight: [-1, 0], panLeft: [1, 0], tiltDown: [0, -1], tiltUp: [0, 1] }[trans.kind];
      const blur = Math.sin(Math.PI * u) * 26;
      c.save(); c.filter = `blur(${blur.toFixed(1)}px)`;
      c.drawImage(offA, dir[0] * u * W, dir[1] * u * H);
      c.drawImage(offB, dir[0] * (u - 1) * W, dir[1] * (u - 1) * H);
      c.restore();
    }
  }
  // Einblendungen
  SC.bindScenes(c);
  SC.titleCard(t, 0.05, 2.6);
  for (let k = 0; k < 5; k++) { const r = TL['r' + (k + 1)]; ruleCard(k + 1, RULES[k], t, r + 0.02, CARD_END[k](), k === 4 ? 250 : 262); }
  subtitles(t);
  // Schluss: Bild ganz am Ende sanft abdunkeln? Nein – das Endbild bleibt stehen (Schleife auf TikTok).
}
let CARD_END = [];

// ---------------------------------------------------------------- Geräusche (für mix.py)
function buildEvents() {
  const Q = TL, ev = [];
  const add = (type, t, extra = {}) => ev.push({ type, t: +t.toFixed(3), ...extra });
  for (let i = 1; i < SHOTS.length; i++) { const k = SHOTS[i][2] || 'cut'; const ts = Q[SHOTS[i][0]]; if (k.startsWith('pan') || k.startsWith('tilt')) add('whoosh', ts - 0.17); }
  add('stamp', 0.5);
  for (let i = 1; i <= 5; i++) { add('card', Q['r' + i] + 0.02); add('scribble', Q['r' + i] + 0.05, { dur: 0.95 }); }
  for (let s = 0.6; s < Q.hall - 0.3; s += 1.0) add('clock', s);
  add('chair', Q.noahUp); add('door', Q.vossIn - 0.4);
  for (let s = Q.vossIn; s < Q.vossIn + 1.0; s += 0.32) add('step', s, { soft: true });
  for (let s = Q.exit; s < Q.emil3; s += 0.32) add('step', s, { soft: true });
  KNOCKS.slice(0, 4).forEach((k) => add('glass', k));
  add('slam', Q.window + 2.75);
  KNOCKS.slice(4).forEach((k) => add('knock', k));
  for (let s = Q.hall + 0.1; s < Q.vossTurn; s += 0.3) add('step', s, { soft: true });
  add('boom', Q.L18.start + 0.02, { soft: true });
  for (let s = Q.run + 0.05; s < Q.door - 0.05; s += 0.18) add('step', s);
  add('door', Q.doorOpen - 0.05);
  add('sting', Q.L22.start - 0.05, { soft: true });
  add('glint', Q.monitor + 0.25);
  for (let s = Q.r5; s < Q.L27.end; s += 0.78) add('heart', s);
  const lw = lineWords('L27'); const lebt = lw.find((w) => w.w.startsWith('lebt')); if (lebt) add('boom', lebt.t - 0.03);
  add('grab', Q.grab + 0.22);
  add('sting', Q.tilt + 0.42);
  add('boom', Q.end - 0.1, { soft: true });
  add('card', Q.ps);
  const protect = lineWords('L35').filter((w) => /^zack/i.test(w.w)).map((w) => w.t);
  return { total: Q.total, events: ev.sort((a, b) => a.t - b.t), lines: Object.keys(VO).map((id) => ({ id, spk: VO[id].spk, start: +TL[id].start.toFixed(3) })), protect, cues: Object.fromEntries(Object.entries(Q).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(3)])) };
}

// ---------------------------------------------------------------- Start
export async function init({ vo, canvas: cv }) {
  canvas = cv; c = cv.getContext('2d'); VO = vo;
  offA = document.createElement('canvas'); offA.width = W; offA.height = H; cA = offA.getContext('2d');
  offB = document.createElement('canvas'); offB.width = W; offB.height = H; cB = offB.getContext('2d');
  const fonts = [['Anton', './fonts/anton.woff2', '400'], ['Oswald', './fonts/oswald-600.woff2', '600'], ['Oswald', './fonts/oswald-700.woff2', '700'], ['Caveat', '/css/fonts/caveat-700.woff2', '700']];
  for (const [fam, url, weight] of fonts) { const f = new FontFace(fam, `url(${url})`, { weight }); await f.load(); document.fonts.add(f); }
  TL = buildTimeline(vo);
  KNOCKS = knockTimes();
  CARD_END = [() => TL.emil2 + 1.0, () => TL.L08.end + 0.3, () => TL.L14.end, () => TL.door - 0.05, () => TL.L26.end + 0.1];
  SC.bindScenes(c);
  EVENTS = buildEvents();
  return { duration: TL.total, events: EVENTS };
}
export async function prepare(t) {
  frame(t);
  if (PENDING.size) { await loadPending(); }
}
