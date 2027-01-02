// Browser-Test: vom Zeichnen zur Datei – fehlende Zeichen, Ergebniskarte, abgebrochenes Teilen, Handy-Leiste, Etappen.
//   node tests/export.spec.mjs   (startet den Dev-Server selbst auf Port 4294, braucht Playwright, kein echtes Konto)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { buildFont } from './bots/lib/glyphs.mjs';
import { readStrokes } from '../js/goodnotes.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 4294, BASE = `http://localhost:${PORT}/`;
const srv = spawn('node', ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const full = buildFont({ variants: 3 });
/** Schrift ohne bestimmte Zeichen */
const without = (chars) => ({ version: 1, glyphs: Object.fromEntries(Object.entries(full.glyphs).filter(([c]) => !chars.includes(c))) });
const only = (chars) => ({ version: 1, glyphs: Object.fromEntries(Object.entries(full.glyphs).filter(([c]) => chars.includes(c))) });
let failed = 0;

// Zack hat sich hier schon vorgestellt: Seine Begrüßung liegt sonst ein paar Sekunden über den Knöpfen
async function open({ font = full, stored = {}, phone = false, share = '', ctxOpts = {}, settings = null } = {}) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 850 }, hasTouch: phone, isMobile: phone, locale: 'de-DE', acceptDownloads: true, ...ctxOpts });
  await signedIn(ctx);
  if (share) await ctx.addInitScript((mode) => {
    window.__shares = [];
    window.__shareMode = mode;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => {
      window.__shares.push(d.url || (d.files || []).map((f) => f.name));
      if (window.__shareMode === 'abort') throw Object.assign(new Error('x'), { name: 'AbortError' });
    } });
  }, share);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`${BASE}impressum.html`);
  await p.evaluate(async ({ stored, font, settings }) => {
    for (const [k, v] of Object.entries({ 'handschrift.zackIntro': '1', ...stored })) localStorage.setItem(k, v);
    const store = await import('/js/store.js');
    if (font) await store.set('font', font);
    if (settings) await store.set('settings', settings);
  }, { stored, font, settings });
  await p.goto(BASE);
  await p.waitForFunction(() => document.body.dataset.auth === 'unlocked');
  await p.waitForTimeout(400);
  return p;
}
async function check(name, fn) {
  try {
    const p = await fn();
    assert.deepEqual(p?.errors || [], []);
    await p?.context().close();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '\n ', String(e.stack || e.message).split('\n').slice(0, 8).join('\n  '));
  }
}
const text = async (p, value) => { await p.fill('#text', value); await p.waitForTimeout(500); };
const card = (p) => p.locator('.fb-card');
const toastText = (p) => p.locator('#toast').textContent();
const save = async (p, click) => {
  await p.evaluate(() => document.querySelectorAll('.fb-card').forEach((c) => (c.dataset.old = '1')));
  const [dl] = await Promise.all([p.waitForEvent('download'), click()]);
  await p.waitForSelector('.fb-card:not([data-old])'); // die Karte kommt kurz nach der Datei
  return { name: dl.suggestedFilename(), bytes: readFileSync(await dl.path()) };
};
const strokeCount = async (bytes) => (await readStrokes(new Uint8Array(bytes).buffer))[0].strokes.length;
async function drawCell(p) {
  const r = await p.locator('#pad').boundingBox();
  const n = Number(await p.locator('#pad').getAttribute('data-cells'));
  for (let i = 0; i < n; i++) {
    const x = r.x + (r.width * (i + 0.4)) / n;
    await p.mouse.move(x, r.y + r.height * 0.45);
    await p.mouse.down();
    await p.mouse.move(x + 20, r.y + r.height * 0.6 + 6 * i, { steps: 4 }); // jede etwas anders, Punktgleiches legt die App zusammen
    await p.mouse.up();
  }
  await p.click('#pad-save');
  await p.waitForTimeout(200);
}

await check('Fehlende Zeichen: Rückfrage vor dem Export, ergänzen oder Lücken, Wahl merkbar', async () => {
  const p = await open({ font: without('tk') });
  await text(p, 'Das kostet nichts');
  assert.equal(await p.locator('#missing').getAttribute('data-state'), 'chars');
  await p.click('#export-gn');
  await p.waitForSelector('#gap-dialog[open]');
  assert.match(await p.locator('#gap-dialog [data-list]').textContent(), /k\s+t/);
  const filled = await save(p, () => p.click('#gap-dialog [data-v="sample"]'));
  assert.match(filled.name, /\.goodnotes$/);
  assert.match(await card(p).locator('[data-notes]').textContent(), /2 Zeichen sind aus der Beispielschrift/);
  await p.click('#export-gn');
  await p.check('#gap-dialog [data-keep]');
  const gaps = await save(p, () => p.click('#gap-dialog [data-v="gaps"]'));
  const [a, b] = [await strokeCount(filled.bytes), await strokeCount(gaps.bytes)];
  assert.ok(a > b && b > 0, `ergänzt ${a} Striche, mit Lücken ${b}`);
  const pdf = await save(p, () => p.click('#export-pdf'));
  assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
  assert.equal(await p.locator('#gap-dialog').count(), 0, 'gemerkt: keine zweite Frage');
  assert.match(await card(p).locator('[data-notes]').textContent(), /Lücke/, 'aber nie still');
  await p.click('#missing [data-ask-again]');
  await p.click('#export-pdf');
  await p.waitForSelector('#gap-dialog[open]');
  await p.click('#gap-dialog [data-v="draw"]');
  await p.waitForSelector('#tab-font.active');
  assert.equal((await p.locator('#cur-char').textContent()).trim(), 'k');
  return p;
});

await check('Emojis und unsichtbare Zeichen fallen mit Hinweis weg, Akzente kommen aus eigenen Zeichen', async () => {
  const p = await open();
  await text(p, 'Café 😀 na\u00efv\u200b m\u00b2');
  assert.match(await p.locator('#missing').textContent(), /Emojis kann ich nicht von Hand schreiben/);
  assert.match(await p.locator('#missing').textContent(), /1 unsichtbares Zeichen/);
  assert.equal(await p.locator('#missing .chip').count(), 0);
  const f = await save(p, () => p.click('#export-pdf'));
  assert.ok(f.bytes.length > 1000);
  return p;
});

await check('Ohne Striche: deutsche Meldung statt leerer Datei', async () => {
  const p = await open();
  let downloads = 0;
  p.on('download', () => downloads++);
  for (const [value, msg] of [['', /Gib zuerst einen Text ein/], ['漢字', /kennt die App nicht/], [' \n\u00a0\u200b\n ', /Gib zuerst einen Text ein/], ['😀🎉', /nur Emojis/], ['漢字', /kennt die App nicht/]]) {
    await text(p, value);
    await p.click('#export-pdf');
    await p.waitForFunction((re) => new RegExp(re).test(document.getElementById('toast').textContent), msg.source);
  }
  const q = await open({ font: { version: 1, glyphs: {} } });
  await q.click('.tabs [data-tab="write"]');
  await q.click('#export-png');
  await q.waitForFunction(() => /deine Buchstaben an/.test(document.getElementById('toast').textContent));
  await q.context().close();
  await p.waitForTimeout(1600); // Zack sieht nach, was fehlt: Unbekanntes (漢字) kann man nicht zeichnen, dazu sagt er nichts
  assert.equal(downloads, 0);
  assert.equal(await card(p).count(), 0);
  return p;
});

await check('Teilen abgebrochen: keine Erfolgsmeldung, „Nochmal“ und „Herunterladen“; danach eine Karte mit Rückfrage', async () => {
  const p = await open({ phone: true, share: 'abort' });
  await text(p, 'Hallo Welt');
  let exported = 0;
  await p.exposeFunction('__exported', () => exported++);
  await p.evaluate(() => document.addEventListener('handschrift:exported', () => window.__exported()));
  await p.click('#export-gn');
  await card(p).waitFor();
  assert.equal(await card(p).locator('h3').textContent(), 'Noch nicht gesichert.');
  assert.equal(exported, 0, 'abgebrochen zählt nicht');
  await p.evaluate(() => (window.__shareMode = 'ok'));
  await card(p).getByText('Nochmal', { exact: true }).click();
  await p.waitForFunction(() => /ist fertig/.test(document.querySelector('.fb-card h3')?.textContent));
  assert.equal(exported, 1);
  assert.equal(await card(p).count(), 1, 'nur eine Karte');
  assert.equal(await p.locator('#toast.show').count(), 0, 'keine zweite Meldung daneben');
  await card(p).locator('[data-r="gut"]').click();
  assert.equal(await card(p).locator('[data-invite]').count(), 1);
  // zweiter Export: einmal der Tipp für den Home-Bildschirm
  await p.click('.fb-x');
  await p.click('#export-pdf');
  await p.waitForSelector('.fb-card [data-ok]');
  await p.click('.fb-x');
  await p.click('#export-pdf');
  await card(p).waitFor();
  assert.equal(await p.locator('.fb-card [data-ok]').count(), 0, 'nur einmal');
  return p;
});

await check('Am Rechner wird geladen, nicht geteilt', async () => {
  const p = await open({ share: 'ok' });
  await text(p, 'Hallo');
  const f = await save(p, () => p.click('#export-pdf'));
  assert.match(f.name, /\.pdf$/);
  assert.deepEqual(await p.evaluate(() => window.__shares), []);
  return p;
});

await check('Handy: Export immer über dem Menü, Einstellungen eingeklappt, Zack nie vor der Bedienung', async () => {
  const p = await open({ phone: true });
  await text(p, 'Heute war ein schöner Tag. '.repeat(60));
  const at = () => p.evaluate(() => {
    const r = document.getElementById('export-gn').getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { hit: document.elementFromPoint(x, y)?.closest('button')?.id, bottom: r.bottom, nav: document.querySelector('.tabs').getBoundingClientRect().top };
  });
  for (const y of [0, 400, 1200]) {
    await p.evaluate((v) => scrollTo(0, v), y);
    await p.waitForTimeout(700);
    const r = await at();
    assert.equal(r.hit, 'export-gn');
    assert.ok(r.bottom <= r.nav);
    const cover = () => p.evaluate(() => {
      const z = document.querySelector('#zack');
      if (!z || z.classList.contains('zc-away') || !z.getClientRects().length) return '';
      const boxes = ['.zc-btn', '.zc-bubble'].map((q) => z.querySelector(q).getBoundingClientRect()).filter((a) => a.width);
      return [...document.querySelectorAll('main button, main textarea, main input, .tabs button')].filter((b) => {
        const s = b.getBoundingClientRect();
        return s.width && getComputedStyle(b).visibility === 'visible' && boxes.some((a) => Math.min(a.right, s.right) - Math.max(a.left, s.left) > 22 && Math.min(a.bottom, s.bottom) - Math.max(a.top, s.top) > 22);
      }).map((b) => b.id || b.textContent).join();
    });
    // Nach dem Scrollen weicht Zack nach gut einer halben Sekunde aus (auf langsamen Rechnern später) und bleibt dann frei stehen
    for (const end = Date.now() + 4000; (await cover()) && Date.now() < end; ) await p.waitForTimeout(100);
    for (let i = 0; i < 4; i++) {
      const covers = await cover();
      assert.equal(covers, '', `Zack steht vor: ${covers}`);
      await p.waitForTimeout(150);
    }
  }
  assert.equal(await p.locator('#set-paper').isVisible(), false);
  await p.locator('#tab-write .set-toggle').click();
  assert.equal(await p.locator('#set-paper').isVisible(), true);
  assert.equal(await p.locator('#tab-write .set-toggle').getAttribute('aria-expanded'), 'true');
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, 'nichts ragt rechts heraus');
  return p;
});

await check('Viele Seiten: gezeichnet sind nur die in der Nähe, die Datei hat alle', async () => {
  const p = await open();
  await text(p, 'Heute war ein schöner Tag und wir waren draußen. '.repeat(500));
  await p.waitForTimeout(600);
  const pages = await p.locator('#pages canvas').count();
  assert.ok(pages > 8, `${pages} Seiten`);
  const drawn = () => p.evaluate(() => [...document.querySelectorAll('#pages canvas')].map((c, i) => (c.width > 1 ? i : -1)).filter((i) => i >= 0));
  assert.ok((await drawn()).length <= 5, `gezeichnet: ${await drawn()}`);
  await p.locator('#pages canvas').last().scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  assert.ok((await drawn()).includes(pages - 1));
  assert.match(await p.locator('#pages canvas').first().getAttribute('aria-label'), /^Seite 1 von \d+: Heute war/);
  const f = await save(p, () => p.click('#export-pdf'));
  assert.equal((f.bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, pages);
  return p;
});

await check('An Freunde schicken: Link mit Text, Hinweis, Grenze mit Meldung', async () => {
  const p = await open();
  await text(p, 'Treffen um 5?');
  await p.click('#tab-write [data-share-text]');
  const url = await p.locator('#share-dialog [data-url]').inputValue();
  assert.match(url, /#text=Treffen%20um%205%3F&form=text$/);
  assert.match(await p.locator('#share-dialog').textContent(), /Jeder, der den Link hat, kann ihn lesen/);
  await p.click('#share-dialog [data-close]');
  await text(p, 'a '.repeat(2000));
  await p.click('#tab-write [data-share-text]');
  assert.match(await toastText(p), /zu lang für einen Link/);
  assert.equal(await p.locator('#share-dialog').count(), 0);
  return p;
});

const TEST = 'DasitmenHdchrf';
const PREFS = { 'handschrift.malen': '{"fields":"row","auto":false}' };
await check('Nach dem Schnelltest: „Ersten Text schreiben“ zeigt einen Text ohne fehlende Zeichen', async () => {
  const p = await open({ font: only(TEST.slice(0, -1)), stored: PREFS });
  await p.click('.tabs [data-tab="font"]');
  assert.equal((await p.locator('#cur-char').textContent()).trim(), 'f');
  await drawCell(p);
  await p.waitForSelector('#test-dialog[open]');
  await p.click('#test-dialog .btn.primary');
  await p.waitForTimeout(500);
  assert.equal(await p.inputValue('#text'), 'Das ist meine Handschrift');
  assert.equal(await p.locator('#missing').isVisible(), false);
  return p;
});
await check('Schrift fertig: Dialog nach dem letzten Zeichen, nur einmal, eigener Text bleibt', async () => {
  const p = await open({ font: without('~'), stored: { ...PREFS, 'handschrift.text': 'Mein eigener Text' } });
  await p.click('.tabs [data-tab="font"]');
  await drawCell(p);
  await p.locator('dialog.szene[data-szene="allezeichen"] [data-wahl="ansehen"]').click(); // erst feiert Zack (js/pro-anlaesse.js)
  await p.waitForSelector('#test-dialog[open]');
  assert.equal(await p.locator('#test-dialog h2').textContent(), 'Deine Schrift ist fertig!');
  await p.click('#test-dialog [data-text]');
  assert.equal(await p.inputValue('#text'), 'Mein eigener Text');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'text');
  // letztes Zeichen löschen und neu zeichnen: kein zweiter Dialog
  await p.click('.tabs [data-tab="font"]');
  await p.click('[data-char="~"]');
  for (let i = 0; i < 3; i++) await p.locator('.variant-del').first().click();
  await drawCell(p);
  await p.waitForTimeout(900);
  assert.equal(await p.locator('#test-dialog, dialog.szene').count(), 0);
  return p;
});
await check('Alle Kleinbuchstaben: kleinere Fassung', async () => {
  const p = await open({ font: only(`${TEST}abcdefghijklmnoprstuvwxyz`), stored: PREFS });
  await p.click('.tabs [data-tab="font"]');
  assert.equal((await p.locator('#cur-char').textContent()).trim(), 'q');
  await drawCell(p);
  await p.waitForSelector('#test-dialog[open]');
  assert.equal(await p.locator('#test-dialog h2').textContent(), 'Alle Kleinbuchstaben sind da');
  await p.click('#test-dialog [data-more]');
  return p;
});

await check('Farbmenü mit der Tastatur: Fokus hinein, Escape zurück, Tab am Ende zurück', async () => {
  const p = await open();
  await p.focus('#theme-btn');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => !!document.activeElement.closest('#theme-panel')), true);
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'theme-btn');
  await p.keyboard.press('Enter');
  await p.locator('#theme-panel button').first().focus();
  await p.keyboard.press('Shift+Tab');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'theme-btn');
  assert.equal(await p.locator('#theme-panel').isVisible(), false);
  return p;
});

await check('Arbeitsblatt: kaputte Datei lässt kein „wird gelesen“ stehen, das zuletzt gewählte Blatt gewinnt', async () => {
  const p = await open();
  await text(p, 'Blatt eins');
  const one = await save(p, () => p.click('#export-pdf'));
  await text(p, 'Heute war ein schöner Tag und wir waren draußen. '.repeat(60));
  const two = await save(p, () => p.click('#export-pdf'));
  await p.click('.fb-x');
  await p.click('.tabs [data-tab="worksheet"]');
  const before = await p.locator('#ws-info').textContent();
  await p.setInputFiles('#ws-file', { name: 'kaputt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('kein pdf') });
  await p.waitForFunction(() => document.querySelector('#toast.show'));
  assert.equal(await p.locator('#ws-info').textContent(), before);
  // zwei Blätter kurz hintereinander: das zweite zählt
  await p.setInputFiles('#ws-file', { name: 'zwei.pdf', mimeType: 'application/pdf', buffer: two.bytes });
  await p.setInputFiles('#ws-file', { name: 'eins.pdf', mimeType: 'application/pdf', buffer: one.bytes });
  await p.waitForFunction(() => document.querySelectorAll('#ws-pages canvas').length > 0, null, { timeout: 20000 });
  await p.waitForTimeout(2500);
  assert.equal(await p.locator('#ws-pages canvas').count(), 1);
  assert.match(await p.locator('#ws-info').textContent(), /eins/);
  return p;
});

await browser.close();
srv.kill();
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : 'Alles ok');
process.exit(failed ? 1 : 0);
