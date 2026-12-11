# TikTok „Reihe vier“

Quellen für ein 37-Sekunden-TikTok (9:16, 1080×1920, 60 fps). Handlung: Die Lehrerin sammelt Hausaufgaben ein, Reihe für Reihe. Der Schüler in Reihe vier hat nichts, tippt die Aufgabe in deinehandschrift.com und hat das Blatt in seiner Handschrift. Er radiert in GoodNotes, die Lehrerin sagt „Geht doch.“

Dieser Ordner gehört nicht zur Webseite. Der Deploy kopiert nur die Ordner, die in `.github/workflows/deploy.yml` und `scripts/build-worker.mjs` stehen, `marketing/` gehört nicht dazu.

Fertige Videos, WAV-Dateien und Kontrollbilder werden nicht eingecheckt (siehe `.gitignore`).

## Was wo liegt

| Datei | Inhalt |
|---|---|
| `stimme/script.json` | Skript: Sprecher, gesprochener Text mit Regieanweisungen in `[…]`, Untertitel |
| `stimme/elevenlabs.json` | Stimmen, Modell und Texte mit Regieanweisungen für ElevenLabs |
| `stimme/generate.py` | Alternative: spricht alle Zeilen mit Fish Audio (Modell `drama-3`) → `d3_*.wav` |
| `stimme/process.py` | kürzt lange Pausen, macht das Tempo 1,1-mal schneller (Tonhöhe bleibt), Wortzeiten per Spracherkennung → `p_*.wav`, `words.json` |
| `timeline.py` | baut aus `words.json` die Zeitleiste mit Wort-für-Wort-Untertiteln → `timeline.js` |
| `gen-hw.mjs` | schreibt die Mathe-Hausaufgabe mit dem echten Layout-Code der App (`js/layout.js`, `js/paper.js`) und der Testschrift aus `tests/bots/lib/glyphs.mjs` → `hw.js` |
| `scene.html`, `scene.js` | die Animation. `render(t)` zeichnet das Bild zur Sekunde `t`. Zack-Grafiken und Caveat kommen direkt aus dem Repo. |
| `events.cjs` | schreibt Szenen- und Einsammelzeiten nach `events.json` (für den Ton) |
| `audio.py` | Ton: Stimmen, selbst erzeugte Effekte und Musikbett (keine fremden Samples), Ducking, Begrenzer |
| `render.cjs` | rendert Kontrollbilder oder das ganze Video mit Playwright und ffmpeg |

Zack hält sich an `MASKOTTCHEN.md`: nur Zack (kein Karo, kein Gummi), eine Pose pro Szene, immer unten links außerhalb der TikTok-Bedienung, am Ende kommt „ZACK!“.

## Neu bauen

Voraussetzungen: Node mit Playwright und Chromium, Python 3 mit numpy, ffmpeg mit rubberband. `process.py` nutzt die Spracherkennung von Fish Audio für die Wortzeiten, dafür einen Schlüssel in `FISH_API_KEY` setzen.

```sh
cd marketing/tiktok-reihe-vier

# 1. Stimmen (nur wenn sich Text oder Stimme ändert, kostet Guthaben)
#    d3_<id>.wav aus ElevenLabs nach stimme/ legen (siehe unten), dann:
(cd stimme && python3 process.py)

# 2. Zeitleiste und Hausaufgabe
python3 timeline.py stimme
node gen-hw.mjs            # nur wenn sich der Hausaufgaben-Text ändert

# 3. Kontrollbilder ansehen
node render.cjs stills /tmp/kontrolle 1,8,15,20,24,27,30,35

# 4. Ton
node events.cjs
python3 audio.py stimme mix          # → mix.wav und mix_ohne_musik.wav

# 5. Bild (etwa 2 Minuten) und zusammenfügen
node render.cjs video bild.mp4 60
ffmpeg -i bild.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart tiktok.mp4
ffmpeg -i bild.mp4 -i mix_ohne_musik.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart tiktok_ohne_musik.mp4
```

Ändert sich nur das Bild, reichen die Schritte 3 und 5 mit den vorhandenen WAV-Dateien.

## Stimmen

Aktuell: ElevenLabs, Modell `eleven_v4`, über den ElevenLabs-Connector erzeugt. Schüler: „Timon – Energetic & Clear“ (`0i5UT3fATBWphA0jBZug`). Lehrerin: „Laura – Upbeat & Energetic“ (`LB5G0Z4EP98YaEgL654m`). Die Texte mit Regieanweisungen stehen in `stimme/elevenlabs.json`. Jede Zeile als `stimme/d3_<id>.wav` speichern, dann ab `process.py` wie oben weitermachen.

`stimme/generate.py` ist der ältere Weg über Fish Audio und steht nur noch als Alternative da.

Erzeugt mit einem ElevenLabs-Gratiskonto. Das ist nur für nicht-kommerzielle Nutzung gedacht. Für Anzeigen oder Kooperationen mit einem bezahlten Tarif neu erzeugen.
