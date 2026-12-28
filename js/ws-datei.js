// Ausgefülltes Arbeitsblatt → Bild, PDF oder radierbare GoodNotes-Datei. Für den Arbeitsblatt-Modus der App
// (js/worksheet-ui.js) und für das Blatt im Chat (js/chat-arbeitsblatt.js).
// pages: [{ canvas (Seitenbild), wPt, hPt, strokes (mm) }], pen: { type, color, width }
import { PT_MM } from './worksheet.js';
import { buildPdf, pageContent } from './pdf.js';
import { buildGoodnotes } from './goodnotes.js';
import { drawStrokes } from './render.js';
import { canvasBlob, canvasBytes } from './ausgabe.js';

/** Das Blatt selbst als JPEG. Aus einer Kopie: canvasBlob gibt die Leinwand danach frei, das Blatt wird aber noch gebraucht. */
export function jpegOf(canvas, q = 0.9) {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  c.getContext('2d').drawImage(canvas, 0, 0);
  return canvasBytes(c, 'image/jpeg', q);
}

/** Seite mit Schrift zeichnen */
export function drawSheet(canvas, pg, pen, pxPerMm) {
  canvas.width = Math.round((pg.wPt / PT_MM) * pxPerMm);
  canvas.height = Math.round((pg.hPt / PT_MM) * pxPerMm);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(pg.canvas, 0, 0, canvas.width, canvas.height);
  drawStrokes(ctx, pg.strokes, pen, pxPerMm);
  return canvas;
}

export const sheetPng = (pg, pen) => canvasBlob(drawSheet(document.createElement('canvas'), pg, pen, Math.min(10, 2200 / (pg.wPt / PT_MM))));

export async function sheetPdf(pages, pen) {
  const out = [];
  for (const pg of pages) {
    const jpeg = await jpegOf(pg.canvas);
    const bg = `q ${pg.wPt.toFixed(2)} 0 0 ${pg.hPt.toFixed(2)} 0 0 cm /Im0 Do Q`;
    const ink = pageContent({ pageMm: { w: pg.wPt / PT_MM, h: pg.hPt / PT_MM }, paper: null, strokes: pg.strokes, pen, includePaper: false });
    out.push({ wPt: pg.wPt, hPt: pg.hPt, content: `${bg}\n${ink}`, images: [{ jpeg, w: pg.canvas.width, h: pg.canvas.height }] });
  }
  return buildPdf(out);
}

/** Eine Seite als GoodNotes-Datei: Das Blatt wird in die Seite der Vorlage eingepasst und ist Hintergrund, die Schrift ist echte Tinte. */
export async function sheetGoodnotes(pg, pen, tpl) {
  const w = pg.wPt / PT_MM, h = pg.hPt / PT_MM;
  const k = Math.min(tpl.pageMm.w / w, tpl.pageMm.h / h);
  const ox = (tpl.pageMm.w - w * k) / 2, oy = (tpl.pageMm.h - h * k) / 2;
  const jpeg = await jpegOf(pg.canvas);
  const bg = await buildPdf([{
    wPt: tpl.ptSize.w, hPt: tpl.ptSize.h,
    content: `q ${(w * k * PT_MM).toFixed(2)} 0 0 ${(h * k * PT_MM).toFixed(2)} ${(ox * PT_MM).toFixed(2)} ${((tpl.pageMm.h - oy - h * k) * PT_MM).toFixed(2)} cm /Im0 Do Q`,
    images: [{ jpeg, w: pg.canvas.width, h: pg.canvas.height }],
  }]);
  const strokes = pg.strokes.map((s) => s.map((v, j) => (j % 3 === 0 ? v * k + ox : j % 3 === 1 ? v * k + oy : v)));
  const thumb = await canvasBytes(drawSheet(document.createElement('canvas'), pg, pen, 1.6), 'image/jpeg', 0.8);
  return buildGoodnotes(tpl, strokes, pen, bg, thumb);
}
