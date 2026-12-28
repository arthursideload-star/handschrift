// Untertitel-Datei aus dem Zeitplan: node srt.mjs <fassung> <ziel.srt>
import { readFileSync, writeFileSync } from 'node:fs';
const [, , fassung = 'stumm', ziel] = process.argv;
const plan = JSON.parse(readFileSync(new URL(`daten/zeitplan-${fassung}.json`, import.meta.url), 'utf8'));
const z2 = (n, k = 2) => String(n).padStart(k, '0');
const zeit = (t) => { const ms = Math.round(t * 1000); return `${z2(Math.floor(ms / 3600000))}:${z2(Math.floor(ms / 60000) % 60)}:${z2(Math.floor(ms / 1000) % 60)},${z2(ms % 1000, 3)}`; };
writeFileSync(ziel, plan.zeilen.map((z, i) => `${i + 1}\n${zeit(z.t0)} --> ${zeit(Math.max(z.t1, z.s1 - 0.05))}\n${z.text}\n`).join('\n'));
console.log('Untertitel', ziel);
