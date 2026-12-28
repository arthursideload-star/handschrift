// Rechnet aus dem Drehbuch den Zeitplan: wann welche Szene läuft und wann welches Wort dran ist.
//   node zeitplan.mjs stumm      Wortzeiten geschätzt (Lesetempo), für die Fassung ohne Ton
//   node zeitplan.mjs stimmen    Wortzeiten und Längen aus den echten Aufnahmen (stimmen/zeiten.json)
// Bild, Untertitel und Ton lesen alle nur daten/zeitplan-<fassung>.json. Deshalb passt nach neuen Stimmen alles von allein.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
const DIR = new URL('.', import.meta.url).pathname;
const FPS = 60;
const bild = (t) => Math.round(t * FPS) / FPS;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Geschätzte Sprechdauer je Wort, damit die stumme Fassung denselben Rhythmus hat wie eine gesprochene. */
export function schaetze(text) {
  let t = 0;
  return text.split(' ').map((w) => {
    const n = w.replace(/[^\p{L}\p{N}]/gu, '').length;
    const d = w.startsWith('POV') ? 0.46 : Math.max(0.14, 0.055 + 0.042 * n);
    const e = [t, t + d];
    t += d + (/[.?!]$/.test(w) ? 0.3 : /:$/.test(w) ? 0.14 : 0.015);
    return e;
  });
}

export function plane(buch, zeiten = null) {
  let cursor = 0;
  const zeilen = [];
  for (const z of buch.zeilen) {
    const worte = z.text.split(' ');
    const a = zeiten?.[z.id];
    if (zeiten && !a) throw new Error(`Für ${z.id} fehlt die Stimme („${z.text}“)`);
    const w = a ? a.worte : schaetze(z.text);
    if (w.length !== worte.length) throw new Error(`${z.id}: ${w.length} Wortzeiten für ${worte.length} Wörter`);
    const laenge = a ? a.dauer : w[w.length - 1][1];
    const s0 = bild(cursor);
    const v0 = s0 + z.vor;
    const s1 = bild(Math.max(s0 + z.mindestens, v0 + laenge + z.nach));
    zeilen.push({
      id: z.id, szene: z.szene, sprecher: z.sprecher, text: z.text, schild: z.schild || null, bild: z.bild,
      sofort: !!z.sofort, blase: !!z.blase, stempel: !!z.stempel, datei: a?.datei || null,
      s0: r3(s0), s1: r3(s1), t0: r3(v0), t1: r3(v0 + laenge),
      worte: worte.map((x, i) => ({ w: x, t0: r3(v0 + w[i][0]), t1: r3(v0 + w[i][1]) })),
    });
    cursor = s1;
  }
  return { fps: FPS, dauer: r3(cursor), bilder: Math.round(cursor * FPS), zeilen };
}

if (process.argv[1]?.endsWith('zeitplan.mjs')) {
  const fassung = process.argv[2] || 'stumm';
  if (!['stumm', 'stimmen'].includes(fassung)) throw new Error('Fassung: stumm oder stimmen');
  const buch = JSON.parse(readFileSync(DIR + 'drehbuch.json', 'utf8'));
  const zf = process.env.ZEITEN || DIR + 'stimmen/zeiten.json';
  if (fassung === 'stimmen' && !existsSync(zf)) throw new Error('stimmen/zeiten.json fehlt. Erst: node stimmen.mjs');
  const plan = { fassung, ...plane(buch, fassung === 'stimmen' ? JSON.parse(readFileSync(zf, 'utf8')) : null) };
  mkdirSync(DIR + 'daten', { recursive: true });
  writeFileSync(DIR + `daten/zeitplan-${fassung}.json`, JSON.stringify(plan, null, 1) + '\n');
  console.log(`Zeitplan ${fassung}: ${plan.dauer} s, ${plan.bilder} Bilder`);
  for (const z of plan.zeilen) console.log(`  ${z.id} ${z.s0.toFixed(2)}–${z.s1.toFixed(2)}  Stimme ${z.t0.toFixed(2)}–${z.t1.toFixed(2)}  ${z.text}`);
}
