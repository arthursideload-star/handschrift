// Echte Arbeitsblätter aus dem Netz (frei zugängliche Schul-/Verlags-PDFs). Je Eintrag: Quelldatei, Seiten, Antwortdatei.
// kind = was das Blatt besonders prüft (nur zur Orientierung im Bericht).
export const SOURCES = {
  '01-dass-das.pdf': 'https://www.ursulinen.at/wp-content/uploads/2020/03/2e_Arbeitsmaterial_gesamt_Teil3.pdf',
  '02-mathe-brueche.pdf': 'https://www.mathekurve.de/Aufgabensammlung_Bruchrechnung.pdf',
  '03-simple-past.pdf': 'https://englischtipps.com/wp-content/uploads/2017/09/the-simple-past3.pdf',
  '05-grossklein.pdf': 'https://berufsbildung.nrw.de/system/files/media/document/file/berufsbildung-schul-ausbildungserfolge-basistraininggrossschreibung.pdf',
  '06-bio-zelle.pdf': 'https://c.wgr.de/d/d5579721d735f47349fc78c44a3c9409f0b12e1f6d74a084a757f071b38281de.pdf/76586_LM_Natur%20Plus%209_Kap.%205.pdf',
  '07-physik-stromkreis.pdf': 'https://api.zebis.ch/sites/default/files/teaching_material/nt_8_mensch_und_technik_aufgabe1.pdf',
  '08-geo-weltkarte.pdf': 'https://asset.klett.de/assets/efe61cac/104254_s109.pdf',
  '09-mittelalter.pdf': 'https://cdn3.site-media.eu/images/document/4440791/LernwerkstattMittelalter.pdf',
  '10-wald.pdf': 'https://schulwiesel.com/wp-content/uploads/2020/10/Wald-1.-3.-Klasse.pdf',
  '12-wortbau.pdf': 'https://c.wgr.de/f/emailing/files/Klartext_BW_6_Aufbau_der_Woerter_10787.pdf',
};
export const SHEETS = [
  { name: 'dass-das', fach: 'Deutsch', src: '01-dass-das.pdf', pages: [1], kind: 'Lücken aus Unterstrichen im Satz' },
  { name: 'mal-mal', fach: 'Deutsch', src: '01-dass-das.pdf', pages: [4], kind: 'Lückentext, Regeltext, Lösung in Kasten' },
  { name: 'alle-zeiten', fach: 'Deutsch', src: '01-dass-das.pdf', pages: [5], kind: 'gepunktete Linien, Nummern fehlen' },
  { name: 'simple-past', fach: 'Englisch', src: '03-simple-past.pdf', pages: [1, 2], kind: 'Tabellen, Lücken, Fragen mit Linie' },
  { name: 'grossklein', fach: 'Deutsch', src: '05-grossklein.pdf', pages: [1, 2, 3], kind: 'Tabelle, Linien (Unterstriche), Wortliste' },
  { name: 'stromkreis', fach: 'Physik', src: '07-physik-stromkreis.pdf', pages: [2, 3, 5], kind: 'Lückentext mit …, Tabelle, große Kästen' },
  { name: 'weltkarte', fach: 'Erdkunde', src: '08-geo-weltkarte.pdf', pages: [1], kind: 'Karte beschriften, Lücken, Himmelsrichtungen' },
  { name: 'wortbau', fach: 'Deutsch', src: '12-wortbau.pdf', pages: [1], kind: 'Lücken in Wörtern, Pfeile, Zeichnungen' },
  { name: 'rechtschreib-tabelle', fach: 'Deutsch', src: '12-wortbau.pdf', pages: [3], kind: 'Tabelle mit Ankreuzspalten, Silbenbögen' },
  { name: 'bio-zelle-1', fach: 'Biologie', src: '06-bio-zelle.pdf', pages: [1], kind: 'Bild beschriften (Kästen), Ankreuzen' },
  { name: 'bio-zellatmung', fach: 'Biologie', src: '06-bio-zelle.pdf', pages: [11], kind: 'Linien für Antworten, Pfeil-Schemata' },
  { name: 'bio-mitose', fach: 'Biologie', src: '06-bio-zelle.pdf', pages: [15], kind: 'Lückentext, Zuordnung, Bilder' },
  { name: 'bio-krankheiten', fach: 'Biologie', src: '06-bio-zelle.pdf', pages: [25], kind: 'Lückentext, Stammbaum, Ankreuztabelle' },
  { name: 'wald-tiere', fach: 'Sachunterricht', src: '10-wald.pdf', pages: [15], kind: 'Grundschule, Lücken mit Wortkasten' },
  { name: 'wald-beeren', fach: 'Sachunterricht', src: '10-wald.pdf', pages: [25], kind: 'Grundschule, Linien neben Bildern' },
  { name: 'wald-test', fach: 'Sachunterricht', src: '10-wald.pdf', pages: [51, 52], kind: 'Grundschule, Test mit Linien' },
  { name: 'mittelalter-1', fach: 'Geschichte', src: '09-mittelalter.pdf', pages: [14], kind: 'Fragen mit Linien, Kreuzworträtsel, Bilder' },
  { name: 'brueche', fach: 'Mathe', src: '02-mathe-brueche.pdf', pages: [11], kind: 'nur freier Platz, Bruchzeichen, Spalten' },
];
