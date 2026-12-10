// Alles, was Zack sagt – an einer Stelle, damit sich Ton und Wortlaut leicht ändern lassen.
// Ton laut MASKOTTCHEN.md: kurz, einfache Sätze, gern drei hintereinander, kein Fachchinesisch. Höchstens zwei Sätze je Blase.
// Mehrere Varianten in einer Liste: Zack nimmt reihum die nächste.

export const T = {
  // Erstes Mal nach der Anmeldung (einmal pro Gerät)
  intro: 'Hi, ich bin Zack. Ich bleib hier unten. Tipp mich an, wenn du was wissen willst.',
  back: 'Da bin ich wieder.',

  // Tipps beim Antippen, je Bereich der Reihe nach. Der erste Tipp kommt auch beim ersten Besuch des Bereichs.
  tips: {
    write: [
      'Tipp einen Text ein. Ich mach Handschrift draus.',
      'Mehr Unordentlichkeit sieht echter aus. Probier’s.',
      '„Neu würfeln“ schreibt alles noch mal. Jedes Mal ein bisschen anders.',
      'Text aus ChatGPT? Einfügen. Die Sternchen nehme ich raus.',
      'GoodNotes-Knopf: jeder Strich einzeln radierbar. Gummi wird neidisch.',
      'Foto von Tafel oder Heft? Knopf mit der Kamera. Du prüfst, dann schreib ich’s ab.',
    ],
    worksheet: [
      'Blatt laden, Lösung einfügen. Jede Antwort landet im richtigen Feld.',
      'Sitzt eine Antwort schief? Antippen, ziehen, fertig.',
      'Foto vom Blatt: gerade von oben, gutes Licht. Mehr brauch ich nicht.',
      'Vor jeder Antwort die Nummer: 1., 2., 3a). Sonst muss ich raten.',
    ],
    timeline: [
      'Eine Zeile pro Ereignis. Datum, Doppelpunkt, Ereignis.',
      'Waagerecht oder senkrecht? Such ich mir aus. Oder du.',
      'Bunt an: Daten und Punkte in Farbe.',
    ],
    mindmap: [
      'Erste Zeile ist die Mitte. Darunter jeder Ast mit einem Strich.',
      'Eingerückt heißt Unterpunkt.',
      'Bunt an, und jeder Ast kriegt seine Farbe.',
    ],
    table: [
      'Zellen mit | trennen. Tabellen aus ChatGPT gehen direkt.',
      'Die erste Zeile ist die Kopfzeile. Die unterstreiche ich doppelt.',
    ],
    font: [
      'Jeden Buchstaben dreimal. Danach geht’s von allein weiter.',
      'Schreibschrift: nur die Buchstaben, mit An- und Abstrich. Ziffern nehme ich aus der Druckschrift.',
      'Dauert ein paar Minuten. Danach ist die Schrift auf jedem iPad da.',
      'Rechts siehst du, was noch fehlt.',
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
  tickle: ['Hihi! Nicht an der Spitze!', 'Aua. Die Spitze!', 'Hey! Ich bin frisch gespitzt.'],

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

/** Reihum die nächste Variante aus einer Liste (Zähler pro Liste). */
const counters = new WeakMap();
export function next(list) {
  const i = counters.get(list) || 0;
  counters.set(list, i + 1);
  return list[i % list.length];
}
