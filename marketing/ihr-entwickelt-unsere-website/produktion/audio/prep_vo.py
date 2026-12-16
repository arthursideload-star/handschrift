"""Gewählte Takes → eine Sprachspur (48 kHz) + Wortzeiten für den Renderer (../render/data/vo.json).
Tempo leicht angehoben (atempo, Tonhöhe bleibt), Teile mit kurzen Pausen hintereinander."""
import json, os, subprocess
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000
TEMPO = 1.08
PICK = {'p1': 't3', 'p2': 't1', 'p3': 't3', 'p4': 't1', 'p5': 't1'}
START = 0.12                      # Stimme setzt sofort ein
GAP = {'p2': 0.26, 'p3': 0.30, 'p4': 0.36, 'p5': 0.34}   # Pause VOR dem Teil (Teilwechsel = Lichtblitz)
TAIL = 1.75                       # Endbild mit „ZACK!“ nach dem letzten Wort
parts, track, t = [], [], START
for key, take in PICK.items():
    src = f'{HERE}/vo/{key}_{take}.wav'
    tmp = f'/tmp/neu_{key}_{take}_48k.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'atempo={TEMPO}', '-ar', str(SR), '-ac', '1', tmp], check=True)
    x, _ = sf.read(tmp)
    a = np.abs(x); idx = np.where(a > 10 ** (-42 / 20))[0]
    i0, i1 = max(0, idx[0] - int(0.02 * SR)), min(len(x), idx[-1] + int(0.06 * SR))
    x = x[i0:i1]
    fade = int(0.008 * SR); x[:fade] *= np.linspace(0, 1, fade); x[-fade:] *= np.linspace(1, 0, fade)
    t += GAP.get(key, 0)
    off = t - i0 / SR
    asr = json.load(open(f'{HERE}/vo/asr_{key}_{take}.json'))
    words = [{'w': s['text'], 't0': round(off + s['start'] / TEMPO, 3), 't1': round(off + s['end'] / TEMPO, 3)} for s in asr['segments']]
    parts.append({'key': key, 'take': take, 't0': round(t, 3), 't1': round(t + len(x) / SR, 3), 'words': words, 'text': asr['text']})
    track.append((t, x))
    t += len(x) / SR
dur = round(t + TAIL, 2)
buf = np.zeros(int(dur * SR) + SR)
for t0, x in track:
    i = int(round(t0 * SR)); buf[i:i + len(x)] += x
buf = buf[:int(dur * SR)]
sf.write(f'{HERE}/vo_track.wav', buf.astype(np.float32), SR)
os.makedirs(f'{HERE}/../render/data', exist_ok=True)
json.dump({'dur': dur, 'tempo': TEMPO, 'parts': parts}, open(f'{HERE}/../render/data/vo.json', 'w'), ensure_ascii=False, indent=1)
print('Länge', dur)
for p in parts: print(p['key'], p['t0'], p['t1'], ' '.join(f"{w['w']}@{w['t0']}" for w in p['words']))
