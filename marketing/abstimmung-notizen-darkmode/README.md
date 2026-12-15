# TikTok „Ihr entscheidet: Ästhetische Notizen oder Dark Mode?“

Abstimmungsvideo für deinehandschrift.com im Stil von Novaire (@novaireapp). Die Community soll in den Kommentaren wählen, welche Funktion als Nächstes kommt: **Ästhetische Notizen** oder **Dark Mode**.

> Dieser Ordner wird **nicht** mit der Website ausgeliefert. `scripts/build-worker.mjs` packt nur die Dateien der App ein. An der App selbst ist nichts geändert.

## Lieferumfang

| Datei | Inhalt |
|---|---|
| [`final/ihr-entscheidet_notizen-oder-darkmode_1080x1920.mp4`](final/ihr-entscheidet_notizen-oder-darkmode_1080x1920.mp4) | **Fertiges Video:** 45,8 s, 9:16, mit Stimme, Musik, Geräuschen und Untertiteln im Bild |
| [`final/ihr-entscheidet_notizen-oder-darkmode_1080x1920_ohne-musik.mp4`](final/ihr-entscheidet_notizen-oder-darkmode_1080x1920_ohne-musik.mp4) | Gleiches Video nur mit Stimme und Geräuschen, z. B. für einen Sound aus der TikTok-Bibliothek |
| [`final/untertitel.srt`](final/untertitel.srt) | Untertitel als SRT, aus den gemessenen Wortzeiten |
| [`final/cover.jpg`](final/cover.jpg) | Titelbild (Frage mit den zwei Optionen) |
| [`SKRIPT.md`](SKRIPT.md) | Sprechertext, Ablauf im Bild mit Zeiten, was von Novaire übernommen und was angepasst ist |
| `produktion/` | Alles zum Neu-Erzeugen: App-Aufnahmen, Notizen-Vorschauen, Stimme, Ton, Renderer |

## Technische Daten (geprüft)

- **Video:** H.264 High, 1080 × 1920, 30 fps, `faststart`
- **Ton:** AAC 256 kbit/s, 48 kHz Stereo, −14 LUFS integriert, Spitze unter −1 dBTP
- **Länge:** 45,8 s
- **Sichere Zonen:** Text und Bilder bleiben links von den TikTok-Knöpfen und über der Beschreibung (geprüft auf Kontaktbögen mit eingezeichneten Zonen).
- **Synchron:** Jede Texteinblendung, jeder Tipp und jedes Geräusch hängt an einem Wort der Aufnahme (`produktion/render/data/vo.json`). Der Takt der Musik ist so gewählt, dass die Taktanfänge auf die Szenenwechsel fallen.

## Vor dem Posten

1. **Option 1 heißt „Ästhetische Notizen“.** Der vorgegebene Schlusssatz ist wörtlich übernommen, nur „Lernzettel“ ist durch „Notizen“ ersetzt: „Ihr entscheidet! Schreibt in die Kommentare: Ästhetische Notizen oder Dark Mode. Ihr habt 2 Tage Zeit. Die Funktion mit den meisten Stimmen setzen wir als Nächstes um!“
2. **Beide Optionen sind Vorschauen.** Die Notizen-Designs und die dunkle Website gibt es so noch nicht. Im Video heißen sie „Option eins“ und „Option zwei“, und der Schalter trägt den Zusatz „Vorschau“. Alles andere (Startseite, Schreiben, Mindmap, Zeitstrahl, Export, Notizen von heute) sind echte Aufnahmen der App (Version 77).
3. **Neutral:** Die Abstimmungsbalken im Video laufen gleich auf und zeigen „?“. Keine Option wird bevorzugt.
4. **KI-Stimme:** Die Stimme ist die Kanalstimme „Jonas-Design 2“ (Fish Audio, mit Voice Design erzeugt). Beim Hochladen den Schalter „KI-generierter Inhalt“ einschalten. Für bezahlte Werbung bitte die Bedingungen des Fish-Audio-Tarifs zur kommerziellen Nutzung prüfen.
5. **Musik und Geräusche** sind komplett selbst synthetisiert (`produktion/audio/sound.py`, keine Samples, keine Lizenzfragen).
6. **Marken:** GoodNotes wird nur als Exportziel genannt, wie in der App. Es gibt kein fremdes Logo im Video.
7. **Nach 2 Tagen** die Kommentare auszählen und das Ergebnis am besten in einem kurzen Folgevideo zeigen.

Vorschlag für die Beschreibung:

> Ihr entscheidet! 📝 Ästhetische Notizen oder 🌙 Dark Mode? Schreibt's in die Kommentare, ihr habt 2 Tage Zeit. #lernen #schule #notizen #darkmode #goodnotes #studytok

## Neu erzeugen

Voraussetzungen: Node mit Playwright (Chromium), ffmpeg, Python 3 mit `numpy scipy soundfile`, Systemschrift **Inter Display** und **Noto Color Emoji**. Caveat, Logo und Zack kommen direkt aus dem Repo.

```bash
cd marketing/abstimmung-notizen-darkmode/produktion
# 1) echte Aufnahmen der App, hell und als Dark-Mode-Vorschau (lokaler Dev-Server + Fake-Supabase, kein echtes Konto)
node capture/capture.mjs
# 2) die vier Notizen-Designs (prüft, dass genau der Notizen-Text drinsteht)
node capture/notizen.mjs
# 3) Stimme (nur nötig, wenn sich der Text ändert): 2 Takes je Teil, Wortzeiten, Zusammenschnitt
python3 audio/gen_vo.py && python3 audio/asr_vo.py && python3 audio/prep_vo.py
# 4) Ton, Bild, Untertitel und Titelbild → ../final
bash build.sh
# 5) Verständlichkeit des fertigen Mixes prüfen (Fish-ASR)
python3 audio/check_mix.py ../final/ihr-entscheidet_notizen-oder-darkmode_1080x1920.mp4
```

Einzelne Zeitpunkte prüfen: `node render/frames.mjs check.jpg 1.2 18.6 28.8 44.5` erzeugt einen Kontaktbogen mit eingezeichneten TikTok-Zonen.

**Aufbau:** `capture/capture.mjs` nimmt die App auf und erzeugt die Dark-Mode-Vorschau nur im Screenshot (Farben werden umgerechnet, die App bleibt unverändert). `capture/notizen.mjs` setzt die Notizen-Designs mit dem echten Layout-Code der App (`js/layout.js`). `render/lib.js` enthält die Novaire-Bausteine (Wort-für-Wort-Text, Sticker, Chips, Karten, Geräte-Rahmen, Lichtblitz), `render/scenes.js` alle Szenen, Untertitel, Zack und die Geräusch-Zeiten.
