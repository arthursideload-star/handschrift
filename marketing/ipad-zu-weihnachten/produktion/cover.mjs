// Titelbild: node cover.mjs <ziel.jpg> [fassung] [sekunde]
import { writeFileSync } from 'node:fs';
import { server, browser, buehne } from './seite.mjs';
const [, , ziel, fassung = 'stumm', sek] = process.argv;
const srv = await server(), b = await browser(), { p } = await buehne(b, srv, fassung);
const d = await p.evaluate(([s]) => window.bild(Math.round((s ?? window.plan.zeilen[0].t1 - 0.6) * window.plan.fps), 0.94), [sek ? Number(sek) : null]);
await b.close(); srv.close();
writeFileSync(ziel, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')); console.log('Titelbild', ziel);
