// POST /api/kontakt (Kontaktformular): Prüfung der Eingaben, Spam-Schutz, Mengenbegrenzung, Aufbau der Mail, Fehlerfälle.
// Es wird KEINE echte Mail verschickt: die Bindung „EMAIL“ ist eine Attrappe.
//   node --test tests/kontakt-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleKontakt, validate, buildMail, memoryAllow, originOk, _resetMemory, TOPICS, LIMITS } from '../scripts/kontakt-handler.mjs';

const OK_BODY = { topic: 'fehler', name: 'Mia Muster', email: 'mia@example.org', message: 'Beim Export als PDF bleibt die Seite leer.', website: '', elapsed: 9000 };
const req = (body = OK_BODY, opt = {}) =>
  new Request('https://deinehandschrift.com/api/kontakt', {
    method: opt.method || 'POST',
    headers: {
      ...(opt.origin === null ? {} : { origin: opt.origin || 'https://deinehandschrift.com' }),
      'content-type': opt.type || 'application/json',
      'cf-connecting-ip': opt.ip || '203.0.113.7',
    },
    body: opt.method === 'GET' ? undefined : opt.raw ?? JSON.stringify(body),
  });
const mailer = () => {
  const sent = [];
  return { sent, send: async (m) => { sent.push(m); return { messageId: 'x' }; } };
};
const env = (m, extra = {}) => ({ CONTACT_TO: 'postfach@example.net', EMAIL: m, ...extra });
const body = async (r) => r.json();

test.beforeEach(() => _resetMemory());

test('Erfolg: genau eine Mail an die Zieladresse, Antwort-Adresse = Absender, kein IP/Browser in der Mail', async () => {
  const m = mailer();
  const r = await handleKontakt(req(), env(m));
  assert.equal(r.status, 200);
  assert.deepEqual(await body(r), { ok: true });
  assert.equal(m.sent.length, 1);
  const mail = m.sent[0];
  assert.equal(mail.to, 'postfach@example.net');
  assert.equal(mail.from.email, 'formular@deinehandschrift.com');
  assert.deepEqual(mail.replyTo, { email: 'mia@example.org', name: 'Mia Muster' });
  assert.equal(mail.subject, 'Kontaktformular: Fehler melden');
  assert.match(mail.text, /Von: Mia Muster <mia@example\.org>/);
  assert.match(mail.text, /Beim Export als PDF bleibt die Seite leer\./);
  assert.ok(!/203\.0\.113\.7/.test(JSON.stringify(mail)), 'IP-Adresse darf nicht in der Mail stehen');
  assert.ok(!/user-agent/i.test(JSON.stringify(mail)));
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('ohne Namen: replyTo ist nur die Adresse', async () => {
  const m = mailer();
  await handleKontakt(req({ ...OK_BODY, name: '' }), env(m));
  assert.equal(m.sent[0].replyTo, 'mia@example.org');
  assert.match(m.sent[0].text, /Von: mia@example\.org/);
});

test('nur POST, nur eigene Herkunft, nur JSON', async () => {
  const m = mailer();
  assert.equal((await handleKontakt(req(OK_BODY, { method: 'GET' }), env(m))).status, 405);
  assert.equal((await handleKontakt(req(OK_BODY, { origin: 'https://boese.example' }), env(m))).status, 403);
  assert.equal((await handleKontakt(req(OK_BODY, { origin: null }), env(m))).status, 403);
  assert.equal((await handleKontakt(req(OK_BODY, { origin: 'https://deinehandschrift.com.boese.example' }), env(m))).status, 403);
  assert.equal((await handleKontakt(req(OK_BODY, { origin: 'https://www.deinehandschrift.com' }), env(m))).status, 200);
  assert.equal((await handleKontakt(req(OK_BODY, { origin: 'http://localhost:4200' }), env(m))).status, 200);
  assert.equal((await handleKontakt(req(OK_BODY, { type: 'text/plain' }), env(m))).status, 415);
  assert.equal((await handleKontakt(req(OK_BODY, { raw: '{kaputt' }), env(m))).status, 400);
  assert.equal(m.sent.length, 2);
});
test('originOk', () => {
  assert.equal(originOk(new Request('https://x', { headers: { origin: 'https://deinehandschrift.com' } })), true);
  assert.equal(originOk(new Request('https://x', { headers: { origin: 'null' } })), false);
  assert.equal(originOk(new Request('https://x')), false);
});

test('E-Mail-Adresse: Pflicht, Format, keine Kopfzeilen-Einschleusung', async () => {
  const m = mailer();
  for (const email of ['', 'keine-mail', 'a@b', 'a@b.c', 'a b@example.org', 'a@example.org\nBcc: x@evil.example', 'a@example.org, b@example.org', '<a@example.org>']) {
    const r = await handleKontakt(req({ ...OK_BODY, email }), env(m));
    assert.equal(r.status, 422, email);
    assert.equal((await body(r)).error, 'email', email);
  }
  assert.equal((await handleKontakt(req({ ...OK_BODY, email: 'vor.name+tag@sub.example.co.uk' }), env(m))).status, 200);
  assert.equal(m.sent.length, 1);
});

test('Nachricht: Mindest- und Höchstlänge', async () => {
  const m = mailer();
  let r = await handleKontakt(req({ ...OK_BODY, message: '   kurz   ' }), env(m));
  assert.equal(r.status, 422);
  assert.equal((await body(r)).error, 'message');
  r = await handleKontakt(req({ ...OK_BODY, message: 'x'.repeat(LIMITS.message + 1) }), env(m));
  assert.equal(r.status, 422);
  r = await handleKontakt(req({ ...OK_BODY, message: 'x'.repeat(LIMITS.message) }), env(m));
  assert.equal(r.status, 200);
  const big = await handleKontakt(req({ ...OK_BODY, message: 'x'.repeat(LIMITS.body + 10) }), env(m));
  assert.equal(big.status, 413);
});

test('Name: Zeilenumbrüche und Steuerzeichen werden entfernt, Anführungszeichen aus der Antwort-Adresse', async () => {
  const m = mailer();
  await handleKontakt(req({ ...OK_BODY, name: 'Max\r\nBcc: evil@example.org\u0000 "Boss" <x>' }), env(m));
  const mail = m.sent[0];
  assert.ok(!/[\r\n]/.test(mail.replyTo.name));
  assert.ok(!/["<>]/.test(mail.replyTo.name));
  assert.ok(!/\nBcc:/.test(mail.text.split('\n')[0]), 'Kopfzeile „Von:“ bleibt eine Zeile');
  assert.equal(mail.subject, 'Kontaktformular: Fehler melden', 'Betreff enthält nie Eingaben des Besuchers');
  const long = await handleKontakt(req({ ...OK_BODY, name: 'N'.repeat(500) }), env(m));
  assert.equal(long.status, 200);
  assert.equal(m.sent[1].replyTo.name.length, LIMITS.name);
});

test('Thema: unbekannte Werte werden zu „Sonstiges“', async () => {
  const m = mailer();
  await handleKontakt(req({ ...OK_BODY, topic: '<script>' }), env(m));
  assert.equal(m.sent[0].subject, `Kontaktformular: ${TOPICS.sonstiges}`);
  await handleKontakt(req({ ...OK_BODY, topic: 'konto' }), env(m));
  assert.match(m.sent[1].subject, /Konto löschen/);
});

test('Spam: verstecktes Feld ausgefüllt oder zu schnell → scheinbar Erfolg, aber keine Mail', async () => {
  const m = mailer();
  for (const b of [{ ...OK_BODY, website: 'http://spam.example' }, { ...OK_BODY, elapsed: 200 }, { ...OK_BODY, elapsed: undefined }, { ...OK_BODY, elapsed: 'schnell' }]) {
    const r = await handleKontakt(req(b), env(m));
    assert.equal(r.status, 200);
    assert.deepEqual(await body(r), { ok: true });
  }
  assert.equal(m.sent.length, 0);
});

test('falsche Typen werden abgelehnt', async () => {
  const m = mailer();
  for (const b of [null, [], 'text', { ...OK_BODY, message: { a: 1 } }, { ...OK_BODY, email: 42 }]) {
    const r = await handleKontakt(req(b), env(m));
    assert.equal(r.status, 400);
  }
  assert.equal(m.sent.length, 0);
});

test('Mengenbegrenzung: 4. Nachricht derselben Adresse in 10 Minuten → 429, andere Adresse geht', async () => {
  const m = mailer();
  let t = 1_000_000;
  const deps = { now: () => t };
  for (let i = 0; i < 3; i++) assert.equal((await handleKontakt(req(), env(m), deps)).status, 200);
  const r = await handleKontakt(req(), env(m), deps);
  assert.equal(r.status, 429);
  assert.equal((await body(r)).error, 'rate_limited');
  assert.equal((await handleKontakt(req(OK_BODY, { ip: '198.51.100.9' }), env(m), deps)).status, 200);
  t += 11 * 60_000;
  assert.equal((await handleKontakt(req(), env(m), deps)).status, 200, 'nach dem Zeitfenster wieder möglich');
});
test('Mengenbegrenzung: Obergrenze insgesamt pro Stunde', () => {
  _resetMemory();
  const cfg = { perKey: 100, perKeyWindowMs: 60_000, global: 5, globalWindowMs: 60_000 };
  for (let i = 0; i < 5; i++) assert.equal(memoryAllow(`ip${i}`, 1000 + i, cfg), true);
  assert.equal(memoryAllow('neu', 1100, cfg), false);
  assert.equal(memoryAllow('neu', 1000 + 61_000, cfg), true);
});
test('Cloudflare-Begrenzung (Bindung) greift, und ihr Ausfall stört nicht', async () => {
  const m = mailer();
  let r = await handleKontakt(req(), env(m, { CONTACT_LIMIT: { limit: async () => ({ success: false }) } }));
  assert.equal(r.status, 429);
  r = await handleKontakt(req(OK_BODY, { ip: '198.51.100.1' }), env(m, { CONTACT_LIMIT: { limit: async () => { throw new Error('weg'); } } }));
  assert.equal(r.status, 200);
  assert.equal(m.sent.length, 1);
});

test('nicht eingerichtet (Zieladresse oder Bindung fehlt) → 503 mit Hinweis auf die E-Mail-Adresse', async () => {
  const m = mailer();
  let r = await handleKontakt(req(), { EMAIL: m });
  assert.equal(r.status, 503);
  assert.match((await body(r)).message, /kontakt@deinehandschrift\.com/);
  r = await handleKontakt(req(OK_BODY, { ip: '198.51.100.2' }), { CONTACT_TO: 'a@example.net' });
  assert.equal(r.status, 503);
  assert.equal(m.sent.length, 0);
});

test('Versand schlägt fehl → 502, im Log steht nur der Fehlercode, nie Inhalte', async () => {
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  try {
    const bad = { send: async () => { throw Object.assign(new Error('mia@example.org: Beim Export als PDF'), { code: 'E_DELIVERY_FAILED' }); } };
    const r = await handleKontakt(req(), env(bad));
    assert.equal(r.status, 502);
    assert.match((await body(r)).message, /kontakt@deinehandschrift\.com/);
  } finally {
    console.error = orig;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /E_DELIVERY_FAILED/);
  assert.ok(!/mia@|Export|PDF/.test(logged[0]));
});

test('validate / buildMail direkt', () => {
  assert.equal(validate({ email: 'a@example.org', message: '1234567890', elapsed: 5000 }).ok, true);
  assert.equal(validate({ email: 'a@example.org', message: '1234567890', elapsed: 5000 }).value.topic, 'sonstiges');
  const mail = buildMail({ name: '', email: 'a@example.org', topic: 'frage', message: 'Hallo\nWelt' }, new Date('2026-12-09T10:30:00Z'));
  assert.match(mail.text, /Gesendet: .*2026.*11:30/);
  assert.match(mail.text, /Hallo\nWelt/);
});
