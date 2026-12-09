// POST /api/kontakt – Kontaktformular (kontakt.html): schickt die Nachricht als E-Mail an das Postfach des Betreibers.
//
// Datenschutz (siehe datenschutz.html, Abschnitt „Kontakt“):
//   - Es wird nichts gespeichert: weder in einer Datenbank noch in Protokollen. Die Nachricht geht als E-Mail über
//     Cloudflare (Workers-Bindung „EMAIL“, Cloudflare Email Service) an die Zieladresse und ist danach nur dort.
//   - In die Mail kommen nur die Felder des Formulars (Name, E-Mail, Thema, Nachricht) und der Zeitpunkt – keine
//     IP-Adresse, kein Browser, keine Herkunft. Inhalte werden nie geloggt.
//   - Die IP-Adresse dient nur als Schlüssel für die Mengenbegrenzung (Cloudflare-Rate-Limit bzw. kurz im Arbeitsspeicher).
//   - Kein Captcha eines Drittanbieters: Schutz vor Spam durch ein verstecktes Feld, eine Mindest-Ausfüllzeit,
//     Herkunftsprüfung (Origin) und Mengenbegrenzung.
//
// Umgebung (Worker):
//   EMAIL        Bindung send_email (wrangler.jsonc); darf an bestätigte Zieladressen des Cloudflare-Kontos senden
//   CONTACT_TO   Zieladresse (Secret: npx wrangler secret put CONTACT_TO) – steht bewusst nicht im öffentlichen Repository
//   CONTACT_FROM optional, Absenderadresse auf der eigenen Domain (Standard: formular@deinehandschrift.com)
//   CONTACT_LIMIT optional, Bindung „ratelimits“ (wrangler.jsonc), sonst nur die Begrenzung im Arbeitsspeicher
//
// Wichtig für den Wortlaut im Impressum/in der Datenschutzerklärung: Wird hier etwas gespeichert oder weitergegeben, müssen
// beide Texte angepasst werden.

export const TOPICS = {
  frage: 'Frage zur App',
  fehler: 'Fehler melden',
  konto: 'Konto löschen oder Auskunft zu meinen Daten',
  sonstiges: 'Sonstiges',
};
export const LIMITS = { name: 100, email: 254, message: 4000, minMessage: 10, body: 16 * 1024, minFillMs: 1200 };
const ORIGINS = ['https://deinehandschrift.com', 'https://www.deinehandschrift.com'];
const DEFAULT_FROM = 'formular@deinehandschrift.com';
const MEMORY_LIMIT = { perKey: 3, perKeyWindowMs: 10 * 60_000, global: 40, globalWindowMs: 60 * 60_000 };

const json = (status, data) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
const fail = (status, error, message) => json(status, { error, message });
const FALLBACK = 'Schreib uns bitte direkt an kontakt@deinehandschrift.com.';

// eslint-disable-next-line no-control-regex
const CONTROL = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f\\u2028\\u2029]', 'g');
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

/** Einzeiliger Text (Name): Steuerzeichen und Zeilenumbrüche raus, Länge begrenzen. */
const oneLine = (s, max) => String(s ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Prüft den Inhalt der Anfrage.
 * → { ok:true, value:{ name, email, topic, message, spam } } | { ok:false, status, error, message }
 * `spam: true` heißt: wie ein Bot ausgefüllt (verstecktes Feld, zu schnell) – wird still verworfen.
 */
export function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, status: 400, error: 'bad_request', message: 'Die Anfrage konnte nicht gelesen werden.' };
  for (const k of ['name', 'email', 'topic', 'message']) {
    if (body[k] !== undefined && typeof body[k] !== 'string') return { ok: false, status: 400, error: 'bad_request', message: 'Die Anfrage konnte nicht gelesen werden.' };
  }
  const name = oneLine(body.name, LIMITS.name);
  const email = String(body.email ?? '').trim();
  const topic = Object.prototype.hasOwnProperty.call(TOPICS, body.topic) ? body.topic : 'sonstiges';
  // Nachricht: Zeilenumbrüche bleiben, sonstige Steuerzeichen raus; Windows-Umbrüche vereinheitlichen
  const message = String(body.message ?? '').replace(/\r\n?/g, '\n').replace(CONTROL, '').trim();
  if (!email) return { ok: false, status: 422, error: 'email', message: 'Bitte gib deine E-Mail-Adresse an, damit wir dir antworten können.' };
  if (email.length > LIMITS.email || !EMAIL_RE.test(email)) return { ok: false, status: 422, error: 'email', message: 'Die E-Mail-Adresse sieht nicht richtig aus. Bitte prüfe sie.' };
  if (message.length < LIMITS.minMessage) return { ok: false, status: 422, error: 'message', message: 'Bitte schreib uns ein paar Worte mehr (mindestens 10 Zeichen).' };
  if (message.length > LIMITS.message) return { ok: false, status: 422, error: 'message', message: `Die Nachricht ist zu lang (höchstens ${LIMITS.message} Zeichen).` };
  // Bot-Erkennung ohne Drittanbieter: verstecktes Feld „website“ ausgefüllt oder Formular schneller abgeschickt, als ein Mensch tippt
  const filledIn = Number(body.elapsed);
  const spam = (typeof body.website === 'string' && body.website.trim() !== '') || !(filledIn >= LIMITS.minFillMs);
  return { ok: true, value: { name, email, topic, message, spam } };
}

/** Text der Mail an den Betreiber (nur Formularinhalt und Zeitpunkt). */
export function buildMail({ name, email, topic, message }, at = new Date()) {
  const when = new Intl.DateTimeFormat('de-DE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(at);
  return {
    subject: `Kontaktformular: ${TOPICS[topic]}`,
    text: [`Von: ${name ? `${name} <${email}>` : email}`, `Thema: ${TOPICS[topic]}`, `Gesendet: ${when} (Kontaktformular auf deinehandschrift.com)`, '', message, '', '–',
      'Antworten geht direkt über „Antworten“: die Antwort-Adresse ist die des Absenders.'].join('\n'),
  };
}

// Mengenbegrenzung im Arbeitsspeicher (zusätzlich zur Cloudflare-Bindung): je Schlüssel und insgesamt
const mem = { keys: new Map(), global: [] };
export function memoryAllow(key, now = Date.now(), cfg = MEMORY_LIMIT) {
  mem.global = mem.global.filter((t) => now - t < cfg.globalWindowMs);
  if (mem.global.length >= cfg.global) return false;
  const hits = (mem.keys.get(key) || []).filter((t) => now - t < cfg.perKeyWindowMs);
  if (hits.length >= cfg.perKey) { mem.keys.set(key, hits); return false; }
  hits.push(now);
  mem.keys.set(key, hits);
  mem.global.push(now);
  if (mem.keys.size > 5000) for (const [k, v] of mem.keys) if (!v.some((t) => now - t < cfg.perKeyWindowMs)) mem.keys.delete(k);
  return true;
}
export const _resetMemory = () => { mem.keys.clear(); mem.global = []; };

/** Kommt die Anfrage von unseren eigenen Seiten? (Browser schicken bei POST immer „Origin“.) */
export function originOk(req) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  if (ORIGINS.includes(origin)) return true;
  try {
    const u = new URL(origin);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1'; // lokale Entwicklung / Tests
  } catch {
    return false;
  }
}

export async function handleKontakt(req, env = {}, deps = {}) {
  if (req.method !== 'POST') return fail(405, 'method', 'Nur POST ist erlaubt.');
  if (!originOk(req)) return fail(403, 'origin', 'Die Anfrage kam nicht von unserer Seite.');
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) return fail(415, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
  if (Number(req.headers.get('content-length') || 0) > LIMITS.body) return fail(413, 'too_large', 'Die Nachricht ist zu groß.');
  let raw;
  try {
    raw = await req.text();
  } catch {
    return fail(400, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
  }
  if (raw.length > LIMITS.body) return fail(413, 'too_large', 'Die Nachricht ist zu groß.');
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
  }
  const v = validate(body);
  if (!v.ok) return fail(v.status, v.error, v.message);
  if (v.value.spam) return json(200, { ok: true }); // Bots erfahren nicht, dass sie erkannt wurden

  const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
  const now = deps.now ? deps.now() : Date.now();
  const tooMany = () => fail(429, 'rate_limited', 'Du hast gerade schon mehrere Nachrichten geschickt. Bitte versuch es in ein paar Minuten noch einmal.');
  if (!memoryAllow(ip, now)) return tooMany();
  if (env.CONTACT_LIMIT && typeof env.CONTACT_LIMIT.limit === 'function') {
    try {
      const { success } = await env.CONTACT_LIMIT.limit({ key: ip });
      if (!success) return tooMany();
    } catch {
      /* Begrenzung nicht erreichbar → die im Arbeitsspeicher reicht */
    }
  }

  const to = String(env.CONTACT_TO || '').trim();
  const mailer = deps.mailer || env.EMAIL;
  if (!to || !mailer || typeof mailer.send !== 'function') return fail(503, 'not_configured', `Das Kontaktformular ist gerade nicht verfügbar. ${FALLBACK}`);

  const mail = buildMail(v.value, deps.date || new Date(now));
  try {
    await mailer.send({
      to,
      from: { email: env.CONTACT_FROM || DEFAULT_FROM, name: 'Kontaktformular Handschrift' },
      replyTo: v.value.name ? { email: v.value.email, name: v.value.name.replace(/["<>\\]/g, '') || v.value.email } : v.value.email,
      subject: mail.subject,
      text: mail.text,
    });
  } catch (err) {
    // Nur den Fehlercode loggen, nie Inhalte oder Adressen
    console.error('api/kontakt: senden fehlgeschlagen', err && err.code ? err.code : 'unbekannt');
    return fail(502, 'send_failed', `Die Nachricht konnte gerade nicht zugestellt werden. ${FALLBACK}`);
  }
  return json(200, { ok: true });
}
