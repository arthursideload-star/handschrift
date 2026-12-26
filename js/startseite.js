// Startseite für neue Besucher. Der Inhalt steht fertig in index.html (auch ohne JavaScript lesbar); hier kommt nur das
// Leben dazu: Textfeld → Blatt, „Einfügen“, Zack. Die Vorschau (js/demo.js samt Beispielschrift) lädt erst, wenn jemand
// ins Textfeld tippt, oder im Leerlauf – bis dahin steht das fertig gezeichnete Beispielblatt da.
// Ob die Startseite zu sehen ist, entscheidet das kleine Skript im <head> (Klasse „kein-start“ auf <html>).
import { lang } from './sprache.js';
import { LINK_KEY } from './link.js';

const html = document.documentElement;
export const hasLanding = () => !html.classList.contains('kein-start');
const field = () => document.getElementById('lp-text');

let linked = null; // fertiger Text aus einem Link
let demo = null;

const loadDemo = () =>
  (demo ||= import('./demo.js')
    .then((m) => m.mountDemo(document.getElementById('lp-demo'), { lang: lang() }))
    .catch((err) => {
      demo = null; // beim nächsten Tippen nochmal
      console.warn('Vorschau konnte nicht starten', err);
    }));

function onType() {
  const ta = field();
  document.getElementById('lp-demo').classList.toggle('demo-on', true); // jetzt lohnen sich Papier und Unordentlichkeit
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(ta.scrollHeight, 132) + 2}px`;
  loadDemo();
}

/** @param {{ idle: () => void }} o  idle: läuft, wenn die Seite steht und nichts mehr drängt */
export function startLanding({ idle }) {
  if (hasLanding()) {
    try {
      linked = JSON.parse(localStorage.getItem(LINK_KEY));
    } catch (_) {
      /* kein Link */
    }
    const ta = field();
    if (lang() === 'en') document.querySelector('#lp-demo img')?.setAttribute('src', 'img/beispiele/start-en.svg');
    if (linked?.text) ta.value = linked.text;
    ta.addEventListener('input', onType);
    ta.addEventListener('focus', loadDemo, { once: true });
    if (ta.value.trim()) onType(); // Text aus einem Link, oder schon getippt, bevor dieses Skript da war
  }
  startShow();
  whenIdle(() => {
    if (hasLanding()) loadDemo();
    // Zack ist Dekoration: lädt er nicht, bleibt die Seite wie sie ist.
    import('./zack-gate.js').then((m) => m.mountGateZack(document.getElementById('auth-gate'))).catch((err) => console.warn('Zack (Anmeldung) konnte nicht starten', err));
    idle();
  });
}

function whenIdle(fn) {
  const go = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 600));
  if (document.readyState === 'complete') go();
  else addEventListener('load', go, { once: true });
}

/** Vor dem Anmelden: getippten Text merken. Nichts getippt: Ein Text aus einem Link bleibt samt Form, wie er war. */
export function keepText() {
  const text = field()?.value ?? '';
  if (!hasLanding() || !text.trim() || text === linked?.text) return;
  try {
    localStorage.setItem(LINK_KEY, JSON.stringify({ text, form: linked?.form || null }));
  } catch (_) {
    /* kein Speicher: dann ohne */
  }
}

/** Knopf „Einfügen“ */
export async function pasteText() {
  const ta = field();
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) throw new Error('leer');
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
  } catch (_) {
    ta.focus();
    const hint = document.querySelector('#lp-demo .demo-hint');
    hint.textContent = 'Halte ins Textfeld gedrückt und wähle „Einsetzen“.';
    hint.hidden = false;
    ta.addEventListener('input', () => (hint.hidden = true), { once: true });
  }
}

/** Nach dem Anmelden: Startseite weg. Nach dem Abmelden steht dann nur noch die Karte da. */
export function endLanding() {
  if (!hasLanding()) return;
  html.classList.add('kein-start');
  scrollTo(0, 0);
}

// Beispiele auf der linken Kartenseite wechseln langsam durch (nicht bei „Bewegung reduzieren“).
function startShow() {
  const root = document.getElementById('auth-gate');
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
