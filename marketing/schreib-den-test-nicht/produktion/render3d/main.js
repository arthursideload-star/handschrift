// „Schreib den Test nicht – Teil 1“ (Fassung 2): Zeitplan aus den Sprachaufnahmen, Kamera aus Leos Sicht,
// Figuren mit Lippen, Blicken und Gesten, Zack in Leos linker Hand (flach, als Einblendung), Regel-Zettel, Untertitel,
// Schlusskarte. Alles ist eine reine Funktion der Zeit t (Bild für Bild deterministisch).
import * as THREE from 'three';
import { initEngine, render, W, H } from './engine.js';
import { V3, TAU, clamp, lerp, smooth, smoother, ramp, easeOut, easeIn, wob, addLights, at, box, M, canvasTex, panel } from './kit.js';
import { Person, makePistol, HANDS } from './people.js';
import { buildClassroom, classmates, deskPos, SEAT, CLASS, DOOR, DESK_Y, van as makeVan, buildHall, OFF, OUT_Y } from './sets.js';
import * as OV from './overlay.js';

const FPS = 30;
let VO, Q, EVENTS;
let scene, cam, vmCam, outCtx, glCanvas, lights;
const VM_FOV = 88;   // feste Brennweite für Leos linken Arm (hält Zack)
let room, hall, vanG;
const P = {};
let kids = [];
let sheetDesk, sheetLeo, sheetHahn, pistol, sheetTexture;

// ================================================================ Zeitplan
function buildTimeline(vo) {
  let t = 0; const Q = {};
  const line = (id, gap = 0.12) => { t += gap; Q[id] = { start: t, end: t + vo[id].dur }; t = Q[id].end; };
  const cue = (n, gap = 0) => { t += gap; Q[n] = t; };
  const wait = (d) => { t += d; };
  cue('start'); wait(0.25);
  line('S01', 0);                                   // Brandt; Voss schließt ab
  cue('sheet', 0.1); line('S02', 0.4);              // Blick aufs Blatt
  cue('emil1', 0.05); line('S03', 0.22);
  cue('wake', 0.12); line('S04', 0.48);             // Zack wacht auf
  cue('r1', 0.1); wait(0.6);
  cue('emil2'); line('S05', 0.18); line('S06', 0.1);
  cue('front1', 0.02); line('S07', 0.1);
  cue('r2', 0.16); wait(0.5);
  cue('noah'); line('S08', 0.38);
  line('S09', 0.62);
  cue('exit', 0.12); wait(1.45);                    // Voss und Noah gehen hinaus
  cue('emil3'); line('S10', 0.1);
  cue('window', 0.45); wait(0.85);                  // Leo springt ans Fenster
  cue('van'); wait(0.55);
  line('S11', 0.0); wait(0.15);                     // Klopfen
  cue('front2'); line('S12', 0.12);
  cue('sitDown', 0.05); wait(0.5);
  cue('r3'); wait(0.55);
  cue('look'); line('S13', 0.25);
  cue('brandt', 0.12); line('S14', 0.15); line('S15', 0.15); line('S16', 0.15);
  cue('emil4', 0.06); line('S17', 0.1);
  line('S18', 0.2);
  cue('hall', 0.35); line('S19', 0.55);
  cue('vossTurn', 0.08); line('S20', 0.75);          // erst umdrehen und ziehen (Akzent, Klicken), dann „Planänderung.“ frei
  cue('r4', 0.06); wait(0.22); line('S21', 0.12);
  cue('run', 0.05); line('S22', 0.45); wait(0.75);
  cue('door'); line('S23', 0.22);
  cue('doorOpen', 0.22); line('S24', 0.3);
  line('S25', 0.1); line('S26', 0.08);
  cue('read', 0.05); wait(0.3); line('S27', 0.05); line('S28', 0.12);
  cue('monitor', 0.12); line('S29', 0.05); line('S30', 0.25);
  cue('lockClick', 0.22); wait(0.5); line('S31', 0.3);
  cue('r5', 0.1); wait(0.65);
  line('S32', 0.1); line('S33', 0.25);
  cue('grab', 0.1); line('S34', 0.4); line('S35', 0.12); line('S36', 0.2); line('S37', 0.12); line('S38', 0.25);
  cue('tilt', 0.1); wait(1.2);
  cue('end'); line('S39', 0.55);
  cue('ps', 0.25); wait(3.5); cue('fin');   // Hinweis erst nach dem gesprochenen „Zack!“ (sonst überdeckt der Untertitel den Zettel)
  Q.total = t;
  return Q;
}

// ================================================================ Hilfen
/** Bewegungen: v0, dann Liste [Start, Dauer, Zielwert, Easing?]; Werte Zahl oder Array */
const WARNED = new Set();
function moves(t, v0, list, ease = smoother) {
  let v = v0;
  for (let i = 1; i < list.length; i++) if (list[i][0] < list[i - 1][0] + list[i - 1][1] - 1e-6) { const k = list[i][0].toFixed(3); if (!WARNED.has(k)) { WARNED.add(k); console.warn('Bewegungen überlappen bei t=' + k); } }
  for (const [ts, d, v1, e] of list) {
    if (t >= ts + d) { v = v1; continue; }
    if (t > ts) { const u = (e || ease)((t - ts) / d); v = Array.isArray(v) ? v.map((a, j) => lerp(a, v1[j], u)) : lerp(v, v1, u); }
    break;
  }
  return v;
}
const during = (t, a, b) => t >= a && t < b;
const angTo = (dx, dz) => Math.atan2(dx, dz);   // Drehung ry, mit der eine Figur in Richtung (dx, dz) schaut
function wrapA(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

/** Weg mit konstanter Geschwindigkeit (weiches Anfahren/Bremsen). Liefert {x, z, ry, phase, amt, done} */
function walkPath(t, t0, pts, speed, o = {}) {
  const segs = []; let L = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); L += d; }
  const acc = o.acc ?? 0.35;
  const T = L / speed + acc;
  const u = clamp((t - t0) / T);
  const ta = Math.min(0.45, acc / T);   // Anteil Anfahren bzw. Bremsen
  const s = clamp(u <= 0 ? 0 : u >= 1 ? 1 : smoothDist(u, ta)) * L;
  let i = 0, acc2 = 0;
  while (i < segs.length - 1 && acc2 + segs[i] < s) { acc2 += segs[i]; i++; }
  const f = segs[i] ? (s - acc2) / segs[i] : 0;
  const a = pts[i], b = pts[i + 1] || pts[i];
  const x = lerp(a[0], b[0], f), z = lerp(a[1], b[1], f);
  // Blickrichtung: Richtung des Segments, an Ecken weich
  const dirAt = (k) => angTo(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
  let ry = dirAt(i);
  if (i < segs.length - 1 && f > 0.7) ry = lerpAng(ry, dirAt(i + 1), smooth((f - 0.7) / 0.3) * 0.5);
  if (i > 0 && f < 0.3) ry = lerpAng(dirAt(i - 1), ry, 0.5 + smooth(f / 0.3) * 0.5);
  const moving = t > t0 && t < t0 + T;
  const vel = moving ? speedAt(u, ta) : 0;
  const stepLen = lerp(0.72, 1.35, o.run ?? 0);
  return { x, z, ry, phase: Math.PI * s / stepLen, amt: clamp(vel * 1.4), done: t >= t0 + T, T, L };
}
function smoothDist(u, ta) {   // Weg-Anteil bei Zeit-Anteil u mit linearer Beschleunigung über ta
  const vmax = 1 / (1 - ta);
  if (u < ta) return 0.5 * vmax * u * u / ta;
  if (u > 1 - ta) { const r = 1 - u; return 1 - 0.5 * vmax * r * r / ta; }
  return 0.5 * vmax * ta + vmax * (u - ta);
}
function speedAt(u, ta) { if (u < ta) return u / ta; if (u > 1 - ta) return (1 - u) / ta; return 1; }
function lerpAng(a, b, u) { return a + wrapA(b - a) * u; }

/** Mundbewegung aus der Lautstärke-Hüllkurve der Aufnahme */
function talk(t, spk) {
  for (const [id, v] of Object.entries(VO)) {
    if (v.spk !== spk) continue; const q = Q[id];
    if (t >= q.start && t < q.end) { const e = v.env, i = (t - q.start) * FPS, i0 = Math.floor(i), f = i - i0; return clamp(Math.pow(lerp(e[i0] || 0, e[i0 + 1] || 0, f), 0.7) * 1.15); }
  }
  return 0;
}
const speaking = (t, id, pre = 0, post = 0) => t >= Q[id].start - pre && t < Q[id].end + post;
function blink(t, seed) { const p = (t + seed * 1.37) % (3.1 + (seed % 3) * 0.6); return p < 0.14 ? Math.sin(Math.PI * p / 0.14) : 0; }
/** Gesichtsausdruck weich wechseln: moodF(t) liefert den Ausdruck zur Zeit t; Übergang über d Sekunden */
function moodMix(moodF, t, d = 0.3) {
  const m = moodF(t);
  for (let k = 1; k <= 10; k++) { const mp = moodF(t - (d * k) / 10); if (mp !== m) return { mood: mp, mood2: m, moodW: smooth((k - 0.5) / 10) }; }
  return { mood: m };
}

/** Blick einer Figur auf einen Weltpunkt: {yaw, pitch} relativ zur Körperdrehung ry */
function lookAt(p, ry, tx, ty, tz, lim = 1.3) {
  p.head.updateMatrixWorld(true);
  const hp = new THREE.Vector3().setFromMatrixPosition(p.head.matrixWorld);
  const dx = tx - hp.x, dy = ty - (hp.y + 0.12), dz = tz - hp.z;
  const yaw = clamp(wrapA(angTo(dx, dz) - ry), -lim, lim);
  const pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.7);
  return { yaw, pitch };
}
const LK = (a, b, u) => ({ yaw: lerp(a.yaw, b.yaw, u), pitch: lerp(a.pitch, b.pitch, u), roll: lerp(a.roll || 0, b.roll || 0, u) });

/** Punkt im Körperraum (x links, y oben, z vorn) → Welt */
function rel(st, x, y, z) {
  const c = Math.cos(st.ry), s = Math.sin(st.ry);
  return V3(st.x + x * c + z * s, (st.y || 0) + y, st.z - x * s + z * c);
}
/** Handausrichtung: Finger zeigen nach fingerDir, Handfläche nach palmN (Weltvektoren) */
/** Zwei Handhaltungen mischen (0 = a, 1 = b) */
function mixHand(a, b, u) {
  const arr = (v) => (Array.isArray(v) ? v : [v, v, v, v]);
  const ca = arr(a.curl), cb = arr(b.curl);
  return { curl: ca.map((v, i) => lerp(v, cb[i], u)), thumb: lerp(a.thumb ?? 0, b.thumb ?? 0, u), spread: lerp(a.spread ?? 0, b.spread ?? 0, u) };
}
const handOf = (h) => (typeof h === 'object' ? h : HANDS[h || 'relaxed']);
/** Zwei Armvorgaben weich mischen (0 = a, 1 = b). Eine Vorgabe ohne ik ist die hängende Ruhehaltung. */
function blendArm(a = {}, b = {}, u) {
  if (u <= 0) return a; if (u >= 1) return b;
  const hand = mixHand(handOf(a.hand), handOf(b.hand), u);
  if (!a.ik && !b.ik) return { hand };
  if (!a.ik || !b.ik) { const s = a.ik ? a : b, k = a.ik ? 1 - u : u; return { ...s, hand, w: (s.w ?? 1) * k, hw: (s.hw ?? 1) * k }; }
  const o = { ik: a.ik.clone().lerp(b.ik, u), pole: (a.pole || V3(0, -1, 0)).clone().lerp(b.pole || V3(0, -1, 0), u), hand, w: lerp(a.w ?? 1, b.w ?? 1, u) };
  if (a.handQ && b.handQ) { o.handQ = a.handQ.clone().slerp(b.handQ, u); o.hw = lerp(a.hw ?? 1, b.hw ?? 1, u); }
  else if (a.handQ || b.handQ) { const s = a.handQ ? a : b; o.handQ = s.handQ; o.hw = (s.hw ?? 1) * (a.handQ ? 1 - u : u); }
  return o;
}
/** Weicher Blickwechsel: pick(tb) wählt den Zustand zur Zeit tb (die Blickwerte selbst sind für jetzt berechnet);
 *  gemittelt über die letzten d Sekunden (Hann-Fenster) → Kopfdrehung ohne Sprung, leicht verzögert wie eine Reaktion. */
function softLook(pick, t, d = 0.35, n = 14) {
  let yaw = 0, pitch = 0, roll = 0, W = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.sin(Math.PI * (i + 0.5) / n) ** 2, l = pick(t - d * (i + 0.5) / n).lk;
    yaw += l.yaw * w; pitch += l.pitch * w; roll += (l.roll || 0) * w; W += w;
  }
  return { yaw: yaw / W, pitch: pitch / W, roll: roll / W };
}
function handQ(fingerDir, palmN) {
  const Y = fingerDir.clone().normalize().negate();
  let Z = palmN.clone().normalize().negate();
  const X = new THREE.Vector3().crossVectors(Y, Z).normalize();
  Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

// ================================================================ Prüfungsblatt
function drawSheet(ctx, w, h) {
  ctx.fillStyle = '#fcfbf6'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1d2433'; ctx.font = '700 58px Oswald'; ctx.fillText('PRÜFUNG – KLASSE 10B', 50, 92);
  ctx.fillStyle = '#4b5563'; ctx.font = '600 32px Oswald'; ctx.fillText('Name: Leo Berger', 50, 150); ctx.textAlign = 'right'; ctx.fillText('Zeit: 30 Min.', w - 50, 150); ctx.textAlign = 'left';
  ctx.fillStyle = '#1d2433'; ctx.fillRect(50, 172, w - 100, 5);
  const qs = ['Wo arbeitet dein Vater?', 'Wer holt dich heute ab?', 'Wo versteckt ihr den Ersatzschlüssel?', 'Wann ist deine Mutter allein zu Hause?', 'Wie lautet Mamas Handy-PIN?'];
  qs.forEach((q, i) => {
    const y = 262 + i * 150;
    ctx.fillStyle = '#1d2433'; ctx.font = '600 44px Oswald';
    const lines = []; let cur = ''; for (const wd of `${i + 1}. ${q}`.split(' ')) { const tt = cur ? cur + ' ' + wd : wd; if (ctx.measureText(tt).width > w - 110 && cur) { lines.push(cur); cur = wd; } else cur = tt; } lines.push(cur);
    lines.forEach((l, k) => ctx.fillText(l, 50, y + k * 50));
    ctx.fillStyle = '#c3c7cf'; ctx.fillRect(80, y + 50 * lines.length + 8, w - 130, 3);
  });
  ctx.fillStyle = '#9aa1ad'; ctx.font = '600 30px Oswald'; ctx.fillText('Seite 1/1', w - 190, h - 40);
}

// ================================================================ Aufbau
export async function init(glc, outc) {
  glCanvas = glc; outCtx = outc.getContext('2d');
  const fonts = [['Anton', '../render/fonts/anton.woff2', '400'], ['Oswald', '../render/fonts/oswald-600.woff2', '600'], ['Oswald', '../render/fonts/oswald-700.woff2', '700'], ['Caveat', '/css/fonts/caveat-700.woff2', '700']];
  for (const [fam, url, weight] of fonts) { const f = new FontFace(fam, `url(${url})`, { weight }); await f.load(); document.fonts.add(f); }
  VO = await fetch('../render/data/vo.json').then((r) => r.json());
  Q = buildTimeline(VO);
  OV.initOverlay(outCtx);
  initEngine(glc);
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#e4ecf2', 30, 240);
  lights = addLights(scene, { amb: 0.62, hemi: 0.12, sun: 0.4 });
  cam = new THREE.PerspectiveCamera(90, W / H, 0.04, 900);
  cam.rotation.order = 'YXZ';
  room = buildClassroom(); scene.add(room);
  room.traverse((o) => { if (o.isMesh && o.material.side === THREE.BackSide) o.material.fog = false; });
  hall = buildHall(); scene.add(hall);
  vanG = makeVan(); at(vanG, VAN.x, OUT_Y, VAN.z, 0, Math.PI, 0); room.add(vanG);
  for (const k of ['LEO', 'EMIL', 'NOAH', 'BRANDT', 'VOSS', 'HAHN']) { P[k] = new Person(k); scene.add(P[k].root); }
  P.LEO.neck.visible = false;   // eigener Kopf unsichtbar (Kamera sitzt darin)
  // Linker Arm (hält Zack) in eigenem Pass mit fester Brennweite: bei Zooms bleibt er so groß wie Zack
  vmCam = new THREE.PerspectiveCamera(VM_FOV, W / H, 0.02, 20); vmCam.rotation.order = 'YXZ'; vmCam.layers.set(1);
  P.LEO.ua.L.traverse((o) => { o.layers.set(1); if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  for (const l of Object.values(lights)) l.layers.enable(1);
  kids = classmates(); for (const k of kids) room.add(k.p.root);
  // Prüfungsblatt
  sheetTexture = canvasTex(840, 1188, drawSheet);
  // Rückseite: Papier, der Druck scheint gespiegelt und blass durch
  const sheetBack = canvasTex(420, 594, (c, w, h) => { c.fillStyle = '#f6f4ee'; c.fillRect(0, 0, w, h); c.globalAlpha = 0.09; c.translate(w, 0); c.scale(-1, 1); c.drawImage(sheetTexture.image, 0, 0, w, h); });
  const sheetMesh = () => {
    const m = panel(0.21, 0.297, sheetTexture, { line: 0.0025 }); m.castShadow = true;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), M('#ffffff', { map: sheetBack, line: 0 })); back.rotation.y = Math.PI; back.position.z = -0.0012; back.userData.keep = true; m.add(back);
    return m;
  };
  sheetDesk = sheetMesh(); sheetDesk.rotation.x = -Math.PI / 2; const [lx, lz] = deskPos(...SEAT.LEO); sheetDesk.position.set(lx - 0.02, DESK_Y + 0.004, lz + 0.03); sheetDesk.rotation.z = 0.04; room.add(sheetDesk);
  sheetLeo = sheetMesh(); P.LEO.wr.R.add(sheetLeo);
  sheetHahn = sheetMesh(); P.HAHN.wr.R.add(sheetHahn);
  pistol = makePistol(); pistol.scale.setScalar(1.25); P.VOSS.wr.R.add(pistol);
  EVENTS = buildEvents();
  window.__Q = Q;
  window.__dbg = (t) => { frame(t); return { cam: cam.position.toArray().map((v) => +v.toFixed(3)), rot: [cam.rotation.x, cam.rotation.y, cam.rotation.z].map((v) => +v.toFixed(3)), fov: cam.fov, leo: [P.LEO.root.position.x, P.LEO.root.position.z, P.LEO.root.rotation.y].map((v) => +v.toFixed(3)), wr: Object.fromEntries(['HAHN', 'VOSS', 'EMIL', 'LEO'].map((k) => [k, ['L', 'R'].map((s) => P[k].wr[s].getWorldPosition(V3(0, 0, 0)).toArray().map((v) => +v.toFixed(3)))])), head: Object.fromEntries(['HAHN', 'VOSS', 'EMIL'].map((k) => [k, P[k].head.getWorldPosition(V3(0, 0, 0)).toArray().map((v) => +v.toFixed(3))])) }; };
  return { duration: Q.total, events: EVENTS };
}

// ================================================================ Leo (Kamera + Körper)
const LEO_SEAT = (() => { const [x, z] = deskPos(...SEAT.LEO); return { x, z: z + 0.5 }; })();
const EMIL_SEAT = (() => { const [x, z] = deskPos(...SEAT.EMIL); return { x, z: z + 0.5 }; })();
const NOAH_SEAT = (() => { const [x, z] = deskPos(...SEAT.NOAH); return { x, z: z + 0.5 }; })();
const WIN_SPOT = { x: -3.97, z: 0.62 };                  // vor dem linken Flügel von Fenster 2
const WIN_PATH = [[LEO_SEAT.x, LEO_SEAT.z], [-3.65, 1.25], [WIN_SPOT.x, WIN_SPOT.z]];   // erst seitlich weg vom Tisch
const VAN = { x: -12.6, z: 0.95 };                       // Schiebetür bei x −11,57, z 0,65
// Voss und Noah verlassen das Zimmer: zwischen erster Bankreihe und Pult zur Tür
const EXIT_V = [[0.62, -1.5], [0.85, -2.42], [2.9, -2.42], [4.3, -3.15], [5.6, -3.25]];
const EXIT_N = [[0, -1.3], [0.55, -1.28], ...EXIT_V.slice(1)];   // erst hinter dem Tisch zur Seite
const EXIT_SPEED = 2.0;
function exitTimes() {
  const tv = Q.S09.end - 0.2, tn = Q.S09.end - 0.15;
  const cross = (t0, pts) => { for (let t = t0; t < t0 + 15; t += 0.01) if (walkPath(t, t0, pts, EXIT_SPEED).x >= DOOR.x) return t; return t0 + 15; };
  return { tv, tn, crossV: cross(tv, EXIT_V), crossN: cross(tn, EXIT_N) };
}
/** Punkt auf einem Streckenzug bei Anteil u (nach Länge) */
function polyAt(pts, u) {
  const segs = []; let L = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); L += d; }
  let s = clamp(u) * L, i = 0;
  while (i < segs.length - 1 && s > segs[i]) { s -= segs[i]; i++; }
  const f = segs[i] ? s / segs[i] : 0;
  return { x: lerp(pts[i][0], pts[i + 1][0], f), z: lerp(pts[i][1], pts[i + 1][1], f) };
}
const BRANDT_FRONT = { x: -2.45, z: -3.35 };
const BRANDT_DESK = { x: -2.32, z: 1.52 };
const VOSS_DOOR = { x: 4.12, z: -2.85 };

const Y0 = 0;
/** Blickrichtung je Ort: [yaw, pitch, fov] */
function classView(t) {
  const FRONT = [-0.1, -0.05, 90], DOORV = [-0.9, 0.0, 84], SHEET = [0.06, -1.12, 66], EMIL = [-1.48, -0.08, 88], HANDV = [-0.1, -0.42, 86], NOAHV = [-0.84, 0.02, 62];
  const BR1 = [-0.12, 0.07, 56], BR2 = [-0.44, 0.0, 58];   // Brandt nah (vom Platz / vom Fenster)
  return moves(t, FRONT, [
    [Q.S01.start + 1.45, 0.6, DOORV],
    [Q.sheet - 0.05, 0.5, SHEET],
    [Q.emil1 - 0.1, 0.4, EMIL],
    [Q.wake - 0.12, 0.45, HANDV],
    [Q.emil2 - 0.1, 0.4, EMIL],
    [Q.front1 - 0.08, 0.26, BR1],
    [Q.r2 - 0.05, 0.4, HANDV],
    [Q.noah - 0.08, 0.42, NOAHV],
    [Q.S09.start - 0.4, 0.7, [-0.86, 0.12, 70]],
    [Q.exit - 0.2, 0.9, [-0.98, 0.04, 76]],
    [Q.emil3 - 0.1, 0.38, [-1.3, -0.06, 88]],          // Emil rechts, hinten links geht die Tür
    [Q.window - 0.05, 0.55, [0.95, -0.15, 90]],
    [Q.window + 0.5, 0.55, [1.57, -0.62, 88]],          // runter auf den Bus
    [Q.front2 - 0.06, 0.28, BR2],
    [Q.sitDown, 0.45, [-0.3, -0.02, 88]],
    [Q.r3 - 0.05, 0.4, HANDV],
    [Q.look - 0.1, 0.55, [1.19, -0.01, 90]],            // durch Fenster 2 zum Gebäude gegenüber
    [Q.look + 0.45, 1.3, [1.184, 0.0, 34]],
    [Q.brandt - 0.12, 0.32, [-0.56, 0.32, 86]],
    [Q.S15.start + 0.05, 0.4, [-0.12, -0.66, 80]],
    [Q.S15.end - 0.1, 0.35, [-0.56, 0.32, 86]],
    [Q.emil4 - 0.06, 0.35, EMIL],
    [Q.S18.start - 0.02, 0.35, [-0.6, 0.3, 86]],
    [Q.S18.start + 1.55, 0.55, DOORV],
  ]);
}
/** Leos Körper im Klassenzimmer: {x, z, ry, sit, walk} */
function classLeo(t) {
  if (t < Q.window) return { x: LEO_SEAT.x, z: LEO_SEAT.z, sit: 1, walk: null };
  if (t < Q.sitDown) {
    const sit = 1 - smooth(ramp(t, Q.window, Q.window + 0.38));
    const u = smoother(ramp(t, Q.window + 0.22, Q.window + 0.85));
    const p = polyAt(WIN_PATH, u);
    return { x: p.x, z: p.z, sit, walk: { phase: u * Math.PI * 1.5, amt: Math.sin(Math.PI * u) * 0.8, run: 0 } };
  }
  const u = smoother(ramp(t, Q.sitDown, Q.sitDown + 0.5));
  const sit = smooth(ramp(t, Q.sitDown + 0.35, Q.sitDown + 0.8));
  const p = polyAt([...WIN_PATH].reverse(), u);
  return { x: p.x, z: p.z, sit, walk: { phase: u * Math.PI * 1.5, amt: Math.sin(Math.PI * u) * 0.8, run: 0 } };
}

// Flur/Büro: Leo-Weg und Blick
const H_START = { x: -0.25, z: 1.2 };
function hallLeo(t) {
  // Gehen hinter Voss her (−z), anhalten, umdrehen, rennen (+z) bis zur Tür, dann ins Büro
  if (t < Q.run + 0.1) {
    const w = walkPath(t, Q.hall - 0.6, [[H_START.x, H_START.z], [H_START.x, -1.6]], 1.15);
    return { x: w.x, z: w.z, walk: { phase: w.phase, amt: w.amt, run: 0 } };
  }
  if (t < Q.read) {
    const w = walkPath(t, Q.run + 0.12, [[H_START.x, -1.6], [-0.15, 3.0], [-0.55, 8.0]], 6.0, { run: 1, acc: 0.45 });
    return { x: w.x, z: w.z, walk: { phase: w.phase, amt: w.amt, run: 1 } };
  }
  const w = walkPath(t, Q.read + 0.15, [[-0.55, 8.0], [-1.7, 8.1], [-3.3, 8.7]], 1.3);
  return { x: w.x, z: w.z, walk: { phase: w.phase, amt: w.amt, run: 0 } };
}
function hallView(t) {
  const FWD = [0, -0.04, 90], BACK = [-3.06, -0.02, 90];
  const DOORH = [-3 * Math.PI / 2, 0.04, 88];
  // Büro (Leo bei −3,3 | 8,7): Hahn −3,8 | 7,6, Bildschirm −4,65 | 8,42, Voss an der Tür −2,55 | 7,85, Emil −2,6 | 7,3
  const HAHNV = [-5.86, 0.07, 84], MON = [-4.92, -0.45, 46], VOSSV = [-7.0, 0.05, 86], GRAB = [-6.82, -0.02, 90], ZDOWN = [-5.88, -0.85, 82];
  return moves(t, FWD, [
    [Q.S19.start + 0.05, 0.55, BACK],
    [Q.S19.end - 0.45, 0.45, FWD],
    [Q.vossTurn, 0.3, [0.07, 0.03, 88]],
    [Q.run - 0.04, 0.38, [-Math.PI, -0.06, 92], easeOut],
    [Q.door - 0.55, 0.5, DOORH],
    [Q.S26.start - 0.1, 0.3, [-3 * Math.PI / 2, -0.1, 88]],
    [Q.read + 0.1, 1.0, [-5.0, 0.0, 88]],
    [Q.S28.start - 0.5, 0.6, [-5.8, 0.06, 86]],
    [Q.monitor - 0.12, 0.6, MON],
    [Q.lockClick - 0.05, 0.55, VOSSV, easeOut],
    [Q.S31.start - 0.25, 0.6, HAHNV],
    [Q.S33.start + 0.3, 3.4, [-5.92, -0.04, 68], (u) => u],
    [Q.grab - 0.08, 0.45, GRAB],
    [Q.S35.start - 0.05, 0.4, [-6.75, -0.04, 86]],
    [Q.S36.start - 0.1, 0.4, [-5.9, -0.05, 80]],
    [Q.S38.start + 0.2, Q.tilt - 0.05 - (Q.S38.start + 0.2), [-5.92, -0.1, 64], (u) => u],
    [Q.tilt - 0.05, 1.0, ZDOWN],
  ]);
}

/** Zacks Ankerpunkt (Stiftspitze) auf dem Bild und Größe */
function zackAnchor(t, inHall) {
  let x = 268, y = 1688, size = 430;
  const up = inHall ? 0 : Math.max(smooth(ramp(t, Q.wake - 0.1, Q.wake + 0.4)) * (1 - smooth(ramp(t, Q.r1 + 0.6, Q.r1 + 1.0))), 0);
  x += 70 * up; y -= 100 * up; size += 90 * up;
  const sh = inHall ? 0 : smooth(ramp(t, Q.sheet - 0.1, Q.sheet + 0.35)) * (1 - smooth(ramp(t, Q.emil1 - 0.25, Q.emil1 + 0.15)));
  y += 130 * sh;   // beim Lesen hält Leo Zack tiefer
  const tl = inHall ? smooth(ramp(t, Q.tilt, Q.tilt + 0.9)) : 0;   // am Ende: Blick runter auf Zack
  x += 90 * tl; y -= 210 * tl; size += 150 * tl;
  const run = inHall && t > Q.run && t < Q.door ? 1 : 0;
  x += wob(t * 1.3, 3) * 6 + run * Math.sin(t * 17) * 8; y += wob(t * 1.1, 5) * 6 + run * Math.abs(Math.sin(t * 17)) * 14;
  return { x, y, size, rot: -0.1 + wob(t, 9) * 0.035 + run * Math.sin(t * 17) * 0.05 };
}

/** Bildschirmpunkt (nach Verzeichnung) → Weltpunkt in Tiefe d vor der Kamera */
function screenToWorld(px, py, d, k, c = cam) {
  const a = W / H;
  const p = [(px / W - 0.5) * a, (0.5 - py / H)];
  const r2 = p[0] * p[0] + p[1] * p[1], rmax2 = 0.25 * a * a + 0.25;
  const f = (1 + k * r2) / (1 + k * rmax2);
  const q = [p[0] * f / a + 0.5, p[1] * f + 0.5];
  const ndc = [q[0] * 2 - 1, q[1] * 2 - 1];
  const th = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
  const v = V3(ndc[0] * th * c.aspect * d, ndc[1] * th * d, -d);
  return v.applyMatrix4(c.matrixWorld);
}

/** Leo aufstellen und Kamera in seinen Kopf setzen. view = [yaw, pitch, fov] */
function placeLeo(t, body, view, o = {}) {
  const [yaw, pitch, fov] = view;
  const L = P.LEO;
  const sit = body.sit ?? 0;
  const a = sit > 0.5 ? 0.55 : 0.85;
  const bodyRy = Math.PI + yaw * a + (o.bodyYaw || 0);
  const st = { x: body.x, z: body.z, y: body.y || 0, ry: bodyRy, sit, sitH: 0.47, walk: body.walk || { phase: 0, amt: 0 }, twist: yaw * (1 - a), lean: Math.max(0, -pitch) * 0.28 + (body.lean || 0), breath: Math.sin(t * 1.9) };
  L.update(st);
  // Kamera: Augenpunkt aus dem Halsgelenk, gedreht mit Blickrichtung
  L.neck.updateMatrixWorld(true);
  const nk = new THREE.Vector3().setFromMatrixPosition(L.neck.matrixWorld);
  const run = body.walk?.run ?? 0, amt = body.walk?.amt ?? 0;
  const shake = 0.006 + run * amt * 0.02;
  const jy = yaw + wob(t * 0.9, 1) * shake + (o.jolt || 0) * 0.02;
  const jp = pitch + wob(t * 1.1, 2) * shake + run * amt * Math.sin((body.walk?.phase ?? 0) * 2) * 0.03;
  const roll = wob(t * 0.7, 3) * 0.008 + run * amt * Math.sin(body.walk?.phase ?? 0) * 0.03 + (o.roll || 0);
  cam.rotation.set(jp, jy, roll);
  const eye = V3(0, 0.2, -0.1).applyEuler(new THREE.Euler(jp * 0.6, jy, 0, 'YXZ'));
  cam.position.copy(nk).add(eye);
  cam.fov = fov; cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  vmCam.position.copy(cam.position); vmCam.quaternion.copy(cam.quaternion); vmCam.updateMatrixWorld(true);
  return st;
}
/** Leos Arme: links hält Zack (Anker), rechts je nach Lage */
function leoArms(t, st, k, anchor, right) {
  const L = P.LEO;
  const camQ = cam.quaternion;
  const fwd = V3(0, 0, -1).applyQuaternion(camQ), up = V3(0, 1, 0).applyQuaternion(camQ), rightV = V3(1, 0, 0).applyQuaternion(camQ);
  // Handfläche nach oben, leicht zur Kamera gekippt; Finger nach vorn-rechts
  const fingers = fwd.clone().multiplyScalar(0.8).add(rightV.clone().multiplyScalar(0.55)).add(up.clone().multiplyScalar(0.25));
  const palm = up.clone().multiplyScalar(0.85).add(fwd.clone().multiplyScalar(-0.5)).add(rightV.clone().multiplyScalar(0.1));
  const hq = handQ(fingers, palm);
  const tip = screenToWorld(anchor.x, anchor.y + 6, 0.4, k, vmCam);
  const wristL = tip.clone().sub(V3(0, -0.055, -0.018).applyQuaternion(hq));
  const arms = {
    L: { ik: wristL, ikWrist: true, pole: rightV.clone().multiplyScalar(-0.7).add(up.clone().multiplyScalar(-0.7)), handQ: hq, hand: { curl: [0.32, 0.38, 0.44, 0.5], thumb: 0.25, spread: 0.06 } },
    R: right || {},
  };
  L.update({ ...st, arms });
}

// ================================================================ Klassenzimmer
function updateClass(t) {
  room.visible = true; hall.visible = false;
  for (const k of ['NOAH', 'BRANDT']) P[k].root.visible = true;
  P.HAHN.root.visible = false;
  // Licht durch die Fenster
  lights.sun.position.set(-9, 11, 2); lights.sun.target.position.set(0, 0, 0);
  Object.assign(lights.sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 }); lights.sun.shadow.camera.updateProjectionMatrix();
  lights.amb.intensity = 0.62 * Math.PI; lights.sun.intensity = 0.42 * Math.PI;
  scene.fog.near = 30; scene.fog.far = 240;

  // ---------------- Leo + Kamera
  const view = classView(t);
  const body = classLeo(t);
  const k = 0.42 * clamp((view[2] - 30) / 60, 0.15, 1);
  const st = placeLeo(t, body, view, { jolt: knockJolt(t) });
  const anchor = zackAnchor(t, false);
  // rechte Hand
  let right = {};
  const [lx, lz] = deskPos(...SEAT.LEO);
  const standing = t >= Q.window + 0.3 && t < Q.sitDown + 0.4;
  if (!standing) {
    const cover = smooth(ramp(t, Q.S15.start, Q.S15.start + 0.3)) * (1 - smooth(ramp(t, Q.S16.end, Q.S16.end + 0.3)));
    right = { ik: V3(lx + 0.2 - cover * 0.12 + wob(t, 30) * 0.01, DESK_Y + 0.045, lz + 0.12 - cover * 0.05), pole: V3(0.5, -0.6, 0.6), handQ: handQ(V3(-0.35, -0.1, -1), V3(0, -1, 0)), hand: 'relaxed' };
  } else {
    // am Fenster: Hand an der Scheibe, Klopfen
    const kn = knockPhase(t), k0 = knockTimes()[0];
    const f = smooth(ramp(t, k0 - 0.32, k0 - 0.08));          // 0 = flache Hand an der Scheibe, 1 = Faust
    const kx = lerp(-4.625, -4.60 + kn * 0.1, f);
    right = { ik: V3(kx, 1.44 + wob(t, 31) * 0.02, WIN_SPOT.z - 0.12), pole: V3(0.4, -0.8, -0.5), handQ: handQ(V3(-0.2, 1, 0), V3(-1, 0, 0)), hand: mixHand(HANDS.flat, HANDS.fist, f) };
    if (t < Q.window + 0.7) right.w = smooth(ramp(t, Q.window + 0.3, Q.window + 0.7));
  }
  leoArms(t, st, k, anchor, right);

  // ---------------- Emil
  {
    const E = P.EMIL, ry = Math.PI;
    let arms = seatedWriting(EMIL_SEAT, ry, t, 2);
    const leoHead = [LEO_SEAT.x, 1.15, LEO_SEAT.z - 0.05];
    const st0 = { x: EMIL_SEAT.x, z: EMIL_SEAT.z, ry, sit: 1 };
    E.update({ ...st0, arms: {} });
    const atLeo = lookAt(E, ry, ...leoHead), atFront = lookAt(E, ry, BRANDT_FRONT.x, 1.6, BRANDT_FRONT.z), atDoor = lookAt(E, ry, 4.4, 1.5, -3.1), atWin = lookAt(E, ry, -5.0, 1.0, 0.6), atZack = lookAt(E, ry, LEO_SEAT.x + 0.25, 0.9, LEO_SEAT.z - 0.35);
    const atNoah = lookAt(E, ry, NOAH_SEAT.x, 1.3, NOAH_SEAT.z), atDesk = lookAt(E, ry, BRANDT_DESK.x, 1.6, BRANDT_DESK.z), atDesk2 = lookAt(E, ry, BRANDT_DESK.x, 1.65, BRANDT_DESK.z);
    const pick = (tb) => {
      let lk = { yaw: 0.05, pitch: 0.45 }, mood = 'neutral', gaze = [0, -0.3];
      if (during(tb, Q.S02.end, Q.wake)) { lk = atLeo; mood = 'worried'; gaze = [0.2, 0]; }
      if (during(tb, Q.emil2 - 0.2, Q.front1)) { lk = tb < Q.S05.end ? atLeo : atZack; mood = tb > Q.S06.start ? 'shock' : 'worried'; gaze = [0.3, -0.2]; }
      if (during(tb, Q.front1, Q.r2 + 0.3)) { lk = atFront; mood = 'scared'; }
      if (during(tb, Q.noah, Q.emil3)) { lk = atNoah; mood = 'worried'; }
      if (during(tb, Q.exit + 0.5, Q.emil3 + 0.5)) { lk = atDoor; mood = 'scared'; }
      if (during(tb, Q.emil3 + 0.5, Q.front2)) { lk = tb < Q.window ? atLeo : atWin; mood = 'scared'; }
      if (during(tb, Q.front2, Q.sitDown + 0.6)) { lk = atFront; mood = 'scared'; }
      if (during(tb, Q.r3, Q.brandt)) { lk = atLeo; mood = 'worried'; }
      if (during(tb, Q.brandt, Q.emil4)) { lk = atDesk; mood = 'worried'; }
      if (during(tb, Q.emil4 - 0.2, Q.hall)) { lk = atDesk2; mood = 'worried'; }
      return { lk, mood, gaze };
    };
    // Hand heben („Frau Brandt! Ihm ist schlecht!“): vom Schreiben weich nach oben und wieder zurück
    const up = smooth(ramp(t, Q.emil4 - 0.25, Q.emil4 + 0.3)) * (1 - smooth(ramp(t, Q.S17.end, Q.S17.end + 0.45)));
    if (up > 0) arms = { ...arms, R: blendArm(arms.R, { ik: rel({ ...st0 }, -0.2, 1.62, 0.12), pole: V3(0, -1, 0.5), hand: 'open' }, up) };
    const lk = softLook(pick, t);
    const s = { ...st0, look: { ...lk, roll: wob(t, 41) * 0.05 }, gaze: pick(t).gaze, ...moodMix((tb) => pick(tb).mood, t), talk: talk(t, 'EMIL'), blink: blink(t, 2), arms, breath: Math.sin(t * 2.1) };
    E.update(s);
  }

  // ---------------- Brandt
  {
    const B = P.BRANDT;
    let x = BRANDT_FRONT.x, z = BRANDT_FRONT.z, ry = 0, walk = null, free = 0;   // free: 1 = Arme schwingen beim Gehen, 0 = Hände gefaltet
    const leoNow = cam.position;
    const tB = Q.sitDown + 0.05, STEP = { x: -2.62, z: -2.78 };
    if (t >= Q.front2 - 0.1 && t < tB) {
      const w = walkPath(t, Q.front2 - 0.1, [[BRANDT_FRONT.x, BRANDT_FRONT.z], [STEP.x, STEP.z]], 1.1, { acc: 0.25 });
      x = w.x; z = w.z; walk = { phase: w.phase, amt: w.amt, run: 0 };
      ry = lerpAng(0, angTo(leoNow.x - x, leoNow.z - z), smooth(ramp(t, Q.front2 - 0.1, Q.front2 + 0.35)));
    }
    if (t >= tB) {
      const w = walkPath(t, tB, [[STEP.x, STEP.z], [BRANDT_DESK.x, -2.35], [BRANDT_DESK.x, BRANDT_DESK.z]], 1.45);
      x = w.x; z = w.z; ry = w.ry; walk = { phase: w.phase, amt: w.amt, run: 0 };
      if (t > tB + w.T - 0.25) ry = lerpAng(w.ry, angTo(LEO_SEAT.x - x, LEO_SEAT.z - z), smooth(ramp(t, tB + w.T - 0.25, tB + w.T + 0.35)));
      free = smooth(ramp(t, tB + 0.05, tB + 0.4)) * (1 - smooth(ramp(t, tB + w.T - 0.35, tB + w.T + 0.05)));
    }
    const st = { x, z, ry, walk };
    B.update({ ...st, arms: {} });
    const win = (a, b, i, o) => smooth(ramp(t, a, a + i)) * (1 - smooth(ramp(t, b - o, b)));   // weiches Zeitfenster
    const cl = clasp(st);
    const arms = { L: blendArm(cl.L, {}, free), R: blendArm(cl.R, {}, free) };
    // wütend auf Leo zeigen: rechter Arm aus der gefalteten Haltung hin und wieder zurück
    const pu = Math.max(win(Q.front1 - 0.15, Q.r2 + 0.4, 0.35, 0.4), win(Q.front2 - 0.15, Q.sitDown + 0.5, 0.35, 0.4));
    if (pu > 0) {
      const sh = rel(st, -0.17, 1.38, 0);
      const dir = V3(leoNow.x - sh.x, leoNow.y - 0.1 - sh.y, leoNow.z - sh.z).normalize();
      arms.R = blendArm(arms.R, { ik: sh.clone().add(dir.clone().multiplyScalar(0.56)), pole: V3(0, -1, 0), hand: 'point', handQ: handQ(dir, V3(0, -1, 0)) }, pu);
    }
    // Hand aufhalten: „Gib deinen Test ab.“
    const hu = win(Q.S14.start - 0.05, Q.S15.end + 0.35, 0.4, 0.4);
    if (hu > 0) arms.L = blendArm(arms.L, { ik: rel(st, 0.12, 1.05, 0.42), pole: V3(0, -1, 0), hand: 'flat', handQ: handQ(rel(st, 0, 0, 1).sub(V3(x, 0, z)), V3(0, 1, 0)) }, hu);
    const lean = 0.08 * Math.max(win(Q.front1 - 0.2, Q.r2 + 0.4, 0.3, 0.3), win(Q.front2 - 0.3, Q.sitDown + 0.5, 0.3, 0.3)) + 0.22 * win(Q.S16.start - 0.3, Q.S16.end + 0.5, 0.5, 0.5);
    const atLeo = lookAt(B, ry, leoNow.x, leoNow.y, leoNow.z), atDesk = lookAt(B, ry, LEO_SEAT.x, DESK_Y, LEO_SEAT.z - 0.45), atEmil = lookAt(B, ry, EMIL_SEAT.x, 1.15, EMIL_SEAT.z), atDoor = lookAt(B, ry, 4.4, 1.6, -3.2);
    const pick = (tb) => {
      let lk = { yaw: atLeo.yaw * 0.9 + wob(t * 0.4, 11) * 0.25, pitch: atLeo.pitch }, mood = 'cold';
      if (tb < Q.S01.end) lk = { yaw: wob(t * 0.5, 12) * 0.5 + atLeo.yaw * 0.4, pitch: -0.02 };
      if (during(tb, Q.front1 - 0.2, Q.r2 + 0.4) || during(tb, Q.front2 - 0.3, Q.sitDown + 0.5)) mood = 'angry';
      if (during(tb, Q.brandt - 0.3, Q.hall)) {
        if (during(tb, Q.S16.start - 0.3, Q.S16.end + 0.3)) lk = atDesk;
        if (during(tb, Q.emil4 - 0.1, Q.S17.end + 0.2)) lk = atEmil;
        if (tb >= Q.S17.end + 0.2) lk = atDoor;
      }
      return { lk, mood };
    };
    B.update({ ...st, lean, look: softLook(pick, t), ...moodMix((tb) => pick(tb).mood, t), talk: talk(t, 'BRANDT'), blink: blink(t, 3), arms, gaze: [0, 0], breath: Math.sin(t * 1.7) });
  }

  // ---------------- Voss
  {
    const V = P.VOSS;
    V.root.visible = true; pistol.visible = false;
    let x = VOSS_DOOR.x, z = VOSS_DOOR.z, ry = -Math.PI / 2, walk = null, mood = 'cold';
    const lockT = Q.S01.end - 0.25;
    const tWalk = Q.S09.start - 2.9;
    const camAt = (p, r, lim) => lookAt(p, r, cam.position.x, cam.position.y, cam.position.z, lim);
    if (t < tWalk) {
      // zur Tür drehen, abschließen, zurückdrehen; Arme lösen sich dabei weich aus der Verschränkung
      const turn = smooth(ramp(t, lockT - 0.9, lockT - 0.45)) * (1 - smooth(ramp(t, lockT + 0.35, lockT + 0.8)));
      ry = lerp(-Math.PI / 2, -Math.PI / 2 + Math.PI * 0.98, turn);
      const st = { x, z, ry };
      const cr = crossed(st);
      const uncross = smooth(ramp(t, lockT - 0.95, lockT - 0.6)) * (1 - smooth(ramp(t, lockT + 0.5, lockT + 0.85)));
      const g = smooth(ramp(t, lockT - 0.55, lockT - 0.3)) * (1 - smooth(ramp(t, lockT + 0.15, lockT + 0.45)));
      const arms = { L: blendArm(cr.L, {}, uncross), R: blendArm(blendArm(cr.R, {}, uncross), { ik: V3(4.53, 1.03, -2.95), pole: V3(0, -1, 0), hand: 'grip' }, g) };
      V.update({ ...st, arms: {} });
      const lk = LK(camAt(V, ry, 0.6), { yaw: 0, pitch: 0.2 }, smooth(clamp((turn - 0.25) / 0.5)));
      V.update({ ...st, look: lk, mood, talk: talk(t, 'VOSS'), blink: 0, arms });
    } else if (t < Q.window) {
      const X = exitTimes();
      const w1 = walkPath(t, tWalk, [[VOSS_DOOR.x, VOSS_DOOR.z], [3.0, -2.42], [0.8, -2.42], [0.62, -1.5]], 1.75);
      const faceNoah = angTo(NOAH_SEAT.x - 0.62, NOAH_SEAT.z + 1.5);
      if (!w1.done) { x = w1.x; z = w1.z; ry = w1.ry; walk = { phase: w1.phase, amt: w1.amt, run: 0 }; }
      else { x = 0.62; z = -1.5; ry = lerpAng(w1.ry, faceNoah, smooth(ramp(t, tWalk + w1.T, tWalk + w1.T + 0.4))); }
      if (t < tWalk + 0.5) ry = lerpAng(-Math.PI / 2, ry, smooth(ramp(t, tWalk - 0.05, tWalk + 0.5)));
      if (t >= X.tv - 0.15) {   // vorneweg zur Tür, Noah folgt
        const w2 = walkPath(t, X.tv, EXIT_V, EXIT_SPEED);
        x = w2.x; z = w2.z; ry = lerpAng(faceNoah, w2.ry, smooth(ramp(t, X.tv - 0.15, X.tv + 0.3))); walk = { phase: w2.phase, amt: w2.amt, run: 0 };
        if (w2.done) V.root.visible = false;
      }
      const st = { x, z, ry, walk };
      V.update({ ...st, arms: {} });
      const cr = crossed(st), uw = smooth(ramp(t, tWalk - 0.05, tWalk + 0.35));
      const arms = { L: blendArm(cr.L, {}, uw), R: blendArm(cr.R, {}, uw) };
      const hw = smooth(ramp(t, Q.S09.end - 1.0, Q.S09.end - 0.7)) * (1 - smooth(ramp(t, Q.S09.end - 0.45, Q.S09.end - 0.2)));   // Hand kurz auf Noahs Schulter
      if (hw > 0) arms.R = blendArm(arms.R, { ik: V3(NOAH_SEAT.x + 0.17, 1.05, NOAH_SEAT.z - 0.02), pole: V3(0, -1, 0.3), hand: 'relaxed' }, hw);
      let lk = LK(camAt(V, ry, 0.6), lookAt(V, ry, NOAH_SEAT.x, 1.1, NOAH_SEAT.z), smooth(ramp(t, tWalk, tWalk + 0.45)));
      lk = LK(lk, { yaw: 0, pitch: 0.05 }, smooth(ramp(t, X.tv - 0.1, X.tv + 0.3)));
      V.update({ ...st, look: lk, mood: 'cold', talk: talk(t, 'VOSS'), blink: 0, arms });
    } else if (t < Q.S17.start) {
      // draußen am Bus (siehe unten); sonst nicht im Bild
      V.root.visible = false;
    } else {
      // zurück in der Tür
      x = 4.5; z = -3.15; ry = -Math.PI / 2;
      const st = { x, z, ry };
      V.update({ ...st, arms: {} });
      V.update({ ...st, look: camAt(V, ry, 0.8), mood: 'cold', blink: 0, arms: crossed(st) });
    }
  }

  // ---------------- Noah
  {
    const N = P.NOAH, ry = Math.PI;
    const X = exitTimes(), tUp = X.tn - 0.3;
    let st = { x: NOAH_SEAT.x, z: NOAH_SEAT.z, ry, sit: 1 };
    const wr = seatedWriting(NOAH_SEAT, ry, t, 5);
    N.root.visible = true;
    const stand = smooth(ramp(t, tUp, tUp + 0.4));
    if (t >= tUp) {
      const w = walkPath(t, X.tn, EXIT_N, EXIT_SPEED);
      st = { x: w.x, z: w.z, ry: lerpAng(Math.PI, w.ry, smooth(ramp(t, X.tn - 0.1, X.tn + 0.25))), sit: 1 - stand, walk: { phase: w.phase, amt: w.amt, run: 0 } };
      N.root.visible = !w.done;
    }
    const arms = { L: blendArm(wr.L, {}, stand), R: blendArm(wr.R, {}, stand) };
    // „Fertig!“: Hand vom Blatt weich nach oben und zurück
    const up = smooth(ramp(t, Q.noah - 0.2, Q.noah + 0.25)) * (1 - smooth(ramp(t, Q.S09.start, Q.S09.start + 0.45)));
    if (up > 0) arms.R = blendArm(arms.R, { ik: rel(st, -0.22, 1.72, 0.05), pole: V3(0, -1, 0.3), hand: 'open' }, up);
    if (t >= Q.window) N.root.visible = false;   // ab hier nur noch draußen am Bus
    N.update({ ...st, arms: {} });
    const atVoss = lookAt(N, st.ry, 0.62, 1.75, -1.5);
    const pick = (tb) => {
      if (tb >= tUp) return { lk: { yaw: 0, pitch: 0.1 }, mood: 'worried' };
      if (tb >= Q.noah - 0.15) return tb > Q.S09.start - 0.4 ? { lk: atVoss, mood: 'neutral' } : { lk: { yaw: -0.2, pitch: -0.1 }, mood: 'happy' };
      return { lk: { yaw: 0, pitch: 0.4 }, mood: 'neutral' };
    };
    N.update({ ...st, look: softLook(pick, t), ...moodMix((tb) => pick(tb).mood, t), talk: talk(t, 'NOAH'), blink: blink(t, 5), arms, gaze: [0, 0] });
  }

  // ---------------- Bus draußen: Voss schiebt Noah hinein
  {
    const door = vanG.userData.door;
    const open = smooth(ramp(t, Q.window, Q.window + 0.5)) * (1 - smooth(ramp(t, Q.van + 1.05, Q.van + 1.35)));
    door.position.z = lerp(0.3, -0.95, open);
    if (t > Q.window && t < Q.S12.start) {
      const N = P.NOAH, V = P.VOSS;
      const tw = Q.van - 1.64;                     // beide kommen von rechts zur Schiebetür (x −11,57, z 0,65)
      const wn = walkPath(t, tw, [[-9.1, -1.3], [-11.0, 0.62]], 1.6);
      const push = smooth(ramp(t, Q.van + 0.45, Q.van + 0.8));
      const nx = lerp(wn.x, -11.95, push), ny = OUT_Y + push * 0.35;
      const nry = lerpAng(wn.ry, -Math.PI / 2, smooth(ramp(t, tw + wn.T - 0.3, tw + wn.T + 0.1)));
      N.root.visible = push < 0.98;
      N.update({ x: nx, y: ny, z: wn.z, ry: nry, walk: { phase: wn.phase, amt: wn.amt, run: 0 }, arms: {} });
      const nlk = LK({ yaw: 0.5, pitch: -0.2 }, lookAt(N, nry, cam.position.x, cam.position.y, cam.position.z, 1.35), smooth(ramp(t, Q.S11.start - 0.3, Q.S11.start)));   // schaut beim Klopfen hoch
      N.update({ x: nx, y: ny, z: wn.z, ry: nry, walk: { phase: wn.phase, amt: wn.amt, run: 0 }, mood: 'scared', look: nlk, blink: 0, arms: {} });
      const wv = walkPath(t, tw, [[-8.5, -1.6], [-10.35, 0.3]], 1.6);
      V.root.visible = true;
      const vry = lerpAng(wv.ry, -Math.PI / 2 + 0.3, smooth(ramp(t, tw + wv.T - 0.3, tw + wv.T + 0.1)));
      const vs = { x: wv.x + push * -0.3, y: OUT_Y, z: wv.z, ry: vry, walk: { phase: wv.phase, amt: wv.amt, run: 0 } };
      V.update({ ...vs, arms: {} });
      const pushArm = smooth(ramp(t, Q.van + 0.25, Q.van + 0.55)) * (1 - smooth(ramp(t, Q.van + 0.9, Q.van + 1.2)));
      V.update({ ...vs, mood: 'cold', look: { yaw: 0, pitch: 0.2 }, blink: 0, arms: { R: { ik: V3(nx + 0.15, OUT_Y + 1.25 + push * 0.2, wn.z), pole: V3(0, -1, 0), hand: 'flat', w: pushArm }, L: { ik: V3(nx + 0.2, OUT_Y + 1.1, wn.z + 0.25), pole: V3(0, -1, 0), hand: 'flat', w: pushArm } } });
    }
  }

  // ---------------- Tür (abschließen, später offen für Voss)
  {
    const d = room.userData.door;
    const X = exitTimes();
    const op1 = smooth(ramp(t, X.crossV - 0.5, X.crossV - 0.1)) * (1 - smooth(ramp(t, X.crossN + 0.3, X.crossN + 0.6)));
    const op2 = smooth(ramp(t, Q.S17.start - 0.6, Q.S17.start));
    d.rotation.y = Math.max(op1, op2) * 1.45;
  }

  // ---------------- Mitschüler
  for (const kd of kids) {
    const ry = Math.PI;
    const st0 = { x: kd.x, z: kd.z, ry, sit: 1 };
    let lk = { yaw: wob(t * 0.3, kd.phase) * 0.12, pitch: 0.45 + wob(t * 0.5, kd.phase + 1) * 0.06 };
    let mood = 'neutral';
    const react = smooth(ramp(t, Q.window + 0.2 + kd.phase * 0.03, Q.window + 0.6 + kd.phase * 0.03)) * (1 - smooth(ramp(t, Q.sitDown + 0.6, Q.sitDown + 1.2)));
    const react2 = smooth(ramp(t, Q.front1 + 0.1, Q.front1 + 0.4)) * (1 - smooth(ramp(t, Q.r2 + 0.3, Q.r2 + 0.8)));
    if (react > 0 || react2 > 0) {
      kd.p.update({ ...st0, arms: {} });
      const a = lookAt(kd.p, ry, cam.position.x, cam.position.y, cam.position.z, 1.4);
      const u = Math.max(react, react2 * 0.6);
      lk = LK(lk, a, u); mood = u > 0.5 ? 'worried' : 'neutral';
    }
    kd.p.update({ ...st0, look: lk, mood, blink: blink(t, kd.phase), arms: seatedWriting({ x: kd.x, z: kd.z }, ry, t, kd.phase), gaze: [0, -0.2], breath: Math.sin(t * 2 + kd.phase) });
  }

  // Uhr
  const ck = room.userData.clock; const minutes = 59 + t / 60 * 2;
  ck.mm.rotation.z = -(minutes / 60) * TAU; ck.hm.rotation.z = -((10 + minutes / 60) / 12) * TAU;
  // Blätter
  sheetDesk.visible = true; sheetLeo.visible = false; sheetHahn.visible = false;
  P.HAHN.root.visible = false;
  return { k, anchor };
}
function seatedWriting(seat, ry, t, ph) {
  const st = { x: seat.x, z: seat.z, ry };
  const wr = Math.sin(t * 7 + ph) * 0.012;
  return {
    R: { ik: rel(st, -0.1 + wr, DESK_Y + 0.05, 0.36 + Math.cos(t * 5 + ph) * 0.008), pole: rel(st, -0.6, -0.5, -0.4).sub(V3(st.x, 0, st.z)), hand: 'pen', handQ: handQ(rel(st, 0.25, -0.2, 1).sub(V3(st.x, 0, st.z)), V3(0, -1, 0)) },
    L: { ik: rel(st, 0.17, DESK_Y + 0.035, 0.33), pole: rel(st, 0.6, -0.5, -0.4).sub(V3(st.x, 0, st.z)), hand: 'flat', handQ: handQ(rel(st, -0.3, 0, 1).sub(V3(st.x, 0, st.z)), V3(0, -1, 0)) },
  };
}
function clasp(st) { return { L: { ik: rel(st, 0.03, 0.97, 0.2), pole: V3(0, -1, 0), hand: 'relaxed' }, R: { ik: rel(st, -0.03, 0.95, 0.21), pole: V3(0, -1, 0), hand: 'relaxed' } }; }
function crossed(st) { return { L: { ik: rel(st, -0.11, 1.2, 0.17), pole: rel(st, 1, -0.6, 0).sub(V3(st.x, 0, st.z)), hand: 'flat' }, R: { ik: rel(st, 0.11, 1.17, 0.19), pole: rel(st, -1, -0.6, 0).sub(V3(st.x, 0, st.z)), hand: 'fist' } }; }

/** Klopfen am Fenster: 0..1 (1 = Faust an der Scheibe) */
function knockTimes() { const s = Q.S11.start; return [s - 0.25, s + 0.05, s + 0.62, s + 0.92]; }
function knockPhase(t) { let v = 0; for (const k of knockTimes()) { const u = (t - k) / 0.18; if (u > 0 && u < 1) v = Math.max(v, Math.sin(Math.PI * u)); } return 1 - v; }
function knockJolt(t) { let v = 0; for (const k of knockTimes()) { const u = (t - k - 0.09) / 0.12; if (u > 0 && u < 1) v = Math.max(v, Math.sin(Math.PI * u)); } return v; }
function doorKnocks() { const s = Q.S23.start; return [s - 0.45, s - 0.22, s + 0.5, s + 0.75, s + 1.0]; }

// ================================================================ Flur und Büro
function updateHall(t) {
  room.visible = false; hall.visible = true;
  for (const k of ['NOAH', 'BRANDT']) P[k].root.visible = false;
  lights.sun.position.set(cam.position.x + 3, 9, cam.position.z + 2); lights.sun.target.position.set(cam.position.x, 0, cam.position.z);
  lights.sun.target.updateMatrixWorld();
  Object.assign(lights.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); lights.sun.shadow.camera.updateProjectionMatrix();
  lights.amb.intensity = 0.66 * Math.PI; lights.sun.intensity = 0.34 * Math.PI;
  scene.fog.near = 60; scene.fog.far = 400;
  const view = hallView(t);
  const body = hallLeo(t);
  const k = 0.42 * clamp((view[2] - 30) / 60, 0.15, 1);
  const inOffice = t > Q.read + 0.2;
  const st = placeLeo(t, body, view, { jolt: doorJolt(t) });
  const anchor = zackAnchor(t, true);
  // rechte Hand: Blatt halten, an die Tür hämmern, Blatt reichen
  let right = {};
  const camQ = cam.quaternion, fwd = V3(0, 0, -1).applyQuaternion(camQ), upV = V3(0, 1, 0).applyQuaternion(camQ), rV = V3(1, 0, 0).applyQuaternion(camQ);
  const hasSheet = t < Q.read + 0.15;
  sheetLeo.visible = hasSheet; sheetDesk.visible = false;
  const lowArm = () => {   // Blatt locker in der Hand, unten rechts im Bild
    const p = cam.position.clone().add(fwd.clone().multiplyScalar(0.34)).add(rV.clone().multiplyScalar(0.2)).add(upV.clone().multiplyScalar(-0.42));
    if (t > Q.run && t < Q.door) p.add(upV.clone().multiplyScalar(Math.sin((body.walk?.phase ?? 0)) * 0.05));
    return { ik: p, pole: V3(0.6, -0.7, 0.3).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, view[0], 0))), hand: 'grip', handQ: handQ(fwd.clone().add(upV.clone().multiplyScalar(-0.6)), rV.clone().negate()) };
  };
  const holdArm = () => ({ ik: cam.position.clone().add(fwd.clone().multiplyScalar(0.3)).add(rV.clone().multiplyScalar(0.18)).add(upV.clone().multiplyScalar(-0.4)), pole: V3(0.3, -0.8, 0.4), hand: 'grip', handQ: handQ(fwd.clone().add(upV.clone().multiplyScalar(-0.6)), rV.clone().negate()) });
  // an die Tür hämmern: die Faust hebt sich weich zur Tür und sinkt nach dem Öffnen weich zurück
  const raise = smooth(ramp(t, Q.door - 0.55, Q.door - 0.25)), drop = smooth(ramp(t, Q.doorOpen - 0.05, Q.doorOpen + 0.3));
  const fold = t < Q.S26.start - 0.15 ? raise * (1 - drop) : 0;   // 1 = Faust an der Tür
  if (t < Q.door - 0.55) {
    right = lowArm();
  } else if (t < Q.S26.start - 0.15) {
    let v = 0; for (const kk of doorKnocks()) { const u = (t - kk) / 0.16; if (u > 0 && u < 1) v = Math.max(v, Math.sin(Math.PI * u)); }
    const door = { ik: V3(-1.38 + (1 - v) * 0.13, 1.42, 8.12), pole: V3(0.3, -0.8, 0.4), hand: 'fist', handQ: handQ(V3(-0.2, 1, 0), V3(-1, 0, 0)) };
    right = drop > 0 ? blendArm(door, holdArm(), drop) : blendArm(lowArm(), door, raise);
  } else if (t < Q.read + 1.1) {
    // Blatt Herrn Hahn hinhalten; nachdem er es genommen hat, sinkt der Arm weich
    const u = smooth(ramp(t, Q.S26.start - 0.15, Q.S26.start + 0.25)), w = 1 - smooth(ramp(t, Q.read + 0.65, Q.read + 1.05));
    const p = cam.position.clone().add(fwd.clone().multiplyScalar(lerp(0.3, 0.5, u))).add(rV.clone().multiplyScalar(lerp(0.18, 0.08, u))).add(upV.clone().multiplyScalar(lerp(-0.4, -0.22, u)));
    right = { ik: p, pole: V3(0.3, -0.8, 0.4), hand: mixHand(HANDS.relaxed, HANDS.grip, w), handQ: handQ(fwd.clone().add(upV.clone().multiplyScalar(lerp(-0.6, 0.6, u))), rV.clone().negate()), w, hw: w };
  }
  leoArms(t, st, k, anchor, right);
  // Blatt in Leos Hand
  // beim Hämmern zur Faust hin gefaltet (liegt am Unterarm), sonst locker gehalten – weich überblendet
  sheetLeo.position.set(0, lerp(-0.11, 0.1, fold), lerp(-0.02, -0.035, fold));
  sheetLeo.rotation.set(0, Math.PI / 2 * (1 - fold), 0);

  // ---------------- Voss
  {
    const V = P.VOSS; V.root.visible = true;
    let x, z, ry, walk = null, arms = {}, lk = { yaw: 0, pitch: 0.05 }, mood = 'cold';
    pistol.visible = false;
    if (t < Q.lockClick - 2.0) {
      const w = walkPath(t, Q.hall - 0.6, [[-0.15, -0.5], [-0.15, -3.4]], 1.15);
      x = w.x; z = w.z; ry = w.ry; walk = { phase: w.phase, amt: w.amt, run: 0 };
      if (t > Q.vossTurn - 0.1) { ry = lerpAng(Math.PI, 0.05, smooth(ramp(t, Q.vossTurn - 0.1, Q.vossTurn + 0.45))); }
      if (t > Q.run + 0.3) {   // verfolgt sie (läuft hinterher, bleibt hinten)
        const w2 = walkPath(t, Q.run + 0.3, [[x, z], [-0.2, 6.0]], 3.2, { run: 0.6 });
        x = w2.x; z = w2.z; ry = lerpAng(ry, w2.ry, smooth(ramp(t, Q.run + 0.3, Q.run + 0.6))); walk = { phase: w2.phase, amt: w2.amt, run: 0.6 };
        if (t > Q.doorOpen) V.root.visible = false;
      }
      const st = { x, z, ry, walk };
      V.update({ ...st, arms: {} });
      if (t > Q.vossTurn - 0.05) lk = LK(lk, lookAt(V, ry, cam.position.x, cam.position.y, cam.position.z), smooth(ramp(t, Q.vossTurn - 0.05, Q.vossTurn + 0.4)));
      if (t > Q.vossTurn) {
        const draw = smooth(ramp(t, Q.vossTurn + 0.35, Q.vossTurn + 0.85));
        // Griff unter das Sakko, dann Waffe nach unten zeigend
        const inner = rel(st, -0.06, 1.25, 0.1), out = rel(st, -0.2, 1.12, 0.36);
        arms = { R: { ik: draw < 0.5 ? inner.lerp(out, 0) : inner.clone().lerp(out, (draw - 0.5) * 2), pole: V3(0, -1, 0), hand: 'gun', w: smooth(ramp(t, Q.vossTurn + 0.2, Q.vossTurn + 0.5)) } };
        pistol.visible = draw > 0.5;
      }
      V.update({ ...st, look: lk, ...moodMix((tb) => (tb > Q.vossTurn && tb > Q.S20.start ? 'sinister' : 'cold'), t), talk: talk(t, 'VOSS'), blink: 0, arms, gaze: [0, 0] });
    } else {
      // im Büro: kommt herein, schließt die Tür, packt später Emil
      const t0 = Q.lockClick - 2.0;
      const w = walkPath(t, t0, [[-0.6, 8.1], [-1.6, 8.0], [-2.55, 7.85]], 1.6);
      x = w.x; z = w.z; ry = w.ry; walk = { phase: w.phase, amt: w.amt, run: 0 };
      if (w.done) ry = lerpAng(w.ry, angTo(cam.position.x - x, cam.position.z - z), smooth(ramp(t, Q.lockClick - 0.1, Q.lockClick + 0.35)));
      if (t > Q.grab - 0.2) {   // hinter Emil
        const w2 = walkPath(t, Q.grab - 0.2, [[-2.55, 7.85], [-2.3, 7.55], [-2.25, 7.3]], 2.2);
        x = w2.x; z = w2.z; walk = { phase: w2.phase, amt: w2.amt, run: 0 };
        ry = lerpAng(lerpAng(ry, w2.ry, smooth(ramp(t, Q.grab - 0.2, Q.grab + 0.05))), -Math.PI / 2, smooth(ramp(t, Q.grab - 0.2 + w2.T - 0.25, Q.grab - 0.2 + w2.T + 0.1)));
      }
      const st = { x, z, ry, walk };
      V.update({ ...st, arms: {} });
      lk = lookAt(V, ry, cam.position.x, cam.position.y, cam.position.z);
      pistol.visible = true;
      arms = { R: { ik: rel(st, -0.26, 1.0, 0.28), pole: V3(0, -1, 0), hand: 'gun' } };
      if (t > Q.grab + 0.1) {
        const g = smooth(ramp(t, Q.grab + 0.1, Q.grab + 0.45));
        arms.L = { ik: V3(-2.74, 1.2, 7.22), pole: V3(0, -0.6, 1), hand: 'grip', w: g };
      }
      V.update({ ...st, look: lk, ...moodMix((tb) => (tb > Q.grab ? 'sinister' : 'cold'), t), talk: talk(t, 'VOSS'), blink: 0, arms });
    }
    pistol.position.set(0.0, -0.07, 0.035); pistol.rotation.set(-Math.PI / 2 + 0.1, 0, 0);
  }

  // ---------------- Emil
  {
    const E = P.EMIL;
    let x, z, ry, walk, arms = {};
    if (t < Q.run + 0.05) {
      const w = walkPath(t, Q.hall - 0.6, [[-0.95, 1.5], [-0.95, -1.3]], 1.15);
      x = w.x; z = w.z; ry = w.ry; walk = { phase: w.phase + 1.3, amt: w.amt, run: 0 };
    } else if (t < Q.read) {
      const w = walkPath(t, Q.run + 0.05, [[-0.95, -1.3], [-0.75, 3.0], [-0.4, 7.25]], 5.4, { run: 1, acc: 0.45 });
      x = w.x; z = w.z; walk = { phase: w.phase, amt: w.amt, run: 1 };
      ry = lerpAng(Math.PI, w.ry, smooth(ramp(t, Q.run + 0.05, Q.run + 0.32)));   // schnell umdrehen und loslaufen
      if (w.done) ry = lerpAng(w.ry, -Math.PI / 2, smooth(ramp(t, Q.run + 0.05 + w.T, Q.run + 0.05 + w.T + 0.4)));
    } else {
      const t0 = Q.read + 0.35;
      const w = walkPath(t, t0, [[-0.4, 7.25], [-1.1, 7.8], [-1.9, 7.75], [-2.6, 7.3]], 1.3);
      x = w.x; z = w.z; walk = { phase: w.phase, amt: w.amt, run: 0 };
      ry = lerpAng(lerpAng(-Math.PI / 2, w.ry, smooth(ramp(t, Q.read + 0.15, t0 + 0.3))), -Math.PI / 2, smooth(ramp(t, t0 + w.T - 0.3, t0 + w.T + 0.25)));
    }
    const st = { x, z, ry, walk };
    E.update({ ...st, arms: {} });
    const atCam = lookAt(E, ry, cam.position.x, cam.position.y, cam.position.z, 1.2), atVoss = lookAt(E, ry, -0.15, 1.6, -3.4);
    const atHahn1 = lookAt(E, ry, -2.2, 1.65, 8.0), atHahn2 = lookAt(E, ry, -3.8, 1.65, 7.6), atMon = lookAt(E, ry, -4.6, 1.05, 8.55), atVoss2 = lookAt(E, ry, -2.55, 1.7, 7.85);
    const pick = (tb) => {
      let lk = atCam, mood = 'worried';
      if (during(tb, Q.vossTurn, Q.run)) { lk = atVoss; mood = 'scared'; }
      if (during(tb, Q.doorOpen, Q.monitor)) { lk = tb < Q.read + 1.0 ? atHahn1 : atHahn2; mood = 'scared'; }
      if (during(tb, Q.monitor - 0.3, Q.lockClick)) { lk = atMon; mood = 'shock'; }
      if (during(tb, Q.lockClick, Q.grab)) { lk = atVoss2; mood = 'scared'; }
      if (tb >= Q.grab) { lk = atCam; mood = 'scared'; }
      return { lk, mood };
    };
    let lean = 0;
    if (t >= Q.grab) {
      lean = (-0.12 + wob(t * 3, 7) * 0.05) * smooth(ramp(t, Q.grab, Q.grab + 0.3));
      const fight = smooth(ramp(t, Q.grab + 0.2, Q.grab + 0.5));
      arms = { L: { ik: V3(-2.76, 1.14 + wob(t * 4, 3) * 0.04, 7.34), pole: V3(0, -1, 0), hand: 'grip', w: fight }, R: { ik: V3(-2.74, 1.11 + wob(t * 4, 4) * 0.04, 7.16), pole: V3(0, -1, 0), hand: 'grip', w: fight * 0.8 } };
    }
    E.update({ ...st, lean, look: softLook(pick, t), ...moodMix((tb) => pick(tb).mood, t), talk: talk(t, 'EMIL'), blink: blink(t, 2), arms, breath: Math.sin(t * 3.2) * (t > Q.run ? 2 : 1) });
  }

  // ---------------- Hahn
  {
    const Hh = P.HAHN;
    Hh.root.visible = t > Q.doorOpen - 0.2;
    sheetHahn.visible = Hh.root.visible && t >= Q.read + 0.15;
    const HN = [-1.82, 8.0];   // nach dem Schritt zur Tür (nimmt Leo das Blatt ab)
    const HS = [-2.78, 7.95], H0 = [-2.12, 8.02];   // HS: beim Öffnen außerhalb des Türblatt-Schwenks, dann ein Schritt vor
    const s1 = smooth(ramp(t, Q.doorOpen + 0.05, Q.doorOpen + 0.7));
    let x = lerp(HS[0], H0[0], s1), z = lerp(HS[1], H0[1], s1), ry = Math.PI / 2, arms = {}, lk = { yaw: 0, pitch: 0 };
    let walk = s1 > 0 && s1 < 1 ? { phase: s1 * Math.PI, amt: Math.sin(Math.PI * s1) * 0.45, run: 0 } : null;
    if (t > Q.S26.start + 0.2) {   // Schritt zur Tür
      const u = smooth(ramp(t, Q.S26.start + 0.2, Q.S26.start + 0.8));
      x = lerp(H0[0], HN[0], u); z = lerp(H0[1], HN[1], u);
      walk = { phase: u * Math.PI, amt: Math.sin(Math.PI * u) * 0.45, run: 0 };
    }
    if (t > Q.read + 0.15) {
      const t0 = Q.read + 0.15;
      const w = walkPath(t, t0, [HN, [-3.8, 7.6]], 1.1);
      x = w.x; z = w.z; walk = { phase: w.phase, amt: w.amt * 0.8, run: 0 };
      ry = lerpAng(lerpAng(Math.PI / 2, w.ry, smooth(ramp(t, t0 + 0.1, t0 + 0.6))), angTo(cam.position.x - x, cam.position.z - z), smooth(ramp(t, t0 + w.T - 0.2, t0 + w.T + 0.45)));
    }
    if (t > Q.S33.start + 0.4) {   // kommt näher
      const u = smooth(ramp(t, Q.S33.start + 0.4, Q.S33.start + 1.6));
      x = lerp(-3.8, -3.6, u); z = lerp(7.6, 7.9, u);
      ry = angTo(cam.position.x - x, cam.position.z - z);
      walk = { phase: u * Math.PI, amt: Math.sin(Math.PI * u) * 0.5, run: 0 };
    }
    const st = { x, z, ry, walk };
    Hh.update({ ...st, arms: {} });
    lk = lookAt(Hh, ry, cam.position.x, cam.position.y, cam.position.z);
    if (during(t, Q.S25.start - 0.2, Q.S26.start + 0.3)) lk = LK(lk, lookAt(Hh, ry, -0.4, 1.55, 7.25), smooth(ramp(t, Q.S25.start - 0.2, Q.S25.start + 0.15)) * (1 - smooth(ramp(t, Q.S26.start - 0.05, Q.S26.start + 0.3))));
    // Blatt: Übergabe aus Leos Hand, Lesen vor der Brust (B), ab S31 tiefer vor dem Bauch (C). Weltpose → Hand folgt.
    const take = smooth(ramp(t, Q.read + 0.15, Q.read + 0.7));
    const down = smooth(ramp(t, Q.S31.start + 0.1, Q.S31.start + 0.7));
    const reach = smooth(ramp(t, Q.read - 0.45, Q.read - 0.02));
    const wL = smooth(ramp(t, Q.read + 0.35, Q.read + 0.85));
    const bodyQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
    const pB = rel(st, 0.02, lerp(1.25, 1.02, down), lerp(0.33, 0.27, down));
    const qB = bodyQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lerp(0.8, 0.25, down), Math.PI, 0)));
    sheetLeo.updateWorldMatrix(true, false);
    const pA = V3(0, 0, 0), qA = new THREE.Quaternion(), sA = V3(1, 1, 1); sheetLeo.matrixWorld.decompose(pA, qA, sA);
    const pS = pA.clone().lerp(pB, take), qS = qA.clone().slerp(qB, take);
    const toW = (v) => v.clone().multiply(sA).applyQuaternion(qS).add(pS), dirW = (v) => v.clone().applyQuaternion(qS);
    const sUp = dirW(V3(0, 1, 0)), sSide = dirW(V3(1, 0, 0)), sN = dirW(V3(0, 0, 1));
    if (reach > 0) {
      const qRa = handQ(sUp, sN.y < 0 ? sN : sN.clone().negate()), qRb = handQ(sUp, sSide.clone().negate());
      arms.R = { ik: toW(V3(0, -0.125, 0).lerp(V3(0.12, -0.05, 0), take)), pole: V3(0, -1, 0), hand: mixHand(HANDS.relaxed, HANDS.grip, reach), handQ: qRa.slerp(qRb, take), w: reach, hw: reach };
    }
    if (wL > 0) arms.L = { ik: toW(V3(-0.12, -0.05, 0)), pole: V3(0, -1, 0), hand: mixHand(HANDS.relaxed, HANDS.grip, wL), handQ: handQ(sUp, sSide), w: wL, hw: wL };
    // Blick: beim Lesen aufs Blatt, beim Bildschirm wieder zu Leo
    const rd = smooth(ramp(t, Q.read + 0.3, Q.read + 0.75)) * (1 - smooth(ramp(t, Q.monitor - 0.15, Q.monitor + 0.35)));
    if (rd > 0) lk = LK(lk, { yaw: 0, pitch: 0.55 }, rd);
    // Blick zu Emil, als Voss ihn packt: Kopf nur ein Stück (Emil steht schräg hinter ihm), den Rest machen die Augen
    const ge = during(t, Q.grab - 0.3, Q.S35.end + 0.3) ? smooth(ramp(t, Q.grab - 0.3, Q.grab + 0.05)) * (1 - smooth(ramp(t, Q.S35.end - 0.05, Q.S35.end + 0.3))) : 0;
    if (ge > 0) lk = LK(lk, lookAt(Hh, ry, -2.6, 1.35, 7.3, 0.5), ge);
    if (t >= Q.S38.start + 0.5) { lk = LK(lk, lookAt(Hh, ry, cam.position.x, cam.position.y - 0.35, cam.position.z), smooth(ramp(t, Q.S38.start + 0.5, Q.S38.start + 1.0))); }
    const hahnMood = (tt) => {
      let m = 'worried';
      if (tt < Q.doorOpen + 0.3) m = 'neutral'; else if (tt < Q.S25.start) m = 'shock';
      if (tt > Q.read + 0.3 && tt < Q.monitor) m = 'shock';
      if (tt >= Q.lockClick) m = 'cold';
      if (tt >= Q.S31.start) m = 'sinister';
      return m;
    };
    Hh.update({ ...st, look: lk, ...moodMix(hahnMood, t), talk: talk(t, 'HAHN'), blink: blink(t, 4), arms, gaze: [0.7 * ge, 0], breath: Math.sin(t * 1.5) });
    // Blatt an Hahns rechtem Handgelenk hängt; Weltpose in dessen Koordinaten umrechnen
    Hh.wr.R.updateWorldMatrix(true, false);
    new THREE.Matrix4().copy(Hh.wr.R.matrixWorld).invert().multiply(new THREE.Matrix4().compose(pS, qS, sA)).decompose(sheetHahn.position, sheetHahn.quaternion, sheetHahn.scale);
  }

  // ---------------- Türen
  const od = hall.userData.door || hall.children.find((c) => c.userData?.door)?.userData.door;
  if (od) {
    const op = smooth(ramp(t, Q.doorOpen - 0.15, Q.doorOpen + 0.35)) * (1 - smooth(ramp(t, Q.lockClick - 0.35, Q.lockClick)));
    od.rotation.y = op * 1.5;
  }
  return { k, anchor };
}
function doorJolt(t) { let v = 0; for (const k of doorKnocks()) { const u = (t - k - 0.08) / 0.12; if (u > 0 && u < 1) v = Math.max(v, Math.sin(Math.PI * u)); } return v; }

// ================================================================ Zack: Gesicht und Haltung
function zackState(t) {
  const tk = talk(t, 'ZACK');
  const bl = ((t * 0.43 + 0.31) % 1) < 0.05;
  const z = { pose: 'hero', face: 'smirk', blink: bl, look: [0, 0], shadow: true };
  const r = (i) => Q['r' + i];
  if (t < Q.wake) { z.face = 'muede'; z.blink = true; z.pose = 'hero'; }
  else if (t < Q.S04.start) { z.face = t < Q.wake + 0.25 ? 'benommen' : 'staunen'; z.blink = false; z.look = [0, -3]; }
  else if (t < Q.S04.end + 0.1) { z.face = tk > 0.25 ? 'offen' : 'smirk'; z.look = [0, -3]; z.pose = 'hero'; }
  else if (during(t, r(1), r(1) + 1.1) || during(t, r(2), r(2) + 1.0) || during(t, r(3), r(3) + 1.0) || during(t, r(4), r(4) + 0.9) || during(t, r(5), r(5) + 1.1)) { z.pose = 'zeigen'; z.face = 'konzentriert'; z.ptr = -75; z.look = [0, -4]; }
  else if (during(t, Q.S05.start, Q.S06.end + 0.2)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(t, Q.S07.start - 0.1, Q.r2)) { z.face = 'oops'; z.look = [2, -1]; }
  else if (during(t, Q.noah, Q.front2)) { z.face = 'staunen'; z.look = [3, -2]; }
  else if (during(t, Q.front2, Q.r3)) { z.face = 'oops'; }
  else if (during(t, Q.look, Q.brandt)) { z.face = 'denken'; z.look = [-3, -1]; }
  else if (during(t, Q.brandt, Q.hall)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(t, Q.hall, Q.vossTurn)) { z.face = 'denken'; z.look = [2, -2]; }
  else if (during(t, Q.vossTurn, r(4))) { z.pose = 'staunen'; z.face = 'staunen'; }
  else if (during(t, Q.S21.start - 0.1, Q.door)) { z.pose = 'dash'; z.face = tk > 0.25 ? 'offen' : 'dash'; z.blink = false; }
  else if (during(t, Q.door, Q.read)) { z.face = 'staunen'; z.look = [3, -2]; }
  else if (during(t, Q.read, Q.lockClick)) { z.face = 'spaehen'; z.pose = 'spaehen'; z.look = [0, -2]; }
  else if (during(t, Q.lockClick, Q.S32.start)) { z.pose = 'staunen'; z.face = 'staunen'; }
  else if (during(t, Q.S32.start, Q.grab)) { z.face = 'staunen'; z.look = [2, -3]; }
  else if (during(t, Q.grab, Q.S38.start)) { z.face = 'oops'; z.look = [3, -1]; }
  else if (during(t, Q.S38.start, Q.tilt + 0.55)) { z.face = 'wegschauen'; z.blink = false; }
  else if (during(t, Q.tilt + 0.55, Q.end)) { z.face = t < Q.tilt + 1.05 ? 'oops' : 'smirk'; z.look = [0, -4]; z.blink = t > Q.tilt + 1.1 && t < Q.tilt + 1.18; }
  else if (t >= Q.end) { z.pose = 'zeigen'; z.ptr = -35; z.face = tk > 0.25 ? 'offen' : (t > Q.S39.end ? 'zwinkern' : 'smirk'); z.look = [2, -2]; }
  if (z.pose !== 'zeigen') delete z.ptr;
  if (!['smirk', 'zwinkern', 'staunen', 'konzentriert', 'oops', 'offen', 'benommen', 'muede'].includes(z.face)) z.blink = false;
  z.trail = z.pose === 'dash';
  return z;
}

// ================================================================ Bild
let lastFx = null;
function camDir() { return V3(0, 0, -1).applyQuaternion(cam.quaternion); }
export function frame(t) {
  const inHall = t >= Q.hall - 0.2;
  const atEnd = t >= Q.end;
  const tt = atEnd ? Math.min(t, Q.end) : t;   // am Schluss steht das Bild
  // Bewegungsunschärfe: Blickrichtung kurz vorher
  const prev = tt - 1 / 60;
  (prev >= Q.hall - 0.2 ? updateHall : updateClass)(Math.max(0, prev));
  const d0 = camDir();
  const fov0 = cam.fov;
  const res = (inHall ? updateHall : updateClass)(tt);
  const d1 = camDir();
  // Verschiebung im Bild (Pixel) aus Drehung zwischen den beiden Zeitpunkten
  const inv = cam.quaternion.clone().invert();
  const a = d0.clone().applyQuaternion(inv);
  const th = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const bx = (a.x / -a.z) / (th * cam.aspect) * (W / 2), by = (a.y / -a.z) / th * (H / 2);
  let blur = [clamp(-bx * 0.8, -60, 60), clamp(by * 0.8, -60, 60)];
  if (Math.hypot(blur[0], blur[1]) < 1.5) blur = [0, 0];
  // Übergang Klassenzimmer → Flur: durch Schwarz
  const fade = Math.max(1 - Math.abs((t - (Q.hall - 0.2)) / 0.28), 0) + (t < 0.25 ? 1 - t / 0.25 : 0);
  render(scene, cam, { t, k: res.k, vig: 0.3, grain: 0.022, fade: clamp(fade), blur: atEnd ? [0, 0] : blur, sat: 1.04, vm: vmCam });
  outCtx.setTransform(1, 0, 0, 1, 0, 0);
  outCtx.drawImage(glCanvas, 0, 0);
  // ---------------- Einblendungen
  OV.titleCard(t, 0.25, 2.9);
  const starts = [Q.r1, Q.r2, Q.r3, Q.r4, Q.r5];
  const ends = [Q.emil2 + 1.0, Q.noah + 1.2, Q.look + 1.4, Q.run + 0.9, Q.S32.end - 0.2];
  OV.rules(t, starts, ends);
  // Zack
  const zs = zackState(t);
  let an = res.anchor;
  if (atEnd) {   // Zack gleitet weich an seinen Platz auf der Schlusskarte
    const u = smooth(ramp(t, Q.end, Q.end + 0.45)), e = { x: 240, y: 1700, size: 440, rot: wob(t, 51) * 0.03 };
    an = { x: lerp(an.x, e.x, u), y: lerp(an.y, e.y, u), size: lerp(an.size, e.size, u), rot: lerp(an.rot ?? 0, e.rot, u) };
  }
  OV.endCard(t, Q.end, Q.ps, Q.fin);
  OV.drawZack({ ...zs, x: an.x, y: an.y, size: an.size, rot: an.rot });
  // Untertitel; beim Blick aufs Blatt oben, damit die Fragen lesbar bleiben. Gewechselt wird nur, wenn gerade keine Zeile steht.
  OV.subtitles(t, VO, Q, during(t, Q.S02.start - 0.1, (Q.S02.end + 0.2 + Q.S03.start - 0.04) / 2) ? 330 : 1150);
}
export async function prepare(t) {
  frame(t);
  if (OV.hasPending()) await OV.loadPending();
}

// ================================================================ Geräusche (für audio/mix.py)
function buildEvents() {
  const ev = [];
  const add = (type, t, extra = {}) => ev.push({ type, t: +t.toFixed(3), ...extra });
  add('stamp', 0.6);
  for (let s = 0.8; s < Q.hall - 0.4; s += 1.0) add('clock', s);
  add('lock', Q.S01.end - 0.25);
  add('whoosh', Q.sheet - 0.05);
  add('whoosh', Q.emil1 - 0.1); add('whoosh', Q.emil2 - 0.1); add('whoosh', Q.front1 - 0.1);
  for (let i = 1; i <= 5; i++) { add('card', Q['r' + i] + 0.02); add('scribble', Q['r' + i] + 0.1, { dur: 0.9 }); }
  add('chair', Q.noah - 0.1, { soft: true });
  for (let s = Q.S09.start - 2.9; s < Q.S09.start - 0.3; s += 0.34) add('step', s, { soft: true });
  { const X = exitTimes();
    add('chair', X.tn - 0.3);
    for (let s = X.tv + 0.1; s < X.crossN + 0.3; s += 0.29) add('step', s, { soft: true });
    add('lock', X.crossV - 0.7, { soft: true }); add('door', X.crossV - 0.5); add('slam', X.crossN + 0.58, { soft: true }); }
  add('chair', Q.window + 0.05); add('whoosh', Q.window);
  for (const d of [0.42, 0.7]) add('step', Q.window + d, { soft: true });          // zwei Schritte zum Fenster
  add('vandoor', Q.window + 0.05, { out: true });
  add('slam', Q.van + 1.33, { out: true }); add('boom', Q.van + 1.33, { soft: true });   // Tür zu, Noah ist drin
  knockTimes().forEach((k) => add('glass', k + 0.08));
  add('whoosh', Q.front2 - 0.1);
  for (const d of [0.12, 0.36]) add('step', Q.sitDown + d, { soft: true });        // zurück zum Platz
  add('chair', Q.sitDown + 0.5);
  add('whoosh', Q.look + 0.45); add('boom', Q.look + 1.7, { soft: true });          // Zoom: drüben ganz normaler Unterricht
  for (let s = Q.sitDown + 0.5; s < Q.brandt - 0.6; s += 0.4) add('step', s, { soft: true, heel: true });
  add('door', Q.S17.start - 0.6);
  // Flur
  for (let s = Q.hall - 0.2; s < Q.vossTurn + 0.2; s += 0.42) add('step', s, { soft: true });
  add('gun', Q.vossTurn + 0.3);                      // Klicken, wenn die Pistole aus dem Sakko kommt (vor dem Wort)
  add('sting', Q.vossTurn + 0.03);                   // Akzent auf das Umdrehen, nicht auf das Wort
  add('whoosh', Q.run);
  for (let s = Q.run + 0.2; s < Q.door - 0.1; s += 0.17) add('step', s);
  doorKnocks().forEach((k) => add('knock', k + 0.07));
  add('door', Q.doorOpen - 0.1);
  for (const d of [0.22, 0.52]) add('step', Q.doorOpen + d, { soft: true, carpet: true });   // Hahn tritt aus dem Büro vor
  add('paper', Q.read + 0.12);
  // Büro (Teppich): Leo geht hinein, Hahn zurück zum Schreibtisch, später Voss
  for (let s = Q.read + 0.45; s < Q.read + 2.5; s += 0.46) add('step', s, { soft: true, carpet: s > Q.read + 1.0 });
  for (let s = Q.read + 0.5; s < Q.read + 2.2; s += 0.5) add('step', s + 0.2, { soft: true, carpet: true });
  for (let s = Q.lockClick - 1.85; s < Q.lockClick - 0.4; s += 0.36) add('step', s, { soft: true, carpet: s > Q.lockClick - 1.2 });
  add('glint', Q.monitor + 0.2);
  add('slam', Q.lockClick - 0.03, { soft: true }); add('lock', Q.lockClick + 0.12);
  add('whoosh', Q.lockClick - 0.05);
  for (let s = Q.r5; s < Q.S33.end; s += 0.8) add('heart', s);
  const lw = OV.lineWords(VO, Q, 'S33'); const lebt = lw.find((w) => w.w.startsWith('lebt')); if (lebt) add('boom', lebt.t - 0.03);
  add('grab', Q.grab + 0.15);
  add('sting', Q.tilt + 0.5);
  add('boom', Q.end - 0.1, { soft: true });
  add('card', Q.ps);
  add('stamp', Q.fin - 0.8);
  const protect = OV.lineWords(VO, Q, 'S39').filter((w) => /^zack/i.test(w.w)).map((w) => w.t);
  return { total: Q.total, events: ev.sort((a, b) => a.t - b.t), lines: Object.keys(VO).map((id) => ({ id, spk: VO[id].spk, start: +Q[id].start.toFixed(3) })), protect, cues: Object.fromEntries(Object.entries(Q).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(3)])) };
}
