// Messlauf „echte Tafelfotos“: jede Aufnahme aus sources.json läuft im Browser (Chromium) durch die echte App-Logik
// – Foto laden, Tafel finden, Ausschnitt entzerren und aufbereiten (js/board-image.js), Text erkennen, in Tafel-Markup
// umwandeln (js/board-doc.js) – und wird gegen die manuelle Referenz (refs/*.txt) bewertet (score.mjs).
//
//   node tests/tafel-real/run.mjs [Optionen]
//     --engine tesseract|paddle|app   tesseract = bisherige Erkennung auf dem Gerät; paddle = PP-OCRv6 direkt (für
//                                      Vergleiche von Modellen/Eingaben); app = genau der Weg der Oberfläche
//                                      (js/board-ocr.js, Worker, Cache)                         (Standard: tesseract)
//     --det tiny|small|medium  --rec tiny|small|medium|latin5   Modelle für --engine paddle  (Standard: small/small)
//     --side 1600              längste Bildseite für den Detektor                              (Standard: 1600)
//     --input gray|enhanced|raw   Eingabe der Erkennung: Graustufen für die Erkennung, aufbereitetes Farbbild oder
//                              nur entzerrtes Foto ohne Aufbereitung                        (Standard: je Engine wie in der App)
//     --quad manual|auto|full  Ausschnitt: von Hand gesetzt (sources.json, wie ein Nutzer ihn zieht), automatisch
//                              erkannt (detectBoard) oder ganzes Foto                         (Standard: manual)
//     --set alt|neu|alle       Bildsatz: Entwicklungssatz (sources.json), Kontrollsatz (sources-neu.json) oder beide
//                                                                                              (Standard: alt)
//     --only R01,R02           nur diese Bilder
//     --tag name               Ergebnis nach tests/tafel-real/results/<name>.json schreiben
//     --views ordner           aufbereitete Bilder und Markup zur Sichtprüfung speichern
//     --port 4337              Port des Test-Servers (für gleichzeitige Läufe verschiedene Ports)
//
// Voraussetzungen: Bilder in tests/tafel-real/img (node tests/tafel-real/fetch.mjs), Tesseract-Dateien unter
// OCR_LIB (node_modules mit tesseract.js@5.1.1, tesseract.js-core@5.1.0, @tesseract.js-data/deu), Modelle unter
// MODELS_DIR (Standard: models/, siehe scripts/fetch-models.mjs). Netzwerk wird nicht gebraucht.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { score, markupToLines, errorSummary, summarize, summaryLine } from './score.mjs';
import { parseMarkup, renderInline } from '../../js/board-doc.js';
import { loadSources } from './sets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const require = createRequire(join(REPO, 'package.json'));
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const arg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const ENGINE = arg('--engine', 'tesseract');
const OPT = {
  engine: ENGINE,
  det: arg('--det', 'small'),
  rec: arg('--rec', 'small'),
  side: +arg('--side', 1600),
  input: arg('--input', ENGINE === 'tesseract' ? 'gray' : 'app'),
  quad: arg('--quad', 'manual'),
  detOpts: arg('--detopts', '') ? JSON.parse(arg('--detopts')) : undefined, // z. B. '{"boxThresh":0.35}' (nur --engine paddle)
};
const ONLY = arg('--only', '') ? arg('--only').split(',') : null;
const TAG = arg('--tag', null);
const VIEWS = arg('--views', null);
const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';
const MODELS = process.env.MODELS_DIR || join(REPO, 'models');
const IMG = join(HERE, 'img');
const PORT = +arg('--port', 4337); // eigener Port je Lauf, wenn mehrere Messläufe gleichzeitig laufen
const BASE = `http://localhost:${PORT}/`;

const SET = arg('--set', 'alt');
const sources = loadSources(SET).filter((s) => !ONLY || ONLY.includes(s.id));
for (const s of sources) {
  if (!existsSync(join(IMG, s.id + s.endung))) {
    console.error(`Bild fehlt: ${s.id}${s.endung} – zuerst  node tests/tafel-real/fetch.mjs`);
    process.exit(1);
  }
}

const harness = `<!doctype html><meta charset="utf-8"><body><script type="module">
import { loadPhoto, detectBoard, processBoard, darkForQuad } from '/js/board-image.js';
import { recognizeCanvas } from '/js/ocr.js';
import { ocrLinesToMarkup } from '/js/board-doc.js';
import { createEngine } from '/js/paddle-ocr.js';
import { PPOCR_V6_DICT } from '/js/ocr-dict.js';
const thumb = (src, max, q = 0.85) => { const k = Math.min(1, max / Math.max(src.width, src.height)); const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
let eng = null, engKey = '';
async function paddle(canvas, o) {
  const key = o.det + '|' + o.rec + '|' + JSON.stringify(o.detOpts || {});
  if (engKey !== key) {
    const ort = await import('/models/ort.wasm.bundle.min.mjs');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { wasm: '/models/ort-wasm-simd-threaded.wasm' };
    ort.env.logLevel = 'error';
    const detName = o.det === 'v5' ? 'ppocrv5-mobile-det' : 'ppocrv6-' + o.det + '-det';
    const recName = o.rec === 'latin5' ? 'latin-ppocrv5-mobile-rec' : 'ppocrv6-' + o.rec + '-rec';
    const buf = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
    const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const det = await ort.InferenceSession.create(await buf('/models/' + detName + '.onnx'), so);
    const rec = await ort.InferenceSession.create(await buf('/models/' + recName + '.onnx'), so);
    const dict = o.rec === 'latin5' ? (await (await fetch('/models/' + recName + '.dict.txt')).text()).split('\\n').filter((l, i, a) => i < a.length - 1 || l) : [...PPOCR_V6_DICT];
    eng = createEngine({ ort, det, rec, dict, detOpts: o.detOpts || {} });
    engKey = key;
  }
  const img = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  return eng.read({ data: img.data, width: img.width, height: img.height }, { maxSide: o.side });
}
window.run = async (b64, type, o) => {
  const blob = await (await fetch('data:' + type + ';base64,' + b64)).blob();
  const file = new File([blob], 'foto' + (type === 'image/png' ? '.png' : '.jpg'), { type });
  const t0 = performance.now();
  const photo = await loadPhoto(file, 4000);
  const det = detectBoard(photo);
  const t1 = performance.now();
  const W = photo.width, H = photo.height;
  const quad = o.quad === 'auto' ? det.quad : o.quad === 'full' || !o.manual ? null : o.manual.map(([x, y]) => [x * (W - 1), y * (H - 1)]);
  // --engine app: genau wie die App (board-ui.js, Weg „Auf dem Gerät“): aufbereitet + nur entzerrt (keepRaw); Tafelfarbe
  // wie in der App: bei Hand-Ecken im Ausschnitt bestimmt, bei unveränderten automatischen Ecken aus dem Foto
  const dark = darkForQuad(det, quad);
  const proc = o.engine === 'app'
    ? await processBoard(photo, quad, { enhance: true, dark, forAI: false, forOCR: false, keepRaw: true })
    : await processBoard(photo, quad, { enhance: o.input !== 'raw', dark, forAI: false, forOCR: true });
  const t2 = performance.now();
  let lines, markup, extra = {};
  if (o.engine === 'tesseract') {
    const r = await recognizeCanvas(o.input === 'enhanced' ? proc.canvas : proc.ocrCanvas);
    lines = r.lines;
    markup = ocrLinesToMarkup(r.lines);
  } else if (o.engine === 'paddle') {
    const src = o.input === 'gray' ? proc.ocrCanvas : proc.canvas;
    const r = await paddle(src, o);
    lines = r.lines;
    markup = ocrLinesToMarkup(r.lines);
    extra = { det: Math.round(r.ms.det), rec: Math.round(r.ms.rec), boxes: r.boxes.length };
  } else {
    const { readBoard } = await import('/js/board-ocr.js');
    const r = await readBoard(proc, {});
    lines = r.lines;
    markup = r.markup;
    extra = { engine: r.info.engine, fallback: r.info.fallback || undefined, det: r.info.ms && Math.round(r.info.ms.det), rec: r.info.ms && Math.round(r.info.ms.rec), rec2: r.info.ms && r.info.ms.rec2 != null ? Math.round(r.info.ms.rec2) : undefined, second: r.info.second || undefined, secondMissing: r.info.secondMissing || undefined };
  }
  const t3 = performance.now();
  const nq = (q) => q && q.map(([x, y]) => [+(x / (W - 1)).toFixed(4), +(y / (H - 1)).toFixed(4)]);
  return {
    photo: { w: W, h: H }, det: { quad: nq(det.quad), kind: det.kind, dark: det.dark, method: det.method },
    procDark: proc.dark, warped: { w: proc.canvas.width, h: proc.canvas.height }, letterPx: Math.round(proc.letterPx),
    ms: { detect: Math.round(t1 - t0), process: Math.round(t2 - t1), ocr: Math.round(t3 - t2), ...extra },
    markup, lines: lines.map((l) => ({ text: l.text, x0: Math.round(l.x0), y0: Math.round(l.y0), x1: Math.round(l.x1), y1: Math.round(l.y1), conf: l.conf != null ? Math.round(l.conf) : null, words: (l.words || []).map((w) => ({ text: w.text, conf: w.conf != null ? Math.round(w.conf) : null, mean: w.mean != null ? Math.round(w.mean) : undefined })) })),
    view: o.views ? thumb(proc.canvas, 1400) : null, viewOcr: o.views && proc.ocrCanvas ? thumb(proc.ocrCanvas, 1400) : null,
  };
};
window.ready = true;
</script>`;

// Fläche und Überdeckung zweier Vierecke (für die Güte der automatischen Tafelerkennung)
function quadIoU(a, b) {
  const A = a || [[0, 0], [1, 0], [1, 1], [0, 1]], B = b || [[0, 0], [1, 0], [1, 1], [0, 1]];
  const inside = (q, x, y) => {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
      const c = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
      if (c !== 0) {
        if (s === 0) s = Math.sign(c);
        else if (Math.sign(c) !== s) return false;
      }
    }
    return true;
  };
  let ia = 0, ib = 0, both = 0;
  const N = 120;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, y = (j + 0.5) / N;
    const pa = inside(A, x, y), pb = inside(B, x, y);
    ia += pa, ib += pb, both += pa && pb;
  }
  return both / (ia + ib - both || 1);
}

const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { cwd: REPO, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const out = { opt: OPT, set: SET, at: new Date().toISOString(), results: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const cdn = (u) => {
    let m;
    if ((m = u.match(/^\/npm\/tesseract\.js@5\.1\.1\/dist\/(.+)$/))) return `${NM}/tesseract.js/dist/${m[1]}`;
    if ((m = u.match(/^\/npm\/tesseract\.js-core@5\.1\.0\/(.+)$/))) return `${NM}/tesseract.js-core/${m[1]}`;
    if ((m = u.match(/^\/npm\/@tesseract\.js-data\/deu@1\.0\.0\/4\.0\.0_best_int\/(.+)$/))) return `${NM}/@tesseract.js-data/deu/4.0.0_best_int/${m[1]}`;
    if ((m = u.match(/^\/npm\/onnxruntime-web@1\.31\.1\/dist\/(.+)$/))) return join(MODELS, m[1]);
    return null;
  };
  const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
  const serve = (route, f) => {
    if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, body: readFileSync(realpathSync(f)), headers: { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'access-control-allow-origin': '*' } });
  };
  // keine Verbindungen nach außen: CDN-Dateien und Modelle kommen von der Platte
  await ctx.route('https://cdn.jsdelivr.net/**', (route) => serve(route, cdn(new URL(route.request().url()).pathname)));
  await ctx.route('https://huggingface.co/**', (route) => route.fulfill({ status: 404, body: '' }));
  await ctx.route(`${BASE}models/**`, (route) => serve(route, join(MODELS, decodeURIComponent(new URL(route.request().url()).pathname.slice('/models/'.length)))));
  await ctx.route(`${BASE}__real.html`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: harness }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('Seitenfehler:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('Konsole:', m.text()));
  await page.goto(`${BASE}__real.html`);
  await page.waitForFunction(() => window.ready);
  if (VIEWS) mkdirSync(VIEWS, { recursive: true });

  for (const s of sources) {
    const file = join(IMG, s.id + s.endung);
    const type = /png$/i.test(s.endung) ? 'image/png' : 'image/jpeg';
    process.stdout.write(`${s.id} … `);
    const r = await page.evaluate(([b, t, o]) => window.run(b, t, o), [readFileSync(file).toString('base64'), type, { ...OPT, manual: s.ausschnitt, views: !!VIEWS }]);
    const ref = readFileSync(join(HERE, 'refs', s.id + '.txt'), 'utf8');
    const res = score(ref, markupToLines(r.markup, { parseMarkup, renderInline }));
    const iou = quadIoU(r.det.quad, s.ausschnitt);
    if (VIEWS) {
      const save = (name, url) => url && writeFileSync(join(VIEWS, name), Buffer.from(url.split(',')[1], 'base64'));
      save(`${s.id}-aufbereitet.jpg`, r.view);
      save(`${s.id}-erkennung.jpg`, r.viewOcr);
      writeFileSync(join(VIEWS, `${s.id}-markup.txt`), r.markup);
    }
    const { view, viewOcr, ...keep } = r;
    const { hypWordList, ...scoreKeep } = res;
    out.results.push({ id: s.id, tafel: s.tafel, abdeckung: s.abdeckung, ...keep, detIoU: +iou.toFixed(3), score: scoreKeep });
    console.log(`CER ${(res.cer * 100).toFixed(1)} %  WER ${(res.wer * 100).toFixed(1)} %  Zeilen ${res.linesFound}/${res.refLines}  fehlend ${res.missingWords.length}  erfunden ${res.inventedUnmarked}+${res.inventedMarked}m  falsch ${res.wrongUnmarked}+${res.wrongMarked}m  Struktur ${res.structure.crossRegion}x/${res.structure.merged}z/${res.structure.split}g/${(res.structure.order * 100).toFixed(0)}%  ${r.ms.ocr} ms  [${r.det.kind}${r.det.dark ? ', dunkel' : ''}, IoU ${iou.toFixed(2)}]`);
    console.log(`     ${errorSummary(res, 5)}`);
  }
} finally {
  await browser.close();
  server.kill();
}
out.summary = summarize(out.results);
console.log(`\n${summaryLine(out.summary)}`);
if (TAG) {
  mkdirSync(join(HERE, 'results'), { recursive: true });
  writeFileSync(join(HERE, 'results', `${TAG}.json`), JSON.stringify(out, null, 1));
  console.log(`→ tests/tafel-real/results/${TAG}.json`);
}
