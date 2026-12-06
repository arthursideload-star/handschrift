// Prüfstand „Foto → Handschrift“: 10 Tafel-Szenarien (scenarios.mjs) werden als Foto gezeichnet (Perspektive, Licht,
// Schatten, Spiegelung, Rauschen, Unschärfe, Wischspuren) und durch die echte App-Logik geschickt:
//
//   1. Bild (js/board-image.js): Tafel/Blatt finden (Eckenfehler gegen die wahren Ecken), entzerren, aufbereiten,
//      Bilder für die KI planen (Anzahl, Größe, Bild-Tokens → Kosten)
//   2. Text: Sollantwort der KI (oder mit --live die echte Antwort von Claude über scripts/tafel-handler.mjs)
//      → Tafel-Markup (js/board-doc.js): kommt jede Zeile vollständig und unverändert an? Unsichere Stellen?
//   3. Handschrift (js/notes-layout.js): jedes Zeichen gesetzt? Alles auf der Seite? Seitenzahl, Ersatz-Formelzeichen
//   4. Erkennung auf dem Gerät (Tesseract, falls OCR_LIB vorhanden): Zeichenfehlerrate vorher (alter Weg: ganzes Foto)
//      und nachher (entzerrter, aufbereiteter Ausschnitt)
//
//   node tests/tafel-pruefstand/run.mjs [Name-Filter] [--font schrift.json] [--out ordner] [--no-ocr] [--live] [--save]
//
// --live schickt die Bilder wirklich an Claude (braucht ANTHROPIC_API_KEY, kostet ca. 0,05–0,25 $ je Szenario).
// --save schreibt die Ergebnistabelle zusätzlich nach tests/tafel-pruefstand/ERGEBNIS.md.
// Ohne --font: einfache Testschrift aus tests/fixtures.mjs (viele Zeichen fehlen dann – nur für die Logik).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { SCENARIOS, idealAnswer, sceneHtml } from './scenarios.mjs';
import { signedIn } from '../login-helper.mjs';
import { makeFont } from '../fixtures.mjs';
import { renderInline } from '../../js/board-doc.js';
import { normalizeChar } from '../../js/charset.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const require = createRequire(join(REPO, 'package.json'));
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const argVal = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const filter = args.find((a, i) => !a.startsWith('--') && !['--font', '--out'].includes(args[i - 1]));
const NM = process.env.OCR_LIB || '/tmp/ocrlib/node_modules';
const OCR = !args.includes('--no-ocr') && existsSync(join(NM, 'tesseract.js'));
const LIVE = args.includes('--live');
const FONT = argVal('--font');
const outDir = argVal('--out') || join(tmpdir(), 'tafel-pruefstand');
mkdirSync(outDir, { recursive: true });
if (LIVE && !process.env.ANTHROPIC_API_KEY) {
  console.error('--live braucht ANTHROPIC_API_KEY');
  process.exit(1);
}
const font = FONT ? JSON.parse(readFileSync(FONT, 'utf8')) : makeFont();
const PORT = 4331;
const BASE = `http://localhost:${PORT}/`;
const PRICE = { input: 4, output: 20 }; // $ je 1 Mio. Tokens (Standardmodell, siehe scripts/tafel-handler.mjs); Cache-Lesen 0,05×, Cache-Schreiben 1,25×
const SYSTEM_TOKENS = 1900; // Systemanweisung + Schema (gemessen grob: ~7 300 Zeichen)

const harness = `<!doctype html><meta charset="utf-8"><body><script type="module">
import { loadPhoto, detectBoard, processBoard, visionTokens } from '/js/board-image.js';
import { recognizeCanvas, recognizeImage } from '/js/ocr.js';
import { aiToMarkup, ocrLinesToMarkup, markupPlainText, missingLines, findUnsure } from '/js/board-doc.js';
import { layoutNotes } from '/js/notes-layout.js';
import { paperGeometry, paperOps, DEFAULT_MARGIN } from '/js/paper.js';
import { renderPage } from '/js/render.js';
const b64 = (blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
const thumb = (src, max, q = 0.8) => { const k = Math.min(1, max / Math.max(src.width, src.height)); const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
window.prepare = async (photoB64, ocr) => {
  const blob = await (await fetch('data:image/jpeg;base64,' + photoB64)).blob();
  const file = new File([blob], 'foto.jpg', { type: 'image/jpeg' });
  const t0 = performance.now();
  const photo = await loadPhoto(file, 4000);
  const det = detectBoard(photo);
  const t1 = performance.now();
  const proc = await processBoard(photo, det.quad, { dark: det.dark, forAI: true, forOCR: ocr });
  const t2 = performance.now();
  const images = [];
  for (const im of proc.images) images.push({ w: im.w, h: im.h, role: im.role, x: im.x, y: im.y, tw: im.tw, th: im.th, bytes: im.blob.size, tokens: visionTokens(im.w, im.h), data: await b64(im.blob), media_type: im.blob.type });
  let ocrNew = null, ocrOld = null;
  if (ocr) {
    const r = await recognizeCanvas(proc.ocrCanvas);
    ocrNew = markupPlainText(ocrLinesToMarkup(r.lines), { markUnsure: false });
    ocrOld = (await recognizeImage(file)).text;
  }
  return { photo: { w: photo.width, h: photo.height }, det: { quad: det.quad, kind: det.kind, dark: det.dark, method: det.method },
    warped: { w: proc.canvas.width, h: proc.canvas.height }, letterPx: proc.letterPx, noise: proc.noise, denoised: proc.denoised,
    images, ms: { detect: Math.round(t1 - t0), process: Math.round(t2 - t1) }, ocrNew, ocrOld,
    viewPhoto: thumb(photo, 900), viewProc: thumb(proc.canvas, 900), viewSent: images.map((im) => 'data:image/jpeg;base64,' + im.data) };
};
window.write = (answer, font) => {
  const conv = aiToMarkup(answer);
  const page = { w: 210, h: 297 };
  const geo = paperGeometry('liniert', page, 0, DEFAULT_MARGIN);
  const res = layoutNotes(conv.markup, font, { page, geo, capHeight: geo.spacing * 0.62, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 12345, cursive: false });
  let out = 0, pts = 0;
  for (const pg of res.pages) for (const s of pg.strokes) for (let i = 0; i + 1 < s.length; i += 3) { pts++; if (s[i] < 0 || s[i] > page.w || s[i + 1] < 0 || s[i + 1] > page.h) out++; }
  const paper = paperOps('liniert', 'weiss', page, 0, DEFAULT_MARGIN);
  const pen = { type: 'ballpoint', color: '#1f2f6b', width: 0.3 };
  const pngs = res.pages.map((p) => renderPage(document.createElement('canvas'), p, paper, pen, page, 4).toDataURL('image/png'));
  return { markup: conv.markup, recovered: conv.recovered, dropped: conv.dropped, missingLines: missingLines(answer.lines, conv.markup),
    plain: markupPlainText(conv.markup, { markUnsure: false }), unsure: findUnsure(conv.markup).length, pages: res.pages.length,
    stats: res.stats, missing: [...res.missing], substituted: [...res.substituted], outOfPage: out, points: pts, pngs };
};
window.ready = true;
</script>`;

// ------------------------------------------------------------------ Bewertung
// Vergleich wie beim Schreiben: typografische Striche/Anführungszeichen vereinheitlicht, [?] und Aufzählungszeichen raus
const norm = (s) => [...s].map(normalizeChar).join('').replace(/\[\?\]/g, ' ').replace(/[•|]/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) {
  const m = a.length, n = b.length;
  let prev = new Uint32Array(n + 1).map((_, j) => j), cur = new Uint32Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
/** Zeichenfehlerrate (Leerraum zusammengefasst) */
const cer = (ref, hyp) => {
  const r = norm(ref), h = norm(hyp || '');
  return r.length ? lev(r, h) / r.length : 0;
};
/** Anteil der Sollzeilen, die (fast) wörtlich im Ergebnis stehen */
function lineRecall(refLines, hyp) {
  const H = norm(hyp);
  let ok = 0;
  for (const l of refLines) {
    const t = norm(l);
    if (!t) continue;
    if (H.includes(t)) ok++;
  }
  return ok / refLines.filter((l) => norm(l)).length;
}
const pct = (v) => `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0).replace('.', ',')} %`;
const dollars = (v) => `${v.toFixed(3).replace('.', ',')} $`;

function cornerError(det, truth) {
  if (!det) return null;
  const d = Math.hypot(truth[2][0] - truth[0][0], truth[2][1] - truth[0][1]);
  return Math.max(...det.map((p, i) => Math.hypot(p[0] - truth[i][0], p[1] - truth[i][1]))) / d;
}

async function live(images, board) {
  const { handleTafel } = await import('../../scripts/tafel-handler.mjs');
  const body = JSON.stringify({ board, images: images.map(({ data, media_type, w, h, x, y, tw, th }) => ({ data, media_type, w, h, x, y, tw, th })) });
  const req = new Request('http://localhost/api/tafel', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer pruefstand' }, body });
  const quota = async () => new Response(JSON.stringify({ ok: true, used: 1, limit: 999 }), { status: 200, headers: { 'content-type': 'application/json' } });
  const t0 = Date.now();
  const r = await handleTafel(req, process.env, { fetch: quota });
  const data = await r.json();
  return { status: r.status, data, ms: Date.now() - t0 };
}

// ------------------------------------------------------------------ Ablauf
const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { cwd: REPO, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
const results = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await signedIn(ctx);
  if (OCR) {
    const cdn = (u) => {
      let m;
      if ((m = u.match(/^\/npm\/tesseract\.js@5\.1\.1\/dist\/(.+)$/))) return `${NM}/tesseract.js/dist/${m[1]}`;
      if ((m = u.match(/^\/npm\/tesseract\.js-core@5\.1\.0\/(.+)$/))) return `${NM}/tesseract.js-core/${m[1]}`;
      if ((m = u.match(/^\/npm\/@tesseract\.js-data\/deu@1\.0\.0\/4\.0\.0_best_int\/(.+)$/))) return `${NM}/@tesseract.js-data/deu/4.0.0_best_int/${m[1]}`;
      return null;
    };
    await ctx.route('https://cdn.jsdelivr.net/**', (route) => {
      const f = cdn(new URL(route.request().url()).pathname);
      if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
      const ct = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
      route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': ct, 'access-control-allow-origin': '*' } });
    });
  }
  await ctx.route(`${BASE}__tafel.html`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: harness }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('Seitenfehler:', e));
  await page.goto(`${BASE}__tafel.html`);
  await page.waitForFunction(() => window.ready);

  for (const sc of SCENARIOS.filter((s) => !filter || s.id.includes(filter) || s.name.includes(filter))) {
    console.log(`\n▶ ${sc.id} – ${sc.name}`);
    // Foto zeichnen
    const sp = await browser.newPage({ viewport: { width: sc.photo[0], height: sc.photo[1] } });
    await sp.setContent(sceneHtml(sc));
    await sp.waitForTimeout(150);
    const truthQuad = await sp.evaluate(() => [0, 1, 2, 3].map((i) => { const r = document.getElementById('c' + i).getBoundingClientRect(); return [r.x, r.y]; }));
    const textRects = await sp.evaluate(() => [...document.querySelectorAll('.ln')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    const jpg = await sp.screenshot({ type: 'jpeg', quality: 82 });
    await sp.close();
    writeFileSync(join(outDir, `${sc.id}-foto.jpg`), jpg);

    const prep = await page.evaluate(([b, o]) => window.prepare(b, o), [jpg.toString('base64'), OCR]);
    const k = prep.photo.w / sc.photo[0]; // loadPhoto kann verkleinern
    const truth = truthQuad.map(([x, y]) => [x * k, y * k]);
    const cErr = cornerError(prep.det.quad, truth);
    // liegt jede Textzeile (alle vier Ecken) im erkannten Ausschnitt? (ohne Ausschnitt = ganzes Foto = ja)
    const inside = (q, [x, y]) => q.every((p, i) => { const r = q[(i + 1) % 4]; return (r[0] - p[0]) * (y - p[1]) - (r[1] - p[1]) * (x - p[0]) >= -2; });
    const cut = prep.det.quad ? textRects.filter(([x0, y0, x1, y1]) => ![[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every((pt) => inside(prep.det.quad, [pt[0] * k, pt[1] * k]))).length : 0;
    const ov = prep.images[0];
    const ideal = idealAnswer(sc, ov.w, ov.h);
    const ref = await page.evaluate(([a, f]) => window.write(a, f), [ideal, font]);
    const refLines = sc.lines.map((l) => renderInline(l.t, { markUnsure: false }).text.replace(/ \| /g, ' '));
    let got = ref, liveRes = null;
    if (LIVE) {
      process.stdout.write('  Claude liest … ');
      liveRes = await live(prep.images, prep.det.kind);
      console.log(`${liveRes.status} in ${(liveRes.ms / 1000).toFixed(1)} s`);
      if (liveRes.status === 200) got = await page.evaluate(([a, f]) => window.write(a, f), [liveRes.data, font]);
    }
    // Dateien für die Sichtprüfung
    const save = (name, dataUrl) => writeFileSync(join(outDir, name), Buffer.from(dataUrl.split(',')[1], 'base64'));
    save(`${sc.id}-aufbereitet.jpg`, prep.viewProc);
    prep.viewSent.forEach((u, i) => save(`${sc.id}-ki-bild${i + 1}.jpg`, u));
    got.pngs.forEach((u, i) => save(`${sc.id}-handschrift-s${i + 1}.png`, u));
    writeFileSync(join(outDir, `${sc.id}-markup.txt`), got.markup);
    if (OCR) (writeFileSync(join(outDir, `${sc.id}-geraet-alt.txt`), prep.ocrOld), writeFileSync(join(outDir, `${sc.id}-geraet-neu.txt`), prep.ocrNew));

    const tokensIn = prep.images.reduce((s, im) => s + im.tokens, 0) + SYSTEM_TOKENS + 120 * prep.images.length;
    const outEst = Math.round(JSON.stringify(ideal).length / 3);
    const r = {
      id: sc.id,
      name: sc.name,
      what: sc.what,
      kind: prep.det.kind,
      method: prep.det.method,
      cornerErr: cErr,
      cutLines: cut,
      photo: prep.photo,
      warped: prep.warped,
      letterPx: prep.letterPx,
      noise: prep.noise,
      denoised: prep.denoised,
      images: prep.images.map(({ w, h, role, bytes, tokens }) => ({ w, h, role, bytes, tokens })),
      ms: prep.ms,
      tokensIn,
      outEst,
      costEst: [(tokensIn * PRICE.input + (outEst + 1500) * PRICE.output) / 1e6, (tokensIn * PRICE.input + (outEst + 6000) * PRICE.output) / 1e6],
      // Text → Markup → Handschrift mit der Sollantwort: muss verlustfrei sein
      idealRecall: lineRecall(refLines, ref.plain),
      idealMissing: ref.missingLines.length,
      idealPlacedAll: ref.stats.placed === ref.stats.chars,
      chars: ref.stats.chars,
      placed: ref.stats.placed,
      unsure: ref.unsure,
      pages: ref.pages,
      outOfPage: ref.outOfPage,
      missingGlyphs: ref.missing,
      substituted: ref.substituted,
      ocrOldCer: OCR ? cer(ref.plain, prep.ocrOld) : null,
      ocrNewCer: OCR ? cer(ref.plain, prep.ocrNew) : null,
      ocrOldRecall: OCR ? lineRecall(refLines, prep.ocrOld) : null,
      ocrNewRecall: OCR ? lineRecall(refLines, prep.ocrNew) : null,
    };
    if (LIVE) {
      const d = liveRes.data;
      Object.assign(r, {
        liveStatus: liveRes.status,
        liveMs: liveRes.ms,
        liveError: liveRes.status === 200 ? null : d.message,
        liveCer: liveRes.status === 200 ? cer(ref.plain, got.plain) : null,
        liveRecall: liveRes.status === 200 ? lineRecall(refLines, got.plain) : null,
        liveUnsure: liveRes.status === 200 ? got.unsure : null,
        liveMissing: liveRes.status === 200 ? got.missingLines.length : null,
        liveUsage: d.usage || null,
        liveCost: d.usage ? ((d.usage.input_tokens + (d.usage.cache_read_input_tokens || 0) * 0.05 + (d.usage.cache_creation_input_tokens || 0) * 1.25) * PRICE.input + d.usage.output_tokens * PRICE.output) / 1e6 : null,
        liveNotes: d.notes || '',
      });
      writeFileSync(join(outDir, `${sc.id}-claude.json`), JSON.stringify(d, null, 2));
    }
    results.push(r);
    console.log(
      `  Erkannt: ${r.kind}/${r.method}, Eckenfehler ${cErr == null ? '–' : pct(cErr)}, Textzeilen außerhalb ${cut} · ${r.images.length} KI-Bild(er) ${r.images.map((i) => `${i.w}×${i.h}`).join(', ')} · ~${r.tokensIn} Tokens ein`,
    );
    console.log(`  Sollantwort → Handschrift: Zeilen ${pct(r.idealRecall)}, Zeichen gesetzt ${r.placed}/${r.chars}, ${r.pages} Seite(n), außerhalb ${r.outOfPage}, unsicher ${r.unsure}`);
    if (OCR) console.log(`  Gerät (Tesseract): Fehlerrate alt ${pct(r.ocrOldCer)} → neu ${pct(r.ocrNewCer)} · Zeilen alt ${pct(r.ocrOldRecall)} → neu ${pct(r.ocrNewRecall)}`);
    if (LIVE) console.log(`  Claude: ${r.liveError || `Fehlerrate ${pct(r.liveCer)}, Zeilen ${pct(r.liveRecall)}, unsicher ${r.liveUnsure}, ${dollars(r.liveCost || 0)}`}`);
  }
} finally {
  await browser.close();
  server.kill();
}

// ------------------------------------------------------------------ Bericht
const L = [];
L.push('# Prüfstand „Foto → Handschrift“ – Ergebnis', '');
L.push(`Erstellt mit \`node tests/tafel-pruefstand/run.mjs${FONT ? ' --font …' : ''}${LIVE ? ' --live' : ''}\` am ${new Date().toISOString().slice(0, 10)}.`, '');
L.push(
  '**Was getestet wurde:** Die Fotos sind synthetisch (im Browser gezeichnete Tafeln mit Perspektive, Licht, Schatten, Spiegelung, Rauschen, Unschärfe und Wischspuren; Schrift = Computerschrift, keine echte Kreide-Handschrift). ' +
    'Geprüft werden Tafelerkennung und Aufbereitung (echter Code aus js/board-image.js), die Bilder, die an die KI gehen (Größe, Tokens, Kosten), ' +
    'die verlustfreie Übernahme der KI-Antwort in Gliederung und Handschrift (js/board-doc.js, js/notes-layout.js) und die Erkennung auf dem Gerät (Tesseract) vorher/nachher.',
  '',
);
L.push(LIVE ? '**KI:** echte Antworten von Claude (`--live`).' : '**KI:** *nicht live getestet* (kein API-Schlüssel in dieser Umgebung). Für Schritt 2 wird die Sollantwort eingesetzt; die Lesegenauigkeit von Claude selbst misst `--live`.', '');
L.push(`**Schrift:** ${FONT ? 'Einstrich-Testschrift (aus einer OFL-Schrift umgewandelt, siehe tests/arbeitsblatt-pruefstand/makefont.mjs)' : 'einfache Testschrift (fehlende Zeichen erwartet)'}.`, '');
L.push('## Bild und KI-Eingabe', '');
L.push('| Szenario | Erkannt | Eckenfehler | Text abgeschnitten | Foto → Ausschnitt | Buchstabenhöhe | KI-Bilder | Tokens ein | geschätzte Kosten |');
L.push('|---|---|---|---|---|---|---|---|---|');
for (const r of results)
  L.push(
    `| ${r.name} | ${r.kind} (${r.method}) | ${r.cornerErr == null ? '–' : pct(r.cornerErr)} | ${r.cutLines ? `**${r.cutLines} Zeilen**` : 'nein'} | ${r.photo.w}×${r.photo.h} → ${r.warped.w}×${r.warped.h} | ${Math.round(r.letterPx)} px | ${r.images.length}: ${r.images.map((i) => `${i.w}×${i.h}`).join(', ')} (${Math.round(r.images.reduce((s, i) => s + i.bytes, 0) / 1024)} KB) | ${r.tokensIn} | ${dollars(r.costEst[0])} – ${dollars(r.costEst[1])} |`,
  );
L.push('', '## Text → Gliederung → Handschrift (mit der Sollantwort)', '');
L.push('| Szenario | Zeilen vollständig | Zeichen in Handschrift | Seiten | außerhalb der Seite | unsichere Stellen | Ersatz-Formelzeichen | fehlende Glyphen der Testschrift |');
L.push('|---|---|---|---|---|---|---|---|');
for (const r of results)
  L.push(`| ${r.name} | ${pct(r.idealRecall)}${r.idealMissing ? ` (${r.idealMissing} fehlen!)` : ''} | ${r.placed}/${r.chars} | ${r.pages} | ${r.outOfPage} | ${r.unsure} | ${r.substituted.join(' ') || '–'} | ${r.missingGlyphs.join(' ') || '–'} |`);
if (results[0] && results[0].ocrOldCer != null) {
  L.push('', '## Erkennung auf dem Gerät (Tesseract): alter Weg (ganzes Foto) vs. neuer Weg (entzerrt + aufbereitet)', '');
  L.push('| Szenario | Zeichenfehler alt | Zeichenfehler neu | Zeilen wörtlich alt | Zeilen wörtlich neu |');
  L.push('|---|---|---|---|---|');
  for (const r of results) L.push(`| ${r.name} | ${pct(r.ocrOldCer)} | ${pct(r.ocrNewCer)} | ${pct(r.ocrOldRecall)} | ${pct(r.ocrNewRecall)} |`);
  const avg = (k) => results.reduce((s, r) => s + r[k], 0) / results.length;
  L.push(`| **Mittel** | **${pct(avg('ocrOldCer'))}** | **${pct(avg('ocrNewCer'))}** | **${pct(avg('ocrOldRecall'))}** | **${pct(avg('ocrNewRecall'))}** |`);
}
if (LIVE) {
  L.push('', '## Claude (live)', '');
  L.push('| Szenario | Status | Zeichenfehler | Zeilen wörtlich | unsichere Stellen | fehlende Zeilen | Dauer | Kosten | Hinweis der KI |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const r of results)
    L.push(`| ${r.name} | ${r.liveStatus}${r.liveError ? `: ${r.liveError}` : ''} | ${r.liveCer == null ? '–' : pct(r.liveCer)} | ${r.liveRecall == null ? '–' : pct(r.liveRecall)} | ${r.liveUnsure ?? '–'} | ${r.liveMissing ?? '–'} | ${(r.liveMs / 1000).toFixed(0)} s | ${r.liveCost == null ? '–' : dollars(r.liveCost)} | ${(r.liveNotes || '').replace(/\|/g, '/')} |`);
}
L.push('', '## Szenarien', '');
for (const r of results) L.push(`- **${r.name}** (\`${r.id}\`): ${r.what}`);
L.push('', 'Bilder (Foto, aufbereiteter Ausschnitt, KI-Bilder, Handschrift-Seiten) und das Markup je Szenario liegen im Ausgabeordner.');
const md = L.join('\n') + '\n';
writeFileSync(join(outDir, 'ergebnis.md'), md);
writeFileSync(join(outDir, 'ergebnis.json'), JSON.stringify(results, null, 2));
if (args.includes('--save')) writeFileSync(join(HERE, 'ERGEBNIS.md'), md);
console.log(`\nBericht: ${join(outDir, 'ergebnis.md')}`);

// harte Prüfungen (Exit-Code): Erkennung, Vollständigkeit, nichts außerhalb der Seite
const bad = results.filter((r) => (r.id.startsWith('02') && r.images.length < 2) || r.cornerErr == null || r.cornerErr > 0.05 || r.cutLines || r.idealRecall < 1 || r.idealMissing || r.outOfPage || r.images.some((i) => i.tokens > 4784 || Math.max(i.w, i.h) > 2576));
if (bad.length) {
  console.log('❌ Auffällig:', bad.map((r) => r.id).join(', '));
  process.exit(1);
}
console.log('✅ Alle Szenarien bestanden.');
