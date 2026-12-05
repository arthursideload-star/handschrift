// Find out which ruling a GoodNotes paper PDF shows (lines, grid, dots, blank)
// and where exactly, so handwriting can sit on the template's own lines when
// "Papier der Vorlage behalten" is on.
//
// A small PDF reader: classic (non-compressed) object table, FlateDecode streams,
// page content with q/Q/cm, paths (m l c v y h re), stroke/fill, Form XObjects
// and tiling patterns. Everything that is painted gets sorted into long
// horizontal/vertical lines and small dots; the rest is ignored. Result in mm,
// origin top-left, measured on the template page. Returns null if unsure.

const PT = 72 / 25.4; // pt per mm
const latin = new TextDecoder('latin1');

// ------------------------------------------------------------------ objects
function isWs(c) {
  return c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
}
const DELIMS = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));

function skipWs(s, p) {
  for (;;) {
    const c = s.charCodeAt(p);
    if (c === 37) {
      while (p < s.length && s[p] !== '\n' && s[p] !== '\r') p++;
    } else if (isWs(c)) p++;
    else return p;
  }
}

function readToken(s, p) {
  const st = p;
  while (p < s.length) {
    const c = s.charCodeAt(p);
    if (isWs(c) || DELIMS.has(c)) break;
    p++;
  }
  return [s.slice(st, p), p];
}

function readLiteral(s, p) {
  // p at '('
  let depth = 0, out = '';
  for (; p < s.length; p++) {
    const ch = s[p];
    if (ch === '\\') { out += s[p + 1] || ''; p++; continue; }
    if (ch === '(') { if (depth++) out += ch; continue; }
    if (ch === ')') { if (--depth === 0) return [{ str: out }, p + 1]; out += ch; continue; }
    out += ch;
  }
  return [{ str: out }, p];
}

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** Parse one PDF value at p → [value, p]. Names are '/Name' strings, refs { ref }. */
const MAX_NEST = 40; // deepest array/dict nesting we follow
const MAX_ITEMS = 200000; // entries per array/dict

function parseValue(s, p, depth = 0) {
  p = skipWs(s, p);
  const c = s[p];
  if (depth > MAX_NEST) return [null, s.length]; // absurd nesting: give up on this object
  if (c === '<' && s[p + 1] === '<') {
    const d = Object.create(null);
    p += 2;
    for (let n = 0; n < MAX_ITEMS; n++) {
      p = skipWs(s, p);
      if (p >= s.length) return [d, p];
      if (s[p] === '>' && s[p + 1] === '>') return [d, p + 2];
      if (s[p] !== '/') { p++; continue; } // garbage, skip
      const [k, p2] = readToken(s, p + 1);
      const [v, p3] = parseValue(s, p2, depth + 1);
      if (k !== '__proto__') d[k] = v;
      p = Math.max(p3, p + 1); // always move forward
    }
    return [d, s.length];
  }
  if (c === '<') {
    const e = s.indexOf('>', p);
    if (e < 0) return [{ str: s.slice(p + 1) }, s.length]; // no closing '>': take the rest
    return [{ str: s.slice(p + 1, e) }, e + 1];
  }
  if (c === '[') {
    const a = [];
    p++;
    for (let n = 0; n < MAX_ITEMS; n++) {
      p = skipWs(s, p);
      if (p >= s.length || s[p] === ']') return [a, p + 1];
      const [v, p2] = parseValue(s, p, depth + 1);
      if (p2 <= p) return [a, p + 1];
      a.push(v);
      p = p2;
    }
    return [a, s.length];
  }
  if (c === '(') return readLiteral(s, p);
  if (c === '/') {
    const [t, p2] = readToken(s, p + 1);
    return ['/' + t, p2];
  }
  const [t, p2] = readToken(s, p);
  if (NUM_RE.test(t)) {
    // "12 0 R" reference?
    const m = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(s.slice(p2, p2 + 20));
    if (m && /^\d+$/.test(t)) return [{ ref: Number(t) }, p2 + m[0].length];
    return [Number(t), p2];
  }
  if (t === 'true') return [true, p2];
  if (t === 'false') return [false, p2];
  if (t === 'null') return [null, p2];
  return [t, p2 > p ? p2 : p + 1];
}

function openPdf(bytes) {
  const s = latin.decode(bytes);
  const offsets = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) offsets.set(Number(m[1]), m.index + m[0].length);
  return { s, bytes, offsets, cache: new Map(), streams: new Map(), budget: { bytes: 0, forms: 0, ops: 0 }, tiles: new Map(), texts: new Map() };
}

function getObj(pdf, num) {
  if (pdf.cache.has(num)) return pdf.cache.get(num);
  const at = pdf.offsets.get(num);
  if (at == null) return null;
  pdf.cache.set(num, null); // guards against loops
  const [val, p] = parseValue(pdf.s, at);
  let out = val;
  const q = skipWs(pdf.s, p);
  if (val && typeof val === 'object' && pdf.s.startsWith('stream', q)) {
    let start = q + 6;
    if (pdf.s[start] === '\r') start++;
    if (pdf.s[start] === '\n') start++;
    let len = resolve(pdf, val.Length);
    const end = pdf.s.indexOf('endstream', start);
    if (typeof len !== 'number' || len < 0 || start + len > pdf.s.length) len = (end < 0 ? pdf.s.length : end) - start;
    out = { dict: val, raw: pdf.bytes.subarray(start, start + len) };
  }
  pdf.cache.set(num, out);
  return out;
}

function resolve(pdf, v, depth = 0) {
  while (v && typeof v === 'object' && 'ref' in v && depth++ < 10) v = getObj(pdf, v.ref);
  return v;
}

const dictOf = (o) => (o && o.dict ? o.dict : o);

const MAX_STREAM_BYTES = 128 * 1024 * 1024; // per decoded stream
const MAX_TOTAL_BYTES = 256 * 1024 * 1024; // per PDF
const TOO_BIG = 'Die Vorlage ist entpackt zu groß (möglicherweise eine Dekompressionsbombe).';

async function inflate(bytes, format, budget) {
  const ds = new DecompressionStream(format);
  const reader = new Blob([bytes]).stream().pipeThrough(ds).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    budget.bytes += value.length;
    if (total > MAX_STREAM_BYTES || budget.bytes > MAX_TOTAL_BYTES) {
      reader.cancel().catch(() => {});
      const e = new Error(TOO_BIG);
      e.tooBig = true;
      throw e;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

async function streamBytes(pdf, obj) {
  if (!obj || !obj.raw) return null;
  if (pdf.streams.has(obj)) return pdf.streams.get(obj);
  let filters = resolve(pdf, obj.dict.Filter);
  let data = obj.raw;
  if (filters) {
    if (!Array.isArray(filters)) filters = [filters];
    for (const f of filters) {
      if (f !== '/FlateDecode' && f !== '/Fl') { data = null; break; }
      try {
        data = await inflate(data, 'deflate', pdf.budget);
      } catch (e) {
        if (e && e.tooBig) throw e;
        try {
          data = await inflate(data.subarray(2), 'deflate-raw', pdf.budget);
        } catch (e2) {
          if (e2 && e2.tooBig) throw e2;
          data = null;
          break;
        }
      }
    }
  }
  pdf.streams.set(obj, data);
  return data;
}

// ------------------------------------------------------------------ content streams
const IDENT = [1, 0, 0, 1, 0, 0];
// m1 applied first, then m2 (PDF: [x y 1] × m1 × m2)
function mul(m1, m2) {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return null;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

/** Tokenise a content stream into operands/operators. */
function* contentTokens(s) {
  let p = 0;
  while (p < s.length) {
    p = skipWs(s, p);
    if (p >= s.length) return;
    const c = s[p];
    if (c === '(' || c === '[' || c === '/' || (c === '<' && s[p + 1] === '<') || c === '<') {
      const [v, p2] = parseValue(s, p);
      yield { v };
      p = p2 > p ? p2 : p + 1;
      continue;
    }
    if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') { p++; continue; }
    const [t, p2] = readToken(s, p);
    p = p2 > p ? p2 : p + 1;
    if (NUM_RE.test(t)) yield { v: Number(t) };
    else if (t === 'BI') {
      const e = s.indexOf('EI', p);
      p = e < 0 ? s.length : e + 2;
    } else if (t) yield { op: t };
  }
}

const MAX_PRIMS = 60000;
const MAX_FORMS = 400; // Form XObject invocations per page (shared across recursion)
const MAX_OPS = 3000000; // content tokens per page

class Collector {
  constructor() {
    this.segs = []; // [x1,y1,x2,y2] in pt (PDF space, y up)
    this.dots = []; // [x,y]
    this.fills = 0; // big filled shapes (backgrounds)
    this.images = 0;
    this.unknown = 0; // things we cannot measure (shadings …)
  }
  get full() {
    return this.segs.length + this.dots.length > MAX_PRIMS;
  }
}

const DOT_MAX = 2.2 * PT; // dots are smaller than this (pt)
const THIN = 0.9 * PT; // filled rectangles thinner than this are lines

const text = (bytes) => (bytes ? latin.decode(bytes) : '');
// decoded stream → string, once per object
async function streamText(pdf, obj) {
  if (pdf.texts.has(obj)) return pdf.texts.get(obj);
  const t = text(await streamBytes(pdf, obj));
  pdf.texts.set(obj, t);
  return t;
}

async function runContent(pdf, s, resources, ctm, out, depth) {
  if (!s || depth > 6) return;
  const res = dictOf(resolve(pdf, resources)) || {};
  const xobjects = dictOf(resolve(pdf, res.XObject)) || {};
  const patterns = dictOf(resolve(pdf, res.Pattern)) || {};
  const stack = [];
  let st = { ctm, fillPat: null };
  let ops = [];
  let path = [];
  let sp = null; // current subpath
  let cur = [0, 0];
  const T = (x, y) => apply(st.ctm, x, y);
  const newSub = (p) => {
    sp = { pts: [p], lines: [], curve: false, start: p };
    path.push(sp);
  };
  const lineTo = (p) => {
    if (!sp) newSub(cur);
    sp.lines.push([cur[0], cur[1], p[0], p[1]]);
    sp.pts.push(p);
    cur = p;
  };
  const curveTo = (...pts) => {
    if (!sp) newSub(cur);
    sp.curve = true;
    sp.pts.push(...pts);
    cur = pts[pts.length - 1];
  };
  const close = () => {
    if (sp && (cur[0] !== sp.start[0] || cur[1] !== sp.start[1])) lineTo(sp.start);
    if (sp) sp.closed = true;
  };

  const paint = async (fill, stroke) => {
    for (const s of path) {
      if (out.full) break;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of s.pts) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      const w = x1 - x0, h = y1 - y0;
      if (fill) {
        if (st.fillPat) await fillPattern(st.fillPat, [x0, y0, x1, y1]);
        else if (w < DOT_MAX && h < DOT_MAX) out.dots.push([(x0 + x1) / 2, (y0 + y1) / 2]);
        else if (h < THIN) out.segs.push([x0, (y0 + y1) / 2, x1, (y0 + y1) / 2]);
        else if (w < THIN) out.segs.push([(x0 + x1) / 2, y0, (x0 + x1) / 2, y1]);
        else out.fills++;
      }
      if (stroke && !(fill && w < DOT_MAX && h < DOT_MAX)) {
        if (w < DOT_MAX && h < DOT_MAX && (s.curve || s.lines.every((l) => l[0] === l[2] && l[1] === l[3]))) out.dots.push([(x0 + x1) / 2, (y0 + y1) / 2]);
        else for (const l of s.lines) out.segs.push(l);
      }
    }
    path = [];
    sp = null;
  };

  // Tiling pattern: run one tile in pattern space and repeat it over the area.
  const fillPattern = async (name, box) => {
    const pobj = resolve(pdf, patterns[name.slice(1)]);
    const pd = dictOf(pobj);
    if (!pobj || !pobj.raw || pd.PatternType !== 1) return out.unknown++;
    const xs = Math.abs(Number(pd.XStep)), ys = Math.abs(Number(pd.YStep));
    if (!(xs > 0.01 && ys > 0.01)) return out.unknown++;
    let tile = pdf.tiles.get(pobj);
    if (!tile) {
      tile = new Collector();
      pdf.tiles.set(pobj, tile);
      await runContent(pdf, await streamText(pdf, pobj), pd.Resources || res, IDENT, tile, depth + 1);
    }
    const pm = mul(Array.isArray(pd.Matrix) ? pd.Matrix.map(Number) : IDENT, st.patBase || ctm);
    const inv = invert(pm);
    if (!inv) return;
    // area corners in pattern space → tile index range
    const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => apply(inv, x, y));
    const minX = Math.min(...corners.map((c) => c[0])), maxX = Math.max(...corners.map((c) => c[0]));
    const minY = Math.min(...corners.map((c) => c[1])), maxY = Math.max(...corners.map((c) => c[1]));
    const i0 = Math.floor(minX / xs) - 1, i1 = Math.ceil(maxX / xs) + 1;
    const j0 = Math.floor(minY / ys) - 1, j1 = Math.ceil(maxY / ys) + 1;
    const n = tile.segs.length + tile.dots.length;
    if (!n) return;
    if (!Number.isFinite(i0 + i1 + j0 + j1) || (i1 - i0 + 1) * (j1 - j0 + 1) * n > MAX_PRIMS) return out.unknown++;
    const inBox = (x, y) => x >= box[0] - 0.5 && x <= box[2] + 0.5 && y >= box[1] - 0.5 && y <= box[3] + 0.5;
    // Clip a straight line to the filled area; null if it lies outside.
    const clampSeg = (a, b) => {
      const cx = (v) => Math.min(box[2], Math.max(box[0], v));
      const cy = (v) => Math.min(box[3], Math.max(box[1], v));
      if (Math.abs(a[1] - b[1]) < 0.01) return inBox(box[0], a[1]) ? [cx(a[0]), a[1], cx(b[0]), b[1]] : null;
      if (Math.abs(a[0] - b[0]) < 0.01) return inBox(a[0], box[1]) ? [a[0], cy(a[1]), b[0], cy(b[1])] : null;
      return inBox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) ? [a[0], a[1], b[0], b[1]] : null;
    };
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        if (out.full) return;
        const ox = i * xs, oy = j * ys;
        for (const [x, y] of tile.dots) {
          const p = apply(pm, x + ox, y + oy);
          if (inBox(p[0], p[1])) out.dots.push(p);
        }
        for (const [ax, ay, bx, by] of tile.segs) {
          const a = apply(pm, ax + ox, ay + oy), b = apply(pm, bx + ox, by + oy);
          const sgm = clampSeg(a, b);
          if (sgm && (sgm[0] !== sgm[2] || sgm[1] !== sgm[3])) out.segs.push(sgm);
        }
      }
    }
  };

  for (const tk of contentTokens(s)) {
    if (out.full || ++pdf.budget.ops > MAX_OPS) return;
    if (!('op' in tk)) {
      ops.push(tk.v);
      continue;
    }
    const a = ops;
    ops = [];
    const nums = () => a.map(Number);
    switch (tk.op) {
      case 'q': stack.push(st); st = { ...st }; break;
      case 'Q': if (stack.length) st = stack.pop(); break;
      case 'cm': if (a.length >= 6) st.ctm = mul(nums().slice(-6), st.ctm); break;
      case 'm': { const [x, y] = nums().slice(-2); cur = T(x, y); newSub(cur); break; }
      case 'l': { const [x, y] = nums().slice(-2); lineTo(T(x, y)); break; }
      case 'c': { const v = nums().slice(-6); curveTo(T(v[0], v[1]), T(v[2], v[3]), T(v[4], v[5])); break; }
      case 'v': case 'y': { const v = nums().slice(-4); curveTo(T(v[0], v[1]), T(v[2], v[3])); break; }
      case 'h': close(); break;
      case 're': {
        const [x, y, w, h] = nums().slice(-4);
        cur = T(x, y);
        newSub(cur);
        lineTo(T(x + w, y));
        lineTo(T(x + w, y + h));
        lineTo(T(x, y + h));
        close();
        break;
      }
      case 'S': await paint(false, true); break;
      case 's': close(); await paint(false, true); break;
      case 'f': case 'F': case 'f*': await paint(true, false); break;
      case 'B': case 'B*': await paint(true, true); break;
      case 'b': case 'b*': close(); await paint(true, true); break;
      case 'n': path = []; sp = null; break;
      case 'cs': st.fillPatSpace = a[a.length - 1] === '/Pattern'; if (!st.fillPatSpace) st.fillPat = null; break;
      case 'scn': {
        const last = a[a.length - 1];
        st.fillPat = typeof last === 'string' && last.startsWith('/') ? last : null;
        break;
      }
      case 'sc': case 'rg': case 'g': case 'k': st.fillPat = null; break;
      case 'sh': out.unknown++; break;
      case 'Do': {
        const name = a[a.length - 1];
        if (typeof name !== 'string') break;
        const xo = resolve(pdf, xobjects[name.slice(1)]);
        const xd = dictOf(xo);
        if (!xd) break;
        if (xd.Subtype === '/Image') out.images++;
        else if (xd.Subtype === '/Form' && xo.raw) {
          if (++pdf.budget.forms > MAX_FORMS) { out.unknown++; break; }
          const m = Array.isArray(xd.Matrix) ? xd.Matrix.map(Number) : IDENT;
          const fm = mul(m, st.ctm);
          await runContent(pdf, await streamText(pdf, xo), xd.Resources || res, fm, out, depth + 1);
        }
        break;
      }
      default:
        break;
    }
  }
}

// ------------------------------------------------------------------ classification
function cluster(items, key, tol) {
  const sorted = [...items].sort((a, b) => key(a) - key(b));
  const groups = [];
  for (const it of sorted) {
    const g = groups[groups.length - 1];
    if (g && key(it) - g.last <= tol) {
      g.items.push(it);
      g.last = key(it);
    } else groups.push({ items: [it], last: key(it) });
  }
  return groups.map((g) => ({ items: g.items, at: g.items.reduce((a, it) => a + key(it), 0) / g.items.length }));
}

function median(v) {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Typical distance between neighbouring positions (ignores tiny gaps). */
function stepOf(pos) {
  const d = [];
  for (let i = 1; i < pos.length; i++) if (pos[i] - pos[i - 1] > 0.8) d.push(pos[i] - pos[i - 1]);
  return median(d);
}

/** Longest run of positions that follow the step (± tol) → [first, last, count]. */
function regularRun(pos, step) {
  let best = [pos[0], pos[0], 1], start = 0;
  for (let i = 1; i <= pos.length; i++) {
    const ok = i < pos.length && Math.abs(pos[i] - pos[i - 1] - step) <= step * 0.12;
    if (!ok) {
      const n = i - start;
      if (n > best[2]) best = [pos[start], pos[i - 1], n];
      start = i;
    }
  }
  return best;
}

const r2 = (v) => Math.round(v * 100) / 100;

/** Primitives (mm, top-left) → paper geometry or null. */
export function classifyPaper(prims, page) {
  const { segs, dots, fills, images, unknown } = prims;
  const W = page.w, H = page.h;
  const hs = [], vs = [];
  for (const [x1, y1, x2, y2] of segs) {
    if (Math.abs(y1 - y2) < 0.25 && Math.abs(x2 - x1) > 0.3) hs.push({ y: (y1 + y2) / 2, len: Math.abs(x2 - x1), x0: Math.min(x1, x2), x1: Math.max(x1, x2) });
    else if (Math.abs(x1 - x2) < 0.25 && Math.abs(y2 - y1) > 0.3) vs.push({ x: (x1 + x2) / 2, len: Math.abs(y2 - y1) });
  }
  const rows = cluster(hs, (s) => s.y, 0.3)
    .filter((g) => g.items.reduce((a, s) => a + s.len, 0) >= 0.4 * W)
    .map((g) => ({ y: g.at, x0: Math.min(...g.items.map((s) => s.x0)), x1: Math.max(...g.items.map((s) => s.x1)) }));
  const cols = cluster(vs, (s) => s.x, 0.3)
    .filter((g) => g.items.reduce((a, s) => a + s.len, 0) >= 0.4 * H)
    .map((g) => g.at);
  const dotRows = cluster(dots, (d) => d[1], 0.3).filter((g) => g.items.length >= 5).map((g) => g.at);
  const dotCols = cluster(dots, (d) => d[0], 0.3).filter((g) => g.items.length >= 5).map((g) => g.at);

  if (dots.length >= 40 && dotRows.length >= 5 && dotCols.length >= 5) {
    const step = stepOf(dotRows);
    if (step >= 2 && step <= 20) return { kind: 'dots', grid: r2(step), offX: r2(dotCols[0]), offY: r2(dotRows[0]), fixed: true };
  }
  const ys = rows.map((r) => r.y);
  if (rows.length >= 5 && cols.length >= 5) {
    const sy = stepOf(ys), sx = stepOf(cols);
    if (sy >= 2 && sy <= 20 && Math.abs(sx - sy) <= sy * 0.2) return { kind: 'grid', grid: r2(sy), offX: r2(cols[0]), offY: r2(ys[0]), fixed: true };
  }
  if (rows.length >= 3) {
    const step = stepOf(ys);
    const [first, last, n] = regularRun(ys, step);
    if (n >= 3 && step >= 3 && step <= 25) {
      const spacing = (last - first) / (n - 1);
      const margin = cols.find((x) => x > 3 && x < 0.5 * W);
      const geo = { kind: 'lines', spacing: r2(spacing), top: r2(first), bottom: r2(last), fixed: true };
      if (margin != null) {
        geo.marginLeft = r2(margin);
        if (margin >= 0.18 * W && margin <= 0.45 * W) geo.cornell = true;
      }
      return geo;
    }
  }
  if (!rows.length && !cols.length && dots.length < 5 && !images && !unknown && segs.length < 8) return { kind: 'blank', fixed: true };
  void fills;
  return null;
}

/**
 * @param bytes  Uint8Array PDF (the template's paper)
 * @param pageMm { w, h } size of the template page in mm (the PDF is scaled to it)
 * @returns geometry { kind:'lines'|'grid'|'dots'|'blank', … } in mm or null
 */
export async function detectPaperFromPdf(bytes, pageMm) {
  try {
    const pdf = openPdf(bytes);
    // first page object
    let page = null;
    for (const num of pdf.offsets.keys()) {
      const o = dictOf(getObj(pdf, num));
      if (o && o.Type === '/Page') { page = o; break; }
    }
    if (!page) return null;
    let mb = resolve(pdf, page.MediaBox);
    if (!Array.isArray(mb)) {
      // inherited from the page tree
      let parent = dictOf(resolve(pdf, page.Parent));
      for (let i = 0; parent && !Array.isArray(mb) && i < 8; i++) {
        mb = resolve(pdf, parent.MediaBox);
        parent = dictOf(resolve(pdf, parent.Parent));
      }
    }
    if (!Array.isArray(mb)) return null;
    const [bx0, by0, bx1, by1] = mb.map((v) => Number(resolve(pdf, v)));
    const bw = Math.abs(bx1 - bx0), bh = Math.abs(by1 - by0);
    if (!(bw > 10 && bh > 10)) return null;
    // /Rotate (may be inherited): the page is shown turned, so swap/flip the geometry
    let rot = resolve(pdf, page.Rotate);
    if (rot == null || !Number.isFinite(Number(rot))) {
      let parent = dictOf(resolve(pdf, page.Parent));
      for (let i = 0; parent && (rot == null || !Number.isFinite(Number(rot))) && i < 8; i++) {
        rot = resolve(pdf, parent.Rotate);
        parent = dictOf(resolve(pdf, parent.Parent));
      }
    }
    rot = Number.isFinite(Number(rot)) && rot !== null && rot !== undefined ? ((Math.round(Number(rot) / 90) * 90) % 360 + 360) % 360 : 0;
    const swap = rot === 90 || rot === 270;
    const dw = swap ? bh : bw, dh = swap ? bw : bh; // displayed size in pt
    let resources = page.Resources;
    if (!resources) {
      let parent = dictOf(resolve(pdf, page.Parent));
      for (let i = 0; parent && !resources && i < 8; i++) {
        resources = parent.Resources;
        parent = dictOf(resolve(pdf, parent.Parent));
      }
    }
    const contents = resolve(pdf, page.Contents);
    const list = Array.isArray(contents) ? contents.map((c) => resolve(pdf, c)) : [contents];
    const parts = [];
    for (const c of list) {
      const b = await streamBytes(pdf, c);
      if (b) parts.push(latin.decode(b));
    }
    const out = new Collector();
    // a content array is one stream split into pieces: run them joined
    await runContent(pdf, parts.join('\n'), resources, IDENT, out, 0);
    const sx = (pageMm ? pageMm.w : dw / PT) / (dw / PT), sy = (pageMm ? pageMm.h : dh / PT) / (dh / PT);
    const left = Math.min(bx0, bx1), bottom = Math.min(by0, by1);
    const toMm = (x, y) => {
      const u = x - left, v = y - bottom;
      const [X, Y] = rot === 90 ? [v, u] : rot === 180 ? [bw - u, v] : rot === 270 ? [bh - v, bw - u] : [u, bh - v];
      return [(X / PT) * sx, (Y / PT) * sy];
    };
    const prims = {
      segs: out.segs.map(([x1, y1, x2, y2]) => [...toMm(x1, y1), ...toMm(x2, y2)]),
      dots: out.dots.map(([x, y]) => toMm(x, y)),
      fills: out.fills,
      images: out.images,
      unknown: out.unknown,
    };
    return classifyPaper(prims, pageMm || { w: dw / PT, h: dh / PT });
  } catch (err) {
    console.warn('Papier der Vorlage nicht erkannt', err);
    return null;
  }
}

/** Short German description, e.g. "Linien 8,5 mm". */
export function describeGeo(geo) {
  if (!geo) return '';
  const mm = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')} mm`;
  if (geo.kind === 'lines') return `${geo.cornell ? 'Cornell, ' : ''}Linien ${mm(geo.spacing)}`;
  if (geo.kind === 'grid') return `Kästchen ${mm(geo.grid)}`;
  if (geo.kind === 'dots') return `Punkte ${mm(geo.grid)}`;
  return 'leer';
}
