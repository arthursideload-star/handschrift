// Tests der Erkennung auf dem Gerät: Ausweichkette PaddleOCR (1600 px, beide Erkenner) → PaddleOCR (1024 px, frischer
// Worker, nur der schnelle Erkenner) → Tesseract
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBoard, PADDLE_LOW_MEMORY_SIDE, PADDLE_ILLEGIBLE_BELOW, PADDLE_UNSURE_BELOW, PADDLE_UNSURE_BELOW_MIXED } from '../js/board-ocr.js';

const LINE = (text, conf = 95) => ({ text, conf, x0: 0, y0: 0, x1: 100, y1: 20, region: 0, words: [{ text, conf }] });
const proc = { canvas: {}, rawCanvas: { raw: true }, ocrCanvas: { gray: true }, dark: true };
const fail = (code) => Object.assign(new Error(code), { code });

/** Ersatz für Worker und Tesseract: protokolliert Aufrufe; `local` = Ergebnisse/Fehler der Versuche der Reihe nach. */
function fakes(local) {
  const calls = [];
  return {
    calls,
    deps: {
      supported: () => true,
      readLocal: async (canvas, o) => {
        calls.push(['paddle', o.maxSide, canvas, { lite: o.lite, dark: o.dark }]);
        const next = local.shift();
        if (next instanceof Error) throw next;
        return Array.isArray(next) ? { lines: next, ms: { det: 1, rec: 1 } } : next;
      },
      restart: () => calls.push(['restart']),
      tesseract: async (canvas) => {
        calls.push(['tesseract', canvas]);
        return { lines: [LINE('Tesseract')] };
      },
    },
  };
}

test('PaddleOCR liest das nur entzerrte Bild mit Standardgröße, beiden Erkennern und der Tafel-Polarität', async () => {
  const f = fakes([[LINE('Kreide')]]);
  const r = await readBoard(proc, {}, f.deps);
  assert.equal(r.info.engine, 'paddle');
  assert.equal(r.info.reduced, undefined);
  assert.equal(r.markup, 'Kreide');
  assert.deepEqual(f.calls, [['paddle', undefined, proc.rawCanvas, { lite: false, dark: true }]]);
  const g = fakes([[LINE('Whiteboard')]]);
  await readBoard({ ...proc, dark: false }, {}, g.deps);
  assert.equal(g.calls[0][3].dark, false);
});

test('Fast sicher falsch gelesene Wörter werden [?]; Angaben zum zweiten Erkenner kommen an', async () => {
  const words = [{ text: 'Kreide', conf: 96, mean: 98 }, { text: 'xq', conf: 30, mean: PADDLE_ILLEGIBLE_BELOW - 5 }];
  const f = fakes([{ lines: [{ ...LINE('Kreide xq'), words }], ms: { det: 1, rec: 1, rec2: 2 }, second: { lines: 1, used: 1 } }]);
  const r = await readBoard(proc, {}, f.deps);
  assert.equal(r.markup, 'Kreide [?]');
  assert.deepEqual(r.info.second, { lines: 1, used: 1 });
  assert.equal(r.info.secondMissing, undefined);
  const g = fakes([{ lines: [LINE('Tafel')], ms: { det: 1, rec: 1 }, second: null, rec2Error: 'HTTP 404' }]);
  const r2 = await readBoard(proc, {}, g.deps);
  assert.equal(r2.info.second, null);
  assert.equal(r2.info.secondMissing, 'HTTP 404');
});

test('Gemittelte Lesungen (zweiter Erkenner hat gelesen): eigene, niedrigere Schwelle für „unsicher“', async () => {
  assert.ok(PADDLE_UNSURE_BELOW_MIXED < PADDLE_UNSURE_BELOW);
  const mid = (PADDLE_UNSURE_BELOW_MIXED + PADDLE_UNSURE_BELOW) / 2; // zwischen beiden Schwellen
  const words = [{ text: 'Kreide', conf: mid, mean: 90 }, { text: 'Tafel', conf: PADDLE_UNSURE_BELOW_MIXED - 1, mean: 90 }];
  const line = { ...LINE('Kreide Tafel'), words };
  const res = (second) => fakes([{ lines: [line], ms: { det: 1, rec: 1, rec2: 1 }, second }]);
  assert.equal((await readBoard(proc, {}, res({ lines: 2, used: 1 }).deps)).markup, 'Kreide [?Tafel?]');
  // nichts gemittelt (alles sicher, zweiter Erkenner fehlt oder nur der schnelle im zweiten Versuch): wie bisher
  for (const second of [{ lines: 0, used: 0 }, null, undefined]) assert.equal((await readBoard(proc, {}, res(second).deps)).markup, '[?Kreide?] [?Tafel?]');
});

test('Absturz (Speicher): zweiter Versuch mit frischem Worker und kleinerer Eingabe', async () => {
  for (const code of ['crash', 'failed']) {
    const f = fakes([fail(code), [LINE('Tafel', 60)]]);
    const r = await readBoard(proc, {}, f.deps);
    assert.equal(r.info.engine, 'paddle');
    assert.equal(r.info.reduced, code);
    assert.equal(r.markup, '[?Tafel?]'); // Sicherheit 60 < 75 → markiert, auch im zweiten Versuch
    assert.deepEqual(f.calls.map((c) => c.slice(0, 2)), [['paddle', undefined], ['restart'], ['paddle', PADDLE_LOW_MEMORY_SIDE]]);
    assert.equal(f.calls[0][3].lite, false);
    assert.equal(f.calls[2][3].lite, true); // zweiter Versuch ohne den großen Erkenner
  }
});

test('auch der zweite Versuch scheitert → Tesseract, Grund bleibt erhalten', async () => {
  const f = fakes([fail('crash'), fail('crash')]);
  const r = await readBoard(proc, {}, f.deps);
  assert.equal(r.info.engine, 'tesseract');
  assert.equal(r.info.fallback, 'crash');
  assert.equal(r.markup, 'Tesseract');
  assert.deepEqual(f.calls.map((c) => c[0]), ['paddle', 'restart', 'paddle', 'tesseract']);
  assert.equal(f.calls[3][1], proc.ocrCanvas);
});

test('Laden gescheitert (offline): kein zweiter Versuch, gleich Tesseract', async () => {
  const f = fakes([fail('load')]);
  const r = await readBoard(proc, {}, f.deps);
  assert.equal(r.info.engine, 'tesseract');
  assert.equal(r.info.fallback, 'load');
  assert.deepEqual(f.calls.map((c) => c[0]), ['paddle', 'tesseract']);
});

test('nicht unterstützt → Tesseract ohne Versuch', async () => {
  const f = fakes([]);
  const r = await readBoard(proc, {}, { ...f.deps, supported: () => false });
  assert.equal(r.info.fallback, 'unsupported');
  assert.deepEqual(f.calls.map((c) => c[0]), ['tesseract']);
});

test('Abbruch wird weitergegeben – kein zweiter Versuch, kein Tesseract', async () => {
  const f = fakes([fail('aborted')]);
  await assert.rejects(readBoard(proc, {}, f.deps), { code: 'aborted' });
  const ac = new AbortController();
  const g = fakes([]);
  g.deps.readLocal = async () => {
    ac.abort();
    throw fail('crash');
  };
  await assert.rejects(readBoard(proc, { signal: ac.signal }, g.deps));
  assert.deepEqual(g.calls, []);
});

test('engine „paddle“: kein Ersatzweg, Fehler des zweiten Versuchs kommt an', async () => {
  const f = fakes([fail('crash'), fail('failed')]);
  await assert.rejects(readBoard(proc, { engine: 'paddle' }, f.deps), { code: 'failed' });
  assert.deepEqual(f.calls.map((c) => c[0]), ['paddle', 'restart', 'paddle']);
});
