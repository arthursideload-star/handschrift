// Zack als Begleiter: schwebt unten rechts, blinzelt, schaut dem Zeiger nach und reagiert auf das, was in der App passiert.
// Antippen zeigt einen Tipp zum aktuellen Bereich. Alles, was er sagt, steht in js/zack-texts.js.
//
// Reaktionen:   Text tippen / einfügen · fehlende Buchstaben · Export fertig · Fehler · Bereichswechsel · Schrift-Fortschritt
//               · Leerlauf (schläft) · fünfmal schnell antippen (kitzelt)
// Aus:          „Zack ausblenden“ in der Sprechblase oder in der Fußzeile (merkt sich das Gerät, Schlüssel handschrift.zack)
// Rundgang:     js/tour.js meldet sich mit dem Ereignis 'handschrift:tour' ({ open }); solange er läuft, ist der Begleiter weg.
import { mountZack } from './zack.js';
import { RIG } from './zack-rig.js';
import { T, next } from './zack-texts.js';

const KEY_OFF = 'handschrift.zack'; // 'off' = ausgeblendet
const KEY_INTRO = 'handschrift.zackIntro'; // Begrüßung schon gesehen

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* privater Modus */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch (_) { /* privater Modus */ } },
};

// Stimmungen = Pose + Gesicht. Im Ruhezustand steht Zack mit Daumen hoch und Grundgesicht da, ohne Spur (die zeigt er nur in Bewegung).
const MOODS = {
  idle: { pose: 'hero', face: 'smirk', trail: false },
  typing: { pose: 'hero', face: 'konzentriert', trail: false },
  sleep: { pose: 'schlafen' },
  wow: { pose: 'staunen' },
  cheer: { pose: 'jubeln', hop: true },
  cool: { pose: 'cool', hop: true },
  oops: { pose: 'denken', face: 'oops' },
  point: { pose: 'zeigen', hop: true },
  wave: { pose: 'winken', hop: true },
  tickle: { pose: 'staunen', face: 'kichern', hop: true },
};
const TAB_MOOD = { worksheet: 'point', timeline: 'point', mindmap: 'point', table: 'point', font: 'point', gn: 'cool' };

const $ = (id) => document.getElementById(id);
const el = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const activeTab = () => document.querySelector('main > .tab.active')?.id.replace(/^tab-/, '') || null;
const goFont = () => document.querySelector('[data-tab="font"]')?.click();

export function initCompanion() {
  if ($('zack')) return window.handschriftZack;

  const root = el('aside', 'zc');
  root.id = 'zack';
  root.setAttribute('aria-label', 'Zack');
  root.innerHTML = `
    <div class="zc-bubble" hidden>
      <button type="button" class="zc-x" aria-label="${T.close}">×</button>
      <p class="zc-title"></p>
      <p class="zc-text"></p>
      <div class="zc-actions"></div>
      <button type="button" class="zc-off">${T.off}</button>
    </div>
    <button type="button" class="zc-btn" aria-label="${T.label}"><span class="zc-confetti" aria-hidden="true"></span></button>
    <div class="zc-sr" role="status" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"></div>`;
  document.body.append(root);

  const bubble = root.querySelector('.zc-bubble');
  const titleEl = bubble.querySelector('.zc-title');
  const textEl = bubble.querySelector('.zc-text');
  const actionsEl = bubble.querySelector('.zc-actions');
  const offBtn = bubble.querySelector('.zc-off');
  const btn = root.querySelector('.zc-btn');
  const confettiEl = root.querySelector('.zc-confetti');
  const live = root.querySelector('.zc-sr');

  const narrow = matchMedia('(max-width: 560px)');
  const z = mountZack(btn, { ...MOODS.idle, mirror: true, track: true, head: narrow.matches });
  btn.prepend(z.el); // Konfetti liegt darüber

  const st = {
    off: store.get(KEY_OFF) === 'off',
    authed: document.body.dataset.auth === 'unlocked',
    asleep: false,
    typing: false,
    away: new Set(), // Gründe, warum Zack gerade weggetaucht ist: 'tour', 'selbar'
    last: Date.now(),
    tab: activeTab(),
    seen: new Set([activeTab()]),
    bubbleAt: 0,
    bubblePrio: 0,
    bubbleClick: false,
    clicks: [],
    missingKey: '',
    shown: new Set(), // Hinweise, die in dieser Sitzung schon kamen
    doneChars: null,
  };
  let settleT = 0, bubbleT = 0, typingT = 0, missT = 0;
  let quietUntil = Date.now() + 2500; // kurz nach dem Start wählt die App selbst den ersten Bereich – dazu kein Tipp

  // ---------------------------------------------------------------- Figur
  const baseMood = () => (st.asleep ? 'sleep' : st.typing ? 'typing' : 'idle');
  function mood(name, ms = 0) {
    const m = MOODS[name];
    if (!m) return;
    const same = z.pose === m.pose && (!m.face || z.face === m.face);
    if (!same) z.setPose(m.pose, { face: m.face, trail: !!m.trail });
    if (m.hop) z.hop();
    clearTimeout(settleT);
    if (ms) settleT = setTimeout(() => mood(baseMood()), ms);
  }
  const applyNarrow = () => {
    z.setHead(narrow.matches);
    root.classList.toggle('zc-head', narrow.matches);
  };
  applyNarrow();
  narrow.addEventListener?.('change', applyNarrow);

  function confetti() {
    if (reduced()) return;
    const cols = [RIG.colors.yellow, RIG.colors.pink, RIG.colors.blueLight];
    confettiEl.replaceChildren();
    for (let i = 0; i < 16; i++) {
      const p = el('i');
      const a = (-Math.PI * (0.12 + Math.random() * 0.76)) + (Math.random() - 0.5) * 0.2; // nach oben aufgefächert
      const d = 60 + Math.random() * 70;
      p.style.cssText = `background:${cols[i % 3]};--x:${(Math.cos(a) * d).toFixed(0)}px;--y:${(Math.sin(a) * d + 40).toFixed(0)}px;--r:${(Math.random() * 540 - 270).toFixed(0)}deg;animation-delay:${(Math.random() * 0.12).toFixed(2)}s`;
      confettiEl.append(p);
    }
    setTimeout(() => confettiEl.replaceChildren(), 1400);
  }

  // ---------------------------------------------------------------- Sprechblase
  function hide() {
    clearTimeout(bubbleT);
    bubble.hidden = true;
    st.bubbleClick = false;
  }
  /** Zeigt eine Sprechblase. priority: höhere ersetzt eine laufende, niedrigere nicht. click: vom Nutzer ausgelöst. force: ersetzt immer. */
  function say(text, { title = '', actions = [], ms, click = false, priority = 0, force = false } = {}) {
    if (st.off || !st.authed || st.away.size || !text) return false;
    const now = Date.now();
    if (!click && !force && !bubble.hidden && now - st.bubbleAt < 5000 && priority <= st.bubblePrio) return false;
    st.bubbleAt = now;
    st.bubblePrio = priority;
    st.bubbleClick = click;
    titleEl.textContent = title;
    textEl.textContent = text;
    actionsEl.replaceChildren(
      ...actions.map((a) => {
        const b = el('button');
        b.type = 'button';
        b.textContent = a.label;
        b.onclick = () => { hide(); a.run(); };
        return b;
      }),
    );
    offBtn.hidden = !click;
    bubble.hidden = false;
    bubble.style.animation = 'none';
    void bubble.offsetWidth;
    bubble.style.animation = '';
    live.textContent = (title ? title + ' ' : '') + text;
    clearTimeout(bubbleT);
    bubbleT = setTimeout(hide, ms ?? (click ? 16000 : Math.min(11000, 3800 + text.length * 70)));
    return true;
  }
  bubble.addEventListener('pointerenter', () => clearTimeout(bubbleT)); // Maus drauf: bleibt stehen
  bubble.addEventListener('pointerleave', () => { clearTimeout(bubbleT); bubbleT = setTimeout(hide, 3500); });
  bubble.addEventListener('focusin', () => clearTimeout(bubbleT));
  bubble.querySelector('.zc-x').addEventListener('click', hide);
  offBtn.addEventListener('click', () => setOff(true));
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !bubble.hidden) { e.stopPropagation(); hide(); btn.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (st.bubbleClick && !root.contains(e.target)) hide(); });

  // ---------------------------------------------------------------- Aus- und Einschalten
  const updateFooter = () => document.querySelectorAll('[data-zack-toggle]').forEach((a) => { a.textContent = st.off ? T.footerOn : T.footerOff; });
  function setOff(off) {
    st.off = off;
    if (off) store.set(KEY_OFF, 'off'); else store.del(KEY_OFF);
    root.hidden = off;
    hide();
    updateFooter();
    if (!off) {
      st.asleep = false;
      mood('wave', 2500);
      say(T.back, { ms: 3000, priority: 1 });
    }
  }
  root.hidden = st.off;
  updateFooter();
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-zack-toggle]');
    if (a) { e.preventDefault(); setOff(!st.off); }
  });
  const updateAway = () => root.classList.toggle('zc-away', st.away.size > 0);

  // ---------------------------------------------------------------- Antippen: Tipp zum Bereich
  function tip() {
    const tab = st.tab || 'write';
    const list = T.tips[tab] || T.tips.write;
    mood(TAB_MOOD[tab] || 'point', 2800);
    say(next(list), { click: true });
  }
  btn.addEventListener('click', () => {
    if (st.asleep) { poke(true); return; }
    st.last = Date.now();
    const now = Date.now();
    st.clicks = st.clicks.filter((t) => now - t < 2500).concat(now);
    if (st.clicks.length >= 5) { // kitzelt
      st.clicks = [];
      mood('tickle', 2200);
      say(next(T.tickle), { click: true, ms: 3500 });
      return;
    }
    tip();
  });

  // ---------------------------------------------------------------- Schlafen und Aufwachen
  function poke(byClick = false) {
    st.last = Date.now();
    if (!st.asleep) return;
    st.asleep = false;
    mood('wow', 900);
    if (byClick) { st.clicks = []; say(next(T.wake), { click: true, ms: 5000 }); }
  }
  // Jede Bewegung im Rest der Seite weckt ihn leise. Er selbst wird nur durch Antippen geweckt (dann mit Spruch, siehe btn-Klick).
  const onZack = (e) => root.contains(e.target);
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, (e) => { if (!onZack(e)) poke(false); }, { passive: true, capture: true });
  addEventListener('pointermove', (e) => { if (onZack(e)) return; st.last = Date.now(); if (st.asleep) poke(false); }, { passive: true });
  setInterval(() => {
    if (st.asleep || st.typing || st.off || !st.authed || st.away.size || document.hidden || !bubble.hidden) return;
    if (Date.now() - st.last > 60000) { st.asleep = true; mood('sleep'); }
  }, 5000);

  // ---------------------------------------------------------------- Tippen und Einfügen
  const lens = new WeakMap();
  const sayOnce = (key, text, o) => {
    if (st.shown.has(key)) return false;
    const ok = say(text, o);
    if (ok) st.shown.add(key);
    return ok;
  };
  function analyse(t, e) {
    const len = t.value.length;
    const prev = lens.get(t) ?? 0;
    lens.set(t, len);
    const jump = len - prev;
    const pasted = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || jump > 120;
    if (t.id === 'ws-text') {
      if (pasted && len > 20 && !$('ws-drop')?.hidden) { mood('point', 2600); say(T.solutionIn, { priority: 1 }); }
      return;
    }
    if (t.id !== 'text') return;
    const notes = document.querySelector('#set-writemode button.on')?.dataset.v === 'notes'; // dort sind # und - gewollt
    if (pasted && !notes && /\*\*[^*\n]+\*\*|^#{1,6} |^\s*[-*] /m.test(t.value)) {
      const on = $('set-strip')?.checked;
      mood('wow', 2600);
      if (say(on ? T.markdownOn : T.markdownOff, { priority: 1 })) return;
    }
    if (pasted && len >= 600) {
      mood('wow', 2600);
      if (say(next(T.bigPaste), { priority: 1 })) return;
    }
    if (!st.shown.has('name') && /\bzack\b/i.test(t.value)) {
      st.shown.add('name');
      mood('cheer', 2600);
      say(T.name, { title: 'ZACK!', priority: 1, ms: 4500 });
    }
  }
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || t.closest('dialog') || st.off) return;
    st.last = Date.now();
    st.asleep = false;
    if (!st.typing) { // erste Taste einer Schreib-Salve
      st.typing = true;
      mood('typing');
      z.trackPointer(false);
      const r = t.getBoundingClientRect();
      z.lookAt(r.left + r.width / 2, r.top + Math.min(60, r.height / 2));
    }
    clearTimeout(typingT);
    typingT = setTimeout(() => {
      st.typing = false;
      z.trackPointer(true);
      mood(baseMood());
    }, 1600);
    analyse(t, e);
  }, true);

  // ---------------------------------------------------------------- Fehlende Buchstaben (Zustand aus main.js: data-state, data-chars)
  const missingEl = $('missing');
  function checkMissing() {
    clearTimeout(missT);
    if (st.typing) { missT = setTimeout(checkMissing, 1200); return; }
    const state = missingEl && !missingEl.hidden && activeTab() === 'write' ? missingEl.dataset.state : '';
    const key = state === 'chars' ? 'chars:' + missingEl.dataset.chars : state === 'nofont' || state === 'nocursive' ? state : '';
    if (key === st.missingKey) return;
    st.missingKey = key;
    if (!key) return;
    const go = [{ label: T.goFont, run: () => missingEl.querySelector('[data-char]')?.click() || missingEl.querySelector('[data-go]')?.click() || goFont() }];
    mood(state === 'nofont' ? 'point' : 'oops', 3200);
    if (state === 'nofont') say(T.noFont, { actions: go, priority: 1 });
    else if (state === 'nocursive') say(T.noCursive, { actions: go, priority: 1 });
    else {
      const list = [...missingEl.dataset.chars];
      say(T.missing(list, list.length), { actions: go, priority: 1 });
    }
  }
  if (missingEl) new MutationObserver(() => { clearTimeout(missT); missT = setTimeout(checkMissing, 1200); })
    .observe(missingEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-state', 'data-chars'] });

  // ---------------------------------------------------------------- Export fertig, Fehler
  document.addEventListener('handschrift:exported', (e) => {
    if (st.off) return;
    const kind = e.detail?.kind;
    mood(kind === 'goodnotes' ? 'cool' : 'cheer', 3600);
    confetti();
    say(T.exported[kind] || T.exported.png, { title: 'ZACK!', priority: 3, ms: 5600, force: true }); // der neueste Export gewinnt
  });
  document.addEventListener('handschrift:toast', (e) => {
    if (e.detail?.kind === 'error' && !st.off) mood('oops', 3500);
  });

  // ---------------------------------------------------------------- Bereichswechsel
  function onTab() {
    const name = activeTab();
    if (!name || name === st.tab) return;
    st.tab = name;
    if (st.seen.has(name)) return;
    st.seen.add(name);
    if (Date.now() < quietUntil) return;
    const list = T.tips[name];
    if (!list) return;
    mood(TAB_MOOD[name] || 'idle', 2800);
    say(next(list), { priority: 0 });
  }
  const tabObs = new MutationObserver(onTab);
  document.querySelectorAll('main > .tab').forEach((t) => tabObs.observe(t, { attributes: true, attributeFilter: ['class'] }));

  // ---------------------------------------------------------------- Schrift-Fortschritt (nur einzelne Schritte zählen, kein Sprung durch Cloud-Abgleich)
  const prog = $('font-progress');
  if (prog) new MutationObserver(() => {
    const done = Number(prog.querySelector('b')?.textContent);
    const total = Number(/von (\d+)/.exec(prog.textContent)?.[1]);
    if (!Number.isFinite(done) || !total) return;
    const prev = st.doneChars;
    st.doneChars = done;
    if (prev == null || done !== prev + 1 || activeTab() !== 'font') return;
    if (done === total) { sayOnce('p-full', T.progress.full, { title: 'ZACK!', priority: 2, ms: 6000 }); mood('cheer', 3200); confetti(); }
    else if (done === Math.ceil(total / 2)) { mood('cool', 2600); sayOnce('p-half', T.progress.half, { priority: 1 }); }
    else if (done === 1) { mood('cheer', 2200); sayOnce('p-first', T.progress.first, { priority: 1 }); }
  }).observe(prog, { childList: true, subtree: true, characterData: true });

  // ---------------------------------------------------------------- Rundgang, Auswahlleiste, Anmeldung
  function intro() {
    if (st.off || !st.authed || st.away.size || store.get(KEY_INTRO)) return;
    store.set(KEY_INTRO, '1');
    mood('wave', 3000);
    say(T.intro, { priority: 2, ms: 9000 });
  }
  document.addEventListener('handschrift:tour', (e) => {
    if (e.detail?.open) { st.away.add('tour'); hide(); } else { st.away.delete('tour'); if (!e.detail?.zackMet) setTimeout(intro, 700); }
    updateAway();
  });
  const selBar = $('ws-sel-bar');
  if (selBar) new MutationObserver(() => { selBar.hidden ? st.away.delete('selbar') : st.away.add('selbar'); updateAway(); })
    .observe(selBar, { attributes: true, attributeFilter: ['hidden'] });
  const onAuthed = () => { st.authed = true; quietUntil = Date.now() + 2500; st.tab = activeTab(); st.seen.add(st.tab); setTimeout(intro, 1600); };
  document.addEventListener('handschrift:authed', onAuthed);
  if (st.authed) setTimeout(intro, 1600);

  const api = { say, mood, tip, hide, setOff, confetti, z, state: st };
  window.handschriftZack = api;
  return api;
}
