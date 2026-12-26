// Prüfsumme STAND in sw.js: über alle Dateien der Liste SHELL und über sw.js selbst.
//
// Warum: Nutzer mit Offline-Speicher bekommen CSS und JS aus dem Speicher ihrer Version. Der Browser holt eine neue
// Version nur, wenn sich sw.js ändert. Mit der Prüfsumme ändert sich sw.js bei jeder Änderung an einer der Dateien.
//
//   node scripts/sw-stand.mjs            trägt sie ein (vor jedem Veröffentlichen, nach dem Erhöhen der Version)
//   node scripts/sw-stand.mjs --pruefen  prüft nur (macht auch scripts/build-worker.mjs und tests/sw.test.mjs)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SW = join(ROOT, 'sw.js');
const LINE = /^const STAND = '([^']*)';/m;

export function shellFiles(sw = readFileSync(SW, 'utf8')) {
  const list = /const SHELL = \[([\s\S]*?)\n\];/.exec(sw);
  if (!list) throw new Error('sw.js: Liste SHELL nicht gefunden');
  return [...list[1].matchAll(/^\s*'\.\/([^']*)'/gm)].map((m) => m[1] || 'index.html');
}

/** Zeilenenden angleichen, damit Windows dieselbe Summe bekommt */
const content = (file) => {
  const b = readFileSync(file);
  return /\.(js|css|html|svg|json|webmanifest)$/.test(file) ? b.toString('utf8').replace(/\r\n/g, '\n') : b;
};

export function computeStand() {
  const sw = content(SW);
  const h = createHash('sha256').update(sw.replace(LINE, ''));
  for (const f of [...new Set(shellFiles(sw))].sort()) {
    if (!existsSync(join(ROOT, f))) throw new Error(`sw.js: ${f} steht in SHELL, die Datei gibt es aber nicht`);
    h.update(`\n${f}\n`).update(content(join(ROOT, f)));
  }
  return h.digest('hex').slice(0, 10);
}

export const currentStand = () => LINE.exec(readFileSync(SW, 'utf8'))?.[1];

export function checkStand() {
  if (currentStand() !== computeStand()) throw new Error('sw.js: Die Prüfsumme STAND passt nicht zu den Dateien. Bitte ausführen: node scripts/sw-stand.mjs');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--pruefen')) checkStand();
  else writeFileSync(SW, readFileSync(SW, 'utf8').replace(LINE, `const STAND = '${computeStand()}';`));
  console.log(`STAND = ${currentStand()}`);
}
