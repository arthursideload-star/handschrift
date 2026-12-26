// Vom Zeichnen zum Export (js/ausgabe.js, js/editor.js, js/formen.js, js/nachher.js): node --test tests/export.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { inkOf, listChars, canvasBlob } from '../js/ausgabe.js';
import { stepsFor } from '../js/editor.js';
import { GROUPS, ALL_CHARS } from '../js/charset.js';
import { shareLink, readLink, LINK_LIMIT } from '../js/formen.js';
import { shouldTipHome } from '../js/nachher.js';

test('Fehlende Zeichen: ergänzen macht normale Tinte daraus, Lücken lassen sie weg', () => {
  const own = Object.assign([0, 0, 1], { color: '#f00' });
  const pale = Object.assign([1, 1, 1], { ghost: true, color: '#0f0' });
  assert.deepEqual(inkOf([own, pale], 'gaps'), [own]);
  const all = inkOf([own, pale], 'sample');
  assert.equal(all.length, 2);
  assert.ok(all.every((s) => !s.ghost), 'in der Datei steht nichts Blasses');
  assert.equal(all[1].color, '#0f0');
  assert.equal(pale.ghost, true, 'die Vorschau bleibt blass');
  const same = [own];
  assert.equal(inkOf(same, 'sample'), same);
});

test('Liste fehlender Zeichen bleibt kurz', () => {
  assert.equal(listChars(['a', 'b']), 'a  b');
  assert.match(listChars([...'abcdefghijklmnopqr']), /… \+4$/);
});

test('Bild ohne Speicher (toBlob liefert null): Fehler statt leerer Datei, Leinwand wird frei', async () => {
  const canvas = { width: 10, height: 10, toBlob: (ok) => ok(null) };
  await assert.rejects(canvasBlob(canvas), /Speicher voll/);
  assert.equal(canvas.width, 0);
});

test('Reihenfolge beim Zeichnen: alle Zeichen genau einmal, Häufiges vor Seltenem', () => {
  const steps = stepsFor(GROUPS);
  const order = steps.flatMap((s) => s.chars);
  assert.deepEqual([...order].sort(), [...ALL_CHARS].sort());
  assert.equal(steps[0].chars.join(''), 'DasitmenHdchrf');
  const at = (c) => order.indexOf(c);
  for (const often of ['ä', 'ü', '.', ',', '1', '0']) for (const rare of ['Q', 'Y', '~', '^', '{']) assert.ok(at(often) < at(rare), `${often} vor ${rare}`);
  // Schreibschrift: nur Buchstaben, keine leeren Schritte
  const cursive = stepsFor(GROUPS.slice(0, 3));
  assert.ok(cursive.every((s) => s.chars.length));
  assert.deepEqual(cursive.flatMap((s) => s.chars).sort(), GROUPS.slice(0, 3).flatMap((g) => [...g.chars]).sort());
});

test('An Freunde schicken: Link kommt unverändert an, zu lange Texte nicht', () => {
  const base = 'https://example.org/handschrift/';
  for (const [text, form] of [['Käse & „Brot“ 50% (a+b)\n2. Zeile', 'text'], ['# T\nA | B\n1 | 2', 'table'], ['- a\n  - b', 'mindmap'], ['1789: Sturm', 'timeline'], ['Merke: x', 'notes']]) {
    const url = new URL(shareLink(base, text, form));
    assert.deepEqual(readLink(url.hash), { text, form });
  }
  const invited = new URL(shareLink(`${base}?von=ab12cd`, 'Hi', 'text'));
  assert.equal(invited.search, '?von=ab12cd');
  assert.equal(shareLink(base, 'a'.repeat(LINK_LIMIT + 1), 'text'), null);
  assert.equal(shareLink(base, '€'.repeat(LINK_LIMIT), 'text'), null, 'auch kodiert nicht zu lang');
});

test('Home-Bildschirm: ab dem zweiten Export, einmal, nur auf Touch-Geräten und nicht in der installierten App', () => {
  const o = { count: 2, shown: false, touch: true, installed: false };
  assert.equal(shouldTipHome(o), true);
  assert.equal(shouldTipHome({ ...o, count: 1 }), false);
  assert.equal(shouldTipHome({ ...o, shown: true }), false);
  assert.equal(shouldTipHome({ ...o, touch: false }), false);
  assert.equal(shouldTipHome({ ...o, installed: true }), false);
});
