// Erkennung auf dem Gerät (js/paddle-ocr.js): Rechenteile ohne Modell und ohne Browser.
//   node --test tests/paddle-ocr.test.mjs
// Das Zusammenspiel mit den echten Modellen prüfen tests/board.e2e.mjs (im Browser) und tests/tafel-real/ (18 Fotos).
import test from 'node:test';
import assert from 'node:assert/strict';
import { detInput, convexHull, minAreaRect, rectCorners, dbBoxes, ctcDecode, charsToWords, latinMask, assembleLines, recCrop, REC_H, chooseRegions, pickReadings, keptColumns, compactRows, mixDecode, mergeReadings, createEngine } from '../js/paddle-ocr.js';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} statt ${b}`);

test('Detektor-Eingabe: verkleinert auf maxSide, Seiten Vielfache von 32, BGR und normiert', () => {
  const w = 4000, h = 3000;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < rgba.length; i += 4) (rgba[i] = 255), (rgba[i + 3] = 255); // rot
  const r = detInput(rgba, w, h, 1600);
  assert.equal(r.rw, 1600);
  assert.equal(r.rh % 32, 0);
  assert.ok(Math.abs(r.rh - 1200) <= 16);
  const plane = r.rw * r.rh;
  close(r.data[0], (0 - 0.406) / 0.225, 1e-3, 'Kanal 0 = Blau');
  close(r.data[2 * plane], (1 - 0.485) / 0.229, 1e-3, 'Kanal 2 = Rot');
  // kleine Bilder werden nicht vergrößert (nur auf 32 gerundet)
  const s = detInput(new Uint8ClampedArray(1000 * 500 * 4), 1000, 500, 1600);
  assert.deepEqual([s.rw, s.rh], [992, 512]);
});

test('Detektor-Eingabe invertiert (dunkle Tafel): helle Kreide wird dunkle Schrift auf hellem Grund', () => {
  const w = 64, h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < rgba.length; i += 4) (rgba[i] = 255), (rgba[i + 3] = 255); // rot
  const r = detInput(rgba, w, h, 1600, { invert: true });
  const plane = r.rw * r.rh;
  close(r.data[0], (1 - 0.406) / 0.225, 1e-3, 'Blau 0 → 255');
  close(r.data[2 * plane], (0 - 0.485) / 0.229, 1e-3, 'Rot 255 → 0');
});

test('Geometrie: gedrehtes Rechteck aus Punkten zurückgewinnen, Ecken in fester Reihenfolge', () => {
  const rect = { cx: 100, cy: 60, w: 80, h: 20, angle: (12 * Math.PI) / 180 };
  const cs = rectCorners(rect);
  // Punkte im Inneren + Ecken → Hülle → kleinstes Rechteck
  const pts = [...cs];
  for (let k = 0; k < 50; k++) pts.push([cs[0][0] + (cs[2][0] - cs[0][0]) * (k / 50), cs[0][1] + (cs[2][1] - cs[0][1]) * (k / 50)]);
  const r = minAreaRect(convexHull(pts));
  close(r.w, 80, 0.01, 'Breite');
  close(r.h, 20, 0.01, 'Höhe');
  close(r.angle, rect.angle, 1e-6, 'Winkel');
  const [tl, tr, br, bl] = rectCorners(r);
  assert.ok(tl[0] < tr[0] && bl[0] < br[0] && tl[1] < bl[1] && tr[1] < br[1], 'oben links, oben rechts, unten rechts, unten links');
  // fast senkrechtes Rechteck: w bleibt die waagerechte Seite
  const v = minAreaRect(convexHull(rectCorners({ cx: 0, cy: 0, w: 30, h: 90, angle: Math.PI / 2 - 0.05 })));
  close(v.angle, -0.05, 1e-6, 'Winkel normiert');
  close(v.w, 90, 1e-6, 'w = lange Seite nach dem Normieren');
});

test('DB-Nachbearbeitung: zwei Textflächen → zwei Rechtecke, vergrößert („unclip“), Rauschen verworfen', () => {
  const pw = 200, ph = 100;
  const prob = new Float32Array(pw * ph);
  const fill = (x0, y0, x1, y1, v) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) prob[y * pw + x] = v;
  };
  fill(10, 10, 90, 22, 0.9); // Zeile 1: 80×12
  fill(20, 50, 180, 66, 0.8); // Zeile 2: 160×16
  fill(150, 85, 152, 87, 0.9); // Fleck 2×2 → zu klein
  fill(100, 30, 140, 40, 0.3); // schwach: über thresh, aber unter boxThresh
  const boxes = dbBoxes(prob, pw, ph).sort((a, b) => a.rect.cy - b.rect.cy);
  assert.equal(boxes.length, 2, JSON.stringify(boxes.map((b) => b.rect)));
  const d1 = (80 * 12 * 1.4) / (2 * (80 + 12));
  close(boxes[0].rect.w, 80 + 2 * d1, 0.5, 'Breite Zeile 1');
  close(boxes[0].rect.h, 12 + 2 * d1, 0.5, 'Höhe Zeile 1');
  close(boxes[1].rect.cx, 100, 0.5, 'Mitte Zeile 2');
  assert.ok(boxes.every((b) => b.score >= 0.45));
});

test('CTC: Wiederholungen und Leerzeichen, Wörter mit schwächstem Zeichen, Zeichenmaske', () => {
  const dict = ['a', 'b', 'c'];
  const C = dict.length + 2; // 0 = leer, 1…3 = a b c, 4 = Leerzeichen
  // Zeitschritte: a a _ b ␣ c c
  const steps = [[1, 0.9], [1, 0.7], [0, 0.99], [2, 0.6], [4, 0.95], [3, 0.8], [3, 0.85]];
  const probs = new Float32Array(steps.length * C);
  steps.forEach(([c, p], t) => {
    for (let k = 0; k < C; k++) probs[t * C + k] = (1 - p) / (C - 1);
    probs[t * C + c] = p;
  });
  const r = ctcDecode(probs, steps.length, C, dict);
  assert.equal(r.text, 'ab c');
  close(r.conf, (0.9 + 0.6 + 0.85) / 3, 1e-6, 'Mittel der Zeichen (höchster Wert je Zeichen)');
  const words = charsToWords(r.chars, steps.length);
  assert.deepEqual(words.map((w) => w.text), ['ab', 'c']);
  close(words[0].conf, 0.6, 1e-6, 'Wort = schwächstes Zeichen');
  close(words[0].mean, 0.75, 1e-6, 'Mittel');
  assert.ok(words[0].f0 < words[0].f1 && words[0].f1 <= words[1].f0 + 0.2);
  // Maske verbietet „c“: an seiner Stelle gewinnt das nächstbeste erlaubte Zeichen
  const mask = Uint8Array.from([1, 1, 1, 0, 1]);
  assert.equal(ctcDecode(probs, steps.length, C, dict, 0, mask).text.includes('c'), false);
});

test('Zeichenmaske: Latein, Umlaute, Griechisch, Pfeile und Mathematik ja – chinesische Zeichen nein', () => {
  const dict = ['a', '中', 'ä', '→', 'λ', '∫', 'ア'];
  assert.deepEqual([...latinMask(dict)], [1, 1, 0, 1, 1, 1, 1, 0, 1]);
});

test('Zeilen ausschneiden: Höhe 48, Breite nach Seitenverhältnis', () => {
  const w = 300, h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4).fill(200);
  const c = recCrop(rgba, w, h, [[10, 10], [250, 10], [250, 34], [10, 34]]);
  assert.equal(c.W, Math.round((REC_H * 240) / 24));
  const out = new Float32Array(3 * REC_H * c.W);
  c.write(out, c.W, 0);
  close(out[0], 200 / 127.5 - 1, 1e-3, 'normiert auf −1…1');
});

test('Lesereihenfolge: Spalten nacheinander, Stücke einer Zeile verbunden, weit entfernte getrennt', () => {
  const seg = (text, x0, y0, x1, y1, conf = 0.9) => ({ quad: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], text, conf, words: [] });
  const items = [
    // rechte Spalte zuerst gelistet (Reihenfolge der Erkennung ist beliebig)
    seg('rechts 1', 600, 20, 760, 50),
    seg('rechts 2', 600, 70, 780, 100),
    seg('links 1a', 20, 20, 120, 50),
    seg('links 1b', 135, 22, 260, 50), // gehört zu „links 1a“ (kleine Lücke)
    seg('links 2', 20, 70, 200, 100),
    seg('links 3', 20, 120, 220, 150),
  ];
  const lines = assembleLines(items);
  assert.deepEqual(lines.map((l) => l.text), ['links 1a links 1b', 'links 2', 'links 3', 'rechts 1', 'rechts 2']);
  assert.equal(new Set(lines.slice(0, 3).map((l) => l.region)).size, 1);
  assert.notEqual(lines[0].region, lines[3].region);
  close(lines[0].h, 30, 2, 'Schrifthöhe aus der Box');
});

// ------------------------------------------------------------------ zwei Detektionen, zwei Erkenner
const item = (x0, y0, x1, y1, words) => ({
  quad: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
  text: words.map((w) => w[0]).join(' '),
  conf: words.length ? words.reduce((a, w) => a + w[1], 0) / words.length : 0,
  words: words.map(([text, mean]) => ({ text, conf: mean, mean })),
});

test('Zwei Detektionen: je Bereich gewinnt die Seite mit mehr sicher gelesenen Zeichen, Einzelstellen nur wenn sicher', () => {
  const a = [
    item(0, 0, 200, 30, [['Kreide', 0.97], ['Tafel', 0.95]]), // Bereich 1: a liest sicher
    item(0, 50, 200, 80, [['Xq', 0.4]]), // Bereich 2: a liest Unsinn …
    item(0, 100, 100, 130, [['nur', 0.96]]), // nur in a
    item(0, 150, 100, 180, [['rauschen', 0.3]]), // nur in a, unsicher → entfällt
  ];
  const b = [
    item(5, 2, 190, 28, [['Kreicle', 0.6], ['Tafel', 0.94]]),
    item(0, 48, 90, 82, [['Satz', 0.98]]), // … b liest in Bereich 2 zwei Stücke sicher
    item(100, 48, 200, 82, [['zwei', 0.93]]),
    item(300, 0, 400, 30, [['rechts', 0.92]]), // nur in b, sicher → bleibt
  ];
  const r = chooseRegions(a, b);
  assert.deepEqual(r.map((it) => it.text).sort(), ['Kreide Tafel', 'Satz', 'nur', 'rechts', 'zwei']);
  // bei Gleichstand gewinnt die erste Seite
  const t = chooseRegions([item(0, 0, 100, 30, [['ab', 0.95]])], [item(0, 0, 100, 30, [['cd', 0.95]])]);
  assert.deepEqual(t.map((it) => it.text), ['ab']);
});

test('Zweiter Erkenner: Lesung nur übernommen, wenn sicherer und nicht leer', () => {
  const first = [{ text: 'Tafe1', conf: 0.7 }, { text: 'gut', conf: 0.99 }, { text: 'x', conf: 0.5 }];
  const used = pickReadings(first, [0, 2], [{ text: 'Tafel', conf: 0.9 }, { text: '', conf: 0.9 }]);
  assert.equal(used, 1);
  assert.deepEqual(first.map((x) => x.text), ['Tafel', 'gut', 'x']);
});

test('Mitteln: kompakte Spalten dekodieren genau wie die volle Ausgabe mit Maske', () => {
  const dict = ['a', '中', 'b', '字', 'c'], C = dict.length + 2, T = 30, mask = latinMask(dict);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const probs = new Float32Array(2 * T * C).map(() => rnd());
  const kept = keptColumns(C, dict, mask);
  assert.deepEqual([...kept.cols], [0, 1, 3, 5, 6]);
  assert.deepEqual(kept.dict, ['a', 'b', 'c']);
  for (const off of [0, T * C]) {
    const full = ctcDecode(probs, T, C, dict, off, mask);
    const comp = ctcDecode(compactRows(probs, off, T, C, kept.cols), T, kept.cols.length, kept.dict, 0, null);
    assert.equal(comp.text, full.text);
    close(comp.conf, full.conf, 1e-7);
  }
  // ohne Maske: alle Spalten
  assert.equal(keptColumns(C, dict, null).cols.length, C);
});

test('Mitteln: Zeitschritt für Zeitschritt gewichtet, gemeinsame Schritte bei verschieden breiten Stapeln', () => {
  const kept = keptColumns(4, ['a', 'b']); // Spalten: leer, a, b, Leerzeichen
  const rows = (T, peaks) => {
    const d = new Float32Array(T * 4);
    for (let t = 0; t < T; t++) {
      const p = peaks[t];
      if (p) for (const [c, v] of Object.entries(p)) d[t * 4 + +c] = v;
      else d[t * 4] = 1;
    }
    return { T, data: d };
  };
  // Schritt 1: erster Erkenner a 0,5 / b 0,45, zweiter b 0,5 / a 0,4 → gemittelt (w 0,6) b
  const a = rows(5, { 1: { 1: 0.5, 2: 0.45, 0: 0.05 } });
  const b = rows(7, { 1: { 2: 0.5, 1: 0.4, 0: 0.1 }, 6: { 1: 1 } }); // Schritt 6 nur im breiteren Stapel (Rand)
  const m = mixDecode(a, b, 0.6, kept);
  assert.equal(m.text, 'b');
  close(m.conf, 0.4 * 0.45 + 0.6 * 0.5, 1e-6);
});

test('Zweiter Erkenner: gemittelte Lesung zählt; gehen dabei Zeichen verloren, die sicherere Einzellesung', () => {
  const q = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const first = [
    { quad: q, text: 'Tafe1', conf: 0.7, words: [] },
    { quad: q, text: 'Kreide', conf: 0.9, words: [] },
    { quad: q, text: 'gut', conf: 0.95, words: [] },
    { quad: q, text: 'x', conf: 0.5, words: [] },
  ];
  const second = [
    { text: 'Tafel', conf: 0.6, words: [{ text: 'Tafel' }], own: { text: 'Tafel', conf: 0.8, words: [] } },
    // gemittelt nur 'Kr' (2 < 0,5 × 6): Zeichen verloren → sicherere Einzellesung (hier die erste)
    { text: 'Kr', conf: 0.5, words: [], own: { text: 'Kreise', conf: 0.85, words: [] } },
    { text: 'gut', conf: 0.9, words: [], own: { text: 'gut', conf: 0.97, words: [] } },
    // ohne gemittelte Lesung (kein own): wie bisher nur übernehmen, wenn sicherer und nicht leer
    { text: '', conf: 0.9, words: [] },
    // nur der erste sieht etwas, gemittelt bleibt nichts → nicht weglassen, erste (unsichere) Lesung bleibt
    { text: '', conf: 0, words: [], own: { text: '', conf: 0, words: [] } },
  ];
  first.push({ quad: q, text: 'F', conf: 0.6, words: [] });
  const changed = mergeReadings(first, [0, 1, 2, 3, 4], second);
  assert.equal(changed, 1);
  assert.deepEqual(first.map((x) => x.text), ['Tafel', 'Kreide', 'gut', 'x', 'F']);
  assert.equal(first[0].conf, 0.6, 'Sicherheit der gemittelten Lesung (uneinig → niedriger → eher markiert)');
  assert.equal(first[2].conf, 0.9);
  assert.equal(first[0].quad, q);
  assert.equal(first[0].own, undefined);
  // Sicherung greift: zweite Einzellesung sicherer → die wird genommen
  const f2 = [{ quad: q, text: 'Kreide', conf: 0.7, words: [] }];
  mergeReadings(f2, [0], [{ text: 'K', conf: 0.4, words: [], own: { text: 'Kreide!', conf: 0.9, words: [] } }]);
  assert.equal(f2[0].text, 'Kreide!');
});

/** Kleine Attrappe von ONNX Runtime: Detektor liefert eine feste Textfläche, Erkenner eine feste Lesung je Zeile. */
function fakeOrt({ smallP, bigP }) {
  const calls = { det: [], small: [], big: [] };
  const Tensor = class {
    constructor(type, data, dims) {
      Object.assign(this, { type, data, dims });
    }
  };
  const det = {
    inputNames: ['x'],
    outputNames: ['p'],
    run: async ({ x }) => {
      const [, , H, W] = x.dims;
      calls.det.push(x.data[0]); // erster Wert: verrät, ob invertiert wurde
      const prob = new Float32Array(W * H);
      for (let y = 8; y < 24; y++) for (let k = 8; k < 120; k++) prob[y * W + k] = 0.9;
      return { p: { dims: [1, 1, H, W], data: prob } };
    },
  };
  // Wörterbuch a, b; Klassen: 0 = leer, 1 = a, 2 = b, 3 = Leerzeichen; T = Breite/8
  const rec = (name, ch, p) => ({
    inputNames: ['x'],
    outputNames: ['y'],
    run: async ({ x }) => {
      const [B, , , W] = x.dims;
      calls[name].push(W);
      const T = W / 8, C = 4, data = new Float32Array(B * T * C);
      for (let b = 0; b < B; b++) for (let t = 0; t < T; t++) data[(b * T + t) * C + (t === 1 ? ch : 0)] = t === 1 ? p : 1;
      return { y: { dims: [B, T, C], data } };
    },
  });
  return { ort: { Tensor }, det, small: rec('small', 1, smallP), big: rec('big', 2, bigP), calls };
}
const fakeImg = () => ({ data: new Uint8ClampedArray(128 * 32 * 4).fill(0), width: 128, height: 32 });

test('Motor: kurze Zeilen auf 320 aufgefüllt; unsichere Zeilen liest der zweite Erkenner noch einmal', async () => {
  const f = fakeOrt({ smallP: 0.6, bigP: 0.97 });
  const eng = createEngine({ ort: f.ort, det: f.det, rec: f.small, rec2: f.big, dict: ['a', 'b'] });
  const r = await eng.read(fakeImg());
  assert.ok(f.calls.small.every((W) => W >= 320), `Breiten ${f.calls.small}`);
  assert.equal(f.calls.big.length, 1);
  assert.deepEqual(r.second, { lines: 1, used: 1 });
  assert.equal(r.lines[0].text, 'b');
  assert.equal(f.calls.det.length, 1); // helle Tafel: nur eine Detektion
  // sicher gelesen (≥ 98 %): kein zweiter Lauf
  const g = fakeOrt({ smallP: 0.99, bigP: 0.999 });
  const r2 = await createEngine({ ort: g.ort, det: g.det, rec: g.small, rec2: g.big, dict: ['a', 'b'] }).read(fakeImg());
  assert.equal(g.calls.big.length, 0);
  assert.deepEqual(r2.second, { lines: 0, used: 0 });
  assert.equal(r2.lines[0].text, 'a');
  // zweite Lesung unsicherer: gemittelt bleibt es bei der ersten
  const h = fakeOrt({ smallP: 0.8, bigP: 0.5 });
  const r3 = await createEngine({ ort: h.ort, det: h.det, rec: h.small, rec2: h.big, dict: ['a', 'b'] }).read(fakeImg());
  assert.equal(r3.lines[0].text, 'a');
  assert.deepEqual(r3.second, { lines: 1, used: 0 });
});

test('Motor: zweiter Erkenner erst bei Bedarf gestartet (Funktion); startet er nicht, bleibt die erste Lesung', async () => {
  // gebraucht: erst nach Zeilensuche und erstem Lesen gestartet, genau einmal je Foto
  const f = fakeOrt({ smallP: 0.6, bigP: 0.97 });
  const order = [];
  const det = { ...f.det, run: async (x) => (order.push('det'), f.det.run(x)) };
  const open = async () => (order.push('open'), f.big);
  const r = await createEngine({ ort: f.ort, det, rec: f.small, rec2: open, dict: ['a', 'b'] }).read(fakeImg());
  assert.deepEqual(order, ['det', 'open']);
  assert.equal(f.calls.small.length, 1, 'erstes Lesen vor dem Start');
  assert.deepEqual(r.second, { lines: 1, used: 1 });
  assert.equal(r.lines[0].text, 'b');
  // nicht gebraucht (alles sicher): gar nicht gestartet
  const g = fakeOrt({ smallP: 0.99, bigP: 0.999 });
  let opened = 0;
  const r2 = await createEngine({ ort: g.ort, det: g.det, rec: g.small, rec2: async () => (opened++, g.big), dict: ['a', 'b'] }).read(fakeImg());
  assert.equal(opened, 0);
  assert.deepEqual(r2.second, { lines: 0, used: 0 });
  // Start gescheitert (null): erste Lesung bleibt, second = null, Fortschritt endet bei 1
  const h = fakeOrt({ smallP: 0.6, bigP: 0.97 });
  const prog = [];
  const r3 = await createEngine({ ort: h.ort, det: h.det, rec: h.small, rec2: async () => null, dict: ['a', 'b'] }).read(fakeImg(), { onProgress: (p) => prog.push(p) });
  assert.equal(r3.second, null);
  assert.equal(r3.lines[0].text, 'a');
  assert.equal(h.calls.big.length, 0);
  assert.equal(prog[prog.length - 1], 1);
  assert.ok(prog.every((p, i) => i === 0 || p >= prog[i - 1]), 'Fortschritt nie rückwärts');
});

test('Motor: beide Erkenner-Ausgaben gemittelt; Sicherung gegen verlorene Zeichen; ohne Mitteln wie bisher', async () => {
  // Erkenner-Attrappe: Zeichen ch mit Sicherheit p im Zeitschritt tp, Rest leer
  const recAt = (calls, ch, p, tp) => ({
    inputNames: ['x'],
    outputNames: ['y'],
    run: async ({ x }) => {
      const [B, , , W] = x.dims;
      calls.push(W);
      const T = W / 8, C = 4, data = new Float32Array(B * T * C);
      for (let b = 0; b < B; b++) for (let t = 0; t < T; t++) {
        const o = (b * T + t) * C;
        if (t === tp) (data[o + ch] = p), (data[o] = 1 - p);
        else data[o] = 1;
      }
      return { y: { dims: [B, T, C], data } };
    },
  });
  const f = fakeOrt({ smallP: 0.5, bigP: 0.5 });
  const run = async (small, big, opts = {}) => {
    const cs = [], cb = [];
    const r = await createEngine({ ort: f.ort, det: f.det, rec: recAt(cs, ...small), rec2: recAt(cb, ...big), dict: ['a', 'b'], ...opts }).read(fakeImg());
    return { r, cs, cb };
  };
  // gleiche Stelle, uneinig: a 0,9 (klein) gegen b 0,8 (mittel) → gemittelt (0,4·0,9 = 0,36 gegen 0,6·0,8 = 0,48) b,
  // Sicherheit 0,48 statt 0,9 bzw. 0,8 (uneinig → eher markiert)
  const u = await run([1, 0.9, 1], [2, 0.8, 1]);
  assert.equal(u.r.lines[0].text, 'b');
  assert.ok(Math.abs(u.r.lines[0].conf - 48) < 0.2, `Sicherheit ${u.r.lines[0].conf}`);
  assert.deepEqual(u.r.second, { lines: 1, used: 1 });
  assert.ok(u.r.items.every((it) => it.probs === undefined && it.own === undefined), 'keine Rohausgaben im Ergebnis');
  // einig, aber um einen Zeitschritt versetzt: gemittelt bliebe nichts (je < leer) → Sicherung: sicherere Einzellesung
  const v = await run([1, 0.9, 1], [1, 0.8, 2]);
  assert.equal(v.r.lines[0].text, 'a');
  assert.ok(Math.abs(v.r.lines[0].conf - 90) < 0.2);
  assert.deepEqual(v.r.second, { lines: 1, used: 0 });
  // mixWeight null: nur die sicherere Lesung (bisheriges Verhalten)
  const w = await run([1, 0.9, 1], [2, 0.8, 1], { mixWeight: null });
  assert.equal(w.r.lines[0].text, 'a');
  const w2 = await run([1, 0.7, 1], [2, 0.8, 1], { mixWeight: null });
  assert.equal(w2.r.lines[0].text, 'b');
  // ohne zweiten Erkenner werden keine Ausgaben behalten
  const cs = [];
  const n = await createEngine({ ort: f.ort, det: f.det, rec: recAt(cs, 1, 0.9, 1), dict: ['a', 'b'] }).read(fakeImg());
  assert.equal(n.lines[0].text, 'a');
  assert.ok(n.items.every((it) => it.probs === undefined));
});

test('Motor: dunkle Tafel → zweite Detektion auf dem invertierten Bild; ohne zweiten Erkenner wie bisher', async () => {
  const f = fakeOrt({ smallP: 0.9, bigP: 0.95 });
  const r = await createEngine({ ort: f.ort, det: f.det, rec: f.small, dict: ['a', 'b'] }).read(fakeImg(), { dark: true });
  assert.equal(f.calls.det.length, 2);
  close(f.calls.det[0], (0 - 0.406) / 0.225, 1e-3, 'erste Detektion: Original');
  close(f.calls.det[1], (1 - 0.406) / 0.225, 1e-3, 'zweite Detektion: invertiert');
  assert.equal(r.second, null);
  assert.equal(r.lines.length, 1, 'gleiche Stelle aus beiden Detektionen nur einmal');
  assert.equal(r.lines[0].text, 'a');
});
