// Inhalte für das TikTok-Video „Sonntag, 21:47“ (siehe video/README.md): alles, was in die App eingegeben wird.
// Wird von video/aufnahme.mjs (Eingaben in die echte App) und video/buehne/ (Untertitel, Kapitel) gelesen.

/** Die Liste vom Anfang – wird in der App als Tafelbild-Notiz geschrieben. */
export const LISTE = [
  '# Bis morgen:',
  '1. Deutsch: Aufsatz ins Reine',
  '2. Bio: Mindmap Photosynthese',
  '3. Geschichte: Zeitstrahl',
  '4. Englisch: Vokabeln',
  '5. Mathe: Arbeitsblatt',
  '6. Tafelbild von Freitag (krank)',
  '7. Alles in GoodNotes',
].join('\n');

/** 1/7 – so kommt ein Text aus ChatGPT an (mit Sternchen). */
export const AUFSATZ = [
  '**Mein schönster Herbsttag**',
  '',
  'Letzten Samstag war ich mit meiner Familie im Wald. Die Blätter waren rot, gelb und orange, und unter unseren Füßen hat es geraschelt. Wir haben Kastanien gesammelt und mein kleiner Bruder hat einen riesigen Pilz gefunden. Zu Hause gab es heißen Kakao.',
].join('\n');

/** 2/7 – Stichpunkte für die Mindmap. */
export const MINDMAP = [
  'Photosynthese',
  '- Licht',
  '  - Sonne',
  '- Wasser',
  '  - Wurzeln',
  '- Kohlendioxid',
  '  - aus der Luft',
  '- Ergebnis',
  '  - Zucker',
  '  - Sauerstoff',
].join('\n');

/** 3/7 – Zeitstrahl. */
export const ZEITSTRAHL = {
  titel: 'Französische Revolution',
  text: [
    '1789: Sturm auf die Bastille',
    '1791: Erste Verfassung',
    '1793: Hinrichtung Ludwigs XVI.',
    '1799: Napoleon übernimmt die Macht',
    '1804: Napoleon wird Kaiser',
  ].join('\n'),
};

/** 4/7 – Vokabeltabelle, so wie ChatGPT sie liefert (Markdown-Tabelle). */
export const VOKABELN = {
  titel: 'Vokabeln Unit 3',
  text: [
    '| Englisch | Deutsch |',
    '|---|---|',
    '| to remember | sich erinnern |',
    '| weather | Wetter |',
    '| journey | Reise |',
    '| neighbour | Nachbar |',
    '| although | obwohl |',
    '| to borrow | (sich) ausleihen |',
  ].join('\n'),
};

/** 5/7 – Lösung zum Arbeitsblatt (video/inhalte/arbeitsblatt.html), wie aus ChatGPT kopiert. */
export const LOESUNG = [
  'Hier sind die Lösungen:',
  '',
  '**Aufgabe 1**',
  'a) 7/8',
  'b) 20',
  '',
  '**Aufgabe 2**',
  'a) Nenner',
  'b) über',
  '',
  '**Aufgabe 3**',
  '3/4',
  '',
  '**Aufgabe 4**',
  '25 % von 60 € sind 15 €. 60 € - 15 € = 45 €. Die Jacke kostet jetzt 45 €.',
].join('\n');

/** Kapitel: Kopfzeile (Nummer, Titel), Uhrzeit nach dem Haken, Zacks Satz und Pose. */
export const KAPITEL = [
  { id: 'start', chip: 'Sonntag', uhr: '21:47', satz: 'Gib mir die Liste.', pose: 'spaehen' },
  { id: 'vorher', chip: 'Vorher, einmal', uhr: '21:47', satz: 'Einmal deine Buchstaben, dann schreib ich.', pose: 'zeigen' },
  { id: 'aufsatz', nr: 1, chip: 'Deutsch: Aufsatz ins Reine', uhr: '21:49', satz: 'Text rein, zack, Handschrift raus.', pose: 'dash' },
  { id: 'mindmap', nr: 2, chip: 'Bio: Mindmap', uhr: '21:51', satz: 'Stichpunkte rein, Mindmap raus.', pose: 'zeigen' },
  { id: 'zeitstrahl', nr: 3, chip: 'Geschichte: Zeitstrahl', uhr: '21:53', satz: 'Jahreszahlen rein, Zeitstrahl raus.', pose: 'dash' },
  { id: 'vokabeln', nr: 4, chip: 'Englisch: Vokabeln', uhr: '21:55', satz: 'Auch Tabellen, direkt aus ChatGPT.', pose: 'zeigen' },
  { id: 'arbeitsblatt', nr: 5, chip: 'Mathe: Arbeitsblatt', uhr: '21:58', satz: 'Jede Antwort landet in ihrem Feld.', pose: 'hero' },
  { id: 'tafel', nr: 6, chip: 'Tafelbild von Freitag 🤒', uhr: '22:01', satz: 'Foto rein, ich schreib’s ab.', pose: 'zeigen' },
  { id: 'goodnotes', nr: 7, chip: 'Ab in GoodNotes', uhr: '22:03', satz: 'Radierbar, jeder Strich einzeln.', pose: 'hero' },
  { id: 'fertig', chip: 'Fertig', uhr: '22:03', satz: 'Zack, fertig.', pose: 'cool' },
  { id: 'ende', chip: '', uhr: '22:03', satz: '', pose: 'jubeln' },
];
