// TikTok "Reihe vier" – jede Einstellung ist eine reine Funktion der Zeit t (Sekunden).
'use strict';
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const eo = (x) => 1 - Math.pow(1 - x, 3);
const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const back = (x) => { const c1 = 1.9, c3 = c1 + 1; return x <= 0 ? 0 : 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };

const TLm = Object.fromEntries(TL.lines.map((l) => [l.id, l]));
const S = (id) => TLm[id].start, E = (id) => TLm[id].end, ws = (id, i) => TLm[id].words[i].s;

// ---------- Szenen ----------
const SC = [
  ['room1', 0, S('S3') - 0.12], ['sheet', S('S3') - 0.12, S('L2') - 0.12], ['room2', S('L2') - 0.12, S('S4') - 0.05],
  ['flash', S('S4') - 0.05, S('S5') - 0.03], ['app', S('S5') - 0.03, ws('S5', 3) - 0.06], ['paper', ws('S5', 3) - 0.06, S('S7') - 0.05],
  ['gn', S('S7') - 0.05, S('L3') - 0.14], ['room3', S('L3') - 0.14, S('S8') - 0.1], ['punch', S('S8') - 0.1, S('S9') - 0.08], ['end', S('S9') - 0.08, 1e9],
];
const LAYER = { room1: 'room', room2: 'room', room3: 'room', sheet: 'sheetL', flash: 'flash', app: 'app', paper: 'paperL', gn: 'gn', punch: 'punch', end: 'end' };
const scene = (t) => SC.find(([, a, b]) => t >= a && t < b) || SC[SC.length - 1];
window.SCENES = SC;

// ---------- Untertitel ----------
const CAP = {
  L1: { c: { 5: 'red' } }, S1: { c: { 4: 'red', 5: 'red', 6: 'red', 7: 'red' } }, S2: { c: { 3: 'red', 4: 'red' } }, S3: { c: { 7: 'red' } },
  L2: { c: { 2: 'red', 3: 'red' } }, S4: { c: { 2: 'blue', 3: 'blue' }, cls: 'dark big' }, S5: { c: { 2: 'yellow', 3: 'blue', 4: 'blue' } },
  S6: { c: { 5: 'red', 8: 'blue', 9: 'blue' }, strike: [5] }, S7: { c: { 2: 'blue', 6: 'blue' } }, L3: { c: { 2: 'red', 3: 'red' } },
  L4: { c: { 1: 'green', 2: 'green' } }, S8: { c: { 7: 'blue', 8: 'blue' }, cls: 'whisper' }, S9: { c: {}, hide: true },
};
const capEls = {};
for (const l of TL.lines) {
  const cfg = CAP[l.id] || { c: {} };
  const d = document.createElement('div'); d.className = 'cap ' + (cfg.cls || '');
  if (l.who === 'teacher') { const w = document.createElement('div'); w.className = 'who'; w.textContent = 'FRAU KESSLER'; d.appendChild(w); }
  const tx = document.createElement('div'); tx.className = 'txt'; d.appendChild(tx);
  const spans = l.words.map((w, i) => {
    const s = document.createElement('span'); s.className = 'w ' + (cfg.c[i] || '');
    let txt = w.w; if (l.who === 'teacher') { if (i === 0) txt = '„' + txt; if (i === l.words.length - 1) txt += '“'; }
    s.textContent = txt;
    if ((cfg.strike || []).includes(i)) { const k = document.createElement('span'); k.className = 'strike'; s.appendChild(k); s._strike = k; }
    tx.appendChild(s); tx.appendChild(document.createTextNode(' ')); return s;
  });
  $('caps').appendChild(d); capEls[l.id] = { d, spans, line: l, cfg };
}
const style = document.createElement('style');
style.textContent = '.cap.big .txt{font-size:120px;line-height:1.05}';
document.head.appendChild(style);

function renderCaps(t, sc) {
  let act = null;
  for (const l of TL.lines) if (t >= l.start - 0.08) act = l.id;
  $('caps').style.top = sc === 'flash' ? '720px' : '268px';
  for (const id in capEls) {
    const c = capEls[id]; const on = id === act && !c.cfg.hide && sc !== 'end';
    c.d.style.opacity = on ? 1 : 0;
    if (!on) continue;
    c.spans.forEach((s, i) => {
      const w = c.line.words[i]; const p = eo(prog(t, w.s - 0.06, w.s + 0.08));
      s.style.opacity = p; s.style.transform = `translateY(${(1 - p) * 16}px) scale(${0.92 + 0.08 * p})`;
      if (s._strike) s._strike.style.transform = `scaleX(${eo(prog(t, w.e - 0.05, w.e + 0.25))})`;
    });
  }
}

// ---------- Klassenzimmer ----------
const ROWS = [700, 865, 1030, 1195, 1360], COLS = [196, 404, 612, 820], DU = { r: 3, c: 1 };
const roomSvg = el('svg', { width: 1080, height: 1920, viewBox: '0 0 1080 1920' }, $('room'));
const cam = el('g', {}, roomSvg);
const tafelG = el('g', {}, cam);
el('rect', { x: 298, y: 552, width: 420, height: 30, rx: 15, fill: '#232733' }, tafelG);
const tafel = el('text', { x: 508, y: 574, 'text-anchor': 'middle', fill: '#6b7383', 'font-size': 20, 'font-weight': 700, 'letter-spacing': 6, 'font-family': 'Inter' }, tafelG); tafel.textContent = 'TAFEL';
ROWS.forEach((y, r) => { const t = el('text', { x: 56, y: y + 10, 'text-anchor': 'middle', fill: '#555d6c', 'font-size': 28, 'font-weight': 700, 'font-family': 'Inter' }, cam); t.textContent = r + 1; });
const seats = [];
ROWS.forEach((y, r) => COLS.forEach((x, c) => {
  const g = el('g', {}, cam); const du = r === DU.r && c === DU.c;
  el('circle', { cx: x, cy: y - 62, r: 23, fill: du ? '#666e7e' : '#3a404c' }, g);
  el('rect', { x: x - 90, y: y - 40, width: 180, height: 82, rx: 18, fill: '#1a1d25', stroke: '#2f3541', 'stroke-width': 3 }, g);
  const green = el('rect', { x: x - 90, y: y - 40, width: 180, height: 82, rx: 18, fill: 'rgba(52,211,153,.16)', stroke: '#34d399', 'stroke-width': 3.5, opacity: 0 }, g);
  const chk = el('path', { d: `M${x + 34} ${y + 2} l14 14 l26 -30`, fill: 'none', stroke: '#34d399', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': 60, 'stroke-dashoffset': 60 }, g);
  const s = { r, c, x, y, green, chk, t: Infinity };
  if (du) {
    s.glow = el('rect', { x: x - 98, y: y - 48, width: 196, height: 98, rx: 24, fill: 'none', stroke: '#ff4d4d', 'stroke-width': 12, opacity: 0.25 }, g);
    s.red = el('rect', { x: x - 90, y: y - 40, width: 180, height: 82, rx: 18, fill: 'rgba(255,77,77,.08)', stroke: '#ff4d4d', 'stroke-width': 3.5 }, g);
    s.lbl = el('text', { x, y: y + 82, 'text-anchor': 'middle', fill: '#ff4d4d', 'font-size': 32, 'font-weight': 800, 'letter-spacing': 3, 'font-family': 'Inter' }, g); s.lbl.textContent = 'DU';
    // Heft auf dem Tisch (zeigt es vor)
    s.book = el('g', { opacity: 0 }, g);
    el('rect', { x: -34, y: -44, width: 68, height: 88, rx: 6, fill: '#fbfbf8', stroke: '#cfd6e2', 'stroke-width': 2 }, s.book);
    [-24, -10, 4, 18].forEach((yy, i) => el('path', { d: `M-22 ${yy} q8 -5 16 0 t16 0 t${i % 2 ? 8 : 14} 0`, fill: 'none', stroke: '#2b4acb', 'stroke-width': 3.2, 'stroke-linecap': 'round' }, s.book));
  }
  seats.push(s);
}));
const teach = el('g', {}, cam);
el('circle', { cx: 0, cy: 0, r: 47, fill: '#fff', stroke: '#2b4acb', 'stroke-width': 8 }, teach);
const ti = el('text', { x: 0, y: 12, 'text-anchor': 'middle', fill: '#1d2433', 'font-size': 34, 'font-weight': 800, 'font-family': 'Inter' }, teach); ti.textContent = 'FK';
// Zähler unten
const cnt = el('g', {}, roomSvg);
el('rect', { x: 333, y: 1432, width: 350, height: 66, rx: 33, fill: 'rgba(255,255,255,.07)', stroke: 'rgba(255,255,255,.14)', 'stroke-width': 2 }, cnt);
el('circle', { cx: 370, cy: 1465, r: 8, fill: '#ff4d4d' }, cnt);
const cntTxt = el('text', { x: 528, y: 1477, 'text-anchor': 'middle', fill: '#fff', 'font-size': 32, 'font-weight': 700, 'font-family': 'Inter' }, cnt);

// Weg der Lehrerin: [t, x, y, linear?]
const AY = (r) => ROWS[r] - 92;
const K = [];
const k = (t, x, y, lin = false) => K.push([t, x, y, lin]);
k(0, 508, 610); k(S('S1') + 0.15, 508, 610);
k(ws('S1', 4) - 0.1, 108, AY(0)); k(ws('S1', 4) + 0.6, 905, AY(0), true);
k(ws('S1', 6) - 0.12, 905, AY(1)); k(ws('S1', 6) + 0.58, 108, AY(1), true);
k(ws('S2', 0) + 0.5, 108, AY(2)); k(ws('L2', 0) - 0.02, 108, AY(2));
k(ws('L2', 0) + 0.95, 905, AY(2), true);
k(ws('L2', 2) + 0.45, 905, AY(3)); k(S('L3') + 0.02, 905, AY(3));
k(ws('L3', 2) + 0.02, COLS[DU.c], AY(3), true);
k(ws('L4', 1) + 0.3, COLS[DU.c], AY(3)); k(ws('L4', 2) + 0.6, 140, AY(3), true);
function tpos(t) {
  if (t <= K[0][0]) return [K[0][1], K[0][2]];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) {
    const [t0, x0, y0] = K[i - 1], [t1, x1, y1, lin] = K[i];
    const p = prog(t, t0, t1), q = lin ? p : eio(p); return [lerp(x0, x1, q), lerp(y0, y1, q)];
  }
  const L = K[K.length - 1]; return [L[1], L[2]];
}
// Einsammeln = wenn die Lehrerin am Platz vorbeikommt (nur lineare Abschnitte)
for (let i = 1; i < K.length; i++) {
  const [t0, x0, y0] = K[i - 1], [t1, x1, y1, lin] = K[i];
  if (!lin || y0 !== y1) continue;
  const r = ROWS.findIndex((y) => Math.abs(AY(ROWS.indexOf(y)) - y0) < 1);
  for (const s of seats) if (s.r === r && !(s.r === DU.r && s.c === DU.c)) {
    const f = (s.x - x0) / (x1 - x0); if (f >= -0.05 && f <= 1.05) s.t = Math.min(s.t, t0 + clamp(f) * (t1 - t0));
  }
}
const duSeat = seats.find((s) => s.r === DU.r && s.c === DU.c);
duSeat.t = ws('L4', 1) + 0.05;
window.COLLECT = seats.filter((s) => isFinite(s.t)).map((s) => s.t).sort((a, b) => a - b);

function renderRoom(t, name, a) {
  // Kamera
  let z = 1, f = 0;
  if (name === 'room1') { const p = eio(prog(t, ws('S2', 2), ws('S2', 4) + 0.35)); z = 1 + 0.05 * p; f = 0.5 * p; }
  if (name === 'room2') { const p = eio(prog(t, a, E('L2') + 0.2)); z = 1.05 + 0.07 * p; f = 0.5 + 0.35 * p; }
  if (name === 'room3') { const p = eio(prog(t, a, ws('L3', 2) + 0.2)); const q = eio(prog(t, ws('L4', 1), ws('L4', 1) + 0.8)); z = 1.12 + 0.05 * p - 0.04 * q; f = 0.85 + 0.15 * p; }
  const fx = 508, fy = lerp(1010, duSeat.y - 10, f);
  const shake = name === 'room2' ? Math.sin(t * 50) * 1.2 * prog(t, ws('L2', 2), E('L2')) : 0;
  cam.setAttribute('transform', `translate(${540 + shake} ${lerp(1010, 1150, f)}) scale(${z}) translate(${-fx} ${-fy})`);
  tafelG.setAttribute('opacity', 1 - f);
  let n = 0;
  for (const s of seats) {
    const g = isFinite(s.t) ? eo(prog(t, s.t, s.t + 0.2)) : 0; if (t >= s.t) n++;
    s.green.setAttribute('opacity', g); s.chk.setAttribute('stroke-dashoffset', isFinite(s.t) ? 60 * (1 - eo(prog(t, s.t + 0.05, s.t + 0.3))) : 60);
    if (s.red) {
      const beat = 0.5 + 0.5 * Math.sin(t * (name === 'room2' ? 9 : 5));
      const pulse = name === 'room1' ? prog(t, ws('S2', 3), ws('S2', 3) + 0.2) : 1;
      s.red.setAttribute('opacity', 1 - g); s.glow.setAttribute('opacity', (1 - g) * (0.15 + (0.25 + 0.35 * beat) * pulse));
      s.lbl.setAttribute('fill', g > 0.5 ? '#34d399' : '#ff4d4d');
      const bp = name === 'room3' ? back(prog(t, ws('L3', 2) + 0.05, ws('L3', 2) + 0.4)) : 0;
      const down = name === 'room3' ? eio(prog(t, ws('L4', 1) + 0.1, ws('L4', 1) + 0.5)) : 0;
      s.book.setAttribute('opacity', clamp(bp * 2)); s.book.setAttribute('transform', `translate(${s.x - 10} ${s.y - 6 - 40 * bp * (1 - down)}) rotate(${-8 + 8 * down}) scale(${0.5 + 0.5 * clamp(bp)})`);
    }
  }
  const [x, y] = tpos(t); const bob = Math.sin(t * 14) * 2.5;
  teach.setAttribute('transform', `translate(${x} ${y + bob}) scale(1)`);
  const left = 20 - n; cntTxt.textContent = left === 0 ? 'Alle Hefte da' : `Noch ${left} Hefte`;
}

// ---------- Papier mit echter Handschrift ----------
function buildPaper(box, { pen = 0.5, ink = '#1f2f6b' } = {}) {
  const { page, bg, ops, strokes } = HW;
  const svg = el('svg', { viewBox: `0 0 ${page.w} ${page.h}`, width: '100%', height: '100%', preserveAspectRatio: 'xMidYMin slice' }, box);
  el('rect', { width: page.w, height: page.h, fill: bg }, svg);
  for (const o of ops) if (o.t === 'line') el('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, stroke: o.color, 'stroke-width': o.width }, svg);
  const g = el('g', { fill: 'none', stroke: ink, 'stroke-width': pen, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
  const paths = strokes.map((s) => el('path', { d: s.d }, g));
  const lens = paths.map((p) => p.getTotalLength() + 0.01); const cum = []; let tot = 0; for (const l of lens) { cum.push(tot); tot += l; }
  paths.forEach((p, i) => { p.style.strokeDasharray = `${lens[i]} ${lens[i] + 1}`; });
  const tip = el('circle', { r: 0.9, fill: '#2b4acb', opacity: 0 }, svg);
  return { svg, paths, lens, cum, tot, tip, extra: el('g', {}, svg) };
}
function drawTo(P, frac, showTip = false) {
  const L = frac * P.tot; let cur = -1;
  P.paths.forEach((p, i) => { const v = clamp(L - P.cum[i], 0, P.lens[i]); p.style.strokeDashoffset = P.lens[i] - v; if (v > 0 && v < P.lens[i]) cur = i; });
  if (showTip && cur >= 0 && frac < 1) { const pt = P.paths[cur].getPointAtLength(L - P.cum[cur]); P.tip.setAttribute('cx', pt.x); P.tip.setAttribute('cy', pt.y); P.tip.setAttribute('opacity', 1); }
  else P.tip.setAttribute('opacity', 0);
}
const PP = buildPaper($('paperbox'));
const PV = buildPaper($('prev'), { pen: 0.55 });
PV.svg.setAttribute('preserveAspectRatio', 'xMidYMin slice');
const GN = buildPaper($('gnpage'));
const PU = buildPaper($('punchbox'));
drawTo(GN, 1); drawTo(PU, 1);
// Lehrer-Haken (rot) auf dem Blatt der Pointe
const tick = el('path', { d: 'M70 22 L77 30 L93 9', fill: 'none', stroke: '#e5484d', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, PU.extra);
const tickLen = tick.getTotalLength(); tick.style.strokeDasharray = tickLen; tick.style.strokeDashoffset = tickLen;
// Radierbereich: "| :3" in Zeile "3x = 15 | :3"
const ERASE = HW.strokes.map((s, i) => ({ i, s })).filter(({ s }) => s.x0 >= 34.5 && s.y0 >= 37.5 && s.y1 <= 51.5);
window.ERASE_N = ERASE.length;

// ---------- Konfetti ----------
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const CONF = []; const COLORS = ['#f5c542', '#f4a3a8', '#2b4acb', '#6f8af0', '#34d399', '#ffffff'];
for (let i = 0; i < 34; i++) {
  const d = document.createElement('div'); d.className = 'cf'; d.style.background = COLORS[i % COLORS.length]; $('conf').appendChild(d);
  const ang = -Math.PI / 2 + (rnd() - 0.5) * 2.4, sp = 520 + rnd() * 460;
  CONF.push({ d, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rot: rnd() * 360, vr: (rnd() - 0.5) * 900 });
}
function renderConf(t, t0, x0, y0) {
  const dt = t - t0;
  for (const c of CONF) {
    if (dt < 0 || dt > 1.8) { c.d.style.opacity = 0; continue; }
    const x = x0 + c.vx * dt * 0.9, y = y0 + c.vy * dt + 0.5 * 2400 * dt * dt;
    c.d.style.opacity = clamp(1.6 - dt); c.d.style.transform = `translate(${x}px, ${y}px) rotate(${c.rot + c.vr * dt}deg)`;
  }
}

// ---------- Zack ----------
const ZK = ['zdash', 'zzeig', 'zpeek', 'zcool'];
function zack(id, x, y, size, op, extra = '') { const z = $(id); z.style.left = x + 'px'; z.style.top = y + 'px'; z.style.width = z.style.height = size + 'px'; z.style.opacity = op; z.style.transform = extra; }

// ---------- Haupt-Render ----------
const PASTE = 'Mathe – S. 87, Nr. 4\na) 3x + 7 = 22  | -7\n    3x = 15  | :3   →  x = 5\nb) 2(x - 4) = 10  …';
window.render = function (t) {
  const [name, a, b] = scene(t);
  const lay = LAYER[name];
  const enter = name === 'room1' ? 1 : eo(prog(t, a, a + 0.2));
  for (const id of new Set(Object.values(LAYER))) {
    const L = $(id);
    if (id !== lay) { L.style.opacity = 0; continue; }
    L.style.opacity = enter;
    L.style.transform = `scale(${1.035 - 0.035 * enter})`;
  }
  // Hintergrund (Blitz = hell)
  $('stage').style.background = name === 'flash' ? '#f4f2ec' : '';

  if (name === 'flash') {
    const r0 = ws('S4', 2); const rp = prog(t, r0 - 0.05, r0 + 0.25);
    $('ring').style.opacity = eo(rp); $('ring').style.transform = `scale(${0.7 + 0.3 * back(rp)})`;
    $('ringarc').style.strokeDashoffset = RINGLEN * clamp((t - r0) / 9);
    $('ringtxt').textContent = '0:' + String(Math.max(3, Math.round(40 - 37 * clamp((t - ws('S4', 2)) / (ws('L3', 2) - ws('S4', 2)))))).padStart(2, '0');
  }
  // Uhr
  const done = t >= ws('L4', 1);
  $('clocktxt').textContent = done ? '10:13' : '10:12';
  $('clock').style.color = done ? '#34d399' : (name === 'flash' ? '#1d2433' : '#fff');
  $('clockdot').style.background = done ? '#34d399' : '#ff4d4d';
  $('clockdot').style.opacity = done ? 1 : 0.35 + 0.65 * (Math.sin(t * 6) > 0 ? 1 : 0);
  $('clock').style.opacity = name === 'end' ? 0 : 1;
  // Countdown 0:40 → 0:03
  const c0 = ws('S4', 2), c1 = ws('L3', 2);
  const cd = Math.max(3, Math.round(40 - 37 * clamp((t - c0) / (c1 - c0))));
  $('cdtxt').textContent = '0:' + String(cd).padStart(2, '0');
  const cdOn = t >= c0 && t < ws('L4', 1) && name !== 'punch' && name !== 'end';
  $('countdown').style.opacity = cdOn ? eo(prog(t, c0, c0 + 0.2)) : 0;
  $('countdown').style.transform = `scale(${1 + 0.08 * (cdOn ? Math.max(0, Math.sin(t * Math.PI * 2 * 1.5)) : 0)})`;

  renderCaps(t, name);

  // Raum
  if (name.startsWith('room')) renderRoom(t, name, a);

  // leeres Blatt
  if (name === 'sheet') {
    const sh = ws('S3', 7); const shk = prog(t, sh, sh + 0.45);
    const dx = shk > 0 && shk < 1 ? Math.sin(shk * 40) * 18 * (1 - shk) : 0;
    const glow = 0.25 + 0.5 * prog(t, ws('S3', 4), sh) + 0.25 * Math.sin(t * 7);
    $('sheetwrap').style.transform = `translateX(${dx}px) rotate(${-1.5 + 1.5 * eo(prog(t, a, a + 0.5))}deg)`;
    $('sheet').style.boxShadow = `0 0 ${60 + 50 * glow}px rgba(255,77,77,${0.35 + 0.4 * glow}), 0 0 0 4px rgba(255,77,77,${0.4 + 0.4 * glow})`;
    $('cursor').style.opacity = Math.floor(t * 2.2) % 2 ? 0 : 1;
    $('sheetchip').style.opacity = eo(prog(t, a + 0.1, a + 0.35));
  }

  // App: Text rein
  if (name === 'app') {
    const p0 = ws('S5', 1);
    const bub = prog(t, ws('S5', 0) - 0.05, ws('S5', 0) + 0.12) * (1 - prog(t, p0 + 0.02, p0 + 0.12));
    $('pastebub').style.opacity = bub; $('pastebub').style.transform = `scale(${0.85 + 0.15 * bub})`;
    const shown = t >= p0;
    $('ph').style.display = shown ? 'none' : '';
    const lines = PASTE.split('\n'); const nl = Math.ceil(lines.length * prog(t, p0, p0 + 0.18));
    $('pasted').textContent = shown ? lines.slice(0, Math.max(1, nl)).join('\n') : '';
    $('ta').classList.toggle('hl', t >= p0 && t < p0 + 0.45);
    drawTo(PV, 0.45 * eo(prog(t, ws('S5', 2) - 0.05, b)));
    // Zack flitzt durch
    const zt = ws('S5', 2); const zp = prog(t, zt - 0.14, zt + 0.42);
    const zx = lerp(-330, 1150, eio(zp)), zy = 1150 + Math.sin(zp * Math.PI * 3) * 14;
    zack('zdash', zx, zy, 270, zp > 0 && zp < 1 ? 1 : 0);
    const pts = []; const tipx = zx + 100, tipy = zy + 238;
    for (let x = -60, i = 0; x < tipx; x += 46, i++) pts.push(`${x},${tipy + (i % 2 ? -20 : 20)}`);
    if (zp > 0) pts.push(`${tipx},${tipy}`);
    $('trailp').setAttribute('points', pts.join(' '));
    $('trail').style.opacity = zp > 0 ? 1 - prog(t, zt + 0.42, b + 0.05) : 0;
    // ZACK!
    const wp = prog(t, zt, zt + 0.28);
    const zw = $('zword'); zw.style.fontSize = '190px'; zw.style.left = '290px'; zw.style.top = '880px';
    zw.style.opacity = wp > 0 ? 1 : 0; zw.style.transform = `rotate(-8deg) scale(${back(wp) * 1})`;
  } else { $('trail').style.opacity = 0; }

  // Papier: Handschrift entsteht
  if (name === 'paper') {
    drawTo(PP, 0.08 + 0.92 * clamp(prog(t, a + 0.02, ws('S6', 9) + 0.3)), true);
    $('paperbox').style.transform = `translateY(${(1 - eo(prog(t, a, a + 0.3))) * 40}px)`;
  }

  // GoodNotes
  if (name === 'gn') {
    $('ipad').style.transform = `translateY(${(1 - eo(prog(t, a, a + 0.35))) * 120}px) rotate(${(1 - eo(prog(t, a, a + 0.35))) * 3}deg)`;
    const tp = prog(t, a + 0.25, a + 0.45) * (1 - prog(t, ws('S7', 3) - 0.1, ws('S7', 3) + 0.1));
    $('toast').style.opacity = tp; $('toast').style.transform = `translateX(-50%) translateY(${(1 - tp) * -14}px)`;
    const e0 = ws('S7', 5) - 0.12, e1 = ws('S7', 6) + 0.5; const ep = prog(t, e0, e1);
    const S6 = 6.84; const ex = lerp(33.5, 47, ep), ey = 44 + Math.sin(ep * Math.PI * 5) * 3.2;
    const er = $('eraser'); er.style.opacity = t >= e0 - 0.15 && t < e1 + 0.35 ? 1 : 0;
    er.style.left = (30 + ex * S6) + 'px'; er.style.top = (146 + ey * S6) + 'px';
    for (const { i, s } of ERASE) GN.paths[i].style.opacity = t >= e0 && ex >= s.x0 + 0.6 ? 0 : 1;
  }

  // Pointe
  if (name === 'punch') {
    $('punchbox').style.transform = `rotate(${-2.5 * eo(prog(t, a, a + 0.4))}deg) scale(${0.96 + 0.04 * eo(prog(t, a, a + 0.4))})`;
    tick.style.strokeDashoffset = tickLen * (1 - eo(prog(t, ws('S8', 0) + 0.1, ws('S8', 0) + 0.5)));
  }

  // Endkarte
  if (name === 'end') {
    const ip = 0.35 + 0.65 * back(prog(t, a, a + 0.35)); $('endicon').style.transform = `scale(${0.6 + 0.4 * ip}) rotate(${(1 - clamp(ip)) * -12}deg)`; $('endicon').style.opacity = 1;
    const show = (id, t0) => { const p = eo(prog(t, t0 - 0.05, t0 + 0.2)); $(id).style.opacity = p; $(id).style.translate = `0 ${(1 - p) * 26}px`; };
    show('endmark', ws('S9', 0)); show('endfree', ws('S9', 1)); show('endbio', ws('S9', 2)); show('endtag', ws('S9', 5) + 0.25);
    const fz = E('S9') + 0.12; const wp = prog(t, fz, fz + 0.3);
    const zw = $('zword'); zw.style.fontSize = '230px'; zw.style.left = '330px'; zw.style.top = '1290px';
    zw.style.opacity = wp > 0 ? 1 : 0; zw.style.transform = `rotate(-8deg) scale(${back(wp)})`;
    renderConf(t, fz + 0.02, 560, 1470);
  } else renderConf(t, -10, 0, 0);
  if (name !== 'app' && name !== 'end') $('zword').style.opacity = 0;

  // Zack-Posen je Szene (unten links)
  for (const id of ZK) if (!(name === 'app' && id === 'zdash')) $(id).style.opacity = 0;
  if (name === 'paper') { const p = back(prog(t, a + 0.15, a + 0.5)); zack('zzeig', 14, 1262, 270, clamp(p * 2), `scale(${0.5 + 0.5 * p}) translateY(${Math.sin(t * 4) * 4}px)`); }
  if (name === 'punch') { const p = eo(prog(t, a + 0.35, a + 0.8)); zack('zpeek', 40, lerp(310, 52, p), 270, p > 0 ? 1 : 0); }
  if (name === 'end') { const p = back(prog(t, a + 0.2, a + 0.55)); zack('zcool', 26, 1262, 280, clamp(p * 2), `scale(${0.5 + 0.5 * p})`); }
};
window.DUR = TL.dur;
const RINGLEN = 2 * Math.PI * 190; $('ringarc').style.strokeDasharray = RINGLEN;
render(0);
