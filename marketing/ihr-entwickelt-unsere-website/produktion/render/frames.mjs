// Kontaktbogen zum Prüfen: node render/frames.mjs out.jpg t1 t2 ...   (FULL=1 speichert zusätzlich jedes Bild einzeln)
import { writeFileSync } from 'node:fs';
import { serve, browser, openPage } from './snap.mjs';
const [, , out, ...ts] = process.argv;
const srv = await serve(8791);
const b = await browser();
const { p, errs } = await openPage(b, 8791);
const imgs = [];
for (const t of ts) imgs.push(await p.evaluate((t) => window.frame(+t, 0.9), t));
const sheet = await p.evaluate(async ({ imgs, ts }) => {
  const cols = Math.min(4, imgs.length), rows = Math.ceil(imgs.length / cols);
  const w = 360, h = 640;
  const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * (h + 26);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < imgs.length; i++) {
    const im = new Image(); im.src = imgs[i]; await im.decode();
    const x = (i % cols) * w, y = Math.floor(i / cols) * (h + 26);
    g.fillStyle = '#000'; g.font = '18px sans-serif'; g.fillText('t=' + ts[i], x + 6, y + 19);
    g.drawImage(im, x, y + 26, w, h);
    // TikTok-Bedienung grob einzeichnen (rechts Knöpfe, unten Text)
    g.strokeStyle = 'rgba(255,0,0,0.6)'; g.lineWidth = 1;
    g.strokeRect(x + w * 940 / 1080, y + 26 + h * 700 / 1920, w * 130 / 1080, h * 820 / 1920);
    g.strokeRect(x + 2, y + 26 + h * 1480 / 1920, w * 900 / 1080, h * 380 / 1920);
  }
  return c.toDataURL('image/jpeg', 0.88);
}, { imgs, ts });
writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64'));
if (process.env.FULL) imgs.forEach((d, i) => writeFileSync(out.replace(/\.jpg$/, `_${ts[i]}.jpg`), Buffer.from(d.split(',')[1], 'base64')));
if (errs.length) console.log(errs.join('\n'));
await b.close(); srv.close();
