# Echte Tafelfotos: Messung vorher / nachher

Stand: 7. Dezember 2026. **Vorher** = Code-Stand `29b4e6e` (Erkennung auf dem Gerät mit Tesseract). **Nachher** = dieser Stand, genau der Weg der App „Auf dem Gerät – kostenlos“: Tafel finden, entzerren, PaddleOCR PP-OCRv6 im Browser (Web Worker, ONNX Runtime Web), Tafel-Markup mit markierten unsicheren Stellen. Die KI über den Server (optional, kostenpflichtig) ist hier **nicht** gemessen.

Alle Zahlen stammen aus `results/*.json` und lassen sich nachrechnen (Befehle am Ende).

Die Abschnitte ab „Kurzfassung“ beschreiben die erste Runde (7. Dezember). Die zweite Runde steht direkt hier.

## Zweite Runde (11. Dezember 2026): zweiter Erkenner, zweite Zeilensuche, gemittelte Lesungen

**Vorher** = Ergebnis der ersten Runde (Code bis `4894d1a`: PaddleOCR „small“, eine Zeilensuche). **Nachher** = dieser Stand. Beide sind im Browser gemessen, genau auf dem Weg der App (`--engine app`). Neu ist der **Kontrollsatz** mit 21 weiteren Original-Kreidetafelfotos (`sources-neu.json`, Flickr/Wikimedia, freie Lizenzen). Übernommen wurde nur, was auf beiden Sätzen half.

| Lauf | CER Ø | CER über alle Zeichen | WER Ø | Zeilen gefunden | Wörter fehlend | erfunden (unmarkiert + markiert) | falsch (unmarkiert + markiert) | Spalten vermengt | Zeit Ø |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `nachher-app` (vorher, Entwicklungssatz, Ecken von Hand) | 25,2 % | 34,0 % | 55,2 % | 83 % | 201/738 | 8 + 43 | 27 + 84 | 12 | 3,4 s |
| `nachher3-app` | **15,4 %** | **22,5 %** | 44,6 % | 93 % | 104/738 | 10 + 11 | 21 + 91 | 14 | 11,7 s¹ |
| `nachher-app-auto` (vorher, Entwicklungssatz, Ecken automatisch) | 26,9 % | 37,8 % | 57,7 % | 77 % | 252/738 | 9 + 36 | 22 + 85 | 14 | 3,5 s |
| `nachher3-app-auto` | **18,7 %** | **27,6 %** | 47,6 % | 89 % | 161/738 | 9 + 18 | 15 + 90 | 13 | 11,0 s¹ |
| `vorher2-neu-app` (vorher, Kontrollsatz, Ecken von Hand) | 22,2 % | 27,1 % | 52,7 % | 84 % | 96/451 | 6 + 17 | 11 + 69 | 2 | 4,0 s¹ |
| `nachher3-neu-app` | **16,9 %** | **20,6 %** | 49,6 % | 89 % | 68/451 | 3 + 17 | 10 + 57 | 1 | 7,7 s¹ |
| `vorher2-neu-app-auto` (vorher, Kontrollsatz, Ecken automatisch) | 31,0 % | 31,2 % | 55,3 % | 81 % | 88/451 | 14 + 28 | 13 + 64 | 3 | 4,5 s¹ |
| `nachher3-neu-app-auto` | **28,1 %** | **25,5 %** | 53,0 % | 89 % | 67/451 | 16 + 19 | 8 + 64 | 2 | 8,4 s¹ |

¹ Vier Messläufe gleichzeitig auf vier Kernen. Allein gemessen (Kontrollsatz, Ecken von Hand): 7,5 s je Foto im Mittel, höchstens 23,5 s. Desktop-Prozessor, Chromium, WebAssembly mit einem Thread.

- **Zeichenfehler im Mittel:** Entwicklungssatz 25,2 → 15,4 % (−39 %) bzw. 26,9 → 18,7 % mit automatischen Ecken. Kontrollsatz 22,2 → 16,9 % (−24 %) bzw. 31,0 → 28,1 %.
- **Fehlende Wörter:** 201 → 104, 252 → 161, 96 → 68, 88 → 67.
- **Unmarkiert falsch oder erfunden** (die gefährlichen Fehler): 35 → 31, 31 → 24, 17 → 13, 27 → 24. Weniger, obwohl jetzt deutlich mehr Text gelesen wird. Mit automatischen Ecken sind im Kontrollsatz die unmarkiert erfundenen Wörter von 14 auf 16 gestiegen (die falsch gelesenen 13 → 8).
- **Das Ziel von 10 % Zeichenfehlern ist nicht erreicht.** Es fehlen 5,4 bis 18,1 Prozentpunkte. Woran es liegt, steht unter „Grenzen (zweite Runde)“.
- **Preis:** einmaliger Download 46 → 84 MB, Speicher beim Lesen ca. 0,5 → 0,8–0,85 GB (Node, ein Thread), etwa die doppelte bis dreifache Zeit (Kontrollsatz unter gleichen Bedingungen 4,0 → 7,7 s je Foto). Laufende Kosten entstehen weiterhin keine.

### Was geändert wurde

1. **Zweiter, genauerer Erkenner** (PP-OCRv6 „medium“). Er liest die Zeilen noch einmal, die der schnelle Erkenner mit weniger als 98 % mittlerer Sicherheit gelesen hat. Von der eigenen Seite kommt er mit float16-Gewichten (38 MB statt 77 MB, beim Laden wieder float32), in zwei Teile unter 25 MiB zerlegt. Ersatzquelle ist die Originaldatei von Hugging Face. Er startet erst nach Zeilensuche und erstem Lesen und wird nach jedem Foto freigegeben. Lädt oder startet er nicht, bleibt die erste Lesung, und der Prüfschritt weist darauf hin.
2. **Zweite Zeilensuche auf dem invertierten Bild** bei dunklen Tafeln. Je Bereich zählen die Fundstellen mit mehr sicher gelesenen Zeichen (`chooseRegions`).
3. **Zeilenbilder auf mindestens 320 px Breite aufgefüllt**, wie in PaddleOCR. Kurze Wörter und Einzelzeichen werden dadurch besser gelesen.
4. **Unleserlich statt geraten:** Wörter mit mittlerer Zeichensicherheit unter 50 % erscheinen als `[?]`.
5. **Hell/dunkel im gewählten Ausschnitt**, wenn die Ecken verschoben wurden (`darkForQuad`). Im Ausschnitt war die Bestimmung bei allen 39 Fotos richtig, aus dem ganzen Foto bei N15 falsch.
6. **Gemittelte Lesungen (diese Runde):** Die Ausgaben beider Erkenner werden Zeitschritt für Zeitschritt gemittelt, Gewicht 0,6 für den genaueren. Beide haben dieselbe Schrittweite (8 px) und dasselbe Wörterbuch. Es zählt also jedes Zeichen, das beide an dieser Stelle für möglich halten; ergänzt wird nichts. **Sicherung:** Ist die gemittelte Lesung kürzer als die Hälfte der längeren Einzellesung, sind Zeichen verloren gegangen (dasselbe Zeichen einen Zeitschritt versetzt, oder nur einer der beiden sieht etwas). Dann zählt die sicherere Einzellesung. Offline gemessen auf genau denselben Eingaben, Auswahl der sichereren Lesung → Mitteln: 17,0 → 15,4 % (Entwicklung, von Hand), 18,3 → 18,7 % (Entwicklung, automatisch), 18,3 → 16,8 % (Kontrolle, von Hand), 29,9 → 28,1 % (Kontrolle, automatisch).
7. **Markierung neu eingestellt:** Gemittelte Sicherheiten liegen dort niedriger, wo die Erkenner uneins sind. Die Schwelle für `[?Wort?]` ist deshalb neu gemessen: 70 statt 75, wenn der zweite Erkenner mitgelesen hat. Der Notweg mit nur dem schnellen Erkenner behält 75 (siehe Tabelle).

### Unsicher-Markierung bei gemittelten Lesungen

Je Fotosatz und Eckenwahl (Entwicklung von Hand / Entwicklung automatisch / Kontrolle von Hand / Kontrolle automatisch):

| Schwelle | richtige Wörter markiert | Fehler markiert (falsch + erfunden) | unmarkiert falsch + erfunden |
| --- | --- | --- | --- |
| erste Runde, 75 | 20 / 21 / 22 / 20 % | 78 / 80 / 83 / 77 % | 35 / 31 / 17 / 27 |
| 60 | 16 / 19 / 21 / 20 % | 64 / 68 / 76 / 64 % | 48 / 42 / 21 / 38 |
| **70 (gewählt)** | **30 / 32 / 35 / 32 %** | **77 / 82 / 85 / 78 %** | **31 / 24 / 13 / 24** |
| 75 | 33 / 34 / 37 / 35 % | 80 / 83 / 91 / 78 % | 27 / 23 / 8 / 24 |

Ehrlich gesagt: Bei gleich vielen markierten richtigen Wörtern sind die Markierungen mit Mitteln nicht treffsicherer als vorher. Der Gewinn des Mittelns liegt im Text selbst (weniger Zeichenfehler). Bei 60 blieben mehr Fehler unmarkiert als in der ersten Runde. Das galt auch für den Zwischenstand `69e44e1` (Auswahl der sichereren Lesung, Schwelle 75: im Kontrollsatz 33 statt 17 unmarkierte Fehler). Erst 70 liegt in allen vier Messungen unter der ersten Runde. Dafür wird etwa jedes dritte richtige Wort zur Prüfung markiert, nach dem Grundsatz „lieber eine Stelle mehr prüfen als einen Fehler übersehen“.

### Je Foto (Zeichenfehler, je Foto auf 100 % gedeckelt)

Entwicklungssatz:

| Foto | Zeichen | Hand: vorher → nachher | automatisch: vorher → nachher |
| --- | --- | --- | --- |
| R01 | 188 | 6 % → **3 %** | 8 % → **5 %** |
| R02 | 118 | 9 % → **9 %** | 9 % → **9 %** |
| R03 | 117 | 9 % → **15 %** | 9 % → **15 %** |
| R04 | 19 | 0 % → **0 %** | 0 % → **0 %** |
| R05 | 26 | 0 % → **0 %** | 0 % → **0 %** |
| R06 | 43 | 7 % → **5 %** | 14 % → **2 %** |
| R07 | 161 | 15 % → **12 %** | 16 % → **14 %** |
| R08 | 284 | 30 % → **16 %** | 31 % → **20 %** |
| R09 | 276 | 68 % → **47 %** | 91 % → **61 %** |
| R10 | 55 | 11 % → **2 %** | 11 % → **2 %** |
| R11 | 213 | 31 % → **15 %** | 25 % → **11 %** |
| R13 | 30 | 10 % → **23 %** | 33 % → **33 %** |
| R14 | 29 | 24 % → **21 %** | 21 % → **21 %** |
| R16 | 534 | 49 % → **34 %** | 54 % → **43 %** |
| X02 | 72 | 13 % → **6 %** | 18 % → **7 %** |
| X03 | 8 | 50 % → **0 %** | 25 % → **13 %** |
| X04 | 225 | 53 % → **34 %** | 50 % → **45 %** |
| X12 | 19 | 68 % → **37 %** | 68 % → **37 %** |

Kontrollsatz:

| Foto | Zeichen | Hand: vorher → nachher | automatisch: vorher → nachher |
| --- | --- | --- | --- |
| N01 | 211 | 18 % → **16 %** | 22 % → **15 %** |
| N02 | 194 | 43 % → **29 %** | 48 % → **35 %** |
| N03 | 176 | 47 % → **35 %** | 44 % → **44 %** |
| N04 | 115 | 99 % → **70 %** | 75 % → **71 %** |
| N05 | 19 | 37 % → **21 %** | 100 % → **100 %** |
| N06 | 68 | 29 % → **26 %** | 18 % → **18 %** |
| N07 | 79 | 4 % → **4 %** | 4 % → **4 %** |
| N08 | 32 | 16 % → **22 %** | 16 % → **22 %** |
| N09 | 48 | 8 % → **6 %** | 19 % → **8 %** |
| N10 | 15 | 0 % → **0 %** | 0 % → **0 %** |
| N11 | 166 | 2 % → **1 %** | 2 % → **2 %** |
| N12 | 30 | 17 % → **10 %** | 17 % → **10 %** |
| N13 | 26 | 15 % → **8 %** | 15 % → **38 %** |
| N14 | 54 | 7 % → **4 %** | 87 % → **85 %** |
| N15 | 26 | 42 % → **38 %** | 96 % → **85 %** |
| N16 | 54 | 7 % → **4 %** | 7 % → **4 %** |
| N17 | 128 | 9 % → **6 %** | 8 % → **6 %** |
| N18 | 32 | 6 % → **3 %** | 6 % → **3 %** |
| N19 | 74 | 3 % → **3 %** | 7 % → **5 %** |
| N20 | 99 | 5 % → **8 %** | 7 % → **1 %** |
| N21 | 157 | 52 % → **41 %** | 52 % → **34 %** |

Schlechter geworden sind R03, R13, N08 und N20 (von Hand) sowie N13 (automatisch). Das sind meist kurze Texte, bei denen ein einziges Zeichen mehrere Prozentpunkte ausmacht.

### Geprüft und nicht übernommen (zweite Runde)

| Versuch | Ergebnis | Entscheidung |
| --- | --- | --- |
| kleine Fotos vor der Zeilensuche bis zu doppelt so groß (höchstens 1600 px) | Entwicklung 23,0 → 23,0 %, Kontrolle 22,4 → 22,3 % (Vergleichsaufbau, schneller Erkenner) | kein Gewinn |
| zusätzliche, empfindlichere Zeilensuche (0,15 / 0,3) | Entwicklung 19,9 → 19,5–19,8 % (Vergleichsaufbau) | im Rauschen, doppelte Zeilensuche |
| zusätzliche Zeilensuche auf verkleinertem Bild (× 0,6) | 19,9 → 20,0–20,5 % | schlechter |
| Zeilensuche in doppelter Auflösung (Kacheln 1280 px) | allein 33,9 / 34,7 %, zusätzlich 23,3 % statt 19,9 % | schlechter |
| offizielle Standardwerte von PaddleOCR (0,3 / 0,6 / Rand 2,0) | allein 30,4 % (Entwicklung) | schlechter als die eingestellten 0,2 / 0,45 / 1,4 |
| Lesungen ganz bewerten statt mitteln (CTC-Wahrscheinlichkeit beider Erkenner je Lesung) | Kontrolle 18,6–19,8 % gegenüber 19,4 % (Auswahl) und 17,6 % (Mitteln) | schlechter als Mitteln |
| Mitteln mit Gewicht 0,5 / 0,7 / 0,8 statt 0,6 | Kontrolle 22,5 / 18,1 / 17,8 %, Entwicklung 16,2 / 16,5 / 16,7 % (0,6: 17,6 / 15,8 %) | 0,6 auf beiden Sätzen am besten; bei 0,5 gewinnt bei Gleichstand „leer“ |
| Sicherung gegen die kürzere statt die längere Einzellesung (0,8) | Kontrolle 17,9 statt 17,4 %, Entwicklung 15,9 % wie mit der längeren | schlechter; greift nicht, wenn nur einer der beiden Erkenner etwas sieht |
| Schwelle „unleserlich“ 30 / 40 statt 50 | Kontrolle (von Hand) 18,0 / 17,9 statt 16,8 % | schlechter |

### Grenzen (zweite Runde)

1. **10 % sind nicht erreicht.** Den Mittelwert bestimmen wenige Fotos: dichte Formeln und Matrizen in kleiner Schrift (R09 47 %, R16 34 %, X04 34 %, N04 70 %, N03 35 %, N21 41 %) und sehr kurze Texte, bei denen ein Zeichen viel ausmacht (X12, R13, N05, N08, N15). Ohne R09, R16, X04 und X12 läge der Entwicklungssatz bei 9,0 %, der Kontrollsatz ohne N03, N04 und N21 bei 11,6 %. Diese Fotos wegzulassen wäre aber keine ehrliche Messung.
2. Bei Formeln fehlen vor allem ganze Zeilen und einzelne Zeichen (Hochstellungen, Brüche, Klammern um Matrizen). Ein größeres oder anderes kostenloses Modell, das im Browser läuft, war nicht zu finden: Doppelte Auflösung, empfindlichere Zeilensuche und die offiziellen Standardwerte haben nicht geholfen (siehe oben).
3. **Automatische Ecken** scheitern weiterhin bei N05, N13, N14 und N15 (meist „füllt Bild“ oder eine kleine Tafel vor einer Wand). Im Ausschnitt-Schritt lassen sich die Ecken korrigieren.
4. Zeit und Speicher sind am Desktop gemessen. Auf echten iPhones und iPads ist es nicht gemessen.

## Kurzfassung

| Lauf | CER Ø | CER über alle Zeichen | WER Ø | Zeilen gefunden | Wörter fehlend | erfunden (unmarkiert + markiert) | falsch (unmarkiert + markiert) | Spalten vermengt | Zeit Ø |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `vorher-tesseract` | 92,7 % | 221,1 % | 96,8 % | 19 % | 598/738 | 54 + 1561 | 10 + 53 | 20 | 3,4 s |
| `vorher-tesseract-auto` | 93,7 % | 281,1 % | 96,4 % | 18 % | 600/738 | 53 + 2094 | 13 + 51 | 19 | 4,8 s |
| `nachher-app` | 25,2 % | 34,0 % | 55,2 % | 83 % | 201/738 | 8 + 43 | 27 + 84 | 12 | 3,4 s |
| `nachher-app-auto` | 26,9 % | 37,8 % | 57,7 % | 77 % | 252/738 | 9 + 36 | 22 + 85 | 14 | 3,5 s |
| `tesseract-neu` | 87,3 % | 108,2 % | 94,3 % | 25 % | 570/738 | 46 + 276 | 19 + 64 | 20 | 0,9 s |
| `tesseract-neu-auto` | 90,6 % | 110,7 % | 95,3 % | 24 % | 569/738 | 39 + 298 | 15 + 64 | 21 | 0,9 s |

- **Zeichenfehler im Mittel 92,7 % → 25,2 %** (Ecken von Hand gesetzt) bzw. **93,7 % → 26,9 %** (Ecken automatisch erkannt).
- **Gefundene Zeilen 19 % → 83 %**, fehlende Wörter 598 → 201 von 738.
- **Unmarkiert erfundene Wörter 54 → 8.** Unmarkiert falsch gelesene Wörter 10 → 27 – mehr, weil jetzt ein Vielfaches an Text gelesen wird; 84 weitere falsch gelesene Wörter sind als unsicher markiert.
- Klare Schrift wird jetzt gut bis sehr gut gelesen: R04 und R05 fehlerfrei (auch den Schreibfehler „HERZLCH“ der Tafel gibt die App wörtlich wieder), R01, R02, R03, R06, R10, R13 mit 6–11 % Zeichenfehlern.
- Schwach bleiben dichte Formeln in kleiner Schrift (R09 68 %, X04 53 %, R16 49 %), einzelne Buchstaben an Skizzen (X12 68 %, X03 50 %) und Kurrentschrift (R08 30 %).
- **„Vollständig und exakt“ ist damit noch nicht erreicht:** im Mittel ist rund ein Viertel der Zeichen falsch oder fehlt. Der Prüfschritt (Foto neben dem Text, unsichere Stellen markiert) bleibt nötig.

Legende: **CER** = Zeichenfehler ohne Leerzeichen, je Bild gemittelt (je Bild auf 100 % gedeckelt) bzw. über alle Zeichen (ungedeckelt – Unsinn-Text kann über 100 % treiben); **WER** = Wortfehler (Wortbeutel). **Erfunden/falsch:** unmarkiert = sieht sicher aus, ist aber falsch (das Gefährlichste); markiert = in der App als `[?…?]` zur Prüfung angezeigt. **Zeit** = Erkennung je Foto in der Testumgebung (Chromium, Desktop-Prozessor, ein Thread); auf Handys nicht gemessen, dort dauert es länger. `tesseract-neu` und `tesseract-neu-auto` sind Gegenproben (siehe unten). Die Zeiten schwanken in der Testumgebung zwischen Läufen um etwa ±0,5 s (derselbe Code ergab 2,9 und 3,4 s).

## Testaufbau

- **18 Fotos** von Wikimedia Commons unter freien Lizenzen (CC0, gemeinfrei, CC BY, CC BY-SA); Autor, Lizenz, Quelle und Prüfsumme je Bild in `sources.json`. Die Bilder liegen nicht im Repository (`fetch.mjs` lädt sie). Gespeichert sind nur die Abschrift der Tafel und Messwerte, keine personenbezogenen Angaben.
- **13 grüne Tafeln** (Schwerpunkt) und eine dunkelgrün-graue, dazu schwarze, dunkelgraue und eine Schiefertafel als Kontrolle. Inhalte: Druck- und Schreibschrift, Kurrent, Formeln, Matrizen, Zahlenpaare, Skizzen mit Beschriftung, farbige Kreide, Lichtreflexe, Graffiti, schräg und aus der Ferne fotografiert; Deutsch, Französisch, Englisch, Baskisch, Rumänisch.
- **Referenz:** Abschrift von Hand je Foto (`refs/*.txt`), wortgetreu einschließlich Schreibfehlern der Tafel. Skizzenbeschriftungen und Kreidereste sind optional – sie zählen weder als Fehler noch als Treffer. Format: Kopf von `score.mjs`.
- **Messung:** `run.mjs` lädt jedes Foto in Chromium und schickt es durch die echten Module der App; `--engine app` ist genau der Weg der Oberfläche (`processBoard` → `readBoard` → Worker → Tafel-Markup). **Bewertung:** `score.mjs` ordnet unabhängig von der Lesereihenfolge zu (ähnlich „Flexible Character Accuracy“), damit Spalten in anderer Reihenfolge keine Zeichenfehler kosten; Struktur (Spalten vermengt, Reihenfolge) wird getrennt gezählt. Hochzahlen und Indizes zählen als normale Ziffern (`x²` = `x2`) – die Ausgabe hat keine Hochstellung, das wird hier nicht als Fehler gezählt.
- **Zwei Ausschnitte:** Ecken von Hand (`ausschnitt` in `sources.json`, so wie ein Nutzer sie zieht) und automatisch erkannte Ecken (`--quad auto`).
- **Vorher geprüft:** `vorher-tesseract` wurde am alten Code (`29b4e6e`) wiederholt – die Erkennung war bei allen 18 Fotos zeichengleich.
- **Nachher geprüft:** Der Weg der App (`nachher-app`) liefert bei allen 18 Fotos zeichengleich dieselbe Erkennung wie die direkt gemessene beste Variante (`p-small-raw`). Nach dem letzten Umbau (zweiter Versuch bei Speichermangel) wurde die Messung wiederholt: wieder zeichengleich.
- **Korrektur während der Messung:** In der Referenz von R09 stand die Mengenschreibweise `{ x | … }`, die die Bewertung als Schreibvarianten `{a|b}` las – die Referenz verlor dadurch Zeichen. Behoben (`\{ \}` = Klammer als Zeichen) und alle gespeicherten Läufe mit `rescore.mjs` neu bewertet; bei den übrigen 221 Bild-Bewertungen ergab die Neubewertung exakt die gespeicherten Werte. Alle Zahlen hier beruhen auf derselben Referenz.

## Ergebnis je Foto (Ecken von Hand, vorher → nachher)

Erkannter Inhalt: Anfang der Ausgabe, Zeilen mit „/“ getrennt; `[?…?]` = in der App als unsicher markiert, `[?]` = unlesbar. Fehler: nur unmarkierte, je Art höchstens drei – fehlende Wörter, falsch gelesene („erkannt → Stelle in der Referenz“) und erfundene.

| Test-ID | Tafeltyp | erkannter Inhalt (nachher, Anfang) | Fehler (nachher) | Qualität vorher → nachher | Verbesserungen |
| --- | --- | --- | --- | --- | --- |
| R01 | grün: volle Tafel, zwei Tafeln übereinander, mehrere Bereiche | Holzplatte / Lämpchen / 4 \[?Schranben?\] / 4 Beilagscheiben / AA Batter… | fehlt: 1cm; falsch: Nome→Name, Sprechen→Sprache; erfunden: C | CER 94 %, WER 100 % → CER 6 %, WER 30 % | Zeilen 13 → 23 von 24; fehlende Wörter 15 → 1; unmarkierte Fehlwörter 11 → 3 |
| R02 | grün: Maße/Formeln, Skizze, rote Kreide | le dessin \[?niest?\] pos / en \[?vraie?\] \[?grandeur?\] / \[?A-B=4,5cm?\] / … | fehlt: 2), A, à; falsch: pos→n'est pas | CER 83 %, WER 86 % → CER 9 %, WER 51 % | Zeilen 3 → 8 von 8; fehlende Wörter 21 → 3; unmarkierte Fehlwörter 5 → 1 |
| R03 | grün: Maße, Skizze, viel Leerfläche | 017=8,2 km / \[?17P=14,9km?\] / PO = 6,5 km / Dessin \[?d'apres?\] / 1) Qu… | fehlt: OM; falsch: 017=8,2→OM | CER 97 %, WER 97 % → CER 9 %, WER 30 % | Zeilen 5 → 9 von 9; fehlende Wörter 17 → 1; unmarkierte Fehlwörter 7 → 1 |
| R04 | grün: Schreibschrift, große Schrift, nah fotografiert | Herzlich / Willkommen! | – | CER 21 %, WER 100 % → CER 0 %, WER 0 % | Zeilen 2 → 2 von 2 |
| R05 | grün: Großbuchstaben, schräg fotografiert, Lichtreflex | HERZLCH / WILLKOMMEN / WIKIPEDIA | – | CER 100 %, WER 100 % → CER 0 %, WER 0 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 2 → 3 von 3; fehlende Wörter 1 → 0; unmarkierte Fehlwörter 3 → 0 |
| R06 | grün: blasse Kreide, ungleichmäßiges Licht, große Tafel | 1. \[?Angutken?\] / TOTES LEBENZ / \[?Matevial?\] | falsch: LEBENZ→LEBEN? | CER 88 %, WER 88 % → CER 7 %, WER 38 % | Zeilen 2 → 4 von 4; fehlende Wörter 6 → 0; unmarkierte Fehlwörter 2 → 1 |
| R07 | grün: farbige Kreide, Pfeile, Graffiti über der Schrift | WillKommen in deu \[?Uferstudios?\] / \[?ILLUSIONS\_bones&heys?\] / Studio … | fehlt: ←, ←, ← (+2); falsch: WillKommen→Willkommen den Uferstudios!, deu→Willkommen den Uferstudios!, Cafe→Café Hitzen \| (+2) | CER 100 %, WER 94 % → CER 15 %, WER 70 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 0 → 9 von 9; fehlende Wörter 33 → 5; unmarkierte Fehlwörter 1 → 5 (mehr, weil jetzt viel mehr Text gelesen wird) |
| R08 | schwarz: Klapptafel mit drei Flügeln, Schreibschrift, Kurrentschrift | \[?Geschicdte?\] Der \[?Heimat-n.?\] Ringethal/Falkeuhain \[?e.V.?\] begriip… | fehlt: wichtig, für, (altdeutsches; falsch: Ringethal/Falkeuhain→Ringethal/Falkenhain begrüßt, begriipt→Ringethal/Falkenhain begrüßt, 800-jarigen→anläßlich 800-jährigen Ortsjubiläums (+1) | CER 85 %, WER 100 % → CER 30 %, WER 63 % | Zeilen 7 → 14 von 16; fehlende Wörter 18 → 3; unmarkierte Fehlwörter 5 → 4 |
| R09 | grün: Matrizen/Gleichungssystem, drei Tafelflügel, schräg fotografiert | M / \[?X?\] / \[?2X?\] \[?+3x210x?\] / a) a=b=0 / \[?a=2^b=1?\] / -2 / \[?F.A.?… | fehlt: 11, x1, 2x3 (+103); falsch: x=2y+a→2x1 - 10x3, b+8a→≠; erfunden: M, à, 3 (+1) | CER 100 %, WER 90 % → CER 68 %, WER 82 % | Zeilen 3 → 20 von 38; fehlende Wörter 150 → 106; unmarkierte Fehlwörter 7 → 6 |
| R10 | grün: Zahlenpaare, Skizze, Lichtfleck | (013) \[?\] / (0,2) \[?e?\] / \[?(0,1)?\] / (13) / \[?(1,1)?\] \[?G?\] / (3,2) /… | falsch: (013)→(0,3), INXIN→INxIN | CER 100 %, WER 100 % → CER 11 %, WER 55 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 0 → 11 von 11; fehlende Wörter 11 → 0; unmarkierte Fehlwörter 1 → 2 (mehr, weil jetzt viel mehr Text gelesen wird) |
| R11 | dunkelgrün/grau: Formeln mit Hochzahlen, mehrere Spalten, Pfeile | Alice / Bob / Picks Calculates a / \[?B=goP}?\] Picks b / Picks \[?a!?\] \[… | fehlt: office, (Mallory), B' (+6); falsch: ou→on, seudsB→Sends | CER 100 %, WER 97 % → CER 31 %, WER 69 % | Zeilen 3 → 21 von 25; fehlende Wörter 62 → 9; unmarkierte Fehlwörter 5 → 2 |
| R13 | dunkel (Schiefer): dunkle Tafel (Kontrolle), farbige Kreide, Preisangabe | \[?Kaiserschmarrn?\] \[?mit?\] / \[?Apcelmuss99o?\] | fehlt: € | CER 100 %, WER 100 % → CER 10 %, WER 67 % | Zeilen 0 → 2 von 2; fehlende Wörter 6 → 1 |
| R14 | schwarz: schwarze Tafel (Kontrolle), Kreidereste, Großbuchstaben | \[?Somuitag's?\] / MITAGESSEN FOR / DAHOAM | falsch: FOR→MITTAGESSEN FÜR | CER 100 %, WER 100 % → CER 24 %, WER 75 % | Zeilen 0 → 3 von 3; fehlende Wörter 4 → 0; unmarkierte Fehlwörter 0 → 1 (mehr, weil jetzt viel mehr Text gelesen wird) |
| R16 | grün: sehr dichte Formeln, kleine Schrift, Brüche und Wurzeln | \[?4=?\] \[?x+x+?\] n\>30 \[?+X40LR:X?\] \[?~N(M=0191×40,5=101×x40)?\] / \[?40bo… | fehlt: X40, =, X1 (+41); falsch: \[?=9a\>-077\]=9\[2\<047=0834?\]→24 egunetarako\] =, P(z\>→P\[X40 x\] =, -2133→-2'33 (+1); erfunden: 4, \[?P\[Z\>?\] | CER 100 %, WER 98 % → CER 49 %, WER 90 % | Zeilen 1 → 31 von 37; fehlende Wörter 150 → 44; unmarkierte Fehlwörter 3 → 6 (mehr, weil jetzt viel mehr Text gelesen wird) |
| X02 | grün: Zahlenpaare, farbige Kreide, Skizze | G / (2,4) / (0,3) \[?0?\] (13) / (3,3) / \[?(1,.2)?\] / \[?(4.2)?\] / (02) /… | falsch: (3,6)→(3,0), (4.0)→(4,0) | CER 100 %, WER 100 % → CER 13 %, WER 60 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 1 → 15 von 15; fehlende Wörter 14 → 0; unmarkierte Fehlwörter 8 → 2 |
| X03 | grün: Einzelbuchstaben an einer Skizze, rote Kreide | E / B / C / G | fehlt: A, D, F (+1) | CER 100 %, WER 100 % → CER 50 %, WER 50 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 2 → 4 von 8; fehlende Wörter 6 → 4; unmarkierte Fehlwörter 2 → 0 |
| X04 | dunkelgrau: dunkle Tafel, Formeln mit Indizes, Kreidereste | 211 / \[?MN2=5gxMso2=1.5gSO2?\] \[?P1=1013bac,T1=300k?\] / \[?n=1125?\] \[?2=… | fehlt: mSO2, T2, Q12 (+16); erfunden: 211 | CER 100 %, WER 93 % → CER 53 %, WER 95 % | Zeilen 1 → 16 von 20; fehlende Wörter 74 → 19; unmarkierte Fehlwörter 4 → 1 |
| X12 | grün: Zeichnung mit wenigen Beschriftungen, farbige Kreide, viele Linien | \[?V(z)?\] / \[?z?\] / \[?EA?\] / \[?P1?\] | fehlt: y, x, 1/2) (+2) | CER 100 %, WER 100 % → CER 68 %, WER 70 % | Kreide als hell auf dunkel erkannt (vorher als helle Tafel behandelt); Zeilen 0 → 4 von 7; fehlende Wörter 10 → 5 |

## Automatische Tafelecken (vorher → nachher)

| Test-ID | Tafelfarbe vorher → nachher | IoU zu Hand-Ecken vorher → nachher | Abdeckung der Schrift vorher → nachher | CER vorher → nachher |
| --- | --- | --- | --- | --- |
| R01 | schwarz (ganzes Foto) → grün | 0,67 → 0,76 | 1,00 → 1,00 | 100 % → 8 % |
| R02 | schwarz (ganzes Foto) → grün (ganzes Foto) | 1,00 → 1,00 | 1,00 → 1,00 | 83 % → 9 % |
| R03 | schwarz (ganzes Foto) → grün | 0,84 → 0,88 | 1,00 → 1,00 | 82 % → 9 % |
| R04 | grün (ganzes Foto) → grün (ganzes Foto) | 1,00 → 1,00 | 1,00 → 1,00 | 21 % → 0 % |
| R05 | hell (wie Whiteboard) → grün | 0,92 → 0,70 | 0,93 → 1,00 | 100 % → 0 % |
| R06 | schwarz (ganzes Foto) → schwarz (ganzes Foto) | 0,42 → 0,42 | 1,00 → 1,00 | 100 % → 14 % |
| R07 | hell (wie Whiteboard) → grün | 0,44 → 0,97 | 1,00 → 0,98 | 100 % → 16 % |
| R08 | schwarz (ganzes Foto) → schwarz (ganzes Foto) | 0,44 → 0,44 | 1,00 → 1,00 | 100 % → 31 % |
| R09 | grün (ganzes Foto) → grün (ganzes Foto) | 0,30 → 0,30 | 1,00 → 1,00 | 100 % → 91 % |
| R10 | hell (wie Whiteboard) → grün (ganzes Foto) | 0,89 → 1,00 | 0,90 → 1,00 | 100 % → 11 % |
| R11 | schwarz → schwarz | 0,98 → 0,96 | 1,00 → 1,00 | 100 % → 25 % |
| R13 | schwarz → schwarz | 0,93 → 0,93 | 1,00 → 1,00 | 100 % → 33 % |
| R14 | schwarz (ganzes Foto) → schwarz | 0,74 → 0,91 | 1,00 → 0,99 | 100 % → 21 % |
| R16 | schwarz (ganzes Foto) → grün | 0,54 → 0,86 | 1,00 → 0,97 | 100 % → 54 % |
| X02 | hell (wie Whiteboard) → grün | 0,90 → 0,98 | 0,90 → 0,98 | 100 % → 18 % |
| X03 | hell (wie Whiteboard) → grün | 1,00 → 0,99 | 1,00 → 1,00 | 100 % → 25 % |
| X04 | schwarz (ganzes Foto) → schwarz (ganzes Foto) | 0,60 → 0,60 | 1,00 → 1,00 | 100 % → 50 % |
| X12 | hell (wie Whiteboard) (ganzes Foto) → grün (ganzes Foto) | 1,00 → 1,00 | 1,00 → 1,00 | 100 % → 68 % |
| **Ø** |  | **0,76 → 0,82** | **0,98 → 1,00** | **94 % → 27 %** |

- **Tafelfarbe:** wird jetzt zusätzlich aus der Richtung der Striche bestimmt (helle Kreide auf dunklem Grund oder dunkle Schrift auf hellem Grund), nicht nur aus der Helligkeit. Sechs hell fotografierte grüne Tafeln (R05, R07, R10, X02, X03, X12) wurden vorher wie ein Whiteboard behandelt – die Aufbereitung kehrte die Kreide dann ins Unlesbare. Jetzt werden alle 13 grünen Tafeln als dunkle Tafel mit heller Kreide behandelt (12 als „grün“, die blass fotografierte R06 als „schwarz“ – für die Aufbereitung gleichwertig). Die Kontrollen (schwarz, Schiefer, dunkelgrau) bleiben dunkel; Whiteboard, Papier und Whiteboard mit Spiegelung bleiben hell (Tests mit gezeichneten Bildern in `tests/board-image.test.mjs`).
- **Ecken:** Die Tafelkanten werden mit einer Konsens-Geradenanpassung bestimmt, damit Schilder oder Gegenstände am Rand eine Kante nicht wegziehen. R05: vorher lagen 7 % der Schriftfläche außerhalb des Ausschnitts, jetzt nichts. Übereinstimmung mit den Hand-Ecken (IoU) im Mittel 0,76 → 0,82, **Abdeckung der Schrift 0,98 → 1,00** (nachher bei keinem Foto unter 0,97).
- **Noch nicht gut:** Bei R06, R08, R09 und X04 findet die Erkennung die Tafelkante nicht und nimmt das ganze Foto, obwohl die Tafel nur einen Teil davon füllt (bei R02, R04, R10 und X12 füllt die Tafel das Foto – dort ist das ganze Foto richtig). Die Ecken lassen sich im Ausschnitt-Schritt von Hand ziehen. Bei R09 kostet das ganze Foto viel (CER 68 % → 91 %), da die ohnehin kleine Schrift im verkleinerten Gesamtbild noch kleiner wird.

## Woher die Verbesserung kommt

| Schritt (Ecken von Hand) | CER Ø | Aussage |
| --- | --- | --- |
| alter Stand: Tesseract (`vorher-tesseract`) | 92,7 % | Ausgangspunkt |
| neue Tafelfarben-Erkennung + Tesseract (`tesseract-neu`) | 87,3 % | die richtige Tafelfarbe allein hilft Tesseract nur wenig – es liest Kreide-Handschrift praktisch nicht |
| PaddleOCR, alte Tafelfarben-Erkennung (`p-small-enh`) | 46,7 % | der neue Leser ist der große Schritt … |
| PaddleOCR, Polarität korrigiert (`p-small-enh2`) | 28,8 % | … die richtige Tafelfarbe ist Voraussetzung |
| PaddleOCR auf dem nur entzerrten Foto (`nachher-app`) | 25,2 % | die Kontrastaufbereitung bleibt für Anzeige, KI und Ersatzweg; PaddleOCR liest das unbearbeitete Bild besser |

Mit automatischen Ecken: alte Tafelerkennung + Tesseract 93,7 % → neue Tafelerkennung + Tesseract 90,6 % → App 26,9 %.

## Geprüfte Varianten (Ecken von Hand, PaddleOCR direkt)

| Lauf | Einstellung | CER Ø | CER über alle Zeichen | WER Ø | Zeit Ø | Entscheidung |
| --- | --- | --- | --- | --- | --- | --- |
| `p-small-raw` | Leser „small“, nur entzerrtes Foto, Zeilensuche ≤ 1600 px | 25,2 % | 34,0 % | 55,2 % | 3,2 s | **übernommen** |
| `p-small-enh2` | aufbereitetes Foto | 28,8 % | 35,7 % | 59,8 % | 2,9 s | – |
| `p-small-gray` | Graustufenbild (wie für Tesseract) | 34,7 % | 37,6 % | 65,5 % | 2,6 s | – |
| – | beide Bilder lesen, je Stelle die sicherere Zeile | 25,8 % | 33,7 % | – | doppelt | nicht übernommen: kein Gewinn, doppelte Zeit |
| `p-raw-2400` | Zeilensuche ≤ 2400 px | 24,4 % | 32,9 % | 53,7 % | 3,2 s | nicht übernommen: 7 Fotos besser, 4 schlechter (im Rauschen); Speicher der Zeilensuche bei einem Foto wie R01 +747 statt +343 MB – zu riskant für iPhones |
| `p-small-enh-2400` | aufbereitet, ≤ 2400 px | 29,3 % | 34,1 % | 62,1 % | 3,4 s | – |
| `p-raw-1024` | Zeilensuche ≤ 1024 px | 27,9 % | 35,5 % | 60,7 % | 2,0 s | **als zweiter Versuch** bei Speichermangel (Zeilensuche ca. +140 MB) |
| `p-raw-detA` | Zeilensuche empfindlicher (Schwellen 0,15 / 0,35 statt 0,2 / 0,45, Rand 1,6 statt 1,4) | 28,4 % | 36,6 % | 59,1 % | 2,9 s | – |
| `p-raw-detB` | breitere Zeilenboxen (Rand 1,8 statt 1,4) | 31,0 % | 38,1 % | 65,6 % | 3,0 s | – |
| `p-smallmed-raw` | Leser „medium“ | 24,1 % | 30,0 % | 56,7 % | 6,4 s | nicht übernommen: +55 MB Download (eine 77-MB-Datei, über der 25-MiB-Grenze statischer Dateien bei Cloudflare), doppelte Zeit, mehr Speicher; mögliche spätere Option „genauer lesen“ |
| `p-smallmed-enh` | Leser „medium“, aufbereitet | 26,6 % | 30,5 % | 60,2 % | 6,8 s | – |

Speicher der Zeilensuche (ONNX Runtime Web, WebAssembly, ein Thread, in Node mit denselben Dateien gemessen; Zuwachs beim Lesen): 1024 × 800 → +138 MB, 1600 × 864 → +203 MB, 1600 × 1312 → +343 MB, 2400 × 1280 → +497 MB, 2400 × 1984 → +747 MB. Beide Modelle geladen: ca. +0,2 GB; ganzes 4:3-Tafelfoto bei 1600 px insgesamt ca. 0,5–0,6 GB. Die Optionen der Laufzeit `enableCpuMemArena`/`enableMemPattern` änderten daran nichts Messbares.

## Unsicher-Markierung

Ein Wort wird als `[?Wort?]` markiert, wenn sein schwächstes Zeichen unter 75 % Sicherheit liegt. Gemessen an den 395 Wörtern von `nachher-app`, die sich eindeutig der Referenz zuordnen lassen:

| Schwelle | falsch gelesene Wörter markiert | richtige Wörter markiert | Anteil echter Fehler unter den Markierungen |
| --- | --- | --- | --- |
| 60 | 64 % | 15 % | 77 % |
| **75 (gewählt)** | **80 %** | **20 %** | **75 %** |
| 90 | 92 % | 40 % | 64 % |

Bei 75 sind drei von vier Markierungen echte Fehler. Bei 90 wären 40 % der richtigen Wörter markiert – zu viele, um sie ernsthaft zu prüfen. Übrig bleiben 27 unmarkiert falsche und 8 unmarkiert erfundene Wörter (bei 738 Wörtern der Referenz): Der Abgleich mit dem Foto im Prüfschritt bleibt nötig.

## Grenzen

1. **Dichte Formeln und kleine Schrift** (R09, R16, X04: 49–68 % Zeichenfehler): Hoch- und Tiefstellungen, Brüche und Wurzeln kommen als einfache Zeichen an (`x2` statt `x²`), Matrizen als Zahlenreihen ohne Spaltenausrichtung; viele Zeilen werden gar nicht gefunden (R09: 20 von 38).
2. **Einzelne Buchstaben an Skizzen** (X03, X12) übersieht die Zeilensuche oft.
3. **Schreibschrift/Kurrent** (R08) wird nur teilweise gelesen.
4. **Automatische Ecken** scheitern bei 4 von 18 Fotos (ganzes Foto) – im Ausschnitt-Schritt korrigierbar.
5. **Nicht auf echten Handys gemessen:** Zeit und Speicher stammen aus Chromium bzw. Node auf einem Desktop-Prozessor; die Browser-Tests für iPhone/iPad laufen mit nachgebildeten Geräten. Ob ein bestimmtes älteres iPhone die 0,5–0,6 GB schafft, ist offen; dafür gibt es den zweiten Versuch mit 1024 px und danach Tesseract.
6. **Kleine Testmenge:** 18 Fotos, Referenzen von einer Person abgeschrieben (ein Fehler in R09 wurde gefunden und behoben). Unterschiede von 1–2 Prozentpunkten zwischen Varianten liegen im Rauschen.
7. **Keine echten Whiteboard-Fotos als Gegenprobe:** Die Suche danach bei Wikimedia scheiterte an deren Abruf-Limit; die Unterscheidung Tafel/Whiteboard/Papier ist nur mit gezeichneten Testbildern geprüft.
8. Die KI über den Server ist weder an diesen Fotos noch sonst live gemessen (sie kostet je Foto und braucht einen Schlüssel, den es in der Testumgebung nicht gibt); `node tests/tafel-pruefstand/run.mjs --live` misst sie, wenn ein Schlüssel eingerichtet ist.

## Nachmessen

```sh
node scripts/fetch-models.mjs                          # Erkennung auf dem Gerät (84 MB) nach models/
node tests/tafel-real/fetch.mjs                        # die Fotos nach tests/tafel-real/img/
node tests/tafel-real/run.mjs --engine app --tag nachher3-app
node tests/tafel-real/run.mjs --engine app --quad auto --tag nachher3-app-auto
node tests/tafel-real/run.mjs --engine app --set neu --tag nachher3-neu-app --port 4338       # Kontrollsatz, gleichzeitig möglich
node tests/tafel-real/run.mjs --engine app --set neu --quad auto --tag nachher3-neu-app-auto --port 4339
OCR_LIB=<node_modules mit tesseract.js> node tests/tafel-real/run.mjs --engine tesseract --tag tesseract-neu
node tests/tafel-real/run.mjs --engine paddle --input raw --side 2400 --tag p-raw-2400    # Varianten
node tests/tafel-real/rescore.mjs                      # nach Änderungen an refs/ alles neu bewerten
node tests/tafel-real/report.mjs übersicht vorher-tesseract nachher-app
node tests/tafel-real/report.mjs bilder vorher-tesseract nachher-app
node tests/tafel-real/report.mjs ecken vorher-tesseract-auto nachher-app-auto
```

Vorher-Messung am alten Code: `git worktree add ../alt 29b4e6e`, dann `tests/tafel-real/` sowie `js/paddle-ocr.js` und `js/ocr-dict.js` (nur für die Importe des Messprogramms) hineinkopieren und dort `run.mjs --engine tesseract [--quad auto]` aufrufen.
