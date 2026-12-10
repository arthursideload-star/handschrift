// Zack, der Stift: setzt die Figur aus js/zack-rig.js zusammen und bewegt sie.
// Pose (Arme, Spur, Deko), Gesicht, Blinzeln, Blick und Hüpfen lassen sich einzeln steuern.
//
//   const z = mountZack(element, { pose: 'winken', track: true });
//   z.setPose('jubeln'); z.setFace('zunge'); z.hop(); z.destroy();
//   z.setMirror(true);      // schaut/zeigt nach links
//   z.point(-30);           // Zeigearm um 30° nach oben drehen (Pose „zeigen“), z.point(null) = Arm wie im Bild
//
// Aussehen und Regeln: MASKOTTCHEN.md. Die Teile erzeugt scripts/maskottchen/zack.py (nicht von Hand ändern).
// Bewegt wird nur über SVG-Attribute und das Umhüllende (nie CSS-Transforms auf SVG-Teilen), damit es auch in
// Safari auf dem iPad gleich aussieht. Bei „Bewegung reduzieren“ gibt es kein Blinzeln, Wippen, Hüpfen und keinen
// Blick zum Zeiger – Pose und Gesicht wechseln trotzdem.
import { RIG } from './zack-rig.js';

export const POSES = Object.keys(RIG.poses);
export const FACES = Object.keys(RIG.faces);

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOutBack = (k) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
};
const [PX, PY] = RIG.pivot;

// ---- Blick zum Zeiger: ein gemeinsamer Zuhörer für alle Zacks auf der Seite
const trackers = new Set();
let lastPointer = null;
let raf = 0;
function onPointer(e) {
  lastPointer = [e.clientX, e.clientY];
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (lastPointer) for (const t of trackers) t(lastPointer[0], lastPointer[1]);
  });
}
const onLeave = () => {
  for (const t of trackers) t(null, null);
};
function addTracker(fn) {
  if (!trackers.size) {
    document.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  trackers.add(fn);
}
function removeTracker(fn) {
  trackers.delete(fn);
  if (!trackers.size) {
    document.removeEventListener('pointermove', onPointer);
    document.documentElement.removeEventListener('pointerleave', onLeave);
  }
}

/**
 * Setzt Zack in `host`. Optionen:
 *   pose, face  – Start (face leer = Gesicht der Pose); trail: false lässt die Zickzack-Spur weg
 *   mirror      – gespiegelt (zeigt dann nach links)
 *   head        – nur der Kopf (unter etwa 96 px, siehe Figurenbibel)
 *   track       – Augen folgen dem Zeiger
 *   blink, bob  – blinzelt von selbst / wippt leicht
 */
export function mountZack(host, opts = {}) {
  const o = { pose: 'hero', face: null, trail: true, mirror: false, head: false, track: false, blink: true, bob: true, ...opts };
  const root = document.createElement('span');
  root.className = 'zk' + (o.bob ? ' zk-bob' : '');
  const flipAttr = `translate(${RIG.viewBox.split(' ')[2]} 0) scale(-1 1)`;
  const mirrorOpen = `<g class="zk-flip"${o.mirror ? ` transform="${flipAttr}"` : ''}>`;
  const mirrorClose = '</g>';
  root.innerHTML =
    `<svg class="zk-svg" viewBox="${RIG.viewBox}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
    mirrorOpen +
    '<g class="zk-shadow"></g><g class="zk-under"></g>' +
    `<g class="zk-scale" transform="translate(${PX} ${PY}) scale(${RIG.scale}) translate(${-PX} ${-PY})">` +
    `<g class="zk-pose"><g class="zk-body">${RIG.body}</g>` +
    '<g class="zk-cheeks"></g><g class="zk-eyes"></g><g class="zk-brows"></g><g class="zk-mouth"></g><g class="zk-arms"></g>' +
    '</g></g><g class="zk-over"></g>' +
    mirrorClose +
    '</svg>';
  host.append(root);

  const svg = root.firstChild;
  const q = (c) => svg.querySelector('.' + c);
  const g = {
    shadow: q('zk-shadow'), under: q('zk-under'), pose: q('zk-pose'), over: q('zk-over'), arms: q('zk-arms'),
    cheeks: q('zk-cheeks'), eyes: q('zk-eyes'), brows: q('zk-brows'), mouth: q('zk-mouth'),
  };

  let poseName = null;
  let faceName = null;
  let rot = 0;
  let dy = 0;
  let gaze = [0, 0];
  let looks = [];
  let anim = 0;
  let blinkTimer = 0;
  let blinkToken = 0;
  let mirrored = !!o.mirror;
  let pointCur = null; // Winkel des Zeigearms (null = Arm wie im Bild)
  let pointAnim = 0;
  let tracking = !!o.track;
  let dead = false;

  const applyPose = () => g.pose.setAttribute('transform', `translate(0 ${dy.toFixed(2)}) rotate(${rot.toFixed(2)} ${PX} ${PY})`);

  function moveTo(r, d) {
    cancelAnimationFrame(anim);
    if (reduced() || !root.isConnected) {
      rot = r;
      dy = d;
      applyPose();
      return;
    }
    const r0 = rot, d0 = dy, t0 = performance.now(), ms = 320;
    const step = (t) => {
      const k = clamp((t - t0) / ms, 0, 1);
      const e = easeOutBack(k);
      rot = r0 + (r - r0) * e;
      dy = d0 + (d - d0) * e;
      applyPose();
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  function applyGaze() {
    const f = RIG.faces[faceName];
    const baked = f && (f.look[0] || f.look[1]); // Gesichter mit festem Blick (zeigen, denken, oops) schauen immer dahin
    let [x, y] = baked ? [0, 0] : gaze;
    if (baked && pointCur != null) { // beim Zeigen folgen die Augen dem Zeigearm
      const a = (pointCur * Math.PI) / 180;
      [x, y] = [Math.cos(a) * 2.6 - f.look[0], Math.sin(a) * 2.2 - f.look[1]];
    }
    for (const l of looks) {
      if (x || y) l.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      else l.removeAttribute('transform');
    }
  }

  function setFace(name) {
    const f = RIG.faces[name];
    if (!f) return api;
    faceName = name;
    blinkToken++;
    g.cheeks.innerHTML = f.cheeks;
    g.eyes.innerHTML = f.eyes;
    g.brows.innerHTML = f.brows;
    g.mouth.innerHTML = f.mouth;
    looks = [...g.eyes.querySelectorAll('.zk-look')];
    applyGaze();
    root.dataset.face = name;
    return api;
  }

  function fadeIn(...els) {
    for (const el of els) {
      el.classList.remove('zk-in');
      void el.getBoundingClientRect(); // Animation neu starten
      el.classList.add('zk-in');
    }
  }

  function setPose(name, { face = null, trail = o.trail } = {}) {
    const p = RIG.poses[name];
    if (!p) return api;
    const changed = name !== poseName;
    poseName = name;
    cancelAnimationFrame(pointAnim);
    pointCur = null;
    root.dataset.pose = name;
    g.shadow.innerHTML = p.shadow;
    g.under.innerHTML = trail ? p.under : '';
    g.over.innerHTML = p.over;
    g.arms.innerHTML = p.arms;
    if (changed) fadeIn(g.arms, g.under, g.over);
    setFace(face || p.face);
    moveTo(p.rot, p.dy);
    return api;
  }

  const ptrEl = () => g.arms.querySelector('.zk-ptr');
  const ptrAttr = (deg) => {
    const [ox, oy] = RIG.poses.zeigen.ptrPivot;
    return `rotate(${deg.toFixed(1)} ${ox} ${oy})`;
  };
  /** Zeigearm (nur Pose „zeigen“) um deg Grad drehen: 0 = waagerecht nach vorn, negativ = nach oben. null = Arm wie im Bild. */
  function point(deg) {
    const P = RIG.poses.zeigen;
    if (deg == null) {
      if (pointCur != null && poseName === 'zeigen') { g.arms.innerHTML = P.arms; g.over.innerHTML = P.over; }
      cancelAnimationFrame(pointAnim);
      pointCur = null;
      applyGaze();
      return api;
    }
    const to = clamp(deg, -85, 85);
    if (poseName !== 'zeigen') setPose('zeigen', { face: faceName === 'zeigen' ? null : faceName });
    if (pointCur == null) {
      pointCur = 0;
      g.arms.innerHTML = `${P.armsBase}<g class="zk-ptr" transform="${ptrAttr(0)}">${P.ptr}${P.ptrTicks}</g>`;
      g.over.innerHTML = '';
    }
    cancelAnimationFrame(pointAnim);
    const from = pointCur, t0 = performance.now(), ms = 280;
    const set = (v) => { pointCur = v; ptrEl()?.setAttribute('transform', ptrAttr(v)); applyGaze(); };
    if (reduced() || !root.isConnected || from === to) { set(to); return api; }
    const step = (t) => {
      const k = clamp((t - t0) / ms, 0, 1);
      set(from + (to - from) * easeOutBack(k));
      if (k < 1) pointAnim = requestAnimationFrame(step);
    };
    pointAnim = requestAnimationFrame(step);
    return api;
  }

  function setMirror(on) {
    mirrored = !!on;
    const flip = svg.querySelector('.zk-flip');
    if (mirrored) flip.setAttribute('transform', flipAttr); else flip.removeAttribute('transform');
    root.dataset.mirror = mirrored ? '1' : '';
    return api;
  }

  function blink() {
    const f = RIG.faces[faceName];
    if (!f || !f.blink || dead || reduced()) return api;
    const token = ++blinkToken;
    g.eyes.innerHTML = f.eyesBlink;
    looks = [];
    setTimeout(() => {
      if (token !== blinkToken || dead) return; // Gesicht hat inzwischen gewechselt
      g.eyes.innerHTML = f.eyes;
      looks = [...g.eyes.querySelectorAll('.zk-look')];
      applyGaze();
      if (Math.random() < 0.18) setTimeout(blink, 150); // manchmal zweimal
    }, 110);
    return api;
  }

  function scheduleBlink() {
    clearTimeout(blinkTimer);
    if (!o.blink || dead) return;
    blinkTimer = setTimeout(() => {
      if (!document.hidden && root.isConnected) blink();
      scheduleBlink();
    }, 2200 + Math.random() * 3800);
  }

  /** Blick um (x, y) Einheiten aus der Mitte verschieben (Pupille hat nur wenig Platz). */
  function look(x, y) {
    const s = mirrored ? -1 : 1;
    gaze = [clamp(x * s, -2.6, 2.6), clamp(y, -1.4, 2)];
    applyGaze();
    return api;
  }

  /** Zu einem Punkt der Seite schauen (Bildschirm-Koordinaten); null = geradeaus. */
  function lookAt(cx, cy) {
    if (cx == null || reduced()) return look(0, 0);
    const r = svg.getBoundingClientRect();
    if (!r.width) return api;
    const vx = cx - (r.left + (r.width * 121) / 240);
    const vy = cy - (r.top + (r.height * 105) / 240);
    const d = Math.hypot(vx, vy);
    if (d < 6) return look(0, 0);
    const k = Math.min(1, d / 140);
    return look((vx / d) * 2.6 * k, (vy / d) * 2.2 * k);
  }

  function hop() {
    if (reduced()) return api;
    root.classList.remove('zk-hop');
    void root.offsetWidth;
    root.classList.add('zk-hop');
    return api;
  }
  root.addEventListener('animationend', (e) => {
    if (e.animationName === 'zk-hop') root.classList.remove('zk-hop');
  });

  function setHead(on) {
    root.classList.toggle('zk-head', !!on);
    svg.setAttribute('viewBox', on ? RIG.headViewBox : RIG.viewBox);
    return api;
  }

  const onTrack = (x, y) => {
    if (tracking) lookAt(x, y);
  };
  function trackPointer(on) {
    tracking = !!on;
    if (tracking) addTracker(onTrack);
    else removeTracker(onTrack);
    if (!tracking) look(0, 0);
    return api;
  }

  function destroy() {
    dead = true;
    clearTimeout(blinkTimer);
    cancelAnimationFrame(anim);
    cancelAnimationFrame(pointAnim);
    removeTracker(onTrack);
    root.remove();
  }

  const api = {
    el: root,
    get pose() { return poseName; },
    get face() { return faceName; },
    get mirrored() { return mirrored; },
    get pointing() { return pointCur; },
    setPose, setFace, setMirror, point, blink, hop, look, lookAt, setHead, trackPointer, destroy,
  };

  if (RIG.poses[o.pose]) ({ rot, dy } = RIG.poses[o.pose]); // Startpose steht sofort, ohne Einschwingen
  setPose(o.pose, { face: o.face, trail: o.trail });
  applyPose();
  if (o.head) setHead(true);
  if (o.track) addTracker(onTrack);
  scheduleBlink();
  return api;
}
