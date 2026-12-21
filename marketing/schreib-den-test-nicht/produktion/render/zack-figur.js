// Zack als Bild für die Bühne – übernommen aus werbevideo/buehne/zack-figur.js (Branch claude/busy-volta-jv5in5).
// zusammengesetzt wie mountZack in js/zack.js. Nichts am Aussehen wird verändert.
import { RIG } from '/js/zack-rig.js';
const loadImage = (src) => new Promise((ok, err) => { const im = new Image(); im.onload = () => ok(im); im.onerror = err; im.src = src; });

const [PX, PY] = RIG.pivot;
export const ZACK_VIEW = 240;

/** Fußpunkt (Stiftspitze) im viewBox-Maß, abhängig vom Höhenversatz der Pose */
export function tipOf(pose, dy = null) {
  const p = RIG.poses[pose];
  return [PX, PY + RIG.scale * (dy ?? p.dy)];
}

/**
 * SVG-Text für eine Pose.
 * o: { pose, face, trail, blink, mirror, rot, dy, shadow, look:[x,y], ptr (Grad, nur „zeigen“) }
 */
export function zackSVG(o = {}) {
  const pose = o.pose || 'hero';
  const p = RIG.poses[pose];
  const f = RIG.faces[o.face || p.face];
  const rot = o.rot ?? p.rot;
  const dy = o.dy ?? p.dy;
  let arms = p.arms;
  let over = o.ohneDeko ? '' : p.over;
  if (pose === 'zeigen' && o.ptr != null) {
    const [ox, oy] = p.ptrPivot;
    arms = `${p.armsBase}<g transform="rotate(${o.ptr} ${ox} ${oy})">${p.ptr}${p.ptrTicks}</g>`;
    over = '';
  }
  let eyes = o.blink && f.blink ? f.eyesBlink : f.eyes;
  const look = o.look || [0, 0];
  if (look[0] || look[1]) eyes = eyes.replaceAll('<g class="zk-look">', `<g transform="translate(${look[0]} ${look[1]})">`);
  const flip = o.mirror ? ` transform="translate(${ZACK_VIEW} 0) scale(-1 1)"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${RIG.viewBox}" width="${o.px || 480}" height="${o.px || 480}" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round"><g${flip}>` +
    (o.shadow ? p.shadow : '') +
    (o.trail ? p.under : '') +
    `<g transform="translate(${PX} ${PY}) scale(${RIG.scale}) translate(${-PX} ${-PY})">` +
    `<g transform="translate(0 ${dy}) rotate(${rot} ${PX} ${PY})">${RIG.body}${f.cheeks}${eyes}${f.brows}${f.mouth}${arms}</g></g>` +
    over +
    '</g></svg>'
  );
}

/**
 * Nur die Deko einer Pose (Ausrufezeichen, Fragezeichen, Tempo-Striche …), für dunklen Grund in hell.
 * Die Figur selbst bleibt unverändert; Linien in Tinte werden zu Himmel (#dfe6fb), damit man sie auf Schwarz sieht.
 */
export function dekoSVG(pose, px = 720, hell = '#dfe6fb') {
  const p = RIG.poses[pose];
  if (!p.over) return null;
  const over = p.over.replaceAll('#1d2433', hell);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${RIG.viewBox}" width="${px}" height="${px}" fill="none" stroke-linecap="round" stroke-linejoin="round">${over}</svg>`;
}

const cache = new Map();
/** Bild einer Pose (gecacht). px = Rastergröße der Bildfläche (240er viewBox → px). */
export async function zackBild(o = {}) {
  const key = JSON.stringify(o);
  if (!cache.has(key)) {
    const svg = zackSVG({ ...o, px: o.px || 720 });
    cache.set(key, loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)));
  }
  return cache.get(key);
}

/** Alle Bilder vorab laden, die eine Liste von Posen-Beschreibungen braucht. */
export async function vorladen(liste) {
  await Promise.all(liste.map((o) => zackBild(o)));
}

/**
 * Zack zeichnen. (x, y) = Stiftspitze auf der Bühne, size = Breite der 240er-Bildfläche in px.
 * rot dreht zusätzlich um die Spitze, sx/sy quetschen (für „Pop“), alpha blendet.
 */
export function zeichneZack(ctx, img, o) {
  const { x, y, size, rot = 0, sx = 1, sy = 1, alpha = 1, pose = 'hero', dy = null, mirror = false } = o;
  const [tx, ty] = tipOf(pose, dy);
  const k = size / ZACK_VIEW;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(sx, sy);
  const ox = (mirror ? ZACK_VIEW - tx : tx) * k;
  ctx.drawImage(img, -ox, -ty * k, size, size);
  ctx.restore();
}
