// Mehrere Blätter auf einmal: Antworten auf die Blätter verteilen (js/ws-blaetter.js), Screenshots zuschneiden (js/ws-scan.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assignAnswers, shareRoom, splitAnswers } from '../js/ws-blaetter.js';
import { screenshotCrop } from '../js/ws-scan.js';

const WASSER = 'Der Wasserkreislauf\nWasser verdunstet über dem Meer und steigt auf', VERBEN = 'Präsens Übungen\nErgänze die Verben in der richtigen Form';

test('Trennzeilen in allen üblichen Schreibweisen', () => {
  for (const [a, b] of [['=== 1 ===', '=== 2 ==='], ['=== 1: Wasser ===', '=== 2: Verben ==='], ['**=== Bild 1 ===**', '**=== Bild 2 ===**'], ['## === Worksheet 1: x ===', '## === Worksheet 2: y ==='], ['===1===', '===2===']]) {
    assert.deepEqual(splitAnswers(`${a}\n1. eins\n2. = 5\n\n${b}\r\n1. zwei`).map((p) => [p.nr, p.text]), [[1, '1. eins\n2. = 5'], [2, '1. zwei']], a);
  }
  assert.deepEqual(splitAnswers('1. a\n2. 3 == 3'), [{ nr: 0, head: '', text: '1. a\n2. 3 == 3' }]);
});

test('jedes Blatt bekommt seine Antworten; ohne Trennzeilen gehört alles zusammen', () => {
  const raw = '=== 1: Der Wasserkreislauf ===\n1. verdunstet\n=== 2: Präsens Übungen ===\n1. heißt';
  assert.deepEqual(assignAnswers(raw, [WASSER, VERBEN]), ['1. verdunstet', '1. heißt']);
  assert.deepEqual(assignAnswers(raw, [VERBEN, WASSER]), ['1. heißt', '1. verdunstet'], 'verkehrt herum ausgewählt');
  assert.deepEqual(assignAnswers(raw, ['', '']), ['1. verdunstet', '1. heißt'], 'nichts gelesen: die Nummer gilt');
  assert.equal(assignAnswers('1. a\n2. b', [WASSER, VERBEN]), null);
  assert.deepEqual(assignAnswers('=== 1 ===\n1. a', [WASSER]), ['1. a']);
  assert.deepEqual(assignAnswers('=== 2 ===\n1. a', [WASSER, VERBEN]), ['', '1. a']);
});

test('Seiten werden gerecht verteilt', () => {
  assert.deepEqual(shareRoom([12, 1], 8), [7, 1]);
  assert.deepEqual(shareRoom([12, 12], 8), [4, 4]);
  assert.deepEqual(shareRoom([1, 2], 8), [1, 2]);
});

test('Screenshot: dunkle Balken weg, alles andere bleibt', () => {
  const W = 200, H = 400;
  const img = (f) => Uint8Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)));
  const text = (x, y) => (x > 40 && x < 150 && y % 12 < 3 ? 20 : 250);
  assert.deepEqual(screenshotCrop(img((x, y) => (y < 70 || y >= 330 ? (y > 10 && y < 20 && x < 40 ? 255 : 28) : text(x, y))), W, H), { x0: 0, y0: 70, x1: W, y1: 330 });
  assert.equal(screenshotCrop(img(text), W, H), null, 'ganzes Blatt');
  assert.equal(screenshotCrop(img((x, y) => (y < 60 + x * 0.3 ? 40 : text(x, y))), W, H), null, 'schräge Kante: Foto auf dunklem Tisch');
  assert.equal(screenshotCrop(img(() => 30), W, H), null, 'alles dunkel');
});
