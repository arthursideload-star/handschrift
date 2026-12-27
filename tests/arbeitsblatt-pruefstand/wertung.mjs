// Bewertung eines Blatts gegen die Soll-Positionen aus dem HTML (von run.mjs und nachrechnen.mjs benutzt)
// genau der verlangte Text – davor darf nur ein Rechenweg stehen („8/30 = 4/15“)
const kurz = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const stimmt = (text, soll) => kurz(text) === kurz(soll) || kurz(text).endsWith(`= ${kurz(soll)}`);
export function score(gt, out, keys) {
  const res = [];
  const pts = (l) => {
    const p = [];
    for (const s of l.strokes) for (let i = 0; i < s.length; i += 3) p.push([s[i], s[i + 1]]);
    return p;
  };
  const inR = (p, r, pad = 0) => p[0] >= r.x0 - pad && p[0] <= r.x1 + pad && p[1] >= r.y0 - pad && p[1] <= r.y1 + pad;
  const ids = [...new Set(gt.fields.map((f) => f.id))];
  const layouts = out.layouts.map((l) => ({ ...l, pts: pts(l) }));
  // Überlappung mit gedrucktem Text/Bildern (alle Antworten)
  let overlapPts = 0, totalPts = 0;
  for (const l of layouts) for (const p of l.pts) {
    totalPts++;
    const hit = gt.text.some((r) => r.page === l.page && inR(p, { x0: r.x0 + 0.4, y0: r.y0 + 0.6, x1: r.x1 - 0.4, y1: r.y1 - 0.6 })) || gt.pics.some((r) => r.page === l.page && inR(p, r, -0.3));
    if (hit) overlapPts++;
  }
  for (const id of ids) {
    const fr = gt.fields.filter((f) => f.id === id);
    const isCloze = gt.blanks.some((b) => b.id === id);
    const isCell = fr.some((f) => f.cell);
    const key = keys && keys[id];
    const row = { id, kind: isCloze ? 'lücke' : isCell ? 'tabelle' : gt.wlines.some((w) => w.id === id) ? 'linie' : fr.length && gt.pics.length ? 'frei' : 'frei/kasten', ok: true, why: [] };
    // Layouts, deren Punkte überwiegend in diesem Feld liegen
    const mine = layouts.filter((l) => {
      const inside = l.pts.filter((p) => fr.some((r) => r.page === l.page && inR(p, r, 2))).length;
      return l.pts.length && inside / l.pts.length > 0.5;
    });
    const all = mine.flatMap((l) => l.pts.map((p) => ({ p, page: l.page })));
    if (!mine.length) {
      row.ok = false;
      row.why.push('keine Antwort im Feld');
    } else {
      const inside = all.filter(({ p, page }) => fr.some((r) => r.page === page && inR(p, r, 1.5))).length / all.length;
      row.inside = Math.round(inside * 100);
      if (inside < 0.97) (row.ok = false), row.why.push(`nur ${row.inside}% im Feld`);
      const txt = mine.map((l) => l.text).join(' ');
      if (key) {
        const ks = Array.isArray(key) ? key : [key];
        const miss = ks.filter((k) => !txt.toLowerCase().includes(k.toLowerCase()));
        if (miss.length) (row.ok = false), row.why.push(`falscher Text (fehlt: ${miss.join(', ')})`);
      }
      const caps = mine.map((l) => l.cap).filter(Boolean);
      if (caps.length) row.cap = +Math.min(...caps).toFixed(2);
      // Linien: Grundlinien auf den Linien
      const wl = gt.wlines.filter((w) => w.id === id);
      if (wl.length && !isCloze) {
        const rows = mine.flatMap((l) => (l.rows || []).map((r) => ({ ...r, page: l.page })));
        let worst = 0, off = 0;
        for (const r of rows) {
          const d = Math.min(...wl.filter((w) => w.page === r.page).map((w) => Math.abs(w.y - r.y)));
          worst = Math.max(worst, d);
          if (d > 1.2) off++;
        }
        row.lineErr = +worst.toFixed(2);
        row.rows = `${rows.length}/${wl.length}`;
        if (off) (row.ok = false), row.why.push(`${off} Zeile(n) nicht auf einer Linie (max ${row.lineErr} mm)`);
        const pitch = wl.length > 1 ? Math.abs(wl[1].y - wl[0].y) : 9;
        if (row.cap && row.cap > pitch * 0.68) (row.ok = false), row.why.push(`zu groß für die Linien (${row.cap} mm bei ${pitch.toFixed(1)} mm)`);
      }
      if (row.cap && (row.cap < 2.4 || row.cap > 6)) (row.ok = false), row.why.push(`Schriftgröße ${row.cap} mm`);
      if (mine.some((l) => l.overflow)) row.why.push('(Überlauf gemeldet)');
    }
    // Lücken: jede Lücke einzeln
    if (isCloze) {
      const bl = gt.blanks.filter((b) => b.id === id);
      const fill = Array.isArray(key) ? key : [];
      let good = 0;
      bl.forEach((b, i) => {
        const area = { x0: b.x0 - 3, x1: b.x1 + 3, y0: b.y - 8, y1: b.y + 2.5 };
        const cand = layouts.flatMap((l) => (l.pieces ? l.pieces.map((pc) => ({ page: l.page, text: pc.text, pts: pts(pc) })) : [l]));
        const here = cand.filter((l) => l.page === b.page && l.pts.length && l.pts.filter((p) => inR(p, area)).length / l.pts.length > 0.8);
        if (here.length === 1 && (!fill[i] || stimmt(here[0].text, fill[i]))) good++;
      });
      row.blanks = `${good}/${bl.length}`;
      if (good < bl.length) (row.ok = false), row.why.push(`Lücken richtig gefüllt: ${good}/${bl.length}`);
    }
    res.push(row);
  }
  // Ankreuzen
  const want = gt.boxes.filter((b) => b.id);
  if (gt.boxes.length) {
    let good = 0, bad = 0;
    for (const b of gt.boxes) {
      const cand = layouts.flatMap((l) => (l.pieces ? l.pieces.map((pc) => ({ page: l.page, pts: pts(pc) })) : [l]));
      const marked = cand.some((l) => l.page === b.page && l.pts.filter((p) => inR(p, b, 0.5)).length >= 6 && l.pts.every((p) => inR(p, b, 2.5)));
      if (marked && b.id) good++;
      if (marked && !b.id) bad++;
    }
    res.push({ id: 'X', kind: 'kreuz', ok: good === want.length && !bad, why: good === want.length && !bad ? [] : [`Kreuze richtig ${good}/${want.length}, falsch ${bad}`] });
  }
  return { rows: res, overlap: totalPts ? overlapPts / totalPts : 0 };
}
