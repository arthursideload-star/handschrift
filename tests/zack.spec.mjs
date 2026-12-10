// Browser-Test für Zack: node tests/zack.spec.mjs  (startet den Dev-Server selbst auf Port 4298, braucht Playwright, kein echtes Konto)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { T } from '../js/zack-texts.js';
import { makeFont } from './fixtures.mjs';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 4298, URL = `http://localhost:${PORT}/`;
const srv = spawn('node', ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const errors = [];

const watch = (p) => {
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/supabase|jsdelivr|net::ERR|Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
};
/** Angemeldete App; introSeen: Begrüßung schon gesehen (sonst stört sie die anderen Prüfungen). */
async function open({ viewport = { width: 1100, height: 760 }, reducedMotion = 'no-preference', introSeen = true, off = false, tour = false, font = true } = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion, hasTouch: viewport.width < 800, acceptDownloads: true });
  await ctx.addInitScript(() => { // keine Teilen-Seite, nur normale Downloads
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  await signedIn(ctx, 'test@example.com', { tour });
  await ctx.addInitScript(([seen, offFlag]) => {
    if (seen) localStorage.setItem('handschrift.zackIntro', '1');
    if (offFlag) localStorage.setItem('handschrift.zack', 'off');
  }, [introSeen, off]);
  const p = await ctx.newPage();
  watch(p);
  await p.goto(URL);
  if (font) { // Testschrift in die lokale Datenbank, dann neu laden
    await p.evaluate(([f]) => new Promise((res, rej) => {
      const r = indexedDB.open('handschrift', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(f, 'font'); tx.objectStore('kv').put({ paper: 'liniert' }, 'settings'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); };
    }), [makeFont()]);
    await p.reload();
  }
  await p.waitForSelector('#app-version');
  await p.waitForSelector('#zack');
  return [ctx, p];
}
const bubble = (p) => p.evaluate(() => {
  const b = document.querySelector('#zack .zc-bubble');
  return b && !b.hidden ? { title: b.querySelector('.zc-title').textContent, text: b.querySelector('.zc-text').textContent, actions: [...b.querySelectorAll('.zc-actions button')].map((x) => x.textContent) } : null;
});
const waitBubble = (p, timeout = 4000) => p.waitForFunction(() => { const b = document.querySelector('#zack .zc-bubble'); return b && !b.hidden; }, null, { timeout });
const look = (p) => p.evaluate(() => { const z = document.querySelector('#zack .zk'); return { pose: z.dataset.pose, face: z.dataset.face }; });
const hide = (p) => p.evaluate(() => window.handschriftZack.hide());
async function clickZack(p) {
  const b = await p.locator('#zack .zk-scale').boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.45);
}

// 1) Begrüßung: einmal pro Gerät, schließbar; Zack unten rechts und spiegelt in den Bildschirm
{
  const [ctx, p] = await open({ introSeen: false });
  await waitBubble(p, 5000);
  assert.equal((await bubble(p)).text, T.intro);
  const box = await p.locator('#zack').boundingBox();
  const v = p.viewportSize();
  assert(box.x + box.width > v.width - 40 && box.y + box.height > v.height - 40, 'Zack sitzt unten rechts ' + JSON.stringify(box));
  await p.click('#zack .zc-x');
  assert.equal(await bubble(p), null, '× schließt die Blase');
  await p.reload(); await p.waitForSelector('#zack'); await p.waitForTimeout(2600);
  assert.equal(await bubble(p), null, 'Begrüßung kommt nur einmal');
  await ctx.close();
}

// 2) Antippen: Tipp zum Bereich, Pose wechselt, der nächste Tipp ist ein anderer; Esc schließt
{
  const [ctx, p] = await open();
  await clickZack(p);
  await waitBubble(p);
  const first = (await bubble(p)).text;
  assert(Object.values(T.tips).flat().includes(first), 'Tipp stammt aus zack-texts.js: ' + first);
  assert.equal((await look(p)).pose, 'zeigen');
  await clickZack(p);
  assert.notEqual((await bubble(p)).text, first, 'nächster Tipp ist ein anderer');
  await p.keyboard.press('Escape');
  assert.equal(await bubble(p), null);
  // fünfmal schnell: kitzelt (die Klicks von oben zählen nur 2,5 Sekunden mit)
  await p.waitForTimeout(2700);
  for (let i = 0; i < 5; i++) { await clickZack(p); await p.waitForTimeout(80); }
  assert(T.tickle.includes((await bubble(p)).text), 'kitzelt');
  await ctx.close();
}

// 2b) Schlafen: nach einer Minute ohne Eingabe; Mausbewegung auf ihm weckt nicht, Antippen weckt mit Spruch
{
  const [ctx, p] = await open();
  await p.evaluate(() => { window.handschriftZack.hide(); window.handschriftZack.state.last = Date.now() - 61000; });
  await p.waitForFunction(() => window.handschriftZack.state.asleep, null, { timeout: 7000 });
  assert.equal((await look(p)).pose, 'schlafen');
  const b = await p.locator('#zack .zk-scale').boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.45);
  await p.waitForTimeout(300);
  assert.equal((await look(p)).pose, 'schlafen', 'Hover weckt nicht');
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.45);
  await waitBubble(p);
  assert(T.wake.includes((await bubble(p)).text), 'Weck-Spruch');
  assert.equal(await p.evaluate(() => window.handschriftZack.state.asleep), false);
  await ctx.close();
}

// 3) Tippen: konzentriert, danach wieder entspannt; großer Einfüge-Text und ChatGPT-Sternchen
{
  const [ctx, p] = await open();
  await p.click('[data-tab="write"]');
  await p.locator('#text').pressSequentially('Hallo', { delay: 30 });
  assert.equal((await look(p)).face, 'konzentriert');
  await p.waitForFunction(() => document.querySelector('#zack .zk').dataset.face === 'smirk', null, { timeout: 4000 });

  // Einfügen mit Sternchen: Hinweis hängt davon ab, ob „Formatierung entfernen“ an ist
  const strip = await p.evaluate(() => document.getElementById('set-strip')?.checked);
  await p.evaluate(() => {
    const t = document.getElementById('text');
    t.value = '## Titel\n**fett** und normal\n- Punkt';
    t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await waitBubble(p);
  assert.equal((await bubble(p)).text, strip ? T.markdownOn : T.markdownOff);
  assert.equal((await look(p)).pose, 'staunen');

  await hide(p);
  await p.evaluate(() => {
    const t = document.getElementById('text');
    t.value = 'Wort '.repeat(160);
    t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await waitBubble(p);
  assert(T.bigPaste.includes((await bubble(p)).text), 'großer Text: ' + JSON.stringify(await bubble(p)));

  // Name genannt: Zack freut sich (einmal)
  await hide(p);
  await p.evaluate(() => {
    const t = document.getElementById('text');
    t.value = 'Hallo zack';
    t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  });
  await waitBubble(p);
  const b = await bubble(p);
  assert.equal(b.title, 'ZACK!');
  assert.equal(b.text, T.name);
  await ctx.close();
}

// 3b) Fehlende Buchstaben: Zack nennt sie und führt zur Schrift
{
  const [ctx, p] = await open();
  await p.click('[data-tab="write"]');
  await p.fill('#text', 'Das kostet 5 € und 7 %');
  await p.waitForFunction(() => { const b = document.querySelector('#zack .zc-bubble'); return b && !b.hidden; }, null, { timeout: 6000 });
  const b = await bubble(p);
  assert.match(b.text, /^Mir fehlen noch: /);
  assert(b.text.includes('€') && b.text.includes('%'), b.text);
  assert.deepEqual(b.actions, [T.goFont]);
  assert.deepEqual(await look(p), { pose: 'denken', face: 'oops' });
  await p.click('#zack .zc-actions button');
  await p.waitForFunction(() => document.querySelector('#tab-font.active'));
  await ctx.close();
}

// 3c) Noch keine Schrift: Zack schickt zu „Meine Schrift“
{
  const [ctx, p] = await open({ font: false });
  await p.click('[data-tab="write"]');
  await p.fill('#text', 'Hallo Welt');
  await p.waitForFunction(() => { const b = document.querySelector('#zack .zc-bubble'); return b && !b.hidden; }, null, { timeout: 6000 });
  const b = await bubble(p);
  assert.equal(b.text, T.noFont);
  assert.equal((await look(p)).pose, 'zeigen');
  await ctx.close();
}

// 4) Export fertig: Konfetti und „ZACK!“; GoodNotes → cool; Fehler-Toast → oops
{
  const [ctx, p] = await open();
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'pdf' } })));
  await waitBubble(p);
  const b = await bubble(p);
  assert.equal(b.title, 'ZACK!');
  assert.equal(b.text, T.exported.pdf);
  assert((await p.locator('#zack .zc-confetti i').count()) > 5, 'Konfetti');
  assert.equal((await look(p)).pose, 'jubeln');
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'goodnotes' } })));
  assert.equal((await bubble(p)).text, T.exported.goodnotes);
  assert.equal((await look(p)).pose, 'cool');
  await hide(p);
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:toast', { detail: { msg: 'x', kind: 'error' } })));
  assert.deepEqual(await look(p), { pose: 'denken', face: 'oops' });
  await ctx.close();
}

// 4b) Echter Export: PDF-Knopf → Download → Zack freut sich
{
  const [ctx, p] = await open();
  await p.click('[data-tab="write"]');
  await p.fill('#text', 'Hallo Welt');
  await p.waitForTimeout(400);
  await hide(p);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('#export-pdf')]);
  assert.match(dl.suggestedFilename(), /\.pdf$/);
  await waitBubble(p, 5000);
  const b = await bubble(p);
  assert.equal(b.title, 'ZACK!');
  assert.equal(b.text, T.exported.pdf);
  await ctx.close();
}

// 5) Bereichswechsel: erster Besuch eines Bereichs zeigt einen Tipp, der zweite nicht
{
  const [ctx, p] = await open();
  await p.waitForTimeout(2700); // Ruhezeit nach dem Start
  await p.click('[data-tab="mindmap"]');
  await waitBubble(p);
  assert(T.tips.mindmap.includes((await bubble(p)).text), 'Mindmap-Tipp');
  await hide(p);
  await p.click('[data-tab="write"]');
  await p.click('[data-tab="mindmap"]');
  await p.waitForTimeout(500);
  assert.equal(await bubble(p), null, 'zweiter Besuch bleibt still');
  await ctx.close();
}

// 6) Ausblenden: per Blase, bleibt nach Neuladen aus, Fußzeile holt ihn zurück
{
  const [ctx, p] = await open();
  await clickZack(p);
  await waitBubble(p);
  await p.click('#zack .zc-off');
  assert.equal(await p.locator('#zack').isVisible(), false);
  assert.equal(await p.evaluate(() => localStorage.getItem('handschrift.zack')), 'off');
  assert.equal((await p.locator('[data-zack-toggle]').textContent()).trim(), T.footerOn);
  await p.reload(); await p.waitForSelector('#zack', { state: 'attached' }); await p.waitForTimeout(2200);
  assert.equal(await p.locator('#zack').isVisible(), false, 'bleibt aus');
  await p.click('[data-zack-toggle]');
  await p.waitForSelector('#zack', { state: 'visible' });
  assert.equal(await p.evaluate(() => localStorage.getItem('handschrift.zack')), null);
  assert.equal((await bubble(p)).text, T.back);
  await ctx.close();
}

// 7) Rundgang: Zack taucht weg und kommt danach zurück; die Rundgangskarte hat Zacks Kopf mit Spruch
{
  const [ctx, p] = await open({ tour: true });
  await p.waitForSelector('.tour-card');
  await p.waitForSelector('.tour-zack .zk');
  assert.equal(await p.locator('#zack.zc-away').count(), 1, 'Begleiter weg während des Rundgangs');
  assert((await p.locator('.tour-quip').textContent()).length > 3, 'Spruch in der Karte');
  const f1 = (await p.locator('.tour-zack .zk').getAttribute('data-face'));
  await p.click('.tour-next'); await p.waitForTimeout(500);
  const f2 = (await p.locator('.tour-zack .zk').getAttribute('data-face'));
  assert.notEqual(f1, f2, 'Gesicht wechselt mit dem Schritt');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('.tour-card'));
  assert.equal(await p.locator('#zack.zc-away').count(), 0, 'Begleiter wieder da');
  await p.waitForTimeout(1200);
  assert.equal(await bubble(p), null, 'nach dem Rundgang keine zweite Begrüßung (Zack hat sich ja vorgestellt)');
  await ctx.close();
}

// 8) „Bewegung reduzieren“: kein Konfetti, keine Dauer-Animation; schmaler Bildschirm: nur der Kopf
{
  const [ctx, p] = await open({ reducedMotion: 'reduce' });
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'png' } })));
  await waitBubble(p);
  assert.equal(await p.locator('#zack .zc-confetti i').count(), 0, 'kein Konfetti');
  const anim = await p.evaluate(() => getComputedStyle(document.querySelector('#zack .zk-svg')).animationName);
  assert.equal(anim, 'none');
  await ctx.close();
  const [ctx2, p2] = await open({ viewport: { width: 390, height: 780 } });
  assert.equal(await p2.locator('#zack.zc-head').count(), 1, 'Kopf-Modus auf dem Handy');
  const w = (await p2.locator('#zack .zc-btn').boundingBox()).width;
  assert(w <= 90, 'kleiner auf dem Handy: ' + w);
  await ctx2.close();
}

// 9) Vor der Anmeldung: Startseite und Karte, Begleiter bleibt weg, Zack schaut beim Passwort weg
{
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(URL);
  await p.waitForSelector('[data-zack-hero] .zk');
  await p.waitForSelector('[data-zack-gate] .zk');
  assert.equal(await p.locator('#zack').isVisible(), false, 'kein Begleiter hinter der Anmeldung');
  await p.locator('[data-zack-hero] .zk-scale').click({ position: { x: 20, y: 40 }, force: true });
  await p.waitForFunction(() => !document.querySelector('[data-zack-hero] .zc-bubble').hidden);
  await p.locator('#konto').scrollIntoViewIfNeeded();
  await p.click('#gate-pw');
  assert.equal(await p.locator('[data-zack-gate] .zk').getAttribute('data-face'), 'wegschauen');
  await p.click('#gate-email');
  await p.waitForFunction(() => document.querySelector('[data-zack-gate] .zk').dataset.face !== 'wegschauen');
  await p.click('#gate-tab-login');
  await p.click('.gate-submit');
  await p.waitForFunction(() => document.querySelector('[data-zack-gate] .zk').dataset.face === 'oops', null, { timeout: 3000 });
  await ctx.close();
}

// 9b) Anmeldung mit (falschem) Server: Fehler und „Check deine Mails“ bleiben sichtbar, auch nachdem die Sperre endet
{
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const fake = readFileSync(new globalThis.URL('./fake-supabase.js', import.meta.url), 'utf8');
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fake }));
  const p = await ctx.newPage();
  watch(p);
  await p.goto(URL);
  await p.waitForSelector('[data-zack-gate] .zk');
  await p.click('.lp-navlink');
  await p.waitForSelector('#gate-email');
  await p.fill('#gate-email', 'jemand@beispiel.de');
  await p.fill('#gate-pw', 'falsch1234');
  await p.click('.gate-submit');
  await p.waitForFunction(() => document.querySelector('[data-zack-gate] .zk').dataset.face === 'oops', null, { timeout: 5000 });
  assert.equal(await p.locator('[data-zack-gate] .zk').getAttribute('data-pose'), 'denken');
  await p.waitForTimeout(800);
  assert.equal(await p.locator('[data-zack-gate] .zk').getAttribute('data-face'), 'oops', 'bleibt nachdenklich');
  await p.click('#gate-tab-signup');
  await p.fill('#gate-email', 'jemand@beispiel.de');
  await p.fill('#gate-pw', 'geheim1234');
  await p.fill('#gate-pw2', 'geheim1234');
  await p.check('#gate-terms');
  await p.click('.gate-submit');
  await p.waitForSelector('#gate-code');
  await p.waitForTimeout(900);
  assert.equal(await p.locator('[data-zack-gate] .zk').getAttribute('data-pose'), 'zeigen', 'zeigt aufs Postfach');
  assert.equal(await p.locator('[data-zack-gate] .zc-text').textContent(), T.gate.mail);
  await ctx.close();
}

await browser.close();
srv.kill();
assert.deepEqual(errors, [], 'Konsolenfehler: ' + errors.join(' | '));
console.log('OK – Zack-Tests bestanden');
