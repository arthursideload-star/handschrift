// Unit checks for the sync helpers (font merge, template union, unique template ids).
// Run: node --test tests/sync.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeFonts, fontCount, fontEqual } from '../js/cloud.js';
import { normalizeStored, mergeTemplates, checkTemplateSize, TEMPLATE_LIMIT_BYTES } from '../js/templates.js';

const v = (n) => ({ s: [[0, 0, n, n, 0, n]] });

test('mergeFonts: print AND cursive variants, identical ones only once', () => {
  const a = { version: 1, glyphs: { a: [v(1)], b: [v(2)] }, cursive: { glyphs: { a: [v(3)] } } };
  const b = { version: 1, glyphs: { a: [v(1), v(4)] }, cursive: { glyphs: { a: [v(3), v(5)], c: [v(6)] } } };
  const m = mergeFonts(a, b);
  assert.equal(m.glyphs.a.length, 2);
  assert.equal(m.glyphs.b.length, 1);
  assert.equal(m.cursive.glyphs.a.length, 2);
  assert.equal(m.cursive.glyphs.c.length, 1);
  // merging twice changes nothing (no duplicated variants)
  assert.deepEqual(mergeFonts(m, b), m);
  assert.deepEqual(mergeFonts(m, a), m);
});

test('mergeFonts: cursive only on one side is kept, no empty cursive added', () => {
  assert.equal(mergeFonts({ glyphs: { a: [v(1)] } }, null).cursive, undefined);
  assert.equal(mergeFonts(null, { cursive: { glyphs: { a: [v(1)] } } }).cursive.glyphs.a.length, 1);
});

test('fontCount / fontEqual count print + cursive', () => {
  const cursiveOnly = { version: 1, glyphs: {}, cursive: { glyphs: { a: [v(1)], b: [v(2)] } } };
  assert.equal(fontCount(cursiveOnly), 2);
  assert.equal(fontCount(null), 0);
  assert.equal(fontEqual(cursiveOnly, { version: 1, glyphs: {}, cursive: { glyphs: { a: [v(1)], b: [v(2)] } } }), true);
  assert.equal(fontEqual(cursiveOnly, { version: 1, glyphs: {} }), false);
});

const buf = (n) => new Uint8Array(n).fill(7).buffer;
const item = (id, name, n, isDefault = false) => ({ id, name, kind: '', isDefault, buffer: buf(n) });

test('templates: missing ids become unique, exact duplicates are dropped', () => {
  const { items } = normalizeStored({
    version: 2,
    items: [item('', 'A', 3, true), item('', 'B', 4), item('x', 'C', 5), item('x', 'C', 5), item('x', 'D', 6)],
  });
  const ids = items.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(items.length, 4); // the second identical "C" is gone
  assert.equal(items.filter((t) => t.isDefault).length, 1);
  // deterministic: normalising again gives the same ids (local and cloud copies compare equal)
  assert.deepEqual(normalizeStored({ version: 2, items }).items.map((t) => t.id), ids);
});

test('mergeTemplates: union by id, nothing replaced, one default', () => {
  const cloud = { version: 2, items: [item('1', 'Cloud', 3, true), item('2', 'Beide', 4)] };
  const local = { version: 2, items: [item('2', 'Beide', 4, true), item('3', 'Nur lokal', 5)] };
  const m = mergeTemplates(cloud, local);
  const { items } = normalizeStored(m);
  assert.deepEqual(items.map((t) => t.id).sort(), ['1', '2', '3']);
  assert.equal(items.filter((t) => t.isDefault).length, 1);
  assert.equal(mergeTemplates(null, null), null);
  assert.equal(normalizeStored(mergeTemplates(null, local)).items.length, 2);
});

test('checkTemplateSize: German error when too big', () => {
  assert.ok(checkTemplateSize({ version: 2, items: [item('1', 'ok', 1000, true)] }));
  assert.throws(() => checkTemplateSize({ version: 2, items: [item('1', 'groß', TEMPLATE_LIMIT_BYTES + 10, true)] }), /zu groß/);
});
