// Fotos: ganze Blätter mit den Eigenheiten der Texterkennung (js/worksheet.js, js/ws-match.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupLines, fixLabels, analyzeSheet, fillSheet, lineBoxes, pageFields, PT_MM } from '../js/worksheet.js';
import { matchTables } from '../js/ws-match.js';
import { splitLike } from '../js/ws-scan.js';
import { makeFont } from './fixtures.mjs';

const W = 6; // Zeichenbreite
const t = (str, x, y, h = 11) => ({ str, x0: x, x1: x + str.length * W, y0: y - h + 2, y1: y + 2 });
const h = (x0, x1, y) => ({ x0, x1, y, above: 0, below: 0, thick: 1 });
const leer = () => ({ w: 595, h: 842, data: new Uint8Array(595 * 842) });
/** Foto-Seite: Textstücke t(…) auf der Grundlinie y, Linien h(…), = im Bild */
const foto = (items, hsegs, extra = {}) => {
  const lines = fixLabels(groupLines(items)), scan = { hsegs, vsegs: [], cells: [], eq: [], occ: leer(), dark: leer(), ...extra };
  for (const l of lines) for (const p of l.parts) for (const m of [scan.occ, scan.dark]) for (let y = Math.round(l.y0 + 1); y < l.y1 - 2; y++) m.data.fill(1, y * m.w + Math.round(p.x0), y * m.w + Math.round(p.x1));
  return { pages: [{ wPt: 595, hPt: 842, ocr: 'pp', lines, rules: hsegs.map((s) => s.y), scan }] };
};
const schreibe = (s, raw) => {
  const r = fillSheet(s, analyzeSheet(s), raw, { font: makeFont(), size: 1, messiness: 0, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1, stripMd: true });
  const out = [];
  for (const l of r.layouts.values()) for (const p of l.pieces && l.pieces.length ? l.pieces : [{ text: l.text, strokes: l.strokes }]) {
    let x = 1e9, y = -1e9;
    for (const q of p.strokes) for (let i = 0; i < q.length; i += 3) (x = Math.min(x, q[i])), (y = Math.max(y, q[i + 1]));
    if (p.strokes.length) out.push({ t: String(p.text).replace(/\s+/g, ' ').trim(), x: x * PT_MM, y: y * PT_MM });
  }
  return out;
};
/** steht text auf der Linie? */
const auf = (out, text, s) => out.some((q) => q.t === text && q.x > s.x0 - 4 && q.x < s.x1 && Math.abs(q.y - s.y) < 9);
const zeig = (out) => out.map((q) => `„${q.t}“ (${Math.round(q.x)},${Math.round(q.y)})`).join(', ');

test('Klammer hinter der letzten Nummer nicht gelesen: „7 kiTrniedre“ ist trotzdem Aufgabe 7', () => {
  const l = fixLabels(groupLines([t('5) srhasteeO =', 60, 100), t('6) glöckech =', 60, 140), t('7 kiTrniedre =', 60, 180), t('12 Kinder spielen', 60, 260)]));
  assert.match(l[2].text, /^7\)/);
  assert.match(l[3].text, /^12 Kinder/);
});

test('Buchstaben nebeneinander: „k) … I) … m) …“ → l)', () => {
  const l = fixLabels(groupLines([t('k) 24x = 7', 60, 100), t('I) 20x = 9', 250, 100), t('m) 18x = 6', 440, 100)]));
  assert.ok(l.some((q) => /(^|\s)l\) 20x/.test(q.text)), l.map((q) => q.text).join(' | '));
});

test('Punktlücken untereinander: auch die Zeilen, in denen die Punkte nicht gelesen wurden', () => {
  const z = (a, b, y, p) => [t(a, 60, y), ...(p ? [{ ...t('.....', 100, y), x1: 118 }] : []), t(b, 125, y)];
  const l = fixLabels(groupLines([...z('1,20 €', 'Milch', 100), ...z('3,39 €', 'Gebäck', 120), ...z('2,76 €', 'Joghurt', 140, true)]));
  assert.ok(l.every((q) => /\.{5}/.test(q.text)), l.map((q) => q.text).join(' | '));
});

test('Bilder statt Wörter: „🚗 + 🐍 = ____“ bekommt die übrigen Zeilen der Reihe nach', () => {
  const a = h(150, 400, 200), b = h(150, 400, 260), c = h(250, 520, 340), d = h(250, 520, 400);
  const s = foto([t('Schreibe die Wörter auf.', 60, 120), t('Topf für Blumen', 50, 198), t('Haus aus Holz', 50, 258)], [a, b, c, d], { eq: [{ x0: 142, x1: 148, y0: 192, y1: 196 }, { x0: 142, x1: 148, y0: 252, y1: 256 }, { x0: 236, x1: 243, y0: 328, y1: 332 }, { x0: 236, x1: 243, y0: 388, y1: 392 }] });
  const r = schreibe(s, '- Topf für Blumen = der Blumentopf\n- Haus aus Holz = das Holzhaus\n- Auto + Schlange = die Autoschlange\n- Apfel + Baum = der Apfelbaum');
  assert.ok(auf(r, 'die Autoschlange', c) && auf(r, 'der Apfelbaum', d) && auf(r, 'der Blumentopf', a) && auf(r, 'das Holzhaus', b), zeig(r));
  assert.equal(r.length, 4, zeig(r));
});

test('Aufzählung auf kurze Linien nebeneinander, der beschriftete Pfeil ist keine Linie', () => {
  const l = [h(70, 230, 200), h(260, 400, 200), h(210, 400, 260), h(430, 530, 260)];
  const s = foto([t('1. Erkläre kurz.', 60, 80), t('2. Formuliere eine Wortgleichung zur Zellatmung.', 60, 160), t('Zellatmung', 100, 252), t('3. Was stellst du fest?', 60, 340)], [h(60, 530, 110), h(60, 530, 136), ...l, h(68, 180, 238), h(68, 180, 262), h(60, 530, 370), h(60, 530, 396)]);
  const r = schreibe(s, '1. Pflanzen stellen Zucker her.\n2. Traubenzucker, Sauerstoff, Kohlenstoffdioxid, Wasser\n3. Es ist die Umkehrung.');
  ['Traubenzucker', 'Sauerstoff', 'Kohlenstoffdioxid', 'Wasser'].forEach((w, i) => assert.ok(auf(r, w, l[i]), `${w}: ${zeig(r)}`));
});

test('Stichwörter links, der ganze Satz rechts – auch wenn die Stichwörter über zwei Zeilen gehen', () => {
  const y = [200, 230, 260, 280, 310], l = y.map((v) => h(300, 560, v));
  const s = foto([t('1 Write questions.', 60, 150), t('a) you / like / music?', 60, 200), t('b) your sister / be / nice?', 60, 230), t('c) you and your friends / do /', 60, 260), t('sports together?', 60, 280), t('d) you / speak / German?', 60, 310)], l);
  const r = schreibe(s, '1\na) Do you like music?\nb) Is your sister nice?\nc) Do you and your friends do sports together?\nd) Do you speak German?');
  assert.ok(auf(r, 'Do you like music?', l[0]) && auf(r, 'Is your sister nice?', l[1]) && auf(r, 'Do you speak German?', l[4]), zeig(r));
  assert.ok(r.some((q) => /^Do you and your friends/.test(q.t) && Math.abs(q.y - 260) < 9), zeig(r));
});

test('Lücke geht in der nächsten Zeile weiter: das lange Wort kommt auf die lange Linie', () => {
  const a = h(260, 320, 200), b = h(60, 220, 226);
  const s = foto([t('1. Beim Übergang vom festen in den Zustand entspricht', 60, 174), t('die Schmelztemperatur der', 100, 200), t('.', 222, 226), t('2. Schreibe einen Satz.', 60, 280)], [a, b, h(60, 500, 310)]);
  const r = schreibe(s, '1. Beim Übergang vom festen in den Zustand entspricht die Schmelztemperatur der Erstarrungstemperatur.\n2. Wasser gefriert.');
  assert.ok(auf(r, 'Erstarrungstemperatur', b), zeig(r));
});

test('Eine Linie, lange Antwort: zweizeilig, die erste Zeile im freien Platz darüber', () => {
  const s = foto([t('1. Fülle ein Becherglas mit Wasser.', 60, 100), t('Beobachtung:', 60, 160), t('2. Schreibe auf.', 60, 220)], [h(140, 540, 160), h(60, 540, 250)]);
  const r = fillSheet(s, analyzeSheet(s), '1. Beobachtung: Zucker löst sich zuerst gut, dann bleibt ein Bodenkörper. Beim Erwärmen löst sich der Rest auf, in warmem Wasser löst sich mehr Zucker.\n2. Salz.', { font: makeFont(), size: 1, messiness: 0, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1, stripMd: true });
  const l = [...r.layouts.values()].find((q) => /Zucker/.test(q.text || (q.pieces[0] || {}).text)), y = [l.bb.y0 * PT_MM, l.bb.y1 * PT_MM];
  assert.ok(y[0] > 125 && y[1] < 170, `y ${y.map(Math.round)}`);
});

test('Schreibkästchen, dem im Foto eine der vier Linien fehlt', () => {
  const box = (x, y, weg) => [0, 12, 24, 36].filter((_, i) => i !== weg).map((d) => h(x, x + 144, y + d));
  const s = foto([t('Beschrifte den Baum!', 60, 60)], [...box(240, 120), ...box(60, 220), ...box(400, 320, 2)]);
  assert.equal(lineBoxes(s.pages[0]).length, 3);
});

test('Wortkärtchen: ihre Oberkante ist keine Schreiblinie', () => {
  const s = foto([t('1. il', 60, 200), t('préparer', 110, 200), t('sa valise', 180, 200)], [h(88, 240, 188), h(88, 240, 204), h(88, 500, 230)]);
  assert.deepEqual(pageFields(s.pages[0]).segs.map((q) => q.y), [230]);
});

test('Tabelle: Text neben der Tabelle ist keine Zeilenbeschriftung', () => {
  const c = (x0, x1, i, text) => ({ x0, x1, y0: 100 + 20 * i, y1: 120 + 20 * i, table: true, empty: !text, text: text || '' });
  const cells = [c(150, 300, 0, 'Klasse'), ...[1, 2, 3, 4, 5].map((i) => c(150, 300, i))];
  const lines = groupLines([t('Wal', 60, 134), t('Hai', 60, 154), t('Kasten', 100, 154), t('Forelle', 60, 174), t('Adler', 60, 194), t('Frosch', 60, 214)]);
  const m = matchTables({ pages: [{ ocr: 'pp', lines, wPt: 595 }] }, () => cells, '| Tier | Klasse |\n|---|---|\n| Wal | Säugetier |\n| Hai | Knorpelfisch |\n| Forelle | Fisch |\n| Adler | Vogel |\n| Frosch | Lurch |');
  assert.ok(m[0], 'keine Zuordnung');
  assert.deepEqual(m[0].fills.sort((a, b) => a.cell.y0 - b.cell.y0).map((f) => f.value), ['Säugetier', 'Knorpelfisch', 'Fisch', 'Vogel', 'Lurch']);
});

test('Schlusssatz des Chats („Super gemacht!“) wird nicht geschrieben', () => {
  const a = h(150, 300, 200), b = h(150, 300, 230);
  const s = foto([t('1. Hauptstadt:', 60, 200), t('2. Fluss:', 60, 230)], [a, b]);
  const r = schreibe(s, '1. Berlin\n2. Rhein\n\nSuper gemacht!');
  assert.deepEqual(r.map((q) => q.t).sort(), ['Berlin', 'Rhein']);
});

test('Zeilennummern: Tabellenrand als „1“ mitgelesen, Wort klebt, „lch“ statt „Ich“', () => {
  const l = fixLabels(groupLines([t('13 Peter', 60, 100), { ...t('114Was', 60, 130) }, t('15 Er', 60, 160), t('1Du', 60, 260), t('2 Er', 60, 290), t('3 lch', 60, 320)])).map((q) => q.text);
  assert.deepEqual(l.map((q) => q.replace(/\s+/g, ' ').trim()), ['13 Peter', '14 Was', '15 Er', '1 Du', '2 Er', '3 Ich']);
  // echte Zahlen bleiben
  assert.deepEqual(fixLabels(groupLines([t('100 Cent', 60, 100), t('114 Euro', 60, 130), t('20 l Milch', 60, 160)])).map((q) => q.text.trim()), ['100 Cent', '114 Euro', '20 l Milch']);
});

test('„Aufgabe Ergänze …“: die nicht gelesene Nummer ergibt sich aus den anderen Überschriften', () => {
  const l = fixLabels(groupLines([t('Aufgabe 2: Ergänze die Verben.', 60, 100), t('Aufgabe', 60, 300), t('Ergänze die Verben.', 125, 300)]));
  assert.match(l[l.length - 1].text, /^Aufgabe 3: Ergänze/);
});

test('Schreiblinien in Tabellenspalten: eine Spalte in Zellen geteilt, die daneben nicht → gleich teilen', () => {
  const z = (x0, x1, y0, y1) => ({ x0, x1, y0, y1 }), ys = [100, 130, 160, 190];
  const c = splitLike([z(60, 200, 100, 190), z(200, 340, 100, 130), z(200, 340, 130, 160), z(200, 340, 160, 190)], [h(66, 192, 130), h(66, 192, 160), h(205, 335, 130), h(205, 335, 160)]);
  assert.deepEqual(c.filter((q) => q.x0 === 60).map((q) => [q.y0, q.y1]), ys.slice(0, 3).map((y, i) => [y, ys[i + 1]]));
  // ein einzelner Strich in der Zelle teilt nicht
  assert.equal(splitLike([z(60, 200, 100, 160), z(200, 340, 100, 130), z(200, 340, 130, 160)], [h(66, 192, 130)]).length, 3);
});

test('Doppelrahmen: Zwischenlinie nicht erkannt → die doppelt hohe Zelle wird geteilt', () => {
  const z = (y0, y1) => ({ x0: 480, x1: 530, y0, y1 }), s = foto([t('A-F, X', 484, 118)], [], { cells: [z(100, 124), z(124, 172), z(172, 196), z(196, 220), z(220, 244)] });
  for (const y of [147, 148, 149]) s.pages[0].scan.dark.data.fill(1, y * 595 + 482, y * 595 + 528);
  assert.deepEqual(pageFields(s.pages[0]).cells.map((c) => Math.round(c.y0)), [100, 124, 148, 172, 196, 220]);
});

test('Beschriftungen links nicht gelesen (N, O, S, W), rechts schon: die übrigen Zeilen kommen in die Spalte links', () => {
  const cells = [], c = (x0, x1, i, text, empty = !text) => cells.push({ x0, x1, y0: 100 + 20 * i, y1: 120 + 20 * i, table: true, empty, text: text || '' });
  ['NO', 'SO', 'SW', 'NW'].forEach((w, i) => (c(60, 90, i, '', false), c(90, 200, i), c(260, 290, i, w), c(290, 400, i)));
  const raw = 'N: Norden\nO: Osten\nS: Süden\nW: Westen\nNO: Nordosten\nSO: Südosten\nSW: Südwesten\nNW: Nordwesten';
  const f = matchTables({ pages: [{ ocr: 'pp', wPt: 595, lines: groupLines(['NO', 'SO', 'SW', 'NW'].map((w, i) => t(w, 265, 114 + 20 * i))) }] }, () => cells, raw).flatMap((q) => q.fills);
  assert.deepEqual(f.filter((q) => q.cell.x0 === 90).sort((a, b) => a.cell.y0 - b.cell.y0).map((q) => q.value), ['Norden', 'Osten', 'Süden', 'Westen']);
  assert.equal(f.length, 8);
});

test('Gitterlinien eines Diagramms neben „300, 200, 100“ sind keine Lücken', () => {
  const s = foto([t('300', 60, 200), t('200', 60, 240), t('100', 60, 280), t('1. Preis:', 60, 400), t('Euro', 260, 400)], [h(85, 160, 198), h(85, 160, 238), h(85, 160, 278), h(120, 250, 400)]);
  assert.deepEqual(pageFields(s.pages[0]).segs.map((q) => q.y), [400]);
});

test('Wortliste ohne Nummern: Lücken in zwei Gruppen (durch Bilder getrennt) zählen zusammen', () => {
  const y = [100, 140, 180, 220, 480], l = y.map((v) => h(100, 200, v));
  const s = foto(y.flatMap((v, i) => [t('Der', 60, v), t(['trägt ein Geweih.', 'ruft im Wald.', 'schläft lange.', 'klettert gut.', 'fliegt leise.'][i], 210, v)]), l);
  const r = schreibe(s, 'Hirsch\nKuckuck\nIgel\nMarder\nSchmetterling');
  ['Hirsch', 'Kuckuck', 'Igel', 'Marder', 'Schmetterling'].forEach((w, i) => assert.ok(auf(r, w, l[i]), zeig(r)));
});

test('Zweispaltiges Blatt: die Frage links gehört nicht zur Linie der rechten Spalte', () => {
  const L = [149, 176, 229, 256, 310, 336], R = [165, 191, 246, 272, 341, 368];
  const s = foto([t('1. Wie heißt das Gegenteil?', 49, 116), t('2. Welche Aufgabe hat die Lunge?', 49, 197), t('3. Wie heißt die Hauptstadt hier?', 49, 277), t('4. Wie nennt man Tiere, die nur Pflanzen', 312, 116), t('fressen?', 312, 131), t('5. Welche Aufgabe hat das Herz?', 312, 213), t('6. Wer erfand den Buchdruck mit', 312, 291), t('beweglichen Lettern?', 312, 309)], [...L.map((y) => h(49, 284, y)), ...R.map((y) => h(312, 546, y))]);
  assert.ok(pageFields(s.pages[0]).segs.every((q) => q.kind === 'line'));
  const r = schreibe(s, '1. Spät.\n2. Sie nimmt Sauerstoff auf.\n3. Paris.\n4. Pflanzenfresser.\n5. Es pumpt Blut.\n6. Gutenberg.');
  assert.equal(r.length, 6, zeig(r));
});
