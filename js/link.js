// Was in der Adresse steht, sichern und aufräumen: fertiger Text (#text=…&form=…), Einladung (?von=…), ChatGPT verbinden
// (?verbinden). Läuft in js/boot.js vor allem anderen, auch ohne Anmeldung: Wer den Link ohne Konto öffnet, hat seinen Text
// nach dem Anmelden noch da – auch wenn Google oder eine Bestätigungs-Mail die Seite zwischendurch neu lädt.
import { readLink } from './formen.js';

export const LINK_KEY = 'handschrift.link'; // { text, form } – js/main.js übernimmt ihn nach dem Anmelden (takeIncoming)
export const CHAT_KEY = 'handschrift.verbinden'; // nach dem Anmelden den Dialog „Mit ChatGPT verbinden“ öffnen
export const VON = 'handschrift.von'; // Einladungscode, eingelöst in js/nachher.js
export const LINK_MAX = 20000;

export const inviteCode = (search) => /^[a-z0-9]{4,12}$/i.exec(new URLSearchParams(search).get('von') || '')?.[0].toLowerCase() || null;

export function captureInvite() {
  const code = inviteCode(location.search);
  if (!code) return;
  try {
    localStorage.setItem(VON, code);
  } catch (_) {
    /* privater Modus */
  }
  const url = new URL(location.href);
  url.searchParams.delete('von');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
}

export function captureLink() {
  const params = new URLSearchParams(location.search);
  if (params.has('verbinden')) {
    sessionStorage.setItem(CHAT_KEY, '1');
    params.delete('verbinden');
    history.replaceState(null, '', location.pathname + (`${params}` ? `?${params}` : '') + location.hash);
  }
  const link = readLink(location.hash, location.search);
  if (!link) return;
  link.text = link.text.replace(/^!\[[^\]]*\]\(bild:\d+\)$\n?/gm, ''); // Bilder gibt es nur im Chat
  try {
    localStorage.setItem(LINK_KEY, JSON.stringify({ text: link.text.slice(0, LINK_MAX), form: link.form }));
  } catch (_) {
    return; // kein Speicher: Adresse stehen lassen
  }
  // Text aus der Adresse nehmen, alles andere (?lang=en …) bleibt
  const q = new URLSearchParams(location.search);
  q.delete('text');
  q.delete('form');
  history.replaceState(null, '', location.pathname + (`${q}` ? `?${q}` : ''));
}
