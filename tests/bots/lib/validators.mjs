// Unabhängige Prüfer für exportierte Dateien (kein App-Code: PNG/PDF/ZIP werden hier selbst gelesen).
import zlib from 'node:zlib';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './config.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Dekodiert 8-Bit-PNG (Typ 2/6) und liefert Pixel (RGBA). */
function decodePng(buf) {
  let p = 8;
  let ihdr = null;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!ihdr) throw new Error('IHDR fehlt');
  if (ihdr.depth !== 8 || ![2, 6].includes(ihdr.color) || ihdr.interlace) return { ihdr, pixels: null };
  const bpp = ihdr.color === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = ihdr.w * bpp;
  if (raw.length < (stride + 1) * ihdr.h) throw new Error('IDAT zu kurz');
  const out = Buffer.alloc(stride * ihdr.h);
  for (let y = 0; y < ihdr.h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
  }
  return { ihdr, pixels: out, bpp };
}

/**
 * @param opts { bg?: '#rrggbb', transparent?: boolean, aspect?: number (w/h), minInk?: number }
 */
export function checkPng(buf, opts = {}) {
  const errors = [];
  const info = {};
  if (!buf || buf.length < 100) return { ok: false, errors: [`PNG fast leer (${buf ? buf.length : 0} Byte)`], info };
  if (!buf.subarray(0, 8).equals(PNG_SIG)) return { ok: false, errors: ['PNG-Signatur falsch'], info };
  try {
    const { ihdr, pixels, bpp } = decodePng(buf);
    info.w = ihdr.w;
    info.h = ihdr.h;
    if (!ihdr.w || !ihdr.h) errors.push('Breite/Höhe 0');
    if (opts.aspect) {
      const a = ihdr.w / ihdr.h;
      if (Math.abs(a - opts.aspect) / opts.aspect > 0.02) errors.push(`Seitenverhältnis ${a.toFixed(3)} statt ${opts.aspect.toFixed(3)}`);
    }
    if (pixels) {
      const n = ihdr.w * ihdr.h;
      const px = (i, k) => pixels[i * bpp + k];
      if (opts.transparent) {
        let inkPx = 0;
        for (let i = 0; i < n; i++) if (bpp === 4 && px(i, 3) > 20) inkPx++;
        info.ink = inkPx;
        if (bpp !== 4) errors.push('Nur-Schrift-PNG hat keinen Alphakanal');
        else {
          if (!inkPx) errors.push('Nur-Schrift-PNG ist komplett durchsichtig (keine Schrift)');
          if (px(0, 3) > 20) errors.push('Ecke oben links ist nicht durchsichtig');
        }
      } else {
        // Papierfarbe = häufigste Farbe (Pixel (0,0) kann auf einer Gitterlinie liegen)
        const hist = new Map();
        for (let i = 0; i < n; i += 61) {
          const k = (px(i, 0) << 16) | (px(i, 1) << 8) | px(i, 2);
          hist.set(k, (hist.get(k) || 0) + 1);
        }
        const top = [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const bg = [(top >> 16) & 255, (top >> 8) & 255, top & 255];
        info.bg = '#' + bg.map((v) => v.toString(16).padStart(2, '0')).join('');
        if (opts.bg) {
          const want = [1, 3, 5].map((k) => parseInt(opts.bg.slice(k, k + 2), 16));
          if (want.some((v, k) => Math.abs(v - bg[k]) > 3)) errors.push(`Papierfarbe ${info.bg} statt ${opts.bg}`);
        }
        let ink = 0;
        // Stichprobe jedes 3. Pixel genügt
        for (let i = 0; i < n; i += 3) {
          const d = Math.abs(px(i, 0) - bg[0]) + Math.abs(px(i, 1) - bg[1]) + Math.abs(px(i, 2) - bg[2]);
          if (d > 120) ink++;
        }
        info.ink = ink;
        if (opts.minInk != null && ink < opts.minInk) errors.push(`kaum Tinte im Bild (${ink} Pixel) – Seite sieht leer aus`);
      }
    } else info.note = 'Pixeldaten nicht geprüft (Format)';
  } catch (e) {
    errors.push('PNG nicht dekodierbar: ' + e.message);
  }
  return { ok: !errors.length, errors, info };
}

/** PDF: Kopf, %%EOF, xref-Offsets, Seitenzahl, Format. Nutzt zusätzlich pdfinfo, falls vorhanden. */
export function checkPdf(buf, opts = {}) {
  const errors = [];
  const info = {};
  if (!buf || buf.length < 200) return { ok: false, errors: [`PDF fast leer (${buf ? buf.length : 0} Byte)`], info };
  const s = buf.toString('latin1');
  if (!s.startsWith('%PDF-')) errors.push('Kein %PDF-Header');
  if (!/%%EOF\s*$/.test(s.slice(-32))) errors.push('%%EOF am Ende fehlt');
  const sx = s.match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if (!sx) errors.push('startxref fehlt');
  else {
    const off = Number(sx[1]);
    if (s.slice(off, off + 4) !== 'xref') errors.push(`startxref zeigt nicht auf "xref" (${off})`);
    else {
      const m = s.slice(off).match(/^xref\s+0\s+(\d+)\s+/);
      if (m) {
        const count = Number(m[1]);
        const lines = s.slice(off + m[0].length).split('\n');
        for (let id = 1; id < count; id++) {
          const o = Number(lines[id].slice(0, 10));
          if (!s.startsWith(`${id} 0 obj`, o)) {
            errors.push(`xref-Eintrag ${id} zeigt nicht auf "${id} 0 obj"`);
            break;
          }
        }
      }
    }
  }
  info.pages = (s.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  const mb = s.match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/);
  if (mb) info.mediaPt = [Number(mb[1]), Number(mb[2])];
  if (opts.pages != null && info.pages !== opts.pages) errors.push(`${info.pages} Seiten statt ${opts.pages}`);
  if (opts.mediaMm && info.mediaPt) {
    const [w, h] = info.mediaPt.map((v) => (v * 25.4) / 72);
    if (Math.abs(w - opts.mediaMm[0]) > 1 || Math.abs(h - opts.mediaMm[1]) > 1) errors.push(`Seitengröße ${w.toFixed(1)}×${h.toFixed(1)} mm statt ${opts.mediaMm.join('×')} mm`);
  }
  // Zweite Meinung: Poppler
  try {
    const dir = join(tmpdir(), `hs-pdf-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(dir, { recursive: true });
    const f = join(dir, 'x.pdf');
    writeFileSync(f, buf);
    const r = spawnSync('pdfinfo', [f], { encoding: 'utf8', timeout: 15000 });
    if (r.error && r.error.code === 'ENOENT') info.pdfinfo = 'nicht installiert';
    else {
      const out = (r.stdout || '') + (r.stderr || '');
      if (r.status !== 0 || /error/i.test(r.stderr || '')) errors.push('pdfinfo meldet: ' + (r.stderr || out).split('\n')[0].trim());
      const pg = out.match(/Pages:\s+(\d+)/);
      if (pg) {
        info.pdfinfoPages = Number(pg[1]);
        if (opts.pages != null && Number(pg[1]) !== opts.pages) errors.push(`pdfinfo: ${pg[1]} Seiten statt ${opts.pages}`);
      }
    }
    if (opts.rasterTo) {
      spawnSync('pdftoppm', ['-r', '36', '-png', '-f', '1', '-l', '1', f, opts.rasterTo], { timeout: 20000 });
    }
    rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    info.pdfinfo = 'Fehler: ' + e.message;
  }
  return { ok: !errors.length, errors, info };
}

/** ZIP: Endverzeichnis, Einträge, CRC32 jedes Eintrags. */
export function checkZip(buf) {
  const errors = [];
  const info = { entries: [] };
  if (!buf || buf.length < 22) return { ok: false, errors: ['ZIP fast leer'], info };
  if (buf.readUInt32LE(0) !== 0x04034b50) errors.push('Kein ZIP-Header (PK\\x03\\x04)');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { ok: false, errors: [...errors, 'Endverzeichnis (EOCD) fehlt'], info };
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  try {
    for (let i = 0; i < count; i++) {
      if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Zentralverzeichnis beschädigt');
      const method = buf.readUInt16LE(p + 10);
      const crc = buf.readUInt32LE(p + 16);
      const csize = buf.readUInt32LE(p + 20);
      const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
      const lo = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl);
      p += 46 + nl + el + cl;
      if (buf.readUInt32LE(lo) !== 0x04034b50) throw new Error(`Lokaler Header von ${name} fehlt`);
      const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
      let data = buf.subarray(start, start + csize);
      if (method === 8) data = zlib.inflateRawSync(data);
      else if (method !== 0) throw new Error(`Methode ${method} bei ${name}`);
      if (zlib.crc32(data) !== crc) errors.push(`CRC-Fehler in ${name}`);
      info.entries.push({ name, size: data.length, data });
    }
  } catch (e) {
    errors.push('ZIP defekt: ' + e.message);
  }
  return { ok: !errors.length, errors, info };
}

/**
 * GoodNotes: gültiges ZIP + Pflichtdateien + (über den App-Parser) Strichanzahl.
 * Der App-Parser wird nur lesend benutzt; schlägt der Import fehl, wird die Strichprüfung übersprungen.
 */
export async function checkGoodnotes(buf, opts = {}) {
  const z = checkZip(buf);
  const errors = [...z.errors];
  const info = { files: z.info.entries.map((e) => e.name) };
  for (const need of ['index.notes.pb', 'index.events.pb', 'index.attachments.pb']) if (!info.files.includes(need)) errors.push(`${need} fehlt im ZIP`);
  if (!errors.length) {
    try {
      const gn = await import(pathToFileURL(join(REPO_ROOT, 'js/goodnotes.js')).href);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const nb = await gn.readNotebook(ab);
      info.pages = nb.pages.length;
      info.strokes = nb.pages.reduce((a, p) => a + p.strokes.length, 0);
      if (opts.minStrokes != null && info.strokes < opts.minStrokes) errors.push(`nur ${info.strokes} Striche in der .goodnotes-Datei (erwartet ≥ ${opts.minStrokes})`);
      if (info.mediaBox !== undefined) delete info.mediaBox;
      info.mediaBox = nb.mediaBox;
    } catch (e) {
      info.note = 'Strichprüfung übersprungen: ' + e.message;
    }
  }
  return { ok: !errors.length, errors, info };
}

/** Anzahl deutlich unterscheidbarer Farbtöne (Hue-Eimer mit ≥ 30 Pixeln) unter den Tintenpixeln – für „bunt an/aus“. */
export function hueBuckets(buf) {
  const { ihdr, pixels, bpp } = decodePng(buf);
  if (!pixels) return null;
  const n = ihdr.w * ihdr.h;
  const bg = [pixels[0], pixels[1], pixels[2]];
  const counts = new Array(12).fill(0);
  for (let i = 0; i < n; i += 2) {
    const r = pixels[i * bpp], g = pixels[i * bpp + 1], b = pixels[i * bpp + 2];
    if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 200) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx === 0 || (mx - mn) / mx < 0.45) continue;
    let h;
    const d = mx - mn;
    if (mx === r) h = ((g - b) / d + 6) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    counts[Math.floor((h / 6) * 12) % 12]++;
  }
  return counts.filter((c) => c >= 30).length;
}
