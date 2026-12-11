// Handschrift für das Video – mit dem echten Layout-Code der App und der synthetischen Testschrift
// (wie scripts/beispiele.mjs). Schreibt scripts/tiktok/stage/handschrift.json: pro Blatt Papierlinien und
// die Striche in Schreibreihenfolge (als SVG-Pfad), damit das Video sie Strich für Strich zeichnen kann.
// Aufruf: node scripts/tiktok/handwriting.mjs
import { writeFileSync } from 'node:fs';
import { layoutText } from '../../js/layout.js';
import { paperGeometry, paperOps } from '../../js/paper.js';
import { normalizeText } from '../../js/charset.js';
import { toQuads } from '../../js/geom.js';
import { buildFont } from '../../tests/bots/lib/glyphs.mjs';

const font = buildFont({ variants: 3 });
const f = (v) => Math.round(v * 100) / 100;
const base = { messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1 };

function sheet(text, { page, paper = 'liniert', color = 'weiss', seed = 3, cap = 0.62, messiness }) {
  const geo = paperGeometry(paper, page, 0, 8);
  const res = layoutText(normalizeText(text, {}), font, { ...base, ...(messiness != null ? { messiness } : {}), page, geo, capHeight: geo.spacing * cap, seed });
  const ops = paperOps(paper, color, page, 0, 8);
  const strokes = res.pages[0].strokes.map((s) => {
    const q = toQuads(s);
    let len = 0, [px, py] = q.start;
    for (const [, , x, y] of q.segs) { len += Math.hypot(x - px, y - py); px = x; py = y; }
    return { d: `M${f(q.start[0])} ${f(q.start[1])}` + q.segs.map(([cx, cy, x, y]) => `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`).join(''), len: f(len) };
  });
  const nums = strokes.flatMap((k) => k.d.replace(/[MQ]/g, ' ').trim().split(/\s+/).map(Number));
  const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
  return {
    w: page.w, h: page.h, bg: ops.bg, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(f),
    lines: ops.ops.filter((o) => o.t === 'line').map((o) => [f(o.x1), f(o.y1), f(o.x2), f(o.y2), o.color, o.width]),
    strokes,
  };
}

const page = { w: 148, h: 200 };
const out = {
  // Seiten des Aufsatzes (Ergebnis der App)
  aufsatz: [
    sheet('Mein schönstes Erlebnis\nIn den Sommerferien waren wir am Meer. Jeden Morgen bin ich mit meinem Bruder zum Strand gelaufen. Das Wasser war kalt, aber wir sind trotzdem geschwommen. Am Abend haben wir am Feuer gesessen und Sterne gezählt. Einmal haben wir sogar eine Robbe gesehen. Sie lag ganz ruhig auf einem Stein und hat uns angeschaut. Mein Bruder wollte sie unbedingt streicheln, aber Papa hat gesagt, dass man wilde Tiere in Ruhe lassen muss. Also haben wir nur Fotos gemacht. Am Nachmittag haben wir eine riesige Sandburg mit Türmen, Mauern und einem Graben gebaut. Als die Flut kam, ist alles eingestürzt, aber das war uns egal. Wir haben einfach am nächsten Tag eine neue gebaut, noch größer als die erste.', { page, seed: 3 }),
    sheet('Am dritten Tag hat es den ganzen Tag geregnet. Wir haben im Zelt Karten gespielt und Kakao getrunken. Mein Bruder hat immer verloren und wollte trotzdem weiterspielen. Am Nachmittag sind wir mit Regenjacken zum Hafen gelaufen und haben den Fischern zugeschaut. Das war spannender, als ich gedacht hätte. Ein alter Fischer hat uns erklärt, wie man Netze flickt, und uns einen kleinen Krebs gezeigt. Danach waren wir völlig durchnässt und mussten lachen. Abends gab es Fischbrötchen und heiße Suppe. Ich glaube, das war das beste Essen der ganzen Ferien. In der Nacht hat der Regen auf das Zelt getrommelt, und ich bin sofort eingeschlafen.', { page, seed: 7 }),
    sheet('Am letzten Abend sind wir noch einmal ans Wasser gegangen. Die Sonne ging unter und der Himmel war ganz orange. Ich habe mir vorgenommen, nächstes Jahr wiederzukommen. Diese Ferien werde ich nie vergessen, weil wir so viel zusammen erlebt haben. Auf der Heimfahrt haben wir im Auto Lieder gesungen und Mama hat die ganze Zeit gelacht. Zu Hause habe ich alle Muscheln in ein Glas gelegt. Es steht jetzt auf meinem Schreibtisch, und jedes Mal, wenn ich es anschaue, denke ich an das Meer, an die Robbe und an unsere Sandburgen.', { page, seed: 11 }),
  ],
  // Arbeitsauftrag der Lehrerin (rot)
  auftrag: sheet('Aufsatz: Mein schönstes Erlebnis\nAbgabe: Montag, 8 Uhr\nMindestens 4 Seiten!\nNur mit der Hand geschrieben.', { page: { w: 148, h: 100 }, seed: 5, messiness: 0.2 }),
  // Tafel: die nächste Aufgabe
  tafel: sheet('Nächste Woche:\nAufsatz, 8 Seiten!', { page: { w: 160, h: 70 }, paper: 'leer', seed: 9, cap: 0.9, messiness: 0.25 }),
  // getippter Satz → Handschrift (Fähigkeit 1)
  satz: sheet('Mein schönstes Erlebnis\nIn den Sommerferien waren wir am Meer.', { page: { w: 148, h: 46 }, seed: 3 }),
};
writeFileSync(new URL('./stage/handschrift.json', import.meta.url), JSON.stringify(out));
console.log('Striche:', Object.entries(out).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map((s) => s.strokes.length).join('+') : v.strokes.length}`).join(', '));
