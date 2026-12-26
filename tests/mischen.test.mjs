// Mischen von Schrift, Einstellungen und Vorlagen (js/schriftformat.js, js/mischen.js): node --test tests/mischen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFont, countGlyphs, mergeFonts, sameFont, variantKey } from '../js/schriftformat.js';
import { fromColumn, isSafe, merge, mergeSettings, mergeTemplates, remember, same, stamp, toColumn } from '../js/mischen.js';

const v = (n) => ({ s: [[n, 0, 0.5, n, 1, 0.5]] });
const font = (print, cursive) => {
  const part = (o) => Object.fromEntries(Object.entries(o).map(([ch, list]) => [ch, list.map(v)]));
  return { version: 1, glyphs: part(print), ...(cursive ? { cursive: { glyphs: part(cursive) } } : {}) };
};
/** Schrift → { a: [1, 2] } zum Vergleichen */
const show = (f, part = 'glyphs') => Object.fromEntries(Object.entries((part === 'glyphs' ? f?.glyphs : f?.cursive?.glyphs) || {}).map(([ch, list]) => [ch, list.map((x) => x.s[0][0])]));

test('Zählen: Druck- und Schreibschrift, leere Zeichen nicht', () => {
  assert.equal(countGlyphs(font({ a: [1], b: [] }, { a: [2], c: [3] })), 3);
  assert.equal(countGlyphs(null), 0);
  assert.equal(countGlyphs({ version: 1, glyphs: {}, cursive: {} }), 0);
});

test('Vergleichen: Reihenfolge der Zeichen egal, Schreibschrift zählt mit', () => {
  assert.ok(sameFont(font({ a: [1], b: [2] }), font({ b: [2], a: [1] })));
  assert.ok(!sameFont(font({ a: [1] }, { a: [5] }), font({ a: [1] })), 'nur die Schreibschrift ist anders');
  assert.ok(!sameFont(font({ a: [1, 2] }), font({ a: [2, 1] })));
  assert.ok(sameFont(font({ a: [1] }, {}), font({ a: [1] })), 'leere Schreibschrift ist wie keine');
  assert.ok(sameFont(null, font({})));
});

test('Mischen: beide Geräte haben etwas gezeichnet, nichts geht verloren', () => {
  const m = mergeFonts(font({ a: [1] }), font({ a: [1, 2], b: [3] }), font({ a: [1, 4], c: [5] }));
  assert.deepEqual(show(m), { a: [1, 4, 2], c: [5], b: [3] });
});

test('Mischen: Schreibschrift bleibt erhalten (ging bis v87 beim Zusammenführen verloren)', () => {
  const m = mergeFonts(null, font({ a: [1] }, { a: [7] }), font({ a: [1] }, { b: [8] }));
  assert.deepEqual(show(m, 'cursive'), { b: [8], a: [7] });
});

test('Mischen: Löschungen kommen an, hier wie dort', () => {
  const base = font({ a: [1, 2], b: [3] }, { x: [4] });
  assert.deepEqual(show(mergeFonts(base, font({ a: [1], b: [3] }, { x: [4] }), base)), { a: [1], b: [3] }, 'hier gelöscht');
  const there = mergeFonts(base, base, font({ a: [1, 2] }));
  assert.deepEqual(show(there), { a: [1, 2] }, 'dort gelöscht');
  assert.equal(there.cursive, undefined);
  assert.deepEqual(show(mergeFonts(base, font({ a: [1] }), font({ a: [1, 2], b: [3, 9] }))), { a: [1], b: [9] }, 'hier gelöscht, dort inzwischen eine neue Variante');
});

test('Mischen ohne gemeinsamen Stand (Altgeräte): Vereinigung, nie etwas verlieren', () => {
  assert.deepEqual(show(mergeFonts(null, font({ a: [1, 2] }), font({ a: [2, 3], b: [4] }))), { a: [2, 3, 1], b: [4] });
});

test('Mischen: Hat eine alte App (ohne Kennzeichen) die Cloud überschrieben, gilt Fehlendes nicht als gelöscht', () => {
  const base = remember('font', stamp('font', font({ a: [1], b: [2] })));
  const mine = font({ a: [1], b: [2] });
  const old = font({ a: [1], c: [3] });
  assert.deepEqual(show(merge('font', base, mine, old)), { a: [1], c: [3], b: [2] });
  assert.deepEqual(show(merge('font', base, mine, stamp('font', old, base))), { a: [1], c: [3] }, 'gleicher Stamm: wirklich gelöscht');
  assert.deepEqual(show(merge('font', base, mine, stamp('font', old))), { a: [1], c: [3], b: [2] }, 'dazwischen hat eine alte App geschrieben, dann eine neue');
});

test('Erste Löschung nach dem Update: Beide Geräte kennen dieselbe Zeile der alten App, also gilt sie', () => {
  const row = font({ a: [1], b: [2] });
  const base = remember('font', fromColumn('font', row, 't0')); // auf beiden Geräten
  const sent = toColumn('font', font({ a: [1] }), base); // Gerät A löscht b
  assert.deepEqual(show(merge('font', base, row, fromColumn('font', sent, 't1'))), { a: [1] });
  assert.deepEqual(show(merge('font', base, row, fromColumn('font', font({ a: [1] }), 't1'))), { a: [1], b: [2] }, 'die alte App hat nochmal geschrieben: nicht glauben');
});

test('Mischen: gleiche Variante kommt nicht doppelt hinein, kaputte Schlüssel fallen weg', () => {
  assert.deepEqual(show(mergeFonts(null, font({ a: [1] }), font({ a: [1] }))), { a: [1] });
  const evil = JSON.parse('{"glyphs":{"__proto__":[{"s":[[1,2,3]]}],"zulang":[{"s":[]}],"":[{"s":[]}]}}');
  assert.deepEqual(Object.keys(mergeFonts(null, evil, null).glyphs), []);
});

test('Gemerkter Stand ändert sich nicht mit, wenn weitergezeichnet wird', () => {
  const f = font({ a: [1] });
  const c = copyFont(f);
  f.glyphs.a.push(v(2));
  f.glyphs.b = [v(3)];
  assert.deepEqual(show(c), { a: [1] });
});

test('Einstellungen: je Feld, wer geändert hat, gewinnt', () => {
  const base = { ink: 'blau', size: 100, pick: { a: 1, b: 2 } };
  assert.deepEqual(mergeSettings(base, { ...base, ink: 'rot' }, { ...base, size: 120 }), { ink: 'rot', size: 120, pick: { a: 1, b: 2 } });
  assert.equal(mergeSettings(base, { ...base, ink: 'rot' }, { ...base, ink: 'grün' }).ink, 'rot', 'beide geändert: hier gewinnt');
  assert.equal(mergeSettings(null, { ink: 'rot' }, { ink: 'grün' }, false).ink, 'grün', 'unbekannter Stand: Cloud');
  assert.deepEqual(mergeSettings(base, { ...base, pick: { b: 2, a: 1 } }, { ...base, pick: { a: 9, b: 2 } }).pick, { a: 9, b: 2 }, 'nur umsortiert ist nicht geändert');
  assert.deepEqual(mergeSettings(base, base, { ink: 'blau', neu: 1 }), { ink: 'blau', neu: 1, size: 100, pick: { a: 1, b: 2 } }, 'fehlende Felder werden nie gelöscht');
  assert.deepEqual(mergeSettings(null, null, { a: 1 }), { a: 1 });
  assert.equal(mergeSettings(null, null, null), null);
});

const buf = (...bytes) => new Uint8Array(bytes).buffer;
const tpl = (id, bytes, o = {}) => ({ id, name: id, kind: 'liniert', isDefault: false, buffer: buf(...bytes), ...o });
const list = (...items) => ({ version: 2, items, stamm: 'x' });
const ids = (x) => x.items.map((t) => t.id);

test('Vorlagen: neue von beiden Seiten, Löschungen kommen an', () => {
  const start = list(tpl('A', [1], { isDefault: true }), tpl('B', [2]));
  const base = remember('gnTemplate', start);
  assert.deepEqual(ids(mergeTemplates(base, list(...start.items, tpl('C', [3])), list(...start.items, tpl('D', [4])))), ['A', 'B', 'D', 'C']);
  assert.deepEqual(ids(mergeTemplates(base, list(start.items[0]), start)), ['A'], 'hier gelöscht');
  assert.deepEqual(ids(mergeTemplates(base, start, list(start.items[1]))), ['B'], 'dort gelöscht');
  assert.deepEqual(ids(mergeTemplates(base, start, list(start.items[1]), { trust: false })), ['B', 'A'], 'alte App: nicht glauben');
  assert.deepEqual(ids(mergeTemplates(base, start, list())), [], 'letzte Vorlage gelöscht');
});

test('Vorlagen: umbenannt hier, Standard dort; geändert schlägt gelöscht', () => {
  const start = list(tpl('A', [1], { isDefault: true }), tpl('B', [2]));
  const base = remember('gnTemplate', start);
  const mine = list({ ...start.items[0], name: 'Mathe' }, start.items[1]);
  const theirs = list({ ...start.items[0], isDefault: false }, { ...start.items[1], isDefault: true });
  const m = mergeTemplates(base, mine, theirs);
  assert.equal(m.items[0].name, 'Mathe');
  assert.deepEqual(m.items.map((t) => t.isDefault), [false, true]);
  assert.deepEqual(ids(mergeTemplates(base, mine, list(start.items[1]))), ['B', 'A'], 'dort gelöscht, hier inzwischen umbenannt: behalten');
});

test('Vorlagen: gleiche Kennung, andere Datei (alte Einzelvorlage auf zwei Geräten): beide behalten', () => {
  const m = mergeTemplates(null, { name: 'Eins.goodnotes', buffer: buf(1) }, { name: 'Zwei.goodnotes', buffer: buf(2) });
  assert.equal(m.items.length, 2);
  assert.equal(new Set(ids(m)).size, 2);
  assert.equal(m.items.filter((t) => t.isDefault).length, 1);
});

test('Spalten: hin und zurück, Kennzeichen bleibt, leere Liste bleibt leere Liste', () => {
  const t = list(tpl('A', [1, 2, 3], { isDefault: true }));
  const back = fromColumn('gnTemplate', JSON.parse(JSON.stringify(toColumn('gnTemplate', t, { stamm: 'x' }))));
  assert.ok(same('gnTemplate', back, t));
  assert.equal(back.stamm, 'x');
  assert.match(toColumn('gnTemplate', t).stamm, /^.{8}$/, 'ohne Vorgänger beginnt ein neuer Stamm');
  assert.deepEqual(fromColumn('gnTemplate', toColumn('gnTemplate', list(), { stamm: 'y' })), { version: 2, items: [], stamm: 'y' });
  assert.equal(fromColumn('gnTemplate', null), null);
  assert.ok(same('font', fromColumn('font', JSON.parse(JSON.stringify(toColumn('font', font({ a: [1] }, { b: [2] }))))), font({ a: [1] }, { b: [2] })));
});

test('Gesichert ist nur, was genau so in der Cloud steht', () => {
  assert.ok(isSafe({ font: null, settings: null, gnTemplate: null }, null));
  assert.ok(!isSafe({ font: font({}, { a: [1] }), settings: null, gnTemplate: null }, null), 'nur Schreibschrift');
  const local = { font: font({ a: [1] }), settings: { a: 1 }, gnTemplate: null };
  assert.ok(isSafe(local, { font: remember('font', local.font), settings: { a: 1 }, gnTemplate: null }));
  assert.ok(!isSafe(local, { font: remember('font', local.font), settings: { a: 2 }, gnTemplate: null }));
});

// ------------------------------------------------------------------ Zufall: viele Geräte, eine Cloud
// Ein Nachbau von runSync (js/cloud.js) ohne Netz: holen, mischen, nur bei unverändertem Stand schreiben.
class Cloud {
  at = 0;
  value = null;
  write(value, at) {
    if (at !== this.at) return false;
    this.value = JSON.parse(JSON.stringify(value));
    this.at++;
    return true;
  }
}
class Device {
  font = { version: 1, glyphs: {} };
  base = null;
  baseAt = 0;
  sync(cloud, between = () => {}) {
    for (let i = 0; i < 8; i++) {
      const at = cloud.at;
      if (at !== this.baseAt) {
        const theirs = fromColumn('font', cloud.value, at);
        this.font = merge('font', this.base, this.font, theirs);
        this.base = remember('font', theirs);
        this.baseAt = at;
      }
      if (this.base ? sameFont(this.font, this.base) : !countGlyphs(this.font)) return;
      const sent = toColumn('font', copyFont(this.font), this.base);
      between();
      if (cloud.write(sent, at)) {
        this.base = remember('font', sent);
        this.baseAt = cloud.at;
        return;
      }
    }
    throw new Error('kommt nicht durch');
  }
}
function random(seed) {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
}
const partOf = (f, cursive) => (cursive ? (f.cursive ||= { glyphs: {} }).glyphs : f.glyphs);

function play(seed, { old = false } = {}) {
  const rnd = random(seed);
  const cloud = new Cloud();
  const devices = [new Device(), new Device(), new Device()];
  const alive = new Set(); // gezeichnet und nirgends gelöscht
  const dead = new Set();
  let n = 0;
  const edit = (d) => {
    const g = partOf(d.font, rnd(3) === 0);
    const ch = 'abcd'[rnd(4)];
    if (rnd(3) && true) {
      const x = v(++n);
      (g[ch] ||= []).push(x);
      alive.add(variantKey(x));
    } else if (g[ch]?.length) {
      const [x] = g[ch].splice(rnd(g[ch].length), 1);
      if (!g[ch].length) delete g[ch];
      alive.delete(variantKey(x));
      dead.add(variantKey(x));
    }
  };
  // Alte App (v87): lädt nur, wenn sie neu startet, und überschreibt die Cloud mit ihrem Stand
  let v87 = null;
  for (let step = 0; step < 120; step++) {
    const d = devices[rnd(3)];
    const what = rnd(old ? 12 : 10);
    if (what < 6) edit(d);
    else if (what < 10) d.sync(cloud, () => rnd(3) === 0 && (edit(d), edit(devices[rnd(3)])));
    else if (what === 10 || !v87) v87 = cloud.value && copyFont(cloud.value);
    else cloud.write(copyFont(v87), cloud.at);
  }
  for (let i = 0; i < 3; i++) for (const d of devices) d.sync(cloud);
  // Nach dem letzten Eingriff der alten App kommt auch jede Löschung wieder überall an
  if (old && countGlyphs(cloud.value)) {
    const gone = Object.values(cloud.value.glyphs)[0]?.[0] || Object.values(cloud.value.cursive.glyphs)[0][0];
    alive.delete(variantKey(gone));
    for (const g of [devices[0].font.glyphs, devices[0].font.cursive?.glyphs || {}])
      for (const ch of Object.keys(g)) if (!(g[ch] = g[ch].filter((x) => variantKey(x) !== variantKey(gone))).length) delete g[ch];
    for (let i = 0; i < 2; i++) for (const d of devices) d.sync(cloud);
    for (const d of devices) assert.ok(!JSON.stringify(d.font).includes(variantKey(gone)), `Löschung kam nicht an (Seed ${seed})`);
  }
  const all = (f) => [...Object.values(f.glyphs || {}), ...Object.values(f.cursive?.glyphs || {})].flat().map(variantKey);
  for (const d of devices) assert.ok(sameFont(d.font, cloud.value), `Gerät ≠ Cloud (Seed ${seed})`);
  const end = new Set(all(cloud.value || {}));
  assert.equal(end.size, all(cloud.value || {}).length, 'nichts doppelt');
  for (const k of alive) assert.ok(end.has(k), `verloren: ${k} (Seed ${seed})`);
  if (!old) for (const k of dead) assert.ok(!end.has(k), `Gelöschtes ist wieder da: ${k} (Seed ${seed})`);
}

test('Zufall: drei Geräte zeichnen und löschen durcheinander, am Ende haben alle dasselbe und nichts fehlt', () => {
  for (let seed = 1; seed <= 400; seed++) play(seed);
});

test('Zufall mit einer alten App (v87), die die Cloud überschreibt: nichts Gezeichnetes geht verloren', () => {
  for (let seed = 1; seed <= 400; seed++) play(seed, { old: true });
});
