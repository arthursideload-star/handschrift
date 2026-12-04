// Arbeitsblatt-Modus, reine Logik (ohne Browser, deshalb testbar):
//  1. Textzeilen eines Blattes zusammensetzen (aus PDF-Text oder Foto-Erkennung)
//  2. Aufgabennummern auf dem Blatt finden ("1.", "Aufgabe 2", "3a)" …)
//  3. Freien Platz unter jeder Aufgabe berechnen (und vorhandene Schreiblinien erkennen)
//  4. Die ChatGPT-Antwort in Antworten je Aufgabe zerlegen und zuordnen
//  5. Jede Antwort mit der eigenen Handschrift in ihren Platz setzen (layoutText)
//
// Einheiten: Zeilen/Regionen in pt (PDF-Punkte, y wächst nach unten, Ursprung oben links),
// Ergebnis-Striche in mm.

import { layoutText } from './layout.js';
import { normalizeText } from './charset.js';
import { bbox } from './geom.js';

export const PT_MM = 72 / 25.4;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

// ------------------------------------------------------------------ 1. Zeilen
/** items: [{ str, x0, y0, x1, y1 }] (pt, oben links) → Zeilen in Lesereihenfolge */
export function groupLines(items) {
  const its = items
    .filter((i) => i.str && i.str.trim() && Number.isFinite(i.x0) && Number.isFinite(i.y0))
    .map((i) => ({ ...i, h: Math.max(1, i.y1 - i.y0), cy: (i.y0 + i.y1) / 2 }))
    .sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  const rows = [];
  for (const it of its) {
    const row = rows.find((r) => Math.abs(r.cy - it.cy) < 0.5 * Math.max(r.h, it.h));
    if (row) {
      row.items.push(it);
      row.cy = row.items.reduce((a, b) => a + b.cy, 0) / row.items.length;
      row.h = Math.max(row.h, it.h);
    } else rows.push({ items: [it], cy: it.cy, h: it.h });
  }
  const lines = rows.map((r) => {
    const parts = r.items.sort((a, b) => a.x0 - b.x0);
    let text = '';
    const spans = []; // Textposition je Teil, um x an einer Zeichenstelle zu finden
    let prev = null;
    for (const p of parts) {
      if (prev && p.x0 - prev.x1 > 0.18 * r.h && !/\s$/.test(text)) text += ' ';
      spans.push({ at: text.length, x0: p.x0 });
      text += p.str;
      prev = p;
    }
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      raw: text,
      spans,
      x0: Math.min(...parts.map((p) => p.x0)),
      x1: Math.max(...parts.map((p) => p.x1)),
      y0: Math.min(...parts.map((p) => p.y0)),
      y1: Math.max(...parts.map((p) => p.y1)),
      h: median(parts.map((p) => p.h)),
    };
  });
  return lines.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

/** x-Position im Zeilentext ab Zeichenstelle `off` (in line.raw) */
function xAtOffset(line, off) {
  let x = line.x0;
  for (const s of line.spans) if (s.at <= off) x = s.x0;
  // Zeichenstelle liegt mitten in einem Teil: grob nach Zeichenbreite
  const span = [...line.spans].reverse().find((s) => s.at <= off);
  if (span && off > span.at) {
    const next = line.spans.find((s) => s.at > span.at);
    const len = (next ? next.at : line.raw.length) - span.at;
    const x1 = next ? next.x0 : line.x1;
    x = span.x0 + ((x1 - span.x0) * (off - span.at)) / Math.max(1, len);
  }
  return x;
}

// ------------------------------------------------------------------ 2. Aufgaben finden
const WORD = '(?:Aufgabe|Aufg\\.?|Übung|Frage|Task|Nr\\.?)';
const RE_WORD = new RegExp(`^${WORD}\\s*(\\d{1,2})\\s*(?:([a-z])\\s*\\))?\\s*[:.)\\-–]?\\s*`, 'i');
const RE_NUM_SUB = /^(\d{1,2})\s*([a-z])\s*\)\s*/;
const RE_NUM = /^\(?(\d{1,2})\s*[.)]\s*(?=\S)/;
const RE_NUM_ONLY = /^(\d{1,2})\s*[.)]\s*$/;
const RE_SUB = /^\(?([a-z])\)\s*/;
const RE_WRITE_LINE = /^[\s_.·…\-–—=]{4,}$/;

export const isWriteLine = (t) => RE_WRITE_LINE.test(t) && /[_.\-–—·…=]{3,}/.test(t);

const MONTHS = '(?:Januar|Jänner|Februar|März|Maerz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Jan|Feb|Mär|Apr|Jun|Jul|Aug|Sept?|Okt|Nov|Dez)';
const RE_MONTH = new RegExp(`^${MONTHS}(?![A-Za-zäöüß])`, 'i');
/** „3. Mai 1789 …“: Tag + Monat ist keine Aufgabennummer. rest = Text hinter „3.“ */
export const isDayMonth = (rest) => RE_MONTH.test(String(rest || '').trim());
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20 };
const RE_ROMAN = /^\(?(XVIII|XVII|XIII|VIII|XIX|XIV|XVI|III|VII|XII|II|IV|VI|IX|XI|XV|XX|I|V|X)\s*[.)]\s*(?=\S)/;
const idOf = (main, sub, ns) => `${main}${sub || ''}${ns ? `@${ns}` : ''}`;
/** Grund-ID ohne Seiten-Namensraum ("1@2" → "1") */
export const baseId = (id) => String(id).split('@')[0];

/** Findet Aufgabenanfänge. pages: [{ lines }] → [{ id, main, sub, page, line, textX }] in Lesereihenfolge.
 *  Beginnt die Nummerierung auf einer späteren Seite neu bei 1, bekommen diese Aufgaben die ID „1@<Seite>“. */
export function detectAnchors(pages) {
  const anchors = [];
  let lastMain = 0;
  let lastSub = '';
  let ns = 0;
  pages.forEach((pg, pi) => {
    const pageW = pg.wPt || 595;
    let onPage = 0;
    pg.lines.forEach((line, li) => {
      const t = line.text;
      if (!t || isWriteLine(t)) return;
      if (line.x0 > pageW * 0.4) return; // Aufgabennummern stehen links
      let m, main = null, sub = '', len = 0, roman = false;
      if ((m = t.match(RE_WORD))) (main = +m[1]), (sub = m[2] ? m[2].toLowerCase() : ''), (len = m[0].length);
      else if ((m = t.match(RE_NUM_SUB))) (main = +m[1]), (sub = m[2]), (len = m[0].length);
      else if ((m = t.match(RE_NUM))) (main = +m[1]), (len = m[0].length);
      else if ((m = t.match(RE_NUM_ONLY))) (main = +m[1]), (len = m[0].length);
      else if ((m = t.match(RE_ROMAN))) (main = ROMAN[m[1]]), (len = m[0].length), (roman = true);
      if (main != null && !sub && !/^(?:Aufgabe|Aufg|Übung|Frage|Task|Nr)/i.test(t) && isDayMonth(t.slice(len))) main = null;
      // Nummerierung beginnt auf einer späteren Seite wieder bei 1
      if (main === 1 && !sub && pi > 0 && !onPage && lastMain >= 1 && anchors.length && anchors[anchors.length - 1].page < pi) {
        lastMain = 0;
        lastSub = '';
        ns = pi + 1;
      }
      const push = (mn, sb, textLen) => {
        onPage++;
        anchors.push({ id: idOf(mn, sb, ns), main: mn, sub: sb, ns, page: pi, line: li, textX: lineTextX(line, textLen) });
      };
      if (main != null && sub && main === lastMain && LETTERS.indexOf(sub) > LETTERS.indexOf(lastSub || '`')) {
        // „3a)“, „3b)“ nacheinander beschriftet
        lastSub = sub;
        push(main, sub, len);
        return;
      }
      if (main != null && (roman ? main === lastMain + 1 : main > lastMain && main <= lastMain + 2)) {
        lastMain = main;
        lastSub = sub;
        push(main, sub, len);
        return;
      }
      if (lastMain && (m = t.match(RE_SUB))) {
        const want = lastSub ? LETTERS[LETTERS.indexOf(lastSub) + 1] : 'a';
        if (m[1] === want) {
          lastSub = want;
          push(lastMain, want, m[0].length);
        }
      }
    });
  });
  return fillGaps(anchors, pages);
}

// Foto-Erkennung liest Ziffern manchmal falsch („4.“ statt „1.“, „l.“ statt „1.“). Steht in der Anker-Spalte
// eine Zeile wie „4. Wann begann …“ genau dort, wo laut Nummernfolge eine Aufgabe fehlt, wird sie mit der fehlenden
// Nummer ergänzt. Kandidaten: nur Ziffern oder typische Verwechslungen (O, I, l, |, S, B, Z, G) – keine Wörter wie „Es.“.
const CAND = '(?:\\d{1,2}|[OIl|SBZG]\\d?|\\d[OIl|SBZG])';
const RE_CAND = new RegExp(`^${CAND}\\s*[.)]\\s*\\S`);
const RE_CAND_LEN = new RegExp(`^${CAND}\\s*[.)]\\s*`);
function fillGaps(anchors, pages) {
  const mains = anchors.filter((a) => !a.sub);
  if (!mains.length) return anchors;
  const xs = mains.map((a) => pages[a.page].lines[a.line].x0).sort((p, q) => p - q);
  const colX = xs[Math.floor(xs.length / 2)];
  const have = new Set(anchors.map((a) => `${a.page}:${a.line}`));
  const pos = (pi, li) => pi * 1e5 + pages[pi].lines[li].y0;
  const cands = [];
  pages.forEach((pg, pi) =>
    pg.lines.forEach((l, li) => {
      if (have.has(`${pi}:${li}`) || isWriteLine(l.text) || !RE_CAND.test(l.text)) return;
      const len = (l.text.match(RE_CAND_LEN) || [''])[0].length;
      if (isDayMonth(l.text.slice(len))) return;
      if (Math.abs(l.x0 - colX) > Math.max(10, (pg.wPt || 595) * 0.02)) return;
      cands.push({ pi, li, at: pos(pi, li), len });
    }),
  );
  if (!cands.length) return anchors;
  const sorted = [...mains].sort((a, b) => pos(a.page, a.line) - pos(b.page, b.line));
  const added = [];
  for (let i = 0; i <= sorted.length; i++) {
    const lo = i ? pos(sorted[i - 1].page, sorted[i - 1].line) : -Infinity;
    const hi = i < sorted.length ? pos(sorted[i].page, sorted[i].line) : Infinity;
    const between = cands.filter((c) => c.at > lo && c.at < hi);
    const from = i ? sorted[i - 1].main + 1 : 1;
    const to = i < sorted.length ? sorted[i].main - 1 : from - 1; // hinter der letzten Aufgabe: nichts erraten
    if (between.length && between.length === to - from + 1) {
      const ns = (i < sorted.length ? sorted[i] : sorted[i - 1]).ns || 0;
      between.forEach((c, k) => {
        const line = pages[c.pi].lines[c.li];
        added.push({ id: idOf(from + k, '', ns), main: from + k, sub: '', ns, page: c.pi, line: c.li, textX: lineTextX(line, c.len) });
      });
    }
  }
  return [...anchors, ...added].sort((a, b) => pos(a.page, a.line) - pos(b.page, b.line));
}

function lineTextX(line, len) {
  // trimmed text offset → raw offset (führende Leerzeichen sind bereits abgeschnitten)
  const lead = line.raw.length - line.raw.trimStart().length;
  const x = xAtOffset(line, lead + len);
  return Math.max(x, line.x0 + 0.6 * line.h);
}

// ------------------------------------------------------------------ 3. Platz berechnen
/**
 * @param page  { wPt, hPt, lines, rules?: number[] (y der Linien im Blatt, pt) }
 * @param anchors Anker dieser Seite (Index in page.lines)
 * @returns [{ id, anchor, x, right, y0, y1, baselines, spacing, qBottom }]  (pt)
 */
export function computeRegions(page, anchors) {
  const { lines, wPt, hPt } = page;
  const isAnchorLine = new Set(anchors.map((a) => a.line));
  const bottomLimit = hPt - Math.max(18, hPt * 0.035);
  const textRight = Math.min(wPt - 14, Math.max(...lines.map((l) => l.x1), wPt * 0.7));
  const regions = [];
  for (const a of anchors) {
    const start = lines[a.line];
    let prev = start;
    let i = a.line + 1;
    const rulesText = [];
    // Frage: alle dicht folgenden Textzeilen (Schreiblinien aus Unterstrichen zählen nicht dazu)
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (isAnchorLine.has(i)) break;
      if (isWriteLine(l.text)) {
        rulesText.push(l.y1 - 0.18 * l.h); // Frage endet vor der Schreiblinie
        continue;
      }
      if (rulesText.length) break; // Text nach Schreiblinien gehört nicht mehr zur Frage
      if (l.y0 - prev.y1 > 0.8 * Math.max(prev.h, l.h)) break; // Lücke = Platz für die Antwort
      prev = l;
    }
    const qBottom = prev.y1;
    // Ende des freien Platzes: nächste Textzeile (keine Schreiblinie) oder Blattende
    let end = bottomLimit;
    for (let j = i; j < lines.length; j++) {
      if (isWriteLine(lines[j].text)) continue;
      if (lines[j].y0 > qBottom) {
        end = Math.min(end, lines[j].y0 - 3);
        break;
      }
    }
    const rules = [...rulesText, ...(page.rules || []).filter((y) => y > qBottom + 2 && y < end + 1)].sort((x, y) => x - y);
    // zusammenfallende Linien (Unterstrich + gezeichnete Linie) entfernen
    const baselines = rules.filter((y, k) => !k || y - rules[k - 1] > 4);
    const pitch = baselines.length > 1 ? median(baselines.slice(1).map((y, k) => y - baselines[k])) : null;
    regions.push({
      id: a.id,
      anchor: a,
      x: a.textX,
      right: Math.max(textRight, a.textX + 140),
      y0: qBottom,
      y1: Math.max(qBottom, end),
      qBottom,
      baselines: baselines.length ? baselines : null,
      spacing: pitch && pitch >= 11 && pitch <= 40 ? pitch : null,
    });
  }
  return regions;
}

// ------------------------------------------------------------------ 4. Antworten zerlegen
const stripMd = (s) =>
  s
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[-*•]\s+(?=(?:\d{1,2}\s*[.)]|[a-z]\)|\(?[a-z]\)|Aufgabe))/i, '');

/** Rest von `raw` hinter dem Präfix `prefix` (= Anfang der bereinigten Zeile); Markdown-Zeichen im Rest bleiben erhalten. */
function restAfter(raw, prefix) {
  let i = 0, j = 0;
  while (j < prefix.length && i < raw.length) {
    if (raw[i] === prefix[j]) j++;
    i++;
  }
  return raw.slice(i);
}

const A_WORD = new RegExp(`^\\s*${WORD}\\s*(\\d{1,2})\\s*(?:([a-z])\\s*\\))?\\s*[:.)\\-–]?\\s*`, 'i');
const A_NUM_SUB = /^\s*(\d{1,2})\s*([a-z])\s*\)\s*/;
const A_NUM = /^\s*\(?(\d{1,2})\s*[.):]\s+/;
const A_NUM_ONLY = /^\s*(\d{1,2})\s*[.):]\s*$/;
const A_ROMAN = /^\s*\(?(XVIII|XVII|XIII|VIII|XIX|XIV|XVI|III|VII|XII|II|IV|VI|IX|XI|XV|XX|I|V|X)\s*[.)]\s+(?=\S)/;
const A_SUB = /^\s*\(?([a-z])\)\s*/;

/** Eine „N.“-Zeile ohne Wort davor → { n, len, roman } oder null (Datum „3. Mai“ zählt nicht) */
function bareNumber(line) {
  let m;
  if ((m = line.match(A_NUM)) || (m = line.match(A_NUM_ONLY))) {
    if (isDayMonth(line.slice(m[0].length))) return null;
    return { n: +m[1], len: m[0].length, roman: false };
  }
  if ((m = line.match(A_ROMAN))) return { n: ROMAN[m[1]], len: m[0].length, roman: true };
  return null;
}

/**
 * Zerlegt die ChatGPT-Antwort. `known` (Menge der Aufgaben-IDs vom Blatt) verhindert, dass
 * nummerierte Listen *innerhalb* einer Antwort als neue Aufgaben gelesen werden: Eine einfache
 * „N.“-Zeile beginnt nur dann eine neue Antwort, wenn N die erwartete nächste Nummer ist (kein Neustart bei 1
 * mitten in einer offenen Antwort). Unbekannte Nummern bekommen einen eigenen Block (→ Hinweis in der UI).
 * `cycleEnd`: höchste Hauptnummer vor einem Neustart der Nummerierung auf einer späteren Seite (0 = kein Neustart).
 * `cycleCount`: Anzahl der Hauptaufgaben der späteren Seite (0 = unbekannt).
 * `stripMd`: false = Markdown-Zeichen (**, __, `) im Antworttext bleiben stehen (nur für die Erkennung der Nummern ignoriert).
 * @returns {{ id:string, text:string }[]}  id '0' = Text vor der ersten Aufgabe; Eigenschaft `hints` (nicht aufzählbar):
 *   { type:'restart'|'list', line, n } für mehrdeutige „1.“ nach einem Neustart-Kandidaten
 */
export function parseAnswers(raw, { known = null, cycleEnd = 0, cycleCount = 0, stripMd: doStrip = true } = {}) {
  const out = [];
  const hints = [];
  const allLines = String(raw || '').replace(/\r/g, '').split('\n');
  const plain = allLines.map(stripMd);
  let idx = 0;
  // Länge der aufsteigenden Nummernfolge 1,2,3 … ab Zeile i (für die Neustart-Entscheidung)
  const runFrom = (i) => {
    let last = 1, cnt = 1;
    for (let k = i + 1; k < plain.length; k++) {
      const bn = bareNumber(plain[k]);
      if (bn && !bn.roman && bn.n === last + 1) (cnt++, (last = bn.n));
    }
    return cnt;
  };
  const prevEndsColon = () => {
    if (!cur) return false;
    for (let k = cur.lines.length - 1; k >= 0; k--) if (cur.lines[k].trim()) return /:\s*$/.test(cur.lines[k]);
    return false;
  };
  let cur = null;
  let main = 0;
  let listLast = 0; // letzte Nummer einer Liste innerhalb der offenen Antwort (0 = keine Liste)
  const open = (id, first) => {
    cur = { id, lines: first ? [first] : [] };
    listLast = 0;
    out.push(cur);
  };
  const ok = (id, strong) => !known || strong || known.has(id);
  const opensBare = (b) => {
    const n = b.n;
    if (b.roman && cur && n !== main + 1) return false;
    if (listLast && n === listLast + 1) return false; // Fortsetzung der Liste
    if (!known) return !cur || n === main + 1 || !main;
    if (!cur) return known.has(String(n)) || n === 1;
    if (n === main + 1) return true; // erwartete nächste Aufgabe (fehlt sie auf dem Blatt: eigener Block + Hinweis)
    if (n === main + 2 && known.has(String(n)) && !listLast) return true; // eine Aufgabe übersprungen
    if (n === 1 && cycleEnd && main >= cycleEnd && known.has('1')) {
      // Neustart auf der nächsten Seite – oder nur eine Liste „1. 2. 3.“ am Ende der letzten Antwort?
      const run = runFrom(idx);
      const asList = prevEndsColon() || (cycleCount > 0 && run > cycleCount);
      hints.push({ type: asList ? 'list' : 'restart', line: plain[idx].trim(), n: main });
      return !asList;
    }
    return false; // Neustart bei 1 / kleinere Nummer: Liste innerhalb der Antwort
  };
  // Nutzt die Antwort Überschriften wie „Aufgabe 2“, sind einfache Nummern darunter Listen innerhalb der Antwort.
  const headed = /^[\s#*_>-]*(?:Aufgabe|Aufg\.?|Übung|Frage|Task)\s*\d/im.test(String(raw || ''));
  for (idx = 0; idx < allLines.length; idx++) {
    const line0 = allLines[idx];
    const line = plain[idx];
    // Inhalt hinter dem erkannten Anfang: bei ausgeschaltetem Markdown-Entfernen mit Original-Zeichen
    const rest = (len) => (doStrip ? line.slice(len) : restAfter(line0, line.slice(0, len))).trim();
    let m, b;
    if ((m = line.match(A_WORD)) && ok(m[2] ? `${m[1]}${m[2].toLowerCase()}` : m[1], true)) {
      main = +m[1];
      open(m[2] ? `${m[1]}${m[2].toLowerCase()}` : m[1], rest(m[0].length));
    } else if ((m = line.match(A_NUM_SUB)) && ok(`${m[1]}${m[2]}`, false)) {
      main = +m[1];
      open(`${m[1]}${m[2]}`, rest(m[0].length));
    } else if ((m = line.match(A_NUM_SUB)) && known && known.has(m[1]) && !known.has(`${m[1]}${m[2]}`)) {
      // „2a)“ ohne eigene Zeile auf dem Blatt (nur „2“): gehört zu Aufgabe 2, Teilbuchstabe bleibt im Text
      main = +m[1];
      const sub = `${m[2]}) ${rest(m[0].length)}`;
      if (cur && cur.id === m[1]) cur.lines.push(sub);
      else open(m[1], sub);
    } else if ((b = bareNumber(line)) && (!headed || /^\s*(#{1,6}\s|\*\*|__)/.test(line0) || A_NUM_ONLY.test(line)) && opensBare(b)) {
      main = b.n;
      open(String(b.n), rest(b.len));
    } else if (main && (m = line.match(A_SUB)) && (known ? known.has(`${main}${m[1]}`) : true)) {
      open(`${main}${m[1]}`, rest(m[0].length));
    } else {
      if (b && cur && !b.roman) listLast = b.n; // „1. Steuern“ innerhalb der Antwort: Liste merken
      if (!cur) {
        if (!line.trim()) continue;
        open('0', '');
      }
      cur.lines.push((doStrip ? line : line0).trimEnd());
    }
  }
  const res = out
    .map((b) => ({ id: b.id, text: b.lines.join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n') }))
    .filter((b) => b.text.trim());
  Object.defineProperty(res, 'hints', { value: hints, enumerable: false });
  return res;
}

/**
 * Ordnet Antworten den Aufgaben zu. → { placed: Map<id,text>, unmatched: {id,text,after}[], lastId }
 * `after` = Aufgabe, nach der der nicht passende Text stand (dort wird er angehängt).
 * Gibt es Aufgaben mit Seiten-Namensraum („1@2“), wandert eine zweite Antwort „1“ zur Aufgabe „1@2“.
 */
export function matchAnswers(answers, anchorIds) {
  const ids = new Set(anchorIds);
  const placed = new Map();
  const unmatched = [];
  const add = (id, text) => placed.set(id, placed.has(id) ? `${placed.get(id)}\n${text}` : text);
  const spaces = [...new Set(anchorIds.filter((x) => x.includes('@')).map((x) => x.split('@')[1]))].sort((p, q) => p - q);
  const cycles = [''].concat(spaces); // Namensräume in Reihenfolge
  let cyc = 0;
  const inCycle = (id, c) => (c ? `${id}@${cycles[c]}` : id);
  const resolve = (id) => {
    // Antwort-ID in der aktuellen Nummerierungsrunde suchen, sonst in einer früheren
    for (let c = cyc; c >= 0; c--) if (ids.has(inCycle(id, c))) return inCycle(id, c);
    return null;
  };
  let lastId = null;
  for (const a of answers) {
    if (a.id !== '0' && cyc < cycles.length - 1) {
      const r = resolve(a.id);
      if (r && placed.has(r) && ids.has(inCycle(a.id, cyc + 1))) cyc++; // Nummerierung beginnt neu
    }
    const direct = resolve(a.id);
    if (direct) {
      add(direct, a.text);
      lastId = direct;
      continue;
    }
    const mainId = a.id !== '0' ? resolve(a.id.replace(/[a-z]+$/, '')) : null;
    if (mainId && /[a-z]$/.test(a.id)) {
      add(mainId, `${a.id.slice(-1)}) ${a.text}`); // Teilantwort ohne eigene Zeile auf dem Blatt
      lastId = mainId;
      continue;
    }
    const firstSub = anchorIds.find((x) => baseId(x) !== a.id && baseId(x).replace(/[a-z]+$/, '') === a.id && (cyc ? x.endsWith(`@${cycles[cyc]}`) : !x.includes('@')));
    if (firstSub) {
      add(firstSub, a.text);
      lastId = firstSub;
      continue;
    }
    unmatched.push({ ...a, after: lastId });
  }
  return { placed, unmatched, lastId };
}

// ------------------------------------------------------------------ 5. Handschrift setzen
const FIT = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.45];

/**
 * Setzt `text` in eine Region (pt) und gibt Striche in mm (absolut auf der Seite) zurück.
 * o: { font, size (1 = 100 %), messiness, slant, letterSpacing, wordSpacing, seed, cursive, stripMd, pageHmm }
 */
export function layoutAnswer(region, text, o) {
  const clean = normalizeText(text, { stripMd: o.stripMd });
  if (!clean.trim()) return null;
  const mm = (v) => v / PT_MM;
  const baseSpacing = o.pageHmm * 0.026; // ca. 7,7 mm auf A4
  const hasRules = !!region.spacing;
  const x = mm(region.x), right = mm(region.right);
  const top = mm(region.y0), bottom = mm(region.y1);
  let best = null;
  for (const f of FIT) {
    const spacing = hasRules ? mm(region.spacing) : baseSpacing * Math.max(0.75, f);
    const cap = spacing * 0.62 * o.size * (hasRules ? f : 1);
    const first = hasRules ? mm(region.baselines[0]) - 0.7 : top + spacing * 0.9;
    const res = layoutText(clean, o.font, {
      page: { w: o.pageWmm, h: o.pageHmm },
      geo: { spacing, left: x, right, bottom: 1e9, firstBaseline: first },
      capHeight: cap,
      messiness: o.messiness,
      slant: o.slant,
      letterSpacing: o.letterSpacing,
      wordSpacing: o.wordSpacing,
      seed: o.seed + hashStr(region.id),
      cursive: o.cursive,
    });
    const used = first + (res.lines - 1) * spacing + spacing * 0.45; // unterste Zeile samt Unterlängen
    best = { res, spacing, first, used, f };
    if (used <= bottom + 0.5) break;
  }
  const strokes = best.res.pages.flatMap((p) => p.strokes);
  const bb = bbox(strokes);
  return { id: region.id, strokes, bb, missing: best.res.missing, overflow: best.used > bottom + 0.5, lines: best.res.lines, text: clean };
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 9973;
}

/** Fallback ohne erkannte Aufgaben: ab der ersten freien Stelle unter dem Text der Seite. */
export function fallbackRegion(page) {
  const last = page.lines.length ? Math.max(...page.lines.map((l) => l.y1)) : 40;
  const left = page.lines.length ? Math.min(...page.lines.map((l) => l.x0)) : 30;
  return {
    id: '0',
    anchor: null,
    x: left,
    right: Math.min(page.wPt - 14, Math.max(...page.lines.map((l) => l.x1), page.wPt * 0.75)),
    y0: Math.min(last + 8, page.hPt - 60),
    y1: page.hPt - Math.max(18, page.hPt * 0.035),
    qBottom: last,
    baselines: null,
    spacing: null,
  };
}

// ------------------------------------------------------------------ Schreiblinien im Bild
/**
 * Findet waagerechte Linien in einem Graustufenbild (z. B. Linien zum Schreiben).
 * @param gray Uint8Array (Breite*Höhe), 0 = schwarz  → y-Positionen in Bildpunkten
 */
export function findRulesInGray(gray, width, height, { minFrac = 0.28, dark = 150, maxThick = 6 } = {}) {
  const hits = [];
  for (let y = 0; y < height; y++) {
    let run = 0, best = 0, gap = 0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (gray[row + x] < dark) {
        run += 1 + gap;
        gap = 0;
        if (run > best) best = run;
      } else if (run && gap < 2) gap++;
      else (run = 0), (gap = 0);
    }
    if (best >= width * minFrac) hits.push(y);
  }
  const out = [];
  const flush = (a, b) => b - a + 1 <= maxThick && out.push((a + b) / 2); // dicke Flächen sind keine Linien
  let s = null, p = null;
  for (const y of hits) {
    if (s === null) s = p = y;
    else if (y - p <= 2) p = y;
    else (flush(s, p), (s = p = y));
  }
  if (s !== null) flush(s, p);
  return out;
}
