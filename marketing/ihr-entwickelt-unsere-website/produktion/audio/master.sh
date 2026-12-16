#!/bin/bash
# Zweistufige Lautheitsanpassung (EBU R128) auf TikTok-taugliche -14 LUFS / -2 dBTP (nach AAC unter -1 dBTP), 48 kHz.
#   bash audio/master.sh in.wav out.wav
set -e
in=$1; out=$2
J=$(ffmpeg -hide_banner -nostats -i "$in" -af loudnorm=I=-14:TP=-2.0:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { echo "$J" | python3 -c "import json,sys;print(json.load(sys.stdin)['$1'])"; }
ffmpeg -hide_banner -loglevel error -y -i "$in" -af "loudnorm=I=-14:TP=-2.0:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true,aresample=48000" -ar 48000 -c:a pcm_s24le "$out"
