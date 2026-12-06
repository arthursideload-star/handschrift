import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTransform, boxOf, fromBox, resizeBox, hitHandle, HANDLES, scaleAbout, nudge, pickAt, isIdentity } from '../js/ws-transform.js';

const bb = { x0: 10, y0: 20, x1: 50, y1: 30 };
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

test('Identität verändert nichts', () => {
  const s = [[10, 20, 1, 50, 30, 1]];
  assert.equal(applyTransform(s, bb, { dx: 0, dy: 0, sx: 1, sy: 1 }), s);
  assert.ok(isIdentity(undefined));
});

test('Verschieben und Skalieren um die linke obere Ecke; Strichdruck bleibt', () => {
  const s = [[10, 20, 0.5, 50, 30, 0.8]];
  const [o] = applyTransform(s, bb, { dx: 5, dy: -2, sx: 2, sy: 0.5 });
  assert.deepEqual(o, [15, 18, 0.5, 95, 23, 0.8]);
  assert.deepEqual(boxOf(bb, { dx: 5, dy: -2, sx: 2, sy: 0.5 }), { x0: 15, y0: 18, x1: 95, y1: 23 });
});

test('fromBox ist die Umkehrung von boxOf', () => {
  const t = { dx: 3, dy: 4, sx: 1.5, sy: 2 };
  const t2 = fromBox(bb, boxOf(bb, t));
  for (const k of ['dx', 'dy', 'sx', 'sy']) near(t2[k], t[k]);
});

test('Seitengriff macht nur breiter/enger, Gegenseite bleibt fest', () => {
  const r0 = boxOf(bb, {});
  const e = HANDLES.find((h) => h.id === 'e');
  const r = resizeBox(r0, e, { x: 70, y: 99 });
  assert.deepEqual(r, { x0: 10, y0: 20, x1: 70, y1: 30 });
  const w = HANDLES.find((h) => h.id === 'w');
  const r2 = resizeBox(r0, w, { x: 30, y: 0 });
  assert.deepEqual(r2, { x0: 30, y0: 20, x1: 50, y1: 30 });
  const t = fromBox(bb, r2);
  near(t.sx, 0.5); near(t.sy, 1);
});

test('Eckgriff skaliert gleichmäßig um die Gegenecke', () => {
  const r0 = boxOf(bb, {});
  const se = HANDLES.find((h) => h.id === 'se');
  const r = resizeBox(r0, se, { x: 90, y: 30 }); // doppelte Breite
  near(r.x1 - r.x0, 80); near(r.y1 - r.y0, 20);
  assert.equal(r.x0, 10); assert.equal(r.y0, 20);
  const nw = HANDLES.find((h) => h.id === 'nw');
  const q = resizeBox(r0, nw, { x: 30, y: 20 }); // halbe Breite → halbe Höhe, unten rechts fest
  near(q.x1, 50); near(q.y1, 30); near(q.x1 - q.x0, 20); near(q.y1 - q.y0, 5);
});

test('Mindestgröße und Skalierungsgrenzen', () => {
  const r0 = boxOf(bb, {});
  const e = HANDLES.find((h) => h.id === 'e');
  const r = resizeBox(r0, e, { x: -100, y: 0 });
  assert.ok(r.x1 - r.x0 >= 2);
  const t = fromBox(bb, { x0: 10, y0: 20, x1: 10000, y1: 30 });
  assert.ok(t.sx <= 4);
});

test('Griff-Treffer und Auswahl der kleinsten Antwort', () => {
  const r = boxOf(bb, {});
  assert.equal(hitHandle(r, { x: 50.5, y: 30.5 }, 3).id, 'se');
  assert.equal(hitHandle(r, { x: 30, y: 20 }, 3).id, 'n');
  assert.equal(hitHandle(r, { x: 30, y: 25 }, 3), null);
  const items = [{ id: 'a', box: { x0: 0, y0: 0, x1: 100, y1: 100 } }, { id: 'b', box: { x0: 40, y0: 40, x1: 50, y1: 45 } }];
  assert.equal(pickAt(items, { x: 45, y: 42 }).id, 'b');
  assert.equal(pickAt(items, { x: 5, y: 5 }).id, 'a');
  assert.equal(pickAt(items, { x: 200, y: 5 }), null);
});

test('Knopf-Schritte: um die Mitte skalieren, verschieben', () => {
  const t = scaleAbout(bb, {}, 1.1, 1.1);
  const r = boxOf(bb, t);
  near((r.x0 + r.x1) / 2, 30); near((r.y0 + r.y1) / 2, 25); near(r.x1 - r.x0, 44);
  const n = nudge(t, 1, -1);
  near(n.dx, t.dx + 1); near(n.dy, t.dy - 1);
});

import { resizeText, textOp, textFrame, hitTextHandle, snapBaseline, TEXT_HANDLES } from '../js/ws-transform.js';

test('Textfeld: Seitenpunkt ändert nur die Breite, Ecke skaliert Schrift und Breite', () => {
  const ov = { x: 10, y: 20, w: 80, k: 1 };
  const fr = textFrame(ov, 40);
  const e = TEXT_HANDLES.find((h) => h.id === 'e'), w = TEXT_HANDLES.find((h) => h.id === 'w');
  const r = resizeText(ov, fr, e, { x: 50, y: 0 });
  assert.deepEqual(r, { x: 10, y: 20, w: 40, k: 1 });
  const l = resizeText(ov, fr, w, { x: 30, y: 0 });
  assert.deepEqual(l, { x: 30, y: 20, w: 60, k: 1 }); // rechte Kante bleibt bei 90
  const se = TEXT_HANDLES.find((h) => h.id === 'se');
  const c = resizeText(ov, fr, se, { x: 90, y: 60 }); // doppelte Breite → doppelte Schrift
  near(c.k, 2); near(c.w, 160); assert.equal(c.x, 10); assert.equal(c.y, 20);
  const nw = TEXT_HANDLES.find((h) => h.id === 'nw');
  const d = resizeText(ov, fr, nw, { x: 50, y: 30 }); // halbe Breite, unten rechts bleibt fest
  near(d.k, 0.5); near(d.x + d.w, 90); near(d.y + (fr.y1 - fr.y0) * 0.5, 40);
});

test('Textfeld: Knopf-Schritte, Mindestbreite, Griffe, Einrasten', () => {
  const ov = { x: 0, y: 0, w: 50, k: 1 };
  assert.deepEqual(textOp(ov, { width: 0.5 }), { x: 0, y: 0, w: 25, k: 1 });
  const b = textOp(ov, { scale: 2 });
  near(b.k, 2); near(b.w, 100);
  assert.equal(textOp(ov, { move: [1, 2] }).y, 2);
  assert.ok(resizeText(ov, textFrame(ov, 10), TEXT_HANDLES.find((h) => h.id === 'e'), { x: -50, y: 0 }).w >= 6);
  assert.equal(hitTextHandle(textFrame(ov, 10), { x: 25, y: 0 }, 3), null); // keine Griffe oben/unten
  assert.equal(hitTextHandle(textFrame(ov, 10), { x: 50, y: 10 }, 3).id, 'se');
  near(snapBaseline(20.5, [10, 20, 30]), -0.5);
  assert.equal(snapBaseline(25, [10, 20, 30]), 0);
});
