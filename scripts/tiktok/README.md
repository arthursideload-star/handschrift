# TikTok-Generator

Erzeugt Hochkant-Videos (1080×1920, 30 fps) mit Zack aus einem Drehbuch. Bild und Ton entstehen vollständig hier: Figuren als SVG, Handschrift aus dem echten Layout-Code der App, Geräusche und Musik synthetisch. Es gibt also keine fremden Bilder, Samples oder Musikstücke. Der Ordner wird nicht mit der Webseite ausgeliefert (`scripts/build-worker.mjs` und `deploy.yml` kopieren ihn nicht).

Vor jeder Änderung an Zack zuerst `MASKOTTCHEN.md` lesen.

## Ablauf

```bash
# 1. Sprache: liegt als eine mp3 pro Zeile in audio/<name>/ (siehe „Stimme“ unten).
#    Nur für Drehbücher mit Fish-Stimme ("provider": "fish") erzeugt tts.mjs sie neu:
FISH_API_KEY=… node scripts/tiktok/tts.mjs scripts/tiktok/<name>.json

# 2. Aufnahmen prüfen (Whisper) und Wort-Zeitpunkte für die Untertitel schreiben
python3 scripts/tiktok/align.py scripts/tiktok/deutschlehrerin.json

# 3. Handschrift-Blätter neu erzeugen (nur bei Änderungen in handwriting.mjs)
node scripts/tiktok/handwriting.mjs

# 4. Video rendern → scripts/tiktok/out/deutschlehrerin.mp4
node scripts/tiktok/render.mjs deutschlehrerin
```

Zum Prüfen gibt es Standbilder (`--standbild 3.5,12,40` → `out/standbilder/`), einen Ausschnitt (`--von 10 --bis 20`) und `--ohne-ton`. Die Bühne lässt sich auch im Browser öffnen (nach einem ersten Lauf von `render.mjs`, der die Aufnahme der Startseite `out/site.png` anlegt): `node scripts/dev-server.mjs 4200` und dann `http://localhost:4200/scripts/tiktok/stage/stage.html?skript=deutschlehrerin`.

Voraussetzungen: Node 20+, Playwright mit Chromium, ffmpeg, python3 mit `numpy`, `scipy` und `faster-whisper`.

## Stimme

`deutschlehrerin` spricht die ElevenLabs-Stimme „Jonas – Deep, Clear“ (`rE9Do9cqtRVOXi2fNKRD`, Modell `eleven_v4`), erzeugt über den ElevenLabs-Connector. So entstanden die Aufnahmen:

- Mehrere Zeilen als ein Abschnitt, mit `[pause]` dazwischen und Vortrags-Tags wie `[dramatically]`, `[sarcastic]`, `[confident]` (pro Zeile im Drehbuch unter `tag`). Ein Abschnitt am Stück klingt natürlicher als einzelne Sätze.
- Je Abschnitt zwei Varianten, in den Pausen in einzelne Zeilen geschnitten (Mitte der längsten stillen Strecke, damit kein Wortanfang fehlt).
- Pro Zeile die Variante, die Whisper (small und medium) am sichersten als den Drehbuchtext erkennt.
- Wo ein Wort falsch klang, die Aussprache mit Lautschrift zwischen Schrägstrichen erzwungen: `/zɛks/` für „Sechs“, `/tsak/` für „Zack“.

Die genauen Texte und welche Variante wohin gehört, stehen in `audio/deutschlehrerin/quelle.json`. Wer einzelne Zeilen neu aufnimmt: gleiche Stimme und gleiches Modell nehmen, als `<id>.mp3` ablegen, danach Schritt 2.

## Dateien

| Datei | Inhalt |
|---|---|
| `deutschlehrerin.json` | Drehbuch: Stimme, Zeilen (gesprochener Text `tts`, Untertitel `subs`, Szene, Uhrzeit). In `subs` wird `*rot*` rot und `_gelb_` gelb. `pre` ist die Pause vor der Zeile, `lead`, wie lange vorher ihre Szene beginnt (Standard 0,12 s). |
| `tts.mjs` | Text → Sprache mit Fish Audio, eine mp3 pro Zeile nach `audio/<name>/` |
| `audio/<name>/` | Aufnahmen (`l01.mp3` …), `timing.json` mit Wort-Zeitpunkten, bei ElevenLabs `quelle.json` |
| `align.py` | Stille abschneiden, mit Whisper gegenprüfen, `audio/<name>/timing.json` schreiben |
| `handwriting.mjs` | Aufsatz, Tafel usw. als Strich-Pfade nach `stage/handschrift.json` (über `js/layout.js` wie in der App) |
| `stage/stage.js` | Bühne: Roulette, alle Szenen, Untertitel, HUD; auch die Liste der Geräusch-Zeitpunkte |
| `stage/characters.js` | Figuren (Deutschlehrerin, Kind, Monster, Beschützer) als SVG |
| `mix.py` | Tonspur: Sprecher, Geräusche, Musik, Absenken unter der Stimme, Lautheit −14 LUFS |
| `render.mjs` | Startet Server und Chromium, nimmt Bild für Bild auf, setzt mit ffmpeg zusammen |
| `fonts/` | Anton und Oswald (SIL Open Font License, Lizenztexte daneben) |

`out/` und die `.wav`-Dateien unter `audio/` werden bei jedem Lauf neu erzeugt und sind nicht im Repository.

## Hinweise

- API-Schlüssel nie ins Repository schreiben. In der Cloud-Umgebung setzt sie der Proxy ein (z. B. `FISH_API_KEY=dummy` und `NODE_USE_ENV_PROXY=1`).
- Keine geschützten Figuren (Filmfiguren, Marken) und keine echten Personen nachbilden, auch keine Stimmen echter Personen. Die Monster im Roulette sind allgemeine Typen.
- Konkurrenz nie namentlich nennen und nichts behaupten, was nicht für alle stimmt. Erlaubt ist z. B. „Die erste App will ein Abo“, nicht „Alle anderen kosten Geld“.
- Neues Video: Drehbuch kopieren, Szenen in `stage.js` (`SCENES`) und Geräusche in `buildSfx` ergänzen, dann die Schritte oben.
