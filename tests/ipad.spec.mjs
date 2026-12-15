// Browser-Test iPad-Bedienung + Akzente: node tests/ipad.spec.mjs
// Startet den Dev-Server selbst (Port 4297), braucht Playwright, kein echtes Konto.
//
// ACHTUNG, Grenze: Das ist Chromium mit iPad-Fenstergröße, Touch und Stift-Zeiger (CDP) – KEIN echtes iPad-Safari.
// Es prüft die Logik der App (wer zeichnet, wer scrollt, was der Browser sperren darf); wie Safari/iPadOS
// Pencil und Finger genau meldet, lässt sich nur auf einem echten iPad sehen.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { signedIn } from './login-helper.mjs';
import { makeFont } from './fixtures.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const PORT = 4297, URL = `http://localhost:${PORT}/`;
const srv = spawn('node', ['scripts/dev-server.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const errors = [];
let failed = false;
const strip = ({ defaultBrowserType, ...d }) => d; // Playwright-Geräte tragen den Browser mit – hier immer Chromium
const DEVICES = {
  'iPad Pro 11 hoch': strip(devices['iPad Pro 11']),
  'iPad Pro 11 quer': strip(devices['iPad Pro 11 landscape']),
  'iPad mini hoch': strip(devices['iPad Mini']),
  'iPad (7) quer': strip(devices['iPad (gen 7) landscape']),
  'Android-Tablet': { viewport: { width: 800, height: 1280 }, userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/120 Safari/537.36', hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  'Handy': strip(devices['iPhone 14']),
};

async function open(device, { font = false, viewport } = {}) {
  const ctx = await browser.newContext(viewport ? { ...DEVICES[device], viewport } : DEVICES[device]);
  await signedIn(ctx);
  await ctx.addInitScript(() => localStorage.setItem('handschrift.zackIntro', '1'));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/supabase|jsdelivr|net::ERR|Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  await p.goto(URL);
  if (font) {
    await p.evaluate(([f]) => new Promise((res, rej) => {
      const r = indexedDB.open('handschrift', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(f, 'font'); tx.objectStore('kv').put({ paper: 'liniert' }, 'settings'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); };
    }), [makeFont()]);
    await p.reload();
  }
  await p.waitForSelector('#app-version');
  await p.waitForTimeout(500);
  return [ctx, p, await ctx.newCDPSession(p)];
}
const tab = (p, name) => p.evaluate((n) => document.querySelector(`.tabs button[data-tab="${n}"]`).click(), name).then(() => p.waitForTimeout(350));
const padBox = (p) => p.evaluate(() => { const r = document.getElementById('pad').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const scrollY = (p) => p.evaluate(() => Math.round(window.scrollY));
const savedCount = (p, ch) => p.evaluate(async (c) => new Promise((res) => {
  const r = indexedDB.open('handschrift', 1);
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('font'); g.onsuccess = () => res(((g.result && g.result.glyphs && g.result.glyphs[c]) || []).length); g.onerror = () => res(-1); };
  r.onerror = () => res(-1);
}), ch);

// Finger / Stift über CDP (wie das iPad: Finger = Zeiger „touch“, Pencil = Zeiger „pen“)
async function finger(cdp, pts) {
  const [a, ...rest] = pts;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1] }] });
  for (const q of rest) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: q[0], y: q[1] }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function twoFingers(cdp, a, b, steps = 6) {
  const at = (i) => [{ x: a[0] + i * 8, y: a[1] - i * 8 }, { x: b[0] - i * 8, y: b[1] + i * 8 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function pen(cdp, pts) {
  const [a, ...rest] = pts;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a[0], y: a[1], button: 'left', buttons: 1, clickCount: 1, pointerType: 'pen', force: 0.5 });
  for (const q of rest) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: q[0], y: q[1], button: 'left', buttons: 1, pointerType: 'pen', force: 0.5 });
  const l = pts[pts.length - 1];
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: l[0], y: l[1], button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen' });
}
const stroke = (box) => { const cx = box.x + box.w / 2, cy = box.y + box.h * 0.6; return [[cx - 70, cy], [cx - 30, cy - 70], [cx + 30, cy - 70], [cx + 70, cy]]; };

async function check(name, fn) {
  try {
    await fn();
    console.log('✓', name);
  } catch (e) {
    failed = true;
    console.log('✗', name, '\n   ', (e && e.message) || e);
  }
}

// ---------------------------------------------------------------- Zeichenfläche auf dem iPad
await check('Zeichenfläche: Zoom mit zwei Fingern bleibt erlaubt (touch-action pinch-zoom), kein Dauer-Sperren mehr', async () => {
  const [ctx, p] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  assert.match(await p.evaluate(() => getComputedStyle(document.getElementById('pad')).touchAction), /pinch-zoom/);
  await ctx.close();
});

await check('Ohne Stift: ein Finger zeichnet (iPad ohne Pencil, Handy) und die Seite bleibt stehen', async () => {
  const [ctx, p, cdp] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  const b = await padBox(p);
  const y0 = await scrollY(p);
  await finger(cdp, stroke(b));
  await p.waitForTimeout(150);
  assert.equal(await scrollY(p), y0, 'kein Scrollen mitten im Strich');
  await p.click('#pad-save');
  await p.waitForTimeout(300);
  assert.equal(await savedCount(p, 'a'), 1, 'Fingerstrich gespeichert');
  await ctx.close();
});

await check('Stift zeichnet; danach scrollt ein Finger auf der Fläche die Seite (statt ins Leere zu laufen) und zeichnet nicht', async () => {
  const [ctx, p, cdp] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  const b = await padBox(p);
  await pen(cdp, stroke(b));
  await p.waitForTimeout(150);
  await p.click('#pad-save');
  await p.waitForTimeout(300);
  assert.equal(await savedCount(p, 'a'), 1, 'Stiftstrich gespeichert');
  const max = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(max > 400, 'Seite ist länger als der Bildschirm');
  // der Klick auf „Speichern“ kann die Seite scrollen lassen (Playwright holt den Knopf ins Bild): neu messen,
  // sonst liegt der Finger neben der Fläche und scrollt auch im alten Stand
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(150);
  const b2 = await padBox(p);
  const y0 = await scrollY(p);
  const cx = b2.x + b2.w / 2, y = b2.y + 500;
  assert.equal(await p.evaluate(([x, yy]) => document.elementFromPoint(x, yy).id, [cx, y]), 'pad', 'der Finger liegt auf der Zeichenfläche');
  await finger(cdp, [[cx, y], [cx, y - 60], [cx, y - 120], [cx, y - 180], [cx, y - 240], [cx, y - 300]]);
  await p.waitForTimeout(700); // Auslaufen
  const y1 = await scrollY(p);
  assert.ok(y1 - y0 >= 250, `Finger-Wisch auf der Zeichenfläche scrollt die Seite (${y0} → ${y1})`);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(100);
  await p.click('#pad-save'); // nichts gezeichnet → keine zweite Variante
  await p.waitForTimeout(200);
  assert.equal(await savedCount(p, 'a'), 1, 'der Finger hat keinen Strich gezeichnet');
  await ctx.close();
});

await check('Ein kurzes Zittern des Fingers (Antippen) scrollt nicht', async () => {
  const [ctx, p, cdp] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  const b = await padBox(p);
  await pen(cdp, stroke(b));
  await p.waitForTimeout(100);
  const y0 = await scrollY(p);
  await finger(cdp, [[b.x + 300, b.y + 300], [b.x + 302, b.y + 303], [b.x + 301, b.y + 302]]);
  await p.waitForTimeout(250);
  assert.equal(await scrollY(p), y0);
  await ctx.close();
});

await check('Zwei Finger (Zoom-Geste) zeichnen keinen Strich', async () => {
  const [ctx, p, cdp] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  const b = await padBox(p);
  await twoFingers(cdp, [b.x + 300, b.y + 300], [b.x + 360, b.y + 360]);
  await p.waitForTimeout(150);
  await p.click('#pad-save'); // „Erst das Zeichen schreiben“
  await p.waitForTimeout(200);
  assert.equal(await savedCount(p, 'a'), 0, 'kein Strich');
  await ctx.close();
});

await check('Die Zeichenfläche passt in den sichtbaren Bereich: Speichern ohne Scrollen erreichbar (iPad hoch und quer, mit Safari-Leisten)', async () => {
  // sichtbare Fläche = Bildschirm minus Safari-Leisten (hoch ca. 130 px, quer ca. 110 px)
  for (const [d, viewport] of [['iPad Pro 11 hoch', { width: 834, height: 1064 }], ['iPad Pro 11 quer', { width: 1194, height: 724 }], ['iPad mini hoch', { width: 744, height: 934 }], ['iPad (7) quer', { width: 1080, height: 700 }]]) {
    const [ctx, p] = await open(d, { viewport });
    await tab(p, 'font');
    const r = await p.evaluate(() => { const b = document.getElementById('pad-save').getBoundingClientRect(); const pad = document.getElementById('pad').getBoundingClientRect(); return { bottom: b.bottom, h: innerHeight, pad: pad.height }; });
    assert.ok(r.bottom <= r.h, `${d}: Speichern endet bei ${Math.round(r.bottom)} px, sichtbar sind ${r.h} px`);
    assert.ok(r.pad >= 300, `${d}: Zeichenfläche ${Math.round(r.pad)} px hoch (genug zum Schreiben)`);
    await ctx.close();
  }
});

// ---------------------------------------------------------------- Eingabefelder und Layout
await check('Touch-Geräte: Textfelder sind mindestens 16 px groß (sonst zoomt Safari beim Antippen hinein)', async () => {
  for (const d of Object.keys(DEVICES)) {
    const [ctx, p] = await open(d);
    for (const t of ['write', 'worksheet', 'timeline', 'font', 'gn']) {
      await tab(p, t);
      const small = await p.evaluate(() => [...document.querySelectorAll('textarea, select, input')]
        .filter((e) => e.offsetParent !== null && !['checkbox', 'radio', 'range', 'file', 'hidden', 'color'].includes(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16)
        .map((e) => `${e.tagName}#${e.id || e.className}:${getComputedStyle(e).fontSize}`));
      assert.deepEqual(small, [], `${d} / ${t}`);
    }
    await ctx.close();
  }
});

await check('Kein seitliches Scrollen und kein abgeschnittener Inhalt auf iPad, Android-Tablet und Handy (alle Reiter)', async () => {
  for (const d of Object.keys(DEVICES)) {
    const [ctx, p] = await open(d);
    for (const t of ['write', 'worksheet', 'timeline', 'mindmap', 'table', 'font', 'gn']) {
      await tab(p, t);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
      assert.ok(o.sw <= o.w + 1, `${d} / ${t}: Seite ${o.sw} px breit bei ${o.w} px Fenster`);
    }
    await ctx.close();
  }
});

await check('Zoom bleibt erlaubt (kein user-scalable=no / maximum-scale im Viewport)', async () => {
  const [ctx, p] = await open('iPad Pro 11 hoch');
  const v = await p.evaluate(() => document.querySelector('meta[name=viewport]').content);
  assert.ok(!/user-scalable\s*=\s*(no|0)|maximum-scale/i.test(v), v);
  await ctx.close();
});

await check('Foto-Ausschnitt: nur die Griffe sperren Touch, das Bild scrollt und zoomt', async () => {
  const [ctx, p] = await open('iPad Pro 11 hoch');
  const css = await p.evaluate(async () => (await fetch('/css/app.css')).text());
  const crop = css.match(/\.bd-crop \{[^}]*\}/)[0];
  assert.ok(!/touch-action:\s*none/.test(crop), crop);
  assert.match(css.match(/\.bd-handle \{[^}]*\}/)[0], /touch-action:\s*none/);
  await ctx.close();
});

// ---------------------------------------------------------------- Akzente (Französisch, Spanisch)
await check('Akzente sind freiwillig: eingeklappt, nicht im Fortschritt; Aufklappen zeigt Akzente und Buchstaben', async () => {
  const [ctx, p] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  const st = await p.evaluate(() => {
    const d = document.querySelector('#charset details.optional-chars');
    return { has: !!d, open: d && d.open, progress: document.getElementById('font-progress').textContent, buttons: d ? d.querySelectorAll('.char').length : 0 };
  });
  assert.ok(st.has && !st.open, 'Bereich „Freiwillig“ ist eingeklappt');
  assert.match(st.progress, /von 102 Zeichen/, 'Fortschritt zählt nur die Grundzeichen');
  assert.ok(st.buttons >= 60, `Zeichen im Bereich: ${st.buttons}`);
  await p.click('#charset details.optional-chars > summary');
  const names = await p.evaluate(() => [...document.querySelectorAll('#charset details.optional-chars h4')].map((h) => h.textContent));
  assert.ok(names.some((n) => /Akzente/.test(n)) && names.some((n) => /Französisch/.test(n)) && names.some((n) => /Spanisch/.test(n)), names.join(' | '));
  const label = await p.evaluate(() => [...document.querySelectorAll('#charset details.optional-chars .char')].map((b) => b.textContent.trim()).join(''));
  for (const ch of '´`ˆ˜¸éèêàçñ¿¡œ') assert.ok(label.includes(ch), `Taste ${ch}`);
  const h = await p.evaluate(() => document.querySelector('#charset details.optional-chars > summary').getBoundingClientRect().height);
  assert.ok(h >= 44, `Kopfzeile ist ${h} px hoch (Fingergröße)`);
  await ctx.close();
});

await check('Akzent anwählen: Hinweis und Beispiel passen, Weiterschalten über die Pfeile bleibt im freiwilligen Bereich', async () => {
  const [ctx, p] = await open('iPad Pro 11 hoch');
  await tab(p, 'font');
  await p.click('#charset details.optional-chars > summary');
  await p.click('#charset details.optional-chars .char:has-text("´")');
  assert.equal(await p.textContent('#cur-char'), '´');
  assert.match(await p.textContent('#cur-hint'), /Akut/);
  await p.click('#next-char');
  assert.equal(await p.textContent('#cur-char'), '`', 'nächster freiwilliger Akzent');
  await ctx.close();
});

await check('Text mit é ñ ç ¿ ohne gezeichnete Akzente: nichts fehlt, Hinweis nennt die Ersatz-Akzente; nach dem Zeichnen des Akuts ist er weg', async () => {
  const [ctx, p, cdp] = await open('iPad Pro 11 hoch', { font: true });
  await p.fill('#text', 'Où est le café? ¿Qué? Español: niño, façon.');
  await p.waitForTimeout(500);
  const m = await p.evaluate(() => { const e = document.getElementById('missing'); return { hidden: e.hidden, state: e.dataset.state, text: e.textContent, chars: e.dataset.chars || '' }; });
  assert.equal(m.chars, '', `fehlende Zeichen: ${m.chars}`);
  assert.equal(m.state, 'subst');
  assert.match(m.text, /Akzente/);
  assert.ok(m.text.includes('`') && m.text.includes('´') && m.text.includes('˜') && m.text.includes('¸'), m.text); // Où, café, niño, façon
  // Chip antippen → Editor mit diesem Akzent
  await p.click('#missing .chip:has-text("´")');
  await p.waitForTimeout(400);
  assert.equal(await p.textContent('#cur-char'), '´');
  assert.ok(await p.evaluate(() => document.querySelector('#charset details.optional-chars').open), 'Bereich ist aufgeklappt');
  const b = await padBox(p);
  await pen(cdp, [[b.x + b.w * 0.4, b.y + b.h * 0.36], [b.x + b.w * 0.47, b.y + b.h * 0.28]]);
  await p.click('#pad-save');
  await p.waitForTimeout(300);
  assert.equal(await savedCount(p, '´'), 1);
  await tab(p, 'write');
  await p.waitForTimeout(400);
  const m2 = await p.evaluate(() => document.getElementById('missing').textContent);
  assert.ok(!m2.includes('´'), `Akut ist jetzt eigen: ${m2}`);
  await ctx.close();
});

console.log(errors.length ? '\nKonsolenfehler:\n' + errors.join('\n') : '\nKeine Konsolenfehler.');
if (errors.length) failed = true;
await browser.close();
srv.kill();
process.exit(failed ? 1 : 0);
