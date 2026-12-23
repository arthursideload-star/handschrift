// Animationen: Begrüßung, Live-Schreiben, Umblättern, Kringel am Reiter, Papierflieger,
// Sonne/Mond, Buchstabe ins Kästchen, segelnde Blätter, Tintenklecks.
// Alles ist Dekoration: nichts fängt Klicks ab, und bei „Bewegung reduzieren“ passiert nichts.
import { prepareWrite } from './zack-writes.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const off = () => reduced.matches || document.hidden;
const EASE = 'cubic-bezier(.5,0,.2,1)';

function el(tag, cls, parent = document.body) {
  const n = document.createElement(tag);
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  parent.append(n);
  return n;
}
const anim = (node, frames, opt) => node.animate(frames, { easing: EASE, fill: 'both', ...(typeof opt === 'number' ? { duration: opt } : opt) });
const done = (node, ms) => setTimeout(() => node.remove(), ms);

// ---------------------------------------------------------------- 1 · Zack begrüßt dich
// Höchstens einmal am Tag (auf der Testseite bei jedem Laden); Antippen überspringt.
function intro() {
  const KEY = 'handschrift.lastIntro';
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem(KEY) === today && !location.hostname.startsWith('test.')) return;
    localStorage.setItem(KEY, today);
  } catch (_) {
    return;
  }
  if (off()) return;
  const box = el('div', 'anim-intro');
  box.innerHTML = '<div class="anim-intro-in"><span class="anim-hallo">Hallo!</span><img src="img/maskottchen/zack-winken.svg" alt=""></div>';
  const text = box.querySelector('span');
  const zack = box.querySelector('img');
  anim(text, [{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% -5% -20% 0)' }], { duration: 800, delay: 150, easing: 'linear' });
  const w = text.offsetWidth;
  anim(zack, Array.from({ length: 9 }, (_, i) => ({ transform: `translate(${(i / 8 - 1) * w}px, ${i % 2 ? -18 : 0}px)` })), { duration: 800, delay: 150, easing: 'linear' });
  const up = anim(box, [{ transform: 'none' }, { transform: 'translateY(-102%)' }], { duration: 500, delay: 1300 });
  const end = () => {
    box.remove();
    removeEventListener('pointerdown', end, true);
    removeEventListener('keydown', end, true);
  };
  up.onfinish = end;
  addEventListener('pointerdown', end, true);
  addEventListener('keydown', end, true);
  setTimeout(end, 2600);
}

// ---------------------------------------------------------------- 3 · Text schreibt sich live (schnell)
let armed = 0; // Zeitpunkt: die nächste Vorschau wird geschrieben statt nur gezeigt
let writer = null;
export const writeNext = () => { armed = Date.now(); };
document.addEventListener('paste', (e) => { if (e.target.id === 'text') writeNext(); }, true);
document.addEventListener('click', (e) => { if (e.target.closest?.('#paste, #reroll')) writeNext(); }, true);
document.addEventListener('handschrift:preview', (e) => {
  writer?.cancel();
  writer = null;
  if (!armed || Date.now() - armed > 2500) return;
  armed = 0;
  const d = e.detail;
  // Zack meldet sich im selben Zug (d.claimed), wenn er selbst schreibt
  queueMicrotask(() => {
    if (d.claimed || off()) return;
    const w = prepareWrite(d.canvas, d.res);
    if (!w) return;
    writer = w;
    w.start({ ms: 800 });
  });
});

// ---------------------------------------------------------------- 4 · Umblättern beim Reiterwechsel
document.addEventListener('click', (e) => {
  const tab = e.target.closest?.('.tabs [data-tab]');
  if (!tab || tab.classList.contains('active') || off()) return;
  const main = document.querySelector('main');
  if (!main) return;
  const top = Math.max(0, main.getBoundingClientRect().top);
  const clip = el('div', 'anim-flip'); // schneidet die Seite an der Kopfzeile ab
  clip.style.top = `${top}px`;
  const page = el('div', 'anim-page', clip);
  anim(page, [
    { transform: 'perspective(1800px) rotateY(0)', opacity: 1 },
    { transform: 'perspective(1800px) rotateY(-55deg)', opacity: 1, offset: 0.6 },
    { transform: 'perspective(1800px) rotateY(-100deg)', opacity: 0 },
  ], { duration: 480, easing: 'ease-in' });
  done(clip, 500);
}, true);

// ---------------------------------------------------------------- 5 · Kringel um den aktiven Reiter
function kringel() {
  const tabs = document.querySelector('.tabs');
  if (!tabs) return;
  const svg = '<svg viewBox="0 0 120 50" preserveAspectRatio="none"><path pathLength="1" d="M20 8C60-1 118 6 116 26S70 49 36 46 1 34 6 20 40 4 94 9" vector-effect="non-scaling-stroke"/></svg>';
  const mark = () => {
    tabs.querySelectorAll('button').forEach((b) => {
      const k = b.querySelector('.kringel');
      if (!b.classList.contains('active')) return k?.remove();
      if (k) return;
      const s = el('span', 'kringel', b);
      s.innerHTML = svg;
    });
  };
  new MutationObserver(mark).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
  mark();
  document.documentElement.classList.add('has-kringel');
}

// ---------------------------------------------------------------- 6 · Papierflieger nach dem Export
document.addEventListener('handschrift:exported', () => {
  if (off()) return;
  const box = el('div', 'anim-center');
  const sheet = el('div', 'anim-sheet', el('div', 'anim-shadow', box)); // Schatten außen, sonst schneidet clip-path ihn ab
  const fold = 'polygon(0 20%,45% 40%,100% 50%,100% 52%,45% 58%,20% 50%)';
  anim(sheet, [
    { clipPath: 'polygon(0 0,50% 0,100% 0,100% 100%,50% 100%,0 100%)', transform: 'scale(.6)', opacity: 0 },
    { clipPath: 'polygon(0 0,50% 0,100% 0,100% 100%,50% 100%,0 100%)', transform: 'scale(1)', opacity: 1, offset: 0.15 },
    { clipPath: 'polygon(0 38%,50% 30%,100% 38%,100% 62%,50% 54%,0 62%)', transform: 'none', offset: 0.35 },
    { clipPath: fold, transform: 'translateX(-40px) rotate(8deg) scale(1.3)', offset: 0.55 },
    { clipPath: fold, transform: 'translate(10px, -10px) rotate(-18deg) scale(1.3)', offset: 0.7 },
    { clipPath: fold, transform: `translate(${innerWidth * 0.6}px, ${-innerHeight * 0.5}px) rotate(-30deg) scale(.5)`, opacity: 1 },
  ], 1300);
  const hook = el('div', 'anim-hook', box);
  hook.innerHTML = '<svg viewBox="0 0 100 100"><path pathLength="1" d="M18 54C28 60 36 68 42 76 52 52 68 34 86 22"/></svg>';
  anim(hook.querySelector('path'), [{ strokeDashoffset: 1.01, opacity: 0 }, { opacity: 1, offset: 0.05 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 350, delay: 1100 });
  anim(hook, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 1800, fill: 'forwards' });
  done(box, 2150);
});

// ---------------------------------------------------------------- 7 · Sonne wird zum Mond (und zurück)
export function sunMoon(dark) {
  if (off()) return;
  document.querySelector('.anim-sky')?.remove();
  const sky = el('div', 'anim-sky');
  if (dark) {
    for (let i = 0; i < 28; i++) {
      const s = el('i', 'anim-star', sky);
      s.style.left = `${Math.random() * 100}%`;
      s.style.top = `${Math.random() * 100}%`;
      anim(s, [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1.7)' }, { opacity: 0, transform: 'scale(.6)' }], { duration: 700, delay: 150 + Math.random() * 450 });
    }
  }
  const orb = el('div', 'anim-orb', sky);
  const bite = el('i', '', orb);
  const t = { duration: 750, delay: 100 };
  const sun = { background: '#f5c542', transform: 'rotate(0)' };
  const moon = { background: '#dfe6fb', transform: 'rotate(-40deg)' };
  const hidden = { transform: 'translate(90px,-70px)' };
  const shown = { transform: 'translate(20px,-10px)' };
  anim(orb, dark ? [sun, moon] : [moon, sun], t);
  anim(bite, dark ? [hidden, shown] : [shown, hidden], t);
  anim(sky, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 1150);
  done(sky, 1200);
}

// ---------------------------------------------------------------- 8 · Gezeichneter Buchstabe fliegt ins Kästchen
document.addEventListener('handschrift:glyph-saved', (e) => {
  const { char, strokes, map } = e.detail;
  const cell = [...document.querySelectorAll('#charset .char')].find((b) => b.dataset.char === char);
  if (!cell || off()) return;
  const lines = strokes.map((s) => {
    const pts = [];
    for (let i = 0; i < s.length; i += 3) pts.push(map(s[i], s[i + 1]));
    return pts;
  });
  const all = lines.flat();
  if (!all.length) return;
  const pad = 8;
  const x = Math.min(...all.map((p) => p[0])) - pad;
  const y = Math.min(...all.map((p) => p[1])) - pad;
  const w = Math.max(...all.map((p) => p[0])) + pad - x;
  const h = Math.max(...all.map((p) => p[1])) + pad - y;
  const ghost = el('div', 'anim-glyph');
  Object.assign(ghost.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  ghost.innerHTML = `<svg viewBox="${x} ${y} ${w} ${h}">${lines.map((l) => `<polyline points="${(l.length > 1 ? l : [l[0], l[0]]).join(' ')}"/>`).join('')}</svg>`;
  const c = cell.getBoundingClientRect();
  const dx = c.left + c.width / 2 - (x + w / 2);
  const dy = c.top + c.height / 2 - (y + h / 2);
  const small = Math.min(1, 30 / Math.max(w, h));
  anim(ghost, [
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx / 2}px, ${dy / 2 - 90}px) scale(${(1 + small) / 2}) rotate(10deg)`, opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) scale(${small})`, opacity: 0.4 },
  ], { duration: 650, easing: 'ease-in' });
  done(ghost, 660);
  anim(cell, [{ transform: 'scale(1)' }, { transform: 'scale(1.45)' }, { transform: 'scale(1)' }], { duration: 400, delay: 620, fill: 'none' });
});

// ---------------------------------------------------------------- 9 · Startseite: Blätter segeln herein
export function flyInTiles(root) {
  const tiles = [...root.querySelectorAll('.lp-tile, .lp-steps li')];
  if (!tiles.length || reduced.matches || !('IntersectionObserver' in window)) return;
  let n = 0;
  let reset = 0;
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const rot = (n % 2 ? 1 : -1) * (5 + (n % 3) * 3);
      en.target.classList.remove('anim-wait');
      anim(en.target, [
        { transform: `translate(${-rot * 6}px, -110px) rotate(${rot * 3}deg)`, opacity: 0 },
        { transform: `translate(0, 8px) rotate(${-rot / 4}deg)`, opacity: 1, offset: 0.75 },
        { transform: 'none', opacity: 1 },
      ], { duration: 750, delay: (n++ % 4) * 130, easing: 'ease-out', fill: 'backwards' });
      clearTimeout(reset);
      reset = setTimeout(() => { n = 0; }, 300);
    }
  }, { threshold: 0.15 });
  tiles.forEach((t) => { t.classList.add('anim-wait'); io.observe(t); });
}

// ---------------------------------------------------------------- 10 · Tintenklecks auf großen Knöpfen
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.btn.primary, .gate-submit');
  if (!b || off()) return;
  const r = b.getBoundingClientRect();
  const color = getComputedStyle(b).backgroundColor;
  anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(.93,.88)' }, { transform: 'scale(1.05,1.07)' }, { transform: 'scale(1)' }], { duration: 380, fill: 'none' });
  // in einem offenen Dialog müssen die Tropfen in den Dialog, sonst liegen sie dahinter
  const host = b.closest('dialog') || document.body;
  for (let i = 0; i < 16; i++) {
    const d = el('i', 'anim-drop', host);
    const a = Math.random() * Math.PI * 2;
    const R = 25 + Math.random() * 55;
    const z = 5 + Math.random() * 10;
    Object.assign(d.style, { left: `${r.left + r.width / 2 - z / 2}px`, top: `${r.top + r.height / 2 - z / 2}px`, width: `${z}px`, height: `${z}px`, background: color });
    anim(d, [{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * (R + r.width / 2)}px, ${Math.sin(a) * (R + r.height / 2)}px) scale(.2)`, opacity: 0 }], { duration: 550, easing: 'ease-out' });
    done(d, 570);
  }
}, true);

intro();
kringel();
