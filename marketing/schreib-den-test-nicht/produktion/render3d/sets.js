// Kulissen: Klassenzimmer (1. Stock) mit Blick auf Parkplatz und Nachbargebäude, Flur, Schulleitung.
// Koordinaten in Metern. Klassenzimmer: x −4,6 (Fensterwand) … +4,6 (Flurwand), z −4,2 (Tafel) … +4,4, Boden y = 0.
import * as THREE from 'three';
import { M, box, cyl, sph, cap, tor, at, sc, grp, bake, canvasTex, panel, TAU, rng, rrect, wrapText } from './kit.js';
import { Person } from './people.js';

export const CLASS = { X0: -4.6, X1: 4.6, Z0: -4.2, Z1: 4.4, H: 3.1 };
export const DESK_COLS = [-3.0, -1.6, 0.0, 1.6];
export const DESK_ROWS = [-1.8, -0.5, 0.8, 2.1];
export const SEAT = { LEO: [0, 2], EMIL: [1, 2], NOAH: [2, 0] };   // [Spalte, Reihe]; Leo am Fenster, Emil rechts daneben
export const DESK_Y = 0.74, CHAIR_Y = 0.46;
export const deskPos = (c, r) => [DESK_COLS[c], DESK_ROWS[r]];
export const DOOR = { x: 4.6, z: -3.2, w: 1.0, h: 2.1 };
export const HALL = { x0: 4.8, x1: 7.4, z0: -34, z1: 6 };
export const OFFICE = { x0: 7.6, x1: 12.6, z0: -31.5, z1: -26.0, doorZ: -27.4 };
export const OUT_Y = -4.2;   // Boden draußen

const WALL = '#ece8df', WALL2 = '#e4dfd5', FLOOR = '#cdc8bf', CEIL = '#f1f0ec', METAL = '#a9aeb7', WOOD = '#c58f5a', WHITE = '#f4f2ec';

// ---------- Texturen ----------
function tilesTex(base, line, n = 8, px = 1024, o = {}) {
  return canvasTex(px, px, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    const R = rng(o.seed || 7);
    if (o.speck) for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(0,0,0,${0.02 + R() * 0.03})`; c.fillRect(R() * w, R() * h, 2 + R() * 3, 2 + R() * 3); }
    c.strokeStyle = line; c.lineWidth = o.lw || 3;
    for (let i = 0; i <= n; i++) { const p = (i / n) * w; c.beginPath(); c.moveTo(p, 0); c.lineTo(p, h); c.stroke(); c.beginPath(); c.moveTo(0, p); c.lineTo(w, p); c.stroke(); }
  });
}
function repeatTex(t, rx, ry) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return t; }

export function boardTex() {
  return canvasTex(1700, 580, (c, w, h) => {
    c.fillStyle = '#fbfbf7'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(0,0,0,0.04)'; c.lineWidth = 2; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, i * 70 + 20); c.lineTo(w, i * 70 + 24); c.stroke(); }
    c.fillStyle = '#3a4a8a'; c.font = '700 54px Caveat'; c.fillText('Donnerstag, 17. Dezember', 60, 80);
    c.fillStyle = '#c62f35'; c.font = '700 150px Caveat'; c.fillText('PRÜFUNG – 30 MIN', 330, 245);
    c.strokeStyle = '#c62f35'; c.lineWidth = 9; c.beginPath(); c.moveTo(330, 275); c.quadraticCurveTo(820, 300, 1360, 268); c.stroke();
    c.fillStyle = '#26335f'; c.font = '700 66px Caveat';
    c.fillText('Klasse 10B', 120, 390); c.fillText('Beginn 10:30  ·  Abgabe 11:00', 120, 470);
    c.fillStyle = '#2f7a46'; c.font = '700 70px Caveat'; c.fillText('Handys weg!', 1180, 470);
    c.strokeStyle = '#2f7a46'; c.lineWidth = 6; c.beginPath(); c.ellipse(1330, 450, 190, 62, -0.05, 0, TAU); c.stroke();
  }, { mip: true });
}
function clockTex() {
  return canvasTex(256, 256, (c) => {
    c.fillStyle = '#fbfbf8'; c.beginPath(); c.arc(128, 128, 120, 0, TAU); c.fill();
    c.strokeStyle = '#1d2433'; c.lineWidth = 10; c.stroke();
    c.fillStyle = '#1d2433'; c.font = '700 30px Oswald'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * TAU - Math.PI / 2; c.fillText(String(i), 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); }
  });
}
function posterTex(title, color, lines) {
  return canvasTex(400, 560, (c, w, h) => {
    c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h);
    c.fillStyle = color; c.fillRect(0, 0, w, 110);
    c.fillStyle = '#fff'; c.font = '700 64px Caveat'; c.textAlign = 'center'; c.fillText(title, w / 2, 78);
    c.fillStyle = '#3b3b45'; c.font = '700 40px Caveat'; c.textAlign = 'left';
    lines.forEach((l, i) => c.fillText(l, 36, 180 + i * 62));
  });
}
function signTex(text, sub, o = {}) {
  return canvasTex(o.w || 512, o.h || 160, (c, w, h) => {
    c.fillStyle = o.bg || '#f6f4ee'; c.fillRect(0, 0, w, h);
    c.strokeStyle = o.line || '#1d2433'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8);
    c.fillStyle = o.fg || '#1d2433'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 ${o.size || 64}px Oswald`; c.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
    if (sub) { c.font = `600 ${o.sub || 40}px Oswald`; c.fillText(sub, w / 2, h * 0.75); }
  });
}

// ---------- Möbel ----------
export function studentDesk() {
  const g = new THREE.Group();
  g.add(at(box(0.72, 0.03, 0.52, '#f1efe8', { r: 0.008 }), 0, DESK_Y - 0.015, 0));
  g.add(at(box(0.66, 0.012, 0.42, '#b9bdc5', { r: 0.004 }), 0, DESK_Y - 0.16, 0.02));      // Ablage
  for (const sx of [-1, 1]) {
    g.add(at(box(0.03, DESK_Y - 0.03, 0.03, METAL, { r: 0.008 }), sx * 0.32, (DESK_Y - 0.03) / 2, -0.2));
    g.add(at(box(0.03, DESK_Y - 0.03, 0.03, METAL, { r: 0.008 }), sx * 0.32, (DESK_Y - 0.03) / 2, 0.2));
    g.add(at(box(0.03, 0.03, 0.43, METAL, { r: 0.008 }), sx * 0.32, 0.06, 0));
  }
  g.add(at(box(0.62, 0.03, 0.02, METAL, { r: 0.006 }), 0, DESK_Y - 0.06, -0.21));
  return g;
}
export function chair(o = {}) {
  const g = new THREE.Group();
  g.add(at(box(0.42, 0.025, 0.4, o.wood || WOOD, { r: 0.01 }), 0, CHAIR_Y - 0.012, 0));
  g.add(at(box(0.4, 0.2, 0.02, o.wood || WOOD, { r: 0.01 }), 0, CHAIR_Y + 0.3, 0.2, -0.1));
  for (const sx of [-1, 1]) {
    g.add(at(box(0.025, CHAIR_Y, 0.025, METAL, { r: 0.007 }), sx * 0.18, CHAIR_Y / 2, -0.17));
    g.add(at(box(0.025, CHAIR_Y + 0.36, 0.025, METAL, { r: 0.007 }), sx * 0.18, (CHAIR_Y + 0.36) / 2, 0.19, -0.06));
  }
  return g;
}
function teacherDesk() {
  const g = new THREE.Group();
  g.add(at(box(1.5, 0.04, 0.75, '#e9e4da', { r: 0.01 }), 0, 0.76, 0));
  g.add(at(box(1.46, 0.6, 0.03, '#b98a5e', { r: 0.008 }), 0, 0.45, 0.33));
  for (const sx of [-1, 1]) g.add(at(box(0.04, 0.74, 0.7, METAL, { r: 0.01 }), sx * 0.7, 0.37, 0));
  // Papierstapel, Tasse, Tasche
  for (let i = 0; i < 6; i++) g.add(at(box(0.3, 0.008, 0.21, '#fbfaf5', { r: 0.002, line: 0.003 }), -0.35 + i * 0.004, 0.785 + i * 0.008, -0.05 + (i % 2) * 0.01, 0, i * 0.04));
  g.add(at(cyl(0.04, 0.036, 0.1, '#c94c45', { seg: 14 }), 0.45, 0.83, -0.1));
  g.add(at(box(0.36, 0.26, 0.14, '#5a4636', { r: 0.03 }), 0.2, 0.91, -0.16, 0, 0.2));
  return g;
}
function officeChair(color = '#2a2d34') {
  const g = new THREE.Group();
  g.add(at(box(0.5, 0.08, 0.48, color, { r: 0.03 }), 0, 0.5, 0));
  g.add(at(box(0.48, 0.6, 0.08, color, { r: 0.04 }), 0, 0.85, 0.24, -0.1));
  g.add(at(cyl(0.03, 0.03, 0.4, '#55585f', { seg: 10 }), 0, 0.27, 0));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.add(at(box(0.05, 0.04, 0.3, '#3a3d44', { r: 0.015 }), Math.sin(a) * 0.15, 0.06, Math.cos(a) * 0.15, 0, a)); }
  return g;
}

// ---------- Fenster ----------
function windowUnit(wid, hgt, o = {}) {
  // Fenster in der yz-Ebene (Wand bei x = const), Blick nach +x ins Zimmer. Ursprung: Mitte unten.
  const g = new THREE.Group();
  const fr = o.frame || '#f3f3f0', d = 0.14;
  g.add(at(box(d, 0.08, wid, fr, { r: 0.01 }), 0, 0, 0));
  g.add(at(box(d, 0.08, wid, fr, { r: 0.01 }), 0, hgt, 0));
  g.add(at(box(d, hgt, 0.08, fr, { r: 0.01 }), 0, hgt / 2, -wid / 2));
  g.add(at(box(d, hgt, 0.08, fr, { r: 0.01 }), 0, hgt / 2, wid / 2));
  g.add(at(box(d * 0.8, hgt, 0.06, fr, { r: 0.01 }), 0, hgt / 2, 0));
  g.add(at(box(d * 0.8, 0.05, wid, fr, { r: 0.01 }), 0, hgt * 0.78, 0));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wid, hgt), M('#cfe3f2', { opacity: 0.12, transparent: true, line: 0, depthWrite: false }));
  glass.rotation.y = Math.PI / 2; glass.position.set(0, hgt / 2, 0); glass.userData.keep = true; glass.castShadow = false;
  g.add(glass);
  if (o.blinds) {   // Jalousie, oberes Drittel
    const n = o.slats || 11;
    g.add(at(box(0.1, 0.07, wid - 0.1, '#e9e7e1', { r: 0.01 }), 0.12, hgt - 0.08, 0));
    for (let i = 0; i < n; i++) g.add(at(box(0.055, 0.006, wid - 0.16, '#ebe9e3', { r: 0.002, line: 0.0028 }), 0.12, hgt - 0.14 - i * 0.042, 0, 0, 0, 0.35));
    g.add(at(box(0.07, 0.025, wid - 0.12, '#dedbd3', { r: 0.008 }), 0.12, hgt - 0.16 - n * 0.042, 0));
  }
  return g;
}
function radiator(len) {
  const g = new THREE.Group();
  const n = Math.floor(len / 0.06);
  for (let i = 0; i < n; i++) g.add(at(box(0.06, 0.55, 0.035, '#eeece7', { r: 0.012, line: 0.003 }), 0, 0.42, -len / 2 + i * 0.06 + 0.03));
  g.add(at(box(0.05, 0.04, len, '#e2dfd8', { r: 0.01 }), 0, 0.72, 0));
  return g;
}

// ---------- Draußen: Parkplatz, Bäume, Nachbargebäude, Himmel ----------
function tree(R, s = 1) {
  const g = new THREE.Group();
  g.add(at(cyl(0.16 * s, 0.22 * s, 2.6 * s, '#7a5a3e', { seg: 10 }), 0, 1.3 * s, 0));
  const greens = ['#6fae57', '#5f9f4b', '#7dbb63'];
  for (let i = 0; i < 5; i++) g.add(at(sph((1.0 + R() * 0.5) * s, greens[i % 3], { ws: 14, hs: 10 }), (R() - 0.5) * 1.4 * s, (3.0 + R() * 1.2) * s, (R() - 0.5) * 1.4 * s));
  return g;
}
export function van(color = '#363c47') {
  const g = new THREE.Group();   // Länge entlang z, Front bei +z
  g.add(at(box(2.0, 1.55, 4.9, color, { r: 0.18 }), 0, 1.25, 0));
  g.add(at(box(1.96, 0.75, 1.2, color, { r: 0.25 }), 0, 0.85, 2.85));
  g.add(at(box(1.9, 0.55, 1.0, '#3c4a5a', { r: 0.08, line: 0.004 }), 0, 1.65, 2.25, 0.5));       // Frontscheibe
  for (const sx of [-1, 1]) {
    g.add(at(box(0.04, 0.5, 3.6, '#2b3542', { r: 0.05, line: 0.004 }), sx * 1.0, 1.62, -0.3));      // Seitenfenster
    for (const z of [-1.6, 1.9]) g.add(at(cyl(0.4, 0.4, 0.3, '#16171a', { seg: 18 }), sx * 0.9, 0.4, z, 0, 0, Math.PI / 2));
    for (const z of [-1.6, 1.9]) g.add(at(cyl(0.2, 0.2, 0.32, '#9aa0a8', { seg: 12 }), sx * 0.9, 0.4, z, 0, 0, Math.PI / 2));
  }
  g.add(at(box(0.5, 0.18, 0.05, '#e9e6d8', { r: 0.03, line: 0.003 }), 0.6, 0.85, 3.46));
  g.add(at(box(0.5, 0.18, 0.05, '#e9e6d8', { r: 0.03, line: 0.003 }), -0.6, 0.85, 3.46));
  // Schiebetür (rechte Seite, x−) – wird bewegt
  const door = at(box(0.05, 1.3, 1.25, '#2e333c', { r: 0.03 }), -1.03, 1.15, 0.3);
  door.userData.keep = true; g.add(door); g.userData.door = door;
  const hole = at(box(0.02, 1.25, 1.2, '#050506', { r: 0.01, line: 0 }), -0.995, 1.15, 0.3); hole.userData.keep = true; g.add(hole);
  return g;
}
function car(color) {
  const g = new THREE.Group();
  g.add(at(box(1.8, 0.7, 4.2, color, { r: 0.2 }), 0, 0.6, 0));
  g.add(at(box(1.6, 0.6, 2.2, color, { r: 0.22 }), 0, 1.15, -0.2));
  g.add(at(box(1.62, 0.42, 2.0, '#3b4756', { r: 0.12, line: 0.004 }), 0, 1.18, -0.2));
  for (const sx of [-1, 1]) for (const z of [-1.35, 1.35]) g.add(at(cyl(0.34, 0.34, 0.26, '#16171a', { seg: 16 }), sx * 0.82, 0.34, z, 0, 0, Math.PI / 2));
  return g;
}
function lessonTex(i) {
  // Blick in ein Klassenzimmer gegenüber: Tafel, Lehrkraft, Köpfe – ganz normaler Unterricht
  return canvasTex(512, 320, (c, w, h) => {
    c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2f5b45'; c.fillRect(60, 40, 300, 130);
    c.strokeStyle = '#f2f2ea'; c.lineWidth = 5; c.font = '700 44px Caveat'; c.fillStyle = '#f2f2ea';
    c.fillText(['a² + b² = c²', 'Englisch: past tense', 'Bio: Zelle'][i % 3], 82, 115);
    const skin = ['#f0c6a2', '#d9a27c', '#f3cfb0'][i % 3];
    c.fillStyle = '#3a5a9a'; c.fillRect(390, 120, 60, 150); c.fillStyle = skin; c.beginPath(); c.arc(420, 100, 26, 0, TAU); c.fill();
    c.fillStyle = '#5a4030'; c.beginPath(); c.arc(420, 90, 26, Math.PI, TAU); c.fill();
    c.strokeStyle = skin; c.lineWidth = 14; c.lineCap = 'round'; c.beginPath(); c.moveTo(400, 150); c.lineTo(352, 116); c.stroke();
    const hair = ['#3a2a22', '#c8642c', '#e3c27a', '#1f2127', '#8a5a3a'];
    for (let k = 0; k < 7; k++) { const x = 50 + k * 66, y = 262 + (k % 2) * 16; c.fillStyle = hair[(k + i) % 5]; c.beginPath(); c.arc(x, y, 26, 0, TAU); c.fill(); c.fillStyle = ['#e07b2e', '#a9b2bc', '#5f8f6a', '#c94c6a'][(k + i) % 4]; c.fillRect(x - 32, y + 20, 64, 60); }
  });
}
function farBuilding() {
  const g = new THREE.Group();
  const L = 46, Hh = 11, D = 12;
  g.add(at(box(D, Hh, L, '#ebe3d2', { r: 0.1 }), 0, OUT_Y + Hh / 2, 0));
  g.add(at(box(D + 0.6, 0.5, L + 0.6, '#c9bfae', { r: 0.05 }), 0, OUT_Y + Hh + 0.2, 0));
  const floors = [OUT_Y + 1.1, OUT_Y + 4.6, OUT_Y + 8.0];
  let li = 0;
  for (let f = 0; f < floors.length; f++) for (let k = 0; k < 13; k++) {
    const z = -L / 2 + 2.2 + k * 3.4, y = floors[f];
    const lit = f === 1 && k >= 4 && k <= 8;
    if (lit) {
      const p = panel(2.4, 1.5, lessonTex(li++), { lit: false });
      p.rotation.y = Math.PI / 2; p.position.set(D / 2 + 0.02, y + 0.85, z); g.add(p);
    } else g.add(at(box(0.06, 1.5, 2.4, '#5d7690', { r: 0.02, line: 0.004 }), D / 2 + 0.01, y + 0.85, z));
    g.add(at(box(0.1, 0.12, 2.6, '#f4f2ec', { r: 0.02 }), D / 2 + 0.04, y + 1.64, z));
    g.add(at(box(0.1, 0.12, 2.6, '#f4f2ec', { r: 0.02 }), D / 2 + 0.04, y + 0.06, z));
    g.add(at(box(0.1, 1.5, 0.1, '#f4f2ec', { r: 0.02 }), D / 2 + 0.04, y + 0.85, z));
  }
  g.add(at(box(0.2, 0.25, L, '#b84a3f', { r: 0.03 }), D / 2 + 0.05, OUT_Y + 3.6, 0));   // Fassadenband
  return g;
}
function skyDome() {
  const tex = canvasTex(16, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7fb3e2'); g.addColorStop(0.45, '#aed0ee'); g.addColorStop(0.52, '#e7eef2'); g.addColorStop(1, '#e7eef2');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { mip: false });
  const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), M('#ffffff', { basic: true, map: tex, side: THREE.BackSide, line: 0 }));
  m.userData.keep = true;
  return m;
}
function clouds() {
  const g = new THREE.Group(), R = rng(42);
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group(), x = -150 - R() * 100, y = 40 + R() * 50, z = (R() - 0.5) * 300;
    for (let k = 0; k < 4; k++) c.add(at(sc(sph(9 + R() * 6, '#ffffff', { basic: true, line: 0, ws: 12, hs: 8 }), 1.6, 0.6, 1), (R() - 0.5) * 18, R() * 3, (R() - 0.5) * 18));
    c.position.set(x, y, z); g.add(c);
  }
  return g;
}
function outside() {
  const g = new THREE.Group();
  const grass = at(box(400, 0.2, 400, '#94c26e', { r: 0, line: 0 }), -150, OUT_Y - 0.1, 0); g.add(grass);
  const lot = at(box(16, 0.05, 40, '#62656d', { r: 0, line: 0 }), -14, OUT_Y + 0.03, -2); g.add(lot);
  for (let i = 0; i < 12; i++) g.add(at(box(0.12, 0.02, 2.6, '#e8e8e2', { r: 0, line: 0 }), -9.5, OUT_Y + 0.07, -16 + i * 2.8, 0, Math.PI / 2 * 0));
  for (let i = 0; i < 12; i++) g.add(at(box(5.0, 0.02, 0.12, '#e8e8e2', { r: 0, line: 0 }), -12, OUT_Y + 0.07, -16 + i * 2.8));
  for (let i = 0; i < 12; i++) g.add(at(box(4.0, 0.02, 0.12, '#e8e8e2', { r: 0, line: 0 }), -18.5, OUT_Y + 0.07, -16 + i * 2.8));
  g.add(at(box(1.2, 0.08, 40, '#d9d4c8', { r: 0, line: 0 }), -5.3, OUT_Y + 0.04, -2));   // Gehweg am Haus
  const R = rng(9);
  for (const [x, z, s] of [[-7.5, -13, 1.1], [-7.2, 11.5, 1.0], [-21.5, -14, 1.2], [-21.8, 13, 1.15], [-8, 18, 0.9]]) g.add(at(tree(R, s), x, OUT_Y, z));
  g.add(at(car('#e6e6e2'), -12, OUT_Y, -10.4, 0, Math.PI / 2));
  g.add(at(car('#8d939c'), -18.5, OUT_Y, 7.8, 0, -Math.PI / 2));
  g.add(at(car('#b64a42'), -18.5, OUT_Y, -7.6, 0, -Math.PI / 2));
  g.add(at(car('#3f6fb5'), -12, OUT_Y, -4.8, 0, Math.PI / 2));
  g.add(at(farBuilding(), -30, 0, 0));
  for (let i = 0; i < 5; i++) g.add(at(sc(sph(30, '#8fb57a', { line: 0, ws: 16, hs: 10 }), 2.5, 0.35, 1.2), -170 - i * 10, OUT_Y, -120 + i * 60));
  bake(g);
  g.add(skyDome()); g.add(clouds());
  return g;
}

// ---------- Klassenzimmer ----------
export function buildClassroom() {
  const { X0, X1, Z0, Z1, H } = CLASS;
  const root = new THREE.Group();
  const stat = new THREE.Group(); root.add(stat);
  const floorTex = repeatTex(tilesTex('#d3cec5', 'rgba(60,50,40,0.13)', 4, 512, { speck: true, lw: 3 }), 4.6, 4.3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), M('#ffffff', { map: floorTex, line: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); floor.receiveShadow = true; root.add(floor);
  const ceilTex = repeatTex(tilesTex('#f2f1ed', 'rgba(0,0,0,0.07)', 2, 256, { lw: 3 }), 7.5, 7);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), M('#ffffff', { map: ceilTex, line: 0 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set((X0 + X1) / 2, H, (Z0 + Z1) / 2); root.add(ceil);
  // Wände (Fensterwand aus Stücken)
  const T = 0.25;
  stat.add(at(box(X1 - X0 + 2 * T, H, T, WALL, { r: 0 }), (X0 + X1) / 2, H / 2, Z0 - T / 2));
  stat.add(at(box(X1 - X0 + 2 * T, H, T, WALL2, { r: 0 }), (X0 + X1) / 2, H / 2, Z1 + T / 2));
  // Flurwand mit Türöffnung
  const dz0 = DOOR.z - DOOR.w / 2, dz1 = DOOR.z + DOOR.w / 2;
  stat.add(at(box(T, H, dz0 - Z0, WALL, { r: 0 }), X1 + T / 2, H / 2, (Z0 + dz0) / 2));
  stat.add(at(box(T, H, Z1 - dz1, WALL, { r: 0 }), X1 + T / 2, H / 2, (dz1 + Z1) / 2));
  stat.add(at(box(T, H - DOOR.h, DOOR.w, WALL, { r: 0 }), X1 + T / 2, DOOR.h + (H - DOOR.h) / 2, DOOR.z));
  // Fensterwand
  const wins = [[-3.55, -1.45], [-0.95, 1.15], [1.65, 3.75]];
  const SILL = 0.9, WTOP = 2.75;
  let zc = Z0;
  for (const [a, b] of wins) {
    stat.add(at(box(T, H, a - zc, WALL, { r: 0 }), X0 - T / 2, H / 2, (zc + a) / 2));
    stat.add(at(box(T, SILL, b - a, WALL, { r: 0 }), X0 - T / 2, SILL / 2, (a + b) / 2));
    stat.add(at(box(T, H - WTOP, b - a, WALL, { r: 0 }), X0 - T / 2, WTOP + (H - WTOP) / 2, (a + b) / 2));
    const w = windowUnit(b - a, WTOP - SILL, { blinds: true }); at(w, X0 - 0.05, SILL, (a + b) / 2); stat.add(w);
    stat.add(at(box(0.32, 0.04, b - a + 0.1, '#e7e3da', { r: 0.01 }), X0 + 0.1, SILL - 0.01, (a + b) / 2));
    stat.add(at(radiator(b - a - 0.5), X0 + 0.12, 0, (a + b) / 2));
    zc = b;
  }
  stat.add(at(box(T, H, Z1 - zc, WALL, { r: 0 }), X0 - T / 2, H / 2, (zc + Z1) / 2));
  // Sockelleisten
  stat.add(at(box(X1 - X0, 0.08, 0.03, '#b7a58b', { r: 0.005 }), (X0 + X1) / 2, 0.04, Z0 + 0.015));
  stat.add(at(box(X1 - X0, 0.08, 0.03, '#b7a58b', { r: 0.005 }), (X0 + X1) / 2, 0.04, Z1 - 0.015));
  // Tafel
  const bt = boardTex();
  const board = panel(3.4, 1.16, bt, { line: 0 }); board.position.set(-0.6, 1.58, Z0 + 0.035); root.add(board);
  stat.add(at(box(3.52, 1.28, 0.04, '#b9bec6', { r: 0.015 }), -0.6, 1.58, Z0 + 0.012));
  stat.add(at(box(3.3, 0.04, 0.1, '#b9bec6', { r: 0.01 }), -0.6, 0.97, Z0 + 0.06));
  for (const [x, col] of [[-1.6, '#c62f35'], [-1.45, '#26335f'], [-1.3, '#2f7a46']]) stat.add(at(cyl(0.011, 0.011, 0.12, col, { seg: 8, line: 0.003 }), x, 1.0, Z0 + 0.07, 0, 0, Math.PI / 2));
  // Uhr
  const clock = new THREE.Group();
  const face = panel(0.36, 0.36, clockTex(), { line: 0 }); clock.add(face);
  clock.add(at(cyl(0.19, 0.19, 0.04, '#2a2d34', { seg: 28 }), 0, 0, -0.022, Math.PI / 2));
  const hm = new THREE.Group(); hm.add(at(box(0.016, 0.1, 0.006, '#1d2433', { r: 0.003, line: 0 }), 0, 0.045, 0)); hm.position.z = 0.01; clock.add(hm);
  const mm = new THREE.Group(); mm.add(at(box(0.01, 0.14, 0.006, '#1d2433', { r: 0.003, line: 0 }), 0, 0.065, 0)); mm.position.z = 0.014; clock.add(mm);
  clock.position.set(-0.6, 2.62, Z0 + 0.05); root.add(clock);
  root.userData.clock = { hm, mm };
  // Plakate
  const p1 = panel(0.62, 0.86, posterTex('Klassenregeln', '#3f6fb5', ['1. Zuhören', '2. Melden', '3. Handys aus', '4. Respekt']), { line: 0 });
  p1.position.set(2.2, 1.65, Z0 + 0.03); root.add(p1);
  stat.add(at(box(0.66, 0.9, 0.02, '#d9d4c6', { r: 0.005 }), 2.2, 1.65, Z0 + 0.012));
  const p2 = panel(0.5, 0.7, posterTex('Mathe', '#c9543d', ['π ≈ 3,14', 'a² + b² = c²', '%  ·  ‰']), { line: 0 });
  p2.rotation.y = -Math.PI / 2; p2.position.set(X1 - 0.03, 1.6, -0.8); root.add(p2);
  const pin = canvasTex(800, 500, (c, w, h) => {
    c.fillStyle = '#c9a27a'; c.fillRect(0, 0, w, h); const R = rng(5);
    const cols = ['#fff6b8', '#cfe8ff', '#ffd6d6', '#d9f2d0', '#ffffff'];
    for (let i = 0; i < 9; i++) { c.save(); c.translate(60 + (i % 5) * 150 + R() * 20, 70 + Math.floor(i / 5) * 210 + R() * 30); c.rotate((R() - 0.5) * 0.2); c.fillStyle = cols[i % 5]; c.fillRect(0, 0, 120, 150); c.fillStyle = 'rgba(40,40,60,0.5)'; for (let k = 0; k < 5; k++) c.fillRect(14, 24 + k * 22, 70 + R() * 30, 6); c.fillStyle = '#c62f35'; c.beginPath(); c.arc(60, 8, 8, 0, TAU); c.fill(); c.restore(); }
  });
  const pb = panel(2.4, 1.3, pin, { line: 0 }); pb.rotation.y = Math.PI; pb.position.set(-1.0, 1.6, Z1 - 0.03); root.add(pb);
  stat.add(at(box(2.5, 1.4, 0.03, '#8a6a4a', { r: 0.01 }), -1.0, 1.6, Z1 - 0.015));
  // Regal hinten
  for (let i = 0; i < 4; i++) {
    stat.add(at(box(0.9, 0.9, 0.4, '#d6c3a5', { r: 0.02 }), 1.6 + i * 0.0, 0.45, Z1 - 0.21));
  }
  stat.add(at(box(2.6, 0.92, 0.42, '#d6c3a5', { r: 0.02 }), 2.6, 0.46, Z1 - 0.22));
  for (let i = 0; i < 6; i++) stat.add(at(box(0.36, 0.3, 0.06, ['#3f6fb5', '#c9543d', '#5f8f6a', '#e0b43a'][i % 4], { r: 0.01 }), 1.6 + i * 0.4, 1.07, Z1 - 0.25));
  // Garderobe rechts hinten
  stat.add(at(box(0.04, 0.08, 2.4, '#8a8f98', { r: 0.01 }), X1 - 0.05, 1.75, 2.6));
  const R = rng(3);
  for (let i = 0; i < 6; i++) stat.add(at(sc(cap(0.15, 0.4, ['#3b5f8a', '#a43c3c', '#2f6b4f', '#d1a24a', '#5a5a66', '#8a4f7d'][i]), 1, 1, 0.45), X1 - 0.14, 1.38 + R() * 0.05, 1.6 + i * 0.4));
  // Feuerlöscher, Mülleimer
  stat.add(at(cyl(0.085, 0.085, 0.5, '#c8302f', { seg: 16 }), X1 - 0.12, 0.62, -2.35));
  stat.add(at(cyl(0.03, 0.03, 0.08, '#2a2a2a', { seg: 8 }), X1 - 0.12, 0.92, -2.35));
  stat.add(at(cyl(0.16, 0.14, 0.42, '#3e6f9e', { seg: 16 }), X1 - 0.25, 0.21, -1.7));
  // Lehrertisch
  stat.add(at(teacherDesk(), 2.0, 0, -3.15));
  stat.add(at(officeChair(), 2.1, 0, -3.75, 0, Math.PI));
  // Deckenlampen (leuchtend)
  for (const x of [-2.6, 0, 2.6]) for (const z of [-2.8, -0.5, 1.8, 3.8]) {
    stat.add(at(box(0.66, 0.05, 0.66, '#d8d8d4', { r: 0.01 }), x, H - 0.03, z));
    const l = at(box(0.58, 0.02, 0.58, '#ffffff', { r: 0.004, emissive: '#fffef6', ei: 0.9, line: 0 }), x, H - 0.06, z);
    l.castShadow = false; stat.add(l);
  }
  // Beamer
  stat.add(at(cyl(0.02, 0.02, 0.4, METAL, { seg: 8 }), -0.6, H - 0.2, -1.2));
  stat.add(at(box(0.36, 0.12, 0.3, '#e8e8e6', { r: 0.03 }), -0.6, H - 0.42, -1.2));
  // Tische und Stühle
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    const [x, z] = deskPos(c, r);
    stat.add(at(studentDesk(), x, 0, z));
    stat.add(at(chair(), x, 0, z + 0.48));
  }
  bake(stat);
  // Tür (beweglich, Scharnier vorn)
  const door = new THREE.Group();
  door.position.set(X1 + 0.02, 0, DOOR.z - DOOR.w / 2);
  const leaf = new THREE.Group(); door.add(leaf);
  leaf.add(at(box(0.05, DOOR.h - 0.02, DOOR.w - 0.04, '#b8875f', { r: 0.01 }), 0, DOOR.h / 2, DOOR.w / 2));
  leaf.add(at(box(0.06, 0.7, 0.16, '#9fc3d8', { r: 0.01, line: 0.003 }), 0, 1.45, DOOR.w * 0.72));
  leaf.add(at(box(0.08, 0.03, 0.14, '#c9ccd2', { r: 0.01 }), -0.05, 1.02, DOOR.w * 0.86));
  root.add(door);
  root.add(at(box(0.08, DOOR.h + 0.06, 0.06, '#9aa0a8', { r: 0.01 }), X1 - 0.02, DOOR.h / 2, DOOR.z - DOOR.w / 2 - 0.03));
  root.add(at(box(0.08, DOOR.h + 0.06, 0.06, '#9aa0a8', { r: 0.01 }), X1 - 0.02, DOOR.h / 2, DOOR.z + DOOR.w / 2 + 0.03));
  root.add(at(box(0.08, 0.06, DOOR.w + 0.12, '#9aa0a8', { r: 0.01 }), X1 - 0.02, DOOR.h + 0.03, DOOR.z));
  root.userData.door = door;
  // kurzes Flurstück hinter der Tür (sichtbar, wenn sie offen ist)
  {
    const fl = new THREE.Group();
    fl.add(at(box(2.8, 0.05, 7, '#d9d3c6', { r: 0 }), X1 + 1.65, -0.025, DOOR.z));
    fl.add(at(box(2.8, 0.05, 7, '#f3f2ee', { r: 0 }), X1 + 1.65, H + 0.02, DOOR.z));
    fl.add(at(box(0.2, 1.2, 7, '#a6d6c2', { r: 0 }), X1 + 3.1, 0.6, DOOR.z));
    fl.add(at(box(0.2, H - 1.2, 7, '#f1eee6', { r: 0 }), X1 + 3.1, 1.2 + (H - 1.2) / 2, DOOR.z));
    fl.add(at(box(0.03, 0.06, 7, '#5f9f86', { r: 0.005 }), X1 + 2.99, 1.21, DOOR.z));
    const l = at(box(0.6, 0.02, 1.2, '#ffffff', { r: 0.004, emissive: '#fffef6', ei: 0.9, line: 0 }), X1 + 1.65, H - 0.04, DOOR.z); l.castShadow = false; fl.add(l);
    bake(fl); root.add(fl);
  }
  // Prüfungsblätter auf den Tischen (außer Leo, der bekommt ein eigenes)
  const sheetsG = new THREE.Group();
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    if (c === SEAT.LEO[0] && r === SEAT.LEO[1]) continue;
    const [x, z] = deskPos(c, r);
    const s = at(box(0.21, 0.002, 0.297, '#fbfaf5', { r: 0.0008, line: 0.0025 }), x + (r % 2 ? 0.05 : -0.04), DESK_Y + 0.002, z + 0.04, 0, (c - r) * 0.05);
    sheetsG.add(s);
  }
  bake(sheetsG); root.add(sheetsG);
  root.add(outside());
  return root;
}

// ---------- Mitschüler ----------
const KID_LOOKS = [
  { hair: '#3b2a20', hairStyle: 'short', top: '#5f8f6a', skin: '#f0c6a2' },
  { hair: '#e3c27a', hairStyle: 'long', top: '#c94c6a', skin: '#f3d2b5' },
  { hair: '#1f2127', hairStyle: 'buzz', top: '#3f6fb5', skin: '#c98e68' },
  { hair: '#8a5a3a', hairStyle: 'pony', top: '#e0b43a', skin: '#f0c6a2' },
  { hair: '#2b211b', hairStyle: 'curly', top: '#6a5a9a', skin: '#a8714f' },
  { hair: '#d8a95a', hairStyle: 'short', top: '#2f6b6f', skin: '#f3cfb0' },
  { hair: '#4a3020', hairStyle: 'long', top: '#e8e4da', skin: '#e2ab84' },
  { hair: '#1f2127', hairStyle: 'short', top: '#a43c3c', skin: '#d9a27c' },
  { hair: '#6b4a2a', hairStyle: 'pony', top: '#7a8a9a', skin: '#f2c29c' },
  { hair: '#c8642c', hairStyle: 'buzz', top: '#4a6a3a', skin: '#f3cfb0' },
  { hair: '#2b211b', hairStyle: 'long', top: '#3a3f5a', skin: '#c98e68' },
  { hair: '#e3c27a', hairStyle: 'short', top: '#d47a3a', skin: '#f0c6a2' },
  { hair: '#3b2a20', hairStyle: 'pony', top: '#5a7fa8', skin: '#e2ab84' },
];
export function classmates() {
  const kids = [];
  let i = 0;
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    const taken = Object.values(SEAT).some(([sc_, sr]) => sc_ === c && sr === r);
    if (taken) continue;
    if ((c === 1 && r === 1) || (c === 0 && r === 1)) continue;   // zwei Plätze vor Leo leer, damit man Tafel, Tür und Noah sieht
    const look = KID_LOOKS[i % KID_LOOKS.length];
    const p = new Person('KID' + i, { ...look, topD: look.top, style: 'hoodie', legs: ['#3d5a8a', '#2e3340', '#4a4a52'][i % 3], shoes: '#f3f3f0', sole: '#cfcfca', s: 0.94 + (i % 3) * 0.02, seed: i, cheeks: i % 2 === 0 });
    const [x, z] = deskPos(c, r);
    kids.push({ p, x, z: z + 0.5, phase: i * 1.7, c, r });
    i++;
  }
  return kids;
}

// ---------- Flur (entlang z, Mitte x = 0) und Büro der Schulleitung (links, x < −1,5) ----------
export const HALLWAY = { X: 1.5, Z0: -15, Z1: 17, H: 3.0 };
export const OFF = { X0: -6.6, X1: -1.5, Z0: 5.0, Z1: 11.0, H: 3.0, doorZ: 8.0, doorW: 1.0 };
const MINT = '#a6d6c2', MINT_D = '#5f9f86', HWALL = '#f1eee6';

function doorTex(label, sub, col = '#1d2433') {
  return signTex(label, sub, { w: 420, h: 150, size: 70, sub: 34, fg: col });
}
function hallDoor(label, sub, o = {}) {
  // Tür in der Wand bei x = const; Blick ins Flurinnere über o.face (+1: Tür zeigt nach +x)
  const g = new THREE.Group(), f = o.face ?? 1;
  g.add(at(box(0.08, 2.18, 1.18, '#9aa0a8', { r: 0.01 }), 0, 1.09, 0));
  g.add(at(box(0.06, 2.08, 1.02, o.color || '#c08a5a', { r: 0.01 }), f * 0.03, 1.05, 0));
  g.add(at(box(0.07, 0.62, 0.16, '#a9cbe0', { r: 0.01, line: 0.003 }), f * 0.045, 1.5, 0.28));
  g.add(at(box(0.09, 0.035, 0.15, '#c9ccd2', { r: 0.01 }), f * 0.07, 1.02, -0.38));
  if (label) { const p = panel(0.46, 0.165, doorTex(label, sub, o.fg), { line: 0 }); p.rotation.y = f > 0 ? Math.PI / 2 : -Math.PI / 2; p.position.set(f * 0.06, 2.38, 0); g.add(p); }
  return g;
}
function lockers(n) {
  const g = new THREE.Group(), cols = ['#3f6fb5', '#e0b43a'];
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * 0.42;
    g.add(at(box(0.48, 1.85, 0.4, cols[Math.floor(i / 4) % 2], { r: 0.012 }), 0, 0.93, z));
    for (let k = 0; k < 4; k++) g.add(at(box(0.01, 0.012, 0.22, '#1d2433', { r: 0.003, line: 0 }), 0.245, 1.55 + k * 0.05, z));
    g.add(at(box(0.03, 0.08, 0.03, '#c9ccd2', { r: 0.008, line: 0.003 }), 0.25, 1.05, z + 0.13));
  }
  return g;
}
function bench(len) {
  const g = new THREE.Group();
  g.add(at(box(0.4, 0.05, len, '#c58f5a', { r: 0.01 }), 0, 0.45, 0));
  for (const z of [-len / 2 + 0.15, len / 2 - 0.15]) g.add(at(box(0.36, 0.43, 0.05, METAL, { r: 0.01 }), 0, 0.215, z));
  return g;
}
export function buildHall() {
  const { X, Z0, Z1, H: HH } = HALLWAY;
  const root = new THREE.Group(), stat = new THREE.Group(); root.add(stat);
  const floorTex = repeatTex(tilesTex('#d9d3c6', 'rgba(70,60,50,0.16)', 2, 256, { speck: true, lw: 3, seed: 3 }), 3, 32);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, Z1 - Z0), M('#ffffff', { map: floorTex, line: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (Z0 + Z1) / 2); floor.receiveShadow = true; root.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, Z1 - Z0), M('#f3f2ee', { line: 0 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, HH, (Z0 + Z1) / 2); root.add(ceil);
  const T = 0.2, L = Z1 - Z0;
  // rechte Wand (x = +X) durchgehend
  for (const sx of [1, -1]) {
    const segs = sx < 0 ? [[Z0, OFF.doorZ - OFF.doorW / 2], [OFF.doorZ + OFF.doorW / 2, Z1]] : [[Z0, Z1]];
    for (const [a, b] of segs) {
      stat.add(at(box(T, 1.2, b - a, MINT, { r: 0 }), sx * (X + T / 2), 0.6, (a + b) / 2));
      stat.add(at(box(T, HH - 1.2, b - a, HWALL, { r: 0 }), sx * (X + T / 2), 1.2 + (HH - 1.2) / 2, (a + b) / 2));
      stat.add(at(box(0.03, 0.06, b - a, MINT_D, { r: 0.005 }), sx * (X - 0.015), 1.21, (a + b) / 2));
      stat.add(at(box(0.03, 0.1, b - a, '#6e7a72', { r: 0.005 }), sx * (X - 0.015), 0.05, (a + b) / 2));
    }
    if (sx < 0) stat.add(at(box(T, HH - 2.2, OFF.doorW, HWALL, { r: 0 }), -(X + T / 2), 2.2 + (HH - 2.2) / 2, OFF.doorZ));
  }
  stat.add(at(box(2 * X + 2 * T, HH, T, HWALL, { r: 0 }), 0, HH / 2, Z1 + T / 2));
  stat.add(at(box(2 * X + 2 * T, HH, T, HWALL, { r: 0 }), 0, HH / 2, Z0 - T / 2));
  stat.add(at(box(2 * X, 1.2, 0.03, MINT, { r: 0 }), 0, 0.6, Z1 - 0.015));
  stat.add(at(box(2 * X, 1.2, 0.03, MINT, { r: 0 }), 0, 0.6, Z0 + 0.015));
  // Türen
  stat.add(at(hallDoor('10B', null, { face: -1 }), X - 0.02, 0, 2.0));
  stat.add(at(hallDoor('10A', null, { face: -1 }), X - 0.02, 0, -6.0));
  stat.add(at(hallDoor('10C', null, { face: 1 }), -X + 0.02, 0, -3.0));
  stat.add(at(hallDoor('Physik', null, { face: 1 }), -X + 0.02, 0, -11.0));
  stat.add(at(hallDoor('Lehrer', 'zimmer', { face: -1 }), X - 0.02, 0, 9.5));
  stat.add(at(hallDoor('Musik', null, { face: 1 }), -X + 0.02, 0, 13.6));
  // Krankenzimmer am Ende (+z): Tür mit rotem Kreuz
  const kz = hallDoor(null, null, { face: -1, color: '#e9e5dc' }); kz.rotation.y = -Math.PI / 2; at(kz, 0, 0, Z1 - 0.02); kz.rotation.y = Math.PI / 2; stat.add(kz);
  const kzs = panel(1.3, 0.36, signTex('KRANKENZIMMER', null, { w: 720, h: 200, size: 92, bg: '#ffffff', fg: '#c62f35', line: '#c62f35' }), { line: 0 });
  kzs.rotation.y = Math.PI; kzs.position.set(0, 2.5, Z1 - 0.03); root.add(kzs);
  const cross = canvasTex(128, 128, (c) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#c62f35'; c.fillRect(44, 12, 40, 104); c.fillRect(12, 44, 104, 40); });
  for (const x of [-0.95, 0.95]) { const p = panel(0.34, 0.34, cross, { line: 0 }); p.rotation.y = Math.PI; p.position.set(x, 1.6, Z1 - 0.03); root.add(p); }
  // Ausgang am anderen Ende (−z): grünes Schild, Glastür
  stat.add(at(box(2.4, 2.4, 0.08, '#8a9099', { r: 0.01 }), 0, 1.2, Z0 + 0.04));
  stat.add(at(box(1.08, 2.2, 0.06, '#bcd9e6', { r: 0.01, line: 0.004 }), -0.56, 1.1, Z0 + 0.08));
  stat.add(at(box(1.08, 2.2, 0.06, '#bcd9e6', { r: 0.01, line: 0.004 }), 0.56, 1.1, Z0 + 0.08));
  const exitS = panel(0.9, 0.3, signTex('AUSGANG', null, { w: 480, h: 160, size: 84, bg: '#1f8a4c', fg: '#ffffff', line: '#ffffff' }), { lit: false });
  exitS.position.set(0, 2.62, Z0 + 0.06); root.add(exitS);
  // Schulleitung (links bei z = 8): Schild neben der Tür
  const sl = panel(0.62, 0.3, signTex('SCHULLEITUNG', 'Hr. Hahn', { w: 560, h: 270, size: 66, sub: 52, bg: '#ffffff', fg: '#1d2433' }), { line: 0 });
  sl.rotation.y = Math.PI / 2; sl.position.set(-X + 0.025, 1.55, OFF.doorZ - 0.95); root.add(sl);
  stat.add(at(box(0.08, 2.18, 0.07, '#9aa0a8', { r: 0.01 }), -X + 0.01, 1.09, OFF.doorZ - OFF.doorW / 2 - 0.035));
  stat.add(at(box(0.08, 2.18, 0.07, '#9aa0a8', { r: 0.01 }), -X + 0.01, 1.09, OFF.doorZ + OFF.doorW / 2 + 0.035));
  stat.add(at(box(0.08, 0.07, OFF.doorW + 0.14, '#9aa0a8', { r: 0.01 }), -X + 0.01, 2.2, OFF.doorZ));
  // Spinde, Bank, Pinnwand, Mülleimer, Feuerlöscher
  stat.add(at(lockers(8), -X + 0.25, 0, -7.0));
  stat.add(at(bench(1.8), X - 0.26, 0, -2.0));
  const pin = canvasTex(700, 420, (c, w, h) => {
    c.fillStyle = '#c9a27a'; c.fillRect(0, 0, w, h); const R = rng(11);
    const cols = ['#fff6b8', '#cfe8ff', '#ffd6d6', '#d9f2d0', '#ffffff'];
    const titles = ['AG Theater', 'Schulfest', 'Fundsachen', 'Mensa-Plan', 'Nachhilfe', 'Chor'];
    for (let i = 0; i < 6; i++) { c.save(); c.translate(40 + (i % 3) * 225 + R() * 20, 40 + Math.floor(i / 3) * 190 + R() * 20); c.rotate((R() - 0.5) * 0.14); c.fillStyle = cols[i % 5]; c.fillRect(0, 0, 170, 150); c.fillStyle = '#26335f'; c.font = '700 34px Caveat'; c.fillText(titles[i], 14, 40); c.fillStyle = 'rgba(40,40,60,0.45)'; for (let k = 0; k < 4; k++) c.fillRect(14, 62 + k * 20, 100 + R() * 40, 6); c.fillStyle = '#c62f35'; c.beginPath(); c.arc(85, 8, 8, 0, TAU); c.fill(); c.restore(); }
  });
  const pb = panel(1.6, 0.96, pin, { line: 0 }); pb.rotation.y = -Math.PI / 2; pb.position.set(X - 0.03, 1.75, 5.2); root.add(pb);
  stat.add(at(box(0.03, 1.04, 1.68, '#8a6a4a', { r: 0.01 }), X - 0.015, 1.75, 5.2));
  stat.add(at(cyl(0.085, 0.085, 0.5, '#c8302f', { seg: 16 }), X - 0.12, 0.62, -9.0));
  stat.add(at(cyl(0.17, 0.15, 0.5, '#2f6b4f', { seg: 16 }), -X + 0.22, 0.25, 11.2));
  // Deckenlampen
  for (let z = Z0 + 1.5; z < Z1; z += 3) {
    stat.add(at(box(0.7, 0.05, 1.3, '#d8d8d4', { r: 0.01 }), 0, HH - 0.03, z));
    const l = at(box(0.6, 0.02, 1.2, '#ffffff', { r: 0.004, emissive: '#fffef6', ei: 0.9, line: 0 }), 0, HH - 0.06, z); l.castShadow = false; stat.add(l);
  }
  bake(stat);
  root.add(buildOffice());
  return root;
}

// ---------- Büro ----------
export function familyTex() {
  // Bildschirm: „Elternkartei“ mit Comic-Porträts (frei erfunden), Plan der Abholung
  return canvasTex(1024, 640, (c, w, h) => {
    c.fillStyle = '#0f1726'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1e2b45'; c.fillRect(0, 0, w, 86);
    c.fillStyle = '#e8eefc'; c.font = '700 52px Oswald'; c.fillText('ELTERNKARTEI · KLASSE 10B', 28, 62);
    c.fillStyle = '#ff5a5f'; c.beginPath(); c.arc(w - 46, 43, 14, 0, TAU); c.fill();
    const fams = [['BERGER', '#5a3a26', '#3f6fb5'], ['YILMAZ', '#2b211b', '#c94c6a'], ['KRAUSE', '#c8642c', '#5f8f6a'], ['NEUMANN', '#e3c27a', '#6a5a9a'], ['SCHULZ', '#1f2127', '#e0b43a'], ['HOFFMANN', '#8a5a3a', '#2f6b6f']];
    fams.forEach(([n, hair, shirt], i) => {
      const x = 28 + (i % 3) * 252, y = 110 + Math.floor(i / 3) * 250;
      c.fillStyle = '#f4f2ec'; rrect(c, x, y, 232, 230, 14); c.fill();
      c.fillStyle = '#dfe6fb'; rrect(c, x + 14, y + 14, 204, 140, 10); c.fill();
      c.fillStyle = shirt; c.beginPath(); c.ellipse(x + 116, y + 168, 62, 40, 0, Math.PI, TAU); c.fill();
      c.fillStyle = ['#f0c6a2', '#c98e68', '#f3d2b5'][i % 3]; c.beginPath(); c.arc(x + 116, y + 84, 40, 0, TAU); c.fill();
      c.fillStyle = hair; c.beginPath(); c.arc(x + 116, y + 74, 41, Math.PI * 1.05, Math.PI * 1.95); c.fill();
      c.fillStyle = '#1d2433'; c.beginPath(); c.arc(x + 102, y + 88, 4.5, 0, TAU); c.arc(x + 130, y + 88, 4.5, 0, TAU); c.fill();
      c.fillStyle = '#1d2433'; c.font = '700 36px Oswald'; c.fillText(n, x + 16, y + 206);
      if (i === 0) {
        c.save(); c.translate(x + 120, y + 112); c.rotate(-0.25); c.strokeStyle = '#ff3b3b'; c.lineWidth = 8; c.strokeRect(-98, -30, 196, 60);
        c.fillStyle = '#ff3b3b'; c.font = '700 44px Oswald'; c.textAlign = 'center'; c.fillText('GESUCHT', 0, 16); c.restore();
      } else { c.fillStyle = '#2f8f5b'; c.font = '700 30px Oswald'; c.fillText('✓', x + 196, y + 206); }
    });
    c.fillStyle = '#16213a'; c.fillRect(788, 100, 220, 520);
    c.fillStyle = '#ffd25a'; c.font = '700 40px Oswald'; c.fillText('PLAN 10B', 806, 150);
    c.fillStyle = '#e8eefc'; c.font = '600 32px Oswald';
    ['Abholung', '11:30 Uhr', 'Kleinbus', 'Hinterhof'].forEach((s, i) => c.fillText(s, 806, 208 + i * 46));
    c.fillStyle = '#ff5a5f'; c.font = '700 34px Oswald'; c.fillText('1 von 24', 806, 420); c.fillText('abgeholt', 806, 460);
    c.fillStyle = '#2a3a5e'; c.fillRect(806, 500, 184, 22); c.fillStyle = '#ff5a5f'; c.fillRect(806, 500, 22, 22);
  }, { mip: true });
}
function bookshelf(w, h) {
  const g = new THREE.Group();
  g.add(at(box(w, h, 0.36, '#8a5a3a', { r: 0.015 }), 0, h / 2, 0));
  const R = rng(17), cols = ['#3f6fb5', '#c9543d', '#5f8f6a', '#e0b43a', '#6a5a9a', '#2f6b6f', '#d9cfbd'];
  const shelves = 5;
  for (let s = 0; s < shelves; s++) {
    const y = 0.12 + s * (h - 0.2) / shelves;
    g.add(at(box(w - 0.08, 0.025, 0.32, '#a67450', { r: 0.005 }), 0, y, 0.02));
    let x = -w / 2 + 0.08;
    while (x < w / 2 - 0.12) {
      const bw = 0.03 + R() * 0.035, bh = 0.2 + R() * 0.12;
      g.add(at(box(bw, bh, 0.24, cols[Math.floor(R() * cols.length)], { r: 0.004, line: 0.003 }), x + bw / 2, y + bh / 2 + 0.013, 0.04, 0, 0, R() < 0.1 ? 0.2 : 0));
      x += bw + 0.004;
    }
  }
  return g;
}
export function buildOffice() {
  const { X0, X1, Z0, Z1, H: HH, doorZ, doorW } = OFF;
  const root = new THREE.Group(), stat = new THREE.Group(); root.add(stat);
  // Teppich
  const carpet = canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#8d2f35'; c.fillRect(0, 0, w, h); const R = rng(4); for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.04})`; c.fillRect(R() * w, R() * h, 2, 2); } });
  repeatTex(carpet, 3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), M('#ffffff', { map: carpet, line: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((X0 + X1) / 2, 0.002, (Z0 + Z1) / 2); floor.receiveShadow = true; root.add(floor);
  stat.add(at(box(X1 - X0 - 1.6, 0.012, Z1 - Z0 - 1.8, '#b0464c', { r: 0, line: 0 }), (X0 + X1) / 2 - 0.2, 0.008, (Z0 + Z1) / 2));
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), M('#f3f1ec', { line: 0 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set((X0 + X1) / 2, HH, (Z0 + Z1) / 2); root.add(ceil);
  const OW = '#ece2d2', T = 0.2;
  stat.add(at(box(X1 - X0, HH, T, OW, { r: 0 }), (X0 + X1) / 2, HH / 2, Z0 - T / 2));
  stat.add(at(box(X1 - X0, HH, T, OW, { r: 0 }), (X0 + X1) / 2, HH / 2, Z1 + T / 2));
  // Fensterwand (x = X0)
  const wa = 6.6, wb = 9.4, sill = 0.95, wtop = 2.6;
  stat.add(at(box(T, HH, wa - Z0, OW, { r: 0 }), X0 - T / 2, HH / 2, (Z0 + wa) / 2));
  stat.add(at(box(T, HH, Z1 - wb, OW, { r: 0 }), X0 - T / 2, HH / 2, (wb + Z1) / 2));
  stat.add(at(box(T, sill, wb - wa, OW, { r: 0 }), X0 - T / 2, sill / 2, (wa + wb) / 2));
  stat.add(at(box(T, HH - wtop, wb - wa, OW, { r: 0 }), X0 - T / 2, wtop + (HH - wtop) / 2, (wa + wb) / 2));
  { const w = windowUnit(wb - wa, wtop - sill, { blinds: true, slats: 16 }); at(w, X0 - 0.05, sill, (wa + wb) / 2); stat.add(w); }
  const sky = panel(wb - wa + 0.4, wtop - sill + 0.4, canvasTex(256, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9cc6ea'); g.addColorStop(0.7, '#d9e9f3'); g.addColorStop(0.72, '#7fae66'); g.addColorStop(1, '#6f9f58'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#5f8f4c'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(i * 32, 180, 26, 0, TAU); c.fill(); } }), { lit: false });
  sky.rotation.y = Math.PI / 2; sky.position.set(X0 - 0.6, (sill + wtop) / 2, (wa + wb) / 2); root.add(sky);
  // Türwand (x = X1): Die Flurwand steht schon bei x −1,7…−1,5. Davor (bürowärts) nur eine dünne Verkleidung,
  // sonst liegen zwei Wände im selben Raum und die Mintfarbe des Flurs scheint ins Büro.
  const DW = X1 - 0.2 - 0.02, segA = doorZ - doorW / 2 - Z0, segB = Z1 - doorZ - doorW / 2;
  stat.add(at(box(0.03, HH, segA, OW, { r: 0 }), DW, HH / 2, (Z0 + doorZ - doorW / 2) / 2));
  stat.add(at(box(0.03, HH, segB, OW, { r: 0 }), DW, HH / 2, (doorZ + doorW / 2 + Z1) / 2));
  stat.add(at(box(0.03, HH - 2.2, doorW, OW, { r: 0 }), DW, 2.2 + (HH - 2.2) / 2, doorZ));
  stat.add(at(box(0.03, 0.08, segA, '#7a5236', { r: 0.005 }), DW - 0.03, 0.92, (Z0 + doorZ - doorW / 2) / 2));
  stat.add(at(box(0.03, 0.08, segB, '#7a5236', { r: 0.005 }), DW - 0.03, 0.92, (doorZ + doorW / 2 + Z1) / 2));
  // Laibung (Zarge) in der Öffnung
  for (const s of [-1, 1]) stat.add(at(box(0.26, 2.2, 0.02, '#9aa0a8', { r: 0.004 }), X1 - 0.11, 1.1, doorZ + s * (doorW / 2 - 0.01)));
  stat.add(at(box(0.26, 0.02, doorW, '#9aa0a8', { r: 0.004 }), X1 - 0.11, 2.19, doorZ));
  // Holzleiste
  for (const [z, ry] of [[Z0 + 0.02, 0], [Z1 - 0.02, 0]]) stat.add(at(box(X1 - X0, 0.08, 0.03, '#7a5236', { r: 0.005 }), (X0 + X1) / 2, 0.92, z, 0, ry));
  // Schreibtisch (lange Seite entlang z), Stuhl dahinter
  const dx = -4.55, dz = 8.0;
  stat.add(at(box(0.9, 0.05, 1.8, '#7a4f33', { r: 0.012 }), dx, 0.76, dz));
  stat.add(at(box(0.04, 0.72, 1.7, '#6b442c', { r: 0.01 }), dx + 0.42, 0.37, dz));
  for (const sz of [-1, 1]) stat.add(at(box(0.84, 0.72, 0.05, '#6b442c', { r: 0.01 }), dx, 0.37, dz + sz * 0.86));
  stat.add(at(officeChair('#26304a'), dx - 0.85, 0, dz, 0, Math.PI / 2));
  // Tastatur, Telefon, Akten, Stifthalter, Namensschild
  stat.add(at(box(0.16, 0.02, 0.44, '#2a2d34', { r: 0.006 }), dx - 0.12, 0.795, dz - 0.05));
  stat.add(at(box(0.2, 0.06, 0.16, '#2a2d34', { r: 0.02 }), dx + 0.05, 0.81, dz - 0.7));
  for (let i = 0; i < 4; i++) stat.add(at(box(0.24, 0.04, 0.32, ['#c9543d', '#3f6fb5', '#e0b43a', '#5f8f6a'][i], { r: 0.006 }), dx + 0.15, 0.805 + i * 0.04, dz + 0.55, 0, i * 0.08));
  stat.add(at(cyl(0.035, 0.035, 0.1, '#5a5f6a', { seg: 12 }), dx + 0.28, 0.83, dz - 0.4));
  const nm = panel(0.3, 0.07, signTex('Dr. K. Hahn', 'Schulleiter', { w: 420, h: 110, size: 46, sub: 30, bg: '#d9b98a', fg: '#2a1f19', line: '#7a5236' }), { line: 0 });
  nm.rotation.y = Math.PI / 2; nm.position.set(dx + 0.42, 0.83, dz - 0.15); nm.rotation.x = 0; root.add(nm);
  stat.add(at(box(0.04, 0.07, 0.31, '#7a5236', { r: 0.008 }), dx + 0.4, 0.82, dz - 0.15, 0, 0, 0.3));
  // Bildschirm (dreht zur Tür)
  const mon = new THREE.Group();
  mon.add(at(box(0.05, 0.42, 0.68, '#1c1e24', { r: 0.012 }), 0, 0.3, 0));
  const scr = panel(0.62, 0.38, familyTex(), { lit: false }); scr.rotation.y = Math.PI / 2; scr.position.set(0.027, 0.3, 0); mon.add(scr);
  mon.add(at(box(0.05, 0.2, 0.06, '#2a2d34', { r: 0.01 }), -0.04, 0.09, 0));
  mon.add(at(box(0.18, 0.02, 0.22, '#2a2d34', { r: 0.006 }), -0.04, 0.0, 0));
  mon.position.set(dx - 0.1, 0.785, dz + 0.42); mon.rotation.y = -0.12;
  root.add(mon); root.userData.monitor = mon; root.userData.screen = scr;
  // Regal links (Wand z = Z1), Aktenschrank, Pflanze, Bilder, Uhr, Lampe
  stat.add(at(bookshelf(2.2, 2.1), -4.0, 0, Z1 - 0.2, 0, Math.PI));
  stat.add(at(box(0.5, 1.2, 0.6, '#9aa0a8', { r: 0.015 }), -2.3, 0.6, Z0 + 0.32));
  for (let i = 0; i < 3; i++) stat.add(at(box(0.44, 0.012, 0.012, '#5a5f6a', { r: 0.003, line: 0 }), -2.3, 0.3 + i * 0.38, Z0 + 0.625));
  stat.add(at(cyl(0.2, 0.15, 0.38, '#c9543d', { seg: 16 }), -6.1, 0.19, Z0 + 0.45));
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; stat.add(at(sc(sph(0.16, '#5f9f4b', { ws: 10, hs: 8 }), 0.6, 1.5, 0.6), -6.1 + Math.cos(a) * 0.12, 0.62 + (i % 3) * 0.08, Z0 + 0.45 + Math.sin(a) * 0.12, Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4)); }
  const cert = canvasTex(300, 220, (c, w, h) => { c.fillStyle = '#fbf8ee'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b08a3a'; c.lineWidth = 10; c.strokeRect(12, 12, w - 24, h - 24); c.fillStyle = '#3a2a1a'; c.font = '700 34px Caveat'; c.textAlign = 'center'; c.fillText('Urkunde', w / 2, 70); c.fillStyle = 'rgba(40,40,40,.5)'; for (let i = 0; i < 4; i++) c.fillRect(60, 100 + i * 22, 180, 6); c.fillStyle = '#c62f35'; c.beginPath(); c.arc(w - 60, h - 52, 18, 0, TAU); c.fill(); });
  for (const [z, y] of [[6.0, 1.75], [6.0, 1.25], [10.0, 1.65]]) { const p = panel(0.42, 0.31, cert, { line: 0 }); p.rotation.y = Math.PI / 2; p.position.set(X0 + 0.03, y, z); root.add(p); stat.add(at(box(0.02, 0.35, 0.46, '#3a2a1a', { r: 0.005 }), X0 + 0.012, y, z)); }
  stat.add(at(box(0.7, 0.05, 0.7, '#d8d8d4', { r: 0.01 }), -4.0, HH - 0.03, 8.0));
  const l = at(box(0.6, 0.02, 0.6, '#ffffff', { r: 0.004, emissive: '#fff4e0', ei: 0.9, line: 0 }), -4.0, HH - 0.06, 8.0); l.castShadow = false; stat.add(l);
  bake(stat);
  // Tür (Scharnier bei z = doorZ + doorW/2, schwingt mit positivem Winkel ins Büro)
  const door = new THREE.Group(); door.position.set(X1 - 0.04, 0, doorZ + doorW / 2);
  door.add(at(box(0.05, 2.08, doorW - 0.04, '#8a5a3a', { r: 0.01 }), 0, 1.05, -doorW / 2));
  door.add(at(box(0.07, 0.035, 0.14, '#c9ccd2', { r: 0.01 }), 0.04, 1.02, -doorW * 0.86));
  door.add(at(box(0.07, 0.035, 0.14, '#c9ccd2', { r: 0.01 }), -0.04, 1.02, -doorW * 0.86));
  root.add(door); root.userData.door = door;
  return root;
}
