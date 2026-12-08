// float16-Speicherung der Modellgewichte (scripts/onnx-fp16.mjs): Rundung, Protobuf-Umbau und – wenn die Laufzeit unter
// models/ liegt (node scripts/fetch-models.mjs) – ein echtes Mini-Modell in ONNX Runtime.
//   node --test tests/onnx-fp16.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHalf, fromHalf, decodeMessage, encodeMessage, float16Weights, splitBytes } from '../scripts/onnx-fp16.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const utf8 = (s) => new TextEncoder().encode(s);
const str = (b) => new TextDecoder().decode(b);

test('float32 → float16: exakte Werte, Grenzen, Runden auf gerade', () => {
  const cases = [
    [0, 0x0000], [-0, 0x8000], [1, 0x3c00], [-2, 0xc000], [0.5, 0x3800], [65504, 0x7bff],
    [2 ** -14, 0x0400], // kleinste normale Zahl
    [2 ** -24, 0x0001], // kleinste subnormale
    [2 ** -26, 0x0000], // zu klein → 0
    [1 + 2 ** -11, 0x3c00], // genau in der Mitte → gerade (abrunden)
    [1 + 3 * 2 ** -11, 0x3c02], // genau in der Mitte → gerade (aufrunden)
    [Infinity, 0x7c00], [-Infinity, 0xfc00],
  ];
  for (const [v, h] of cases) assert.equal(toHalf(v), h, `${v}`);
  assert.equal(toHalf(NaN) & 0x7c00, 0x7c00);
  assert.ok(Number.isNaN(fromHalf(toHalf(NaN))));
  // Rundungsfehler höchstens eine halbe Stelle (relativ 2^-11) im normalen Bereich
  for (const v of [0.1, -0.3333, 3.14159, 123.456, -0.000123, 0.0071]) {
    const back = fromHalf(toHalf(v));
    assert.ok(Math.abs(back - v) <= Math.abs(v) * 2 ** -11 + 1e-12, `${v} → ${back}`);
  }
});

/** Kleinstes gültiges ONNX-Modell: Y = X · W (elementweise), W als Gewicht mit n float32-Werten. */
function tinyModel(w) {
  const dims = (n) => encodeMessage([{ f: 1, w: 2, v: encodeMessage([{ f: 1, w: 0, v: n }]) }]); // TensorShapeProto
  const type = (n) => encodeMessage([{ f: 1, w: 2, v: encodeMessage([{ f: 1, w: 0, v: 1 }, { f: 2, w: 2, v: dims(n) }]) }]);
  const value = (name, n) => encodeMessage([{ f: 1, w: 2, v: utf8(name) }, { f: 2, w: 2, v: type(n) }]);
  const graph = encodeMessage([
    { f: 1, w: 2, v: encodeMessage([{ f: 1, w: 2, v: utf8('X') }, { f: 1, w: 2, v: utf8('W') }, { f: 2, w: 2, v: utf8('Y') }, { f: 4, w: 2, v: utf8('Mul') }]) },
    { f: 2, w: 2, v: utf8('g') },
    { f: 5, w: 2, v: encodeMessage([{ f: 1, w: 0, v: w.length }, { f: 2, w: 0, v: 1 }, { f: 8, w: 2, v: utf8('W') }, { f: 9, w: 2, v: new Uint8Array(w.buffer) }]) },
    { f: 5, w: 2, v: encodeMessage([{ f: 1, w: 0, v: 3 }, { f: 2, w: 0, v: 1 }, { f: 8, w: 2, v: utf8('klein') }, { f: 9, w: 2, v: new Uint8Array(new Float32Array([1, 2, 3]).buffer) }]) },
    { f: 11, w: 2, v: value('X', w.length) },
    { f: 12, w: 2, v: value('Y', w.length) },
  ]);
  return encodeMessage([{ f: 1, w: 0, v: 8 }, { f: 2, w: 2, v: utf8('test') }, { f: 7, w: 2, v: graph }, { f: 8, w: 2, v: encodeMessage([{ f: 2, w: 0, v: 17 }]) }]);
}

const weights = (n) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) * 0.8 + (i % 7) * 1e-3);

test('Protobuf: Lesen und Schreiben ergibt dieselben Bytes', () => {
  const m = tinyModel(weights(64));
  assert.deepEqual(encodeMessage(decodeMessage(m)), m);
});

test('Gewichte als float16 + Cast davor; kleine Tensoren und alles andere unverändert; deterministisch', () => {
  const w = weights(5000);
  const m = tinyModel(w);
  const r = float16Weights(m);
  assert.equal(r.converted, 1);
  assert.equal(r.kept, 1);
  assert.ok(r.maxRelErr > 0 && r.maxRelErr < 2 ** -11);
  assert.ok(r.bytes.length < m.length - 9000);
  assert.deepEqual(float16Weights(m).bytes, r.bytes, 'gleiche Eingabe → gleiche Datei');
  const top = decodeMessage(r.bytes);
  assert.deepEqual(top.filter((x) => x.f !== 7), decodeMessage(m).filter((x) => x.f !== 7));
  const g = decodeMessage(top.find((x) => x.f === 7).v);
  const nodes = g.filter((x) => x.f === 1).map((x) => decodeMessage(x.v));
  assert.equal(str(nodes[0].find((x) => x.f === 4).v), 'Cast', 'Cast steht vor dem ersten Knoten');
  assert.deepEqual(nodes[0].filter((x) => x.f <= 2).map((x) => str(x.v)), ['W__fp16', 'W']);
  const to = decodeMessage(nodes[0].find((x) => x.f === 5).v);
  assert.equal(to.find((x) => x.f === 3).v, 1, 'to = FLOAT');
  assert.equal(str(nodes[1].find((x) => x.f === 4).v), 'Mul');
  const inits = g.filter((x) => x.f === 5).map((x) => decodeMessage(x.v));
  const W = inits.find((t) => str(t.find((x) => x.f === 8).v) === 'W__fp16');
  assert.equal(W.find((x) => x.f === 2).v, 10, 'FLOAT16');
  const half = new Uint16Array(W.find((x) => x.f === 9).v.slice().buffer);
  assert.equal(half.length, w.length);
  for (let i = 0; i < w.length; i += 97) assert.equal(half[i], toHalf(w[i]));
  assert.ok(inits.some((t) => str(t.find((x) => x.f === 8).v) === 'klein' && t.find((x) => x.f === 2).v === 1), 'kleiner Tensor bleibt float32');
});

test('Teile: höchstens maxBytes, zusammen wieder die Datei', () => {
  const b = Uint8Array.from({ length: 1003 }, (_, i) => i % 251);
  const parts = splitBytes(b, 400);
  assert.equal(parts.length, 3);
  assert.ok(parts.every((p) => p.length <= 400));
  const joined = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) (joined.set(p, o), (o += p.length));
  assert.deepEqual(joined, b);
});

const ORT = join(ROOT, 'models', 'ort.wasm.bundle.min.mjs');
test('ONNX Runtime lädt das umgewandelte Modell und rechnet mit den float16-gerundeten Gewichten', { skip: !existsSync(ORT) && 'models/ fehlt (node scripts/fetch-models.mjs)' }, async () => {
  const ort = await import(ORT);
  ort.env.wasm.wasmBinary = readFileSync(join(ROOT, 'models', 'ort-wasm-simd-threaded.wasm'));
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  const w = weights(5000);
  const s = await ort.InferenceSession.create(float16Weights(tinyModel(w)).bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const x = Float32Array.from({ length: w.length }, (_, i) => 1 + (i % 5));
  const y = (await s.run({ X: new ort.Tensor('float32', x, [w.length]) })).Y.data;
  for (let i = 0; i < w.length; i++) {
    const want = Math.fround(x[i] * fromHalf(toHalf(w[i])));
    assert.ok(Math.abs(y[i] - want) <= Math.abs(want) * 1e-6 + 1e-9, `Index ${i}: ${y[i]} statt ${want}`);
  }
});
