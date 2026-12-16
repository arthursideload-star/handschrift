"""Prüft, ob der fertige Mix (mit Musik und Geräuschen) gut verständlich ist: Fish-ASR über die ganze Tonspur,
Vergleich mit dem Sprechertext (Wortfehlerrate). Aufruf: python3 audio/check_mix.py ../final/<video>.mp4"""
import json, os, subprocess, sys, tempfile
from asr_vo import SPOKEN, norm, wer
src = sys.argv[1]
with tempfile.TemporaryDirectory() as d:
    mp3 = os.path.join(d, 'mix.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-b:a', '128k', mp3], check=True)
    r = subprocess.run(['curl', '-s', '-m', '180', '-X', 'POST', 'https://api.fish.audio/v1/asr', '-H', 'Authorization: Bearer ' + os.environ.get('FISH_API_KEY', 'dummy'),
                        '-F', 'language=de', '-F', 'ignore_timestamps=true', '-F', f'audio=@{mp3}'], capture_output=True, text=True)
res = json.loads(r.stdout)
ref = ' '.join(SPOKEN[k] for k in ("p1", "p2", "p3", "p4", "p5"))
print('erkannt:', res.get('text'))
print(f'Wortfehlerrate: {wer(norm(ref), norm(res.get("text", ""))):.3f}')
