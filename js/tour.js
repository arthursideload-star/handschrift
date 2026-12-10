// Kurzer Rundgang beim ersten Besuch – ohne Abhängigkeiten.
// Schritte stehen unten in STEPS (Selektor, Tab, Titel, Text) und sind leicht änderbar.
// Fehlt das Ziel-Element (z. B. weil die Oberfläche umgebaut wurde), wird der Schritt übersprungen.
//
// Start: maybeStartTour() – zeigt den Rundgang nur, wenn er noch nie fertig/übersprungen wurde
// und gerade kein Login-Fenster ([data-auth-gate]) sichtbar ist. Nach dem Login startet ihn das
// Ereignis 'handschrift:authed'. startTour() spielt ihn immer ab (Link „Rundgang starten“).

const KEY = 'handschrift.tourDone';

/**
 * selector: Element, das hervorgehoben wird (leer = Karte mittig, ohne Hervorhebung)
 * tab:      Tab, der vorher geöffnet wird (data-tab), optional
 * center:   true = Schritt trotzdem zeigen (mittig), wenn das Ziel fehlt
 * zack:     { face, say } – Gesicht und kurzer Spruch von Zack in der Karte (siehe MASKOTTCHEN.md, Stimme)
 */
export const STEPS = [
  {
    title: 'Willkommen bei Handschrift ✍️',
    zack: { face: 'offen', say: 'Ich zeig dir alles. Dauert eine Minute.' },
    text: 'Hier wird getippter Text zu deiner eigenen Handschrift. Der Rundgang dauert eine Minute – du kannst ihn jederzeit überspringen.',
  },
  {
    selector: '#font-mode',
    tab: 'font',
    title: 'Meine Schrift',
    zack: { face: 'konzentriert', say: 'Erst die Buchstaben. Ich guck zu.' },
    text: 'Schreib jeden Buchstaben 3× mit dem Apple Pencil (oder der Maus) nach. Wähle Druckschrift oder Schreibschrift – bei Schreibschrift verbindet die App die Buchstaben automatisch.',
  },
  {
    selector: '#text',
    tab: 'write',
    title: 'Schreiben',
    zack: { face: 'smirk', say: 'Hier kommt der Text rein. Zack.' },
    text: 'Tipp deinen Text hier ein oder füg ihn aus ChatGPT ein. Papier, Stift und Ordentlichkeit stellst du daneben ein.',
  },
  {
    selector: '.tabs',
    tab: 'write',
    title: 'Zeitstrahl, Mindmap, Tabelle',
    zack: { face: 'staunen', say: 'Das kann ich auch. Sieht gut aus, oder?' },
    text: 'Aus Stichpunkten macht die App auch Zeitstrahl, Mindmap oder Tabelle – alles von Hand gezeichnet, in deiner Schrift.',
  },
  {
    selector: '.export',
    tab: 'write',
    title: 'Exportieren',
    zack: { face: 'begeistert', say: 'Ein Klick. Fertig.' },
    text: 'Speichere als Bild oder PDF – oder als GoodNotes-Datei, in der jeder Strich radierbar ist.',
  },
  {
    selector: '#tab-gn .row',
    tab: 'gn',
    title: 'GoodNotes-Vorlage',
    zack: { face: 'cool', say: 'Jeder Strich radierbar. Ernsthaft.' },
    text: '„Radierbar“ für GoodNotes klappt sofort mit einem Klick – eine Standard-Vorlage ist eingebaut. Hier kannst du optional eigene Vorlagen (z. B. anderes Seitenformat) hinzufügen.',
  },
  {
    selector: '#account',
    center: true,
    title: 'Konto & fertig',
    zack: { face: 'zwinkern', say: 'Viel Spaß. Ich bleib unten rechts.' },
    text: 'Mit einem Konto wird deine Schrift auf allen Geräten gesichert. Das war’s – viel Spaß! Den Rundgang findest du unten jederzeit wieder.',
    last: 'Los geht’s',
  },
];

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
    if (!active && !done() && !gateVisible()) startTour();
  }, 700);
}

// Login-Gate (anderer Zweig) meldet sich hiermit, sobald die App freigeschaltet ist.
document.addEventListener('handschrift:authed', () => maybeStartTour());

/** Spielt den Rundgang immer ab (auch wenn er schon gesehen wurde). */
export function startTour() {
  if (active) return;
  const steps = STEPS.filter((s) => !s.selector || s.center || document.querySelector(s.selector));
  if (!steps.length) return;

  const opener = document.activeElement;
  const startTab = document.querySelector('[data-tab].active')?.dataset.tab;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = document.createElement('div');
  root.className = 'tour' + (reduce ? ' tour-calm' : '');
  root.innerHTML = `
    <div class="tour-block"></div>
    <div class="tour-spot" hidden></div>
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

  // Zack (nur Kopf) begleitet die Schritte. Lädt er nicht, bleibt die Zeile leer und wird ausgeblendet.
  const elQuip = q('.tour-quip');
  let zk = null;
  const applyZack = (s) => {
    if (!s) return;
    elQuip.textContent = s.zack?.say || '';
    zk?.setFace(s.zack?.face || 'smirk');
  };
  q('.tour-zack-row').hidden = true;
  import('./zack.js').then(({ mountZack }) => {
    if (!root.isConnected) return;
    zk = mountZack(q('.tour-zack'), { head: true, track: true, bob: !reduce });
    q('.tour-zack-row').hidden = false;
    applyZack(steps[i]);
    place();
  }).catch(() => { /* ohne Zack geht der Rundgang normal weiter */ });
  document.dispatchEvent(new CustomEvent('handschrift:tour', { detail: { open: true } }));

  let i = -1;
  let target = null;
  let token = 0;

  function place() {
    const vw = window.innerWidth, vh = window.innerHeight, m = 12;
    const cw = Math.min(340, vw - 2 * m);
    card.style.width = cw + 'px';
    const ch = card.offsetHeight;
    if (!target) {
      spot.hidden = true;
      card.style.left = Math.max(m, (vw - cw) / 2) + 'px';
      card.style.top = Math.max(m, (vh - ch) / 2) + 'px';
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
    if (idx >= steps.length) return finish();
    i = idx;
    const s = steps[i];
    if (target) target.scrollIntoView({ block: 'center', inline: 'nearest' });
    elCount.textContent = `${i + 1}/${steps.length}`;
    elTitle.textContent = s.title;
    elText.textContent = s.text;
    applyZack(s);
    elDots.innerHTML = steps.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('');
    btnBack.hidden = i === 0;
    btnNext.textContent = i === steps.length - 1 ? s.last || 'Fertig' : 'Weiter';
    card.setAttribute('aria-label', `Rundgang, Schritt ${i + 1} von ${steps.length}`);
    await raf2();
    place();
    btnNext.focus({ preventScroll: true });
  }

  function finish() {
    markDone();
    token++;
    window.removeEventListener('resize', reflow);
    window.removeEventListener('scroll', reflow, true);
    document.removeEventListener('keydown', onKey, true);
    zk?.destroy();
    root.remove();
    active = null;
    document.dispatchEvent(new CustomEvent('handschrift:tour', { detail: { open: false, zackMet: !!zk } }));
    if (startTab && document.querySelector('.tab.active')?.id !== `tab-${startTab}`) {
      document.querySelector(`[data-tab="${startTab}"]`)?.click();
    }
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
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

  btnNext.onclick = () => show(i + 1, 1);
  btnBack.onclick = () => show(i - 1, -1);
  btnSkip.onclick = finish;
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
