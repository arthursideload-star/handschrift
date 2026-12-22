// Vorschaubild für geteilte Links (img/vorschau.png, 1200×630; og:image auf allen Seiten). Neu erzeugen:
//   node scripts/dev-server.mjs 4200 &   und dann   node scripts/vorschau.mjs     (braucht Playwright)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const zack = readFileSync(new URL('../img/maskottchen/zack-hero.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(process.argv[2] || 'http://localhost:4200/impressum.html');
await page.evaluate(async (zack) => {
  const { loadSampleFont } = await import('/js/demo.js');
  const { layoutText } = await import('/js/layout.js');
  const { paperGeometry, paperOps } = await import('/js/paper.js');
  const { renderPage } = await import('/js/render.js');
  const font = await loadSampleFont();
  const P = { w: 120, h: 126 };
  const geo = paperGeometry('liniert-weit', P, 0, 9);
  const res = layoutText('Der Herbst ist meine\nliebste Jahreszeit.\n\nDie Blätter werden bunt,\nund morgens liegt Nebel\nüber den Feldern.', font, { page: P, geo, capHeight: geo.spacing * 0.64, messiness: 0.4, slant: 3, letterSpacing: 1, wordSpacing: 1, seed: 11 });
  document.querySelectorAll('link[rel=stylesheet], style').forEach((n) => n.remove());
  document.body.innerHTML = '<div id="v"><div id="l"><div id="b"></div><h1>Dein Text.<br><em>In deiner Handschrift.</em></h1><p>Kostenlos. Als Bild, PDF oder radierbar in GoodNotes.</p><strong>deinehandschrift.com</strong></div></div>';
  const s = (el, css) => (el.style.cssText = css);
  s(document.documentElement, 'margin:0');
  s(document.body, 'margin:0;font-family:Inter,system-ui,sans-serif;color:#1d2433');
  const v = document.getElementById('v');
  s(v, 'position:relative;width:1200px;height:630px;overflow:hidden;background:#f4f2ec');
  s(document.getElementById('l'), 'position:absolute;left:72px;top:0;width:560px;height:630px;display:flex;flex-direction:column;justify-content:center');
  s(document.querySelector('h1'), 'margin:0;font-size:68px;line-height:1.04;letter-spacing:-.035em;font-weight:800');
  s(document.querySelector('em'), 'font-style:normal;color:#2b4acb');
  s(document.querySelector('p'), 'margin:26px 0 0;font-size:27px;line-height:1.4;color:#4b5161');
  s(document.querySelector('strong'), 'margin-top:34px;font-size:27px;color:#2b4acb');
  const c = renderPage(document.createElement('canvas'), res.pages[0], paperOps('liniert-weit', 'weiss', P, 0, 9), { type: 'ballpoint', color: '#1f2f6b', width: 0.6 }, P, 9);
  s(c, 'position:absolute;right:-24px;top:44px;width:560px;border-radius:6px;transform:rotate(3deg);box-shadow:0 2px 6px rgba(0,0,0,.12),0 24px 60px rgba(40,35,20,.2)');
  v.append(c);
  const z = document.createElement('div');
  z.innerHTML = zack;
  s(z, 'position:absolute;right:56px;bottom:22px;width:176px');
  v.append(z);
  const svg = z.querySelector('svg');
  if (svg) s(svg, 'width:100%;height:auto;display:block');
}, zack);
await page.waitForTimeout(200);
await page.screenshot({ path: fileURLToPath(new URL('../img/vorschau.png', import.meta.url)) });
await browser.close();
