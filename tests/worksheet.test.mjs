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

// ---- ChatGPT-typische Antwortformen (aus dem Prüfstand mit echten Blättern)
import { mdTableRows, splitCloze } from '../js/worksheet.js';

test('mdTableRows: Markdown-Tabelle → Zellen, Kopfzeile erkannt', () => {
  const t = mdTableRows('Hier die Tabelle:\n| Wort | Steigerung |\n|---|---|\n| schön | schöner |\n| gut | **besser** |');
  assert.equal(t.header, true);
  assert.deepEqual(t.rows, [['Wort', 'Steigerung'], ['schön', 'schöner'], ['gut', 'besser']]);
});

test('parseAnswers: fette Nummer ohne Punkt („**2 – Lückentext**“) öffnet Aufgabe 2, Titel ist keine Antwort', () => {
  const known = new Set(['1', '2']);
  const a = parseAnswers('**1 – Setze ein**\nder Hund\n\n**2 – Lückentext**\ndie Katze', { known });
  assert.deepEqual(a.map((x) => [x.id, x.text]), [['1', 'der Hund'], ['2', 'die Katze']]);
});

test('parseAnswers: Einleitung und Schlussfloskel gehören zu keiner Antwort', () => {
  const a = parseAnswers('Klar, hier sind die Lösungen:\n1. Rom\n2. Paris\nIch hoffe, das hilft dir weiter!', { known: new Set(['1', '2']) });
  assert.deepEqual(a.filter((x) => x.id !== '0').map((x) => x.text), ['Rom', 'Paris']);
});

test('splitCloze: Aufzählungszeichen und Chat-Zeilen werden nicht als Lücken-Antworten gezählt', () => {
  const blanks = [{ left: '', right: '' }, { left: '', right: '' }, { left: '', right: '' }];
  const r = splitCloze('- Hund\n- Katze\n- Maus', '- Hund\n- Katze\n- Maus', blanks, '');
  assert.deepEqual(r.items, ['Hund', 'Katze', 'Maus']);
});

test('splitCloze: Wortliste in Teil-Wort-Lücken wird nach Wortanfang/-ende zugeordnet, nicht nach Reihenfolge', () => {
  const blanks = [{ left: 'Wei', right: 'en' }, { left: 'Ne', right: '' }, { left: 'schnäu', right: 'en' }, { left: 'Hei', right: 'ung' }];
  const list = 'Weizen\nschnäuzen\nNetz\nHeizung';
  const r = splitCloze(list, list, blanks, '');
  assert.deepEqual(r.items, ['Weizen', 'Netz', 'schnäuzen', 'Heizung']);
});

test('groupLines: „a) … b) … c) …“ in einer Zeile wird in Teilaufgaben-Spalten getrennt; Anker a–i mit Spalten', () => {
  const row = (y, parts) => parts.map(([s, x]) => item(s, x, y, s.length * 5.2));
  const items = [
    item('1', 60, 100), item('Löse die Gleichung.', 78, 100),
    ...row(120, [['a) 3x - 2 = x + 10', 60], ['b) 4x + 3 = x + 6', 230], ['c) 3x + 12 = x + 18', 400]]),
    ...row(200, [['d) 5x + 1 = 2x + 13', 60], ['e) 6x + 2 = 2x + 10', 230], ['f) 7x + 3 = 5x + 13', 400]]),
    item('2', 60, 300), item('Berechne.', 78, 300),
  ];
  const lines = groupLines(items);
  assert.ok(lines.some((l) => l.text.startsWith('b) 4x') && l.x0 > 200), 'b) ist eine eigene Zeile');
  const an = detectAnchors([{ wPt: 595, hPt: 842, lines }]);
  assert.deepEqual(an.map((a) => a.id), ['1', '1a', '1b', '1c', '1d', '1e', '1f', '2']);
  assert.deepEqual(an.filter((a) => a.sub).map((a) => a.scol), [0, 1, 2, 0, 1, 2]);
});

test('parseAnswers: „V1:“/„Versuch 2“ (Chemie/Physik) sind Aufgabenköpfe', () => {
  const a = parseAnswers('V1: Beobachtung A\nV2: Beobachtung B\nVersuch 3 – Beobachtung C', { known: new Set(['1', '2', '3']) });
  assert.deepEqual(a.map((x) => x.id), ['1', '2', '3']);
});

test('splitCloze: angehängte Erklärungen („(simple past – last night)“) werden nicht geschrieben', () => {
  const blanks = [{ left: 'I', right: 'a book' }, { left: 'She', right: 'home' }];
  const r = splitCloze('read (simple past - yesterday)\nwent (Präteritum)', 'read (simple past - yesterday)\nwent (Präteritum)', blanks, '');
  assert.deepEqual(r.items, ['read', 'went']);
});
