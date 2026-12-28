// Rendert das Bild (ohne Ton): node render.mjs <ziel.mp4> [stumm|stimmen]
// ENTWURF=1 packt schneller (zum Prüfen).
// Mehrere Browser-Seiten zeichnen gleichzeitig je einen Teil der Bilder, ffmpeg macht daraus am Stück ein Video.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { server, browser, buehne } from './seite.mjs';
const [, , ziel = 'bild.mp4', fassung = 'stumm'] = process.argv;
const srv = await server();
const N = Math.min(4, Math.max(1, cpus().length));
const dir = mkdtempSync(join(tmpdir(), 'bilder-'));
const t0 = Date.now();
let fps = 60, gesamt = 0, naechstes = 0, fertig = 0; const alleFehler = [];
await Promise.all(Array.from({ length: N }, async () => {
  const b = await browser(); const { p, fehler } = await buehne(b, srv, fassung);
  const plan = await p.evaluate(() => ({ fps: window.plan.fps, n: window.plan.bilder })); fps = plan.fps; gesamt = plan.n;
  while (naechstes < gesamt) {
    const a = naechstes; naechstes += 20;
    for (let i = a; i < Math.min(a + 20, gesamt); i++) {
      const d = await p.evaluate((i) => window.bild(i, 0.98), i);
      writeFileSync(join(dir, String(i).padStart(5, '0') + '.jpg'), Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')); fertig++;
    }
  }
  alleFehler.push(...fehler); await b.close();
}));
srv.close();
console.log(`${fertig}/${gesamt} Bilder in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (fertig !== gesamt) throw new Error('Bilder fehlen');
// Vier Teile gleichzeitig packen (Grenzen auf Schlüsselbildern) und ohne neue Kodierung aneinanderhängen
const lauf = async (args) => { const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' }); const code = await new Promise((r) => ff.on('close', r)); if (code) throw new Error('ffmpeg: ' + code); };
const GOP = 120, je = Math.ceil(gesamt / N / GOP) * GOP, teile = [];
for (let a = 0; a < gesamt; a += je) teile.push([a, Math.min(je, gesamt - a), join(dir, `teil${teile.length}.mp4`)]);
await Promise.all(teile.map(([a, n, datei]) => lauf(['-framerate', String(fps), '-start_number', String(a), '-i', join(dir, '%05d.jpg'), '-frames:v', String(n),
  '-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
  '-c:v', 'libx264', '-threads', '2', '-preset', process.env.ENTWURF ? 'ultrafast' : 'medium', '-crf', process.env.ENTWURF ? '20' : '15', '-profile:v', 'high', '-level', '4.2', '-g', String(GOP), '-flags', '+cgop', '-r', String(fps),
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-video_track_timescale', '15360', '-an', datei])));
writeFileSync(join(dir, 'liste.txt'), teile.map(([, , d]) => `file '${d}'\n`).join(''));
await lauf(['-f', 'concat', '-safe', '0', '-i', join(dir, 'liste.txt'), '-c', 'copy', '-video_track_timescale', '15360', '-movflags', '+faststart', ziel]);
rmSync(dir, { recursive: true, force: true });
if (alleFehler.length) { console.log([...new Set(alleFehler)].join('\n')); process.exit(1); }
console.log('fertig', ziel, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
