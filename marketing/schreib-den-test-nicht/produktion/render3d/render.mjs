// Rendert die 3D-Bühne Bild für Bild (1080×1920, 30 fps) in Chromium (WebGL über SwiftShader) und schreibt
// out/video.mp4 und out/events.json.
//   node render3d/render.mjs                         ganzes Video (ohne Ton)
//   node render3d/render.mjs --standbild 1.5,20      Standbilder nach out/standbilder/
//   node render3d/render.mjs --von 10 --bis 20       Ausschnitt nach out/teil.mp4
//   node render3d/render.mjs --mod ./test.js         anderes Szenenmodul (zum Ausprobieren)
//   --klein                                          Standbilder in halber Größe
//   --aus stueck1.mp4                                Dateiname in out/ (für parallele Ausschnitte)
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
  const dirs = ['playwright', '/opt/node22/lib/node_modules/playwright', ...(process.env.NODE_PATH || '').split(':').filter(Boolean).map((d) => join(d, 'playwright'))];
  for (const p of dirs) { try { return req(p); } catch {} }
  throw new Error('Playwright nicht gefunden');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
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
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('Seitenfehler:', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('Konsole:', m.text().slice(0, 300)); });
  const mod = opt('--mod') || './main.js';
  await page.goto(`${base}/marketing/schreib-den-test-nicht/produktion/render3d/stage.html?mod=${encodeURIComponent(mod)}`);
  await page.waitForFunction(() => window.STAGE, null, { timeout: 120000 });
  const info = await page.evaluate(async () => { const s = await window.STAGE; return { duration: s.duration, events: s.events }; });
  console.log(`Dauer ${info.duration.toFixed(2)} s, ${info.events.events.length} Geräusche`);
  if (!opt('--mod')) await writeFile(join(OUT, 'events.json'), JSON.stringify(info.events, null, 1));
  if (args.includes('--zeitplan')) { const q = await page.evaluate(() => window.__Q); for (const [k, v] of Object.entries(q)) console.log(k.padEnd(10), typeof v === 'number' ? v.toFixed(2) : `${v.start.toFixed(2)} – ${v.end.toFixed(2)}`); }
  const stills = opt('--standbild');
  if (stills) {
    const dir = join(OUT, 'standbilder');
    await mkdir(dir, { recursive: true });
    for (const t of stills.split(',').map(Number)) {
      const t0 = Date.now();
      const url = await page.evaluate(async ([t, small]) => {
        const s = await window.STAGE; const u = await s.shot(t, 'image/jpeg', 0.9);
        if (!small) return u;
        const im = new Image(); im.src = u; await im.decode();
        const c = document.createElement('canvas'); c.width = 540; c.height = 960; c.getContext('2d').drawImage(im, 0, 0, 540, 960);
        return c.toDataURL('image/jpeg', 0.85);
      }, [t, args.includes('--klein')]);
      const f = join(dir, `${(opt('--name') || '')}${t.toFixed(2)}.jpg`);
      await writeFile(f, Buffer.from(url.split(',')[1], 'base64'));
      console.log('✓', f, `${Date.now() - t0} ms`);
    }
  } else if (!args.includes('--nur-ereignisse') && !args.includes('--zeitplan')) {
    const from = Number(opt('--von') || 0), to = Math.min(Number(opt('--bis') || info.duration), info.duration);
    const vid = join(OUT, opt('--aus') || (opt('--von') || opt('--bis') ? 'teil.mp4' : 'video.mp4'));
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(FPS), vid], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS), t0 = Date.now();
    for (let i = n0; i < n1; i++) {
      const url = await page.evaluate(async (t) => (await window.STAGE).shot(t, 'image/jpeg', 0.94), i / FPS);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((i - n0) % 60 === 0) console.log(`Bild ${i - n0}/${n1 - n0} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on('close', (code) => (code ? j(new Error('ffmpeg ' + code)) : r())));
    console.log('Fertig:', vid, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} finally { await browser.close(); server.close(); }
