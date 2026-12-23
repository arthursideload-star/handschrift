// Animationen: Begrüßung, Live-Schreiben, Kringel am Reiter, Papierflieger nach dem Export,
// Buchstabe ins Kästchen, segelnde Blätter, Tintenklecks, wackelnde Schrift unter dem Finger.
// Alles ist Dekoration, und bei „Bewegung reduzieren“ passiert nichts.
import { prepareWrite } from './zack-writes.js';
import { lang } from './sprache.js';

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

// ---------------------------------------------------------------- Begrüßung
// Neues Konto: „Hallo!“. Sonst „Willkommen zurück!“: nach dem Anmelden, beim Wiederkommen (neu geöffnet oder
// länger weg) und nach der 404-Seite, aber nicht bei jedem Neuladen. Antippen überspringt.
const VISIT = 'handschrift.visit'; // nur für diesen Tab
const SEEN = 'handschrift.lastSeen';
const HELLO = 'handschrift.hallo'; // Konto, das schon mit „Hallo“ begrüßt wurde
const FROM404 = 'handschrift.from404'; // setzt 404.html
const AWAY = 2 * 60 * 60 * 1000;

const read = (store, k) => { try { return window[store].getItem(k); } catch (_) { return null; } };
const write = (store, k, v) => { try { window[store].setItem(k, v); } catch (_) { /* dann eben ohne Merken */ } };
const seenNow = () => write('localStorage', SEEN, String(Date.now()));
const longAway = () => Date.now() - Number(read('localStorage', SEEN) || 0) > AWAY;

let signedIn = null;
document.addEventListener('handschrift:authed', (e) => {
  const user = e.detail?.user;
  if (!user) return;
  signedIn = user;
  const fresh = user.createdAt && Date.now() - Date.parse(user.createdAt) < 48 * 60 * 60 * 1000;
  // Testseite: mit #hallo lässt sich die Begrüßung für neue Konten ansehen
  const preview = location.hostname.startsWith('test.') && location.hash === '#hallo';
  const isNew = preview || (fresh && read('localStorage', HELLO) !== user.id);
  // !initial: gerade im Formular angemeldet, nachdem die App gesperrt war
  const back = !e.detail.initial || !read('sessionStorage', VISIT) || longAway() || read('sessionStorage', FROM404);
  write('sessionStorage', VISIT, '1');
  try { sessionStorage.removeItem(FROM404); } catch (_) { /* egal */ }
  seenNow();
  if (isNew) {
    write('localStorage', HELLO, user.id);
    greet(lang() === 'en' ? 'Hello!' : 'Hallo!');
  } else if (back) greet(lang() === 'en' ? 'Welcome back!' : 'Willkommen zurück!');
});
document.addEventListener('visibilitychange', () => {
  if (!signedIn) return;
  if (document.hidden) return seenNow();
  if (longAway()) greet(lang() === 'en' ? 'Welcome back!' : 'Willkommen zurück!');
  seenNow();
});

// Legt eine Ebene ganz nach oben (auch über offene Dialoge) und räumt sie nach ms oder beim Antippen weg
function overlay(cls, ms) {
  document.querySelector(`.${cls}`)?.remove();
  const box = el('div', `anim-over ${cls}`);
  box.setAttribute('translate', 'no');
  if (box.showPopover) {
    box.popover = 'manual';
    box.showPopover();
  }
  const end = () => box.remove();
  box.addEventListener('click', end);
  setTimeout(end, ms);
  return box;
}

async function greet(words) {
  if (off()) return;
  const box = overlay('anim-intro', 3000);
  box.innerHTML = '<div class="anim-intro-in"><img src="img/maskottchen/zack-winken.svg" alt=""><span class="anim-hallo"></span></div>';
  const text = box.querySelector('span');
  const zack = box.querySelector('img');
  text.textContent = words;
  text.style.opacity = '0';
  try { await document.fonts.load("700 80px 'Caveat'"); } catch (_) { /* Ersatzschrift */ }
  if (!box.isConnected) return;
  text.style.opacity = '';
  const w = text.offsetWidth;
  // Das Fenster zum Aufdecken ist rundum größer als die Schrift, sonst wird z. B. das „!“ angeschnitten
  anim(text, [{ clipPath: 'inset(-40% 100% -40% -20%)' }, { clipPath: 'inset(-40% -20% -40% -20%)' }], { duration: 900, delay: 150, easing: 'linear' });
  anim(zack, Array.from({ length: 11 }, (_, i) => ({ transform: `translate(${(i / 10 - 0.5) * w}px, ${i % 2 ? -22 : 0}px) rotate(${i % 2 ? 8 : -4}deg)` })), { duration: 900, delay: 150, easing: 'linear' });
  confetti(box, 26, 950);
  anim(box, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-101%)', opacity: 1 }], { duration: 450, delay: 2100, fill: 'forwards' });
}

// Kleine gezeichnete Sterne, Zickzacks und Kleckse
const SHAPES = [
  '<path d="M12 2l3 7h7l-5.5 4.5 2 7.5-6.5-4.5-6.5 4.5 2-7.5L2 9h7z" fill="#f5c542" stroke="#1d2433" stroke-width="1.5" stroke-linejoin="round"/>',
  '<path d="M2 17l5-10 5 10 5-10 5 10" fill="none" stroke="#2b4acb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  '<circle cx="12" cy="12" r="7" fill="#f4a3a8" stroke="#1d2433" stroke-width="1.5"/>',
  '<path d="M4 14c3-9 7 6 10-2s5-3 6 0" fill="none" stroke="#1d7a46" stroke-width="3" stroke-linecap="round"/>',
];
function shape(parent, size) {
  const n = el('i', 'anim-shape', parent);
  n.innerHTML = `<svg viewBox="0 0 24 24">${SHAPES[Math.floor(Math.random() * SHAPES.length)]}</svg>`;
  n.style.width = n.style.height = `${size}px`;
  return n;
}
function confetti(box, count, delay) {
  for (let i = 0; i < count; i++) {
    const n = shape(box, 18 + Math.random() * 26);
    const a = Math.random() * Math.PI * 2;
    const R = 0.25 + Math.random() * 0.3;
    anim(n, [
      { transform: 'translate(-50%,-50%) scale(0)', opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { transform: `translate(${Math.cos(a) * R * innerWidth}px, ${Math.sin(a) * R * innerHeight + 40}px) rotate(${Math.random() * 360 - 180}deg) scale(1)`, opacity: 0 },
    ], { duration: 1100, delay: delay + Math.random() * 150, easing: 'cubic-bezier(.15,.6,.4,1)' });
  }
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

// ---------------------------------------------------------------- 5 · Kringel um den aktiven Reiter
function kringel() {
  const tabs = document.querySelector('.tabs');
  if (!tabs) return;
  const j = (n, d = 4) => (n + (Math.random() - 0.5) * d).toFixed(1); // von Hand ist jeder Kringel ein bisschen anders
  const svg = () => `<svg viewBox="0 0 120 50" preserveAspectRatio="none"><path pathLength="1" d="M${j(20)} ${j(8)}C${j(60)} ${j(-1)} ${j(118)} ${j(6)} ${j(115, 3)} ${j(26)}S${j(70)} ${j(48, 3)} ${j(36)} ${j(46, 3)} ${j(3, 3)} ${j(34)} ${j(6)} ${j(20)} ${j(40, 8)} ${j(4)} ${j(94, 14)} ${j(9, 6)}" vector-effect="non-scaling-stroke"/></svg>`;
  const mark = () => {
    tabs.querySelectorAll('button').forEach((b) => {
      const k = b.querySelector('.kringel');
      if (!b.classList.contains('active')) return k?.remove();
      if (k) return;
      const s = el('span', 'kringel', b);
      s.innerHTML = svg();
    });
  };
  new MutationObserver(mark).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
  mark();
  document.documentElement.classList.add('has-kringel');
}

// ---------------------------------------------------------------- 6 · Nach dem Export: großer Papierflieger, dann großer Haken
// Läuft erst, wenn die Datei gesichert bzw. geteilt ist (auf dem iPad läge vorher das Teilen-Menü davor).
const PLANE = '<svg viewBox="0 0 200 140"><path d="M4 62L196 6 132 132 92 92z" fill="#fffefb"/><path d="M196 6L92 92l-6 40 26-20z" fill="#cdd8fb"/><path d="M4 62L196 6 132 132 92 92zM196 6L92 92l-6 40 26-20" fill="none" stroke="#2b4acb" stroke-width="5" stroke-linejoin="round"/></svg>';
document.addEventListener('handschrift:exported', () => {
  if (off()) return;
  const en = lang() === 'en';
  const box = overlay('anim-export', 5200);
  const W = innerWidth;
  const H = innerHeight;
  const size = Math.min(W * 0.55, 460);
  // Flugbahn mit einem Looping in der Mitte
  const path = [[-0.75, 0.3, 8], [-0.35, 0.12, -8], [-0.05, 0.02, -20], [0.12, -0.12, -75], [0, -0.22, -180], [-0.12, -0.1, -285], [0.05, 0.02, -368], [0.3, -0.12, -385], [0.85, -0.45, -390]];
  const at = ([x, y, r], k = 1) => `translate(${x * W}px, ${y * H}px) rotate(${r}deg) scale(${k})`;
  const plane = el('div', 'anim-plane', box);
  plane.innerHTML = PLANE;
  plane.style.width = `${size}px`;
  anim(plane, path.map((p, i) => ({ transform: at(p, i === 0 ? 0.6 : i === path.length - 1 ? 0.45 : 1) })), { duration: 2400, easing: 'linear' });
  // Spur aus Punkten hinter dem Flieger
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 0; k < 3; k++) {
      const f = k / 3;
      const dot = el('i', 'anim-trail', box);
      const x = (path[i][0] + (path[i + 1][0] - path[i][0]) * f) * W;
      const y = (path[i][1] + (path[i + 1][1] - path[i][1]) * f) * H;
      dot.style.transform = `translate(${x}px, ${y}px)`;
      anim(dot, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 900, delay: ((i + f) / (path.length - 1)) * 2400 + 120 });
    }
  }
  const done_ = el('div', 'anim-done', box);
  done_.innerHTML = `<div class="anim-hook"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/><path pathLength="1" d="M24 53C32 58 39 65 44 72 52 52 64 38 79 29"/></svg></div>
    <b>${en ? 'Done!' : 'ZACK!'}</b><span>${en ? 'Saved' : 'Gespeichert'}</span><img src="img/maskottchen/zack-jubeln.svg" alt="">`;
  anim(done_, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 500, delay: 2150 });
  anim(done_.querySelector('path'), [{ strokeDashoffset: 1.01, opacity: 0 }, { opacity: 1, offset: 0.05 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 500, delay: 2500 });
  confetti(box, 34, 2750);
  anim(box, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 4700, fill: 'forwards' });
});

// ---------------------------------------------------------------- 8 · Gezeichneter Buchstabe fliegt ins Kästchen
document.addEventListener('handschrift:glyph-saved', (e) => {
  const { char, lines } = e.detail;
  const cell = [...document.querySelectorAll('#charset .char')].find((b) => b.dataset.char === char);
  if (!cell || off() || !cell.getBoundingClientRect().width) return;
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
  for (let i = 1; i < 9; i++) { // Tintenpunkte entlang des Flugs
    const f = i / 9;
    const dot = el('i', 'anim-drop');
    Object.assign(dot.style, { left: `${x + w / 2 + dx * f - 5}px`, top: `${y + h / 2 + dy * f - 360 * f * (1 - f) - 5}px`, width: '10px', height: '10px', background: 'var(--accent)' });
    anim(dot, [{ opacity: 0, transform: 'scale(0)' }, { opacity: 0.8, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(.3)' }], { duration: 600, delay: f * 500 });
    done(dot, f * 500 + 620);
  }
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
  for (let i = 0; i < 6; i++) { // ein paar gezeichnete Sterne und Zickzacks
    const n = shape(host, 20 + Math.random() * 14);
    const a = (i / 6) * Math.PI * 2 + Math.random();
    Object.assign(n.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
    anim(n, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: `translate(${Math.cos(a) * (r.width / 2 + 60)}px, ${Math.sin(a) * (r.height / 2 + 55)}px) rotate(${Math.random() * 240 - 120}deg)`, opacity: 0 }], { duration: 700, easing: 'ease-out' });
    done(n, 720);
  }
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

// ---------------------------------------------------------------- Schrift wackelt unter dem Finger (Titel, Reiter, Knöpfe)
const WOBBLY = 'h1, h2, h3, .brand, .tabs button, .forms button, .btn, .demo-cta, .gate-tabs button, .segmented button, .draw-step, .lp-navlink, .lp-badge';
const wobbling = new WeakSet();

function letters(node) {
  const wrap = document.createElement('span');
  wrap.className = 'wob';
  wrap.setAttribute('translate', 'no');
  for (const part of node.nodeValue.split(/(\s+)/)) {
    if (!part.trim()) { wrap.append(part); continue; }
    const word = document.createElement('span');
    word.className = 'wob-word';
    for (const ch of part) {
      const c = document.createElement('span');
      c.className = 'wob-ch';
      c.textContent = ch;
      word.append(c);
    }
    wrap.append(word);
  }
  return wrap;
}

// Buchstaben kurz einzeln aufteilen, als Welle vom Finger aus hüpfen lassen, danach alles wie vorher
function wobble(target, x) {
  if (!target || wobbling.has(target) || off()) return;
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue.trim() && !n.parentElement.closest('svg, select, textarea')) nodes.push(n);
  }
  if (!nodes.length) return;
  wobbling.add(target);
  const swapped = nodes.map((n) => {
    const w = letters(n);
    n.replaceWith(w);
    return [w, n];
  });
  swapped.flatMap(([w]) => [...w.querySelectorAll('.wob-ch')]).forEach((c, i) => {
    const r = c.getBoundingClientRect();
    c.animate([
      { transform: 'none' },
      { transform: `translateY(-7px) rotate(${i % 2 ? 12 : -12}deg) scale(1.15)` },
      { transform: `translateY(3px) rotate(${i % 2 ? -7 : 7}deg)` },
      { transform: 'none' },
    ], { duration: 450, delay: Math.min(350, Math.abs(r.left + r.width / 2 - x) * 1.4), easing: 'ease-in-out' });
  });
  setTimeout(() => {
    for (const [w, n] of swapped) w.replaceWith(n);
    setTimeout(() => wobbling.delete(target), 250);
  }, 850);
}

const wobbleAt = (x, y) => wobble(document.elementFromPoint(x, y)?.closest(WOBBLY), x);
addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') wobbleAt(e.clientX, e.clientY); }, { passive: true });
// Finger: touch-Ereignisse kommen auch dann weiter, wenn die Seite dabei scrollt
for (const type of ['touchstart', 'touchmove']) {
  addEventListener(type, (e) => wobbleAt(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
}

kringel();
