#!/usr/bin/env bash
# Baut das fertige Video (Fassung 2, 3D-Bühne) aus Bild und Ton.
# Voraussetzung: audio/vo/S*.wav und render/data/vo.json (siehe README: Stimmen erzeugen, prüfen, auswählen).
#   ./build.sh            alles (Bild in 4 Teilen parallel, Ton, Untertitel, Mux, Cover)
#   TEILE=1 ./build.sh    Bild in einem Durchgang
set -euo pipefail
cd "$(dirname "$0")"
TEILE=${TEILE:-4}
mkdir -p out ../final
node render3d/render.mjs --nur-ereignisse                 # Zeitplan/Geräusche → out/events.json
N=$(python3 -c "import json; print(round(json.load(open('out/events.json'))['total'] * 30))")
rm -f out/teil-*.mp4 out/teile.txt
pids=()
for ((k = 0; k < TEILE; k++)); do
  a=$(( N * k / TEILE )); b=$(( N * (k + 1) / TEILE ))
  von=$(python3 -c "print(f'{$a / 30:.6f}')"); bis=$(python3 -c "print(f'{$b / 30:.6f}')")
  node render3d/render.mjs --von "$von" --bis "$bis" --aus "teil-$k.mp4" > "out/teil-$k.log" 2>&1 &
  pids+=($!)
  echo "file 'teil-$k.mp4'" >> out/teile.txt
done
for p in "${pids[@]}"; do wait "$p" || { echo "Ein Bildteil ist fehlgeschlagen (siehe out/teil-*.log)"; exit 1; }; done
ffmpeg -v error -y -f concat -safe 0 -i out/teile.txt -c copy out/video.mp4   # Bild → out/video.mp4
n=$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 out/video.mp4)
[ "$n" -eq "$N" ] || { echo "Bildzahl $n statt $N"; exit 1; }
python3 audio/mix.py                   # Ton → out/mix.wav
python3 audio/make_srt.py              # → ../final/untertitel.srt
# Ein fertiges Video: H.264 High, Bitrate begrenzt (Datei bleibt unter ~70 MB für Upload und GitHub)
ffmpeg -v error -y -i out/video.mp4 -i out/mix.wav -map 0:v -map 1:a \
  -c:v libx264 -preset slow -crf 18 -maxrate 5.5M -bufsize 11M -profile:v high -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -af apad -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest ../final/schreib-den-test-nicht-teil-1_1080x1920.mp4
ffmpeg -v error -y -ss 1.2 -i out/video.mp4 -frames:v 1 -q:v 2 ../final/cover.jpg
echo "Fertig: ../final/"
