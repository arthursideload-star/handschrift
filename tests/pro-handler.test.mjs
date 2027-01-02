// Server-Teil von Pro (scripts/pro-handler.mjs) gegen ein gespieltes Stripe: der ganze Weg vom Limit bis zum Widerruf.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chatErlaubt, erinnern, handlePro, monatVon } from '../scripts/pro-handler.mjs';
import { handleChat } from '../scripts/chat-handler.mjs';
import { form } from '../scripts/stripe.mjs';
import { BELEHRUNG, FORMULAR, VERKAEUFER, mail } from '../scripts/pro-mails.mjs';
import { ZENTRALE, fakeStripe } from './fake-stripe.mjs';

const TAG = 86400e3;
const SITE = 'https://test.deinehandschrift.com';
function d1() {
  const db = new DatabaseSync(':memory:');
  const all = (sql, args) => ({ results: db.prepare(sql).all(...args) });
  const frage = (sql, args) => ({ los: () => all(sql, args), all: async () => all(sql, args), run: async () => all(sql, args) });
  const batch = async (fragen) => { // alles oder nichts, wie bei D1
    db.exec('begin');
    try {
      const r = fragen.map((f) => f.los());
      db.exec('commit');
      return r;
    } catch (err) {
      db.exec('rollback');
      throw err;
    }
  };
  return { prepare: (sql) => ({ ...frage(sql, []), bind: (...args) => frage(sql, args) }), batch };
}
function aufbau(mehr = {}) {
  const t = { jetzt: Date.parse('2027-01-10T12:00:00Z') };
  const fake = fakeStripe(SITE, () => t.jetzt);
  const kv = new Map();
  const env = { PRO: 'an', SITE_ORIGIN: SITE, STRIPE_SECRET_KEY: 'sk_test_abc', RESEND_API_KEY: 're_x', DB: d1(), CHAT: { get: async (k, o) => (kv.has(k) ? ((o?.type || o) === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) }, ...mehr };
  const ruf = async (methode, weg = '', daten, wer = 'fake-a', kopf = {}) => {
    const r = await handlePro(new Request(`${SITE}/api/pro${weg}`, { method: methode, headers: { authorization: `Bearer ${wer}`, ...kopf }, body: daten && JSON.stringify(daten) }), env, fake.fetch, t.jetzt);
    return { status: r.status, ...(await r.json()) };
  };
  const melden = (id) => ruf('POST', '/stripe', { id }, 'niemand');
  const kaufen = async (plan, mehr = {}, wer) => {
    const k = await ruf('POST', '/kasse', { plan, sofort: true, ...mehr }, wer);
    assert.equal(k.status, 200, k.message);
    return k.url.split('/').pop();
  };
  return { t, fake, env, ruf, melden, kaufen, kv };
}
const rechnung = (fake) => Object.values(fake.st.rechnungen).at(-1);

test('aus: ohne PRO gibt es die Adresse nicht', async () => {
  const { ruf } = aufbau({ PRO: undefined });
  assert.equal((await ruf('GET')).status, 404);
});
test('ohne Anmeldung, von fremden Seiten und mit falscher Methode: nein', async () => {
  const { ruf } = aufbau();
  assert.equal((await ruf('GET', '', undefined, 'x')).status, 401);
  assert.equal((await ruf('GET', '', undefined, 'fake-a', { origin: 'https://boese.example' })).status, 403);
  assert.equal((await ruf('GET', '/kasse')).status, 405);
  assert.equal((await ruf('POST', '/gibtsnicht', {})).status, 404);
});
test('zählen: doppelt geschickt zählt einmal, im neuen Monat geht es von vorn los', async () => {
  const { ruf, t } = aufbau();
  for (let i = 0; i < 5; i++) await ruf('POST', '/zaehlen', { was: 'exporte', id: `nummer-${i}` });
  let s = await ruf('POST', '/zaehlen', { was: 'exporte', id: 'nummer-4' });
  assert.deepEqual(s.zahl, { monat: '2027-01', exporte: 5, fotos: 0 });
  assert.equal((await ruf('POST', '/zaehlen', { was: 'art', id: 'nummer-9' })).status, 400);
  assert.equal((await ruf('GET', '', undefined, 'fake-b')).zahl.exporte, 0, 'anderes Konto');
  t.jetzt = Date.parse('2027-01-31T23:30:00Z'); // in Berlin schon Februar
  s = await ruf('GET');
  assert.deepEqual([s.zahl.monat, s.zahl.exporte, s.momente], ['2027-02', 0, ['neuermonat']]);
  assert.deepEqual((await ruf('POST', '/gesehen', { name: 'neuermonat' })).momente, []);
  assert.equal(monatVon(Date.parse('2027-06-30T22:30:00Z')), '2027-07');
});
test('Testwoche: 7 Tage gratis, Erinnerung vorgemerkt, dann einmal 24,99 € und nie wieder', async () => {
  const { ruf, fake, melden, kaufen, t } = aufbau();
  const nr = await kaufen('jahr');
  const d = fake.st.sitzungen[nr].d;
  assert.deepEqual([d.mode, d.line_items, d.customer_email], ['setup', undefined, 'fake-a@example.com'], 'nur Karte hinterlegen, kein Abo');
  assert.deepEqual(d.excluded_payment_method_types, { 0: 'klarna' });
  assert.match(d.custom_text.submit.message, /Handschrift Pro, 1 Jahr: gratis bis zum 17\. Januar 2027, dann einmal 24,99 €\. Keine Verlängerung/);
  const evt = fake.zahlen(nr);
  let s = await ruf('POST', '/abholen', { sitzung: nr });
  assert.deepEqual([s.art, s.plan, s.bis, s.momente, s.testFrei], ['test', 'jahr', '2027-01-17T12:00:00.000Z', ['testwoche'], false]);
  await melden(evt); // die Meldung kommt zusätzlich: nichts doppelt
  assert.deepEqual(fake.st.mails.map((m) => [m.subject, m.scheduled_at?.slice(0, 10)]), [['[Test] Noch 2 Tage testen', '2027-01-15'], ['[Test] Deine Testwoche läuft', undefined]]);
  assert.equal(Object.keys(fake.st.rechnungen).length, 1, 'eine Rechnung, auch wenn Meldung und Rückkehr zusammenfallen');
  assert.deepEqual([rechnung(fake).status, rechnung(fake).total, rechnung(fake).automatically_finalizes_at * 1000], ['draft', 2499, Date.parse('2027-01-17T12:00:00Z')]);
  await ruf('POST', '/gesehen', { name: 'testwoche' });

  t.jetzt += 5.5 * TAG;
  assert.deepEqual((await ruf('GET')).momente, ['erinnerung']);
  assert.deepEqual((await ruf('POST', '/gesehen', { name: 'erinnerung' })).momente, []);
  t.jetzt += 2 * TAG;
  assert.equal((await ruf('GET')).art, 'test', 'Abbuchung läuft noch: Pro bleibt an');
  await melden(fake.abbuchen());
  s = await ruf('GET');
  assert.deepEqual([s.art, s.bis, s.cent, s.bezahltAm?.slice(0, 10)], ['pro', '2028-01-17T12:00:00.000Z', 2499, '2027-01-18']);
  assert.equal(fake.abbuchen(), null, 'es gibt nichts mehr abzubuchen');
  t.jetzt = Date.parse('2028-01-18T12:00:00Z');
  assert.equal((await ruf('GET')).art, 'gratis', 'endet von selbst');
  // zweites Mal gibt es keine Testwoche mehr
  const d2 = fake.st.sitzungen[await kaufen('jahr')].d;
  assert.deepEqual([d2.mode, d2.adaptive_pricing], ['payment', { enabled: 'false' }]);
});
test('Meldung verloren: Der nächste Besuch fragt selbst nach', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  assert.equal((await ruf('GET')).art, 'test');
  t.jetzt += 7.2 * TAG;
  fake.abbuchen();
  assert.equal((await ruf('GET')).art, 'pro');
});
test('in der Testwoche gekündigt: bleibt bis zum Ende offen, es wird nichts abgebucht', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  const s = await ruf('POST', '/kuendigen', {});
  assert.deepEqual([s.art, s.gekuendigt], ['test', true]);
  assert.equal(fake.abbuchen(), null);
  assert.ok(fake.st.mails.find((m) => /Noch 2 Tage/.test(m.subject)).zurueck, 'Erinnerung zurückgezogen');
  assert.match(fake.st.mails.at(-1).subject, /Gekündigt/);
  t.jetzt += 6.9 * TAG;
  assert.deepEqual([(await ruf('GET')).art, (await ruf('GET')).momente], ['test', ['testwoche']]);
  t.jetzt += 0.2 * TAG;
  assert.equal((await ruf('GET')).art, 'gratis');
});
test('Kündigen scheitert bei Stripe: nicht als gekündigt zeigen', async () => {
  const { ruf, fake, kaufen } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  fake.st.kaputt = /DELETE invoices/;
  assert.equal((await ruf('POST', '/kuendigen', {})).status, 503);
  fake.st.kaputt = null;
  assert.equal((await ruf('GET')).gekuendigt, false);
});
test('Abbuchung klappt nicht: Pro aus, sagen warum, kein weiterer Versuch', async () => {
  const { ruf, fake, kaufen, melden, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  t.jetzt += 7.1 * TAG;
  await melden(fake.abbuchen(false));
  const s = await ruf('GET');
  assert.deepEqual([s.art, s.problem], ['gratis', true]);
  assert.equal(Object.values(fake.st.rechnungen).at(-1).status, 'void');
  const nr = await kaufen('monat');
  fake.zahlen(nr);
  assert.deepEqual([(await ruf('GET')).art, (await ruf('GET')).problem], ['pro', false]);
});
test('30 Tage und Für immer: einzelne Zahlung; läuft Pro noch, kommt die Zeit hintendran', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('monat'));
  let s = await ruf('GET');
  assert.deepEqual([s.art, s.cent, s.bis, s.momente], ['pro', 499, '2027-02-09T12:00:00.000Z', ['main']]);
  t.jetzt += 10 * TAG;
  fake.zahlen(await kaufen('jahr'));
  s = await ruf('GET');
  assert.equal(s.bis, '2028-02-09T12:00:00.000Z');
  fake.zahlen(await kaufen('immer'));
  s = await ruf('GET');
  assert.deepEqual([s.plan, s.bis], ['immer', null]);
  assert.equal((await ruf('POST', '/kasse', { plan: 'jahr', sofort: true })).status, 409);
  assert.equal((await ruf('POST', '/kuendigen', {})).status, 409);
});
test('Testwoche und dann Für immer: Das Abo ist weg, nichts doppelt', async () => {
  const { ruf, fake, kaufen } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  assert.equal((await ruf('POST', '/kasse', { plan: 'monat', sofort: true })).status, 409);
  fake.zahlen(await kaufen('immer'));
  assert.equal((await ruf('GET')).plan, 'immer');
  assert.deepEqual(fake.st.rechnungen, {}, 'vorgemerkte Abbuchung gelöscht');
});
test('Widerruf: Geld zurück, Stand wie vorher, nur einmal und nur 14 Tage', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('immer'));
  await ruf('GET');
  t.jetzt += 13 * TAG;
  const s = await ruf('POST', '/widerrufen', {});
  assert.deepEqual([s.art, fake.st.zurueck.length], ['gratis', 1]);
  assert.match(fake.st.mails.at(-1).text, /49,99 € auf demselben Weg zurück/);
  assert.equal((await ruf('POST', '/widerrufen', {})).status, 409);
  fake.zahlen(await kaufen('monat'));
  assert.ok((await ruf('GET')).widerrufBis);
  t.jetzt += 14 * TAG;
  assert.equal((await ruf('GET')).widerrufBis, null);
  assert.equal((await ruf('POST', '/widerrufen', {})).status, 409);
  assert.equal(fake.st.zurueck.length, 1);
});
test('Widerruf nach der Abbuchung, noch in den 14 Tagen seit der Bestellung', async () => {
  const { ruf, fake, kaufen, melden, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  t.jetzt += 7.1 * TAG;
  await melden(fake.abbuchen());
  t.jetzt += 2 * TAG;
  assert.equal((await ruf('POST', '/widerrufen', {})).art, 'gratis');
  assert.equal(fake.st.zurueck.length, 1);
});
test('Rückzahlung im Stripe-Dashboard: Pro geht aus', async () => {
  const { ruf, fake, kaufen, melden } = aufbau();
  const nr = await kaufen('immer');
  fake.zahlen(nr);
  await ruf('GET');
  await melden(fake.ereignis('charge.refunded', { refunded: true, payment_intent: fake.st.sitzungen[nr].payment_intent }));
  assert.equal((await ruf('GET')).art, 'gratis');
});
test('Überweisung: wartet, geht an, sobald das Geld da ist', async () => {
  const { ruf, fake, kaufen, melden } = aufbau();
  const nr = await kaufen('monat');
  await melden(fake.zahlen(nr, { spaeter: true }));
  let s = await ruf('GET');
  assert.deepEqual([s.art, s.wartet], ['gratis', true]);
  assert.equal((await ruf('POST', '/kasse', { plan: 'monat', sofort: true })).status, 409);
  await melden(fake.geldDa(nr));
  s = await ruf('GET');
  assert.deepEqual([s.art, s.wartet], ['pro', false]);
});
test('Kasse: dieselbe offene Seite wird wieder benutzt, eine andere geschlossen; ohne Häkchen geht nichts', async () => {
  const { ruf, fake, kaufen } = aufbau();
  assert.equal((await ruf('POST', '/kasse', { plan: 'jahr' })).error, 'sofort');
  assert.equal((await ruf('POST', '/kasse', { plan: 'toString', sofort: true })).error, 'plan');
  const a = await kaufen('jahr');
  assert.equal(await kaufen('jahr'), a);
  const b = await kaufen('immer');
  assert.notEqual(a, b);
  assert.equal(fake.st.sitzungen[a].status, 'expired');
  assert.equal(fake.st.hooks.length, 1, 'Meldungen nur einmal eingerichtet');
  assert.equal(fake.st.hooks[0].url, `${SITE}/api/pro/stripe`);
});
test('jemand anders zahlt über den Link: Pro bekommt das Konto, das bestellt hat', async () => {
  const { ruf, fake, melden, kaufen } = aufbau();
  const nr = await kaufen('immer', { teilen: true });
  const d = fake.st.sitzungen[nr].d;
  assert.deepEqual([d.customer_email, d.success_url], [undefined, `${SITE}/pro-danke`]);
  await melden(fake.zahlen(nr));
  assert.deepEqual((await ruf('GET')).momente, ['main']);
  // fremdes Konto holt die Sitzung ab: bekommt nichts
  assert.equal((await ruf('POST', '/abholen', { sitzung: nr }, 'fake-b')).art, 'gratis');
});
test('Kunde bei Stripe gelöscht: Kauf geht trotzdem', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('monat'));
  await ruf('GET');
  t.jetzt += 31 * TAG;
  fake.st.kunden.clear();
  fake.zahlen(await kaufen('monat'));
  assert.equal((await ruf('GET')).art, 'pro');
});
test('erfundene Meldungen bewirken nichts', async () => {
  const { melden, ruf } = aufbau();
  await ruf('GET');
  assert.equal((await melden('evt_erfunden1')).status, 400);
  assert.equal((await melden('../refunds')).status, 400);
  assert.equal((await ruf('GET')).art, 'gratis');
});
test('echter Schlüssel auf der Testseite und fehlender Schlüssel: keine Kasse, der Rest läuft', async () => {
  for (const key of ['sk_live_abc', undefined]) {
    const { ruf } = aufbau({ STRIPE_SECRET_KEY: key });
    assert.deepEqual([(await ruf('GET')).status, (await ruf('GET')).kasse], [200, null]);
    assert.equal((await ruf('POST', '/kasse', { plan: 'jahr', sofort: true })).error, 'not_configured');
  }
});
test('altes Konto: ein Monat geschenkt, danach halber Preis ohne Testwoche', async () => {
  const { ruf, fake, kaufen, t } = aufbau({ PRO_ALT_VOR: '2027-01-05' });
  fake.st.erstellt['fake-alt'] = '2026-11-01T00:00:00Z';
  let s = await ruf('GET', '', undefined, 'fake-alt');
  assert.deepEqual([s.art, s.geschenk, s.og, s.momente], ['pro', true, true, ['geschenk']]);
  const d = fake.st.sitzungen[await kaufen('jahr', {}, 'fake-alt')].d;
  assert.deepEqual([d.mode, d.line_items[0].price_data.unit_amount], ['payment', '1249']);
  t.jetzt += 31 * TAG;
  s = await ruf('GET', '', undefined, 'fake-alt');
  assert.deepEqual([s.art, s.og], ['gratis', true]);
  assert.equal((await ruf('GET', '', undefined, 'fake-neu')).og, false);
});
test('Konto gelöscht: Testwoche bei Stripe beendet, Stand weg', async () => {
  const { ruf, fake, kaufen, env } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  await ruf('DELETE');
  assert.deepEqual(fake.st.rechnungen, {}, 'vorgemerkte Abbuchung gelöscht');
  const s = await ruf('GET');
  assert.deepEqual([s.art, s.testFrei], ['gratis', false], 'keine neue Testwoche durch Löschen');
  const z = (await env.DB.prepare('select * from pro_konten').all()).results[0];
  assert.deepEqual([z.mail, z.kunde, z.abo, z.sitzung], [null, null, null, null]);
});
test('ChatGPT: nur mit Pro anlegen; läuft Pro ab, schreibt der Chat nicht mehr', async () => {
  const { ruf, fake, kaufen, env, t } = aufbau();
  const chat = async (methode, body) => (await handleChat(new Request(`${SITE}/api/chat`, { method: methode, headers: { authorization: 'Bearer fake-a' }, body }), env, fake.fetch));
  const schrift = JSON.stringify({ font: { g: { a: [[[0, 0, 10, 10]]] } } });
  assert.equal((await chat('PUT', schrift)).status, 402);
  t.jetzt = Date.now(); // chatKonto rechnet mit der echten Uhr
  await ruf('GET');
  fake.zahlen(await kaufen('monat'));
  await ruf('GET');
  const { code } = await (await chat('PUT', schrift)).json();
  assert.equal(await chatErlaubt(env, code), true);
  await ruf('POST', '/widerrufen', {});
  assert.equal(await chatErlaubt(env, code), false);
  assert.equal(await chatErlaubt(env, 'unbekannt'), true);
  assert.equal(await chatErlaubt({ ...env, PRO: undefined }, code), true, 'Pro aus: alle dürfen');
});
test('Kleinkram: Formular und Mails', () => {
  assert.equal(decodeURIComponent(form({ a: { b: [{ c: 1 }] }, x: null, y: false }).toString()), 'a[b][0][c]=1&y=false');
  for (const sprache of ['de', 'en']) for (const art of ['test', 'gekauft', 'erinnerung', 'gekuendigt', 'widerrufen', 'fehlgeschlagen']) {
    const m = mail(art, { sprache, plan: 'jahr', cent: 2499, bis: 1.8e12, jetzt: 1.8e12, widerruf: 1.8e12, bestellt: 1.8e12 });
    assert.doesNotMatch([m.betreff, ...m.text].join(' '), /undefined|NaN|null/, art);
  }
});

test('Kündigen, während Stripe gerade abbucht: Das bezahlte Jahr geht nicht verloren', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  t.jetzt += 7 * TAG; // genau am Ende der Testwoche, die Meldung ist noch unterwegs
  fake.abbuchen();
  assert.equal((await ruf('POST', '/kuendigen', {})).status, 503);
  t.jetzt += 1000;
  const s = await ruf('POST', '/kuendigen', {});
  assert.deepEqual([s.art, s.cent, s.gekuendigt, s.bis], ['pro', 2499, true, '2028-01-17T12:00:00.000Z']);
});
test('geschickter Link: ganze Testwoche, auch wenn erst am nächsten Tag jemand die Karte hinterlegt', async () => {
  const { ruf, fake, kaufen, melden, t } = aufbau();
  const nr = await kaufen('jahr', { teilen: true });
  assert.match(fake.st.sitzungen[nr].d.custom_text.submit.message, /gratis bis zum 18\. Januar 2027/);
  t.jetzt += 0.9 * TAG;
  await melden(fake.zahlen(nr));
  assert.equal((await ruf('GET')).bis, '2027-01-18T12:00:00.000Z');
});
test('zwei Meldungen gleichzeitig, und ein Fehler mitten beim Buchen: nie eine Zahlung ohne Pro', async () => {
  const { ruf, fake, melden, kaufen, env } = aufbau();
  const nr = await kaufen('immer');
  const evt = fake.zahlen(nr);
  const batch = env.DB.batch;
  env.DB.batch = async () => { throw new Error('D1 weg'); };
  assert.equal((await melden(evt)).status, 503, 'Stripe versucht es dann noch einmal');
  assert.equal((await env.DB.prepare('select * from pro_zahlungen').all()).results.length, 0);
  env.DB.batch = batch;
  const alle = await Promise.all([melden(evt), ruf('POST', '/abholen', { sitzung: nr }), melden(evt)]);
  assert.deepEqual([alle[0].status, alle[1].art, alle[2].status], [200, 'pro', 200]);
  assert.equal((await env.DB.prepare('select * from pro_zahlungen').all()).results.length, 1);
  assert.equal(fake.st.mails.length, 1, 'eine Mail');
});
test('Widerruf: Bestätigung nennt Vertrag, Konto, Name, Datum und Uhrzeit (§ 356a BGB)', async () => {
  const { ruf, fake, melden, kaufen, t } = aufbau();
  await melden(fake.zahlen(await kaufen('immer')));
  assert.match(fake.st.mails[0].text, /Widerrufsbelehrung[\s\S]*binnen vierzehn Tagen[\s\S]*Muster-Widerrufsformular/, 'Belehrung steht in der Bestellbestätigung');
  t.jetzt += TAG;
  await ruf('POST', '/widerrufen', { name: '  Kim \n Test ' });
  assert.match(fake.st.mails[1].text, /am 11\. Januar 2027 um 13:00 Uhr[\s\S]*für immer, bestellt am 10\. Januar 2027\. Konto: fake-a@example\.com\. Name: Kim Test\./i);
  assert.match(fake.st.mails[1].text, /49,99 €/);
});
test('Widerrufsbelehrung: Seite und Mail haben denselben Wortlaut', () => {
  const seite = readFileSync(new URL('../pro-bedingungen.html', import.meta.url), 'utf8').replace(/<[^>]+>/g, '');
  for (const satz of [...BELEHRUNG(VERKAEUFER), ...FORMULAR(VERKAEUFER)]) assert.ok(seite.includes(satz), satz.slice(0, 60));
});

// ------------------------------------------------------------------ Testseite ohne Stripe-Schlüssel (scripts/pro-links.mjs)
function ohneSchluessel(mehr = {}) {
  const a = aufbau({ STRIPE_SECRET_KEY: undefined, RESEND_API_KEY: undefined, STRIPE_MELDUNG: 'whsec_test', PRO_WARTEN: 0, ...mehr });
  let n = 0;
  /** So schickt Stripe die Meldung selbst: ganzer Inhalt, mit Unterschrift */
  a.post = async (type, object, { key = 'whsec_test', alt = 0, livemode = false } = {}) => {
    const sek = Math.floor(a.t.jetzt / 1000);
    const text = JSON.stringify({ id: `evt_links${++n}`, object: 'event', type, created: sek, livemode, data: { object } });
    const v1 = createHmac('sha256', key).update(`${sek - alt}.${text}`).digest('hex');
    return (await handlePro(new Request(`${SITE}/api/pro/stripe`, { method: 'POST', headers: { 'stripe-signature': `t=${sek - alt},v1=${v1},v0=abc` }, body: text }), a.env, a.fake.fetch, a.t.jetzt)).status;
  };
  /** Bestellen und über den Link bezahlen */
  a.bezahlt = async (plan, teilen, wer) => {
    const k = await a.ruf('POST', '/kasse', { plan, sofort: true, teilen }, wer);
    assert.equal(k.status, 200, k.message);
    const url = new URL(k.url);
    const abo = /awo0[04]$/.test(url.pathname);
    const cent = { jahr: 2499, monat: 499, immer: 4999 }[plan];
    return { url, sitzung: { id: `cs_test_links${++n}`, object: 'checkout.session', mode: abo ? 'subscription' : 'payment', status: 'complete', payment_status: abo ? 'no_payment_required' : 'paid', client_reference_id: url.searchParams.get('client_reference_id'), metadata: { plan, ...(teilen ? { teilen: '1' } : {}) }, customer: 'cus_links', amount_total: abo ? 0 : cent, subscription: abo ? `sub_links${n}` : null, payment_intent: abo ? null : `pi_links${n}` } };
  };
  return a;
}
test('ohne Schlüssel: nur mit Meldungs-Geheimnis, nie mit echtem Geld', async () => {
  for (const mehr of [{ STRIPE_MELDUNG: undefined }, { STRIPE_MELDUNG: 'quatsch!' }, { PRO_GELD: 'echt' }]) {
    const { ruf, post } = ohneSchluessel(mehr);
    assert.equal((await ruf('GET')).kasse, null);
    assert.equal((await ruf('POST', '/kasse', { plan: 'jahr', sofort: true })).error, 'not_configured');
    assert.equal(await post('invoice.paid', { id: 'in_1' }), 503);
  }
  assert.equal((await ohneSchluessel().ruf('GET')).kasse, 'test');
});
test('ohne Schlüssel: Testwoche, Abbuchung, Erinnerung genau einmal; keine Anfrage an die API von Stripe', async () => {
  const briefe = [];
  const { ruf, post, bezahlt, t, fake, env } = ohneSchluessel({ EMAIL: { send: async (m) => void briefe.push(m) } });
  const { url, sitzung } = await bezahlt('jahr');
  assert.deepEqual([url.host, url.searchParams.get('locale'), url.searchParams.get('prefilled_email')], ['buy.stripe.com', 'de', 'fake-a@example.com']);
  assert.equal((await ruf('POST', '/abholen', { sitzung: sitzung.id })).art, 'gratis', 'Meldung noch nicht da');
  assert.equal(await post('checkout.session.completed', sitzung), 200);
  let s = await ruf('POST', '/abholen', { sitzung: sitzung.id });
  assert.deepEqual([s.art, s.plan, s.bis, s.cent, s.momente, s.testFrei], ['test', 'jahr', '2027-01-17T12:00:00.000Z', 2499, ['testwoche'], false]);
  const rechnung = (cent) => ({ id: `in_${cent}`, status: 'paid', amount_paid: cent, parent: { subscription_details: { subscription: sitzung.subscription } } });
  await post('invoice.paid', rechnung(0));
  assert.equal((await ruf('GET')).art, 'test', 'die 0-€-Rechnung zum Start ist keine Zahlung');
  await erinnern(env, fake.fetch, t.jetzt);
  t.jetzt += 5.2 * TAG;
  await Promise.all([erinnern(env, fake.fetch, t.jetzt), erinnern(env, fake.fetch, t.jetzt)]);
  await erinnern(env, fake.fetch, t.jetzt);
  assert.deepEqual(briefe.map((b) => b.subject), ['[Test] Deine Testwoche läuft', '[Test] Noch 2 Tage testen']);
  assert.deepEqual([briefe[0].to, briefe[0].from.email], ['fake-a@example.com', 'pro@deinehandschrift.com']);
  t.jetzt += 1.9 * TAG;
  await post('invoice.paid', rechnung(2499));
  await post('invoice.paid', rechnung(2499));
  s = await ruf('GET');
  assert.deepEqual([s.art, s.bis, s.cent], ['pro', '2028-01-17T12:00:00.000Z', 2499]);
  assert.deepEqual(fake.st.anfragen, []);
});
test('ohne Schlüssel: kündigen, für immer kaufen, widerrufen, Abbuchung geplatzt', async () => {
  const { ruf, post, bezahlt, t, fake } = ohneSchluessel();
  const a = await bezahlt('jahr');
  await post('checkout.session.completed', a.sitzung);
  assert.equal((await ruf('POST', '/kuendigen', {})).gekuendigt, true);
  t.jetzt += 8 * TAG;
  await post('invoice.paid', { id: 'in_spaet', status: 'paid', amount_paid: 2499, parent: { subscription_details: { subscription: a.sitzung.subscription } } });
  assert.equal((await ruf('GET')).art, 'gratis', 'gekündigt bleibt gekündigt, auch wenn das Testabo bei Stripe weiterläuft');
  const b = await bezahlt('immer', true);
  assert.equal(b.url.searchParams.get('prefilled_email'), null, 'dort zahlt jemand anders');
  await post('checkout.session.completed', b.sitzung);
  assert.deepEqual([(await ruf('GET')).plan, (await ruf('POST', '/kasse', { plan: 'immer', sofort: true })).status], ['immer', 409]);
  assert.equal((await ruf('POST', '/widerrufen', {})).art, 'gratis');
  await post('charge.refunded', { refunded: true, payment_intent: b.sitzung.payment_intent });
  const c = await bezahlt('jahr', false, 'fake-c');
  await post('checkout.session.completed', c.sitzung);
  t.jetzt += 7 * TAG;
  await post('invoice.payment_failed', { id: 'in_c', status: 'open', attempted: true, parent: { subscription_details: { subscription: c.sitzung.subscription } } });
  const s = await ruf('GET', '', undefined, 'fake-c');
  assert.deepEqual([s.art, s.problem], ['gratis', true]);
  assert.deepEqual(fake.st.anfragen, []);
});
test('ohne Schlüssel: falsche, alte und echte Meldungen bewirken nichts', async () => {
  const { ruf, post, bezahlt, env, fake, t } = ohneSchluessel();
  const { sitzung } = await bezahlt('immer');
  assert.equal(await post('checkout.session.completed', sitzung, { key: 'whsec_falsch' }), 400);
  assert.equal(await post('checkout.session.completed', sitzung, { alt: 301 }), 400);
  assert.equal(await post('checkout.session.completed', sitzung, { livemode: true }), 400);
  for (const kopf of ['', 't=1', `t=${Math.floor(t.jetzt / 1000)}`, `t=${Math.floor(t.jetzt / 1000)},v1=zz`]) {
    const r = await handlePro(new Request(`${SITE}/api/pro/stripe`, { method: 'POST', headers: { 'stripe-signature': kopf }, body: JSON.stringify({ id: 'evt_12345', livemode: false, created: 1, type: 'checkout.session.completed', data: { object: sitzung } }) }), env, fake.fetch, t.jetzt);
    assert.equal(r.status, 400, kopf);
  }
  assert.equal((await ruf('GET')).art, 'gratis');
  assert.equal(await post('checkout.session.completed', { ...sitzung, client_reference_id: 'gibt es nicht' }), 200);
  assert.equal((await ruf('GET')).art, 'gratis');
});

// ------------------------------------------------------------------ Codes (scripts/pro-codes.mjs)
/** Anfrage der Zentrale */
function zentraleVon({ env, fake, t }) {
  return async (methode, daten, token = ZENTRALE) => {
    const r = await handlePro(new Request(`${SITE}/api/pro/codes`, { method: methode, headers: { authorization: `Bearer ${token}` }, body: daten && JSON.stringify(daten) }), env, fake.fetch, t.jetzt);
    return { status: r.status, ...(await r.json()) };
  };
}
test('Codes anlegen: nur die Zentrale, mit Prüfung, Liste und Abschalten', async () => {
  const a = aufbau();
  const z = zentraleVon(a);
  assert.equal((await z('GET', undefined, 'eine-fremde-sitzung-1')).status, 401);
  assert.equal((await z('POST', { art: 'gratis', plan: 'immer' }, 'fake-a')).status, 401, 'ein normales Konto darf das nicht');
  for (const falsch of [{}, { art: 'gratis', plan: 'ewig' }, { art: 'rabatt', prozent: 100 }, { art: 'rabatt', prozent: 12.5 }, { art: 'gratis', plan: 'jahr', max: 0 }, { art: 'gratis', plan: 'jahr', code: 'ÄÖÜ!' }, { art: 'gratis', plan: 'jahr', bis: '2020-01-01' }]) assert.equal((await z('POST', falsch)).status, 400, JSON.stringify(falsch));
  assert.equal((await z('POST', { code: ' freunde–26 ', art: 'gratis', plan: 'immer', max: 20, notiz: 'Freunde' })).code.code, 'FREUNDE-26');
  assert.equal((await z('POST', { code: 'Freunde-26', art: 'rabatt', prozent: 20 })).status, 409);
  const zufall = await z('POST', { art: 'rabatt', prozent: 20 });
  assert.match(zufall.code.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  const { codes } = await z('GET');
  assert.deepEqual(codes.map((c) => [c.art, c.max, c.benutzt, c.an]).sort(), [['gratis', 20, 0, true], ['rabatt', null, 0, true]]);
  assert.equal((await z('PATCH', { code: 'FREUNDE-26', an: false })).status, 200);
  assert.equal((await a.ruf('POST', '/code', { code: 'FREUNDE-26' })).error, 'vorbei');
  assert.equal((await z('PATCH', { code: 'GIBTSNICHT', an: true })).status, 404);
});
test('Gratis-Code: Pro für immer ohne Karte, je Konto einmal, höchstens so oft wie erlaubt', async () => {
  const a = aufbau();
  const { ruf, fake } = a;
  await zentraleVon(a)('POST', { code: 'FREUNDE', art: 'gratis', plan: 'immer', max: 2 });
  assert.equal((await ruf('POST', '/code', { code: 'FREUND' })).status, 404);
  const s = await ruf('POST', '/code', { code: ' freunde ' });
  assert.deepEqual([s.art, s.plan, s.bis, s.geschenk, s.widerrufBis, s.momente], ['pro', 'immer', null, true, null, ['main']]);
  assert.equal((await ruf('POST', '/code', { code: 'FREUNDE' })).error, 'schon');
  assert.equal((await ruf('POST', '/kasse', { plan: 'jahr', sofort: true })).error, 'schon', 'nichts mehr zu kaufen');
  assert.equal((await ruf('POST', '/kuendigen')).status, 409);
  const beide = await Promise.all(['fake-b', 'fake-c'].map((w) => ruf('POST', '/code', { code: 'FREUNDE' }, w)));
  assert.deepEqual(beide.map((r) => r.status).sort(), [200, 410], 'der letzte Platz geht nur einmal weg');
  const verlierer = ['fake-b', 'fake-c'][beide.findIndex((r) => r.status === 410)];
  assert.equal((await ruf('GET', '', undefined, verlierer)).art, 'gratis');
  assert.equal(Object.keys(fake.st.sitzungen).length, 0, 'ganz ohne Stripe');
});
test('Gratis-Code mitten in der Testwoche: Es wird nie etwas abgebucht', async () => {
  const a = aufbau();
  const { ruf, fake, kaufen, t } = a;
  await zentraleVon(a)('POST', { code: 'GRATIS30', art: 'gratis', plan: 'monat' });
  const nr = await kaufen('jahr');
  fake.zahlen(nr);
  assert.equal((await ruf('POST', '/abholen', { sitzung: nr })).art, 'test');
  assert.ok(rechnung(fake));
  const s = await ruf('POST', '/code', { code: 'GRATIS30' });
  assert.deepEqual([s.art, s.plan, Date.parse(s.bis), s.cent], ['pro', 'monat', t.jetzt + 30 * TAG, null]);
  assert.equal(rechnung(fake), undefined, 'vorgemerkte Rechnung ist gelöscht');
  t.jetzt += 31 * TAG;
  assert.equal((await ruf('GET')).art, 'gratis', 'endet von selbst');
});
test('Gratis-Code auf ein gekauftes Jahr: Zeit kommt dazu, Widerruf geht weiter und lässt das Geschenk stehen', async () => {
  const a = aufbau();
  const { ruf, fake, kaufen, t } = a;
  await zentraleVon(a)('POST', { code: 'PLUS30', art: 'gratis', plan: 'monat' });
  const nr = await kaufen('monat');
  fake.zahlen(nr);
  const vorher = await ruf('POST', '/abholen', { sitzung: nr });
  const s = await ruf('POST', '/code', { code: 'PLUS30' });
  assert.deepEqual([Date.parse(s.bis) - Date.parse(vorher.bis), s.cent, s.geschenk], [30 * TAG, 499, false]);
  assert.ok(s.widerrufBis);
  const w = await ruf('POST', '/widerrufen');
  assert.deepEqual([w.art, w.geschenk, Date.parse(w.bis)], ['pro', true, t.jetzt + 30 * TAG]);
});
test('Rabatt-Code: kleinerer Preis bei Stripe, auch nach der Testwoche, und nach einer Bestellung verbraucht', async () => {
  const a = aufbau();
  const { ruf, fake, kaufen } = a;
  const z = zentraleVon(a);
  await z('POST', { code: 'MINUS20', art: 'rabatt', prozent: 20, max: 1 });
  assert.deepEqual((await ruf('POST', '/code', { code: 'minus20' })).rabatt, { code: 'MINUS20', prozent: 20 });
  assert.equal((await ruf('POST', '/code', { code: 'minus20' })).status, 200, 'noch einmal eingeben schadet nicht');
  assert.equal((await ruf('POST', '/code', { code: 'MINUS20' }, 'fake-b')).error, 'leer');
  const nr = await kaufen('jahr');
  assert.match(fake.st.sitzungen[nr].d.custom_text.submit.message, /einmal 19,99 €/);
  await z('PATCH', { code: 'MINUS20', an: false }); // nach der Bestellung abgeschaltet: Der Preis von der Bestellung gilt
  fake.zahlen(nr);
  const s = await ruf('POST', '/abholen', { sitzung: nr });
  assert.deepEqual([s.art, s.cent, s.rabatt], ['test', 1999, null]);
  assert.equal(rechnung(fake).total, 1999);
  const b = await kaufen('immer');
  assert.equal(fake.st.sitzungen[b].d.line_items[0].price_data.unit_amount, '4999', 'nur einmal');
});
test('Codes: nur wenige Versuche, und Rabatt nicht über die festen Bezahl-Links der Testseite', async () => {
  const a = aufbau({ STRIPE_SECRET_KEY: undefined, STRIPE_MELDUNG: 'whsec_test', CONTACT_LIMIT: { n: 0, async limit() { return { success: ++this.n <= 2 }; } } });
  await zentraleVon(a)('POST', { code: 'MINUS50', art: 'rabatt', prozent: 50 });
  await a.ruf('POST', '/code', { code: 'MINUS50' });
  assert.equal((await a.ruf('POST', '/kasse', { plan: 'monat', sofort: true })).error, 'rabatt');
  assert.equal((await a.ruf('POST', '/code', { code: 'RATE-1' })).status, 404);
  assert.equal((await a.ruf('POST', '/code', { code: 'RATE-2' })).status, 429);
});
