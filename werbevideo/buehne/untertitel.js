// Untertitel wie in MASKOTTCHEN.md verlangt: fette Großbuchstaben, weiß mit dunkler Kontur,
// das gerade gesprochene Wort in Gelb. Ganze Zeile erscheint mit dem ersten Wort.
import { clamp, easeOutBack, easeOutCubic, prog } from './werkzeug.js';

const GELB = '#f5c542';
const KONTUR = '#0a0d15';

/**
 * cues: [{ t0, t1, worte: [{ w, t }] }]  (t = Einsatz des Wortes, Sekunden)
 * o: { x, y (Mitte der Box), maxBreite, groesse }
 */
export function macheUntertitel(ctx, cues, o = {}) {
  const X = o.x ?? 540;
  const Y = o.y ?? 360;
  const maxB = o.maxBreite ?? 920;
  const G = o.groesse ?? 100;
  const font = (g) => `900 ${g}px "Inter Display", Inter, sans-serif`;

  // Zeilen vorab umbrechen und messen
  const fertig = cues.map((c) => {
    let g = c.groesse ?? G;
    let zeilen;
    for (let tries = 0; tries < 12; tries++) {
      ctx.font = font(g);
      ctx.letterSpacing = `${-g * 0.02}px`;
      const space = ctx.measureText(' ').width;
      zeilen = [];
      let cur = [];
      let w = 0;
      let ok = true;
      for (const wd of c.worte) {
        const ww = ctx.measureText(wd.w).width;
        if (ww > maxB) ok = false;
        if (cur.length && w + space + ww > maxB) {
          zeilen.push({ worte: cur, w });
          cur = [];
          w = 0;
        }
        wd.breite = ww;
        w += (cur.length ? space : 0) + ww;
        cur.push(wd);
      }
      if (cur.length) zeilen.push({ worte: cur, w });
      if (ok && zeilen.length <= 2) break;
      g *= 0.92;
    }
    ctx.font = font(g);
    const space = ctx.measureText(' ').width;
    ctx.letterSpacing = '0px';
    return { ...c, g, zeilen, space };
  });

  return function zeichne(t) {
    for (const c of fertig) {
      if (t < c.t0 - 0.001 || t > c.t1 + 0.12) continue;
      const kIn = easeOutBack(clamp((t - c.t0) / 0.16), 2.2);
      const kOut = 1 - easeOutCubic(prog(t, c.t1, c.t1 + 0.12));
      const alpha = clamp((t - c.t0) / 0.06) * kOut;
      if (alpha <= 0) continue;
      const g = c.g;
      const lh = g * 1.08;
      const h = c.zeilen.length * lh;
      ctx.save();
      ctx.translate(X, Y);
      const sc = 0.82 + 0.18 * kIn;
      ctx.scale(sc, sc);
      ctx.globalAlpha = alpha;
      ctx.font = font(g);
      ctx.letterSpacing = `${-g * 0.02}px`;
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      // aktives Wort: das letzte, dessen Einsatz erreicht ist
      let aktiv = null;
      for (const z of c.zeilen) for (const wd of z.worte) if (t >= wd.t) aktiv = wd;
      c.zeilen.forEach((z, zi) => {
        let x = -z.w / 2;
        const y = -h / 2 + zi * lh + g * 0.86;
        for (const wd of z.worte) {
          const an = wd === aktiv;
          const bump = an ? 1 + 0.1 * Math.sin(Math.PI * clamp((t - wd.t) / 0.16)) : 1;
          const cx = x + wd.breite / 2;
          ctx.save();
          ctx.translate(cx, y - g * 0.35);
          ctx.scale(bump, bump);
          ctx.translate(-cx, -(y - g * 0.35));
          // harter Schatten, dann Kontur, dann Füllung
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.strokeStyle = 'rgba(0,0,0,0.55)';
          ctx.lineWidth = g * 0.2;
          ctx.strokeText(wd.w, x + g * 0.03, y + g * 0.07);
          ctx.strokeStyle = KONTUR;
          ctx.lineWidth = g * 0.17;
          ctx.strokeText(wd.w, x, y);
          ctx.fillStyle = an ? GELB : '#ffffff';
          ctx.fillText(wd.w, x, y);
          ctx.restore();
          x += wd.breite + c.space;
        }
      });
      ctx.restore();
    }
  };
}
