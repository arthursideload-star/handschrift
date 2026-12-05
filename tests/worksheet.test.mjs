import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupLines, detectAnchors, computeRegions, parseAnswers, matchAnswers, findRulesInGray, isWriteLine, layoutAnswer, fallbackRegion } from '../js/worksheet.js';

// Hilfsfunktion: eine Zeile als Textstück(e) auf dem Blatt (A4: 595 × 842 pt)
const item = (str, x0, y0, w = str.length * 5.2, h = 11) => ({ str, x0, y0, x1: x0 + w, y1: y0 + h });
const sheet = () => {
  const items = [
    item('Arbeitsblatt Geschichte – Französische Revolution', 60, 50, 300, 16),
    item('1.', 60, 120), item('Wann begann die Französische Revolution?', 78, 120),
    // Platz für die Antwort: y 135 … 230
    item('2.', 60, 240), item('Nenne drei Ursachen der Revolution.', 78, 240),
    item('Denke dabei an Steuern, Hunger und Stände.', 78, 253),
    // Platz y 266 … 380
    item('3.', 60, 390), item('Beantworte die Fragen:', 78, 390),
    item('a) Wer war Robespierre?', 78, 410),
    item('b) Was bedeutet „Menschenrechte“?', 78, 470),
    item('Seite 1', 280, 800),
  ];
  return { wPt: 595, hPt: 842, lines: groupLines(items) };
};

test('Zeilen werden zusammengesetzt (Nummer + Text in einer Zeile)', () => {
  const p = sheet();
  assert.ok(p.lines.some((l) => l.text === '1. Wann begann die Französische Revolution?'));
});

test('Aufgaben 1, 2, 3, 3a, 3b werden gefunden – Text mit Zahlen nicht', () => {
  const p = sheet();
  const a = detectAnchors([p]);
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3', '3a', '3b']);
  assert.ok(a[0].textX >= 70 && a[0].textX <= 90, `textX ${a[0].textX}`);
});

test('Zahl am Zeilenanfang im Fließtext zählt nicht (falsche Reihenfolge)', () => {
  const items = [item('1. Aufgabe eins', 60, 100), item('1789. Das Jahr der Revolution', 60, 200), item('7. Noch ein Satz', 60, 300)];
  const a = detectAnchors([{ wPt: 595, lines: groupLines(items) }]);
  assert.deepEqual(a.map((x) => x.id), ['1']);
});

test('„Aufgabe 2:“ als Anker', () => {
  const items = [item('Aufgabe 1: Lies den Text', 60, 100), item('Aufgabe 2: Fasse zusammen', 60, 200), item('Aufgabe 3', 60, 300)];
  const a = detectAnchors([{ wPt: 595, lines: groupLines(items) }]);
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
});

test('Platz unter der Frage: ab Ende des Fragetexts bis zur nächsten Aufgabe', () => {
  const p = sheet();
  const anchors = detectAnchors([p]).map((x) => ({ ...x }));
  const reg = computeRegions(p, anchors);
  const r1 = reg.find((r) => r.id === '1');
  assert.ok(r1.y0 > 125 && r1.y0 < 140, `y0 ${r1.y0}`);
  assert.ok(r1.y1 > 230 && r1.y1 < 240, `y1 ${r1.y1}`);
  const r2 = reg.find((r) => r.id === '2');
  assert.ok(r2.y0 > 260 && r2.y0 < 270, 'Frage über zwei Zeilen: Antwort erst darunter');
  const r3a = reg.find((r) => r.id === '3a');
  assert.ok(r3a.y1 < 470, '3a endet vor 3b');
});

test('Schreiblinien aus Unterstrichen: Antwort sitzt auf den Linien', () => {
  const items = [
    item('1. Was ist 2+2?', 60, 100),
    item('_______________________________', 78, 140, 300), item('_______________________________', 78, 170, 300), item('_______________________________', 78, 200, 300),
    item('2. Und 3+3?', 60, 260),
  ];
  const p = { wPt: 595, hPt: 842, lines: groupLines(items) };
  const reg = computeRegions(p, detectAnchors([p]));
  const r = reg.find((x) => x.id === '1');
  assert.equal(r.baselines.length, 3);
  assert.ok(Math.abs(r.spacing - 30) < 1.5);
  assert.ok(isWriteLine('_____ ____'));
});

test('Antworten zerlegen: 1., Aufgabe 2:, a)/b) und Markdown', () => {
  const txt = ['**Aufgabe 1**', '1789 begann die Revolution.', '', '## 2. Ursachen', '- Steuern', '- Hunger', '', '3.', 'a) Anwalt und Politiker', 'b) Rechte aller Menschen'].join('\n');
  const known = new Set(['1', '2', '3', '3a', '3b']);
  const a = parseAnswers(txt, { known });
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3a', '3b']);
  assert.equal(a[0].text, '1789 begann die Revolution.');
  assert.match(a[1].text, /Steuern\n- Hunger/);
});

test('Mit „Aufgabe N“-Überschriften sind nummerierte Zeilen darunter Inhalt', () => {
  const txt = ['Aufgabe 1: Gründe', '1. Hunger', '2. Steuern', '3. Schulden', 'Aufgabe 2: Folgen', 'Menschenrechte'].join('\n');
  const a = parseAnswers(txt, { known: new Set(['1', '2']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2']);
  assert.match(a[0].text, /1\. Hunger\n2\. Steuern\n3\. Schulden/);
  assert.equal(a[1].text, 'Folgen\nMenschenrechte'); // Text hinter „Aufgabe 2:“ gehört zur Antwort
});

test('Einfache Nummern: nur bekannte, aufsteigende IDs starten eine Antwort', () => {
  const txt = ['1. Berlin', '2. Paris', '3. Rom', '17. Das gehört zu Rom'].join('\n');
  const a = parseAnswers(txt, { known: new Set(['1', '2', '3']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
  assert.match(a[2].text, /Rom\n17\. Das gehört zu Rom/);
});

test('Zuordnen: Teilantwort ohne eigene Zeile, nicht zugeordnete Reste', () => {
  const answers = [{ id: '1', text: 'A' }, { id: '2b', text: 'B' }, { id: '9', text: 'Z' }];
  const m = matchAnswers(answers, ['1', '2']);
  assert.equal(m.placed.get('1'), 'A');
  assert.equal(m.placed.get('2'), 'b) B');
  assert.deepEqual(m.unmatched.map((x) => x.id), ['9']);
});

test('Linien im Bild werden erkannt, Flächen nicht', () => {
  const W = 200, H = 120, g = new Uint8Array(W * H).fill(255);
  for (let x = 10; x < 190; x++) g[40 * W + x] = 20; // Linie
  for (let y = 80; y < 100; y++) for (let x = 10; x < 190; x++) g[y * W + x] = 30; // dicke Fläche
  for (let x = 10; x < 50; x++) g[10 * W + x] = 0; // zu kurz
  assert.deepEqual(findRulesInGray(g, W, H), [40]);
});

test('Handschrift wird in die Region gesetzt (Striche liegen darin, Zeilenumbruch)', () => {
  const glyphs = {};
  for (const ch of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?') glyphs[ch] = [{ s: [[0, 0, 0.5, 0.4, -0.5, 0.5, 0.4, 0, 0.5]] }];
  const font = { version: 1, glyphs };
  const region = { id: '1', x: 85, right: 540, y0: 135, y1: 230, qBottom: 135, baselines: null, spacing: null };
  const o = { font, size: 1, messiness: 0.2, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 7, cursive: false, stripMd: true, pageHmm: 297, pageWmm: 210 };
  const r = layoutAnswer(region, 'Die Revolution begann im Jahr 1789 mit dem Sturm auf die Bastille und veränderte Frankreich.', o);
  assert.ok(r.strokes.length > 10);
  const mm = (v) => v / (72 / 25.4);
  assert.ok(r.bb.y0 >= mm(region.y0) - 3, 'beginnt unter der Frage');
  assert.ok(r.bb.x1 <= mm(region.right) + 2, 'bleibt im rechten Rand');
  assert.equal(r.overflow, false);
  // zu wenig Platz → verkleinern, danach als Überlauf markieren
  const tiny = { ...region, y1: region.y0 + 8 };
  assert.equal(layoutAnswer(tiny, 'Sehr lang '.repeat(60), o).overflow, true);
});

test('Fallback ohne Aufgaben: unter dem letzten Text', () => {
  const p = sheet();
  const r = fallbackRegion(p);
  assert.ok(r.y0 > 480 && r.y1 > r.y0);
});

test('„3a)“, „3b)“ nacheinander beschriftet', () => {
  const items = [item('1. Eins', 60, 100), item('2. Zwei', 60, 200), item('3a) Drei a', 60, 300), item('3b) Drei b', 60, 400), item('4. Vier', 60, 500)];
  const a = detectAnchors([{ wPt: 595, lines: groupLines(items) }]);
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3a', '3b', '4']);
});

test('Foto: falsch gelesene Ziffer in der Anker-Spalte wird mit der fehlenden Nummer ergänzt', () => {
  const items = [item('4. Wann begann die Revolution?', 60, 100), item('2. Nenne drei Ursachen', 60, 300), item('3. Beantworte', 60, 500), item('Danach kommt Text', 60, 700)];
  const a = detectAnchors([{ wPt: 595, lines: groupLines(items) }]);
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
  // hinter der letzten Aufgabe wird nichts erfunden
  const b = detectAnchors([{ wPt: 595, lines: groupLines([item('1. A', 60, 100), item('2. B', 60, 300), item('7. Quelle: Buch', 60, 500)]) }]);
  assert.deepEqual(b.map((x) => x.id), ['1', '2']);
});

// ---------------------------------------------------------------- Fehlerbehebungen
const pageOf = (strs, y = 100) => ({ wPt: 595, hPt: 842, lines: groupLines(strs.map((s, i) => item(s, 60, y + i * 100))) });

test('Nummerierte Liste in einer Antwort bleibt in dieser Antwort', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const known = new Set(['1', '2', '3']);
  const a = parseAnswers('1. Das Jahr 1789.\n2. Ursachen:\n1. Steuern\n2. Hunger\n3. Adel\n3. Ende', { known });
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
  assert.match(a[1].text, /1\. Steuern\n2\. Hunger\n3\. Adel/);
});

test('Unbekannte Antwort-Nummer bekommt einen eigenen Block statt angeklebt zu werden', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const a = parseAnswers('1. eins\n2. zwei\n3. drei', { known: new Set(['1', '2']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
  const { placed, unmatched } = matchAnswers(a, ['1', '2']);
  assert.equal(placed.get('2'), 'zwei');
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0].after, '2');
});

test('Nicht passender Text kommt unter die vorherige zugeordnete Aufgabe', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const { unmatched } = matchAnswers([{ id: '1', text: 'a' }, { id: '7', text: 'x' }, { id: '2', text: 'b' }], ['1', '2']);
  assert.equal(unmatched[0].after, '1');
});

test('Datum „3. Mai 1789“ ist keine Aufgabe (Blatt und Antwort)', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const p = pageOf(['1. Erste Frage', '3. Mai 1789 begann etwas', '2. Zweite Frage']);
  assert.deepEqual(detectAnchors([p]).map((x) => x.id), ['1', '2']);
  for (const mo of ['Januar', 'Februar', 'März', 'April', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']) {
    assert.deepEqual(detectAnchors([pageOf(['1. Frage', `2. ${mo} war kalt`, '2. Echte'])]).map((x) => x.id), ['1', '2'], mo);
  }
  const a = parseAnswers('1. eins\n3. Mai 1789 war es.\n2. zwei', { known: new Set(['1', '2', '3']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2']);
});

test('Wörter wie „Es.“ werden nicht als fehlende Aufgabennummer ergänzt', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const p = pageOf(['1. Frage eins', 'Es. war einmal', '3. Frage drei']);
  assert.deepEqual(detectAnchors([p]).map((x) => x.id), ['1', '3']);
  const q = pageOf(['1. Frage eins', 'l. Frage zwei', '3. Frage drei']);
  assert.deepEqual(detectAnchors([q]).map((x) => x.id), ['1', '2', '3']);
});

test('Römische Ziffern I.–XX. werden erkannt', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const p = pageOf(['I. Erste', 'II. Zweite', 'III. Dritte', 'IV. Vierte']);
  assert.deepEqual(detectAnchors([p]).map((x) => x.id), ['1', '2', '3', '4']);
  const a = parseAnswers('I. eins\nII. zwei', { known: new Set(['1', '2']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2']);
});

test('Nummerierung beginnt auf Seite 2 neu: eigener Namensraum', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const a = detectAnchors([pageOf(['1. A', '2. B']), pageOf(['1. C', '2. D'])]);
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '1@2', '2@2']);
  const ans = parseAnswers('1. a\n2. b\n1. c\n2. d', { known: new Set(['1', '2']), cycleEnd: 2 });
  assert.deepEqual(ans.map((x) => x.id), ['1', '2', '1', '2']);
  const { placed } = matchAnswers(ans, a.map((x) => x.id));
  assert.equal(placed.get('1@2'), 'c');
  assert.equal(placed.get('2@2'), 'd');
  assert.equal(placed.get('1'), 'a');
});

import { looksLikeBoard, HEIC_MESSAGE } from '../js/ocr.js';
const histOf = (parts) => {
  const h = new Uint32Array(256);
  for (const [v, n] of parts) h[v] += n;
  return { hist: h, total: parts.reduce((a, [, n]) => a + n, 0) };
};

test('Tafel-Erkennung: dunkler Grund + helle Kreide ja, weißes Blatt auf dunklem Tisch nein', () => {
  const board = histOf([[30, 9000], [220, 400]]);
  const edgeDark = histOf([[30, 1000]]);
  assert.equal(looksLikeBoard({ ...board, border: edgeDark.hist, borderTotal: edgeDark.total }), true);
  // Blatt auf dunklem Tisch: Rand dunkel, aber Median hell
  const paper = histOf([[235, 6000], [30, 3000], [40, 500]]);
  assert.equal(looksLikeBoard({ ...paper, border: edgeDark.hist, borderTotal: edgeDark.total }), false);
  // dunkles Foto ohne helle Pixel
  const dark = histOf([[20, 9000], [40, 400]]);
  assert.equal(looksLikeBoard({ ...dark, border: edgeDark.hist, borderTotal: edgeDark.total }), false);
  assert.match(HEIC_MESSAGE, /JPG/);
});

test('Teilantworten 2a)/2b) bei Anker nur „2“ gehören zu Aufgabe 2', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const known = new Set(['1', '2']);
  assert.deepEqual(parseAnswers('1. Berlin\n2a) 7\n2b) 15', { known }).map((x) => x.id), ['1', '2']);
  const b = parseAnswers('1. Berlin\n2a) 12 b) 15', { known });
  assert.deepEqual(b.map((x) => x.id), ['1', '2']);
  assert.match(b[1].text, /12 b\) 15/);
  assert.equal(parseAnswers('1. Berlin\n2a) 7\n2b) 15', { known })[0].text, 'Berlin');
});

test('Neustart-Regel: Liste nach „:“ bleibt in der Antwort, echter Neustart wird erkannt', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  const opt = { known: new Set(['1', '2', '3']), cycleEnd: 3, cycleCount: 2 };
  const list = parseAnswers('1. A\n2. B\n3. Drei Schritte:\n1. Steuern\n2. Hunger\n3. Schulden', opt);
  assert.deepEqual(list.map((x) => x.id), ['1', '2', '3']);
  assert.ok(list.hints.some((h) => h.type === 'list'));
  const lang = parseAnswers('1. A\n2. B\n3. Drei Schritte\n1. Steuern\n2. Hunger\n3. Schulden', opt);
  assert.deepEqual(lang.map((x) => x.id), ['1', '2', '3']);
  const neu = parseAnswers('1. A\n2. B\n3. C\n1. D\n2. E', opt);
  assert.deepEqual(neu.map((x) => x.id), ['1', '2', '3', '1', '2']);
  assert.ok(neu.hints.some((h) => h.type === 'restart'));
});

test('stripMd:false behält Markdown-Zeichen im Antworttext', { todo: 'Regel der alten Arbeitsblatt-Engine, noch nicht in die neue Engine (Version 17) übernommen' }, () => {
  assert.equal(parseAnswers('1. a **b** __c__ `d`', { stripMd: false })[0].text, 'a **b** __c__ `d`');
  assert.equal(parseAnswers('1. a **b** __c__ `d`')[0].text, 'a b c d');
});
