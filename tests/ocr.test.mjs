import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOcrText, looksLikeBoard, guard, phaseOf, ABORT_MESSAGE } from '../js/ocr.js';

test('cleanOcrText: Silbentrennung wird verbunden', () => {
  assert.equal(cleanOcrText('Hand-\n\nschrift'), 'Handschrift');
  assert.equal(cleanOcrText('Das ist Hand-\nschrift heute'), 'Das ist Handschrift heute');
  assert.equal(cleanOcrText('Wort-  \n \n  teil'), 'Wortteil');
});

test('cleanOcrText: echte Bindestriche bleiben', () => {
  assert.equal(cleanOcrText('Nord-\nund Südamerika'), 'Nord- und Südamerika');
  assert.equal(cleanOcrText('Wort-\noder mehr'), 'Wort- oder mehr');
  assert.equal(cleanOcrText('E-\nMail'), 'E-\nMail'); // Großbuchstabe folgt: nicht verbinden
  assert.equal(cleanOcrText('Tag -\nNacht'), 'Tag -\nNacht');
  assert.equal(cleanOcrText('a\n\n\n\nb  '), 'a\n\nb');
});

const hist = (pairs) => { const h = new Uint32Array(256); for (const [v, n] of pairs) h[v] += n; return h; };

test('looksLikeBoard: Tafel mit dünner Kreide ja, großes weißes Blatt auf Tisch nein', () => {
  const border = hist([[35, 1000]]);
  const board = hist([[40, 9600], [200, 400]]);
  assert.equal(looksLikeBoard({ hist: board, total: 10000, border, borderTotal: 1000 }), true);
  const desk = hist([[40, 5500], [220, 4500]]); // Blatt füllt ~45 %
  assert.equal(looksLikeBoard({ hist: desk, total: 10000, border, borderTotal: 1000 }), false);
});

test('guard: Inaktivitäts-Zeitlimit wird durch Fortschritt verlängert', async () => {
  let last = Date.now();
  const slow = new Promise((r) => setTimeout(() => r('ok'), 300));
  const iv = setInterval(() => (last = Date.now()), 40);
  assert.equal(await guard(slow, { idleMs: 100, lastActivity: () => last }), 'ok');
  clearInterval(iv);
  const t0 = Date.now();
  await assert.rejects(guard(new Promise(() => {}), { idleMs: 80, lastActivity: () => t0, message: 'zu langsam' }), /zu langsam/);
});

test('guard: Abbruch per Signal', async () => {
  const ac = new AbortController();
  const p = guard(new Promise(() => {}), { signal: ac.signal });
  ac.abort();
  await assert.rejects(p, new RegExp(ABORT_MESSAGE));
});

test('phaseOf', () => {
  assert.equal(phaseOf('recognizing text'), 'erkennen');
  assert.equal(phaseOf('loading language traineddata'), 'laden');
  assert.equal(phaseOf('Texterkennung wird geladen'), 'laden');
});
