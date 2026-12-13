// Zack für die Bühne: dieselben Teile wie in der App (js/zack-rig.js, erzeugt aus scripts/maskottchen/), aber ohne
// eigene Uhr – jede Bewegung ist eine Funktion der Videozeit, damit jedes Einzelbild genau gleich herauskommt.
// Zusammengesetzt wie in js/zack.js (mountZack): Schatten, Spur, Körper mit Gesicht und Armen, Deko darüber.
import { RIG } from '/js/zack-rig.js';

const [PX, PY] = RIG.pivot;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOutBack = (k) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
};

/** SVG-Text für einen Zustand. arm = Winkel des Zeigearms (nur „zeigen“), sonst Arm wie im Bild. */
export function zackSvg({ pose, face, blink = false, rot, dy, armIn = 1, arm = null }) {
  const p = RIG.poses[pose];
  const f = RIG.faces[face || p.face];
  const eyes = blink && f.blink ? f.eyesBlink : f.eyes;
  let arms = p.arms, over = p.over;
  if (pose === 'zeigen' && arm != null) {
    const [ox, oy] = p.ptrPivot;
    arms = `${p.armsBase}<g transform="rotate(${arm.toFixed(1)} ${ox} ${oy})">${p.ptr}${p.ptrTicks}</g>`;
    over = '';
  }
  const op = armIn < 1 ? ` opacity="${armIn.toFixed(3)}"` : '';
  return `<svg viewBox="${RIG.viewBox}" fill="none" stroke-linecap="round" stroke-linejoin="round" overflow="visible">` +
    `<g>${p.shadow}</g><g${op}>${p.under}</g>` +
    `<g transform="translate(${PX} ${PY}) scale(${RIG.scale}) translate(${-PX} ${-PY})">` +
    `<g transform="translate(0 ${dy.toFixed(2)}) rotate(${rot.toFixed(2)} ${PX} ${PY})"><g>${RIG.body}</g>` +
    `<g>${f.cheeks}</g><g>${eyes}</g><g>${f.brows}</g><g>${f.mouth}</g><g${op}>${arms}</g></g></g>` +
    `<g${op}>${over}</g></svg>`;
}

/**
 * Zustand zur Zeit t aus einer Liste von Posen-Wechseln [{ t, pose, face?, arm? }] (aufsteigend).
 * Beim Wechsel schwingt die Haltung wie in der App ein (easeOutBack, 0,32 s) und Arme/Spur blenden ein (0,22 s).
 */
export function zackState(wechsel, t, blinks = []) {
  let i = -1;
  for (let k = 0; k < wechsel.length; k++) if (wechsel[k].t <= t) i = k;
  const cur = wechsel[Math.max(0, i)];
  const prev = i > 0 ? wechsel[i - 1] : cur;
  const P = RIG.poses[cur.pose], Q = RIG.poses[prev.pose];
  const since = i >= 0 ? t - cur.t : 1;
  const e = easeOutBack(clamp(since / 0.32, 0, 1));
  const rot = Q.rot + (P.rot - Q.rot) * e;
  const dy = Q.dy + (P.dy - Q.dy) * e;
  const armIn = cur.pose !== prev.pose ? clamp(since / 0.22, 0, 1) : 1;
  const blink = blinks.some((b) => t >= b && t < b + 0.11);
  return { pose: cur.pose, face: cur.face, arm: cur.arm ?? null, rot, dy, armIn, blink };
}

/** Wippen wie .zk-bob (3,6 s, ±0,6°, 3,5 % hoch) und Hüpfer wie @keyframes zk-hop (0,55 s). */
export function wippen(t) {
  const k = (1 - Math.cos((t / 3.6) * Math.PI * 2)) / 2;
  return { y: -0.035 * k, rot: -0.6 + 1.2 * k };
}
export function huepfer(since) {
  if (since < 0 || since > 0.55) return { y: 0, sx: 1, sy: 1 };
  const k = since / 0.55;
  const keys = [[0, 0, 1, 1], [0.16, 0, 1.07, 0.9], [0.48, -0.13, 0.96, 1.06], [0.78, 0, 1.05, 0.93], [1, 0, 1, 1]];
  let j = 0;
  while (j < keys.length - 2 && k > keys[j + 1][0]) j++;
  const [a, b] = [keys[j], keys[j + 1]];
  const u = (k - a[0]) / (b[0] - a[0]);
  const s = u * u * (3 - 2 * u);
  return { y: a[1] + (b[1] - a[1]) * s, sx: a[2] + (b[2] - a[2]) * s, sy: a[3] + (b[3] - a[3]) * s };
}
export const PEEK_CUT = RIG.poses.spaehen.cut / 240; // bis hierhin ragt Zack beim Spähen über die Kante
