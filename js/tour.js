// Kurzer Rundgang beim ersten Besuch – ohne Abhängigkeiten.
// Schritte stehen unten in STEPS (Selektor, Tab, Titel, Text) und sind leicht änderbar.
// Fehlt das Ziel-Element (z. B. weil die Oberfläche umgebaut wurde), wird der Schritt übersprungen.
//
// Start: maybeStartTour() – zeigt den Rundgang nur, wenn er noch nie fertig/übersprungen wurde
// und gerade kein Login-Fenster ([data-auth-gate]) sichtbar ist. Nach dem Login startet ihn das
// Ereignis 'handschrift:authed'. startTour() spielt ihn immer ab (Link „Rundgang starten“).

// Beim ersten Besuch kommen nur zwei Karten (first: true), dann geht es ans Zeichnen. Der Rest erscheint, wenn man den
// Bereich zum ersten Mal öffnet (REST merkt sich, welche noch offen sind). Wer überspringt, hat Ruhe.

const KEY = 'handschrift.tourDone';
const REST = 'handschrift.tourRest';

/**
 * selector: Element, das hervorgehoben wird (leer = Karte mittig, ohne Hervorhebung)
 * tab:      Tab, der vorher geöffnet wird (data-tab), optional
 * center:   true = Schritt trotzdem zeigen (mittig), wenn das Ziel fehlt
 * zack:     { face, say, pose } – Gesicht und kurzer Spruch von Zack, dazu optional seine Pose (ohne Ziel: winken).
 *            Mit Ziel steht Zack neben der Karte und zeigt mit dem Arm auf das hervorgehobene Element (siehe MASKOTTCHEN.md, Stimme)
 */
export const STEPS = [
  {
    title: 'Willkommen bei Handschrift ✍️',
    zack: { face: 'offen', say: 'Ich zeig dir, wie es losgeht.', pose: 'winken' },
    first: true,
    text: 'Hier wird getippter Text zu deiner eigenen Handschrift. Erst zeichnest du ein paar Buchstaben, dann schreibt die App damit. Überspringen geht jederzeit.',
  },
  {
    selector: '#font-mode',
    tab: 'font',
    first: true,
    title: 'Meine Schrift',
    zack: { face: 'konzentriert', say: 'Erst die Buchstaben. Ich guck zu.' },
    text: 'Fang mit dem Schnelltest an: 14 Buchstaben, jeder dreimal. Danach siehst du deine Schrift schon auf Papier. Den Rest zeichnest du, wann du willst. Die App merkt sich, wo du warst.',
  },
  {
    selector: '#text',
    tab: 'write',
    title: 'Schreiben',
    zack: { face: 'smirk', say: 'Hier kommt der Text rein. Zack.' },
    text: 'Tipp deinen Text hier ein, füg ihn aus ChatGPT ein oder lade ein Foto, eine Word-Datei oder ein PDF.',
  },
  {
    selector: '#forms',
    tab: 'write',
    title: 'Notizen, Tabelle, Mindmap, Zeitstrahl',
    zack: { face: 'staunen', say: 'Das kann ich auch. Sieht gut aus, oder?' },
    text: 'Hier wechselst du die Form. Fügst du etwas ein, das nach Tabelle oder Liste aussieht, schlägt die App die passende Form selbst vor.',
  },
  {
    selector: '#ws-load',
    tab: 'worksheet',
    title: 'Arbeitsblatt',
    zack: { face: 'begeistert', say: 'Blatt rein. Antworten drauf. Zack.' },
    text: 'Lade ein Arbeitsblatt (PDF oder Foto) und füg die Lösung ein. Die App schreibt jede Antwort in das richtige Feld – auf Linien, in Lücken und in Kästen.',
  },
  {
    selector: '.export',
    tab: 'write',
    title: 'Exportieren',
    zack: { face: 'begeistert', say: 'Ein Klick. Fertig.' },
    text: '„In GoodNotes öffnen“ macht eine Datei, in der jeder Strich radierbar ist. Als PDF oder Bild geht es auch.',
  },
  {
    selector: '#account',
    center: true,
    title: 'Konto & fertig',
    zack: { face: 'zwinkern', say: 'Viel Spaß. Ich bin immer irgendwo in der Nähe.' },
    text: 'Mit einem Konto wird deine Schrift auf allen Geräten gesichert. Das war’s – viel Spaß! Den Rundgang findest du unten jederzeit wieder.',
    last: 'Los geht’s',
  },
];

/** Das Zeichenfeld ganz ins Bild holen: Damit geht es nach dem Rundgang los. */
function padInView() {
  requestAnimationFrame(() => {
    const pad = document.querySelector('#pad');
    if (!pad || !visible(pad)) return;
    const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
    const nav = document.querySelector('.tabs')?.getBoundingClientRect();
    const bottom = nav && nav.top > innerHeight / 2 ? nav.top : innerHeight;
    const r = pad.getBoundingClientRect();
    if (r.top < top + 8 || r.bottom > bottom - 8) scrollBy({ top: Math.min(r.top - top - 12, Math.max(r.bottom - bottom + 80, r.top - top - 90)), behavior: 'instant' });
  });
}

let active = null; // laufender Rundgang (verhindert Doppelstart)

const done = () => {
  try { return !!localStorage.getItem(KEY); } catch (_) { return false; }
};
const markDone = () => {
  try { localStorage.setItem(KEY, '1'); } catch (_) { /* privater Modus */ }
};
const visible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};
const gateVisible = () => [...document.querySelectorAll('[data-auth-gate]')].some((g) => !g.hidden && visible(g));
const raf2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/** Startet den Rundgang beim ersten Besuch (sofern App benutzbar, kein Login-Fenster offen). */
export function maybeStartTour() {
  if (active || done() || gateVisible()) return;
  setTimeout(() => {
    if (!active && !done() && !gateVisible()) startTour({ part: 'first' });
  }, 700);
}

// Login-Gate (anderer Zweig) meldet sich hiermit, sobald die App freigeschaltet ist.
document.addEventListener('handschrift:authed', () => maybeStartTour());

const rest = () => {
  try { return (localStorage.getItem(REST) || '').split(',').filter(Boolean); } catch (_) { return []; }
};
const setRest = (list) => {
  try { list.length ? localStorage.setItem(REST, list.join(',')) : localStorage.removeItem(REST); } catch (_) { /* privater Modus */ }
};

/** Bereich zum ersten Mal offen: seine Karten zeigen (nicht, solange ein Dialog oder Rundgang offen ist). */
function onArea() {
  const name = document.querySelector('main > .tab.active')?.id.replace('tab-', '');
  if (!name || !rest().includes(name)) return;
  setTimeout(() => {
    if (active || gateVisible() || document.querySelector('dialog[open]') || !rest().includes(name)) return;
    if (document.querySelector('main > .tab.active')?.id === `tab-${name}`) startTour({ part: name });
  }, 500);
}
const areas = new MutationObserver(onArea);
document.querySelectorAll('main > .tab').forEach((x) => areas.observe(x, { attributes: true, attributeFilter: ['class'] }));

/** Spielt den Rundgang ab (auch wenn er schon gesehen wurde). part: 'first' = erster Besuch, 'write'/'worksheet' = nur dieser Bereich. */
export function startTour({ part = '' } = {}) {
  if (active) return;
  const mine = (s) => (!part ? true : part === 'first' ? s.first : s.tab === part);
  const steps = STEPS.filter((s) => mine(s) && (!s.selector || s.center || document.querySelector(s.selector)));
  if (!steps.length) return;

  const opener = document.activeElement;
  const startTab = document.querySelector('[data-tab].active')?.dataset.tab;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = document.createElement('div');
  root.className = 'tour' + (reduce ? ' tour-calm' : '');
  root.innerHTML = `
    <div class="tour-block"></div>
    <div class="tour-spot" hidden></div>
    <div class="tour-fig" aria-hidden="true" hidden></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" tabindex="-1">
      <div class="tour-zack-row" aria-hidden="true"><div class="tour-zack zk-slot"></div><p class="tour-quip"></p></div>
      <div class="tour-count" aria-hidden="true"></div>
      <h2 id="tour-title" class="tour-title"></h2>
      <p class="tour-text" aria-live="polite"></p>
      <div class="tour-dots" aria-hidden="true"></div>
      <div class="tour-actions">
        <button type="button" class="btn ghost small tour-skip">Überspringen</button>
        <span class="grow"></span>
        <button type="button" class="btn small tour-back">Zurück</button>
        <button type="button" class="btn primary small tour-next">Weiter</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const card = q('.tour-card'), spot = q('.tour-spot');
  const [elCount, elTitle, elText, elDots] = ['.tour-count', '.tour-title', '.tour-text', '.tour-dots'].map(q);
  const btnBack = q('.tour-back'), btnNext = q('.tour-next'), btnSkip = q('.tour-skip');

  // Zack begleitet die Schritte: als ganze Figur neben der Karte (zeigt auf das Ziel), wo dafür kein Platz ist nur als Kopf in der Karte.
  // Lädt er nicht, bleibt die Zeile leer und wird ausgeblendet.
  const elQuip = q('.tour-quip');
  const fig = q('.tour-fig');
  let zk = null; // Kopf in der Karte
  let zf = null; // ganze Figur
  let places = null;
  let figTok = 0;
  let figAt = null;
  const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
  const applyZack = (s) => {
    if (!s) return;
    elQuip.textContent = s.zack?.say || '';
    zk?.setFace(s.zack?.face || 'smirk');
  };
  /** Stellt die ganze Figur neben die Karte und dreht den Arm zum Ziel. Gibt false zurück, wenn kein Platz ist (dann Kopf in der Karte). */
  function placeFig(newStep) {
    if (!zf || !places) return false;
    const vw = window.innerWidth, vh = window.innerHeight, m = 8;
    const S = Math.round(clampN(Math.min(vw, vh) * 0.17, 92, 124));
    const cr = card.getBoundingClientRect();
    // Das Ziel selbst messen, nicht den Rahmen: der gleitet noch zum neuen Platz
    const tr = target ? target.getBoundingClientRect() : null;
    const sr = tr && { left: tr.left - 6, right: tr.right + 6, top: tr.top - 6, bottom: tr.bottom + 6, width: tr.width + 12, height: tr.height + 12 };
    const y0 = !sr ? cr.top + (cr.height - S) / 2 : sr.bottom <= cr.top + 4 ? cr.top - 4 : sr.top >= cr.bottom - 4 ? cr.bottom - S + 4 : cr.top;
    const y = clampN(y0, m, vh - S - m);
    const tcx = sr ? sr.left + sr.width / 2 : cr.left + cr.width / 2;
    let best = null;
    for (const side of ['left', 'right']) {
      const x = side === 'left' ? cr.left - S - 2 : cr.right + 2;
      if (x < m || x + S > vw - m) continue;
      let hit = 0;
      if (sr) {
        const ox = Math.max(0, Math.min(x + S * 0.9, sr.right) - Math.max(x + S * 0.1, sr.left));
        const oy = Math.max(0, Math.min(y + S, sr.bottom) - Math.max(y, sr.top));
        hit = ox * oy;
      }
      const score = hit * 4 + Math.abs(x + S / 2 - tcx) * 0.05;
      if (hit < S * S * 0.12 && (!best || score < best.score)) best = { side, x, score };
    }
    if (!best) {
      fig.hidden = true;
      card.classList.remove('tour-full');
      return false;
    }
    const box = { x: best.x, y, S };
    const to = [best.x, y];
    const moved = figAt && (Math.abs(figAt[0] - to[0]) > 4 || Math.abs(figAt[1] - to[1]) > 4);
    const wasHidden = fig.hidden;
    fig.hidden = false;
    card.classList.add('tour-full');
    card.dataset.zside = best.side;
    fig.style.width = fig.style.height = S + 'px';
    fig.style.left = to[0] + 'px';
    fig.style.top = to[1] + 'px';
    figAt = to;
    zf.setHead(false);
    const s = steps[i];
    const face = s?.zack?.face || 'smirk';
    const aim = () => {
      if (!target || !sr) {
        zf.setMirror(best.side === 'right');
        zf.point(null);
        zf.setPose(s?.zack?.pose || 'winken', { face, trail: false });
        return;
      }
      const sr2 = target.getBoundingClientRect();
      const mirror = sr2.left + sr2.width / 2 < box.x + S / 2;
      zf.setMirror(mirror);
      if (zf.pose !== 'zeigen') zf.setPose('zeigen', { face, trail: false });
      else zf.setFace(face);
      const tx = sr2.left + sr2.width / 2, ty = sr2.top + Math.min(sr2.height / 2, 80);
      zf.point(places.pointAngle(box, mirror, tx, ty));
      zf.lookAt(tx, ty);
    };
    const tok = ++figTok;
    if (newStep && moved && !reduce && !wasHidden) { // läuft zum neuen Platz
      zf.setMirror(to[0] < (fig._x ?? to[0]));
      zf.setPose('dash', { trail: true });
      setTimeout(() => { if (tok === figTok) { aim(); zf.hop(); } }, 400);
    } else {
      aim();
      if (newStep && !reduce) zf.hop();
    }
    fig._x = to[0];
    return true;
  }
  q('.tour-zack-row').hidden = true;
  Promise.all([import('./zack.js'), import('./zack-places.js')]).then(([{ mountZack }, pl]) => {
    if (!root.isConnected) return;
    places = pl;
    zk = mountZack(q('.tour-zack'), { head: true, track: true, bob: !reduce });
    zf = mountZack(fig, { pose: 'zeigen', trail: false, track: false, bob: !reduce });
    q('.tour-zack-row').hidden = false;
    applyZack(steps[Math.max(i, 0)]);
    place();
  }).catch(() => { /* ohne Zack geht der Rundgang normal weiter */ });
  document.dispatchEvent(new CustomEvent('handschrift:tour', { detail: { open: true } }));

  let i = -1;
  let target = null;
  let token = 0;

  function place(newStep = false) {
    const vw = window.innerWidth, vh = window.innerHeight, m = 12;
    const cw = Math.min(340, vw - 2 * m);
    card.style.width = cw + 'px';
    const ch = card.offsetHeight;
    if (!target) {
      spot.hidden = true;
      card.style.left = Math.max(m, (vw - cw) / 2) + 'px';
      card.style.top = Math.max(m, (vh - ch) / 2) + 'px';
      placeFig(newStep);
      return;
    }
    const r = target.getBoundingClientRect();
    const pad = 6;
    spot.hidden = false;
    spot.style.left = r.left - pad + 'px';
    spot.style.top = r.top - pad + 'px';
    spot.style.width = r.width + 2 * pad + 'px';
    spot.style.height = r.height + 2 * pad + 'px';
    const below = vh - (r.bottom + pad) - m;
    const above = r.top - pad - m;
    let top;
    if (below >= ch + 8) top = r.bottom + pad + 10;
    else if (above >= ch + 8) top = r.top - pad - 10 - ch;
    else top = below >= above ? vh - ch - m : m; // Ziel zu groß: Karte an den Rand
    let left = r.left + r.width / 2 - cw / 2;
    left = Math.min(Math.max(m, left), vw - cw - m);
    top = Math.min(Math.max(m, top), vh - ch - m);
    card.style.left = left + 'px';
    card.style.top = top + 'px';
    placeFig(newStep);
  }
  let queued = false;
  const reflow = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; place(); });
  };

  async function show(idx, dir) {
    const my = ++token;
    // Nächsten sichtbaren Schritt in Richtung dir suchen
    for (; idx >= 0 && idx < steps.length; idx += dir) {
      const s = steps[idx];
      if (s.tab) document.querySelector(`[data-tab="${s.tab}"]`)?.click();
      await raf2();
      if (my !== token) return;
      let el = s.selector ? document.querySelector(s.selector) : null;
      if (el && !visible(el)) el = null;
      if (s.selector && !el && !s.center) continue; // Ziel fehlt → überspringen
      target = el;
      break;
    }
    if (idx < 0) return show(0, 1);
    if (idx >= steps.length) return finish(false);
    i = idx;
    const s = steps[i];
    if (target) target.scrollIntoView({ block: 'center', inline: 'nearest' });
    elCount.textContent = steps.length > 1 ? `${i + 1}/${steps.length}` : '';
    elTitle.textContent = s.title;
    elText.textContent = s.text;
    applyZack(s);
    elDots.innerHTML = steps.length < 2 ? '' : steps.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('');
    btnBack.hidden = i === 0;
    btnNext.textContent = i === steps.length - 1 ? s.last || (part === 'first' ? 'Los geht’s' : 'Fertig') : 'Weiter';
    card.setAttribute('aria-label', `Rundgang, Schritt ${i + 1} von ${steps.length}`);
    await raf2();
    place(true);
    btnNext.focus({ preventScroll: true });
  }

  function finish(skipped = false) {
    markDone();
    if (part === 'first') setRest(skipped ? [] : ['write', 'worksheet']);
    else setRest(part && !skipped ? rest().filter((x) => x !== part) : []);
    token++;
    window.removeEventListener('resize', reflow);
    window.removeEventListener('scroll', reflow, true);
    document.removeEventListener('keydown', onKey, true);
    sizeWatch?.disconnect();
    zk?.destroy();
    zf?.destroy();
    root.remove();
    active = null;
    document.dispatchEvent(new CustomEvent('handschrift:tour', { detail: { open: false, zackMet: !!zk } }));
    // Nach dem ersten Mal geht es immer zum Zeichnen, sonst dorthin zurück, wo man war
    const back = part === 'first' && document.querySelector('#pad') ? 'font' : startTab;
    if (back && document.querySelector('main > .tab.active')?.id !== `tab-${back}`) {
      document.querySelector(`[data-tab="${back}"]`)?.click();
    }
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    if (back === 'font') padInView();
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1, 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (i > 0) show(i - 1, -1); }
    else if (e.key === 'Tab') {
      // Fokus bleibt in der Karte
      const f = [...card.querySelectorAll('button')].filter((b) => !b.hidden);
      const first = f[0], last = f[f.length - 1];
      if (!card.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  // Ändert sich die Höhe der Karte (anderer Text, Umbruch der Knöpfe), neu platzieren: sonst ragt sie bei niedrigen Fenstern unten heraus
  const sizeWatch = window.ResizeObserver ? new ResizeObserver(() => reflow()) : null;
  sizeWatch?.observe(card);

  btnNext.onclick = () => show(i + 1, 1);
  btnBack.onclick = () => show(i - 1, -1);
  btnSkip.onclick = () => finish(true);
  window.addEventListener('resize', reflow);
  window.addEventListener('scroll', reflow, true);
  document.addEventListener('keydown', onKey, true);

  active = { finish };
  show(0, 1);
}

// „Rundgang starten“-Link (Fußzeile)
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tour-start]')) {
    e.preventDefault();
    startTour();
  }
});
