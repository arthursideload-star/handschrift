// Lädt Laufzeit und Modelle der Erkennung auf dem Gerät (PP-OCRv6 small, ONNX Runtime Web) einmalig nach models/
// und prüft Größe und SHA-256. Von dort liefert die eigene Website sie aus (/models/…): beim Entwickeln der
// Dev-Server, im Betrieb Cloudflare (statische Dateien, siehe scripts/build-worker.mjs und wrangler.jsonc).
//
//   node scripts/fetch-models.mjs
//
// Quellen: jsDelivr (npm-Paket onnxruntime-web, feste Version) und Hugging Face (offizielle PaddlePaddle-Modelle,
// fester Commit). Lizenzen: ONNX Runtime MIT, PP-OCRv6 Apache-2.0 – Hinweise in models/LIZENZEN.txt.
// Fehlt models/, lädt die App dieselben Dateien direkt aus diesen Quellen (gleiche Prüfsummen).
// Dazu pdf.js und Tesseract nach lib/ (scripts/libs.mjs), damit die Seite kein Skript mehr von jsDelivr braucht.
// Kommt Node nicht durch einen Proxy, übernimmt curl.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_OCR } from '../js/local-ocr.js';
import { LIBS, LIB_CDN, LIB_LICENSES } from './libs.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = join(ROOT, 'models');
const UA = 'handschrift-modelle/1.0 (download script)';
const sha = (b) => createHash('sha256').update(b).digest('hex');

const files = [
  ...[LOCAL_OCR.ort, LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec].map((f) => ({ ...f, target: join(OUT, f.urls.find((u) => u.startsWith('/models/')).slice('/models/'.length)), urls: f.urls.filter((u) => /^https:/.test(u)) })),
  ...LIBS.map((f) => ({ ...f, name: f.file, target: join(ROOT, 'lib', f.file), urls: [LIB_CDN + f.npm] })),
];

async function download(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    try {
      return execFileSync('curl', ['-sSfL', '--retry', '2', '-A', UA, url], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      throw err; // auch curl kam nicht durch: den ersten Fehler melden
    }
  }
}

let failed = 0;
for (const f of files) {
  mkdirSync(dirname(f.target), { recursive: true });
  if (existsSync(f.target)) {
    const b = readFileSync(f.target);
    if (b.length === f.bytes && sha(b) === f.sha256) {
      console.log(`✓ ${f.name} (vorhanden)`);
      continue;
    }
  }
  let ok = false;
  for (const url of f.urls) {
    try {
      process.stdout.write(`↓ ${f.name} (${(f.bytes / 1e6).toFixed(1)} MB) … `);
      const b = await download(url);
      if (b.length !== f.bytes) throw new Error(`Größe ${b.length} statt ${f.bytes}`);
      if (sha(b) !== f.sha256) throw new Error('Prüfsumme stimmt nicht');
      writeFileSync(f.target, b);
      console.log('ok');
      ok = true;
      break;
    } catch (err) {
      console.log(`Fehler: ${err.message}`);
    }
  }
  if (!ok) failed++;
}
writeFileSync(join(ROOT, 'lib', 'LIZENZEN.txt'), LIB_LICENSES);
writeFileSync(
  join(OUT, 'LIZENZEN.txt'),
  `Erkennung auf dem Gerät – Dateien in diesem Ordner

ort.wasm.bundle.min.mjs, ort-wasm-simd-threaded.wasm
  ONNX Runtime Web ${LOCAL_OCR.ortVersion} – Copyright (c) Microsoft Corporation – MIT License
  https://github.com/microsoft/onnxruntime/blob/main/LICENSE

ppocrv6-small-det.onnx, ppocrv6-small-rec.onnx
  PP-OCRv6 small (PaddleOCR, PaddlePaddle Authors) – Apache License 2.0
  https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE
  Quelle: https://huggingface.co/PaddlePaddle (ONNX-Export, unverändert)

Vollständige Lizenztexte: https://deinehandschrift.com/lizenzen.txt
`,
);
if (failed) {
  console.error(`${failed} Datei(en) fehlen – die App lädt sie dann aus den öffentlichen Quellen.`);
  process.exit(1);
}
console.log(`Fertig: models/ und lib/ (${(files.reduce((a, f) => a + f.bytes, 0) / 1e6).toFixed(0)} MB)`);
