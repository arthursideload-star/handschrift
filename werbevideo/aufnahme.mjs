// Echte App-Aufnahmen für das Werbevideo, Bild für Bild (60 fps) mit angehaltener Uhr.
// Die App läuft unverändert (lokaler Dev-Server, Anmeldung über tests/fake-supabase.js – kein echtes Konto).
//
//   node scripts/dev-server.mjs 4200          (in einem zweiten Terminal)
//   node werbevideo/aufnahme.mjs <ausgabeordner> [schrift.json]
//
// Ergebnis: <ausgabe>/schrift/0000.jpg …  (Reiter „Meine Schrift“: Buchstaben zeichnen)
//           <ausgabe>/schreiben/0000.jpg … (Reiter „Schreiben“: Text einfügen, Zack schreibt)
//           <ausgabe>/aufnahme.json        (Ausschnitte, Bildzahl, Stiftspur, Zeitpunkte)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signedIn } from '../tests/login-helper.mjs';

const require = createRequire(process.env.PLAYWRIGHT_ROOT || '/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || 'aufnahme');
const FONT = path.resolve(process.argv[3] || path.join(HERE, 'schrift/zack-schrift.json'));
const BASE = process.env.APP_URL || 'http://localhost:4200/';
const FPS = 60;
const DT = 1000 / FPS;
const DPR = 2;
const VIEW = { width: 820, height: 1180 };
const font = JSON.parse(fs.readFileSync(FONT, 'utf8'));

const meta = { fps: FPS, dpr: DPR, viewport: VIEW, clips: {} };

// Uhr und CSS-Animationen gemeinsam weiterdrehen: JS-Zeit über page.clock, CSS-Animationen von Hand,
// damit jedes Bild genau DT später ist als das vorige (egal wie lange ein Screenshot dauert).
const ANIM_STEP = () => {
  window.__stepAnims = (ms) => {
    for (const a of document.getAnimations()) {
      if (!a.__m) {
        a.__m = true;
        a.__t = 0;
        try { a.pause(); } catch (_) {}
      }
      a.__t += ms;
      const end = a.effect?.getComputedTiming?.().endTime;
      if (Number.isFinite(end) && a.__t >= end) {
        try { a.finish(); } catch (_) {}
      } else {
        a.currentTime = a.__t;
      }
    }
  };
};

async function newPage(browser, withFont, zackOff = false) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, reducedMotion: 'no-preference' });
  await signedIn(ctx);
  await ctx.addInitScript((off) => {
    try {
      localStorage.setItem('handschrift.zackIntro', '1');
      if (off) localStorage.setItem('handschrift.zack', 'off'); // beim Buchstabenzeichnen ohne Zack in der App (Zack steht auf der Bühne)
    } catch (_) {}
  }, zackOff);
  await ctx.addInitScript(ANIM_STEP);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.clock.install({ time: new Date('2026-12-15T10:00:00Z') });
  await page.goto(BASE);
  await page.waitForFunction(() => document.body.dataset.auth === 'unlocked', null, { timeout: 20000 });
  if (withFont) {
    await page.setInputFiles('#font-import', FONT);
    await page.waitForTimeout(800);
  }
  return { ctx, page };
}

async function pause(page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 500);
}

async function frame(page, dir, i, clip) {
  await page.clock.runFor(DT);
  await page.evaluate((ms) => window.__stepAnims(ms), DT);
  await page.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 92, clip });
}

// ------------------------------------------------------------------ Clip 1: Buchstaben zeichnen
async function clipSchrift(browser) {
  const dir = path.join(OUT, 'schrift');
  fs.mkdirSync(dir, { recursive: true });
  const { ctx, page } = await newPage(browser, false, true);
  await page.click('.tabs button[data-tab="font"]');
  await page.waitForTimeout(600);
  await pause(page);
  for (let k = 0; k < 40; k++) await page.clock.runFor(100); // Toasts und Einblendungen abklingen lassen
  await page.evaluate(() => window.__stepAnims(4000));

  const pad = await page.evaluate(() => {
    const r = document.getElementById('pad').getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  const V = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 }; // wie js/editor.js
  const s = Math.min(pad.width / (V.x1 - V.x0), pad.height / (V.y1 - V.y0));
  const ox = (pad.width - (V.x1 - V.x0) * s) / 2;
  const oy = (pad.height - (V.y1 - V.y0) * s) / 2;
  const toClient = (x, y) => [pad.left + ox + (x - V.x0) * s, pad.top + oy + (y - V.y0) * s];
  const clip = { x: 0, y: 168, width: 800, height: 910 };

  // Zeichnen in Echtzeit-Tempo: Strecke je Bild (Glyphen-Einheiten pro Sekunde)
  const SPEED = 5.2;
  const track = []; // je Bild: Stift (Client-Koordinaten) oder null
  let i = 0;
  const shoot = async (pen) => {
    track.push(pen);
    await frame(page, dir, i++, clip);
  };
  const glyphs = [['a', 0], ['a', 1], ['a', 2], ['b', 0]];
  for (let n = 0; n < 6; n++) await shoot(null); // kurz leer
  for (const [ch, v] of glyphs) {
    // Kleinbuchstaben auf die Hilfslinien des Zeichenfelds bringen (Mittellinie bei -0,5): so, wie man es dort zeichnet
    const fit = ch === 'a' ? 0.8 : 0.9;
    const g = font.glyphs[ch][v].s.map((st) => st.map((val, k) => (k % 3 === 0 ? 0.08 + val * fit : k % 3 === 1 ? val * fit : val)));
    for (const st of g) {
      // Strich als Folge gleichmäßig verteilter Punkte
      const pts = [];
      for (let k = 0; k < st.length; k += 3) pts.push([st[k], st[k + 1]]);
      const len = [0];
      for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const L = len[len.length - 1];
      const at = (d) => {
        let k = 1;
        while (k < len.length - 1 && len[k] < d) k++;
        const f = (d - len[k - 1]) / Math.max(1e-9, len[k] - len[k - 1]);
        return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f];
      };
      let [cx, cy] = toClient(...pts[0]);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      let d = 0;
      while (d < L) {
        const d1 = Math.min(L, d + SPEED / FPS);
        for (let sub = 1; sub <= 4; sub++) {
          const [gx, gy] = at(d + ((d1 - d) * sub) / 4);
          [cx, cy] = toClient(gx, gy);
          await page.mouse.move(cx, cy);
        }
        d = d1;
        await shoot({ x: cx, y: cy, down: true });
      }
      await page.mouse.up();
      await shoot({ x: cx, y: cy, down: false });
    }
    // Stift kurz hoch, dann speichern (wie Antippen von „Speichern“)
    for (let n = 0; n < 3; n++) await shoot(null);
    if (!(ch === 'b')) {
      const btn = await page.evaluate(() => {
        const r = document.getElementById('pad-save').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      track.push({ x: btn.x, y: btn.y, tap: true });
      await page.mouse.click(btn.x, btn.y);
      await frame(page, dir, i++, clip);
      for (let n = 0; n < 5; n++) await shoot(null);
    }
  }
  for (let n = 0; n < 12; n++) await shoot(null);
  const progress = await page.evaluate(() => document.getElementById('font-progress')?.textContent);
  meta.clips.schrift = { frames: i, clip, track, pad, progress };
  console.log('schrift:', i, 'Bilder', progress);
  await ctx.close();
}

// ------------------------------------------------------------------ Clip 2: Text rein, Zack schreibt
const TEXT =
  'Die Fotosynthese\n\nPflanzen nutzen Sonnenlicht, um aus Wasser und Kohlendioxid Traubenzucker herzustellen. Dabei entsteht Sauerstoff. Das passiert in den Chloroplasten der Blätter.';

async function clipSchreiben(browser) {
  const dir = path.join(OUT, 'schreiben');
  fs.mkdirSync(dir, { recursive: true });
  const { ctx, page } = await newPage(browser, true);
  await page.click('.tabs button[data-tab="write"]');
  await page.waitForTimeout(400);
  // größere, kräftigere Schrift für das Video (normale Einstellungen der App)
  await page.evaluate(() => {
    const set = (id, v) => {
      const el = document.getElementById(id);
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('set-size', 128);
    set('set-width', 0.5);
    const ta = document.getElementById('text');
    ta.value = '';
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  });
  await page.waitForTimeout(1500);
  await pause(page);
  for (let k = 0; k < 60; k++) await page.clock.runFor(100); // Toast „Schrift geladen.“ abwarten
  await page.evaluate(() => window.__stepAnims(6000));

  const clip = { x: 0, y: 118, width: 820, height: 776 };
  let i = 0;
  const marks = {};
  for (let n = 0; n < 15; n++) await frame(page, dir, i++, clip);
  marks.paste = i;
  await page.evaluate((t) => {
    const ta = document.getElementById('text');
    ta.focus();
    ta.value = t;
    ta.setSelectionRange(t.length, t.length);
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: null }));
  }, TEXT);
  // Zack läuft zum Zeilenanfang (0,6 s), schreibt (writeMs), freut sich (0,85 s) und geht zurück: 5,6 s reichen
  for (let n = 0; n < 336; n++) await frame(page, dir, i++, clip);
  const geo = await page.evaluate(() => {
    const c = document.querySelector('#pages canvas');
    const r = c ? c.getBoundingClientRect() : null;
    const ta = document.getElementById('text').getBoundingClientRect();
    return { page: r && { x: r.left, y: r.top, w: r.width, h: r.height }, textarea: { x: ta.left, y: ta.top, w: ta.width, h: ta.height } };
  });
  meta.clips.schreiben = { frames: i, clip, marks, geo, text: TEXT };
  console.log('schreiben:', i, 'Bilder', JSON.stringify(geo));
  await ctx.close();
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const which = process.env.NUR || 'schrift,schreiben';
if (which.includes('schrift')) await clipSchrift(browser);
if (which.includes('schreiben')) await clipSchreiben(browser);
await browser.close();
const metaFile = path.join(OUT, 'aufnahme.json');
const old = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : { clips: {} };
fs.writeFileSync(metaFile, JSON.stringify({ ...meta, clips: { ...old.clips, ...meta.clips } }, null, 1));
console.log('fertig:', OUT);
