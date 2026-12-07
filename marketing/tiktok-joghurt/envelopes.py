"""Beschleunigt jede Sprechzeile leicht (ffmpeg atempo, Tonhöhe bleibt) → <id>.f.wav und
berechnet die Lautstärke-Hüllkurve (30 Werte/s, 0…1) → env.json; sie steuert die Mundbewegung.
  python3 envelopes.py <voices-ordner> [tempo=1.07]"""
import json, subprocess, sys, wave
import numpy as np
D = sys.argv[1]
TEMPO = float(sys.argv[2]) if len(sys.argv) > 2 else 1.07
meta = json.load(open(f'{D}/lines.json'))
out = {}
for lid in sorted(meta):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{D}/{lid}.wav', '-filter:a', f'atempo={TEMPO}', f'{D}/{lid}.f.wav'], check=True)
    w = wave.open(f'{D}/{lid}.f.wav'); sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
    hop = sr // 30
    rms = np.array([np.sqrt((x[i:i + hop] ** 2).mean()) for i in range(0, len(x) - hop + 1, hop)] or [0])
    v = np.clip(rms / (np.percentile(rms, 95) + 1e-9), 0, 1) ** 0.7
    words = [{'w': x['w'], 'a': round(x['a'] / TEMPO, 3), 'b': round(x['b'] / TEMPO, 3)} for x in meta[lid]['words']]
    out[lid] = {'env': [round(float(a), 2) for a in v], 'dur': round(w.getnframes() / sr, 3), 'who': meta[lid]['who'],
                'text': meta[lid]['text'], 'words': words}
json.dump(out, open(f'{D}/env.json', 'w'), ensure_ascii=False)
print('ok', len(out), 'Zeilen,', round(sum(o['dur'] for o in out.values()), 1), 's Sprache')
