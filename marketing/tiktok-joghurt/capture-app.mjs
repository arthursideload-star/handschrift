// Nimmt die ECHTE App auf: Tafelfoto → „Foto → Handschrift“ (Erkennung auf dem Gerät) → Handschrift-Notizen.
// Nutzt den Dev-Server und tests/fake-supabase.js (kein echtes Konto, nichts in der echten Datenbank).
// Aufruf (im Repo-Ordner): node marketing/tiktok-joghurt/capture-app.mjs <Ausgabeordner> [schrift.json]
// Braucht models/ (node scripts/fetch-models.mjs) für die echte Erkennung auf dem Gerät.
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { signedIn } from '../../tests/login-helper.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || join(HERE, 'build', 'app');
const FONT = process.argv[3];
mkdirSync(OUT, { recursive: true });
const PORT = 4321;
const BASE = `http://localhost:${PORT}/`;
const log = (m) => console.log('•', m);

const browser = await chromium.launch();

// 1) Tafel: flache Textur (für den Cartoon) und „Foto“ (für die App)
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const p = await ctx.newPage();
  const url = pathToFileURL(join(HERE, 'board.html')).href;
  await p.goto(url + '#flat');
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(OUT, 'board-flat.png'), omitBackground: true });
  await p.setViewportSize({ width: 1600, height: 1200 });
  await p.goto(url + '#photo');
  await p.reload();
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(OUT, 'board-photo.jpg'), type: 'jpeg', quality: 88 });
  await ctx.close();
  log('Tafel gerendert');
}

// 2) App im Handy-Format
const server = spawn(process.execPath, ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await signedIn(ctx, 'jonas@example.com');
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE);
  if (FONT) {
    const font = JSON.parse(readFileSync(FONT, 'utf8'));
    await page.evaluate((f) => new Promise((resolve, reject) => {
      const req = indexedDB.open('handschrift', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(f, 'font');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      };
    }), font);
    await page.reload();
  }
  await page.waitForSelector('#app-version');
  await page.fill('#text', '');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, '0-start.png') });

  // Meine Schrift (für die Montage „jeden Buchstaben dreimal“)
  await page.click('[data-tab="font"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, '0-meine-schrift.png') });
  await page.click('[data-tab="write"]');
  await page.waitForTimeout(300);

  const pane = (n) => page.locator(`.board-dialog [data-pane="${n}"]`);
  await page.click('#photo-btn');
  await pane('pick').waitFor({ state: 'visible' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, '1-foto.png') });
  await page.setInputFiles('.board-dialog input[data-file]:not([capture])', join(OUT, 'board-photo.jpg'));
  await pane('crop').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(600);
  log('Ausschnitt: ' + (await page.textContent('.board-dialog [data-crop-info]')));
  await page.screenshot({ path: join(OUT, '2-ausschnitt.png') });

  // Standard: Erkennung auf dem Gerät (kostenlos)
  await page.click('.board-dialog [data-act="run"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, '3-erkennen.png') });
  await pane('review').waitFor({ state: 'visible', timeout: 240000 });
  await page.waitForTimeout(500);
  log('Prüfen: ' + (await page.textContent('.board-dialog [data-summary]')));
  await page.screenshot({ path: join(OUT, '4-pruefen.png') });
  await page.click('.board-dialog [data-view] button[data-v="edit"]');
  const markup = await page.inputValue('.board-dialog [data-markup]');
  console.log('--- erkannt ---\n' + markup + '\n---------------');
  // Wie ein Nutzer im Prüfschritt: Merksatz als Kasten markieren (Text bearbeiten), fehlenden Pfeil ergänzen
  const fixed = markup
    .replace(/\[\?([^\]]*?)\?\]/g, '$1') // unsichere Stelle geprüft: stimmt
    .replace(/^[ \t]*[.·•][ \t]*/gm, '- ') // Aufzählungspunkt als Stichpunkt
    .replace(/^Merke:/m, '> Merke:')
    .replace(/^(?:→\s*)?Glucose/m, '> → Glucose');
  await page.fill('.board-dialog [data-markup]', fixed);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, '4b-bearbeiten.png') });
  console.log('--- bearbeitet ---\n' + fixed);
  await page.click('.board-dialog [data-view] button[data-v="layout"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, '4c-gliederung.png') });
  // Unsichere Stellen: Vorschläge übernehmen (wie es ein Nutzer täte)
  const all = page.locator('.board-dialog [data-act="accept-all"]');
  if (await all.isVisible().catch(() => false)) await all.click();
  await page.click('.board-dialog [data-act="done"]');
  await page.waitForFunction(() => !document.querySelector('.board-dialog').open);
  // Stift etwas kräftiger, Schrift größer, leicht unordentlich – normale Regler der App
  await page.evaluate(() => {
    for (const [id, v] of [['set-size', 155], ['set-mess', 35], ['set-width', 0.6]]) {
      const e = document.getElementById(id);
      e.value = v;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(OUT, '5-text.png') });
  // fertige Seite im Handy (nach unten zur Vorschau gescrollt)
  await page.evaluate(() => { const el = document.querySelector('#pages'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, '5-handschrift.png') });
  await page.locator('#pages canvas').first().screenshot({ path: join(OUT, '5-seite.png') });
  log('Text: ' + JSON.stringify(await page.inputValue('#text')));
  // Seite groß (Tablet-Breite) für die Lernzettel-Einstellungen im Video
  await page.setViewportSize({ width: 1100, height: 1400 });
  await page.waitForTimeout(1200);
  await page.locator('#pages canvas').first().screenshot({ path: join(OUT, '5-seite-gross.png') });
  await ctx.close();

  // „Meine Schrift“ bei einem neuen Konto (noch keine Buchstaben gezeichnet)
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await signedIn(ctx2, 'neu@example.com');
  const p2 = await ctx2.newPage();
  await p2.goto(BASE);
  await p2.waitForSelector('#app-version');
  await p2.click('[data-tab="font"]');
  await p2.waitForTimeout(600);
  await p2.screenshot({ path: join(OUT, '0-meine-schrift-neu.png') });
  await ctx2.close();
} finally {
  server.kill();
  await browser.close();
}
