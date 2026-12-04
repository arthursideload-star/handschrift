// Regression tests: crafted/hostile inputs must finish quickly and fail cleanly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, inflateSync } from 'node:zlib';
import { readZip, writeZip, crc32 } from '../js/zip.js';
import { detectPaperFromPdf } from '../js/gn-paper.js';
import { appleLz4Decode, splitDelimited, analyzeTemplate } from '../js/goodnotes.js';
import { cleanFont, cleanGlyphs, MAX_FONT_FILE_BYTES, MAX_GLYPH_KEYS } from '../js/fontcheck.js';
import { buildPdf } from '../js/pdf.js';

const enc = (s) => new TextEncoder().encode(s);
const timed = async (fn, ms = 1000) => {
  const t = Date.now();
  const r = await fn();
  assert.ok(Date.now() - t < ms, `took ${Date.now() - t} ms`);
  return r;
};
const A4 = { w: 210, h: 297 };

// ---- gn-paper
function pdfWith(objs) {
  let s = '%PDF-1.4\n';
  objs.forEach((o, i) => { s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  return enc(s + 'trailer\n<< /Root 1 0 R >>\n');
}
const stream = (dict, body) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;

test('gn-paper: hex string without closing > terminates', async () => {
  const pdf = pdfWith([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /X <ABCDEF >>',
    stream('', '0 0 m 10 10 l S'),
  ]);
  const r = await timed(() => detectPaperFromPdf(pdf, A4));
  assert.ok(r === null || typeof r === 'object');
  await timed(() => detectPaperFromPdf(enc('1 0 obj\n<< /A <123 '), A4));
  await timed(() => detectPaperFromPdf(enc('1 0 obj\n[ <12 '), A4));
});

test('gn-paper: Form XObject fan-out and self reference stay bounded', async () => {
  const body = Array.from({ length: 2000 }, () => '/F Do').join('\n');
  const pdf = pdfWith([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /F 4 0 R >> >> /Contents 5 0 R >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /F 4 0 R >> >>', body + '\n0 0 m 5 0 l S'),
    stream('', body),
  ]);
  await timed(() => detectPaperFromPdf(pdf, A4), 3000);
});

test('gn-paper: deeply nested arrays do not blow up', async () => {
  const pdf = pdfWith(['<< /Type /Page /MediaBox ' + '['.repeat(100000) + ' >>']);
  await timed(() => detectPaperFromPdf(pdf, A4));
});

// ---- zip
function rawZip(entries) {
  const parts = [], central = [];
  let off = 0;
  for (const e of entries) {
    const n = Buffer.from(e.name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(e.method, 8); lh.writeUInt32LE(e.crc, 14);
    lh.writeUInt32LE(e.comp.length, 18); lh.writeUInt32LE(e.size, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(e.method, 10); ch.writeUInt32LE(e.crc, 16);
    ch.writeUInt32LE(e.comp.length, 20); ch.writeUInt32LE(e.size, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, e.comp);
    central.push(ch, n);
    off += 30 + n.length + e.comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const all = Buffer.concat([...parts, cd, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

test('zip: round trip with CRC still works', async () => {
  const blob = writeZip([{ name: 'a.txt', data: enc('hallo') }]);
  const [e] = await readZip(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(e.data), 'hallo');
});

test('zip: CRC mismatch is rejected in German', async () => {
  const data = Buffer.from('hallo welt');
  const z = rawZip([{ name: 'a', comp: data, method: 0, crc: (crc32(data) ^ 1) >>> 0, size: data.length }]);
  await assert.rejects(readZip(z), /beschädigt/);
});

test('zip: declared size too large is rejected before inflating', async () => {
  const z = rawZip([{ name: 'a', comp: deflateRawSync(Buffer.from('x')), method: 8, crc: 0, size: 0x7fffffff }]);
  await assert.rejects(timed(() => readZip(z)), /zu groß/);
});

test('zip: understated size with a real bomb is aborted', async () => {
  const comp = deflateRawSync(Buffer.alloc(40 * 1024 * 1024));
  const z = rawZip([{ name: 'a', comp, method: 8, crc: 0, size: 10 }]);
  await assert.rejects(timed(() => readZip(z), 3000), /zu groß|Prüfsumme/);
});

test('zip: broken central directory gives a German error, not RangeError', async () => {
  const blob = writeZip([{ name: 'a', data: enc('x') }, { name: 'b', data: enc('y') }]);
  const u = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(u.buffer);
  const eocd = u.length - 22;
  dv.setUint16(eocd + 10, 500, true);
  await assert.rejects(readZip(u.buffer), /beschädigt/);
  dv.setUint16(eocd + 10, 2, true);
  dv.setUint32(eocd + 16, u.length - 10, true);
  await assert.rejects(readZip(u.buffer), (e) => e.message.includes('beschädigt') && !(e instanceof RangeError));
});

// ---- goodnotes
test('goodnotes: malformed LZ4 throws a German error', () => {
  const frame = (raw, payload) => {
    const b = Buffer.alloc(12 + payload.length);
    b.write('bv41', 0); b.writeUInt32LE(raw, 4); b.writeUInt32LE(payload.length, 8); payload.copy(b, 12);
    return new Uint8Array(Buffer.concat([b, Buffer.from('bv4$')]));
  };
  assert.throws(() => appleLz4Decode(frame(0xffffffff, Buffer.from([0x10, 1])), 0), /beschädigt/);
  assert.throws(() => appleLz4Decode(frame(2, Buffer.from([0xf0, 255, 255, 1])), 0), /beschädigt/);
  assert.throws(() => appleLz4Decode(frame(4, Buffer.from([0x11, 1, 5, 0])), 0), /beschädigt/);
  assert.throws(() => appleLz4Decode(new Uint8Array([1, 2]), 0), /beschädigt/);
});

test('goodnotes: splitDelimited rejects record longer than data', () => {
  assert.throws(() => splitDelimited(new Uint8Array([0x7f, 1, 2])), /beschädigt/);
  assert.throws(() => splitDelimited(new Uint8Array([0x80])), /beschädigt/);
  assert.equal(splitDelimited(new Uint8Array([2, 1, 2])).length, 1);
});

test('goodnotes: missing page file is rejected', async () => {
  const field = (n, s) => { const b = enc(s); return [(n << 3) | 2, b.length, ...b]; };
  const rec = Uint8Array.from([...field(1, 'UUID1'), ...field(2, 'missing.page')]);
  const blob = writeZip([
    { name: 'index.notes.pb', data: Uint8Array.of(rec.length, ...rec) },
    { name: 'index.events.pb', data: new Uint8Array() },
    { name: 'index.attachments.pb', data: new Uint8Array() },
  ]);
  await assert.rejects(analyzeTemplate(await blob.arrayBuffer()), /unvollständig/);
});

// ---- fontcheck
test('fontcheck: stroke length must be a multiple of 3', () => {
  const r = cleanGlyphs({ a: [{ s: [[0, 0, 1, 1, 1, 1]] }, { s: [[0, 0, 1, 1]] }] });
  assert.equal(r.kept, 1);
  assert.equal(r.dropped, 1);
});

test('fontcheck: prototype keys are skipped', () => {
  const one = '[{"s":[[0,0,1]]}]';
  const glyphs = JSON.parse(`{"__proto__":${one},"constructor":${one},"prototype":${one},"a":${one}}`);
  const r = cleanFont({ glyphs });
  assert.deepEqual(Object.keys(r.font.glyphs), ['a']);
  assert.equal(Object.getPrototypeOf(r.font.glyphs), Object.prototype);
});

test('fontcheck: limits', () => {
  assert.equal(MAX_FONT_FILE_BYTES, 5 * 1024 * 1024);
  const g = {};
  for (let i = 0; i <= MAX_GLYPH_KEYS; i++) g['k' + i] = [];
  assert.throws(() => cleanFont({ glyphs: g }), /zu viele/);
});

// ---- pdf winAnsi
test('pdf: CP1252 0x80-0x9F range is encoded properly', async () => {
  const bytes = Buffer.from(await buildPdf([{ w: 210, h: 297, content: '(„A“ – — … € ‘’)' }]));
  let found = false;
  for (let i = bytes.indexOf('stream'); i >= 0 && !found; i = bytes.indexOf('stream', i + 6)) {
    if (bytes.toString('latin1', i - 3, i) === 'end') continue;
    let st = i + 6;
    if (bytes[st] === 13) st++;
    if (bytes[st] === 10) st++;
    let d = bytes.subarray(st, bytes.indexOf('endstream', st));
    try { d = inflateSync(d); } catch (_) { /* uncompressed */ }
    found = [0x84, 0x93, 0x96, 0x97, 0x85, 0x80, 0x91, 0x92].every((b) => d.includes(b));
  }
  assert.ok(found);
});
