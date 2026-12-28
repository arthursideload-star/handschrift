// Schreibt daten/geraeusche-<fassung>.json: welches Geräusch zu welcher Zeit. Die Bühne kennt die Zeitpunkte selbst.
import { writeFileSync } from 'node:fs';
import { server, browser, buehne } from './seite.mjs';
const fassung = process.argv[2] || 'stimmen';
const srv = await server(), b = await browser(), { p, fehler } = await buehne(b, srv, fassung);
const g = await p.evaluate(() => (typeof window.geraeusche === 'function' ? window.geraeusche() : window.geraeusche));
await b.close(); srv.close();
if (!Array.isArray(g) || !g.length) throw new Error('keine Geräusche');
if (fehler.length) throw new Error(fehler.join('\n'));
writeFileSync(new URL(`daten/geraeusche-${fassung}.json`, import.meta.url), JSON.stringify(g) + '\n');
console.log(`${g.length} Geräusche`);
