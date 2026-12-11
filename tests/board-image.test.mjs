// Foto → Handschrift: Bildvorverarbeitung auf synthetischen Tafelfotos (ohne Browser).
//   node --test tests/board-image.test.mjs
// Die Bilder werden hier gezeichnet: Tafel mit „Kreideschrift“ (Striche), Lichtverlauf, Schatten,
// Rauschen, perspektivisch in eine Wand gesetzt. Geprüft wird, dass die Tafel gefunden wird und dass das
// Ebnen den Hintergrund glättet, ohne die Schrift zu verändern.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findBoardQuad, enhanceBoard, estimateLetterSize, planImages, fitVision, visionTokens, boardColor, warpBoard, toGray, VISION, darkForQuad } from '../js/board-image.js';
import { homography } from '../js/ws-scan.js';
import { mulberry32 } from '../js/util.js';

// ---------------------------------------------------------------- Zeichenhilfen
function image(w, h, [r, g, b]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) (d[i] = r), (d[i + 1] = g), (d[i + 2] = b), (d[i + 3] = 255);
  return { data: d, w, h };
}
function line(img, x0, y0, x1, y1, width, col, mask) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
  const r = width / 2;
  for (let k = 0; k <= n; k++) {
    const cx = x0 + ((x1 - x0) * k) / n, cy = y0 + ((y1 - y0) * k) / n;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= img.w || y >= img.h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        const i = (y * img.w + x) * 4;
        img.data[i] = col[0];
        img.data[i + 1] = col[1];
        img.data[i + 2] = col[2];
        if (mask) mask[y * img.w + x] = 1;
      }
    }
  }
}
/** Zeilen aus „Buchstaben“ (je 2–3 Striche) in Buchstabenhöhe lh. */
function writeText(img, { x0, y0, x1, y1, lh, width, col, seed = 1, mask }) {
  const rng = mulberry32(seed);
  for (let y = y0 + lh; y < y1; y += lh * 1.9) {
    let x = x0;
    while (x < x1 - lh) {
      const word = 2 + Math.floor(rng() * 6);
      for (let k = 0; k < word && x < x1 - lh; k++) {
        const w = lh * (0.45 + rng() * 0.25);
        line(img, x, y, x + w * 0.3, y - lh, width, col, mask);
        line(img, x + w * 0.3, y - lh, x + w, y, width, col, mask);
        if (rng() < 0.6) line(img, x + w * 0.15, y - lh * 0.45, x + w * 0.85, y - lh * 0.45, width, col, mask);
        x += w + lh * 0.25;
      }
      x += lh * 0.8;
    }
  }
}
/** Licht und Schatten: Helligkeitsfaktor je Pixel, Rauschen */
function light(img, f, noise = 0, seed = 2) {
  const rng = mulberry32(seed);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const k = f(x / img.w, y / img.h);
      const i = (y * img.w + x) * 4;
      const nz = noise ? (rng() - 0.5) * 2 * noise : 0;
      for (let c = 0; c < 3; c++) img.data[i + c] = img.data[i + c] * k + nz;
    }
  }
}
/** Tafelbild perspektivisch in eine Szene setzen. quad = Ecken der Tafel in der Szene. */
function place(board, scene, quad) {
  const H = homography(quad, [[0, 0], [board.w - 1, 0], [board.w - 1, board.h - 1], [0, board.h - 1]]);
  for (let y = 0; y < scene.h; y++) {
    for (let x = 0; x < scene.w; x++) {
      const z = H[6] * x + H[7] * y + 1;
      const u = Math.round((H[0] * x + H[1] * y + H[2]) / z), v = Math.round((H[3] * x + H[4] * y + H[5]) / z);
      if (u < 0 || v < 0 || u >= board.w || v >= board.h) continue;
      const i = (y * scene.w + x) * 4, j = (v * board.w + u) * 4;
      scene.data[i] = board.data[j];
      scene.data[i + 1] = board.data[j + 1];
      scene.data[i + 2] = board.data[j + 2];
    }
  }
  return scene;
}
const near = (q, ref, tol) => q.every(([x, y], i) => Math.hypot(x - ref[i][0], y - ref[i][1]) <= tol);
const stats = (vals) => {
  const m = vals.reduce((a, v) => a + v, 0) / vals.length;
  return { mean: m, std: Math.sqrt(vals.reduce((a, v) => a + (v - m) ** 2, 0) / vals.length) };
};

// ---------------------------------------------------------------- Tests
test('grüne Tafel, schräg fotografiert: Ecken gefunden, Art „green“', () => {
  const board = image(900, 520, [38, 78, 58]);
  writeText(board, { x0: 40, y0: 30, x1: 860, y1: 480, lh: 26, width: 4, col: [225, 230, 220] });
  const scene = image(1200, 900, [196, 186, 165]); // Wand
  const quad = [[170, 160], [1080, 110], [1050, 760], [140, 690]];
  place(board, scene, quad);
  light(scene, (x, y) => 0.75 + 0.35 * x, 4); // Licht von rechts, etwas Rauschen
  const res = findBoardQuad(scene.data, scene.w, scene.h);
  assert.equal(res.kind, 'green');
  assert.ok(res.dark);
  assert.ok(res.quad, 'Tafel gefunden');
  assert.ok(near(res.quad, quad, 0.03 * scene.w), `Ecken: ${JSON.stringify(res.quad.map((p) => p.map(Math.round)))}`);
});

test('schwarze Tafel, gedreht (schiefes Foto): Ecken gefunden', () => {
  const board = image(800, 500, [30, 32, 34]);
  writeText(board, { x0: 30, y0: 30, x1: 770, y1: 470, lh: 24, width: 4, col: [230, 230, 230], seed: 5 });
  const scene = image(1100, 900, [150, 140, 120]);
  const a = (8 * Math.PI) / 180, cx = 550, cy = 450;
  const rot = ([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
  const quad = [[170, 210], [930, 210], [930, 690], [170, 690]].map(rot);
  place(board, scene, quad);
  const res = findBoardQuad(scene.data, scene.w, scene.h);
  assert.equal(res.kind, 'black');
  assert.ok(res.quad && near(res.quad, quad, 0.03 * scene.w), `Ecken: ${JSON.stringify(res.quad)}`);
});

test('Whiteboard vor Wand: Ecken gefunden; Tafel füllt das Foto: kein Zuschnitt', () => {
  const board = image(900, 560, [236, 238, 240]);
  writeText(board, { x0: 40, y0: 30, x1: 860, y1: 520, lh: 28, width: 4, col: [30, 50, 160], seed: 9 });
  const scene = image(1200, 900, [120, 110, 95]);
  const quad = [[150, 170], [1060, 140], [1080, 760], [130, 730]];
  place(board, scene, quad);
  const res = findBoardQuad(scene.data, scene.w, scene.h);
  assert.equal(res.kind, 'white');
  assert.ok(res.quad && near(res.quad, quad, 0.03 * scene.w), `Ecken: ${JSON.stringify(res.quad)}`);
  const full = image(1000, 700, [40, 80, 60]);
  writeText(full, { x0: 20, y0: 20, x1: 980, y1: 680, lh: 30, width: 4, col: [230, 230, 230] });
  assert.equal(findBoardQuad(full.data, full.w, full.h).quad, null, 'ganzes Bild bleibt');
});

test('Ebnen: Schatten auf der Tafel verschwinden, die Schrift bleibt unverändert (Maske ≈ Original)', () => {
  const W = 1000, H = 600;
  const board = image(W, H, [40, 82, 60]);
  const truth = new Uint8Array(W * H);
  writeText(board, { x0: 30, y0: 20, x1: 970, y1: 580, lh: 28, width: 4, col: [220, 225, 215], mask: truth, seed: 3 });
  // harter Schatten links oben + Verlauf
  light(board, (x, y) => (x < 0.35 && y < 0.6 ? 0.45 : 1) * (0.8 + 0.3 * y), 3);
  const before = [], after = [];
  const out = enhanceBoard(board.data, W, H);
  assert.ok(out.dark);
  const g0 = toGray(board.data, W, H), g1 = toGray(out.data, W, H);
  for (let i = 0; i < W * H; i += 3) if (!truth[i] && !truth[i + 1] && !truth[i - 1]) (before.push(g0[i]), after.push(g1[i]));
  const sb = stats(before), sa = stats(after);
  assert.ok(sa.std < sb.std * 0.4, `Tafelgrund gleichmäßiger: ${sb.std.toFixed(1)} → ${sa.std.toFixed(1)}`);
  // Schriftmaske nach dem Ebnen (feste Schwelle zwischen Grund und Kreide) gegen die gezeichnete Wahrheit
  const thr = (sa.mean + 200) / 2;
  let inter = 0, uni = 0;
  for (let i = 0; i < W * H; i++) {
    const a = g1[i] > thr, b = !!truth[i];
    if (a && b) inter++;
    if (a || b) uni++;
  }
  assert.ok(inter / uni > 0.88, `Schrift deckungsgleich (IoU ${(inter / uni).toFixed(3)})`);
});

test('Ebnen: Whiteboard mit Lichtverlauf und Spiegelung → weißer Grund, Stiftfarben bleiben', () => {
  const W = 900, H = 560;
  const board = image(W, H, [228, 230, 232]);
  writeText(board, { x0: 30, y0: 20, x1: 440, y1: 540, lh: 26, width: 4, col: [200, 30, 30], seed: 4 }); // rot
  writeText(board, { x0: 470, y0: 20, x1: 870, y1: 540, lh: 26, width: 4, col: [25, 40, 150], seed: 6 }); // blau
  light(board, (x, y) => 0.62 + 0.38 * x + (Math.hypot(x - 0.7, y - 0.3) < 0.12 ? 0.12 : 0), 2);
  const out = enhanceBoard(board.data, W, H);
  assert.equal(out.dark, false);
  const g = toGray(out.data, W, H);
  const bg = [];
  for (let y = 5; y < H; y += 7) for (let x = 5; x < W; x += 7) if (g[y * W + x] > 150) bg.push(g[y * W + x]);
  assert.ok(stats(bg).mean > 238, `Grund weiß: ${stats(bg).mean.toFixed(1)}`);
  // rote Striche bleiben rot, blaue blau
  let red = 0, blue = 0, redOk = 0, blueOk = 0;
  for (let i = 0; i < W * H; i++) {
    const r = out.data[i * 4], gg = out.data[i * 4 + 1], b = out.data[i * 4 + 2];
    if (g[i] > 200) continue;
    if (i % W < 440) (red++, r > gg + 60 && r > b + 60 && redOk++);
    else if (i % W > 470) (blue++, b > r + 50 && blueOk++);
  }
  assert.ok(redOk / red > 0.9 && blueOk / blue > 0.9, `Farben: rot ${(redOk / red).toFixed(2)}, blau ${(blueOk / blue).toFixed(2)}`);
});

test('Schriftgröße schätzen und Ausschnitte planen (kleine Schrift auf großer Tafel)', () => {
  const W = 1800, H = 1000;
  const board = image(W, H, [40, 80, 60]);
  writeText(board, { x0: 30, y0: 20, x1: W - 30, y1: H - 20, lh: 30, width: 4, col: [225, 225, 225], seed: 8 });
  const est = estimateLetterSize(board.data, W, H, true);
  assert.ok(est.letterPx > 30 * 0.75 && est.letterPx < 30 * 1.35, `Buchstabenhöhe ≈ 30 px: ${est.letterPx}`);
  // große Schrift → keine Ausschnitte
  assert.equal(planImages(W, H, 30).tiles.length, 0);
  // sehr großes Foto mit kleiner Schrift → überlappende Ausschnitte, jeder innerhalb der Grenzen
  const plan = planImages(6000, 3400, 22);
  assert.ok(plan.tiles.length >= 2, `Ausschnitte: ${plan.tiles.length}`);
  for (const t of [plan.overview, ...plan.tiles.map((t) => t.out)]) {
    assert.ok(Math.max(t.w, t.h) <= VISION.maxEdge && visionTokens(t.w, t.h) <= VISION.maxTokens);
  }
  // Ausschnitte decken das ganze Bild ab
  const cover = (x, y) => plan.tiles.some((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h);
  for (const [x, y] of [[0, 0], [5999, 0], [0, 3399], [5999, 3399], [3000, 1700]]) assert.ok(cover(x, y));
});

test('KI-Bildgröße: lange Kante ≤ 2576 px und ≤ 4784 Token, Seitenverhältnis bleibt', () => {
  for (const [w, h] of [[4032, 3024], [3024, 4032], [4000, 1000], [800, 600], [2576, 1449]]) {
    const f = fitVision(w, h);
    assert.ok(Math.max(f.w, f.h) <= 2576 && visionTokens(f.w, f.h) <= 4784, `${w}×${h} → ${f.w}×${f.h}`);
    assert.ok(Math.abs(f.w / f.h - w / h) < 0.01);
    if (w <= 1000) assert.equal(f.w, w, 'kleine Bilder werden nicht vergrößert');
  }
  // entzerren behält das Seitenverhältnis der Tafel
  const img = image(400, 300, [40, 80, 60]);
  const out = warpBoard(img.data, 400, 300, [[0, 0], [399, 0], [399, 299], [0, 299]], 200);
  assert.equal(out.w, 200);
  assert.equal(out.h, 150);
  assert.equal(boardColor(img.data, 400, 300).kind, 'green');
});

test('Kreide oder Stift? Helle grüne Tafel bleibt Kreidetafel, Whiteboard und Papier bleiben hell', () => {
  // gut ausgeleuchtete grüne Tafel (Mitte heller als 115, wie R05/R10/X02 in tests/tafel-real): Kreide ist heller
  const bright = image(900, 600, [128, 150, 132]);
  writeText(bright, { x0: 30, y0: 20, x1: 870, y1: 580, lh: 30, width: 4, col: [235, 240, 232], seed: 11 });
  let c = boardColor(bright.data, 900, 600);
  assert.ok(c.L >= 115, `hell: L ${c.L.toFixed(0)}`);
  assert.equal(c.dark, true, `Kreide heller als der Grund (Polarität ${c.polarity.toFixed(2)})`);
  assert.equal(c.kind, 'green');
  // Whiteboard mit dunklem Stift: hell
  const wb = image(900, 600, [214, 218, 216]);
  writeText(wb, { x0: 30, y0: 20, x1: 870, y1: 580, lh: 30, width: 4, col: [30, 40, 120], seed: 12 });
  c = boardColor(wb.data, 900, 600);
  assert.equal(c.dark, false);
  assert.equal(c.kind, 'white');
  // graues Whiteboard mit hellem Lichtfleck, aber dunkler Schrift: bleibt hell
  light(wb, (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.15 ? 1.15 : 0.7));
  assert.equal(boardColor(wb.data, 900, 600).dark, false);
  // Blatt bei wenig Licht (Mitte dunkler als 115), dunkle Schrift: hell behandeln
  const dim = image(900, 600, [120, 116, 108]);
  writeText(dim, { x0: 30, y0: 20, x1: 870, y1: 580, lh: 26, width: 3, col: [20, 20, 25], seed: 13 });
  light(dim, () => 0.85);
  c = boardColor(dim.data, 900, 600);
  assert.ok(c.L < 115, `dunkel: L ${c.L.toFixed(0)}`);
  assert.equal(c.dark, false, `dunkle Schrift auf grauem Grund (Polarität ${c.polarity.toFixed(2)})`);
  // leere dunkle Tafel (keine Schrift): wie bisher nach der Helligkeit
  assert.equal(boardColor(image(400, 300, [40, 80, 60]).data, 400, 300).dark, true);
});

test('Tafelfarbe im gewählten Ausschnitt: verschobene Ecken → im Ausschnitt neu messen, unveränderte → Erkennung des Fotos', () => {
  // wie N15 in tests/tafel-real: grüne Kreidetafel oben links, die Bildmitte zeigt helle Gegenstände mit dunklen Mustern
  const scene = image(900, 600, [215, 210, 200]);
  writeText(scene, { x0: 20, y0: 20, x1: 880, y1: 580, lh: 28, width: 3, col: [60, 50, 40], seed: 21 });
  const board = image(420, 270, [62, 104, 82]);
  writeText(board, { x0: 15, y0: 15, x1: 405, y1: 255, lh: 30, width: 4, col: [225, 232, 222], seed: 22 });
  for (let y = 0; y < board.h; y++) {
    for (let x = 0; x < board.w; x++) {
      const i = (y * board.w + x) * 4, j = ((y + 20) * scene.w + x + 20) * 4;
      for (let c = 0; c < 4; c++) scene.data[j + c] = board.data[i + c];
    }
  }
  const det = findBoardQuad(scene.data, 900, 600);
  assert.equal(det.dark, false, 'ganzes Foto: hell (so misst es die Erkennung des Fotos)');
  const quad = [[20, 20], [439, 20], [439, 289], [20, 289]]; // vom Nutzer auf die Tafel gezogen
  assert.equal(darkForQuad(det, quad), undefined, 'verschobene Ecken: im Ausschnitt neu bestimmen');
  const crop = warpBoard(scene.data, 900, 600, quad, 3200);
  assert.equal(boardColor(crop.data, crop.w, crop.h).dark, true, 'im Ausschnitt: helle Kreide auf dunklem Grund');
  // unveränderte (oder nur um Rundung verschobene) Ecken und ganzes Foto ohne Ecken: Erkennung des Fotos
  const q = [[10, 12], [880, 15], [870, 590], [12, 580]];
  assert.equal(darkForQuad({ quad: q, dark: true }, q.map(([x, y]) => [x + 1, y - 1.5])), true);
  assert.equal(darkForQuad({ quad: q, dark: false }, q.map(([x, y]) => [x, y])), false);
  assert.equal(darkForQuad({ quad: q, dark: true }, q.map(([x, y], i) => (i === 2 ? [x - 40, y] : [x, y]))), undefined);
  assert.equal(darkForQuad({ quad: null, dark: true }, null), true);
  assert.equal(darkForQuad({ quad: null, dark: false }, [[0, 0], [899, 0], [899, 599], [0, 599]]), undefined);
  assert.equal(darkForQuad({ quad: q, dark: true }, null), undefined);
  assert.equal(darkForQuad(null, q), undefined);
});
