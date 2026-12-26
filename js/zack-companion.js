// Zack als Begleiter: läuft durch die App, schaut dem Zeiger nach und reagiert auf das, was passiert.
// Antippen zeigt einen Tipp zum aktuellen Bereich. Alles, was er sagt, steht in js/zack-texts.js, wo er steht in js/zack-places.js.
//
// Plätze:       jeder Bereich hat einen Stammplatz (PLACES in zack-places.js); alle ein bis zwei Minuten läuft er woandershin,
//               manchmal späht er nur über den unteren Rand oder schaut vom Seitenrand herein. Antippen, solange er späht: „Erwischt!“
// Reaktionen:   Text tippen / einfügen · fehlende Buchstaben · Export fertig · Fehler · Bereichswechsel · Schrift-Fortschritt
//               · Leerlauf (gähnt, schläft) · keine Schrift gezeichnet (schläft in „Meine Schrift“ und wacht beim ersten Strich auf)
//               · fünfmal schnell antippen (kitzelt) · langer Text eingefügt: Zack schreibt die Seite Strich für Strich (zack-writes.js)
// Zeigen:       pointAt(Ziel, …) läuft neben das Ziel, dreht den Zeigearm und malt einen Kringel darum (zack-doodle.js)
// Aus:          „Zack ausblenden“ in der Sprechblase oder in der Fußzeile (merkt sich das Gerät, Schlüssel handschrift.zack)
// Rundgang:     js/tour.js meldet sich mit dem Ereignis 'handschrift:tour' ({ open }); solange er läuft, ist der Begleiter weg.
import { mountZack } from './zack.js';
import { RIG } from './zack-rig.js';
import { T, next, tipText } from './zack-texts.js';
import { coversControl, figureSize, PLACES, GENERIC, FOOT, layoutEnv, resolve, resolveSpot, pick, nearSpots, placeBubble, pointAngle } from './zack-places.js';
import { trail, mark, clearMarks } from './zack-doodle.js';
import { prepareWrite, writeMs } from './zack-writes.js';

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
  yawn: { pose: 'gaehnen' },
  groggy: { pose: 'hero', face: 'benommen', trail: false },
  peek: { pose: 'spaehen', trail: false },
  run: { pose: 'dash', trail: true },
  write: { pose: 'dash', trail: false },
  wow: { pose: 'staunen' },
  cheer: { pose: 'jubeln', hop: true },
  cool: { pose: 'cool', hop: true },
  oops: { pose: 'denken', face: 'oops' },
  point: { pose: 'zeigen', hop: true },
  wave: { pose: 'winken', hop: true },
  tickle: { pose: 'staunen', face: 'kichern', hop: true },
};
const WRITE_BOXES = ['text', 'timeline-text', 'mindmap-text', 'table-text']; // Eingabefelder, bei denen Zack den eingefügten Text schreibt
const TAB_MOOD = { worksheet: 'point', timeline: 'point', mindmap: 'point', table: 'point', font: 'point', gn: 'cool' };

const $ = (id) => document.getElementById(id);
const el = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const activeTab = () => document.querySelector('main > .tab.active')?.id.replace(/^tab-/, '') || null;
const goFont = () => document.querySelector('[data-tab="font"]')?.click();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const isVisible = (e) => {
  if (!e?.isConnected) return false;
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(e).visibility !== 'hidden';
};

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

  const z = mountZack(btn, { ...MOODS.idle, mirror: true, track: true });
  btn.prepend(z.el); // Konfetti liegt darüber

  const st = {
    off: store.get(KEY_OFF) === 'off',
    authed: document.body.dataset.auth === 'unlocked',
    asleep: false,
    sleepy: false, // schläft, weil noch kein Zeichen gezeichnet ist (nur in „Meine Schrift“)
    yawning: false,
    typing: false,
    away: new Set(), // Gründe, warum Zack gerade weggetaucht ist: 'tour', 'selbar'
    last: Date.now(),
    tab: activeTab(),
    seen: new Set([activeTab()]),
    bubbleAt: 0,
    bubblePrio: 0,
    bubbleClick: false,
    bubbleAvoid: null,
    clicks: [],
    missingKey: '',
    shown: new Set(), // Hinweise, die in dieser Sitzung schon kamen
    doneChars: null,
    writeLen: 0,
    writeNext: 0, // Zeitpunkt, zu dem ein langer Text eingefügt wurde: die nächste Vorschau schreibt Zack
  };
  // Wo er gerade steht und ob er läuft
  const pl = { cur: null, x: 0, y: 0, S: 128, head: false, clip: 0, moving: false, token: 0, after: [], visit: null, homed: true, raf: 0, writing: null, writeLive: false };
  let tipT = 0, settleT = 0, bubbleT = 0, typingT = 0, missT = 0, roamT = 0, homeT = 0, foundT = 0, reSleepT = 0, relayT = 0;
  let quietUntil = Date.now() + 2500; // kurz nach dem Start wählt die App selbst den ersten Bereich – dazu kein Tipp

  // ---------------------------------------------------------------- Figur
  const atPeek = () => pl.cur?.spot.kind === 'peekB' || pl.cur?.spot.kind === 'peekS';
  const baseMood = () => (st.asleep ? 'sleep' : st.typing ? 'typing' : atPeek() ? 'peek' : 'idle');
  function mood(name, ms = 0, keepVisit = false) {
    const m = MOODS[name];
    if (!m) return;
    if (pl.writeLive && name !== 'write') return; // beim Schreiben bleibt die Pose
    if (pl.visit && !keepVisit && name !== 'run') endVisit(false);
    const same = z.pose === m.pose && (!m.face || z.face === m.face);
    if (!same) z.setPose(m.pose, { face: m.face, trail: !!m.trail });
    if (m.hop) z.hop();
    clearTimeout(settleT);
    if (ms) settleT = setTimeout(() => mood(baseMood()), ms);
  }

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

  // ---------------------------------------------------------------- Plätze: stehen, laufen
  const setPos = (x, y) => {
    pl.x = x;
    pl.y = y;
    root.style.left = x.toFixed(1) + 'px';
    root.style.top = y.toFixed(1) + 'px';
  };
  /** Stellt Zack auf einen berechneten Platz (Größe, Kopf-Ansicht, Blickrichtung). */
  function applyBox(res) {
    pl.cur = res;
    pl.S = res.S;
    pl.head = res.head;
    pl.clip = res.box.clip;
    root.style.setProperty('--zc-size', res.S + 'px');
    root.classList.toggle('zc-head', res.head);
    z.setHead(res.head);
    z.setMirror(res.spot.face === 'left');
    root.dataset.place = res.id;
    root.dataset.kind = res.spot.kind;
    setPos(res.box.x, res.box.y);
  }
  const curBox = () => ({ x: pl.x, y: pl.y, S: pl.S, clip: pl.clip });

  /** Kommt an: Pose zur Lage (steht, späht, schläft), kleiner Hüpfer, wartende Sprechblasen. */
  function arrive(res) {
    applyBox(res);
    pl.moving = false;
    root.classList.remove('zc-fade');
    clearTimeout(settleT);
    if (st.sleepy && !st.asleep && !st.typing) fallAsleep();
    else {
      mood(baseMood(), 0, true);
      if (!reduced() && !atPeek() && !pl.visit) z.hop();
    }
    const q = pl.after.splice(0);
    q.forEach((f) => f());
    placeBubbleNow();
    scheduleRoam();
  }

  const fadeSwap = (to, token) => new Promise((done) => {
    root.classList.add('zc-fade');
    setTimeout(() => {
      if (token !== pl.token) { done(false); return; }
      arrive(to);
      done(true);
    }, reduced() ? 0 : 180);
  });

  /** Läuft zu einem Platz (mit Tintenspur). Gibt true zurück, wenn er angekommen ist. */
  function glide(to, { keep = false, ms: fixedMs, ink = true } = {}) {
    const token = ++pl.token;
    pl.moving = true;
    clearTimeout(roamT);
    clearTimeout(settleT);
    hide();
    if (!keep) { clearMarks(); if (pl.visit) endVisit(false, true); }
    const from = { x: pl.x, y: pl.y };
    const dx = to.box.x - from.x, dy = to.box.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 8 && !to.head && !pl.head) { arrive(to); return Promise.resolve(true); }
    if (reduced() || document.hidden || to.head || pl.head) return fadeSwap(to, token);
    return new Promise((done) => {
      const S = pl.S;
      z.setMirror(dx < 0);
      mood('run');
      const tr = ink ? trail() : { add() {}, fade() {} };
      const ms = fixedMs ?? clamp(380 + dist * 0.8, 520, 1300);
      const lift = Math.min(56, dist * 0.14);
      const t0 = performance.now();
      const step = (t) => {
        if (token !== pl.token) { tr.fade(); done(false); return; }
        const k = clamp((t - t0) / ms, 0, 1);
        const e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
        const x = from.x + dx * e, y = from.y + dy * e - Math.sin(Math.PI * e) * lift;
        setPos(x, y);
        tr.add(x + S / 2, y + FOOT * S);
        if (k < 1) pl.raf = requestAnimationFrame(step);
        else { tr.fade(); arrive(to); done(true); }
      };
      pl.raf = requestAnimationFrame(step);
    });
  }
  const stopMoving = () => { pl.token++; cancelAnimationFrame(pl.raf); pl.moving = false; root.classList.remove('zc-fade'); };

  /** Zum Stammplatz des aktuellen Bereichs. instant: ohne Laufen (beim Start). */
  function goHome({ instant = false } = {}) {
    if (st.off) return Promise.resolve(false);
    const env = layoutEnv(root);
    const res = pick((PLACES[st.tab] || PLACES.write).home, env);
    pl.homed = true;
    st.away.delete('platz');
    if (!res) { // Handy: nirgends frei, also bleibt er weg, bis wieder Platz ist
      stopMoving();
      hide();
      st.away.add('platz');
      updateAway();
      return Promise.resolve(false);
    }
    const back = root.classList.contains('zc-away');
    updateAway();
    if (!pl.cur || back || instant || st.away.size) { stopMoving(); arrive(res); return Promise.resolve(true); }
    if (res.id === pl.cur.id && !pl.moving) {
      applyBox(res);
      placeBubbleNow();
      if (st.sleepy && !st.asleep) fallAsleep();
      return Promise.resolve(true);
    }
    return glide(res);
  }
  function scheduleHome(ms) {
    clearTimeout(homeT);
    homeT = setTimeout(() => { if (!st.typing && !pl.visit) goHome(); }, ms);
  }
  /** Zu einem bestimmten Platz (für Tests und Hinweise). */
  function go(id, { force = true } = {}) {
    const res = resolve(id, layoutEnv(root), { force });
    if (!res) return Promise.resolve(false);
    pl.homed = false;
    return glide(res);
  }

  // Gelegentlich woandershin (alle 50–120 s), nur wenn nichts los ist
  function scheduleRoam() {
    clearTimeout(roamT);
    roamT = setTimeout(() => roam(), 50000 + Math.random() * 70000);
  }
  function roam(forced = false) {
    scheduleRoam();
    if (!forced && (st.off || !st.authed || st.away.size || st.typing || st.asleep || pl.moving || pl.visit || pl.writing || !bubble.hidden || document.hidden || root.matches(':hover'))) return false;
    const env = layoutEnv(root);
    const P = PLACES[st.tab] || PLACES.write;
    const pool = Math.random() < 0.3 ? P.home : [...P.roam, ...GENERIC];
    for (const id of shuffle([...new Set(pool)].filter((p) => p !== pl.cur?.id))) {
      const res = resolve(id, env);
      if (res) { pl.homed = false; glide(res); return true; }
    }
    return false;
  }

  /** Layout hat sich geändert (Fenstergröße, Scrollen, Inhalt): Platz neu ausrechnen, passt er nicht mehr, geht er heim. */
  function relayout(kind) {
    if (st.away.has('platz')) { if (kind !== 'scroll' && !st.off) goHome({ instant: true }); return; }
    if (!pl.cur || pl.moving || pl.writing || st.off || root.hidden) return;
    if (pl.visit) { pl.visit.refresh?.(); return; }
    if (kind === 'scroll' && !pl.cur.spot.anchored) return;
    const env = layoutEnv(root);
    const res = resolve(pl.cur.id, env, { ignoreBlocked: kind === 'scroll' });
    if (!res) { scheduleHome(450); return; }
    applyBox(res);
    placeBubbleNow();
    if (kind !== 'scroll' && pl.homed && bubble.hidden && !st.typing) { // Stammplatz inzwischen verfügbar (Inhalt ist fertig gezeichnet)?
      const want = pick((PLACES[st.tab] || PLACES.write).home, env);
      if (want?.id !== pl.cur.id) scheduleHome(500);
    }
  }
  const laterRelayout = (kind) => {
    cancelAnimationFrame(relayT);
    relayT = requestAnimationFrame(() => relayout(kind));
  };
  addEventListener('resize', () => laterRelayout('resize'));
  let restT = 0;
  addEventListener('scroll', () => {
    laterRelayout('scroll');
    if (!pl.head && !st.away.has('platz')) return;
    clearTimeout(restT); // Handy: nach dem Scrollen neu prüfen, ob er jetzt vor etwas steht
    restT = setTimeout(() => laterRelayout('resize'), 160);
  }, { passive: true, capture: true });
  if (typeof ResizeObserver === 'function') {
    let roT = 0;
    new ResizeObserver(() => { clearTimeout(roT); roT = setTimeout(() => laterRelayout('resize'), 250); }).observe(document.body);
  }

  // ---------------------------------------------------------------- Sprechblase
  function placeBubbleNow() {
    if (bubble.hidden) return;
    const env = layoutEnv(root);
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    const b = placeBubble(curBox(), bw, bh, { vw: env.vw, vh: env.vh, avoid: st.bubbleAvoid, topLimit: Math.max(6, env.top + 4), head: pl.head });
    bubble.dataset.side = b.side;
    bubble.style.left = b.left.toFixed(1) + 'px';
    bubble.style.top = b.top.toFixed(1) + 'px';
    bubble.style.setProperty('--tx', b.tx.toFixed(1) + 'px');
    bubble.style.setProperty('--ty', b.ty.toFixed(1) + 'px');
    bubble.style.transformOrigin = b.side === 'up' ? `${b.tx + 8}px 100%` : b.side === 'down' ? `${b.tx + 8}px 0` : b.side === 'right' ? `0 ${b.ty + 8}px` : `100% ${b.ty + 8}px`;
  }
  function hide() {
    clearTimeout(bubbleT);
    bubble.hidden = true;
    st.bubbleClick = false;
    st.bubbleAvoid = null;
    if (pl.visit?.started) { clearTimeout(pl.visit.endT); pl.visit.endT = setTimeout(() => endVisit(true), 700); }
  }
  /** Zeigt eine Sprechblase. priority: höhere ersetzt eine laufende, niedrigere nicht. click: vom Nutzer ausgelöst. force: ersetzt immer.
   *  avoid: Rechteck (Bildschirm-Koordinaten), das die Blase nicht verdecken soll. */
  function say(text, o = {}) {
    const { title = '', actions = [], ms, click = false, priority = 0, force = false, avoid = null } = o;
    if (st.off || !st.authed || st.away.size || !text) return false;
    if (pl.moving) { pl.after.push(() => say(text, { ...o, force: true })); return true; } // kommt an, wenn er da ist
    const now = Date.now();
    if (!click && !force && !bubble.hidden && now - st.bubbleAt < 5000 && priority <= st.bubblePrio) return false;
    st.bubbleAt = now;
    st.bubblePrio = priority;
    st.bubbleClick = click;
    st.bubbleAvoid = avoid;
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
    placeBubbleNow();
    if (pl.head && !click && coversControl(bubble.getBoundingClientRect(), root)) { hide(); return false; } // Handy: lieber still als vor den Knöpfen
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

  // ---------------------------------------------------------------- Zeigen
  /**
   * Läuft neben das Ziel (wenn es nah genug und Platz ist), dreht den Zeigearm hin, malt einen Kringel darum und sagt etwas.
   * Gibt false zurück, wenn das Ziel nicht zu sehen ist (dann soll der Aufrufer nur sprechen).
   *   move: false = bleibt, wo er ist (für weit entfernte Ziele, z. B. die Reiter oben) · kind: 'circle' | 'underline'
   */
  function pointAt(target, o = {}) {
    const elt = typeof target === 'string' ? document.querySelector(target) : target;
    if (st.off || !st.authed || st.away.size || !isVisible(elt)) return false;
    endVisit(false, true);
    const visit = { elt, endT: 0, markH: null, moved: false, refresh: null, started: false };
    pl.visit = visit;
    const r = elt.getBoundingClientRect();
    const env = layoutEnv(root);
    let to = null;
    if (o.move !== false) {
      for (const sp of nearSpots(r, env)) {
        const res = resolveSpot('near-' + sp.near, sp, env);
        const d = res ? Math.hypot(res.box.x - pl.x, res.box.y - pl.y) : Infinity;
        if (res && d < 1000) { to = res; break; }
      }
    }
    const aim = () => {
      if (pl.visit !== visit) return;
      const rr = elt.getBoundingClientRect();
      const box = curBox();
      const mirror = rr.left + rr.width / 2 < box.x + box.S / 2;
      z.setMirror(mirror);
      if (z.pose !== 'zeigen') z.setPose('zeigen', { trail: false });
      const tx = rr.left + rr.width / 2, ty = rr.top + Math.min(rr.height / 2, 90);
      z.point(pointAngle(box, mirror, tx, ty));
    };
    const start = () => {
      if (pl.visit !== visit) return;
      clearTimeout(settleT);
      visit.started = true;
      aim();
      z.hop();
      visit.refresh = () => { if (!isVisible(elt)) endVisit(true); else { aim(); placeBubbleNow(); } };
      if (o.kind !== 'none') visit.markH = mark(elt, { kind: o.kind || 'auto', ms: (o.ms || 7000) + 400 });
      const rr = elt.getBoundingClientRect();
      const pad = 10;
      say(o.text, { ...o, force: true, priority: o.priority ?? 1, avoid: { left: rr.left - pad, top: rr.top - pad, right: rr.right + pad, bottom: rr.bottom + pad }, ms: o.ms || 7000 });
      visit.endT = setTimeout(() => endVisit(true), (o.ms || 7000) + 200);
    };
    if (to) { visit.moved = true; glide(to, { keep: true }).then((ok) => ok && start()); } else start();
    return true;
  }
  /** Zeigen beenden: Arm runter, Kringel weg; back = danach zurück zum Stammplatz, falls er dafür gelaufen ist. */
  function endVisit(back, silent = false) {
    const v = pl.visit;
    if (!v) return;
    pl.visit = null;
    clearTimeout(v.endT);
    v.markH?.remove();
    if (silent) return;
    z.point(null);
    z.setMirror(pl.cur?.spot.face === 'left');
    if (!pl.moving) mood(baseMood());
    if (back && v.moved) scheduleHome(1800);
  }

  // ---------------------------------------------------------------- Zack schreibt den Text
  const TIP_Y = 0.85; // Höhe der Bleistiftspitze in der Figur (Anteil der Höhe)
  /** Seite fertig zeichnen und aufhören (Bereichswechsel, Ausblenden). */
  function endWriting({ draw = true, home = false } = {}) {
    const w = pl.writing;
    if (!w) return;
    pl.writing = null;
    pl.writeLive = false;
    if (draw) w.finish(); else w.cancel();
    if (home) { pl.moving = false; goHome(); } // läuft von wo er gerade ist zurück (bricht auch einen laufenden Lauf ab)
  }
  async function writeFlow(detail) {
    const { res, canvas } = detail;
    if (st.off || !st.authed || st.away.size || reduced() || pl.moving || pl.writing || document.hidden || st.asleep) return;
    if (figureSize(innerWidth, innerHeight).head) return; // Handy: kein Platz neben der Schrift, js/anim.js schreibt allein
    const r = canvas?.getBoundingClientRect();
    if (!r || r.bottom < 80 || r.top > innerHeight - 80) return; // Seite nicht im Bild
    const w = prepareWrite(canvas, res); // leert die Seite sofort (noch im selben Zug wie das Zeichnen: kein Flackern)
    if (!w) return;
    const S = 100;
    const tipBox = (x, y) => ({ x: x - S * 0.3, y: y - S * TIP_Y, S, clip: 0 });
    const f = w.first;
    if (f.x < 0 || f.y < 60 || f.x > innerWidth || f.y > innerHeight) { w.finish(); return; }
    detail.claimed = true; // js/anim.js schreibt dann nicht zusätzlich
    pl.writing = w;
    hide();
    endVisit(false, true);
    clearMarks();
    const prev = pl.cur;
    // Zack rennt zum Anfang der ersten Zeile
    let userAbort = false;
    const flag = () => { userAbort = true; };
    const evs = ['pointerdown', 'keydown', 'touchstart'];
    for (const ev of evs) addEventListener(ev, flag, { capture: true, once: true, passive: true });
    const ok = await glide({ id: 'write', spot: { kind: 'stand', face: 'right' }, box: tipBox(f.x, f.y), S, head: false }, { ms: 220, ink: false });
    for (const ev of evs) removeEventListener(ev, flag, true);
    if (pl.writing !== w) return; // inzwischen abgebrochen
    let completed = false;
    if (ok && !userAbort) {
      pl.moving = true; // keine Sprechblasen und kein Umherlaufen, solange er schreibt
      pl.writeLive = true;
      z.setMirror(false);
      mood('write');
      let sx = pl.x, sy = pl.y;
      completed = await w.start({
        ms: writeMs(st.writeLen),
        onTip: (cx, cy) => { // folgt der Spitze etwas weich, sonst zappelt er bei jedem Buchstaben
          const b = tipBox(cx, cy);
          sx += (b.x - sx) * 0.32;
          sy += (b.y - sy) * 0.32;
          setPos(sx, sy);
        },
      });
      if (pl.writing !== w) return;
    } else w.finish();
    pl.writing = null;
    pl.writeLive = false;
    pl.moving = false;
    // Fertig: Hüpfer, zurück zum Platz davor
    const env = layoutEnv(root);
    const back = (prev && resolve(prev.id, env)) || pick((PLACES[st.tab] || PLACES.write).home, env) || pl.cur;
    if (completed) { // kurz freuen, dann zurück
      const tk = pl.token;
      mood('cheer', 900);
      await new Promise((r) => setTimeout(r, 850));
      if (tk !== pl.token || pl.writing || pl.visit) return;
    } else mood(baseMood());
    const arrived = await glide(back);
    if (arrived && completed) say(next(T.wrote), { priority: 1, ms: 3600 });
  }
  document.addEventListener('handschrift:preview', (e) => {
    if (pl.writing) { // Die Vorschau wurde neu gezeichnet (neuer Text): nicht darüber schreiben, Zack geht zurück
      endWriting({ draw: false, home: true });
      mood(baseMood());
    }
    if (!st.writeNext || Date.now() - st.writeNext > 2500 || !e.detail?.canvas) return;
    st.writeNext = 0;
    writeFlow(e.detail);
  });

  // ---------------------------------------------------------------- Aus- und Einschalten
  const updateFooter = () => document.querySelectorAll('[data-zack-toggle]').forEach((a) => { a.textContent = st.off ? T.footerOn : T.footerOff; });
  function setOff(off) {
    st.off = off;
    if (off) store.set(KEY_OFF, 'off'); else store.del(KEY_OFF);
    root.hidden = off;
    document.documentElement.classList.toggle('zack-off', off); // Karo und Gummi gehen mit
    hide();
    endWriting();
    endVisit(false, true);
    clearMarks();
    updateFooter();
    if (!off) {
      st.asleep = false;
      goHome({ instant: true });
      mood('wave', 2500);
      say(T.back, { ms: 3000, priority: 1 });
    }
  }
  root.hidden = st.off;
  document.documentElement.classList.toggle('zack-off', st.off);
  updateFooter();
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-zack-toggle]');
    if (a) { e.preventDefault(); setOff(!st.off); }
  });
  const updateAway = () => root.classList.toggle('zc-away', st.away.size > 0);

  // ---------------------------------------------------------------- Antippen: Tipp zum Bereich, „Erwischt!“, Kitzeln
  /** Einen Tipp geben: mit Ziel läuft/zeigt Zack darauf, sonst nur Spruch mit passender Pose. */
  function giveTip(item, o = {}) {
    const text = tipText(item);
    if (item?.at && pointAt(item.at, { ...o, text, kind: item.kind })) return;
    mood(TAB_MOOD[st.tab] || 'point', 2800);
    say(text, o);
  }
  function tip() {
    const tab = st.tab || 'write';
    giveTip(next(T.tips[tab] || T.tips.write), { click: true });
  }
  function found() { // angetippt, während er späht
    mood('wow', 1800);
    say(next(T.found), { click: true, ms: 3200 });
    clearTimeout(foundT);
    foundT = setTimeout(() => { if (atPeek() && !pl.moving) roam(true); }, 3800);
  }
  btn.addEventListener('click', () => {
    if (st.asleep) { poke(true); return; }
    st.last = Date.now();
    const now = Date.now();
    const prevClick = st.clicks.at(-1) ?? 0;
    st.clicks = st.clicks.filter((t) => now - t < 2500).concat(now);
    clearTimeout(tipT);
    if (st.clicks.length >= 5) { // kitzelt
      st.clicks = [];
      mood('tickle', 2200);
      say(next(T.tickle), { click: true, ms: 3500 });
      return;
    }
    if (atPeek()) { found(); return; }
    // Der Tipp startet erst nach einem Moment: Wer schnell hintereinander tippt, will kitzeln – dann läuft Zack nicht weg.
    if (now - prevClick < 700) { mood('wow', 700); return; }
    tipT = setTimeout(tip, 240);
  });

  // ---------------------------------------------------------------- Müde, schlafen und aufwachen
  function fallAsleep() {
    if (st.asleep) return;
    mood('yawn');
    st.yawning = true;
    const settle = () => {
      if (pl.moving) { setTimeout(settle, 300); return; } // unterwegs schläft er nicht ein
      st.yawning = false;
      if (st.off || st.typing || (!st.sleepy && Date.now() - st.last < 55000)) { mood(baseMood()); return; }
      st.asleep = true;
      mood('sleep');
    };
    setTimeout(settle, reduced() ? 0 : 1500);
  }
  function poke(byClick = false) {
    st.last = Date.now();
    if (!st.asleep) return;
    st.asleep = false;
    if (byClick) {
      st.clicks = [];
      mood('wow', 900);
      if (st.sleepy) { // ohne Schrift weckt ihn nur das Zeichnen richtig
        st.sleepy = false;
        clearTimeout(reSleepT);
        reSleepT = setTimeout(() => updateSleepy({ now: true }), 40000);
        say(T.wakeFont, { click: true, ms: 6000 });
      } else say(next(T.wake), { click: true, ms: 5000 });
    } else mood('yawn', 1300);
  }
  // Jede Bewegung im Rest der Seite weckt ihn leise. Er selbst wird nur durch Antippen geweckt (dann mit Spruch, siehe btn-Klick).
  const onZack = (e) => root.contains(e.target);
  const stirs = (e) => !onZack(e) && !st.sleepy; // ohne Schrift schläft er in „Meine Schrift“ weiter, bis jemand zeichnet
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, (e) => { if (stirs(e)) poke(false); else if (!onZack(e)) st.last = Date.now(); }, { passive: true, capture: true });
  addEventListener('pointermove', (e) => { if (onZack(e)) return; st.last = Date.now(); if (st.asleep && !st.sleepy) poke(false); }, { passive: true });
  setInterval(() => {
    if (st.asleep || st.yawning || st.typing || st.off || !st.authed || st.away.size || document.hidden || !bubble.hidden || pl.moving || pl.visit) return;
    if (Date.now() - st.last > 60000) fallAsleep();
  }, 5000);

  /** Noch kein Zeichen gezeichnet und im Bereich „Meine Schrift“: Zack ist müde und schläft ein. */
  function updateSleepy({ now = false } = {}) {
    const want = st.doneChars === 0 && st.tab === 'font' && !st.off && st.authed;
    if (want && !st.sleepy && !st.typing) {
      st.sleepy = true;
      if (now && !pl.moving && !st.asleep) fallAsleep(); // beim Bereichswechsel schläft er erst ein, wenn er an seinem Platz ist
    } else if (!want && st.sleepy) {
      st.sleepy = false;
      if (st.asleep && st.tab !== 'font') { st.asleep = false; mood(baseMood()); }
    }
  }
  /** Der erste Strich: aufwachen – gähnen, blinzeln, dann konzentriert zugucken. */
  function wakeByDrawing() {
    if (!st.sleepy && !st.asleep) return;
    const wasSleepy = st.sleepy;
    st.sleepy = false;
    st.asleep = false;
    clearTimeout(reSleepT);
    mood('yawn', 1400);
    setTimeout(() => { if (!st.typing && !st.asleep && !pl.moving && z.pose === 'hero') mood('groggy', 900); }, 1450);
    if (wasSleepy) say(next(T.wakeDraw), { priority: 1, ms: 4200 });
    reSleepT = setTimeout(() => updateSleepy({ now: true }), 90000); // zeichnet niemand weiter, schläft er irgendwann wieder ein
  }
  $('pad')?.addEventListener('pointerdown', () => {
    st.last = Date.now();
    if (st.sleepy || st.asleep) wakeByDrawing(); else startTyping($('pad'));
  }, true);

  // ---------------------------------------------------------------- Tippen und Einfügen
  const lens = new WeakMap();
  const sayOnce = (key, text, o) => {
    if (st.shown.has(key)) return false;
    const ok = say(text, o);
    if (ok) st.shown.add(key);
    return ok;
  };
  function startTyping(t) {
    st.last = Date.now();
    st.asleep = false;
    if (!st.typing) { // erste Taste (oder erster Strich) einer Salve
      st.typing = true;
      if (pl.visit) endVisit(false);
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
  }
  function analyse(t, e) {
    const len = t.value.length;
    const prev = lens.get(t) ?? 0;
    lens.set(t, len);
    const jump = len - prev;
    const pasted = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || jump > 120;
    if (pasted && len >= 40 && WRITE_BOXES.includes(t.id)) { st.writeNext = Date.now(); st.writeLen = len; } // die nächste Vorschau schreibt Zack
    if (t.id === 'ws-text') {
      if (pasted && len > 20 && !$('ws-drop')?.hidden && !pointAt('#ws-drop', { text: T.solutionIn, priority: 1 })) { mood('point', 2600); say(T.solutionIn, { priority: 1 }); }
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
    startTyping(t);
    analyse(t, e);
  }, true);

  // ---------------------------------------------------------------- Fehlende Buchstaben (Zustand aus main.js: data-state, data-chars)
  const missingEl = $('missing');
  function checkMissing() {
    clearTimeout(missT);
    if (st.typing) { missT = setTimeout(checkMissing, 1200); return; }
    const state = missingEl && !missingEl.hidden && activeTab() === 'write' ? missingEl.dataset.state : '';
    const key = state === 'chars' ? missingEl.dataset.chars && 'chars:' + missingEl.dataset.chars : state === 'nofont' || state === 'nocursive' ? state : '';
    if (key === st.missingKey) return;
    st.missingKey = key;
    if (!key) return;
    const go = [{ label: T.goFont, run: () => missingEl.querySelector('[data-char]')?.click() || missingEl.querySelector('[data-go]')?.click() || goFont() }];
    const text = state === 'nofont' ? T.noFont : state === 'nocursive' ? T.noCursive
      : (() => { const list = [...missingEl.dataset.chars]; return T.missing(list, list.length); })();
    // Er zeigt hoch auf den Reiter „Meine Schrift“ und kringelt ihn ein
    if (!pointAt('[data-tab="font"]', { text, actions: go, priority: 1, move: false })) {
      mood(state === 'nofont' ? 'point' : 'oops', 3200);
      say(text, { actions: go, priority: 1 });
    }
  }
  if (missingEl) new MutationObserver(() => { clearTimeout(missT); missT = setTimeout(checkMissing, 1200); })
    .observe(missingEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-state', 'data-chars'] });

  // ---------------------------------------------------------------- Export fertig, Fehler
  document.addEventListener('handschrift:exported', (e) => {
    if (st.off || e.detail?.card) return; // auf der Ergebniskarte (js/nachher.js) jubelt Zack selbst: eine Rückmeldung reicht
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
    endWriting(); // das Ziel steuert gleich goHome an
    endVisit(false);
    clearMarks();
    updateSleepy();
    const first = !st.seen.has(name);
    st.seen.add(name);
    const quiet = Date.now() < quietUntil;
    clearTimeout(homeT);
    setTimeout(() => { // kurz warten, bis der neue Bereich gezeichnet ist
      if (st.tab !== name) return;
      goHome().then((ok) => {
        if (!ok || !first || quiet || st.sleepy) return;
        const list = T.tips[name];
        if (list) giveTip(next(list), { priority: 0 });
      });
    }, st.away.size ? 0 : 160);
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
    updateSleepy({ now: true });
    if (prev == null || done !== prev + 1 || activeTab() !== 'font') return;
    if (done === total) { sayOnce('p-full', T.progress.full, { title: 'ZACK!', priority: 2, ms: 6000 }); mood('cheer', 3200); confetti(); }
    else if (done === Math.ceil(total / 2)) { mood('cool', 2600); sayOnce('p-half', T.progress.half, { priority: 1 }); }
    else if (done === 1) { st.sleepy = false; st.asleep = false; mood('cheer', 2200); sayOnce('p-first', T.progress.first, { priority: 1 }); }
  }).observe(prog, { childList: true, subtree: true, characterData: true });

  // ---------------------------------------------------------------- Rundgang, Auswahlleiste, Anmeldung
  function intro() {
    if (st.off || !st.authed || st.away.size || store.get(KEY_INTRO)) return;
    store.set(KEY_INTRO, '1');
    mood('wave', 3000);
    say(T.intro, { priority: 2, ms: 9000 });
  }
  document.addEventListener('handschrift:tour', (e) => {
    if (e.detail?.open) { st.away.add('tour'); hide(); endVisit(false, true); clearMarks(); } else {
      st.away.delete('tour');
      st.tab = activeTab();
      goHome({ instant: true });
      if (!e.detail?.zackMet) setTimeout(intro, 700);
    }
    updateAway();
  });
  const selBar = $('ws-sel-bar');
  if (selBar) new MutationObserver(() => { selBar.hidden ? st.away.delete('selbar') : st.away.add('selbar'); updateAway(); })
    .observe(selBar, { attributes: true, attributeFilter: ['hidden'] });
  const onAuthed = () => {
    st.authed = true;
    quietUntil = Date.now() + 2500;
    st.tab = activeTab();
    st.seen.add(st.tab);
    goHome({ instant: true });
    setTimeout(intro, 1600);
  };
  document.addEventListener('handschrift:authed', onAuthed);

  // Erste Aufstellung: sofort, und noch zweimal, falls die Vorschau erst danach gezeichnet wird
  goHome({ instant: true });
  if (st.authed) setTimeout(intro, 1600);
  setTimeout(() => { if (!pl.moving && !pl.visit && pl.homed) relayout('resize'); }, 700);

  const api = {
    say, mood, tip, hide, setOff, confetti, z, state: st, pointAt, go, roam, goHome, relayout,
    get place() { return pl.cur?.id; },
    get box() { return curBox(); },
    get moving() { return pl.moving; },
    get visit() { return pl.visit; },
  };
  window.handschriftZack = api;
  scheduleRoam();
  return api;
}
