#!/bin/bash
# Baut das fertige Video aus den vorhandenen Aufnahmen und Stimmen neu (ab Schritt 3 der Anleitung in ../README.md).
# Voraussetzungen: Node mit Playwright (Chromium), ffmpeg, Python 3 mit numpy, scipy, soundfile; Schrift „Inter Display“.
#   bash build.sh
set -e
cd "$(dirname "$0")"
OUT=../final
NAME=ihr-entscheidet_notizen-oder-darkmode_1080x1920
mkdir -p "$OUT"
node render/export.mjs                       # Geräusch-Zeiten und Untertitel aus den Szenen
python3 audio/sound.py                       # Musik, Geräusche, Mix
bash audio/master.sh audio/mix_raw.wav audio/mix.wav
bash audio/master.sh audio/mix_raw_ohne_musik.wav audio/mix_ohne_musik.wav
node render/render.mjs video.mp4 30          # Bild
ffmpeg -hide_banner -loglevel error -y -i video.mp4 -i audio/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$OUT/$NAME.mp4"
ffmpeg -hide_banner -loglevel error -y -i video.mp4 -i audio/mix_ohne_musik.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$OUT/${NAME}_ohne-musik.mp4"
python3 audio/make_srt.py "$OUT/untertitel.srt" > /dev/null
node render/snap.mjs cover.png 4.25 && ffmpeg -hide_banner -loglevel error -y -i cover.png -q:v 2 "$OUT/cover.jpg" && rm cover.png
echo "fertig: $OUT/$NAME.mp4"
