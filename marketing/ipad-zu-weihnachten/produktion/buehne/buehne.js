// Die Bühne: zeichnet das Bild zur Sekunde t. Alle Zeiten kommen aus dem Zeitplan (daten/zeitplan-*.json),
// deshalb passt sich jede Szene von allein an, wenn eine Stimme länger oder kürzer ist als gedacht.
import { clamp, lerp, prog, easeOutCubic, easeInCubic, easeInOutCubic, easeOutBack, easeOutQuint, rng, makeCanvas, loadImage } from './werkzeug.js';
import * as R from './requisiten.js';
import { plane as planeStriche, zeichne as zeichneStriche, zeichneAlle, bewege, rahmen } from './handschrift.js';
import { zackBild, zeichneZack, dekoSVG } from './zack-figur.js';
const { F, PAD, PM, DISPLAY, HAND } = R;
const W = 1080, H = 1920;
const TEXT = 'IWText';

let P, Z, S, D; // Zeitplan, Zeilen nach Id, Szenen nach Name, vorgezeichnete Teile
const wt = (id, i) => Z[id].worte[i].t0;
const we = (id, i) => Z[id].worte[i].t1;

// ================================================================ Vorbereitung
export async function vorbereiten(plan, schrift) {
  P = plan;
  Z = Object.fromEntries(plan.zeilen.map((z) => [z.id, z]));
  S = Object.fromEntries(plan.zeilen.map((z) => [z.szene, z]));
  D = {
    holz: R.holz(), griff: R.handGriff(), stift: R.handStift(), tipp: R.handTipp(),
    zweigL: R.zweig(430, 1, [[0.42, 44, 36, F.rot, '#ff9a94'], [0.74, -26, 28, F.gelb, '#fff1b8']]),
    zweigR: R.zweig(360, 5, [[0.5, 30, 32, F.gelb, '#fff1b8']]),
    tellerVoll: R.teller(true), tellerLeer: R.teller(false), tasse: R.tasse(), schleife: R.schleife(),
    zettel: R.zettel(['Morgen', 'Schule!']), vorlagen: R.vorlagen(), fleiss: R.fleiss(),
    logo: await loadImage('/repo/icon.svg'),
  };
  // Geschenk als fertiges Bild (Papier, Band, Falten), wird beim Aufreißen in zwei Hälften gezeigt
  D.geschenk = geschenk();
  D.schrift = schrift;
  blattVorbereiten(schrift);
  krakelVorbereiten(schrift);
  abcVorbereiten(schrift);
  const hallo = schrift.hallo; const hr = rahmen(hallo);
  D.hallo = { plan: planeStriche(hallo, { lift: 0.2 }), b: hr.w, x0: hr.x0 };
  D.zack = {};
  for (const pose of ['hero', 'staunen', 'schlafen', 'denken', 'gaehnen', 'zeigen', 'winken', 'cool', 'jubeln', 'dash']) {
    D.zack[pose] = await zackBild({ pose, px: 720 });
    D.zack[pose + '_zu'] = await zackBild({ pose, px: 720, blink: true });
  }
  D.zack.schreibt = await zackBild({ pose: 'hero', face: 'konzentriert', px: 720, rot: 0, ohneDeko: true });
  D.zack.spricht = await zackBild({ pose: 'hero', face: 'begeistert', px: 720 });
  const zzz = (svg) => loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  D.zack.schlafen_hell = await zzz(dekoSVG('schlafen', 720, '#ffffff'));
  D.zack.staunen_hell = await zzz(dekoSVG('staunen', 720, '#ffffff'));
  // Lichtschein für Lampe und Lichterkette
  D.schein = makeCanvas(256, 256); { const g = D.schein.getContext('2d'), v = g.createRadialGradient(128, 128, 0, 128, 128, 128); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.35, 'rgba(255,255,255,.38)'); v.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = v; g.fillRect(0, 0, 256, 256); }
  D.vignette = makeCanvas(W, H); { const g = D.vignette.getContext('2d'), v = g.createRadialGradient(PM.x, 960, 620, PM.x, 960, 1330); v.addColorStop(0, 'rgba(40,16,6,0)'); v.addColorStop(1, 'rgba(40,16,6,.55)'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
  D.nacht = makeCanvas(W, H); { // Abend: alles dunkelblau, in der Mitte der Lichtkegel der Lampe
    const g = D.nacht.getContext('2d'), v = g.createRadialGradient(600, 900, 180, 560, 960, 1180);
    v.addColorStop(0, '#fff3dc'); v.addColorStop(0.42, '#f2cfa2'); v.addColorStop(0.72, '#8d7f9e'); v.addColorStop(1, '#3c4478'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
  D.koerner = koerner();
}

// ================================================================ Kamera, Licht, Schreibtisch
const szeneBei = (t) => { let z = P.zeilen[0]; for (const q of P.zeilen) if (t >= q.s0) z = q; return z; };
const WECHSEL = ['akku', 'vorlagen', 'krakel', 'alphabet']; // hier springt der Tag um
function wackeln(t, t0, dauer, staerke) { if (t < t0 || t > t0 + dauer) return [0, 0]; const k = (1 - (t - t0) / dauer) ** 2 * staerke; return [Math.sin(t * 97) * k, Math.cos(t * 83 + 1) * k]; }

function kameraWerte(t) {
  const z = szeneBei(t), k = prog(t, z.s0, z.s1);
  let s = 1 + 0.022 * k, dx = 0, dy = 0, rot = 0;
  if (WECHSEL.includes(z.szene)) s += 0.09 * (1 - easeOutQuint(prog(t, z.s0, z.s0 + 0.45)));
  if (z.szene === 'geschenk') { s = 1 + 0.05 * easeInOutCubic(k); rot = Math.sin(t * 2.2) * 0.004; }
  if (z.szene === 'schreiben') s = 1.022 + 0.013 * easeInOutCubic(prog(t, z.s0, z.s0 + 1.2));
  if (z.szene === 'zack') s = 1.035 + 0.025 * easeOutQuint(prog(t, Z.Z9.t0, Z.Z9.t0 + 0.25)) - 0.015 * prog(t, Z.Z9.t0 + 0.25, z.s1);
  for (const [t0, d, a] of STOESSE()) { const [x, y] = wackeln(t, t0, d, a); dx += x; dy += y; }
  return { s, dx, dy, rot };
}
function kamera(ctx, t) { const { s, dx, dy, rot } = kameraWerte(t); ctx.translate(PM.x + dx, PM.y + dy); ctx.rotate(rot); ctx.scale(s, s); ctx.translate(-PM.x, -PM.y); }
const STOESSE = () => [
  [riss(), 0.35, 14], ...tipps().map((x) => [x + 0.02, 0.16, 5]), [stickerZeit() + 0.1, 0.3, 16], [wt('Z9', 0) + 0.02, 0.45, 20],
];

function lichterkette(ctx, t, hell = 1) {
  const punkte = []; for (let i = 0; i <= 11; i++) { const x = -20 + i * 102; punkte.push([x, 62 + Math.sin(i * 1.15) * 26 + (i % 2) * 18]); }
  ctx.strokeStyle = '#24452f'; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.beginPath();
  punkte.forEach(([x, y], i) => { if (!i) ctx.moveTo(x, y); else { const [a, b] = punkte[i - 1]; ctx.quadraticCurveTo((a + x) / 2, (b + y) / 2 + 34, x, y); } }); ctx.stroke();
  const farben = ['#ffcf5a', '#ff7a6b', '#7fd6a0', '#8fb0ff'];
  punkte.forEach(([x, y], i) => {
    const f = farben[i % 4], a = (0.55 + 0.45 * Math.sin(t * 3.1 + i * 1.9)) * Math.min(1, hell), nacht = Math.max(0, hell - 1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.16 + 0.34 * a + nacht * 0.4; const r = 95 + nacht * 70; ctx.drawImage(faerbe(f), x - r, y + 20 - r, r * 2, r * 2); ctx.restore();
    ctx.save(); ctx.translate(x, y + 18); ctx.rotate(Math.sin(i * 2.3) * 0.5);
    R.flaeche(ctx, R.box(-9, -26, 18, 16, 4), '#24452f', F.tinte, 3); const b = new Path2D(); b.ellipse(0, 6, 14, 20, 0, 0, 7); R.flaeche(ctx, b, f, F.tinte, 4);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.45 * a})`; ctx.beginPath(); ctx.ellipse(-4, 0, 4.5, 8, 0.2, 0, 7); ctx.fill(); ctx.restore();
  });
}
const farbScheine = {};
function faerbe(f) { if (!farbScheine[f]) { const c = makeCanvas(256, 256), g = c.getContext('2d'); g.drawImage(D.schein, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = f; g.fillRect(0, 0, 256, 256); farbScheine[f] = c; } return farbScheine[f]; }

/** Lichtstrahlen beim Auspacken: liegen auf dem Holz, unter Zweigen, Teller und iPad */
function strahlen(ctx, z, t) {
  const st = prog(t, riss() + 0.18, riss() + 0.55); if (st <= 0) return;
  ctx.save(); ctx.translate(PM.x, PM.y); ctx.rotate(t * 0.22); ctx.globalAlpha = 0.55 * st * (1 - 0.35 * prog(t, 1.6, z.s1));
  ctx.fillStyle = '#ffe9a6'; for (let i = 0; i < 14; i++) { ctx.rotate((Math.PI * 2) / 14); ctx.beginPath(); ctx.moveTo(-26, -200); ctx.lineTo(26, -200); ctx.lineTo(120, -1500); ctx.lineTo(-120, -1500); ctx.fill(); } ctx.restore();
}
function schreibtisch(ctx, z, t) {
  ctx.drawImage(D.holz, -140, -140);
  if (z.szene === 'geschenk') strahlen(ctx, z, t);
  const n = z.szene;
  const weihnacht = ['geschenk', 'akku'].includes(n), tag2 = ['vorlagen', 'leer'].includes(n), abend = ['alphabet', 'text', 'schreiben', 'zack'].includes(n);
  ctx.save(); ctx.translate(-70, 330); ctx.rotate(0.62); ctx.drawImage(D.zweigL, -60, -170); ctx.restore();
  if (weihnacht || tag2) { ctx.save(); ctx.translate(1120, 385); ctx.rotate(2.5); ctx.drawImage(D.zweigR, -60, -170); ctx.restore(); }
  if (weihnacht) ctx.drawImage(D.tellerVoll, 905, 1530, 330, 330);
  if (tag2) { ctx.drawImage(D.tellerLeer, 905, 1530, 330, 330); ctx.drawImage(D.tasse, -72, 700, 260, 221); }
  if (n === 'krakel') { ctx.drawImage(D.tasse, -72, 700, 260, 221); }
  if (abend) { ctx.save(); ctx.translate(4, 650); ctx.rotate(-0.06); ctx.drawImage(D.zettel, 0, 0, 176, 166); ctx.restore(); ctx.drawImage(D.tasse, 925, 505, 290, 246); }
  if (!abend) lichterkette(ctx, t, 0.8);
}

// ================================================================ Z1: Geschenk
const GP = { x: 146, y: 466, w: 808, h: 1068 };
function geschenk() {
  const c = makeCanvas(GP.w + 40, GP.h + 40), g = c.getContext('2d'); g.translate(20, 20);
  R.flaeche(g, R.box(0, 0, GP.w, GP.h, 26), F.rot, F.tinte, 6);
  g.save(); g.clip(R.box(0, 0, GP.w, GP.h, 26)); g.drawImage(R.papierMuster(GP.w, GP.h), 0, 0);
  g.strokeStyle = 'rgba(110,14,26,.35)'; g.lineWidth = 5; for (const [a, b, c1, d] of [[0, 0, 120, 150], [GP.w, 0, GP.w - 120, 150], [0, GP.h, 120, GP.h - 150], [GP.w, GP.h, GP.w - 120, GP.h - 150]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c1, d); g.stroke(); }
  g.fillStyle = 'rgba(120,16,28,.22)'; g.fillRect(GP.w - 34, 0, 34, GP.h); g.fillRect(0, GP.h - 34, GP.w, 34); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 0, 16, GP.h); g.fillRect(0, 0, GP.w, 16);
  g.restore();
  return c;
}
const RISS = (() => { const r = rng(21), p = []; for (let y = -30, i = 0; y <= GP.h + 30; y += 46, i++) p.push([(i % 2 ? 1 : -1) * (10 + r() * 26) + Math.sin(y / 150) * 16, y]); return p; })();
const riss = () => 0.42;
function geschenkSzene(ctx, t) {
  const t0 = riss(), z = S.geschenk;
  const zug = easeOutCubic(prog(t, 0.12, t0)); // erst ziehen die Hände ein Stück
  const k = easeInCubic(prog(t, t0, t0 + 0.42)) * 0.62 + easeOutCubic(prog(t, t0, t0 + 0.5)) * 0.38;
  const an = prog(t, t0 + 0.28, t0 + 0.5);
  // Hände: ziehen das Papier auseinander, kommen zurück und halten das iPad unten fest
  const zurueck = easeOutBack(prog(t, t0 + 0.5, t0 + 0.92), 1.1), ruck = Math.sin(prog(t, t0 + 1.0, t0 + 1.9) * Math.PI * 4) * 5;
  const haende = (teil) => { for (const m of [-1, 1]) {
    const o = { spiegel: m < 0, k: 0.92 }, bild = D.griff[teil];
    if (t < t0 + 0.5) { const w = zug * 12 + k * 900; R.hand(ctx, bild, PM.x + m * (GP.w / 2 - 44 + w), 1472 + k * 300, { ...o, rot: k * 0.25 }); } else R.hand(ctx, bild, PM.x + m * (PAD.w / 2 - 30), 1478 + (1 - zurueck) * 640 + ruck, o);
  } };
  haende('unten');
  const hub = 1 + 0.045 * Math.sin(Math.PI * prog(t, t0 + 0.1, t0 + 0.62));
  ctx.save(); ctx.translate(PM.x, PM.y); ctx.scale(hub, hub); ctx.translate(-PM.x, -PM.y);
  R.ipad(ctx, (g, w, h) => {
    if (an <= 0) { g.fillStyle = '#10141f'; g.fillRect(0, 0, w, h); return; }
    hintergrund(g, w, h);
    const s = 118, p = prog(t, t0 + 0.42, t0 + 1.3);
    zeichneStriche(g, D.hallo.plan, easeInOutCubic(p), { k: s, x: w / 2 - (D.hallo.x0 + D.hallo.b / 2) * s, y: h * 0.5, breite: 15, farbe: '#ffffff' });
    g.fillStyle = `rgba(255,255,255,${(1 - an) * 0.95})`; g.fillRect(0, 0, w, h);
    glanz(g, w, h, prog(t, t0 + 0.75, t0 + 1.45));
  });
  ctx.restore();
  if (t >= t0 + 0.5) haende('oben');
  // Papierhälften
  if (k < 1) for (const m of [-1, 1]) {
    ctx.save();
    ctx.translate(PM.x + m * (zug * 12 + k * 1050), PM.y + k * 90); ctx.rotate(m * (zug * 0.012 + k * 0.34)); ctx.translate(-PM.x, -PM.y);
    const kante = new Path2D(); RISS.forEach(([x, y]) => kante.lineTo(PM.x + x, GP.y + y)); const halb = new Path2D(kante);
    halb.lineTo(PM.x + m * 700, GP.y + GP.h + 60); halb.lineTo(PM.x + m * 700, GP.y - 60); halb.closePath();
    ctx.save(); ctx.clip(halb); ctx.drawImage(D.geschenk, GP.x - 20, GP.y - 20);
    // Band
    const band = (x, y, w, h) => { R.flaeche(ctx, R.box(x, y, w, h, 2), F.gelb, F.tinte, 5); };
    ctx.save(); ctx.clip(R.box(GP.x - 6, GP.y - 6, GP.w + 12, GP.h + 12, 28)); band(GP.x - 20, 846, GP.w + 40, 74); band(PM.x - 37, GP.y - 20, 74, GP.h + 40); ctx.restore();
    if (t > 0.12) { ctx.lineWidth = 26; ctx.strokeStyle = '#fff6ea'; ctx.lineJoin = 'round'; ctx.globalAlpha = zug; ctx.stroke(kante); ctx.globalAlpha = 1; }
    ctx.restore();
    ctx.restore();
  }
  if (t < t0 + 0.5) haende('oben');
  // Schleife fliegt nach oben weg
  const f = prog(t, t0 - 0.04, t0 + 0.5);
  if (f < 1) { const s = 0.94 + easeInCubic(f) * 1.6; ctx.save(); ctx.translate(PM.x + f * 90, 880 - easeInOutCubic(f) * 1500); ctx.rotate(f * 1.1 + Math.sin(t * 9) * 0.015); ctx.scale(s, s); ctx.drawImage(D.schleife, -260, -180); ctx.restore(); }
  // Papierfetzen
  if (t > t0) for (const q of D.koerner.slice(0, 34)) {
    const a = t - t0 - q.d * 0.12; if (a < 0 || a > 1.5) continue;
    ctx.save(); ctx.translate(PM.x + q.vx * a * 1.1, 900 + q.y0 + q.vy * a + 900 * a * a); ctx.rotate(q.r + q.w * a); ctx.scale(1, Math.cos(q.w * a * 1.4)); ctx.globalAlpha = 1 - prog(a, 1.1, 1.5);
    R.flaeche(ctx, new Path2D(`M${-q.g} ${-q.g * 0.6} L${q.g * 0.7} ${-q.g} L${q.g} ${q.g * 0.5} L${-q.g * 0.5} ${q.g}Z`), q.i % 4 === 0 ? F.creme : q.i % 4 === 1 ? F.gelb : F.rot, F.tinte, 4); ctx.restore();
  }
  funkeln(ctx, t, t0 + 0.35, z.s1);
}
function koerner() { const r = rng(77); return Array.from({ length: 90 }, (_, i) => ({ i, vx: (r() - 0.5) * 1500, vy: -900 * r() - 160, y0: (r() - 0.5) * 420, r: r() * 6, w: (r() - 0.5) * 16, g: 14 + r() * 20, d: r() })); }
function funkeln(ctx, t, a, b) {
  if (t < a || t > b) return;
  const orte = [[150, 560, 0], [968, 640, 0.3], [128, 1010, 0.55], [990, 1040, 0.15], [930, 470, 0.7], [205, 470, 0.45]];
  for (const [x, y, v] of orte) { const p = ((t - a) * 1.05 + v) % 1, s = Math.sin(p * Math.PI) * prog(t, a, a + 0.2); ctx.save(); ctx.translate(x, y); ctx.rotate(p * 0.6); ctx.scale(s, s); const q = R.stern(4, 34, 9); R.flaeche(ctx, q, '#fff7d6', F.tinte, 4); ctx.restore(); }
}

// ================================================================ Bildschirminhalte
function hintergrund(g, w, h) { // Sperrbildschirm: flache Winterhügel
  g.fillStyle = '#3f63d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#5f82ea'; g.beginPath(); g.arc(w * 0.88, h * 0.08, 190, 0, 7); g.fill(); g.fillStyle = '#ffe9a6'; g.beginPath(); g.arc(w * 0.88, h * 0.08, 58, 0, 7); g.fill();
  const welle = (y, a, f, ph) => { g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 12; x += 12) g.lineTo(x, y + Math.sin(x / 130 + ph) * a); g.lineTo(w, h); g.closePath(); g.fillStyle = f; g.fill(); };
  welle(h * 0.7, 44, '#2b4acb', 0.4); welle(h * 0.8, 38, '#2139a8', 2.1); welle(h * 0.9, 26, '#1b2e86', 4);
}
function glanz(g, w, h, k) { if (k <= 0 || k >= 1) return; g.save(); g.translate(lerp(-420, w + 420, easeInOutCubic(k)), h / 2); g.rotate(0.38); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-90, -h, 180, h * 2); g.fillRect(120, -h, 46, h * 2); g.restore(); }
function akkuSymbol(g, x, y, w, fuell, farbe, rand) { const h = w * 0.48; g.lineWidth = w * 0.06; g.strokeStyle = rand; g.stroke(R.box(x, y, w, h, h * 0.28)); g.fillStyle = rand; g.fill(R.box(x + w + w * 0.05, y + h * 0.3, w * 0.07, h * 0.4, w * 0.03)); g.fillStyle = farbe; const m = w * 0.075; if (fuell > 0) g.fill(R.box(x + m, y + m, (w - 2 * m) * fuell, h - 2 * m, h * 0.13)); }

// ---------------------------------------------------------------- Z2: Akku leer
const aus = () => wt('Z2', 2) - 0.06;
const tipps = () => { const a = aus(), e = S.akku.s1; const d = Math.min(0.27, (e - a - 0.32) / 3); return [0, 1, 2].map((i) => a + 0.32 + i * d); };
function akkuSzene(ctx, t) {
  const a = aus(), z = S.akku;
  R.ipad(ctx, (g, w, h) => {
    g.fillStyle = '#05070c'; g.fillRect(0, 0, w, h);
    const k = prog(t, a, a + 0.16);
    if (k < 1) {
      g.save(); g.translate(w / 2, h / 2); g.scale(1, 1 - easeInCubic(k)); g.translate(-w / 2, -h / 2);
      hintergrund(g, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `600 176px ${TEXT}`; g.letterSpacing = '-4px'; g.fillText('21:47', w / 2, 330); g.letterSpacing = '0px'; g.font = `600 40px ${TEXT}`; g.fillText('Freitag, 25. Dezember', w / 2, 168);
      const p = 1 + 0.06 * Math.sin(t * 16); g.save(); g.translate(w / 2, 560); g.scale(p, p); g.fillStyle = 'rgba(10,14,30,.55)'; g.fill(R.box(-170, -62, 340, 124, 62)); akkuSymbol(g, -128, -30, 118, 0.07, '#ff5a52', '#fff'); g.fillStyle = '#fff'; g.font = `900 72px ${DISPLAY}`; g.textAlign = 'left'; g.fillText('1 %', 22, 26); g.restore();
      g.restore();
      if (k > 0) { g.fillStyle = `rgba(255,255,255,${k})`; g.fillRect(0, h / 2 - 3, w, 6); }
    } else {
      const r = Math.max(0, prog(t, a + 0.16, a + 0.3)); g.globalAlpha = r;
      const blink = Math.floor((t - a) / 0.36) % 2 === 0;
      akkuSymbol(g, w / 2 - 160, h * 0.42 - 72, 300, blink ? 0.09 : 0, '#ff3d3d', '#e9ecf5'); g.globalAlpha = 1;
      g.fillStyle = 'rgba(255,255,255,.045)'; g.beginPath(); g.moveTo(w * 0.62, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.5); g.lineTo(w * 0.2, h); g.lineTo(0, h); g.closePath(); g.fill();
    }
  });
  const T = tipps(), kommt = easeOutCubic(prog(t, a + 0.02, T[0] - 0.05)), x = 640, y = 1160;
  for (const q of T) { const k = prog(t, q, q + 0.34); if (k > 0 && k < 1) { ctx.save(); ctx.globalAlpha = (1 - k) * 0.85; ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 6, y - 4, 24 + k * 74, 0, 7); ctx.stroke(); ctx.restore(); } }
  if (kommt > 0) { let d = 0; for (const q of T) d += Math.sin(Math.PI * prog(t, q - 0.09, q + 0.09)); const auf = 26 * (1 - clamp(d)); R.hand(ctx, D.tipp, x + auf + (1 - kommt) * 520, y + auf + (1 - kommt) * 700, { k: 0.86 }); }
}

// ---------------------------------------------------------------- Z3 und Z4: Vorlagen, leere Seite
const ZAEHL = () => [Math.min(wt('Z3', 2) - 0.12, S.vorlagen.s0 + 0.62), Math.max(we('Z3', 4) - 0.02, S.vorlagen.s0 + 1.55)];
const vorlageNr = (t) => { const [a, b] = ZAEHL(); return Math.floor(clamp(1 + 39 * prog(t, a, b) ** 1.25, 0, 40)) * (t >= a ? 1 : 0); };
const KARTEN = (() => { const r = rng(14); return Array.from({ length: 40 }, (_, i) => { const ring = i / 40; return { x: PM.x + (r() - 0.5) * lerp(420, 860, ring), y: 940 + (r() - 0.5) * lerp(520, 900, ring), rot: (r() - 0.5) * 0.9, k: 0.98 + r() * 0.2, v: (i * 5 + Math.floor(i / 12)) % 12, vx: (r() - 0.5), vy: r() }; }); })();
function ladenSeite(g, w, h, t) {
  g.fillStyle = '#eef1f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w, 112); g.fillStyle = F.tinte; g.font = `900 52px ${DISPLAY}`; g.textAlign = 'left'; g.fillText('Vorlagen', 40, 76);
  g.fillStyle = '#d9deea'; g.fillRect(0, 110, w, 3);
  for (let i = 0; i < 6; i++) { const x = 130 + (i % 3) * 215, y = 306 + Math.floor(i / 3) * 372; R.vorlage(g, D.vorlagen[i], x, y, 0, 0.78); g.fillStyle = F.blau; g.fill(R.box(x - 78, y + 136, 156, 50, 25)); g.fillStyle = '#fff'; g.font = `900 27px ${DISPLAY}`; g.textAlign = 'center'; g.fillText('LADEN', x, y + 171); }
  void t;
}
function vorlagenSzene(ctx, t) {
  const n = vorlageNr(t), [a, b] = ZAEHL();
  R.ipad(ctx, (g, w, h) => ladenSeite(g, w, h, t));
  KARTEN.slice(0, n).forEach((c, i) => { const ti = a + (b - a) * ((i / 39) ** (1 / 1.25)); const k = easeOutBack(clamp((t - ti) / 0.17), 1.5); R.vorlage(ctx, D.vorlagen[c.v], lerp(PM.x, c.x, clamp(k)), lerp(1080, c.y, clamp(k)), c.rot * k, c.k * lerp(0.25, 1, k)); });
  // schneller Finger
  const x = 690, y = 1190, tk = Math.abs(Math.sin((t - a) * 15)), weg = prog(t, b - 0.02, b + 0.2);
  R.hand(ctx, D.tipp, x + 30 * tk + weg * 420, y + 30 * tk + weg * 700 + (1 - easeOutCubic(prog(t, S.vorlagen.s0, S.vorlagen.s0 + 0.3))) * 500, { k: 0.86 });
  if (n > 0) zaehler(ctx, t, n, b);
}
function zaehler(ctx, t, n, b) {
  const p = 1 + 0.07 * Math.abs(Math.sin(t * 26)) * (n < 40 ? 1 : 0) + 0.22 * (1 - easeOutCubic(prog(t, b, b + 0.28))) * (n >= 40 ? 1 : 0);
  ctx.save(); ctx.translate(PM.x, 900); ctx.scale(p, p); ctx.rotate(-0.05); const k = new Path2D(); k.arc(0, 0, 132, 0, 7);
  ctx.shadowColor = 'rgba(30,10,10,.45)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14; ctx.fillStyle = F.tinte; ctx.beginPath(); ctx.arc(0, 0, 139, 0, 7); ctx.fill(); ctx.shadowColor = 'transparent';
  R.flaeche(ctx, k, F.rot, '#fff', 5); ctx.fillStyle = '#fff'; ctx.font = `900 142px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '-5px'; ctx.fillText(String(n), -2, 8); ctx.letterSpacing = '0px'; ctx.textBaseline = 'alphabetic'; ctx.restore();
}
function leerSzene(ctx, t) {
  const z = S.leer, k = prog(t, z.s0, z.s0 + 0.36);
  R.ipad(ctx, (g, w, h) => {
    leereSeite(g, w, h, 'Neue Notiz'); const an = Math.floor((t - z.s0) / 0.4) % 2 === 0; if (an) { g.fillStyle = F.blau; g.fill(R.box(62, 196, 8, 84, 4)); }
    const m = easeOutBack(prog(t, wt('Z4', 1) - 0.05, wt('Z4', 1) + 0.22), 1.8); if (m > 0) { g.save(); g.translate(w / 2, 560); g.scale(m, m); g.fillStyle = '#e6eaf4'; g.fill(R.box(-190, -62, 380, 124, 62)); g.fillStyle = F.tinte; g.font = `900 62px ${DISPLAY}`; g.textAlign = 'center'; g.fillText('0 Wörter', 0, 22); g.restore(); }
  });
  if (k < 1) KARTEN.forEach((c, i) => { const q = easeInCubic(prog(t, z.s0 + (i % 7) * 0.012, z.s0 + 0.28 + (i % 7) * 0.012)); if (q >= 1) return; const dx = c.x - PM.x, dy = c.y - 960; const l = Math.hypot(dx, dy) || 1; R.vorlage(ctx, D.vorlagen[c.v], c.x + (dx / l + c.vx * 0.5) * q * 1500, c.y + (dy / l) * q * 1600, c.rot + q * 3 * (c.vx > 0 ? 1 : -1), c.k); });
}
function leiste(g, w, titel, adresse) { // obere Leiste im Bildschirm
  g.fillStyle = '#f3f5fa'; g.fillRect(0, 0, w, 96); g.fillStyle = '#d5dae6'; g.fillRect(0, 94, w, 3);
  if (adresse) { g.fillStyle = '#fff'; g.fill(R.box(70, 18, w - 140, 60, 30)); g.lineWidth = 2.5; g.strokeStyle = '#d5dae6'; g.stroke(R.box(70, 18, w - 140, 60, 30)); g.drawImage(D.logo, 88, 28, 40, 40); g.fillStyle = F.tinte; g.font = `600 32px ${TEXT}`; g.textAlign = 'center'; g.fillText('deinehandschrift.com', w / 2 + 14, 59); } else { g.fillStyle = F.tinte; g.font = `600 36px ${TEXT}`; g.textAlign = 'center'; g.fillText(titel, w / 2, 60); }
}
function leereSeite(g, w, h, titel) { g.fillStyle = F.schirm; g.fillRect(0, 0, w, h); linien(g, w, h, 282, 116); leiste(g, w, titel, false); }
function linien(g, w, h, y0, abstand) { g.fillStyle = '#c7d3ea'; for (let y = y0; y < h; y += abstand) g.fillRect(0, y, w, 3); }

// ---------------------------------------------------------------- Z5: Krakelschrift
const stickerZeit = () => wt('Z5', 5) - 0.02;
function krakelVorbereiten(schrift) {
  const r = rng(9); let x = 26; const st = [];
  // Jeder Buchstabe eigensinnig: mal groß, mal klein, schief, neben der Linie; am Rand wird es eng
  const plan = [[1.42, -0.10, 6], [1.62, 0.12, 14], [1.42, -0.14, -14], [1.78, 0.10, 12], [1.36, -0.16, -8], [1.34, 0.12, 18], [1.34, -0.08, 2], [0.92, 0.18, 34], [0.86, 0.34, 78]];
  schrift.regenwald.forEach(({ striche }, i) => {
    const [k, rot, dy] = plan[i], s = 108 * k, b = rahmen(striche); const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const q of striche) { const m = q.slice(); const f1 = r() * 6, f2 = r() * 6; for (let j = 0; j < q.length; j += 3) { const u = (q[j] - b.x0) * s + Math.sin(j * 0.16 + f1) * 3.6, v = q[j + 1] * s + Math.cos(j * 0.13 + f2) * 4.2; m[j] = x + u * cs - v * sn; m[j + 1] = 398 + dy + u * sn + v * cs; } st.push(m); }
    x += b.w * s + (i > 6 ? 8 : 17);
  });
  const br = rahmen(st), fx = 634 / br.w, fy = Math.min(1, fx * 1.28); // auf die Blattbreite stauchen, wie wenn der Platz ausgeht
  const eng = st.map((q) => q.map((v, j) => (j % 3 === 0 ? 28 + (v - br.x0) * fx : j % 3 === 1 ? 398 + (v - 398) * fy : v)));
  D.krakel = { plan: planeStriche(eng, { lift: 0.22 }) };
}
function krakelSzene(ctx, t) {
  const z = S.krakel, a = z.s0 + 0.18, b = Math.max(wt('Z5', 4) + 0.02, z.s0 + 1.45), p = prog(t, a, b); let spitze = null;
  R.ipad(ctx, (g, w, h) => {
    leereSeite(g, w, h, 'Meine erste Notiz'); g.save();
    spitze = zeichneStriche(g, D.krakel.plan, p, { k: 1, x: 0, y: 0, breite: 13, farbe: '#33415f' }); g.restore();
  });
  const weg = easeInCubic(prog(t, b + 0.02, b + 0.34));
  if (spitze && weg < 1) R.hand(ctx, D.stift, PAD.sx + spitze.x + weg * 560, PAD.sy + spitze.y + weg * 760 - (spitze.schreibt ? 0 : 5), { k: 0.86 });
  const s0 = stickerZeit(), k = prog(t, s0 - 0.13, s0 + 0.1);
  if (k > 0) { const s = lerp(2.5, 1, easeInCubic(clamp(k * 1.35))) * (1 + 0.07 * Math.sin(Math.PI * prog(t, s0 + 0.04, s0 + 0.24))); ctx.save(); ctx.globalAlpha = clamp(k * 3); ctx.translate(560, 1190); ctx.rotate(-0.16 + (1 - k) * 0.4); ctx.scale(s, s); ctx.drawImage(D.fleiss, -196, -196, 392, 392); ctx.restore(); }
}

// ---------------------------------------------------------------- Z6: Alphabet
const ABC = { sp: 5, ze: 6, x: 25, y: 206, b: 128, l: 128, h: 118 };
function abcVorbereiten(schrift) {
  D.abc = schrift.abc.map(({ z, striche }, i) => {
    const b = rahmen(striche), s = Math.min(50, (ABC.b - 30) / b.w), cx = ABC.x + (i % ABC.sp) * ABC.b + ABC.b / 2, cy = ABC.y + Math.floor(i / ABC.sp) * (ABC.h + 5) + ABC.h / 2 + 12;
    const q = bewege(striche, 0, 0).map((st) => st.map((v, j) => (j % 3 === 0 ? cx + (v - (b.x0 + b.x1) / 2) * s : j % 3 === 1 ? cy + v * s : v)));
    return { z, plan: planeStriche(q, { lift: 0.3 }), cx, cy };
  });
}
/** Zeitraffer: die ersten Buchstaben in Ruhe, dann immer schneller. Liefert je Buchstabe [Anfang, Ende]. */
function abcZeiten() {
  const z = S.alphabet, a = z.s0 + 0.32, e = Math.max(wt('Z6', 8), z.s1 - 0.42), g = D.abc.map((_, i) => Math.max(0.16, 1.9 * Math.exp(-i * 0.62))), sum = g.reduce((x, y) => x + y, 0);
  let t = a; return g.map((d) => { const l = (d / sum) * (e - a), r = [t, t + l * 0.86]; t += l; return r; });
}
function abcSeite(g, w, h, t) {
    const T = abcZeiten(); let fertig = 0; const alle = D.abc.reduce((n, q) => n + q.z.length, 0);
    g.fillStyle = '#eef1f8'; g.fillRect(0, 0, w, h); leiste(g, w, '', true);
    g.fillStyle = F.tinte; g.font = `900 40px ${DISPLAY}`; g.textAlign = 'left'; g.fillText('Meine Schrift', 32, 162);
    D.abc.forEach((q, i) => { const [a, b] = T[i], p = prog(t, a, b); if (p >= 1) fertig += q.z.length; const x = ABC.x + (i % ABC.sp) * ABC.b, y = ABC.y - 6 + Math.floor(i / ABC.sp) * (ABC.h + 5);
      const feld = R.box(x + 5, y, ABC.b - 10, ABC.h, 16); g.fillStyle = '#fff'; g.fill(feld); g.lineWidth = p > 0 && p < 1 ? 6 : 3; g.strokeStyle = p >= 1 ? '#8fc9a6' : p > 0 ? F.blau : '#cfd6e6'; g.stroke(feld);
      if (p <= 0) { g.fillStyle = '#d3d9e6'; g.font = `600 52px ${TEXT}`; g.textAlign = 'center'; g.fillText(q.z, q.cx, q.cy); }
      zeichneStriche(g, q.plan, p, { k: 1, x: 0, y: 0, breite: 6.4, farbe: '#1f2f6b' }); });
    g.fillStyle = fertig === alle ? '#2f7d4f' : '#66708a'; g.font = `900 36px ${DISPLAY}`; g.textAlign = 'right'; g.fillText(`${fertig} / ${alle}`, w - 32, 161);
}
function alphabetSzene(ctx, t) {
  const T = abcZeiten();
  R.ipad(ctx, (g, w, h) => abcSeite(g, w, h, t));
  // Stifthand: geglättete Bahn über die Felder, damit sie auch im Zeitraffer ruhig läuft
  const ort = (u) => { let x = 0, y = 0, n = 0; for (let j = -5; j <= 5; j++) { const tt = u + j * 0.012; let q = D.abc[0].plan.items[0].s; let px = q[0], py = q[1]; for (let i = 0; i < T.length; i++) { const [a, b] = T[i]; if (tt >= a) { const s = zeichneStriche(leer, D.abc[i].plan, prog(tt, a, b), { k: 1 }); if (s) { px = s.x; py = s.y; } } } x += px; y += py; n++; } return [x / n, y / n]; };
  const ende = T[29][1], kommt = 1 - easeOutCubic(prog(t, S.alphabet.s0 + 0.02, T[0][0])), weg = easeInCubic(prog(t, ende + 0.02, ende + 0.3)), [hx, hy] = ort(Math.min(t, ende));
  if (weg < 1) R.hand(ctx, D.stift, PAD.sx + hx + kommt * 420 + weg * 520, PAD.sy + hy + kommt * 520 + weg * 760, { k: 0.86 });
}
const leer = makeCanvas(2, 2).getContext('2d');

// ---------------------------------------------------------------- Z7 bis Z9: Text rein, Zack schreibt
const BL = { x: 40, y0: 266, dy: 142, cap: 50.5 };
function blattVorbereiten(schrift) {
  const g = makeCanvas(2, 2).getContext('2d'); const alle = [];
  D.blatt = schrift.blatt.map(({ text, striche }, i) => {
    const s = i === 0 ? BL.cap * 1.32 : BL.cap, y = BL.y0 + i * BL.dy - 12, b = rahmen(striche).w * s;
    const st = striche.map((q) => q.map((v, j) => (j % 3 === 0 ? BL.x + v * s : j % 3 === 1 ? y + v * s : v))); st.forEach((q) => alle.push(q));
    let fs = i === 0 ? 76 : 58; g.font = `600 ${fs}px ${TEXT}`; while (g.measureText(text).width > 612) g.font = `600 ${--fs}px ${TEXT}`;
    const bt = g.measureText(text).width; return { text, y, fs, breite: b, tipp: bt, von: alle.length - st.length, bis: alle.length };
  });
  D.blattPlan = planeStriche(alle, { lift: 0.18 }); D.blattStriche = alle;
}
const TIPP = () => { const z = S.text; return [z.s0 + 0.2, Math.max(wt('Z7', 3), z.s0 + 0.85)]; };
const SCHREIB = () => { const z = S.schreiben; return [z.s0 + 0.36, Math.max(we('Z8', 3) + 0.35, Math.min(z.s1 - 1.15, z.s0 + 2.75))]; };
const schreibK = (t) => { const [a, b] = SCHREIB(); const k = prog(t, a, b); return k < 0.5 ? k + 0.06 * Math.sin(k * 6.283) * -0.5 : k; };
function blattSeite(g, w, h, t) {
  g.fillStyle = F.schirm; g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { g.fillStyle = '#c7d3ea'; g.fillRect(0, BL.y0 + i * BL.dy, w, 3); } leiste(g, w, '', true);
  const p = schreibK(t), n = D.blatt.reduce((s, q) => s + q.text.length, 0), [ta, tb] = TIPP(); let frei = Math.floor(n * prog(t, ta, tb));
  // Welche Zeile schreibt Zack gerade, und wie weit ist er?
  const it = D.blattPlan.items; let akt = -1, stiftX = 0; for (let i = 0; i < it.length; i++) if (p > it[i].k0) akt = i;
  const zeileVon = (i) => D.blatt.findIndex((q) => i >= q.von && i < q.bis); const aktZ = akt < 0 ? -1 : zeileVon(akt);
  if (akt >= 0) { const q = it[akt].s; for (let j = 0; j < q.length; j += 3) stiftX = Math.max(stiftX, q[j]); for (let i = D.blatt[aktZ].von; i <= akt; i++) for (let j = 0; j < it[i].s.length; j += 3) stiftX = Math.max(stiftX, it[i].s[j]); }
  D.blatt.forEach((q, i) => {
    const zeig = q.text.slice(0, Math.max(0, frei)); frei -= q.text.length; if (!zeig || (p > 0 && i < aktZ) || p >= 1) return;
    g.save(); if (p > 0 && i === aktZ) { const anteil = clamp((stiftX - BL.x + 26) / q.breite); g.beginPath(); g.rect(BL.x + q.tipp * anteil, 0, w, h); g.clip(); }
    g.fillStyle = '#5b6478'; g.font = `600 ${q.fs}px ${TEXT}`; g.textAlign = 'left'; g.fillText(zeig, BL.x, q.y); const x = BL.x + g.measureText(zeig).width; g.restore();
    if (p <= 0 && (frei < 0 || i === D.blatt.length - 1) && (t < tb || Math.floor((t - tb) / 0.3) % 2 === 0)) { g.fillStyle = F.blau; g.fill(R.box(x + 8, q.y - q.fs * 0.82, 7, q.fs * 1.05, 3)); }
  });
  if (p > 0) zeichneStriche(g, D.blattPlan, p, { k: 1, x: 0, y: 0, breite: 7.6, farbe: '#1f2f6b' });
}
function blattSzene(ctx, t) { R.ipad(ctx, (g, w, h) => {
  const k = easeInOutCubic(prog(t, S.text.s0 - 0.02, S.text.s0 + 0.24)); // die Buchstaben wischen nach links weg, das Blatt kommt von rechts
  if (k < 1) { g.save(); g.translate(-k * w, 0); abcSeite(g, w, h, t); g.restore(); g.save(); g.translate((1 - k) * w, 0); g.fillStyle = 'rgba(29,36,51,.16)'; g.fillRect(-14, 0, 14, h); blattSeite(g, w, h, t); g.restore(); leiste(g, w, '', true); return; }
  blattSeite(g, w, h, t); glanz(g, w, h, prog(t, SCHREIB()[1] + 0.12, SCHREIB()[1] + 0.8)); }); }
/** Wo Zacks Spitze beim Schreiben ist (geglättet), in Bildkoordinaten. */
function stiftOrt(t) {
  let x = 0, y = 0, g = 0; for (let j = -4; j <= 4; j++) { const s = zeichneStriche(leer, D.blattPlan, clamp(schreibK(t + j * 0.011), 0.0005, 1), { k: 1 }); const w = 5 - Math.abs(j); if (s) { x += s.x * w; y += s.y * w; g += w; } }
  const z = szeneBei(t); void z; return [PAD.sx + x / g, PAD.sy + y / g];
}

// ================================================================ Zack
const PLATZ = { x: 112, y: 1452, g: 292 };
/** Stammplatz unten links; in den Kamera-Szenen zurückgerechnet, damit Zack immer an derselben Stelle im Bild steht */
function heim(t) { if (!['schreiben', 'zack'].includes(szeneBei(t).szene)) return PLATZ; const { s, dx, dy } = kameraWerte(t); return { x: PM.x + (PLATZ.x - PM.x - dx) / s, y: PM.y + (PLATZ.y - PM.y - dy) / s, g: PLATZ.g / s }; }
const POSE = { geschenk: 'staunen', akku: 'schlafen', vorlagen: 'staunen', leer: 'gaehnen', krakel: 'denken', alphabet: 'zeigen', text: 'spricht', schreiben: 'hero', zack: 'cool' };
function zack(ctx, t) {
  const z = szeneBei(t), n = z.szene; const HEIM = heim(t); let pose = POSE[n], x = HEIM.x, y = HEIM.y, g = HEIM.g, rot = 0, sx = 1, sy = 1;
  const an = prog(t, z.s0, z.s0 + 0.3);
  if (z !== P.zeilen[0] && !['schreiben', 'zack'].includes(n)) { const q = Math.sin(Math.PI * clamp(an)); y -= q * 26; sx = 1 - q * 0.06; sy = 1 + q * 0.08; }
  if (n === 'geschenk') { const h = t < riss() ? 0 : Math.abs(Math.sin((t - riss()) * 7.5)) * 30 * (1 - 0.6 * prog(t, riss() + 0.9, z.s1)); y -= h; if (t < riss()) pose = 'winken'; }
  if (n === 'akku' && t < aus()) pose = 'hero';
  if (n === 'schlafen' || (n === 'akku' && t >= aus())) { rot = Math.sin(t * 2.4) * 0.025; sy = 1 + Math.sin(t * 2.4) * 0.012; }
  if (n === 'vorlagen') y -= Math.abs(Math.sin(t * 11)) * 12;
  if (n === 'text') { const q = Math.abs(Math.sin(clamp((t - z.t0) / 0.46) * Math.PI)); y -= q * 34; }
  let blick = '';
  if (['hero', 'winken', 'denken', 'zeigen', 'staunen'].includes(pose) && (t % 2.3) < 0.12 && t > 0.5) blick = '_zu';
  if (n === 'schreiben') {
    const [a, b] = SCHREIB(), hin = prog(t, z.s0, a), zur = prog(t, b, b + 0.42);
    const start = stiftOrt(a), ziel = stiftOrt(b);
    if (t < a) { const k = easeInOutCubic(hin); x = lerp(HEIM.x, start[0], k); y = lerp(HEIM.y, start[1], k) - Math.sin(Math.PI * k) * 150; pose = 'schreibt'; g = lerp(HEIM.g, 250, k); rot = 0.25 * Math.sin(Math.PI * k); spur(ctx, t, z.s0, a, (u) => { const kk = easeInOutCubic(prog(u, z.s0, a)); return [lerp(HEIM.x, start[0], kk), lerp(HEIM.y, start[1], kk) - Math.sin(Math.PI * kk) * 150]; }); }
    else if (t < b) { [x, y] = stiftOrt(t); const v = stiftOrt(t + 0.02)[0] - stiftOrt(t - 0.02)[0]; pose = 'schreibt'; g = 250; rot = clamp(v / 260, -0.32, 0.32) + Math.sin(t * 46) * 0.03; }
    else { const k = easeInOutCubic(zur); x = lerp(ziel[0], HEIM.x, k); y = lerp(ziel[1], HEIM.y, k) - Math.sin(Math.PI * k) * 190; g = lerp(250, HEIM.g, k); pose = zur < 1 ? 'schreibt' : 'hero'; rot = -0.3 * Math.sin(Math.PI * k); if (zur >= 1) { const l = prog(t, b + 0.42, b + 0.62); sy = 1 - 0.12 * Math.sin(Math.PI * l); sx = 1 + 0.08 * Math.sin(Math.PI * l); } }
  }
  if (n === 'zack') { const k = prog(t, z.t0 - 0.02, z.t0 + 0.34); y -= Math.sin(Math.PI * k) * 74; if (t < z.t0) pose = 'hero'; }
  // Schatten auf dem Tisch
  if (!(n === 'schreiben' && pose === 'schreibt')) { ctx.save(); ctx.globalAlpha = 0.34 * clamp(1 - (HEIM.y - y) / 190); ctx.fillStyle = '#2a140a'; ctx.beginPath(); ctx.ellipse(HEIM.x + 6, HEIM.y + 6, 58, 13, 0, 0, 7); ctx.fill(); ctx.restore(); }
  zeichneZack(ctx, D.zack[pose + blick] || D.zack[pose], { x, y, size: g, rot, sx, sy, pose: ['schreibt', 'spricht'].includes(pose) ? 'hero' : pose });
  if (n === 'geschenk' && pose === 'staunen' && t > riss() + 0.4) zeichneZack(ctx, D.zack.staunen_hell, { x, y, size: g, rot, sx, sy, pose });
  if (pose === 'schlafen') zeichneZack(ctx, D.zack.schlafen_hell, { x, y, size: g, rot, pose });
}
/** Blaue Zickzack-Spur hinter Zack */
function spur(ctx, t, a, b, ort) {
  const n = 10, p = []; for (let i = 0; i <= n; i++) { const u = t - i * 0.014; if (u < a) break; const [x, y] = ort(Math.min(u, b)); p.push([x, y]); } if (p.length < 3) return;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const [f, w] of [[F.tinte, 20], [F.blau, 11]]) { ctx.beginPath(); p.forEach(([x, y], i) => { const v = p[Math.min(i + 1, p.length - 1)], u = p[Math.max(i - 1, 0)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, a = i === 0 ? 0 : (i % 2 ? 26 : -26) * (1 - i / (n + 3)); ctx.lineTo(x - ((v[1] - u[1]) / l) * a, y + ((v[0] - u[0]) / l) * a); }); ctx.lineWidth = w; ctx.strokeStyle = f; ctx.globalAlpha = 0.9; ctx.stroke(); } ctx.restore();
}
function blase(ctx, t) {
  const z = P.zeilen.find((q) => q.blase && t >= q.s0 && t < q.s1); if (!z) return; const k = easeOutBack(prog(t, z.t0 - 0.12, z.t0 + 0.14), 1.7), zu = 1 - easeInCubic(prog(t, z.s1 - 0.1, z.s1)); if (k <= 0) return;
  ctx.save(); ctx.translate(206, 1338); ctx.scale(k * zu, k * zu); ctx.rotate(-0.025);
  const worte = z.bild.map(([w, i]) => [w, z.worte[i]]); ctx.font = `900 66px ${DISPLAY}`; const lz = 17, br = worte.map(([w]) => ctx.measureText(w).width), ges = br.reduce((a, b) => a + b, 0) + lz * (worte.length - 1), b = ges + 84, h = 138;
  const p = new Path2D(); p.roundRect(20, -h / 2, b, h, 44); const s = new Path2D('M34 -26 L-22 6 L34 30Z'); ctx.lineJoin = 'round'; ctx.lineWidth = 13; ctx.strokeStyle = F.tinte; ctx.stroke(s); ctx.stroke(p); ctx.fillStyle = '#fff'; ctx.fill(p); ctx.fill(s);
  let x = 20 + 42; worte.forEach(([w, q], i) => { const an = t >= q.t0 && (t < (worte[i + 1]?.[1].t0 ?? Infinity)); ctx.fillStyle = an ? F.blau : F.tinte; ctx.textAlign = 'left'; ctx.fillText(w, x, 24); x += br[i] + lz; });
  ctx.restore();
}

// ================================================================ Titel und Tagesschild
/** Seiten („||“) und Zeilen („|“) aus dem Drehbuch */
function seiten(z) { const s = [[[]]]; for (const x of z.bild) { if (x === '||') s.push([[]]); else if (x === '|') s[s.length - 1].push([]); else s[s.length - 1][s[s.length - 1].length - 1].push({ w: x[0], i: x[1] }); } return s; }
function titel(ctx, t) {
  const z = szeneBei(t); if (z.blase || z.stempel) return; const alle = seiten(z), erste = (s) => z.worte[s[0][0].i].t0; let nr = 0; alle.forEach((s, i) => { if (i && t >= erste(s) - 0.05) nr = i; });
  const zeilen = alle[nr], wort = alle.flat(2); const aktiv = wort.filter((q) => t >= z.worte[q.i].t0 - 0.02).pop();
  const basis = zeilen.length > 2 ? 96 : zeilen.length === 1 ? 148 : z.schild ? 110 : 118; ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  const mitte = 540, oben = z.schild ? 232 : 176; let y = oben; const masse = zeilen.map((l) => { let fs = basis; const messen = () => { ctx.font = `900 ${fs}px ${DISPLAY}`; ctx.letterSpacing = `${-fs * 0.02}px`; const lz = ctx.measureText(' ').width * 1.25 + fs * 0.07; return [l.map((q) => ctx.measureText(q.w).width), lz]; }; let [b, lz] = messen(); while (b.reduce((a, c) => a + c, 0) + lz * (l.length - 1) > 900) { fs -= 2; [b, lz] = messen(); } return { fs, b, lz, ges: b.reduce((a, c) => a + c, 0) + lz * (l.length - 1) }; });
  const hoehe = masse.reduce((a, m) => a + m.fs * 1.03, 0), platz = 480 - oben; y = oben + Math.max(0, (platz - hoehe) / 2) - 4;
  const fertig = []; zeilen.forEach((l, li) => { const m = masse[li]; y += m.fs * 0.9; let x = mitte - m.ges / 2; l.forEach((q, i) => { const w = z.worte[q.i], k = z.sofort ? 1 : easeOutBack(prog(t, w.t0 - 0.06, w.t0 + 0.13), 1.5); fertig.push({ q, x, y, m, b: m.b[i], k, an: aktiv === q }); x += m.b[i] + m.lz; }); y += m.fs * 0.13; });
  for (const lage of ['schatten', 'rand', 'innen']) for (const f of fertig) { if (f.k <= 0) continue; ctx.save(); ctx.font = `900 ${f.m.fs}px ${DISPLAY}`; ctx.letterSpacing = `${-f.m.fs * 0.02}px`; const s = f.k * (f.an && z.sofort ? 1.035 : 1); ctx.translate(f.x + f.b / 2, f.y - f.m.fs * 0.36); ctx.scale(s, s); ctx.translate(-f.b / 2, f.m.fs * 0.36);
    if (lage === 'schatten') { ctx.lineWidth = f.m.fs * 0.24; ctx.strokeStyle = 'rgba(20,10,6,.38)'; ctx.strokeText(f.q.w, 0, f.m.fs * 0.075); } if (lage === 'rand') { ctx.lineWidth = f.m.fs * 0.24; ctx.strokeStyle = F.tinte; ctx.strokeText(f.q.w, 0, 0); } if (lage === 'innen') { ctx.fillStyle = f.an ? F.gelb : '#fff'; ctx.fillText(f.q.w, 0, 0); } ctx.restore(); }
  ctx.restore();
}
function schild(ctx, t) {
  const z = szeneBei(t); if (!z.schild) return; const neu = WECHSEL.includes(z.szene), k = neu ? easeOutBack(prog(t, z.s0 + 0.02, z.s0 + 0.28), 2) : 1; if (k <= 0) return;
  ctx.save(); ctx.translate(540, 180); ctx.rotate(-0.035 + (1 - k) * 0.25); ctx.scale(k, k); ctx.font = `900 50px ${DISPLAY}`; ctx.letterSpacing = '1px'; const b = ctx.measureText(z.schild).width + 62, h = 80;
  ctx.fillStyle = 'rgba(20,10,6,.38)'; ctx.fill(R.box(-b / 2 - 5, -h / 2 + 5, b + 10, h + 10, 20)); R.flaeche(ctx, R.box(-b / 2, -h / 2, b, h, 16), F.rot, F.tinte, 6); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(z.schild, 0, 4); ctx.restore();
}
function stempel(ctx, t) {
  const z = Z.Z9, a = z.t0; if (t < a - 0.07) return; const k = prog(t, a - 0.07, a + 0.05), s = lerp(2.6, 1, easeInCubic(k)) * (1 + 0.08 * Math.sin(Math.PI * prog(t, a + 0.05, a + 0.24)));
  if (t > a) for (const q of D.koerner.slice(34)) {
    const u = t - a - q.d * 0.05; if (u < 0) continue; const seite = q.i % 2 ? 1 : -1; // links und rechts aus dem Stempel heraus
    ctx.save(); ctx.translate(540 + seite * (200 + Math.abs(q.vx) * 0.85 * easeOutCubic(clamp(u / 1.2))), 330 - (120 + q.d * 330) * easeOutCubic(clamp(u / 0.55)) + 640 * u * u * (0.45 + q.d * 0.4)); ctx.rotate(q.r + q.w * u * 0.6); ctx.scale(1, Math.cos(q.w * u));
    ctx.fillStyle = [F.gelb, F.rot, F.blauL, F.rosa, '#fff', F.gruenL][q.i % 6]; ctx.fillRect(-q.g * 0.8, -q.g * 0.42, q.g * 1.6, q.g * 0.84); ctx.restore();
  }
  ctx.save(); ctx.globalAlpha = clamp(k * 2.4); ctx.translate(540, 300); ctx.rotate(-0.07); ctx.scale(s, s); ctx.font = `900 250px ${DISPLAY}`; ctx.letterSpacing = '-9px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = 62; ctx.strokeStyle = 'rgba(20,10,6,.4)'; ctx.strokeText('ZACK!', 0, 20); ctx.lineWidth = 58; ctx.strokeStyle = F.tinte; ctx.strokeText('ZACK!', 0, 0); ctx.lineWidth = 22; ctx.strokeStyle = '#fff'; ctx.strokeText('ZACK!', 0, 0); ctx.fillStyle = F.gelb; ctx.fillText('ZACK!', 0, 0); ctx.restore();
}

// ================================================================ Ein Bild
const SZENEN = { geschenk: geschenkSzene, akku: akkuSzene, vorlagen: vorlagenSzene, leer: leerSzene, krakel: krakelSzene, alphabet: alphabetSzene, text: blattSzene, schreiben: blattSzene, zack: blattSzene };
export function zeichne(ctx, t) {
  const z = szeneBei(t), abend = ['alphabet', 'text', 'schreiben', 'zack'].includes(z.szene);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.letterSpacing = '0px'; ctx.textBaseline = 'alphabetic';
  ctx.save(); kamera(ctx, t); schreibtisch(ctx, z, t); ctx.restore();
  // Licht liegt auf dem Tisch, nicht auf dem Bildschirm: der leuchtet selbst
  if (abend) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(D.nacht, 0, 0); ctx.restore(); }
  ctx.drawImage(D.vignette, 0, 0);
  if (abend) { ctx.save(); kamera(ctx, t); lichterkette(ctx, t, 1.5); ctx.restore(); }
  ctx.save(); kamera(ctx, t); SZENEN[z.szene](ctx, t); if (z.szene === 'schreiben' || z.szene === 'zack') zack(ctx, t); ctx.restore();
  if (!(z.szene === 'schreiben' || z.szene === 'zack')) zack(ctx, t);
  blase(ctx, t); schild(ctx, t); titel(ctx, t); stempel(ctx, t);
  // kurzer Lichtblitz beim Tageswechsel
  if (WECHSEL.includes(z.szene)) { const k = 1 - prog(t, z.s0, z.s0 + 0.13); if (k > 0) { ctx.fillStyle = `rgba(255,250,238,${0.85 * k})`; ctx.fillRect(0, 0, W, H); } }
  const b = 1 - prog(t, Z.Z9.t0, Z.Z9.t0 + 0.14); if (t >= Z.Z9.t0 && b > 0) { ctx.fillStyle = `rgba(255,246,214,${0.38 * b})`; ctx.fillRect(0, 0, W, H); }
}

// ================================================================ Geräusche für die Fassung mit Stimmen (ton.py)
export function geraeusche() {
  const g = [], dazu = (t, art, laut = 1, d) => g.push({ t: Math.round(t * 1000) / 1000, art, laut, ...(d ? { d: Math.round(d * 1000) / 1000 } : {}) });
  dazu(riss() - 0.12, 'papier', 1); dazu(riss() + 0.3, 'funkeln', 0.9);
  for (const n of WECHSEL) dazu(S[n].s0, 'wisch', 0.7); dazu(S.text.s0 + 0.1, 'wisch', 0.45);
  dazu(aus(), 'aus', 1); for (const x of tipps()) dazu(x, 'tipp', 1);
  { const [a, b] = ZAEHL(); for (let i = 0; i < 40; i++) dazu(a + (b - a) * ((i / 39) ** 0.8), 'karte', 0.35 + 0.3 * (i / 39)); dazu(b, 'treffer', 0.45); }
  dazu(S.leer.s0, 'wegfegen', 0.9); dazu(wt('Z4', 1) - 0.05, 'plopp', 0.8);
  { const z = S.krakel, a = z.s0 + 0.18, b = Math.max(wt('Z5', 4) + 0.02, z.s0 + 1.45); dazu(a, 'kratzen', 0.9, b - a); } dazu(stickerZeit(), 'klatsch', 1);
  abcZeiten().forEach(([a, b], i) => { if (i < 4) dazu(a, 'kratzen', 0.5, b - a); else dazu(a, 'tick', 0.5); }); dazu(abcZeiten()[29][1], 'pling', 0.8);
  { const [a, b] = TIPP(); const n = Math.round((b - a) / 0.045); for (let i = 0; i < n; i++) dazu(a + i * 0.045, 'taste', 0.8); }
  { const [a, b] = SCHREIB(); dazu(S.schreiben.s0, 'wisch', 0.9); dazu(a, 'schreiben', 0.9, b - a); dazu(b + 0.1, 'funkeln', 1); dazu(b + 0.42, 'plopp', 0.6); }
  dazu(Z.Z9.t0 - 0.01, 'zack', 1);
  return g.sort((x, y) => x.t - y.t);
}
/** Zeitpunkte, die pruefen.mjs besonders anschaut */
export const marken = () => ({ riss: riss(), aus: aus(), tipps: tipps(), zaehlen: ZAEHL(), sticker: stickerZeit(), tippen: TIPP(), schreiben: SCHREIB() });
