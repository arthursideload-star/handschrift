// Server-Teil von Pro (scripts/pro-handler.mjs) gegen ein gespieltes Stripe: der ganze Weg vom Limit bis zum Widerruf.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { chatErlaubt, handlePro, monatVon } from '../scripts/pro-handler.mjs';
import { handleChat } from '../scripts/chat-handler.mjs';
import { form } from '../scripts/stripe.mjs';
import { mail } from '../scripts/pro-mails.mjs';
import { fakeStripe } from './fake-stripe.mjs';

const TAG = 86400e3;
const SITE = 'https://test.deinehandschrift.com';
function d1() {
  const db = new DatabaseSync(':memory:');
  const all = (sql, args) => ({ results: db.prepare(sql).all(...args) });
  return { prepare: (sql) => ({ run: async () => all(sql, []), all: async () => all(sql, []), bind: (...a) => ({ all: async () => all(sql, a), run: async () => all(sql, a) }) }) };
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
const abo = (fake) => Object.keys(fake.st.abos).at(-1);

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
  assert.deepEqual([d.mode, d.subscription_data.trial_period_days, d.line_items[0].price_data.unit_amount, d.customer_email], ['subscription', '7', '2499', 'fake-a@example.com']);
  assert.match(d.custom_text.submit.message, /Gratis bis zum 17\. Januar 2027, dann einmal 24,99 €\. Keine Verlängerung/);
  const evt = fake.zahlen(nr);
  let s = await ruf('POST', '/abholen', { sitzung: nr });
  assert.deepEqual([s.art, s.plan, s.bis, s.momente, s.testFrei], ['test', 'jahr', '2027-01-17T12:00:00.000Z', ['testwoche'], false]);
  await melden(evt); // die Meldung kommt zusätzlich: nichts doppelt
  assert.deepEqual(fake.st.mails.map((m) => [m.subject, m.scheduled_at?.slice(0, 10)]), [['[Test] Noch 2 Tage testen', '2027-01-15'], ['[Test] Deine Testwoche läuft', undefined]]);
  assert.equal(fake.st.abos[abo(fake)].cancel_at * 1000, Date.parse('2028-01-17T12:00:00Z'), 'Sicherung bei Stripe');
  await ruf('POST', '/gesehen', { name: 'testwoche' });

  t.jetzt += 5.5 * TAG;
  assert.deepEqual((await ruf('GET')).momente, ['erinnerung']);
  assert.deepEqual((await ruf('POST', '/gesehen', { name: 'erinnerung' })).momente, []);
  t.jetzt += 2 * TAG;
  assert.equal((await ruf('GET')).art, 'test', 'Abbuchung läuft noch: Pro bleibt an');
  await melden(fake.abbuchen(abo(fake)));
  s = await ruf('GET');
  assert.deepEqual([s.art, s.bis, s.cent, s.bezahltAm?.slice(0, 10)], ['pro', '2028-01-17T12:00:00.000Z', 2499, '2027-01-18']);
  assert.equal(fake.st.abos[abo(fake)].status, 'canceled', 'kann nie wieder abbuchen');
  t.jetzt = Date.parse('2028-01-18T12:00:00Z');
  assert.equal((await ruf('GET')).art, 'gratis', 'endet von selbst');
  // zweites Mal gibt es keine Testwoche mehr
  const d2 = fake.st.sitzungen[await kaufen('jahr')].d;
  assert.deepEqual([d2.mode, d2.subscription_data], ['payment', undefined]);
});
test('Meldung verloren: Der nächste Besuch fragt selbst nach', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  assert.equal((await ruf('GET')).art, 'test');
  t.jetzt += 7.2 * TAG;
  fake.abbuchen(abo(fake));
  assert.equal((await ruf('GET')).art, 'pro');
});
test('in der Testwoche gekündigt: bleibt bis zum Ende offen, es wird nichts abgebucht', async () => {
  const { ruf, fake, kaufen, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  const s = await ruf('POST', '/kuendigen', {});
  assert.deepEqual([s.art, s.gekuendigt], ['test', true]);
  assert.equal(fake.abbuchen(abo(fake)), null);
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
  fake.st.kaputt = /DELETE subscriptions/;
  assert.equal((await ruf('POST', '/kuendigen', {})).status, 503);
  fake.st.kaputt = null;
  assert.equal((await ruf('GET')).gekuendigt, false);
});
test('Abbuchung klappt nicht: Pro aus, sagen warum, kein weiterer Versuch', async () => {
  const { ruf, fake, kaufen, melden, t } = aufbau();
  fake.zahlen(await kaufen('jahr'));
  await ruf('GET');
  t.jetzt += 7.1 * TAG;
  await melden(fake.abbuchen(abo(fake), false));
  const s = await ruf('GET');
  assert.deepEqual([s.art, s.problem], ['gratis', true]);
  assert.equal(fake.st.abos[abo(fake)].status, 'canceled');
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
  assert.equal(fake.st.abos[abo(fake)].status, 'canceled');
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
  await melden(fake.abbuchen(abo(fake)));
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
  assert.equal(fake.st.abos[abo(fake)].status, 'canceled');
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
    const m = mail(art, { sprache, plan: 'jahr', cent: 2499, bis: 1.8e12, jetzt: 1.8e12, widerruf: 1.8e12 });
    assert.doesNotMatch([m.betreff, ...m.text].join(' '), /undefined|NaN|null/, art);
  }
});
