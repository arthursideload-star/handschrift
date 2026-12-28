// Arbeitsblatt: Zuordnung über den Inhalt – unabhängig von Aufgabennummern.
//  1. Lücken: der gedruckte Text mit Lücken wird Wort für Wort mit der Antwort verglichen (wie ein Textvergleich);
//     was in der Antwort an der Stelle der Lücke steht, gehört hinein.
//  2. Tabellen: Zeilen- und Spaltenbeschriftung auf dem Blatt ↔ Beschriftung in der Antworttabelle.
import { normalizeText } from './charset.js';
import { fern, insertOptions, matchParts, sameLine, shortLines, textParts } from './ws-wort.js';

const norm = (w) => w.toLowerCase().replace(/º/g, '°').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
const lev1 = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
};

// Fotos: Buchstaben, die die Texterkennung verwechselt, gleich behandeln
const canon = (w) => w.replace(/rn/g, 'm').replace(/[1lıj|]/g, 'i').replace(/0/g, 'o').replace(/5/g, 's').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u');
function lev(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = q;
  }
  return p[b.length];
}
/** Wort vom Foto (a) = Wort der Antwort (b) mit einzelnen falsch gelesenen Buchstaben? */
export function ocrSame(a, b) {
  const n = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 3 || (/^\d+$/.test(a) && /^\d+$/.test(b))) return false;
  if (a.length < 6 && b.length > a.length && b.startsWith(a)) return false; // „Fein__“ ist ein Wortanfang, kein Lesefehler
  const d = lev(canon(a), canon(b));
  return d <= (n <= 5 ? 1 : n <= 8 ? 2 : 3);
}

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
  // (Foto: Bildchen in der Zeile machen sie zu hoch)
  const hs = page.lines.map((l) => l.h).sort((a, b) => a - b), hm = page.ocr && hs.length ? 1.4 * hs[hs.length >> 1] : 1e9;
  rows.forEach((r, ri) => {
    r.gaps.sort((a, b) => a.x0 - b.x0);
    const ch = r.its.sort((a, b) => a.x - b.x).flatMap((it) => [...it.ch, { ch: ' ', x: it.x1 }]).filter((c) => !/[_…]/.test(c.ch));
    // („(+ tôt)“, „(= bien)“: Zeichen eines Hinweises in Klammern, keine Rechnung)
    const inHint = (i) => { let k = i + 1, l = 0; for (; k < ch.length && k < i + 25 && !/[()\d]/.test(ch[k].ch); k++) if (/\p{L}/u.test(ch[k].ch)) l++; return l >= 2 && ch[k]?.ch === ')'; };
    const eq = ch.some((c, i) => !inHint(i) && (/[=≈]/.test(c.ch) || (c.ch === '+' && /\s/.test((ch[i - 1] || { ch: ' ' }).ch) && /\s/.test((ch[i + 1] || { ch: ' ' }).ch))));
    let gi = 0, cur = null, paren = false;
    const from = out.length;
    const flush = () => { if (cur) { cur.n = norm(cur.w); if (cur.n) { if (/[.!?;:]\W*$/.test(cur.w)) cur.brk = 2; if (/:\W*$/.test(cur.w)) cur.colon = true; out.push(cur); } else if (out.length > from && /[.!?;:]/.test(cur.w)) { out[out.length - 1].brk = 2; if (/:/.test(cur.w)) out[out.length - 1].colon = true; } } cur = null; };
    const gap = () => { const g = r.gaps[gi++]; const glue = cur && g.x0 - cur.x1 < 0.8 * Math.min(hm, r.h) && /[\p{L}]$/u.test(cur.w) ? cur : null; flush(); const lt = out[out.length - 1]; const near = !glue && page.ocr && out.length > from && lt && !lt.gap && !lt.brk && g.x0 - lt.x1 < 0.45 * Math.min(hm, r.h) && /\p{L}$/u.test(lt.w) ? lt : null; out.push({ gap: g, pre: glue ? out[out.length - 1] : near, soft: !!near, row: ri, y: r.y, eq }); };
    for (const c of ch) {
      while (gi < r.gaps.length && c.x > (r.gaps[gi].x0 + r.gaps[gi].x1) / 2) gap();
      if (/\s/.test(c.ch)) { flush(); continue; }
      if (/[(\[]/.test(c.ch)) { flush(); paren = true; }
      if (!cur) cur = { w: '', row: ri, y: r.y, x0: c.x, paren };
      cur.w += c.ch;
      cur.x1 = c.x;
      if (/[)\]]/.test(c.ch)) { flush(); if (out.length) out[out.length - 1].close = !paren; paren = false; }
    }
    flush();
    while (gi < r.gaps.length) gap();
  });
  // Lücke mitten im Wort („Wei___en“): Wortanfang und -ende zur Lücke nehmen
  out.forEach((t, i) => {
    if (!t.gap) return;
    // Foto: Klammer auf nicht gelesen – „____ + tôt) qu’en France“
    if (page.ocr && out[i + 1] && !out[i + 1].paren) for (let k = i + 1; k <= i + 3 && out[k] && !out[k].gap && out[k].row === t.row && !out[k].paren; k++) if (out[k].close) { for (let q = i + 1; q <= k; q++) out[q].paren = true; break; }
    for (let k = i + 1; out[k] && out[k].paren && out[k].row <= t.row + 1; k++) out[k].hint = true; // „____ (go)“: der Hinweis steht nicht in der Antwort
    const nx = out[i + 1];
    if (nx && !nx.gap && nx.row === t.row && nx.x0 - t.gap.x1 < 0.8 * (nx.h || 11) && /^-?\p{Ll}|^\//u.test(nx.w)) t.post = nx;
  });
  return out;
}

/** Zeile der Antwort ohne Nummer, Fettschrift und Satzzeichen (zum Wiederfinden) */
export const lineKey = (l) => norm(String(l || '').replace(/^\s*(?:[-*•#>|]\s*)*(?:\*\*)?(?:(?:aufgabe|aufg\.|übung|nr\.)\s*\d{1,2}\s*[:.)]?\s*(?:\*\*)?\s*(?=\S))?(?:\(?(?:\d{1,2}|[a-z])[.):]\s*){0,2}/i, ''));
const MAXFILL = 9;
const part = (w, pre, post) => w.length > pre.length + post.length && pre.length + post.length >= 1 && w.startsWith(pre) && w.endsWith(post);
/** Lokaler Abgleich S (Blatt) ↔ A (Antwort): bester zusammenhängender Pfad. */
function align(S, A, blocked, ocr = false) {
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
          const eq = s.n === a.n ? (s.n.length >= 4 ? 3 : s.n.length >= 2 ? 2 : 1) : s.n.length >= 5 && lev1(s.n, a.n) ? 2 : ocr && ocrSame(s.n, a.n) ? 1.6 : -2;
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
    if (t === 1) { if (S[i - 1].n === A[j - 1].n || lev1(S[i - 1].n, A[j - 1].n) || (ocr && ocrSame(S[i - 1].n, A[j - 1].n))) pairs.push([i - 1, j - 1]); i--; j--; }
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
    const m = ln.match(/^\s*(?:[-*•]\s+|\d{1,2}[.)]\s+)?(?:\*\*)?([^\s:|*][^:|*]{1,39}?)(?:\*\*)?\s*:\s*(?:\*\*)?\s*(\S.{0,90}?)\s*$/);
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
 * „b) Cats hunt mice. What ____ cats ____?“ ↔ „b) What do cats hunt?“: gleiche Nummer → nur diese Zeile mit dieser Teilaufgabe vergleichen.
 * Gilt, wenn alle Lücken der Teilaufgabe gefüllt werden und die Nachbarwörter jeder Lücke genau passen.
 */
function byItem(sheet, gapsOf, raw, res, A, blocked, owner, charsOf, lineHit) {
  const LAB = /^\(?(\d{1,2}|[a-z])[.)]$/i;
  const lines = String(raw).replace(/\r/g, '').split('\n');
  const label = lines.map((l) => (l.replace(/\*\*/g, '').match(/^\s*(?:[-•]\s+)?\(?(\d{1,2}|[a-z])[.)]\s*\S/i) || [])[1]);
  const cand = [];
  sheet.pages.forEach((page, pi) => {
    const gaps = gapsOf(page, pi);
    if (!gaps.length) return;
    const all = sheetTokens(page, gaps, charsOf), starts = [];
    all.forEach((t, i) => { const m = !t.gap && t.w.match(LAB); if (m && (!i || all[i - 1].row !== t.row)) starts.push({ i, k: m[1].toLowerCase() }); });
    starts.forEach((s, si) => {
      const S = all.slice(s.i + 1, starts[si + 1] ? starts[si + 1].i : s.i + 45), end = S.findIndex((t) => t.row > all[s.i].row + 4);
      const T = end >= 0 ? S.slice(0, end) : S;
      const g = T.filter((t) => t.gap);
      if (!g.length || g.some((t) => res.has(t.gap) || t.eq)) return;
      const words = T.slice(0, T.length - [...T].reverse().findIndex((t) => t.gap) + 6);
      lines.forEach((_, li) => {
        if (!label[li] || label[li].toLowerCase() !== s.k) return;
        const j0 = A.findIndex((t) => t.line === li);
        if (j0 < 0) return;
        const B = A.filter((t) => t.line === li);
        if (B.length < 3) return;
        const al = align(words, B, new Uint8Array(B.length), !!page.ocr), mS = new Map(al.pairs);
        const f = g.map((t) => al.fills.find((q) => words[q.i] === t));
        if (f.some((q) => !q || q.b <= q.a || q.cut)) return;
        const near = f.every((q) => {
          let ok = 0;
          const bf = words[q.i - 1], af = words[q.i + 1];
          if (bf && !bf.gap) { if (mS.get(q.i - 1) !== q.a - 1) return false; ok++; } else if (!bf && q.a) return false;
          let k = q.i + 1;
          while (words[k] && words[k].hint) k++;
          const nx = words[k];
          if (nx && !nx.gap && mS.has(k)) { if (mS.get(k) !== q.b) return false; ok++; } else if (nx && !nx.gap && nx.row === words[q.i].row && q.b < B.length) return false; else if (q.b === B.length) ok++;
          return ok >= 1 && q.b - q.a <= 6;
        });
        if (!near || al.pairs.length < 2) return;
        cand.push({ g: g.map((t) => t.gap), f, B, j0, li, score: al.score + 0.5 * al.pairs.length, n: g.length });
      });
    });
  });
  if (cand.length < 2) return;
  const usedL = new Set();
  for (const c of cand.sort((a, b) => b.score - a.score)) {
    if (usedL.has(c.li) || c.g.some((g) => res.has(g))) continue;
    usedL.add(c.li);
    c.g.forEach((g, i) => {
      const ws = c.B.slice(c.f[i].a, c.f[i].b);
      const value = ws.map((t) => t.w + (t === ws[ws.length - 1] ? '' : t.tail)).join(' ').replace(/[.,;:!?"“”»«')]+$/u, '');
      res.set(g, { value, sure: true });
    });
    A.forEach((t, j) => { if (t.line === c.li) (blocked[j] = 1), (owner[j] = 'gap'); });
    lineHit.add(c.li);
  }
}

/** Wie viele Buchstaben direkt hinter der Lücke gedruckt sind (aus dem Bild, die Texterkennung übersieht einzelne „e“); null = unbekannt */
function lettersAfter(page, g) {
  const d = page.scan && page.scan.dark;
  if (!d || !d.data) return null;
  const ink = (x) => { for (let y = Math.max(0, Math.round(g.y - 9)); y < g.y - 2; y++) if (d.data[y * d.w + x]) return true; return false; };
  // (die Rundung eines „o“ oder „e“ hängt manchmal noch am Strich)
  let w = 0, blank = 0, x = Math.round(g.x1);
  while (ink(x) && x > g.x1 - 9) x--;
  for (x++; x < Math.min(d.w, g.x1 + 45); x++) {
    if (ink(x)) (w += 1 + blank), (blank = 0);
    else if (++blank > (w ? 2 : 3)) break;
  }
  return w < 3 ? 0 : Math.max(1, Math.round(w / 6));
}

/** Wörter der Lösung für Lücken im Wort: [{ w, seg: [vor, ein, nach] | null, js: Stellen in A }] */
function wordList(raw, A, blocked) {
  // Wörter mit hervorgehobenen Buchstaben („Wei**z**en“): die Lücke ist damit bekannt
  const bold = new Map();
  for (const m of String(raw).matchAll(/(\p{L}*)(\*\*|__)(\p{L}{1,4})\2(\p{L}*)/gu)) if (m[1] || m[4]) bold.set(m[1] + m[3] + m[4], [m[1], m[3], m[4]]);
  // („Wörter mit tz:“, „Hier sind die Wörter:“ sind keine Lösungswörter)
  const kopf = String(raw).replace(/\r/g, '').split('\n').map((l) => { const m = l.match(/^([^:]{2,60}):(?:\*\*)?(?=\s|$)/); return m ? (m[1].match(/\p{L}+/gu) || []).length : 0; }), nr = {};
  const pur = (o) => o.w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''), W = [];
  for (let j = 0; j < A.length; j++) {
    nr[A[j].line] = (nr[A[j].line] || 0) + 1;
    if ((blocked && blocked[j]) || nr[A[j].line] <= kopf[A[j].line]) continue;
    let w = pur(A[j]), js = [j];
    // („Wei**z**en“ steht in A als drei Stücke)
    for (let n = 3; n >= 2; n--) {
      const t = A.slice(j, j + n), q = t.map(pur).join('');
      if (t.length === n && t.every((o) => o.line === A[j].line) && t.some((o) => o.bold) && bold.has(q)) { w = q; js = t.map((_, k) => j + k); break; }
    }
    if (w.length >= 2 && /^\p{L}+$/u.test(w)) W.push({ w, seg: bold.get(w) || null, js });
    j += js.length - 1;
  }
  // Tabelle „| der Za__fen | p | der Zapfen |“: die Lücke steht dabei
  const tab = [];
  for (const l of String(raw).split('\n')) {
    if (!/^\s*\|/.test(l)) continue;
    const c = l.split('|').map((q) => q.replace(/\*\*/g, '').trim()).filter(Boolean), m = c.map((q) => q.match(/(\p{L}*)[_…]+(\p{L}*)/u)).find((q) => q && (q[1] || q[2]));
    const ein = m && c.find((q) => /^\p{L}{1,4}$/u.test(q) && c.some((o) => o !== q && o.toLowerCase().split(/[^\p{L}]+/u).includes((m[1] + q + m[2]).toLowerCase())));
    if (ein) tab.push({ w: m[1] + ein + m[2], seg: [m[1], ein, m[2]], js: [] });
  }
  if (tab.length >= 3) W.push(...tab);
  return W;
}

/** Lücken im Wort („Pä__chen“, „star__“) ↔ Wörter der Lösung (siehe ws-wort.js) → [{ part, value, js }], leer = das Blatt hat keine oder sie passen nicht */
function fitWords(page, parts, raw, A, blocked, teil) {
  if (parts.length < (page.ocr ? 4 : 3)) return [];
  parts = [...parts].sort((p, q) => (Math.abs(p.y - q.y) > 6 ? p.y - q.y : p.x0 - q.x0));
  const W = wordList(raw, A, blocked);
  const head = [...String(raw).matchAll(/^[^\p{L}]*(?:\p{L}+ )?mit [„"“]?(\p{L}{1,3})[“”"]?(?:\*\*)?\s*:/gimu)].map((m) => m[1].toLowerCase());
  const wahl = [...new Set([...insertOptions(page.lines.map((l) => l.text)), ...head])];
  const got = matchParts(parts, W, wahl).filter((q) => q.gain > 0.15);
  if (got.length < (page.ocr ? 4 : 3)) return [];
  if (got.length < 0.6 * parts.length) {
    // Die Lösung gehört nur zu einem Teil des Blatts (Aufgabe 1 von 3): der zusammenhängende Bereich, in dem fast jede Lücke ihr Wort findet
    if (teil) return [];
    const hit = new Set(got.filter((q) => q.gain > 0.8).map((q) => q.i));
    let sum = 0, from = 0, best = { v: 0 };
    parts.forEach((_, i) => { sum += hit.has(i) ? 1 : -1.5; if (sum <= 0) (sum = 0), (from = i + 1); else if (sum > best.v) best = { v: sum, a: from, b: i }; });
    if (best.v < 5) return [];
    // (vorn und hinten noch einzelne sichere Treffer dicht daneben: „1. das Lie__ → die Lieder“ mit gedrucktem Beispiel in der ersten Zeile)
    for (let i = best.a - 1; i >= Math.max(0, best.a - 3); i--) if (hit.has(i) && parts[best.a].y - parts[i].y < 45) best.a = i;
    for (let i = best.b + 1; i <= Math.min(parts.length - 1, best.b + 3); i++) if (hit.has(i) && parts[i].y - parts[best.b].y < 45) best.b = i;
    const r = fitWords(page, parts.slice(best.a, best.b + 1), raw, A, blocked, true);
    return r.length >= 6 ? Object.assign(r, { zone: parts.slice(best.a, best.b + 1) }) : [];
  }
  // Foto: Auch Tabellen und Schreiblinien haben kurze Striche mit Text daneben. Bei echten Lücken im Wort lassen sich die Wortteile lesen und
  // ergeben mit der Einsetzung das Lösungswort, sonst passt alles nur ungefähr. Steht „k oder ck“ auf dem Blatt, genügt eine schwächere Übereinstimmung.
  if (page.ocr) {
    const pur = (q) => ((q && q.t) || '').toLowerCase().replace(/[^\p{L}]/gu, '');
    const genau = got.filter((q) => { const t = parts[q.i], w = W[q.j].w.toLowerCase(), v = fern(t, 'pre') && w.startsWith(q.value.toLowerCase()) ? '' : pur(t.pre), n = fern(t, 'post') && w.endsWith(q.value.toLowerCase()) ? '' : pur(t.post); return (v + n).length >= 2 && v + q.value.toLowerCase() + n === w; }).length;
    const mittel = got.reduce((n, q) => n + q.gain, 0) / got.length, passt = wahl.length >= 2 && got.filter((q) => wahl.includes(q.value.toLowerCase())).length >= 0.9 * got.length;
    // (der Strich hängt am Wort; vor „____ hörst“ ist ein Leerzeichen)
    const dran = got.filter((q) => { const t = parts[q.i]; return (t.pre && t.x0 - t.pre.x1 < 0.2 * t.em) || (t.post && t.post.x0 - t.x1 < 0.2 * t.em); }).length;
    if (dran < 0.6 * got.length) return [];
    if (!(genau >= 0.25 * got.length && mittel >= 1.9) && !(passt && mittel >= 1)) return [];
  }
  return got.map((q) => ({ part: parts[q.i], value: q.value, js: W[q.j].js }));
}

/** Hat die Seite Lücken mitten im Wort, zu denen die Lösung passt? → alle Wortstücke in diesem Bereich, sonst [] */
export function wordPartsFor(page, raw, charsOf) {
  if (!page.scan) return [];
  const all = page.ocr ? page.scan.parts || [] : textParts(page.lines, shortLines(page.scan), charsOf, false);
  if (!all.length) return [];
  const A = answerTokens(raw), got = fitWords(page, all, raw, A);
  if (!got.length) return [];
  // (nur der Bereich, in dem Wörter der Lösung stehen: ein Strich in einer Zeichnung weiter oben ist keine Lücke)
  const ys = got.map((q) => q.part.y), y0 = Math.min(...ys) - 12, y1 = Math.max(...ys) + 12;
  return (got.zone || all).filter((p) => p.y >= y0 && p.y <= y1);
}

function wordParts(sheet, gapsOf, res, A, blocked, owner, charsOf, lineHit, raw) {
  sheet.pages.forEach((page, pi) => {
    const gaps = gapsOf(page, pi).filter((g) => !res.has(g));
    if (gaps.length < 3) return;
    let parts = textParts(page.lines, gaps, charsOf, page.ocr);
    if (page.wordParts) {
      const got = page.wordParts.map((p) => ({ ...p, g: gaps.find((g) => sameLine(g, p)) })).filter((p) => p.g);
      if (got.length >= 3) parts = got;
    }
    if (parts.length < 0.6 * gaps.length) return;
    for (const { part, value, js } of fitWords(page, parts, raw, A, blocked)) {
      res.set(part.g, { value, sure: true, partial: true });
      for (const j of js) (blocked[j] = 1), (owner[j] = 'gap'), lineHit.add(A[j].line);
    }
  });
}

/**
 * Füllt Lücken über den umgebenden Text. gaps: [{ page, x0, x1, y, … }] → Map<gap, { value, sure }>, dazu used = Antwortzeilen, die ganz im Lückentext aufgehen.
 */
export function matchGaps(sheet, gapsOf, raw, charsOf, fixed = []) {
  const A = answerTokens(raw);
  const res = new Map();
  const owner = new Array(A.length).fill(null); // Wort der Antwort → Lücke/Textstelle, zu der es gehört
  if (A.length < 3) return { fills: res, used: new Set(), lineShare: () => 0 };
  const blocked = new Uint8Array(A.length);
  const lineHit = new Set(), empty = new Set(), gefuellt = new Map();
  // schon über Wortbausteine gefunden („(er_te) ____“ → „erbte“)
  for (const q of fixed) res.set(q.seg, { value: q.value, sure: true });
  wordParts(sheet, gapsOf, res, A, blocked, owner, charsOf, lineHit, raw);
  labelled(sheet, gapsOf, raw, res, A, blocked, owner, charsOf, lineHit);
  byItem(sheet, gapsOf, raw, res, A, blocked, owner, charsOf, lineHit);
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
      const al = align(S, A, blocked, !!page.ocr);
      if (al.score < 4.2) continue;
      const thin = al.score < 7 && !al.pairs.some(([i]) => S[i].n.length >= 10); // zu wenig Übereinstimmung: nur Wortteile gelten
      const mS = new Map(al.pairs), mA = new Set(al.pairs.map((p) => p[1]));
      let ok = 0;
      // Lücke über den Zeilenumbruch („____-“ / „____ Zustand“): der Abgleich füllt die eine, die andere bleibt leer
      for (const f of al.fills) if (f.b <= f.a) for (const q of [S[f.i - 1], S[f.i + 1]]) if (q && q.gap && q.row !== S[f.i].row && al.fills.some((o) => S[o.i] === q && o.b > o.a)) empty.add(S[f.i].gap);
      // „il y ____ a ____ des cartes“ ↔ „il y a des cartes“: die Nachbarwörter folgen in der Antwort direkt aufeinander, die Lücke bleibt leer
      if (al.pairs.length >= 5) for (const f of al.fills) if (f.b <= f.a && mS.has(f.i - 1) && mS.has(f.i + 1) && mS.get(f.i + 1) === mS.get(f.i - 1) + 1) empty.add(S[f.i].gap);
      const inFill = new Set(al.fills.flatMap((f) => A.map((_, j) => j).slice(f.a, f.b)));
      for (const f of al.fills) {
        const g = S[f.i];
        if (f.b <= f.a || res.has(g.gap)) continue;
        // (lange Schreiblinie hinter dem Wort: „er kle_t → ________“ – dorthin gehört die ganze Antwort, nicht der fehlende Buchstabe)
        if (f.cut && page.ocr && g.gap.x1 - g.gap.x0 > 85) continue;
        if (f.cut) {
          const w = A[f.a].w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          let v = w.slice(f.cut[0], w.length - f.cut[1]).replace(/[-/]$/, '');
          // Foto: hinter der Lücke steht noch ein nicht gelesener Rest („Her__og“)
          const rest = page.ocr && f.cut[0] && !f.cut[1] ? lettersAfter(page, g.gap) : 0;
          if (rest && v.length > rest) v = v.slice(0, -rest);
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
        // „die Lieder ____ | 2. das Ba…“: links ist die Zeile der Antwort zu Ende, dahinter beginnt eine neue – hier bleibt nichts zu schreiben
        if (f.a > 0 && A[f.a - 1].eol && mA.has(f.a - 1) && A[f.a].line !== A[f.a - 1].line && bf && !bf.gap && bf.row === g.row && (!af || af.row !== g.row)) continue;
        // „der ____ / ____.“: die erste Lücke hat das letzte Wort der Antwortzeile, die zweite direkt dahinter bekommt nicht den Anfang der nächsten Antwort
        if (f.a > 0 && A[f.a - 1].eol && A[f.a].line !== A[f.a - 1].line && bf && bf.gap && al.fills.some((o) => S[o.i] === bf && o.b === f.a)) continue;
        const weak = L.hit + R.hit >= 3 && f.b - f.a <= 2;
        if (!sure && !weak) continue;
        let ws = A.slice(f.a, f.b);
        if (ws.some((t) => t.bold) && ws.some((t) => !t.bold) && ws.length > 2) ws = ws.filter((t) => t.bold);
        if (ws.slice(0, -1).filter((t) => t.brk === 1).length >= 3) continue; // Aufzählung, keine Füllung
        let value = ws.map((t) => t.w + (t === ws[ws.length - 1] ? '' : t.tail)).join(' ').replace(/^[.,;:]\s+/, '');
        value = value.replace(/^["„“»«‚‘'(]+(?=[\p{L}\p{N}])/u, '').replace(/(?<=[\p{L}\p{N}%€°])[.,;:!?"“”»«')]+$/u, (m0) => (/^\.$/.test(m0) && /^\d+\.$/.test(ws[ws.length - 1].w) && !ws[ws.length - 1].eol ? m0 : ''));
        // der Rest des Worts ist gedruckt („____-temperatur“, „__/10“)
        const nx = S[f.i + 1];
        if (nx && !nx.gap && (nx.row === g.row ? nx.x0 - g.gap.x1 < 1.2 * 11 : nx.row === g.row + 1 && nx.n.length >= 6)) {
          const pr = nx.w.replace(/^-/, '').replace(/[^\p{L}\p{N}]+$/u, ''), low = value.toLowerCase();
          if (pr.length >= 2 && low.endsWith(pr.toLowerCase()) && low.length > pr.length && !/\s/.test(low[low.length - pr.length - 1])) value = value.slice(0, value.length - pr.length).replace(/[-/]$/, '');
        }
        // („envoyer ____ àsa“: was gleich hinter der Lücke gedruckt steht, auf dem Foto zusammengeklebt gelesen)
        if (page.ocr && nx && !nx.gap && !nx.paren && !nx.hint && nx.row === g.row && nx.n.length >= 3 && norm(value.replace(/\s+/g, '')) === nx.n) { empty.add(g.gap); continue; }
        if (!value) continue;
        res.set(g.gap, { value, sure });
        for (let j = f.a; j < f.b; j++) lineHit.add(A[j].line), gefuellt.set(A[j].line, (gefuellt.get(A[j].line) || 0) + 1);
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
  // Foto: „got any“ – das gedruckte Nachbarwort wurde nicht gelesen. Wiederholen sich in den Lücken wenige Wörter (some/any), zählt nur das Wort
  if (sheet.pages.some((p) => p.ocr) && res.size >= 8) {
    const cnt = new Map();
    for (const q of res.values()) if (!/\s/.test(q.value)) cnt.set(norm(q.value), (cnt.get(norm(q.value)) || 0) + 1);
    const voc = [...cnt].filter(([, n]) => n >= 3).map(([w]) => w);
    if (voc.length && voc.length <= 5 && [...res.values()].filter((q) => voc.includes(norm(q.value))).length >= 0.5 * res.size) for (const q of res.values()) {
      const ws = q.value.split(/\s+/), hit = ws.filter((w) => voc.includes(norm(w)));
      if (ws.length > 1 && ws.length <= 3 && hit.length === 1) q.value = hit[0].replace(/[.,;:!?]+$/, '');
    }
  }
  const per = new Map();
  A.forEach((t, j) => { const q = per.get(t.line) || [0, 0]; q[1]++; if (owner[j]) q[0]++; per.set(t.line, q); });
  const used = new Set(), done = String(raw).replace(/\r/g, '').split('\n');
  // (ein langer Text, der bis auf eine einzige „Lücke“ schon gedruckt dasteht, soll abgeschrieben werden: Foto, falscher Strich am Bildrand)
  const foto = sheet.pages.some((p) => p.ocr);
  for (const [li, q] of per) if (q[0] / q[1] >= 0.7 && lineHit.has(li) && !(foto && q[1] >= 25 && gefuellt.get(li) <= 2)) used.add(lineKey(done[li]));
  return { fills: res, empty, used, lineShare: (li) => { const q = per.get(li); return q ? q[0] / q[1] : 0; } };
}

// ------------------------------------------------------------------ Tabellen
const plain = (s) => normalizeText(String(s || ''), { stripMd: true }).trim();
const nt = (s) => norm(plain(s));
/** gleiche Beschriftung? 2 = gleich, 1 = eine steckt in der anderen / gleiche Hauptwörter */
let photo = false; // gerade eine Foto-Seite: Beschriftungen dürfen einzelne Lesefehler haben
export function sameLabel(a, b) {
  const x = nt(String(a || '').replace(/^\s*\(?(?:\d{1,2}|[a-z])[.)]\s+/i, '')), y = nt(String(b || '').replace(/^\s*\(?(?:\d{1,2}|[a-z])[.)]\s+/i, ''));
  if (!x || !y) return 0;
  if (x === y || (x.length >= 5 && lev1(x, y))) return 2;
  if (photo && Math.min(x.length, y.length) >= 4 && ocrSame(x, y)) return 1.5;
  if (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))) return 1;
  if (Math.min(x.length, y.length) >= 6 && (x.includes(y) || y.includes(x))) return 1;
  const w = (s) => plain(s).toLowerCase().split(/[^\p{L}]+/u).filter((q) => q.length >= 4);
  const wa = w(a), wb = w(b);
  if (!wa.length || !wb.length) return 0;
  const hit = wa.filter((q) => wb.some((o) => o === q || (Math.min(o.length, q.length) >= 5 && (o.startsWith(q) || q.startsWith(o))))).length;
  return hit >= Math.min(wa.length, wb.length) && hit >= 1 ? 1 : 0;
}

/** Zusammenhängende Tabellen einer Seite: [{ rows: [[cell]], cells }] */
function tablesOf(cells) {
  const cs = cells.filter((c) => c.table && !c.check && !c.glyph);
  const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 3;
  const X0 = (c) => c.ox0 ?? c.x0, X1 = (c) => c.ox1 ?? c.x1;
  const touch = (c, d) => ((Math.abs(d.y0 - c.y1) < 4 || Math.abs(d.y1 - c.y0) < 4) && ov(X0(c), X1(c), X0(d), X1(d))) || ((Math.abs(X0(d) - X1(c)) < 4 || Math.abs(X1(d) - X0(c)) < 4) && ov(c.y0, c.y1, d.y0, d.y1));
  const seen = new Set(), out = [];
  for (const c of cs) {
    if (seen.has(c)) continue;
    const comp = [c];
    seen.add(c);
    for (let i = 0; i < comp.length; i++) for (const d of cs) if (!seen.has(d) && touch(comp[i], d)) seen.add(d), comp.push(d);
    if (comp.length >= 3) out.push(comp);
  }
  return out;
}

/** Beschriftung steht nicht in einer Zelle, sondern direkt links neben den leeren Zellen („N | ____“ mit grauem Feld) */
function sideLabels(page, cells0, grau = true) {
  // Foto: kurze Beschriftung in einem grauen Feld ohne eigenen Rahmen, auch zwischen zwei Spalten („NO | ____“)
  const add = [];
  const rand = (s) => /^\s*[Il|]\s*$/.test(s); // (Feldrand als „I“ gelesen: „I N“)
  const ohneRand = (s) => s.trim().replace(/^[Il|]\s+(?=\S)/, '');
  if (page.ocr && grau) for (const c of cells0.filter((q) => q.empty)) {
    if (cells0.some((d) => d !== c && Math.min(d.y1, c.y1) - Math.max(d.y0, c.y0) > 0.6 * (c.y1 - c.y0) && d.x1 <= c.x0 + 3 && d.x1 > c.x0 - 45)) continue;
    const near = page.lines.flatMap((l) => (l.parts && l.parts.length ? l.parts.map((q) => ({ ...q, h: l.h })) : [{ x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1, str: l.text, h: l.h }]))
      .filter((q) => (q.y0 + q.y1) / 2 > c.y0 && (q.y0 + q.y1) / 2 < c.y1 && q.x1 <= c.x0 + 2 && q.x1 > c.x0 - 30 && /[\p{L}\p{N}]/u.test(q.str)).filter((q, _, all) => all.length < 2 || !rand(q.str));
    if (near.length === 1 && near[0].str.trim().length <= 12) add.push({ ...c, x0: near[0].x0 - 2, x1: c.x0, empty: false, text: ohneRand(near[0].str), ptext: ohneRand(near[0].str) });
  }
  const beside = (q) => cells0.filter((d) => !d.empty && Math.abs(d.x1 - q.x1) < 4 && (d.text || '').trim().length <= 12).length >= 2; // (in den anderen Zeilen ist sie schon eine Zelle)
  const more = (add.length >= 2 || (add.length === 1 && beside(add[0]))) && cells0.some((c) => !c.empty), cells = more ? [...cells0, ...add] : cells0;
  const x0 = Math.min(...cells.map((c) => c.x0)), extra = [];
  if (cells.some((c) => !c.empty)) {
    // Spalte mit den Beschriftungen nicht als Zellen erkannt (Fotos, doppelter Rahmen): in ganz leeren Zeilen steht der Text links daneben
    const free = cells.filter((c) => c.empty && c.x0 < x0 + 4 && !cells.some((d) => !d.empty && Math.abs(d.y0 - c.y0) < 4));
    if (!page.ocr || free.length < 2) return cells;
    for (const c of free) {
      const ws = page.lines.filter((q) => (q.y0 + q.y1) / 2 > c.y0 && (q.y0 + q.y1) / 2 < c.y1).flatMap((q) => (q.parts && q.parts.length ? q.parts : [{ x0: q.x0, x1: q.x1, str: q.text }]).map((o) => ({ x0: o.x0, x1: o.x1, t: o.str, h: q.h }))).filter((q) => q.x1 <= c.x0 + 2 && q.x1 > c.x0 - 110).sort((a, b) => b.x1 - a.x1).filter((q, _, all) => all.length < 2 || !rand(q.t));
      const run = [];
      for (const w of ws) { if (run.length && run[run.length - 1].x0 - w.x1 > 1.1 * w.h) break; run.push(w); }
      const text = ohneRand(run.reverse().map((w) => w.t).join(' '));
      if (text && text.length <= 30) extra.push({ ...c, x0: run[0].x0 - 2, x1: c.x0, empty: false, text, ptext: text });
    }
    return extra.length >= 2 && extra.length >= 0.6 * free.length ? [...cells, ...extra] : cells;
  }
  for (const c of cells.filter((q) => q.x0 < x0 + 4)) {
    const l = page.lines.find((q) => q.x1 <= c.x0 + 2 && q.x1 > c.x0 - 45 && q.text.length <= 30 && (q.y0 + q.y1) / 2 > c.y0 && (q.y0 + q.y1) / 2 < c.y1);
    if (l) extra.push({ ...c, x0: Math.min(l.x0 - 2, c.x0 - 10), x1: c.x0, empty: false, text: ohneRand(l.text), ptext: ohneRand(l.text) });
  }
  return extra.length >= 2 ? [...cells, ...extra] : cells;
}

/** Letzte Tabellenzeile mit doppeltem Rand wird nicht immer als Zellen erkannt: Beschriftung und Rahmenlinie sind da → Zellen ergänzen */
function lastRow(page, cells) {
  const y1 = Math.max(...cells.map((c) => c.y1));
  const last = cells.filter((c) => Math.abs(c.y1 - y1) < 3).sort((a, b) => a.x0 - b.x0);
  if (last.length < 3 || last[0].empty) return cells;
  const h = last[0].y1 - last[0].y0, x0 = last[0].x0, x1 = last[last.length - 1].x1;
  const lab = page.lines.find((l) => l.x0 > x0 && l.x1 < last[0].x1 + 3 && l.y0 > y1 - 2 && l.y1 < y1 + h + 3);
  // gleicher Zeilenabstand und gleicher linker Rand wie die Beschriftung darüber
  const prev = page.lines.find((l) => l.x0 > x0 && l.x1 < last[0].x1 + 3 && l.y0 > y1 - h - 2 && l.y1 < y1 + 3);
  if (!lab || !prev || Math.abs(lab.x0 - prev.x0) > 3 || Math.abs(lab.y0 - prev.y0 - h) > 4) return cells;
  const busy = page.lines.some((l) => l !== lab && l.y0 > y1 - 1 && l.y1 < y1 + h + 3 && l.x1 > last[1].x0 && l.x0 < x1);
  if (busy) return cells;
  return [...cells, ...last.map((c, i) => ({ ...c, y0: y1, y1: y1 + h, empty: i > 0, text: i ? '' : lab.text, ptext: i ? '' : lab.text }))];
}

/** Tabellen und „Beschriftung: a, b“-Blöcke der Antwort: [{ head: string[]|null, rows: string[][], lines: number[] }] */
function answerTables(raw) {
  const out = [];
  let cur = null;
  const lines = String(raw).replace(/\r/g, '').split('\n');
  const cut = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  lines.forEach((l, i) => {
    if (/^\s*\|/.test(l)) {
      if (!cur || cur.kind !== 'md') out.push((cur = { kind: 'md', head: null, rows: [], lines: [] }));
      cur.lines.push(i);
      if (/^[\s:|-]+$/.test(l) && /-{2,}/.test(l)) { if (cur.rows.length === 1) cur.head = cur.rows.pop().map(plain); return; }
      cur.rows.push(cut(l).map(plain));
      return;
    }
    const m = l.replace(/\*\*|__(?=\S)/g, '').match(/^\s*(?:[-*•]\s+|\(?(?:\d{1,2}|[a-z])[.)]\s+)?(.{1,48}?)\s*(?::|=|→|->|\s[–—-]\s)\s*(\S.*)$/);
    if (m && plain(m[1])) {
      if (!cur || cur.kind !== 'key') out.push((cur = { kind: 'key', head: null, rows: [], lines: [] }));
      cur.lines.push(i);
      cur.rows.push([plain(m[1]), plain(m[2])]);
    } else if (l.trim()) cur = null;
  });
  for (const t of out) {
    // Kopfzeile ohne Trennstrich: leere Ecke
    if (t.kind === 'md' && !t.head && t.rows.length >= 3 && !t.rows[0][0] && t.rows[0].slice(1).every(Boolean)) t.head = t.rows.shift();
  }
  // „Beschriftung: Wert“-Zeilen: auch jeder Absatz für sich (dazwischen stehen oft Zeilen anderer Aufgaben)
  for (const t of out.filter((q) => q.kind === 'key' && q.rows.length >= 4)) {
    const parts = [];
    t.lines.forEach((i, k) => { const p = parts[parts.length - 1]; if (p && i === p[p.length - 1].i + 1) p.push({ i, k }); else parts.push([{ i, k }]); });
    // („Gegeben / Gesucht / Rechnung / Antwort“ in jedem Absatz: das sind Aufgabenteile, keine Tabellen)
    const lab = t.rows.map((r) => norm(r[0]));
    if (parts.length > 1) for (const p of parts.filter((q) => q.every((o) => lab.indexOf(lab[o.k]) === lab.lastIndexOf(lab[o.k])))) if (p.length >= 2) out.push({ kind: 'key', head: null, rows: p.map((q) => t.rows[q.k]), lines: p.map((q) => q.i) });
  }
  return out.filter((t) => t.rows.length);
}

/**
 * Antworttabellen den gedruckten Tabellen zuordnen – über die Beschriftungen.
 * @returns [{ page, cells (alle Zellen der Tabelle), fills: [{ cell, value }], lines: number[] }]
 */
export function matchTables(sheet, cellsOf, raw, lineCells = () => []) {
  const M = answerTables(raw);
  if (!M.length) return [];
  const cand = [];
  sheet.pages.forEach((page, pi) => {
    photo = !!page.ocr;
    const pair = (cells) => {
      if (!cells.some((c) => c.empty) || !cells.some((c) => !c.empty)) return 0;
      const T = model(cells), n = cand.length;
      M.forEach((m, mi) => {
        const f = pairUp(T, m);
        if (f) cand.push({ page: pi, cells, T, mi, ...f });
      });
      return cand.length - n;
    };
    for (const c of tablesOf(cellsOf(page))) {
      const base = lastRow(page, c), side = sideLabels(page, base);
      // (Text neben der Tabelle war doch keine Beschriftung)
      if (!pair(side) && page.ocr && side !== base) pair(sideLabels(page, base, false));
    }
    lineCells(page).forEach(pair);
  });
  photo = false;
  cand.sort((a, b) => b.score - a.score);
  const usedM = new Set(), usedCell = new Set(), out = [];
  for (const c of cand) {
    const fills = c.fills.filter((f) => !usedCell.has(f.cell));
    const rows = c.rowsUsed.filter((r) => !usedM.has(M[c.mi].kind === 'md' ? `${c.mi}:${r}` : `L${M[c.mi].lines[r]}`));
    if (rows.length < c.rowsUsed.length * 0.6 || fills.length < c.fills.length * 0.6) continue;
    fills.forEach((f) => usedCell.add(f.cell));
    rows.forEach((r) => usedM.add(M[c.mi].kind === 'md' ? `${c.mi}:${r}` : `L${M[c.mi].lines[r]}`));
    const m = M[c.mi];
    out.push({ page: c.page, cells: c.cells, fills, lines: m.kind === 'md' ? m.lines : rows.map((r) => m.lines[r]), mi: c.mi, rows });
  }
  // Foto: „N, O, S, W“ in den grauen Zellen links nicht gelesen, die Tabelle daneben („NO, SO, …“) schon: die übrigen Zeilen der Liste kommen
  // der Reihe nach in die Spalte mit genau so vielen freien Zellen, vor denen kein Text zu lesen ist
  for (const o of out.filter((q) => sheet.pages[q.page].ocr && M[q.mi].kind === 'key' && q.rows.length >= 2)) {
    const m = M[o.mi], page = sheet.pages[o.page], a = Math.min(...o.rows), z = Math.max(...o.rows);
    const frei = m.rows.map((_, i) => i).filter((i) => !usedM.has(`L${m.lines[i]}`)), vor = frei.every((i) => i < a);
    if (frei.length < 2 || !(vor || frei.every((i) => i > z)) || z - a + 1 !== o.rows.length || frei[frei.length - 1] - frei[0] + 1 !== frei.length) continue;
    const box = o.fills.map((f) => f.cell), X = Math.min(...box.map((c) => c.x0)), Y0 = Math.min(...box.map((c) => c.y0)), Y1 = Math.max(...box.map((c) => c.y1));
    const cols = [];
    for (const c of cellsOf(page).filter((q) => q.empty && !usedCell.has(q) && q.y0 > Y0 - 4 && q.y1 < Y1 + 4 && (vor ? q.x1 <= X : q.x0 >= X))) {
      const k = cols.find((q) => Math.abs(q[0].x0 - c.x0) < 4 && Math.abs(q[0].x1 - c.x1) < 4);
      if (k) k.push(c); else cols.push([c]);
    }
    const col = cols.filter((k) => k.length === frei.length && !k.some((c) => page.lines.some((l) => l.parts.some((p) => p.x1 <= c.x0 + 2 && p.x1 > c.x0 - 60 && (l.y0 + l.y1) / 2 > c.y0 && (l.y0 + l.y1) / 2 < c.y1))));
    if (col.length !== 1) continue;
    col[0].sort((p, q) => p.y0 - q.y0).forEach((c, i) => { usedCell.add(c); usedM.add(`L${m.lines[frei[i]]}`); o.fills.push({ cell: c, value: String(m.rows[frei[i]][1]).trim() }); o.lines.push(m.lines[frei[i]]); });
    o.cells = [...o.cells, ...col[0]];
  }
  return out;
}

const txt = (c) => plain(c.ptext || c.text);
function model(cells) {
  const X0 = (c) => c.ox0 ?? c.x0, X1 = (c) => c.ox1 ?? c.x1;
  const rows = [];
  for (const c of [...cells].sort((a, b) => a.y0 - b.y0 || X0(a) - X0(b))) {
    const r = rows.find((q) => Math.abs(q.y0 - c.y0) < 4);
    if (r) r.cells.push(c);
    else rows.push({ y0: c.y0, cells: [c] });
  }
  rows.forEach((r) => r.cells.sort((a, b) => X0(a) - X0(b)));
  const info = new Map();
  for (const r of rows) for (const c of r.cells) {
    if (!c.empty) continue;
    // Zeilenbeschriftung: beschriftete Zellen links in der gleichen Höhe (auch über mehrere Zeilen verbundene)
    const left = cells.filter((d) => !d.empty && X1(d) <= X0(c) + 3 && Math.min(d.y1, c.y1) - Math.max(d.y0, c.y0) > 0.6 * (c.y1 - c.y0) && txt(d)).sort((a, b) => X0(b) - X0(a));
    const up = cells.filter((d) => !d.empty && d.y1 <= c.y0 + 3 && Math.min(X1(d), X1(c)) - Math.max(X0(d), X0(c)) > 0.6 * Math.min(X1(c) - X0(c), X1(d) - X0(d)) && txt(d)).sort((a, b) => b.y1 - a.y1);
    info.set(c, { left: left.map(txt), up: up.map(txt), row: r });
  }
  return { rows, info };
}

function pairUp(T, m) {
  const eRows = T.rows.filter((r) => r.cells.some((c) => c.empty));
  const tries = [];
  const val = (v) => String(v ?? '').trim();
  // A) Zeilenbeschriftung ↔ erste Spalte der Antwort
  {
    const fills = [], rowsUsed = [];
    let labelled = 0, sc = 0;
    const found = new Map(); // Tabellenzeile → { ri, best }
    for (const r of eRows) {
      const em = r.cells.filter((c) => c.empty);
      const labs = T.info.get(em[0]).left;
      // keine Beschriftung links, aber ein gedrucktes Beispiel in der Zeile („ | klüger | “): über diese Zelle suchen
      const inner = labs.length ? null : r.cells.filter((c) => !c.empty).map(txt).filter((q) => nt(q).length >= 3);
      if (!labs.length && !(inner.length && m.head)) continue;
      labelled++;
      let ri = -1, best = 0, li = 0;
      const taken = [...found.values()].map((q) => q.ri);
      m.rows.forEach((mr, i) => {
        if (taken.includes(i)) return;
        labs.forEach((lb, k) => { const s = sameLabel(lb, mr[0]) * (k === labs.length - 1 || k === 0 ? 1 : 0.8); if (s > best) (best = s), (ri = i), (li = k); });
        if (inner && inner.some((q) => mr.some((v) => nt(v) === nt(q))) && best < 2) (best = 2), (ri = i);
      });
      if (ri >= 0) found.set(r, { ri, best, inner });
    }
    // Foto: Beschriftung einzelner Zeilen nicht gelesen – zwischen zwei erkannten Zeilen gleich viele Zeilen wie in der Antwort: abzählen
    if (photo && found.size >= 3) {
      const at = eRows.map((r, i) => ({ i, ri: found.has(r) ? found.get(r).ri : -1 })).filter((q) => q.ri >= 0);
      const mono = at.filter((q, k) => (!k || q.ri > at[k - 1].ri) && (k === at.length - 1 || q.ri < at[k + 1].ri));
      if (mono.length >= 0.8 * at.length) for (let k = 1; k < mono.length; k++) if (mono[k].i - mono[k - 1].i === mono[k].ri - mono[k - 1].ri) for (let d = 1; d < mono[k].i - mono[k - 1].i; d++) found.set(eRows[mono[k - 1].i + d], { ri: mono[k - 1].ri + d, best: 1, inner: null });
      // oben und unten weiter, wenn die ganze Tabelle aufgeht
      const f = mono[0], z = mono[mono.length - 1];
      if (mono.length === at.length && m.kind === 'md' && f.i - f.ri === z.i - z.ri && m.rows.length === eRows.length && f.i === f.ri) eRows.forEach((r, i) => found.has(r) || found.set(r, { ri: i, best: 1, inner: null }));
    }
    for (const [r, { ri, best, inner }] of found) {
      const em = r.cells.filter((c) => c.empty), mr = m.rows[ri];
      let vals = mr.slice(1);
      if (m.kind === 'key' && em.length > 1) {
        // („Energiequelle: Pumpe / Batterie“ für zwei Spalten)
        const p = [/\s*[,;|]\s*/, /\s+[\/–—-]\s+/, /\s*\/\s*/].map((re) => vals[0].split(re).filter(Boolean)).find((q) => q.length === em.length);
        if (!p) continue;
        vals = p;
      }
      // Kreuz in einer von mehreren Spalten, auf dem Blatt gibt es nur ein Feld („löslich? schwer-? unlöslich?“): Spaltenname eintragen
      if (em.length === 1 && m.head && vals.length > 1) {
        const on = vals.map((v, k) => (/^(x|×|✓|✔|✗|ja)$/i.test(val(v)) ? k + 1 : 0)).filter(Boolean);
        if (on.length === 1 && vals.every((v) => val(v).length <= 4)) vals = [m.head[on[0]].replace(/[?-]+$/, '')];
      }
      // Spalten über die Kopfzeile
      let put = 0;
      const byHead = new Map();
      if (m.head && vals.length === mr.length - 1) em.forEach((c) => {
        const ups = T.info.get(c).up;
        let j = -1, bs = 0;
        m.head.forEach((h, k) => { if (k === 0 && !inner) return; for (const u of ups.slice(-2).concat(ups.slice(0, 1))) { const s = sameLabel(u, h); if (s > bs) (bs = s), (j = k); } });
        if (j >= 0) byHead.set(c, j);
      });
      // Foto: Kopfzeile nicht (ganz) gelesen, aber gleich viele Spalten wie in der Antwort
      if (photo && m.head && byHead.size < em.length && r.cells.length === mr.length) em.forEach((c) => byHead.set(c, r.cells.indexOf(c)));
      if (byHead.size === em.length && new Set(byHead.values()).size === em.length) em.forEach((c) => { const v = val(mr[byHead.get(c)]); if (v) fills.push({ cell: c, value: v }), put++; });
      else if (inner) continue;
      else {
        // gedruckte Zellen der Zeile, die in der Antwort wiederholt werden, weglassen
        const printed = r.cells.filter((c) => !c.empty).map(txt);
        let rest = vals;
        if (vals.length !== em.length) rest = vals.filter((v) => !printed.some((q) => nt(q) === nt(v)) || !nt(v));
        if (rest.length !== em.length) continue;
        em.forEach((c, k) => { if (val(rest[k])) fills.push({ cell: c, value: val(rest[k]) }), put++; });
      }
      rowsUsed.push(ri);
      sc += best;
    }
    const need = Math.max(2, 0.6 * Math.min(labelled, m.rows.length));
    if (rowsUsed.length >= need && rowsUsed.length >= 0.5 * m.rows.length && fills.length) tries.push({ fills, rowsUsed, score: sc + rowsUsed.length / Math.max(1, labelled) + (m.kind === 'md' ? 0.5 : 0) });
  }
  // A2) Zeilen der Reihe nach, schon ausgefüllte Zellen als Halt („ | netter | “, dann drei leere Zeilen, dann „kalt | | “):
  // die Zeilen dazwischen auffüllen, überzählige bleiben leer
  if (m.head && m.rows.length >= 3 && eRows.length >= m.rows.length && eRows.every((r) => r.cells.length === m.head.length) && m.rows.every((mr) => mr.length === m.head.length)) {
    const n = eRows.length, k = m.rows.length;
    const fit = eRows.map((r) => m.rows.map((mr) => {
      const pr = r.cells.map((c, j) => [c, mr[j]]).filter(([c]) => !c.empty && nt(txt(c)));
      return !pr.length ? 0 : pr.every(([c, v]) => nt(txt(c)) === nt(v) || (nt(v).length >= 4 && sameLabel(txt(c), v) >= 1.5)) ? 3 : -9;
    }));
    // D[i][j] = bester Wert für die ersten i Zeilen des Blatts und j der Antwort; freie Zeilen lieber weiter unten lassen
    const D = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(-1e9)), B = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(0));
    for (let i = 0; i <= n; i++) D[i][0] = 0;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= k; j++) {
      const a = D[i - 1][j - 1] + fit[i - 1][j - 1], b = D[i - 1][j];
      if (fit[i - 1][j - 1] >= 0 && a > b) (D[i][j] = a), (B[i][j] = 1);
      else D[i][j] = b;
    }
    const pair = [];
    for (let i = n, j = k; i > 0 && j > 0; i--) if (B[i][j]) pair.unshift([i - 1, --j]);
    const anchors = pair.filter(([i, j]) => fit[i][j] === 3).length, printed = eRows.filter((r) => r.cells.some((c) => !c.empty && nt(txt(c)))).length;
    if (pair.length === k && anchors >= 3 && anchors === printed && anchors < k) {
      const fills = pair.flatMap(([i, j]) => eRows[i].cells.map((c, x) => ({ cell: c, value: val(m.rows[j][x]) })).filter((f) => f.cell.empty && f.value));
      tries.push({ fills, rowsUsed: m.rows.map((_, i) => i), score: 2 * anchors + (k - anchors) + 1.5 });
    }
  }
  // B) gekippt: Spaltenköpfe des Blatts ↔ erste Spalte der Antwort
  {
    const fills = [], rowsUsed = [];
    const cols = new Map();
    for (const r of eRows) for (const c of r.cells) if (c.empty) { const u = T.info.get(c).up; const k = u[u.length - 1] || ''; if (k) (cols.get(k) || cols.set(k, []).get(k)).push(c); }
    let sc = 0;
    for (const [k, cs] of cols) {
      let ri = -1, best = 0;
      m.rows.forEach((mr, i) => { const s = rowsUsed.includes(i) ? 0 : sameLabel(k, mr[0]); if (s > best) (best = s), (ri = i); });
      if (ri < 0) continue;
      let vals = m.rows[ri].slice(1);
      // „Spannung: Einheit Volt (V); Symbol U; Messgerät Voltmeter“ ↔ Zeilen „Einheit (Wort …)“, „Symbolbuchstabe“, „Name des Messgerätes“
      if (m.kind === 'key') {
        const teil = vals[0].split(/\s*;\s*/).filter(Boolean).map((v) => { const q = v.match(/^(\p{L}{5,})\s*:?\s+(\S.*)$/u); return q && { w: nt(q[1]), v: q[2] }; });
        if (teil.length >= 2 && teil.every(Boolean)) {
          const at = teil.map((q) => cs.filter((c) => T.info.get(c).left.some((l) => l.split(/[^\p{L}]+/u).some((o) => nt(o).startsWith(q.w)))));
          if (at.every((q) => q.length === 1) && new Set(at.map((q) => q[0])).size === at.length) {
            teil.forEach((q, i) => fills.push({ cell: at[i][0], value: q.v }));
            rowsUsed.push(ri);
            sc += best + 1;
            continue;
          }
        }
      }
      if (m.kind === 'key') { const p = vals[0].split(/\s*[,;]\s*/).filter(Boolean); vals = cs.length === 1 ? [vals[0]] : p; if (eRows.length > 3 && vals.length !== cs.length && !(vals.length < cs.length && vals.length >= 2 && cs.every((c) => !T.info.get(c).left.length))) continue; }
      if (vals.length > cs.length) continue;
      // „wasserlöslich ja“ in der Zeile „Wasser-löslich“: die Beschriftung nicht wiederholen
      vals = vals.map((v, i) => { const lb = T.info.get(cs[i]).left.map(nt).find((q) => q.length >= 3 && nt(v).startsWith(q) && nt(v).length > q.length); if (!lb) return v; let n = 0, k = 0; while (k < v.length && n < lb.length) { if (norm(v[k])) n += norm(v[k]).length; k++; } return /^\s/.test(v.slice(k)) ? v.slice(k).trim() : v; });
      vals.forEach((v, i) => val(v) && fills.push({ cell: cs[i], value: val(v) }));
      rowsUsed.push(ri);
      sc += best;
    }
    if (rowsUsed.length >= Math.max(2, 0.6 * Math.min(cols.size, m.rows.length)) && rowsUsed.length >= 0.6 * m.rows.length && fills.length) tries.push({ fills, rowsUsed, score: sc });
  }
  // Foto: Kopfzeile nicht lesbar, aber genau so viele Spalten wie „Überschrift: a, b, c …“-Zeilen: der Reihe nach
  if (photo && !tries.length && m.kind === 'key' && m.rows.length >= 2 && eRows.length >= 4) {
    const top = T.rows.find((r) => r.cells.every((c) => !c.empty)), n = m.rows.length;
    const lists = m.rows.map((mr) => mr[1].split(/\s*[,;]\s*/).filter(Boolean));
    if (top && top.cells.length === n && eRows.every((r) => r.cells.length === n && r.cells.every((c) => c.empty)) && lists.every((l) => l.length >= 3 && l.length <= eRows.length)) {
      const heads = top.cells.map(txt);
      if (heads.every((h, k) => !nt(h) || sameLabel(h, m.rows[k][0]) || !m.rows.some((mr) => sameLabel(h, mr[0])))) tries.push({ fills: lists.flatMap((l, k) => l.map((v, i) => ({ cell: eRows[i].cells[k], value: v }))), rowsUsed: m.rows.map((_, i) => i), score: n });
    }
  }
  // C) leere Zeilen unter einer Kopfzeile: Kopf passt, Zeilen der Reihe nach
  if (m.head) {
    const full = eRows.filter((r) => r.cells.filter((c) => c.empty).length >= 2);
    if (full.length && full.length >= m.rows.length * 0.8) {
      const fills = [];
      let hit = 0, bad = 0, sc = 0;
      const map = new Map();
      for (const c of full[0].cells) {
        const ups = T.info.get(c) ? T.info.get(c).up : null;
        const top = ups ? ups[ups.length - 1] : '';
        const j = m.head.findIndex((h, k) => ![...map.values()].includes(k) && sameLabel(top, h));
        if (top && j >= 0) map.set(T.rows.length ? c : c, j), hit++, (sc += sameLabel(top, m.head[j]));
        else if (c.empty) bad++;
      }
      if (hit >= 2 && !bad) {
        m.rows.forEach((mr, i) => {
          const r = full[i];
          if (!r) return;
          for (const [c0, j] of map) {
            const c = r.cells.find((q) => Math.abs(q.x0 - c0.x0) < 6);
            if (c && c.empty && val(mr[j])) fills.push({ cell: c, value: val(mr[j]) });
          }
        });
        // schon beschriftete Zeilen müssen zur Antwort passen
        const lab = m.rows.filter((mr, i) => full[i] && full[i].cells.some((c) => !c.empty && txt(c)) && !full[i].cells.some((c) => !c.empty && mr.some((v) => sameLabel(txt(c), v)))).length;
        if (fills.length && !lab) tries.push({ fills, rowsUsed: m.rows.map((_, i) => i), score: sc * 0.6 });
      }
    }
  }
  tries.sort((a, b) => b.score - a.score);
  return tries[0] || null;
}
