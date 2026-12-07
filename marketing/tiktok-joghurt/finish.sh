#!/usr/bin/env bash
# Bild (build/video.mp4) + Ton (build/mix.wav) → build/joghurt-tiktok.mp4, Lautheit −14 LUFS (2 Durchgänge)
set -euo pipefail
cd "$(dirname "$0")/build"
M=$(ffmpeg -hide_banner -i mix.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
g() { echo "$M" | python3 -c "import json,sys;print(json.load(sys.stdin)['$1'])"; }
ffmpeg -v error -y -i video.mp4 -i mix.wav \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=48000" \
  -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart joghurt-tiktok.mp4
ffprobe -v error -show_entries format=duration,size -of default=nw=1 joghurt-tiktok.mp4
ffmpeg -nostats -i joghurt-tiktok.mp4 -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|Peak):" | tail -2
