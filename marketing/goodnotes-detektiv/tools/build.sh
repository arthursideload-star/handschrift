#!/usr/bin/env bash
# Baut das fertige Video: Bilder rendern → Klangspur → Lautheit (−14 LUFS, TP −1) → MP4 (H.264/AAC).
#   PY=/pfad/zu/python-mit-numpy-scipy bash tools/build.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PY=${PY:-python3}
OUTMP4=${1:-out/goodnotes-detektiv_1080x1920.mp4}

node tools/render.mjs --meta                      # out/cues.json + out/untertitel.srt
rm -rf out/frames
node tools/render.mjs --frames --workers 3        # out/frames/00000.jpg …
"$PY" tools/sound.py                              # out/mix_raw.wav + out/stems/

J=$(ffmpeg -hide_banner -nostats -i out/mix_raw.wav -af loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
M=$(echo "$J" | python3 -c "import json,sys;d=json.load(sys.stdin);print(f\"measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}\")")
ffmpeg -hide_banner -y -loglevel error -i out/mix_raw.wav -af "loudnorm=I=-14:TP=-1.0:LRA=11:$M:linear=true,aresample=48000" -c:a pcm_s16le out/mix.wav

ffmpeg -hide_banner -y -loglevel error -framerate 30 -i out/frames/%05d.jpg -i out/mix.wav \
  -map 0:v -map 1:a -c:v libx264 -preset slow -crf 19 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest "$OUTMP4"
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact "$OUTMP4"
