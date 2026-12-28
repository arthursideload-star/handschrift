// Liest die echten Blätter einmal im Browser ein (pdf.js + Seitenauswertung bzw. Foto-Erkennung) und legt die Seitendaten
// als seiten/<name>.json.gz ab. Damit läuft die Zuordnung danach ohne Browser in Sekunden (zuordnung.mjs, npm test).
// Nur nötig, wenn sich js/pdfimport.js, js/ws-scan.js oder die Blätter ändern:
//   OCR_LIB=… node tests/arbeitsblatt-real/einlesen.mjs [Name,Name] [--photo|--hard|--handy] [--saat N] [--bilder Ordner]
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { alleBlaetter, cutPdf, cdnFile, toPhoto, toHandy } from './gemeinsam.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(HERE, '..', '..');
const { chromium } = createRequire(join(REPO, 'package.json'))('playwright');
const args = process.argv.slice(2);
const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const filter = args.find((a, i) => !a.startsWith('--') && !['--bilder', '--ziel', '--saat'].includes(args[i - 1]));
const HARD = args.includes('--hard'), HANDY = args.includes('--handy'), PHOTO = HARD || HANDY || args.includes('--photo');
const ziel = val('--ziel') || join(HERE, 'seiten'), bilder = val('--bilder'), saat = +val('--saat') || 0; // --saat: andere Verzerrung und anderes Rauschen (Gegenprobe)
const PORT = Number(process.env.WS_PORT) || 4332, BASE = `http://localhost:${PORT}/`;
mkdirSync(ziel, { recursive: true });
if (bilder) mkdirSync(bilder, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'ab-'));

const harness = `<!doctype html><meta charset="utf-8"><script type="module">
import { loadWorksheet } from '/js/pdfimport.js';
const bits = (m) => { if (!m) return null; const o = new Uint8Array(Math.ceil(m.data.length / 8)); for (let i = 0; i < m.data.length; i++) if (m.data[i]) o[i >> 3] |= 1 << (i & 7); let s = ''; for (const b of o) s += String.fromCharCode(b); return { w: m.w, h: m.h, bits: btoa(s) }; };
window.lies = async (b64, name, type, bild) => {
  const f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type });
  const s = await loadWorksheet(f);
  return { kind: s.kind, pages: s.pages.map((p) => ({ wPt: p.wPt, hPt: p.hPt, lines: p.lines, rules: p.rules, ocr: p.ocr,
    scan: p.scan && { ...p.scan, occ: bits(p.scan.occ), dark: bits(p.scan.dark) } })), bilder: bild ? s.pages.map((p) => p.canvas.toDataURL('image/png').split(',')[1]) : null };
};
window.bereit = true;
</script>`;
const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { cwd: REPO, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext();
  await ctx.route('https://cdn.jsdelivr.net/**', (route) => {
    const f = cdnFile(new URL(route.request().url()).pathname);
    if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'access-control-allow-origin': '*' } });
  });
  await ctx.route(`${BASE}__lies.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: harness }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.goto(`${BASE}__lies.html`);
  await page.waitForFunction(() => window.bereit);
  for (const sh of alleBlaetter()) {
    if (filter && !filter.split(',').some((f) => sh.name.includes(f))) continue;
    const src = join(HERE, 'pdfs', sh.src);
    if (!existsSync(src)) { console.log(`${sh.name}: ${sh.src} fehlt`); continue; }
    const pdf = join(tmp, `${sh.name}.pdf`);
    cutPdf(src, sh.pages, pdf, tmp);
    let r;
    if (PHOTO) {
      // jede Seite einzeln fotografieren und als mehrseitiges Blatt zusammenlegen
      const n = sh.pages.length;
      for (let i = 1; i <= n; i++) {
        execFileSync('pdftoppm', ['-r', HANDY ? '270' : '150', '-png', '-singlefile', '-f', String(i), '-l', String(i), pdf, join(tmp, 'raw')]);
        const b64 = await page.evaluate(HANDY ? toHandy : toPhoto, [readFileSync(join(tmp, 'raw.png')).toString('base64'), HANDY ? i + saat : HARD]);
        const q = await page.evaluate(([b, n, t, i]) => window.lies(b, n, t, i), [b64, `${sh.name}.jpg`, 'image/jpeg', !!bilder]);
        if (bilder) writeFileSync(join(bilder, `${sh.name}-foto-${i}.jpg`), Buffer.from(b64, 'base64'));
        if (!r) r = q; else (r.pages.push(...q.pages), r.bilder && r.bilder.push(...q.bilder));
      }
    } else r = await page.evaluate(([b, n, t, i]) => window.lies(b, n, t, i), [readFileSync(pdf).toString('base64'), `${sh.name}.pdf`, 'application/pdf', !!bilder]);
    if (bilder) r.bilder.forEach((x, i) => writeFileSync(join(bilder, `${sh.name}-${i + 1}.png`), Buffer.from(x, 'base64')));
    delete r.bilder;
    const rund = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v);
    const gz = gzipSync(JSON.stringify(r, rund), { level: 9 });
    writeFileSync(join(ziel, `${sh.name}.json.gz`), gz);
    console.log(sh.name, r.pages.length, 'S.', Math.round(gz.length / 1024), 'KB');
  }
} finally { await browser.close(); server.kill(); }
