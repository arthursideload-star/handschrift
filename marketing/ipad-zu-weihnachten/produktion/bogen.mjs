// Kontaktbogen zum Prüfen, mit eingezeichneten TikTok-Zonen (rechts Knöpfe, unten Beschreibung, oben Reiter).
//   node bogen.mjs <ziel.jpg> <fassung> <t1> <t2> …     ZONEN=0 ohne Zonen, EINZELN=1 zusätzlich jedes Bild groß
import { writeFileSync } from 'node:fs';
import { server, browser, buehne } from './seite.mjs';
const [, , ziel, fassung = 'stumm', ...zeiten] = process.argv;
const srv = await server(), b = await browser();
const { p, fehler } = await buehne(b, srv, fassung);
const fps = await p.evaluate(() => window.plan.fps);
const bilder = [];
for (const t of zeiten) bilder.push(await p.evaluate((i) => window.bild(i, 0.92), Math.round(+t * fps)));
const bogen = await p.evaluate(async ({ bilder, zeiten, zonen }) => {
  const sp = Math.min(5, bilder.length), ze = Math.ceil(bilder.length / sp), w = 378, h = 672;
  const c = document.createElement('canvas'); c.width = sp * w; c.height = ze * (h + 24); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < bilder.length; i++) {
    const im = new Image(); im.src = bilder[i]; await im.decode(); const x = (i % sp) * w, y = Math.floor(i / sp) * (h + 24);
    g.fillStyle = '#000'; g.font = '16px sans-serif'; g.fillText('t = ' + zeiten[i], x + 6, y + 17); g.drawImage(im, x, y + 24, w - 4, h);
    if (zonen) { const k = (w - 4) / 1080; g.fillStyle = 'rgba(255,0,80,.22)'; g.fillRect(x + 940 * k, y + 24 + 700 * k, 140 * k, 820 * k); g.fillRect(x, y + 24 + 1500 * k, 1080 * k, 420 * k); g.fillRect(x, y + 24, 1080 * k, 120 * k); }
  }
  return c.toDataURL('image/jpeg', 0.9);
}, { bilder, zeiten, zonen: process.env.ZONEN !== '0' });
writeFileSync(ziel, Buffer.from(bogen.split(',')[1], 'base64'));
if (process.env.EINZELN) bilder.forEach((d, i) => writeFileSync(ziel.replace(/\.jpg$/, `_${zeiten[i]}.jpg`), Buffer.from(d.split(',')[1], 'base64')));
if (fehler.length) console.log(fehler.join('\n'));
await b.close(); srv.close();
