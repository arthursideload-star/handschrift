// Erzeugt js/vendor/supabase.js: den Supabase-Client als EINE Datei von der eigenen Domain.
// Vorher wurde er zur Laufzeit von cdn.jsdelivr.net geladen – ohne Integritätsprüfung (bei dynamischen import()s nicht
// möglich). Wäre das CDN oder das Paket manipuliert worden, hätte fremder Code die Anmelde-Sitzung (Token im
// Browser) aller Nutzer lesen können. Jetzt liefert der eigene Server die Datei, und die Content-Security-Policy
// (scripts/security-headers.mjs) erlaubt keinen Code von fremden Adressen mehr für den Client.
//
// Aktualisieren: Version unten ändern, `node scripts/vendor-supabase.mjs` ausführen, Datei prüfen, Version in lizenzen.txt anpassen, sw.js-Version erhöhen.
// Braucht Internet (npm-Registry) und kein Installieren im Projekt: alles passiert in einem Wegwerf-Ordner.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '2.119.1';
const ESBUILD = '0.28.1';
const out = fileURLToPath(new URL('../js/vendor/supabase.js', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'vendor-supabase-'));
try {
  const run = (cmd, args) => execFileSync(cmd, args, { cwd: tmp, stdio: 'inherit' });
  writeFileSync(join(tmp, 'package.json'), '{"private":true}');
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', `@supabase/supabase-js@${VERSION}`, `esbuild@${ESBUILD}`]);
  run(join(tmp, 'node_modules/.bin/esbuild'), ['node_modules/@supabase/supabase-js/dist/index.mjs', '--bundle', '--format=esm', '--minify', '--target=es2020', '--platform=browser', '--legal-comments=none', '--outfile=bundle.js']);
  const header = `/* @supabase/supabase-js ${VERSION}, Copyright (c) 2020 Supabase, MIT (Lizenztext: /lizenzen.txt) – selbst gehostet statt vom CDN, damit ein manipuliertes CDN keine Sitzungen stehlen kann. Neu erzeugen: node scripts/vendor-supabase.mjs */\n`;
  writeFileSync(out, header + readFileSync(join(tmp, 'bundle.js'), 'utf8'));
  console.log('geschrieben:', out);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
