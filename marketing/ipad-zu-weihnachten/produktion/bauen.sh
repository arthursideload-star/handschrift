#!/bin/bash
# Baut das fertige Video von Anfang bis Ende:
#   bash bauen.sh stumm      ohne Ton            → ../final/ipad-zu-weihnachten_stumm.mp4, cover.jpg, untertitel.srt
#   bash bauen.sh stimmen    mit Stimmen und Ton → ../final/ipad-zu-weihnachten_mit-stimmen.mp4 und …_mit-stimmen_ohne-musik.mp4
# ZIEL=<ordner> legt das Ergebnis woanders ab, ENTWURF=1 packt schneller. Bei Code 2 oder 3 steht in der Ausgabe, was fehlt.
set -e
cd "$(dirname "$0")"
F=${1:-stumm}; ZIEL=${ZIEL:-../final}; NAME=ipad-zu-weihnachten
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT; mkdir -p "$ZIEL"
python3 -c 'import numpy, scipy' 2>/dev/null || pip install -q numpy scipy
[ -f daten/handschrift.json ] || node handschrift-backen.mjs
if [ "$F" = stimmen ]; then python3 stimmen.py $STIMMEN_OPT; fi
node zeitplan.mjs "$F"
if [ "$F" = stumm ]; then
  node render.mjs "$ZIEL/${NAME}_stumm.mp4" stumm
  node cover.mjs "$ZIEL/cover.jpg" stumm
  node srt.mjs stumm "$ZIEL/untertitel.srt"
  python3 pruefen.py stumm "$ZIEL/${NAME}_stumm.mp4"
else
  # Bild und Ton gleichzeitig
  node render.mjs "$TMP/bild.mp4" stimmen & R=$!
  node geraeusche.mjs stimmen
  python3 ton.py "$TMP" stimmen
  wait $R
  for v in "" -ohne-musik; do
    ffmpeg -v error -y -i "$TMP/bild.mp4" -i "$TMP/mix$v.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ar 48000 -movflags +faststart "$ZIEL/${NAME}_mit-stimmen${v/-ohne/_ohne}.mp4"
  done
  node srt.mjs stimmen "$ZIEL/untertitel_mit-stimmen.srt"
  python3 pruefen.py stimmen "$ZIEL/${NAME}_mit-stimmen.mp4" "$ZIEL/${NAME}_mit-stimmen_ohne-musik.mp4"
fi
ls -la "$ZIEL"
