// Kontaktformular im Browser (kontakt.html + js/kontakt.js + /api/kontakt des Entwicklungsservers mit Mail-Attrappe).
//   node tests/kontakt.spec.mjs     (braucht Playwright + Chromium, kein Netz, keine echte Mail)
// Screenshots: tests/screenshots/ (nicht im Repository).
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const PORT = Number(process.env.PORT || 4319);
const BASE = `http://localhost:${PORT}`;
const SHOTS = join(here, 'screenshots');
await mkdir(SHOTS, { recursive: true });

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const assert = (c, m) => { if (!c) throw new Error(m); };

const server = spawn(process.execPath, [join(root, 'scripts/dev-server.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
for (let i = 0; i < 50 && !serverLog.includes('dev server'); i++) await new Promise((r) => setTimeout(r, 100));
const browser = await chromium.launch();

async function open(opts = {}) {
  const context = await browser.newContext(opts.device ? { ...devices[opts.device] } : { viewport: { width: 1024, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto(`${BASE}/kontakt.html${opts.query || ''}`);
  return { page, context, errors };
}
const settle = (page) => page.waitForTimeout(1400); // Mindest-Ausfüllzeit des Formulars (Spam-Schutz) abwarten

test('Formular ist da, beschriftet, mit Datenschutzhinweis und Link zur Datenschutzerklärung', async () => {
  const { page, context, errors } = await open();
  for (const id of ['k-topic', 'k-name', 'k-email', 'k-message']) {
    assert(await page.locator(`label[for="${id}"]`).count() === 1, `Label für ${id} fehlt`);
  }
  assert(await page.locator('form#kontakt-form .privacy-note a[href="./datenschutz.html#kontakt"]').count() === 1, 'Datenschutz-Link fehlt');
  assert(await page.locator('.legal-nav a[href="./impressum.html"]').count() === 1, 'Navigation fehlt');
  assert(await page.locator('.hp').evaluate((el) => el.getBoundingClientRect().right < 0), 'Köder-Feld muss außerhalb des Bildschirms liegen');
  assert(await page.locator('.hp').getAttribute('aria-hidden') === 'true', 'Köder-Feld muss für Screenreader versteckt sein');
  await page.screenshot({ path: join(SHOTS, 'kontakt-desktop.png'), fullPage: true });
  assert(errors.length === 0, `Konsolenfehler: ${errors.join(' | ')}`);
  await context.close();
});

test('Pflichtfelder: leere Eingaben → Hinweise statt Absenden, Fokus im ersten Fehlerfeld', async () => {
  const { page, context } = await open();
  let posted = 0;
  page.on('request', (r) => r.url().endsWith('/api/kontakt') && posted++);
  await page.click('#k-send');
  assert(await page.locator('#k-email-err').isVisible(), 'E-Mail-Hinweis fehlt');
  assert(await page.locator('#k-message-err').isVisible(), 'Nachricht-Hinweis fehlt');
  assert(await page.evaluate(() => document.activeElement.id) === 'k-email', 'Fokus soll im E-Mail-Feld landen');
  assert(posted === 0, 'es darf nichts gesendet werden');
  await page.fill('#k-email', 'kein-mail');
  await page.fill('#k-message', 'kurz');
  await page.click('#k-send');
  assert((await page.locator('#k-email-err').textContent()).includes('nicht richtig'), 'Formathinweis fehlt');
  assert(posted === 0, 'ungültig: nichts senden');
  await page.screenshot({ path: join(SHOTS, 'kontakt-fehler.png'), fullPage: true });
  await context.close();
});

test('Englische Kontaktseite: Hinweise und Bestätigung auf Englisch, Links relativ', async () => {
  const { page, context, errors } = await open();
  await page.goto(BASE + '/en/contact?thema=fehler');
  assert(await page.inputValue('#k-topic') === 'fehler', 'Thema aus der Adresse nicht übernommen');
  await page.click('#k-send');
  assert((await page.locator('#k-email-err').textContent()).startsWith('Please enter'), 'Hinweis nicht auf Englisch');
  await page.fill('#k-email', 'mia@example.org');
  await page.fill('#k-message', 'The preview stays empty on my iPad.');
  await settle(page);
  await page.click('#k-send');
  await page.waitForSelector('#k-status.status-ok');
  assert((await page.locator('#k-status').textContent()).includes('Thank you'), 'Bestätigung nicht auf Englisch');
  assert(await page.textContent('#k-send') === 'Send message', 'Knopf nicht auf Englisch');
  assert(errors.length === 0, `Konsolenfehler: ${errors.join(' | ')}`);
  await context.close();
});

test('Absenden klappt: Bestätigung auf der Seite, Formular geleert, Mail-Attrappe bekam die Nachricht', async () => {
  const { page, context, errors } = await open({ query: '?thema=konto' });
  assert(await page.inputValue('#k-topic') === 'konto', 'Thema aus der Adresse nicht übernommen');
  await page.fill('#k-name', 'Mia Muster');
  await page.fill('#k-email', 'mia@example.org');
  await page.fill('#k-message', 'Bitte löscht mein Konto und alle meine Daten.');
  assert(await page.locator('#k-count-n').textContent() === '45', 'Zeichenzähler stimmt nicht');
  await settle(page);
  const before = serverLog.length;
  await page.click('#k-send');
  await page.waitForSelector('#k-status.status-ok');
  const msg = await page.locator('#k-status').textContent();
  assert(msg.includes('angekommen') && msg.includes('mia@example.org'), `Bestätigung unerwartet: ${msg}`);
  assert(await page.inputValue('#k-message') === '' && await page.inputValue('#k-email') === '', 'Formular nicht geleert');
  assert(await page.evaluate(() => document.activeElement.id) === 'k-status', 'Fokus soll auf der Bestätigung liegen');
  await page.waitForTimeout(200);
  const log = serverLog.slice(before);
  assert(log.includes('Kontaktformular – nicht verschickt') && log.includes('Bitte löscht mein Konto'), `Mail-Attrappe fehlt im Log: ${log}`);
  assert(log.includes('"replyTo":{"email":"mia@example.org","name":"Mia Muster"}'), 'Antwort-Adresse fehlt');
  assert(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length) === 0, 'Das Formular darf nichts im Browser speichern');
  await page.screenshot({ path: join(SHOTS, 'kontakt-erfolg.png'), fullPage: true });
  assert(errors.length === 0, `Konsolenfehler: ${errors.join(' | ')}`);
  await context.close();
});

test('Spam-Köder: ausgefülltes verstecktes Feld → scheinbar gesendet, aber keine Mail', async () => {
  const { page, context } = await open();
  await page.fill('#k-email', 'bot@example.org');
  await page.fill('#k-message', 'Kaufen Sie jetzt günstige Uhren!!!');
  await page.evaluate(() => { document.getElementById('k-website').value = 'http://spam.example'; });
  await settle(page);
  const before = serverLog.length;
  await page.click('#k-send');
  await page.waitForSelector('#k-status.status-ok');
  await page.waitForTimeout(200);
  assert(!serverLog.slice(before).includes('Kaufen Sie'), 'Bot-Nachricht wurde verschickt');
  await context.close();
});

test('Server nicht erreichbar / Fehler → verständliche Meldung mit E-Mail-Adresse, Button wieder frei', async () => {
  const { page, context } = await open();
  await page.route('**/api/kontakt', (route) => route.abort());
  await page.fill('#k-email', 'mia@example.org');
  await page.fill('#k-message', 'Das ist eine Testnachricht.');
  await settle(page);
  await page.click('#k-send');
  await page.waitForSelector('#k-status.status-err');
  assert((await page.locator('#k-status').textContent()).includes('kontakt@deinehandschrift.com'), 'E-Mail-Adresse als Ausweg fehlt');
  assert(await page.locator('#k-send').isEnabled(), 'Button bleibt gesperrt');
  assert(await page.inputValue('#k-message') === 'Das ist eine Testnachricht.', 'Eingabe darf nicht verloren gehen');
  await page.unroute('**/api/kontakt');
  await page.route('**/api/kontakt', (route) => route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' }));
  await page.click('#k-send');
  await page.waitForFunction(() => /kontakt@deinehandschrift\.com/.test(document.getElementById('k-status').textContent));
  await context.close();
});

test('Handy: kein seitliches Scrollen, Felder bedienbar', async () => {
  const { page, context } = await open({ device: 'iPhone 13' });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!wide, 'Seite ist breiter als der Bildschirm');
  const h = await page.locator('#k-send').boundingBox();
  assert(h && h.height >= 40, `Button zu klein: ${h && h.height}`);
  await page.screenshot({ path: join(SHOTS, 'kontakt-handy.png'), fullPage: true });
  await context.close();
});

test('Impressum, Datenschutz, AGB und Startseite verlinken das Kontaktformular', async () => {
  const { page, context } = await open();
  for (const p of ['/impressum.html', '/datenschutz.html', '/agb.html']) {
    await page.goto(BASE + p);
    assert(await page.locator('a[href="./kontakt.html"]').count() >= 1, `${p}: Link zum Kontaktformular fehlt`);
  }
  await page.goto(BASE + '/impressum.html');
  assert(await page.locator('main a[href="./kontakt.html"]').count() >= 2, 'Impressum: Link im Kontaktabschnitt fehlt');
  await page.goto(BASE + '/');
  assert(await page.locator('.site-footer .legal-links a[href="./kontakt.html"]').count() === 1, 'Startseite: Footer-Link fehlt');
  await context.close();
});

let failed = 0;
for (const t of tests) {
  try {
    await t.fn();
    console.log(`ok   ${t.name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t.name}\n     ${e.message}`);
  }
}
await browser.close();
server.kill();
console.log(failed ? `\n${failed} von ${tests.length} Tests fehlgeschlagen` : `\nalle ${tests.length} Tests bestanden`);
process.exit(failed ? 1 : 0);
