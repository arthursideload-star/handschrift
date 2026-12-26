// Zack vor der Anmeldung: auf der Startseite steht er auf dem Beispielblatt und wirft Sprüche, auf der Anmeldekarte
// sieht er zu und reagiert auf das Formular (Passwort → schaut weg, Fehler → denkt nach, Mail verschickt → zeigt aufs Postfach).
// Wird von js/startseite.js im Leerlauf nachgeladen; bis dahin steht er als Bild da (index.html). Fehlt das Modul oder wirft es, bleibt die Anmeldung unverändert.
// Plätze im Markup: [data-zack-hero] (Startseite), [data-zack-gate] (Karte). Texte: T.gate in js/zack-texts.js.
import { mountZack } from './zack.js';
import { T, next } from './zack-texts.js';
import { hasLanding } from './startseite.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Baut aus einem leeren Platz eine kleine Figur mit Sprechblase (gleiches Aussehen wie der Begleiter in der App). */
function makeSlot(slot, { decor = false } = {}) {
  // Auf der Startseite dieselbe Haltung wie das Bild, das vorher dort stand: So merkt man vom Wechsel nichts
  const calm = decor ? { face: 'hero', trail: true } : { face: 'smirk', trail: false };
  slot.innerHTML = `
    <div class="zc-bubble" hidden>
      <button type="button" class="zc-x" aria-label="${T.gate.close}">×</button>
      <p class="zc-text"></p>
    </div>
    <button type="button" class="zc-btn" aria-label="${T.gate.label}"></button>`;
  const bubble = slot.querySelector('.zc-bubble');
  const text = slot.querySelector('.zc-text');
  const btn = slot.querySelector('.zc-btn');
  if (decor) btn.tabIndex = -1; // Platz liegt in einem aria-hidden-Bereich: nur für Maus und Finger
  const z = mountZack(btn, { pose: 'hero', ...calm, mirror: !decor, track: true, bob: !reduced() });
  let hideT = 0;
  let settleT = 0;
  let holdUntil = 0;
  const api = {
    z,
    /** Zack nimmt eine Haltung ein und fällt nach `ms` wieder in die Ruhe zurück (ms = 0: bleibt). */
    mood(pose, face = null, ms = 0) {
      clearTimeout(settleT);
      z.setPose(pose, { face, trail: pose === 'dash' });
      holdUntil = ms ? Date.now() + ms : 0;
      if (ms) settleT = setTimeout(() => z.setPose('hero', calm), ms);
    },
    held: () => Date.now() < holdUntil,
    /** Ruhehaltung, außer eine Reaktion (Fehler, Postfach) läuft noch. */
    rest() {
      if (Date.now() < holdUntil) return;
      z.setPose('hero', calm);
    },
    say(msg, ms = 5200) {
      clearTimeout(hideT);
      text.textContent = msg;
      bubble.hidden = false;
      bubble.style.animation = 'none';
      void bubble.offsetWidth; // Pop-Animation neu starten
      bubble.style.animation = '';
      if (ms) hideT = setTimeout(api.hush, ms);
    },
    hush() {
      clearTimeout(hideT);
      bubble.hidden = true;
    },
    onClick(fn) {
      btn.addEventListener('click', fn);
    },
  };
  slot.querySelector('.zc-x').addEventListener('click', api.hush);
  return api;
}

/** Karo schaut hinter den Beispiel-Kacheln hervor, Gummi hinter dem dritten Schritt („radierbar in GoodNotes“). Nur auf der Startseite. */
function mountLandingFriends(root) {
  const put = (before, who) => {
    if (!before || before.previousElementSibling?.classList.contains('lp-friend-row')) return;
    const row = document.createElement('div');
    row.className = 'lp-friend-row';
    row.innerHTML = `<div data-friend="${who}" data-lines="landing"></div>`;
    before.before(row);
  };
  put(root.querySelector('.lp-gallery'), 'karo');
  put(root.querySelector('.lp-steps'), 'gummi');
  import('./zack-friends.js').then((m) => m.mountFriends(root)).catch((err) => console.warn('Karo und Gummi konnten nicht starten', err));
}

export function mountGateZack(root) {
  const heroSlot = root.querySelector('[data-zack-hero]');
  const cardSlot = root.querySelector('[data-zack-gate]');

  // ---- Startseite: steht auf dem Blatt, plaudert beim Antippen
  if (heroSlot && hasLanding()) {
    mountLandingFriends(root);
    const hero = makeSlot(heroSlot, { decor: true });
    hero.onClick(() => {
      hero.mood('winken', null, 2400);
      hero.z.hop();
      hero.say(next(T.gate.hero), 6000);
    });
    // Auf großen Bildschirmen begrüßt er gleich, wenn er ins Bild kommt; auf dem Handy bleibt er still, bis man ihn antippt.
    if (matchMedia('(min-width: 861px)').matches && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setTimeout(() => hero.say(T.gate.hero[0], 7000), 700);
      }, { threshold: 0.6 });
      io.observe(heroSlot);
    }
  }

  // ---- Anmeldekarte: reagiert auf das Formular
  if (cardSlot) {
    const card = makeSlot(cardSlot);
    card.onClick(() => {
      card.mood('winken', null, 2200);
      card.z.hop();
      card.say(next(T.gate.hero), 5200);
    });

    let blindSaid = false;
    root.addEventListener('focusin', (e) => {
      if (!e.target.matches?.('input[data-pw], input[type="password"]')) return;
      if (card.held()) return; // nach einem Fehler bleibt er erst mal beim Nachdenken, auch wenn das Feld wieder den Fokus bekommt
      card.mood('hero', 'wegschauen');
      if (!blindSaid) { blindSaid = true; card.say(T.gate.blind, 3200); }
    });
    root.addEventListener('focusout', (e) => {
      if (!e.target.matches?.('input[data-pw], input[type="password"]')) return;
      // Der Fokus springt oft nur auf den „Anzeigen“-Knopf neben dem Feld – dann schaut er weiter weg.
      setTimeout(() => {
        if (document.activeElement?.closest?.('.gate-main') && document.activeElement.matches('input[data-pw], input[type="password"], [data-act="toggle-pw"]')) return;
        card.rest();
      }, 60);
    });

    let lastMsg = '';
    let wasBusy = false;
    let lastView = root.dataset.view || '';
    const sync = () => {
      const msg = root.querySelector('[data-msg]');
      const text = msg?.textContent.trim() || '';
      if (text && msg.dataset.kind === 'error' && text !== lastMsg) {
        card.mood('denken', 'oops', 3600);
        card.say(next(T.gate.error), 3600);
      }
      lastMsg = text;

      const busy = !!root.querySelector('form[aria-busy="true"]');
      if (busy && !wasBusy) { card.mood('dash', null); card.hush(); }
      else if (!busy && wasBusy) card.rest(); // Die Antwort (Fehler, „Check deine Mails“) kommt oft vor dem Ende der Sperre
      wasBusy = busy;

      const view = root.dataset.view || '';
      if (view !== lastView) {
        lastView = view;
        if (view === 'check') { card.mood('zeigen', null, 6000); card.say(T.gate.mail, 6000); }
      }
    };
    new MutationObserver(sync).observe(root, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-busy', 'data-view', 'data-kind'],
    });
  }
}
