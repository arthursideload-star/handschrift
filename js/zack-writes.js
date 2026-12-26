// „Zack schreibt den Text“: Wird ein längerer Text eingefügt, entsteht die erste Seite der Vorschau Strich für Strich,
// und Zack läuft mit der Spitze über das Blatt (js/zack-companion.js führt ihn dazu).
//
// Ablauf:   prepareWrite(canvas, res)  → leert die Seite bis aufs Papier, liefert den Startpunkt der Spitze
//           w.start({ ms, onTip })      → zeichnet die Striche der Reihe nach, meldet die Spitze (Bildschirm-Koordinaten)
//           w.finish()                  → zeichnet die Seite zum Schluss ganz normal (renderPage) – das Ergebnis ist also
//                                          Pixel für Pixel dasselbe wie ohne Animation
// Abbruch:  Klick, Taste, Tippen (siehe start) oder cancel() – dann sofort fertig.
import { drawPaper, drawStrokes, renderPage } from './render.js';

const count = (s) => Math.floor(s.length / 3);
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2);

/** Wie lange das Schreiben dauert: kurze Texte gehen schnell, lange werden nicht ewig (1,3 bis 3,2 Sekunden). */
export const writeMs = (chars) => Math.min(1100, Math.max(600, 500 + chars * 2));

export function prepareWrite(canvas, res) {
  const page = res?.pages?.[0];
  const strokes = page?.strokes;
  if (!canvas?.isConnected || !strokes?.length) return null;
  const total = strokes.reduce((n, s) => n + count(s), 0);
  if (total < 20) return null;
  const scale = canvas.width / res.page.w;
  const ctx = canvas.getContext('2d');
  let state = 'ready'; // ready → running → done
  let stopRun = null;

  const toClient = (x, y) => {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (x / res.page.w) * r.width, y: r.top + (y / res.page.h) * r.height };
  };
  const startPt = toClient(strokes[0][0], strokes[0][1]);

  drawPaper(ctx, res.paper, scale); // erst mal leeres Blatt

  const api = {
    first: startPt,
    get state() { return state; },
    /** Schreibt los. Gibt ein Versprechen zurück: true = zu Ende geschrieben, false = abgebrochen. Die Seite ist danach fertig gezeichnet. */
    start({ ms = 2000, onTip = () => {} } = {}) {
      if (state !== 'ready') return Promise.resolve(false);
      state = 'running';
      return new Promise((resolve) => {
        let drawn = 0; // Punkte, die schon gezeichnet sind
        let si = 0; // erster noch nicht ganz gezeichneter Strich
        let before = 0; // Punkte in den Strichen vor si
        const t0 = performance.now();
        let raf = 0;
        let ended = false;
        const end = (completed, draw = true) => {
          if (ended) return;
          ended = true;
          cancelAnimationFrame(raf);
          for (const ev of ['pointerdown', 'keydown', 'touchstart']) removeEventListener(ev, abort, true);
          state = 'done';
          if (draw && canvas.isConnected) renderPage(canvas, page, res.paper, res.pen, res.page, scale);
          resolve(completed);
        };
        const abort = () => end(false);
        for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, abort, { capture: true, passive: true });
        stopRun = () => end(false, false);

        const step = (t) => {
          if (ended) return;
          if (!canvas.isConnected) { end(false, false); return; }
          const k = Math.min(1, (t - t0) / ms);
          const want = Math.floor(total * ease(k));
          if (want > drawn) {
            const chunk = [];
            let last = null;
            // Striche ab si bis zum Punkt `want`
            let acc = before;
            for (let i = si; i < strokes.length && acc < want; i++) {
              const s = strokes[i];
              const n = count(s);
              const upto = Math.min(n, want - acc);
              const part = upto === n ? s : s.slice(0, upto * 3);
              if (part !== s) (part.color = s.color), (part.ghost = s.ghost);
              chunk.push(part);
              last = [s[(upto - 1) * 3], s[(upto - 1) * 3 + 1]];
              if (upto === n) { si = i + 1; before = acc + n; }
              acc += n;
            }
            if (chunk.length) drawStrokes(ctx, chunk, res.pen, scale);
            drawn = want;
            if (last) { const p = toClient(last[0], last[1]); onTip(p.x, p.y, k); }
          }
          if (k >= 1) end(true);
          else raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      });
    },
    /** Seite ganz zeichnen (falls start nie lief) – tut nichts, wenn schon fertig. */
    finish() {
      if (state === 'done') return;
      stopRun?.();
      state = 'done';
      if (canvas.isConnected) renderPage(canvas, page, res.paper, res.pen, res.page, scale);
    },
    /** Abbrechen, ohne zu zeichnen (die Seite wurde inzwischen neu gerendert). */
    cancel() {
      if (state === 'done') return;
      stopRun?.();
      state = 'done';
    },
  };
  return api;
}
