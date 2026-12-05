// Full render: node render.mjs out.mp4 [fps] [dur]
// Renders every frame with the deterministic canvas renderer and pipes JPEGs into ffmpeg (video only).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { serve } from './snap.mjs';
let chromium;
try { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); } catch { ({ chromium } = await import('playwright')); }
const [, , out = 'video.mp4', fpsArg = '30', durArg = '38'] = process.argv;
const FPS = +fpsArg, DUR = +durArg, NF = Math.round(FPS * DUR);
const srv = await serve(8792);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
p.on('pageerror', (e) => console.error('pageerror', e.message));
await p.goto('http://localhost:8792/index.html');
await p.waitForFunction(() => window.done === true, null, { timeout: 60000 });
const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const t0 = Date.now();
for (let i = 0; i < NF; i++) {
  const d = await p.evaluate((t) => window.frame(t, 0.96), i / FPS);
  const buf = Buffer.from(d.slice(d.indexOf(',') + 1), 'base64');
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 60 === 0) console.log(`frame ${i}/${NF} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await b.close(); srv.close();
console.log('done', out, ((Date.now() - t0) / 1000).toFixed(0) + 's');
