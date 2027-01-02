// Pro: Rechnung am Gerät (js/pro-stand.js), Anlässe (js/pro-anlaesse.js) und: auf der echten Seite ist es aus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PRO_AN, SZENEN_AN, proAn, szenenAn, testseite } from '../js/pro-schalter.js';
import { LEER, aktuell, euro, istPro, preis, uebrig } from '../js/pro-stand.js';
import { anlassNachExport } from '../js/pro-anlaesse.js';
import { WERTE, fuellen } from '../js/szene.js';

test('echte Seite: Szenen an, Pro aus. Testseite: beides an', () => {
  assert.deepEqual([PRO_AN, SZENEN_AN, proAn(), szenenAn()], [false, true, false, true]);
  for (const h of ['deinehandschrift.com', 'www.deinehandschrift.com', 'arthursideload-star.github.io', 'nottest.de', 'localhost', '']) assert.equal(testseite(h), false, h);
  assert.equal(testseite('test.deinehandschrift.com'), true);
});
test('Server: nur auf der Testseite an, dort ohne echtes Geld, keine Schlüssel im Repo', () => {
  const lies = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(lies('wrangler.jsonc'), /"PRO/);
  const t = lies('wrangler.test.jsonc');
  assert.match(t, /"PRO": "an"/);
  assert.doesNotMatch(t, /PRO_GELD"|[sr]k_(test|live)_\w|re_\w{8}/);
});
test('Preise, alte Konten die Hälfte', () => {
  assert.deepEqual(['monat', 'jahr', 'immer'].map((p) => euro(preis(p))), ['4,99 €', '24,99 €', '49,99 €']);
  assert.deepEqual(['monat', 'jahr', 'immer'].map((p) => euro(preis(p, true))), ['2,49 €', '12,49 €', '24,99 €']);
});
test('Limit gilt im Monat, füllt sich am Ersten und zählt mit, was der Server noch nicht weiß', () => {
  const s = { ...LEER, zahl: { monat: '2027-01', exporte: 3, fotos: 1 } };
  const offen = [{ was: 'exporte', id: 'a' }, { was: 'exporte', id: 'b' }];
  const jan = aktuell(s, offen, new Date(2027, 0, 31));
  assert.deepEqual([uebrig(jan, 'exporte'), uebrig(jan, 'fotos')], [0, 2]);
  assert.equal(uebrig(aktuell(s, [], new Date(2027, 1, 1)), 'exporte'), 5);
  assert.equal(s.zahl.exporte, 3, 'der gemerkte Stand bleibt, wie er ist');
});
test('ohne Internet: Pro endet von selbst, die Testwoche hat Luft für die Abbuchung, für immer bleibt', () => {
  const pro = (s, d) => istPro(aktuell({ ...LEER, ...s }, [], new Date(d)));
  const test_ = { art: 'test', plan: 'jahr', bis: '2027-01-08T12:00:00Z' };
  assert.deepEqual([pro(test_, '2027-01-09'), pro(test_, '2027-01-16'), pro({ ...test_, gekuendigt: true }, '2027-01-09')], [true, false, false]);
  assert.equal(pro({ art: 'pro', plan: 'jahr', bis: '2027-12-30T00:00:00Z' }, '2027-12-31'), false);
  assert.equal(pro({ art: 'pro', plan: 'immer' }, '2040-01-01'), true);
});
test('nach dem Export: erster nur bei neuen Konten, Marken nur einmal', () => {
  const a = (vorher, neu, jung = false, monat = 0) => { const r = anlassNachExport({ vorher, neu, jung, monat }); return r.zahl || r.szene; };
  assert.equal(a(null, 1, true, 1), 'ersterexport');
  assert.equal(a(null, 1, false), null);
  assert.equal(a(null, 1, true, 6), null, 'auf einem anderen Gerät schon exportiert');
  assert.deepEqual([a(9, 1), a(10, 1), a(8, 45), a(99, 1), a(100, 3)], [10, null, 50, 100, null]);
});
test('jede Szene: alle Platzhalter haben einen Wert, keine fremden Adressen', () => {
  const namen = readdirSync(new URL('../js/szenen/', import.meta.url)).map((f) => f.replace('.json', ''));
  assert.equal(namen.length, 13);
  for (const n of namen) {
    const d = JSON.parse(readFileSync(new URL(`../js/szenen/${n}.json`, import.meta.url), 'utf8'));
    assert.ok(d.dauer > 3000 && d.titel, n);
    const html = fuellen(d.html, WERTE[n]?.({}) || {});
    assert.doesNotMatch(html, /\{\{|undefined|NaN|on[a-z]+="|<script|src="http/, n);
  }
});
