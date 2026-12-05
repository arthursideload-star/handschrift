// Echte Website-Aufnahmen für das Video (Bildfolgen aus Screenshots der laufenden App).
//   node tools/capture.mjs            → captures/<sequenz>/0000.png …  + captures/manifest.json
// iPad-quer (1180 × 820 CSS-Pixel, 2× Auflösung). Alles sind echte Bedienschritte in der App.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, idb, setRange, PROJ } from './capture-lib.mjs';
import { makeTemplate, foreignPaperPdf } from '../../../tests/fixtures.mjs';
import { readNotebook } from '../../../js/goodnotes.js';

const OUT = join(PROJ, 'captures');
const TEXT = 'Fotosynthese: Pflanzen machen aus Licht, Wasser und Kohlendioxid Zucker und Sauerstoff.';
const manifest = {};
const seq = (name) => {
  const dir = join(OUT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let i = 0;
  manifest[name] = { frames: 0 };
  return async (page, clip) => {
    await page.screenshot({ path: join(dir, String(i++).padStart(4, '0') + '.png'), clip });
    manifest[name].frames = i;
  };
};
const wait = (page, ms = 120) => page.waitForTimeout(ms);
const SELS = ['#text', '#tab-write .pages', '#tab-write .pages > *', '#tab-write [data-script]', '#set-size', '#set-word', '#set-paper', '#tab-write .export', '#export-gn', '#toast', '#pad', '#charset', '#font-progress', '#cur-char', '#tab-mindmap .pages > *', '#mindmap-color', '#tab-write details:nth-of-type(3)'];
async function rects(page, name, key) {
  const r = await page.evaluate((sels) => Object.fromEntries(sels.map((s) => {
    const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent !== null);
    if (!e) return [s, null];
    const b = e.getBoundingClientRect();
    return [s, [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]];
  }).filter(([, v]) => v)), SELS);
  (manifest[name].rects ||= {})[key] = r;
}

const { page, close } = await startApp();
try {
  // ---------- Grundeinstellungen wie ein Nutzer sie setzen würde
  await page.click('[data-tab="write"]');
  await setRange(page, '#set-size', 128);
  await setRange(page, '#set-letter', 70);
  await setRange(page, '#set-word', 95);
  await setRange(page, '#set-mess', 30);
  await page.fill('#text', '');
  await wait(page, 300);

  // ---------- A: Tippen → Handschrift erscheint live
  {
    const shot = seq('typing');
    await page.click('#text');
    await shot(page);
    for (const ch of TEXT) {
      await page.keyboard.type(ch);
      await wait(page, 70);
      await shot(page);
    }
    await wait(page, 400);
    await shot(page);
    await rects(page, 'typing', 'end');
  }

  // ---------- B: Druckschrift ↔ Schreibschrift (Papier/Stift einklappen, damit „Schrift“ sichtbar ist)
  await page.click('#tab-write details:nth-of-type(1) > summary');
  await page.click('#tab-write details:nth-of-type(2) > summary');
  await wait(page, 300);
  {
    const shot = seq('script');
    await shot(page); // Druckschrift
    await rects(page, 'script', 'start');
    await page.click('#tab-write [data-script] [data-v="cursive"]');
    await wait(page, 500);
    await shot(page); // Schreibschrift
    await page.click('#tab-write [data-script] [data-v="print"]');
    await wait(page, 400);
    await shot(page);
  }

  // ---------- C: Größe, Abstände (Regler bewegen), dann Papier wechseln
  {
    const shot = seq('sliders');
    const steps = [];
    for (let v = 128; v >= 96; v -= 4) steps.push(['#set-size', v]);
    for (let v = 96; v <= 140; v += 4) steps.push(['#set-size', v]);
    for (let v = 95; v <= 160; v += 8) steps.push(['#set-word', v]);
    for (let v = 160; v >= 100; v -= 10) steps.push(['#set-word', v]);
    for (const [sel, v] of steps) {
      await setRange(page, sel, v);
      await wait(page, 90);
      await shot(page);
    }
    await rects(page, 'sliders', 'start');
    manifest.sliders.paperFrom = manifest.sliders.frames;
    // Papier aufklappen und wechseln
    await page.click('#tab-write details:nth-of-type(1) > summary');
    await wait(page, 200);
    const papers = await page.$$eval('#set-paper option', (o) => o.map((x) => ({ v: x.value, t: x.textContent })));
    manifest.sliders.papers = papers.map((p) => p.t);
    const want = ['Kariert', 'Gepunktet', 'Liniert'];
    for (const w of want) {
      const p = papers.find((x) => x.t.startsWith(w));
      if (!p) continue;
      await page.selectOption('#set-paper', p.v);
      await wait(page, 350);
      await shot(page);
    }
    await rects(page, 'sliders', 'paper');
    // cremefarbenes Papier
    await page.click('#set-paper-color button:nth-child(2)').catch(() => {});
    await wait(page, 350);
    await shot(page);
    await page.click('#set-paper-color button:nth-child(1)').catch(() => {});
    await page.click('#tab-write details:nth-of-type(1) > summary');
    await page.click('#tab-write details:nth-of-type(2) > summary');
    await wait(page, 300);
  }

  // ---------- D: „Meine Schrift“: ein R mit echten Zeigerstrichen zeichnen und speichern
  {
    const font = JSON.parse(readFileSync(join(OUT, 'demo-schrift.json'), 'utf8'));
    const R = font.glyphs.R[1].s;
    delete font.glyphs.R;
    await idb(page, `st.put(a.font, 'font');`, { font });
    await page.reload();
    await page.waitForSelector('#app-version');
    await page.click('[data-tab="font"]');
    await wait(page, 300);
    await page.click('#charset .char:has(span:text-is("R"))');
    await wait(page, 300);
    const shot = seq('draw');
    const g = await page.evaluate(() => {
      const r = document.getElementById('pad').getBoundingClientRect();
      return { left: r.left, top: r.top, w: r.width, h: r.height };
    });
    const VIEW = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 };
    const s = Math.min(g.w / (VIEW.x1 - VIEW.x0), g.h / (VIEW.y1 - VIEW.y0));
    const ox = (g.w - (VIEW.x1 - VIEW.x0) * s) / 2;
    const oy = (g.h - (VIEW.y1 - VIEW.y0) * s) / 2;
    const toC = (x, y) => [g.left + ox + (x - VIEW.x0) * s, g.top + oy + (y - VIEW.y0) * s];
    await shot(page);
    await rects(page, 'draw', 'start');
    for (const st of R) {
      const pts = [];
      for (let i = 0; i < st.length; i += 3) pts.push(toC(st[i], st[i + 1]));
      await page.mouse.move(...pts[0]);
      await page.mouse.down();
      for (let i = 1; i < pts.length; i++) {
        await page.mouse.move(...pts[i], { steps: 2 });
        if (i % 2 === 0) await shot(page);
      }
      await page.mouse.up();
      await shot(page);
    }
    manifest.draw.saveAt = manifest.draw.frames;
    await page.click('#pad-save');
    await wait(page, 300);
    await shot(page);
    // Schrift wieder vollständig
    const full = JSON.parse(readFileSync(join(OUT, 'demo-schrift.json'), 'utf8'));
    await idb(page, `st.put(a.font, 'font');`, { font: full });
    await page.reload();
    await page.waitForSelector('#app-version');
  }

  // ---------- E: Mindmap wächst Zeile für Zeile, dann „Bunt“
  {
    await page.click('[data-tab="mindmap"]');
    await page.uncheck('#mindmap-color');
    const lines = ['Fotosynthese', '- Licht', '  - Chlorophyll', '- Wasser', '- Kohlendioxid', '- Ergebnis', '  - Zucker', '  - Sauerstoff'];
    const shot = seq('mindmap');
    for (let n = 1; n <= lines.length; n++) {
      await page.fill('#mindmap-text', lines.slice(0, n).join('\n'));
      await wait(page, 300);
      await shot(page);
    }
    manifest.mindmap.colorAt = manifest.mindmap.frames;
    await page.check('#mindmap-color');
    await wait(page, 400);
    await shot(page);
    await rects(page, 'mindmap', 'end');
  }

  // ---------- F: GoodNotes-Vorlage laden, „GoodNotes radierbar“ exportieren, Datei prüfen
  {
    const tplDir = join(OUT, 'export');
    rmSync(tplDir, { recursive: true, force: true });
    mkdirSync(tplDir, { recursive: true });
    const tpl = await makeTemplate({ pdf: foreignPaperPdf('lines', { step: 8, top: 32 }) });
    writeFileSync(join(tplDir, 'Liniert.goodnotes'), tpl);
    await page.click('[data-tab="gn"]');
    await page.setInputFiles('#gn-template', join(tplDir, 'Liniert.goodnotes'));
    await page.waitForSelector('#gn-list .gn-item');
    await page.click('[data-tab="write"]');
    await wait(page, 500);
    const shot = seq('export');
    await shot(page);
    await rects(page, 'export', 'start');
    await page.hover('#export-gn');
    await wait(page, 200);
    await shot(page);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#export-gn')]);
    const name = dl.suggestedFilename();
    const file = join(tplDir, name);
    await dl.saveAs(file);
    await wait(page, 600);
    await shot(page);
    await rects(page, 'export', 'end');
    // Prüfen mit dem GoodNotes-Leser der App
    const buf = readFileSync(file);
    const nb = await readNotebook(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const strokes = nb.pages ? nb.pages.reduce((a, p) => a + (p.strokes ? p.strokes.length : 0), 0) : JSON.stringify(nb).length;
    manifest.export.file = name;
    manifest.export.check = { pages: nb.pages ? nb.pages.length : null, strokes };
    // PNG-Export derselben Seite (für das Comic-iPad in Szene 5)
    const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#export-png')]);
    await dl2.saveAs(join(tplDir, 'seite.png'));
    manifest.export.png = 'seite.png';
  }
  manifest.text = TEXT;
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
  console.log(JSON.stringify(manifest, null, 1));
} finally {
  await close();
}
