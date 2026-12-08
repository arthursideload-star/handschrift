// Halbiert die Download-Größe eines ONNX-Modells, ohne die Rechnung zu ändern: große float32-Gewichte werden als
// float16 gespeichert und gleich am Anfang des Graphen per Cast wieder zu float32. ONNX Runtime faltet diese Casts beim
// Laden (graphOptimizationLevel „all“) zu gewöhnlichen float32-Gewichten – gerechnet wird also wie vorher in float32,
// nur die Gewichte sind auf float16 gerundet (relative Abweichung ≤ 2⁻¹¹ ≈ 0,05 %).
//
// Kein Paket nötig: das ONNX-Protobuf wird direkt gelesen und geschrieben (nur die Felder, die hier vorkommen; alles
// andere wird Byte für Byte übernommen). Ausgabe ist deterministisch (gleiche Eingabe → gleiche Datei, gleiche
// Prüfsumme). Verwendet von scripts/fetch-models.mjs.

// ---------------------------------------------------------------- Protobuf (Wire-Format)
function readVarint(b, p) {
  let v = 0, mul = 1, x;
  do {
    x = b[p.i++];
    v += (x & 0x7f) * mul;
    mul *= 128;
  } while (x & 0x80);
  return v;
}
function writeVarint(v, out) {
  while (v >= 0x80) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
}
/** Nachricht → Liste der Felder { f, w, v } in Originalreihenfolge (v: Zahl bei varint, sonst Bytes). */
export function decodeMessage(b) {
  const p = { i: 0 };
  const out = [];
  while (p.i < b.length) {
    const key = readVarint(b, p);
    const f = Math.floor(key / 8), w = key % 8;
    if (w === 0) out.push({ f, w, v: readVarint(b, p) });
    else if (w === 1) (out.push({ f, w, v: b.subarray(p.i, p.i + 8) }), (p.i += 8));
    else if (w === 5) (out.push({ f, w, v: b.subarray(p.i, p.i + 4) }), (p.i += 4));
    else if (w === 2) {
      const n = readVarint(b, p);
      out.push({ f, w, v: b.subarray(p.i, p.i + n) });
      p.i += n;
    } else throw new Error(`Protobuf: Wire-Typ ${w} wird nicht unterstützt`);
  }
  if (p.i !== b.length) throw new Error('Protobuf: Nachricht endet mitten in einem Feld');
  return out;
}
/** Felder → Bytes (Uint8Array). */
export function encodeMessage(fields) {
  const parts = [];
  let size = 0;
  for (const { f, w, v } of fields) {
    const head = [];
    writeVarint(f * 8 + w, head);
    if (w === 0) writeVarint(v, head);
    else if (w === 2) writeVarint(v.length, head);
    const h = Uint8Array.from(head);
    parts.push(h);
    size += h.length;
    if (w !== 0) {
      parts.push(v);
      size += v.length;
    }
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const x of parts) (out.set(x, o), (o += x.length));
  return out;
}
const utf8 = (s) => new TextEncoder().encode(s);
const str = (b) => new TextDecoder().decode(b);

// ---------------------------------------------------------------- float32 → float16 (IEEE 754, runden auf gerade)
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0); // Inf/NaN
  let e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00; // zu groß → Inf (kommt bei Gewichten nicht vor, wird unten geprüft)
  if (e <= 0) {
    // subnormal oder 0
    if (e < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - e;
    let h = mant >>> shift;
    const rem = mant & ((1 << shift) - 1), half = 1 << (shift - 1);
    if (rem > half || (rem === half && h & 1)) h++;
    return sign | h;
  }
  let h = (e << 10) | (mant >>> 13);
  const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && h & 1)) h++; // Übertrag in den Exponenten ist hier richtig
  return sign | h;
}
export function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 0x1f) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

// ---------------------------------------------------------------- Umbau
const FLOAT = 1, FLOAT16 = 10;

/**
 * @param {Uint8Array} model  ONNX-Datei
 * @param {{ minElements?: number, suffix?: string }} [o]  nur Gewichte ab minElements Werten umwandeln (kleine
 *   Tensoren wie Bias/Normierung bleiben float32: sie sparen kaum etwas und sind empfindlicher)
 * @returns {{ bytes: Uint8Array, converted: number, kept: number, savedBytes: number, maxRelErr: number }}
 */
export function float16Weights(model, { minElements = 4096, suffix = '__fp16' } = {}) {
  const top = decodeMessage(model);
  const gi = top.findIndex((x) => x.f === 7 && x.w === 2);
  if (gi < 0) throw new Error('ONNX: kein Graph');
  const graph = decodeMessage(top[gi].v);
  // Gewichte, die zugleich Graph-Eingänge sind (alte Exporte), bleiben unverändert – sonst fehlte der Eingang
  const inputs = new Set(graph.filter((x) => x.f === 11).map((x) => str(decodeMessage(x.v).find((y) => y.f === 1)?.v || new Uint8Array())));
  const casts = [];
  let converted = 0, kept = 0, savedBytes = 0, maxRelErr = 0;
  const newGraph = graph.map((x) => {
    if (x.f !== 5 || x.w !== 2) return x;
    const t = decodeMessage(x.v);
    const dt = t.find((y) => y.f === 2)?.v;
    const nameF = t.find((y) => y.f === 8);
    const raw = t.find((y) => y.f === 9);
    const name = nameF ? str(nameF.v) : '';
    const loc = t.find((y) => y.f === 14)?.v || 0;
    if (dt !== FLOAT || !raw || !name || loc !== 0 || inputs.has(name)) {
      kept++;
      return x;
    }
    const n = raw.v.length / 4;
    if (n < minElements) {
      kept++;
      return x;
    }
    const src = new Float32Array(raw.v.slice().buffer); // ONNX speichert little-endian, wie alle Zielgeräte
    const half = new Uint16Array(n);
    let maxAbs = 0;
    for (let i = 0; i < n; i++) maxAbs = Math.max(maxAbs, Math.abs(src[i]));
    if (!(maxAbs < 65000)) {
      kept++; // Werte außerhalb des float16-Bereichs: unverändert lassen
      return x;
    }
    for (let i = 0; i < n; i++) {
      half[i] = toHalf(src[i]);
      // relativer Fehler, gemessen am größten Wert des Tensors (kleine Werte tragen entsprechend wenig bei)
      const err = Math.abs(fromHalf(half[i]) - src[i]) / maxAbs;
      if (err > maxRelErr) maxRelErr = err;
    }
    const fields = t.map((y) => {
      if (y.f === 2) return { f: 2, w: 0, v: FLOAT16 };
      if (y.f === 8) return { f: 8, w: 2, v: utf8(name + suffix) };
      if (y.f === 9) return { f: 9, w: 2, v: new Uint8Array(half.buffer) };
      return y;
    });
    casts.push(name);
    converted++;
    savedBytes += n * 2;
    return { f: 5, w: 2, v: encodeMessage(fields) };
  });
  // Cast-Knoten (float16 → float32, Ausgang = alter Name) vor allen anderen Knoten: Reihenfolge bleibt topologisch
  const castNodes = casts.map((name, i) => ({
    f: 1,
    w: 2,
    v: encodeMessage([
      { f: 1, w: 2, v: utf8(name + suffix) },
      { f: 2, w: 2, v: utf8(name) },
      { f: 3, w: 2, v: utf8(`fp16_cast_${i}`) },
      { f: 4, w: 2, v: utf8('Cast') },
      { f: 5, w: 2, v: encodeMessage([{ f: 1, w: 2, v: utf8('to') }, { f: 3, w: 0, v: FLOAT }, { f: 20, w: 0, v: 2 }]) },
    ]),
  }));
  const firstNode = newGraph.findIndex((x) => x.f === 1);
  const at = firstNode < 0 ? newGraph.length : firstNode;
  newGraph.splice(at, 0, ...castNodes);
  const out = top.slice();
  out[gi] = { f: 7, w: 2, v: encodeMessage(newGraph) };
  return { bytes: encodeMessage(out), converted, kept, savedBytes, maxRelErr };
}

/** Datei in gleich große Teile (≤ maxBytes) zerlegen – Grenze für statische Dateien bei Cloudflare: 25 MiB. */
export function splitBytes(bytes, maxBytes = 20e6) {
  const n = Math.max(1, Math.ceil(bytes.length / maxBytes));
  const size = Math.ceil(bytes.length / n);
  return Array.from({ length: n }, (_, i) => bytes.subarray(i * size, Math.min(bytes.length, (i + 1) * size)));
}
