// node tools/shot.mjs <html> <png> [w] [h] [scale]
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [, , html, png, w = 2400, h = 1500, s = 1] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +s });
p.on('pageerror', (e) => console.log('pageerror', e.message));
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text()));
await p.goto('file://' + resolve(html));
await p.waitForTimeout(600);
await p.screenshot({ path: png });
await b.close();
