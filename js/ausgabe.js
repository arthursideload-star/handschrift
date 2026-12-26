// Vom Blatt zur Datei: fehlende Zeichen klären, bevor etwas exportiert wird, und Leinwände sicher in Bilder verwandeln.
//
// Regel: nie still. Was nicht in der eigenen Schrift da ist, steht in der Vorschau blass (Beispielschrift, Striche mit `ghost`),
// und vor dem Export wird einmal gefragt: zeichnen, mit der Beispielschrift ergänzen oder Lücken lassen.
import { composeStrokes } from './ersatz.js';
import { unpackGlyphs } from './schriftformat.js';
import { makeDialog } from './util.js';

// ---------------------------------------------------------------- Beispielschrift (erst laden, wenn etwas fehlt)
let sample = null;
let loading = null;
/** Glyphen der Beispielschrift, falls schon geladen. */
export const sampleGlyphs = () => sample;
/** Laden; ohne Netz und ohne Cache null (dann gibt es eben nur Lücken). */
export function loadSample() {
  loading ||= fetch(new URL('./beispielschrift.json', import.meta.url))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((raw) => (sample = unpackGlyphs(raw)))
    .catch((err) => {
      console.warn('Beispielschrift nicht geladen', err);
      loading = null;
      return null;
    });
  return loading;
}
/** Kann die Beispielschrift dieses Zeichen schreiben? */
export const inSample = (ch) => !!sample && !!(sample[ch]?.length || composeStrokes(ch, (c) => sample[c]?.[0]?.s || null));

// ---------------------------------------------------------------- Rückfrage
const KEY = 'handschrift.luecken'; // 'sample' | 'gaps', nur wenn „Nicht mehr fragen“ angekreuzt war
export function gapChoice() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'sample' || v === 'gaps' ? v : null;
  } catch (_) {
    return null;
  }
}
export function forgetGapChoice() {
  try {
    localStorage.removeItem(KEY);
  } catch (_) {
    /* privater Modus */
  }
}

/** „a b c und 4 weitere“ */
export const listChars = (chars, max = 14) => `${chars.slice(0, max).join('  ')}${chars.length > max ? ` … +${chars.length - max}` : ''}`;

/**
 * Fragen, was mit fehlenden Zeichen passieren soll.
 * @param {{ sampled: string[], unknown: string[] }} m  sampled: gibt es in der Beispielschrift · unknown: kann niemand schreiben
 * @returns {Promise<'sample'|'gaps'|'draw'|null>}  null = Export abgebrochen
 */
export function askGaps({ sampled, unknown }) {
  if (!sampled.length && !unknown.length) return Promise.resolve('sample');
  const known = gapChoice();
  if (known) return Promise.resolve(known);
  return new Promise((resolve) => {
    let answer = null;
    const dlg = makeDialog('gap-dialog', 'Ein paar Zeichen fehlen noch', `
      ${sampled.length ? '<p>In deiner Schrift fehlen:</p><p class="gap-chars" data-list translate="no"></p>' : ''}
      ${unknown.length ? '<p>Diese Zeichen kennt die App nicht, dort bleibt eine Lücke:</p><p class="gap-chars" data-unknown translate="no"></p>' : ''}
      <div class="cloud-choices">
        ${sampled.length ? `<button type="button" class="btn primary" data-v="sample" autofocus>Mit Beispielschrift ergänzen<small>so, wie du es in der Vorschau blass siehst</small></button>
        <button type="button" class="btn" data-v="draw">Fehlende zeichnen</button>` : ''}
        <button type="button" class="btn${sampled.length ? '' : ' primary'}" data-v="gaps">Lücken lassen</button>
      </div>
      <label class="check small"><input type="checkbox" data-keep> Nicht mehr fragen</label>
      <div class="cloud-actions between"><span></span><button type="button" class="link" data-close>Abbrechen</button></div>`);
    if (sampled.length) dlg.querySelector('[data-list]').textContent = listChars(sampled);
    if (unknown.length) dlg.querySelector('[data-unknown]').textContent = listChars(unknown);
    dlg.querySelectorAll('[data-v]').forEach((b) => {
      b.onclick = () => {
        answer = b.dataset.v;
        if (answer !== 'draw' && dlg.querySelector('[data-keep]').checked) {
          try {
            localStorage.setItem(KEY, answer);
          } catch (_) {
            /* privater Modus: dann eben nächstes Mal wieder */
          }
        }
        dlg.close();
      };
    });
    dlg.addEventListener('close', () => resolve(answer));
  });
}

/** Striche für die Datei: Beispielschrift wird zu normaler Tinte ('sample') oder fällt weg ('gaps'). */
export function inkOf(strokes, choice) {
  if (!strokes.some((s) => s.ghost)) return strokes;
  if (choice === 'gaps') return strokes.filter((s) => !s.ghost);
  return strokes.map((s) => {
    if (!s.ghost) return s;
    const o = s.slice();
    if (s.color) o.color = s.color;
    return o;
  });
}

// ---------------------------------------------------------------- Leinwand → Datei
/** Bild aus einer Leinwand; gibt den Speicher sofort wieder frei (iPad: sonst ist bei vielen Seiten Schluss). */
export async function canvasBlob(canvas, type = 'image/png', quality) {
  const blob = await new Promise((ok) => canvas.toBlob(ok, type, quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('Das Bild konnte nicht erstellt werden, wahrscheinlich ist der Speicher voll. Schließ andere Apps oder nimm „PDF“.');
  return blob;
}
export const canvasBytes = async (canvas, type, quality) => new Uint8Array(await (await canvasBlob(canvas, type, quality)).arrayBuffer());
