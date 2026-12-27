// Zuordnung ohne Browser nachrechnen: Seiten aus „run.mjs … --seiten Ordner“ → Quote je Blatt.
//   node tests/arbeitsblatt-pruefstand/nachrechnen.mjs Ordner [Name] [--zeig] [--font datei.json] [--size=1] [--mess=0.35] [--cursive]
// (Schrift und Schalter wie bei run.mjs angeben, wenn die Seiten damit eingelesen wurden)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { analyzeSheet, fillSheet } from '../../js/worksheet.js';
import { karte } from '../arbeitsblatt-real/gemeinsam.mjs';
import { makeFont } from '../fixtures.mjs';
import { score } from './wertung.mjs';

const args = process.argv.slice(2), [ordner, name] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--font'), zeig = args.includes('--zeig');
const zahl = (k, d) => { const a = args.find((q) => q.startsWith(`--${k}=`)); return a ? +a.split('=')[1] : d; }, cursive = args.includes('--cursive');
const font = args.includes('--font') ? JSON.parse(readFileSync(args[args.indexOf('--font') + 1], 'utf8')) : makeFont();
if (cursive) font.cursive = { glyphs: font.glyphs };
const base = { size: zahl('size', 1), messiness: zahl('mess', 0.35), slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1234, cursive, stripMd: true, font };
const sum = {};
for (const f of readdirSync(ordner).filter((q) => q.endsWith('.json.gz') && (!name || q.includes(name))).sort((a, b) => a.localeCompare(b, 'de', { numeric: true }))) {
  const s = JSON.parse(gunzipSync(readFileSync(join(ordner, f))));
  for (const p of s.pages) if (p.scan) (p.scan.occ = karte(p.scan.occ)), (p.scan.dark = karte(p.scan.dark));
  const res = fillSheet(s, analyzeSheet(s), s.answer, base);
  const sc = score(s.gt, { layouts: [...res.layouts.values()] }, s.keys);
  let g = 0, n = 0;
  for (const r of sc.rows) { const [a, b] = r.blanks ? r.blanks.split('/').map(Number) : [+r.ok, 1]; (g += a), (n += b); }
  const k = f.replace(/^hold-/, '').replace(/-\d+-/, ' ').replace('.json.gz', '');
  const t = (sum[k] ||= { feld: 0, von: 0, ganz: 0, blatt: 0 });
  (t.feld += g), (t.von += n), t.blatt++, (t.ganz += sc.rows.every((r) => r.ok) ? 1 : 0);
  if (zeig || name) console.log(f.replace('.json.gz', ''), `${g}/${n}`, sc.rows.filter((r) => !r.ok).map((r) => `${r.id}: ${r.why.join(', ')}`).join(' | '));
}
for (const [k, t] of Object.entries(sum)) console.log(`${k}: ${t.feld}/${t.von} Felder, ${t.ganz}/${t.blatt} Blätter fehlerfrei`);
