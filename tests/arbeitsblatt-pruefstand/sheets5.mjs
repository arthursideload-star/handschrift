// Fünfte Reihe: Kreuzworträtsel und Bruchrechnen (gestapelte Brüche), aus Bausteinen mit festem Zufall.
//   run.mjs --set5            zum Verbessern der App benutzt
//   run.mjs --set6            Kontrollmenge: andere Zufallsstarts, nicht zum Verbessern benutzt
const rng = (seed) => {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const o = { f, int: (x, y) => x + Math.floor(f() * (y - x + 1)), pick: (l) => l[Math.floor(f() * l.length)] };
  o.mix = (l) => { const c = [...l], r = []; while (c.length) r.push(c.splice(Math.floor(f() * c.length), 1)[0]); return r; };
  return o;
};
const seite = (body) => `<div class="page">${body}<div class="foot">Seite 1</div></div>`;

// ---------------------------------------------------------------- Kreuzworträtsel
const WOERTER = {
  Mittelalter: [['RITTER', 'Kämpfer in Rüstung'], ['BURG', 'Wohnsitz eines Adeligen'], ['KÖNIG', 'Er stand an der Spitze'], ['BAUER', 'Er bestellte die Felder'], ['KLOSTER', 'Hier lebten Mönche'], ['LEHEN', 'Geliehenes Land'], ['VASALL', 'Empfänger eines Lehens'], ['ZUNFT', 'Verband der Handwerker'], ['MARKT', 'Hier wurden Waren verkauft'], ['TURNIER', 'Wettkampf zu Pferd'], ['SCHWERT', 'Waffe aus Stahl'], ['KNAPPE', 'Er lernte bei einem Ritter']],
  Tiere: [['ELEFANT', 'Größtes Landtier'], ['TIGER', 'Gestreifte Raubkatze'], ['ADLER', 'Großer Greifvogel'], ['BIBER', 'Er baut Dämme'], ['HAMSTER', 'Er sammelt Futter in den Backen'], ['IGEL', 'Er hat Stacheln'], ['LÖWE', 'König der Tiere'], ['ESEL', 'Er gilt als stur'], ['GIRAFFE', 'Tier mit langem Hals'], ['REH', 'Kleines Tier im Wald'], ['DELFIN', 'Kluges Tier im Meer'], ['SCHLANGE', 'Tier ohne Beine']],
  Koerper: [['LUNGE', 'Damit atmen wir'], ['HERZ', 'Es pumpt das Blut'], ['LEBER', 'Sie entgiftet das Blut'], ['MAGEN', 'Hier wird Nahrung verdaut'], ['GEHIRN', 'Es steuert den Körper'], ['NIERE', 'Sie filtert das Blut'], ['MUSKEL', 'Er bewegt die Knochen'], ['SKELETT', 'Alle Knochen zusammen'], ['HAUT', 'Größtes Organ'], ['AUGE', 'Damit sehen wir'], ['ZUNGE', 'Damit schmecken wir'], ['GELENK', 'Es verbindet zwei Knochen']],
};
/** Wörter kreuzweise legen → [{ w, q, x, y, d }] */
function lege(rg, liste, n) {
  const best = { p: [] };
  for (let v = 0; v < 40 && best.p.length < n; v++) {
    const G = new Map(), p = [], at = (x, y) => G.get(`${x},${y}`);
    const passt = (w, x, y, d) => {
      const c = [...w], X = (i) => (d === 'h' ? x + i : x), Y = (i) => (d === 'h' ? y : y + i);
      if (at(X(-1), Y(-1)) || at(X(c.length), Y(c.length))) return 0;
      let k = 0;
      for (let i = 0; i < c.length; i++) {
        const g = at(X(i), Y(i));
        if (g) { if (g !== c[i]) return 0; k++; continue; }
        if (d === 'h' ? at(X(i), y - 1) || at(X(i), y + 1) : at(x - 1, Y(i)) || at(x + 1, Y(i))) return 0;
      }
      return k;
    };
    for (const [w, q] of rg.mix(liste)) {
      if (p.length >= n) break;
      let o = p.length ? null : { x: 0, y: 0, d: 'h' };
      if (!o) for (const z of rg.mix([...G.keys()])) {
        const [gx, gy] = z.split(',').map(Number), i = [...w].indexOf(at(gx, gy));
        if (i < 0) continue;
        for (const d of rg.mix(['h', 'v'])) { const x = d === 'h' ? gx - i : gx, y = d === 'h' ? gy : gy - i; if (passt(w, x, y, d)) { o = { x, y, d }; break; } }
        if (o) break;
      }
      if (!o) continue;
      p.push({ w, q, ...o });
      [...w].forEach((c, i) => G.set(o.d === 'h' ? `${o.x + i},${o.y}` : `${o.x},${o.y + i}`, c));
      const xs = [...G.keys()].map((k) => +k.split(',')[0]), ys = [...G.keys()].map((k) => +k.split(',')[1]);
      if (Math.max(...xs) - Math.min(...xs) > 17 || Math.max(...ys) - Math.min(...ys) > 14) { p.length = 0; break; }
    }
    if (p.length > best.p.length) best.p = p;
  }
  const x0 = Math.min(...best.p.map((o) => o.x)), y0 = Math.min(...best.p.map((o) => o.y));
  return best.p.map((o) => ({ ...o, x: o.x - x0, y: o.y - y0 }));
}
function kreuzwort(rg) {
  const thema = rg.pick(Object.keys(WOERTER)), P = lege(rg, WOERTER[thema], rg.int(6, 9));
  const art = rg.pick(['aussen', 'aussen', 'innen', 'innen', 'schwarz']); // Nummern neben dem Gitter, klein in der Zelle, dunkles Gitter
  const mm = rg.pick([7, 7.5, 8, 9]), rand = rg.pick(['0.6pt solid #333', '1pt solid #111', '1.4pt solid #111', '0.7pt solid #777']);
  // Nummern: innen in Lesereihenfolge (gleicher Start = gleiche Nummer), außen gemischt
  const lese = [...P].sort((a, b) => a.y - b.y || a.x - b.x);
  let num = 0;
  if (art === 'aussen') { const buch = rg.f() < 0.6; rg.mix(P).forEach((o, i) => (o.n = buch ? 'abcdefghijkl'[i] : String(i + 1))); } else lese.forEach((o, i) => { if (!i || o.x !== lese[i - 1].x || o.y !== lese[i - 1].y) num++; o.n = String(num); });
  const Z = new Map();
  for (const o of P) [...o.w].forEach((c, i) => { const x = o.d === 'h' ? o.x + i : o.x, y = o.d === 'h' ? o.y : o.y + i, k = `${x},${y}`; if (!Z.has(k)) Z.set(k, { x, y, c }); if (!i && art !== 'aussen') Z.get(k).n = o.n; });
  const W = Math.max(...[...Z.values()].map((z) => z.x)) + 1, H = Math.max(...[...Z.values()].map((z) => z.y)) + 1;
  const zellen = [...Z.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const klammer = rg.pick([')', '.', '']);
  let g = `<div data-field="K" style="position:relative;width:${W * mm}mm;height:${H * mm}mm;margin:${art === 'aussen' ? 9 : 3}mm auto 4mm;${art === 'schwarz' ? 'background:#222;' : ''}">`;
  for (const z of zellen) g += `<div data-blank="K" style="position:absolute;box-sizing:border-box;left:${z.x * mm}mm;top:${z.y * mm}mm;width:calc(${mm}mm + 1pt);height:calc(${mm}mm + 1pt);border:${rand};${art === 'schwarz' ? 'background:#fff;' : ''}"></div>${z.n ? `<span style="position:absolute;left:${z.x * mm + 0.7}mm;top:${z.y * mm + 0.4}mm;font-size:6pt;line-height:6pt">${z.n}</span>` : ''}`;
  if (art === 'aussen') for (const o of P) g += `<b style="position:absolute;font-size:10pt;line-height:12pt;${o.d === 'h' ? `right:${(W - o.x) * mm + 1.2}mm;top:${o.y * mm + mm / 2 - 2.1}mm` : `left:${o.x * mm + mm / 2 - 1.8}mm;top:${o.y * mm - 5}mm`}">${o.n}${klammer || ')'}</b>`;
  g += '</div>';
  const nach = (l) => [...l].sort((a, b) => (/\d/.test(a.n) ? a.n - b.n : a.n < b.n ? -1 : 1));
  const h = nach(P.filter((o) => o.d === 'h')), v = nach(P.filter((o) => o.d === 'v'));
  const frage = (o) => `<p style="font-size:10.5pt"><b>${o.n}${klammer || '.'}</b> ${o.q}</p>`;
  const fragen = art === 'aussen' ? nach(P).map(frage).join('') : `<div style="display:flex;gap:8mm"><div style="flex:1"><p><b>Waagerecht</b></p>${h.map(frage).join('')}</div><div style="flex:1"><p><b>Senkrecht</b></p>${v.map(frage).join('')}</div></div>`;
  const gross = rg.f() < 0.5, wort = (o) => (gross ? o.w : o.w[0] + o.w.slice(1).toLowerCase());
  const zeile = art === 'aussen' ? rg.pick([(o) => `${o.n}) ${wort(o)}`, (o) => `**${o.n})** ${wort(o)}`, (o) => `${o.n}) ${wort(o)}`]) : rg.pick([(o) => `${o.n}. ${wort(o)}`, (o) => `**${o.n}.** ${wort(o)}`, (o) => `- ${o.n}: ${wort(o)}`]);
  const answer = art === 'aussen' ? `${rg.pick(['', 'Lösung Kreuzworträtsel:\n\n'])}${nach(P).map(zeile).join('\n')}` : rg.pick([`**Waagerecht**\n${h.map(zeile).join('\n')}\n\n**Senkrecht**\n${v.map(zeile).join('\n')}`, `Waagerecht:\n${h.map(zeile).join('\n')}\n\nSenkrecht:\n${v.map(zeile).join('\n')}\n\nViel Erfolg!`]);
  return { html: seite(`<h1>Kreuzworträtsel: ${thema === 'Koerper' ? 'Unser Körper' : thema}</h1>${rg.f() < 0.5 ? fragen + g : g + fragen}`), answer, keys: { K: zellen.map((z) => z.c) } };
}

// ---------------------------------------------------------------- Brüche
const ggt = (a, b) => (b ? ggt(b, a % b) : Math.abs(a));
const br = (z, n) => { const g = ggt(z, n); return [z / g, n / g]; };
const txt = ([z, n]) => (n === 1 ? String(z) : z > n ? `${Math.floor(z / n)} ${z % n}/${n}` : `${z}/${n}`);
const stapel = (z, n, eng) => `<span style="display:inline-block;vertical-align:middle;text-align:center;font-size:${eng ? 8.5 : 10.5}pt;line-height:1.12;margin:0 0.6mm"><span style="display:block;border-bottom:0.7pt solid #151515;padding:0 0.5mm">${z}</span><span style="display:block">${n}</span></span>`;
function aufgabe(rg, art) {
  if (art === 'kuerzen') { const n = rg.int(3, 9), z = rg.int(1, n - 1), f = rg.int(2, 12), e = br(z, n); return { q: [[z * f, n * f]], op: [], a: txt(e), l: `${z * f}/${n * f}` }; }
  const N = [2, 3, 4, 5, 6, 8, 9, 10, 12], n1 = rg.pick(N), n2 = rg.pick(N), z1 = rg.int(1, n1 - 1), z2 = rg.int(1, n2 - 1), g1 = art === 'gemischt' ? rg.int(1, 5) : 0, g2 = art === 'gemischt' ? rg.int(1, 3) : 0;
  const op = rg.pick(art === 'mal' ? ['·', ':'] : ['+', '+', '−']);
  let A = [z1 + g1 * n1, n1], B = [z2 + g2 * n2, n2], ga = g1, gb = g2, za = z1, zb = z2;
  if (op === '−' && A[0] * B[1] <= B[0] * A[1]) { [A, B] = [B, A]; [ga, gb] = [gb, ga]; [za, zb] = [zb, za]; }
  const e = op === '+' ? br(A[0] * B[1] + B[0] * A[1], A[1] * B[1]) : op === '−' ? br(A[0] * B[1] - B[0] * A[1], A[1] * B[1]) : op === '·' ? br(A[0] * B[0], A[1] * B[1]) : br(A[0] * B[1], A[1] * B[0]);
  if (!e[0]) return aufgabe(rg, art);
  const t = (g, z, n) => `${g ? `${g} ` : ''}${z}/${n}`;
  return { q: [[za, A[1], ga], [zb, B[1], gb]], op, a: txt(e), l: `${t(ga, za, A[1])} ${op} ${t(gb, zb, B[1])}` };
}
function brueche(rg) {
  const nT = rg.int(1, 3), K = {}, teile = [];
  let body = `<h1>${rg.pick(['Bruchrechnung', 'Brüche – Übungsblatt', 'Test: Brüche'])}</h1>`;
  const stil = rg.int(0, 3), mitRechnung = rg.f() < 0.4, eng = rg.f() < 0.35, nummer = rg.pick([(n) => `Aufgabe ${n}:`, (n) => `${n}.`, (n) => `Aufgabe ${n}`]);
  for (let t = 1; t <= nT; t++) {
    const art = rg.pick(['plus', 'plus', 'gemischt', 'mal', 'kuerzen']), sp = rg.pick(art === 'kuerzen' ? [2, 3] : [1, 2, 2, 3]), n = Math.min(sp === 1 ? rg.int(3, 5) : sp * rg.int(2, 3), 9);
    const spalten = sp > 1 && rg.f() < 0.3; // a) b) c) untereinander statt nebeneinander
    const linie = rg.pick([0, 1, 1]), hoehe = rg.pick([11, 13, 15]);
    const it = Array.from({ length: n }, () => aufgabe(rg, art));
    K[t] = it.map((o) => o.a);
    body += `<p class="q" style="margin-top:4mm"><b>${nummer(t)}</b> ${rg.pick(art === 'kuerzen' ? ['Kürze so weit wie möglich.'] : ['Berechne und kürze.', 'Berechne.', 'Rechne aus. Kürze, wenn möglich.'])}</p>`;
    const zelle = (o, i) => `<div style="display:flex;align-items:center;height:${hoehe}mm;padding-left:${i == null ? 0 : 3}mm"><span style="width:7mm">${'abcdefghi'[i]})</span>${o.q.map(([z, nn, g], j) => `${j ? `<span style="margin:0 1mm">${o.op}</span>` : ''}${g ? `<span>${g}</span>` : ''}${stapel(z, nn, eng)}`).join('')}<span style="margin:0 1.2mm">=</span><span data-blank="${t}" style="display:inline-block;${sp === 1 ? 'flex:1' : `width:${sp === 2 ? 34 : 18}mm`};height:4.5mm;${linie ? 'border-bottom:0.7pt solid #444;' : ''}"></span></div>`;
    const Z = it.map(zelle), je = Math.ceil(n / sp);
    const ordnung = spalten ? Array.from({ length: sp }, (_, c) => Z.slice(c * je, (c + 1) * je).join('')) : Array.from({ length: sp }, (_, c) => Z.filter((_, i) => i % sp === c).join(''));
    // (data-blank in der Reihenfolge a), b), c) – bei „nebeneinander“ steht sie im HTML spaltenweise)
    if (!spalten && sp > 1) K[t] = Array.from({ length: sp }, (_, c) => it.filter((_, i) => i % sp === c).map((o) => o.a)).flat();
    body += `<div data-field="${t}" style="display:flex;gap:4mm">${ordnung.map((h) => `<div style="flex:1">${h}</div>`).join('')}</div>`;
    const wert = (o) => (mitRechnung ? `${o.l} = ${o.a}` : o.a);
    teile.push({ t, z: it.map((o, i) => `${'abcdefghi'[i]}) ${wert(o)}`).join('\n') });
  }
  const kopf = [(t) => `Aufgabe ${t}:`, (t) => `**Aufgabe ${t}**`, (t) => `### Aufgabe ${t}`, (t) => `${t}.`][stil];
  return { html: seite(body), answer: `${stil === 1 ? 'Hier sind die Lösungen:\n\n' : ''}${teile.map((o) => `${kopf(o.t)}\n${o.z}`).join('\n\n')}`, keys: K };
}
const reihe = (pre, s0) => [...Array.from({ length: 20 }, (_, i) => ({ name: `${pre}kreuz-${i + 1}`, ...kreuzwort(rng(s0 + 37 * i)) })), ...Array.from({ length: 24 }, (_, i) => ({ name: `${pre}bruch-${i + 1}`, ...brueche(rng(s0 + 5000 + 53 * i)) }))];
export const SHEETS5 = reihe('', 91000);
export const SHEETS6 = reihe('hold-', 660013);
