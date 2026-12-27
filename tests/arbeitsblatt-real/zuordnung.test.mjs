// Echte Blätter: jede Antwort bleibt in ihrem Feld (Soll-Positionen in soll/ und foto/soll/, nach Ansehen der Bilder gespeichert)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rechne, stuecke, pruefe } from './zuordnung.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
for (const [art, soll, seiten] of [['PDF', join(HERE, 'soll'), undefined], ['Foto', join(HERE, 'foto', 'soll'), join(HERE, 'foto')]]) {
  test(`Echte Arbeitsblätter (${art}): Antworten stehen im richtigen Feld`, () => {
    for (const f of readdirSync(soll).filter((q) => q.endsWith('.json'))) {
      const name = f.slice(0, -5), r = rechne(name, { seiten });
      const w = pruefe(stuecke(r.res), JSON.parse(readFileSync(join(soll, f), 'utf8')));
      assert.equal(w.fehlt.length, 0, `${name}: ${w.fehlt.slice(0, 5).map((q) => `„${q.t}“ S${q.p + 1} (${q.x},${q.y})`).join(', ')}`);
    }
  });
}
