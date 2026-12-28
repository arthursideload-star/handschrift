// Arbeitsblatt: Lücken mitten im Wort („Wei__en“, „Hun__“), ohne Browser, testbar.
// Auf Fotos bleiben von einem solchen Wort nur zwei, drei Buchstaben übrig, die die Texterkennung oft verliest. Deshalb werden die Wortstücke
// neben jeder Lücke im Bild gesucht, einzeln vergrößert nachgelesen (ocr.js: recognizeParts) und vermessen.

/**
 * Wortstücke direkt neben einer Lücke.
 * @param ink (x, y) → dunkel? in Bildpunkten eines Bildes OHNE die Linien; full = dasselbe im ganzen Bild (mit der Linie verschwindet auch die
 *        Unterkante der Buchstaben daneben: aus „u“ würden zwei Striche)
 * @param segs Linien [{ x0, x1, y }] in pt, k = Bildpunkte je pt
 * @returns [{ x0, x1, y, em, pre: { x0, x1 } | null, post: … }] (pt) – nur Lücken, an denen ein Wortstück klebt
 */
export function partBoxes(ink, full, W, H, segs, k) {
  const raw = segs.map((s) => {
    const y0 = Math.max(0, Math.round((s.y - 15) * k)), y1 = Math.min(H - 1, Math.round((s.y - 1.4) * k));
    // Tinte je Spalte; ein einzelner Punkt ist Rauschen
    const col = (x) => { if (x < 0 || x >= W) return 0; let n = 0; for (let y = y0; y <= y1; y++) if (ink(x, y)) n++; return n >= 2 ? n : 0; };
    const yb = Math.min(H - 1, Math.round((s.y + 1) * k));
    const all = (x) => { if (x < 0 || x >= W) return 0; let n = 0; for (let y = y0; y <= yb; y++) if (full(x, y)) n++; return n >= 2 ? n : 0; };
    const mid = Math.round(((s.x0 + s.x1) / 2) * k);
    // (ein Rest der Linie oder ein Fleck – kaum breit und kaum hoch – ist noch kein Buchstabe)
    const fleck = (x, dir) => { let n = 0, hoch = 0; while (n < 2.2 * k && col(x + dir * n)) (hoch = Math.max(hoch, col(x + dir * n))), n++; return n < 1.4 * k && hoch < 3 * k; };
    const walk = (dir, end) => { let x = mid; while (Math.abs(x - mid) < Math.abs(end - mid) && (!col(x) || fleck(x, dir))) x += dir; return x; };
    return { s, col, all, y0, y1, l: walk(-1, (s.x0 - 9) * k), r: walk(1, (s.x1 + 9) * k) };
  });
  // Schriftgröße aus der Höhe der Buchstaben
  const high = [];
  for (const q of raw) {
    for (const [from, dir] of [[q.l, -1], [q.r, 1]]) {
      let top = Infinity;
      for (let i = 0, leer = 0; i < 40 * k && leer < 3 * k; i++) { const x = from + dir * i; if (!q.all(x)) leer++; else leer = 0; if (!leer) for (let y = q.y0; y < top && y <= q.y1; y++) if (ink(x, y)) top = y; }
      if (top < Infinity) high.push(q.s.y - top / k);
    }
  }
  if (!high.length) return [];
  high.sort((a, b) => a - b);
  const em = Math.min(17, Math.max(8, high[Math.floor(high.length * 0.7)] / 0.74));
  const out = [];
  for (const q of raw) {
    const run = (from, dir, line) => {
      if (!q.col(from) || (line - from) * dir < -0.45 * em * k) return null;
      let end = from, blank = 0;
      for (let x = from; blank < 0.2 * em * k && x >= 0 && x < W; x += dir) if (q.all(x)) (end = x), (blank = 0); else blank++;
      const a = Math.min(from, end) / k, b = Math.max(from, end) / k;
      // (ein einzelnes „l“ ist schmal, aber hoch)
      return b - a < 0.1 * em && q.all(from) < 0.45 * em * k ? null : { x0: a, x1: b };
    };
    const pre = run(q.l, -1, q.s.x0 * k), post = run(q.r, 1, q.s.x1 * k);
    // (länger als ein Wort: Rauschen oder Bild)
    if ([pre, post].some((o) => o && o.x1 - o.x0 > 11 * em)) continue;
    if (pre || post) out.push({ x0: q.s.x0, x1: q.s.x1, y: q.s.y, em, pre, post });
  }
  return out;
}

/**
 * Wortstücke links und rechts der Lücken aus dem Text der Seite (PDF: genau; Foto ohne nachgelesene Stücke: wie erkannt)
 * @returns [{ g, x0, x1, y, em, pre: { t } | null, post, exact }] – g = Lücke
 */
export function textParts(lines, gaps, charsOf, ocr) {
  const out = [];
  // (Foto: Bildchen in der Zeile machen sie zu hoch)
  const hs = lines.map((l) => l.h).sort((p, q) => p - q), hm = ocr && hs.length ? 1.4 * hs[hs.length >> 1] : 1e9;
  for (const g of gaps) {
    const mid = (g.x0 + g.x1) / 2;
    let best = null;
    for (const l of lines) {
      const lh = Math.min(l.h, hm);
      if (g.y < l.y0 || g.y > l.y1 + 0.35 * l.h || l.x1 < g.x0 - l.h || l.x0 > g.x1 + l.h) continue;
      // („R____ber“ mit getippten Unterstrichen: der Buchstabe gehört dazu, auch wenn seine Stelle nur geschätzt ist)
      const all = charsOf(l), dran = new Set(all.filter((c, i) => (all[i - 1] && all[i - 1].ch === '_') || (all[i + 1] && all[i + 1].ch === '_'))), ch = all.filter((c) => !/[_…]/.test(c.ch));
      // (das Leerzeichen, das zwischen zwei Textstücken vermutet wird, zählt nicht: es kommt auf den Abstand zum Strich an)
      const take = (list, edge, dir) => {
        const t = [];
        let end = edge;
        for (const c of list) {
          if (!t.length && /\s/.test(c.ch)) continue;
          const w = breite(c.ch) * lh;
          if (!/\p{L}/u.test(c.ch) || (c.x - end) * dir - w / 2 > (t.length ? 0.22 : dran.has(c) ? 0.8 : 0.17) * lh) break;
          if (!t.length) t.x = c.x - (dir * w) / 2;
          t.push(c.ch);
          end = c.x + (dir * w) / 2;
        }
        return t;
      };
      const L = take(ch.filter((c) => c.x < mid).reverse(), g.x0, -1), R = take(ch.filter((c) => c.x > mid), g.x1, 1), pre = L.reverse().join(''), post = R.join('');
      if (!best) best = { pre, post, a: L.x, b: R.x, h: lh };
      else {
        if (!best.pre && pre) (best.pre = pre), (best.a = L.x);
        if (!best.post && post) (best.post = post), (best.b = R.x);
      }
    }
    if (best && (best.pre || best.post)) out.push({ g, x0: g.x0, x1: g.x1, y: g.y, em: best.h, pre: best.pre ? { t: best.pre, x0: best.a, x1: best.a } : null, post: best.post ? { t: best.post, x0: best.b, x1: best.b } : null, exact: !ocr });
  }
  return out;
}

/**
 * „der Sta“ vor der Lücke, „win –(2)“ dahinter: das Nachbarwort wurde mitgelesen → nur das Stück direkt am Strich, der Kasten entsprechend schmaler
 * @param t gelesener Text mit Leerzeichen, seite 'pre' | 'post'
 */
const KLEIN = /^(?:der|die|das|den|dem|ein|eine|einen|er|sie|es|wir|ihr|ich|du|zu|im|am|in|an|und|the|an?|to|he|she|it|we|you|they|i|is|ist|sind|hat|war|le|la|les|un|une|des|il|elle)$/i;
export function nurWort(q, seite) {
  const t = String(q.t || '').trim(), pre = seite === 'pre';
  let w = t;
  if (pre) {
    const m = t.match(/^(.*?[^\s])(?:\s+|(?<=\p{Ll})(?=\p{Lu}))(\p{L}+)$/u);
    if (m && (/[^\p{L}]$/u.test(m[1]) || KLEIN.test(m[1].split(/[^\p{L}]+/u).pop()))) w = m[2];
  } else {
    const m = t.match(/^(\p{L}+)(?=[^\p{L}])/u);
    if (m && (/^\s*[^\p{L}\s]/u.test(t.slice(m[1].length)) || KLEIN.test((t.slice(m[1].length).match(/\p{L}+/u) || [''])[0]))) w = m[1];
  }
  if (w === t) return { ...q, t: t.replace(/\s+/g, '') };
  const s = (q.x1 - q.x0) * Math.min(1, breite(w) / breite(t));
  return { ...q, t: w, ...(pre ? { x0: q.x1 - s } : { x1: q.x0 + s }) };
}

/** Kurze Striche der Seite; auf Fotos gilt die genauere Suche (scan.wordLines) vor dem, was die Liniensuche an derselben Stelle fand */
export function shortLines(scan) {
  const fine = scan.wordLines || [];
  return [...fine, ...scan.hsegs.filter((s) => s.x1 - s.x0 >= 10 && s.x1 - s.x0 <= 75 && s.above <= 0.35 && !fine.some((o) => sameLine(o, s)))];
}
export const sameLine = (a, b) => Math.abs(a.y - b.y) < 2.5 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0);

/** Wortstücke als Schreibstellen: [{ x0, x1, y, left, right }] (die Unterkanten der Buchstaben hängen oft am Strich: Enden bis dorthin kürzen) */
export const wordGaps = (parts) => parts.map((q) => ({ x0: q.pre ? Math.max(q.x0, q.pre.x1 + 0.4) : q.x0, x1: q.post ? Math.min(q.x1, q.post.x0 - 0.4) : q.x1, y: q.y, left: q.pre ? q.pre.t || '' : '', right: q.post ? q.post.t || '' : '' })).filter((q) => q.x1 - q.x0 >= 8);

// Breiten der Buchstaben (Tausendstel der Schriftgröße, Helvetica); andere Schriften gleicht der Maßstab in matchParts aus
const BREIT = { ' ': 278, a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500, ä: 556, ö: 556, ü: 556, ß: 611, I: 278, J: 500, L: 556, F: 611, T: 611, Z: 611, M: 833, W: 944, O: 778, Ö: 778, Q: 778, G: 778, C: 722, D: 722, H: 722, K: 667, N: 722, R: 722, U: 722, Ü: 722 };
const breite = (s) => [...s].reduce((a, c) => a + (BREIT[c] || (/\p{Lu}/u.test(c) ? 667 : 520)), 0) / 1000;
const klein = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}?!|»«©“”"„(\]]/gu, '');

// Zeichen, die die Texterkennung in kleinen Stücken verwechselt
const GLEICH = ['aoeö0©»?23', 'il1!|ıtfj](', 'nrmuhıüwv', 'pbrfn', 'sz58', 'gqy9', 'ck(', 'dalo', 'uü', 'aä', 'oö', 'vw', 'bh', 'ßb8', 'lt', 'zy7'];
const TAUSCH = new Map();
for (const g of GLEICH) for (const a of g) for (const b of g) TAUSCH.set(a + b, 0.4);
function abstand(got, want) {
  const a = [...klein(got)], b = [...klein(want)];
  let row = b.map((_, i) => (i + 1) * 0.8);
  row.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const nx = [i * 0.6];
    for (let j = 1; j <= b.length; j++) nx[j] = Math.min(row[j] + 0.6, nx[j - 1] + 0.8, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : TAUSCH.get(a[i - 1] + b[j - 1]) ?? 1));
    row = nx;
  }
  return row[b.length];
}

const fremd = (q) => (/^[\d.,:;)–-]+$/.test(q.t || '') ? 0.2 : 1.3);

/** Beste Zuordnung Zeile → Spalte (Ungarische Methode), cost[n][m] mit n ≤ m */
function zuordnen(cost) {
  const n = cost.length, m = cost[0].length, u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let d = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < min[j]) (min[j] = c), (way[j] = j0);
        if (min[j] < d) (d = min[j]), (j1 = j);
      }
      for (let j = 0; j <= m; j++) if (used[j]) (u[p[j]] += d), (v[j] -= d); else min[j] -= d;
      j0 = j1;
    } while (p[j0]);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

/** Buchstaben, die eingesetzt werden sollen: „Setze z oder tz ein“, „s, ss oder ß“, „k/ck“ → ['z', 'tz'] */
export function insertOptions(lines) {
  const out = new Set();
  for (const l of lines) {
    for (const m of l.matchAll(/(?<![\p{L}\p{N}])[„"“]?\p{L}{1,3}[“”"]?(?:\s*(?:,|\/|oder|und|or)\s*[„"“]?\p{L}{1,3}[“”"]?(?!\p{L}))+/gu)) {
      const w = m[0].split(/\s*(?:,|\/|\s(?:oder|und|or)\s)\s*/).map((x) => x.replace(/[^\p{L}]/gu, '').toLowerCase()).filter(Boolean);
      if (w.length >= 2 && w.some((x) => x.length <= 2) && !w.some((x) => /^(?:der|die|das|ein|du|er|sie|es|ich|wir|in|im|am|an|zu|und|a|the|of|is|to|on|at)$/.test(x) && w.length < 3 && x.length > 1)) w.forEach((x) => out.add(x));
    }
  }
  return [...out];
}

/** Steht dieses Stück deutlich weiter vom Strich weg als das andere? Dann ist es wahrscheinlich schon das Nachbarwort („Wal__ ist“). */
export function fern(p, seite) {
  if (!p.pre || !p.post || p.exact) return false;
  const v = p.x0 - p.pre.x1, n = p.post.x0 - p.x1, [weit, nah] = seite === 'pre' ? [v, n] : [n, v];
  return weit > 0.22 * p.em && nah < 0.5 * weit;
}

/**
 * Lösungswörter auf Lücken im Wort verteilen – alle gemeinsam, damit auch schlecht Gelesenes seinen Platz findet.
 * @param parts Lücken in Lesereihenfolge: [{ x0, x1, y, em, pre: { t, x0, x1 } | null, post, j, exact }] (t = gelesen, j = beide Stücke zusammen gelesen;
 *              exact = Text aus dem PDF, stimmt genau)
 * @param words Wörter der Antwort der Reihe nach: [{ w, seg: [vor, ein, nach] | null }]
 * @param options mögliche eingesetzte Buchstaben (leer = unbekannt)
 * @returns [{ i, j, value, sure }] – i = Lücke, j = Wort
 */
export function matchParts(parts, words, options = []) {
  if (parts.length < 3 || words.length < 3) return [];
  const splits = words.map(({ w, seg }) => {
    if (seg) return [seg];
    const c = [...w], out = [];
    for (let i = 0; i < c.length; i++) for (let n = 1; n <= 4 && i + n <= c.length; n++) if (c.length - n >= 1) out.push([c.slice(0, i).join(''), c.slice(i, i + n).join(''), c.slice(i + n).join('')]);
    return out;
  });
  // („k oder ck“ steht auf dem Blatt: dann kommt kaum etwas anderes in Frage; nur aus den Wörtern erschlossen: schwächer)
  const vorgabe = options.length > 0;
  const run = (scale, opt, bonus) => {
    const best = [];
    const cost = parts.map((p, i) => {
      const row = words.map((_, j) => {
        let b = null;
        for (const s of splits[j]) {
          const [a, m, z] = s;
          if (p.exact && (!!p.pre !== !!a || !!p.post !== !!z)) continue;
          // (daneben steht etwas, das nicht zum Wort gehört: Nummer, Nachbarwort)
          let c = (p.pre && !a && !fern(p, 'pre') ? fremd(p.pre) : 0) + (p.post && !z && !fern(p, 'post') ? fremd(p.post) : 0);
          c += opt.length && !words[j].seg ? (opt.includes(m.toLowerCase()) ? 0 : vorgabe ? 2.7 : 1.2) : 0.2 * (m.length - 1);
          if (p.exact) { if ((p.pre ? p.pre.t : '') !== a || (p.post ? p.post.t : '') !== z) continue; }
          else {
            // ein Stück, das im Bild fehlt oder nicht lesbar war
            const lies = (q, t) => (!t ? 0 : !q ? 1.6 : klein(q.t || '') ? Math.min(abstand(q.t, t), 2.4) : 0.5 + 0.2 * t.length);
            const einzeln = lies(p.pre, a) + lies(p.post, z), j = klein(p.j || '');
            // zusammen gelesen („Wei“ + „en“ → „Weien“) gibt es mehr Halt als zwei einzelne Buchstaben
            if (!j) c += einzeln;
            else if (p.pre && p.post) c += a && z ? Math.min(einzeln, abstand(p.j, a + z) + 0.3, 0.5 * (einzeln + abstand(p.j, a + z))) : einzeln;
            else c += Math.min(einzeln, p.pre ? (a ? abstand(p.j, a) + 0.1 + lies(null, z) : 9) : z ? abstand(p.j, z) + 0.1 + lies(null, a) : 9);
            for (const [q, t] of [[p.pre, a], [p.post, z]]) if (q && t && q.x1 > q.x0) { const e = breite(t) * p.em * scale, d = (q.x1 - q.x0 - e + 0.06 * p.em) / (0.09 * e + 0.09 * p.em); c += Math.min(2.5, 0.3 * d * d); }
          }
          const g = c - Math.min(3.4, 0.6 + 0.45 * words[j].w.length);
          if (!b || g < b.g) b = { g, s, c };
        }
        best.push({ i, j, b });
        return b ? Math.min(0, b.g - (bonus ? bonus(i, j) : 0)) : 0;
      });
      return [...row, ...parts.map(() => 0)];
    });
    const got = zuordnen(cost), out = [];
    let sum = 0;
    got.forEach((j, i) => { if (j < words.length && cost[i][j] < 0) { sum += cost[i][j]; const { b } = best[i * words.length + j]; out.push({ i, j, s: b.s, g: cost[i][j] }); } });
    return { sum, out };
  };
  const exact = parts.every((p) => p.exact), scales = exact ? [1] : [0.8, 0.87, 0.94, 1.01, 1.08, 1.16, 1.24, 1.32];
  const top = (opt, bonus) => scales.map((f) => run(f, opt, bonus)).sort((a, b) => a.sum - b.sum)[0];
  const fest = words.filter((w) => w.seg).map((w) => w.seg[1].toLowerCase());
  let opt = [...new Set([...options, ...fest])], r = top(opt);
  if (!opt.length) {
    // welche Buchstaben eingesetzt werden, zeigt sich an den sicheren Wörtern
    const n = {};
    for (const o of r.out) n[o.s[1].toLowerCase()] = (n[o.s[1].toLowerCase()] || 0) + 1;
    opt = Object.keys(n).filter((k) => n[k] >= 2);
    if (opt.length && opt.reduce((a, k) => a + n[k], 0) >= 0.6 * r.out.length) r = top(opt);
  }
  // Die Lösung steht meist in Lesereihenfolge, zeilen- oder spaltenweise: das entscheidet bei fast gleichen Stücken
  const spalten = parts.map((_, i) => i).sort((a, b) => (Math.abs(parts[a].x1 - parts[b].x1) < 28 ? parts[a].y - parts[b].y : parts[a].x1 - parts[b].x1));
  const folgen = [parts.map((_, i) => i), spalten].map((o) => {
    const at = new Map(o.map((i, k) => [i, k])), l = r.out.map((q) => ({ k: at.get(q.i), j: q.j })).sort((a, b) => a.k - b.k);
    // längste aufsteigende Folge
    const len = l.map(() => 1), pre = l.map(() => -1);
    l.forEach((q, x) => { for (let y = 0; y < x; y++) if (l[y].j < q.j && len[y] + 1 > len[x]) (len[x] = len[y] + 1), (pre[x] = y); });
    const kette = [];
    for (let x = len.indexOf(Math.max(...len)); x >= 0; x = pre[x]) kette.unshift(l[x]);
    return { at, kette };
  });
  const folge = folgen.sort((a, b) => b.kette.length - a.kette.length)[0];
  let geordnet = false;
  if (r.out.length >= 4 && folge.kette.length >= 0.7 * r.out.length) {
    geordnet = true;
    const frei = (i, j) => { const k = folge.at.get(i), v = folge.kette.filter((q) => q.k < k).pop(), h = folge.kette.find((q) => q.k > k); return (!v || v.j < j) && (!h || h.j > j); };
    r = top(opt, exact ? (i, j) => (frei(i, j) ? 0.3 : 0) : (i, j) => (frei(i, j) ? 0.9 : -0.6));
  }
  return r.out.map((q) => ({ i: q.i, j: q.j, value: q.s[1], gain: -q.g, geordnet }));
}
