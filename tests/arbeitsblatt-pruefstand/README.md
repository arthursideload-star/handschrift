# Arbeitsblatt-Prüfstand

Realistische Arbeitsblätter werden als PDF gedruckt (Playwright/Chromium), durch die App-Logik geschickt und
automatisch gegen die bekannten Soll-Felder geprüft (Antwort im richtigen Feld? auf den Linien? richtig in die
Lücken? nichts über Gedrucktem?).

```
node tests/arbeitsblatt-pruefstand/run.mjs --all  --font /tmp/ws-real/font.json --out /tmp/ps   # alle 125 Blätter
node tests/arbeitsblatt-pruefstand/run.mjs --set3 --font … --out …                                # nur die 86 generierten
node tests/arbeitsblatt-pruefstand/run.mjs --set4 --font … --out …                                # 79 Kontrollblätter (nicht zum Verbessern benutzt)
node tests/arbeitsblatt-pruefstand/run.mjs --set5 --photo --seiten /tmp/s5                        # Kreuzworträtsel und Brüche; --set6 = Kontrollblätter dazu
node tests/arbeitsblatt-pruefstand/run.mjs --set7 --photo --seiten /tmp/s7                        # Lücken mitten im Wort; --set8 = Kontrollblätter dazu (auch neue Themen)
node tests/arbeitsblatt-pruefstand/nachrechnen.mjs /tmp/s5 [Name]                                # danach ohne Browser in Sekunden nachrechnen
node tests/arbeitsblatt-pruefstand/run.mjs gen-zweiSpalten --set3 --dbg …                         # Filter + Debug-Ausgabe
```

* `sheets.mjs`, `sheets2.mjs` – 39 von Hand gebaute Blätter (+ `keys.mjs`: Soll-Texte)
* `sheets3.mjs` – Generator mit festem Zufallsstart: 20 Familien (freie Felder, Linien, Teilaufgaben, Lückensätze,
  Spalten, Gleichungen, Wortlücken in Tabellen, Versuche, kariert, Kästen, zwei Spalten/Seiten, Englisch …) ×
  Nummerierungsstile (`1.`, `1)`, `1`, `Aufgabe 1`, `A1`, …) × ChatGPT-Antwortstile (`1.`, `**Aufgabe 1**` mit
  Einleitung/Schlusssatz, `### Aufgabe 1`, Aufzählung ohne Nummern, …). Die Soll-Positionen stammen aus
  `data-field`/`data-wline`/`data-blank` im HTML.
* Wertung streng: ≥ 97 % der Schriftpunkte im Feld, Texte vorhanden, Grundlinien ≤ 1,2 mm neben der Linie,
  Schrifthöhe 2,4–6 mm, jede Lücke einzeln geprüft.
