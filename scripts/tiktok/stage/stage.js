// Bühne für das TikTok „Eins davon jagt dich heute Nacht“: zeichnet jedes Bild (1080×1920) aus der Zeit t.
// Wird von scripts/tiktok/render.mjs in Chromium geladen; alles ist deterministisch (gleiches t → gleiches Bild).
import * as C from './characters.js';

export const W = 1080, H = 1920;
const BLUE = '#2b4acb', YELLOW = '#f5c542', RED = '#ff2e3a', INK = '#1d2433', CRIMSON = '#e3262f';
const ANTON = 'Anton', OSW = 'Oswald', CAVEAT = 'Caveat';

let ctx, TL, HW, NOISE;
const IMG = {};

// ---------------------------------------------------------------- Helfer
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, u) => a + (b - a) * u;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const E = {
  out: (u) => 1 - Math.pow(1 - u, 3),
  in: (u) => u * u * u,
  inOut: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  back: (u) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); },
  quart: (u) => 1 - Math.pow(1 - u, 4),
};
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; };

function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function fillRR(x, y, w, h, r, fill, stroke, lw = 4) { rr(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); } }
function radial(x, y, r, color, alpha = 1, r0 = 0) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
function vgrad(y0, y1, stops) { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
// Figur zeichnen: Fußpunkt (cx, footY), Höhe h
function fig(key, cx, footY, h, { alpha = 1, filter = null, flip = false, rot = 0, img } = {}) {
  const im = img || IMG[key]; if (!im) throw new Error('Bild fehlt: ' + key);
  const w = h * (im.naturalWidth / im.naturalHeight);
  ctx.save(); ctx.globalAlpha *= alpha; if (filter) ctx.filter = filter;
  ctx.translate(cx, footY); if (rot) ctx.rotate(rot); if (flip) ctx.scale(-1, 1);
  ctx.drawImage(im, -w / 2, -h, w, h); ctx.restore();
}
function figC(key, cx, cy, h, opts = {}) { fig(key, cx, cy + h / 2, h, opts); }
function txt(s, x, y, { size = 60, font = ANTON, weight = '400', fill = '#fff', stroke = null, lw = 10, align = 'center', base = 'middle', shadow = 0, spacing = 0, maxW = 0 } = {}) {
  ctx.save();
  let fs = size;
  ctx.font = `${weight} ${fs}px ${font}`; ctx.letterSpacing = spacing + 'px';
  if (maxW && ctx.measureText(s).width > maxW) { fs = fs * maxW / ctx.measureText(s).width; ctx.font = `${weight} ${fs}px ${font}`; }
  ctx.textAlign = align; ctx.textBaseline = base; ctx.lineJoin = 'round';
  if (shadow) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(s, x, y + shadow); } ctx.fillText(s, x, y + shadow); ctx.restore(); }
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
  ctx.fillStyle = fill; ctx.fillText(s, x, y);
  ctx.restore();
  return fs;
}
function shakeAt(t, t0, dur, amp, seed = 1) {
  const u = prog(t, t0, t0 + dur); if (u <= 0 || u >= 1) return [0, 0];
  const a = amp * (1 - u) * (1 - u);
  return [noise1(t * 60 + seed) * a, noise1(t * 60 + seed + 50) * a];
}

// ---------------------------------------------------------------- Laden
async function loadImg(key, src) { const im = new Image(); im.src = src; await im.decode(); IMG[key] = im; }
const svgUrl = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);

export async function init({ script, timing, hw, canvas }) {
  ctx = canvas.getContext('2d');
  HW = hw;
  const fonts = [
    new FontFace(ANTON, 'url(/scripts/tiktok/fonts/anton.woff2)', { weight: '400' }),
    new FontFace(OSW, 'url(/scripts/tiktok/fonts/oswald-600.woff2)', { weight: '600' }),
    new FontFace(OSW, 'url(/scripts/tiktok/fonts/oswald-700.woff2)', { weight: '700' }),
    new FontFace(CAVEAT, 'url(/css/fonts/caveat-700.woff2)', { weight: '700' }),
  ];
  for (const f of fonts) { await f.load(); document.fonts.add(f); }
  const jobs = [];
  for (const p of ['hero', 'dash', 'zeigen', 'cool', 'jubeln', 'staunen', 'winken']) jobs.push(loadImg('zack-' + p, `/img/maskottchen/zack-${p}.svg`));
  jobs.push(loadImg('site', '/scripts/tiktok/out/site.png'));
  const art = {
    teacher: C.teacher(), teacherScary: C.teacher({ mood: 'scary' }), teacherSmile: C.teacher({ mood: 'smile' }), teacherAnnoyed: C.teacher({ mood: 'annoyed' }),
    teacherHeadScary: C.teacherHead({ mood: 'scary' }), teacherRead: C.teacher({ pen: false }), teacherReadAnnoyed: C.teacher({ mood: 'annoyed', pen: false }), teacherHeadSmile: C.teacherHead({ mood: 'smile' }), teacherHead: C.teacherHead({ mood: 'normal' }),
    kid: C.kid({ mouth: 'worry' }), kidUp: C.kid({ eyes: 'up', mouth: 'worry', sweat: true }), kidWide: C.kid({ eyes: 'wide', mouth: 'o', sweat: true }),
    kidHappy: C.kid({ eyes: 'happy', mouth: 'grin', hands: 'cheer' }), kidSmile: C.kid({ eyes: 'happy', mouth: 'smile' }), kidMouth: C.kid({ eyes: 'wide', hands: 'mouth', sweat: true }),
    kidSide: C.kid({ eyes: 'side', mouth: 'flat' }),
    kidHeadScared: C.kidHead({ eyes: 'wide', mouth: 'o', sweat: true }), kidHeadHappy: C.kidHead({ eyes: 'happy', mouth: 'grin' }),
  };
  for (const m of C.MONSTERS) art['m_' + m.id] = m.art();
  for (const g of C.GUARDS) if (g.art) art['g_' + g.id] = g.art();
  for (const [k, s] of Object.entries(art)) jobs.push(loadImg(k, svgUrl(s)));
  await Promise.all(jobs);
  // Körnung
  NOISE = document.createElement('canvas'); NOISE.width = NOISE.height = 256;
  const nx = NOISE.getContext('2d'), id = nx.createImageData(256, 256);
  for (let i = 0; i < id.data.length; i += 4) { const v = hash(i * 0.37) * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  nx.putImageData(id, 0, 0);
  // Handschrift als Path2D
  const prep = (s) => ({ ...s, paths: s.strokes.map((k) => new Path2D(k.d)), total: s.strokes.reduce((a, k) => a + k.len, 0) });
  HW = { aufsatz: hw.aufsatz.map(prep), auftrag: prep(hw.auftrag), tafel: prep(hw.tafel), satz: prep(hw.satz) };
  TL = buildTimeline(script, timing);
  return { duration: TL.total, events: TL.sfx };
}

// ---------------------------------------------------------------- Zeitplan
function parseTime(s) { if (!s) return null; const m = s.match(/(SO|MO)\s*·\s*(\d+):(\d+)/); return (m[1] === 'MO' ? 1440 : 0) + (+m[2]) * 60 + (+m[3]); }

// Wie lange vor dem ersten Wort einer Zeile ihre Szene beginnt (höchstens so lang wie die Pause davor)
const lead = (l) => Math.min(l.lead ?? 0.12, l.pre ?? 0.3);

export function buildTimeline(script, timing) {
  let cur = 0;
  const lines = [];
  for (const L of script.lines) {
    cur += L.pre ?? 0.3;
    const T = timing[L.id];
    if (!T) throw new Error('Keine Aufnahme für ' + L.id);
    const start = cur, end = cur + T.dur;
    const words = T.words.map(([a, b, w]) => ({ a: start + a, b: start + b, w }));
    const chunks = []; let wi = 0;
    for (const c of L.subs) {
      const text = typeof c === 'string' ? c : c.t;
      const n = typeof c === 'string' ? text.split(/\s+/).length : c.n;
      const ws = words.slice(wi, wi + n);
      chunks.push({ text, a: ws.length ? ws[0].a : start, b: ws.length ? ws[ws.length - 1].b : end });
      wi += n;
    }
    if (wi !== words.length) throw new Error(`Untertitel passen nicht zur Aufnahme: ${L.id} (${wi} statt ${words.length} Wörter)`);
    lines.push({ ...L, start, end, words, chunks, clock: parseTime(L.time) });
    cur = end + (L.post ?? 0);
  }
  const total = Math.round(cur * 30) / 30;
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  // Untertitel-Fenster
  const subs = lines.flatMap((l) => l.chunks.map((c) => ({ ...c, line: l })));
  subs.forEach((c, i) => {
    const nx = subs[i + 1];
    c.show = c.a - 0.04;
    c.hide = nx ? Math.min(nx.a - 0.04, c.line.end + 1.0) : total + 1;
    // nicht in die nächste Szene hinein stehen bleiben
    if (nx && nx.line !== c.line && nx.line.scene !== c.line.scene) c.hide = Math.min(c.hide, nx.line.start - lead(nx.line));
  });
  // Szenen: aufeinanderfolgende Zeilen mit gleicher Szene gehören zusammen
  const scenes = [];
  for (const l of lines) {
    const last = scenes[scenes.length - 1];
    if (last && last.name === l.scene) { last.lines.push(l); continue; }
    scenes.push({ name: l.scene, start: scenes.length ? l.start - lead(l) : 0, lines: [l] });
  }
  scenes.forEach((s, i) => { s.end = scenes[i + 1] ? scenes[i + 1].start : total; });
  // Uhr: Minuten zu jeder Zeit
  const clocks = lines.filter((l) => l.clock != null);
  // Roulette-Zeitpunkte
  const R = {
    landTop: byId.l02.start - 0.12,
    scare: byId.l02.words[1].a - 0.06,
    scareEnd: byId.l03.start - 0.12,
    spinBot: byId.l04.start - 0.3,
    landBot: byId.l05.start - 0.4, // Rad steht, bevor „Zack.“ kommt: Blitz und Glocke dürfen das Wort nicht überdecken
    vs: byId.l06.start - 0.1,
    story: byId.l07.start - lead(byId.l07),
  };
  const tl = { lines, byId, subs, scenes, total, clocks, R };
  tl.spinTop = makeSpin(0, R.landTop, 3 * C.MONSTERS.length + 3 - 22, 3 * C.MONSTERS.length + 3 /* „???“ = Lehrerin */);
  tl.spinBot = makeSpin(R.spinBot, R.landBot, 3 * C.GUARDS.length + 3 - 18, 3 * C.GUARDS.length + 3 /* Zack */);
  tl.sfx = buildSfx(tl);
  return tl;
}

// Walze: Position p (in Zellen) über der Zeit; landet genau auf `target`
function makeSpin(t0, t1, from, target) {
  const D = t1 - t0;
  const pos = (t) => {
    if (t <= t0) return from;
    const u = clamp((t - t0) / D);
    return lerp(from, target, 1 - Math.pow(1 - u, 3.2));
  };
  const ticks = [];
  let prev = Math.round(pos(t0));
  for (let t = t0; t <= t1 + 0.001; t += 0.002) { const k = Math.round(pos(t)); if (k !== prev) { ticks.push(+t.toFixed(3)); prev = k; } }
  return { t0, t1, pos, ticks, target };
}

function buildSfx(tl) {
  const ev = [];
  const zackWord = (l) => l.words.find((w) => /^zack/i.test(w.w)) ?? l.words[0];
  const add = (t, type, extra = {}) => ev.push({ t: +t.toFixed(3), type, ...extra });
  const { R } = tl;
  tl.spinTop.ticks.forEach((t) => add(t, 'tick'));
  tl.spinBot.ticks.forEach((t) => add(t, 'tick'));
  add(R.landTop, 'flash'); add(R.landTop, 'boom');
  add(R.scare, 'scare');
  add(R.scareEnd, 'whoosh');
  add(R.spinBot - 0.1, 'whoosh');
  add(R.landBot, 'flash'); add(R.landBot, 'chime');
  add(R.vs + 0.05, 'boom'); add(R.vs + 0.05, 'vs');
  add(R.story, 'flash');
  for (const s of tl.scenes) {
    const l0 = s.lines[0];
    switch (s.name) {
      case 'houseNight': add(s.start, 'wind', { dur: s.end - s.start + 1 }); break;
      case 'rule1': add(s.start + 0.15, 'card'); break;
      case 'rule2': add(s.start + 0.15, 'card'); for (let t = s.start + 0.05; t < s.end; t += 0.5) add(t, 'clock'); break;
      
      case 'faceWindow': case 'faceMirror': case 'faceMoon': add(s.start + 0.02, 'sting'); break;
      case 'kidScared': for (let t = s.start; t < s.end; t += 0.62) { add(t, 'heart'); } break;
      case 'appSearch': for (let t = s.start + 0.25, i = 0; i < 15; i++, t += 0.075) add(t, 'type'); break;
      case 'app1': case 'app2': case 'app3': add(l0.words[l0.words.length - 1].a, 'stamp'); break;
      case 'zackArrives': add(s.start, 'whoosh'); add(zackWord(l0).b - 0.02, 'chime'); break; // Glocke nach „Zack.“
      case 'ability1': case 'ability2': add(s.start + 0.15, 'card'); break;
      case 'countdown3': case 'countdown2': case 'countdown1': {
        add(l0.start - 0.02, 'boom', { soft: true });
        const n = s.name === 'countdown3' ? 12 : 6;
        for (let i = 0; i < n; i++) add(s.start + 0.1 + i * 0.09, 'type');
        break;
      }
      case 'done': add(Math.max(l0.words[0].a + 0.12, (l0.words[0].b + l0.words[1].a) / 2 - 0.25), 'zack'); break; // Knall (0,25 s nach Beginn) mitten in der Pause nach „Zack.“
      case 'knock': { const w = l0.words[l0.words.length - 1]; add(w.a - 0.05, 'knock'); add(w.a + 0.17, 'knock'); add(w.a + 0.39, 'knock'); break; }
      case 'teacherDoor': add(s.start, 'creak'); add(s.start + 0.1, 'sting'); add(s.start + 0.35, 'card'); break;
      case 'teacherFails': add(l0.words[l0.words.length - 1].a, 'stamp'); break;
      case 'morning': add(s.start, 'flash'); add(l0.words[3].a - 0.05, 'chime'); break;
      case 'teacherSmile': add(s.start + 0.1, 'glint'); break;
      case 'eightPages': add(s.start + 0.05, 'chalk', { dur: 1.0 }); add(l0.words[2].a, 'boom'); add(l0.words[2].a, 'scare', { soft: true }); break;
      case 'zackReady': add(s.start - 0.3, 'whoosh'); break; // vor dem Schnitt, nicht auf „Zack“
      case 'endCard': add(s.start - 0.2, 'zack'); add(l0.end - 0.15, 'outro'); break; // Schluss-Akkord erst nach dem letzten Wort, damit er die Adresse nicht überdeckt
    }
  }
  // Szenenwechsel in der Geschichte: leises Wischen
  for (const s of tl.scenes) if (s.start > R.story + 0.5 && !['zackReady', 'endCard', 'morning'].includes(s.name)) add(s.start, 'cut');
  return { scenes: tl.scenes.map((s) => ({ name: s.name, start: +s.start.toFixed(3), end: +s.end.toFixed(3) })), events: ev.sort((a, b) => a.t - b.t),
    // Anfänge von „Zack“: dort senkt mix.py die Geräusche kurz ab, sonst klingt es wie „Sack“
    protect: tl.lines.flatMap((l) => l.words.filter((w) => /^zack/i.test(w.w)).map((w) => +w.a.toFixed(3))),
    drone: [0, tl.scenes.find((s) => s.name === 'endCard').start], total: tl.total, lines: tl.lines.map((l) => ({ id: l.id, start: l.start, end: l.end })) };
}

// ---------------------------------------------------------------- Bild zu Zeit t
export function frame(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const sc = TL.scenes.find((s) => t >= s.start && t < s.end) || TL.scenes[TL.scenes.length - 1];
  const R = TL.R;
  let sub = { y: 1330, x: W / 2, max: 880 }, hud = false;
  if (t < R.story) {
    sub.y = roulette(t);
  } else {
    const fn = SCENES[sc.name];
    if (!fn) throw new Error('Szene fehlt: ' + sc.name);
    const r = fn(t, sc, t - sc.start) || {};
    if (r.zack) sub = { y: 1330, x: 680, max: 640 };
    if (r.subY) sub.y = r.subY;
    hud = sc.name !== 'endCard';
  }
  vignette(t < R.story ? 0.5 : sc.name === 'endCard' ? 0.18 : 0.62);
  grain(t);
  if (hud) drawHud(t);
  drawSubs(t, sub);
  flashes(t);
}

function vignette(a) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function grain(t) {
  const f = Math.floor(t * 30);
  ctx.save(); ctx.globalAlpha = 0.05; ctx.globalCompositeOperation = 'overlay';
  const ox = Math.floor(hash(f) * 256), oy = Math.floor(hash(f + 7) * 256);
  for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) ctx.drawImage(NOISE, x, y);
  ctx.restore();
}
function flashes(t) {
  let a = 0;
  for (const e of TL.sfx.events) {
    if (e.type !== 'flash') continue;
    const d = t - e.t;
    if (d > -0.06 && d < 0.4) a = Math.max(a, d < 0 ? (d + 0.06) / 0.06 : Math.pow(1 - d / 0.4, 2));
  }
  if (a > 0) { ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(0, 0, W, H); }
}

// ---------------------------------------------------------------- Untertitel
function parseMarks(s) {
  const out = []; let color = '#fff', buf = '';
  for (const ch of s) {
    if (ch === '*' || ch === '_') { if (buf) out.push([buf, color]); buf = ''; const c = ch === '*' ? RED : YELLOW; color = color === c ? '#fff' : c; continue; }
    buf += ch;
  }
  if (buf) out.push([buf, color]);
  return out;
}
function drawSubs(t, { y, x: sx, max }) {
  const c = TL.subs.find((s) => t >= s.show && t < s.hide);
  if (!c) return;
  const parts = parseMarks(c.text);
  let size = 92;
  ctx.save();
  ctx.font = `400 ${size}px ${ANTON}`; ctx.letterSpacing = '1px';
  let wsum = parts.reduce((a, [s]) => a + ctx.measureText(s).width, 0);
  if (wsum > max) { size = size * max / wsum; ctx.font = `400 ${size}px ${ANTON}`; wsum = parts.reduce((a, [s]) => a + ctx.measureText(s).width, 0); }
  const pop = 1 + 0.14 * (1 - E.out(prog(t, c.show, c.show + 0.09)));
  ctx.translate(sx, y); ctx.scale(pop, pop);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  let x = -wsum / 2;
  for (const pass of ['shadow', 'stroke', 'fill']) {
    let xx = x;
    for (const [s, col] of parts) {
      if (pass === 'shadow') { ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(s, xx, 7); }
      if (pass === 'stroke') { ctx.lineWidth = 14; ctx.strokeStyle = '#0b0b10'; ctx.strokeText(s, xx, 0); }
      if (pass === 'fill') { ctx.fillStyle = col; ctx.fillText(s, xx, 0); }
      xx += ctx.measureText(s).width;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- HUD (Uhrzeit-Leiste oben)
function clockAt(t) {
  const cs = TL.clocks; let i = cs.length - 1;
  while (i > 0 && cs[i].start > t) i--;
  const a = cs[i], b = cs[i + 1];
  if (!b || t < a.start) return a.clock;
  if (b.clock - a.clock > 15) return a.clock + Math.min(Math.floor(t - a.start), b.clock - a.clock - 1);
  const u = clamp((t - a.start) / (b.start - a.start));
  return a.clock + Math.floor((b.clock - a.clock) * u);
}
function drawHud(t) {
  const m = clockAt(t);
  const day = m >= 1440 ? 'MO' : 'SO', mm = m % 1440;
  const label = `${day} · ${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
  const appear = E.back(prog(t, TL.R.story + 0.1, TL.R.story + 0.4));
  ctx.save(); ctx.translate(W / 2, 285); ctx.scale(appear, appear);
  ctx.font = `700 34px ${OSW}`; ctx.letterSpacing = '2px';
  const s = 'DEUTSCHLEHRERIN · ZACK', w = ctx.measureText(s).width + 56;
  fillRR(-w / 2, -30, w, 60, 30, CRIMSON, '#ffffff', 3);
  txt(s, 0, 2, { size: 34, font: OSW, weight: '700', spacing: 2 });
  ctx.font = `600 28px ${OSW}`; ctx.letterSpacing = '2px';
  const w2 = ctx.measureText(label).width + 70;
  fillRR(-w2 / 2, 44, w2, 44, 22, 'rgba(10,10,14,.85)', null);
  const blink = Math.floor(t * 2) % 2 === 0;
  ctx.fillStyle = blink ? CRIMSON : '#5a1016'; ctx.beginPath(); ctx.arc(-w2 / 2 + 26, 66, 7, 0, 7); ctx.fill();
  txt(label, 12, 67, { size: 28, font: OSW, weight: '600', spacing: 2 });
  ctx.restore();
}

// ---------------------------------------------------------------- Karten (Regel / Fähigkeit / Schwäche)
function card(t, t0, { kind = 'red', head, body, y = 560, stamp = null }) {
  const u = prog(t, t0, t0 + 0.22);
  if (u <= 0) return;
  const s = lerp(0.86, 1, E.back(u));
  const col = kind === 'red' ? CRIMSON : YELLOW;
  ctx.save(); ctx.globalAlpha = E.out(u); ctx.translate(W / 2, y); ctx.scale(s, s);
  ctx.shadowColor = col; ctx.shadowBlur = 30;
  fillRR(-450, -88, 900, 176, 14, '#0c0c10', null);
  ctx.shadowBlur = 0;
  fillRR(-450, -88, 900, 176, 14, null, col, 5);
  rr(-450, -88, 900, 52, [14, 14, 0, 0]); ctx.fillStyle = col; ctx.fill();
  txt(head, 0, -61, { size: 30, font: OSW, weight: '700', fill: kind === 'red' ? '#fff' : '#111', spacing: 3 });
  const ls = body.split('\n');
  ls.forEach((l, i) => txt(l, 0, 18 + (i - (ls.length - 1) / 2) * 50, { size: ls.length > 1 ? 42 : 48, font: OSW, weight: '600', maxW: 840 }));
  if (stamp) {
    const v = prog(t, stamp.t, stamp.t + 0.14);
    if (v > 0) {
      ctx.save(); ctx.rotate(-0.12); const k = lerp(2.4, 1, E.out(v)); ctx.scale(k, k); ctx.globalAlpha = Math.min(1, v * 1.5);
      ctx.strokeStyle = RED; ctx.lineWidth = 8; rr(-300, -64, 600, 128, 12); ctx.stroke();
      txt(stamp.text, 0, 6, { size: 104, fill: RED, stroke: '#2a0508', lw: 8 });
      ctx.restore();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- ROULETTE
const CELL_W = 300, CELL_H = 560, PITCH = 356;
const TOP_Y = 236, BOT_Y = 940;

function hazard(y, h = 22, x0 = 0, x1 = W) {
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y, x1 - x0, h); ctx.clip();
  ctx.fillStyle = '#111'; ctx.fillRect(x0, y, x1 - x0, h);
  ctx.fillStyle = '#f2c230';
  for (let x = x0 - 40; x < x1 + 40; x += 40) { ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + 20, y); ctx.lineTo(x + 40, y); ctx.lineTo(x + 20, y + h); ctx.fill(); }
  ctx.restore();
}

function cellBox(cx, y0, kind, state, t) {
  const x = cx - CELL_W / 2;
  fillRR(x - 6, y0 - 6, CELL_W + 12, CELL_H + 12, 16, '#0b0d13', '#262c3a', 4);
  const sel = state === 'selected', gold = state === 'gold';
  const top = sel ? '#8c1730' : gold ? '#3c3214' : kind === 'red' ? '#2a1420' : '#18243d';
  const bot = sel ? '#2c0710' : gold ? '#151005' : kind === 'red' ? '#0f070b' : '#0a1222';
  rr(x + 6, y0 + 6, CELL_W - 12, CELL_H - 12, 10); ctx.fillStyle = vgrad(y0, y0 + CELL_H, [[0, top], [1, bot]]); ctx.fill();
  // Lichtkegel
  ctx.save(); rr(x + 6, y0 + 6, CELL_W - 12, CELL_H - 12, 10); ctx.clip();
  const coneCol = sel ? '255,120,150' : gold ? '255,214,110' : '220,230,255';
  const g = ctx.createLinearGradient(0, y0 + 30, 0, y0 + CELL_H);
  g.addColorStop(0, `rgba(${coneCol},${sel || gold ? 0.5 : 0.2})`); g.addColorStop(1, `rgba(${coneCol},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - 26, y0 + 34); ctx.lineTo(cx + 26, y0 + 34); ctx.lineTo(cx + 140, y0 + CELL_H); ctx.lineTo(cx - 140, y0 + CELL_H); ctx.fill();
  ctx.restore();
  // Lampe
  ctx.fillStyle = '#e9edf5'; ctx.beginPath(); ctx.ellipse(cx, y0 + 30, 34, 12, 0, Math.PI, 0); ctx.fill();
  radial(cx, y0 + 32, 70, `rgba(${coneCol},0.55)`);
  // Bodenring
  const ringCol = sel ? '#ff3b5c' : gold ? YELLOW : kind === 'red' ? '#a3203a' : '#3a6fd8';
  ctx.save(); ctx.strokeStyle = ringCol; ctx.lineWidth = sel || gold ? 8 : 5; ctx.shadowColor = ringCol; ctx.shadowBlur = sel || gold ? 24 : 10;
  ctx.beginPath(); ctx.ellipse(cx, y0 + CELL_H - 44, 104, 20, 0, 0, 7); ctx.stroke(); ctx.restore();
  // Warnstreifen-Pfosten unten
  hazard(y0 + CELL_H - 70, 64, x - 6, x + 10);
  hazard(y0 + CELL_H - 70, 64, x + CELL_W - 10, x + CELL_W + 6);
}
function namePlate(cx, y, s) {
  ctx.font = `700 22px ${OSW}`; ctx.letterSpacing = '1px';
  const w = Math.max(150, ctx.measureText(s).width + 30);
  fillRR(cx - w / 2, y - 18, w, 36, 6, '#050507', '#3b4152', 2);
  txt(s, cx, y + 1, { size: 22, font: OSW, weight: '700', spacing: 1 });
}
function labelBox(cx, y, s, col, textCol) {
  fillRR(cx - 142, y, 284, 44, 4, col, null);
  txt(s, cx, y + 23, { size: 26, font: OSW, weight: '700', fill: textCol, spacing: 1 });
}

// Zeichnet eine Reihe; gibt Bildschirm-x der Zelle zurück, die unter dem Zeiger liegt
function row({ list, y0, kind, p, t, selIdx = null, selState = null, dimOthers = 0, reveal = 1, speed = 0 }) {
  const base = Math.round(p);
  for (let k = base - 2; k <= base + 2; k++) {
    const cx = W / 2 + (k - p) * PITCH;
    if (cx < -CELL_W || cx > W + CELL_W) continue;
    const item = list[((k % list.length) + list.length) % list.length];
    const isSel = selIdx != null && k === selIdx;
    cellBox(cx, y0, kind, isSel ? selState : 'idle', t);
    // Figur
    const blur = Math.min(10, Math.abs(speed) * 0.9);
    ctx.save(); rr(cx - CELL_W / 2 + 6, y0 + 6, CELL_W - 12, CELL_H - 12, 10); ctx.clip();
    if (isSel && selState === 'gold') radial(cx, y0 + 300, 210, 'rgba(255,205,80,0.55)');
    if (isSel && selState === 'selected') radial(cx, y0 + 300, 220, 'rgba(255,40,70,0.35)');
    const footY = y0 + CELL_H - 40, h = 430;
    const f = blur > 0.5 ? `blur(${blur.toFixed(1)}px)` : null;
    if (item.img) {
      fig(item.img, cx, footY - 6, 440, { filter: f });
    } else if (item.mystery) {
      // Silhouette mit roten Augen, nach dem Aufdecken farbig
      if (reveal < 1 || !isSel) {
        fig('m_' + item.id, cx, footY, h, { filter: 'brightness(0)' + (f ? ' ' + f : ''), alpha: isSel ? 1 - reveal : 1 });
        const ey = footY - h * (476 / 640), ex = h * 0.05;
        ctx.save(); ctx.globalAlpha = isSel ? 1 - reveal : 1;
        radial(cx - ex, ey, 18, 'rgba(255,40,40,1)'); radial(cx + ex, ey, 18, 'rgba(255,40,40,1)');
        ctx.restore();
        txt('?', cx, footY - h * 0.55, { size: 140, fill: 'rgba(255,255,255,.08)' });
      }
      if (isSel && reveal > 0) fig('m_' + item.id, cx, footY, h, { alpha: reveal });
    } else {
      fig((kind === 'red' ? 'm_' : 'g_') + item.id, cx, footY, h, { filter: f });
    }
    ctx.restore();
    namePlate(cx, y0 + 74, item.mystery ? (isSel && reveal > 0.5 ? 'DEUTSCHLEHRERIN' : '???') : item.name);
    if (kind === 'red') labelBox(cx, y0 + CELL_H + 16, 'GEFAHR: EXTREM', '#b3121f', '#ffd5d8');
    else labelBox(cx, y0 + CELL_H + 16, 'SCHUTZ: BEREIT', '#e9b51f', '#111');
    if (dimOthers > 0 && !isSel) { ctx.fillStyle = `rgba(0,0,0,${dimOthers})`; ctx.fillRect(cx - CELL_W / 2 - 8, y0 - 8, CELL_W + 16, CELL_H + 72); }
  }
}

function pointer(y0, alpha) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.shadowColor = YELLOW; ctx.shadowBlur = 18;
  ctx.fillStyle = YELLOW; ctx.fillRect(W / 2 - 4, y0 + 96, 8, CELL_H - 170);
  ctx.beginPath(); ctx.moveTo(W / 2, y0 + CELL_H - 92); ctx.lineTo(W / 2 - 24, y0 + CELL_H - 58); ctx.lineTo(W / 2 + 24, y0 + CELL_H - 58); ctx.fill();
  ctx.restore();
}

function header(y, a, b, colB, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.font = `400 68px ${ANTON}`; ctx.letterSpacing = '1px';
  const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width, x = W / 2 - (wa + wb) / 2;
  txt(a, x, y, { size: 68, align: 'left', stroke: '#000', lw: 12, spacing: 1 });
  txt(b, x + wa, y, { size: 68, align: 'left', fill: colB, stroke: '#000', lw: 12, spacing: 1 });
  ctx.restore();
}

function bigName(cx, y, name, tag, col, t, t0, tagBelow = false) {
  const u = prog(t, t0, t0 + 0.25);
  if (u <= 0) return;
  ctx.save(); ctx.translate(cx, y); const s = lerp(1.6, 1, E.out(u)); ctx.scale(s, s); ctx.globalAlpha = clamp(u * 2);
  ctx.font = `700 22px ${OSW}`; ctx.letterSpacing = '2px';
  const tw = ctx.measureText(tag).width + 40, ty = tagBelow ? 58 : -96;
  fillRR(-tw / 2, ty, tw, 40, 20, '#08080a', col, 3);
  txt(tag, 0, ty + 21, { size: 22, font: OSW, weight: '700', spacing: 2 });
  txt(name, 0, 0, { size: 104, fill: col, stroke: '#14060a', lw: 14, shadow: 6, maxW: 760 });
  ctx.restore();
}

function statsCard(t, t0) {
  const u = E.back(prog(t, t0, t0 + 0.3));
  if (u <= 0) return;
  ctx.save(); ctx.translate(lerp(1220, 860, u), 1222); // zwischen Namensschild und Untertitel: „.COM“ und „KOSTEN 0 €“ bleiben frei
  fillRR(-150, -100, 300, 200, 12, 'rgba(8,8,12,.92)', YELLOW, 3);
  const rows = [['TEMPO', 10], ['SCHRIFT', 10], ['KOSTEN', 0]];
  rows.forEach(([n, v], i) => {
    const y = -58 + i * 58;
    txt(n, -130, y, { size: 26, font: OSW, weight: '700', align: 'left', spacing: 1 });
    if (n === 'KOSTEN') { txt('0 €', 130, y, { size: 38, fill: YELLOW, align: 'right' }); return; }
    const f = E.out(prog(t, t0 + 0.2 + i * 0.12, t0 + 0.6 + i * 0.12));
    fillRR(-20, y - 10, 130, 20, 10, '#2a2a30', null);
    fillRR(-20, y - 10, 130 * f * v / 10, 20, 10, YELLOW, null);
  });
  ctx.restore();
}

function roulette(t) {
  const R = TL.R;
  // Schreck-Bild (Deutschlehrerin springt aus der Zelle)
  if (t >= R.scare && t < R.scareEnd) { jumpscare(t, t - R.scare); return 1400; }
  // Kamera
  let cam = { x: W / 2, y: 820, z: 1 };
  const camTop = { x: W / 2, y: 620, z: 1.14 }, camBot = { x: W / 2, y: 1170, z: 1.12 }, camAll = { x: W / 2, y: 960, z: 1.0 };
  const mix = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) });
  cam = { x: W / 2, y: 880, z: 1 + 0.025 * prog(t, 0, R.landTop) };
  if (t >= R.landTop) cam = mix(cam, camTop, E.inOut(prog(t, R.landTop, R.landTop + 0.5)));
  if (t >= R.spinBot) cam = mix(camTop, camBot, E.inOut(prog(t, R.spinBot, R.spinBot + 0.55)));
  if (t >= R.vs) cam = mix(camBot, camAll, E.inOut(prog(t, R.vs, R.vs + 0.45)));
  const [sx, sy] = shakeAt(t, R.landTop, 0.35, 16).map((v, i) => v + shakeAt(t, R.landBot, 0.3, 12, 9)[i] + shakeAt(t, R.vs + 0.05, 0.35, 18, 5)[i]);
  ctx.save();
  ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  // Hintergrund
  ctx.fillStyle = '#05060a'; ctx.fillRect(-200, -200, W + 400, H + 400);
  ctx.fillStyle = vgrad(0, H, [[0, '#0a0c14'], [0.5, '#080a10'], [1, '#020205']]); ctx.fillRect(-200, -200, W + 400, H + 400);
  // Neonleiste + Statuslichter
  ctx.save(); ctx.shadowColor = '#ff2040'; ctx.shadowBlur = 30; ctx.fillStyle = '#ff3050'; ctx.fillRect(-100, 118, W + 200, 5); ctx.restore();
  for (let i = 0; i < 5; i++) { const x = 100 + i * 220, on = i === 2 ? '#3dff7a' : '#ff3040'; radial(x, 162, 26, on, 0.9); ctx.fillStyle = on; ctx.beginPath(); ctx.arc(x, 162, 7, 0, 7); ctx.fill(); }
  hazard(196); hazard(TOP_Y + CELL_H + 76); hazard(BOT_Y + CELL_H + 76);
  // obere Reihe (Monster)
  const sT = TL.spinTop, sB = TL.spinBot;
  const pT = sT.pos(t), vT = (sT.pos(t + 1 / 60) - sT.pos(t - 1 / 60)) * 30;
  const pB = t < sB.t0 ? sB.pos(sB.t0) : sB.pos(t), vB = t < sB.t0 ? 0 : (sB.pos(t + 1 / 60) - sB.pos(t - 1 / 60)) * 30;
  const landedT = t >= R.landTop, landedB = t >= R.landBot;
  row({ list: C.MONSTERS, y0: TOP_Y, kind: 'red', p: pT, t, speed: vT, selIdx: landedT ? sT.target : null, selState: 'selected',
    dimOthers: landedT ? (t >= R.vs ? 0.75 : 0.6) : 0, reveal: E.out(prog(t, R.landTop + 0.05, R.landTop + 0.45)) });
  row({ list: C.GUARDS, y0: BOT_Y, kind: 'blue', p: pB, t, speed: vB, selIdx: landedB ? sB.target : null, selState: 'gold',
    dimOthers: landedB ? (t >= R.vs ? 0.75 : 0.6) : (t >= R.spinBot ? 0 : (landedT ? 0.35 : 0)) });
  pointer(TOP_Y, t < R.landTop ? 1 : 1 - prog(t, R.landTop, R.landTop + 0.2));
  pointer(BOT_Y, t >= R.spinBot - 0.1 && t < R.landBot ? 1 : t >= R.landBot ? 1 - prog(t, R.landBot, R.landBot + 0.2) : 0);
  header(TOP_Y + 92, 'WER ', 'JAGT DICH?', RED, t < R.landTop ? 1 : 1 - prog(t, R.landTop, R.landTop + 0.2));
  header(BOT_Y + 92, 'DEIN ', 'BESCHÜTZER?', YELLOW, t >= R.spinBot && t < R.landBot ? prog(t, R.spinBot, R.spinBot + 0.2) : t >= R.landBot ? 1 - prog(t, R.landBot, R.landBot + 0.2) : 0);
  // Namen
  if (landedT) bigName(W / 2, TOP_Y + CELL_H - 30, 'DEUTSCHLEHRERIN', 'SIE SIEHT JEDEN FEHLER', RED, t, R.landTop + 0.05);
  if (landedB) { bigName(W / 2, BOT_Y + 70, 'ZACK', 'DER STIFT VON DEINEHANDSCHRIFT.COM', YELLOW, t, R.landBot + 0.05, true); statsCard(t, R.landBot + 0.35); }
  // VS
  if (t >= R.vs) {
    const u = prog(t, R.vs, R.vs + 0.2);
    ctx.save(); ctx.translate(W / 2, TOP_Y + CELL_H + 87); const k = lerp(3, 1, E.out(u)); ctx.scale(k, k); ctx.rotate((1 - E.out(u)) * 0.6);
    ctx.globalAlpha = clamp(u * 2);
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 30;
    ctx.beginPath(); ctx.arc(0, 0, 64, 0, 7); ctx.fillStyle = '#0d0f16'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.shadowBlur = 0;
    txt('VS', 0, 4, { size: 70, fill: '#fff' });
    ctx.restore();
  }
  // Spiegelboden
  const fy = BOT_Y + CELL_H + 110;
  ctx.fillStyle = vgrad(fy, H + 200, [[0, '#070910'], [1, '#000']]); ctx.fillRect(-200, fy, W + 400, H);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = '#2a4a8a'; ctx.lineWidth = 2;
  for (let i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 60, fy); ctx.lineTo(W / 2 + i * 260, H + 200); ctx.stroke(); }
  for (let j = 0; j < 6; j++) { const y = fy + Math.pow(j / 6, 1.6) * 420; ctx.beginPath(); ctx.moveTo(-200, y); ctx.lineTo(W + 200, y); ctx.stroke(); }
  ctx.restore();
  ctx.restore();
  return t >= R.vs ? 1410 : 1330;
}

function jumpscare(t, u) {
  const R = TL.R, D = R.scareEnd - R.scare;
  const [sx, sy] = shakeAt(t, R.scare, D, 26, 3);
  ctx.save(); ctx.translate(sx, sy);
  ctx.fillStyle = '#120002'; ctx.fillRect(0, 0, W, H);
  radial(W / 2, 760, 900, 'rgba(200,10,30,0.85)');
  // Nebel
  for (let i = 0; i < 6; i++) radial(W / 2 + Math.sin(i * 2.1 + u * 1.5) * 300, 1300 + i * 60, 300, 'rgba(255,200,200,0.08)');
  const k = E.out(prog(u, 0, 0.22));
  const h = lerp(500, 2050, k);
  // Glitch: leichte Doppelung in den ersten Momenten
  if (u < 0.25) fig('teacherScary', W / 2 + 26, 1980 + (1 - k) * -400, h, { alpha: 0.35, filter: 'hue-rotate(-30deg) saturate(3)' });
  fig('teacherScary', W / 2, 1980 + (1 - k) * -400, h);
  const foot = 1980 + (1 - k) * -400;
  radial(W / 2 - h * 0.05, foot - h * (476 / 640), 0.07 * h, 'rgba(255,40,40,0.75)');
  radial(W / 2 + h * 0.05, foot - h * (476 / 640), 0.07 * h, 'rgba(255,40,40,0.75)');
  ctx.restore();
  // roter Blitz
  const a = Math.max(0, 0.7 - u * 2.2);
  if (a > 0) { ctx.fillStyle = `rgba(255,0,20,${a})`; ctx.fillRect(0, 0, W, H); }
}

// ---------------------------------------------------------------- Bausteine der Geschichte
function camPush(t0, t1, t, z0 = 1, z1 = 1.08, fx = W / 2, fy = H / 2) {
  const z = lerp(z0, z1, E.inOut(prog(t, t0, t1)));
  ctx.translate(fx, fy); ctx.scale(z, z); ctx.translate(-fx, -fy);
}
function snow(t, n = 60, alpha = 0.8, seed = 0, area = [0, 0, W, H]) {
  ctx.save(); ctx.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    const s = 2 + hash(i + seed) * 5;
    const x = area[0] + ((hash(i * 3 + seed) * area[2] + Math.sin(t * 0.8 + i) * 30) % area[2]);
    const y = area[1] + ((hash(i * 7 + seed) * area[3] + t * (40 + s * 18)) % area[3]);
    ctx.globalAlpha = alpha * (0.4 + 0.6 * hash(i * 11 + seed)); ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function stars(t, n = 80, seed = 1, maxY = 900) {
  ctx.save(); ctx.fillStyle = '#fff';
  for (let i = 0; i < n; i++) { ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.5 + i)); ctx.fillRect(hash(i + seed) * W, hash(i * 5 + seed) * maxY, 3, 3); }
  ctx.restore();
}

function house(t, { day = false } = {}) {
  // Himmel
  ctx.fillStyle = day ? vgrad(0, H, [[0, '#7fb3e8'], [0.45, '#f7c48a'], [0.62, '#ffe2b0'], [1, '#f2efe8']]) : vgrad(0, H, [[0, '#050a1c'], [0.5, '#121c3c'], [1, '#1d2a4c']]);
  ctx.fillRect(-100, -100, W + 200, H + 200);
  if (!day) { stars(t, 90, 3, 1000); ctx.save(); ctx.shadowColor = '#cfd8ff'; ctx.shadowBlur = 60; ctx.fillStyle = '#eef0f8'; ctx.beginPath(); ctx.arc(820, 420, 90, 0, 7); ctx.fill(); ctx.restore(); }
  else { radial(780, 980, 600, 'rgba(255,220,140,0.9)'); ctx.fillStyle = '#fff4d8'; ctx.beginPath(); ctx.arc(780, 1000, 90, 0, 7); ctx.fill(); }
  // Hügel/Schnee
  ctx.fillStyle = day ? '#f4f6fb' : '#9aa6c8';
  ctx.beginPath(); ctx.moveTo(-100, 1330); ctx.quadraticCurveTo(540, 1240, 1180, 1330); ctx.lineTo(1180, H + 100); ctx.lineTo(-100, H + 100); ctx.fill();
  // Tannen
  const tree = (x, y, s) => { ctx.fillStyle = day ? '#2f5a46' : '#0c1428'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x, y - s * (1.2 - i * 0.32)); ctx.lineTo(x - s * (0.38 + i * 0.12), y - s * (0.55 - i * 0.28)); ctx.lineTo(x + s * (0.38 + i * 0.12), y - s * (0.55 - i * 0.28)); ctx.fill(); } };
  tree(110, 1340, 300); tree(980, 1330, 340); tree(900, 1350, 220);
  // Haus
  const hc = day ? '#c96f4a' : '#1a2138', roof = day ? '#5b3a3a' : '#0c1020';
  ctx.fillStyle = hc; ctx.fillRect(250, 900, 580, 450);
  ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(210, 910); ctx.lineTo(540, 640); ctx.lineTo(870, 910); ctx.fill();
  ctx.fillStyle = day ? '#fff' : '#cfd8f0'; ctx.beginPath(); ctx.moveTo(210, 910); ctx.lineTo(540, 640); ctx.lineTo(870, 910); ctx.lineTo(840, 910); ctx.lineTo(540, 668); ctx.lineTo(240, 910); ctx.fill();
  ctx.fillStyle = roof; ctx.fillRect(700, 700, 60, 130);
  // Fenster
  const win = (x, y, w, h, lit) => {
    if (lit && !day) { radial(x + w / 2, y + h / 2, 260, 'rgba(255,170,70,0.55)'); }
    ctx.fillStyle = lit ? (day ? '#bfe0ff' : '#ffb54a') : (day ? '#9fc7ef' : '#0b0f1e'); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = day ? '#fff' : '#0a0d18'; ctx.lineWidth = 10; ctx.strokeRect(x, y, w, h);
    ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
  };
  win(320, 960, 150, 130, false); win(610, 960, 150, 130, true); win(320, 1160, 150, 130, false);
  ctx.fillStyle = day ? '#6b3b2a' : '#0b0e1a'; ctx.fillRect(610, 1170, 120, 180);
  if (!day) snow(t, 70, 0.7, 4);
}

function room(t, { lamp = 1, day = false, kidKey = 'kid', kidY = 1640, kidH = 1050, kidX = 540, zack = null, glowFace = 0.3 } = {}) {
  // Wand
  ctx.fillStyle = day ? vgrad(0, H, [[0, '#d9cbb6'], [1, '#b9a68c']]) : vgrad(0, H, [[0, '#151a30'], [1, '#232a45']]);
  ctx.fillRect(-100, -100, W + 200, H + 200);
  ctx.save(); ctx.globalAlpha = 0.08; ctx.fillStyle = '#000'; for (let x = -100; x < W + 100; x += 70) ctx.fillRect(x, -100, 30, H + 200); ctx.restore();
  // Fenster links
  ctx.fillStyle = day ? vgrad(380, 860, [[0, '#8fc3f0'], [1, '#ffe2b8']]) : vgrad(380, 860, [[0, '#050a1c'], [1, '#18244a']]);
  ctx.fillRect(60, 380, 340, 470);
  if (!day) { ctx.fillStyle = '#eef0f8'; ctx.beginPath(); ctx.arc(300, 480, 40, 0, 7); ctx.fill(); snow(t, 25, 0.8, 9, [60, 380, 340, 470]); }
  ctx.strokeStyle = day ? '#f3efe6' : '#3a2a20'; ctx.lineWidth = 22; ctx.strokeRect(60, 380, 340, 470);
  ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(230, 380); ctx.lineTo(230, 850); ctx.moveTo(60, 615); ctx.lineTo(400, 615); ctx.stroke();
  // Poster rechts
  ctx.save(); ctx.translate(820, 600); ctx.rotate(0.03);
  fillRR(-130, -170, 260, 340, 6, day ? '#2b4acb' : '#1d2b6a', '#0a0a10', 6);
  ctx.fillStyle = YELLOW; ctx.beginPath(); ctx.moveTo(10, -120); ctx.lineTo(-50, 20); ctx.lineTo(0, 20); ctx.lineTo(-20, 130); ctx.lineTo(60, -20); ctx.lineTo(10, -20); ctx.fill();
  ctx.restore();
  // Lampenlicht auf der Wand
  if (lamp > 0) radial(880, 1080, 700, `rgba(255,190,110,${0.35 * lamp})`);
  // Kind hinter dem Tisch
  if (kidKey) fig(kidKey, kidX, kidY, kidH);
  if (glowFace > 0) radial(kidX, kidY - kidH * 0.62, 300, `rgba(120,170,255,${glowFace})`);
  // Tisch
  ctx.fillStyle = '#8a5d3b'; ctx.fillRect(-100, 1290, W + 200, 40);
  ctx.fillStyle = vgrad(1330, H, [[0, '#5c3d28'], [1, '#3a2618']]); ctx.fillRect(-100, 1330, W + 200, H);
  // Lampe
  ctx.fillStyle = '#2a2f3a'; ctx.fillRect(840, 1270, 120, 22); ctx.fillRect(892, 1020, 14, 250);
  ctx.save(); ctx.translate(899, 1020); ctx.rotate(-0.5); fillRR(-80, -40, 160, 70, [30, 30, 6, 6], '#2b4acb', '#111', 5); ctx.restore();
  if (lamp > 0) { radial(860, 1080, 120, `rgba(255,220,150,${0.9 * lamp})`); const g = ctx.createLinearGradient(0, 1060, 0, 1300); g.addColorStop(0, `rgba(255,210,140,${0.35 * lamp})`); g.addColorStop(1, 'rgba(255,210,140,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(820, 1060); ctx.lineTo(900, 1060); ctx.lineTo(1000, 1300); ctx.lineTo(560, 1300); ctx.fill(); }
  // iPad auf dem Tisch
  ctx.save(); ctx.translate(430, 1300); ctx.transform(1, 0, -0.35, 0.32, 0, 0);
  fillRR(-170, -230, 340, 230, 18, '#0d0d10', '#000', 4); fillRR(-155, -217, 310, 204, 10, glowFace > 0 ? '#8fb0ff' : '#223', null); if (glowFace > 0) radial(0, -110, 260, 'rgba(140,180,255,0.35)');
  ctx.restore();
  if (zack) zack();
}

function iPad(x, y, w, h, content) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40;
  fillRR(x, y, w, h, 46, '#101014', '#2a2a30', 6); ctx.restore();
  ctx.save(); rr(x + 26, y + 26, w - 52, h - 52, 20); ctx.clip(); ctx.translate(x + 26, y + 26); content(w - 52, h - 52); ctx.restore();
  ctx.fillStyle = '#2a2a30'; ctx.beginPath(); ctx.arc(x + w / 2, y + 13, 5, 0, 7); ctx.fill();
}

function paperSheet(sheet, x, y, w, { rot = 0, upto = 1, ink = '#1f2f6b', pen = 0.45, bg = null, cropH = null } = {}) {
  const s = w / sheet.w, hh = (cropH || sheet.h);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
  ctx.fillStyle = bg || sheet.bg || '#fff'; ctx.fillRect(-w / 2, -hh * s / 2, w, hh * s);
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.rect(-w / 2, -hh * s / 2, w, hh * s); ctx.clip();
  ctx.translate(-w / 2, -hh * s / 2); ctx.scale(s, s);
  for (const [x1, y1, x2, y2, c, lw] of sheet.lines) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  inkStrokes(sheet, upto, ink, pen);
  ctx.restore();
}
function inkStrokes(sheet, upto, ink, pen) {
  ctx.strokeStyle = ink; ctx.lineWidth = pen; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const lim = sheet.total * clamp(upto); let acc = 0;
  for (let i = 0; i < sheet.paths.length; i++) {
    const L = sheet.strokes[i].len;
    if (acc >= lim) break;
    if (acc + L > lim) { ctx.setLineDash([lim - acc, 1e4]); ctx.stroke(sheet.paths[i]); ctx.setLineDash([]); break; }
    ctx.stroke(sheet.paths[i]); acc += L;
  }
}

function zackAt(key, cx, footY, h, t, { halo = 0, bob = true } = {}) {
  if (halo > 0) {
    ctx.save(); ctx.translate(cx, footY - h * 0.5); ctx.globalAlpha = halo;
    radial(0, 0, h * 0.95, 'rgba(255,205,80,0.75)');
    ctx.rotate(t * 0.4); ctx.fillStyle = 'rgba(255,220,120,0.22)';
    for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(h * 1.1, -h * 0.09); ctx.lineTo(h * 1.1, h * 0.09); ctx.fill(); }
    ctx.restore();
  }
  const dy = bob ? Math.sin(t * 5) * 6 : 0;
  fig(key, cx, footY + dy, h);
}

// Zickzack-Spur (Zacks Markenzeichen, auch als Fortschrittsbalken)
function zigzag(x0, x1, y, amp = 26, step = 46, w = 14) {
  if (x1 <= x0 + 2) return;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const pts = []; for (let x = x0, i = 0; x <= x1; x += step / 2, i++) pts.push([x, y + (i % 2 ? -amp : amp) * 0.5]);
  pts.push([x1, y]);
  for (const [lw, col] of [[w + 10, INK], [w, BLUE]]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); pts.forEach(([x, yy], i) => (i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy))); ctx.stroke(); }
  ctx.restore();
}

function confetti(t, t0, n = 70, cx = W / 2, cy = 700) {
  const u = t - t0; if (u < 0 || u > 2.5) return;
  const cols = [YELLOW, BLUE, '#f4a3a8', '#ffffff', '#6f8af0'];
  ctx.save();
  for (let i = 0; i < n; i++) {
    const a = hash(i) * Math.PI * 2, v = 600 + hash(i + 3) * 900;
    const x = cx + Math.cos(a) * v * u, y = cy + Math.sin(a) * v * u * 0.7 + 900 * u * u;
    ctx.save(); ctx.translate(x, y); ctx.rotate(u * 8 + i); ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = clamp(2.5 - u);
    ctx.fillRect(-9, -5, 18, 10); ctx.restore();
  }
  ctx.restore();
}

function stampText(t, t0, text, x, y, { size = 120, rot = -0.14, col = RED } = {}) {
  const v = prog(t, t0, t0 + 0.13); if (v <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const k = lerp(2.4, 1, E.out(v)); ctx.scale(k, k); ctx.globalAlpha = clamp(v * 1.6);
  ctx.font = `400 ${size}px ${ANTON}`; const w = ctx.measureText(text).width + 60;
  ctx.strokeStyle = col; ctx.lineWidth = 10; rr(-w / 2, -size * 0.62, w, size * 1.24, 16); ctx.stroke();
  txt(text, 0, 6, { size, fill: col });
  ctx.restore();
}

// ---------------------------------------------------------------- Szenen
const ZX = 220, ZFOOT = 1480, ZH = 400; // Zack: unten links, über der TikTok-Leiste
const SCENES = {
  houseNight(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1, 1.32, 685, 1025); house(t); ctx.restore();
  },
  deskKid(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.05, 1.13, 540, 900);
    room(t, { kidKey: 'kid', lamp: 1 }); ctx.restore();
  },
  rule1(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.08, 540, 1100);
    ctx.fillStyle = vgrad(0, H, [[0, '#5c3d28'], [1, '#2e1e14']]); ctx.fillRect(0, 0, W, H);
    radial(700, 900, 900, 'rgba(255,190,110,0.25)');
    paperSheet(HW.auftrag, 540, 1080, 960, { rot: -0.04, ink: '#d11a22', pen: 0.6 });
    ctx.restore();
    card(t, s.start + 0.15, { kind: 'red', head: 'SO JAGT SIE · REGEL 1', body: 'Vier Seiten. Nur mit der Hand.' });
  },
  blankPage(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.15, 540, 1000);
    ctx.fillStyle = '#2e1e14'; ctx.fillRect(0, 0, W, H);
    radial(540, 900, 900, 'rgba(255,190,110,0.2)');
    paperSheet(HW.aufsatz[0], 540, 1000, 900, { rot: 0.02, upto: 0 });
    // Stift daneben
    ctx.save(); ctx.translate(900, 1540); ctx.rotate(-0.7); fillRR(-14, -260, 28, 260, 6, '#2b4acb', '#111', 5); ctx.fillStyle = '#f1d3a8'; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(0, 40); ctx.lineTo(14, 0); ctx.fill(); ctx.restore();
    ctx.restore();
    const w = s.lines[0].words[s.lines[0].words.length - 1];
    if (t > w.a) { ctx.save(); ctx.globalAlpha = 0.5 * clamp((t - w.a) * 4); ctx.fillStyle = '#300'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  },
  rule2(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.1);
    ctx.fillStyle = vgrad(0, H, [[0, '#151a30'], [1, '#262d4a']]); ctx.fillRect(0, 0, W, H);
    radial(540, 1150, 700, 'rgba(255,40,60,0.18)');
    // Wanduhr
    const cx = 540, cy = 1150, r = 330;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40; ctx.fillStyle = '#f4f2ec'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.restore();
    ctx.lineWidth = 22; ctx.strokeStyle = '#1d2433'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.lineWidth = i % 3 ? 6 : 12; ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * (r - 30), cy - Math.cos(a) * (r - 30)); ctx.lineTo(cx + Math.sin(a) * (r - 70), cy - Math.cos(a) * (r - 70)); ctx.stroke(); }
    const m = clockAt(t) % 1440, hh = Math.floor(m / 60) % 12, mm = m % 60, sec = Math.floor(u * 1) + 9;
    const hand = (a, len, lw, col) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len); ctx.stroke(); };
    hand((hh + mm / 60) * Math.PI / 6, 170, 22, INK); hand(mm * Math.PI / 30, 250, 14, INK); hand(sec * Math.PI / 30, 270, 6, CRIMSON);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.fill();
    ctx.restore();
    card(t, s.start + 0.15, { kind: 'red', head: 'SO JAGT SIE · REGEL 2', body: 'Zu spät abgegeben = Note 6.' });
  },
  kidLooksUp(t, s, u) {
    const flick = noise1(t * 14) > 0.55 ? 0.35 : 1;
    ctx.save(); camPush(s.start, s.end, t, 1.15, 1.25, 540, 760);
    room(t, { kidKey: 'kidUp', lamp: flick, glowFace: 0.2 }); ctx.restore();
  },
  faceWindow(t, s, u) {
    const [sx, sy] = shakeAt(t, s.start, 0.3, 16, 2);
    ctx.save(); ctx.translate(sx, sy); camPush(s.start, s.end, t, 1.12, 1.0);
    ctx.fillStyle = '#3a2a20'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = vgrad(300, 1700, [[0, '#050a1c'], [1, '#1b2850']]); ctx.fillRect(110, 300, 860, 1400);
    snow(t, 40, 0.8, 12, [110, 300, 860, 1400]);
    ctx.save(); ctx.beginPath(); ctx.rect(110, 300, 860, 1400); ctx.clip();
    radial(540, 950, 600, 'rgba(255,20,40,0.45)');
    figC('teacherHeadScary', 540, 960, 980, { alpha: 0.85 * E.out(prog(u, 0, 0.35)) });
    // Eisblumen am Rand
    ctx.globalAlpha = 0.35; ctx.strokeStyle = '#dfe9ff'; ctx.lineWidth = 2;
    for (let i = 0; i < 50; i++) { const x = 110 + hash(i) * 860, edge = hash(i + 1) > 0.5 ? 300 + hash(i + 2) * 160 : 1540 + hash(i + 2) * 160; ctx.beginPath(); ctx.moveTo(x, edge); ctx.lineTo(x + 30 * (hash(i + 3) - 0.5), edge + 40 * (hash(i + 4) - 0.5)); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 40; ctx.strokeRect(110, 300, 860, 1400);
    ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(540, 300); ctx.lineTo(540, 1700); ctx.moveTo(110, 1000); ctx.lineTo(970, 1000); ctx.stroke();
    ctx.restore();
  },
  faceMirror(t, s, u) {
    const [sx, sy] = shakeAt(t, s.start, 0.3, 16, 4);
    ctx.save(); ctx.translate(sx, sy); camPush(s.start, s.end, t, 1.12, 1.0);
    ctx.fillStyle = '#1c2a30'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 4; for (let x = 0; x < W; x += 120) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 120) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.save(); ctx.beginPath(); ctx.ellipse(540, 920, 380, 520, 0, 0, 7); ctx.fillStyle = vgrad(400, 1440, [[0, '#4a5a66'], [1, '#22303a']]); ctx.fill(); ctx.clip();
    radial(540, 900, 500, 'rgba(255,30,50,0.4)');
    figC('teacherHeadScary', 540, 900, 900, { alpha: E.out(prog(u, 0, 0.25)) });
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(200, 500); ctx.lineTo(300, 500); ctx.lineTo(160, 900); ctx.lineTo(120, 860); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 30; ctx.strokeStyle = '#c9ced6'; ctx.beginPath(); ctx.ellipse(540, 920, 380, 520, 0, 0, 7); ctx.stroke();
    fillRR(180, 1500, 720, 140, 30, '#e8ecf0', '#9aa3ad', 6);
    ctx.restore();
  },
  faceMoon(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.15, 540, 900);
    ctx.fillStyle = vgrad(0, H, [[0, '#03050f'], [1, '#141c3a']]); ctx.fillRect(0, 0, W, H); stars(t, 120, 7, H);
    ctx.save(); ctx.shadowColor = '#ffd9d9'; ctx.shadowBlur = 80; ctx.fillStyle = '#ece8dc'; ctx.beginPath(); ctx.arc(540, 900, 430, 0, 7); ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(540, 900, 430, 0, 7); ctx.clip();
    ctx.fillStyle = 'rgba(150,140,120,.25)'; [[400, 700, 70], [700, 760, 50], [620, 1150, 90], [380, 1080, 40], [760, 1020, 35]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); });
    ctx.globalCompositeOperation = 'multiply';
    figC('teacherHeadScary', 540, 900, 860, { alpha: 0.85 * E.out(prog(u, 0.05, 0.5)), filter: 'grayscale(0.6) contrast(1.1)' });
    ctx.restore();
    radial(540 - 115, 950, 70, 'rgba(255,30,30,.6)');
    radial(540 + 115, 950, 70, 'rgba(255,30,30,.6)');
    ctx.restore();
  },
  kidScared(t, s, u) {
    const beat = Math.pow(Math.max(0, Math.sin(u * Math.PI / 0.62)), 8);
    ctx.save(); ctx.translate(Math.sin(t * 40) * 4, 0); camPush(s.start, s.end, t, 1.0, 1.12, 540, 900);
    ctx.fillStyle = vgrad(0, H, [[0, '#1a0a12'], [1, '#2a0d18']]); ctx.fillRect(0, 0, W, H);
    radial(540, 900, 900, `rgba(255,30,50,${0.2 + 0.25 * beat})`);
    figC('kidHeadScared', 540, 980, 1250);
    ctx.restore();
  },
  appSearch(t, s, u) { appScreen(t, s, u, 0); },
  app1(t, s, u) { appScreen(t, s, u, 1); },
  app2(t, s, u) { appScreen(t, s, u, 2); },
  app3(t, s, u) { appScreen(t, s, u, 3); },
  zackArrives(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.04);
    room(t, { kidKey: u < 0.5 ? 'kidWide' : 'kidWide', kidX: 700, kidH: 1050, lamp: 1, glowFace: 0.2 });
    ctx.restore();
    radial(ZX, ZFOOT - 200, 600, `rgba(255,210,100,${0.5 * E.out(prog(u, 0.3, 0.8))})`);
    // Anflug im Zickzack von links
    const k = E.out(prog(u, 0, 0.55));
    const x = lerp(-250, ZX, k), y = ZFOOT + Math.sin(k * Math.PI * 4) * 60 * (1 - k);
    if (k < 1) { zigzag(-60, x - 40, ZFOOT - 120, 40, 60, 14); fig('zack-dash', x, y, ZH * 1.05); }
    else { zigzag(-60, lerp(ZX - 40, -60, prog(u, 0.55, 0.9)), ZFOOT - 120, 40, 60, 14); zackAt('zack-hero', ZX, ZFOOT, ZH, t, { halo: E.out(prog(u, 0.55, 0.9)) }); }
    return { zack: true };
  },
  ability1(t, s, u) {
    ctx.fillStyle = vgrad(0, H, [[0, '#101632'], [1, '#1d2a5a']]); ctx.fillRect(0, 0, W, H);
    radial(540, 900, 800, 'rgba(255,205,80,0.15)');
    // getippt (iPad) → Handschrift (Papier)
    const w0 = s.lines[0].words;
    iPad(150, 640, 780, 230, (w, h) => {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      txt('GETIPPT', 30, 36, { size: 22, font: OSW, weight: '700', fill: '#8a93a6', align: 'left', spacing: 2 });
      const full = 'Mein schönstes Erlebnis. In den Sommerferien waren wir am Meer.';
      const n = Math.floor(full.length * clamp((t - s.start - 0.1) / 0.9));
      ctx.font = `500 30px system-ui, sans-serif`; ctx.fillStyle = '#1d2433'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const shown = full.slice(0, n); const brk = shown.indexOf('.') + 1;
      ctx.fillText(brk > 0 ? shown.slice(0, brk) : shown, 30, 70); if (brk > 0) ctx.fillText(shown.slice(brk + 1), 30, 112);
      if (Math.floor(t * 3) % 2 === 0) { ctx.fillStyle = BLUE; ctx.fillRect(30 + ctx.measureText(brk > 0 ? shown.slice(brk + 1) : shown).width + 4, brk > 0 ? 112 : 70, 4, 34); }
    });
    ctx.save(); ctx.translate(540, 905); ctx.fillStyle = YELLOW; ctx.beginPath(); ctx.moveTo(-40, -26); ctx.lineTo(40, -26); ctx.lineTo(0, 26); ctx.fill(); ctx.restore();
    const writeStart = w0[2].a - 0.1, writeEnd = s.end - 0.4;
    paperSheet(HW.satz, 540, 1075, 860, { upto: prog(t, writeStart, writeEnd), pen: 0.55 });
    txt('HANDGESCHRIEBEN', 540 + 300, 1075 + 112, { size: 20, font: OSW, weight: '700', fill: BLUE, spacing: 2 });
    card(t, s.start + 0.15, { kind: 'gold', head: 'ZACK · FÄHIGKEIT 1', body: 'Du tippst. Er schreibt – in DEINER Schrift.', y: 520 });
    zackAt('zack-zeigen', ZX, ZFOOT, ZH * 0.85, t, { halo: 0.6 });
    return { zack: true };
  },
  ability2(t, s, u) {
    ctx.fillStyle = vgrad(0, H, [[0, '#101632'], [1, '#1d2a5a']]); ctx.fillRect(0, 0, W, H);
    radial(540, 1000, 800, 'rgba(255,205,80,0.18)');
    iPad(200, 660, 680, 900, (w, h) => {
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(0, 0, w, h);
      const im = IMG.site, sw = w, sh = sw * im.naturalHeight / im.naturalWidth;
      const scroll = lerp(0, 120, E.inOut(prog(u, 0.3, s.end - s.start)));
      ctx.drawImage(im, 0, 76 - scroll, sw, sh);
      ctx.fillStyle = '#f2f2f5'; ctx.fillRect(0, 0, w, 76);
      fillRR(20, 14, w - 40, 50, 25, '#e2e3e8', null);
      txt('deinehandschrift.com', w / 2, 40, { size: 26, font: 'system-ui, sans-serif', weight: '600', fill: '#1d2433' });
    });
    // 0 €-Plakette
    const v = E.back(prog(t, s.lines[0].words[1].a - 0.1, s.lines[0].words[1].a + 0.25));
    if (v > 0) {
      ctx.save(); ctx.translate(850, 930); ctx.rotate(0.12); ctx.scale(v, v);
      ctx.shadowColor = YELLOW; ctx.shadowBlur = 40; ctx.fillStyle = YELLOW; ctx.beginPath();
      for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, r = i % 2 ? 150 : 175; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
      txt('0 €', 0, -10, { size: 120, fill: INK });
      txt('OHNE WERBUNG', 0, 72, { size: 30, font: OSW, weight: '700', fill: INK });
      ctx.restore();
    }
    card(t, s.start + 0.15, { kind: 'gold', head: 'ZACK · FÄHIGKEIT 2', body: 'Kostenlos. Ohne Werbung. Auf dem iPad.', y: 520 });
    zackAt('zack-cool', ZX, ZFOOT, ZH * 0.85, t, { halo: 0.6 });
    return { zack: true };
  },
  countdown3(t, s, u) { return countdown(t, s, u, 3); },
  countdown2(t, s, u) { return countdown(t, s, u, 2); },
  countdown1(t, s, u) { return countdown(t, s, u, 1); },
  done(t, s, u) {
    ctx.fillStyle = vgrad(0, H, [[0, '#1a2350'], [1, '#2b4acb']]); ctx.fillRect(0, 0, W, H);
    radial(540, 800, 900, 'rgba(255,220,120,0.35)');
    paperSheet(HW.aufsatz[0], 600, 860, 760, { rot: 0.05, cropH: 175, pen: 0.45 });
    const w0 = s.lines[0].words[0];
    const v = prog(t, w0.a - 0.05, w0.a + 0.15);
    if (v > 0) { ctx.save(); ctx.translate(560, 560); ctx.rotate(-0.08); const k = lerp(2.2, 1, E.back(v)); ctx.scale(k, k);
      txt('ZACK!', 0, 0, { size: 250, font: CAVEAT, weight: '700', fill: YELLOW, stroke: INK, lw: 22, shadow: 10 }); ctx.restore(); }
    confetti(t, w0.a, 80, 560, 600);
    zackAt('zack-jubeln', ZX, ZFOOT, ZH, t, { halo: 0.8 });
    return { zack: true };
  },
  knock(t, s, u) {
    const ws = s.lines[0].words, k0 = ws[ws.length - 1].a - 0.05;
    let sh = [0, 0]; [0, 0.22, 0.44].forEach((d, i) => { const q = shakeAt(t, k0 + d, 0.15, 22, i * 3); sh = [sh[0] + q[0], sh[1] + q[1]]; });
    ctx.save(); ctx.translate(sh[0], sh[1]); camPush(s.start, s.end, t, 1.0, 1.1, 540, 1000);
    ctx.fillStyle = vgrad(0, H, [[0, '#0a0e1e'], [1, '#141a30']]); ctx.fillRect(-50, -50, W + 100, H + 100);
    door(t, 0);
    // Licht unter der Tür mit Schatten von Füßen
    const lg = ctx.createLinearGradient(0, 1540, 0, 1720); lg.addColorStop(0, 'rgba(255,60,60,0.7)'); lg.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(300, 1540); ctx.lineTo(780, 1540); ctx.lineTo(980, 1720); ctx.lineTo(100, 1720); ctx.fill();
    ctx.fillStyle = '#ff5050'; ctx.fillRect(300, 1532, 480, 10);
    ctx.fillStyle = '#05060c'; ctx.fillRect(430, 1530, 70, 14); ctx.fillRect(560, 1530, 70, 14);
    ctx.restore();
  },
  teacherDoor(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.1, 540, 1000);
    ctx.fillStyle = vgrad(0, H, [[0, '#0a0e1e'], [1, '#141a30']]); ctx.fillRect(-50, -50, W + 100, H + 100);
    const open = E.out(prog(u, 0, 0.5));
    // Türöffnung mit Gegenlicht
    ctx.fillStyle = vgrad(420, 1540, [[0, '#ff4a3a'], [1, '#5a0a10']]); ctx.fillRect(300, 420, 480, 1120);
    radial(540, 1000, 600, 'rgba(255,80,60,0.6)');
    fig('teacherScary', 540, 1600, 1150, { filter: 'brightness(0)' });
    // rote Brille + Rotstift leuchten
    const hx = 540, hy = 1600 - 1150 * (476 / 640), dx = 1150 * 0.05;
    radial(hx - dx, hy, 60, 'rgba(255,40,40,1)'); radial(hx + dx, hy, 60, 'rgba(255,40,40,1)');
    ctx.fillStyle = '#ff3030'; ctx.beginPath(); ctx.arc(hx - dx, hy, 20, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(hx + dx, hy, 20, 0, 7); ctx.fill();
    radial(773, 700, 150, 'rgba(255,40,40,0.7)');
    door(t, open);
    ctx.restore();
    card(t, s.start + 0.35, { kind: 'red', head: 'DEUTSCHLEHRERIN · FÄHIGKEIT 1', body: 'Der Rotstift' });
  },
  teacherSearch(t, s, u) {
    teacherReading(t, s, u, 'teacherRead');
    card(t, -1, { kind: 'red', head: 'DEUTSCHLEHRERIN · FÄHIGKEIT 1', body: 'Der Rotstift' });
  },
  teacherFails(t, s, u) {
    teacherReading(t, s, u, 'teacherReadAnnoyed');
    const w = s.lines[0].words[s.lines[0].words.length - 1];
    card(t, -1, { kind: 'red', head: 'DEUTSCHLEHRERIN · FÄHIGKEIT 1', body: 'Der Rotstift', stamp: { t: w.a, text: 'WIRKT NICHT' } });
    zackAt('zack-cool', ZX, ZFOOT, ZH * 0.95, t, { halo: 0.7 });
    return { zack: true };
  },
  morning(t, s, u) {
    const cut = s.lines[0].words[3].a - 0.08;
    if (t < cut) { ctx.save(); camPush(s.start, cut, t, 1.0, 1.08, 540, 1000); house(t, { day: true }); ctx.restore(); return; }
    ctx.save(); camPush(cut, s.end, t, 1.05, 1.12, 540, 900);
    room(t, { day: true, kidKey: 'kidHappy', lamp: 0, glowFace: 0 }); ctx.restore();
    confetti(t, cut, 60, 540, 700);
  },
  classroom(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.06);
    classroomBg(t);
    fig('teacher', 640, 1480, 1000);
    // Blätterstapel wandert in ihre Hand
    const k = E.inOut(prog(u, 0.2, 1.1));
    ctx.save(); ctx.translate(lerp(-200, 520, k), lerp(1500, 1180, k)); ctx.rotate(lerp(-0.4, -0.08, k));
    for (let i = 2; i >= 0; i--) paperSheet(HW.aufsatz[i], i * 8, -i * 8, 300, { cropH: 175, pen: 0.6 });
    ctx.restore();
    // Pult
    ctx.fillStyle = '#6b4a32'; ctx.fillRect(-50, 1420, W + 100, 40); ctx.fillStyle = vgrad(1460, H, [[0, '#4e3524'], [1, '#2e1f15']]); ctx.fillRect(-50, 1460, W + 100, H);
    ctx.restore();
  },
  teacherSmile(t, s, u) {
    ctx.save(); camPush(s.start, s.end, t, 1.0, 1.15, 540, 900);
    ctx.fillStyle = vgrad(0, H, [[0, '#1a0a10'], [1, '#2a0d18']]); ctx.fillRect(0, 0, W, H);
    radial(540, 900, 800, 'rgba(255,40,60,0.25)');
    figC('teacherHeadSmile', 540, 940, 1200);
    // Glanz auf der Brille
    const g = prog(u, 0.1, 0.6);
    if (g > 0 && g < 1) { const gx = 360, gy = 960; ctx.save(); ctx.translate(gx, gy); ctx.rotate(g * 2); ctx.globalAlpha = Math.sin(g * Math.PI); ctx.fillStyle = '#fff';
      ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 14 : 90; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); ctx.restore(); }
    ctx.restore();
  },
  eightPages(t, s, u) {
    const hit = s.lines[0].words[2].a;
    const [sx, sy] = shakeAt(t, hit, 0.4, 20, 8);
    ctx.save(); ctx.translate(sx, sy); camPush(s.start, s.end, t, 1.0, 1.08, 540, 1000);
    classroomBg(t, true);
    const bb = HW.tafel.bbox, sc = Math.min(800 / (bb[2] - bb[0]), 480 / (bb[3] - bb[1]));
    ctx.save(); ctx.translate(540 - (bb[0] + bb[2]) / 2 * sc, 920 - (bb[1] + bb[3]) / 2 * sc); ctx.scale(sc, sc);
    ctx.shadowColor = 'rgba(255,255,255,.4)'; ctx.shadowBlur = 2;
    inkStrokes(HW.tafel, prog(t, s.start + 0.05, hit - 0.05), '#f4f4ec', 0.75);
    ctx.restore();
    ctx.restore();
    if (t > hit) { ctx.fillStyle = `rgba(255,0,20,${Math.max(0, 0.5 - (t - hit) * 1.5)})`; ctx.fillRect(0, 0, W, H); }
  },
  zackReady(t, s, u) {
    ctx.fillStyle = vgrad(0, H, [[0, '#0c1230'], [1, '#1d2a5a']]); ctx.fillRect(0, 0, W, H);
    radial(540, 1000, 900, 'rgba(255,205,80,0.2)');
    fig('kidSmile', 760, 1500, 900);
    zackAt('zack-cool', ZX, ZFOOT, ZH * 1.1, t, { halo: 1 });
    return { zack: true };
  },
  endCard(t, s, u) {
    ctx.fillStyle = '#f4f2ec'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d6dbe6'; ctx.lineWidth = 3; for (let y = 120; y < H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = '#f2b8bc'; ctx.beginPath(); ctx.moveTo(120, 0); ctx.lineTo(120, H); ctx.stroke();
    const v = E.back(prog(u, 0, 0.3));
    const [sx, sy] = shakeAt(t, s.start + 0.05, 0.35, 18, 6);
    ctx.save(); ctx.translate(560 + sx, 620 + sy); ctx.rotate(-0.07); ctx.scale(lerp(2.4, 1, v), lerp(2.4, 1, v));
    txt('ZACK!', 0, 0, { size: 300, font: CAVEAT, weight: '700', fill: YELLOW, stroke: INK, lw: 24, shadow: 12 }); ctx.restore();
    zigzag(140, lerp(140, 980, E.out(prog(u, 0.15, 0.8))), 840, 34, 56, 14);
    const a = E.out(prog(u, 0.3, 0.6));
    ctx.save(); ctx.globalAlpha = a;
    txt('deinehandschrift.com', 560, 990, { size: 78, font: OSW, weight: '700', fill: BLUE, maxW: 860 });
    txt('kostenlos · ohne Werbung · fürs iPad', 560, 1080, { size: 40, font: OSW, weight: '600', fill: INK, maxW: 860 });
    ctx.restore();
    confetti(t, s.start + 0.05, 90, 560, 620);
    zackAt('zack-jubeln', ZX, ZFOOT, ZH, t, { halo: 0 });
    return { zack: true, subY: 1250 };
  },
};

function door(t, open) {
  // Türrahmen
  ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 30; ctx.strokeRect(285, 405, 510, 1145);
  if (open >= 1) return;
  ctx.save(); ctx.translate(300, 420); ctx.scale(1 - open * 0.85, 1);
  ctx.fillStyle = vgrad(0, 1120, [[0, '#6b4a32'], [1, '#4e3524']]); ctx.fillRect(0, 0, 480, 1120);
  ctx.strokeStyle = '#3a2618'; ctx.lineWidth = 10; ctx.strokeRect(60, 60, 360, 420); ctx.strokeRect(60, 600, 360, 440);
  ctx.fillStyle = '#d9b24a'; ctx.beginPath(); ctx.arc(420, 600, 22, 0, 7); ctx.fill();
  ctx.restore();
}

function classroomBg(t, close = false) {
  ctx.fillStyle = vgrad(0, H, [[0, '#cbbfa8'], [1, '#a8987e']]); ctx.fillRect(-50, -50, W + 100, H + 100);
  const [x, y, w, h] = close ? [-40, 420, W + 80, 1100] : [60, 420, 960, 620];
  ctx.fillStyle = '#2f4a3a'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#7a5236'; ctx.lineWidth = 26; ctx.strokeRect(x, y, w, h);
  // weich verwischte Kreidereste statt harter Flecken
  for (let i = 0; i < 5; i++) radial(x + w * (0.12 + i * 0.19), y + h * (0.22 + (i % 2) * 0.5), 260, 'rgba(255,255,255,0.07)');
}

function teacherReading(t, s, u, key) {
  ctx.save(); camPush(s.start, s.end, t, 1.0, 1.06, 540, 900);
  ctx.fillStyle = vgrad(0, H, [[0, '#1a1426'], [1, '#2a1a2a']]); ctx.fillRect(0, 0, W, H);
  radial(540, 900, 800, 'rgba(255,60,60,0.2)');
  fig(key, 540, 2300, 1900);
  // Blatt vorne, Rotstift schwebt darüber
  paperSheet(HW.aufsatz[0], 520, 1520, 640, { rot: -0.06, cropH: 175, pen: 0.55 });
  const px = 520 + Math.sin(t * 3) * 200, py = 1400 + Math.cos(t * 2.3) * 120;
  ctx.save(); ctx.translate(px, py); ctx.rotate(0.5); fillRR(-14, -220, 28, 220, 6, '#d8232a', '#111', 5); ctx.fillStyle = '#f1d3a8'; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(0, 36); ctx.lineTo(14, 0); ctx.fill(); ctx.restore();
  ctx.restore();
}

function appScreen(t, s, u, step) {
  ctx.fillStyle = vgrad(0, H, [[0, '#0c0f1e'], [1, '#1a1f36']]); ctx.fillRect(0, 0, W, H);
  radial(540, 1000, 800, 'rgba(120,160,255,0.18)');
  const sc = TL.scenes.find((x) => x.name === 'appSearch');
  const query = 'handschrift app';
  iPad(110, 470, 860, 1180, (w, h) => {
    ctx.fillStyle = '#f2f2f7'; ctx.fillRect(0, 0, w, h);
    txt('Apps', 36, 60, { size: 54, font: 'system-ui, sans-serif', weight: '800', fill: '#111', align: 'left' });
    fillRR(30, 100, w - 60, 64, 16, '#e3e3e8', null);
    const n = Math.floor(query.length * clamp((t - sc.start - 0.2) / 1.1));
    ctx.strokeStyle = '#777'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(62, 128, 12, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(71, 137); ctx.lineTo(80, 146); ctx.stroke();
    txt(query.slice(0, n), 96, 133, { size: 30, font: 'system-ui, sans-serif', weight: '500', fill: '#333', align: 'left' });
    const rows = [['#7b61ff', 'ABO'], ['#ff8a00', 'WERBUNG'], ['#00a884', 'WASSERZEICHEN']];
    rows.forEach(([col, tag], i) => {
      const y = 200 + i * 300, appear = prog(t, sc.start + 1.1 + i * 0.12, sc.start + 1.4 + i * 0.12);
      if (appear <= 0) return;
      ctx.save(); ctx.globalAlpha = appear;
      const active = step === i + 1;
      fillRR(20, y, w - 40, 270, 22, '#fff', active ? CRIMSON : '#e5e5ea', active ? 6 : 2);
      fillRR(50, y + 30, 120, 120, 28, col, null);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(80, y + 110); ctx.quadraticCurveTo(110, y + 50, 140, y + 100); ctx.stroke();
      fillRR(200, y + 42, 300, 30, 15, '#d5d5dc', null); fillRR(200, y + 90, 200, 24, 12, '#e5e5ea', null);
      fillRR(w - 200, y + 60, 140, 56, 28, '#e5e5ea', null); txt('LADEN', w - 130, y + 89, { size: 26, font: OSW, weight: '700', fill: '#2b4acb' });
      if (step > i) {
        // was die App kostet bzw. stört
        if (i === 0) { fillRR(50, y + 180, 360, 60, 12, '#fde3e5', null); txt('€ / MONAT · ABO', 230, y + 211, { size: 30, font: OSW, weight: '700', fill: CRIMSON }); }
        if (i === 1) { fillRR(50, y + 180, 300, 60, 12, '#fff1dc', null); txt('ENTHÄLT WERBUNG', 200, y + 211, { size: 28, font: OSW, weight: '700', fill: '#c96a00' }); }
        if (i === 2) { fillRR(50, y + 180, 420, 60, 12, '#e3f6f0', null); txt('EXPORT MIT WASSERZEICHEN', 260, y + 211, { size: 26, font: OSW, weight: '700', fill: '#007a5f' }); }
      }
      ctx.restore();
    });
    // App 2: Werbefenster drüber
    if (step === 2) {
      const a = E.back(prog(t, TL.scenes.find((x) => x.name === 'app2').start + 0.1, TL.scenes.find((x) => x.name === 'app2').start + 0.4));
      ctx.save(); ctx.fillStyle = `rgba(0,0,0,${0.5 * clamp(a)})`; ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2); ctx.scale(a, a);
      const blink = Math.floor(t * 8) % 2;
      fillRR(-330, -260, 660, 520, 24, blink ? '#ffef3a' : '#ff3ad1', '#111', 6);
      txt('WERBUNG', 0, -190, { size: 34, font: OSW, weight: '700', fill: '#111', spacing: 4 });
      txt('JETZT KAUFEN!!!', 0, -40, { size: 90, fill: '#111' });
      txt('Nur heute: −90 % auf irgendwas', 0, 60, { size: 34, font: OSW, weight: '600', fill: '#111' });
      ctx.beginPath(); ctx.arc(290, -220, 30, 0, 7); ctx.fillStyle = '#111'; ctx.fill(); txt('×', 290, -224, { size: 44, font: OSW, weight: '700' });
      ctx.restore();
    }
    // App 3: Vorschau mit Wasserzeichen
    if (step === 3) {
      const a = E.out(prog(t, TL.scenes.find((x) => x.name === 'app3').start + 0.05, TL.scenes.find((x) => x.name === 'app3').start + 0.3));
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      const sheet = HW.satz, sw = 700, ss = sw / sheet.w;
      ctx.fillStyle = '#fff'; ctx.fillRect(-sw / 2, -sheet.h * ss / 2, sw, sheet.h * ss);
      ctx.save(); ctx.translate(-sw / 2, -sheet.h * ss / 2); ctx.scale(ss, ss); for (const [x1, y1, x2, y2, c, lw] of sheet.lines) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); } inkStrokes(sheet, 1, '#555', 0.45); ctx.restore();
      ctx.save(); ctx.rotate(-0.35); ctx.globalAlpha = 0.45 * a;
      for (let yy = -400; yy <= 400; yy += 110) txt('WASSERZEICHEN · WASSERZEICHEN', 0, yy, { size: 44, font: OSW, weight: '700', fill: '#9aa0aa' });
      ctx.restore(); ctx.restore();
    }
  });
  if (step >= 1) {
    const sc2 = TL.scenes.find((x) => x.name === 'app' + step);
    const w = sc2.lines[0].words[sc2.lines[0].words.length - 1];
    stampText(t, w.a, ['ABO', 'WERBUNG', 'WASSERZEICHEN'][step - 1], 540, 640, { size: step === 3 ? 92 : 120 });
  }
}

function countdown(t, s, u, n) {
  ctx.fillStyle = vgrad(0, H, [[0, '#0e1430'], [1, '#1d2a5a']]); ctx.fillRect(0, 0, W, H);
  radial(540, 1000, 800, 'rgba(255,205,80,0.14)');
  // Stapel: fertige Seiten
  const done = 4 - n; // vor dieser Zeile fertig
  const l = s.lines[0];
  const k = prog(t, s.start, s.end);
  for (let i = 0; i < 4; i++) {
    const fin = i < done ? 1 : i === done ? k : 0;
    if (fin <= 0) continue;
    paperSheet(HW.aufsatz[i % 3], 560 + (i - 1.5) * 26, 1190 - i * 10, 460, { rot: (i - 1.5) * 0.05, upto: fin, cropH: 175, pen: 0.55 });
  }
  // große Zahl
  const v = prog(t, l.start - 0.05, l.start + 0.12);
  if (v > 0) {
    ctx.save(); ctx.translate(540, 610); const sc = lerp(2.6, 1, E.out(v)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(v * 2);
    txt(String(n), 0, 0, { size: 340, fill: RED, stroke: '#12030a', lw: 18, shadow: 10 }); ctx.restore();
  }
  // Zack flitzt, die Zickzack-Spur ist der Fortschrittsbalken
  const total = (done + k) / 4;
  const x = lerp(120, 960, total);
  zigzag(90, x - 60, 1420, 40, 56, 16);
  fig('zack-dash', x, 1480 + Math.sin(t * 18) * 8, ZH * 0.75);
  return { subY: 850 };
}
