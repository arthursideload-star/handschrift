// Startseite im Browser: ohne JavaScript, sparsames Laden, kein Springen, Tippen, Karte, eingebettete Browser, 404.
// Aufruf: node tests/startseite.spec.mjs (Port 4341, Anmeldung mit tests/fake-supabase.js)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 4341;
const BASE = `http://localhost:${PORT}/`;
const root = fileURLToPath(new URL('..', import.meta.url));
const fakeSrc = await readFile(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const server = spawn('node', ['scripts/dev-server.mjs', String(PORT)], { cwd: root, stdio: 'ignore' });
for (let i = 0; i < 50 && !(await fetch(BASE).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100));
const browser = await chromium.launch();

async function open(url = '', { fake = {}, w = 390, h = 800, local = {}, ...ctx } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', ...ctx });
  await c.addInitScript(({ fake, local }) => {
    window.__FAKE = fake;
    window.__cls = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__cls += e.value))).observe({ type: 'layout-shift', buffered: true });
    if (!sessionStorage.getItem('__seeded')) {
      sessionStorage.setItem('__seeded', '1');
      for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    }
  }, { fake, local });
  await c.route(/\/js\/vendor\/supabase\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: fakeSrc }));
  await c.route(/\/auth\/v1\/settings/, (r) => r.fulfill({ json: { external: { google: true, email: true } }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
  const p = await c.newPage();
  p.loaded = [];
  p.on('request', (r) => p.loaded.push(r.url().replace(BASE, '')));
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  await p.goto(BASE + url);
  return p;
}
const ready = (p) => p.waitForFunction(() => document.documentElement.dataset.start === 'ok');
const has = (p, f) => p.loaded.some((u) => u.startsWith(f));

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`✗ ${name}\n  ${err.message}`);
  }
}

await test('Ohne JavaScript: Überschrift, Beispielblatt, Fragen und Links sind zu lesen', async () => {
  const p = await open('', { javaScriptEnabled: false, w: 360 });
  assert.equal(await p.locator('h1').count(), 1);
  assert(await p.locator('h1').isVisible());
  assert(await p.locator('#lp-demo img').isVisible());
  await p.locator('summary', { hasText: 'Kostet das etwas?' }).click();
  assert(await p.getByText('derzeit kein Seitenlimit').isVisible());
  assert(await p.locator('.lp-links a[href="./lernzettel"]').isVisible());
  assert(await p.locator('#konto noscript p').isVisible());
  assert(!(await p.locator('header.topbar').isVisible()), 'die App darf nicht durchscheinen');
  await p.context().close();
});

await test('Neue Besucher laden die App erst, wenn sie sich anmelden wollen', async () => {
  const p = await open();
  await ready(p);
  await p.waitForFunction(() => document.querySelector('[data-zack-hero] .zk')); // Leerlauf ist durch
  await p.waitForTimeout(500);
  assert(!has(p, 'js/main.js') && !has(p, 'js/editor.js'), 'App schon geladen');
  await p.click('.demo-cta');
  await p.waitForFunction(() => document.activeElement?.id === 'gate-email');
  await p.waitForTimeout(500);
  assert(has(p, 'js/main.js'), 'App beim Anmelden nicht vorgeladen');
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

for (const [w, h] of [[360, 740], [390, 800], [820, 1180], [1180, 820], [1440, 900]]) await test(`Nichts springt, nichts ragt heraus, Tippflächen ab 44 px (${w} px)`, async () => {
  const p = await open('', { w, h });
  await ready(p);
  await p.waitForFunction(() => document.querySelector('[data-zack-hero] .zk'));
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => ({
    cls: window.__cls, over: document.documentElement.scrollWidth - innerWidth,
    small: [...document.querySelectorAll('.lp a, .lp button, .lp summary, .lp-foot a, .gate-main button')].filter((e) => e.offsetWidth && e.getBoundingClientRect().height < 43.5 && !e.matches('.zc-x')).map((e) => e.textContent.trim()),
  }));
  assert(r.cls < 0.02, `CLS ${r.cls}`);
  assert(r.over <= 0, `${r.over} px zu breit`);
  assert.deepEqual(r.small, []);
  await p.context().close();
});

await test('Schon angemeldet: weder Startseite noch Karte blitzen auf, auch wenn das Laden dauert', async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await c.addInitScript(() => localStorage.setItem('handschrift.lastUser', '{"id":"1","email":"a@b.de"}'));
  await c.route(/\/js\/boot\.js/, () => {}); // hängt
  const p = await c.newPage();
  await p.goto(BASE, { waitUntil: 'commit' });
  await p.waitForSelector('#konto', { state: 'attached' });
  assert(!(await p.locator('.lp').isVisible()), 'Startseite zu sehen');
  assert(!(await p.locator('.gate-intro').isVisible()), 'Karte zu sehen');
  await c.close();
});

await test('Tippen: Blatt schreibt mit, Papier und Unordentlichkeit erst dann, Text kommt in die App mit', async () => {
  const p = await open('', { fake: { signUp: 'session' } });
  await ready(p);
  assert(!(await p.locator('.demo-tools').isVisible()));
  await p.locator('#lp-text').pressSequentially('Mein Satz');
  await p.locator('#lp-demo canvas').waitFor();
  assert(await p.locator('.demo-tools').isVisible());
  assert.equal(await p.locator('#lp-demo img').count(), 0);
  await p.waitForFunction(() => /Mein Satz/.test(document.querySelector('#lp-demo canvas').getAttribute('aria-label')));
  await p.click('.demo-cta');
  await p.fill('#gate-email', 'neu@example.com');
  await p.fill('#gate-pw', 'geheim123');
  await p.fill('#gate-pw2', 'geheim123');
  await p.check('#gate-terms');
  await p.click('.gate-submit');
  await p.waitForFunction(() => document.body.dataset.auth === 'unlocked');
  await p.waitForFunction(() => [...document.querySelectorAll('textarea')].some((t) => t.value === 'Mein Satz' && t.id !== 'lp-text'));
  assert(!(await p.locator('.lp').isVisible()));
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test('Einfügen: aus der Zwischenablage, sonst mit Hinweis', async () => {
  const p = await open('', { permissions: ['clipboard-read', 'clipboard-write'] });
  await ready(p);
  await p.evaluate(() => navigator.clipboard.writeText('Aus ChatGPT kopiert'));
  await p.click('.demo-paste');
  await p.waitForFunction(() => document.getElementById('lp-text').value === 'Aus ChatGPT kopiert');
  await p.context().close();
  const q = await open();
  await ready(q);
  await q.evaluate(() => { navigator.clipboard.readText = () => Promise.reject(new Error('gesperrt')); });
  await q.click('.demo-paste');
  await q.getByText('Halte ins Textfeld gedrückt').waitFor();
  assert.equal(await q.evaluate(() => document.activeElement.id), 'lp-text');
  await q.context().close();
});

await test('#konto öffnet direkt die Karte', async () => {
  const p = await open('#konto');
  await p.waitForFunction(() => document.activeElement?.id === 'gate-email');
  const top = await p.evaluate(() => document.getElementById('konto').getBoundingClientRect().top);
  assert(top > -5 && top < 200, `Karte bei ${top}`);
  await p.context().close();
});

await test('E-Mail und „Code erwartet“ überleben ein Neuladen, das Passwort wird nie gespeichert', async () => {
  const p = await open('', { fake: { signUp: 'confirm' } });
  await ready(p);
  await p.fill('#gate-email', 'neu@example.com');
  await p.reload();
  await ready(p);
  assert.equal(await p.inputValue('#gate-email'), 'neu@example.com');
  await p.fill('#gate-pw', 'geheim123');
  await p.fill('#gate-pw2', 'geheim123');
  await p.check('#gate-terms');
  await p.click('.gate-submit');
  await p.waitForSelector('#gate-code');
  assert(!(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('geheim123'));
  await p.reload();
  await p.waitForSelector('#gate-code');
  assert(!(await p.locator('.lp').isVisible()), 'Startseite steht im Weg');
  assert(await p.getByText('neu@example.com').isVisible());
  await p.getByRole('button', { name: 'Schon bestätigt? Anmelden' }).click();
  assert.equal(await p.inputValue('#gate-email'), 'neu@example.com');
  await p.context().close();
});

await test('TikTok-Browser: kein Google-Knopf, dafür Anleitung und Link mit getipptem Text; E-Mail bleibt', async () => {
  const p = await open('?von=abc123', { permissions: ['clipboard-read', 'clipboard-write'], userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 BytedanceWebview/d8a21c6' });
  await ready(p);
  await p.fill('#lp-text', 'Mein Text');
  await p.click('.demo-cta');
  await p.getByText('Du bist gerade in TikTok.').waitFor();
  assert.equal(await p.locator('.gate-google').count(), 0);
  assert(await p.locator('#gate-email').isVisible());
  await p.getByRole('button', { name: 'Link kopieren' }).click();
  await p.getByText('Kopiert.').waitFor();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), `${BASE}?von=abc123#text=Mein%20Text`);
  await p.context().close();
});

await test('App lädt nach dem Anmelden nicht: Hinweis mit „Neu laden“ statt leerer Seite', async () => {
  const p = await open('', { fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await p.context().route(/\/js\/editor\.js/, (r) => r.abort());
  await ready(p);
  await p.click('[data-act="lp-login"]');
  await p.fill('#gate-email', 'a@example.com');
  await p.fill('#gate-pw', 'richtig123');
  await p.click('.gate-submit');
  await p.getByText('Das Laden hat nicht geklappt').waitFor();
  await p.context().unroute(/\/js\/editor\.js/);
  await p.getByRole('button', { name: 'Neu laden' }).click();
  await p.waitForFunction(() => document.body?.dataset.auth === 'unlocked');
  await p.context().close();
});

for (const colorScheme of ['light', 'dark']) await test(`Kontrast mindestens 4,5:1 (${colorScheme})`, async () => {
  const p = await open('', { colorScheme });
  await ready(p);
  await p.waitForTimeout(500);
  const bad = await p.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgb = (over, c) => { cv.fillStyle = over; cv.fillRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const css = (a) => `rgb(${a.join(',')})`;
    const bg = (e) => { const chain = []; for (; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor); return chain.reduce((o, c) => css(rgb(o, c)), '#fff'); };
    const lum = (a) => a.map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const out = [];
    const walk = document.createTreeWalker(document.getElementById('auth-gate'), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) {
      const e = n.parentElement;
      if (!n.data.trim() || !e.checkVisibility({ visibilityProperty: true }) || e.closest('.zg, .fr, figure img')) continue;
      const b = bg(e);
      const [x, y] = [lum(rgb(b, getComputedStyle(e).color)), lum(rgb(b, 'transparent'))].sort((a, b) => b - a);
      const ratio = (x + 0.05) / (y + 0.05);
      if (ratio < 4.5) out.push(`${n.data.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
    }
    return out;
  });
  assert.deepEqual(bad, []);
  await p.context().close();
});

await test('404: Zack, Gummi und ihre Blasen verdecken weder Blatt noch Text', async () => {
  for (const w of [360, 390, 820, 1180, 1440]) {
    const p = await (await browser.newContext({ viewport: { width: w, height: 800 }, reducedMotion: 'reduce' })).newPage();
    await p.goto(`${BASE}gibt-es-nicht`);
    const hits = await p.evaluate(() => {
      const box = (s) => [...document.querySelectorAll(s)].map((e) => [e.className || e.tagName, e.getBoundingClientRect()]);
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      return box('.zack, .gummi').flatMap(([n, a]) => box('.sheet, h1, .lead, .btn, .code, .zack, .gummi').filter(([m, b]) => m !== n && hit(a, b)).map(([m]) => `${n} auf ${m}`));
    });
    assert.deepEqual(hits, [], `${w} px`);
    await p.context().close();
  }
});

await browser.close();
server.kill();
if (failed) process.exitCode = 1;
console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlles ok');
