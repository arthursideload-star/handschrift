import * as THREE from 'three';
import { initEngine, render, W, H } from './engine.js';
import { box, at, M, addLights } from './kit.js';
import { Person } from './people.js';
let scene, cam, people = [], out, gl;
export async function init(glc, outc) {
  gl = glc; out = outc.getContext('2d');
  initEngine(glc);
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#dcd8cf');
  const { sun } = addLights(scene); sun.position.set(2, 5, 4);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
  scene.add(at(box(12, 0.1, 12, '#c9c4ba', { r: 0 }), 0, -0.05, 0));
  scene.add(at(box(12, 4, 0.2, '#ece9e2', { r: 0 }), 0, 2, -2.5));
  const keys = ['EMIL', 'NOAH', 'BRANDT', 'VOSS', 'HAHN'];
  keys.forEach((k, i) => { const p = new Person(k); scene.add(p.root); people.push(p); });
  cam = new THREE.PerspectiveCamera(50, W / H, 0.05, 100);
  return { duration: 2, events: { events: [] } };
}
export function frame(t) {
  people.forEach((p, i) => {
    const x = (i - 2) * 0.62;
    p.update({ x, z: -0.4 + (i % 2) * 0.3, ry: 0, look: { yaw: Math.sin(t + i) * 0.3, pitch: 0 }, gaze: [0.2, 0], mood: ['scared', 'happy', 'cold', 'sinister', 'shock'][i], talk: i === 4 ? 0.6 : 0,
      arms: i === 3 ? { R: { ik: new THREE.Vector3(x - 0.25, 1.25, 0.25), hand: 'gun' } } : i === 1 ? { L: { ik: new THREE.Vector3(x + 0.2, 1.9, 0.1), hand: 'open' } } : {} });
  });
  if (t < 0.75) { cam.fov = 58; cam.position.set(0, 1.45, 3.6); cam.lookAt(0, 1.2, -0.3); }
  else if (t < 1.5) { cam.fov = 40; cam.position.set(-0.62, 1.62, 0.55); cam.lookAt(-0.62, 1.58, -0.3); }
  else { cam.fov = 40; cam.position.set(1.24, 1.62, 0.55); cam.lookAt(1.24, 1.58, -0.3); }
  cam.updateProjectionMatrix();
  render(scene, cam, { t, k: 0.25 });
  out.drawImage(gl, 0, 0);
}
