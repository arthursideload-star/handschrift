// Synthetische Zeigerstriche auf der Schreibfläche ("Meine Schrift") – echte Maus-/Pointer-Ereignisse.
import { glyphPolys } from './glyphs.mjs';
import { sleep } from './config.mjs';

// Gleiche Abbildung wie js/editor.js (VIEW). Weicht die App ab, sind die Formen nur verschoben, das Zeichnen geht trotzdem.
const VIEW_ONE = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 };
const VIEW_ROW = { x0: -0.22, x1: 1.4, y0: -1.3, y1: 0.62 }; // drei Felder nebeneinander

export async function padGeometry(page) {
  await page.locator('#pad').scrollIntoViewIfNeeded();
  return page.evaluate(() => {
    const pad = document.getElementById('pad');
    const r = pad.getBoundingClientRect();
    const cells = Number(pad.dataset.cells) || 1;
    return { left: r.left, top: r.top, w: r.width / cells, h: r.height, cells, row: pad.classList.contains('row'), vh: innerHeight, vw: innerWidth };
  });
}

function toClient(g, [x, y], cell = 0) {
  const VIEW = g.row ? VIEW_ROW : VIEW_ONE;
  const s = Math.min(g.w / (VIEW.x1 - VIEW.x0), g.h / (VIEW.y1 - VIEW.y0));
  const ox = (g.w - (VIEW.x1 - VIEW.x0) * s) / 2;
  const oy = (g.h - (VIEW.y1 - VIEW.y0) * s) / 2;
  return [g.left + cell * g.w + ox + (x - VIEW.x0) * s, g.top + oy + (y - VIEW.y0) * s];
}

function resample(poly, max) {
  if (poly.length <= max) return poly;
  const out = [];
  for (let i = 0; i < max; i++) out.push(poly[Math.round((i * (poly.length - 1)) / (max - 1))]);
  return out;
}

/** Zeichnet Striche (Punktlisten in Editor-Einheiten) mit gedrückter Maustaste. */
export async function drawPolys(page, polys, g, cell = 0) {
  for (const poly of polys) {
    const pts = resample(poly, 14).map((p) => toClient(g, p, cell));
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (let i = 1; i < pts.length; i++) await page.mouse.move(pts[i][0], pts[i][1]);
    await page.mouse.up();
  }
}

/** Ein Zeichen zeichnen (alle Felder, bei „Einzeln“ eins) und sichern. → Anzahl der Varianten */
export async function drawAndSave(page, ch, v, mode) {
  const g = await padGeometry(page);
  for (let c = 0; c < g.cells; c++) await drawPolys(page, glyphPolys(ch, v + c, mode), g, c);
  await page.locator('#pad-save').click();
  return g.cells;
}

/**
 * Schreibt alle Zeichen, die die App anbietet, jeweils mindestens `perChar`-mal – folgt dabei der App
 * (aktuelles Zeichen = #cur-char, "automatisch weiter" nach 3 Varianten).
 * @returns {{drawn:number, saves:number, autoNextBroken:number, total:number}}
 */
export async function drawAlphabet(run, { mode = 'print', perChar = 3, limit = Infinity, onProgress } = {}) {
  const page = run.page;
  const stats = { drawn: 0, saves: 0, autoNextBroken: 0, total: 0, stuck: [] };
  stats.total = await page.locator('#charset .char').count();
  const maxChars = Math.min(limit, stats.total);
  const finished = new Set();
  for (let guard = 0; guard < stats.total * 3 + 10 && finished.size < maxChars; guard++) {
    const cur = (await page.locator('#cur-char').textContent()).trim();
    const have = await page.evaluate((c) => {
      const b = [...document.querySelectorAll('#charset .char')].find((x) => x.querySelector('span')?.textContent === c);
      const n = b && b.querySelector('i') ? Number(b.querySelector('i').textContent) : 0;
      return n;
    }, cur);
    if (have >= perChar && finished.has(cur)) {
      // App ist nicht von selbst weitergesprungen → ein Zeichen weiter klicken
      stats.autoNextBroken++;
      await page.locator('#next-char').click();
      continue;
    }
    for (let v = have; v < perChar; ) {
      v += await drawAndSave(page, cur, v, mode);
      stats.saves++;
    }
    finished.add(cur);
    stats.drawn++;
    if (onProgress) onProgress(stats);
    // Auto-weiter prüfen: nach der dritten Variante muss sich das Zeichen ändern
    await sleep(40);
    const after = (await page.locator('#cur-char').textContent()).trim();
    if (after === cur) {
      const autoOn = await page.locator('#auto-next').isChecked();
      if (autoOn && finished.size < maxChars) {
        stats.autoNextBroken++;
        await page.locator('#next-char').click();
      }
    }
  }
  // Nach dem Schnelltest zeigt die App das Ergebnis
  await sleep(300);
  const more = page.locator('#test-dialog [data-more]');
  if (await more.count()) await more.click();
  return stats;
}
