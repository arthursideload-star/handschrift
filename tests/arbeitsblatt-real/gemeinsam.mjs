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

/** (läuft im Browser) Handyfoto: scharf (rund 2500 × 3500 Bildpunkte), aber perspektivisch verzerrt, auf dem Tisch, mit Schattenverlauf, leicht unscharf */
export const toHandy = async ([pngB64, seed = 1]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + pngB64; await img.decode();
  const w = img.width, h = img.height, q = document.createElement('canvas'); q.width = w; q.height = h;
  const qg = q.getContext('2d', { willReadFrequently: true }); qg.filter = 'blur(0.9px)'; qg.drawImage(img, 0, 0);
  const src = qg.getImageData(0, 0, w, h).data;
  let s = 97 * seed + 13; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const W = Math.round(w * 1.12), H = Math.round(h * 1.1), j = () => (rnd() - 0.5) * 0.05 * w;
  // Ecken des Blatts im Foto: oben etwas schmaler (schräg von unten fotografiert)
  const E = [[0.09 * w + j(), 0.05 * h + j()], [1.03 * w + j(), 0.05 * h + j()], [1.06 * w + j(), 1.05 * h + j()], [0.06 * w + j(), 1.05 * h + j()]];
  // Abbildung Foto → Blatt (Homographie über vier Punkte)
  const A = [], B = [], Z = [[0, 0], [w, 0], [w, h], [0, h]];
  E.forEach(([x, y], i) => { const [u, v] = Z[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v); });
  for (let i = 0; i < 8; i++) { let p = i; for (let r = i; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [B[i], B[p]] = [B[p], B[i]]; for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; B[r] -= f * B[i]; } }
  const m = B.map((b, i) => b / A[i][i]);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), out = g.createImageData(W, H), d = out.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = m[6] * x + m[7] * y + 1, u = (m[0] * x + m[1] * y + m[2]) / n, v = (m[3] * x + m[4] * y + m[5]) / n, i = (y * W + x) * 4;
    const light = 0.97 - 0.2 * (x / W) * (y / H) - 0.1 * Math.max(0, (x / W) - 0.7), r = (rnd() - 0.5) * 9;
    let R = 118, G = 96, Bl = 74;
    if (u >= 0 && v >= 0 && u < w - 1 && v < h - 1) { const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, k = (y0 * w + x0) * 4, mix = (o) => (src[k + o] * (1 - fx) + src[k + 4 + o] * fx) * (1 - fy) + (src[k + w * 4 + o] * (1 - fx) + src[k + w * 4 + 4 + o] * fx) * fy; (R = 12 + 0.93 * mix(0)), (G = 11 + 0.92 * mix(1)), (Bl = 10 + 0.88 * mix(2)); }
    (d[i] = R * light + r), (d[i + 1] = G * light + r), (d[i + 2] = Bl * light + r), (d[i + 3] = 255);
  }
  g.putImageData(out, 0, 0);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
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
