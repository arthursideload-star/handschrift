// Rendert src/scene.html Bild für Bild (30 fps) mit Playwright.
//   node tools/render.mjs --stills 1.2,5.0,…          → out/stills/t_01.20.png (Kontrollbilder)
//   node tools/render.mjs --frames [--workers 3]       → out/frames/00000.jpg … + out/cues.json + out/untertitel.srt
//   node tools/render.mjs --range 0 300                → nur Bilder 0 … 299 (wird von --workers benutzt)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const PROJ = join(HERE, '..');
const OUT = join(PROJ, 'out');
const FPS = 30;
const END = 39.9;
const N = Math.round(END * FPS);

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

async function open() {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log('console', m.text()));
  const data = { vo: JSON.parse(readFileSync(join(PROJ, 'src/timeline_vo.json'), 'utf8')), font: JSON.parse(readFileSync(join(PROJ, 'captures/demo-schrift.json'), 'utf8')) };
  await page.addInitScript(`window.__DATA = ${JSON.stringify(data)};`);
  await page.goto('file://' + join(PROJ, 'src/scene.html'));
  await page.evaluate(async () => {
    await Promise.all(['100px Bangers', '100px Marker', '700 100px ComicNeue'].map((f) => document.fonts.load(f, 'ÄÖÜäöüß!')));
    await document.fonts.ready;
  });
  await page.waitForFunction(() => typeof window.render === 'function');
  return { browser, page };
}

if (args.includes('--stills')) {
  const ts = arg('--stills').split(',').map(Number);
  const dir = join(OUT, 'stills');
  mkdirSync(dir, { recursive: true });
  const { browser, page } = await open();
  for (const t of ts) {
    await page.evaluate((t) => window.render(t), t);
    const f = join(dir, `t_${t.toFixed(2).padStart(5, '0')}.png`);
    await page.screenshot({ path: f });
    console.log(f);
  }
  await browser.close();
} else if (args.includes('--range')) {
  const i = args.indexOf('--range');
  const a = +args[i + 1], b = +args[i + 2];
  const dir = join(OUT, 'frames');
  mkdirSync(dir, { recursive: true });
  const { browser, page } = await open();
  const t0 = Date.now();
  for (let f = a; f < b; f++) {
    await page.evaluate((t) => window.render(t), f / FPS);
    await page.screenshot({ path: join(dir, String(f).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 94 });
    if ((f - a) % 60 === 0) console.log(`[${a}-${b}] Bild ${f} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  await browser.close();
} else if (args.includes('--frames') || args.includes('--meta')) {
  const workers = +(arg('--workers') || 3);
  mkdirSync(join(OUT, 'frames'), { recursive: true });
  // Ton-Ereignisse und Untertitel aus der Szene exportieren
  {
    const { browser, page } = await open();
    const { cues, subs } = await page.evaluate(() => ({ cues: window.CUES, subs: window.SUBTITLES }));
    writeFileSync(join(OUT, 'cues.json'), JSON.stringify(cues, null, 1));
    const ts = (s) => { const ms = Math.round(s * 1000); const hh = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60, r = ms % 1000; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(r).padStart(3, '0')}`; };
    writeFileSync(join(OUT, 'untertitel.srt'), subs.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join('\n'));
    await browser.close();
  }
  if (args.includes('--meta')) process.exit(0);
  const per = Math.ceil(N / workers);
  const t0 = Date.now();
  await Promise.all(Array.from({ length: workers }, (_, w) => new Promise((res, rej) => {
    const a = w * per, b = Math.min(N, a + per);
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--range', String(a), String(b)], { stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? res() : rej(new Error('Worker ' + w + ' Code ' + c))));
  })));
  console.log(`fertig: ${N} Bilder in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
