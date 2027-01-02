// Wächter für das, was von Hand gepflegt wird: Cache-Liste und Version im Service Worker (sw.js), die Liste der
// ausgelieferten Dateien im Worker-Build (scripts/build-worker.mjs) und im Deploy auf GitHub Pages (deploy.yml).
//   node --test tests/shell.test.mjs
// Geprüft wird das Ergebnis (gebauter Worker, gesammelter _site-Ordner) in einer Wegwerf-Kopie, nicht der genaue
// Wortlaut der Zeilen.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const SKIP = new Set(['node_modules', '.git', 'dist', '_site', 'models', 'lib', 'tests', 'scripts', 'supabase', '_test', '.wrangler']);

const sw = read('sw.js');
const shellSource = sw.match(/const SHELL\s*=\s*\[([\s\S]*?)\]/);
const SHELL = new Set([...(shellSource?.[1] || '').replace(/^\s*\/\/.*$/gm, '').matchAll(/['"]([^'"]+)['"]/g)].map((m) => posix.normalize(m[1])));
const inShell = (rel) => SHELL.has(rel) || (rel === 'index.html' && SHELL.has('./'));

/** Alle HTML-Seiten, die ausgeliefert werden sollen (Pfade relativ zum Projekt). */
function htmlPages(dir = '') {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = posix.join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) || e.name.startsWith('.') ? [] : htmlPages(rel);
    return e.name.endsWith('.html') ? [rel] : [];
  });
}

/** Lokale Adresse relativ zu `from` auflösen; fremde Hosts, Daten-Adressen und reine Anker → null. */
function local(ref, from) {
  if (!ref || /^([a-z]+:|\/\/|#)/i.test(ref)) return null;
  const path = ref.split(/[?#]/)[0];
  if (!path) return null;
  return path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(from), path);
}

/** Module, die eine JavaScript-Datei lädt: statisch, per import('…') und als Worker (new URL('…', import.meta.url)). */
function imports(rel) {
  const code = read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const found = [
    ...code.matchAll(/^\s*(?:import|export)\b[^'"`;()]*?from\s*['"](\.[^'"]+)['"]/gm),
    ...code.matchAll(/^\s*import\s*['"](\.[^'"]+)['"]/gm),
    ...code.matchAll(/\bimport\(\s*['"`](\.[^'"`$]+)['"`]\s*\)/g),
    ...code.matchAll(/\bnew URL\(\s*['"](\.[^'"]+\.m?js)['"]\s*,\s*import\.meta\.url/g),
  ];
  return found.map((m) => local(m[1], rel)).filter(Boolean);
}

/** Skripte, Stile, Bilder und Manifest, die eine Seite selbst lädt (Links zu anderen Seiten zählen nicht). */
function assets(page) {
  const html = read(page).replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  for (const [tag] of html.matchAll(/<(?:script|img|source|link)\b[^>]*>/gi)) {
    if (/^<link/i.test(tag) && !/rel=["']?(?:stylesheet|modulepreload|preload|manifest|icon|apple-touch-icon)/i.test(tag)) continue;
    if (/\bloading="lazy"/i.test(tag)) continue; // Beispielbilder weiter unten auf der abgemeldeten Startseite: die App startet ohne sie
    const ref = tag.match(/\s(?:src|href)\s*=\s*["']([^"']+)["']/i)?.[1];
    const rel = local(ref, page);
    if (rel) out.push(rel);
  }
  return out;
}

test('Version: VERSION in sw.js und APP_VERSION in js/main.js sind gleich', () => {
  const swVersion = sw.match(/const VERSION\s*=\s*['"]v(\d+)['"]/)?.[1];
  const appVersion = read('js/main.js').match(/const APP_VERSION\s*=\s*['"]?v?(\d+)/)?.[1];
  assert.ok(swVersion, 'VERSION in sw.js nicht gefunden');
  assert.ok(appVersion, 'APP_VERSION in js/main.js nicht gefunden');
  assert.equal(swVersion, appVersion);
});

test('SHELL: jeder Eintrag gibt es als Datei', () => {
  assert.ok(SHELL.size > 20, 'SHELL in sw.js nicht gefunden');
  const missing = [...SHELL].filter((p) => p !== './' && !existsSync(join(ROOT, p)));
  assert.deepEqual(missing, []);
});

test('SHELL: alles, was die App aus js/ importiert, ist offline verfügbar', () => {
  // Start bei den Skripten der zwischengespeicherten Seiten, von dort dem Importbaum folgen
  const queue = [...SHELL].filter((p) => p.endsWith('.html') || p === './').flatMap((p) => assets(p === './' ? 'index.html' : p)).filter((p) => /\.m?js$/.test(p));
  queue.push('js/main.js');
  const seen = new Set();
  const missing = new Set();
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (!existsSync(join(ROOT, rel))) {
      missing.add(`${rel} (Datei fehlt)`);
      continue;
    }
    if (!inShell(rel)) missing.add(rel);
    queue.push(...imports(rel));
  }
  assert.ok(seen.size > 30, `Importbaum unerwartet klein (${seen.size})`);
  assert.deepEqual([...missing].sort(), []);
});

test('SHELL: Skripte, Stile und Bilder der zwischengespeicherten Seiten sind dabei', () => {
  const missing = [];
  for (const entry of SHELL) {
    const page = entry === './' ? 'index.html' : entry;
    if (!page.endsWith('.html')) continue;
    for (const rel of assets(page)) if (!inShell(rel)) missing.push(`${page} → ${rel}`);
  }
  assert.deepEqual([...new Set(missing)].sort(), []);
});

// ------------------------------------------------------------------ ausgelieferte Dateien
const tmp = mkdtempSync(join(tmpdir(), 'handschrift-shell-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const copy = (name) => {
  const to = join(tmp, name);
  cpSync(ROOT, to, { recursive: true, filter: (src) => !['node_modules', '.git', 'dist', 'models', 'lib', '_site', '.wrangler'].includes(src.slice(ROOT.length).split(/[\\/]/).filter(Boolean)[0]) });
  if (existsSync(join(ROOT, 'node_modules'))) symlinkSync(join(ROOT, 'node_modules'), join(to, 'node_modules'), 'junction');
  return to;
};
/** Was beide Auslieferungen enthalten müssen: alle Seiten, alles aus der Cache-Liste und was die Seiten selbst laden. */
const needed = () => {
  const pages = htmlPages();
  const all = [...pages, ...pages.flatMap(assets), ...[...SHELL].map((p) => (p === './' ? 'index.html' : p)), 'sw.js'];
  return [...new Set(all)].filter((p) => existsSync(join(ROOT, p)) && statSync(join(ROOT, p)).isFile()).sort();
};

test('Worker-Build enthält alle Seiten und die Dateien, die sie brauchen', async () => {
  const dir = copy('worker');
  execFileSync(process.execPath, [join(dir, 'scripts/build-worker.mjs')], { stdio: 'pipe' });
  const src = readFileSync(join(dir, 'dist/worker.js'), 'utf8');
  // Seiten und Dateien stehen entweder im Worker selbst (FILES/PAGES) oder liegen als statische Dateien daneben
  const inWorker = [...src.matchAll(/^const (?:FILES|PAGES) = (\{.*\});$/gm)].flatMap((m) => Object.keys(JSON.parse(m[1])));
  assert.ok(inWorker.length, 'Seitenliste im gebauten Worker nicht gefunden');
  const has = new Set(inWorker);
  assert.deepEqual(needed().filter((p) => !has.has(`/${p}`) && !existsSync(join(dir, 'dist/static', p))), [], 'fehlt im Worker-Build (Liste SITE)');
});

test('GitHub Pages (deploy.yml) kopiert alle Seiten und die Dateien, die sie brauchen', { skip: process.platform === 'win32' && 'braucht eine Unix-Shell' }, () => {
  // den run:-Block aus deploy.yml ausführen, der den Ordner _site füllt
  const lines = read('.github/workflows/deploy.yml').split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const start = lines[i].match(/^(\s*)(?:-\s+)?run:\s*[|>]-?\s*$/);
    if (!start) continue;
    const block = [];
    for (i++; i < lines.length && (!lines[i].trim() || lines[i].search(/\S/) > start[1].length); i++) block.push(lines[i].trim());
    i--;
    blocks.push(block.join('\n'));
  }
  const collect = blocks.filter((b) => /\b_site\b/.test(b));
  assert.equal(collect.length, 1, 'genau ein Schritt in deploy.yml füllt _site');
  const dir = copy('pages');
  execFileSync('bash', ['-euo', 'pipefail', '-c', collect[0]], { cwd: dir, stdio: 'pipe' });
  // pro-*.html gibt es nur, wo Pro an ist (Cloudflare, scripts/build-worker.mjs)
  assert.deepEqual(needed().filter((p) => !p.startsWith('pro-') && !existsSync(join(dir, '_site', p))), []);
});
