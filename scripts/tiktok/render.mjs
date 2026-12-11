// Rendert ein TikTok aus scripts/tiktok/<name>.json zu scripts/tiktok/out/<name>.mp4 (1080×1920, 30 fps).
// Voraussetzungen: Playwright mit Chromium, ffmpeg, python3 mit numpy und scipy; vorher einmal tts.mjs und align.py.
//   node scripts/tiktok/render.mjs [name]                      ganzes Video mit Ton
//   node scripts/tiktok/render.mjs [name] --standbild 1.5,20   nur Standbilder (PNG) nach out/standbilder/
//   node scripts/tiktok/render.mjs [name] --von 10 --bis 20     nur ein Ausschnitt (ohne Ton)
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const name = args[0] && !args[0].startsWith('--') ? args[0] : 'deutschlehrerin';
const FPS = 30;

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  for (const p of ['playwright', ...(process.env.NODE_PATH || '').split(':').filter(Boolean).map((d) => join(d, 'playwright'))]) {
    try { return req(p); } catch {}
  }
  throw new Error('Playwright nicht gefunden');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.goodnotes': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { const b = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(b); }
  catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
try {
  // Aktuelle Startseite fürs iPad im Video
  {
    const p = await browser.newPage({ viewport: { width: 820, height: 1180 } });
    await p.goto(base + '/', { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    await p.screenshot({ path: join(OUT, 'site.png') });
    await p.close();
  }
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('Seitenfehler:', e.message));
  await page.goto(`${base}/scripts/tiktok/stage/stage.html?skript=${name}`);
  const info = await page.evaluate(async () => { const s = await window.STAGE; return { duration: s.duration, events: s.events }; });
  console.log(`Dauer ${info.duration.toFixed(2)} s, ${info.events.events.length} Geräusche`);
  await writeFile(join(OUT, `${name}.events.json`), JSON.stringify(info.events, null, 1));

  const stills = opt('--standbild');
  if (stills) {
    await mkdir(join(OUT, 'standbilder'), { recursive: true });
    for (const t of stills.split(',').map(Number)) {
      const url = await page.evaluate(async (t) => (await window.STAGE).shot(t, 'image/png'), t);
      const f = join(OUT, 'standbilder', `${name}-${t.toFixed(2)}.png`);
      await writeFile(f, Buffer.from(url.split(',')[1], 'base64'));
      console.log('✓', f);
    }
  } else {
    const from = Number(opt('--von') || 0), to = Math.min(Number(opt('--bis') || info.duration), info.duration);
    const part = opt('--von') || opt('--bis');
    const vid = join(OUT, `${name}${part ? '-teil' : ''}.video.mp4`);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), vid], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS);
    const t0 = Date.now();
    for (let i = n0; i < n1; i++) {
      const url = await page.evaluate(async (t) => (await window.STAGE).shot(t), i / FPS);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((i - n0) % 150 === 0) console.log(`Bild ${i - n0}/${n1 - n0} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on('close', (c) => (c ? j(new Error('ffmpeg ' + c)) : r())));
    if (!part && !args.includes('--ohne-ton')) {
      const mix = spawnSync('python3', [fileURLToPath(new URL('./mix.py', import.meta.url)), name], { stdio: 'inherit' });
      if (mix.status) throw new Error('Tonmischung fehlgeschlagen');
      const out = join(OUT, `${name}.mp4`);
      const mux = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', vid, '-i', join(OUT, `${name}.wav`), '-map', '0:v', '-map', '1:a',
        // fürs Hochladen: hohe Qualität, aber höchstens ~6 Mbit/s (Datei bleibt deutlich unter den Upload-Grenzen der App)
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '6M', '-bufsize', '12M', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
      if (mux.status) throw new Error('ffmpeg (Ton) fehlgeschlagen');
      console.log('Fertig:', out);
    } else console.log('Fertig (ohne Ton):', vid);
  }
} finally {
  await browser.close();
  server.close();
}
