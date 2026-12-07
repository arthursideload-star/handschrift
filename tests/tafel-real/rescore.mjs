// Gespeicherte Messläufe neu bewerten – z. B. nach einer Korrektur in refs/*.txt oder score.mjs –, ohne die
// Erkennung erneut laufen zu lassen: jedes Ergebnis in results/*.json enthält die erkannte Ausgabe (markup).
// So bleiben Vorher/Nachher-Vergleiche auf derselben Referenz, auch wenn der alte Code-Stand nicht mehr läuft.
//
//   node tests/tafel-real/rescore.mjs                      alle Dateien in tests/tafel-real/results/
//   node tests/tafel-real/rescore.mjs a.json b.json        nur diese (Name oder Pfad)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { score, markupToLines, summarize, summaryLine } from './score.mjs';
import { parseMarkup, renderInline } from '../../js/board-doc.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, 'results');
const names = process.argv.slice(2);
const files = (names.length ? names : readdirSync(DIR).filter((f) => f.endsWith('.json'))).map((f) =>
  existsSync(f) ? f : join(DIR, basename(f).endsWith('.json') ? basename(f) : `${basename(f)}.json`),
);

for (const file of files) {
  const run = JSON.parse(readFileSync(file, 'utf8'));
  const before = run.summary && summaryLine(run.summary);
  for (const r of run.results) {
    const ref = readFileSync(join(HERE, 'refs', `${r.id}.txt`), 'utf8');
    const { hypWordList, ...keep } = score(ref, markupToLines(r.markup, { parseMarkup, renderInline }));
    r.score = keep;
  }
  run.summary = summarize(run.results);
  run.rescoredAt = new Date().toISOString();
  writeFileSync(file, JSON.stringify(run, null, 1));
  const after = summaryLine(run.summary);
  console.log(`${basename(file)}\n  ${after}${before && before !== after ? `\n  (vorher: ${before})` : ''}`);
}
