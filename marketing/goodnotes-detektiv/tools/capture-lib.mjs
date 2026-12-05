// Gemeinsame Helfer für die Website-Aufnahmen: Dev-Server starten, angemeldeten Browser öffnen,
// Demo-Schrift und GoodNotes-Testvorlage einspielen. Es wird die echte App aus diesem Repo benutzt
// (identisch mit deinehandschrift.com); nur Supabase ist durch tests/fake-supabase.js ersetzt.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { signedIn } from '../../../tests/login-helper.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '../../..');
export const PROJ = join(HERE, '..');

export async function startApp({ port = 4377, viewport = { width: 1180, height: 820 }, scale = 2 } = {}) {
  const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(port)], { cwd: REPO, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, acceptDownloads: true, locale: 'de-DE' });
  await signedIn(ctx, 'detektiv@example.com');
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  page.on('dialog', (d) => d.accept());
  const base = `http://localhost:${port}/`;
  await page.goto(base);
  const font = JSON.parse(readFileSync(join(PROJ, 'captures/demo-schrift.json'), 'utf8'));
  await idb(page, `st.put(a.font, 'font');`, { font });
  await page.reload();
  await page.waitForSelector('#app-version');
  await page.waitForTimeout(400);
  const close = async () => {
    await browser.close();
    server.kill();
  };
  return { page, ctx, browser, base, close };
}

export function idb(page, fn, arg) {
  return page.evaluate(
    ([src, a]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('handschrift', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => {
          const tx = req.result.transaction('kv', 'readwrite');
          const r = new Function('st', 'a', src)(tx.objectStore('kv'), a);
          tx.oncomplete = () => resolve(r && r.result !== undefined ? r.result : null);
          tx.onerror = () => reject(tx.error);
        };
      }),
    [fn, arg],
  );
}

// Regler wie von Hand setzen (input + change), damit die App neu zeichnet
export async function setRange(page, sel, v) {
  await page.$eval(sel, (el, val) => {
    el.value = String(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, v);
}
