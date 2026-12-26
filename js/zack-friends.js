// Karo (Papier) und Gummi (Radiergummi): die Nebenfiguren. Sie tauchen nur an wenigen Stellen auf – Zack bleibt die Hauptfigur.
//
//   Feste Plätze   Jedes Element mit data-friend="karo|gummi" wird zu einer kleinen Figur, die beim Antippen einen Spruch sagt.
//                  data-lines="ws|gn|landing" wählt die Sprüche (T.friends in js/zack-texts.js). Die Plätze selbst stehen im Markup:
//                  Startseite (js/zack-gate.js), Arbeitsblatt und GoodNotes (index.html), 404 (404.html, ohne dieses Modul).
//   Kurzauftritte  cameo(): Neben Zack schaut kurz eine Nebenfigur vorbei, wenn es passt (GoodNotes-Export, Fehler, kariertes Papier).
//                  Selten: je Figur und Anlass höchstens einmal pro Sitzung, dazwischen mindestens eine Minute Pause.
// Mit „Zack ausblenden“ verschwinden die Nebenfiguren in der App mit (html.zack-off).
import { T, next } from './zack-texts.js';

const IMG = {
  karo: new URL('../img/maskottchen/karo.svg', import.meta.url).href,
  gummi: new URL('../img/maskottchen/gummi.svg', import.meta.url).href,
};
const FOOT = 0.94; // Fußpunkt (Schatten) in Anteilen der Figurenhöhe, wie bei Zack
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lines = (who, key) => {
  const f = T.friends[who];
  const l = (key && f[key]) || f.say;
  return Array.isArray(l) ? l : [l];
};

// ---------------------------------------------------------------- Feste Plätze
let openBubble = null; // höchstens eine Sprechblase der Nebenfiguren gleichzeitig
function closeBubble() {
  if (!openBubble) return;
  clearTimeout(openBubble.t);
  openBubble.el.hidden = true;
  openBubble.el.style.removeProperty('--fr-dx');
  openBubble = null;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBubble(); });
document.addEventListener('pointerdown', (e) => { if (openBubble && !e.target.closest?.('.fr')) closeBubble(); }, { passive: true });

function build(slot) {
  const who = slot.dataset.friend;
  if (!IMG[who] || slot.dataset.frReady) return;
  slot.dataset.frReady = '1';
  slot.classList.add('fr', `fr-${who}`);
  slot.innerHTML = `<button type="button" class="fr-btn" aria-label="${esc(T.friends.label[who])}"><img src="${IMG[who]}" alt="" width="240" height="240" decoding="async" draggable="false"></button><span class="fr-bubble" role="status" hidden></span>`;
  const btn = slot.querySelector('.fr-btn');
  const bubble = slot.querySelector('.fr-bubble');
  const speak = (text) => {
    window.handschriftZack?.hide?.(); // Zacks Blase würde sonst über der der Nebenfigur liegen
    if (openBubble && openBubble.el !== bubble) closeBubble();
    clearTimeout(openBubble?.t);
    bubble.textContent = text;
    bubble.hidden = false;
    bubble.style.animation = 'none';
    void bubble.offsetWidth; // Pop-Animation neu starten
    bubble.style.animation = '';
    keepInView(bubble);
    openBubble = { el: bubble, t: setTimeout(closeBubble, 4800) };
    if (!reduced()) { btn.classList.remove('fr-hop'); void btn.offsetWidth; btn.classList.add('fr-hop'); }
  };
  slot._frSpeak = speak;
  btn.addEventListener('click', () => speak(next(lines(who, slot.dataset.lines))));
}

/** Steht die Figur gerade sichtbar an ihrem festen Platz? Dann meldet sie sich dort, statt ein zweites Mal als Gast aufzutauchen. */
function visibleSlot(who) {
  return [...document.querySelectorAll(`.fr-${who}[data-fr-ready]`)].find((el) => {
    if (!el.offsetParent || el.closest('.fr-cameo')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 40 && r.top < innerHeight - 40 && r.right > 0 && r.left < innerWidth;
  });
}

/** Sprechblase ins Fenster schieben (sie hängt mittig über der Figur und kann am Rand überstehen). */
function keepInView(el, margin = 8) {
  el.style.removeProperty('--fr-dx');
  const r = el.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const dx = r.left < margin ? margin - r.left : r.right > vw - margin ? vw - margin - r.right : 0;
  if (dx) el.style.setProperty('--fr-dx', `${Math.round(dx)}px`);
}

export function mountFriends(root = document) {
  root.querySelectorAll('[data-friend]').forEach(build);
}

// ---------------------------------------------------------------- Kurzauftritte neben Zack
const seen = new Set(); // 'gummi:export' … schon gezeigt in dieser Sitzung
let lastCameo = 0;
let current = null;

function zack() { return window.handschriftZack || null; }

/** Eine Nebenfigur schaut kurz neben Zack vorbei und sagt einen Satz. Gibt zurück, ob sie kam. */
export function cameo(who, text, { key = '', ms = 4600 } = {}) {
  const Z = zack();
  if (!Z || !IMG[who] || current) return false;
  const id = `${who}:${key}`;
  if (key && seen.has(id)) return false;
  if (Date.now() - lastCameo < 60000) return false;
  const here = visibleSlot(who);
  if (here?._frSpeak && !Z.state.off && !document.hidden) {
    seen.add(id);
    lastCameo = Date.now();
    here._frSpeak(text);
    return true;
  }
  if (Z.state.off || Z.state.asleep || Z.state.away.size || Z.moving || Z.visit || document.hidden) return false;
  const box = Z.box;
  if (box.clip > 0 || box.S < 100) return false; // Zack späht gerade oder ist nur ein Kopf: keine Gäste
  seen.add(id);
  lastCameo = Date.now();

  const size = Math.round(box.S * 0.74); // kleiner als Zack: er bleibt die größte Figur
  const el = document.createElement('div');
  el.className = `fr-cameo fr-${who}`;
  el.innerHTML = `<span class="fr-bubble" role="status"></span><img src="${IMG[who]}" alt="" width="240" height="240" draggable="false">`;
  el.querySelector('.fr-bubble').textContent = text;
  el.style.width = `${size}px`;
  const vw = document.documentElement.clientWidth;
  let left = box.x - size * 0.78; // links neben Zack, ein Stück hinter ihm
  if (left < 8) left = Math.min(vw - size - 8, box.x + box.S - size * 0.22); // links ist kein Platz: rechts daneben
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(box.y + box.S * FOOT - size * FOOT)}px`;
  document.body.append(el);
  keepInView(el.querySelector('.fr-bubble'));
  requestAnimationFrame(() => el.classList.add('fr-in'));

  const start = { x: box.x, y: box.y };
  const done = () => {
    clearInterval(watch);
    clearTimeout(timer);
    el.classList.remove('fr-in');
    setTimeout(() => el.remove(), 400);
    if (current === handle) current = null;
  };
  const watch = setInterval(() => { // Zack geht weg oder Bereich wechselt: Gast geht mit
    const b = zack()?.box;
    if (!b || Math.abs(b.x - start.x) > 6 || Math.abs(b.y - start.y) > 6 || document.documentElement.classList.contains('zack-off') || document.body.classList.contains('auth-locked')) done();
  }, 200);
  const timer = setTimeout(done, ms);
  const handle = { done };
  current = handle;
  return true;
}

/** Wartet, bis Zacks Sprechblase zu ist (sonst überdecken sich die Blasen), und lässt dann den Gast kommen. */
function cameoLater(who, text, opts, delay = 1200, tries = 12) {
  setTimeout(() => {
    const bub = document.querySelector('#zack .zc-bubble');
    if (bub && !bub.hidden && tries > 0) { cameoLater(who, text, opts, 900, tries - 1); return; }
    cameo(who, text, opts);
  }, delay);
}

function listen() {
  document.addEventListener('handschrift:exported', (e) => {
    if (!e.detail?.card && e.detail?.kind === 'goodnotes') cameoLater('gummi', next(lines('gummi', 'exported')), { key: 'export' }, 3800); // bei echten Exporten reicht die Ergebniskarte
  });
  document.addEventListener('handschrift:toast', (e) => {
    if (e.detail?.kind === 'error') cameoLater('gummi', next(lines('gummi', 'error')), { key: 'error' }, 2200);
  });
  document.addEventListener('change', (e) => {
    if (e.target?.id === 'set-paper' && /^kariert/.test(e.target.value)) cameoLater('karo', next(lines('karo', 'paper')), { key: 'paper' }, 1500);
  });
}

let started = false;
/** Beim App-Start: feste Plätze bauen, auf Anlässe für Kurzauftritte hören. */
export function initFriends() {
  if (started) return;
  started = true;
  mountFriends();
  listen();
}
