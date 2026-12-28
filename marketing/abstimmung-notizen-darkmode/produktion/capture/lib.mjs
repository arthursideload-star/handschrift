// Gemeinsame Helfer: echte App lokal starten (Dev-Server = derselbe Code wie deinehandschrift.com),
// Login über tests/fake-supabase.js (kein echtes Konto), Demo-Schrift in IndexedDB legen, echte Oberfläche bedienen.
// Übernommen aus werbespot/pencil-superhero/produktion/capture/lib.mjs, nur die Pfade angepasst.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/opt/node22/lib/node_modules/');
let pw;
try { pw = require('playwright'); } catch { pw = await import('playwright'); }
export const { chromium } = pw;

export const REPO = new URL('../../../../', import.meta.url).pathname.replace(/\/$/, '');
const { signedIn } = await import(`${REPO}/tests/login-helper.mjs`);

export async function startServer(port = 4317) {
  const p = spawn('node', [`${REPO}/scripts/dev-server.mjs`, String(port)], { cwd: REPO, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 900));
  return { proc: p, base: `http://localhost:${port}/` };
}

export async function openApp(browser, base, { width = 820, height = 1180, dpr = 2, font, settings, login = true, path = '', zackOff = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, locale: 'de-DE' });
  // Zack (Begleiter in der App) für saubere Aufnahmen ausblenden – im Video steht er selbst unten links.
  if (zackOff) await context.addInitScript(() => { try { localStorage.setItem('handschrift.zack', 'off'); localStorage.setItem('handschrift.zackIntro', '1'); } catch (_) {} });
  if (login) await signedIn(context, 'vorschau@example.com');
  const page = await context.newPage();
  await page.goto(base + path);
  if (font && login) {
    const fontObj = JSON.parse(readFileSync(font, 'utf8'));
    await page.evaluate(([f, s]) => new Promise((resolve, reject) => {
      const req = indexedDB.open('handschrift', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readwrite');
        const st = tx.objectStore('kv');
        st.put(f, 'font');
        if (s) st.put(s, 'settings');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    }), [fontObj, settings || null]);
    await page.reload();
  }
  if (login) await page.waitForSelector('#app-version', { timeout: 15000 });
  await page.waitForTimeout(700);
  return { context, page };
}

export async function setText(page, sel, text) {
  await page.fill(sel, text);
  await page.dispatchEvent(sel, 'input');
  await page.waitForTimeout(500);
}

export async function setRange(page, sel, value) {
  await page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, String(value));
  await page.waitForTimeout(350);
}
