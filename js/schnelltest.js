// Nach dem Schnelltest (js/editor.js): der Testsatz in der eigenen Schrift, Strich für Strich geschrieben.
import { layoutText } from './layout.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { TEST_TEXT } from './editor.js';

const CARD = { w: 120, h: 52 }; // mm
const PEN = { type: 'ballpoint', color: '#1f2f6b', width: 0.45 };

export function showTestResult({ font, cursive = false, onWrite }) {
  document.getElementById('test-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'test-dialog';
  dlg.className = 'cloud-dialog';
  dlg.innerHTML = `<div class="cloud-form">
      <h2>So sieht deine Schrift aus</h2>
      <div class="inv-card"><canvas role="img" aria-label="${TEST_TEXT}"></canvas></div>
      <p>Gefällt sie dir? Dann zeichne den Rest: erst die Kleinbuchstaben, danach Großbuchstaben, Zahlen und Zeichen. Du kannst jederzeit aufhören und später weitermachen.</p>
      <p class="muted small">Gefällt dir ein Buchstabe nicht? Tipp ihn in der Übersicht an, lösch ihn und schreib ihn neu.</p>
      <div class="cloud-actions"><button type="button" class="btn primary" data-more>Weiter zeichnen</button><button type="button" class="btn" data-write>Schon mal schreiben</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-more]').onclick = () => dlg.close();
  dlg.querySelector('[data-write]').onclick = () => {
    dlg.close();
    onWrite?.();
  };

  const canvas = dlg.querySelector('canvas');
  const geo = paperGeometry('liniert-weit', CARD, 0, 10);
  const page = layoutText(TEST_TEXT, { version: 1, glyphs: font.glyphs, ...(cursive ? { cursive: font } : {}) }, {
    page: CARD, geo, capHeight: geo.spacing * 0.66, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 5, cursive,
  }).pages[0];
  const ops = paperOps('liniert-weit', 'weiss', CARD, 0, 10);
  const paint = (n) => renderPage(canvas, { ...page, strokes: page.strokes.slice(0, n) }, ops, PEN, CARD, 9);
  const all = page.strokes.length;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(all);
  const t0 = performance.now();
  const step = (now) => {
    const n = Math.min(all, Math.max(0, Math.floor(((now - t0 - 250) / 2200) * all)));
    paint(n);
    if (n < all && dlg.isConnected) requestAnimationFrame(step);
  };
  paint(0);
  requestAnimationFrame(step);
}
