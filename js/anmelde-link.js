// Links, die schon eine fertige Anmeldung in der Adresse mitbringen (#access_token=…): die Rückkehr von Google und die Links
// aus den Mails (Konto bestätigen, neues Passwort).
//
// Gefahr: Jeder kann so einen Link mit SEINER Anmeldung verschicken. Ein Klick, und die Schrift landet im fremden Konto. Deshalb
// gilt ein Token nur dann ohne Rückfrage, wenn dieser Browser die Anmeldung gerade selbst gestartet hat. Sonst fragt
// js/auth-gate.js: „Als x@y anmelden?“. Reine Funktionen, Tests: tests/anmelde-link.test.mjs.

const MAIL_KEY = 'handschrift.maillink'; // { email, at }: hier wurde gerade eine Mail mit Link angefordert
const MAIL_TTL = 24 * 3600_000;

/** Inhalt eines Tokens (ungeprüft, nur für Anzeige und Vergleich; geprüft wird es vom Server) */
function claims(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) || {};
  } catch (_) {
    return {};
  }
}

/** '#access_token=…&refresh_token=…&type=…' → { access_token, refresh_token, type, id, email, google } | null */
export function parseLink(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const access_token = p.get('access_token');
  if (!access_token) return null;
  const c = claims(access_token);
  const type = p.get('type') || '';
  return {
    access_token,
    refresh_token: p.get('refresh_token') || '',
    type,
    id: typeof c.sub === 'string' ? c.sub : '',
    email: typeof c.email === 'string' ? c.email : '',
    google: !type, // Mail-Links nennen immer ihre Art, die Rückkehr von Google nicht
  };
}

const lower = (s) => String(s || '').trim().toLowerCase();

/**
 * 'annehmen' (ohne Rückfrage) oder 'fragen'.
 * @param link     aus parseLink
 * @param started  true: dieser Tab hat Google gerade selbst geöffnet
 * @param mail     E-Mail-Adresse, für die dieser Browser gerade eine Mail angefordert hat ('' = keine)
 * @param current  { id, email } des hier angemeldeten Kontos oder null
 */
export function decideLink(link, { started = false, mail = '', current = null } = {}) {
  if (current?.id && link.id && current.id === link.id) return 'annehmen'; // dasselbe Konto wie jetzt
  if (link.google) return started && !current ? 'annehmen' : 'fragen';
  return !current && mail && lower(mail) === lower(link.email) ? 'annehmen' : 'fragen';
}

export function rememberMail(email) {
  try {
    localStorage.setItem(MAIL_KEY, JSON.stringify({ email, at: Date.now() }));
  } catch (_) {
    /* ohne Merker wird eben nachgefragt */
  }
}
export function rememberedMail(now = Date.now()) {
  try {
    const m = JSON.parse(localStorage.getItem(MAIL_KEY));
    return m && now - m.at < MAIL_TTL ? String(m.email || '') : '';
  } catch (_) {
    return '';
  }
}
export function forgetMail() {
  try {
    localStorage.removeItem(MAIL_KEY);
  } catch (_) {
    /* nichts zu löschen */
  }
}
