// Arbeitsblatt: Rechenaufgaben mit a), b), c) (ohne Browser, testbar).
// Gestapelte Brüche liest die Texterkennung auf Fotos fast nie richtig. Das „=“ ist im Bild aber sicher zu sehen (ws-scan.js: findEquals):
// Hinter jedes gehört ein Ergebnis. Welches, sagen die lesbaren Buchstaben, die Aufgabennummern und die Anordnung.

const NOWORD = (s) => !/\p{L}{4,}/u.test(s.replace(/\b(?:rest|liter|gramm|euro|cent|stunden?|minuten?)\b/gi, ''));

/** Antwort → Blöcke a), b), c) … aus lauter Rechnungen (keine Gleichungen „x = 3“): [{ main, items: [{ i, k, v }] }] */
export function calcGroups(rows) {
  const out = [];
  let run = null, main = null;
  rows.forEach((l0, i) => {
    const l = l0.replace(/\*\*|__|`/g, '').replace(/^#{1,6}\s*/, '').replace(/^[-*•]\s+/, '').trim();
    if (!l) return;
    const parts = l.split(/[;,]?\s+(?=\(?[a-z]\)\s*\S)/);
    parts.forEach((p0) => {
      let p = p0;
      const h = p.match(/^(?:aufgabe|übung|nr\.?|task|exercise)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*[.):]*\s*(?=$|\(?[a-z]\)|\p{L}{3,}|[–-])/iu);
      if (h) { main = h[1]; p = p.slice(h[0].length); run = null; }
      const m = p.match(/^\(?([a-z])\s*\)\s*(\S.*)$/);
      if (!m) { if (p) run = null; return; }
      const k = m[1].charCodeAt(0) - 97;
      if (k === 0) out.push((run = { main, items: [] }));
      if (run && run.items.length === k) run.items.push({ i, k, v: m[2].trim() });
      else run = null;
    });
  });
  return out.filter((g) => g.items.length >= 2 && g.items.every((q) => /\d/.test(q.v) && q.v.length <= 110 && NOWORD(q.v) && !/(?<!\p{L})[\p{L}]\s*=/u.test(q.v)));
}

/**
 * Wo im Bild steht vor jeder Rechnung der Buchstabe? Vom „=“ nach links bis zum Anfang der Rechnung, dort das erste Zeichen.
 * → [{ x0, x1, y0, y1 }] in pt, zum einzelnen Nachlesen (pdfimport.js)
 */
export function labelBoxes(eq, dark) {
  if (!dark) return [];
  const out = [];
  for (const e of eq) {
    const y = Math.round((e.y0 + e.y1) / 2);
    const ink = (x) => { for (let v = Math.max(0, y - 5); v <= Math.min(dark.h - 1, y + 5); v++) if (dark.data[v * dark.w + x]) return true; return false; };
    let first = -1, gap = 0;
    for (let x = Math.floor(e.x0) - 2; x >= 0 && gap < 38; x--) if (ink(x)) (first = x), (gap = 0); else gap++;
    if (first < 0) continue;
    let end = first;
    gap = 0;
    for (let x = first; x < e.x0 && gap < 3; x++) if (ink(x)) (end = x), (gap = 0); else gap++;
    const w = end - first + 1;
    if (w >= 5 && w <= 22 && e.x0 - end > 6 && !out.some((o) => Math.abs(o.x0 - first) < 4 && Math.abs(o.y0 + 8 - y) < 5)) out.push({ x0: first - 1, x1: end + 2, y0: y - 8, y1: y + 8 });
  }
  return out;
}

/** Nur was noch fehlt: die gedruckte Rechnung vor dem „=“ nicht noch einmal schreiben; ist wenig Platz, nur das Ergebnis */
export function calcValues(items, widths, charW = 6.2) {
  const cut = items.map((q) => q.v.replace(/(\S)\s+\([^()]*\)$/, '$1').split(/\s*=\s*/)); // Rechenweg in Klammern gehört nicht auf die Linie
  const all = cut.every((p) => p.length > 1);
  return cut.map((p, n) => {
    let r = p;
    if (p.length > 1 && (all || /\S\s*[+−–*·×:÷]\s*\S|\s-\s/.test(p[0]))) r = p.slice(1);
    const t = r.join(' = ');
    return t.length * charW > widths[n] && r.length > 1 ? r[r.length - 1] : t;
  });
}

/**
 * Blöcke auf die „=“-Zeichen verteilen.
 * @param spots [{ x0, y, seg }] freie Stellen hinter „=“ (y = Mitte des Zeichens)
 * @param marks gelesene Buchstaben [{ k, x, y }]
 * @param heads gelesene Aufgabennummern [{ main, y }], texts gedruckte Textzeilen dazwischen [{ y }]
 * @returns [{ g, spots }] – spots in der Reihenfolge a), b), c)
 */
export function placeCalc(groups, spots, marks, heads, texts) {
  const rows = [];
  for (const s of [...spots].sort((a, b) => a.y - b.y)) { const r = rows[rows.length - 1]; if (r && s.y - r[0].y < 7) r.push(s); else rows.push([s]); }
  rows.forEach((r) => r.sort((a, b) => a.x0 - b.x0));
  // jeder Buchstabe gehört zum nächsten „=“ rechts daneben
  const known = new Map();
  for (const m of marks) {
    const s = spots.filter((q) => Math.abs(q.y - m.y) < 9 && q.x0 > m.x).sort((a, b) => a.x0 - b.x0)[0];
    if (s && !marks.some((o) => o !== m && Math.abs(o.y - m.y) < 9 && o.x > m.x && o.x < s.x0)) known.set(s, m.k);
  }
  const H = [...heads].sort((a, b) => a.y - b.y);
  const block = (g, i) => {
    const n = g.items.length, L = [];
    let j = i;
    while (j < rows.length && L.length < n) L.push(...rows[j++]);
    if (L.length !== n) return null;
    const y0 = rows[i][0].y, y1 = rows[j - 1][0].y;
    // zeilenweise oder spaltenweise nummeriert
    const cols = [];
    for (const s of [...L].sort((a, b) => a.x0 - b.x0)) { const c = cols[cols.length - 1]; if (c && s.x0 - c[c.length - 1].x0 < 45) c.push(s); else cols.push([s]); }
    const down = cols.flatMap((c) => c.sort((a, b) => a.y - b.y));
    const fit = (o) => o.reduce((s, q, k) => s + (known.has(q) ? (known.get(q) === k ? 1 : -1) : 0), 0);
    const a = fit(L), b = fit(down), order = b > a ? down : L, ok = Math.max(a, b);
    let p = 3 + 3 * ok;
    // Aufgabennummer darüber (und keine andere dazwischen)
    const head = H.filter((q) => q.y < y0 + 4).pop(), own = g.main && H.some((q) => q.main === g.main);
    const right = own && head && head.main === g.main;
    if (own) p += right ? 5 : -6;
    p -= 5 * H.filter((q) => q.y > y0 + 6 && q.y < y1 - 6).length;
    for (let r = i + 1; r < j; r++) if (texts.some((t) => t.y > rows[r - 1][0].y + 8 && t.y < rows[r][0].y - 8)) p -= 4;
    return { j, p, order, sure: ok > 0 || right, bad: ok < 0 };
  };
  const memo = new Map();
  const best = (gi, i) => {
    if (gi === groups.length || i >= rows.length) return { p: 0, L: [] };
    const key = `${gi},${i}`;
    if (memo.has(key)) return memo.get(key);
    let r = best(gi + 1, i);
    const o = best(gi, i + 1);
    if (o.p - 0.5 > r.p) r = { p: o.p - 0.5, L: o.L };
    const b = block(groups[gi], i);
    if (b && b.p > 0 && !b.bad) { const t = best(gi + 1, b.j); if (b.p + t.p > r.p) r = { p: b.p + t.p, L: [{ g: groups[gi], spots: b.order, sure: b.sure }, ...t.L] }; }
    memo.set(key, r);
    return r;
  };
  const { L } = best(0, 0);
  // Alles geht genau auf: auch ohne gelesene Buchstaben sicher
  const exact = L.length === groups.length && L.reduce((s, q) => s + q.spots.length, 0) === spots.length;
  return L.filter((q) => q.sure || exact);
}
