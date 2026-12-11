// Foto → Handschrift, Erkennung auf dem Gerät: liest das entzerrte, aufbereitete Tafelbild ohne Server und ohne
// laufende Kosten.
//
//   1. PaddleOCR PP-OCRv6 (local-ocr.js): Textzeilen finden und lesen – auch Kreide-Handschrift, Ziffern und viele
//      Formelzeichen; unsichere Zeilen liest ein zweiter, genauerer Erkenner noch einmal (beide Lesungen gemittelt). Modelle werden einmalig
//      geladen (~85 MB) und im Browser gespeichert.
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
 * Dasselbe, wenn der zweite Erkenner mitgelesen hat: beide Ausgaben werden gemittelt (paddle-ocr.js mergeReadings), und
 * wo die Erkenner uneins sind, liegt die Sicherheit niedriger – die Schwelle ist deshalb neu gemessen (39 Tafelfotos,
 * Entwicklungs-/Kontrollsatz × Ecken von Hand/automatisch). Unmarkiert falsch oder erfunden blieben bei 60: 48/42/21/38
 * Wörter, bei 70: 31/24/13/24 – weniger als mit nur dem schnellen Erkenner und 75 (35/31/17/27). Bei 70 sind 77–85 %
 * der Fehler markiert, aber auch 30–35 % der richtigen Wörter (bei 60: 16–21 %). Lieber eine Stelle mehr prüfen.
 */
export const PADDLE_UNSURE_BELOW_MIXED = 70;

/**
 * Mittlere Zeichensicherheit (0–100), unter der ein Wort nicht ausgegeben, sondern als unleserlich [?] markiert wird:
 * solche Lesungen waren an den Tafelfotos fast immer falsch (meist Kreidereste, Striche oder Zeichnungen, die wie
 * Buchstaben aussehen). „Lieber eine unleserliche Stelle markieren, als einen falschen Inhalt zu produzieren.“
 */
export const PADDLE_ILLEGIBLE_BELOW = 50;

/**
 * Welches Bild PaddleOCR bekommt: das nur entzerrte Foto (processBoard mit keepRaw). An den 18 echten Tafelfotos
 * war der Zeichenfehler darauf im Mittel 25,2 % gegenüber 28,8 % auf dem aufbereiteten und 34,7 % auf dem
 * Graustufenbild; Zeilen aus beiden zusammenführen brachte nichts (25,8 %) und kostet doppelte Zeit.
 */
const paddleImage = (proc) => proc.rawCanvas || proc.canvas;

/**
 * Zweiter Versuch, wenn der erste abstürzt oder beim Rechnen scheitert – meist zu wenig Arbeitsspeicher (ältere
 * iPhones): frischer Worker, nur der schnelle Erkenner (ohne den zweiten, ~110 MB weniger) und Detektor-Eingabe
 * höchstens 1024 statt 1600 Pixel (Detektor-Speicher für ein 4:3-Tafelfoto ca. +140 statt +270–340 MB). Immer noch
 * weit besser als der Ersatzweg Tesseract (92,7 % Zeichenfehler).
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
 *   reduced?: string, ms?: object, second?: {lines:number, used:number}|null, secondMissing?: string } }>}
 *   reduced = Fehlercode des ersten Versuchs, wenn mit kleinerer Eingabe gelesen wurde; secondMissing = Grund, wenn der
 *   zweite, genauere Erkenner nicht mitlesen konnte (Laden/Start gescheitert)
 */
export async function readBoard(proc, { onProgress, signal, engine = 'auto' } = {}, deps = DEPS) {
  let fallback = '';
  const aborted = (err) => (err && err.code === 'aborted') || (signal && signal.aborted);
  if (engine !== 'tesseract') {
    if (!deps.supported()) fallback = 'unsupported';
    else {
      const read = (maxSide, lite) => deps.readLocal(paddleImage(proc), { signal, maxSide, lite, dark: !!proc.dark, onProgress: (p) => onProgress && onProgress({ engine: 'paddle', ...p }) });
      try {
        let r, reduced;
        try {
          r = await read(undefined, false);
        } catch (err) {
          // Laden gescheitert (offline …) oder nicht unterstützt: ein zweiter Versuch hilft nicht
          if (aborted(err) || (err.code !== 'crash' && err.code !== 'failed')) throw err;
          deps.restart(); // frischer Worker = frischer Speicher
          reduced = err.code;
          r = await read(PADDLE_LOW_MEMORY_SIDE, true);
        }
        const lines = r.lines || [];
        const info = { engine: 'paddle', ms: r.ms, ...(reduced ? { reduced } : {}), ...(r.second !== undefined ? { second: r.second } : {}), ...(r.rec2Error ? { secondMissing: r.rec2Error } : {}) };
        const mixed = !!(r.second && r.second.lines > 0); // zweiter Erkenner hat gelesen → gemittelte Sicherheiten
        const unsureBelow = mixed ? PADDLE_UNSURE_BELOW_MIXED : PADDLE_UNSURE_BELOW;
        return { lines, markup: ocrLinesToMarkup(lines, { unsureBelow, illegibleBelow: PADDLE_ILLEGIBLE_BELOW }), info };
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
