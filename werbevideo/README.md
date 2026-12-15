# Werbevideo (TikTok, 30 s)

Hochformat 1080 × 1920, 60 fps, 30,0 s. Zack führt in acht Szenen durch die App:

| Zeit | Szene | Zack sagt |
|---|---|---|
| 0–2,5 s | Getippter Lernzettel wird mit einem Wisch zur Handschrift | „Getippt? Zack – handgeschrieben!“ |
| 2,5–5 s | Schriftart (dreimal gleich) gegen echte Handschrift (jedes Mal anders) | „Keine Schriftart – deine Schrift.“ |
| 5–7,5 s | Echte App: Buchstaben zeichnen | „Einmal deine Buchstaben zeichnen.“ |
| 7,5–12 s | Echte App: Text einfügen, Zack schreibt | „Text rein – zack, fertig!“ |
| 12–16 s | Mindmap, Zeitstrahl, Tabelle (echte Layouts der App) | „Mindmap! Zeitstrahl! Tabelle!“ |
| 16–20,5 s | GoodNotes-Export, ein Wort wird wegradiert | „Und in GoodNotes? Jeder Strich radierbar!“ |
| 20,5–27 s | Adresse wird getippt, Zack schreibt sie von Hand | „Kostenlos, im Browser: deinehandschrift.com“ |
| 27–30 s | Schlussbild mit „ZACK!“ | „Zack!“ |

Alles ist Code: die Bühne zeichnet jedes Bild aus der Zeit `t` (Canvas), Ton und Musik sind
synthetisiert, die Stimme kommt aus einem freien Sprachmodell. Nichts davon gehört zur App oder
wird mit ihr ausgeliefert (der Deploy kopiert nur die App-Dateien).

## Ablauf

Voraussetzungen: Node mit Playwright/Chromium, ffmpeg, Python 3 mit `numpy scipy soundfile
pyloudnorm pedalboard` (für die Stimm-Prüfung zusätzlich `faster-whisper librosa`).

```sh
# 1. Echte App-Aufnahmen (App unverändert, Anmeldung über tests/fake-supabase.js)
node scripts/dev-server.mjs 4200 &
node werbevideo/aufnahme.mjs /tmp/wv/aufnahme

# 2. Stimme schneiden und auf die Szenen legen → stimme.wav + zeitplan.json (Untertitel)
python werbevideo/ton/stimme.py werbevideo/ton/stimme/take_c33.wav \
  werbevideo/ton/stimme/take_c33.whisper.json /tmp/wv/stimme.wav werbevideo/zeitplan.json

# 3. Musik (prozedural, 120 BPM)
python werbevideo/ton/musik.py /tmp/wv/musik.wav

# 4. Bühne starten, Geräusch-Ereignisse und Video rendern
node werbevideo/server.mjs 4300 /tmp/wv &
node werbevideo/render.mjs ereignisse /tmp/wv/ereignisse.json
node werbevideo/render.mjs video /tmp/wv/video.mkv 0 30        # verlustfrei (FFV1, RGB)

# 5. Mischen: −14 LUFS, Spitzen ≤ −1 dBTP (zweite Datei: Fassung ohne Musik)
python werbevideo/ton/mix.py /tmp/wv/musik.wav /tmp/wv/stimme.wav /tmp/wv/ereignisse.json \
  /tmp/wv/mix.wav /tmp/wv/mix_ohne_musik.wav

# 6. Export für TikTok (H.264 High, 60 fps, BT.709, AAC 48 kHz)
ffmpeg -i /tmp/wv/video.mkv -i /tmp/wv/mix.wav -map 0:v -map 1:a \
  -vf "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p" \
  -c:v libx264 -preset slow -profile:v high -level 4.2 -crf 16 -maxrate 20M -bufsize 40M -g 60 -keyint_min 30 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 320k -ar 48000 -movflags +faststart -shortest werbevideo.mp4
```

Einzelbilder zum Prüfen: `node werbevideo/render.mjs bilder <ordner> 1.5 12.3 …`
(mit `DEBUG=1` steht die Zeit oben links).

## Dateien

| Pfad | Inhalt |
|---|---|
| `buehne/` | Die Bühne (Canvas, 1080 × 1920). `buehne.js` enthält Zeitplan `T`, alle Szenen und Zacks Posen; Zack kommt aus `js/zack-rig.js`, die Handschrift aus `js/layout.js`, `js/notes-layout.js` und den Diagramm-Layouts der App |
| `schrift/zack-schrift.json` | Handschrift für das Video (aus „EMS Casual Hand“, SIL OFL 1.1, siehe `schrift/OFL.txt`) |
| `zeitplan.json` | Untertitel mit Wortzeiten, von `ton/stimme.py` erzeugt |
| `ton/stimme/take_c33.wav` | Der verwendete Sprecher-Take (komplett, ungeschnitten) |
| `ton/stimme_erzeugen.py` | Erzeugt Takes mit Qwen3-TTS VoiceDesign (Apache-2.0) |
| `ton/stimme.py` | Schneidet die Sätze an echten Sprechpausen, legt sie auf die Szenen, schreibt den Untertitel-Zeitplan |
| `ton/musik.py`, `ton/geraeusche.py`, `ton/mix.py` | Musik, Geräusche, Endmischung |
| `ton/pruefen/` | Prüfungen: Whisper-Transkript je Take und je Satz, Wortgrenzen-Gegenprobe, Pegel und Klangbalance |
| `aufnahme.mjs`, `render.mjs`, `server.mjs` | App-Aufnahme, Renderer, lokaler Server für die Bühne |
| `export/` | Das fertige Video (`werbevideo-zack-30s.mp4`) und das Titelbild (`cover.png`) |

## Prüfungen, die das fertige Video bestanden hat

- Sprecherspur: Whisper large-v3 erkennt jedes Wort richtig (Ø-Sicherheit 0,98), auch jeden Satz einzeln.
- Untertitel: Wortanfänge per Gegenprobe bestätigt (Abschnitt zwischen zwei Wortanfängen einzeln transkribiert).
- Ton: −14 LUFS integriert, True Peak ≤ −1 dBTP, keine übersteuerten Samples.
- Bild: Text und Zack außerhalb der TikTok-Bedienelemente (oben ~250 px, unten ~450 px, rechts ~150 px frei).
- Export: 1800 Bilder, 30,000 s, H.264 High 4.2, BT.709 (Markenfarben gegen das verlustfreie Bild geprüft,
  SSIM 0,995), Ton nach AAC-Kodierung −14,0 LUFS, True Peak −1,2 dBTP.

## Hinweise zum Veröffentlichen

- Die Stimme ist KI-generiert: beim Hochladen in TikTok „KI-generierter Inhalt“ einschalten.
- Musik und Geräusche sind selbst erzeugt, also frei von Rechten Dritter. Wer lieber einen
  TikTok-Sound unterlegt, nimmt die Fassung ohne Musik.
- Bildschirmaufnahmen zeigen die echte App mit einem Testkonto (keine echten Nutzerdaten).
