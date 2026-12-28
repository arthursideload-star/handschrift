// Figuren: Toon-Menschen mit Gelenken (Becken, Wirbelsäule, Kopf, Arme mit IK, Beine, Hände mit Fingern),
// Gesicht (Augen mit Lidern und Pupillen, Brauen, Mund als Leinwand-Abziehbild), Frisuren, Kleidung.
// Die Figur schaut in ihrem eigenen Raum nach +z, ihre linke Seite ist +x.
import * as THREE from 'three';
import { M, box, cyl, sph, cap, tor, at, sc, grp, TAU, V3, clamp, lerp, smooth, rng, canvasTex, rrect } from './kit.js';

const PELVIS_Y = 0.96;
const UA = 0.265, FA = 0.235;  // Oberarm, Unterarm (Gelenkabstand)
const TH = 0.415, SH = 0.415;  // Oberschenkel, Schienbein
const HR = 0.118;              // Kopfradius
const LINE_S = 0.0032;         // feine Kontur für kleine Teile

// ---------- Kleidung und Aussehen ----------
export const SPECS = {
  LEO:    { skin: '#f2c29c', hair: '#5a3a26', hairStyle: 'short', top: '#8e2f3a', topD: '#6f2230', style: 'hoodie', legs: '#3d5a8a', shoes: '#f3f3f0', sole: '#d9d9d4', s: 0.96 },
  EMIL:   { skin: '#e2ab84', hair: '#3a2a22', hairStyle: 'curly', top: '#e07b2e', topD: '#bf6322', style: 'hoodie', legs: '#46506a', shoes: '#2d2f36', sole: '#f0f0ea', s: 0.95, eye: '#3b2a20', cheeks: true },
  NOAH:   { skin: '#f3cfb0', hair: '#c8642c', hairStyle: 'short', top: '#a9b2bc', topD: '#8d96a1', style: 'hoodie', legs: '#384058', shoes: '#f3f3f0', sole: '#cfcfca', s: 0.95, freckles: true, cheeks: true },
  BRANDT: { skin: '#f0c6a2', hair: '#8a7a6e', hairStyle: 'bun', top: '#2f6f73', topD: '#245659', style: 'cardigan', shirt: '#f3eee5', legs: '#3a3f4f', shoes: '#4a3a32', sole: '#2e2420', s: 0.97, glasses: 'rect', lips: '#b5525a' },
  VOSS:   { skin: '#e3b997', hair: '#1f2127', hairStyle: 'slick', top: '#26282e', topD: '#1b1c21', style: 'suit', shirt: '#3a3d45', legs: '#1f2025', shoes: '#141418', sole: '#141418', s: 1.04, shades: true, badge: true },
  HAHN:   { skin: '#efc4a2', hair: '#e9e6df', hairStyle: 'bald', top: '#d3e2f2', topD: '#b4c6da', style: 'vest', vest: '#2c3d63', tie: '#8a1f2b', legs: '#30364a', shoes: '#3a2a22', sole: '#2a1f19', s: 1.0, glasses: 'round', mustache: true },
};

// ---------- Geometrie-Helfer ----------
function headGeo() {
  const g = new THREE.SphereGeometry(HR, 32, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    y *= 1.1;
    if (y < 0) { const k = 1 - 0.2 * Math.pow(-y / (HR * 1.1), 1.7); x *= k; z *= k; }
    if (z < 0) z *= 0.95;
    if (z > 0 && y < 0) z *= 1 + 0.06 * (-y / HR);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}
/** Kopfoberfläche (Abstand vom Kopfmittelpunkt) in Höhe y (relativ), Blickrichtung vorn */
function headFrontZ(y) {
  const yy = y / 1.1; const r = Math.sqrt(Math.max(0, HR * HR - yy * yy));
  let z = r; if (y < 0) { z *= 1 - 0.2 * Math.pow(-y / (HR * 1.1), 1.7); z *= 1 + 0.06 * (-y / HR); }
  return z;
}

function hairCap(color, k = 1.06, tilt = -0.32, cover = 0.56) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(HR * k, 30, 18, 0, TAU, 0, Math.PI * cover), M(color));
  m.scale.set(1, 1.1, 1);
  m.rotation.x = tilt;
  m.castShadow = true;
  return m;
}

function deformHead(x, y, z) {
  y *= 1.1;
  if (y < 0) { const k = 1 - 0.2 * Math.pow(-y / (HR * 1.1), 1.7); x *= k; z *= k; }
  if (z < 0) z *= 0.95;
  if (z > 0 && y < 0) z *= 1 + 0.06 * (-y / HR);
  return [x, y, z];
}
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
/** Haare als Schale über dem Kopf: Haaransatz als Funktion der Richtung, außerhalb liegt die Schale im Kopf. */
function hairShell(color, o) {
  const g = new THREE.SphereGeometry(HR, 56, 36);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x0 = p.getX(i) / HR, y0 = p.getY(i) / HR, z0 = p.getZ(i) / HR;
    const az = Math.atan2(x0, z0), a = Math.abs(az) / Math.PI;
    let mask;
    if (o.band) {
      mask = sstep(o.band[0] - 0.06, o.band[0] + 0.03, y0) * (1 - sstep(o.band[1] - 0.03, o.band[1] + 0.06, y0)) * sstep(0.3, 0.46, a);
    } else {
      let hl = lerp(o.front ?? 0.45, o.back ?? -0.55, Math.pow(a, o.pow ?? 1.1));
      hl += (o.ear ?? 0.28) * Math.exp(-Math.pow((a - 0.5) / 0.11, 2));
      if (o.bangs) hl -= o.bangs * Math.max(0, 1 - a / (o.bangW ?? 0.3)) * (0.55 + 0.45 * Math.cos(az * (o.bangN ?? 10)));
      if (o.part) hl += o.part * Math.exp(-Math.pow((az - 0.35) / 0.12, 2));
      mask = sstep(hl - 0.09, hl + 0.025, y0);
    }
    let th = (o.th ?? 0.06) * mask;
    if (o.curl) th += o.curl * mask * (0.5 + 0.5 * Math.sin(x0 * 19 + 1.3) * Math.sin(y0 * 17 + 0.7) * Math.sin(z0 * 21 + 2.1));
    if (o.puff) th += o.puff * mask * sstep(0.2, 0.9, y0);
    const r = mask > 0.002 ? 1 + th : 0.965;
    const [x, y, z] = deformHead(x0 * HR * r, y0 * HR * r, z0 * HR * r);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, M(color, { line: o.line ?? 0.0045 }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function makeHair(spec) {
  const g = new THREE.Group();
  const c = spec.hair;
  switch (spec.hairStyle) {
    case 'short': g.add(hairShell(c, { front: 0.68, back: -0.5, th: 0.075, bangs: 0.1, bangN: 11, puff: 0.03 })); break;
    case 'buzz': g.add(hairShell(c, { front: 0.7, back: -0.45, th: 0.035 })); break;
    case 'curly': g.add(hairShell(c, { front: 0.64, back: -0.62, ear: 0.18, th: 0.11, curl: 0.06, bangs: 0.1, bangN: 8, puff: 0.06 })); break;
    case 'slick': g.add(hairShell(c, { front: 0.7, back: -0.5, th: 0.05, part: 0.1, puff: 0.02 })); break;
    case 'bun': {
      g.add(hairShell(c, { front: 0.66, back: -0.52, ear: 0.12, th: 0.055, bangs: 0.05, bangN: 4 }));
      g.add(at(sph(0.062, c, { ws: 18, hs: 14 }), 0, HR * 1.1, -HR * 0.68));
      g.add(at(tor(0.045, 0.01, '#6b5e55', { ts: 20, line: 0.003 }), 0, HR * 1.0, -HR * 0.58, -0.95));
      break;
    }
    case 'bald': g.add(hairShell(c, { band: [-0.38, 0.12], th: 0.075, curl: 0.03 })); break;
    case 'long': {
      g.add(hairShell(c, { front: 0.64, back: -0.95, ear: -0.25, th: 0.07, bangs: 0.12, bangN: 7 }));
      g.add(at(sc(cap(0.1, 0.18, c), 1.2, 1, 0.42), 0, -0.07, -0.072));
      break;
    }
    case 'pony': {
      g.add(hairShell(c, { front: 0.64, back: -0.5, th: 0.055, bangs: 0.08, bangN: 6 }));
      g.add(at(cap(0.036, 0.16, c), 0, -0.01, -0.15, 0.42));
      g.add(at(sph(0.032, c), 0, 0.07, -0.125));
      break;
    }
  }
  return g;
}

/** Rumpf als Drehkörper (Taille → Schultern → Halsansatz), Querschnitt oval */
const TORSO_PROFILE = [[0.0, -0.27], [0.132, -0.265], [0.14, -0.22], [0.142, -0.12], [0.151, 0.0], [0.162, 0.1], [0.166, 0.165], [0.146, 0.21], [0.104, 0.236], [0.062, 0.25], [0.0, 0.256]];
function torsoGeo(scale = 1, top = 1) {
  const pts = TORSO_PROFILE.filter((p, i) => top >= 1 || p[1] < 0.2).map(([r, y]) => new THREE.Vector2(r * scale, y));
  return new THREE.LatheGeometry(pts, 30);
}

// ---------- Hand ----------
const FINGERS = [[0.027, 0.074, 0.0098], [0.009, 0.082, 0.0102], [-0.009, 0.077, 0.0098], [-0.027, 0.062, 0.009]];
function makeHand(skin, side) {
  // side: +1 linke Hand (Daumen bei +x), -1 rechte
  const h = new THREE.Group();
  const palm = at(box(0.076, 0.082, 0.03, skin, { r: 0.013 }), 0, -0.047, 0);
  h.add(palm);
  const fingers = [];
  for (const [fx, len, r] of FINGERS) {
    const j1 = at(new THREE.Group(), fx * side, -0.086, 0.001);
    const l1 = len * 0.55, l2 = len * 0.45;
    j1.add(at(cap(r, l1, skin, { cs: 3, rs: 10 }), 0, -l1 / 2, 0));
    const j2 = at(new THREE.Group(), 0, -l1, 0);
    j2.add(at(cap(r * 0.94, l2, skin, { cs: 3, rs: 10 }), 0, -l2 / 2, 0));
    j1.add(j2); h.add(j1);
    fingers.push([j1, j2]);
  }
  const t0 = at(new THREE.Group(), 0.037 * side, -0.026, -0.008);
  t0.add(at(cap(0.0115, 0.032, skin, { cs: 3, rs: 10 }), 0, -0.018, 0));
  const t1 = at(new THREE.Group(), 0, -0.037, 0);
  t1.add(at(cap(0.0105, 0.026, skin, { cs: 3, rs: 10 }), 0, -0.014, 0));
  t0.add(t1); h.add(t0);
  h.userData = { fingers, thumb: [t0, t1], side };
  return h;
}
/** Handform: curl 0..1 je Finger [Zeige, Mittel, Ring, Klein], thumb 0..1, spread */
export function shapeHand(h, o) {
  const { fingers, thumb: [t0, t1], side } = h.userData;
  const curl = Array.isArray(o.curl) ? o.curl : [o.curl ?? 0.2, o.curl ?? 0.2, o.curl ?? 0.2, o.curl ?? 0.2];
  const spread = o.spread ?? 0.05;
  fingers.forEach(([j1, j2], i) => {
    const c = curl[i];
    j1.rotation.set(c * 1.5, 0, (1.5 - i) * spread * side);
    j2.rotation.set(c * 1.45, 0, 0);
  });
  const t = o.thumb ?? 0.2;
  t0.rotation.set(0.35 + t * 0.55, 0, side * (0.55 - t * 0.5));
  t0.rotation.y = -side * t * 0.9;
  t1.rotation.set(t * 0.9, 0, 0);
}
export const HANDS = {
  relaxed: { curl: [0.25, 0.3, 0.35, 0.4], thumb: 0.15, spread: 0.04 },
  open: { curl: 0.04, thumb: 0, spread: 0.12 },
  flat: { curl: 0.02, thumb: 0.05, spread: 0.06 },
  fist: { curl: 0.95, thumb: 0.85, spread: 0 },
  point: { curl: [0, 0.95, 0.95, 0.95], thumb: 0.7, spread: 0.02 },
  grip: { curl: [0.62, 0.68, 0.72, 0.76], thumb: 0.55, spread: 0.02 },
  pen: { curl: [0.35, 0.55, 0.8, 0.85], thumb: 0.6, spread: 0.02 },
  claw: { curl: 0.5, thumb: 0.4, spread: 0.1 },
  gun: { curl: [0.25, 0.9, 0.95, 0.95], thumb: 0.5, spread: 0 },
};

// ---------- Pistole (Comic, ohne Details) ----------
export function makePistol() {
  const g = new THREE.Group();
  const dark = '#33363d', mid = '#4a4e57';
  g.add(at(box(0.034, 0.042, 0.19, dark, { r: 0.008 }), 0, 0.03, 0.06));          // Schlitten
  g.add(at(box(0.03, 0.1, 0.05, mid, { r: 0.01 }), 0, -0.035, -0.012, -0.28));    // Griff
  g.add(at(tor(0.022, 0.0055, dark, { arc: Math.PI, ts: 12 }), 0, -0.005, 0.03, 0, Math.PI / 2, Math.PI)); // Abzugsbügel
  g.add(at(cyl(0.008, 0.008, 0.02, '#1c1d21', { seg: 10 }), 0, 0.03, 0.158, Math.PI / 2));             // Mündung
  return g;
}

// ---------- Figur ----------
export class Person {
  constructor(key, specOverride = {}) {
    const spec = { ...(SPECS[key] || {}), ...specOverride };
    this.key = key; this.spec = spec;
    const s = spec.s ?? 1;
    const skin = spec.skin;
    const root = this.root = new THREE.Group();
    root.scale.setScalar(s);
    const J = (name, parent, x, y, z) => { const j = at(new THREE.Group(), x, y, z); j.name = name; parent.add(j); return j; };
    const pelvis = this.pelvis = J('pelvis', root, 0, PELVIS_Y, 0);
    const spine = this.spine = J('spine', pelvis, 0, 0.07, 0);
    const chest = this.chest = J('chest', spine, 0, 0.19, 0);
    const neck = this.neck = J('neck', chest, 0, 0.235, -0.005);
    const head = this.head = J('head', neck, 0, 0.07, 0.01);
    head.scale.setScalar(spec.headScale ?? 1.13);
    this.sh = { L: J('shL', chest, 0.168, 0.165, -0.01), R: J('shR', chest, -0.168, 0.165, -0.01) };
    this.ua = { L: J('uaL', this.sh.L, 0, 0, 0), R: J('uaR', this.sh.R, 0, 0, 0) };
    this.el = { L: J('elL', this.ua.L, 0, -UA, 0), R: J('elR', this.ua.R, 0, -UA, 0) };
    this.wr = { L: J('wrL', this.el.L, 0, -FA, 0), R: J('wrR', this.el.R, 0, -FA, 0) };
    this.hip = { L: J('hipL', pelvis, 0.093, -0.05, 0), R: J('hipR', pelvis, -0.093, -0.05, 0) };
    this.th = { L: J('thL', this.hip.L, 0, 0, 0), R: J('thR', this.hip.R, 0, 0, 0) };
    this.kn = { L: J('knL', this.th.L, 0, -TH, 0), R: J('knR', this.th.R, 0, -TH, 0) };
    this.an = { L: J('anL', this.kn.L, 0, -SH, 0), R: J('anR', this.kn.R, 0, -SH, 0) };

    const top = spec.top, topD = spec.topD || top, legs = spec.legs;
    // Becken / Hose
    pelvis.add(at(sc(sph(0.16, legs, { ws: 20, hs: 12 }), 1.05, 0.62, 0.72), 0, -0.03, 0));
    // Rumpf
    const torso = new THREE.Mesh(torsoGeo(), M(top)); torso.castShadow = true; torso.receiveShadow = true;
    sc(torso, 1, 1, 0.62); chest.add(torso);
    for (const side of ['L', 'R']) this.sh[side].add(at(sph(0.054, top, { ws: 16, hs: 12 }), -0.005 * (side === 'L' ? 1 : -1), -0.02, 0));
    this.addOutfit(spec, chest, pelvis);
    // Hals und Kopf
    neck.add(at(cyl(0.052, 0.056, 0.11, skin, { seg: 14 }), 0, 0.02, 0));
    const hm = new THREE.Mesh(headGeo(), M(skin)); hm.castShadow = true; hm.receiveShadow = true;
    at(hm, 0, 0.125, 0); head.add(hm);
    this.face = at(new THREE.Group(), 0, 0.125, 0); head.add(this.face);
    this.buildFace(spec);
    const hair = makeHair(spec); this.face.add(hair); this.hairMesh = hair;
    // Arme
    this.hands = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      this.ua[side].add(at(cap(0.043, UA - 0.05, top, { rs: 14 }), 0, -UA / 2, 0));
      this.el[side].add(at(cap(0.039, FA - 0.04, top, { rs: 14 }), 0, -FA / 2 + 0.005, 0));
      this.el[side].add(at(sph(0.041, top, { ws: 12, hs: 10 }), 0, 0, 0));
      this.wr[side].add(at(cyl(0.041, 0.039, 0.04, topD, { seg: 14 }), 0, 0.012, 0));  // Bündchen
      const hand = makeHand(skin, -sx);   // gespiegelt: Daumen innen, wenn die Handfläche nach hinten zeigt (anatomisch richtig)
      this.wr[side].add(hand);
      this.hands[side] = hand;
      shapeHand(hand, HANDS.relaxed);
      // Beine
      this.th[side].add(at(cap(0.07, TH - 0.07, legs, { rs: 14 }), 0, -TH / 2, 0));
      this.kn[side].add(at(sph(0.061, legs, { ws: 12, hs: 10 }), 0, 0, 0));
      this.kn[side].add(at(cap(0.056, SH - 0.07, legs, { rs: 14 }), 0, -SH / 2, 0));
      const shoe = grp(
        at(box(0.105, 0.08, 0.25, spec.shoes, { r: 0.035 }), 0, -0.042, 0.055),
        at(box(0.11, 0.022, 0.26, spec.sole, { r: 0.008 }), 0, -0.078, 0.055),
      );
      this.an[side].add(shoe);
    }
    this.mouthOpen = 0;
    root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  addOutfit(spec, chest, pelvis) {
    const top = spec.top, topD = spec.topD || top;
    if (spec.style === 'hoodie') {
      // Kapuze
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.04, 10, 22), M(topD));
      at(hood, 0, 0.27, -0.06, Math.PI / 2 + 0.55); sc(hood, 1.15, 1, 1); chest.add(hood);
      chest.add(at(sc(sph(0.1, topD, { ws: 16, hs: 12 }), 1.3, 0.85, 0.6), 0, 0.235, -0.12));
      // Bändel
      for (const sx of [0.035, -0.035]) chest.add(at(cyl(0.0055, 0.0055, 0.13, '#f1efe8', { seg: 6, line: 0.002 }), sx, 0.15, 0.108, 0.1));
      // Bauchtasche
      chest.add(at(box(0.19, 0.085, 0.02, topD, { r: 0.012, line: 0.0026 }), 0, -0.11, 0.088, -0.05));
      // Bund
      chest.add(at(sc(cyl(0.147, 0.145, 0.05, topD, { seg: 24 }), 1, 1, 0.64), 0, -0.235, 0));
    } else if (spec.style === 'suit') {
      chest.add(at(box(0.07, 0.2, 0.02, spec.shirt, { r: 0.006, line: 0.002 }), 0, 0.14, 0.094, -0.06));   // Hemd im V
      for (const sx of [1, -1]) {
        const lap = at(box(0.045, 0.2, 0.014, '#1b1c21', { r: 0.005, line: 0.0018 }), sx * 0.05, 0.13, 0.1, -0.06, 0, sx * 0.28);
        chest.add(lap);
      }
      chest.add(at(sc(cyl(0.146, 0.162, 0.2, top, { seg: 24 }), 1, 1, 0.66), 0, -0.24, 0));  // Sakko-Saum
      if (spec.badge) {
        chest.add(at(cyl(0.004, 0.004, 0.2, '#b52a35', { seg: 5, line: 0 }), 0.04, 0.13, 0.112, -0.1, 0, 0.12));
        const card = at(box(0.07, 0.05, 0.006, '#f4f2ec', { r: 0.004, line: 0.002 }), 0.055, 0.02, 0.118, -0.12);
        chest.add(card);
        card.add(at(box(0.05, 0.012, 0.002, '#b52a35', { r: 0.001, line: 0 }), 0, 0.012, 0.004));
      }
    } else if (spec.style === 'cardigan') {
      chest.add(at(box(0.07, 0.3, 0.02, spec.shirt, { r: 0.008, line: 0.0026 }), 0, 0.05, 0.1, -0.05));
      for (let i = 0; i < 4; i++) chest.add(at(sph(0.007, '#d9cfbd', { ws: 8, hs: 6, line: 0 }), 0.045, 0.12 - i * 0.075, 0.1));
      chest.add(at(sc(cyl(0.145, 0.16, 0.16, top, { seg: 24 }), 1, 1, 0.64), 0, -0.25, 0));
    } else if (spec.style === 'vest') {
      { const v = new THREE.Mesh(torsoGeo(1.03, 0), M(spec.vest)); sc(v, 1, 1, 0.64); chest.add(v); }
      for (const sx of [1, -1]) chest.add(at(box(0.05, 0.035, 0.012, top, { r: 0.004, line: 0.0024 }), sx * 0.028, 0.232, 0.085, -0.5, 0, sx * 0.5));
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.014, 0.24, 4), M(spec.tie, { line: 0.0026 }));
      at(tie, 0, 0.09, 0.104, -0.06, Math.PI / 4, 0); sc(tie, 1, 1, 1); tie.scale.set(1, 1, 0.35); chest.add(tie);
      chest.add(at(box(0.034, 0.03, 0.02, spec.tie, { r: 0.008, line: 0.0024 }), 0, 0.218, 0.098, -0.2));
    }
  }

  buildFace(spec) {
    const f = this.face, skin = spec.skin;
    const ink = '#1d2433';
    this.eyes = {}; this.lids = {}; this.pupils = {}; this.brows = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const ex = 0.043 * sx, ey = 0.012, ez = headFrontZ(ey) - 0.024;
      const eye = at(new THREE.Group(), ex, ey, ez);
      eye.add(sph(0.03, '#fbfbf8', { ws: 18, hs: 14, line: LINE_S, cast: false }));
      const pup = new THREE.Group();
      const pm = new THREE.Mesh(new THREE.CircleGeometry(0.0128, 18), M(spec.eye || ink, { line: 0, polygonOffset: true }));
      pm.position.z = 0.0302; pup.add(pm);
      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.0036, 10), M('#ffffff', { basic: true, line: 0, polygonOffset: true }));
      hl.position.set(0.0045, 0.0055, 0.0306); pup.add(hl);
      eye.add(pup);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0335, 18, 10, 0, TAU, 0, Math.PI / 2), M(skin, { line: LINE_S }));
      lid.castShadow = false;
      eye.add(lid);
      f.add(eye);
      this.eyes[side] = eye; this.pupils[side] = pup; this.lids[side] = lid;
      const brow = at(cap(0.0085, 0.036, spec.browColor || (spec.hairStyle === 'bald' ? '#cfcac0' : darker(spec.hair)), { cs: 2, rs: 8, line: 0, cast: false }), 0.046 * sx, 0.054, headFrontZ(0.054) + 0.004, 0, 0, Math.PI / 2);
      f.add(brow); this.brows[side] = brow;
      // Ohr
      f.add(at(sc(sph(0.029, skin, { ws: 12, hs: 10 }), 0.45, 1, 0.8), 0.116 * sx, 0.0, -0.004));
    }
    if (spec.cheeks) for (const sx of [1, -1]) {
      const ch = new THREE.Mesh(new THREE.CircleGeometry(0.017, 16), M('#f2a39b', { line: 0, opacity: 0.55, transparent: true, depthWrite: false, polygonOffset: true }));
      const cy = -0.028, cz = headFrontZ(cy) - 0.016;
      at(ch, 0.07 * sx, cy, cz + 0.012, 0, sx * 0.62, 0); f.add(ch);
    }
    // Nase
    f.add(at(sc(sph(0.017, skin, { ws: 12, hs: 10, line: LINE_S }), 0.75, 1, 1.25), 0, -0.022, headFrontZ(-0.022) + 0.004));
    // Mund (Leinwand auf gekrümmter Fläche)
    const my = -0.064, mr = headFrontZ(my) + 0.0015;
    this.mouthTex = canvasTex(160, 80, null, { mip: false });
    const mg = new THREE.CylinderGeometry(mr, mr, 0.05, 16, 1, true, -0.55, 1.1);
    const mm = new THREE.Mesh(mg, M('#ffffff', { map: this.mouthTex, transparent: true, alphaTest: 0.02, line: 0, polygonOffset: true }));
    mm.position.set(0, my, 0);
    mm.renderOrder = 2;
    f.add(mm);
    this.mouthKey = '';
    if (spec.mustache) {
      for (const sx of [1, -1]) f.add(at(sc(cap(0.013, 0.03, '#d8d3ca', { cs: 3, rs: 10, line: LINE_S }), 1, 1, 0.7), 0.021 * sx, -0.045, headFrontZ(-0.045) + 0.006, 0, 0, sx * 1.25));
    }
    if (spec.glasses) {
      const fr = spec.glasses === 'rect' ? '#3b2f2a' : '#9a8f84';
      for (const sx of [1, -1]) {
        const ring = at(tor(0.034, 0.0042, fr, { rs: 6, ts: spec.glasses === 'rect' ? 4 : 24, line: 0.0015 }), 0.045 * sx, 0.012, headFrontZ(0.012) + 0.017, 0, 0, Math.PI / 4);
        if (spec.glasses === 'rect') sc(ring, 1.25, 0.85, 1);
        f.add(ring);
        f.add(at(box(0.006, 0.006, 0.12, fr, { r: 0.002, line: 0 }), 0.093 * sx, 0.016, 0.03, 0, sx * 0.25));
      }
      f.add(at(cyl(0.003, 0.003, 0.024, fr, { seg: 6, line: 0 }), 0, 0.016, headFrontZ(0.016) + 0.02, 0, 0, Math.PI / 2));
    }
    if (spec.shades) {
      for (const sx of [1, -1]) {
        const g = at(sc(new THREE.Mesh(new THREE.CircleGeometry(0.036, 20), M('#111216', { line: 0 })), 1.2, 0.85, 1), 0.045 * sx, 0.014, headFrontZ(0.014) + 0.019);
        g.rotation.y = sx * 0.18;
        f.add(g);
        f.add(at(box(0.006, 0.008, 0.12, '#111216', { r: 0.002, line: 0 }), 0.093 * sx, 0.018, 0.03, 0, sx * 0.25));
      }
      f.add(at(box(0.03, 0.007, 0.006, '#111216', { r: 0.002, line: 0 }), 0, 0.022, headFrontZ(0.022) + 0.02));
      this.shades = true;
    }
  }

  /** Mund zeichnen: open 0..1, smile -1..1 */
  drawMouth(open, smile, wide = 1) {
    const key = `${open.toFixed(2)}|${smile.toFixed(2)}|${wide.toFixed(2)}`;
    if (key === this.mouthKey) return;
    this.mouthKey = key;
    const ctx = this.mouthTex.userData.ctx, W = 160, H = 80;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2 - 4, w = (26 + 10 * Math.abs(smile)) * wide;
    const ink = '#2a1b1f';
    if (open < 0.12) {
      ctx.strokeStyle = ink; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - w, cy - smile * 9); ctx.quadraticCurveTo(cx, cy + smile * 14, cx + w, cy - smile * 9); ctx.stroke();
    } else {
      const h = 6 + open * 26;
      ctx.fillStyle = '#5b1e27'; ctx.strokeStyle = ink; ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.92, cy - smile * 6);
      ctx.quadraticCurveTo(cx, cy - h * 0.55 + smile * 4, cx + w * 0.92, cy - smile * 6);
      ctx.quadraticCurveTo(cx, cy + h + smile * 6, cx - w * 0.92, cy - smile * 6);
      ctx.closePath(); ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#f6f3ee'; ctx.fillRect(cx - w, cy - h, w * 2, h * 0.55 + 2);   // Zähne oben
      ctx.fillStyle = '#c4505e'; ctx.beginPath(); ctx.ellipse(cx, cy + h * 0.85, w * 0.55, h * 0.4, 0, 0, TAU); ctx.fill(); // Zunge
      ctx.restore();
      ctx.stroke();
    }
    this.mouthTex.needsUpdate = true;
  }

  /**
   * Zustand setzen. st = {
   *  x, z, y, ry, sit (0..1), walk:{phase, amt, run}, lean, twist,
   *  look:{yaw,pitch}, gaze:[x,y], mood, talk (0..1), blink (0..1),
   *  arms:{ L: {ik:V3, pole:V3, hand, handQ, w} | {fk:{x,y,z,el}, hand}, R: ... },
   *  sitH: Sitzhöhe }
   */
  update(st) {
    const s = this.spec.s ?? 1;
    const root = this.root;
    root.position.set(st.x ?? 0, st.y ?? 0, st.z ?? 0);
    root.rotation.set(0, st.ry ?? 0, 0);
    const sit = st.sit ?? 0;
    const wk = st.walk || { phase: 0, amt: 0, run: 0 };
    const amt = wk.amt ?? 0, run = wk.run ?? 0, ph = wk.phase ?? 0;
    const sw = Math.sin(ph), cw = Math.cos(ph);
    const stride = lerp(0.42, 0.75, run) * amt;
    // Becken
    const sitH = (st.sitH ?? 0.47) / s;
    const bob = amt * (lerp(0.018, 0.04, run) * Math.abs(cw) - 0.01);
    const pelY = lerp(PELVIS_Y, sitH + 0.03, smooth(sit)) + bob + (st.crouch ?? 0) * -0.25;
    this.pelvis.position.set(0, pelY, lerp(0, 0.04, sit));
    this.pelvis.rotation.set(0, Math.sin(ph) * 0.08 * amt, Math.sin(ph) * 0.035 * amt);
    // Rumpf
    const lean = (st.lean ?? 0) + run * amt * 0.22 + sit * 0.06;
    this.spine.rotation.set(lean * 0.55, (st.twist ?? 0) * 0.5 - Math.sin(ph) * 0.1 * amt, 0);
    this.chest.rotation.set(lean * 0.45 + (st.breath ?? 0) * 0.02, (st.twist ?? 0) * 0.5, 0);
    // Kopf
    const lk = st.look || { yaw: 0, pitch: 0 };
    this.neck.rotation.set((lk.pitch ?? 0) * 0.4 - lean * 0.5, (lk.yaw ?? 0) * 0.4, (lk.roll ?? 0) * 0.5);
    this.head.rotation.set((lk.pitch ?? 0) * 0.6, (lk.yaw ?? 0) * 0.6, (lk.roll ?? 0) * 0.5);
    // Beine
    for (const side of ['L', 'R']) {
      const sg = side === 'L' ? 1 : -1;
      const p = ph + (side === 'L' ? 0 : Math.PI);
      const swing = Math.sin(p) * stride * 0.95;
      const kneeW = Math.max(0, Math.sin(p - 0.9)) * lerp(0.55, 1.25, run) * amt + (1 - amt) * 0.03;
      const sitTh = -Math.PI / 2 + 0.08, sitKn = Math.PI / 2 - 0.08 + (st.knee ?? 0);
      const legSpread = st.legSpread ?? 0.04;
      this.th[side].rotation.set(lerp(-swing, sitTh, smooth(sit)), 0, sg * lerp(0.02, legSpread + 0.08, sit));
      this.kn[side].rotation.set(lerp(kneeW, sitKn, smooth(sit)), 0, 0);
      this.an[side].rotation.set(lerp(-Math.min(0, Math.sin(p)) * 0.3 * amt, -0.05, sit), 0, 0);
    }
    // Arme
    this.root.updateMatrixWorld(true);
    for (const side of ['L', 'R']) this.updateArm(side, st.arms?.[side] || {}, ph, amt, run);
    // Gesicht
    this.updateFace(st);
  }

  updateArm(side, a, ph, amt, run) {
    const sg = side === 'L' ? 1 : -1;
    const ua = this.ua[side], el = this.el[side];
    // Vorwärtskinematik (hängend, mit Schwung)
    const p = ph + (side === 'L' ? Math.PI : 0);
    const fk = a.fk || {};
    const swing = Math.sin(p) * lerp(0.35, 0.8, run) * amt;
    const fkUA = new THREE.Quaternion().setFromEuler(new THREE.Euler((fk.x ?? 0.05) - swing, (fk.y ?? 0) * sg, sg * (fk.z ?? 0.1), 'XYZ'));
    const fkEl = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(fk.el ?? 0.18) - Math.max(0, -Math.sin(p)) * 0.5 * amt - run * amt * 0.9, 0, 0));
    let qUA = fkUA, qEl = fkEl;
    if (a.ik && (a.w ?? 1) > 0) {
      const [iUA, iEl] = this.solveIK(side, a.ik, a.pole || V3(sg * 0.6, -0.4, -0.5), a.ikWrist);
      const w = a.w ?? 1;
      qUA = fkUA.clone().slerp(iUA, w); qEl = fkEl.clone().slerp(iEl, w);
    }
    ua.quaternion.copy(qUA);
    el.quaternion.copy(qEl);
    const hand = this.hands[side];
    const wr = this.wr[side];
    const restQ = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(a.wx ?? 0, (a.wy ?? 0) + sg * Math.PI / 2 * (a.palmIn ?? 1), (a.wz ?? 0) * sg));
    if (a.handQ) {   // Handausrichtung in Weltkoordinaten; hw < 1 mischt mit der Ruhehaltung (weiches Ein-/Ausblenden)
      wr.updateMatrixWorld(true);
      const parentQ = new THREE.Quaternion(); el.getWorldQuaternion(parentQ);
      const q = parentQ.invert().multiply(a.handQ), hw = a.hw ?? 1;
      wr.quaternion.copy(hw < 1 ? restQ().slerp(q, Math.max(0, hw)) : q);
    } else {
      wr.quaternion.copy(restQ());
    }
    shapeHand(hand, typeof a.hand === 'object' ? a.hand : HANDS[a.hand || 'relaxed']);
  }

  /** Zwei-Gelenk-IK: Ziel und Ellbogen-Richtung in Weltkoordinaten. Liefert Quaternionen für Oberarm und Unterarm. */
  solveIK(side, target, poleDir, wrist = false) {
    const s = this.root.scale.x;
    const sh = this.sh[side];
    sh.updateMatrixWorld(true);
    const S = new THREE.Vector3().setFromMatrixPosition(sh.matrixWorld);
    const L1 = UA * s, L2 = (FA + (wrist ? 0 : 0.07)) * s;   // Ziel: Handgelenk oder Handmitte
    const T = target.clone();
    let d = T.clone().sub(S); let dist = d.length();
    const maxD = (L1 + L2) * 0.999, minD = Math.abs(L1 - L2) + 0.01;
    dist = clamp(dist, minD, maxD); d.normalize();
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pole = poleDir.clone().sub(d.clone().multiplyScalar(poleDir.dot(d)));
    if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0);
    pole.normalize();
    const E = S.clone().add(d.clone().multiplyScalar(a)).add(pole.multiplyScalar(h));
    const Tc = S.clone().add(d.clone().multiplyScalar(dist));
    // Oberarm: Richtung S→E im Raum des Schultergelenks
    const shQ = new THREE.Quaternion(); sh.getWorldQuaternion(shQ);
    const uDir = E.clone().sub(S).normalize().applyQuaternion(shQ.clone().invert());
    const qUA = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), uDir);
    // Unterarm: Richtung E→T im Raum des Oberarms (nach qUA)
    const uaWorldQ = shQ.clone().multiply(qUA);
    const fDir = Tc.clone().sub(E).normalize().applyQuaternion(uaWorldQ.clone().invert());
    const qEl = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), fDir);
    return [qUA, qEl];
  }

  updateFace(st) {
    const mood = MOODS[st.mood || 'neutral'] || MOODS.neutral;
    const m2 = st.mood2 ? (MOODS[st.mood2] || mood) : null;
    const mw = st.moodW ?? 0;
    const mix = (k) => (m2 ? lerp(mood[k], m2[k], mw) : mood[k]);
    const blink = clamp(st.blink ?? 0);
    const open = clamp(mix('lid') * (1 - blink), 0, 1.1);
    for (const side of ['L', 'R']) {
      const sg = side === 'L' ? 1 : -1;
      // Lid: 1 offen (zurückgedreht), 0 zu (nach vorn über das Auge)
      this.lids[side].rotation.set(lerp(1.62, -1.25, open), 0, 0);
      const g = st.gaze || [0, 0];
      this.pupils[side].rotation.set(-g[1] * 0.45, g[0] * 0.5, 0);
      const ps = mix('pupil');
      this.pupils[side].scale.set(ps, ps, 1);
      const br = this.brows[side];
      br.rotation.z = Math.PI / 2 - sg * mix('brow');
      br.position.y = 0.054 + mix('browY');
    }
    const talk = clamp(st.talk ?? 0);
    this.drawMouth(Math.max(mix('open'), talk), mix('smile'), mix('wide'));
  }
}

function darker(hex) {
  const c = new THREE.Color(hex); c.multiplyScalar(0.7); return '#' + c.getHexString();
}

export const MOODS = {
  neutral:  { lid: 0.88, pupil: 1, brow: 0, browY: 0, smile: 0.05, open: 0, wide: 1 },
  happy:    { lid: 0.8, pupil: 1, brow: 0.1, browY: 0.004, smile: 0.7, open: 0, wide: 1.1 },
  smirk:    { lid: 0.62, pupil: 1, brow: -0.1, browY: 0, smile: 0.55, open: 0, wide: 0.9 },
  cold:     { lid: 0.66, pupil: 0.95, brow: -0.16, browY: -0.003, smile: -0.12, open: 0, wide: 0.9 },
  angry:    { lid: 0.62, pupil: 0.9, brow: -0.42, browY: -0.007, smile: -0.55, open: 0, wide: 1 },
  worried:  { lid: 0.92, pupil: 1, brow: 0.36, browY: 0.004, smile: -0.4, open: 0, wide: 0.9 },
  scared:   { lid: 1.05, pupil: 0.72, brow: 0.42, browY: 0.012, smile: -0.55, open: 0.18, wide: 0.9 },
  shock:    { lid: 1.08, pupil: 0.68, brow: 0.22, browY: 0.016, smile: -0.1, open: 0.45, wide: 0.85 },
  sinister: { lid: 0.55, pupil: 0.9, brow: -0.3, browY: -0.004, smile: 0.38, open: 0, wide: 1 },
  sad:      { lid: 0.7, pupil: 1, brow: 0.45, browY: 0.003, smile: -0.6, open: 0, wide: 0.9 },
  sleepy:   { lid: 0.45, pupil: 1, brow: 0.05, browY: -0.002, smile: 0, open: 0, wide: 1 },
};
