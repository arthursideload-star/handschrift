// Unit checks for GoodNotes templates, paper detection and export.
// Run: node --test tests/   (or: node tests/unit.test.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTemplate, appPaperPdf, foreignPaperPdf } from './fixtures.mjs';
import { analyzeTemplate, buildGoodnotes, readNotebook } from '../js/goodnotes.js';
import { readZip } from '../js/zip.js';
import { detectPaperFromPdf } from '../js/gn-paper.js';
import { PAPERS, paperGeometry, paperOps } from '../js/paper.js';
import { buildPdf, pageContent } from '../js/pdf.js';
import {
  normalizeStored, toStored, templatesToColumn, templatesFromColumn, templatesSignature, pickTemplate,
  detectKind, suggestName, kindFromText, LEGACY_ID,
} from '../js/templates.js';

const A4 = { w: 210, h: 297 };
const near = (a, b, tol = 0.15) => Math.abs(a - b) <= tol;
const onStep = (v, start, step, tol = 0.15) => {
  const r = (((v - start) % step) + step) % step;
  return r <= tol || step - r <= tol;
};

// ------------------------------------------------------------ template list model
test('migration: old single template becomes a list with one Standard item', () => {
  const buf = new Uint8Array([1, 2, 3]).buffer;
  const { items, migrated } = normalizeStored({ name: 'Notizbuch.goodnotes', buffer: buf });
  assert.equal(migrated, true);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, LEGACY_ID);
  assert.equal(items[0].isDefault, true);
  assert.equal(items[0].kind, null);
  assert.equal(items[0].buffer, buf);
  const stored = toStored(items);
  assert.equal(stored.version, 2);
  assert.deepEqual(normalizeStored(stored).items.map((t) => t.id), [LEGACY_ID]);
  assert.equal(normalizeStored(null).items.length, 0);
});

test('exactly one Standard template', () => {
  const b = new Uint8Array([1]).buffer;
  const { items } = normalizeStored({ version: 2, items: [{ id: 'a', name: 'A', buffer: b }, { id: 'b', name: 'B', buffer: b }] });
  assert.deepEqual(items.map((t) => t.isDefault), [true, false]);
  const two = normalizeStored({ version: 2, items: [{ id: 'a', buffer: b, isDefault: true }, { id: 'b', buffer: b, isDefault: true }] }).items;
  assert.deepEqual(two.map((t) => t.isDefault), [true, false]);
});

test('cloud column: version 2 round trip and old { name, b64 } still readable', () => {
  const b1 = new Uint8Array([0, 1, 2, 250, 255]).buffer;
  const b2 = new Uint8Array(70000).map((_, i) => i % 251).buffer;
  const local = toStored([
    { id: 'x', name: 'Liniert', kind: 'liniert', isDefault: false, buffer: b1 },
    { id: 'y', name: 'Kariert', kind: 'kariert', isDefault: true, buffer: b2 },
  ]);
  const col = templatesToColumn(local);
  assert.equal(col.version, 2);
  assert.equal(col.items.length, 2);
  assert.ok(col.items.every((t) => typeof t.b64 === 'string' && !('buffer' in t)));
  const back = templatesFromColumn(JSON.parse(JSON.stringify(col)));
  assert.equal(templatesSignature(back), templatesSignature(local));
  assert.deepEqual([...new Uint8Array(back.items[1].buffer)].slice(0, 300), [...new Uint8Array(b2)].slice(0, 300));
  // old shape
  const old = templatesFromColumn({ name: 'Vorlage.goodnotes', b64: btoa('abc') });
  assert.equal(old.version, 2);
  assert.equal(old.items[0].id, LEGACY_ID);
  assert.equal(new TextDecoder().decode(old.items[0].buffer), 'abc');
  // the migrated local list and the migrated cloud value compare equal (no reload loop)
  const migratedLocal = toStored(normalizeStored({ name: 'Vorlage.goodnotes', buffer: new TextEncoder().encode('abc').buffer }).items);
  assert.equal(templatesSignature(migratedLocal), templatesSignature(old));
  // old local shape is uploaded as version 2 as well
  assert.equal(templatesToColumn({ name: 'a', buffer: b1 }).version, 2);
  assert.equal(templatesToColumn(null), null);
  assert.equal(templatesFromColumn(null), null);
});

test('cloud column: too big → German error instead of a failing upload', () => {
  const big = new Uint8Array(6 * 1024 * 1024).buffer;
  assert.throws(() => templatesToColumn(toStored([{ id: 'a', name: 'A', kind: '', isDefault: true, buffer: big }])), /zu groß/);
});

test('kind and name suggestions', () => {
  assert.equal(kindFromText('Kariert.goodnotes'), 'kariert');
  assert.equal(kindFromText('Mathe kariert'), 'kariert');
  assert.equal(kindFromText('Gepunktet'), 'gepunktet');
  assert.equal(kindFromText('dotted paper'), 'gepunktet');
  assert.equal(kindFromText('Liniert eng'), 'liniert');
  assert.equal(kindFromText('Leer'), 'leer');
  assert.equal(kindFromText('Cornell Notes'), 'cornell');
  assert.equal(kindFromText('Notizbuch'), '');
  assert.equal(detectKind('Notizbuch.goodnotes', { paperGeo: { kind: 'dots' } }), 'gepunktet');
  assert.equal(detectKind('Kariert.goodnotes', { paperGeo: { kind: 'lines' } }), 'kariert');
  assert.equal(detectKind('x.goodnotes', { paperGeo: null, paperNames: ['Squared - White'] }), 'kariert');
  assert.equal(suggestName('Notizbuch.goodnotes', 'kariert'), 'Kariert');
  assert.equal(suggestName('Bio Heft.goodnotes', 'liniert'), 'Bio Heft');
  assert.equal(suggestName('Kariert.goodnotes', 'kariert', ['Kariert']), 'Kariert 2');
});

test('pickTemplate: own choice, then matching paper kind, then Standard', () => {
  const T = (id, kind, isDefault = false) => ({ id, kind, isDefault });
  const list = [T('l', 'liniert', true), T('k', 'kariert'), T('p', 'gepunktet'), T('e', 'leer')];
  assert.equal(pickTemplate(list, PAPERS.kariert, 'auto').id, 'k');
  assert.equal(pickTemplate(list, PAPERS['punkte-eng'], 'auto').id, 'p');
  assert.equal(pickTemplate(list, PAPERS.leer, 'auto').id, 'e');
  assert.equal(pickTemplate(list, PAPERS.cornell, 'auto').id, 'l'); // no Cornell template → Standard
  assert.equal(pickTemplate(list, PAPERS.kariert, 'e').id, 'e');
  assert.equal(pickTemplate(list, PAPERS.kariert, 'gone').id, 'k');
  assert.equal(pickTemplate([], PAPERS.kariert, 'auto'), null);
});

// ------------------------------------------------------------ paper detection
const APP_CASES = {
  leer: { kind: 'blank' },
  liniert: { kind: 'lines', spacing: 8.5 },
  'liniert-eng': { kind: 'lines', spacing: 7 },
  'liniert-weit': { kind: 'lines', spacing: 10 },
  kariert: { kind: 'grid', grid: 5 },
  'kariert-eng': { kind: 'grid', grid: 4 },
  'kariert-weit': { kind: 'grid', grid: 7 },
  punkte: { kind: 'dots', grid: 5 },
  'punkte-eng': { kind: 'dots', grid: 4 },
  'punkte-weit': { kind: 'dots', grid: 7 },
  cornell: { kind: 'lines', spacing: 8.5, cornell: true },
};

for (const [key, exp] of Object.entries(APP_CASES)) {
  test(`detects app paper "${key}"`, async () => {
    const geo = await detectPaperFromPdf(await appPaperPdf(key, A4), A4);
    assert.ok(geo, 'detected');
    assert.equal(geo.kind, exp.kind);
    if (exp.spacing) assert.ok(near(geo.spacing, exp.spacing), `spacing ${geo.spacing}`);
    if (exp.grid) assert.ok(near(geo.grid, exp.grid), `grid ${geo.grid}`);
    assert.equal(!!geo.cornell, !!exp.cornell);
  });
}

for (const kind of ['lines', 'grid', 'dots', 'blank', 'cornell']) {
  test(`detects foreign-built paper "${kind}" (Form XObject, flipped CTM, pattern, Bézier dots)`, async () => {
    const geo = await detectPaperFromPdf(foreignPaperPdf(kind, { step: 7, top: 30, offset: 3 }), A4);
    assert.ok(geo, 'detected');
    assert.equal(geo.kind, kind === 'cornell' ? 'lines' : kind);
    if (kind === 'lines' || kind === 'cornell') {
      assert.ok(near(geo.spacing, 7) && near(geo.top, 30.09), JSON.stringify(geo));
      assert.equal(!!geo.cornell, kind === 'cornell');
    }
    if (kind === 'grid' || kind === 'dots') assert.ok(near(geo.grid, 7) && near(geo.offX, 3, 0.2) && near(geo.offY, 3, 0.2), JSON.stringify(geo));
  });
}

test('unreadable paper → null (not a wrong guess)', async () => {
  assert.equal(await detectPaperFromPdf(new TextEncoder().encode('%PDF-1.4 garbage'), A4), null);
  const shaded = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 595 842] /Contents 2 0 R >>\nendobj\n2 0 obj\n<< /Length 6 >>\nstream\n/Sh sh\nendstream\nendobj\n');
  assert.equal(await detectPaperFromPdf(shaded, A4), null);
});

// ------------------------------------------------------------ text on the ruling
test('baselines sit on grid lines / dot rows / template lines', async () => {
  for (const key of ['kariert', 'kariert-eng', 'kariert-weit', 'punkte', 'punkte-eng', 'punkte-weit']) {
    const def = PAPERS[key];
    const geo = await detectPaperFromPdf(await appPaperPdf(key, A4), A4);
    const g = paperGeometry(key, A4, 0, 8);
    assert.ok(onStep(g.firstBaseline, geo.offY, geo.grid), `${key}: first baseline ${g.firstBaseline} on a row`);
    assert.ok(onStep(g.spacing, 0, def.grid), `${key}: spacing ${g.spacing} is whole rows`);
    assert.equal(g.spacing, def.spacing);
    assert.ok(onStep(g.left, geo.offX, geo.grid), `${key}: text starts at a column (${g.left})`);
    // slider value is snapped to whole rows
    const g2 = paperGeometry(key, A4, 8.5, 8);
    assert.ok(onStep(g2.spacing, 0, def.grid), `${key}: snapped spacing ${g2.spacing}`);
    // the template's own paper used as paper definition gives the same rows
    const gt = paperGeometry(geo, A4, 0, 8);
    assert.ok(onStep(gt.firstBaseline, geo.offY, geo.grid) && gt.spacing === g.spacing, `${key}: template geometry`);
  }
  for (const kind of ['grid', 'dots']) {
    const geo = await detectPaperFromPdf(foreignPaperPdf(kind, { step: 5, offset: 2.5 }), A4);
    const g = paperGeometry(geo, A4, 0, 8);
    assert.ok(onStep(g.firstBaseline, geo.offY, geo.grid) && onStep(g.left, geo.offX, geo.grid), `${kind} foreign: ${JSON.stringify(g)}`);
    assert.equal(g.spacing, 10);
  }
  const lines = await detectPaperFromPdf(foreignPaperPdf('lines', { step: 7.1, top: 33 }), A4);
  const gl = paperGeometry(lines, A4, 0, 8);
  assert.ok(onStep(gl.firstBaseline, lines.top, lines.spacing), `lines: ${gl.firstBaseline}`);
  assert.ok(gl.bottom <= lines.bottom + 0.02);
  const cornell = await detectPaperFromPdf(foreignPaperPdf('cornell', { step: 7, top: 30 }), A4);
  assert.ok(paperGeometry(cornell, A4, 0, 8).left > cornell.marginLeft, 'Cornell: text right of the cue column');
});

test('paperOps of a template paper redraws its ruling (preview)', async () => {
  const geo = await detectPaperFromPdf(foreignPaperPdf('dots', { step: 6, offset: 4 }), A4);
  const ops = paperOps(geo, 'weiss', A4, 0, 8).ops;
  assert.ok(ops.length > 500 && ops.every((o) => o.t === 'dot'));
  assert.ok(near(ops[0].x, 4.07, 0.2) && near(ops[0].y, 4.07, 0.2), JSON.stringify(ops[0]));
});

// ------------------------------------------------------------ GoodNotes output
const STROKES = [
  [20, 40, 0.5, 30, 42, 0.5, 40, 40, 0.5],
  [20, 60, 0.5, 60, 60, 0.5],
];
const PEN = { type: 'ballpoint', color: '#1f2f6b', width: 0.3 };

async function exportWith(tplBytes, paperKey, keepBg) {
  const tpl = await analyzeTemplate(tplBytes.buffer);
  let bg = null;
  if (!keepBg) {
    // same as main.js exportGoodnotes
    const paper = paperOps(paperKey, 'weiss', tpl.pageMm, 0, 8);
    bg = await buildPdf([{ wPt: tpl.ptSize.w, hPt: tpl.ptSize.h, content: pageContent({ pageMm: tpl.pageMm, paper, strokes: [], pen: PEN, includeInk: false }) }]);
  }
  const blob = buildGoodnotes(tpl, STROKES, PEN, bg, null);
  const out = new Uint8Array(await blob.arrayBuffer());
  return { tpl, out };
}

for (const [paperKey, exp] of Object.entries({ liniert: 'lines', kariert: 'grid', punkte: 'dots', leer: 'blank', cornell: 'lines' })) {
  test(`GoodNotes export "${paperKey}": background with the chosen paper, strokes readable`, async () => {
    // template with a different paper (liniert), to see that ours replaces it
    const tplBytes = await makeTemplate({ pdf: await appPaperPdf('liniert-weit', A4), pageMm: A4 });
    const { out } = await exportWith(tplBytes, paperKey, false);
    const nb = await readNotebook(out.buffer);
    assert.equal(nb.pages.length, 1);
    assert.equal(nb.pages[0].strokes.length, STROKES.length);
    const re = await analyzeTemplate(out.buffer);
    assert.ok(re.pdfAtt, 'still has a paper PDF');
    assert.equal(re.paperGeo && re.paperGeo.kind, exp, JSON.stringify(re.paperGeo));
    if (paperKey === 'cornell') assert.equal(re.paperGeo.cornell, true);
    if (paperKey === 'kariert') assert.ok(near(re.paperGeo.grid, 5));
    // attachment size in index.events.pb was updated to the new PDF
    const entries = await readZip(out.buffer);
    const pdf = entries.find((e) => e.name.startsWith('attachments/'));
    assert.ok(pdf.data.length > 100);
  });
}

test('GoodNotes export with "Papier der Vorlage behalten": template PDF unchanged', async () => {
  const paperPdf = foreignPaperPdf('grid', { step: 5, offset: 2.5 });
  const tplBytes = await makeTemplate({ pdf: paperPdf, pageMm: A4 });
  const { out, tpl } = await exportWith(tplBytes, 'liniert', true);
  const entries = await readZip(out.buffer);
  const pdf = entries.find((e) => e.name.startsWith('attachments/'));
  assert.deepEqual([...pdf.data], [...paperPdf]);
  assert.equal(tpl.paperGeo.kind, 'grid');
  const nb = await readNotebook(out.buffer);
  assert.equal(nb.pages[0].strokes.length, STROKES.length);
});

test('templates with other page sizes keep their size', async () => {
  const page = { w: 210, h: 280 }; // GoodNotes Standard
  const tpl = await analyzeTemplate((await makeTemplate({ pdf: await appPaperPdf('punkte', page), pageMm: page })).buffer);
  assert.ok(near(tpl.pageMm.w, 210, 0.01) && near(tpl.pageMm.h, 280, 0.01));
  assert.equal(tpl.paperGeo.kind, 'dots');
  assert.ok(tpl.sample, 'sample stroke found');
});

test('analyzeTemplate: Datei ohne Seiten-Datei wird mit Hinweis abgelehnt', async () => {
  const { BROKEN_GOODNOTES } = await import('./bots/lib/fixtures.mjs');
  await assert.rejects(
    () => analyzeTemplate(new Uint8Array(BROKEN_GOODNOTES['seitenpfad-fehlt.goodnotes']).buffer),
    /fehlt.*exportieren|unvollständig/s,
  );
});

test('kindFromText: "Unliniert" ist leer, nicht liniert', () => {
  assert.equal(kindFromText('Unliniert.goodnotes'), 'leer');
  assert.equal(kindFromText('unkariert'), 'leer');
  assert.equal(kindFromText('Blanko'), 'leer');
  assert.equal(kindFromText('Liniert'), 'liniert');
});

test('detectPaperFromPdf beachtet /Rotate 180', async () => {
  const src = new TextDecoder('latin1').decode(foreignPaperPdf('lines', { step: 8, top: 32 }));
  const rot = src.replace('/Type /Page /Parent 2 0 R', '/Type /Page /Parent 2 0 R /Rotate 180');
  assert.notEqual(rot, src);
  const g = await detectPaperFromPdf(new TextEncoder().encode(rot), { w: 210, h: 297 });
  assert.equal(g.kind, 'lines');
  assert.ok(g.top < 20, 'Linien liegen auf dem Kopf: top ' + g.top);
});

test('readZip: Nicht-ZIP gibt eine verständliche Meldung', async () => {
  await assert.rejects(readZip(new TextEncoder().encode('hallo welt, kein zip').buffer), /keine GoodNotes-Datei/);
});

test('goodnotesPenHint: nur beim Füller', async () => {
  const { goodnotesPenHint } = await import('../js/goodnotes.js');
  assert.match(goodnotesPenHint({ type: 'fountain' }), /Füller/);
  assert.equal(goodnotesPenHint({ type: 'ballpoint' }), null);
});

test('Editor: ein einzelner Tipp ist zu klein, Punkt-Zeichen sind erlaubt', async () => {
  const { bigEnough } = await import('../js/editor.js');
  assert.equal(bigEnough([[0.5, -0.5, 0.5]], 'a'), false);
  assert.equal(bigEnough([[0.5, -0.5, 0.5]], '.'), true);
  assert.equal(bigEnough([[0.2, -0.9, 0.5, 0.4, 0, 0.5]], 'a'), true);
});
