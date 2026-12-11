// Hausaufgabe mit dem echten Layout-Code der App und der synthetischen Testschrift erzeugen.
const R = new URL(process.argv[2] || '../..', 'file://' + process.cwd() + '/').pathname.replace(/\/$/, ''); // Repo-Pfad
const { layoutText } = await import(R + '/js/layout.js');
const { paperGeometry, paperOps } = await import(R + '/js/paper.js');
const { normalizeText } = await import(R + '/js/charset.js');
const { toQuads } = await import(R + '/js/geom.js');
const { buildFont } = await import(R + '/tests/bots/lib/glyphs.mjs');
const { writeFileSync } = await import('node:fs');
const font = buildFont({ variants: 3 });
const page = { w: 100, h: 122 };
const geo = paperGeometry('kariert', page, 0, 8);
const text = normalizeText([
  'Mathe - S. 87, Nr. 4',
  '',
  'a) 3x + 7 = 22  | -7',
  '3x = 15  | :3',
  'x = 5',
  'b) 2(x - 4) = 10',
  '2x - 8 = 10  | +8',
  '2x = 18  | :2',
  'x = 9',
  'c) Probe: 2(9 - 4) = 10',
].join('\n'), {});
const res = layoutText(text, font, { messiness: 0.4, slant: 0, letterSpacing: 1, wordSpacing: 1, page, geo, capHeight: geo.spacing * 0.62, seed: 7 });
const f = (v) => Math.round(v * 100) / 100;
const strokes = res.pages[0].strokes.map((s) => {
  const q = toQuads(s);
  const d = `M${f(q.start[0])} ${f(q.start[1])}` + q.segs.map(([cx, cy, x, y]) => `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`).join('');
  const xs = [q.start[0], ...q.segs.map((g) => g[2])], ys = [q.start[1], ...q.segs.map((g) => g[3])];
  return { d, x0: f(Math.min(...xs)), x1: f(Math.max(...xs)), y0: f(Math.min(...ys)), y1: f(Math.max(...ys)) };
});
const ops = paperOps('kariert', 'weiss', page, 0, 8);
const hw = JSON.stringify({ page, bg: ops.bg, ops: ops.ops, strokes, pages: res.pages.length, missing: [...(res.missing || [])] });
writeFileSync('hw.js', 'window.HW = ' + hw + ';\n');
console.log('strokes', strokes.length, 'pages', res.pages.length, 'missing', [...(res.missing || [])], 'paper ops', ops.ops.length);
