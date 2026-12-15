// Content-Security-Policy für die Ausweich-Adresse auf GitHub Pages (.github/workflows/deploy.yml).
// GitHub Pages kann keine eigenen HTTP-Header setzen – dort fehlte deshalb die CSP, die deinehandschrift.com als Header
// bekommt (scripts/security-headers.mjs). Browser akzeptieren die CSP aber auch als <meta http-equiv>. Dieses Skript
// schreibt sie beim Deploy in jede HTML-Seite des Pages-Ordners (die Dateien im Repository bleiben unverändert;
// der Worker setzt weiter den Header). Gleiche Regeln wie auf der echten Seite, nur ohne die Teile, die im <meta>-Tag
// nicht gelten (frame-ancestors – Schutz vor Einbetten geht auf GitHub Pages nicht).
//
// Aufruf: node scripts/pages-csp.mjs _site
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCsp } from './security-headers.mjs';
import { inlineScriptHashes } from './csp-hash.mjs';

/** CSP für ein <meta>-Tag: frame-ancestors (dort wirkungslos, Browser warnen) weglassen. */
export function metaCsp(html) {
  return buildCsp({ scriptHashes: inlineScriptHashes(html) })
    .split('; ')
    .filter((d) => !d.startsWith('frame-ancestors'))
    .join('; ');
}

/**
 * HTML mit CSP-<meta> hinter <meta charset> (der muss in den ersten 1024 Bytes bleiben) bzw. direkt hinter <head> –
 * auf jeden Fall vor jedem Skript, sonst gilt die CSP für dieses nicht.
 */
export function addMetaCsp(html) {
  if (/http-equiv\s*=\s*["']?content-security-policy/i.test(html)) return html; // schon drin
  const head = html.match(/<head\b[^>]*>/i);
  if (!head) throw new Error('kein <head> gefunden');
  const tag = `<meta http-equiv="Content-Security-Policy" content="${metaCsp(html).replace(/"/g, '&quot;')}">`;
  const rest = html.slice(head.index + head[0].length);
  const charset = rest.match(/^\s*<meta\s+charset\s*=[^>]*>/i);
  const at = head.index + head[0].length + (charset ? charset[0].length : 0);
  if (/<script\b/i.test(html.slice(0, at))) throw new Error('Skript vor der CSP-Stelle');
  return html.slice(0, at) + '\n  ' + tag + html.slice(at);
}

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith('.html')) out.push(p);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) throw new Error('Aufruf: node scripts/pages-csp.mjs <Ordner>');
  const files = walk(dir);
  for (const f of files) writeFileSync(f, addMetaCsp(readFileSync(f, 'utf8')));
  console.log(`CSP als <meta> in ${files.length} Seiten eingefügt`);
}
