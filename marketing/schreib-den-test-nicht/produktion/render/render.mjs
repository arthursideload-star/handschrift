// Rendert die Bühne Bild für Bild (1080×1920, 30 fps) mit Chromium und schreibt out/video.mp4 und out/events.json.
// Aufbau übernommen aus scripts/tiktok/render.mjs (Branch claude/magical-thompson-x209xd).
//   node render/render.mjs                       ganzes Video (ohne Ton; Ton: audio/mix.py, dann build.sh)
//   node render/render.mjs --standbild 1.5,20    nur Standbilder nach out/standbilder/
//   node render/render.mjs --von 10 --bis 20     nur ein Ausschnitt
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const OUT = fileURLToPath(new URL('../out/', import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const FPS = 30;
function loadPlaywright() {
  const req = createRequire(import.meta.url);
  for (const p of ['playwright', ...(process.env.NODE_PATH || '').split(':').filter(Boolean).map((d) => join(d, 'playwright'))]) { try { return req(p); } catch {} }
  throw new Error('Playwright nicht gefunden');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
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
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('Seitenfehler:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('Konsole:', m.text()); });
  await page.goto(`${base}/marketing/schreib-den-test-nicht/produktion/render/stage.html`);
  const info = await page.evaluate(async () => { const s = await window.STAGE; return { duration: s.duration, events: s.events }; });
  console.log(`Dauer ${info.duration.toFixed(2)} s, ${info.events.events.length} Geräusche`);
  await writeFile(join(OUT, 'events.json'), JSON.stringify(info.events, null, 1));
  const stills = opt('--standbild');
  if (stills) {
    await mkdir(join(OUT, 'standbilder'), { recursive: true });
    for (const t of stills.split(',').map(Number)) {
      const url = await page.evaluate(async (t) => (await window.STAGE).shot(t, 'image/jpeg', 0.85), t);
      const f = join(OUT, 'standbilder', `${t.toFixed(2)}.jpg`);
      await writeFile(f, Buffer.from(url.split(',')[1], 'base64'));
      console.log('✓', f);
    }
  } else if (!args.includes('--nur-ereignisse')) {
    const from = Number(opt('--von') || 0), to = Math.min(Number(opt('--bis') || info.duration), info.duration);
    const vid = join(OUT, opt('--von') || opt('--bis') ? 'teil.mp4' : 'video.mp4');
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(FPS), vid], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS), t0 = Date.now();
    for (let i = n0; i < n1; i++) {
      const url = await page.evaluate(async (t) => (await window.STAGE).shot(t), i / FPS);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((i - n0) % 150 === 0) console.log(`Bild ${i - n0}/${n1 - n0} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on('close', (code) => (code ? j(new Error('ffmpeg ' + code)) : r())));
    console.log('Fertig:', vid);
  }
} finally { await browser.close(); server.close(); }
