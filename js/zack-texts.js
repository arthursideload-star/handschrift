// Alles, was Zack sagt – an einer Stelle, damit sich Ton und Wortlaut leicht ändern lassen.
// Ton laut MASKOTTCHEN.md: kurz, einfache Sätze, gern drei hintereinander, kein Fachchinesisch. Höchstens zwei Sätze je Blase.
// Mehrere Varianten in einer Liste: Zack nimmt reihum die nächste.

export const T = {
  // Erstes Mal nach der Anmeldung (einmal pro Gerät)
  intro: 'Hi, ich bin Zack. Ich turne hier ein bisschen rum. Tipp mich an, wenn du was wissen willst.',
  back: 'Da bin ich wieder.',

  // Tipps beim Antippen, je Bereich der Reihe nach. Der erste Tipp kommt auch beim ersten Besuch des Bereichs.
  // Ein Eintrag ist Text oder { t: Text, at: 'Selektor' }: dann läuft Zack hin, zeigt darauf und kringelt es ein (kind: 'underline' unterstreicht).
  tips: {
    write: [
      { t: 'Tipp einen Text ein. Ich mach Handschrift draus.', at: '#text' },
      { t: 'Mehr Unordentlichkeit sieht echter aus. Probier’s.', at: '#set-mess', kind: 'underline' },
      { t: '„Neu würfeln“ schreibt alles noch mal. Jedes Mal ein bisschen anders.', at: '#reroll' },
      { t: 'Text aus ChatGPT? Einfügen. Die Sternchen nehme ich raus.', at: '#paste' },
      { t: 'GoodNotes-Knopf: jeder Strich einzeln radierbar. Gummi wird neidisch.', at: '#export-gn' },
      { t: 'Foto von Tafel oder Heft? Knopf mit der Kamera. Du prüfst, dann schreib ich’s ab.', at: '#photo-btn' },
    ],
    worksheet: [
      { t: 'Blatt laden, Lösung einfügen. Jede Antwort landet im richtigen Feld.', at: '#ws-drop' },
      { t: 'Sitzt eine Antwort schief? Antippen, ziehen, fertig.', at: '#ws-move' },
      { t: 'Foto vom Blatt: gerade von oben, gutes Licht. Mehr brauch ich nicht.', at: '#ws-load' },
      { t: 'Vor jeder Antwort die Nummer: 1., 2., 3a). Sonst muss ich raten.', at: '#ws-text', kind: 'underline' },
    ],
    timeline: [
      { t: 'Eine Zeile pro Ereignis. Datum, Doppelpunkt, Ereignis.', at: '#timeline-text' },
      'Waagerecht oder senkrecht? Such ich mir aus. Oder du.',
      'Bunt an: Daten und Punkte in Farbe.',
    ],
    mindmap: [
      { t: 'Erste Zeile ist die Mitte. Darunter jeder Ast mit einem Strich.', at: '#mindmap-text' },
      'Eingerückt heißt Unterpunkt.',
      'Bunt an, und jeder Ast kriegt seine Farbe.',
    ],
    table: [
      { t: 'Zellen mit | trennen. Tabellen aus ChatGPT gehen direkt.', at: '#table-text' },
      'Die erste Zeile ist die Kopfzeile. Die unterstreiche ich doppelt.',
    ],
    font: [
      { t: 'Jeden Buchstaben dreimal. Danach geht’s von allein weiter.', at: '#pad' },
      'Schreibschrift: nur die Buchstaben, mit An- und Abstrich. Ziffern nehme ich aus der Druckschrift.',
      'Dauert ein paar Minuten. Danach ist die Schrift auf jedem iPad da.',
      { t: 'Rechts siehst du, was noch fehlt.', at: '#font-progress' },
    ],
    gn: [
      'Eine Standard-Vorlage ist schon drin. Eigene brauchst du nur für andere Seitenformate.',
      'In GoodNotes: Neu, dann Importieren. Nicht „Seite hinzufügen“.',
      'Geht eine Datei nicht auf? Die Test-Dateien helfen beim Suchen.',
    ],
  },

  // Reaktionen
  noFont: 'Erst deine Schrift. Jeden Buchstaben dreimal, dann kann ich schreiben.',
  noCursive: 'Schreibschrift fehlt noch. Bis dahin nehme ich die Druckschrift.',
  missing: (list, n) =>
    n <= 8
      ? `Mir fehlen noch: ${list.join(' ')}. Zeichne sie, dann klappt’s.`
      : `Mir fehlen noch ${n} Zeichen, zum Beispiel ${list.slice(0, 6).join(' ')}. Zeichne sie, dann klappt’s.`,
  bigPaste: ['Oha. So viel Text? Läuft.', 'Das ist viel. Zack, kein Problem.'],
  markdownOn: 'Sternchen und Rauten? Räume ich weg.',
  markdownOff: 'Sternchen im Text? Schalt links „ChatGPT-Formatierung entfernen“ an.',
  solutionIn: 'Lösung ist da. Jetzt noch das Blatt.',
  name: 'ZACK! Das bin ich.',
  exported: {
    png: 'Zack, fertig. Das Bild ist da.',
    pdf: 'Zack, PDF fertig.',
    goodnotes: 'Radierbar. Jeder Strich einzeln. Gummi wird neidisch.',
  },
  progress: {
    first: 'Der erste Buchstabe. Weiter so.',
    half: 'Halbzeit. Läuft.',
    full: 'Alle Zeichen. Das ist jetzt deine Schrift.',
  },
  wake: ['Hm? … Ach, du. Gib mir den Text.', 'Bin wach. War nur kurz weg.'],
  wakeFont: 'Hm? Schon wach. Zeichne ein „a“, dann bin ich richtig da.',
  wakeDraw: ['*gähn* Du zeichnest? Dann bin ich wach.', 'Oh. Es geht los. Ich guck zu.', 'Mmh … ja, genau so. Weiter.'],
  wrote: ['Fertig. Alles von mir.', 'Zack. Geschrieben.', 'So. Wie von Hand.'],
  found: ['Erwischt!', 'Hihi. Du hast mich gefunden.', 'Ich hab mich nur kurz versteckt.', 'Huch! Das war ein gutes Versteck.'],
  tickle: ['Hihi! Nicht an der Spitze!', 'Aua. Die Spitze!', 'Hey! Ich bin frisch gespitzt.'],

  // Karo und Gummi (js/zack-friends.js): Karo ist die Ordentliche, freundlich und genau; Gummi ist der Trockene, sagt wenig und trifft meistens.
  friends: {
    karo: {
      say: ['Gerade Linien. Mein Hobby.', 'Kästchen sind eine Lebenseinstellung.', 'Zack rennt. Ich zähle die Kästchen.', 'Rand links, Rand rechts. Alles gerade.'],
      landing: ['Für jedes Papier ist Platz: liniert, kariert, gepunktet.', 'Ich bin kariert. Das sieht man.', 'Ordentlich sieht gut aus. Auch von Hand.'],
      ws: ['Blatt rein. Ich halte es schön gerade.', 'Aufgabe für Aufgabe. Ordentlich.', 'Ohne Blatt kein Kästchen. Nur Mut.'],
      paper: ['Kariert? Mein Fachgebiet.', 'Kariert. Da fühle ich mich zu Hause.'],
    },
    gummi: {
      say: ['Hm.', 'Ich radiere. Du schreibst. So war das abgemacht.', 'Zack macht den Lärm. Ich mache sauber.', 'Fehler gibt es nicht. Gab es.'],
      landing: ['Radierbar. Das ist mein Revier.', 'Exportieren, radieren, weiter.', 'Ich sag nichts. Ich radiere.'],
      gn: ['Jeder Strich einzeln radierbar. Ich hab Arbeit.', 'GoodNotes. Da bin ich in meinem Element.', 'Radierbar. Ich nehme es persönlich.'],
      exported: ['Neidisch? Nein. Ein bisschen.', 'Radierbar. Da komm ich ins Spiel.'],
      error: ['Passiert.', 'Ich wäre das gewesen. War ich nicht.'],
      nf: 'War ich nicht.',
    },
    label: {
      karo: 'Karo, das karierte Blatt. Antippen für einen Spruch.',
      gummi: 'Gummi, der Radiergummi. Antippen für einen Spruch.',
    },
  },

  // Knöpfe
  goFont: 'Meine Schrift →',
  off: 'Zack ausblenden',
  close: 'Sprechblase schließen',
  label: 'Zack, dein Stift. Antippen für einen Tipp.',
  footerOff: 'Zack ausblenden',
  footerOn: 'Zack zeigen',

  // Startseite und Anmeldung (js/zack-gate.js)
  gate: {
    hero: [
      'Text rein. Zack. Handschrift raus.',
      'Ich bin Zack. Ich schreibe, du lehnst dich zurück.',
      'Ja, ich bin ein Stift. Und?',
      'Kostenlos. Kein Abo. Zack.',
    ],
    blind: 'Ich guck nicht.',
    error: ['Nicht schlimm. Nochmal.', 'Hm. Das war es nicht.'],
    busy: 'Läuft.',
    ok: 'Zack, drin!',
    mail: 'Schau in dein Postfach.',
    label: 'Zack, dein Stift. Antippen für einen Spruch.',
    close: 'Sprechblase schließen',
  },
};

/** Text eines Tipps (Eintrag ist Text oder { t, at }). */
export const tipText = (item) => (typeof item === 'string' ? item : item?.t || '');

/** Reihum die nächste Variante aus einer Liste (Zähler pro Liste). */
const counters = new WeakMap();
export function next(list) {
  const i = counters.get(list) || 0;
  counters.set(list, i + 1);
  return list[i % list.length];
}
