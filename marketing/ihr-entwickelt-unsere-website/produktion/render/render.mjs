// Ganzes Video rendern (nur Bild): node render/render.mjs out.mp4 [fps]
// Jedes Bild kommt aus dem deterministischen Canvas-Renderer und geht als JPEG an ffmpeg (x264, CRF 16).
import { spawn } from 'node:child_process';
import { serve, browser, openPage } from './snap.mjs';
const [, , out = 'video.mp4', fpsArg = '30'] = process.argv;
const FPS = +fpsArg;
const srv = await serve(8792);
const b = await browser();
const { p, errs } = await openPage(b, 8792);
const DUR = await p.evaluate(() => window.DUR);
const NF = Math.round(FPS * DUR);
const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const t0 = Date.now();
for (let i = 0; i < NF; i++) {
  const d = await p.evaluate((t) => window.frame(t, 0.97), i / FPS);
  const buf = Buffer.from(d.slice(d.indexOf(',') + 1), 'base64');
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 150 === 0) console.log(`Bild ${i}/${NF} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
if (errs.length) console.log(errs.join('\n'));
await b.close(); srv.close();
console.log('fertig', out, NF, 'Bilder', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
