// Beispielbilder für die Startseite (img/beispiele/*.svg) – gezeichnet mit dem echten Layout-Code der App
// und der Beispielschrift (js/beispielschrift.json, echte Handschrift). Neu erzeugen: node scripts/beispiele.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutText } from '../js/layout.js';
import { layoutMindmap, parseMindmap, layoutTimeline, parseTimeline, layoutTable, parseTable } from '../js/diagrams.js';
import { paperGeometry, paperOps } from '../js/paper.js';
import { normalizeText } from '../js/charset.js';
import { toQuads } from '../js/geom.js';
import { unpackGlyphs } from '../js/schriftformat.js';
import { sheet, startText } from '../js/demo.js';

const OUT = join(fileURLToPath(new URL('..', import.meta.url)), 'img', 'beispiele');
mkdirSync(OUT, { recursive: true });
const font = { version: 1, glyphs: unpackGlyphs(JSON.parse(readFileSync(new URL('../js/beispielschrift.json', import.meta.url), 'utf8'))) };
const INK = '#1f2f6b';
const f2 = (v) => Math.round(v * 100) / 100;

function svg({ page, paper, strokes, pen = 0.45, crop, print = '', f = f2 }) {
  const [x0, y0, w, h] = crop || [0, 0, page.w, page.h];
  const ops = paper.ops
    .map((o) => (o.t === 'line' ? `<line x1="${f(o.x1)}" y1="${f(o.y1)}" x2="${f(o.x2)}" y2="${f(o.y2)}" stroke="${o.color}" stroke-width="${o.width}"/>` : `<circle cx="${f(o.x)}" cy="${f(o.y)}" r="${o.r}" fill="${o.color}"/>`))
    .join('');
  const groups = new Map();
  for (const s of strokes) {
    const c = s.color || INK;
    const q = toQuads(s);
    const d = `M${f(q.start[0])} ${f(q.start[1])}` + q.segs.map(([cx, cy, x, y]) => `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`).join('');
    groups.set(c, (groups.get(c) || '') + d);
  }
  const ink = [...groups].map(([c, d]) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${pen}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${Math.round(w * 6)}" height="${Math.round(h * 6)}"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${paper.bg}"/>${ops}${print}${ink}</svg>\n`;
}

const base = { messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1 };

// 1) Schreiben: Lernzettel auf liniertem Papier
{
  const page = { w: 148, h: 105 };
  const geo = paperGeometry('liniert', page, 0, 8);
  const text = normalizeText('Bio-Lernzettel: Die Zelle\nDer Zellkern enthält die Erbinformation. Die Mitochondrien liefern Energie. Nur Pflanzenzellen haben Chloroplasten. Dort findet die Fotosynthese statt.', {});
  const res = layoutText(text, font, { ...base, page, geo, capHeight: geo.spacing * 0.62, seed: 3 });
  writeFileSync(join(OUT, 'text.svg'), svg({ page, paper: paperOps('liniert', 'weiss', page, 0, 8), strokes: res.pages[0].strokes, crop: [0, 0, 148, 66] }));
}

// 2) Mindmap, bunt, gepunktet
{
  const page = { w: 210, h: 148 };
  const root = parseMindmap('Photosynthese\n  Licht\n    Sonne\n  Wasser\n    Wurzeln\n  CO2\n    Luft\n  Ergebnis\n    Zucker\n    Sauerstoff');
  const res = layoutMindmap(root, font, { ...base, page, margin: 8, cap: 5, colorful: true, seed: 5 });
  writeFileSync(join(OUT, 'mindmap.svg'), svg({ page, paper: paperOps('punkte', 'weiss', page, 0, 8), strokes: res.pages[0].strokes }));
}

// 3) Zeitstrahl, quer
{
  const page = { w: 210, h: 120 };
  const data = parseTimeline('1789: Sturm auf die Bastille\n1804: Napoleon wird Kaiser\n1815: Wiener Kongress\n1848: Märzrevolution');
  const res = layoutTimeline(data, font, { ...base, page, margin: 8, cap: 4.6, seed: 2, title: 'Geschichte', direction: 'waagerecht' });
  writeFileSync(join(OUT, 'zeitstrahl.svg'), svg({ page, paper: paperOps('leer', 'gelb', page, 0, 8), strokes: res.pages[0].strokes, crop: [0, 0, 210, 76] }));
}

// 4) Tabelle (aus ChatGPT), kariert
{
  const page = { w: 160, h: 110 };
  const data = parseTable('| Englisch | Deutsch |\n|---|---|\n| apple | Apfel |\n| house | Haus |\n| tree | Baum |\n| school | Schule |');
  const res = layoutTable(data, font, { ...base, page, margin: 8, cap: 4.4, seed: 4, title: 'Vokabeln', header: true });
  writeFileSync(join(OUT, 'tabelle.svg'), svg({ page, paper: paperOps('kariert', 'weiss', page, 0, 8), strokes: res.pages[0].strokes, crop: [0, 0, 160, 86] }));
}

// 5) Arbeitsblatt: gedruckte Fragen, Antworten von Hand
{
  const page = { w: 148, h: 105 };
  const tasks = [['1. Wie heißt der größte Planet?', 'Jupiter'], ['2. Woraus besteht ein Komet?', 'aus Eis und Staub'], ['3. Wie lange braucht die Erde um die Sonne?', '365 Tage, also ein Jahr']];
  let print = '<text x="10" y="13" font-size="6" font-weight="700">Unser Sonnensystem</text>';
  const strokes = [];
  tasks.forEach(([q, a], i) => {
    const y = 23 + i * 20;
    print += `<text x="10" y="${y}" font-size="4.4">${q}</text><path d="M10 ${y + 10.5}H138" stroke="#8a8f9c" stroke-width=".3"/>`;
    const geo = { spacing: 9, left: 13, right: 138, bottom: y + 11, firstBaseline: y + 10 };
    strokes.push(...layoutText(a, font, { ...base, page, geo, capHeight: 5.2, seed: 6 + i }).pages[0].strokes);
  });
  print = `<g font-family="Georgia,'Times New Roman',serif" fill="#1c2030">${print}</g>`;
  writeFileSync(join(OUT, 'arbeitsblatt.svg'), svg({ page, paper: { bg: '#fff', ops: [] }, strokes, print, crop: [0, 0, 148, 80] }));
}

// 6) Für die 404-Seite (img/404.svg): ein Zettel mit Notiz
{
  const page = { w: 120, h: 80 };
  const geo = paperGeometry('liniert', page, 0, 8);
  const text = normalizeText('Seite nicht gefunden …\nVielleicht ein Tippfehler im Link?\nAm besten zurück zum Anfang.', {});
  const res = layoutText(text, font, { ...base, messiness: 0.4, page, geo, capHeight: geo.spacing * 0.62, seed: 11 });
  writeFileSync(join(OUT, '..', '404.svg'), svg({ page, paper: paperOps('liniert', 'weiss', page, 0, 8), strokes: res.pages[0].strokes, crop: [0, 7, 120, 41] }));
}

// 7) Beispielblatt der Startseite: steht sofort da, die Vorschau (js/demo.js) zeichnet später genau dasselbe
for (const lang of ['de', 'en']) {
  const r = sheet(startText(lang), font);
  const f1 = (v) => Math.round(v * 10) / 10; // Zehntelmillimeter reichen, halbiert die Datei
  writeFileSync(join(OUT, lang === 'de' ? 'start.svg' : 'start-en.svg'), svg({ page: r.size, paper: r.ops, strokes: r.page.strokes, pen: r.pen.width, f: f1 }));
}

console.log('Beispiele in', OUT);
