#!/usr/bin/env bash
# Baut das fertige Video aus Bühne und Ton. Voraussetzung: audio/vo/*.wav und render/data/vo.json
# (sonst vorher: python3 audio/gen_vo.py && ASR (siehe README) && python3 audio/pick.py && python3 audio/prep_vo.py).
set -euo pipefail
cd "$(dirname "$0")"
node render/render.mjs                 # Bild → out/video.mp4, Zeitplan/Geräusche → out/events.json
python3 audio/mix.py                   # Ton → out/mix.wav, out/mix_ohne_musik.wav
python3 audio/make_srt.py              # → ../final/untertitel.srt
for v in "" "_ohne-musik"; do
  a=out/mix${v//-/_}.wav
  ffmpeg -v error -y -i out/video.mp4 -i "$a" -map 0:v -map 1:a \
    -c:v libx264 -preset slow -crf 18 -maxrate 8M -bufsize 16M -profile:v high -pix_fmt yuv420p \
    -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
    -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest "../final/schreib-den-test-nicht-teil-1_1080x1920${v}.mp4"
done
ffmpeg -v error -y -ss 1.2 -i out/video.mp4 -frames:v 1 -q:v 3 ../final/cover.jpg
echo "Fertig: ../final/"
