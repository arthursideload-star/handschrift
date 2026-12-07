// Erkennung auf dem Gerät (js/paddle-ocr.js): Rechenteile ohne Modell und ohne Browser.
//   node --test tests/paddle-ocr.test.mjs
// Das Zusammenspiel mit den echten Modellen prüfen tests/board.e2e.mjs (im Browser) und tests/tafel-real/ (18 Fotos).
import test from 'node:test';
import assert from 'node:assert/strict';
import { detInput, convexHull, minAreaRect, rectCorners, dbBoxes, ctcDecode, charsToWords, latinMask, assembleLines, recCrop, REC_H } from '../js/paddle-ocr.js';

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
