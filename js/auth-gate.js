// Login gate: the app is only usable when signed in.
//
// main.js calls startAuthGate(init). Until someone is signed in, a full-screen
// welcome screen (Weiter mit Google / Anmelden / Konto erstellen) is shown, header + main are hidden
// and `inert`, and the app is NOT initialised (no tabs, no editor).
//
// Hook for other modules (e.g. the first-visit tutorial):
//   document.addEventListener('handschrift:authed', (e) => …)
// fires every time the app is unlocked, after init has run.
//   e.detail = { user: { id, email } | null, offline: boolean, initial: boolean }
//   initial = true only for the first unlock of this page load.
// If your module may load late, check document.body.dataset.auth === 'unlocked' first.
//
// Offline: someone who was signed in before gets in with their local data (banner
// at the top). Never signed in + offline: the gate explains that internet is needed once.

import * as cloud from './cloud.js';
import * as store from './store.js';
import { toast } from './util.js';
import { countGlyphs } from './schriftformat.js';
import { META, claim, loadedFor, setLoaded } from './geraet.js';
import { decideLink, parseLink, rememberedMail } from './anmelde-link.js';

const LAST_USER_KEY = 'handschrift.lastUser'; // { id, email } of the last signed-in user (offline entry)
const GOOGLE_KEY = 'handschrift.google'; // sessionStorage: „gerade zu Google geschickt“ (Zeitpunkt), überlebt den Seitenwechsel
const GOOGLE_TTL = 10 * 60 * 1000; // ms, so lange gilt der Merker (Kontoauswahl, Passwort, Zwei-Faktor bei Google …)
const CODE_LENGTH = 6; // must match "Email OTP Length" in the Supabase dashboard
const PW_MIN = 8;
const RESEND_COOLDOWN = 60; // s
const START_TIMEOUT = 6000; // ms until a returning user gets in offline when Supabase does not load
const SYNC_WAIT = 12000; // ms to wait for the first sync after a fresh login

const st = {
  view: 'loading',
  tab: 'signup',
  email: '',
  password: '', // only in memory, for "Schon bestätigt? Weiter"
  unlocked: false,
  offline: false, // unlocked without a confirmed session (offline)
  initDone: false,
  interactive: false, // the user just signed in through the gate → wait for sync
  recovery: false, // reset-password link: show "Neues Passwort"
  fromLink: '', // 'signup' when the page was opened from the confirmation link
  fromGoogle: false, // the page was opened by the redirect back from Google
  googleOn: false, // der Server hat gemeldet: Google ist als Anmeldeweg eingeschaltet
  googleAsked: false,
  linkError: '',
  link: null, // Link mit fertiger Anmeldung, die hier niemand gestartet hat: erst fragen (js/anmelde-link.js)
  held: null, // Anmelde-Ereignis, das während dieser Frage kam
  resendAt: 0,
  localGlyphs: 0,
};

let root = null;
let initApp = null;
let tick = 0;

const $ = (sel) => root.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ------------------------------------------------------------------ start
export function startAuthGate(init) {
  initApp = init;
  readUrl();
  mount();
  lock();
  render(st.link ? 'link' : 'loading');
  countLocalGlyphs();
  if (st.recovery) cloud.holdSync(true);
  cloud.initCloud(onCloudEvent);
  setTimeout(onSlowStart, START_TIMEOUT);
  window.addEventListener('online', updateNetNote);
  window.addEventListener('offline', updateNetNote);
  // „Zurück“ von der Google-Seite: der Browser holt die Anmeldeseite aus dem Zwischenspeicher – mit dem noch
  // gesperrten „Weiter zu Google …“-Knopf. Dann die Ansicht neu aufbauen.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !st.unlocked && st.view === 'auth') render('auth');
  });
}

// Der Merker wird bei jedem Seitenstart gelesen und gelöscht: nur der Start direkt nach dem Google-Besuch zählt.
function takeGoogleMark() {
  try {
    const at = Number(sessionStorage.getItem(GOOGLE_KEY));
    sessionStorage.removeItem(GOOGLE_KEY);
    return at > 0 && Date.now() - at < GOOGLE_TTL;
  } catch (_) {
    return false;
  }
}

function readUrl() {
  const params = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  st.fromGoogle = takeGoogleMark();
  const link = parseLink(location.hash);
  if (link && decideLink(link, { started: st.fromGoogle, mail: rememberedMail(), current: storedUser() }) === 'fragen') {
    st.link = link;
    history.replaceState(null, '', location.pathname + location.search); // das Token gehört nicht in Verlauf und Lesezeichen
  } else if (link) {
    cloud.useLink(link);
    if (params.get('type') === 'recovery') st.recovery = true;
    if (params.get('type') === 'signup') st.fromLink = 'signup';
    // Zurück von Google: wie nach der Anmeldung im Formular erst die Schrift abgleichen, dann die App öffnen
    // (sonst startet die App und lädt sich beim Abgleich auf einem neuen Gerät gleich nochmal neu).
    if (st.fromGoogle && !st.recovery && !st.fromLink) st.interactive = true;
  }
  const errCode = params.get('error_code') || query.get('error_code');
  const errDesc = params.get('error_description') || query.get('error_description');
  if (errCode || errDesc) {
    st.linkError = st.fromGoogle
      ? 'Die Anmeldung mit Google hat nicht geklappt oder wurde abgebrochen. Probier es nochmal – oder nimm E-Mail und Passwort.'
      : /expired|otp/i.test(`${errCode} ${errDesc}`)
        ? 'Der Link aus der Mail ist abgelaufen oder wurde schon benutzt. Melde dich an oder lass dir eine neue Mail schicken.'
        : 'Der Link aus der Mail hat nicht funktioniert. Melde dich an oder probier es nochmal.';
    st.tab = 'login';
    history.replaceState(null, '', location.pathname); // don't let anything re-read the error
  }
}

async function countLocalGlyphs() {
  try {
    // Nur Buchstaben, die ohne Konto gezeichnet wurden. Was einem Konto gehört, geht hier niemanden etwas an.
    const v = await store.getAll(['font', META]);
    st.localGlyphs = v[META] ? 0 : countGlyphs(v.font);
    if (st.view === 'auth') renderLocalNote();
  } catch (_) {
    /* no IndexedDB – nothing to take along */
  }
}

// ------------------------------------------------------------------ last user (offline entry)
function lastUser() {
  try {
    return JSON.parse(localStorage.getItem(LAST_USER_KEY) || 'null');
  } catch (_) {
    return null;
  }
}
/** Konto, das in diesem Browser gerade angemeldet ist, noch bevor Supabase geladen ist */
function storedUser() {
  try {
    const u = JSON.parse(localStorage.getItem(cloud.AUTH_STORAGE_KEY) || 'null')?.user;
    return u?.id ? { id: u.id, email: u.email || '' } : null;
  } catch (_) {
    return null;
  }
}
const saveLastUser = (u) => localStorage.setItem(LAST_USER_KEY, JSON.stringify({ id: u.id, email: u.email || '' }));
const clearLastUser = () => localStorage.removeItem(LAST_USER_KEY);

// ------------------------------------------------------------------ cloud events
function onCloudEvent(type, payload) {
  if (st.link) {
    if (type === 'auth') st.held = payload; // erst die Antwort auf „Als x@y anmelden?“
    return;
  }
  if (type === 'unavailable') {
    if (st.unlocked) return;
    if (lastUser()) unlock({ offline: true });
    else render('offline');
    return;
  }
  if (type === 'ready') {
    if (!st.unlocked && st.view === 'offline') render('loading');
    return;
  }
  if (type === 'auth') handleAuth(payload.event, payload.user);
}

function onSlowStart() {
  if (st.unlocked || st.view !== 'loading') return;
  if (cloud.isAsking()) return void setTimeout(onSlowStart, START_TIMEOUT); // der Nutzer liest gerade eine Frage
  if (lastUser()) unlock({ offline: true });
  else render('offline');
}

/** Antwort auf die Frage „Als x@y anmelden?“ */
async function answerLink(yes) {
  const link = st.link;
  let error = '';
  if (yes) {
    st.recovery = link.type === 'recovery';
    if (link.type === 'signup') st.fromLink = 'signup';
    else if (!st.recovery) st.interactive = true;
    if (st.recovery) cloud.holdSync(true);
    try {
      if (!(await cloud.connect())) throw new Error('Keine Verbindung zum Server. Bist du online?');
      await cloud.acceptLink(link);
    } catch (err) {
      error = /Verbindung|Internet|Adresse/.test(err.message) ? err.message : 'Der Link aus der Mail ist abgelaufen oder wurde schon benutzt. Melde dich an oder lass dir eine neue Mail schicken.';
      st.recovery = false;
      st.fromLink = '';
      st.interactive = false;
      cloud.holdSync(false);
    }
  }
  const held = st.held;
  st.link = null;
  st.held = null;
  if (error) st.linkError = error;
  if (yes && !error) {
    if (held?.user?.id === link.id) handleAuth(held.event, held.user);
    else render('loading'); // das Ereignis kommt gleich
  } else if (held) {
    render('loading');
    if (error && held.user) toast(error, 'error', 7000);
    handleAuth(held.event, held.user);
  } else if (cloud.isConnected() || !error) {
    render('loading');
    setTimeout(onSlowStart, START_TIMEOUT);
  } else if (lastUser()) unlock({ offline: true });
  else render('offline');
}

async function handleAuth(event, user) {
  if (event === 'PASSWORD_RECOVERY' || (user && st.recovery)) {
    st.recovery = true;
    cloud.holdSync(true);
    st.email = user?.email || st.email;
    lock();
    render('newpw');
    return;
  }

  if (user) {
    saveLastUser(user);
    st.offline = false;
    hideBanner();
    if (st.initDone && loadedFor() && loadedFor() !== user.id) return leaveOldAccount();
    if (st.unlocked) return;
    if (st.fromLink === 'signup') {
      st.fromLink = '';
      st.interactive = true;
      toast('E-Mail bestätigt ✓', 'ok');
    }
    if (st.interactive) {
      render('syncing');
      await Promise.race([cloud.syncNow().catch(() => {}), sleep(SYNC_WAIT)]);
    }
    unlock({ offline: false });
    return;
  }

  // No session.
  const had = lastUser();
  const stored = !!localStorage.getItem(cloud.AUTH_STORAGE_KEY);
  if (event !== 'SIGNED_OUT' && stored && had) {
    // Supabase kept the session but could not refresh it (no network): stay in, offline.
    if (!st.unlocked) unlock({ offline: true });
    else showBanner();
    return;
  }
  if (event === 'SIGNED_OUT' || !stored) clearLastUser();
  const wasUnlocked = st.unlocked;
  lock();
  if (wasUnlocked || ['loading', 'offline', 'syncing', 'newpw'].includes(st.view)) {
    if (had || wasUnlocked) st.tab = 'login';
    st.email = had?.email || st.email;
    render('auth');
  }
}

/** Im Arbeitsspeicher dieses Tabs steht noch alles vom vorigen Konto: Angefangenes ablegen (für ihn), dann neu laden. */
async function leaveOldAccount() {
  lock();
  render('syncing');
  const saves = [];
  document.dispatchEvent(new CustomEvent('handschrift:sichern', { detail: { wait: (p) => saves.push(p) } }));
  await Promise.race([Promise.allSettled(saves), sleep(2000)]);
  location.reload();
}

// ------------------------------------------------------------------ lock / unlock
function appParts() {
  return [document.querySelector('body > header'), document.querySelector('body > main')].filter(Boolean);
}

function lock() {
  st.unlocked = false;
  document.body.classList.add('auth-locked');
  document.body.dataset.auth = 'locked';
  appParts().forEach((n) => (n.inert = true));
  hideBanner();
  if (root) root.hidden = false;
}

async function unlock({ offline }) {
  if (st.unlocked) return;
  st.unlocked = true;
  const me = cloud.getUser() || lastUser();
  if (!st.initDone && me) {
    try {
      // Online ist das schon passiert (js/cloud.js). Offline gilt: Die Daten hier müssen dem Konto gehören, das hineinkommt.
      if (offline) await claim(me.id, async () => null);
      setLoaded(me.id);
    } catch (err) {
      console.error(err);
      st.unlocked = false;
      toast('Der Speicher auf diesem Gerät antwortet nicht. Lade die Seite neu.', 'error', 15000);
      return;
    }
  }
  st.offline = offline && !cloud.getUser();
  st.interactive = false;
  st.password = '';
  clearInterval(tick);
  root.hidden = true;
  document.body.classList.remove('auth-locked');
  document.body.dataset.auth = 'unlocked';
  appParts().forEach((n) => (n.inert = false));
  if (st.offline) showBanner();
  const initial = !st.initDone;
  if (initial) {
    st.initDone = true;
    try {
      await initApp?.();
    } catch (err) {
      console.error(err);
    }
  }
  const u = cloud.getUser() || me;
  document.dispatchEvent(
    new CustomEvent('handschrift:authed', { detail: { user: u ? { id: u.id, email: u.email || '', createdAt: u.created_at || null } : null, offline: st.offline, initial } }),
  );
}

function showBanner() {
  let b = document.getElementById('offline-banner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'offline-banner';
    b.className = 'offline-banner';
    b.setAttribute('role', 'status');
    b.textContent = 'Offline – du arbeitest mit den Daten auf diesem Gerät. Alles wird gespeichert, sobald du wieder online bist.';
    const header = document.querySelector('body > header');
    if (header) header.after(b);
    else document.body.prepend(b);
  }
  b.hidden = false;
}

function hideBanner() {
  const b = document.getElementById('offline-banner');
  if (b) b.hidden = true;
}

// ------------------------------------------------------------------ UI
// Beispielbilder (img/beispiele, erzeugt mit scripts/beispiele.mjs) – Startseite und linke Kartenseite.
const EXAMPLES = [
  { src: 'img/beispiele/text.svg', title: 'Hausaufgabe abschreiben', text: 'Text eintippen oder aus ChatGPT einfügen – auf liniertem, kariertem oder gepunktetem Papier.' },
  { src: 'img/beispiele/mindmap.svg', title: 'Mindmap', text: 'Stichpunkte untereinander, eingerückt = Unterpunkt. Äste auf Wunsch bunt.' },
  { src: 'img/beispiele/zeitstrahl.svg', title: 'Zeitstrahl', text: 'Eine Zeile pro Ereignis, z. B. „1789: Sturm auf die Bastille“.' },
  { src: 'img/beispiele/tabelle.svg', title: 'Tabelle', text: 'Markdown-Tabellen aus ChatGPT gehen direkt – Kopfzeile wird unterstrichen.' },
  { src: 'img/beispiele/arbeitsblatt.svg', title: 'Arbeitsblatt ausfüllen', text: 'PDF oder Foto laden, Lösung einfügen. Jede Antwort landet in ihrem Feld.' },
];
const PEN_ICON = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 23c4-1 6-7 9-11s6-6 8-4-2 6-5 8-6 4-3 5 6-3 9-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Startseite nur für neue Besucher: wer schon einmal angemeldet war oder über einen Link aus einer Mail
// kommt, sieht direkt die Anmeldung (wie bisher).
function wantsLanding() {
  if (st.link || st.recovery || st.fromLink || st.linkError || /access_token|error_code/.test(location.hash + location.search)) return false;
  try {
    return !lastUser() && !localStorage.getItem(cloud.AUTH_STORAGE_KEY);
  } catch (_) {
    return false;
  }
}

// Über einen Einladungslink gekommen (?von=…, siehe js/nachher.js)
const invited = () => {
  try {
    return !!localStorage.getItem('handschrift.von');
  } catch (_) {
    return false;
  }
};

// Demo auf der Startseite (js/demo.js). Kam jemand mit einem fertigen Text aus einem Link, steht der schon drin.
function startDemo() {
  const el = root.querySelector('#lp-demo');
  if (!el) return;
  import('./demo.js')
    .then((m) => {
      let link = null;
      try {
        link = JSON.parse(localStorage.getItem('handschrift.link'));
      } catch (_) {
        /* kein Link */
      }
      m.mountDemo(el, {
        lang: document.documentElement.lang,
        text: link?.text || undefined,
        onStart: (text, changed) => {
          // unverändert: Beispielsatz nicht übernehmen, ein langer Text aus einem Link bleibt ganz gespeichert (die Demo zeigt nur den Anfang)
          if (changed && text.trim()) localStorage.setItem('handschrift.link', JSON.stringify({ text, form: link?.form || null }));
          goToCard('signup');
        },
      });
    })
    .catch((err) => console.warn('Demo konnte nicht starten', err));
}

function landingHtml() {
  return `
    <div class="lp" data-lp>
      <nav class="lp-nav" aria-label="Startseite">
        <span class="gate-brand">${PEN_ICON}Handschrift</span>
        <span class="lp-sp"></span>
        <a href="#" class="lp-navlink lp-lang" data-lang-switch translate="no">English</a>
        <button type="button" class="link lp-navlink" data-act="lp-login">Anmelden</button>
        <button type="button" class="btn primary lp-navcta" data-act="lp-signup">Kostenlos starten</button>
      </nav>

      <header class="lp-hero">
        <div class="lp-hero-text">
          <p class="lp-badge">${invited() ? 'Du wurdest eingeladen. Schön, dass du da bist!' : '<span class="lp-dot" aria-hidden="true"></span>Kostenlos · im Browser · für iPad &amp; GoodNotes'}</p>
          <h1>Dein Text.<br><em>In deiner Handschrift.</em></h1>
          <p class="lp-lead">Tipp deinen Text ein oder füg ihn aus ChatGPT ein. Die App schreibt ihn mit deinen eigenen Buchstaben: als Bild, PDF oder radierbar in GoodNotes.</p>
          <div class="lp-cta">
            <button type="button" class="btn primary lp-big" data-act="lp-try">Ohne Konto ausprobieren</button>
            <button type="button" class="btn lp-big lp-ghost" data-act="lp-signup">Kostenlos loslegen</button>
          </div>
          <ul class="lp-trust"><li>Kein Abo</li><li>Schrift auf jedem iPad</li><li>Geht auch offline</li></ul>
        </div>
        <div class="lp-hero-visual">
          <div class="lp-sheet-wrap">
            <div id="lp-demo" class="demo lp-demo"></div>
            <div class="zg zg-hero" data-zack-hero></div>
          </div>
        </div>
      </header>

      <section class="lp-section" aria-labelledby="lp-gal-title">
        <h2 id="lp-gal-title">Was du damit machen kannst</h2>
        <p class="lp-sub">Alles mit deinen eigenen Buchstaben – Linien, Pfeile und Kästen sehen aus wie von Hand gezeichnet.</p>
        <div class="lp-gallery">
          ${EXAMPLES.map((x, i) => `<figure class="lp-tile" style="--i:${i}"><div class="lp-img"><img src="${x.src}" alt="Beispiel: ${esc(x.title)} in Handschrift" loading="lazy"></div><figcaption><b>${esc(x.title)}</b><span>${esc(x.text)}</span></figcaption></figure>`).join('')}
        </div>
      </section>

      <section class="lp-section lp-steps-wrap" aria-labelledby="lp-steps-title">
        <h2 id="lp-steps-title">So geht's</h2>
        <ol class="lp-steps">
          <li><b>Buchstaben zeichnen</b><span>Zum Testen reichen 14 Buchstaben, etwa drei Minuten. Gefällt dir deine Schrift, zeichnest du den Rest.</span></li>
          <li><b>Text einfügen</b><span>Eintippen oder aus ChatGPT kopieren. Papier, Stift und Unordentlichkeit einstellen.</span></li>
          <li><b>Exportieren</b><span>Als Bild, PDF oder radierbare GoodNotes-Datei – auf dem iPad direkt „In GoodNotes öffnen“.</span></li>
        </ol>
      </section>

      <nav class="lp-section lp-links" aria-label="Mehr über Handschrift">
        <h2>Mehr dazu</h2>
        <p><a href="./lernzettel.html">Lernzettel</a><a href="./chatgpt.html">ChatGPT in Handschrift</a><a href="./goodnotes.html">Radierbar in GoodNotes</a><a href="./mathe.html">Brüche und Formeln</a><a href="./arbeitsblatt.html">Arbeitsblatt ausfüllen</a><a href="./mindmap.html">Mindmap und Zeitstrahl</a><a href="./eigene-handschrift.html">Eigene Handschrift anlegen</a></p>
      </nav>
    </div>`;
}

function mount() {
  root = document.createElement('div');
  root.id = 'auth-gate';
  root.className = 'gate';
  const landing = wantsLanding();
  root.classList.toggle('lp-on', landing);
  root.innerHTML = `${landing ? landingHtml() : ''}
    <div class="gate-card" id="konto" ${landing ? 'role="region" aria-label="Anmelden oder Konto erstellen"' : 'role="dialog" aria-modal="true" aria-labelledby="gate-title"'}>
      <section class="gate-intro" aria-hidden="false">
        <div class="gate-brand">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 23c4-1 6-7 9-11s6-6 8-4-2 6-5 8-6 4-3 5 6-3 9-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Handschrift
        </div>
        <p class="gate-claim">Dein Text – in deiner eigenen Handschrift.</p>
        <svg class="gate-sample" viewBox="0 0 300 110" aria-hidden="true">
          <g stroke="#cfd8e6" stroke-width="1"><line x1="0" y1="34" x2="300" y2="34"/><line x1="0" y1="64" x2="300" y2="64"/><line x1="0" y1="94" x2="300" y2="94"/></g>
          <path class="gate-ink" style="--i:0" pathLength="1" d="M14.0 32 c1.6 -11.9 10.1 -17.0 5.8 0 s3.2 5.9 5.8 0 c1.4 -6.3 8.9 -9.0 5.1 0 s2.8 3.1 5.1 0 c1.3 -11.9 8.1 -17.0 4.7 0 s2.6 5.9 4.7 0 c1.5 -7.0 9.4 -10.0 5.4 0 s3.0 3.5 5.4 0 c1.2 -5.6 7.9 -8.0 4.6 0 s2.5 2.8 4.6 0"/>
          <path class="gate-ink" style="--i:1" pathLength="1" d="M78.3 32 c1.2 -5.6 7.9 -8.0 4.5 0 s2.5 2.8 4.5 0 c1.5 -7.0 9.3 -10.0 5.4 0 s2.9 3.5 5.4 0 c1.6 -7.0 10.3 -10.0 6.0 0 s3.3 3.5 6.0 0"/>
          <path class="gate-ink" style="--i:2" pathLength="1" d="M123.2 32 c1.2 -6.3 7.6 -9.0 4.4 0 s2.4 3.1 4.4 0 c1.2 -6.3 7.8 -9.0 4.5 0 s2.5 3.1 4.5 0 c1.6 -5.6 10.1 -8.0 5.9 0 s3.2 2.8 5.9 0 c1.6 -10.5 9.8 -15.0 5.7 0 s3.1 5.2 5.7 0 c1.4 -6.3 8.9 -9.0 5.1 0 s2.8 3.1 5.1 0 c1.4 -5.6 9.1 -8.0 5.3 0 s2.9 2.8 5.3 0"/>
          <path class="gate-ink" style="--i:3" pathLength="1" d="M197.9 32 c1.2 -6.3 7.6 -9.0 4.4 0 s2.4 3.1 4.4 0 c1.4 -5.6 8.9 -8.0 5.2 0 s2.8 2.8 5.2 0 c1.4 -6.3 8.8 -9.0 5.1 0 s2.8 3.1 5.1 0 c1.5 -10.5 9.6 -15.0 5.6 0 s3.0 5.2 5.6 0 c1.5 -5.6 9.8 -8.0 5.7 0 s3.1 2.8 5.7 0"/>
          <path class="gate-ink" style="--i:4" pathLength="1" d="M262.6 32 c1.2 -6.3 7.8 -9.0 4.5 0 s2.5 3.1 4.5 0 c1.4 -5.6 8.7 -8.0 5.1 0 s2.8 2.8 5.1 0"/>
          <path class="gate-ink" style="--i:5" pathLength="1" d="M14.0 62 c1.2 -5.6 7.8 -8.0 4.5 0 s2.5 2.8 4.5 0 c1.6 -5.6 10.0 -8.0 5.8 0 s3.2 2.8 5.8 0 c1.3 -5.6 8.2 -8.0 4.8 0 s2.6 2.8 4.8 0 c1.4 -7.0 8.9 -10.0 5.2 0 s2.8 3.5 5.2 0 c1.4 -6.3 8.8 -9.0 5.1 0 s2.8 3.1 5.1 0"/>
          <path class="gate-ink" style="--i:6" pathLength="1" d="M77.7 62 c1.4 -5.6 8.6 -8.0 5.0 0 s2.7 2.8 5.0 0 c1.3 -7.0 8.5 -10.0 4.9 0 s2.7 3.5 4.9 0 c1.5 -6.3 9.8 -9.0 5.7 0 s3.1 3.1 5.7 0 c1.3 -6.3 8.0 -9.0 4.6 0 s2.5 3.1 4.6 0"/>
          <path class="gate-ink" style="--i:7" pathLength="1" d="M131.0 62 c1.2 -11.9 7.8 -17.0 4.5 0 s2.5 5.9 4.5 0 c1.3 -6.3 8.1 -9.0 4.7 0 s2.6 3.1 4.7 0"/>
          <path class="gate-ink" style="--i:8" pathLength="1" d="M162.4 62 c1.4 -7.0 9.1 -10.0 5.2 0 s2.9 3.5 5.2 0 c1.4 -7.0 8.8 -10.0 5.1 0 s2.8 3.5 5.1 0 c1.3 -7.0 7.9 -10.0 4.6 0 s2.5 3.5 4.6 0 c1.6 -5.6 10.4 -8.0 6.0 0 s3.3 2.8 6.0 0 c1.3 -5.6 8.4 -8.0 4.8 0 s2.6 2.8 4.8 0"/>
          <path class="gate-ink" style="--i:9" pathLength="1" d="M227.0 62 c1.3 -7.0 8.2 -10.0 4.7 0 s2.6 3.5 4.7 0 c1.6 -6.3 10.4 -9.0 6.0 0 s3.3 3.1 6.0 0"/>
          <path class="gate-ink" style="--i:10" pathLength="1" d="M14.0 92 c1.6 -6.3 10.4 -9.0 6.0 0 s3.3 3.1 6.0 0 c1.4 -5.6 8.9 -8.0 5.1 0 s2.8 2.8 5.1 0"/>
          <path class="gate-ink" style="--i:11" pathLength="1" d="M49.3 92 c1.3 -5.6 8.5 -8.0 4.9 0 s2.7 2.8 4.9 0 c1.4 -6.3 8.7 -9.0 5.0 0 s2.7 3.1 5.0 0 c1.2 -6.3 7.9 -9.0 4.5 0 s2.5 3.1 4.5 0 c1.2 -10.5 7.6 -15.0 4.4 0 s2.4 5.2 4.4 0 c1.4 -11.9 8.7 -17.0 5.0 0 s2.7 5.9 5.0 0 c1.3 -11.9 8.0 -17.0 4.6 0 s2.5 5.9 4.6 0"/>
          <path class="gate-ink" style="--i:12" pathLength="1" d="M119.5 92 c1.3 -7.0 8.0 -10.0 4.6 0 s2.5 3.5 4.6 0 c1.3 -7.0 8.1 -10.0 4.7 0 s2.6 3.5 4.7 0 c1.3 -6.3 8.5 -9.0 4.9 0 s2.7 3.1 4.9 0 c1.6 -6.3 9.9 -9.0 5.7 0 s3.1 3.1 5.7 0 c1.5 -7.0 9.7 -10.0 5.6 0 s3.1 3.5 5.6 0 c1.5 -6.3 9.7 -9.0 5.6 0 s3.1 3.1 5.6 0"/>
        </svg>
        <ol class="gate-points">
          <li>Deine Buchstaben zeichnen, 14 reichen zum Testen</li>
          <li>Text eintippen oder aus ChatGPT einfügen</li>
          <li>Als Bild, PDF oder radierbar in GoodNotes</li>
        </ol>
        <div class="gate-show" aria-hidden="true">${EXAMPLES.map((x, i) => `<img src="${x.src}" alt="" class="${i ? '' : 'on'}" loading="lazy">`).join('')}</div>
        <p class="gate-why">Mit deinem Konto ist deine Schrift auf jedem iPad da – du zeichnest sie nur einmal.</p>
        <div class="zg zg-card" data-zack-gate></div>
      </section>
      <section class="gate-main" aria-live="polite"></section>
    </div>
    ${landing ? `<footer class="lp-foot" data-lp><span>© Handschrift</span><span>Deine Texte bleiben auf deinem Gerät – gespeichert werden nur deine Buchstaben, Einstellungen und eine einfache Statistik (zuletzt online, Anzahl Exporte und Seiten).</span><span class="lp-legal"><a href="./impressum.html" target="_blank" rel="noopener">Impressum</a> · <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutz</a> · <a href="./agb.html" target="_blank" rel="noopener">AGB</a> · <a href="./kontakt.html" target="_blank" rel="noopener">Kontakt</a></span></footer>` : ''}`;
  document.body.append(root);
  startShow();
  if (landing) import('./anim.js').then((m) => m.flyInTiles(root)).catch(() => {});
  if (landing) startDemo();
  // Zack ist Dekoration: lädt er nicht, bleibt die Anmeldung wie sie ist.
  import('./zack-gate.js').then((m) => m.mountGateZack(root)).catch((err) => console.warn('Zack (Anmeldung) konnte nicht starten', err));
}

// Beispiele auf der linken Kartenseite wechseln langsam durch (nicht bei „Bewegung reduzieren“).
function startShow() {
  const imgs = [...root.querySelectorAll('.gate-show img')];
  if (imgs.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let i = 0;
  setInterval(() => {
    if (root.hidden || document.hidden) return;
    imgs[i].classList.remove('on');
    i = (i + 1) % imgs.length;
    imgs[i].classList.add('on');
  }, 3800);
}

// Knöpfe der Startseite: zur Karte scrollen, passenden Reiter öffnen.
function goToCard(tab) {
  if (st.view === 'auth' && st.tab !== tab) switchTab(tab);
  else st.tab = tab;
  const card = root.querySelector('#konto');
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
  card.classList.remove('lp-ping');
  void card.offsetWidth;
  card.classList.add('lp-ping');
  setTimeout(() => root.querySelector('#gate-email')?.focus({ preventScroll: true }), smooth ? 450 : 0);
}

const EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path class="eye-off" d="M4 4l16 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const SPINNER = `<span class="gate-spinner" aria-hidden="true"></span>`;
// Das mehrfarbige „G“ in Googles Original-Farben (Vorgabe der Google-Markenrichtlinien für „Mit Google anmelden“).
const GOOGLE_G = `<svg class="gate-google-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

// Google-Knopf für beide Reiter: Google legt bei der ersten Anmeldung automatisch ein Konto an, deshalb steht die
// Zustimmung (wie beim Häkchen unter „Konto erstellen“) als Satz darunter.
// Der Block ist erst sichtbar, wenn der Server meldet, dass Google eingeschaltet ist (cloud.googleEnabled, siehe render):
// ein Knopf ohne eingerichtetes Google würde auf eine Supabase-Fehlerseite führen.
function googleBlock() {
  return `
    <div class="gate-google-wrap" data-google${st.googleOn ? '' : ' hidden'}>
      <button type="button" class="gate-google" data-act="google">${GOOGLE_G}<span>Weiter mit Google</span></button>
      <p class="gate-msg" data-msg-google role="alert"></p>
      <p class="gate-google-note">Mit Google weiterzumachen heißt: Ich habe die <a href="./agb.html" target="_blank" rel="noopener">AGB</a> und die <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und stimme den AGB zu. Bin ich unter 18, sind meine Eltern oder Sorgeberechtigten einverstanden.</p>
      <div class="gate-or" role="separator"><span>oder mit E-Mail</span></div>
    </div>`;
}

// Fragt (einmal) den Server, ob Google an ist, und blendet den Block dann ein – ohne das Formular neu aufzubauen
// (sonst wäre schon Getipptes weg).
function checkGoogle() {
  if (st.googleAsked) return;
  st.googleAsked = true;
  cloud.googleEnabled().then((on) => {
    st.googleOn = on;
    if (!on) st.googleAsked = false; // Netz weg o. Ä.: beim nächsten Aufbau der Ansicht nochmal fragen
    root.querySelectorAll('[data-google]').forEach((n) => (n.hidden = !on));
  });
}

function pwField({ id, label, autocomplete, hint = '', toggle = true }) {
  return `
    <div class="gate-field">
      <label for="${id}">${label}</label>
      <div class="pw-wrap">
        <input id="${id}" name="${id}" type="password" data-pw autocomplete="${autocomplete}" required${hint ? ` aria-describedby="${id}-hint"` : ''}>
        ${toggle ? `<button type="button" class="pw-toggle" data-act="toggle-pw" aria-label="Passwort anzeigen" aria-pressed="false">${EYE}</button>` : ''}
      </div>
      ${hint ? `<small id="${id}-hint" class="gate-hint">${hint}</small>` : ''}
    </div>`;
}

function emailField(value = '') {
  return `
    <div class="gate-field">
      <label for="gate-email">E-Mail</label>
      <input id="gate-email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" required value="${esc(value)}">
    </div>`;
}

const views = {
  loading: () => `<div class="gate-center">${SPINNER}<p class="muted" id="gate-title">Einen Moment …</p></div>`,

  // Die Adresse stammt aus dem Link, also von irgendwem: nur maskiert anzeigen
  link: () => {
    const { email, type } = st.link;
    const now = storedUser();
    return `
      <div class="gate-icon" aria-hidden="true">🔑</div>
      <h2 id="gate-title" class="gate-addr">${email ? `Als ${esc(email)} anmelden?` : 'Mit diesem Link anmelden?'}</h2>
      <p>Der Link, den du geöffnet hast, meldet dich bei diesem Konto an. ${type === 'recovery' ? 'Danach legst du ein neues Passwort fest.' : 'Deine Schrift wird dann dort gespeichert.'}</p>
      ${now && now.id !== st.link.id ? `<p class="gate-addr">Gerade bist du hier als ${esc(now.email)} angemeldet.</p>` : ''}
      <p class="muted small">Du kennst die Adresse nicht oder hast den Link von jemand anderem? Dann tipp auf „Nein“.</p>
      <button type="button" class="btn primary gate-submit" data-act="link-yes">Ja, das ist mein Konto</button>
      <button type="button" class="btn gate-continue" data-act="link-no">Nein</button>`;
  },

  syncing: () => `<div class="gate-center">${SPINNER}<h2 id="gate-title">Angemeldet ✓</h2><p class="muted">Deine Schrift wird geladen …</p></div>`,

  offline: () => {
    const online = navigator.onLine;
    return `
      <div class="gate-center">
        <div class="gate-icon" aria-hidden="true">📡</div>
        <h2 id="gate-title">${online ? 'Keine Verbindung zum Server' : 'Du bist offline'}</h2>
        <p>Du brauchst einmal Internet zum Anmelden. Danach funktioniert die App auch ohne Verbindung.</p>
        <p class="gate-msg" data-msg role="alert"></p>
        <button type="button" class="btn primary gate-submit" data-act="retry">Nochmal versuchen</button>
      </div>`;
  },

  auth: () => {
    const login = st.tab === 'login';
    return `
      <div class="gate-tabs" role="tablist" aria-label="Anmelden oder Konto erstellen">
        <button type="button" role="tab" id="gate-tab-login" data-act="tab" data-tab="login" aria-selected="${login}" aria-controls="gate-panel" tabindex="${login ? 0 : -1}">Anmelden</button>
        <button type="button" role="tab" id="gate-tab-signup" data-act="tab" data-tab="signup" aria-selected="${!login}" aria-controls="gate-panel" tabindex="${login ? -1 : 0}">Konto erstellen</button>
      </div>
      <form class="gate-form" id="gate-panel" role="tabpanel" aria-labelledby="gate-tab-${st.tab}" data-form="${st.tab}" novalidate>
        <h2 id="gate-title">${login ? 'Willkommen zurück!' : 'Leg dein Konto an'}</h2>
        <p class="muted small">${login ? 'Melde dich mit deiner E-Mail und deinem Passwort an.' : 'Kostenlos. Du bekommst eine Mail, um deine Adresse zu bestätigen.'}</p>
        ${st.linkError ? `<p class="gate-notice" data-kind="warn">${esc(st.linkError)}</p>` : ''}
        ${googleBlock()}
        ${emailField(st.email)}
        ${
          login
            ? pwField({ id: 'gate-pw', label: 'Passwort', autocomplete: 'current-password' })
            : pwField({ id: 'gate-pw', label: 'Passwort', autocomplete: 'new-password', hint: `Mindestens ${PW_MIN} Zeichen.` }) +
              pwField({ id: 'gate-pw2', label: 'Passwort wiederholen', autocomplete: 'new-password', toggle: false })
        }
        ${login ? '' : `<label class="gate-terms"><input type="checkbox" id="gate-terms" name="gate-terms" required> <span>Ich habe die <a href="./agb.html" target="_blank" rel="noopener">AGB</a> und die <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und stimme den AGB zu. Bin ich unter 18, sind meine Eltern oder Sorgeberechtigten einverstanden.</span></label>`}
        <p class="gate-msg" data-msg role="alert"></p>
        <button type="submit" class="btn primary gate-submit">${login ? 'Anmelden' : 'Konto erstellen'}</button>
        ${login ? `<button type="button" class="link gate-forgot" data-act="forgot">Passwort vergessen?</button>` : ''}
      </form>
      <p class="muted small gate-legal"><a href="./impressum.html" target="_blank" rel="noopener">Impressum</a> · <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutz</a> · <a href="./agb.html" target="_blank" rel="noopener">AGB</a> · <a href="./kontakt.html" target="_blank" rel="noopener">Kontakt</a></p>
      <p class="gate-net" data-net hidden>Du bist offline. Du brauchst einmal Internet zum Anmelden.</p>
      <p class="gate-local" data-local hidden></p>`;
  },

  check: () => `
    <div class="gate-icon" aria-hidden="true">✉️</div>
    <h2 id="gate-title">Check deine E-Mails</h2>
    <p>Wir haben eine Mail an <b class="gate-addr">${esc(st.email)}</b> geschickt. Gib den ${CODE_LENGTH}-stelligen Code daraus ein – oder tipp auf den Link in der Mail.</p>
    <form class="gate-form" data-form="code" novalidate>
      <div class="gate-field">
        <label for="gate-code">Code aus der Mail</label>
        <input id="gate-code" name="code" class="gate-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="${CODE_LENGTH + 2}" placeholder="${'0'.repeat(CODE_LENGTH)}" required>
      </div>
      <p class="gate-msg" data-msg role="alert"></p>
      <button type="submit" class="btn primary gate-submit">Bestätigen</button>
    </form>
    ${st.password ? `<button type="button" class="btn gate-continue" data-act="continue">Schon bestätigt? Weiter</button>` : ''}
    <div class="gate-links">
      <button type="button" class="link" data-act="resend">Mail erneut senden</button>
      <button type="button" class="link" data-act="other">Andere E-Mail verwenden</button>
    </div>
    <p class="muted small">Keine Mail da? Schau auch im Spam-Ordner nach.</p>`,

  forgot: () => `
    <form class="gate-form" data-form="forgot" novalidate>
      <h2 id="gate-title">Passwort vergessen?</h2>
      <p class="muted small">Gib deine E-Mail ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.</p>
      ${emailField(st.email)}
      <p class="gate-msg" data-msg role="alert"></p>
      <button type="submit" class="btn primary gate-submit">Link schicken</button>
    </form>
    <div class="gate-links"><button type="button" class="link" data-act="back">Zurück zur Anmeldung</button></div>`,

  newpw: () => `
    <form class="gate-form" data-form="newpw" novalidate>
      <h2 id="gate-title">Neues Passwort</h2>
      <p class="muted small">${st.email ? `Für <b>${esc(st.email)}</b>. ` : ''}Mindestens ${PW_MIN} Zeichen.</p>
      <input type="email" name="username" autocomplete="username" value="${esc(st.email)}" hidden>
      ${pwField({ id: 'gate-pw', label: 'Neues Passwort', autocomplete: 'new-password' })}
      ${pwField({ id: 'gate-pw2', label: 'Passwort wiederholen', autocomplete: 'new-password', toggle: false })}
      <p class="gate-msg" data-msg role="alert"></p>
      <button type="submit" class="btn primary gate-submit">Speichern</button>
    </form>`,
};

function render(view, { msg = '', kind = 'error', notice = '', focus = false } = {}) {
  st.view = view;
  clearInterval(tick);
  const main = root.querySelector('.gate-main');
  main.innerHTML = views[view]();
  main.dataset.view = view;
  root.dataset.view = view;
  if (notice) $('.gate-main h2')?.insertAdjacentHTML('afterend', `<p class="gate-notice" data-kind="warn">${esc(notice)}</p>`);
  if (msg) say(msg, kind);
  if (view === 'auth') {
    renderLocalNote();
    updateNetNote();
    checkGoogle();
  }
  if (view === 'check') startResendTicker();
  if (focus) {
    const inputs = [...main.querySelectorAll('input:not([hidden])')];
    const target = inputs.find((i) => !i.value) || inputs[0] || main.querySelector('h2');
    if (target) {
      if (target.tagName === 'H2') target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }
}

// Meldung unter dem Formular – oder, mit where = 'google', direkt unter dem Google-Knopf (oben im Formular).
// (Eigenes Attribut statt data-msg: Zack liest das erste [data-msg] im Formular, um auf Fehler zu reagieren.)
function say(text, kind = 'error', where = '') {
  const m = root.querySelector(where === 'google' ? '[data-msg-google]' : '[data-msg]');
  if (!m) return;
  m.textContent = text;
  m.dataset.kind = kind;
}

function renderLocalNote() {
  const p = root.querySelector('[data-local]');
  if (!p) return;
  p.hidden = st.localGlyphs === 0;
  p.textContent = `Deine bereits gezeichneten Buchstaben (${st.localGlyphs} Zeichen auf diesem Gerät) werden in dein Konto übernommen.`;
}

function updateNetNote() {
  const p = root && root.querySelector('[data-net]');
  if (p) p.hidden = navigator.onLine;
}

function startResendTicker() {
  const b = root.querySelector('[data-act="resend"]');
  const upd = () => {
    const left = Math.ceil((st.resendAt - Date.now()) / 1000);
    if (!b.isConnected) return clearInterval(tick);
    b.disabled = left > 0;
    b.textContent = left > 0 ? `Mail erneut senden (${left} s)` : 'Mail erneut senden';
    if (left <= 0) clearInterval(tick);
  };
  upd();
  tick = setInterval(upd, 1000);
}

// Disable the form while a request runs; returns a function that restores it.
function busy(form, label) {
  const btns = [...root.querySelectorAll('button')];
  const was = btns.map((b) => b.disabled);
  const submit = form && form.querySelector('[type="submit"]');
  const text = submit && submit.innerHTML;
  btns.forEach((b) => (b.disabled = true));
  if (submit) {
    submit.innerHTML = `${SPINNER}${esc(label)}`;
    submit.setAttribute('aria-busy', 'true');
  }
  if (form) form.setAttribute('aria-busy', 'true');
  return () => {
    // the view was re-rendered meanwhile – its new buttons are already enabled
    if (form ? !form.isConnected : !btns.some((b) => b.isConnected)) return;
    btns.forEach((b, i) => (b.disabled = was[i]));
    if (submit) {
      submit.innerHTML = text;
      submit.removeAttribute('aria-busy');
    }
    if (form) form.removeAttribute('aria-busy');
    if (st.view === 'check') startResendTicker();
  };
}

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function invalid(input, text) {
  say(text, 'error');
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
  return true;
}

// ------------------------------------------------------------------ actions
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#auth-gate [data-act]');
  if (!b || b.disabled) return;
  actions[b.dataset.act]?.(b);
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest && e.target.closest('#auth-gate form[data-form]');
  if (!form) return;
  e.preventDefault();
  if (form.getAttribute('aria-busy') === 'true') return;
  submits[form.dataset.form]?.(form);
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t.closest || !t.closest('#auth-gate')) return;
  t.removeAttribute('aria-invalid');
  if (t.id === 'gate-code') {
    const digits = t.value.replace(/\D/g, '');
    if (digits !== t.value) t.value = digits;
    if (digits.length === CODE_LENGTH && e.inputType !== 'deleteContentBackward') t.form.requestSubmit();
  }
});

// Arrow keys between the two tabs (ARIA tabs pattern).
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!t.matches || !t.matches('#auth-gate [role="tab"]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  switchTab(t.dataset.tab === 'login' ? 'signup' : 'login', true);
});

function switchTab(tab, focusTab = false) {
  const email = root.querySelector('#gate-email')?.value.trim();
  if (email != null) st.email = email;
  st.tab = tab;
  st.linkError = '';
  render('auth');
  if (focusTab) root.querySelector(`#gate-tab-${tab}`).focus();
  else root.querySelector('#gate-email').focus({ preventScroll: true });
}

const actions = {
  tab: (b) => switchTab(b.dataset.tab),
  'lp-signup': () => goToCard('signup'),
  'lp-login': () => goToCard('login'),
  'lp-try': () => {
    const ta = root.querySelector('#lp-demo textarea');
    if (!ta) return goToCard('signup'); // Demo nicht geladen
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelector('#lp-demo').scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' });
    ta.focus({ preventScroll: true });
    ta.select();
  },

  'toggle-pw': (b) => {
    const show = b.getAttribute('aria-pressed') !== 'true';
    b.closest('form').querySelectorAll('input[data-pw]').forEach((i) => (i.type = show ? 'text' : 'password'));
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'Passwort verbergen' : 'Passwort anzeigen');
  },

  forgot: () => {
    st.email = root.querySelector('#gate-email')?.value.trim() || st.email;
    render('forgot', { focus: true });
  },

  back: () => {
    st.email = root.querySelector('#gate-email')?.value.trim() || st.email;
    st.tab = 'login';
    render('auth', { focus: true });
  },

  other: () => {
    st.email = '';
    st.password = '';
    st.tab = 'signup';
    render('auth', { focus: true });
  },

  'link-yes': () => {
    busy(null);
    answerLink(true);
  },
  'link-no': () => answerLink(false),

  retry: async (b) => {
    b.disabled = true;
    render('loading');
    const ok = await cloud.connect();
    if (!ok && !st.unlocked) render('offline', { msg: 'Immer noch keine Verbindung. Prüf dein WLAN und probier es nochmal.' });
  },

  resend: async (b) => {
    if (Date.now() < st.resendAt) return;
    const done = busy(null);
    b.textContent = 'Wird gesendet …';
    try {
      await cloud.resendSignup(st.email);
      st.resendAt = Date.now() + RESEND_COOLDOWN * 1000;
      say('Neue Mail ist unterwegs – schau auch im Spam-Ordner nach.', 'ok');
    } catch (err) {
      const wait = String(err.raw || '').match(/after (\d+) seconds?/i);
      if (wait) st.resendAt = Date.now() + Number(wait[1]) * 1000;
      say(err.message, 'error');
    } finally {
      done();
      startResendTicker();
    }
  },

  // „Weiter mit Google“: die ganze Seite wechselt zu Google und kommt (über Supabase) wieder zurück – danach läuft
  // alles wie bei der Anmeldung im Formular (cloud.js meldet SIGNED_IN → handleAuth).
  google: async (b) => {
    const label = b.innerHTML;
    const done = busy(null);
    const restore = () => {
      done();
      b.innerHTML = label;
    };
    b.innerHTML = `${SPINNER}<span>Weiter zu Google …</span>`;
    say('', 'error', 'google');
    try {
      sessionStorage.setItem(GOOGLE_KEY, String(Date.now()));
    } catch (_) {
      /* ohne sessionStorage klappt es trotzdem – nur das Warten auf den Abgleich nach der Rückkehr fällt weg */
    }
    try {
      await cloud.signInWithGoogle();
      // Normalfall: der Browser wechselt jetzt zu Google, der Knopf bleibt solange gesperrt. Bleibt die Seite doch
      // stehen, wird er nach ein paar Sekunden wieder frei.
      setTimeout(restore, 8000);
    } catch (err) {
      try {
        sessionStorage.removeItem(GOOGLE_KEY);
      } catch (_) {
        /* nichts zu löschen */
      }
      restore();
      say(err.message, 'error', 'google');
    }
  },

  continue: async () => {
    const done = busy(null);
    st.interactive = true;
    try {
      await cloud.signIn(st.email, st.password);
      if (!st.unlocked) render('syncing');
    } catch (err) {
      st.interactive = false;
      done();
      say(
        err.code === 'email_not_confirmed' || /not confirmed/i.test(err.raw)
          ? 'Noch nicht bestätigt – tipp zuerst auf den Link in der Mail oder gib den Code ein.'
          : err.message,
        'error',
      );
    }
  },
};

const submits = {
  async login(form) {
    const email = form.email.value.trim();
    const pw = form['gate-pw'].value;
    if (!validEmail(email)) return invalid(form.email, 'Gib eine gültige E-Mail-Adresse ein.');
    if (!pw) return invalid(form['gate-pw'], 'Gib dein Passwort ein.');
    st.email = email;
    const done = busy(form, 'Anmelden …');
    say('');
    st.interactive = true;
    try {
      await cloud.signIn(email, pw);
      if (!st.unlocked) render('syncing');
    } catch (err) {
      st.interactive = false;
      if (err.code === 'email_not_confirmed' || /not confirmed/i.test(err.raw || '')) {
        st.password = pw;
        render('check', { notice: 'Dein Konto ist noch nicht bestätigt. Gib den Code aus der Mail ein oder lass dir eine neue schicken.', focus: true });
        return;
      }
      done();
      say(err.message, 'error');
    }
  },

  async signup(form) {
    const email = form.email.value.trim();
    const pw = form['gate-pw'].value;
    const pw2 = form['gate-pw2'].value;
    if (!validEmail(email)) return invalid(form.email, 'Gib eine gültige E-Mail-Adresse ein.');
    if (pw.length < PW_MIN) return invalid(form['gate-pw'], `Das Passwort braucht mindestens ${PW_MIN} Zeichen.`);
    if (pw !== pw2) return invalid(form['gate-pw2'], 'Die beiden Passwörter sind nicht gleich.');
    if (!form['gate-terms'].checked) return invalid(form['gate-terms'], 'Bitte stimme den AGB zu und bestätige, dass du die Datenschutzerklärung gelesen hast.');
    st.email = email;
    const done = busy(form, 'Konto wird erstellt …');
    say('');
    st.interactive = true;
    try {
      const r = await cloud.signUp(email, pw);
      if (r.exists) {
        st.interactive = false;
        st.tab = 'login';
        render('auth', { msg: 'Für diese E-Mail gibt es schon ein Konto – melde dich an.', kind: 'error' });
        root.querySelector('#gate-pw').focus();
        return;
      }
      if (r.session) {
        // Server confirmed right away (auto-confirm): straight into the app.
        if (!st.unlocked) render('syncing');
        return;
      }
      st.interactive = false;
      st.password = pw;
      st.resendAt = Date.now() + RESEND_COOLDOWN * 1000;
      render('check', { focus: true });
    } catch (err) {
      st.interactive = false;
      if (cloud.isMailSendError(err)) {
        st.password = pw;
        st.resendAt = 0;
        render('check', { notice: 'Die Bestätigungs-Mail konnte gerade nicht verschickt werden. Tipp gleich auf „Mail erneut senden“.' });
        return;
      }
      done();
      say(err.message, 'error');
    }
  },

  async code(form) {
    const token = form.code.value.replace(/\D/g, '');
    if (token.length < CODE_LENGTH) return invalid(form.code, `Der Code hat ${CODE_LENGTH} Ziffern.`);
    const done = busy(form, 'Wird geprüft …');
    say('');
    st.interactive = true;
    try {
      await cloud.verifySignupCode(st.email, token);
      if (!st.unlocked) render('syncing');
    } catch (err) {
      st.interactive = false;
      done();
      say(err.message, 'error');
      form.code.select();
    }
  },

  async forgot(form) {
    const email = form.email.value.trim();
    if (!validEmail(email)) return invalid(form.email, 'Gib eine gültige E-Mail-Adresse ein.');
    st.email = email;
    const done = busy(form, 'Wird gesendet …');
    try {
      await cloud.sendPasswordReset(email);
      done();
      say('Mail ist unterwegs! Öffne den Link darin – am besten auf diesem Gerät.', 'ok');
    } catch (err) {
      done();
      say(err.message, 'error');
    }
  },

  async newpw(form) {
    const pw = form['gate-pw'].value;
    if (pw.length < PW_MIN) return invalid(form['gate-pw'], `Das Passwort braucht mindestens ${PW_MIN} Zeichen.`);
    if (pw !== form['gate-pw2'].value) return invalid(form['gate-pw2'], 'Die beiden Passwörter sind nicht gleich.');
    const done = busy(form, 'Wird gespeichert …');
    try {
      await cloud.updatePassword(pw);
    } catch (err) {
      done();
      say(err.message, 'error');
      return;
    }
    toast('Passwort geändert ✓', 'ok');
    st.recovery = false;
    cloud.holdSync(false);
    const user = cloud.getUser();
    if (user) saveLastUser(user);
    render('syncing');
    await Promise.race([cloud.syncNow().catch(() => {}), sleep(SYNC_WAIT)]);
    unlock({ offline: false });
  },
};
