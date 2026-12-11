# TikTok-Generator

Erzeugt Hochkant-Videos (1080×1920, 30 fps) mit Zack aus einem Drehbuch. Bild und Ton entstehen vollständig hier: Figuren als SVG, Handschrift aus dem echten Layout-Code der App, Geräusche und Musik synthetisch. Es gibt also keine fremden Bilder, Samples oder Musikstücke. Der Ordner wird nicht mit der Webseite ausgeliefert (`scripts/build-worker.mjs` und `deploy.yml` kopieren ihn nicht).

Vor jeder Änderung an Zack zuerst `MASKOTTCHEN.md` lesen.

## Ablauf

```bash
# 1. Sprache erzeugen (Fish Audio). Nur nötig, wenn Text oder Stimme im Drehbuch geändert wurden:
#    bestehende mp3s bleiben, sonst --neu anhängen (kostet jedes Mal Guthaben)
FISH_API_KEY=… node scripts/tiktok/tts.mjs scripts/tiktok/deutschlehrerin.json

# 2. Aufnahmen prüfen (Whisper) und Wort-Zeitpunkte für die Untertitel schreiben
python3 scripts/tiktok/align.py scripts/tiktok/deutschlehrerin.json

# 3. Handschrift-Blätter neu erzeugen (nur bei Änderungen in handwriting.mjs)
node scripts/tiktok/handwriting.mjs

# 4. Video rendern → scripts/tiktok/out/deutschlehrerin.mp4
node scripts/tiktok/render.mjs deutschlehrerin
```

Zum Prüfen gibt es Standbilder (`--standbild 3.5,12,40` → `out/standbilder/`), einen Ausschnitt (`--von 10 --bis 20`) und `--ohne-ton`. Die Bühne lässt sich auch im Browser öffnen (nach einem ersten Lauf von `render.mjs`, der die Aufnahme der Startseite `out/site.png` anlegt): `node scripts/dev-server.mjs 4200` und dann `http://localhost:4200/scripts/tiktok/stage/stage.html?skript=deutschlehrerin`.

Voraussetzungen: Node 20+, Playwright mit Chromium, ffmpeg, python3 mit `numpy`, `scipy` und `faster-whisper`.

## Dateien

| Datei | Inhalt |
|---|---|
| `deutschlehrerin.json` | Drehbuch: Stimme, Zeilen (gesprochener Text `tts`, Untertitel `subs`, Szene, Uhrzeit). In `subs` wird `*rot*` rot und `_gelb_` gelb. |
| `tts.mjs` | Text → Sprache, eine mp3 pro Zeile nach `audio/<name>/` |
| `align.py` | Stille abschneiden, mit Whisper gegenprüfen, `audio/<name>/timing.json` schreiben |
| `handwriting.mjs` | Aufsatz, Tafel usw. als Strich-Pfade nach `stage/handschrift.json` (über `js/layout.js` wie in der App) |
| `stage/stage.js` | Bühne: Roulette, alle Szenen, Untertitel, HUD; auch die Liste der Geräusch-Zeitpunkte |
| `stage/characters.js` | Figuren (Deutschlehrerin, Kind, Monster, Beschützer) als SVG |
| `mix.py` | Tonspur: Sprecher, Geräusche, Musik, Absenken unter der Stimme, Lautheit −14 LUFS |
| `render.mjs` | Startet Server und Chromium, nimmt Bild für Bild auf, setzt mit ffmpeg zusammen |
| `fonts/` | Anton und Oswald (SIL Open Font License, Lizenztexte daneben) |

`out/` und die `.wav`-Dateien unter `audio/` werden bei jedem Lauf neu erzeugt und sind nicht im Repository.

## Hinweise

- Den API-Schlüssel nie ins Repository schreiben. In der Cloud-Umgebung setzt ihn der Proxy ein (`FISH_API_KEY=dummy` und `NODE_USE_ENV_PROXY=1`).
- Keine geschützten Figuren (Filmfiguren, Marken) und keine echten Personen nachbilden, auch keine Stimmen echter Personen. Die Monster im Roulette sind allgemeine Typen.
- Konkurrenz nie namentlich nennen und nichts behaupten, was nicht für alle stimmt. Erlaubt ist z. B. „Die erste App will ein Abo“, nicht „Alle anderen kosten Geld“.
- Neues Video: Drehbuch kopieren, Szenen in `stage.js` (`SCENES`) und Geräusche in `buildSfx` ergänzen, dann die Schritte oben.
