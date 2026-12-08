// Lädt die echten Tafelfotos für den Messlauf (Wikimedia Commons und Flickr, freie Lizenzen – Autor, Lizenz und Quelle
// je Bild in sources.json bzw. sources-neu.json) nach tests/tafel-real/img/ (nicht im Repository).
//
//   node tests/tafel-real/fetch.mjs [--set alt|neu|alle]      (Standard: alle)
//
// Höflich: allgemeiner User-Agent ohne persönliche Angaben, ein Bild nach dem anderen, Pausen, „Retry-After“ bei 429/503
// wird abgewartet; bei Bedarf über den Spiegel (ftpmirror.your.org). Geprüft werden Bildgröße und SHA-256 – Vorschaubilder
// (…px-…) erzeugt Wikimedia gelegentlich neu; dann stimmt die Prüfsumme nicht mehr, die Größe aber schon (Hinweis statt Abbruch).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSources } from './sets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const IMG = join(HERE, 'img');
const UA = 'tafel-pruefstand/1.0 (OCR test script)';
const args = process.argv.slice(2);
const sources = loadSources(args.includes('--set') ? args[args.indexOf('--set') + 1] : 'alle');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Breite/Höhe aus JPEG (SOF) oder PNG (IHDR). */
function size(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  return null;
}

async function get(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let res;
    try {
      res = await fetch(url, { headers: { 'user-agent': UA } });
    } catch (e) {
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      const wait = Math.min(900, +res.headers.get('retry-after') || 30 * (attempt + 1));
      console.log(`  ${res.status} – warte ${wait} s (Retry-After)`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) return { status: res.status };
    return { status: 200, buf: Buffer.from(await res.arrayBuffer()) };
  }
  return { status: 0 };
}

mkdirSync(IMG, { recursive: true });
let bad = 0;
for (const s of sources) {
  const dest = join(IMG, s.id + s.endung);
  if (existsSync(dest)) {
    const b = readFileSync(dest);
    const sz = size(b);
    if (sha(b) === s.sha256 || (sz && sz.w === s.breite && sz.h === s.hoehe)) {
      console.log(`${s.id} vorhanden`);
      continue;
    }
  }
  let ok = false;
  for (const url of [s.download, s.spiegel].filter(Boolean)) {
    console.log(`${s.id} ← ${url}`);
    const r = await get(url);
    if (r.status !== 200) {
      console.log(`  HTTP ${r.status}`);
      continue;
    }
    const sz = size(r.buf);
    if (!sz || sz.w !== s.breite || sz.h !== s.hoehe) {
      console.log(`  unerwartete Größe ${sz ? `${sz.w}×${sz.h}` : '?'} (erwartet ${s.breite}×${s.hoehe})`);
      continue;
    }
    if (sha(r.buf) !== s.sha256) console.log('  Hinweis: Prüfsumme weicht ab (Vorschaubild neu erzeugt?) – Größe stimmt, Datei wird verwendet.');
    writeFileSync(dest, r.buf);
    ok = true;
    break;
  }
  if (!ok) bad++;
  await sleep(1500);
}
console.log(bad ? `${bad} Bild(er) fehlen.` : 'Alle Bilder da.');
process.exit(bad ? 1 : 0);
