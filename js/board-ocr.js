// Foto → Handschrift, Erkennung auf dem Gerät: liest das entzerrte, aufbereitete Tafelbild ohne Server und ohne
// laufende Kosten.
//
//   1. PaddleOCR PP-OCRv6 (local-ocr.js): Textzeilen finden und lesen – auch Kreide-Handschrift, Ziffern und viele
//      Formelzeichen. Modelle werden einmalig geladen (~46 MB) und im Browser gespeichert.
//   2. Ersatzweg Tesseract (ocr.js), wenn der Browser WebAssembly-SIMD nicht kann oder das Laden scheitert –
//      so geht keine bisherige Funktion verloren.
//
// Ergebnis ist Tafel-Markup (board-doc.js): Zeilen in Lesereihenfolge (Bereiche/Spalten nacheinander, Leerzeile
// dazwischen), unsichere Wörter als [?Wort?], Unlesbares als [?]. Nichts wird ergänzt oder umformuliert.
import { readBoardLocal, localOcrSupported } from './local-ocr.js';
import { recognizeCanvas } from './ocr.js';
import { ocrLinesToMarkup } from './board-doc.js';
import { ocrCanvasFrom } from './board-image.js';

/**
 * Wort-Sicherheit (schwächstes Zeichen, 0–100), unter der ein Wort als unsicher markiert wird. Gemessen an den echten
 * Tafelfotos (tests/tafel-real, 422 zuordenbare Wörter): bei 60 sind 67 % der falsch gelesenen Wörter markiert und
 * 15 % der richtigen, bei 75 dann 79 % bzw. 23 %, bei 90 dann 91 % bzw. 40 %. Lieber eine Stelle mehr prüfen als
 * einen Fehler übersehen – aber nicht so viele Markierungen, dass man sie ungelesen „alle übernimmt“.
 */
export const PADDLE_UNSURE_BELOW = 75;

/**
 * Welches Bild PaddleOCR bekommt: das nur entzerrte Foto (processBoard mit keepRaw). An den 18 echten Tafelfotos
 * war der Zeichenfehler darauf im Mittel 25,1 % gegenüber 28,7 % auf dem aufbereiteten und 34,5 % auf dem
 * Graustufenbild; Zeilen aus beiden zusammenführen brachte nichts (25,7 %) und kostet doppelte Zeit.
 */
const paddleImage = (proc) => proc.rawCanvas || proc.canvas;

/**
 * Tafelbild auf dem Gerät lesen.
 * @param {{ canvas: HTMLCanvasElement, rawCanvas?: HTMLCanvasElement|null, ocrCanvas?: HTMLCanvasElement|null, dark: boolean }} proc
 *   Ergebnis von processBoard (keepRaw: true); das Graustufenbild für den Ersatzweg entsteht nur, wenn er gebraucht wird
 * @param {{ onProgress?: (p: { engine: 'paddle'|'tesseract', phase: 'load'|'init'|'read', loaded?: number, total?: number,
 *   cached?: boolean, progress?: number }) => void, signal?: AbortSignal, engine?: 'auto'|'paddle'|'tesseract' }} [o]
 * @returns {Promise<{ lines: object[], markup: string, info: { engine: 'paddle'|'tesseract', fallback?: string, ms?: object } }>}
 */
export async function readBoard(proc, { onProgress, signal, engine = 'auto' } = {}) {
  let fallback = '';
  if (engine !== 'tesseract') {
    if (!localOcrSupported()) fallback = 'unsupported';
    else {
      try {
        const r = await readBoardLocal(paddleImage(proc), { signal, onProgress: (p) => onProgress && onProgress({ engine: 'paddle', ...p }) });
        const lines = r.lines || [];
        return { lines, markup: ocrLinesToMarkup(lines, { unsureBelow: PADDLE_UNSURE_BELOW }), info: { engine: 'paddle', ms: r.ms } };
      } catch (err) {
        if (err.code === 'aborted' || (signal && signal.aborted) || engine === 'paddle') throw err;
        fallback = err.code || 'failed';
      }
    }
  }
  if (signal && signal.aborted) throw Object.assign(new Error('abgebrochen'), { code: 'aborted' });
  const r = await recognizeCanvas(proc.ocrCanvas || ocrCanvasFrom(proc.canvas, proc.dark), ({ status, progress }) => {
    if (!onProgress) return;
    onProgress({ engine: 'tesseract', phase: /recogni/i.test(status || '') ? 'read' : 'load', progress: progress || 0 });
  });
  if (signal && signal.aborted) throw Object.assign(new Error('abgebrochen'), { code: 'aborted' });
  return { lines: r.lines, markup: ocrLinesToMarkup(r.lines), info: { engine: 'tesseract', fallback } };
}
