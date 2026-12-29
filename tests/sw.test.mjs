// Offline-Speicher (sw.js): Liste vollständig, Prüfsumme aktuell. Verhalten im Browser: tests/sw.spec.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkStand, shellFiles } from '../scripts/sw-stand.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/** Alle Module, die eine Datei direkt, über import() oder als Worker lädt (auch über andere Module). */
function graph(start, seen = new Set()) {
  if (seen.has(start)) return seen;
  seen.add(start);
  const code = read(start).replace(/^\s*(?:\/\/|\*).*$/gm, '');
  const refs = [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"`])(\.{1,2}\/[^'"`]+\.js)\1/g), ...code.matchAll(/new URL\(\s*(['"`])(\.{1,2}\/[^'"`]+\.js(?:on)?)\1\s*,\s*import\.meta\.url/g)].map((m) => m[2]);
  for (const r of refs) {
    const f = normalize(join(dirname(start), r)).replaceAll('\\', '/');
    if (f.endsWith('.js')) graph(f, seen);
    else seen.add(f);
  }
  return seen;
}

test('SHELL enthält jedes Modul und jeden Stil, den App, /datei und /blatt laden', () => {
  const shell = new Set(shellFiles());
  assert.equal(shell.size, shellFiles().length - 1, 'Eine Datei steht doppelt in SHELL'); // nur index.html darf zweimal vorkommen (./ und ./index.html)
  for (const page of ['index.html', 'datei.html', 'blatt.html']) {
    // Bilder mit loading="lazy" sind die Beispiele weiter unten auf der abgemeldeten Startseite: Die App startet ohne sie
    const html = read(page).replace(/<img\b[^>]*\bloading="lazy"[^>]*>/g, '');
    const own = [...html.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="\.?\/?((?:css|js|img)\/[^"?#]+|icon[^"]*|manifest[^"]*)"/g)].map((m) => m[1]);
    assert.ok(own.length > 3, page);
    for (const f of own) {
      assert.ok(shell.has(f), `${f} (${page}) fehlt in SHELL (sw.js): offline startet die App dann nicht`);
      if (f.endsWith('.js')) for (const m of graph(f)) assert.ok(shell.has(m), `${m} (geladen über ${f}) fehlt in SHELL (sw.js)`);
    }
  }
  for (const f of [...shell].filter((x) => x.endsWith('.css'))) {
    for (const [, u] of read(f).matchAll(/url\(\s*['"]?([^'")]+)/g)) if (!/^(data:|#)/.test(u)) assert.ok(shell.has(normalize(join(dirname(f), u)).replaceAll('\\', '/')), `${u} aus ${f} fehlt in SHELL`);
  }
  for (const f of shell) assert.ok(existsSync(join(ROOT, f)), `${f} steht in SHELL, gibt es aber nicht`);
});

test('STAND in sw.js passt zu den Dateien (sonst: node scripts/sw-stand.mjs)', () => checkStand());
