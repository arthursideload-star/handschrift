// Gemeinsames der Prüfstände mit echten Arbeitsblättern
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { SHEETS } from './sheets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';

export function alleBlaetter() {
  const MAN = join(HERE, 'manifests');
  return [...SHEETS, ...readdirSync(MAN).filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(readFileSync(join(MAN, f), 'utf8')))];
}

export function cutPdf(src, pages, dst, tmp) {
  const files = pages.map((p) => { const f = join(tmp, `p${p}.pdf`); execFileSync('pdfseparate', ['-f', String(p), '-l', String(p), src, f]); return f; });
  if (files.length === 1) writeFileSync(dst, readFileSync(files[0]));
  else execFileSync('pdfunite', [...files, dst]);
}

export function cdnFile(u) {
  let m;
  if ((m = u.match(/^\/npm\/tesseract\.js@5\.1\.1\/dist\/(.+)$/))) return `${NM}/tesseract.js/dist/${m[1]}`;
  if ((m = u.match(/^\/npm\/tesseract\.js-core@5\.1\.0\/(.+)$/))) return `${NM}/tesseract.js-core/${m[1]}`;
  if ((m = u.match(/^\/npm\/@tesseract\.js-data\/deu@1\.0\.0\/4\.0\.0_best_int\/(.+)$/))) return `${NM}/@tesseract.js-data/deu/4.0.0_best_int/${m[1]}`;
  if ((m = u.match(/^\/npm\/pdfjs-dist@3\.11\.174\/build\/(.+)$/))) return `${NM}/pdfjs-dist/build/${m[1]}`;
  return null;
}

/** (läuft im Browser) Seitenbild wie ein schiefes, ungleich beleuchtetes Handyfoto verfälschen */
export const toPhoto = async ([pngB64, hard]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + pngB64; await img.decode();
  const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#6b6258'; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, H / 2); g.rotate((hard ? -3 : 1.5) * Math.PI / 180); g.scale(0.94, 0.94); g.drawImage(img, -W / 2, -H / 2); g.restore();
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(255,250,235,0)'); gr.addColorStop(1, 'rgba(40,30,20,0.3)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const d = g.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * 18; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1];
};

export const karte = (m) => {
  if (!m) return null;
  const b = Buffer.from(m.bits, 'base64'), data = new Uint8Array(m.w * m.h);
  for (let i = 0; i < data.length; i++) data[i] = (b[i >> 3] >> (i & 7)) & 1;
  return { w: m.w, h: m.h, data };
};
/** Eingelesene Seiten (einlesen.mjs) → sheet für analyzeSheet/fillSheet */
export function ladeSeiten(name, ordner = join(HERE, 'seiten')) {
  const f = join(ordner, `${name}.json.gz`);
  if (!existsSync(f)) return null;
  const s = JSON.parse(gunzipSync(readFileSync(f)));
  for (const p of s.pages) if (p.scan) (p.scan.occ = karte(p.scan.occ)), (p.scan.dark = karte(p.scan.dark));
  return s;
}
