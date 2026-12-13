// Zeitplan des Videos „Sonntag, 21:47“: Szenen, Abläufe in den Szenen, Zacks Sätze, Haken, Übergänge, Geräusche.
// Reine Daten (ohne Browser), damit Bühne (video/buehne/buehne.mjs) und Ton (video/ton/ton.mjs) dieselben Zeiten nutzen.
import { KAPITEL } from '../inhalte/inhalte.mjs';

export const FPS = 30;
export const BREITE = 1080;
export const HOEHE = 1920;

// Szenen mit Anfang (Sekunden). Jede Szene endet, wo die nächste beginnt.
const START = { start: 0, vorher: 3.0, aufsatz: 7.0, mindmap: 12.2, zeitstrahl: 16.2, vokabeln: 20.2, arbeitsblatt: 24.2, tafel: 30.4, goodnotes: 36.4, fertig: 41.4, ende: 45.2 };
export const DAUER = 47.5;
export const SZENEN = KAPITEL.map((k, i, a) => ({ ...k, t0: START[k.id], t1: i + 1 < a.length ? START[a[i + 1].id] : DAUER }));
export const szeneBei = (t) => SZENEN.findLast((s) => t >= s.t0) || SZENEN[0];
export const szene = (id) => SZENEN.find((s) => s.id === id);

/**
 * Ablauf in jeder Szene, Zeiten relativ zum Szenenanfang (Sekunden). [a, b] = Zeitraum.
 * Gleich zu Beginn jeder Szene (außer der ersten) läuft noch die zweite Hälfte des Wischers.
 */
export const ABLAUF = {
  start: { liste: [0, 3.0] },
  vorher: { zeichnen: [0, 1.95], fortschritt: [1.95, 3.0], stufen: [1.95, 2.3, 2.65], schreibschrift: 3.0, tipp: 3.12 },
  aufsatz: { ui: [0, 1.35], kringel: 0.4, schreiben: [1.35, 3.35], kariert: 3.45, fueller: 3.9, unordentlich: 4.35 },
  mindmap: { ui: [0, 1.1], schreiben: [1.1, 2.5] },
  zeitstrahl: { ui: [0, 1.0], schreiben: [1.0, 2.05], senkrecht: 2.5 },
  vokabeln: { ui: [0, 1.1], schreiben: [1.1, 2.5], kringel: 2.65 },
  // Antworten 1a, 1b, 2a, 2b (nah), dann 3 und 4 (die lange Antwort auf den Linien)
  arbeitsblatt: { blatt: [0, 1.0], antworten: [1.0, 1.25, 1.5, 1.75, 2.4, 2.65], antwortDauer: 0.25, langDauer: 0.5, auswahl: 3.3, tipp: 3.5, ziehen: [3.9, 4.45], fertig: [4.45, 6.2] },
  tafel: { foto: [0, 1.15], blitz: 0.12, ecken: [1.15, 2.25], pruefen: [2.25, 2.85], schreiben: [2.85, 4.85], geraet: [1.25, 4.4] },
  goodnotes: { ui: [0, 1.55], kringel: 0.35, tipp: 1.15, seite: [1.55, 5.0], radieren: [2.05, 3.15] },
  fertig: { haken: [0.15, 0.35, 0.55, 0.75, 0.95, 1.15, 1.35], uhr: 1.75, text: 2.0 },
  ende: { knall: 0 },
};

/** Übergänge (Zickzack-Spur wischt über die Karte): Mitte = Szenenwechsel. */
export const WISCH = 0.46;
export const WISCHER = SZENEN.slice(1, -1).map((s) => s.t0); // vor dem Abspann kein Wischer, der kommt als Knall

/** Zacks Satz je Szene: Start relativ zum Szenenanfang. */
const SATZ_START = { start: 0.45, vorher: 0.3, aufsatz: 0.3, mindmap: 0.3, zeitstrahl: 0.3, vokabeln: 0.3, arbeitsblatt: 0.35, tafel: 0.35, goodnotes: 0.35, fertig: 0.45 };
/** Lesetempo ohne Stimme: etwa 0,075 s je Buchstabe, mindestens 0,2 s je Wort. */
export function woerter(text, t0) {
  let t = t0;
  return text.split(/\s+/).filter(Boolean).map((w) => {
    const d = Math.max(0.2, 0.075 * w.replace(/[^\p{L}\p{N}]/gu, '').length + 0.06);
    const o = { w, t0: t, t1: t + d };
    t += d;
    return o;
  });
}
export const SAETZE = SZENEN.filter((s) => s.satz).map((s) => {
  const t0 = s.t0 + (SATZ_START[s.id] ?? 0.3);
  const ws = woerter(s.satz, t0);
  return { szene: s.id, text: s.satz, t0, t1: Math.min(s.t1 - 0.1, ws[ws.length - 1].t1 + 1.0), woerter: ws };
});

/** Abhaken: Zeitpunkt (absolut), neue Uhrzeit, Fortschritt. */
const HAKEN_AB = { aufsatz: 4.85, mindmap: 3.55, zeitstrahl: 3.55, vokabeln: 3.55, arbeitsblatt: 5.75, tafel: 5.55, goodnotes: 4.55 };
export const HAKEN = SZENEN.filter((s) => s.nr).map((s) => ({ szene: s.id, nr: s.nr, t: s.t0 + HAKEN_AB[s.id], uhr: s.uhr }));

/**
 * Geräusche: { t, ton, laut (0–1), dauer?, stufe? } – erzeugt und gemischt in video/ton/ton.mjs.
 * stufe = Ton auf einer aufsteigenden Tonleiter (Haken 1 bis 7, die sieben Haken am Schluss, Fortschritt der Schrift).
 */
export function toene() {
  const c = [];
  const at = (id, lt) => szene(id).t0 + lt;
  const push = (t, ton, laut, extra = {}) => c.push({ t: +t.toFixed(3), ton, laut, ...extra });
  for (const t of WISCHER) push(t - WISCH / 2, 'wusch', 0.5, { dauer: WISCH });
  for (const h of HAKEN) push(h.t, 'haken', 0.75, { stufe: h.nr - 1 });
  // Zack spricht nicht (ohne Stimme): ein kleines „Plopp“, wenn sein Satz erscheint
  for (const s of SAETZE) push(s.t0, 'plopp', 0.35);
  // Schrift anlegen: Stift auf der Fläche, Fortschritt springt
  push(at('vorher', ABLAUF.vorher.zeichnen[0] + 0.1), 'kritzeln', 0.4, { dauer: ABLAUF.vorher.zeichnen[1] - 0.2 });
  ABLAUF.vorher.stufen.forEach((s, i) => push(at('vorher', s), 'tick', 0.5, { stufe: i }));
  push(at('vorher', ABLAUF.vorher.tipp), 'tipp', 0.6);
  // Schreiben (Strich für Strich)
  for (const id of ['aufsatz', 'mindmap', 'zeitstrahl', 'vokabeln', 'tafel']) {
    const [a, b] = ABLAUF[id].schreiben;
    push(at(id, a), 'kritzeln', 0.55, { dauer: b - a });
  }
  for (const k of ['kariert', 'fueller', 'unordentlich']) push(at('aufsatz', ABLAUF.aufsatz[k]), 'tipp', 0.6);
  push(at('zeitstrahl', ABLAUF.zeitstrahl.senkrecht), 'tipp', 0.6);
  // Arbeitsblatt: jede Antwort ein kurzes Kritzeln mit Plopp
  ABLAUF.arbeitsblatt.antworten.forEach((a, i, arr) => {
    const d = i === arr.length - 1 ? ABLAUF.arbeitsblatt.langDauer : ABLAUF.arbeitsblatt.antwortDauer;
    push(at('arbeitsblatt', a), 'kritzeln', 0.45, { dauer: d });
    push(at('arbeitsblatt', a + d), 'plopp', 0.4);
  });
  push(at('arbeitsblatt', ABLAUF.arbeitsblatt.tipp), 'tipp', 0.6);
  push(at('arbeitsblatt', ABLAUF.arbeitsblatt.ziehen[0]), 'zieh', 0.35, { dauer: ABLAUF.arbeitsblatt.ziehen[1] - ABLAUF.arbeitsblatt.ziehen[0] });
  // Tafel: Auslöser, Ecken
  push(at('tafel', ABLAUF.tafel.blitz), 'foto', 0.7);
  push(at('tafel', ABLAUF.tafel.ecken[0] + 0.1), 'tipp', 0.45);
  // GoodNotes: Tippen, Radieren
  push(at('goodnotes', ABLAUF.goodnotes.tipp), 'tipp', 0.7);
  push(at('goodnotes', ABLAUF.goodnotes.radieren[0]), 'radieren', 0.5, { dauer: ABLAUF.goodnotes.radieren[1] - ABLAUF.goodnotes.radieren[0] });
  // Auflösung: sieben Haken (Tonleiter hinauf), Uhr
  ABLAUF.fertig.haken.forEach((h, i) => push(at('fertig', h), 'tick', 0.55, { stufe: i }));
  push(at('fertig', ABLAUF.fertig.uhr), 'ding', 0.8);
  // Abspann: ZACK!
  push(at('ende', ABLAUF.ende.knall), 'zack', 1.0);
  return c.sort((a, b) => a.t - b.t);
}
