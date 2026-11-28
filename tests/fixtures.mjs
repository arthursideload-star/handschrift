// Synthetic .goodnotes templates for the tests (no real GoodNotes file needed).
// Structure as analysed from real exports: index.notes.pb (page), index.attachments.pb,
// index.events.pb (paper record f2 + page record f54 + attachment record with size f5),
// notes/<page>, attachments/<pdf>, schema.pb, thumbnail.jpg.
import { writeZip } from '../js/zip.js';
import { buildPdf, pageContent, PT_PER_MM } from '../js/pdf.js';
import { paperOps } from '../js/paper.js';
import { analyzeTemplate, buildGoodnotes } from '../js/goodnotes.js';

const enc = new TextEncoder();

// --- tiny protobuf writer
function varint(v) {
  let x = BigInt(v);
  const b = [];
  do {
    let byte = Number(x & 0x7fn);
    x >>= 7n;
    if (x > 0n) byte |= 0x80;
    b.push(byte);
  } while (x > 0n);
  return b;
}
const cat = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
const fStr = (n, s) => { const b = typeof s === 'string' ? enc.encode(s) : s; return cat(varint((n << 3) | 2), varint(b.length), b); };
const fUint = (n, v) => cat(varint(n << 3), varint(v));
const fFloat = (n, x) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, x, true); return cat(varint((n << 3) | 5), b); };
const delimited = (recs) => cat(...recs.map((r) => cat(varint(r.length), r)));

const PAGE = 'A1B2C3D4-0000-4000-8000-000000000001';
const ATT = 'B1B2C3D4-0000-4000-8000-000000000002';
const PAPER = 'C1B2C3D4-0000-4000-8000-000000000003_a4_2_2 - White';
const GN_PER_PT = 132 / 72;

/**
 * @param opts.pdf      Uint8Array paper PDF (or null for no PDF attachment)
 * @param opts.pageMm   page size { w, h } in mm
 * @param opts.withStroke  add one ballpoint sample stroke (default true)
 * @param opts.pages    number of pages (default 1)
 * @returns Promise<Uint8Array> the .goodnotes file
 */
export async function makeTemplate({ pdf, pageMm = { w: 210, h: 297 }, withStroke = true, pages = 1, paperName = PAPER } = {}) {
  const wGN = pageMm.w * PT_PER_MM * GN_PER_PT;
  const hGN = pageMm.h * PT_PER_MM * GN_PER_PT;
  const pageIds = [PAGE, ...Array.from({ length: pages - 1 }, (_, i) => `A1B2C3D4-0000-4000-8000-00000000010${i}`)];
  const entries = [
    { name: 'schema.pb', data: fUint(1, 24) },
    { name: 'index.notes.pb', data: delimited(pageIds.map((id) => cat(fStr(1, id), fStr(2, `notes/${id}`)))) },
    { name: 'index.attachments.pb', data: pdf ? delimited([cat(fStr(1, ATT), fStr(2, `attachments/${ATT}`))]) : new Uint8Array() },
    {
      name: 'index.events.pb',
      data: delimited([
        cat(fUint(1, 1), fStr(5, cat(fStr(1, ATT), fUint(5, pdf ? pdf.length : 0)))),
        cat(fUint(1, 2), fStr(2, cat(fStr(2, paperName), fStr(4, pdf ? ATT : 'none'), fStr(8, cat(fFloat(1, wGN), fFloat(2, hGN)))))),
        ...pageIds.map((id) => cat(fUint(1, 3), fStr(54, cat(fStr(2, id), fStr(3, fStr(1, paperName)))))),
      ]),
    },
    ...pageIds.map((id) => ({ name: `notes/${id}`, data: new Uint8Array() })),
    { name: 'thumbnail.jpg', data: Uint8Array.of(0xff, 0xd8, 0xff, 0xd9) },
  ];
  if (pdf) entries.push({ name: `attachments/${ATT}`, data: pdf });
  let zip = new Uint8Array(await writeZip(entries).arrayBuffer());
  if (withStroke) {
    // let our own writer add one ballpoint stroke → template with a sample stroke
    const tpl = await analyzeTemplate(zip.buffer);
    zip = new Uint8Array(await buildGoodnotes(tpl, [[20, 30, 0.5, 40, 32, 0.5, 60, 30, 0.5]], { color: '#000000', width: 0.6 }, null, null, { remap: false }).arrayBuffer());
  }
  return zip;
}

/** Paper PDF drawn by the app itself (paper.js + pdf.js). */
export function appPaperPdf(paperKey, pageMm = { w: 210, h: 297 }) {
  const paper = paperOps(paperKey, 'weiss', pageMm, 0, 8);
  return buildPdf([{ wPt: pageMm.w * PT_PER_MM, hPt: pageMm.h * PT_PER_MM, content: pageContent({ pageMm, paper, strokes: [], includeInk: false }) }]);
}

/**
 * Paper PDF built like other apps do it: Quartz-style flipped CTM, the ruling inside a
 * Form XObject, lines as thin filled rectangles, dots as Bézier circles, the grid as a
 * tiling pattern. kind: 'lines' | 'grid' | 'dots' | 'blank' | 'cornell'.
 */
export function foreignPaperPdf(kind, { pageMm = { w: 210, h: 297 }, step = 7, top = 30, offset = 3 } = {}) {
  const W = pageMm.w * PT_PER_MM, H = pageMm.h * PT_PER_MM, s = step * PT_PER_MM;
  const n = (v) => (Math.round(v * 1000) / 1000).toString();
  const form = [];
  let pattern = null;
  if (kind === 'lines' || kind === 'cornell') {
    for (let y = top * PT_PER_MM; y < H - 20; y += s) form.push(`0 ${n(y)} ${n(W)} 0.5 re f`);
    if (kind === 'cornell') form.push(`${n(60 * PT_PER_MM)} 0 0.8 ${n(H)} re f`);
  } else if (kind === 'dots') {
    const r = 0.8, k = r * 0.5523;
    for (let y = offset * PT_PER_MM; y < H; y += s) {
      for (let x = offset * PT_PER_MM; x < W; x += s) {
        form.push(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c f`);
      }
    }
  } else if (kind === 'grid') {
    pattern = `0.6 g 0 0 ${n(s)} 0.4 re f 0 0 0.4 ${n(s)} re f`;
    form.push(`/Pattern cs /P1 scn 0 0 ${n(W)} ${n(H)} re f`);
  }
  const formStream = `0.7 0.75 0.8 rg\n${form.join('\n')}`;
  const page = `1 1 1 rg 0 0 ${n(W)} ${n(H)} re f\nq 1 0 0 -1 0 ${n(H)} cm /Fm1 Do Q`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 ${n(W)} ${n(H)}] >>`,
    '<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /Fm1 5 0 R >> >> >>',
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    `<< /Type /XObject /Subtype /Form /BBox [0 0 ${n(W)} ${n(H)}] /Resources << /Pattern << /P1 6 0 R >> >> /Length ${formStream.length} >>\nstream\n${formStream}\nendstream`,
    pattern
      ? `<< /Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 ${n(s)} ${n(s)}] /XStep ${n(s)} /YStep ${n(s)} /Matrix [1 0 0 1 ${n(offset * PT_PER_MM)} ${n(offset * PT_PER_MM)}] /Resources << >> /Length ${pattern.length} >>\nstream\n${pattern}\nendstream`
      : '<< >>',
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc.encode(out);
}

/** Simple synthetic handwriting: every glyph ends exactly on the baseline (y = 0). */
export function makeFont() {
  const glyphs = {};
  const small = 'acemnorsuvwxzäöüß';
  const desc = 'gjpqy';
  const chars = 'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?-–()"\'/';
  for (const ch of chars) {
    const top = small.includes(ch) ? -0.5 : desc.includes(ch) ? -0.5 : /[.,:;\-–]/.test(ch) ? -0.15 : -1;
    const bottom = desc.includes(ch) ? 0.45 : 0;
    const w = /[.,:;!'|]/.test(ch) ? 0.12 : 0.42;
    const stroke = [0, top, 0.5, 0, bottom, 0.5, w * 0.5, 0, 0.5, w, 0, 0.5, w, top, 0.5];
    glyphs[ch] = [{ s: [stroke] }, { s: [stroke.map((v, i) => (i % 3 === 1 ? v * 0.97 : v))] }];
  }
  return { version: 1, glyphs };
}
