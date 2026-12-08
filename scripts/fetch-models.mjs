// Lädt Laufzeit und Modelle der Erkennung auf dem Gerät (PP-OCRv6 small + medium, ONNX Runtime Web) einmalig nach
// models/ und prüft Größe und SHA-256. Von dort liefert die eigene Website sie aus (/models/…): beim Entwickeln der
// Dev-Server, im Betrieb Cloudflare (statische Dateien, siehe scripts/build-worker.mjs und wrangler.jsonc).
//
//   node scripts/fetch-models.mjs
//
// Quellen: jsDelivr (npm-Paket onnxruntime-web, feste Version) und Hugging Face (offizielle PaddlePaddle-Modelle,
// fester Commit). Lizenzen: ONNX Runtime MIT, PP-OCRv6 Apache-2.0 – Hinweise in models/LIZENZEN.txt.
// Der zweite Erkenner (PP-OCRv6 medium) wird hier aus der Originaldatei umgewandelt: Gewichte als float16 gespeichert
// (halbe Größe, scripts/onnx-fp16.mjs) und in Teile < 25 MiB zerlegt; das Ergebnis muss die in js/local-ocr.js
// festgehaltene Prüfsumme haben (die Umwandlung ist deterministisch).
// Fehlt models/, lädt die App dieselben Dateien direkt aus diesen Quellen (gleiche Prüfsummen).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_OCR } from '../js/local-ocr.js';
import { float16Weights, splitBytes } from './onnx-fp16.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = join(ROOT, 'models');
const UA = 'handschrift-modelle/1.0 (download script)';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const targetOf = (url) => join(OUT, url.slice('/models/'.length));

async function download(f) {
  for (const url of f.urls.filter((u) => /^https:/.test(u))) {
    try {
      process.stdout.write(`↓ ${f.name} (${(f.bytes / 1e6).toFixed(1)} MB) … `);
      const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const b = Buffer.from(await res.arrayBuffer());
      if (b.length !== f.bytes) throw new Error(`Größe ${b.length} statt ${f.bytes}`);
      if (sha(b) !== f.sha256) throw new Error('Prüfsumme stimmt nicht');
      console.log('ok');
      return b;
    } catch (err) {
      console.log(`Fehler: ${err.message}`);
    }
  }
  return null;
}

mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const f of [LOCAL_OCR.ort, LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec]) {
  const target = targetOf(f.urls.find((u) => u.startsWith('/models/')));
  if (existsSync(target)) {
    const b = readFileSync(target);
    if (b.length === f.bytes && sha(b) === f.sha256) {
      console.log(`✓ ${f.name} (vorhanden)`);
      continue;
    }
  }
  const b = await download(f);
  if (b) writeFileSync(target, b);
  else failed++;
}

// Zweiter Erkenner: Teile vorhanden und zusammen richtig? Sonst Original laden, umwandeln, zerlegen.
{
  const f = LOCAL_OCR.rec2;
  const have = f.parts.map(targetOf).every((p) => existsSync(p));
  const joined = have ? Buffer.concat(f.parts.map((p) => readFileSync(targetOf(p)))) : null;
  if (joined && joined.length === f.bytes && sha(joined) === f.sha256) console.log(`✓ ${f.name} (vorhanden)`);
  else {
    const orig = await download(f.alt);
    if (!orig) failed++;
    else {
      const r = float16Weights(new Uint8Array(orig.buffer, orig.byteOffset, orig.length));
      if (r.bytes.length !== f.bytes || sha(r.bytes) !== f.sha256) {
        console.error(`✗ ${f.name}: Umwandlung ergibt ${r.bytes.length} Bytes / andere Prüfsumme als erwartet`);
        failed++;
      } else {
        const parts = splitBytes(r.bytes);
        if (parts.length !== f.parts.length) throw new Error('Anzahl der Teile passt nicht zu js/local-ocr.js');
        parts.forEach((p, i) => writeFileSync(targetOf(f.parts[i]), p));
        console.log(`✓ ${f.name}: ${r.converted} Gewichte als float16 (größte Abweichung ${(r.maxRelErr * 100).toFixed(3)} % des Tensor-Maximums), ${parts.length} Teile`);
      }
    }
  }
}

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

ppocrv6-medium-rec-fp16.part1, ppocrv6-medium-rec-fp16.part2
  PP-OCRv6 medium rec (PaddleOCR, PaddlePaddle Authors) – Apache License 2.0
  https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE
  Quelle: https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx (ONNX-Export)
  Geändert (scripts/onnx-fp16.mjs): große Gewichte als float16 gespeichert, beim Laden per Cast wieder float32;
  die Datei ist in zwei Teile zerlegt, die App hängt sie wieder aneinander.
`,
);
if (failed) {
  console.error(`${failed} Datei(en) fehlen – die App lädt sie dann aus den öffentlichen Quellen.`);
  process.exit(1);
}
const total = [LOCAL_OCR.ort, LOCAL_OCR.wasm, LOCAL_OCR.det, LOCAL_OCR.rec, LOCAL_OCR.rec2].reduce((a, f) => a + f.bytes, 0);
console.log(`Fertig: ${OUT} (${(total / 1e6).toFixed(0)} MB)`);
