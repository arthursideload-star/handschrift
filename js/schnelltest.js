// Nach dem Schnelltest (js/editor.js): der Testsatz in der eigenen Schrift, Strich für Strich geschrieben.
import { layoutText } from './layout.js';
import { paperGeometry, paperOps } from './paper.js';
import { renderPage } from './render.js';
import { TEST_TEXT } from './editor.js';

const CARD = { w: 120, h: 52 }; // mm
const PEN = { type: 'ballpoint', color: '#1f2f6b', width: 0.45 };

const DONE_TEXT = 'Hallo! Das ist jetzt meine Schrift. Text rein, Handschrift raus.';
const SMALL_TEXT = 'franz jagt im taxi quer durch bayern'; // alle Kleinbuchstaben

export function showTestResult({ font, cursive = false, onWrite }) {
  const dlg = dialog(`<h2 id="test-title">So sieht deine Schrift aus</h2>
      <div class="inv-card"><canvas role="img" aria-label="${TEST_TEXT}"></canvas></div>
      <p>Gefällt sie dir? Dann schreib gleich deinen ersten Text. Was noch fehlt, steht in der Vorschau blass in einer Beispielschrift.</p>
      <p class="muted small">Den Rest zeichnest du, wann du willst: erst die häufigen Zeichen, dann die seltenen. Gefällt dir ein Buchstabe nicht, tipp ihn in der Übersicht an, lösch ihn und schreib ihn neu.</p>
      <div class="cloud-actions"><button type="button" class="btn primary" data-write>Ersten Text schreiben</button><button type="button" class="btn" data-more>Weiter zeichnen</button></div>`);
  dlg.querySelector('[data-more]').onclick = () => dlg.close();
  dlg.querySelector('[data-write]').onclick = () => (dlg.close(), onWrite?.());
  writeSample(dlg, TEST_TEXT, { version: 1, glyphs: font.glyphs, ...(cursive ? { cursive: font } : {}) }, cursive);
}

/** Alle Kleinbuchstaben (step 'klein') oder alle Zeichen (step 'alle') sind gezeichnet. */
export function showFontDone({ step, font, print, cursive = false, onText, onSheet, onGoodnotes }) {
  const all = step === 'alle';
  const text = all ? DONE_TEXT : SMALL_TEXT;
  const dlg = dialog(`${all ? '<img class="done-zack" src="img/maskottchen/zack-jubeln.svg" alt="" width="112" height="112">' : ''}
      <h2 id="test-title"${all ? ' class="done-title"' : ''}>${all ? 'Deine Schrift ist fertig!' : 'Alle Kleinbuchstaben sind da'}</h2>
      <p>${all ? 'Jetzt der erste Text. Was willst du schreiben?' : 'Das reicht schon für einen Text. Was noch fehlt, steht in der Vorschau blass in einer Beispielschrift.'}</p>
      <div class="inv-card"><canvas role="img" aria-label="${text}"></canvas></div>
      <button type="button" class="btn primary big" data-text>${all ? 'Text einfügen' : 'Text schreiben'}</button>
      ${all ? '<div class="done-more"><button type="button" class="btn" data-sheet>Arbeitsblatt laden</button><button type="button" class="btn" data-gn>In GoodNotes öffnen</button></div>' : ''}
      <button type="button" class="link done-stay" data-more>${all ? 'Weiter an der Schrift arbeiten' : 'Weiter zeichnen'}</button>`);
  const go = (sel, fn) => {
    const b = dlg.querySelector(sel);
    if (b) b.onclick = () => (dlg.close(), fn?.());
  };
  go('[data-text]', onText);
  go('[data-sheet]', onSheet);
  go('[data-gn]', onGoodnotes);
  go('[data-more]');
  writeSample(dlg, text, { version: 1, glyphs: cursive ? print : font.glyphs, ...(cursive ? { cursive: font } : {}) }, cursive);
}

function dialog(html) {
  document.getElementById('test-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'test-dialog';
  dlg.className = 'cloud-dialog';
  dlg.setAttribute('aria-labelledby', 'test-title');
  dlg.innerHTML = `<div class="cloud-form">${html}</div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  return dlg;
}

/** Schreibt den Satz Strich für Strich auf das Blatt im Dialog. */
function writeSample(dlg, text, font, cursive) {
  const canvas = dlg.querySelector('canvas');
  const geo = paperGeometry('liniert-weit', CARD, 0, 10);
  const lay = (h) => layoutText(text, font, {
    page: { ...CARD, h }, geo, capHeight: geo.spacing * 0.66, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 5, cursive,
  }).pages;
  const card = { ...CARD };
  while (lay(card.h).length > 1 && card.h < 120) card.h += geo.spacing; // breite Schrift: Blatt wächst mit, nichts fällt weg
  const page = lay(card.h)[0];
  const ops = paperOps('liniert-weit', 'weiss', card, 0, 10);
  const paint = (n) => renderPage(canvas, { ...page, strokes: page.strokes.slice(0, n) }, ops, PEN, card, 9);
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
