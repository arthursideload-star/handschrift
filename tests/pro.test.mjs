// Pro: Rechnung (js/pro-stand.js), Anlässe (js/pro-anlaesse.js) und: ausgeliefert wird es ausgeschaltet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PRO_AN, SZENEN_AN, darfVorschau, proAn, szenenAn } from '../js/pro-schalter.js';
import { LEER, aktuell, euro, istPro, kasse, preis, tageBis, uebrig } from '../js/pro-stand.js';
import { anlassNachExport } from '../js/pro-anlaesse.js';
import { WERTE, fuellen } from '../js/szene.js';

test('ausgeschaltet: Schalter aus, keine Vorschau auf der echten Seite', () => {
  assert.deepEqual([PRO_AN, SZENEN_AN, proAn(), szenenAn()], [false, false, false, false]);
  for (const h of ['deinehandschrift.com', 'www.deinehandschrift.com', 'arthursideload-star.github.io', 'nottest.de', '']) assert.equal(darfVorschau(h), false, h);
  assert.equal(darfVorschau('test.deinehandschrift.com'), true);
});
test('ohne Vorschau lässt sich nichts bestellen', async () => {
  await assert.rejects(kasse.bestellen({ plan: 'jahr', zahlart: 'Karte' }), /noch nicht eingerichtet/);
});
test('Preise, alte Konten die Hälfte', () => {
  assert.deepEqual(['monat', 'jahr', 'immer'].map((p) => euro(preis(p))), ['4,99 €', '24,99 €', '49,99 €']);
  assert.deepEqual(['monat', 'jahr', 'immer'].map((p) => euro(preis(p, true))), ['2,49 €', '12,49 €', '24,99 €']);
});
test('Limit gilt im Monat und füllt sich am Ersten', () => {
  const voll = { ...LEER, zahl: { monat: '2027-01', exporte: 5, fotos: 1 } };
  const jan = aktuell(voll, new Date(2027, 0, 31));
  assert.deepEqual([uebrig(jan, 'exporte'), uebrig(jan, 'fotos')], [0, 2]);
  const feb = aktuell(voll, new Date(2027, 1, 1));
  assert.deepEqual([uebrig(feb, 'exporte'), feb.vormonat.exporte], [5, 5]);
});
test('Testwoche: wird zum Jahr, gekündigt endet sie ohne Zahlung', () => {
  const s = { ...LEER, art: 'test', plan: 'jahr', bis: '2027-01-08T12:00:00Z' };
  assert.equal(tageBis(s, new Date('2027-01-06T13:00:00Z')), 2);
  const danach = new Date('2027-01-09T12:00:00Z');
  const jahr = aktuell(s, danach);
  assert.deepEqual([jahr.art, jahr.bis.slice(0, 10)], ['pro', '2028-01-08']);
  const weg = aktuell({ ...s, gekuendigt: true }, danach);
  assert.deepEqual([weg.art, weg.bezahltAm, istPro(weg)], ['gratis', null, false]);
});
test('Pro endet von selbst, für immer bleibt', () => {
  const spaeter = new Date('2040-01-01');
  assert.equal(istPro(aktuell({ ...LEER, art: 'pro', plan: 'jahr', bis: '2027-12-30T00:00:00Z' }, spaeter)), false);
  assert.equal(istPro(aktuell({ ...LEER, art: 'pro', plan: 'immer' }, spaeter)), true);
  assert.equal(istPro({ ...LEER, art: 'pro', wartet: true }), false);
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
