// Renderer: three.js mit Toon-Materialien, Konturen (OutlineEffect) und einem Nachbearbeitungs-Pass
// (Weitwinkel-Verzeichnung wie eine Actioncam, Vignette, feines Korn). Alles deterministisch aus t.
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';

export const W = 1080, H = 1920;
let renderer, outline, rt, postScene, postCam, postMat;

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 res;
uniform float k;        // Stärke der Tonnenverzeichnung
uniform float vig;      // Vignette
uniform float grain;    // Korn
uniform float seed;
uniform float fade;     // 0 = Bild, 1 = schwarz
uniform vec3 tint;      // Farbstich (1,1,1 = neutral)
uniform float sat;      // Sättigung
uniform vec2 blurV;     // Bewegungsunschärfe (Schwenk) als Vektor in Pixeln
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 toSRGB(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  float a = res.x / res.y;
  vec2 p = (vUv - 0.5) * vec2(a, 1.0);
  float r2 = dot(p, p);
  float rmax2 = 0.25 * a * a + 0.25;
  vec2 q = p * (1.0 + k * r2) / (1.0 + k * rmax2);
  vec2 uv = q / vec2(a, 1.0) + 0.5;
  vec3 c = vec3(0.0);
  if (length(blurV) > 0.75) {
    for (int i = -6; i <= 6; i++) c += texture2D(tDiffuse, uv + float(i) / 12.0 * blurV / res).rgb;
    c /= 13.0;
  } else c = texture2D(tDiffuse, uv).rgb;
  c = toSRGB(c) * tint;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, sat);
  float d = length((vUv - 0.5) * vec2(a * 1.25, 1.0));
  c *= 1.0 - vig * smoothstep(0.32, 0.78, d);
  c += (hash(vUv * res + seed) - 0.5) * grain;
  c = mix(c, vec3(0.0), fade);
  gl_FragColor = vec4(c, 1.0);
}`;

export function initEngine(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  outline = new OutlineEffect(renderer, { defaultThickness: 0.0052, defaultColor: [0.075, 0.082, 0.11], defaultAlpha: 1, defaultKeepAlive: true });
  rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
  postMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: rt.texture }, res: { value: new THREE.Vector2(W, H) }, k: { value: 0.42 }, vig: { value: 0.32 },
      grain: { value: 0.025 }, seed: { value: 0 }, fade: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 }, blurV: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
  });
  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
  quad.frustumCulled = false;
  postScene.add(quad);
  return renderer;
}

/** Szene rendern. fx: { k, vig, grain, fade, tint:[r,g,b], sat, blur:[x,y] (Pixel), t } */
export function render(scene, camera, fx = {}) {
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  outline.render(scene, camera);
  if (fx.vm) {   // eigene Hand/Arm mit fester Brennweite obenauf (wie die Hand in Ego-Spielen)
    const au = renderer.shadowMap.autoUpdate, ac = outline.autoClear;
    renderer.shadowMap.autoUpdate = false; outline.autoClear = false;
    renderer.clearDepth();
    outline.render(scene, fx.vm);
    renderer.shadowMap.autoUpdate = au; outline.autoClear = ac;
  }
  renderer.setRenderTarget(null);
  const u = postMat.uniforms;
  u.k.value = fx.k ?? 0.42;
  u.vig.value = fx.vig ?? 0.32;
  u.grain.value = fx.grain ?? 0.025;
  u.seed.value = ((fx.t ?? 0) * 30 % 97) * 13.37;
  u.fade.value = fx.fade ?? 0;
  u.sat.value = fx.sat ?? 1;
  const bl = fx.blur || [0, 0];
  u.blurV.value.set(bl[0], bl[1]);
  const tn = fx.tint || [1, 1, 1];
  u.tint.value.set(tn[0], tn[1], tn[2]);
  renderer.render(postScene, postCam);
}

export const getRenderer = () => renderer;
