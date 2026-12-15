// Schreibt render/data/cues.json (Geräusche) und render/data/subs.json (Untertitel) aus den Szenen.
//   node render/export.mjs
import { writeFileSync } from 'node:fs';
import { serve, browser, openPage } from './snap.mjs';
const DIR = new URL('./data/', import.meta.url).pathname;
const srv = await serve(8794);
const b = await browser();
const { p, errs } = await openPage(b, 8794);
const d = await p.evaluate(() => ({ cues: window.CUES, subs: window.SUBS }));
writeFileSync(DIR + 'cues.json', JSON.stringify(d.cues, null, 1) + '\n');
writeFileSync(DIR + 'subs.json', JSON.stringify(d.subs, null, 1) + '\n');
console.log('Geräusche', d.cues.length, 'Untertitel-Gruppen', d.subs.length);
if (errs.length) console.log(errs.join('\n'));
await b.close(); srv.close();
