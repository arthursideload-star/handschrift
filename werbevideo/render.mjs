// Rendert die Bühne Bild für Bild.
//   node werbevideo/render.mjs bilder <ausgabeordner> 0.5 1.2 3 …    → einzelne PNG-Standbilder
//   node werbevideo/render.mjs video <ausgabe.mkv> [von] [bis]        → verlustfreies Video (FFV1), 60 fps
//   node werbevideo/render.mjs ereignisse <ausgabe.json>              → Geräusche, Kritzel-/Radier-Aktivität je Bild
// Erwartet den Bühnen-Server: node werbevideo/server.mjs 4300 <ordner mit aufnahme/>
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(process.env.PLAYWRIGHT_ROOT || '/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const URL = process.env.BUEHNE || 'http://127.0.0.1:4300/werbevideo/buehne/';
const [mode, out, ...rest] = process.argv.slice(2);
const FPS = 60;

async function oeffne() {
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--disable-lcd-text'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.goto(URL);
  const info = await page.evaluate(async () => {
    const i = await window.stage.ready;
    return { T: i.T, SFX: i.SFX, missing: i.missing };
  });
  if (process.env.DEBUG) await page.evaluate(() => (window.__debug = true));
  return { browser, page, info };
}

async function bild(page, t) {
  return page.evaluate((tt) => window.stage.renderFrame(tt), t);
}

if (mode === 'bilder') {
  fs.mkdirSync(out, { recursive: true });
  const { browser, page, info } = await oeffne();
  if (info.missing.some((m) => m.length)) console.log('FEHLENDE ZEICHEN', JSON.stringify(info.missing));
  for (const ts of rest) {
    const t = Number(ts);
    await bild(page, t);
    await page.screenshot({ path: path.join(out, `t${t.toFixed(2).padStart(5, '0')}.png`) });
  }
  await browser.close();
} else if (mode === 'video') {
  const von = Number(rest[0] ?? 0), bis = Number(rest[1] ?? 30);
  const f0 = Math.round(von * FPS), f1 = Math.round(bis * FPS);
  const { browser, page } = await oeffne();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
    '-c:v', 'ffv1', '-level', '3', '-slices', '4', '-pix_fmt', 'gbrp', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = f0; f < f1; f++) {
    await bild(page, f / FPS);
    const png = await page.screenshot({ type: 'png' });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    if ((f - f0) % 120 === 0) console.log(`${out}: Bild ${f}/${f1} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await browser.close();
  console.log('fertig', out);
} else if (mode === 'ereignisse') {
  const { browser, page, info } = await oeffne();
  const proBild = [];
  for (let f = 0; f < 30 * FPS; f++) {
    const r = await bild(page, f / FPS);
    proBild.push([r.kritzeln || 0, r.radieren || 0]);
  }
  fs.writeFileSync(out, JSON.stringify({ fps: FPS, T: info.T, sfx: info.SFX, proBild }));
  await browser.close();
  console.log('fertig', out);
} else {
  console.log('Aufruf: render.mjs bilder|video|ereignisse …');
}
