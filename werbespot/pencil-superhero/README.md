# THE PENCIL SUPERHERO: TikTok-Spot für deinehandschrift.com

Animierter Werbespot im Superhelden-Comic-Stil. Ein weißer Stift, der **Epic Pencil**, rettet einen Schüler vor Bergen von Abschreibarbeit und stellt die echten Funktionen der App als Superkräfte vor.

> Dieser Ordner wird **nicht** mit der Website ausgeliefert. `scripts/build-worker.mjs` packt nur die Dateien der App ein.

## Lieferumfang

| Datei | Inhalt |
|---|---|
| [`final/epic-pencil_tiktok_1080x1920.mp4`](final/epic-pencil_tiktok_1080x1920.mp4) | **Finales Video:** 38,0 s, 9:16, mit Musik, Effekten und eingebrannten Untertiteln |
| [`final/epic-pencil_tiktok_1080x1920_ohne-musik.mp4`](final/epic-pencil_tiktok_1080x1920_ohne-musik.mp4) | Gleiches Video nur mit Stimmen und Effekten, z. B. für Musik aus der TikTok-Bibliothek |
| [`final/untertitel.srt`](final/untertitel.srt) | Untertitel als SRT, aus den gemessenen Wortzeiten erzeugt |
| [`SKRIPT.md`](SKRIPT.md) | Finales Skript mit Zeitcodes, Sprechern, Bildtexten und Funktionsprüfung |
| [`STORYBOARD.md`](STORYBOARD.md) + [`storyboard.jpg`](storyboard.jpg) | Storyboard mit 12 Einstellungen, Kamera, Animation und Ton |
| [`epic-pencil-referenz.png`](epic-pencil-referenz.png) | Referenzblatt des Epic Pencil: Posen, Mimik, Farbpalette |
| `audio/` | Stimmen einzeln (Pencil, Schüler), Musik, Soundeffekte, fertiger Mix (FLAC) |
| `produktion/` | Alles zum Neu-Erzeugen: UI-Aufnahme, Stimmen, Sounddesign, Renderer, Comic-Assets |

## Technische Daten (geprüft)

- **Video:** H.264 High, 1080 × 1920, 30 fps, 1140 Frames, CRF 17 (ca. 6 Mbit/s), `faststart`
- **Audio:** AAC 256 kbit/s, 48 kHz Stereo, **−14,0 LUFS** integriert, Spitze −1,2 dBFS
- **Länge:** 38,0 s (Vorgabe 35–40 s)
- **Verständlichkeit:** Der fertige Mix wurde mit faster-whisper erkannt. Alle 11 Sätze kamen richtig heraus, die Musik wird unter der Stimme um bis zu ca. 7 dB abgesenkt.
- **Synchronität:** Mundbewegungen, Wort-Untertitel, Texteinblendungen, Klicks und Hits hängen alle an den gemessenen Wortzeiten (`produktion/render/data/vo.json`).
- **Stil und Figur:** Jede Szene nutzt dieselbe Zeichenfunktion für den Stift (`pencil.js`). Mehrere Kontaktbögen über die ganze Länge wurden geprüft, auch auf Überdeckungen mit den Untertiteln und auf die TikTok-Safe-Zones.

## Wichtige Hinweise vor dem Schalten

1. **Stimmen:** ElevenLabs ist im Free-Tarif gesperrt (Antwort `401 detected_unusual_activity` für Sprache *und* Soundeffekte). Deshalb kommen die Stimmen von **Fish Audio**. Der Stift spricht mit der schon gewählten Comic-Stimme „comic f“. Für den Schüler kam die Stimme „J3“ neu dazu. Zwei weitere Kandidaten wurden getestet („Junger Deutscher Sprecher“, „Warmer junger Mann“). In `produktion/audio/gen_lines.py` lässt sich jede Stimme mit einer Zeile tauschen.
   **Bitte vor bezahlter Werbung prüfen:** Die Nutzungsbedingungen der beiden Community-Stimmen auf fish.audio (kommerzielle Nutzung).
2. **Musik und Soundeffekte** sind komplett selbst synthetisiert (`produktion/audio/sound.py`, keine Samples). Es gibt also keine Lizenzfragen.
3. **Handschrift im Video:** Für die UI-Aufnahmen wurde eine Test-Einstrich-Schrift verwendet (frei lizenzierte Hershey- und EMS-Fonts), keine echte Nutzerschrift. Wirkungsvoller wäre deine eigene, in der App gezeichnete Schrift. Dazu trägst du sie als Schrift-JSON der App in `produktion/capture/capture.mjs` ein, lässt die Aufnahme neu laufen und renderst neu (siehe unten).
4. **Marken:** Kein Apple-Logo und kein Apple-Produktname am Stift. Er trägt ein eigenes Blitz-Emblem. Der Hinweis „Nicht verbunden mit Apple oder GoodNotes.“ steht im Endbild. Das iPad ist ein neutrales Tablet.
5. **„DER BESTE GOODNOTES HACK!“** stand so in der Vorgabe. Eine Alleinstellungs-Behauptung („der beste“) zusammen mit einem fremden Markennamen ist in Deutschland angreifbar (UWG). Eine sicherere Variante wäre z. B. „MEIN GOODNOTES-HACK!“. Das ist eine Zeile in `produktion/render/scenes.js` (Szene 1), danach neu rendern.
6. **GoodNotes-Export** ist in der App „neu und experimentell“. Das steht deshalb als Fußnote im Bild.
7. **TikTok:** Die Stimmen sind KI-generiert. Beim Hochladen den Schalter „KI-generierter Inhalt“ aktivieren und den Spot als Werbung kennzeichnen.

## Neu erzeugen

Voraussetzungen: Node 18+ mit Playwright (Chromium), ffmpeg, Python 3 mit `numpy scipy soundfile` (für die Wortzeiten zusätzlich `faster-whisper`). Systemschrift **Inter**. Bangers und Luckiest Guy liegen bei (OFL).

```bash
cd werbespot/pencil-superhero/produktion
# 1) echte UI-Aufnahmen der App (lokaler Dev-Server + Fake-Supabase, kein echtes Konto)
node capture/capture.mjs
# 2) Stimmen (2 Takes je Satz) + Timing, Mundbewegungen, Wortzeiten
FISH_API_KEY=… python3 audio/gen_lines.py
python3 audio/prep_vo.py
# 3) Sounddesign, Musik, Mix, Mastering auf -14 LUFS
python3 audio/sound.py
(cd audio && ./master.sh mix_raw.wav mix_final.wav)
# 4) Bild rendern (deterministisch, Canvas 2D) und Ton anlegen
node render/render.mjs video.mp4
ffmpeg -i video.mp4 -i audio/mix_final.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -movflags +faststart ../final/epic-pencil_tiktok_1080x1920.mp4
# 5) Untertitel
python3 audio/make_srt.py ../final/untertitel.srt
```

Einzelne Zeitpunkte prüfen: `node render/frames.mjs check.jpg 3.4 12.9 33.9` erzeugt einen Kontaktbogen. Das Referenzblatt kommt aus `node render/snap.mjs sheet.html referenz.png`.

**Aufbau des Renderers:** `lib.js` (Comic-Werkzeuge: Halbton, Strahlen, Speedlines, Bursts, Text), `pencil.js` (Epic Pencil, die einzige Quelle für die Figur), `student.js` (Schüler, Zimmer, Tisch), `scenes.js` (alle Szenen, Übergänge, Untertitel), `assets/ui/` (echte Bildschirmaufnahmen der App, Version 17).
