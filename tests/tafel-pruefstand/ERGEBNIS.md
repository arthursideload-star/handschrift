# Prüfstand „Foto → Handschrift“ – Ergebnis

Erstellt mit `node tests/tafel-pruefstand/run.mjs --font …` am 2026-12-06.

**Was getestet wurde:** Die Fotos sind synthetisch (im Browser gezeichnete Tafeln mit Perspektive, Licht, Schatten, Spiegelung, Rauschen, Unschärfe und Wischspuren; Schrift = Computerschrift, keine echte Kreide-Handschrift). Geprüft werden Tafelerkennung und Aufbereitung (echter Code aus js/board-image.js), die Bilder, die an die KI gehen (Größe, Tokens, Kosten), die verlustfreie Übernahme der KI-Antwort in Gliederung und Handschrift (js/board-doc.js, js/notes-layout.js) und die Erkennung auf dem Gerät (Tesseract) vorher/nachher.

**KI:** *nicht live getestet* (kein API-Schlüssel in dieser Umgebung). Für Schritt 2 wird die Sollantwort eingesetzt; die Lesegenauigkeit von Claude selbst misst `--live`.

**Schrift:** Einstrich-Testschrift (aus einer OFL-Schrift umgewandelt, siehe tests/arbeitsblatt-pruefstand/makefont.mjs).

## Bild und KI-Eingabe

| Szenario | Erkannt | Eckenfehler | Text abgeschnitten | Foto → Ausschnitt | Buchstabenhöhe | KI-Bilder | Tokens ein | geschätzte Kosten |
|---|---|---|---|---|---|---|---|---|
| Grüne Kreidetafel | green (region) | 0,3 % | nein | 2400×1800 → 2006×1352 | 30 px | 1: 2006×1352 (131 KB) | 5548 | 0,059 $ – 0,149 $ |
| Volle Tafel, drei Bereiche | green (region) | 0,3 % | nein | 4000×3000 → 3200×1851 | 16 px | 3: 2499×1446, 1760×1851, 1760×1851 (316 KB) | 15382 | 0,104 $ – 0,194 $ |
| Whiteboard, mehrfarbig, Spiegelung | white (region) | 0,1 % | nein | 2400×1800 → 2021×1319 | 26 px | 1: 2021×1319 (134 KB) | 5524 | 0,060 $ – 0,150 $ |
| Mathe-Formeln | green (region) | 0,3 % | nein | 2400×1800 → 2034×1387 | 31 px | 1: 2034×1387 (136 KB) | 5670 | 0,060 $ – 0,150 $ |
| Chemie-Formeln | white (region) | 0,2 % | nein | 2400×1800 → 2025×1393 | 30 px | 1: 2025×1393 (110 KB) | 5670 | 0,059 $ – 0,149 $ |
| Stark schräg fotografiert | black (region) | 2,0 % | nein | 2400×1800 → 1699×1561 | 42 px | 1: 1699×1561 (90 KB) | 5436 | 0,057 $ – 0,147 $ |
| Schatten und schlechtes Licht | black (region) | 3,4 % | nein | 2400×1800 → 2023×1395 | 30 px | 1: 2023×1395 (168 KB) | 5670 | 0,058 $ – 0,148 $ |
| Stichpunkte und Definitionen | white (region) | 0,1 % | nein | 2400×1800 → 2038×1443 | 28 px | 1: 2038×1443 (135 KB) | 5816 | 0,063 $ – 0,153 $ |
| Tabelle und Pfeile | green (region) | 0,3 % | nein | 2400×1800 → 2017×1332 | 29 px | 1: 2017×1332 (152 KB) | 5524 | 0,058 $ – 0,148 $ |
| Teilweise unleserlich | black (region) | 0,3 % | nein | 2400×1800 → 2012×1327 | 34 px | 1: 2012×1327 (119 KB) | 5476 | 0,057 $ – 0,147 $ |

## Text → Gliederung → Handschrift (mit der Sollantwort)

| Szenario | Zeilen vollständig | Zeichen in Handschrift | Seiten | außerhalb der Seite | unsichere Stellen | Ersatz-Formelzeichen | fehlende Glyphen der Testschrift |
|---|---|---|---|---|---|---|---|
| Grüne Kreidetafel | 100 % | 175/175 | 1 | 0 | 0 | – | – |
| Volle Tafel, drei Bereiche | 100 % | 397/397 | 1 | 0 | 0 | – | – |
| Whiteboard, mehrfarbig, Spiegelung | 100 % | 253/253 | 1 | 0 | 0 | – | – |
| Mathe-Formeln | 100 % | 141/141 | 1 | 0 | 0 | √ | – |
| Chemie-Formeln | 100 % | 156/156 | 1 | 0 | 0 | Δ | – |
| Stark schräg fotografiert | 100 % | 106/106 | 1 | 0 | 0 | Ω | – |
| Schatten und schlechtes Licht | 100 % | 155/155 | 1 | 0 | 0 | – | – |
| Stichpunkte und Definitionen | 100 % | 228/228 | 1 | 0 | 0 | – | – |
| Tabelle und Pfeile | 100 % | 196/196 | 1 | 0 | 0 | – | – |
| Teilweise unleserlich | 100 % | 149/149 | 1 | 0 | 2 | – | – |

## Erkennung auf dem Gerät (Tesseract): alter Weg (ganzes Foto) vs. neuer Weg (entzerrt + aufbereitet)

| Szenario | Zeichenfehler alt | Zeichenfehler neu | Zeilen wörtlich alt | Zeilen wörtlich neu |
|---|---|---|---|---|
| Grüne Kreidetafel | 3,5 % | 2,0 % | 86 % | 86 % |
| Volle Tafel, drei Bereiche | 63 % | 63 % | 82 % | 88 % |
| Whiteboard, mehrfarbig, Spiegelung | 3,4 % | 0,7 % | 89 % | 89 % |
| Mathe-Formeln | 34 % | 38 % | 13 % | 13 % |
| Chemie-Formeln | 44 % | 45 % | 13 % | 13 % |
| Stark schräg fotografiert | 35 % | 17 % | 0 % | 33 % |
| Schatten und schlechtes Licht | 41 % | 0 % | 33 % | 100 % |
| Stichpunkte und Definitionen | 4,7 % | 2,4 % | 100 % | 100 % |
| Tabelle und Pfeile | 21 % | 8,6 % | 29 % | 57 % |
| Teilweise unleserlich | 18 % | 11 % | 67 % | 67 % |
| **Mittel** | **27 %** | **19 %** | **51 %** | **64 %** |

## Szenarien

- **Grüne Kreidetafel** (`01-gruene-tafel`): Biologie, klassische grüne Tafel, leicht von links fotografiert, Kreidereste
- **Volle Tafel, drei Bereiche** (`02-volle-tafel`): Erdkunde, drei Spalten mit kleiner Schrift, Foto 4000 × 3000 px – die App schickt zusätzlich vergrößerte Ausschnitte
- **Whiteboard, mehrfarbig, Spiegelung** (`03-whiteboard-farbig`): Englisch, Marker in Blau/Rot/Grün/Schwarz, Lichtspiegelung oben rechts
- **Mathe-Formeln** (`04-mathe-formeln`): Quadratische Gleichungen: Brüche, Hoch-/Tiefstellung, Wurzel, ±, ⇒, Minuszeichen
- **Chemie-Formeln** (`05-chemie-formeln`): Reaktionsgleichungen mit Indizes, Ladungen, Reaktionspfeilen ⇌, ΔH, Minuszeichen
- **Stark schräg fotografiert** (`06-schraeg`): Physik, dunkle Tafel, Foto von der Seite (ca. 35°) – starke Perspektive
- **Schatten und schlechtes Licht** (`07-schatten-schlechtes-licht`): Deutsch, grüne Tafel, harter Schatten quer über der Tafel, dunkel, verrauscht, leicht unscharf
- **Stichpunkte und Definitionen** (`08-stichpunkte-definitionen`): Politik, Whiteboard: Definition im Kasten, Stichpunkte in zwei Ebenen, Unterstreichung
- **Tabelle und Pfeile** (`09-tabelle-pfeile`): Geschichte, grüne Tafel: Pfeilkette, Tabelle mit Kopfzeile und Gitterlinien, ⇒
- **Teilweise unleserlich** (`10-teilweise-unleserlich`): Biologie, dunkle Tafel: ein Wort halb weggewischt, ein Wort unlesbar, Formel mit Indizes

Bilder (Foto, aufbereiteter Ausschnitt, KI-Bilder, Handschrift-Seiten) und das Markup je Szenario liegen im Ausgabeordner.
