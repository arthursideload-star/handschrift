// Lädt die echten Arbeitsblatt-PDFs (Quellen stehen in sheets.mjs) in einen Ordner (Standard /tmp/ws-real/dl).
// Die PDFs gehören den jeweiligen Schulen/Verlagen und werden NICHT ins Repo eingecheckt.
//   node tests/arbeitsblatt-real/fetch.mjs [Ordner]
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SOURCES } from './sheets.mjs';
const dir = process.argv[2] || process.env.WS_REAL || '/tmp/ws-real/dl';
mkdirSync(dir, { recursive: true });
for (const [file, url] of Object.entries(SOURCES)) {
  const out = join(dir, file);
  if (existsSync(out)) { console.log('ok     ', file); continue; }
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, redirect: 'follow' });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || buf.subarray(0, 4).toString() !== '%PDF') { console.log('FEHLER ', file, r.status); continue; }
    writeFileSync(out, buf);
    console.log('geladen', file, buf.length);
  } catch (e) { console.log('FEHLER ', file, String(e.message || e)); }
}
