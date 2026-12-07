// Rendert die Animation: node render.mjs [build-Ordner] [--frames 1.0,5.5,…] [--from s --to s]
// Ohne --frames: alle Bilder → <build>/video.mp4 (nur Bild, 30 fps); Ton mischt mix.py.
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const args = process.argv.slice(2);
const BUILD = resolve(args[0] && !args[0].startsWith('--') ? args[0] : join(HERE, 'build'));
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const require = createRequire(join(ROOT, 'package.json'));
const { chromium } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.wav': 'audio/wav' };
const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  const file = p.startsWith('/build/') ? join(BUILD, p.slice(7)) : join(ROOT, p);
  try { const b = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 700 } });
page.on('pageerror', (e) => console.error('pageerror', e));
page.on('console', (m) => { if (m.type() === 'error') console.error('console', m.text()); });
await page.goto(`http://localhost:${port}/marketing/tiktok-joghurt/anim.html?base=/build`);
await page.evaluate(() => window.__ready);
const tl = await page.evaluate(() => window.__timeline());
await writeFile(join(BUILD, 'timeline.json'), JSON.stringify(tl, null, 1));
console.log('Länge', tl.total.toFixed(2), 's,', tl.shots.length, 'Szenen');

const frames = opt('--frames');
if (frames) {
  const dir = join(BUILD, 'frames'); await mkdir(dir, { recursive: true });
  for (const t of frames.split(',').map(Number)) {
    const url = await page.evaluate((t) => window.__jpeg(t, 0.9), t);
    await writeFile(join(dir, `t${t.toFixed(2)}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log('Bilder in', dir);
} else {
  const from = +(opt('--from') || 0), to = Math.min(+(opt('--to') || tl.total), tl.total);
  const out = join(BUILD, opt('--out') || 'video.mp4');
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', '20', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round((to - from) * 30);
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    const url = await page.evaluate((t) => window.__jpeg(t, 0.93), from + i / 30);
    if (!ff.stdin.write(Buffer.from(url.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 150 === 0) console.log(`${i}/${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('fertig:', out);
}
await browser.close();
server.close();
