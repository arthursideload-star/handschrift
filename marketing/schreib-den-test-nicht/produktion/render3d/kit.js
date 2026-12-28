// Bausteine: Toon-Materialien, einfache Körper, Textur-Leinwände, Zusammenfassen statischer Teile.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
export const smoother = (u) => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
export const ramp = (t, a, b) => clamp((t - a) / (b - a));
export const easeOut = (u) => 1 - Math.pow(1 - clamp(u), 3);
export const easeIn = (u) => Math.pow(clamp(u), 3);
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
/** glattes Rauschen in [-1,1] (Summe von Sinusen, deterministisch) */
export const wob = (t, s = 0) => (Math.sin(t * 1.13 + s * 7.1) * 0.5 + Math.sin(t * 2.37 + s * 3.3) * 0.3 + Math.sin(t * 4.71 + s * 1.7) * 0.2);

// Farbverlauf für die Toon-Schattierung: drei weiche Stufen
function gradientMap() {
  const n = 256, data = new Uint8Array(n * 4);
  const st = (a, b, x) => smooth((x - a) / (b - a));
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const v = 0.0 + 0.55 * st(0.40, 0.47, x) + 0.45 * st(0.66, 0.74, x);
    const b = Math.round(255 * v);
    data.set([b, b, b, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const GRAD = gradientMap();

const matCache = new Map();
/**
 * Material. o: { line (Konturstärke, 0 = keine), basic (unbeleuchtet), map, emissive, ei, opacity, side, alphaTest }
 */
export function M(color, o = {}) {
  const key = color + '|' + JSON.stringify({ ...o, map: o.map ? o.map.uuid : null });
  if (!o.map && matCache.has(key)) return matCache.get(key);
  let m;
  const common = { color, map: o.map || null, transparent: (o.opacity ?? 1) < 1 || !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, alphaTest: o.alphaTest ?? 0 };
  if (o.basic) m = new THREE.MeshBasicMaterial({ ...common, toneMapped: false });
  else m = new THREE.MeshToonMaterial({ ...common, gradientMap: GRAD, emissive: o.emissive || '#000000', emissiveIntensity: o.ei ?? 1 });
  if (o.depthWrite === false) m.depthWrite = false;
  if (o.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
  const line = o.line ?? 0.0052;
  m.userData.outlineParameters = { thickness: line, color: o.lineColor || [0.075, 0.082, 0.11], alpha: 1, visible: line > 0, keepAlive: true };
  if (!o.map) matCache.set(key, m);
  return m;
}

function mk(g, m, o) {
  const me = new THREE.Mesh(g, m);
  me.castShadow = o.cast ?? true;
  me.receiveShadow = o.recv ?? true;
  return me;
}
export const box = (w, h, d, color, o = {}) => {
  const r = Math.min(o.r ?? 0.012, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = r > 0.0005 ? new RoundedBoxGeometry(w, h, d, o.seg ?? 2, r) : new THREE.BoxGeometry(w, h, d);
  return mk(g, M(color, o), o);
};
export const cyl = (r1, r2, h, color, o = {}) => mk(new THREE.CylinderGeometry(r1, r2, h, o.seg ?? 18, 1, !!o.open, o.ts ?? 0, o.tl ?? TAU), M(color, o), o);
export const sph = (r, color, o = {}) => mk(new THREE.SphereGeometry(r, o.ws ?? 22, o.hs ?? 16, 0, TAU, o.t0 ?? 0, o.tl ?? Math.PI), M(color, o), o);
export const cap = (r, len, color, o = {}) => mk(new THREE.CapsuleGeometry(r, len, o.cs ?? 5, o.rs ?? 14), M(color, o), o);
export const tor = (R, r, color, o = {}) => mk(new THREE.TorusGeometry(R, r, o.rs ?? 8, o.ts ?? 28, o.arc ?? TAU), M(color, o), o);
export function at(obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); return obj; }
export function sc(obj, x, y = x, z = x) { obj.scale.set(x, y, z); return obj; }
export function grp(...kids) { const g = new THREE.Group(); for (const k of kids) if (k) g.add(k); return g; }
export function noShadow(obj) { obj.traverse((o) => { if (o.isMesh) { o.castShadow = false; } }); return obj; }

/** Leinwand-Textur; draw(ctx, w, h) */
export function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (draw) draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = o.mip ?? true;
  t.minFilter = (o.mip ?? true) ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.userData = { canvas: c, ctx };
  return t;
}
/** Fläche mit Textur (in xy-Ebene, Vorderseite +z). o.lit: beleuchtet (Toon), sonst unbeleuchtet */
export function panel(w, h, tex, o = {}) {
  const m = o.lit === false
    ? M('#ffffff', { basic: true, map: tex, transparent: !!o.transparent, alphaTest: o.alphaTest, line: 0, side: o.side })
    : M('#ffffff', { map: tex, transparent: !!o.transparent, alphaTest: o.alphaTest, line: o.line ?? 0, side: o.side, polygonOffset: o.polygonOffset });
  const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  me.receiveShadow = o.recv ?? true;
  me.castShadow = !!o.cast;
  return me;
}

/** Statische Teile einer Gruppe nach Material zusammenfassen (weniger Zeichenaufrufe). */
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.keep || o.material.map) return;
    const key = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!buckets.has(key)) buckets.set(key, { m: o.material, cast: o.castShadow, recv: o.receiveShadow, gs: [] });
    buckets.get(key).gs.push(g);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const { m, cast, recv, gs } of buckets.values()) {
    const merged = mergeGeometries(gs, false);
    const me = new THREE.Mesh(merged, m);
    me.castShadow = cast; me.receiveShadow = recv;
    root.add(me);
  }
  return root;
}

/** Text auf Leinwand mit Zeilenumbruch */
export function wrapText(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
export function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Licht in „normierten“ Einheiten (1 = volle Farbe); three.js rechnet physikalisch, daher × π */
export function addLights(scene, o = {}) {
  const P = Math.PI;
  const amb = new THREE.AmbientLight(o.ambColor || '#ffffff', (o.amb ?? 0.66) * P);
  const hemi = new THREE.HemisphereLight(o.sky || '#fffaf0', o.ground || '#9aa0ac', (o.hemi ?? 0.1) * P);
  const sun = new THREE.DirectionalLight(o.sunColor || '#fff4e4', (o.sun ?? 0.36) * P);
  sun.castShadow = true;
  sun.shadow.mapSize.set(o.map ?? 2048, o.map ?? 2048);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.025;
  scene.add(amb, hemi, sun, sun.target);
  return { amb, hemi, sun };
}
