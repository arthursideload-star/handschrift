// Mehrere Blätter auf einmal (zwei Fotos im Chat): Welche Antworten gehören auf welches Blatt?
// Die KI trennt sie mit Zeilen wie „=== 2: Überschrift des Blatts ===“ (Vorgabe in scripts/chat-arbeitsblatt.mjs). Reine Rechnung ohne DOM.

const MARK = /^[\s#*>]*={2,}\s*(?:(?:bild|blatt|arbeitsblatt|seite|datei|picture|image|worksheet|sheet|page|file)\s*)?(\d{1,2})\s*(?:[:.)–—-]\s*(.*?))?\s*(?:={2,}[\s*]*)?$/i;

/** Text an den Trennzeilen teilen → [{ nr, head, text }]; ohne Trennzeilen ein Teil mit nr 0. Text vor der ersten Trennzeile fällt weg, wenn er leer ist. */
export function splitAnswers(raw) {
  const parts = [{ nr: 0, head: '', lines: [] }];
  for (const line of String(raw || '').replace(/\r/g, '').split('\n')) {
    const m = MARK.exec(line);
    if (m) parts.push({ nr: Number(m[1]), head: (m[2] || '').trim(), lines: [] });
    else parts[parts.length - 1].lines.push(line);
  }
  return parts.map((p) => ({ nr: p.nr, head: p.head, text: p.lines.join('\n').trim() })).filter((p) => p.text || p.nr);
}

const tokens = (s) => new Set(String(s || '').toLowerCase().normalize('NFC').match(/\p{L}{4,}/gu) || []);

/** Alle Reihenfolgen von 0 … n−1 */
function orders(n) {
  if (n < 2) return [Array.from({ length: n }, (_, i) => i)];
  return orders(n - 1).flatMap((o) => Array.from({ length: n }, (_, i) => [...o.slice(0, i), n - 1, ...o.slice(i)]));
}

/**
 * Antworten auf die Blätter verteilen. Normal gilt die Nummer; nur wenn der gedruckte Text klar für eine andere Reihenfolge spricht
 * (von Hand in anderer Reihenfolge ausgewählt), wird getauscht.
 * @param printed gedruckter Text je Blatt
 * @returns {string[] | null} Antworten je Blatt; null = keine Trennzeilen, alles gehört zusammen
 */
export function assignAnswers(raw, printed) {
  const parts = splitAnswers(raw), n = printed.length;
  if (!parts.some((p) => p.nr)) return null;
  const pages = printed.map(tokens);
  const words = parts.map((p) => tokens(`${p.head}\n${p.text}`));
  // Wörter, die in allen Teilen vorkommen, unterscheiden nichts
  const own = words.map((w, i) => new Set([...w].filter((t) => !words.every((o, k) => k === i || o.has(t)))));
  const score = (i, k) => (own[i].size ? [...own[i]].filter((t) => pages[k].has(t)).length / own[i].size : 0);
  const best = (i) => pages.map((_, k) => score(i, k)).reduce((b, v, k, a) => (v > a[b] ? k : b), 0);
  const out = printed.map(() => []);
  const fixed = parts.map((p) => (p.nr >= 1 && p.nr <= n ? p.nr - 1 : -1));
  let to = fixed;
  if (parts.length === n && n > 1 && n <= 4 && new Set(fixed).size === n && !fixed.includes(-1)) {
    const sum = (o) => o.reduce((a, k, i) => a + score(i, k), 0);
    const top = orders(n).sort((a, b) => sum(b) - sum(a))[0];
    if (sum(top) > sum(fixed) * 1.5 + 0.1 * n) to = top;
  }
  parts.forEach((p, i) => out[to[i] < 0 ? (p.nr ? best(i) : 0) : to[i]].push(p.text));
  return out.map((l) => l.filter(Boolean).join('\n\n'));
}

/** Seiten gerecht verteilen: jede Datei bekommt reihum eine Seite, bis der Platz voll ist → Seiten je Datei */
export function shareRoom(pages, max) {
  const out = pages.map(() => 0);
  for (let left = max, more = true; left > 0 && more;) {
    more = false;
    pages.forEach((n, i) => left > 0 && out[i] < n && (out[i]++, left--, (more = true)));
  }
  return out;
}
