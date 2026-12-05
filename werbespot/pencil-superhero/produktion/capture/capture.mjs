// Captures REAL screens and exports of the app (local dev server = same code as deinehandschrift.com,
// login replaced by tests/fake-supabase.js, handwriting = Hershey test font instead of a real person's).
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { chromium, startServer, openApp, setText, setRange } from './lib.mjs';
const S = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const OUT = `${S}/render/assets/ui`;
mkdirSync(OUT, { recursive: true });
mkdirSync(`${OUT}/draw`, { recursive: true });
mkdirSync(`${OUT}/ctrl`, { recursive: true });

// Combined test font: print = EMSElfin, cursive = HersheyScript1 letters
const elfin = JSON.parse(readFileSync(`${S}/capture/fonts/EMSReadability.json`, 'utf8'));
const script = JSON.parse(readFileSync(`${S}/capture/fonts/HersheyScript1.json`, 'utf8'));
elfin.glyphs.F = JSON.parse(readFileSync(`${S}/capture/fonts/EMSNixish.json`, 'utf8')).glyphs.F;
const cur = {};
for (const [ch, v] of Object.entries(script.glyphs)) if (/\p{L}/u.test(ch)) cur[ch] = v;
const font = { version: 1, glyphs: elfin.glyphs, cursive: { glyphs: cur } };
writeFileSync(`${S}/capture/fonts/combined.json`, JSON.stringify(font));

const TEXT = 'Die Französische Revolution\nSie begann 1789 mit dem Sturm auf die Bastille. Das Volk forderte Freiheit, Gleichheit und Brüderlichkeit.';
const MIND = 'Französische Revolution\n  Ursachen\n    Hunger\n    Steuern\n  Verlauf\n    Bastille 1789\n    Republik\n  Folgen\n    Menschenrechte\n    Napoleon';

const srv = await startServer(4318);
const browser = await chromium.launch();
const log = (...a) => console.log(...a);
try {
  const { context, page } = await openApp(browser, srv.base, {
    font: `${S}/capture/fonts/combined.json`, width: 820, height: 1180, dpr: 2,
    settings: { paper: 'liniert-weit', messiness: 50, size: 125, slant: 4, seed: 4242 },
  });
  const hide = () => page.addStyleTag({ content: '#offline-banner,[data-state="offline"],.toast,#update-banner{display:none!important}' });
  await hide();

  // ---------- Schreiben ----------
  await page.click('[data-tab="write"]');
  await setText(page, '#text', TEXT);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/write_full.png` });
  await (await page.$('#pages canvas, #pages .page, #pages > *')).screenshot({ path: `${OUT}/write_page.png` });
  await (await page.$('#text')).screenshot({ path: `${OUT}/write_textarea.png` });
  await (await page.$('#tab-write .preview-bar')).screenshot({ path: `${OUT}/export_bar.png` });
  log('write done');

  // exports (real files): Nur Schrift (transparent PNG) + Bild
  for (const [btn, name] of [['#export-cut', 'export_nurschrift.png'], ['#export-png', 'export_bild.png']]) {
    try {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(btn)]);
      await dl.saveAs(`${OUT}/${name}`);
      log('download', name, dl.suggestedFilename());
    } catch (e) { log('no download for', btn, e.message.split('\n')[0]); }
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
  }

  // ---------- Volle Kontrolle: real setting changes ----------
  const shot = async (n, sel) => {
    await page.waitForTimeout(700);
    if (sel) {
      const el = await page.$(sel);
      const field = await el.evaluateHandle((e) => e.closest('.field') || e);
      await field.asElement().screenshot({ path: `${OUT}/ctrl/${n}_ctrl.png` });
    }
    await page.screenshot({ path: `${OUT}/ctrl/${n}_full.png` });
    await (await page.$('#pages canvas, #pages .page, #pages > *')).screenshot({ path: `${OUT}/ctrl/${n}_page.png` });
  };
  await shot('01_base', '#set-size');
  await setRange(page, '#set-size', 150); await shot('02_groesse', '#set-size');
  await setRange(page, '#set-slant', 18); await shot('03_neigung', '#set-slant');
  await page.click('#set-pen [data-v="fountain"]');
  await page.click('#set-ink button:nth-child(2)'); await shot('04_stift', '#set-pen');
  await page.selectOption('#set-paper', 'kariert');
  await page.click('#set-ink button:nth-child(4)'); await shot('05_papier', '#set-paper');
  await page.click('#set-paper-color button[data-v="dunkel"]');
  await page.click('#set-ink button:nth-child(7)'); await shot('06_dunkel', '#set-paper-color');
  await page.click('#tab-write [data-script] [data-v="cursive"]'); await shot('07_schreibschrift', '#tab-write [data-script]');
  // reset to a nice look for later
  await page.click('#set-paper-color button[data-v="weiss"]');
  await page.selectOption('#set-paper', 'liniert-weit');
  await page.click('#set-ink button:nth-child(1)');
  await page.click('#set-pen [data-v="ballpoint"]');
  await page.click('#tab-write [data-script] [data-v="print"]');
  await setRange(page, '#set-size', 125); await setRange(page, '#set-slant', 4);
  log('ctrl done');

  // ---------- Mindmap / Zeitstrahl / Tabelle ----------
  await page.click('[data-tab="mindmap"]');
  await page.waitForTimeout(400);
  await setText(page, '#tab-mindmap textarea', MIND);
  if (!(await page.isChecked('#mindmap-color'))) await page.check('#mindmap-color');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/mindmap_full.png` });
  await (await page.$('#tab-mindmap .pages > *')).screenshot({ path: `${OUT}/mindmap_page.png` });
  await (await page.$('#tab-mindmap textarea')).screenshot({ path: `${OUT}/mindmap_text.png` });
  await page.uncheck('#mindmap-color'); await page.waitForTimeout(700);
  await (await page.$('#tab-mindmap .pages > *')).screenshot({ path: `${OUT}/mindmap_page_mono.png` });
  await page.check('#mindmap-color');
  log('mindmap done');

  for (const k of ['timeline', 'table']) {
    await page.click(`[data-tab="${k}"]`);
    await page.waitForTimeout(400);
    await page.click(`#tab-${k} button:has-text("Beispiel")`);
    if (!(await page.isChecked(`#${k}-color`))) await page.check(`#${k}-color`);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${OUT}/${k}_full.png` });
    await (await page.$(`#tab-${k} .pages > *`)).screenshot({ path: `${OUT}/${k}_page.png` });
  }
  log('timeline/table done');

  // ---------- Meine Schrift: real drawing on the pad ----------
  await page.click('[data-tab="font"]');
  await page.waitForTimeout(600);
  // pick character "a" in the charset list if possible
  const aBtn = await page.$('#charset button:has-text("a")');
  if (aBtn) await aBtn.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/font_full.png` });
  const pad = await page.$('#pad');
  await page.evaluate(() => { const p = document.querySelector('#tab-font .editor'); window.scrollTo(0, p.getBoundingClientRect().top + window.scrollY - 70); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/font_full.png` });
  const bb = await pad.boundingBox();
  log('pad', bb);
  const glyph = elfin.glyphs['a'][0].s;
  // map glyph units (baseline 0, cap -1) into the pad: cap height ~ 0.5 of pad height, baseline at 0.72
  const capPx = bb.height * 0.455, baseY = bb.y + bb.height * 0.66, x0 = bb.x + bb.width * 0.40;
  let f = 0, tip = [0, 0], down = false;
  const tips = [];
  const frame = async () => { tips.push({ x: tip[0] * 2, y: tip[1] * 2, down }); await page.screenshot({ path: `${OUT}/draw/f${String(f++).padStart(3, '0')}.png` }); };
  await frame();
  for (const st of glyph) {
    const pts = [];
    for (let i = 0; i < st.length; i += 3) pts.push([x0 + st[i] * capPx, baseY + st[i + 1] * capPx]);
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down(); tip = pts[0]; down = true;
    for (let i = 1; i < pts.length; i++) {
      await page.mouse.move(pts[i][0], pts[i][1], { steps: 2 }); tip = pts[i];
      await frame();
    }
    await page.mouse.up(); down = false;
    await frame();
  }
  await page.waitForTimeout(300);
  await frame();
  await (await page.$('#tab-font .editor')).screenshot({ path: `${OUT}/font_editor.png` });
  writeFileSync(`${OUT}/draw/tips.json`, JSON.stringify({ pad: bb, tips }));
  log('draw frames', f);

  await context.close();
} finally {
  await browser.close();
  srv.proc.kill();
}
