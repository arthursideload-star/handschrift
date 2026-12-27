// Arbeitsblatt: Zuordnung über den Inhalt – unabhängig von Aufgabennummern.
//  1. Lücken: der gedruckte Text mit Lücken wird Wort für Wort mit der Antwort verglichen (wie ein Textvergleich);
//     was in der Antwort an der Stelle der Lücke steht, gehört hinein.
//  2. Tabellen: Zeilen- und Spaltenbeschriftung auf dem Blatt ↔ Beschriftung in der Antworttabelle.
import { normalizeText } from './charset.js';

const norm = (w) => w.toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
const lev1 = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
};

/** Antworttext → Wörter mit Position, Fettschrift und Satzende: [{ w, n, a, b, line, bold, brk }] */
export function answerTokens(raw) {
  const out = [];
  const lines = String(raw).replace(/\r/g, '').split('\n');
  let bold = false;
  lines.forEach((ln, li) => {
    bold = false;
    // Tabellenzeilen haben eigene Regeln; nur Zellen mit ganzen Sätzen zählen hier
    if (/^\s*\|/.test(ln) && !ln.split('|').some((c) => c.trim().split(/\s+/).length >= 5)) return;
    let body = ln.replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|>\s*)*/, (m) => ' '.repeat(m.length));
    // Nummer am Zeilenanfang gehört nicht zum Satz („3. However, …“)
    body = body.replace(/^(\s*(?:\*\*)?)(\(?(?:\d{1,2}|[a-z])[.):]\)?(?:\*\*)?)(?=\s)/i, (m, p, q) => p + ' '.repeat(q.length));
    body = body.replace(/^(\s*(?:\*\*)?)((?:Aufgabe|Aufg\.?|Übung|Frage|Task|Exercise|Teil|Text)\s*\d{1,2}\s*[a-z]?\)?\s*[:.)–-]*)(?=\s|\*|$)/i, (m, p, q) => p + ' '.repeat(q.length));
    let from = out.length;
    for (const m of body.matchAll(/\*\*|__|[^\s*_|]+|\|/g)) {
      if (m[0] === '**' || m[0] === '__') { bold = !bold; continue; }
      if (m[0] === '|') { if (out.length > from) (out[out.length - 1].brk = 2), (out[out.length - 1].eol = true); continue; }
      const n = norm(m[0]);
      if (!n) {
        if (out.length > from) { const p = out[out.length - 1]; p.tail += (body[m.index - 1] === ' ' ? ' ' : '') + m[0]; if (/[.!?;:–—→=≈/-]/.test(m[0])) p.brk = 2; }
        continue;
      }
      const tail = m[0].match(/[^\p{L}\p{N}]*$/u)[0];
      out.push({ w: m[0], n, line: li, bold, tail: '', brk: /[.!?;:]/.test(tail) ? 2 : /,/.test(tail) ? 1 : 0, paren: /^\(/.test(m[0]) });
    }
    if (out.length > from) out[out.length - 1].brk = 2, (out[out.length - 1].eol = true);
  });
  return out;
}

/** Gedruckter Text einer Seite in Lesereihenfolge, mit Lücken: [{ n } | { gap, pre, post }] */
export function sheetTokens(page, gaps, charsOf) {
  const items = [];
  for (const l of page.lines) {
    // weit auseinander liegende Stücke einer Zeile (Spalten) einzeln
    let cur = null;
    for (const c of charsOf(l)) {
      if (cur && !/\s/.test(c.ch) && c.x - cur.x1 > 1.5 * l.h) cur = null;
      if (!cur) { if (/\s/.test(c.ch)) continue; items.push((cur = { ch: [], y: l.y1 - 0.22 * l.h, x: c.x, x1: c.x, h: l.h })); }
      cur.ch.push(c);
      if (!/\s/.test(c.ch)) cur.x1 = c.x;
    }
  }
  for (const g of gaps) items.push({ gap: g, y: g.y, x: g.x0, x1: g.x1, h: 11 });
  const toRows = (its) => {
    const rows = [];
    for (const it of its.filter((q) => !q.gap).sort((p, q) => p.y - q.y)) {
      const r = rows.find((q) => Math.abs(q.y - it.y) < 0.45 * Math.min(q.h, it.h) + 1);
      if (r) r.its.push(it);
      else rows.push({ y: it.y, h: it.h, its: [it], gaps: [] });
    }
    for (const { gap: g } of its.filter((q) => q.gap)) {
      let r = null, bd = 1e9;
      for (const q of rows) { const d = Math.abs(q.y - g.y); if (d < bd && d < 0.75 * q.h + 3) (bd = d), (r = q); }
      if (!r) rows.push((r = { y: g.y, h: 11, its: [], gaps: [] }));
      r.gaps.push(g);
    }
    return rows.sort((p, q) => p.y - q.y);
  };
  // Zwei Textspalten nebeneinander: erst die linke, dann die rechte lesen
  const split = (its, depth) => {
    const rows = toRows(its);
    if (depth > 2) return rows;
    const starts = [];
    for (const r of rows) {
      const q = r.its.sort((p, o) => p.x - o.x);
      for (let i = 1; i < q.length; i++) {
        if (q[i].x - q[i - 1].x1 < 0.9 * r.h) continue;
        const c = starts.find((o) => Math.abs(o.x - q[i].x) < 5);
        if (c) c.rows.push(r); else starts.push({ x: q[i].x, rows: [r] });
      }
    }
    for (const c of starts.filter((o) => o.rows.length >= 4).sort((p, o) => o.rows.length - p.rows.length)) {
      const y0 = c.rows[0].y - 2, y1 = c.rows[c.rows.length - 1].y + 2, X = c.x - 4;
      const zone = its.filter((q) => q.y > y0 && q.y < y1 + 60);
      if (zone.some((q) => q.y < y1 && q.x < X - 3 && q.x1 > X + 6)) continue; // etwas läuft über beide Spalten
      const L = zone.filter((q) => q.x < X && q.y < y1 && !q.gap), Rr = zone.filter((q) => q.x >= X && q.y < y1 && !q.gap);
      const lx = Math.min(...L.map((q) => q.x)), wide = L.filter((q) => q.x1 - lx > 0.6 * (X - lx)).length;
      const words = (q) => q.ch.filter((o) => o.ch === ' ').length + 1;
      // Fließtext, keine Tabelle: links volle Zeilen, rechts mehrere Wörter
      if (X - lx < 120 || wide < L.length * 0.55 || Rr.filter((q) => words(q) >= 3).length < Rr.length * 0.5) continue;
      const inR = (q) => q.x >= X && q.y > y0 - 30 && q.y < y1 + 200 && !its.some((o) => !o.gap && o.x < X - 3 && o.x1 > X + 6 && Math.min(o.y, q.y) > y0 - 30 && Math.abs(o.y - q.y) < 4);
      const inside = its.filter((q) => q.y > y0 - 30 && q.y < y1 + 200);
      const cross = inside.filter((o) => o.x < X - 3 && o.x1 > X + 6);
      const top = Math.max(-1e9, ...cross.filter((o) => o.y < y0).map((o) => o.y + 3)), bot = Math.min(1e9, ...cross.filter((o) => o.y > y1).map((o) => o.y - 3));
      const mid = its.filter((q) => q.y > top && q.y < bot);
      return [...split(its.filter((q) => q.y <= top), depth + 1), ...split(mid.filter((q) => !inR(q)), depth + 1), ...split(mid.filter(inR), depth + 1), ...split(its.filter((q) => q.y >= bot), depth + 1)];
    }
    return rows;
  };
  const rows = split(items, 0);
  const out = [];
  rows.forEach((r, ri) => {
    r.gaps.sort((a, b) => a.x0 - b.x0);
    const ch = r.its.sort((a, b) => a.x - b.x).flatMap((it) => [...it.ch, { ch: ' ', x: it.x1 }]).filter((c) => !/[_…]/.test(c.ch));
    const eq = ch.some((c) => /[=≈]/.test(c.ch));
    let gi = 0, cur = null, paren = false;
    const from = out.length;
    const flush = () => { if (cur) { cur.n = norm(cur.w); if (cur.n) { if (/[.!?;:]\W*$/.test(cur.w)) cur.brk = 2; if (/:\W*$/.test(cur.w)) cur.colon = true; out.push(cur); } else if (out.length > from && /[.!?;:]/.test(cur.w)) { out[out.length - 1].brk = 2; if (/:/.test(cur.w)) out[out.length - 1].colon = true; } } cur = null; };
    const gap = () => { const g = r.gaps[gi++]; const glue = cur && g.x0 - cur.x1 < 0.8 * r.h && /[\p{L}]$/u.test(cur.w) ? cur : null; flush(); out.push({ gap: g, pre: glue ? out[out.length - 1] : null, row: ri, y: r.y, eq }); };
    for (const c of ch) {
      while (gi < r.gaps.length && c.x > (r.gaps[gi].x0 + r.gaps[gi].x1) / 2) gap();
      if (/\s/.test(c.ch)) { flush(); continue; }
      if (/[(\[]/.test(c.ch)) { flush(); paren = true; }
      if (!cur) cur = { w: '', row: ri, y: r.y, x0: c.x, paren };
      cur.w += c.ch;
      cur.x1 = c.x;
      if (/[)\]]/.test(c.ch)) { flush(); paren = false; }
    }
    flush();
    while (gi < r.gaps.length) gap();
  });
  // Lücke mitten im Wort („Wei___en“): Wortanfang und -ende zur Lücke nehmen
  out.forEach((t, i) => {
    if (!t.gap) return;
    for (let k = i + 1; out[k] && out[k].paren && out[k].row <= t.row + 1; k++) out[k].hint = true; // „____ (go)“: der Hinweis steht nicht in der Antwort
    const nx = out[i + 1];
    if (nx && !nx.gap && nx.row === t.row && nx.x0 - t.gap.x1 < 0.8 * (nx.h || 11) && /^-?\p{Ll}|^\//u.test(nx.w)) t.post = nx;
  });
  return out;
}

/** Zeile der Antwort ohne Nummer, Fettschrift und Satzzeichen (zum Wiederfinden) */
export const lineKey = (l) => norm(String(l || '').replace(/^\s*(?:[-*•#>]\s*)*(?:\*\*)?\(?(?:\d{1,2}|[a-z])[.):]\s*/i, ''));
const MAXFILL = 9;
const part = (w, pre, post) => w.length > pre.length + post.length && pre.length + post.length >= 1 && w.startsWith(pre) && w.endsWith(post);
/** Lokaler Abgleich S (Blatt) ↔ A (Antwort): bester zusammenhängender Pfad. */
function align(S, A, blocked) {
  const n = S.length, m = A.length;
  const W = m + 1;
  const D = new Float32Array((n + 1) * W);
  const T = new Int16Array((n + 1) * W); // 1 = Paar, 2 = Blattwort auslassen, 3 = Antwortwort auslassen, 10+k = Lücke nimmt k Wörter
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) {
    const s = S[i - 1];
    for (let j = 0; j <= m; j++) {
      const at = i * W + j;
      let v = 0, t = 0;
      if (s.gap) {
        const skip = D[at - W] - 1.2;
        if (skip > v) (v = skip), (t = 10);
        let cost = -0.6;
        for (let k = 1; k <= Math.min(MAXFILL, j); k++) {
          const a = A[j - k];
          if (blocked[j - k]) break;
          if (k > 1) cost += a.brk === 2 ? (a.eol ? 6 : 3) : a.brk ? 0.7 : 0.35;
          const q = D[at - W - k] - cost;
          if (q > v) (v = q), (t = 10 + k);
        }
        // Wortanfang gedruckt, Rest in der Lücke
        if (s.pre && !s.post && i > 1 && j > 0 && !blocked[j - 1] && part(A[j - 1].n, s.pre.n, '')) {
          const q = D[at - 2 * W - 1] + 2.6;
          if (q > v) (v = q), (t = 4);
        }
      } else {
        const g = i > 1 ? S[i - 2] : null;
        if (g && g.gap && g.post === s && j > 0 && !blocked[j - 1]) {
          if (!g.pre && part(A[j - 1].n, '', s.n)) { const q = D[at - 2 * W - 1] + 2.6; if (q > v) (v = q), (t = 5); }
          if (g.pre && i > 2 && part(A[j - 1].n, g.pre.n, s.n)) { const q = D[at - 3 * W - 1] + 4; if (q > v) (v = q), (t = 6); }
        }
        const skip = D[at - W] - (s.paren ? 0.2 : 1.3);
        if (skip > v) (v = skip), (t = 2);
        if (j > 0 && !blocked[j - 1] && !s.hint) {
          const a = A[j - 1];
          const eq = s.n === a.n ? (s.n.length >= 4 ? 3 : s.n.length >= 2 ? 2 : 1) : s.n.length >= 5 && lev1(s.n, a.n) ? 2 : -2;
          const q = D[at - W - 1] + eq;
          if (q > v) (v = q), (t = 1);
        }
      }
      if (j > 0) {
        const a = A[j - 1];
        const q = D[at - 1] - (blocked[j - 1] ? 50 : a.paren ? 0.4 : 1.3);
        if (q > v) (v = q), (t = 3);
      }
      D[at] = v;
      T[at] = t;
      if (v > best) (best = v), (bi = i), (bj = j);
    }
  }
  const pairs = [], fills = [];
  let i = bi, j = bj;
  while (i > 0 && D[i * W + j] > 0) {
    const t = T[i * W + j];
    if (t === 1) { if (S[i - 1].n === A[j - 1].n || lev1(S[i - 1].n, A[j - 1].n)) pairs.push([i - 1, j - 1]); i--; j--; }
    else if (t === 2) i--;
    else if (t === 3) j--;
    else if (t >= 4 && t <= 6) {
      const g = S[t === 4 ? i - 1 : i - 2];
      fills.push({ i: t === 4 ? i - 1 : i - 2, a: j - 1, b: j, cut: [t === 5 ? 0 : g.pre.n.length, t === 4 ? 0 : g.post.n.length] });
      i -= t === 6 ? 3 : 2; j--;
    } else if (t >= 10) { fills.push({ i: i - 1, a: j - (t - 10), b: j }); i--; j -= t - 10; }
    else break;
  }
  return { score: best, pairs, fills, i0: i, i1: bi, j0: j, j1: bj };
}

/** „Präteritum: ____“ auf dem Blatt ↔ Zeile „Präteritum: Er kam.“ in der Antwort (Beschriftung kommt auf beiden Seiten genau einmal vor) */
function labelled(sheet, gapsOf, raw, res, A, blocked, owner, charsOf, lineHit) {
  const key = (x) => norm(String(x || ''));
  const items = String(raw).replace(/\r/g, '').split('\n').map((ln, li) => {
    const m = ln.match(/^\s*(?:[-*•]\s+|\d{1,2}[.)]\s+)?(?:\*\*)?([^:|*]{2,40}?)(?:\*\*)?\s*:\s*(?:\*\*)?\s*(\S.{0,90}?)\s*$/);
    return m && { li, k: key(m[1]), v: m[2].replace(/\*\*/g, '') };
  }).filter((q) => q && q.k.length >= 2);
  if (items.length < 2) return;
  const spots = [];
  sheet.pages.forEach((page, pi) => {
    const toks = sheetTokens(page, gapsOf(page, pi), charsOf);
    toks.forEach((t, i) => {
      if (!t.gap || res.has(t.gap)) return;
      let L = '';
      const ks = [];
      for (let k = i - 1; k >= 0 && !toks[k].gap && toks[k].row === t.row && k > i - 7; k--) {
        if (k === i - 1 && !toks[k].colon) break;
        L = toks[k].n + L;
        ks.push(L);
      }
      const nx = toks[i + 1];
      if (ks.length && (!nx || nx.row !== t.row || nx.gap || nx.colon || (toks[i + 2] && toks[i + 2].colon))) spots.push({ g: t.gap, ks });
    });
  });
  const hits = [];
  for (const it of items) {
    if (items.filter((q) => q.k === it.k).length > 1) continue;
    const sp = spots.filter((q) => q.ks.includes(it.k));
    // („Futur“ steckt auch in „Futur II“ – die längere Beschriftung hat Vorrang)
    if (sp.length === 1) hits.push({ it, g: sp[0].g });
  }
  if (hits.length < 2) return;
  for (const { it, g } of hits) {
    if (res.has(g)) continue;
    res.set(g, { value: it.v.replace(/(?<=\p{L})\.$/u, (m) => (/\s/.test(it.v) ? m : '')), sure: true, label: true });
    A.forEach((t, j) => { if (t.line === it.li) (blocked[j] = 1), (owner[j] = 'gap'); });
    lineHit.add(it.li);
  }
}

/**
 * Füllt Lücken über den umgebenden Text. gaps: [{ page, x0, x1, y, … }] → Map<gap, { value, sure }>, dazu used = Antwortzeilen, die ganz im Lückentext aufgehen.
 */
export function matchGaps(sheet, gapsOf, raw, charsOf) {
  const A = answerTokens(raw);
  const res = new Map();
  const owner = new Array(A.length).fill(null); // Wort der Antwort → Lücke/Textstelle, zu der es gehört
  if (A.length < 3) return { fills: res, used: new Set(), lineShare: () => 0 };
  const blocked = new Uint8Array(A.length);
  const lineHit = new Set(), empty = new Set();
  labelled(sheet, gapsOf, raw, res, A, blocked, owner, charsOf, lineHit);
  sheet.pages.forEach((page, pi) => {
    const gaps = gapsOf(page, pi);
    if (!gaps.length) return;
    const all = sheetTokens(page, gaps, charsOf);
    // Abschnitte: Lücken, zwischen denen höchstens 45 Wörter ohne Lücke stehen
    const idx = all.map((t, i) => (t.gap ? i : -1)).filter((i) => i >= 0);
    const parts = [];
    for (const i of idx) {
      const p = parts[parts.length - 1];
      if (p && i - p[1] <= 45) p[1] = i;
      else parts.push([i, i]);
    }
    const work = parts.map(([a, b]) => [Math.max(0, a - 14), Math.min(all.length, b + 15)]);
    let guard = 0;
    while (work.length && guard++ < 60) {
      const [lo, hi] = work.shift();
      const S = all.slice(lo, hi);
      if (!S.some((t) => t.gap && !res.has(t.gap))) continue;
      const al = align(S, A, blocked);
      if (al.score < 4.2) continue;
      const thin = al.score < 7 && !al.pairs.some(([i]) => S[i].n.length >= 10); // zu wenig Übereinstimmung: nur Wortteile gelten
      const mS = new Map(al.pairs), mA = new Set(al.pairs.map((p) => p[1]));
      let ok = 0;
      // Lücke über den Zeilenumbruch („____-“ / „____ Zustand“): der Abgleich füllt die eine, die andere bleibt leer
      for (const f of al.fills) if (f.b <= f.a) for (const q of [S[f.i - 1], S[f.i + 1]]) if (q && q.gap && q.row !== S[f.i].row && al.fills.some((o) => S[o.i] === q && o.b > o.a)) empty.add(S[f.i].gap);
      const inFill = new Set(al.fills.flatMap((f) => A.map((_, j) => j).slice(f.a, f.b)));
      for (const f of al.fills) {
        const g = S[f.i];
        if (f.b <= f.a || res.has(g.gap)) continue;
        if (f.cut) {
          const w = A[f.a].w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          const v = w.slice(f.cut[0], w.length - f.cut[1]);
          if (!v || f.cut[0] + f.cut[1] < 2 && al.pairs.length < 2) continue;
          res.set(g.gap, { value: v, sure: true, partial: true });
          lineHit.add(A[f.a].line);
          ok++;
          continue;
        }
        // übrig gebliebene Wörter bis zum Satzende oder zum nächsten passenden Wort gehören mit in die Lücke
        while (f.b < A.length && f.b - f.a < 14 && !mA.has(f.b) && !inFill.has(f.b) && !blocked[f.b] && A[f.b - 1].brk !== 2) f.b++;
        while (f.a > 0 && f.b - f.a < 14 && !mA.has(f.a - 1) && !inFill.has(f.a - 1) && !blocked[f.a - 1] && A[f.a - 1].brk !== 2) f.a--;
        // Belege links und rechts: passende Wörter unter den nächsten drei gedruckten Wörtern (über Nachbarlücken hinweg)
        let letters = false;
        const side = (dir) => {
          let hit = 0, seen = 0, gapsSeen = 0, end = false;
          for (let k = f.i + dir; seen < 3; k += dir) {
            const t = S[k];
            if (!t) { end = true; break; }
            if (t.gap) { if (++gapsSeen > 2) break; continue; }
            if (t.paren) continue;
            // Satzgrenze: davor/dahinter steht ein anderer Satz
            if (dir < 0 && t.brk === 2 && !seen) { end = true; }
            seen++;
            const aj = mS.get(k);
            if (aj != null) { const d = dir < 0 ? f.a - 1 - aj : aj - f.b; if (/\p{L}{2}/u.test(t.n)) letters = true; if (seen === 1 && !gapsSeen ? d <= 1 : d <= 2 + seen + 4 * gapsSeen) hit += seen === 1 ? 2 : 1; }
            if (dir > 0 && t.brk === 2) { end = seen > 0; break; }
          }
          const nb = S[f.i + dir];
          if (dir > 0 && A[f.b - 1].brk === 2 && (!nb || nb.gap || nb.row !== g.row)) end = true;
          if (dir < 0 && (f.a === 0 || A[f.a - 1].brk === 2)) end = true;
          return { hit, end };
        };
        const L = side(-1), R = side(1);
        const sure = (L.hit >= 2 && R.hit >= 2) || (L.hit >= 3 && R.end) || (R.hit >= 3 && L.end) || (L.hit >= 2 && R.end && R.hit) || (R.hit >= 2 && L.end && (L.hit || (S[f.i + 1] && !S[f.i + 1].gap && S[f.i + 1].n.length >= 8)));
        if (!letters) continue; // nur Zahlen ringsum (Rechnungen): dafür gibt es eigene Regeln
        if (g.eq || thin) continue;
        const bf = S[f.i - 1], af = S[f.i + 1];
        // „Wir (verpassen) den Zug. ______“: hinter dem fertigen Satz steht der umgeformte ganze Satz, kein einzelnes Wort
        if (bf && !bf.gap && bf.row === g.row && (!af || af.row !== g.row) && (bf.paren || (bf.brk === 2 && !bf.colon && f.a > 0 && A[f.a - 1].brk !== 2))) continue;
        const weak = L.hit + R.hit >= 3 && f.b - f.a <= 2;
        if (!sure && !weak) continue;
        let ws = A.slice(f.a, f.b);
        if (ws.some((t) => t.bold) && ws.some((t) => !t.bold) && ws.length > 2) ws = ws.filter((t) => t.bold);
        if (ws.slice(0, -1).filter((t) => t.brk === 1).length >= 3) continue; // Aufzählung, keine Füllung
        let value = ws.map((t) => t.w + (t === ws[ws.length - 1] ? '' : t.tail)).join(' ');
        value = value.replace(/^["„“»«‚‘'(]+(?=[\p{L}\p{N}])/u, '').replace(/(?<=[\p{L}\p{N}%€°])[.,;:!?"“”»«')]+$/u, (m0) => (/^\.$/.test(m0) && /^\d+\.$/.test(ws[ws.length - 1].w) && !ws[ws.length - 1].eol ? m0 : ''));
        // der Rest des Worts ist gedruckt („____-temperatur“, „__/10“)
        const nx = S[f.i + 1];
        if (nx && !nx.gap && (nx.row === g.row ? nx.x0 - g.gap.x1 < 1.2 * 11 : nx.row === g.row + 1 && nx.n.length >= 6)) {
          const pr = nx.w.replace(/^-/, '').replace(/[^\p{L}\p{N}]+$/u, ''), low = value.toLowerCase();
          if (pr.length >= 2 && low.endsWith(pr.toLowerCase()) && low.length > pr.length && !/\s/.test(low[low.length - pr.length - 1])) value = value.slice(0, value.length - pr.length).replace(/[-/]$/, '');
        }
        if (!value) continue;
        res.set(g.gap, { value, sure });
        for (let j = f.a; j < f.b; j++) lineHit.add(A[j].line);
        ok++;
      }
      // „Hör mal zu __“: schmale Lücke am Satzende, in der Antwort steht dort nur das Satzzeichen
      S.forEach((g, i) => {
        if (!g.gap || res.has(g.gap) || !i || g.gap.x1 - g.gap.x0 > 45 || (S[i + 1] && S[i + 1].row === g.row) || S[i - 1].brk === 2) return;
        const j = mS.get(i - 1), m = j != null && A[j].w.match(/[.!?]+$/);
        if (m) res.set(g.gap, { value: m[0], sure: true, partial: true }), ok++;
      });
      if (!ok && al.pairs.length < 4) continue;
      for (let j = al.j0; j < al.j1; j++) if (mA.has(j) || al.fills.some((f) => j >= f.a && j < f.b)) { blocked[j] = 1; owner[j] = 'gap'; }
      if (al.i0 > 2) work.push([lo, lo + al.i0]);
      if (hi - (lo + al.i1) > 2) work.push([lo + al.i1, hi]);
    }
  });
  const per = new Map();
  A.forEach((t, j) => { const q = per.get(t.line) || [0, 0]; q[1]++; if (owner[j]) q[0]++; per.set(t.line, q); });
  const used = new Set(), done = String(raw).replace(/\r/g, '').split('\n');
  for (const [li, q] of per) if (q[0] / q[1] >= 0.7 && lineHit.has(li)) used.add(lineKey(done[li]));
  return { fills: res, empty, used, lineShare: (li) => { const q = per.get(li); return q ? q[0] / q[1] : 0; } };
}
