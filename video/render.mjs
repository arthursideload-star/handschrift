// Rendert das TikTok-Video aus der Bühne (video/buehne/): jedes Einzelbild wird im Browser gezeichnet
// (window.zeige(t)), fotografiert und direkt an ffmpeg gegeben. Dazu kommt der Ton aus video/ton/ton.mjs.
//
//   node video/render.mjs                       ganzes Video → video/out/tiktok-sonntag-2147.mp4
//   node video/render.mjs --bilder 0,7.5,13     nur Standbilder → video/out/bilder/t-7.50.png …
//   node video/render.mjs --von 12 --bis 16     nur ein Stück (zum Prüfen) → video/out/stueck-12-16.mp4
//
// Voraussetzung: node video/aufnahme.mjs (App-Aufnahmen), ffmpeg mit libx264.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'video/out');
const PORT = 4318;
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

if (!existsSync(join(OUT, 'aufnahme/aufnahme.json'))) {
  console.error('Erst die App aufnehmen: node video/aufnahme.mjs');
  process.exit(1);
}
const server = spawn(process.execPath, [join(ROOT, 'scripts/dev-server.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const stage = page.locator('#stage');

try {
  await page.goto(`http://localhost:${PORT}/video/buehne/index.html`);
  await page.waitForFunction(() => window.bereit === true, null, { timeout: 120000 });
  if (errors.length) throw new Error(errors.join('\n'));
  const { DAUER, FPS } = await page.evaluate(() => ({ DAUER: window.DAUER, FPS: window.FPS }));

  const bilder = arg('--bilder');
  if (bilder) {
    mkdirSync(join(OUT, 'bilder'), { recursive: true });
    for (const t of bilder.split(',').map(Number)) {
      await page.evaluate((x) => window.zeige(x), t);
      const f = join(OUT, 'bilder', `t-${t.toFixed(2).padStart(5, '0')}.png`);
      await stage.screenshot({ path: f });
      console.log(f);
    }
  } else {
    const von = +(arg('--von') ?? 0), bis = Math.min(DAUER, +(arg('--bis') ?? DAUER));
    const ganz = von === 0 && bis === DAUER;
    const datei = join(OUT, ganz ? 'tiktok-sonntag-2147.mp4' : `stueck-${von}-${bis}.mp4`);
    // Ton zuerst (gleicher Zeitplan)
    await new Promise((res, rej) => spawn(process.execPath, [join(ROOT, 'video/ton/ton.mjs')], { stdio: 'inherit' }).on('exit', (c) => (c ? rej(new Error('ton')) : res())));
    const n0 = Math.round(von * FPS), n1 = Math.round(bis * FPS);
    const ff = spawn('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
      '-ss', String(von), '-t', String(bis - von), '-i', join(OUT, 'ton.wav'),
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.2',
      '-r', String(FPS), '-g', String(FPS * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      '-movflags', '+faststart', '-shortest', datei,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('exit', (c) => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
    const t0 = Date.now();
    for (let n = n0; n < n1; n++) {
      await page.evaluate((x) => window.zeige(x), n / FPS);
      const buf = await stage.screenshot({ type: 'png' });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((n - n0) % 90 === 0) console.log(`Bild ${n - n0 + 1}/${n1 - n0} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    ff.stdin.end();
    await done;
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`fertig: ${datei}`);
  }
} finally {
  await browser.close();
  server.kill();
}
