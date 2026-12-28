// Die Bühne des Werbevideos: zeichnet jedes Bild nur aus der Zeit t (Sekunden) – deterministisch,
// damit render.mjs Bild für Bild aufnehmen kann. Inhalt: 8 Szenen, Zack, Untertitel, Effekte.
//
// Alles, was nach App aussieht, ist echt: die Handschrift kommt aus der Layout-Engine der App (js/…),
// die App-Szenen sind Bild-für-Bild-Aufnahmen der echten App (aufnahme.mjs).
import { layoutNotes } from '/js/notes-layout.js';
import { parseMindmap, layoutMindmap, parseTimeline, layoutTimeline, parseTable, layoutTable } from '/js/diagrams.js';
import { paperOps, paperGeometry } from '/js/paper.js';
import { RIG } from '/js/zack-rig.js';
import {
  clamp, lerp, prog, easeOutCubic, easeInCubic, easeInOutCubic, easeOutBack, easeOutQuint, easeOutExpo, rng, roundRect,
  makeCanvas, loadImage,
} from './werkzeug.js';
import { zackBild, tipOf, ZACK_VIEW, dekoSVG } from './zack-figur.js';
import { setze, plane, zeichne, zeichneAlle, rahmen, bewege } from './handschrift.js';
import { macheUntertitel } from './untertitel.js';

export const W = 1080;
export const H = 1920;
export const FPS = 60;
export const DAUER = 30;

const FARBE = {
  nacht: '#07090f', tinte: '#1d2433', blau: '#2b4acb', blauHell: '#6f8af0', gelb: '#f5c542', rosa: '#f4a3a8',
  creme: '#fffefb', papier: '#f4f2ec', stift: '#1f2f6b', rot: '#e5484d', gruen: '#2fa36b', himmel: '#dfe6fb',
};
const DISPLAY = '"Inter Display", Inter, sans-serif';

// ------------------------------------------------------------------ Zeitplan (Sekunden)
// Szenen liegen auf dem Taktraster (120 BPM, Schlag = 0,5 s). Sprecher-Einsätze kommen aus zeitplan.json.
export const T = {
  s1: [0, 2.5], dash: [0.5, 0.97], impact: 1.0,
  s2: [2.5, 5.0], stempel: [2.95, 3.15, 3.35], streich: 3.72, hallo: [3.95, 4.75], haken: 4.78,
  s3: [5.0, 7.5],
  s4: [7.5, 12.0], paste: 7.95,
  s5: [12.0, 16.0], karten: [12.0, 13.25, 14.5],
  s6: [16.0, 20.5], tipp: 16.55, flug: [16.75, 17.25], radier: [18.2, 19.45],
  s7: [20.5, 27.0], tippen: [20.75, 21.55], domain: [22.55, 24.55], unterstrich: [24.95, 25.4], schub: [24.8, 27.0],
  s8: [27.0, 30.0], zack: 27.0,
};

// Geräusche für den Mix (render.mjs schreibt sie zusammen mit den Sprecher-Einsätzen nach ereignisse.json)
export const SFX = [];
const sfx = (t, typ, extra = {}) => SFX.push({ t: Math.round(t * 1000) / 1000, typ, ...extra });

// ------------------------------------------------------------------ Laden
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d', { alpha: false });
let FONT, ZP, AUF, untertitel;
const S = {}; // vorberechnete Szenen-Daten

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' fehlt');
  return r.json();
}

// App-Aufnahmen: Einzelbilder bei Bedarf laden (immer nur wenige im Speicher)
const bildCache = new Map();
function appBild(clip, i) {
  const n = AUF.clips[clip].frames;
  const k = Math.max(0, Math.min(n - 1, Math.round(i)));
  const key = clip + k;
  if (!bildCache.has(key)) {
    bildCache.set(key, loadImage(`/extra/aufnahme/${clip}/${String(k).padStart(4, '0')}.jpg`));
    if (bildCache.size > 12) bildCache.delete(bildCache.keys().next().value);
  }
  return bildCache.get(key);
}

// Zack mit hellem Sticker-Rand (auf dunklem Grund wären Arme und Kontur sonst unsichtbar)
const stickerCache = new Map();
const ZPX = 720;
async function zackSticker(o) {
  const key = JSON.stringify(o);
  if (stickerCache.has(key)) return stickerCache.get(key);
  const p = (async () => {
    const img = await zackBild({ ...o, px: ZPX, ohneDeko: true });
    const dekoSvg = o.pose === 'zeigen' && o.ptr != null ? null : dekoSVG(o.pose, ZPX);
    const deko = dekoSvg ? await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(dekoSvg)) : null;
    const r = 16;
    const c = makeCanvas(ZPX + 2 * r, ZPX + 2 * r);
    const g = c.getContext('2d');
    for (let a = 0; a < 32; a++) {
      const w = (a / 32) * Math.PI * 2;
      g.drawImage(img, r + Math.cos(w) * r, r + Math.sin(w) * r, ZPX, ZPX);
    }
    for (let a = 0; a < 16; a++) {
      const w = (a / 16) * Math.PI * 2;
      g.drawImage(img, r + Math.cos(w) * r * 0.5, r + Math.sin(w) * r * 0.5, ZPX, ZPX);
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = FARBE.creme;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, r, r, ZPX, ZPX);
    if (deko) g.drawImage(deko, r, r, ZPX, ZPX);
    return { c, r };
  })();
  stickerCache.set(key, p);
  return p;
}

function zeichneZackSticker(sp, o) {
  const { x, y, size, rot = 0, sx = 1, sy = 1, alpha = 1, pose = 'hero', mirror = false } = o;
  const [tx, ty] = tipOf(pose);
  const k = size / ZACK_VIEW;
  const kp = size / ZPX;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(sx, sy);
  const ox = (mirror ? ZACK_VIEW - tx : tx) * k;
  ctx.drawImage(sp.c, -ox - sp.r * kp, -ty * k - sp.r * kp, sp.c.width * kp, sp.c.height * kp);
  ctx.restore();
}

// ------------------------------------------------------------------ Hilfen zum Zeichnen
let rauschen;
function macheRauschen() {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  const d = g.createImageData(256, 256);
  const r = rng(99);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = r() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  rauschen = ctx.createPattern(c, 'repeat');
}

/** Schlag-Puls (0..1), klingt nach jedem Schlag ab; ab dem ZACK läuft der Beat */
function puls(t) {
  if (t < T.impact - 0.01) return 0;
  const ph = ((t - T.impact) % 0.5 + 0.5) % 0.5;
  return Math.exp(-ph * 9);
}

function hintergrund(t) {
  ctx.fillStyle = FARBE.nacht;
  ctx.fillRect(0, 0, W, H);
  const p = puls(t);
  // großer, ruhiger Lichtfleck in Tinten-Blau
  let g = ctx.createRadialGradient(540, 860, 40, 540, 860, 1250);
  g.addColorStop(0, `rgba(36, 52, 112, ${0.5 + 0.08 * p})`);
  g.addColorStop(0.45, 'rgba(19, 27, 58, 0.32)');
  g.addColorStop(1, 'rgba(7, 9, 15, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Zack-Blau von unten links (dort steht Zack)
  g = ctx.createRadialGradient(170, 1500, 10, 170, 1500, 700);
  g.addColorStop(0, `rgba(43, 74, 203, ${0.22 + 0.1 * p})`);
  g.addColorStop(1, 'rgba(43, 74, 203, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Punkteraster wie gepunktetes Papier, wandert langsam nach oben
  const step = 54;
  const off = (t * 14) % step;
  ctx.fillStyle = 'rgba(160, 178, 230, 0.075)';
  for (let y = -step; y < H + step; y += step) {
    for (let x = step / 2; x < W; x += step) {
      ctx.beginPath();
      ctx.arc(x, y - off + step, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Vignette
  g = ctx.createRadialGradient(540, 900, 600, 540, 900, 1400);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function koernung() {
  ctx.save();
  ctx.globalAlpha = 0.035;
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = rauschen;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function schatten(blur = 60, y = 26, a = 0.55) {
  ctx.shadowColor = `rgba(0,0,0,${a})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = y;
}
function keinSchatten() {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/** Papierkarte mit Linien aus paper.js. k = px je mm, Ursprung oben links der Karte */
function papier(x, y, w, h, o = {}) {
  ctx.save();
  if (o.schatten !== false) schatten(o.blur ?? 60, o.sy ?? 26, o.sa ?? 0.5);
  roundRect(ctx, x, y, w, h, o.radius ?? 22);
  ctx.fillStyle = o.bg || '#ffffff';
  ctx.fill();
  keinSchatten();
  if (o.ops) {
    ctx.save();
    roundRect(ctx, x, y, w, h, o.radius ?? 22);
    ctx.clip();
    for (const op of o.ops) {
      if (op.t === 'line') {
        ctx.strokeStyle = op.color;
        ctx.lineWidth = Math.max(1, op.width * o.k * 0.9);
        ctx.beginPath();
        ctx.moveTo((o.ox ?? x) + op.x1 * o.k, (o.oy ?? y) + op.y1 * o.k);
        ctx.lineTo((o.ox ?? x) + op.x2 * o.k, (o.oy ?? y) + op.y2 * o.k);
        ctx.stroke();
      } else if (op.t === 'dot') {
        ctx.fillStyle = op.color;
        ctx.beginPath();
        ctx.arc((o.ox ?? x) + op.x * o.k, (o.oy ?? y) + op.y * o.k, Math.max(1.2, op.r * o.k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Großes Soundwort („ZACK!“) mit Kontur, hartem Schatten und Strahlen */
function soundwort(text, x, y, t, t0, o = {}) {
  const lt = t - t0;
  if (lt < 0 || lt > (o.dauer ?? 1.4)) return;
  const g = o.groesse ?? 190;
  const kin = easeOutBack(clamp(lt / 0.22), 3);
  const kout = 1 - easeInCubic(prog(lt, (o.dauer ?? 1.4) - 0.18, o.dauer ?? 1.4));
  const s = (0.3 + 0.7 * kin) * (1 + 0.04 * Math.sin(lt * 18) * Math.exp(-lt * 4)) * (o.skala ?? 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(o.rot ?? -0.12);
  ctx.scale(s, s);
  ctx.globalAlpha = kout;
  // Strahlen
  if (o.strahlen !== false) {
    const r = rng(o.seed ?? 5);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.2;
      const r0 = g * (0.95 + 0.25 * easeOutCubic(clamp(lt / 0.35)));
      const r1 = r0 + g * (0.25 + r() * 0.35) * (1 - clamp((lt - 0.25) / 0.5));
      if (r1 <= r0 + 2) continue;
      ctx.strokeStyle = i % 2 ? FARBE.gelb : '#ffffff';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0 * 1.35, Math.sin(a) * r0 * 0.75);
      ctx.lineTo(Math.cos(a) * r1 * 1.35, Math.sin(a) * r1 * 0.75);
      ctx.stroke();
    }
  }
  ctx.font = `italic 900 ${g}px ${DISPLAY}`;
  ctx.letterSpacing = `${-g * 0.03}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0a0d15';
  ctx.lineWidth = g * 0.2;
  ctx.strokeText(text, g * 0.05, g * 0.07);
  ctx.fillStyle = '#0a0d15';
  ctx.fillText(text, g * 0.05, g * 0.07);
  ctx.lineWidth = g * 0.14;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = o.farbe || FARBE.gelb;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Konfetti in Zack-Farben, rein aus der Zeit berechnet */
function konfetti(t, t0, x0, y0, o = {}) {
  const lt = t - t0;
  if (lt < 0 || lt > 3.2) return;
  const r = rng(o.seed ?? 11);
  const n = o.n ?? 110;
  const farben = [FARBE.gelb, FARBE.blau, FARBE.blauHell, FARBE.rosa, FARBE.creme];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * (o.streu ?? 2.4);
    const v = 900 + r() * 1300;
    const drag = 1.6 + r() * 1.2;
    const vx = Math.cos(a) * v, vy = Math.sin(a) * v;
    const e = (1 - Math.exp(-drag * lt)) / drag;
    const x = x0 + vx * e + Math.sin(lt * (3 + r() * 4) + i) * 30 * lt;
    const y = y0 + vy * e + 520 * lt * lt * 0.9;
    const rot = r() * 6 + lt * (r() - 0.5) * 20;
    const c = farben[i % farben.length];
    const w = 12 + r() * 10, h = 20 + r() * 14;
    const flip = Math.abs(Math.cos(lt * (5 + r() * 6) + i));
    ctx.save();
    ctx.globalAlpha = 1 - clamp((lt - 2.4) / 0.8);
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, 0.25 + 0.75 * flip);
    ctx.fillStyle = c;
    if (i % 5 === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.55, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

/** Abzeichen ✓ / ✗ */
function abzeichen(x, y, t, t0, gut) {
  const lt = t - t0;
  if (lt < 0) return;
  const s = easeOutBack(clamp(lt / 0.25), 3);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  schatten(18, 8, 0.45);
  ctx.fillStyle = gut ? FARBE.gruen : FARBE.rot;
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  keinSchatten();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (gut) {
    ctx.moveTo(-19, 1);
    ctx.lineTo(-5, 15);
    ctx.lineTo(21, -13);
  } else {
    ctx.moveTo(-15, -15);
    ctx.lineTo(15, 15);
    ctx.moveTo(15, -15);
    ctx.lineTo(-15, 15);
  }
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ Effekte (Blitz, Wackeln)
const STOESSE = []; // { t, stark }
function wackeln(t) {
  let dx = 0, dy = 0, rot = 0;
  for (const s of STOESSE) {
    const lt = t - s.t;
    if (lt < 0 || lt > 0.5) continue;
    const a = s.stark * Math.exp(-lt * 11);
    dx += a * Math.sin(lt * 83 + s.t);
    dy += a * Math.cos(lt * 71 + s.t * 2);
    rot += a * 0.0009 * Math.sin(lt * 57);
  }
  return { dx, dy, rot };
}
function blitz(t) {
  let a = 0;
  for (const s of STOESSE) {
    const lt = t - s.t;
    if (lt >= 0 && lt < 0.3 && s.blitz) a = Math.max(a, s.blitz * Math.exp(-lt * 26));
  }
  if (a > 0.003) {
    ctx.fillStyle = `rgba(255, 250, 235, ${a})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ------------------------------------------------------------------ Browserfenster (für die App-Aufnahmen)
const FENSTER = { x: 70, y: 470, w: 940, leiste: 76, h: 866 };
function fensterRahmen(alpha = 1) {
  const { x, y, w, leiste, h } = FENSTER;
  ctx.save();
  ctx.globalAlpha *= alpha;
  schatten(80, 34, 0.6);
  roundRect(ctx, x, y, w, leiste + h, 30);
  ctx.fillStyle = '#161b27';
  ctx.fill();
  keinSchatten();
  // Leiste
  ctx.save();
  roundRect(ctx, x, y, w, leiste + h, 30);
  ctx.clip();
  ctx.fillStyle = '#1c2231';
  ctx.fillRect(x, y, w, leiste);
  ctx.restore();
  const dots = ['#ef6a5e', '#f4bf4f', '#61c454'];
  dots.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.9 * alpha;
    ctx.beginPath();
    ctx.arc(x + 34 + i * 30, y + leiste / 2, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = alpha;
  // Adresse
  const pw = 520, ph = 46;
  const px = x + w / 2 - pw / 2 + 40, py = y + (leiste - ph) / 2;
  roundRect(ctx, px, py, pw, ph, ph / 2);
  ctx.fillStyle = '#0f131c';
  ctx.fill();
  schloss(px + 30, py + ph / 2, 0.85, '#9aa3b8');
  ctx.font = `600 25px Inter, sans-serif`;
  ctx.fillStyle = '#e8ebf2';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.letterSpacing = '0px';
  ctx.fillText('deinehandschrift.com', px + 54, py + ph / 2 + 1);
  ctx.restore();
}
function schloss(x, y, s, c) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = c;
  ctx.fillStyle = c;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, -5, 7, Math.PI, 0);
  ctx.stroke();
  roundRect(ctx, -10, -4, 20, 16, 3);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ Init: alles vorberechnen
async function init() {
  await Promise.all([
    document.fonts.load(`900 100px ${DISPLAY}`),
    document.fonts.load(`italic 900 100px ${DISPLAY}`),
    document.fonts.load('700 100px Caveat'),
    document.fonts.load('400 30px Inter'),
    document.fonts.load('600 30px Inter'),
    document.fonts.load('800 30px Inter'),
  ]);
  FONT = await json('/werbevideo/schrift/zack-schrift.json');
  ZP = await json('/werbevideo/zeitplan.json').catch(() => null);
  AUF = await json('/extra/aufnahme/aufnahme.json');
  macheRauschen();

  // --- S1: Lernzettel getippt → handgeschrieben
  {
    const page = { w: 120, h: 112 };
    const paper = 'liniert';
    const geo = paperGeometry(paper, page, 0, 8);
    const md = '# Französische Revolution\n- 1789: Sturm auf die Bastille\n- Ursachen: Hunger, hohe Steuern\n- Folgen: Menschenrechte\n> Merke: Freiheit, Gleichheit, Brüderlichkeit';
    const res = layoutNotes(md, FONT, { page, geo, capHeight: 8.5 * 0.62, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 4 });
    S.s1 = { page, ops: paperOps(paper, 'weiss', page, 0, 8).ops, strokes: res.pages[0].strokes, seiten: res.pages.length, md, geo };
    S.s1.k = 860 / page.w;
  }
  // --- S2: „Hallo“ dreimal in der eigenen Schrift
  S.s2 = [11, 23, 37].map((seed) => {
    const r = setze(FONT, 'Hallo', { cap: 5, seed, mess: 0.6 });
    return { strokes: r.strokes, plan: plane(r.strokes, { lift: 0.25 }), box: rahmen(r.strokes) };
  });
  // --- S5: Mindmap, Zeitstrahl, Tabelle (echte Diagramm-Layouts der App)
  {
    const base = { margin: 8, colorful: true, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 7 };
    const mmPage = { w: 150, h: 140 };
    const mm = layoutMindmap(
      parseMindmap('Französische Revolution\n  - Ursachen\n    - Hunger\n    - Steuern\n  - Verlauf\n    - 1789 Bastille\n  - Folgen\n    - Menschenrechte'),
      FONT, { ...base, page: mmPage, cap: 5 * 1.15 });
    const tlPage = { w: 190, h: 120 };
    const tl = layoutTimeline(
      parseTimeline('# Französische Revolution\n1789: Bastille\n1792: Republik\n1793: Terror\n1799: Napoleon'),
      FONT, { ...base, page: tlPage, cap: 7, direction: 'waagerecht' });
    const tbPage = { w: 150, h: 140 };
    const tb = layoutTable(parseTable('# Die drei Stände\nStand | Wer?\n1. Stand | Klerus\n2. Stand | Adel\n3. Stand | Bürger, Bauern'), FONT, {
      ...base, page: tbPage, cap: 5 * 1.15, header: true,
    });
    const karte = (res, page, papierArt, seed) => {
      const strokes = res.pages[0]?.strokes || [];
      // Ausschnitt: Inhalt + Rand, Karte 880 px breit, Höhe nach Inhalt (begrenzt)
      const b = rahmen(strokes);
      const pad = 9;
      let vx0 = b.x0 - pad, vy0 = b.y0 - pad, vw = b.w + 2 * pad, vh = b.h + 2 * pad;
      const minA = 0.62, maxA = 0.98;
      if (vh / vw < minA) { const nh = vw * minA; vy0 -= (nh - vh) / 2; vh = nh; }
      if (vh / vw > maxA) { const nw = vh / maxA; vx0 -= (nw - vw) / 2; vw = nw; }
      return { page, strokes, plan: plane(strokes, { lift: 0.12, minLen: 0.5 }), ops: paperOps(papierArt, 'weiss', page, 0, 8).ops, missing: [...res.missing], seed, view: { x0: vx0, y0: vy0, w: vw, h: vh } };
    };
    S.s5 = [karte(mm, mmPage, 'kariert', 1), karte(tl, tlPage, 'punkte', 2), karte(tb, tbPage, 'kariert', 3)];
  }
  // --- S6: Seite für GoodNotes (gleicher Text wie in der App-Aufnahme)
  {
    const page = { w: 120, h: 150 };
    const geo = paperGeometry('liniert', page, 0, 8);
    const md = '# Die Fotosynthese\nPflanzen nutzen Sonnenlicht, um aus Wasser und Kohlendioxid Traubenzucker herzustellen.\nDabei entsteht Sauerstoff.';
    const res = layoutNotes(md, FONT, { page, geo, capHeight: 8.5 * 0.62, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 9 });
    const strokes = res.pages[0].strokes;
    // das Wort „Sauerstoff“ finden: Striche der letzten Zeile ab dem 3. Wort (rechts von „entsteht“)
    const lastY = Math.max(...strokes.map((s) => s[1]));
    const imZeile = strokes.filter((s) => Math.abs(rahmen([s]).y0 + rahmen([s]).h / 2 - lastY) < 8.5 * 0.6 + 3);
    // Wortgrenzen: Lücken zwischen den Strichen (nach x sortiert); das letzte Wort beginnt nach der letzten großen Lücke
    const sorted = imZeile.map((st) => ({ st, b: rahmen([st]) })).sort((a, b) => a.b.x0 - b.b.x0);
    // die zwei größten Lücken sind die Wortabstände („Dabei | entsteht | Sauerstoff.“) – das letzte Wort beginnt nach der rechten
    let rechts = -Infinity;
    const gaps = [];
    sorted.forEach((e, i) => {
      if (i) gaps.push({ i, g: e.b.x0 - rechts });
      rechts = Math.max(rechts, e.b.x1);
    });
    const top2 = gaps.sort((a, b) => b.g - a.g).slice(0, 2);
    const start = Math.max(...top2.map((g) => g.i));
    const zeile = sorted.slice(start).map((e) => e.st);
    S.s6 = { page, ops: paperOps('liniert', 'weiss', page, 0, 8).ops, strokes, zeile };
  }
  // --- S7: Domain in Handschrift
  {
    const r = setze(FONT, 'deinehandschrift.com', { cap: 5, seed: 21, mess: 0.3 });
    S.s7 = { strokes: r.strokes, plan: plane(r.strokes, { lift: 0.3 }), box: rahmen(r.strokes) };
  }

  // --- Untertitel aus dem Zeitplan des Sprechers
  const cues = (ZP?.cues || []).map((c) => ({ t0: c.t0, t1: c.t1, worte: c.worte.map((w) => ({ w: w.w.toUpperCase(), t: w.t })) }));
  untertitel = macheUntertitel(ctx, cues, { x: 540, y: 352, maxBreite: 900, groesse: 104 });

  // --- Stöße und Geräusche
  STOESSE.push({ t: T.impact, stark: 22, blitz: 0.38 }, { t: T.zack, stark: 26, blitz: 0.34 });
  sfx(0.0, 'tippen', { dauer: 0.5 });
  sfx(T.dash[0] - 0.05, 'whoosh', { dauer: 0.5 });
  sfx(T.impact, 'impact');
  sfx(T.impact + 0.25, 'pop');
  sfx(T.s1[1] - 0.12, 'swoosh');
  T.stempel.forEach((t) => sfx(t, 'stempel'));
  sfx(T.streich, 'kritzel', { dauer: 0.22, stark: 1 });
  sfx(T.haken, 'ding');
  sfx(T.s3[0] - 0.05, 'swoosh');
  sfx(T.s4[0] + 0.05, 'whoosh', { dauer: 0.35 });
  sfx(T.paste - 0.1, 'klick');
  sfx(T.s5[0] - 0.05, 'swoosh');
  T.karten.forEach((t, i) => i && sfx(t - 0.05, 'swoosh'));
  sfx(T.s6[0] - 0.05, 'swoosh');
  sfx(T.tipp, 'klick');
  sfx(T.flug[0], 'whoosh', { dauer: 0.45 });
  sfx(T.radier[0], 'radier', { dauer: T.radier[1] - T.radier[0] });
  sfx(T.s7[0] - 0.05, 'swoosh');
  sfx(T.tippen[1] + 0.05, 'klick');
  sfx(T.zack, 'impact');
  sfx(T.zack + 0.02, 'konfetti');
  await vorladenZack();
  return { W, H, FPS, DAUER, T, SFX, missing: S.s5.map((k) => k.missing) };
}

const POSEN = [
  { pose: 'dash', trail: true }, { pose: 'cool' }, { pose: 'zeigen' }, { pose: 'zeigen', ptr: -28 }, { pose: 'zeigen', ptr: -40 },
  { pose: 'hero' }, { pose: 'staunen' }, { pose: 'jubeln' }, { pose: 'denken' }, { pose: 'dash', trail: false }, { pose: 'winken' },
];
async function vorladenZack() {
  const all = [];
  for (const p of POSEN) {
    all.push(zackSticker(p));
    const f = RIG.faces[RIG.poses[p.pose].face];
    if (f.blink) all.push(zackSticker({ ...p, blink: true }));
  }
  await Promise.all(all);
}

// ------------------------------------------------------------------ Zack auf der Bühne
const HEIM = { x: 196, y: 1452, size: 330 };
const blinzelt = (t) => {
  const ph = (t + 0.7) % 3.3;
  return ph < 0.11;
};

/** Wie Zack zur Zeit t aussieht und wo er steht */
function zackZustand(t) {
  const beat = puls(t);
  const tanz = { sx: 1 + 0.045 * beat, sy: 1 - 0.045 * beat };
  const heim = (pose, t0, o = {}) => {
    const lt = t - t0;
    const pop = o.pop ? easeOutBack(clamp(lt / 0.32), 2.6) : 1;
    const squash = o.pop ? 0 : Math.exp(-lt * 14) * 0.12 * (lt >= 0 ? 1 : 0);
    return {
      ...HEIM, ...o.at, pose, ptr: o.ptr, trail: false,
      sx: tanz.sx * (1 + squash) * pop, sy: tanz.sy * (1 - squash) * pop,
      rot: Math.sin(t * Math.PI) * 0.025,
    };
  };
  // S1: Rennen über die Karte, dann Auftritt unten links
  if (t < T.dash[0]) return null;
  if (t < T.dash[1]) {
    const k = easeInOutCubic(prog(t, T.dash[0], T.dash[1]));
    return { x: lerp(-260, 1320, k), y: lerp(640, 1180, k), size: 300, pose: 'dash', trail: true, rot: 0.05, sx: 1, sy: 1, dash: true };
  }
  if (t < T.impact + 0.22) return null;
  if (t < T.s2[0]) return heim('cool', T.impact + 0.22, { pop: true });
  if (t < T.s3[0]) {
    if (t < T.hallo[0] - 0.05) return heim('zeigen', T.s2[0], { ptr: -28 });
    return heim('hero', T.hallo[0] - 0.05);
  }
  if (t < T.s4[0]) return heim('zeigen', T.s3[0], { ptr: -40 });
  // S4: springt in die App (dort schreibt Zack selbst), kommt zum „fertig“ zurück
  if (t < T.s4[0] + 0.42) {
    const k = easeInCubic(prog(t, T.s4[0] + 0.05, T.s4[0] + 0.42));
    if (t < T.s4[0] + 0.05) return heim('zeigen', T.s3[0], { ptr: -40 });
    return { x: lerp(HEIM.x, 640, k), y: lerp(HEIM.y, 860, k), size: HEIM.size * (1 - 0.75 * k), pose: 'dash', trail: true, rot: -0.35 * k, sx: 1, sy: 1, alpha: 1 - clamp((k - 0.7) / 0.3) };
  }
  if (t < 11.05) return null;
  if (t < T.s5[0]) return heim('jubeln', 11.05, { pop: true });
  if (t < T.s6[0]) return heim('staunen', T.s5[0]);
  if (t < T.s7[0]) {
    if (t < T.radier[0] - 0.1) return heim('denken', T.s6[0]);
    return heim('hero', T.radier[0] - 0.1);
  }
  // S7: Zack schreibt die Adresse (seine Spitze ist der Stift)
  if (t < T.domain[0] - 0.35) return heim('zeigen', T.s7[0], { ptr: -40 });
  if (t < T.domain[1] + 0.05) {
    const tip = domainSpitze(t);
    const k = easeOutCubic(prog(t, T.domain[0] - 0.35, T.domain[0]));
    return {
      x: lerp(HEIM.x, tip.x, k), y: lerp(HEIM.y, tip.y, k), size: lerp(HEIM.size, 230, k), pose: 'dash', trail: false,
      rot: 0, sx: 1, sy: 1,
    };
  }
  if (t < T.domain[1] + 0.4) {
    const tip = domainSpitze(T.domain[1]);
    const k = easeInOutCubic(prog(t, T.domain[1] + 0.05, T.domain[1] + 0.4));
    return { x: lerp(tip.x, HEIM.x, k), y: lerp(tip.y, HEIM.y, k), size: lerp(230, HEIM.size, k), pose: 'dash', trail: true, rot: 0, sx: 1, sy: 1 };
  }
  if (t < T.s8[0]) return heim('zeigen', T.domain[1] + 0.4, { ptr: -28 });
  return heim('jubeln', T.s8[0], { at: { size: 360 } });
}

async function zeichneZackJetzt(t) {
  const z = zackZustand(t);
  if (!z) return;
  const o = { pose: z.pose };
  if (z.pose === 'dash') o.trail = !!z.trail;
  if (z.ptr != null) o.ptr = z.ptr;
  const f = RIG.faces[RIG.poses[z.pose].face];
  if (f.blink && blinzelt(t) && !z.dash) o.blink = true;
  const sp = await zackSticker(o);
  if (z.dash) {
    // Tempo-Striche hinter Zack
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = FARBE.blau;
    const dir = Math.atan2(1180 - 640, 1320 + 260);
    for (let i = 0; i < 4; i++) {
      const len = 120 + i * 40;
      const off = [-70, -25, 20, 60][i];
      const bx = z.x - Math.cos(dir) * 150 - Math.sin(dir) * off, by = z.y - 120 - Math.sin(dir) * 150 + Math.cos(dir) * off;
      ctx.lineWidth = 7 - i;
      ctx.globalAlpha = 0.9 - i * 0.15;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(dir) * len, by - Math.sin(dir) * len);
      ctx.stroke();
    }
    ctx.restore();
  }
  zeichneZackSticker(sp, { x: z.x, y: z.y, size: z.size, rot: z.rot || 0, sx: z.sx ?? 1, sy: z.sy ?? 1, alpha: z.alpha ?? 1, pose: z.pose });
}

// ------------------------------------------------------------------ Szenen
// S1: Getippter Lernzettel → Zack rennt drüber → handgeschrieben
const KARTE1 = { cx: 540, cy: 900, w: 860 };
function s1(t) {
  if (t > T.s1[1] + 0.35) return;
  const d = S.s1;
  const k = d.k;
  const w = KARTE1.w, h = d.page.h * k;
  const x = KARTE1.cx - w / 2, y = KARTE1.cy - h / 2;
  // Ein: leichtes Einschweben; Aus: nach oben weg
  const kin = easeOutCubic(clamp((t + 0.25) / 0.45));
  const kout = easeInCubic(prog(t, T.s1[1] - 0.2, T.s1[1] + 0.25));
  const punch = t > T.impact ? 1 + 0.06 * Math.exp(-(t - T.impact) * 9) * Math.sin(Math.min(Math.PI, (t - T.impact) * 18)) : 1;
  ctx.save();
  ctx.translate(KARTE1.cx, KARTE1.cy + (1 - kin) * 60 - kout * 1500);
  ctx.rotate(-0.025 + kout * 0.25);
  const sc = (0.94 + 0.06 * kin) * punch;
  ctx.scale(sc, sc);
  ctx.translate(-KARTE1.cx, -KARTE1.cy);

  // Wisch-Kante folgt Zacks Spitze
  let kante = null;
  if (t >= T.dash[0] && t < T.dash[1] + 0.02) {
    const kk = easeInOutCubic(prog(t, T.dash[0], T.dash[1]));
    const zx = lerp(-260, 1320, kk), zy = lerp(640, 1180, kk);
    kante = (yy) => zx + (yy - zy) * -0.38 + 14 * Math.abs(((yy / 46) % 2) - 1) * 2 - 14;
  }
  const getippt = () => {
    papier(x, y, w, h, { bg: '#ffffff', radius: 20 });
    getipptText(t, x, y, k);
  };
  const handschrift = () => {
    papier(x, y, w, h, { bg: '#ffffff', radius: 20, ops: d.ops, k });
    ctx.save();
    roundRect(ctx, x, y, w, h, 20);
    ctx.clip();
    zeichneAlle(ctx, d.strokes, { k, x, y, breite: 0.55 * k, farbe: FARBE.stift });
    ctx.restore();
  };
  if (t < T.dash[0]) getippt();
  else if (kante) {
    // links der Kante: Handschrift, rechts: getippt
    const pfad = (links) => {
      ctx.beginPath();
      const y0 = y - 200, y1 = y + h + 200;
      ctx.moveTo(links ? -2000 : 4000, y0);
      for (let yy = y0; yy <= y1; yy += 23) ctx.lineTo(kante(yy), yy);
      ctx.lineTo(links ? -2000 : 4000, y1);
      ctx.closePath();
    };
    ctx.save();
    pfad(false);
    ctx.clip();
    getippt();
    ctx.restore();
    ctx.save();
    pfad(true);
    ctx.clip();
    handschrift();
    ctx.restore();
  } else handschrift();
  ctx.restore();
  // Soundwort
  soundwort('ZACK!', 700, 1235, t, T.impact, { dauer: 1.35, groesse: 175, rot: -0.12 });
}

let GETIPPT = null;
function getipptText(t, x, y, k) {
  // getippte Fassung des Lernzettels: Inter, schlicht wie aus einem Textprogramm
  if (!GETIPPT) {
    const zeilen = [];
    const add = (text, font, size, gap, color = '#1d2433') => zeilen.push({ text, font, size, gap, color });
    add('Französische Revolution', 800, 46, 0);
    add('•  1789: Sturm auf die Bastille', 400, 33, 30);
    add('•  Ursachen: Hunger, hohe Steuern', 400, 33, 12);
    add('•  Folgen: Menschenrechte', 400, 33, 12);
    add('Merke: Freiheit, Gleichheit,', 600, 33, 30);
    add('Brüderlichkeit', 600, 33, 10);
    GETIPPT = { zeilen, chars: zeilen.reduce((n, z) => n + z.text.length, 0) };
  }
  const shown = Math.floor(GETIPPT.chars * clamp((t + 0.55) / 1.0));
  let n = 0;
  let yy = y + 96;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '0px';
  for (const z of GETIPPT.zeilen) {
    yy += z.gap;
    ctx.font = `${z.font} ${z.size}px Inter, sans-serif`;
    ctx.fillStyle = z.color;
    const vis = z.text.slice(0, Math.max(0, shown - n));
    if (z.text.startsWith('Merke')) {
      // Merke-Kasten wie im Textprogramm
      if (vis.length) {
        ctx.fillStyle = '#eef2fb';
        ctx.fillRect(x + 56, yy - 38, w1(), 48);
        ctx.fillStyle = z.color;
      }
    }
    if (z.text.startsWith('Brüder') && vis.length) {
      ctx.fillStyle = '#eef2fb';
      ctx.fillRect(x + 56, yy - 38, w1(), 52);
      ctx.fillStyle = z.color;
    }
    ctx.fillText(vis, x + 70, yy);
    // Schreibmarke
    if (vis.length < z.text.length && vis.length >= 0 && shown - n >= 0 && shown - n < z.text.length) {
      const cw = ctx.measureText(vis).width;
      if (Math.floor(t * 4) % 2 === 0 || shown < GETIPPT.chars) {
        ctx.fillStyle = FARBE.blau;
        ctx.fillRect(x + 72 + cw, yy - z.size * 0.8, 4, z.size * 0.95);
      }
    }
    n += z.text.length;
    yy += z.size * 1.25;
  }
  if (shown >= GETIPPT.chars && Math.floor(t * 2.2) % 2 === 0) {
    const z = GETIPPT.zeilen[GETIPPT.zeilen.length - 1];
    ctx.font = `${z.font} ${z.size}px Inter, sans-serif`;
    const cw = ctx.measureText(z.text).width;
    ctx.fillStyle = FARBE.blau;
    ctx.fillRect(x + 72 + cw, yy - z.size * 1.25 - z.size * 0.8, 4, z.size * 0.95);
  }
  ctx.restore();
  function w1() {
    return 748;
  }
}

// S2: Schriftart (immer gleich) gegen deine Schrift (jedes Mal anders)
function s2(t) {
  if (t < T.s2[0] - 0.3 || t > T.s3[0] + 0.3) return;
  const kin = easeOutCubic(prog(t, T.s2[0] - 0.1, T.s2[0] + 0.3));
  const kout = easeInCubic(prog(t, T.s3[0] - 0.15, T.s3[0] + 0.2));
  // Streifen A: Schriftart
  const ax = 90 - (1 - kin) * 1100 - kout * 1200, ay = 545, aw = 900, ah = 250;
  ctx.save();
  const dim = t > T.streich ? 1 - 0.45 * easeOutCubic(prog(t, T.streich, T.streich + 0.3)) : 1;
  schatten(50, 20, 0.5);
  roundRect(ctx, ax, ay, aw, ah, 26);
  ctx.fillStyle = '#141a29';
  ctx.fill();
  keinSchatten();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = dim;
  ctx.font = '700 128px Caveat';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e9edf6';
  ctx.letterSpacing = '0px';
  T.stempel.forEach((ts, i) => {
    const lt = t - ts;
    if (lt < 0) return;
    const s = 1 + 0.35 * Math.exp(-lt * 22);
    ctx.save();
    ctx.translate(ax + 160 + i * 290, ay + 168);
    ctx.scale(s, s);
    ctx.fillText('Hallo', 0, 0);
    ctx.restore();
  });
  ctx.globalAlpha = 1;
  // Durchstreichen (rote, handgezogene Linie)
  if (t > T.streich) {
    const k = easeOutCubic(prog(t, T.streich, T.streich + 0.2));
    ctx.strokeStyle = FARBE.rot;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const x0 = ax + 40, x1 = ax + aw - 40;
    for (let i = 0; i <= 40 * k; i++) {
      const xx = lerp(x0, x1, i / 40);
      const yy = ay + 132 + Math.sin(i * 0.9) * 3 - (i / 40) * 14;
      i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
  abzeichen(ax + 40, ay + 10, t, T.streich + 0.05, false);

  // Streifen B: deine Schrift (live geschrieben, jedes „Hallo“ anders)
  const bx = 90 + (1 - kin) * 1100 + kout * 1200, by = 850, bw = 900, bh = 290;
  papier(bx, by, bw, bh, { bg: '#ffffff', radius: 26 });
  const k = 19.5; // px je mm
  const n = S.s2.length;
  const [h0, h1] = T.hallo;
  S.s2.forEach((d, i) => {
    const a = h0 + ((h1 - h0) / n) * i;
    const b = a + (h1 - h0) / n - 0.02;
    const p = clamp((t - a) / (b - a));
    if (p <= 0) return;
    const cx = bx + 160 + i * 290;
    const ox = cx - (d.box.x0 + d.box.w / 2) * k;
    const oy = by + 192;
    zeichne(ctx, d.plan, p, { k, x: ox, y: oy, breite: 0.5 * k, farbe: FARBE.stift });
  });
  abzeichen(bx + 40, by + 10, t, T.haken, true);
}

// S3 + S4: echte App im Browserfenster
const S3_SKALA = 940 / 1600; // Aufnahme „schrift“: 800 CSS-px · 2
const S4_SKALA = 940 / 1640;
async function s34(t) {
  if (t < T.s3[0] - 0.3 || t > T.s4[1] + 0.35) return null;
  const kin = easeOutCubic(prog(t, T.s3[0] - 0.12, T.s3[0] + 0.3));
  const kout = easeInCubic(prog(t, T.s4[1] - 0.2, T.s4[1] + 0.25));
  const { x, y, w, leiste, h } = FENSTER;
  let aktivitaet = 0;
  ctx.save();
  ctx.translate(540, y + (leiste + h) / 2);
  const sc = 0.9 + 0.1 * kin;
  ctx.scale(sc, sc);
  ctx.rotate(-kout * 0.2);
  ctx.translate(-540 - kout * 1400, -(y + (leiste + h) / 2) + (1 - kin) * 700);
  fensterRahmen(1);
  // Inhalt
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + leiste, w, h);
  ctx.clip();
  const cy = y + leiste;
  // S3-Aufnahme
  const meta3 = AUF.clips.schrift;
  const f3 = (t - (T.s3[0] + 0.12)) * 60;
  const wechsel = clamp((t - (T.s4[0] - 0.08)) / 0.2); // 0 = S3, 1 = S4
  if (wechsel < 1) {
    const img = await appBild('schrift', f3);
    ctx.drawImage(img, 0, 0, img.width, h / S3_SKALA, x, cy, w, h);
    // Stift (generischer Eingabestift), folgt der Aufnahme
    const tr = meta3.track[Math.max(0, Math.min(meta3.track.length - 1, Math.round(f3)))];
    const sichtbar = f3 >= 0 && f3 < meta3.frames + 30;
    if (tr && sichtbar) {
      const px = x + (tr.x - meta3.clip.x) * 2 * S3_SKALA;
      const py = cy + (tr.y - meta3.clip.y) * 2 * S3_SKALA;
      if (tr.tap) tippKreis(px, py, 0);
      eingabestift(px, py, tr.down ? 0 : 14);
      if (tr.down) aktivitaet = 1;
    }
  }
  if (wechsel > 0) {
    ctx.save();
    ctx.globalAlpha = wechsel;
    const f4 = 15 + (t - T.paste) * 60;
    const img = await appBild('schreiben', f4);
    // Kamera: ganz → Vorschau (Zack schreibt) → ganz
    const cam = kamera4(t, h / S4_SKALA);
    const z = cam.z, fx = cam.fx, fy = cam.fy; // Fokus in Aufnahme-px
    const sw = 1640 / z, shh = h / S4_SKALA / z;
    const sx = clamp(fx - sw / 2, 0, 1640 - sw), sy = clamp(fy - shh / 2, 0, img.height - shh);
    ctx.drawImage(img, sx, sy, sw, shh, x, cy, w, h);
    // „Einfügen“-Menü über dem Textfeld (wie auf dem iPad)
    const ta = AUF.clips.schreiben.geo.textarea;
    // Tipp-Punkt im Textfeld → Bildschirm (mit Kamera)
    const ax = (ta.x + ta.w * 0.5) * 2, ay = (ta.y + ta.h * 0.42 - AUF.clips.schreiben.clip.y) * 2;
    const tx = x + (ax - sx) * (w / sw), ty = cy + (ay - sy) * (h / shh);
    einfuegenMenue(tx, ty, t);
    ctx.restore();
    // Zack schreibt in der App: ungefähre Schreib-Aktivität für das Kritzel-Geräusch
    const fw = 15 + (t - T.paste) * 60;
    if (fw > 58 && fw < 185) aktivitaet = 0.8;
  }
  ctx.restore();
  ctx.restore();
  return aktivitaet;
}

/** Kamera für die App-Aufnahme „schreiben“: Textfeld → Vorschau → ganz */
function kamera4(t, hoehe) {
  const voll = { fx: 820, fy: hoehe / 2, z: 1 };
  const text = { fx: 360, fy: 330, z: 1.5 };
  const vorschau = { fx: 1125, fy: 360, z: 1.72 };
  const keys = [
    [T.s4[0], voll], [T.paste - 0.3, voll], [T.paste - 0.02, text], [T.paste + 0.45, text], [T.paste + 0.9, vorschau],
    [10.8, vorschau], [11.4, voll],
  ];
  let a = keys[0], b = keys[0];
  for (let i = 0; i < keys.length; i++) {
    if (t >= keys[i][0]) { a = keys[i]; b = keys[i + 1] || keys[i]; }
  }
  const k = b === a ? 0 : easeInOutCubic(prog(t, a[0], b[0]));
  return { fx: lerp(a[1].fx, b[1].fx, k), fy: lerp(a[1].fy, b[1].fy, k), z: lerp(a[1].z, b[1].z, k) };
}

function eingabestift(x, y, schweben) {
  ctx.save();
  ctx.translate(x + schweben * 0.5, y - schweben);
  ctx.rotate(0.5);
  schatten(16, 10, 0.35);
  // Körper
  roundRect(ctx, -15, -330, 30, 300, 14);
  ctx.fillStyle = '#f7f8fb';
  ctx.fill();
  keinSchatten();
  ctx.strokeStyle = 'rgba(20,25,40,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Spitze
  ctx.beginPath();
  ctx.moveTo(-15, -32);
  ctx.lineTo(15, -32);
  ctx.lineTo(3, -2);
  ctx.quadraticCurveTo(0, 2, -3, -2);
  ctx.closePath();
  ctx.fillStyle = '#dfe3ea';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9aa1ae';
  ctx.beginPath();
  ctx.arc(0, -3, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function tippKreis(x, y, lt) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5;
  ctx.globalAlpha = 1 - lt;
  ctx.beginPath();
  ctx.arc(x, y, 26 + lt * 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function einfuegenMenue(x, y, t) {
  const t0 = T.paste - 0.42, t1 = T.paste + 0.12;
  if (t < t0 || t > t1 + 0.15) return;
  const kin = easeOutBack(clamp((t - t0) / 0.18), 2);
  const kout = 1 - clamp((t - t1) / 0.15);
  const gedrueckt = t > T.paste - 0.08;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(kin, kin);
  ctx.globalAlpha = kout;
  schatten(24, 10, 0.4);
  roundRect(ctx, -100, -70, 200, 66, 16);
  ctx.fillStyle = gedrueckt ? '#3a3f4c' : '#262a33';
  ctx.fill();
  keinSchatten();
  ctx.beginPath();
  ctx.moveTo(-14, -5);
  ctx.lineTo(14, -5);
  ctx.lineTo(0, 10);
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 30px Inter, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '0px';
  ctx.fillText('Einfügen', 0, -36);
  ctx.restore();
  if (t > T.paste - 0.08) tippKreis(x, y - 36, clamp((t - T.paste + 0.08) / 0.3));
}

// S5: Mindmap, Zeitstrahl, Tabelle – drei Karten nacheinander
const KARTE5 = { cx: 540, cy: 905, w: 880 };
function s5(t) {
  if (t < T.s5[0] - 0.3 || t > T.s5[1] + 0.4) return 0;
  let aktiv = 0;
  const kout = easeInCubic(prog(t, T.s5[1] - 0.18, T.s5[1] + 0.25));
  S.s5.forEach((d, i) => {
    const t0 = T.karten[i];
    if (t < t0 - 0.2) return;
    const next = T.karten[i + 1] ?? 99;
    const kin = easeOutQuint(clamp((t - (t0 - 0.12)) / 0.38));
    const zurueck = easeOutCubic(clamp((t - (next - 0.12)) / 0.38)); // wenn die nächste kommt
    if (zurueck >= 1 && i < 1 && t > (T.karten[i + 2] ?? 99)) return;
    const k = KARTE5.w / d.view.w;
    const w = KARTE5.w, h = d.view.h * k;
    const ox = -w / 2 - d.view.x0 * k, oy = -h / 2 - d.view.y0 * k;
    const rotEnd = [-0.03, 0.025, -0.015][i];
    ctx.save();
    ctx.translate(KARTE5.cx - zurueck * 40 - kout * 1500, KARTE5.cy - zurueck * 30 + (1 - kin) * 0);
    ctx.translate((1 - kin) * 1200, 0);
    ctx.rotate(rotEnd + (1 - kin) * 0.35 - zurueck * 0.04 - kout * 0.3);
    const sc = 1 - 0.07 * zurueck;
    ctx.scale(sc, sc);
    papier(-w / 2, -h / 2, w, h, { bg: '#ffffff', ops: d.ops, k, radius: 22, ox, oy });
    const p = easeInOutCubic(clamp((t - t0 - 0.05) / 1.0));
    ctx.save();
    roundRect(ctx, -w / 2, -h / 2, w, h, 22);
    ctx.clip();
    const tip = zeichne(ctx, d.plan, p, { k, x: ox, y: oy, breite: 0.42 * k, farbe: FARBE.stift });
    if (zurueck > 0) {
      ctx.fillStyle = `rgba(7,9,15,${0.45 * zurueck})`;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
    if (tip && p > 0 && p < 1) aktiv = 1;
    ctx.restore();
  });
  return aktiv;
}

// S6: GoodNotes – Knopf aus der echten App, Seite fliegt aufs Tablet, ein Wort wird wegradiert
async function s6(t) {
  if (t < T.s6[0] - 0.3 || t > T.s6[1] + 0.4) return 0;
  let aktiv = 0;
  const kout = easeInCubic(prog(t, T.s6[1] - 0.18, T.s6[1] + 0.25));
  // Knopf „GoodNotes radierbar“ (Ausschnitt aus der App-Aufnahme)
  const kb = easeOutBack(clamp((t - (T.s6[0] - 0.05)) / 0.3), 2.2);
  const kbOut = easeInCubic(prog(t, T.flug[0], T.flug[0] + 0.3));
  if (kb > 0 && kbOut < 1) {
    const img = await appBild('schreiben', 340);
    // Knopf liegt in der Aufnahme bei ca. x 1268–1612, y 22–100 (Aufnahme-px)
    const bx = 1262, by = 18, bw = 356, bh = 88;
    const s = 2.7 * kb * (1 - 0.06 * clamp((t - T.tipp) / 0.08) * (1 - clamp((t - T.tipp - 0.12) / 0.1)));
    ctx.save();
    ctx.translate(540, 760 - kbOut * 120);
    ctx.scale(s * (1 - kbOut), s * (1 - kbOut));
    ctx.globalAlpha = 1 - kbOut;
    schatten(40, 16, 0.5);
    roundRect(ctx, -bw / 4 - 6, -bh / 4 - 6, bw / 2 + 12, bh / 2 + 12, 16);
    ctx.fillStyle = '#f4f2ec';
    ctx.fill();
    keinSchatten();
    ctx.drawImage(img, bx, by, bw, bh, -bw / 4, -bh / 4, bw / 2, bh / 2);
    ctx.restore();
    if (t > T.tipp && t < T.tipp + 0.35) tippKreis(540 + 150, 760, clamp((t - T.tipp) / 0.35));
  }
  // Tablet mit Seite
  const d = S.s6;
  const tb = { x: 200, y: 520, w: 680, h: 880 };
  const kf = easeOutQuint(prog(t, T.flug[0], T.flug[1] + 0.15));
  if (kf <= 0) return 0;
  ctx.save();
  // Kamera: zum radierten Wort hin und wieder zurück
  {
    const rb = rahmen(d.zeile);
    const k0 = (tb.w - 60) / d.page.w;
    const fx = tb.x + 30 + (rb.x0 + rb.w * 0.5) * k0, fy = tb.y + 30 + (rb.y0 + rb.h / 2) * k0;
    const zk = easeInOutCubic(prog(t, T.radier[0] - 0.6, T.radier[0] - 0.05)) - easeInOutCubic(prog(t, T.radier[1] + 0.3, T.radier[1] + 0.8));
    const z = 1 + 0.32 * zk;
    // beim Heranzoomen etwas nach unten, damit die Oberkante unter dem zweizeiligen Untertitel bleibt
    ctx.translate(lerp(fx, 560, zk), fy + 75 * zk);
    ctx.scale(z, z);
    ctx.translate(-fx, -fy);
  }
  ctx.translate(540 - kout * 1400, tb.y + tb.h / 2 + (1 - kf) * 900);
  ctx.rotate((1 - kf) * 0.2 - kout * 0.2);
  const sc = 0.6 + 0.4 * kf;
  ctx.scale(sc, sc);
  ctx.translate(-540, -(tb.y + tb.h / 2));
  // Gerät (neutral, ohne Marke)
  schatten(80, 34, 0.6);
  roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 56);
  ctx.fillStyle = '#10131a';
  ctx.fill();
  keinSchatten();
  ctx.strokeStyle = '#2a3040';
  ctx.lineWidth = 4;
  ctx.stroke();
  const sx = tb.x + 30, sy = tb.y + 30, sw = tb.w - 60, shh = tb.h - 60;
  const k = sw / d.page.w;
  ctx.save();
  roundRect(ctx, sx, sy, sw, shh, 30);
  ctx.clip();
  papier(sx, sy, sw, shh, { bg: '#ffffff', ops: d.ops, k, radius: 0, schatten: false });
  // Radierer: Striche verschwinden ganz (wie in GoodNotes: Strich-Radierer)
  const [r0, r1] = T.radier;
  const weg = new Set();
  let rx = null, ry = null;
  if (t >= r0) {
    const rb = rahmen(d.zeile);
    // Bahn des Radierers: über das letzte Wort der letzten Zeile (rechts von „entsteht“)
    const wortX0 = rb.x0 + 3.4, wortX1 = rb.x1 + 2;
    const kk = easeInOutCubic(prog(t, r0, r1));
    const bahnX = lerp(wortX0 - 6, wortX1, kk);
    const bahnY = rb.y0 + rb.h * 0.5 + Math.sin(kk * Math.PI * 7) * rb.h * 0.32;
    rx = sx + bahnX * k;
    ry = sy + bahnY * k;
    // alle Striche, die der Radierer bisher berührt hat
    for (let q = 0; q <= 40; q++) {
      const kq = (kk * q) / 40;
      const bx = lerp(wortX0 - 6, wortX1, kq);
      const byy = rb.y0 + rb.h * 0.5 + Math.sin(kq * Math.PI * 7) * rb.h * 0.32;
      for (const s of d.zeile) {
        if (weg.has(s)) continue;
        for (let i = 0; i < s.length; i += 3) {
          if (Math.hypot(s[i] - bx, s[i + 1] - byy) < 3.4) {
            weg.add(s);
            break;
          }
        }
      }
    }
    if (t < r1) aktiv = 1;
  }
  zeichneAlle(ctx, d.strokes, { k, x: sx, y: sy, breite: 0.5 * k, farbe: FARBE.stift, weg });
  ctx.restore();
  if (rx != null && t < r1 + 0.25) {
    const a = 1 - clamp((t - r1) / 0.25);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeStyle = '#3d4456';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(rx, ry, 3.4 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  return aktiv;
}

// S7: Adresse tippen (Browserleiste) und von Zack in Handschrift schreiben lassen
const LEISTE7 = { x: 100, y: 540, w: 880, h: 110 };
const STREIFEN7 = { x: 70, y: 715, w: 940, h: 310 };
function domainLage() {
  const d = S.s7;
  const k = (STREIFEN7.w - 120) / d.box.w;
  const ox = STREIFEN7.x + 60 - d.box.x0 * k;
  const oy = STREIFEN7.y + STREIFEN7.h / 2 - (d.box.y0 + d.box.h / 2) * k;
  return { k, ox, oy };
}
function domainP(t) {
  return easeInOutCubic(prog(t, T.domain[0], T.domain[1]));
}
function domainSpitze(t) {
  const { k, ox, oy } = domainLage();
  // weich: Mittel aus drei Zeitpunkten
  let sx = 0, sy = 0;
  const tmp = makeCanvasCtx();
  for (const dt of [0, 0.03, 0.06]) {
    const tip = zeichne(tmp, S.s7.plan, domainP(t - dt), { k, x: ox, y: oy, breite: 1 });
    sx += tip.x;
    sy += tip.y;
  }
  return { x: sx / 3, y: sy / 3 };
}
let _tmpCtx;
function makeCanvasCtx() {
  if (!_tmpCtx) _tmpCtx = makeCanvas(2, 2).getContext('2d');
  return _tmpCtx;
}
function s7(t) {
  if (t < T.s7[0] - 0.3 || t > T.s8[1] + 1) return 0;
  let aktiv = 0;
  const kin = easeOutBack(clamp((t - (T.s7[0] - 0.05)) / 0.35), 1.6);
  // Nach dem Schreiben langsam heranschieben (Spannung bis zum ZACK!), beim ZACK! zurückfedern
  let zoom = 1 + 0.07 * prog(t, T.schub[0], T.schub[1]) ** 2;
  if (t >= T.zack) zoom = 1 - 0.045 * (1 - easeOutCubic(clamp((t - T.zack) / 0.4)));
  // Browserleiste
  ctx.save();
  ctx.translate(540, 800);
  ctx.scale(zoom, zoom);
  ctx.translate(-540, -800);
  const L = LEISTE7;
  ctx.save();
  ctx.translate(L.x + L.w / 2, L.y + L.h / 2);
  ctx.scale(kin, kin);
  ctx.translate(-(L.x + L.w / 2), -(L.y + L.h / 2));
  schatten(50, 20, 0.55);
  roundRect(ctx, L.x, L.y, L.w, L.h, L.h / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  keinSchatten();
  const gedrueckt = t > T.tippen[1] + 0.05;
  if (gedrueckt) {
    ctx.strokeStyle = FARBE.blau;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 1 - clamp((t - T.tippen[1] - 0.6) / 0.6) * 0.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  schloss(L.x + 62, L.y + L.h / 2, 1.5, '#5b6478');
  const url = 'deinehandschrift.com';
  const n = Math.floor(url.length * clamp((t - T.tippen[0]) / (T.tippen[1] - T.tippen[0])));
  ctx.font = `700 50px Inter, sans-serif`;
  ctx.letterSpacing = '-0.5px';
  ctx.fillStyle = FARBE.tinte;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(url.slice(0, n), L.x + 112, L.y + L.h / 2 + 2);
  const cw = ctx.measureText(url.slice(0, n)).width;
  if (!gedrueckt && Math.floor(t * 4) % 2 === 0) {
    ctx.fillStyle = FARBE.blau;
    ctx.fillRect(L.x + 116 + cw, L.y + 30, 5, L.h - 60);
  }
  ctx.restore();
  // Papierstreifen mit Handschrift
  const kp = easeOutBack(clamp((t - (T.domain[0] - 0.45)) / 0.35), 1.8);
  if (kp > 0) {
    const P = STREIFEN7;
    ctx.save();
    ctx.translate(P.x + P.w / 2, P.y + P.h / 2);
    ctx.rotate(-0.02);
    ctx.scale(kp, kp);
    ctx.translate(-(P.x + P.w / 2), -(P.y + P.h / 2));
    papier(P.x, P.y, P.w, P.h, { bg: FARBE.creme, radius: 26 });
    const { k, ox, oy } = domainLage();
    // gelbe Unterstreichung, wie mit dem Marker nachgezogen (liegt unter der Schrift)
    const pu = easeOutCubic(prog(t, T.unterstrich[0], T.unterstrich[1]));
    if (pu > 0) {
      const b = S.s7.box;
      ctx.save();
      ctx.strokeStyle = FARBE.gelb;
      ctx.lineWidth = 1.25 * k;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const N = 48;
      for (let i = 0; i <= N * pu; i++) {
        const u = i / N;
        const x = ox + (b.x0 - 0.6 + (b.w + 1.4) * u) * k;
        const y = oy + (b.y1 + 1.15 - 0.5 * u + Math.sin(u * Math.PI * 2.2) * 0.22) * k;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
      if (pu < 1) aktiv = Math.max(aktiv, 0.7);
    }
    const p = domainP(t);
    const tip = zeichne(ctx, S.s7.plan, p, { k, x: ox, y: oy, breite: 0.62 * k, farbe: FARBE.blau });
    if (p > 0 && p < 1 && tip?.schreibt) aktiv = 1;
    ctx.restore();
  }
  ctx.restore();
  // Zusatz unter der Adresse (Ende)
  if (t > T.s8[0] + 0.25) {
    const a = easeOutCubic(clamp((t - T.s8[0] - 0.25) / 0.3));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 42px Inter, sans-serif`;
    ctx.letterSpacing = '0px';
    ctx.fillStyle = '#dfe6fb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('kostenlos · am besten am iPad', 560, STREIFEN7.y + STREIFEN7.h + 72);
    ctx.restore();
  }
  return aktiv;
}

// S8: ZACK! zum Schluss
function s8(t) {
  if (t < T.s8[0] - 0.05) return;
  konfetti(t, T.zack, 540, 520, { n: 130, seed: 3 });
  soundwort('ZACK!', 540, 360, t, T.zack, { dauer: 3.2, groesse: 230, rot: -0.1, seed: 9 });
}

// ------------------------------------------------------------------ Ein Bild
async function renderFrame(t) {
  ctx.save();
  hintergrund(t);
  const sh = wackeln(t);
  ctx.save();
  ctx.translate(540 + sh.dx, 960 + sh.dy);
  ctx.rotate(sh.rot);
  ctx.translate(-540, -960);
  let kritzeln = 0;
  s1(t);
  s2(t);
  if (t > T.hallo[0] && t < T.hallo[1]) kritzeln = Math.max(kritzeln, 0.9);
  if (t > T.streich && t < T.streich + 0.2) kritzeln = Math.max(kritzeln, 1);
  kritzeln = Math.max(kritzeln, (await s34(t)) || 0);
  kritzeln = Math.max(kritzeln, s5(t) || 0);
  const radieren = (await s6(t)) || 0;
  kritzeln = Math.max(kritzeln, s7(t) || 0);
  s8(t);
  ctx.restore();
  await zeichneZackJetzt(t);
  untertitel(t);
  blitz(t);
  koernung();
  if (window.__debug) {
    ctx.font = '600 28px Inter';
    ctx.fillStyle = '#0f0';
    ctx.textAlign = 'left';
    ctx.fillText(t.toFixed(2) + ' s', 20, 40);
  }
  ctx.restore();
  return { kritzeln, radieren };
}

window.stage = { ready: init(), renderFrame, T };
