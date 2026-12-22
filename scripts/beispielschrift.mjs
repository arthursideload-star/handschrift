// Beispielschrift für „Ausprobieren ohne Konto“ (js/demo.js): erzeugt js/beispielschrift.json aus der künstlichen
// Testschrift (tests/bots/lib/glyphs.mjs, keine echte Person). Neu erzeugen: node scripts/beispielschrift.mjs
import { writeFileSync } from 'node:fs';
import { buildFont } from '../tests/bots/lib/glyphs.mjs';
import { simplify } from '../js/geom.js';

const font = buildFont({ variants: 4 });
const out = {};
for (const [ch, list] of Object.entries(font.glyphs)) {
  // Striche als ganze Zahlen (Tausendstel), ohne Druck: der ist in der Testschrift überall 0,5
  out[ch] = list.map((v) => v.s.map((s) => {
    const o = [];
    const k = simplify(s, 0.004);
    for (let i = 0; i < k.length; i += 3) o.push(Math.round(k[i] * 1000), Math.round(k[i + 1] * 1000));
    return o;
  }));
}
const file = new URL('../js/beispielschrift.json', import.meta.url);
writeFileSync(file, JSON.stringify(out));
console.log(Object.keys(out).length, 'Zeichen,', (JSON.stringify(out).length / 1024).toFixed(0), 'KB');
