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
import { readBoardLocal, localOcrSupported, stopWorker } from './local-ocr.js';
import { recognizeCanvas } from './ocr.js';
import { ocrLinesToMarkup } from './board-doc.js';
import { ocrCanvasFrom } from './board-image.js';

/**
 * Wort-Sicherheit (schwächstes Zeichen, 0–100), unter der ein Wort als unsicher markiert wird. Gemessen an den echten
 * Tafelfotos (tests/tafel-real, 395 zuordenbare Wörter): bei 60 sind 64 % der falsch gelesenen Wörter markiert und
 * 15 % der richtigen, bei 75 dann 80 % bzw. 20 %, bei 90 dann 92 % bzw. 40 %. Lieber eine Stelle mehr prüfen als
 * einen Fehler übersehen – aber nicht so viele Markierungen, dass man sie ungelesen „alle übernimmt“.
 */
export const PADDLE_UNSURE_BELOW = 75;

/**
 * Welches Bild PaddleOCR bekommt: das nur entzerrte Foto (processBoard mit keepRaw). An den 18 echten Tafelfotos
 * war der Zeichenfehler darauf im Mittel 25,2 % gegenüber 28,8 % auf dem aufbereiteten und 34,7 % auf dem
 * Graustufenbild; Zeilen aus beiden zusammenführen brachte nichts (25,8 %) und kostet doppelte Zeit.
 */
const paddleImage = (proc) => proc.rawCanvas || proc.canvas;

/**
 * Zweiter Versuch, wenn der erste abstürzt oder beim Rechnen scheitert – meist zu wenig Arbeitsspeicher (ältere
 * iPhones): frischer Worker und Detektor-Eingabe höchstens 1024 statt 1600 Pixel. Gemessen: Detektor-Speicher für ein
 * 4:3-Tafelfoto ca. +140 statt +270–340 MB; Zeichenfehler an den 18 Tafelfotos 27,9 % statt 25,2 % – immer noch weit
 * besser als der Ersatzweg Tesseract (92,7 %).
 */
export const PADDLE_LOW_MEMORY_SIDE = 1024;

const DEPS = { readLocal: readBoardLocal, supported: localOcrSupported, restart: stopWorker, tesseract: recognizeCanvas };

/**
 * Tafelbild auf dem Gerät lesen.
 * @param {{ canvas: HTMLCanvasElement, rawCanvas?: HTMLCanvasElement|null, ocrCanvas?: HTMLCanvasElement|null, dark: boolean }} proc
 *   Ergebnis von processBoard (keepRaw: true); das Graustufenbild für den Ersatzweg entsteht nur, wenn er gebraucht wird
 * @param {{ onProgress?: (p: { engine: 'paddle'|'tesseract', phase: 'load'|'init'|'read', loaded?: number, total?: number,
 *   cached?: boolean, progress?: number }) => void, signal?: AbortSignal, engine?: 'auto'|'paddle'|'tesseract' }} [o]
 * @param {typeof DEPS} [deps]  nur für Tests austauschbar
 * @returns {Promise<{ lines: object[], markup: string, info: { engine: 'paddle'|'tesseract', fallback?: string,
 *   reduced?: string, ms?: object } }>}  reduced = Fehlercode des ersten Versuchs, wenn mit kleinerer Eingabe gelesen wurde
 */
export async function readBoard(proc, { onProgress, signal, engine = 'auto' } = {}, deps = DEPS) {
  let fallback = '';
  const aborted = (err) => (err && err.code === 'aborted') || (signal && signal.aborted);
  if (engine !== 'tesseract') {
    if (!deps.supported()) fallback = 'unsupported';
    else {
      const read = (maxSide) => deps.readLocal(paddleImage(proc), { signal, maxSide, onProgress: (p) => onProgress && onProgress({ engine: 'paddle', ...p }) });
      try {
        let r, reduced;
        try {
          r = await read(undefined);
        } catch (err) {
          // Laden gescheitert (offline …) oder nicht unterstützt: ein zweiter Versuch hilft nicht
          if (aborted(err) || (err.code !== 'crash' && err.code !== 'failed')) throw err;
          deps.restart(); // frischer Worker = frischer Speicher
          reduced = err.code;
          r = await read(PADDLE_LOW_MEMORY_SIDE);
        }
        const lines = r.lines || [];
        return { lines, markup: ocrLinesToMarkup(lines, { unsureBelow: PADDLE_UNSURE_BELOW }), info: { engine: 'paddle', ms: r.ms, ...(reduced ? { reduced } : {}) } };
      } catch (err) {
        if (aborted(err) || engine === 'paddle') throw err;
        fallback = err.code || 'failed';
      }
    }
  }
  if (signal && signal.aborted) throw Object.assign(new Error('abgebrochen'), { code: 'aborted' });
  const r = await deps.tesseract(proc.ocrCanvas || ocrCanvasFrom(proc.canvas, proc.dark), ({ status, progress }) => {
    if (!onProgress) return;
    onProgress({ engine: 'tesseract', phase: /recogni/i.test(status || '') ? 'read' : 'load', progress: progress || 0 });
  });
  if (signal && signal.aborted) throw Object.assign(new Error('abgebrochen'), { code: 'aborted' });
  return { lines: r.lines, markup: ocrLinesToMarkup(r.lines), info: { engine: 'tesseract', fallback } };
}
