// Arbeitsblatt: Kreuzworträtsel (ohne Browser, testbar).
// Das Gitter kommt aus dem Bild (ws-scan.js: findCrossword). Welches Wort wohin gehört, ergibt sich aus Wortlänge, Richtung und
// Kreuzungen; Buchstaben/Nummern neben dem Gitter und die übliche Nummerierung sind Hinweise (auf Fotos oft unlesbar).

const DIR = { h: 'waagerecht|waagrecht|horizontal|across|quer', v: 'senkrecht|vertikal|down|runter|hinunter' };
const dirOf = (s) => (new RegExp(`(?<!\\p{L})(?:${DIR.h})(?!\\p{L})`, 'iu').test(s) ? 'h' : new RegExp(`(?<!\\p{L})(?:${DIR.v})(?!\\p{L})`, 'iu').test(s) ? 'v' : null);
const ANYDIR = new RegExp(`(?<!\\p{L})(?:${DIR.h}|${DIR.v})(?!\\p{L})`, 'giu');
const plain = (l) => l.replace(/\*\*|__|`/g, '').replace(/^#{1,6}\s*/, '').replace(/^\s*\|/, '').replace(/\|\s*$/, '').replace(/\s*\|\s*/g, ': ').trim();

/** Antwort → [{ id, w, dir, li }] (li = Zeile) */
export function crossAnswers(raw) {
  const out = [];
  let dir = null;
  const item = (s, li, d) => {
    const m = s.match(/^(?:[-*•+]\s*)?\(?(\d{1,2}|[a-z])(?:\s*[).:–-]+|\s+(?=\p{L}))\s*(\S.*)$/iu);
    if (!m) return;
    const own = dirOf(m[2]);
    let w = m[2].replace(ANYDIR, ' ').replace(/\([^()]*\)/g, ' ').replace(/[„“”"‚‘']/g, '').trim();
    if (/[:→=?]/.test(w)) w = w.split(/[:→=?]/).pop();
    else if (/\s[–-]\s/.test(w)) w = w.split(/\s[–-]\s/)[0]; // „KÖNIG – er stand an der Spitze“
    w = w.replace(/^[\s:.,–-]+|[\s:.,;!–-]+$/g, '');
    if (/^[\p{L}\s-]{2,24}$/u.test(w) && w.split(/\s+/).length <= 3) out.push({ id: m[1].toLowerCase(), w, dir: own || d, li });
  };
  String(raw).replace(/\r/g, '').split('\n').forEach((l0, li) => {
    const l = plain(l0);
    const h = l.match(new RegExp(`^(?:[-*•→↓]\\s*)?(${DIR.h}|${DIR.v})(?!\\p{L})[^\\p{L}\\d]*(.*)$`, 'iu'));
    if (h) {
      const d = dirOf(h[1]), rest = h[2].trim();
      const one = rest.match(/^\d{1,2}\s*[:.)]/) && !/[,;]\s*\d{1,2}\s*[:.)]/.test(rest); // „Waagerecht 1: KÖNIG“
      if (!one || /^[^\d]*:/.test(l)) dir = d;
      if (rest) for (const s of rest.split(/[,;]\s*(?=\d{1,2}\s*[:.)–-])/)) item(s, li, d);
      return;
    }
    item(l, li, dir);
  });
  return out;
}

const forms = (w) => {
  const u = w.replace(/[\s-]+/g, '').toUpperCase(), a = w.replace(/[\s-]+/g, '').replace(/ß/g, 'ẞ').toUpperCase();
  return [...new Set([u, a, u.replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE')])].map((f) => [...f]);
};

function solveOn(cells, ans, labels) {
  const at = new Map(cells.map((c) => [`${c.col},${c.row}`, c]));
  const runs = [];
  const run = (c, d) => { const r = []; for (let q = c; q; q = at.get(d === 'h' ? `${q.col + 1},${q.row}` : `${q.col},${q.row + 1}`)) r.push(q); return r; };
  let no = 0;
  for (const c of [...cells].sort((a, b) => a.row - b.row || a.col - b.col)) {
    const h = !at.has(`${c.col - 1},${c.row}`) && at.has(`${c.col + 1},${c.row}`), v = !at.has(`${c.col},${c.row - 1}`) && at.has(`${c.col},${c.row + 1}`);
    if (h || v) no++;
    if (h) runs.push({ d: 'h', no: String(no), cells: run(c, 'h') });
    if (v) runs.push({ d: 'v', no: String(no), cells: run(c, 'v') });
  }
  // gelesene Beschriftung: links neben dem ersten Kästchen, darüber oder klein darin
  for (const r of runs) {
    const c = r.cells[0], P = c.x1 - c.x0;
    r.ids = new Set(labels.filter((q) => {
      const x = (q.x0 + q.x1) / 2, y = (q.y0 + q.y1) / 2;
      if (x > c.x0 - 1 && x < c.x1 && y > c.y0 - 1 && y < c.y1) return true;
      return r.d === 'h' ? x < c.x0 && x > c.x0 - 1.4 * P && y > c.y0 - 2 && y < c.y1 + 2 : y < c.y0 && y > c.y0 - 1.4 * P && x > c.x0 - 2 && x < c.x1 + 2;
    }).map((q) => q.id));
  }
  // Steht der eigene Buchstabe an einer anderen Reihe oder an dieser Reihe ein anderer: unwahrscheinlich
  const seen = new Set(runs.flatMap((r) => [...r.ids]));
  const mark = (a, r) => (r.ids.has(a.id) ? 3 : (seen.has(a.id) ? -3 : 0) - (r.ids.size ? 2 : 0));
  const A = ans.map((a) => ({ a, opt: runs.flatMap((r) => (a.dir && a.dir !== r.d ? [] : forms(a.w).filter((f) => f.length === r.cells.length).map((f) => ({ r, f, p: 10 - (/[ÄÖÜ]/i.test(a.w) && !/[ÄÖÜ]/.test(f.join('')) ? 2 : 0) + mark(a, r) + (r.no === a.id ? 2 : 0) })))).filter((o) => o.p >= 6).sort((x, y) => y.p - x.p) }))
    .filter((q) => q.opt.length).sort((x, y) => x.opt.length - y.opt.length);
  const rest = A.map((_, i) => A.slice(i).reduce((s, q) => s + Math.max(...q.opt.map((o) => o.p + 0.5 * o.f.length)), 0)).concat(0);
  const set = new Map(), taken = new Set(), pick = [];
  let best = 0, sols = [], nodes = 0;
  const go = (i, sum) => {
    if (sum + rest[i] < best || nodes++ > 150000) return;
    if (i === A.length) { if (sum > best) (best = sum), (sols = []); if (sols.length < 200) sols.push([...pick]); return; }
    for (const o of A[i].opt) {
      if (taken.has(o.r) || o.r.cells.some((c, k) => set.has(c) && set.get(c).ch !== o.f[k])) continue;
      const kreuz = 0.5 * o.r.cells.filter((c) => set.has(c)).length; // passende Kreuzung: spricht für diesen Platz
      taken.add(o.r);
      o.r.cells.forEach((c, k) => (set.has(c) ? set.get(c).n++ : set.set(c, { ch: o.f[k], n: 1 })));
      pick.push({ a: A[i].a, r: o.r, f: o.f });
      go(i + 1, sum + o.p + kreuz);
      pick.pop();
      o.r.cells.forEach((c) => { const q = set.get(c); if (!--q.n) set.delete(c); });
      taken.delete(o.r);
    }
    go(i + 1, sum); // Wort passt nirgends (falsche Lösung, andere Aufgabe)
  };
  go(0, 0);
  if (!sols.length) return { score: 0, words: [] };
  // mehrere gleich gute Lösungen: nur Wörter, die überall am selben Platz stehen
  const words = sols[0].filter((p) => sols.every((s) => s.some((q) => q.a === p.a && q.r === p.r)));
  return { score: best, words, cells };
}

/**
 * Wörter ins Gitter legen.
 * @param cells [{ x0, y0, x1, y1, col, row }], ans aus crossAnswers, labels gelesene Beschriftungen [{ id, x0, x1, y0, y1 }], several = das Blatt hat mehrere Rätsel
 *        (dann gehören viele Wörter zu einem anderen; es zählt nur, wie voll dieses Gitter wird)
 * @returns {{ letters: [{ cell, ch }], words: [{ id, w, li }], open: [{ id, w, li }] } | null} open = passt nicht oder nicht eindeutig
 */
export function solveCrossword(cells, ans, labels = [], several = false) {
  if (cells.length < 8 || ans.length < 3) return null;
  // Buchstaben als Beschriftung: „g)“ wird oft als „9)“ gelesen
  if (ans.every((a) => /[a-z]/.test(a.id))) labels = labels.map((q) => ({ ...q, id: { 9: 'g', 6: 'b', 1: 'i', 0: 'o' }[q.id] || q.id }));
  let s = solveOn(cells, ans, labels);
  // Lücke, die ringsum von Kästchen eingeschlossen ist, sieht im Bild aus wie ein Kästchen
  const at = new Set(cells.map((c) => `${c.col},${c.row}`));
  const holes = cells.filter((c) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => at.has(`${c.col + dx},${c.row + dy}`))));
  if (holes.length) { const t = solveOn(cells.filter((c) => !holes.includes(c)), ans, labels); if (t.words.length >= s.words.length) s = t; }
  // … auch größere: Kästchen, die kein Wort braucht und die nirgends an den Rand stoßen
  for (let n = 0; n < 3 && s.words.length >= 3 && s.words.length < ans.length; n++) {
    const inWord = new Set(s.words.flatMap((p) => p.r.cells)), gap = (s.cells || cells).filter((c) => !inWord.has(c) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => at.has(`${c.col + dx},${c.row + dy}`)));
    const t = gap.length ? solveOn((s.cells || cells).filter((c) => !gap.includes(c)), ans, labels) : null;
    if (!t || t.score <= s.score) break;
    s = t;
  }
  const letters = new Map();
  for (const p of s.words) p.r.cells.forEach((c, i) => letters.set(c, p.f[i]));
  if (s.words.length < 3 || (!several && s.words.length < 0.5 * ans.length) || letters.size < 0.45 * cells.length) return null;
  const inn = new Set(s.words.map((p) => p.a));
  return { letters: [...letters].map(([cell, ch]) => ({ cell, ch })), words: s.words.map((p) => p.a), open: ans.filter((a) => !inn.has(a)) };
}
