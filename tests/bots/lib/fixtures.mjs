// Testdaten: synthetische GoodNotes-Vorlage, kaputte Dateien, Texte.
import zlib from 'node:zlib';

// ---------------------------------------------------------------- minimaler Protobuf-/ZIP-Schreiber (nur für Fixtures)
const varint = (v) => {
  let x = BigInt(v);
  const b = [];
  do {
    let byte = Number(x & 0x7fn);
    x >>= 7n;
    if (x > 0n) byte |= 0x80;
    b.push(byte);
  } while (x > 0n);
  return Buffer.from(b);
};
const pbStr = (num, s) => Buffer.concat([varint((num << 3) | 2), varint(Buffer.byteLength(s)), Buffer.from(s)]);
const delimited = (recs) => Buffer.concat(recs.flatMap((r) => [varint(r.length), r]));

function zipStore(entries) {
  const parts = [];
  const central = [];
  let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const crc = zlib.crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(e.data.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, e.data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(e.data.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + e.data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

const miniPdf = (wPt, hPt) =>
  Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] >>\nendobj\ntrailer\n<< /Root 1 0 R /Size 4 >>\n%%EOF\n`);

/**
 * Eine Vorlage, die wie ein leeres GoodNotes-Notizbuch aufgebaut ist (1 Seite, PDF-Hintergrund, kein Muster-Strich).
 * Echte Dateien haben mehr Metadaten – für die App-Pfade reicht das: Seite, Anhang, Seitengröße aus der MediaBox.
 */
export function goodnotesTemplate({ wPt = 595.28, hPt = 841.89, pages = 1 } = {}) {
  const att = 'AABBCCDD-0000-4000-8000-000000000001';
  const pageIds = Array.from({ length: pages }, (_, i) => `AABBCCDD-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`);
  const entries = [
    { name: 'index.notes.pb', data: delimited(pageIds.map((id) => Buffer.concat([pbStr(1, id), pbStr(2, `notes/${id}`)]))) },
    { name: 'index.attachments.pb', data: delimited([Buffer.concat([pbStr(1, att), pbStr(2, `attachments/${att}`)])]) },
    { name: 'index.events.pb', data: Buffer.alloc(0) },
    { name: `attachments/${att}`, data: miniPdf(wPt, hPt) },
    ...pageIds.map((id) => ({ name: `notes/${id}`, data: Buffer.alloc(0) })),
    { name: 'schema.pb', data: Buffer.concat([varint((1 << 3) | 0), varint(24)]) },
  ];
  return zipStore(entries);
}

// ---------------------------------------------------------------- kaputte Dateien
export const BROKEN_GOODNOTES = {
  'zufallsbytes.goodnotes': Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 131 + 7) & 255)),
  'leer.goodnotes': Buffer.alloc(0),
  'nur-text.goodnotes': Buffer.from('das ist gar kein zip', 'utf8'),
  'abgeschnitten.goodnotes': goodnotesTemplate().subarray(0, 180),
  'zip-ohne-pb.goodnotes': zipStore([{ name: 'readme.txt', data: Buffer.from('hallo') }]),
  'zip-seitenlos.goodnotes': zipStore([
    { name: 'index.notes.pb', data: Buffer.alloc(0) },
    { name: 'index.attachments.pb', data: Buffer.alloc(0) },
    { name: 'index.events.pb', data: Buffer.alloc(0) },
  ]),
  'seitenpfad-fehlt.goodnotes': zipStore([
    { name: 'index.notes.pb', data: delimited([Buffer.concat([pbStr(1, 'AABBCCDD-0000-4000-8000-000000000999'), pbStr(2, 'notes/gibts-nicht')])]) },
    { name: 'index.attachments.pb', data: Buffer.alloc(0) },
    { name: 'index.events.pb', data: Buffer.from([0xff, 0xff, 0xff, 0xff, 0x0f]) },
  ]),
};

export const BROKEN_FONT_JSON = {
  'kein-json.json': '{ das ist kein json',
  'leer.json': '',
  'ohne-glyphs.json': JSON.stringify({ version: 1 }),
  'glyphs-null.json': JSON.stringify({ version: 1, glyphs: null }),
  'glyphs-array.json': JSON.stringify({ version: 1, glyphs: [] }),
  'glyphs-text.json': JSON.stringify({ version: 1, glyphs: 'abc' }),
  'varianten-kaputt.json': JSON.stringify({ version: 1, glyphs: { a: 'nicht-eine-liste', b: [null], c: [{ s: 'x' }], d: [{ s: [['x']] }] } }),
  'striche-nan.json': JSON.stringify({ version: 1, glyphs: { a: [{ s: [[0, 0, 0.5, 'a', 'b', 'c']] }], b: [{ s: [[]] }] } }),
  'cursive-null.json': JSON.stringify({ version: 1, glyphs: { a: [{ s: [[0, 0, 0.5, 0.2, -0.3, 0.5]] }] }, cursive: { glyphs: null } }),
  'riesig-leer.json': JSON.stringify({ version: 1, glyphs: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [String.fromCodePoint(0x4e00 + i), []])) }),
};

// ---------------------------------------------------------------- Texte
export const GERMAN_PARAGRAPH = [
  'Liebe Frau Müller,',
  '',
  'vielen Dank für Ihre Nachricht vom 14. März. Wir freuen uns, dass Ihnen das Seminar „Schöne Schrift“ gefallen hat!',
  'Im Anhang finden Sie die Übungsblätter (Nr. 1–12) sowie eine kurze Anleitung: Zuerst die Großbuchstaben üben, dann die Zahlen 0–9.',
  'Die Kosten betragen 49,90 € (inkl. 19 % MwSt.) – zahlbar bis zum 31.12. Fragen? Rufen Sie uns an: 0711/123456.',
  '',
  'Mit freundlichen Grüßen',
  'Jörg Größer & Team',
].join('\n');

export const LONG_GERMAN = Array.from({ length: 24 }, (_, i) => `${i + 1}. Der schnelle braune Fuchs springt über den faulen Hund, während die Äpfel, Öfen und Übungen größer werden – ß, ä, ö, ü!`).join('\n');

export const CHATGPT_TABLE = [
  '| Planet | Abstand zur Sonne | Monde | Besonderheit |',
  '|--------|------------------|-------|--------------|',
  '| **Merkur** | 58 Mio. km | 0 | kleinster Planet |',
  '| **Venus** | 108 Mio. km | 0 | heißester Planet |',
  '| **Erde** | 150 Mio. km | 1 | flüssiges Wasser |',
  '| **Mars** | 228 Mio. km | 2 | roter Planet |',
  '| **Jupiter** | 778 Mio. km | 95 | größter Planet |',
].join('\n');

export const longTable = (rows = 90) =>
  ['| Nr | Name | Hauptstadt | Einwohner |', '|---|---|---|---|', ...Array.from({ length: rows }, (_, i) => `| ${i + 1} | Land ${i + 1} | Stadt ${i + 1} | ${((i + 1) * 1.7).toFixed(1)} Mio. |`)].join('\n');

export const manyEvents = (n = 40) => Array.from({ length: n }, (_, i) => `${1700 + i * 7}: Ereignis Nummer ${i + 1} mit etwas längerem Text zur Beschreibung`).join('\n');

export const NESTED_MINDMAP = [
  'Biologie',
  '- Zelle',
  '  - Zellkern',
  '    - Chromosomen',
  '      - Gene',
  '        - DNA',
  '  - Zellmembran',
  '  - Mitochondrien',
  '- Genetik',
  '  - Mendel',
  '  - Vererbung',
  '    - dominant',
  '    - rezessiv',
  '- Evolution',
  '  - Darwin',
  '  - Selektion',
].join('\n');
