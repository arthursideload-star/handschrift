// Arbeitsblatt: Seitenanalyse aus dem Bild und Antwortfelder (ohne Browser).
// Run: node --test tests/worksheet-felder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanPage, normalizeBackground, estimateSkew, binarize, findSheetQuad, homography, mergeSegs } from '../js/ws-scan.js';
import { groupLines, detectAnchors, computeRegions, parseAnswers, dropQuestion, splitCloze, mdTableRows, pickChecks, fillTable, analyzeSheet, fillSheet, layoutAnswer, PT_MM } from '../js/worksheet.js';
import { makeFont } from './fixtures.mjs';

// ---- synthetisches Seitenbild: A4 mit 2 Bildpunkten pro pt
const K = 2;
function canvas(wPt = 595, hPt = 842) {
  const w = wPt * K, h = hPt * K;
  return { w, h, g: new Uint8Array(w * h).fill(255), wPt, hPt };
}
const set = (c, x, y, v) => x >= 0 && y >= 0 && x < c.w && y < c.h && (c.g[y * c.w + x] = Math.min(c.g[y * c.w + x], v));
function hline(c, x0, x1, y, { v = 150, thick = 1, dash = 0 } = {}) {
  for (let x = Math.round(x0 * K); x <= Math.round(x1 * K); x++) {
    if (dash && Math.floor((x / K - x0) / dash) % 2) continue;
    for (let t = 0; t < thick * K; t++) set(c, x, Math.round(y * K) + t, v);
  }
}
function vline(c, x, y0, y1, { v = 60, thick = 1 } = {}) {
  for (let y = Math.round(y0 * K); y <= Math.round(y1 * K); y++) for (let t = 0; t < thick * K; t++) set(c, Math.round(x * K) + t, y, v);
}
const rect = (c, x0, y0, x1, y1, o) => (hline(c, x0, x1, y0, o), hline(c, x0, x1, y1, o), vline(c, x0, y0, y1, o), vline(c, x1, y0, y1, o));
// „Text“: senkrechte Striche wie Buchstaben (dicht, über die ganze Zeilenhöhe)
function text(c, x0, x1, y0, y1) {
  for (let x = Math.round(x0 * K); x < x1 * K; x += 5) for (let y = Math.round(y0 * K); y < y1 * K; y++) (set(c, x, y, 20), set(c, x + 1, y, 20));
  for (let x = Math.round(x0 * K); x < x1 * K; x++) set(c, x, Math.round(y1 * K) - 1, 20);
}
const scanOf = (c) => scanPage(c.g, c.w, c.h, 1 / K);
const item = (str, x0, y0, w = str.length * 5.2, h = 11) => ({ str, x0, y0, x1: x0 + w, y1: y0 + h });

test('Linien: hell und gestrichelt werden mit ihrer Länge gefunden, Text nicht', () => {
  const c = canvas();
  hline(c, 60, 540, 200, { v: 200, dash: 3 }); // hellgrau gestrichelt
  hline(c, 120, 540, 260, { v: 120 }); // „Antwort: ____“-Linie
  text(c, 60, 300, 300, 311); // eine Textzeile
  const s = scanOf(c);
  const ys = s.hsegs.map((h) => Math.round(h.y));
  assert.ok(ys.some((y) => Math.abs(y - 200) <= 1), `gestrichelt fehlt: ${ys}`);
  const a = s.hsegs.find((h) => Math.abs(h.y - 260) <= 1);
  assert.ok(a && Math.abs(a.x0 - 120) < 3 && Math.abs(a.x1 - 540) < 3, 'Ausdehnung der Linie');
  assert.ok(!s.hsegs.some((h) => h.y > 298 && h.y < 313), 'Text ist keine Linie');
});

test('Kästen, Tabellenzellen und Ankreuzkästchen werden als Zellen erkannt', () => {
  const c = canvas();
  rect(c, 60, 100, 540, 200, { v: 60 }); // Antwortkasten
  rect(c, 70, 300, 80, 310, { v: 40 }); // Ankreuzkästchen 10 pt
  for (const x of [60, 200, 340]) for (const y of [400, 430]) rect(c, x, y, x + 140, y + 30, { v: 60 }); // Tabelle
  const s = scanOf(c);
  const has = (x0, y0, x1, y1) => s.cells.some((q) => Math.abs(q.x0 - x0) < 3 && Math.abs(q.y0 - y0) < 3 && Math.abs(q.x1 - x1) < 3 && Math.abs(q.y1 - y1) < 3);
  assert.ok(has(60, 100, 540, 200), 'Kasten');
  assert.ok(has(70, 300, 80, 310), 'Ankreuzkästchen');
  assert.ok(has(200, 430, 340, 460), 'Tabellenzelle');
});

test('Tabelle: die Linie dicht unter der Kopfzeile wird gefunden (sonst rutscht alles eine Zeile tiefer)', () => {
  const c = canvas();
  for (const y of [200, 216, 240, 264]) hline(c, 60, 500, y, { v: 0, thick: 0.5 });
  for (const x of [60, 280, 500]) vline(c, x, 200, 264, { v: 0, thick: 0.5 });
  text(c, 130, 225, 203, 213), text(c, 350, 445, 203, 213);
  const s = scanOf(c);
  assert.ok(s.hsegs.some((q) => Math.abs(q.y - 216) < 1 && q.x1 - q.x0 > 420), s.hsegs.map((q) => Math.round(q.y)).join());
  assert.equal(s.cells.length, 6);
});

test('Teilstriche einer Linie werden zusammengefasst', () => {
  const m = mergeSegs([{ x0: 50, x1: 120, y: 100, thick: 1, above: 0, below: 0 }, { x0: 126, x1: 300, y: 100.6, thick: 1, above: 0, below: 0 }, { x0: 50, x1: 300, y: 140, thick: 1, above: 0, below: 0 }]);
  assert.equal(m.length, 2);
  assert.ok(m[0].x0 === 50 && m[0].x1 === 300);
});

test('Lichtausgleich: weicher Schatten wird Papier, ein dunkles Bild bleibt dunkel', () => {
  const w = 400, h = 400, g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = Math.round(240 * (1 - 0.35 * (x / w))); // Schatten nach rechts
  for (let y = 150; y < 250; y++) for (let x = 40; x < 140; x++) g[y * w + x] = 120; // Bild mit harter Kante
  const n = normalizeBackground(g, w, h);
  assert.ok(n[200 * w + 380] > 235, `Papier im Schatten: ${n[200 * w + 380]}`);
  assert.ok(n[200 * w + 90] < 160, `Bild: ${n[200 * w + 90]}`);
});

test('Schräglage eines Fotos wird gemessen', () => {
  const w = 800, h = 1000, g = new Uint8Array(w * h).fill(255);
  const t = Math.tan((2 * Math.PI) / 180);
  for (let r = 100; r < 900; r += 40) for (let x = 80; x < 720; x++) for (let d = 0; d < 3; d++) g[(Math.round(r + x * t) + d) * w + x] = 30;
  const a = estimateSkew(binarize(g, w, h, 200), w, h);
  assert.ok(Math.abs(a - 2) < 0.2, `Winkel ${a}`);
});

test('Blatt im Foto: Ecken finden, Entzerrung bildet Ecken aufeinander ab', () => {
  const w = 600, h = 800, g = new Uint8Array(w * h).fill(90);
  const q = [[80, 60], [520, 90], [540, 740], [60, 720]];
  const inside = (x, y) => q.every(([ax, ay], i) => {
    const [bx, by] = q[(i + 1) % 4];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0;
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) g[y * w + x] = 235;
  const f = findSheetQuad(g, w, h);
  assert.ok(f, 'Blatt gefunden');
  f.forEach(([x, y], i) => assert.ok(Math.hypot(x - q[i][0], y - q[i][1]) < 2, `Ecke ${i}: ${x},${y}`));
  const H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], q);
  const map = (x, y) => {
    const z = H[6] * x + H[7] * y + 1;
    return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z];
  };
  const [u, v] = map(1, 1);
  assert.ok(Math.abs(u - 540) < 1e-6 && Math.abs(v - 740) < 1e-6);
  assert.equal(findSheetQuad(new Uint8Array(w * h).fill(235), w, h), null, 'ohne sichtbaren Rand: nichts entzerren');
});

test('Aufgabennummern: Folge ab 4, 1.1-Stil, Nummernspalte, Liste in der Frage', () => {
  const page = (items) => [{ wPt: 595, lines: groupLines(items) }];
  assert.deepEqual(detectAnchors(page([item('4. Ökosystem?', 60, 100), item('5. Produzent?', 60, 200), item('6. Kette?', 60, 300)])).map((a) => a.id), ['4', '5', '6']);
  assert.deepEqual(detectAnchors(page([item('1.1 Bruch?', 60, 100), item('1.2 Zähler?', 60, 200), item('2.1 Kürze', 60, 300)])).map((a) => a.id), ['1.1', '1.2', '2.1']);
  assert.deepEqual(detectAnchors(page([item('1', 60, 100, 6), item('Was bedeutet Demokratie?', 90, 100), item('2', 60, 200, 6), item('Zwei Grundrechte', 90, 200)])).map((a) => a.id), ['1', '2']);
  const inner = detectAnchors(page([item('1. Was war das?', 60, 100), item('2. Ordne zu:', 60, 200), item('1. Adel', 84, 220), item('2. Klerus', 84, 235), item('3. Bauern', 84, 250), item('3. Welcher Stand?', 60, 300)]));
  assert.deepEqual(inner.map((a) => a.id), ['1', '2', '3']);
  assert.equal(inner[2].line, 5, 'die echte Aufgabe 3, nicht der Listenpunkt');
});

test('Antworttext: Emoji-Nummern, wiederholte Frage, Schlusssatz, Teilantworten in einer Zeile', () => {
  const raw = 'Klar! 😊\n\n1️⃣ Was ist ein Thermometer?\nEin Thermometer misst die Temperatur.\n\n2️⃣ a) Rom b) Paris\n\nIch hoffe, das hilft!';
  const a = parseAnswers(raw, { known: new Set(['1', '2', '2a', '2b']) });
  assert.deepEqual(a.filter((x) => x.id !== '0').map((x) => x.id), ['1', '2a', '2b']);
  assert.equal(dropQuestion(a.find((x) => x.id === '1').text, 'Was ist ein Thermometer?'), 'Ein Thermometer misst die Temperatur.');
  assert.equal(a.find((x) => x.id === '2b').text, 'Paris');
  assert.equal(dropQuestion('Was misst ein Barometer? – Ein Barometer misst den Luftdruck.', 'Was misst ein Barometer?'), 'Ein Barometer misst den Luftdruck.');
});

test('Lückentext: Liste, Fettdruck, ganze Sätze, Kommaliste', () => {
  const blanks = [{ left: 'Die Revolution begann im Jahr', right: '.' }, { left: 'Die Bürger stürmten die', right: 'in Paris.' }];
  assert.deepEqual(splitCloze('- 1789\n- Bastille', '- 1789\n- Bastille', blanks).items, ['1789', 'Bastille']);
  assert.deepEqual(splitCloze('Im Jahr **1789** stürmten sie die **Bastille**.', 'Im Jahr 1789 stürmten sie die Bastille.', blanks).items, ['1789', 'Bastille']);
  const t = 'Die Revolution begann im Jahr 1789. Die Bürger stürmten die Bastille in Paris.';
  assert.deepEqual(splitCloze(t, t, blanks).items, ['1789', 'Bastille']);
  assert.deepEqual(splitCloze('1789, Bastille', '1789, Bastille', blanks).items, ['1789', 'Bastille']);
});

test('Ankreuzen: Beschriftung oder Buchstabe', () => {
  const checks = [{ label: 'a) Mailand' }, { label: 'b) Rom' }, { label: 'c) Neapel' }];
  assert.deepEqual(pickChecks('b) Rom', checks).map((c) => c.label), ['b) Rom']);
  assert.deepEqual(pickChecks('b', checks).map((c) => c.label), ['b) Rom']);
  const fahrrad = [{ label: 'Klingel' }, { label: 'Radio' }, { label: 'Licht vorne und hinten' }];
  assert.deepEqual(pickChecks('Klingel, Licht vorne und hinten', fahrrad).map((c) => c.label), ['Klingel', 'Licht vorne und hinten']);
});

test('Tabelle: Markdown-Tabelle und „Hund – dog“ füllen die leeren Zellen der passenden Zeile', () => {
  const cell = (x0, text = '') => ({ x0, x1: x0 + 100, y0: 0, y1: 20, empty: !text, text });
  const table = [{ cells: [cell(0, 'Tier'), cell(100, 'Klasse')] }, { cells: [cell(0, 'Frosch'), cell(100)] }, { cells: [cell(0, 'Forelle'), cell(100)] }];
  const md = fillTable('| Tier | Klasse |\n|---|---|\n| Forelle | Fisch |\n| Frosch | Amphibie |', table);
  assert.deepEqual(md.map((f) => f.value), ['Amphibie', 'Fisch']);
  const vocab = [{ cells: [cell(0, 'der Hund'), cell(100)] }, { cells: [cell(0, 'die Katze'), cell(100)] }];
  assert.deepEqual(fillTable('- die Katze – the cat\n- der Hund – the dog', vocab).map((f) => f.value), ['the dog', 'the cat']);
});

test('Tabelle: „Kopf: a, b, c“ füllt die Spalte, lose Liste füllt zeilenweise', () => {
  const cell = (x0, y0, text = '') => ({ x0, x1: x0 + 100, y0, y1: y0 + 20, empty: !text, text });
  const rowsOf = (head, n) => [{ cells: head.map((t, i) => cell(i * 100, 0, t)) }, ...Array.from({ length: n }, (_, r) => ({ cells: head.map((_, i) => cell(i * 100, (r + 1) * 20)) }))];
  const t = rowsOf(['Großschreibung', 'Kleinschreibung'], 3);
  const f = fillTable('Großschreibung: Hund, Haus, Baum\nKleinschreibung: laufen, rot, schön', t);
  assert.deepEqual(f.map((x) => x.value), ['Hund', 'Haus', 'Baum', 'laufen', 'rot', 'schön']);
  assert.ok(f.slice(0, 3).every((x) => x.cell.x0 === 0) && f.slice(3).every((x) => x.cell.x0 === 100));
  // lose Liste ohne Beschriftung: Zeile für Zeile
  const plain = [{ cells: [cell(0, 0), cell(100, 0)] }, { cells: [cell(0, 20), cell(100, 20)] }];
  assert.deepEqual(fillTable('loved, stopped, tried, answered', plain).map((x) => x.value), ['loved', 'stopped', 'tried', 'answered']);
  // Zeilenbeschriftung ↔ Anfang der Antwort („Einheit Volt (V)“ → Zeile „Einheit …“)
  const lab = [{ cells: [cell(0, 0, ''), cell(100, 0, 'Spannung')] }, { cells: [cell(0, 20, 'Einheit (Wort)'), cell(100, 20)] }, { cells: [cell(0, 40, 'Schaltzeichen'), cell(100, 40)] }, { cells: [cell(0, 60, 'Schaltungsart'), cell(100, 60)] }];
  lab[0].cells[0].empty = false;
  const g = fillTable('Spannung: Einheit Volt (V); Schaltung parallel', lab);
  assert.deepEqual(g.map((x) => [x.cell.y0, x.value]).sort((a, b) => a[0] - b[0]), [[20, 'Einheit Volt (V)'], [60, 'Schaltung parallel']]);
});

test('Lückentext: ganze Sätze mit Satzvorlage vergleichen (Lücke am Satzanfang)', () => {
  const q = '____ du so wütend bist, ____ du am liebsten schreien würdest.';
  const blanks = [{ x0: 100, x1: 130, y: 20, left: '', right: 'du so wütend bist,' }, { x0: 300, x1: 330, y: 20, left: 'du so wütend bist,', right: 'du am liebsten schreien würdest.' }];
  const answer = 'Dass du so wütend bist, dass du am liebsten schreien würdest.';
  assert.deepEqual(splitCloze(answer, answer, blanks, q).items, ['Dass', 'dass']);
});

// ---- ganze Seite: Text + Seitenbild
function sheetOf(c, items) {
  const page = { wPt: c.wPt, hPt: c.hPt, lines: groupLines(items), scan: scanOf(c) };
  page.rules = page.scan.hsegs.map((s) => s.y);
  return { pages: [page] };
}
const base = { font: makeFont(), size: 1, messiness: 0.2, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 3, cursive: false, stripMd: true };

test('„Antwort: ____“: die Antwort steht auf der Linie, rechts neben dem Wort', () => {
  const c = canvas();
  text(c, 60, 300, 100, 111);
  text(c, 60, 105, 150, 161);
  hline(c, 112, 540, 161, { v: 110 });
  text(c, 60, 300, 260, 271);
  const sh = sheetOf(c, [item('1. Lisa kauft drei Hefte.', 60, 100, 240), item('Antwort:', 60, 150, 45), item('2. Nächste Aufgabe.', 60, 260, 240)]);
  const an = analyzeSheet(sh);
  const r = an.regions[0].find((x) => x.id === '1');
  assert.equal(r.kind, 'lines');
  assert.ok(Math.abs(r.slots[0].x0 - 112) < 4 && Math.abs(r.slots[0].y - 161.5) < 2, JSON.stringify(r.slots));
  const res = fillSheet(sh, an, '1. Sie bezahlt 3,60 Euro.', base);
  const lay = res.layouts.get('1');
  const baseY = lay.rows[0].y * PT_MM;
  assert.ok(baseY < 161.5 && baseY > 157, `Grundlinie ${baseY} pt (Linie 161,5)`);
  assert.ok(lay.bb.x0 * PT_MM > 108, 'beginnt rechts von „Antwort:“');
});

test('Lückentext im Satz: jede Lücke bekommt ihr Wort', () => {
  const c = canvas();
  text(c, 60, 300, 100, 111);
  text(c, 60, 200, 150, 161);
  hline(c, 205, 290, 160, { v: 60 });
  text(c, 292, 295, 158, 161);
  const sh = sheetOf(c, [item('1. Ergänze den Satz.', 60, 100, 240), item('Die Hauptstadt ist', 60, 150, 140), item('.', 292, 150, 3)]);
  const an = analyzeSheet(sh);
  const r = an.regions[0][0];
  assert.equal(r.kind, 'cloze');
  assert.equal(r.blanks.length, 1);
  const lay = fillSheet(sh, an, '1. Paris', base).layouts.get('1');
  assert.equal(lay.pieces[0].text, 'Paris');
  assert.ok(lay.bb.x0 * PT_MM > 205 && lay.bb.x1 * PT_MM < 295, 'Wort steht in der Lücke');
});

test('Freier Platz neben einem Bild: nicht über das Bild schreiben', () => {
  const c = canvas();
  text(c, 60, 300, 100, 111);
  for (let y = 120 * K; y < 250 * K; y++) for (let x = 350 * K; x < 540 * K; x++) c.g[y * c.w + x] = 150; // Bild rechts
  text(c, 60, 300, 300, 311);
  const sh = sheetOf(c, [item('1. Welche Tiere leben im Wald?', 60, 100, 240), item('2. Nächste Aufgabe.', 60, 300, 240)]);
  const an = analyzeSheet(sh);
  const lay = fillSheet(sh, an, '1. Im Wald leben Rehe, Füchse, Wildschweine, Eichhörnchen und viele Vögel, außerdem Igel und Dachse.', base).layouts.get('1');
  assert.ok(lay.bb.x1 * PT_MM < 350, `rechter Rand ${lay.bb.x1 * PT_MM} pt`);
  assert.ok(lay.bb.y0 * PT_MM > 111, 'unter der Frage');
});

test('Ohne Aufgabennummern: Antworten der Reihe nach in die Linienblöcke', () => {
  const c = canvas();
  text(c, 60, 300, 100, 111);
  for (const y of [140, 165]) hline(c, 60, 540, y);
  text(c, 60, 300, 200, 211);
  for (const y of [240, 265]) hline(c, 60, 540, y);
  const sh = sheetOf(c, [item('• Welche Grundfarben gibt es?', 60, 100, 240), item('• Was entsteht aus Blau und Gelb?', 60, 200, 240)]);
  const an = analyzeSheet(sh);
  assert.equal(an.anchors.length, 0);
  assert.equal(an.blocks.length, 2);
  const res = fillSheet(sh, an, '1. Rot, Gelb und Blau.\n2. Grün.', base);
  assert.equal(res.layouts.get('1').text, 'Rot, Gelb und Blau.');
  assert.equal(res.layouts.get('2').text, 'Grün.');
  assert.ok(res.layouts.get('2').rows[0].y * PT_MM > 230, 'zweite Antwort im zweiten Block');
});

test('Schrift auf Linien: Großbuchstaben passen zwischen die Linien', () => {
  const region = { id: '1', kind: 'lines', slots: [{ x0: 60, x1: 540, y: 140 }, { x0: 60, x1: 540, y: 160 }], pitch: 20, room: 20, x: 60, right: 540, y0: 120, y1: 165, zone: { y0: 100, y1: 200 } };
  const lay = layoutAnswer(region, 'Ein langer Satz, der hoffentlich auf zwei Linien verteilt wird, weil er so lang ist und noch weiter geht.', { ...base, fsPt: 11.5, pageHmm: 297, pageWmm: 210 });
  assert.ok(lay.cap <= 0.56 * (20 / PT_MM) + 1e-9, `cap ${lay.cap}`);
  assert.ok(lay.rows.every((r, i) => Math.abs(r.y * PT_MM - [140, 160][i]) < 2), JSON.stringify(lay.rows));
});

test('Nummerierung beginnt unter jeder Überschrift neu: Abschnitte 1, 1.1 … 1.3, 2, 2.1 …', () => {
  const items = [
    item('1. Find out if the statements are true.', 60, 100), item('1. Wales is big.', 60, 140), item('2. Jamaica is small.', 60, 180), item('3. Food is hot.', 60, 220),
    item('2. Finish the sentences.', 60, 300), item('1. Patricia thinks a trip is better than', 60, 340), item('2. More than money they like', 60, 400),
  ];
  const ids = detectAnchors([{ wPt: 595, lines: groupLines(items) }]).map((a) => a.id);
  assert.deepEqual(ids, ['1', '1.1', '1.2', '1.3', '2', '2.1', '2.2']);
});

test('Antwort mit Überschriften „**2. …**“ und Unterlisten 1. 2. → 2.1, 2.2', () => {
  const known = new Set(['1', '1.1', '1.2', '2', '2.1', '2.2']);
  const a = parseAnswers('**1. True or false?**\n1. True – A\n2. False – B\n\n**2. Finish**\n1. … x\n2. … y', { known });
  assert.deepEqual(a.map((b) => b.id), ['1.1', '1.2', '2.1', '2.2']);
});

test('splitCloze: Tabelle „Lücke | Buchstabe | Wort“ – Zeile je Lücke über Wortanfang/-ende (auch wenn eine Lücke fehlt)', async () => {
  const { splitCloze } = await import('../js/worksheet.js');
  const raw = '| Lücke | Buchstabe | Wort |\n|---|---|---|\n| lie__ | b | lieb |\n| der Za__fen | p | der Zapfen |\n| das Le__en | b | das Leben |\n| tau__ | b | taub |';
  const bl = [['lie', ''], ['der Za', 'fen'], ['tau', '']].map(([left, right]) => ({ left, right, x0: 0, x1: 26 }));
  assert.deepEqual(splitCloze(raw, raw, bl, '').items, ['b', 'p', 'b']);
});

test('findRings: Auswahlkreise ○ werden erkannt, ausgefüllte Punkte und Buchstaben nicht', async () => {
  const { findRings } = await import('../js/ws-scan.js');
  const w = 200, h = 80, bin = new Uint8Array(w * h);
  const disc = (cx, cy, r0, r1) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= r1 && d >= r0) bin[y * w + x] = 1; } };
  disc(30, 30, 8, 10);   // Ring
  disc(80, 30, 0, 10);   // gefüllter Punkt
  disc(130, 30, 8, 10);  // zweiter Ring
  for (let y = 10; y < 50; y++) bin[y * w + 170] = bin[y * w + 171] = 1; // Strich
  const rings = findRings(bin, w, h, 0.5); // 1 px = 0,5 pt → Ring ≈ 10 pt
  assert.equal(rings.length, 2);
  assert.ok(rings.every((r) => r.ring && Math.abs(r.x1 - r.x0 - 10) < 1.5));
});

test('splitCloze: Rechenzeile „A + B + C = D“ → ein Summand je Lücke; gedrucktes Beispiel wird übersprungen', async () => {
  const { splitCloze } = await import('../js/worksheet.js');
  const bl = [0, 1, 2, 3].map(() => ({ left: '', right: '', x0: 0, x1: 20, line: '' }));
  assert.deepEqual(splitCloze('Überschlag: 1 € + 3 € + 2 € + 3 € = 9 €', 'Überschlag: 1 € + 3 € + 2 € + 3 € = 9 €', bl, '').items, ['1 €', '3 €', '2 €', '3 €']);
  const bl2 = [{ line: 'er fa t an sie vergisst' }, { line: 'er wu te' }, { line: 'er lä t ein' }].map((b) => ({ left: '', right: '', x0: 0, x1: 20, ...b }));
  const txt = '- sie vergisst\n- er fasst an\n- er wusste\n- er lässt ein';
  assert.deepEqual(splitCloze(txt, txt, bl2, '').items, ['er fasst an', 'er wusste', 'er lässt ein']);
});

test('parseAnswers: Aufzählungspunkt vor „V1 – …“ wird entfernt, die Antwort gehört zu Versuch 1', () => {
  const raw = 'Hier die Beobachtungen:\n\n• V1 – Beobachtung: Der Nagel wird angezogen.\n• V5 – Beobachtung: Zucker löst sich.\n• V7 – 1. Beobachtung: gelblich.';
  const r = parseAnswers(raw, { known: new Set(['1', '2', '5', '6', '7']) });
  assert.deepEqual(r.filter((a) => a.id !== '0').map((a) => a.id), ['1', '5', '7']);
});

test('splitCloze: Liste „x = …“ kommt in die Lücken hinter „x =“ (Foto: „Xx=“), in Leserichtung', () => {
  const bl = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    bl.push({ x0: 100 + c * 150, x1: 150 + c * 150, y: 80 + r * 50 + c * 2, left: '+ 1 =' });
    bl.push({ x0: 100 + c * 150, x1: 150 + c * 150, y: 100 + r * 50 + c * 2, left: r === 1 ? 'Xx=' : 'x =' });
  }
  bl.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const text = 'x = 6\nb) x = 1\nc) x = 3\nd) x = 4\ne) x = 2\nf) x = 5\ng) x = 4\nh) x = 4\ni) x = 4';
  const items = splitCloze('', text, bl).items;
  const got = bl.map((b, i) => (items[i] ? [Math.round(b.y), b.x0, items[i]] : null)).filter(Boolean).map((x) => x[2]);
  assert.deepEqual(got, ['6', '1', '3', '4', '2', '5', '4', '4', '4']);
});

test('Foto-Scan: eine helle Farbfläche (Lösungsspalte) ist keine Tinte, ein Kasten daneben bleibt Kasten', () => {
  const c = canvas();
  for (let y = 300 * K; y < 380 * K; y++) for (let x = 184 * K; x < 222 * K; x++) c.g[y * c.w + x] = 236; // Tönung
  rect(c, 60, 300, 180, 340, { v: 60 });
  const s = scanPage(c.g, c.w, c.h, 1 / K, { occThreshold: 238, lineContrast: 12, threshold: 238 });
  const at = (x, y) => s.occ.data[Math.floor(y) * s.occ.w + Math.floor(x)];
  assert.equal(at(200, 340), 0, 'Tönung darf nicht als belegt gelten');
  assert.ok(s.cells.some((q) => Math.abs(q.x0 - 60) < 3 && Math.abs(q.x1 - 180) < 3), 'Kasten bleibt erkannt');
});

test('Tabelle: mehrere Paare je Zeile „love | ____ | stop | ____“ – Antwort „love – loved“ nach Schlüssel, Foto-OCR-Lücke der Reihe nach', () => {
  const cell = (x0, y0, text = '', w = 60) => ({ x0, x1: x0 + w, y0, y1: y0 + 20, empty: !text && w > 100, text, w });
  const row = (y, a, b) => ({ cells: [cell(0, y, a), cell(60, y, '', 180), cell(240, y, b), cell(300, y, '', 180)] });
  const table = [row(0, 'love', 'stop'), row(20, '', 'answer'), row(40, 'try', 'clap')]; // „try“ → OCR hat „stop“ der Zeile 2 nicht gelesen
  const v = fillTable('- love – loved\n- stop – stopped\n- try – tried\n- answer – answered\n- clap – clapped', table);
  const by = (x, y) => v.find((f) => f.cell.x0 === x && f.cell.y0 === y)?.value;
  assert.equal(by(60, 0), 'loved');
  assert.equal(by(300, 0), 'stopped');
  assert.equal(by(300, 20), 'answered');
  assert.equal(by(60, 40), 'tried');
});

test('Anker: Foto-OCR verliert die Ziffer fetter Überschriften („EXERCISE Bilde …“) – Nummer aus der Reihenfolge', () => {
  const pg = [{ wPt: 595, ocr: true, lines: groupLines([item('EXERCISE Bilde das simple past', 60, 100), item('love', 60, 130), item('EXERCISE Bilde Sätze', 60, 300), item('a) we / play', 60, 330), item('EXERCISE 3 Setze ein', 60, 500), item('a) They', 60, 530)]) }];
  assert.deepEqual(detectAnchors(pg).filter((a) => !a.sub).map((a) => a.id), ['1', '2', '3']);
});

test('Zeilen: „k) … together.l) Sally …“ (Zweispaltenblatt, Text stößt aneinander) wird in k) und l) getrennt', () => {
  const pg = [{ wPt: 595, lines: groupLines([item('k) Tony and I play football together.', 60, 100, 200), item('l) Sally is my sister.', 262, 100, 100), item('m) My brothers', 60, 130)]) }];
  assert.ok(pg[0].lines.some((l) => /^l\) Sally/.test(l.text)) && pg[0].lines.some((l) => /^k\) Tony and I play football together\.$/.test(l.text)));
});

test('Anker: eine einzelne hohe Zahl („25. 305“ aus Foto-OCR einer Rechnung) ist keine Aufgabe', () => {
  const pg = [{ wPt: 595, ocr: true, lines: groupLines([item('7 : 4 = ____', 60, 100), item('25. 305', 60, 200), item('8 : 6 = ____', 60, 300)]) }];
  assert.deepEqual(detectAnchors(pg), []);
});

test('Lückentext: Foto-OCR liest den Text um die Lücken ohne Leerzeichen („1.Ichglaube,“) – trotzdem nur das Lückenwort', () => {
  const blanks = [
    { x0: 100, x1: 140, y: 20, left: '1.Ichglaube,', right: 'dumorgenkommst.' },
    { x0: 60, x1: 100, y: 40, left: '2.', right: 'Buch,' },
    { x0: 160, x1: 200, y: 40, left: 'Buch,', right: 'ichlese,istspannend.' },
  ];
  const ans = '1. Ich glaube, dass du morgen kommst.\n2. Das Buch, das ich lese, ist spannend.';
  assert.deepEqual(splitCloze(ans, ans, blanks, '').items, ['dass', 'Das', 'das']);
});

test('Lückentext: ein Wort, das etwas zu breit ist, wird schmaler (nicht kleiner) in die Lücke geschrieben', () => {
  const bl = [{ x0: 100, x1: 150, y: 100, room: 14, left: 'Im Winter hält er', right: '.' }];
  const region = { id: '1', kind: 'cloze', blanks: bl, table: null, x: 100, right: 500, qBottom: 86, question: '', zone: { y0: 70, y1: 110 } };
  const lay = layoutAnswer(region, 'Winterschlaf', { ...base, fsPt: 11.5, pageHmm: 297, pageWmm: 210 });
  const xs = lay.strokes.flatMap((s) => s.filter((_, k) => k % 3 === 0));
  assert.equal(lay.lines, 1);
  assert.equal(lay.overflow, false);
  assert.ok(lay.cap > 3, `cap ${lay.cap}`);
  assert.ok(Math.max(...xs) <= 150 / PT_MM - 0.3, `x ${Math.max(...xs)}`);
});

test('Teilaufgaben: Foto-OCR liest „c)“ als „€)“ und „g)“ als „8)“ – die Folge a) b) c) d) bleibt trotzdem erhalten', () => {
  const pg = [{ wPt: 595, ocr: true, lines: groupLines([item('EXERCISE 3 Setze diese Verben ein', 60, 100), item('a) When my grandparents were children', 60, 130), item('b) They', 60, 160), item('€) They', 60, 190), item('d) They', 60, 220), item('EXERCISE 4 Mehr', 60, 300), item('a) we play', 60, 330), item('f) he watch', 60, 360), item('8) they touch', 60, 390)]) }];
  assert.deepEqual(detectAnchors(pg).map((a) => a.id), ['3', '3a', '3b', '3c', '3d', '4', '4a']);
});

test('Teilaufgaben: Überschrift eingerückt (neben einem Symbol), a) b) c) … stehen weiter links', () => {
  const lines = [item('Aufgabe 2: Beantworte die Fragen', 116, 100), item('a) Wem mussten die Adeligen helfen?', 91, 160), item('b) Was erhielten Bischöfe?', 91, 200), item('c) Wie nannte man den Empfänger?', 91, 240), item('d) Wer entschied bei einem Streit?', 91, 280), item('a)', 181, 600), item('b)', 242, 560)];
  const ids = detectAnchors([{ wPt: 595, lines: groupLines(lines) }]).map((a) => a.id);
  assert.deepEqual(ids, ['2', '2a', '2b', '2c', '2d']);
});

test('Antwort: „Exercise 4“ hinter der letzten Aufgabe des Blatts (Foto nur einer Seite) wird nicht an die letzte Antwort gehängt', () => {
  const a = parseAnswers('**Exercise 1**\na) loved\n\n**Exercise 2**\nbought\n\n**Exercise 3**\ndid, went\n\n**Exercise 4**\nstayed, visited', { known: new Set(['1', '1a', '2', '3']) });
  assert.deepEqual(a.map((b) => b.id), ['1a', '2', '3', '4']);
  assert.equal(a.find((b) => b.id === '3').text, 'did, went');
});

test('Antwort: „Aufgabe 2 – Kreuzworträtsel:“ allein über den Teilantworten a) b) ist keine Antwort', () => {
  const a = parseAnswers('Aufgabe 2 – Kreuzworträtsel:\n\na) König\nb) Lehen\nc) Vasall', { known: new Set(['2', '2a', '2b', '2c']) });
  assert.deepEqual(a.map((b) => [b.id, b.text]), [['2a', 'König'], ['2b', 'Lehen'], ['2c', 'Vasall']]);
});

test('Rechentabelle: jede Zeile eine Gleichung mit leerer Zelle (Zahlenrätsel) – die fehlende Zahl kommt in die Zelle, auch mitten in der Zeile', () => {
  const cell = (x0, y0, text = '', w = 30) => ({ x0, x1: x0 + w, y0, y1: y0 + 30, empty: !text, text, w, h: 30 });
  const row = (y, a, op, b, e, c) => ({ cells: [cell(0, y, a), cell(30, y, op), cell(60, y, b), cell(90, y, e), cell(120, y, c)] });
  const table = [row(0, '20', '+', '5', '=', ''), row(30, '30', '-', '5', '=', ''), row(60, '27', '-', '', '=', '18'), row(90, '', '+', '1', '=', '30'), row(120, '28', '-', '', '=', '19')];
  const v = fillTable('Hier sind die Ergebnisse:\n\n20 + 5 = 25\n30 - 5 = 25\n27 - 9 = 18\n29 + 1 = 30\n28 – 9 = 19\n\nSuper gemacht!', table);
  const by = (x, y) => v.find((f) => f.cell.x0 === x && f.cell.y0 === y)?.value;
  assert.equal(by(120, 0), '25');
  assert.equal(by(120, 30), '25');
  assert.equal(by(60, 60), '9');
  assert.equal(by(0, 90), '29');
  assert.equal(by(60, 120), '9');
});

test('Tabelle: zwei Tabellen nebeneinander („Dezimalzahl | Zehnerbruch | gekürzt“ ×2) – jeder Block nach seinem Schlüssel', () => {
  const cell = (x0, y0, text = '', w = 60) => ({ x0, x1: x0 + w, y0, y1: y0 + 20, empty: !text && w > 100, text, w });
  const key = (x0, y0, t) => cell(x0, y0, t, 50);
  const blank = (x0, y0) => cell(x0, y0, '', 120);
  const row = (y, a, b) => ({ cells: [key(0, y, a), blank(50, y), blank(170, y), key(300, y, b), blank(350, y), blank(470, y)] });
  const table = [row(0, '24,6 m', '0,02'), row(20, '27,080 t', '5,25'), row(40, '3,875 kg', '3,126')];
  const ans = '| Dezimalzahl | Zehnerbruch | Gekürzter Bruch |\n|---|---|---|\n| 24,6 m | 246/10 | 123/5 |\n| 27,080 t | 27080/1000 | 677/25 |\n| 3,875 kg | 3875/1000 | 31/8 |\n| 0,02 | 2/100 | 1/50 |\n| 5,25 | 525/100 | 21/4 |\n| 3,126 | 3126/1000 | 1563/500 |';
  const v = fillTable(ans, table);
  const by = (x, y) => v.find((f) => f.cell.x0 === x && f.cell.y0 === y)?.value;
  assert.equal(by(50, 0), '246/10');
  assert.equal(by(170, 20), '677/25');
  assert.equal(by(350, 0), '2/100');
  assert.equal(by(470, 0), '1/50');
  assert.equal(by(470, 40), '1563/500');
});

test('Lückentext: mehrere Gleichungen „2,8 = ___  0,060 = ___ …“ in einer Zeile – jede Lücke nur nach dem Text seit der vorigen Lücke', () => {
  const blanks = [
    { x0: 97, x1: 126, y: 115, left: '2,8 =', right: '0,060 =' },
    { x0: 194, x1: 231, y: 115, left: '2,8 = 0,060 =', right: '30,503 =' },
    { x0: 307, x1: 344, y: 115, left: '2,8 = 0,060 = 30,503 =', right: '8,0044 =' },
    { x0: 412, x1: 457, y: 115, left: '2,8 = 0,060 = 30,503 = 8,0044 =', right: '' },
  ];
  const t = '2,8 = 28/10 = 2 8/10; 0,060 = 60/1000; 30,503 = 30 503/1000; 8,0044 = 8 44/10000';
  assert.deepEqual(splitCloze(t, t, blanks, '').items, ['28/10 = 2 8/10', '60/1000', '30 503/1000', '8 44/10000']);
});

test('Anker: Nummer links und Rechnung daneben („1   4 · 3 =“) ist Aufgabe 1, die Zeile einer Rechentabelle („20 + 5 =“) nicht', () => {
  const num = [item('1', 40, 100, 6), item('4 · 3 =', 100, 100, 40), item('2', 40, 140, 6), item('5 · 3 =', 100, 140, 40), item('3', 40, 180, 6), item('6 · 3 =', 100, 180, 40)];
  assert.deepEqual(detectAnchors([{ wPt: 595, lines: groupLines(num) }]).map((a) => a.id), ['1', '2', '3']);
  const tab = [];
  [['20', '+', '5', '='], ['21', '+', '7', '=']].forEach((r, i) => r.forEach((t, k) => tab.push(item(t, 40 + 30 * k, 100 + 60 * i, 8))));
  assert.deepEqual(detectAnchors([{ wPt: 595, lines: groupLines(tab) }]), []);
});

test('Lückentext: „nauta liber – Plural: nautae liberi“ – Gedankenstrich trennt, Beschriftung und schon gedrucktes Wort entfallen', () => {
  const blanks = [
    { x0: 445, x1: 745, y: 665, left: '→ lat: nauta', right: '' },
    { x0: 445, x1: 745, y: 710, left: '→ lat: nauta → Pl. lat.:', right: '' },
  ];
  for (const t of ['der freie Seemann: nauta liber – Plural: nautae liberi', 'nauta liber – nautae liberi']) {
    assert.deepEqual(splitCloze(t, t, blanks, 'der freie Seemann').items, ['liber', 'nautae liberi']);
  }
});

test('Lückentext: Antwort mit Fließtext und Formentabelle – Text in die ersten Lücken, Zellen (ohne Zeilenbeschriftung) in die letzten', () => {
  const mk = (x, y) => ({ x0: x, x1: x + 60, y, left: '', right: '' });
  const blanks = [mk(445, 665), mk(445, 710), mk(410, 800), mk(630, 800), mk(850, 800), mk(410, 860), mk(630, 860), mk(850, 860)];
  const raw = 'die neue Stadt: urbs nova – Plural: urbes novae\n\n**Vorsicht, Formenschlange!**\n\n| | Gen. Pl. f. | Dat. Sg. m. | Akk. Pl. n. |\n\n| miser | miserarum | misero | misera |\n| pulcher | pulchrarum | pulchro | pulchra |\n';
  const text = raw.replace(/\*\*/g, '');
  assert.deepEqual(splitCloze(raw, text, blanks, '').items, ['urbs nova', 'urbes novae', 'miserarum', 'misero', 'misera', 'pulchrarum', 'pulchro', 'pulchra']);
});

test('Markdown-Tabelle ohne Trennzeile, leere Ecke oben links: erste Zeile ist die Kopfzeile', () => {
  const t = mdTableRows('| | A | B |\n| x | 1 | 2 |\n| y | 3 | 4 |');
  assert.equal(t.header, true);
  assert.equal(mdTableRows('| a | b |\n| 1 | 2 |').header, false);
});

test('Textebene: doppelt gesetzte Zeichen an derselben Stelle („1“ als Schatten) zählen einmal – „1 Berechne“ ist Aufgabe 1, nicht 11', () => {
  const it = [item('1', 135, 84, 7), item('1', 135, 84, 7), item('Berechne, kürze und gib', 156, 86, 200), item('2', 135, 212, 7), item('2', 135, 212, 7), item('Berechne so', 156, 214, 100)];
  assert.deepEqual(detectAnchors([{ wPt: 595, lines: groupLines(it) }]).map((a) => a.id), ['1', '2']);
});

test('Tabelle: Zeile ohne Beschriftungszelle (Aufgabenmarke „a)“ liegt in der Beschriftung) – erste Antwortspalte ist die Beschriftung, nicht ein Wert', () => {
  const cell = (x0, empty) => ({ x0, x1: x0 + 100, y0: 0, y1: 20, w: 100, h: 20, empty, text: '' });
  const v = fillTable('| a) we / study | we study | we are studying |', [{ cells: [cell(177, true), cell(340, true)] }]);
  assert.deepEqual(v.map((f) => f.value), ['we study', 'we are studying']);
});

test('Überschriften ohne Punkt mit Nummern darunter: 1, 2, 2.1 … 2.3; Antwort „**2**“ + Liste → 2.1 …', () => {
  const items = [
    item('1', 40, 60, 6, 16), item('Suche im Wortpool das passende Adjektiv, bilde das Adverb.', 70, 62),
    item('Le premier jour, chez les Castano ne comprend pas.', 40, 100),
    item('2', 40, 300, 6, 16), item('Bilde Sätze: Adjektiv oder Adverb?', 70, 302),
    item('1. il préparer nerveux sa valise', 40, 340), item('2. il y mettre des vêtements chaud', 40, 400), item('3. il ne faut pas oublier', 40, 460),
  ];
  const ids = detectAnchors([{ wPt: 595, lines: groupLines(items) }]).map((a) => a.id);
  assert.deepEqual(ids, ['1', '2', '2.1', '2.2', '2.3']);
  const known = new Set(ids);
  const a = parseAnswers('**1**\nLe premier jour, ok.\n\n**2**\n1. Il prépare.\n2. Il met.\n3. Il ne faut pas.', { known });
  assert.deepEqual(a.map((b) => b.id), ['1', '2.1', '2.2', '2.3']);
});

test('Antwort „1. … 3.“ ohne Überschrift füllt die Unterpunkte 1.1 … 1.3', () => {
  const known = new Set(['1', '1.1', '1.2', '1.3', '2']);
  const a = parseAnswers('Hier die Verben:\n\n1. schwamm\n2. war\n3. verkroch', { known });
  assert.deepEqual(a.map((b) => b.id).filter((i) => i !== '0'), ['1.1', '1.2', '1.3']);
});

test('Zeilen: „a)3x b)4x c) 5x“ ohne Leerzeichen hinter der Klammer und „Cc)“ (Foto-OCR) werden in Teilaufgaben getrennt', () => {
  const pg = [{ wPt: 595, lines: groupLines([item('a)3x-2 = 10', 60, 100, 100), item('b)4x+3=6', 230, 100, 80), item('Cc)3x+1=7', 390, 100, 90)]) }];
  assert.deepEqual(pg[0].lines.map((l) => l.text.slice(0, 2)), ['a)', 'b)', 'c)']);
});

test('Foto-Scan: hellgrau gefüllter Auswahlkreis (○) wird als Kreis erkannt, nicht als Scheibe verworfen', () => {
  const c = canvas();
  const cx = 80 * K, cy = 400 * K, R = 5.5 * K;
  for (let y = Math.floor(cy - R - 3); y <= Math.ceil(cy + R + 3); y++) for (let x = Math.floor(cx - R - 3); x <= Math.ceil(cx + R + 3); x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= R - 1.2 * K) c.g[y * c.w + x] = 230; // graue Füllung
    else if (d <= R) c.g[y * c.w + x] = 208; // Rand (unscharf, heller als 200)
  }
  const s = scanPage(c.g, c.w, c.h, 1 / K, { occThreshold: 238, lineContrast: 12, threshold: 238 });
  assert.ok(s.cells.some((q) => q.ring && Math.abs((q.x0 + q.x1) / 2 - 80) < 3 && Math.abs((q.y0 + q.y1) / 2 - 400) < 3), 'Kreis erkannt');
});

test('Lückentext: „TEXT 1 …“ / „TEXT 2 …“ – jeder Lückentext bekommt nur seinen Teil der Antwort', () => {
  const bl = [
    { x0: 100, x1: 160, y: 100, room: 14, left: 'Ich', right: '(go) zur Schule.' },
    { x0: 100, x1: 160, y: 200, room: 14, left: 'Sie', right: '(sing).' },
    { x0: 300, x1: 360, y: 200, room: 14, left: 'Er', right: '(read).' },
  ];
  const heads = [{ y: 80, key: 'text 1' }, { y: 170, key: 'text 2' }];
  const region = { id: '1', kind: 'cloze', blanks: bl, heads, table: null, x: 100, right: 500, qBottom: 86, question: '', zone: { y0: 70, y1: 230 } };
  const lay = layoutAnswer(region, 'TEXT 1 - simple present\n1. gehe\n\nTEXT 2 - progressive\n1. is singing\n2. is reading', { ...base, fsPt: 11.5, pageHmm: 297, pageWmm: 210 });
  assert.deepEqual(lay.parts, ['gehe', 'is singing', 'is reading']);
});

test('Lückentext: ganzer Satz als Antwort, Lücken ohne Eintrag bleiben leer (Adverb nur in einer Lücke)', () => {
  const b = (left, right) => ({ left, right, x0: 0, x1: 100, y: 0 });
  const blanks = [b('1. Mercredi après-midi,', 'Moritz et Pierre'), b('Moritz et Pierre', ''), b('vont', 'en ville. (ensemble)')];
  const raw = '1. Mercredi après-midi, Moritz et Pierre vont ensemble en ville.';
  assert.deepEqual(splitCloze(raw, raw, blanks, '1. Mercredi après-midi, ___ Moritz et Pierre ___ vont ___ en ville. (ensemble)').items, ['', '', 'ensemble']);
});

test('Lückentext: Lücke am Zeilenende, Satz in der Antwort, Adverb nur in einer Lücke (ohne gedruckte Lückenmarken)', () => {
  const b = (left, right, y) => ({ left, right, x0: 0, x1: 100, y });
  const blanks = [b('1. Mercredi après-midi,', 'Moritz et Pierre', 119), b('Moritz et Pierre', '', 119), b('vont', 'en ville. (ensemble)', 142)];
  const raw = '1. Mercredi après-midi, Moritz et Pierre vont ensemble en ville.';
  assert.deepEqual(splitCloze(raw, raw, blanks, '').items, ['', '', 'ensemble']);
});

test('Tabelle mit Einheiten in den Zellen: Antwortzeilen gehören zur Zeile mit denselben Zahlen', () => {
  const C = (x0, x1, t, unit, o0, o1) => ({ x0, x1, y0: 0, y1: 20, w: x1 - x0, h: 20, empty: !!unit || !t, unit, ptext: t || '', text: t || '', ox0: o0, ox1: o1 });
  const table = [
    { cells: [C(108, 318, '23 mm'), C(318, 420, '', 'mm', 318, 498)] },
    { cells: [C(108, 260, '', 'cm', 108, 318), C(318, 498, '30 cm')] },
    { cells: [C(108, 318, '4,5 cm'), C(318, 420, '', 'cm', 318, 498)] },
    { cells: [C(108, 260, '', 'm', 108, 318), C(318, 498, '35 m')] },
  ];
  const raw = 'a) Quadrate:\n- Seite 23 mm → Umfang 92 mm\n- Umfang 30 cm → Seite 7,5 cm\n- Seite 4,5 cm → Umfang 18 cm\n- Umfang 35 m → Seite 8,75 m';
  assert.deepEqual(fillTable(raw, table).map((o) => o.value), ['92', '7,5', '18', '8,75']);
});
