// Browser-Test für Zack: node tests/zack.spec.mjs  (startet den Dev-Server selbst auf Port 4298, braucht Playwright, kein echtes Konto)
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { T, tipText } from '../js/zack-texts.js';
import { makeFont } from './fixtures.mjs';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4298), URL = `http://localhost:${PORT}/`;
const srv = await startServer(PORT);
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
  // Zack läuft beim Start noch kurz an seinen Platz: erst warten, bis er steht (sonst trifft ein Klick ins Leere)
  await p.waitForFunction(() => window.handschriftZack && !window.handschriftZack.moving, null, { timeout: 5000 });
  await p.waitForTimeout(450);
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
  assert(Object.values(T.tips).flat().map(tipText).includes(first), 'Tipp stammt aus zack-texts.js: ' + first);
  assert.equal((await look(p)).pose, 'zeigen');
  await clickZack(p);
  await p.waitForFunction((f) => { const b = document.querySelector('#zack .zc-bubble'); return b && !b.hidden && b.querySelector('.zc-text').textContent !== f; }, first, { timeout: 5000 });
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
  assert.equal((await look(p)).pose, 'zeigen', 'er zeigt hoch auf den Reiter „Meine Schrift“');
  assert((await p.locator('.zd g').count()) > 0, 'und kringelt ihn ein');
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

// 4b) Echter Export: PDF-Knopf → Download → Zack freut sich auf der Ergebniskarte (statt daneben noch eine Sprechblase zu zeigen)
{
  const [ctx, p] = await open();
  await p.click('[data-tab="write"]');
  await p.fill('#text', 'Hallo Welt');
  await p.waitForTimeout(400);
  await hide(p);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('#export-pdf')]);
  assert.match(dl.suggestedFilename(), /\.pdf$/);
  await p.waitForSelector('#fb-card .fb-zack');
  assert.equal(await p.locator('#fb-card h3').textContent(), 'Dein PDF ist fertig.');
  await p.waitForTimeout(800);
  assert.equal(await bubble(p), null, 'eine Karte reicht');
  await ctx.close();
}

// 5) Bereichswechsel: erster Besuch eines Bereichs zeigt einen Tipp, der zweite nicht
{
  const [ctx, p] = await open();
  await p.waitForTimeout(2700); // Ruhezeit nach dem Start
  await p.click('[data-tab="mindmap"]');
  await waitBubble(p);
  assert(T.tips.mindmap.map(tipText).includes((await bubble(p)).text), 'Mindmap-Tipp');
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
  await p.waitForSelector('.tour-fig .zk', { state: 'visible' }); // breiter Bildschirm: Zack steht ganz neben der Karte (schmal: Kopf in der Karte)
  assert.equal(await p.locator('#zack.zc-away').count(), 1, 'Begleiter weg während des Rundgangs');
  assert((await p.locator('.tour-quip').textContent()).length > 3, 'Spruch in der Karte');
  const f1 = (await p.locator('.tour-fig .zk').getAttribute('data-face'));
  await p.click('.tour-next'); await p.waitForTimeout(900);
  const f2 = (await p.locator('.tour-fig .zk').getAttribute('data-face'));
  assert.notEqual(f1, f2, 'Gesicht wechselt mit dem Schritt');
  assert.equal(await p.locator('.tour-fig .zk').getAttribute('data-pose'), 'zeigen', 'er zeigt auf das Ziel des Schritts');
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
  await ctx.route(/\/js\/vendor\/supabase\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fake }));
  const p = await ctx.newPage();
  watch(p);
  await p.goto(URL);
  await p.waitForSelector('[data-zack-gate] .zk');
  await p.click('[data-act="lp-login"]');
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

// 10) Jeder Bereich hat seinen Platz: Zack ist nicht immer am selben Fleck (Schreiben unten rechts, Mindmap späht über die Kante)
{
  const [ctx, p] = await open();
  const place = (q) => q.evaluate(() => document.querySelector('#zack').dataset.place);
  const settle = (q) => q.waitForFunction(() => !window.handschriftZack.moving, null, { timeout: 6000 }).then(() => q.waitForTimeout(300));
  assert.equal(await place(p), 'br', 'Schreiben: unten rechts');
  await p.waitForTimeout(2700);
  await p.click('[data-tab="mindmap"]');
  await p.waitForFunction(() => document.querySelector('#zack').dataset.place !== 'br', null, { timeout: 6000 });
  await settle(p);
  await hide(p); // der Erstbesuch-Tipp zeigt auf das Textfeld; danach geht Zack zu seinem Platz
  await p.waitForFunction(() => document.querySelector('#zack').dataset.place.startsWith('peek'), null, { timeout: 8000 });
  await p.click('[data-tab="write"]');
  await p.waitForFunction(() => document.querySelector('#zack').dataset.place === 'br', null, { timeout: 6000 });
  await ctx.close();
}

// 11) Versteckt: Zack späht über die Kante, wer ihn antippt, hat ihn „erwischt“
{
  const [ctx, p] = await open();
  await p.evaluate(() => window.handschriftZack.go('peek-b2'));
  await p.waitForFunction(() => !window.handschriftZack.moving && document.querySelector('#zack').dataset.place === 'peek-b2', null, { timeout: 6000 });
  await p.waitForTimeout(400);
  assert.equal((await look(p)).pose, 'spaehen');
  const b = await p.locator('#zack .zk-scale').boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.3);
  await waitBubble(p);
  assert(T.found.includes((await bubble(p)).text), 'Erwischt: ' + JSON.stringify(await bubble(p)));
  await ctx.close();
}

// 12) Müde: ohne gezeichnete Zeichen schläft Zack in „Meine Schrift“ und wacht erst beim ersten Strich auf
{
  const [ctx, p] = await open({ font: false });
  await p.click('[data-tab="font"]');
  await p.waitForFunction(() => window.handschriftZack.state.asleep, null, { timeout: 9000 });
  assert.equal((await look(p)).pose, 'schlafen');
  await p.mouse.move(300, 300); // Mausbewegen weckt ihn hier nicht
  await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => window.handschriftZack.state.asleep), true, 'schläft weiter');
  const pad = await p.locator('#pad').boundingBox();
  await p.mouse.move(pad.x + 120, pad.y + 120);
  await p.mouse.down();
  await p.mouse.move(pad.x + 160, pad.y + 170, { steps: 6 });
  await p.mouse.up();
  await p.waitForFunction(() => !window.handschriftZack.state.asleep, null, { timeout: 3000 });
  await waitBubble(p, 4000);
  assert(T.wakeDraw.includes((await bubble(p)).text), 'weckt mit Spruch: ' + JSON.stringify(await bubble(p)));
  await ctx.close();
}

// 13) Zack schreibt den Text: eingefügter Text entsteht Strich für Strich, das Ergebnis ist exakt die normale Seite
{
  const ink = (q) => q.evaluate(() => { const c = document.querySelector('#preview canvas, canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 120 && d[i + 2] < 200) n++; return n; });
  const png = (q) => q.evaluate(() => document.querySelector('#preview canvas, canvas').toDataURL());
  const text = 'Liebe Oma, ich hoffe, es geht dir gut. Heute war ich im Park und habe ein Eichhörnchen gesehen. Es war ganz flink und hat eine Nuss vergraben. Bis bald, deine Zack.';
  const paste = (q) => q.evaluate((t) => { const el = document.getElementById('text'); el.focus(); el.value = t; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: t })); }, text);
  const [ctx, p] = await open();
  await p.waitForTimeout(1500);
  await paste(p);
  await p.waitForFunction(() => window.handschriftZack.moving, null, { timeout: 4000 }); // Zack läuft zur ersten Zeile
  const early = await ink(p);
  await p.waitForFunction(() => { const z = window.handschriftZack; return !z.moving && document.querySelector('#zack').dataset.place === 'br'; }, null, { timeout: 12000 });
  const done = await ink(p);
  assert(done > 200, 'Seite ist fertig geschrieben: ' + done);
  assert(early < done * 0.6, `beim Loslaufen steht noch (fast) nichts auf dem Blatt: ${early} von ${done}`);
  await waitBubble(p, 5000);
  assert(T.wrote.includes((await bubble(p)).text), 'Zack kommentiert: ' + JSON.stringify(await bubble(p)));
  const written = await png(p);
  await p.evaluate(() => { const el = document.getElementById('text'); el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' })); }); // normal neu zeichnen
  await p.waitForTimeout(1500);
  assert.equal(await png(p), written, 'Ergebnis ist Pixel für Pixel die normale Seite');
  await ctx.close();

  // Klick mittendrin: sofort fertig, Zack geht zurück
  const [ctx2, p2] = await open();
  await p2.waitForTimeout(1500);
  await paste(p2);
  await p2.waitForFunction(() => window.handschriftZack.moving, null, { timeout: 4000 });
  await p2.waitForTimeout(900);
  await p2.mouse.click(700, 500);
  await p2.waitForTimeout(150);
  const afterClick = await ink(p2);
  assert(afterClick >= done * 0.9, `Klick schließt das Schreiben ab: ${afterClick} von ${done}`);
  await p2.waitForFunction(() => !window.handschriftZack.moving, null, { timeout: 8000 });
  await ctx2.close();

  // „Bewegung reduzieren“: gleich fertig, Zack bleibt an seinem Platz
  const [ctx3, p3] = await open({ reducedMotion: 'reduce' });
  await p3.waitForTimeout(1500);
  await paste(p3);
  await p3.waitForTimeout(900);
  assert((await ink(p3)) >= done * 0.9, 'ohne Animation sofort fertig');
  assert.equal(await p3.evaluate(() => document.querySelector('#zack').dataset.place), 'br');
  await ctx3.close();
}

// 14) Rundgang auf schmalem Bildschirm: Zack bleibt als Kopf in der Karte
{
  const [ctx, p] = await open({ tour: true, viewport: { width: 390, height: 780 } });
  await p.waitForSelector('.tour-card');
  await p.waitForSelector('.tour-zack .zk', { state: 'visible' });
  assert.equal(await p.locator('.tour-fig .zk').isVisible().catch(() => false), false);
  await ctx.close();
}

// 15) Karo und Gummi: feste Plätze (Startseite, Arbeitsblatt, GoodNotes), Spruch beim Antippen, Kurzauftritt, weg mit „Zack ausblenden“
{
  // Startseite (nur breit): zwei Figuren, Antippen zeigt einen Spruch
  const ctxL = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pl = await ctxL.newPage();
  watch(pl);
  await pl.goto(URL);
  await pl.waitForSelector('.lp-friend-row .fr-btn');
  assert.equal(await pl.locator('.lp-friend-row .fr-btn').count(), 2, 'Karo und Gummi auf der Startseite');
  await pl.locator('.lp-friend-row [data-friend="karo"] .fr-btn').scrollIntoViewIfNeeded();
  await pl.locator('.lp-friend-row [data-friend="karo"] .fr-btn').click();
  const kb = pl.locator('.lp-friend-row [data-friend="karo"] .fr-bubble');
  await kb.waitFor({ state: 'visible' });
  assert(T.friends.karo.landing.includes(await kb.textContent()), 'Karo sagt einen Spruch der Startseite');
  await pl.keyboard.press('Escape');
  assert.equal(await kb.isHidden(), true, 'Escape schließt die Blase');
  await ctxL.close();
  const ctxS = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const ps = await ctxS.newPage();
  watch(ps);
  await ps.goto(URL);
  await ps.waitForSelector('.lp-friend-row', { state: 'attached' });
  for (const row of await ps.locator('.lp-friend-row').all()) assert.equal(await row.isVisible(), false, 'auf dem Handy keine Nebenfiguren auf der Startseite');
  await ctxS.close();

  // App: Karo nur, solange kein Arbeitsblatt geladen ist; Gummi in GoodNotes
  const [ctx, p] = await open();
  await p.click('[data-tab="worksheet"]');
  await p.locator('.fr-ws .fr-btn').waitFor({ state: 'visible' });
  await p.locator('.fr-ws .fr-btn').click();
  await p.locator('.fr-ws .fr-bubble').waitFor({ state: 'visible' });
  assert(T.friends.karo.ws.includes(await p.locator('.fr-ws .fr-bubble').textContent()), 'Karo sagt einen Arbeitsblatt-Spruch');
  await p.click('[data-tab="gn"]');
  await p.locator('.fr-gn .fr-btn').waitFor({ state: 'visible' });
  await p.locator('.fr-gn .fr-btn').click();
  assert(T.friends.gummi.gn.includes(await p.locator('.fr-gn .fr-bubble').textContent()), 'Gummi sagt einen GoodNotes-Spruch');
  assert.equal(await p.locator('.fr-ws .fr-btn').isVisible(), false, 'Karo gehört nur zum Arbeitsblatt');

  // Steht Gummi sichtbar da, spricht er dort, statt als Gast ein zweites Mal aufzutauchen
  await p.waitForTimeout(5200);
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('handschrift:exported', { detail: { kind: 'goodnotes' } })));
  await p.waitForFunction((lines) => [...document.querySelectorAll('.fr-gn .fr-bubble')].some((b) => !b.hidden && lines.includes(b.textContent)), T.friends.gummi.exported, { timeout: 15000 });
  assert.equal(await p.locator('.fr-cameo').count(), 0, 'kein zweiter Gummi');

  // Kurzauftritt neben Zack: Karo beim Wechsel auf kariertes Papier, kleiner als Zack, geht von selbst wieder
  await p.click('[data-tab="write"]');
  // Mindestpause zwischen zwei Kurzauftritten (60 s) überspringen, statt sie abzuwarten: Wer so lange nichts tut,
  // bei dem schläft Zack ein, und dann kommt zu Recht kein Gast (das war der wackelnde Fehler).
  await p.evaluate(() => { const now = Date.now.bind(Date); Date.now = () => now() + 61000; });
  // Der Gast kommt nur, wenn Zack wach ist und steht. Läuft er gerade los, war es ein vergeblicher Versuch: neu wählen.
  for (let versuch = 1; ; versuch++) {
    await p.evaluate(() => { const z = window.handschriftZack; z.hide(); z.state.last = Date.now(); });
    await p.waitForFunction(() => { const z = window.handschriftZack; return !z.moving && !z.visit && !z.state.asleep && z.box.clip <= 0 && z.box.S >= 100; }, null, { timeout: 15000 });
    await p.selectOption('#set-paper', 'liniert');
    await p.selectOption('#set-paper', 'kariert');
    if (await p.waitForSelector('.fr-cameo.fr-in', { timeout: 8000 }).catch(() => null)) break;
    assert(versuch < 3, 'Karo kommt beim Wechsel auf kariertes Papier vorbei');
  }
  const sizes = await p.evaluate(() => ({ cameo: document.querySelector('.fr-cameo').getBoundingClientRect().width, zack: window.handschriftZack.box.S }));
  assert(sizes.cameo < sizes.zack, `Zack bleibt die größte Figur: ${sizes.cameo} < ${sizes.zack}`);
  assert(T.friends.karo.paper.includes(await p.locator('.fr-cameo .fr-bubble').textContent()), 'Karo-Spruch zum Papier');
  await p.waitForSelector('.fr-cameo', { state: 'detached', timeout: 9000 });
  await ctx.close();

  // „Zack ausblenden“ nimmt auch Karo und Gummi mit
  const [ctx2, p2] = await open();
  await p2.click('[data-tab="gn"]');
  await p2.locator('.fr-gn').waitFor({ state: 'visible' });
  await p2.evaluate(() => window.handschriftZack.setOff(true));
  await p2.waitForTimeout(300);
  assert.equal(await p2.locator('.fr-gn').isVisible(), false, 'Gummi weg, wenn Zack aus ist');
  await p2.evaluate(() => window.handschriftZack.setOff(false));
  await p2.locator('.fr-gn').waitFor({ state: 'visible' });
  await ctx2.close();
}

await browser.close();
srv.kill();
assert.deepEqual(errors, [], 'Konsolenfehler: ' + errors.join(' | '));
console.log('OK – Zack-Tests bestanden');
