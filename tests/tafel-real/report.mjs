// Tabellen für tests/tafel-real/ERGEBNIS.md aus gespeicherten Messläufen (results/*.json) – Markdown auf stdout.
//
//   node tests/tafel-real/report.mjs übersicht vorher-tesseract nachher-app …    Kennzahlen je Lauf
//   node tests/tafel-real/report.mjs bilder vorher-tesseract nachher-app         je Bild: vorher → nachher
//   node tests/tafel-real/report.mjs ecken vorher-tesseract-auto nachher-app-auto   automatische Ecken: IoU, CER
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorSummary } from './score.mjs';
import { loadSources } from './sets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const [mode, ...names] = process.argv.slice(2);
const load = (n) => JSON.parse(readFileSync(join(HERE, 'results', n.endsWith('.json') ? n : `${n}.json`), 'utf8'));
const sources = loadSources('alle');
const pc = (x, d = 1) => `${(x * 100).toFixed(d).replace('.', ',')} %`;
const dec = (x) => x.toFixed(2).replace('.', ',');
const esc = (s) => String(s).replace(/([\\|*_[\]<>`#])/g, '\\$1');
const row = (cells) => `| ${cells.join(' | ')} |`;

if (mode === 'übersicht') {
  console.log(row(['Lauf', 'CER Ø', 'CER über alle Zeichen', 'WER Ø', 'Zeilen gefunden', 'Wörter fehlend', 'erfunden (unmarkiert + markiert)', 'falsch (unmarkiert + markiert)', 'Spalten vermengt', 'Zeit Ø']));
  console.log(row(Array(10).fill('---')));
  for (const n of names) {
    const S = load(n).summary;
    console.log(row([`\`${n}\``, pc(S.cerMean), pc(S.cerChars), pc(S.werMean), pc(S.linesFound, 0), `${S.missingWords}/${S.refWords}`, `${S.inventedUnmarked} + ${S.inventedMarked}`, `${S.wrongUnmarked} + ${S.wrongMarked}`, S.crossRegion, `${(S.msOcr / 1000).toFixed(1).replace('.', ',')} s`]));
  }
} else if (mode === 'bilder') {
  const [A, B] = names.map(load);
  console.log(row(['Test-ID', 'Tafeltyp', 'erkannter Inhalt (nachher, Anfang)', 'Fehler (nachher)', 'Qualität vorher → nachher', 'Verbesserungen']));
  console.log(row(Array(6).fill('---')));
  for (const b of B.results) {
    const a = A.results.find((x) => x.id === b.id);
    const s = sources.find((x) => x.id === b.id);
    const text = b.markup.replace(/^## .*$/gm, '').split('\n').map((l) => l.trim()).filter(Boolean).join(' / ');
    const cut = text.length > 70 ? `${text.slice(0, 70)}…` : text;
    const q = (r) => `CER ${pc(Math.min(1, r.score.cer), 0)}, WER ${pc(Math.min(1, r.score.wer), 0)}`;
    const unmarked = (r) => r.score.wrongUnmarked + r.score.inventedUnmarked;
    const better = [];
    if (a.procDark !== b.procDark) better.push(b.procDark ? 'Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt)' : 'Tafel als hell erkannt');
    better.push(`Zeilen ${a.score.linesFound} → ${b.score.linesFound} von ${b.score.refLines}`);
    if (a.score.missingWords.length !== b.score.missingWords.length) better.push(`fehlende Wörter ${a.score.missingWords.length} → ${b.score.missingWords.length}`);
    if (unmarked(a) !== unmarked(b)) {
      const why = unmarked(b) < unmarked(a) ? '' : b.score.missingWords.length < a.score.missingWords.length ? ' (mehr, weil jetzt viel mehr Text gelesen wird)' : ' (schlechter)';
      better.push(`unmarkierte Fehlwörter ${unmarked(a)} → ${unmarked(b)}${why}`);
    }
    console.log(row([b.id, esc(`${s.tafel}: ${s.abdeckung.slice(0, 3).join(', ')}`), esc(cut), esc(errorSummary(b.score, 3)), `${q(a)} → ${q(b)}`, better.join('; ')]));
  }
} else if (mode === 'ecken') {
  // Abdeckung = Anteil der von Hand gesetzten Fläche (dort steht die Schrift), der im automatischen Ausschnitt liegt
  const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const inside = (q, x, y) => {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
      const c = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
      if (c !== 0) {
        if (s === 0) s = Math.sign(c);
        else if (Math.sign(c) !== s) return false;
      }
    }
    return true;
  };
  const coverage = (auto, hand) => {
    let n = 0, k = 0;
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const x = (i + 0.5) / 200, y = (j + 0.5) / 200;
      if (inside(hand, x, y)) (n++, inside(auto, x, y) && k++);
    }
    return k / (n || 1);
  };
  const [A, B] = names.map(load);
  console.log(row(['Test-ID', 'Tafelfarbe vorher → nachher', 'IoU zu Hand-Ecken vorher → nachher', 'Abdeckung der Schrift vorher → nachher', 'CER vorher → nachher']));
  console.log(row(Array(5).fill('---')));
  const cov = new Map();
  for (const b of B.results) {
    const a = A.results.find((x) => x.id === b.id);
    const hand = sources.find((x) => x.id === b.id).ausschnitt || FULL;
    const c = [a, b].map((r) => coverage(r.det.quad || FULL, hand));
    cov.set(b.id, c);
    const KIND = { green: 'grün', black: 'schwarz', white: 'hell (wie Whiteboard)' };
    const kind = (r) => `${KIND[r.det.kind] || r.det.kind}${r.det.quad ? '' : ' (ganzes Foto)'}`;
    console.log(row([b.id, `${kind(a)} → ${kind(b)}`, `${dec(a.detIoU)} → ${dec(b.detIoU)}`, `${dec(c[0])} → ${dec(c[1])}`, `${pc(Math.min(1, a.score.cer), 0)} → ${pc(Math.min(1, b.score.cer), 0)}`]));
  }
  const m = (R) => R.results.reduce((s, r) => s + r.detIoU, 0) / R.results.length;
  const mc = (k) => [...cov.values()].reduce((s, c) => s + c[k], 0) / cov.size;
  console.log(row(['**Ø**', '', `**${dec(m(A))} → ${dec(m(B))}**`, `**${dec(mc(0))} → ${dec(mc(1))}**`, `**${pc(A.summary.cerMean, 0)} → ${pc(B.summary.cerMean, 0)}**`]));
} else {
  console.error('Aufruf: node tests/tafel-real/report.mjs übersicht|bilder|ecken <lauf> …');
  process.exit(1);
}
