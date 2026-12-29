// Arbeitsblatt im Chat: jede Schreibstelle bekommt eine Nummer (beschrieben oder leer). ChatGPT und Claude sehen diese Nummern
// im Prüfbild und in der Liste und können gezielt verbessern: „Stelle 12: anderes Wort“, „Stelle 5: leer“, „3 gehört nach 4“.
// Reine Rechnung ohne DOM. Felder in pt, Striche in mm, Ursprung oben links (wie js/worksheet.js).
import { PT_MM, cross, labelRight, layoutAnswer, naturalCap, onPrint, pageFields, roomAbove, textIn } from './worksheet.js';
import { bbox } from './geom.js';

const MAX_EMPTY = 90; // leere Stellen je Blatt: mehr hilft niemandem
const HEADER = /^\s*(name|vorname|nachname|datum|klasse|kurs|fach|schule|lehrer(in)?|note|punkte|unterschrift|date|class)\b/i;
const words = (s) => String(s || '').replace(/[_…]{2,}|\.{4,}/g, ' ').replace(/\s+/g, ' ').trim();
const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const cut = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const inside = (b, x, y, pad = 0) => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
const toPt = (b) => ({ x0: b.x0 * PT_MM, y0: b.y0 * PT_MM, x1: b.x1 * PT_MM, y1: b.y1 * PT_MM });
const hull = (list) => ({ x0: Math.min(...list.map((c) => c.x0)), y0: Math.min(...list.map((c) => c.y0)), x1: Math.max(...list.map((c) => c.x1)), y1: Math.max(...list.map((c) => c.y1)) });

/** Zellen, die sich berühren, zu Gruppen verbinden */
function clusters(cells) {
  const out = [];
  for (const c of cells) {
    const near = out.filter((g) => g.some((d) => c.x0 < d.x1 + 3 && c.x1 > d.x0 - 3 && c.y0 < d.y1 + 3 && c.y1 > d.y0 - 3));
    for (const g of near) out.splice(out.indexOf(g), 1);
    out.push([c, ...near.flat()]);
  }
  return out;
}

/** Zeile und Spalte einer Tabellenzelle in Worten: „Hund / Mehrzahl“ */
function cellLabel(page, cells, c) {
  const mid = (q) => ({ x: (q.x0 + q.x1) / 2, y: (q.y0 + q.y1) / 2 });
  const m = mid(c);
  const text = (q) => words(textIn(page, q));
  const row = cells.filter((q) => q !== c && !q.empty && m.y > q.y0 && m.y < q.y1 && q.x1 <= c.x0 + 3).sort((a, b) => a.x0 - b.x0).map(text).find(Boolean);
  const col = cells.filter((q) => q !== c && !q.empty && m.x > q.x0 && m.x < q.x1 && q.y1 <= c.y0 + 3).sort((a, b) => a.y0 - b.y0).map(text).find(Boolean);
  return [row, col].filter(Boolean).map((s) => s.slice(0, 40)).join(' / ');
}

/** Gedruckter Text knapp über (oder links neben) einer Stelle: dazu gehört sie meistens */
function above(page, b) {
  const l = page.lines
    .filter((q) => words(q.text).length > 1 && q.y1 <= b.y0 + 6 && b.y0 - q.y1 < 90 && q.x0 < b.x1 && q.x1 > b.x0 - 40)
    .sort((a, c) => c.y1 - a.y1)[0];
  return l ? words(l.text).slice(0, 80) : '';
}

/** Gedruckter Text in derselben Zeile */
const beside = (page, b) => words(textIn(page, { ...b, x0: b.x1 + 1, x1: b.x1 + 260 }) || textIn(page, { ...b, x0: b.x0 - 260, x1: b.x0 - 1 })).slice(0, 80);

/** Alle Stellen einer Seite, an denen geschrieben werden kann → [{ kind, box, … }] */
export function writingFields(page) {
  const F = pageFields(page);
  const out = [];
  for (const s of F.segs.filter((q) => q.kind === 'blank')) {
    const room = Math.max(9, Math.min(30, s.room || roomAbove(page, s.x0, s.x1, s.y, 24)));
    out.push({ kind: 'gap', seg: { x0: s.x0, x1: s.x1, y: s.y, room }, box: { x0: s.x0, x1: s.x1, y0: s.y - Math.min(room, 16), y1: s.y + 3 }, left: words(s.left), right: words(s.right) });
  }
  // Schreiblinien im gleichen Abstand untereinander sind eine Stelle
  const lines = F.segs.filter((q) => q.kind === 'line' && q.x1 - q.x0 > 30).sort((a, b) => a.y - b.y);
  const blocks = [];
  for (const s of lines) {
    const b = blocks.find((g) => {
      const l = g[g.length - 1], d = s.y - l.y, p = g.length > 1 ? l.y - g[g.length - 2].y : 0;
      return Math.abs(l.x0 - s.x0) < 12 && Math.abs(l.x1 - s.x1) < 40 && d > 9 && d < 62 && (!p || Math.abs(d - p) < 0.3 * p)
        && !page.lines.some((q) => /[\p{L}\d]{2}/u.test(words(q.text)) && q.y0 > l.y - 2 && q.y1 < s.y + 2 && q.x0 < s.x1 && q.x1 > s.x0);
    });
    if (b) b.push(s);
    else blocks.push([s]);
  }
  for (const g of blocks) {
    const pitch = g.length > 1 ? (g[g.length - 1].y - g[0].y) / (g.length - 1) : null;
    const room = pitch || Math.max(12, Math.min(30, roomAbove(page, g[0].x0, g[0].x1, g[0].y, 30)));
    const box = { ...hull(g.map((s) => ({ x0: s.x0, x1: s.x1, y0: s.y, y1: s.y }))) };
    out.push({ kind: 'lines', slots: g.map((s) => ({ x0: s.x0, x1: s.x1, y: s.y })), pitch, room, box: { ...box, y0: box.y0 - room * 0.8, y1: box.y1 + 3 }, left: words(g[0].label || g[0].left) });
  }
  // Zellen: Kreuzworträtsel und Rechenkästchen als Ganzes, Tabellenzellen und Kästen einzeln
  const small = F.cells.filter((c) => !c.check && c.w < 26 && c.h < 26);
  const grids = clusters(small).filter((g) => g.length >= 8);
  const inGrid = new Set(grids.flat());
  for (const g of grids) if (g.filter((c) => c.empty).length > 0.4 * g.length) out.push({ kind: 'grid', box: hull(g), cap: Math.min(...g.map((c) => c.h)) });
  for (const c of F.cells) {
    if (!c.empty || inGrid.has(c)) continue;
    const box = { x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1 };
    if (c.check) out.push({ kind: 'tick', box, label: words(labelRight(page.lines, c)).slice(0, 80) });
    else if (c.w >= 14 && c.h >= 9 && !out.some((f) => (f.kind === 'gap' || f.kind === 'lines') && cut(f.box, box) > 0.4 * area(f.box))) out.push({ kind: c.table ? 'cell' : 'box', box, label: c.table ? cellLabel(page, F.cells, c) : '' });
  }
  return out;
}

/** Was fillSheet geschrieben hat, in einzelnen Stücken: jede Lücke, jede Zelle, jeder Textblock */
function written(res) {
  const out = [];
  for (const lay of res.layouts.values()) {
    if (!lay.strokes?.length) continue;
    const single = /^K\d/.test(lay.id) || !(lay.pieces?.length > 0);
    const list = single ? [{ text: lay.text, strokes: lay.strokes }] : lay.pieces;
    list.forEach((q, i) => {
      if (q.strokes?.length) out.push({ key: single ? lay.id : `${lay.id}#${q.blank ?? i}`, id: lay.id, kind: lay.kind, page: lay.page, text: String(q.text ?? ''), strokes: q.strokes, bb: bbox(q.strokes), cap: lay.cap });
    });
  }
  return out;
}

/** Teil eines Linienblocks als eigenes Feld */
function lineField(slots, f) {
  const y0 = Math.min(...slots.map((q) => q.y)), y1 = Math.max(...slots.map((q) => q.y));
  return { ...f, used: false, slots, pitch: slots.length > 1 ? f.pitch : null, room: Math.min(f.room, 26), box: { x0: slots[0].x0, x1: slots[0].x1, y0: y0 - Math.min(f.room, 26) * 0.8, y1: y1 + 3 } };
}

/**
 * Alle Stellen eines ausgefüllten Blatts, in Lesereihenfolge.
 * @param numbers Map key → Nummer aus dem letzten Durchgang: Nummern bleiben, auch wenn neu gerechnet wurde
 * @param part mehrere Blätter in einer Karte: prefix trennt gleiche Aufgabennummern, from = Seiten davor
 * @returns [{ n, key, page, kind, field, text, strokes, bb, box (pt) }]   strokes leer = noch nichts geschrieben
 */
export function placesOf(sheet, res, numbers = new Map(), { prefix = '', from = 0 } = {}) {
  const fields = sheet.pages.map((p) => writingFields(p));
  const all = written(res).map((w) => {
    const b = toPt(w.bb), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const hits = (fields[w.page] || []).filter((f) => (w.kind === 'checks') === (f.kind === 'tick') || (w.kind === 'checks' && ['cell', 'box'].includes(f.kind)))
      .filter((f) => cut(f.box, b) > 0.25 * Math.min(area(f.box), area(b)) || inside(f.box, cx, cy, 2));
    hits.forEach((f) => (f.used = true));
    const field = hits.sort((p, q) => cut(q.box, b) - cut(p.box, b))[0] || null;
    return { ...w, field, box: field ? field.box : b, kind: w.kind === 'checks' ? 'tick' : field ? field.kind : 'text' };
  });
  // Mehrere Antworten in einem Feld (Wortliste: ein Wort je Linie, Rechenkästchen mit vier Aufgaben): jede bekommt ihren Teil
  for (const f of new Set(all.map((w) => w.field).filter(Boolean))) {
    const mine = all.filter((w) => w.field === f);
    if (mine.length < 2) continue;
    const taken = new Set();
    for (const w of mine) {
      const b = toPt(w.bb);
      if (f.kind !== 'lines') {
        Object.assign(w, { field: null, box: b });
        continue;
      }
      const near = f.slots.map((q) => ({ q, d: Math.abs(q.y - b.y1) })).sort((p, q) => p.d - q.d)[0].q;
      const slots = f.slots.filter((q) => q === near || (q.y > b.y0 + 4 && q.y < b.y1 + 2));
      slots.forEach((q) => taken.add(q));
      w.field = lineField(slots, f);
      w.box = w.field.box;
    }
    if (f.kind === 'lines') for (const q of f.slots) if (!taken.has(q)) fields[mine[0].page].push(lineField([q], f));
  }
  // Tabelle zum Ankreuzen („stimmt / stimmt nicht“): dort sind auch die leeren Zellen Kreuzchen, keine Textfelder
  for (const w of all) if (w.kind === 'tick' && w.field && w.field.kind !== 'tick') {
    const b = w.field.box, near = (f) => (Math.abs(f.box.y0 - b.y0) < 3 && f.box.x0 < b.x1 + 260 && f.box.x1 > b.x0 - 260) || Math.abs(f.box.x0 - b.x0) < 3;
    for (const f of fields[w.page]) if (['cell', 'box'].includes(f.kind) && near(f) && Math.abs(f.box.x1 - f.box.x0 - b.x1 + b.x0) < 0.5 * (b.x1 - b.x0)) f.kind = 'tick';
  }
  let left = MAX_EMPTY;
  fields.forEach((list, page) => {
    for (const f of list) if (!f.used && left-- > 0) all.push({ key: `f:${page}:${Math.round(f.box.x0)}:${Math.round(f.box.y1)}`, page, kind: f.kind, field: f, text: '', strokes: [], bb: null, box: f.box });
  });
  // Aufgaben ohne Linien und Kästen, zu denen es noch keine Antwort gibt
  const parent = (id, o) => o !== id && o.startsWith(id) && /^(\.\d+|[a-z])$/.test(o.slice(id.length));
  res.regions.forEach((rs, page) => {
    for (const r of rs) {
      if (r.kind !== 'free' || r.done || r.y1 - r.y0 < 16 || res.layouts.has(r.id) || rs.some((o) => parent(r.id, o.id)) || left-- <= 0) continue;
      const box = { x0: r.x, x1: r.right, y0: r.y0, y1: r.y1 };
      if (!all.some((q) => q.page === page && cut(q.box, box) > 0.3 * area(q.box))) all.push({ key: `r:${r.id}`, page, kind: 'free', field: { kind: 'free', box }, text: '', strokes: [], bb: null, box, id: r.id });
    }
  });
  all.sort((a, b) => a.page - b.page || a.box.y0 - b.box.y0);
  // Zeilen bilden, darin von links nach rechts
  let row = 0, top = -1e9, page = -1;
  for (const q of all) {
    const base = q.box.y1;
    if (q.page !== page || base - top > 9) (row++, (top = base), (page = q.page));
    q.row = row;
  }
  all.sort((a, b) => a.row - b.row || a.box.x0 - b.box.x0);
  let next = Math.max(0, ...numbers.values());
  for (const q of all) {
    q.key = prefix + q.key;
    q.page += from;
    if (!numbers.has(q.key)) numbers.set(q.key, ++next);
    q.n = numbers.get(q.key);
    delete q.row;
  }
  return all;
}

const seedOf = (o, key) => ({ ...o, seed: (o.seed || 1) + [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) % 9973 });

/** Kreuz in einer breiten Zelle: quadratisch in der Mitte */
function square(b) {
  const s = Math.min(b.x1 - b.x0, b.y1 - b.y0, 16), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
  return { x0: x - s / 2, x1: x + s / 2, y0: y - s / 2, y1: y + s / 2 };
}

/** Text in eine Stelle schreiben. → Striche (mm) */
export function writeInto(place, text, o0) {
  const t = String(text ?? '').trim();
  if (!t) return [];
  const o = { ...seedOf(o0, place.key), raw: t, stripMd: true, pre: undefined };
  const f = place.field || {}, b = place.box;
  if (place.kind === 'tick') return cross(square(b), o, 0);
  const base = { id: place.key, question: '', x: b.x0, right: b.x1, y0: b.y0, y1: b.y1, zone: { y0: b.y0, y1: b.y1 + 60 } };
  const rect = (x0, x1, y0, y1) => ({ ...base, kind: 'cell', x: x0, right: x1, y0, y1, rects: [{ x0, x1, y0, y1 }] });
  let r;
  if (f.kind === 'gap') {
    r = { ...base, kind: 'cloze', blanks: [{ ...f.seg, left: '', right: '', line: '' }] };
    o.pre = new Map([[`${Math.round(f.seg.x0)}|${Math.round(f.seg.y)}`, t]]); // Text genau so in diese Lücke, ohne Deutung
  }
  else if (f.kind === 'lines') r = { ...base, kind: 'lines', slots: f.slots, pitch: f.pitch, room: f.room, baselines: f.slots.map((s) => s.y) };
  else if (f.kind === 'free') r = { ...base, kind: 'free', rects: [{ ...b }] };
  else if (f.kind) r = rect(b.x0 + 3, b.x1 - 2, b.y0 + 1, b.y1 - 1);
  else r = rect(b.x0 - 1, Math.max(b.x1 + 6, b.x0 + 40), b.y0 - 3, b.y1 + 5);
  const lay = layoutAnswer(r, t, o);
  return lay ? lay.strokes : [];
}

/** Freier Text an einem Punkt: x, y (pt) = linkes Ende der Schreiblinie; rastet auf gedruckten Linien ein */
export function writeAt(page, key, { x, y, width }, text, o0) {
  const t = String(text ?? '').trim();
  if (!t) return [];
  const o = { ...seedOf(o0, key), raw: t, stripMd: true, pre: undefined };
  const near = pageFields(page).segs.filter((s) => Math.abs(s.y - y) < 8 && x > s.x0 - 12 && x < s.x1).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  const base = near ? near.y : y;
  const c = naturalCap(o.fsPt) * (o.size || 1);
  const y0 = base - Math.max(c * 1.15, 1.4 + c) * PT_MM - 1;
  const x1 = Math.min(page.wPt - 14, x + (width || Math.max(60, page.wPt - 40 - x)));
  const lay = layoutAnswer({ id: key, kind: 'free', question: '', x, right: x1, y0, y1: page.hPt - 10, zone: { y0, y1: page.hPt }, rects: [{ x0: x, x1, y0, y1: page.hPt - 10 }] }, t, o);
  return lay ? lay.strokes : [];
}

const shift = (strokes, dx, dy, k = 1, ax = 0, ay = 0) => (dx || dy || k !== 1
  ? strokes.map((s) => Object.assign(s.map((v, i) => (i % 3 === 0 ? ax + (v - ax) * k + dx : i % 3 === 1 ? ay + (v - ay) * k + dy : v)), s.ghost && { ghost: true }))
  : strokes);

/**
 * Änderungen anwenden. edits: { [key]: { text?, at?: { page, x, y, width? } (pt), dx?, dy? (mm), k? } }
 * Schlüssel „neu:…“ sind zusätzliche Texte. → [{ …place, text, strokes, bb, page }]
 */
export function applyEdits(sheet, places, edits, pageOpts, numbers) {
  const list = [...places];
  for (const [key, e] of Object.entries(edits)) {
    if (!key.startsWith('neu:') || !e.at || list.some((p) => p.key === key)) continue;
    if (!numbers.has(key)) numbers.set(key, Math.max(0, ...numbers.values()) + 1);
    list.push({ n: numbers.get(key), key, page: e.at.page, kind: 'text', field: null, text: '', strokes: [], bb: null, box: { x0: e.at.x, x1: e.at.x + (e.at.width || 60), y0: e.at.y - 14, y1: e.at.y + 3 } });
  }
  return list.map((p) => {
    const e = edits[p.key];
    if (!e) return p;
    const text = e.text ?? p.text;
    const page = e.at?.page ?? p.page;
    const o = pageOpts(page);
    let strokes = e.text === undefined ? p.strokes : p.key.startsWith('neu:') || e.at ? writeAt(sheet.pages[page], p.key, e.at, text, o) : writeInto(p, text, o);
    if (e.text === undefined && e.at && p.bb) strokes = shift(strokes, e.at.x / PT_MM - p.bb.x0, e.at.y / PT_MM - p.bb.y1);
    let bb = strokes.length ? bbox(strokes) : null;
    if (bb && (e.dx || e.dy || (e.k && e.k !== 1))) bb = bbox((strokes = shift(strokes, e.dx || 0, e.dy || 0, e.k || 1, bb.x0, bb.y1)));
    return { ...p, page, text, strokes, bb, moved: !!e.at || !!e.dx || !!e.dy, edited: true, ...(e.at && bb ? { box: toPt(bb) } : {}) };
  });
}

/** Farbiger Hintergrund: dort gilt alles als „dunkel“, das ist kein gedruckter Text */
function tinted(page, b) {
  const d = page.scan?.dark;
  if (!d) return false;
  let n = 0, hit = 0;
  for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(d.h, b.y1); y += 2) for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(d.w, b.x1); x += 2) (n++, (hit += d.data[y * d.w + x] ? 1 : 0));
  return n > 0 && hit / n > 0.45;
}

/** Was an einer beschriebenen Stelle auffällt → '' | Hinweis für die KI */
export function doubt(sheet, p, all) {
  if (!p.strokes.length || p.kind === 'tick') return '';
  const b = toPt(p.bb), page = sheet.pages[p.page];
  if (b.x1 > page.wPt || b.y1 > page.hPt || b.x0 < 0 || b.y0 < 0) return 'runs off the page';
  if (p.kind !== 'grid' && onPrint(page, p.strokes) > 0.18 && !tinted(page, p.box)) return 'lies on printed text';
  if (!p.moved && ['gap', 'cell', 'box'].includes(p.kind) && (b.x1 > p.box.x1 + 8 || b.y1 - b.y0 > (p.box.y1 - p.box.y0) * 1.6 + 6)) return 'does not fit into its place';
  if (all.some((q) => q !== p && q.page === p.page && q.bb && cut(toPt(q.bb), b) > 0.35 * Math.min(area(b), area(toPt(q.bb))))) return 'overlaps another answer';
  return '';
}

const KIND = { gap: 'gap', lines: 'writing lines', cell: 'table cell', box: 'empty box', grid: 'squares', tick: 'tick box', free: 'free space', text: 'text' };

/** Liste für die KI: jede Stelle mit Nummer, Umgebung und dem, was dort steht. */
export function report(sheet, places, max = 9000) {
  const rows = [];
  let page = -1;
  for (const p of places) {
    if (p.page !== page) rows.push(`Page ${(page = p.page) + 1}:`);
    const f = p.field || {}, text = p.text.replace(/\s+/g, ' ').trim();
    const head = p.kind === 'gap' && HEADER.test(f.left || '') && !p.strokes.length ? ' (header of the sheet, normally left empty)' : '';
    let s;
    if (p.kind === 'tick') s = `${p.strokes.length ? '[x]' : '[ ]'} ${f.label || (p.text.length > 1 && p.text) || beside(sheet.pages[p.page], p.box) || above(sheet.pages[p.page], p.box)}`;
    else {
      const what = p.strokes.length ? `«${text.length > 160 ? `${text.slice(0, 157)}…` : text}»` : 'EMPTY';
      s = p.kind === 'gap' ? `${(f.left || '').slice(-45)} ${what} ${(f.right || '').slice(0, 45)}`.trim()
        : `${what} – ${f.label ? `at: ${f.label}` : `below: ${f.left || above(sheet.pages[p.page], p.box) || '?'}`}`;
    }
    const d = doubt(sheet, p, places);
    rows.push(`${p.n}. ${KIND[p.kind]}: ${s}${head}${d ? ` !! ${d}` : ''}`);
  }
  let out = rows.join('\n');
  if (out.length > max) {
    // zu lang: zuerst fallen leere Kästchen weg, dann wird gekürzt
    const short = rows.filter((r) => !/tick box: \[ \]/.test(r)).join('\n');
    out = short.length > max ? `${short.slice(0, max)}\n… (list cut)` : short;
  }
  return out;
}

/** Verbesserungen der KI ({ place, text?, to_place?, page?, x?, y? }, x/y in Prozent) in Änderungen übersetzen. → { edits, done, unknown } */
export function takeFixes(sheet, places, edits, fixes) {
  const out = { ...edits };
  const unknown = [];
  let done = 0;
  const find = (n) => places.find((p) => p.n === Number(n));
  const at = (f, p) => {
    const page = Math.min(sheet.pages.length - 1, Math.max(0, (Number(f.page) || (p ? p.page + 1 : 1)) - 1));
    const pg = sheet.pages[page], pc = (v) => Math.min(99, Math.max(0, Number(v))) / 100;
    return { page, x: pc(f.x) * pg.wPt, y: pc(f.y) * pg.hPt, ...(Number(f.width) > 0 ? { width: Math.max(20, pc(f.width) * pg.wPt) } : {}) };
  };
  const moves = [];
  (Array.isArray(fixes) ? fixes : []).slice(0, 120).forEach((f, i) => {
    if (!f || typeof f !== 'object') return;
    const p = f.place ? find(f.place) : null;
    const point = Number.isFinite(Number(f.x ?? NaN)) && Number.isFinite(Number(f.y ?? NaN));
    const text = typeof f.text === 'string' ? f.text.slice(0, 3000) : undefined;
    if (f.place && !p) return void unknown.push(f.place);
    if (p && f.to_place) {
      const q = find(f.to_place);
      if (!q) return void unknown.push(f.to_place);
      moves.push({ p, q, text: text ?? p.text });
    } else if (p && point) out[p.key] = { ...(text !== undefined ? { text } : out[p.key]?.text !== undefined ? { text: out[p.key].text } : {}), at: at(f, p) };
    else if (p && text !== undefined) out[p.key] = { text };
    else if (!p && point && text) out[`neu:${Object.keys(out).length}-${i}-${Math.round(f.x)}-${Math.round(f.y)}`] = { text, at: at(f) };
    else return;
    done++;
  });
  // erst alle Quellen leeren, dann alle Ziele füllen: so klappt auch Vertauschen (3 → 4 und 4 → 3)
  for (const m of moves) out[m.p.key] = { text: '' };
  for (const m of moves) out[m.q.key] = { text: m.text };
  return { edits: out, done, unknown };
}
