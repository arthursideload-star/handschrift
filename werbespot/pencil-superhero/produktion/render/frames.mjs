// Render selected times to PNG contact sheet for review: node frames.mjs out.png t1 t2 ...
import { createRequire } from 'node:module';
import { serve } from './snap.mjs';
let chromium;
try { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); } catch { ({ chromium } = await import('playwright')); }
const [, , out, ...ts] = process.argv;
const srv = await serve(8791);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.goto('http://localhost:8791/index.html');
await p.waitForFunction(() => window.done === true, null, { timeout: 60000 }).catch(() => {});
if (errs.length) console.log(errs.join('\n'));
const imgs = [];
for (const t of ts) imgs.push(await p.evaluate((t) => window.frame(+t, 0.85), t));
// build contact sheet in the page
const sheet = await p.evaluate(async (imgs) => {
  const cols = Math.min(4, imgs.length), rows = Math.ceil(imgs.length / cols);
  const w = 360, h = 640;
  const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * h;
  const g = c.getContext('2d');
  for (let i = 0; i < imgs.length; i++) {
    const im = new Image(); im.src = imgs[i]; await im.decode();
    g.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h, w, h);
  }
  return c.toDataURL('image/jpeg', 0.9);
}, imgs);
const fs = await import('node:fs');
fs.writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64'));
if (process.env.FULL) imgs.forEach((d, i) => fs.writeFileSync(out.replace('.jpg', `_${ts[i]}.jpg`), Buffer.from(d.split(',')[1], 'base64')));
await b.close(); srv.close();
