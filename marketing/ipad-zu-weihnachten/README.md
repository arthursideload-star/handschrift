# TikTok „POV: Du hast ein iPad zu Weihnachten bekommen“

Hochformat-Video, 22 Sekunden, 1080 × 1920, 60 Bilder pro Sekunde. Tag für Tag platzt eine Erwartung: Akku leer, 40 Vorlagen geladen, nichts geschrieben, Schrift wie in der 2. Klasse. Am letzten Ferientag schreibt Zack den Text in der eigenen Schrift.

Gerade gibt es die Fassung **ohne Ton**. Die Stimmen kommen später mit einem einzigen Prompt dazu: **[STIMMEN-PROMPT.md](STIMMEN-PROMPT.md)**.

Dieser Ordner gehört nicht zur Webseite und wird nicht veröffentlicht.

## Fertige Dateien (`final/`)

| Datei | Inhalt |
|---|---|
| `ipad-zu-weihnachten_stumm.mp4` | das Video ohne Tonspur |
| `cover.jpg` | Titelbild |
| `caption.txt` | Beschreibung und Hashtags |
| `untertitel.srt` | Untertitel, falls eine Plattform sie braucht (im Video stehen sie schon) |

## Neu bauen

Voraussetzungen: Node mit Playwright und Chromium, Python 3, ffmpeg. `numpy` und `scipy` installiert das Bauskript bei Bedarf.

```sh
cd marketing/ipad-zu-weihnachten/produktion
bash bauen.sh stumm      # ohne Ton
bash bauen.sh stimmen    # mit Stimmen, Geräuschen und Musik
```

Beides endet mit einer Prüfung (Bildzahl, Format, Lesezeiten, Lautstärke, Sitz jeder Stimme). Nur wenn dort „ALLES IN ORDNUNG“ steht, ist das Video fertig.

## Wie es aufgebaut ist

`drehbuch.json` ist die einzige Stelle für Sätze, Sprecher und Mindestzeiten. Daraus rechnet `zeitplan.mjs`, wann welches Wort dran ist. Ohne Stimmen nimmt es ein geschätztes Lesetempo, mit Stimmen die echte Länge der Aufnahmen. Bild, Untertitel, Geräusche und Musik lesen alle denselben Zeitplan. Deshalb passt nach neuen Stimmen alles von allein.

| Datei in `produktion/` | Aufgabe |
|---|---|
| `drehbuch.json` | Sätze, Regie, eingeblendete Wörter, Stimmen |
| `zeitplan.mjs` | Zeitplan aus dem Drehbuch oder aus den Aufnahmen |
| `stimmen.py` | holt die Stimmen, schneidet Stille weg, bestimmt die Wortzeiten |
| `buehne/` | die Zeichnung: Schreibtisch, iPad, Hände, Zack, alle neun Szenen |
| `handschrift-backen.mjs` | schreibt den Text mit der echten Technik der App (`js/layout.js`) und ihrer Beispielschrift |
| `render.mjs` | Bilder zeichnen und als Video packen |
| `klang.py`, `ton.py` | Geräusche und Musik (alles selbst erzeugt, keine fremden Samples), Mischung auf −14 LUFS |
| `pruefen.py` | prüft die fertigen Dateien |
| `bogen.mjs` | Kontrollbilder, auf Wunsch mit den Flächen, die TikTok verdeckt |
| `probe-server.py` | nachgebautes ElevenLabs zum Testen, verbraucht kein Guthaben |

## Rechte

Zeichnungen, Geräusche und Musik sind selbst gemacht. Schriften: Inter (OFL, `produktion/schrift/OFL.txt`) und Caveat aus der App. Zack hält sich an `MASKOTTCHEN.md`. „iPad“ wird nur als Wort genannt, das gezeichnete Gerät trägt kein Logo.
