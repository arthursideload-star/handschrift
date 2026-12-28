"""Wählt je Zeile den besten Take: Whisper muss den Drehbuchtext erkennen (takes/asr.jsonl aus audio/asr.py),
unter den richtigen Takes gewinnt der natürlichste (UTMOS22, vorhergesagte Natürlichkeit 1–5).
Zeilen, deren Sprecher keine Qwen-Stimme hat (Zack, Fish-Takes), behalten ihre bisherige Wahl.
  python3 audio/pick.py"""
import json, os, re, difflib, subprocess
import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
OLD = json.load(open(os.path.join(HERE, 'auswahl.json'))) if os.path.exists(os.path.join(HERE, 'auswahl.json')) else {}
asr = {}
for line in open(os.path.join(HERE, 'takes', 'asr.jsonl')):
    if line.startswith('{'):
        asr.update({os.path.basename(k): v for k, v in json.loads(line).items()})
norm = lambda s: re.sub(r'[^a-zäöüß0-9 ]', '', s.lower().replace('30', 'dreißig').replace('-', '')).split()
sess = ort.InferenceSession(hf_hub_download('OpenVoiceOS-Model-Exports/utmos-onnx', 'utmos22_strong.onnx'), providers=['CPUExecutionProvider'])


def utmos(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    y = np.frombuffer(raw, np.float32)
    win = 320; n = len(y) // win
    db = 20 * np.log10(np.sqrt(np.mean(y[:n * win].reshape(n, win) ** 2, axis=1)) + 1e-9)
    on = np.where(db > db.max() - 40)[0]
    y = y[on[0] * win:(on[-1] + 1) * win]
    return float(sess.run(None, {'wave': y[None].astype(np.float32)})[0][0])


pick = {}
for lid, spk, tag, text in D['zeilen']:
    if 'qwen' not in D['stimmen'][spk] and lid in OLD:
        pick[lid] = OLD[lid]; continue
    cands = []
    for t in range(1, 9):
        f = os.path.join(HERE, 'takes', f'{lid}_t{t}.wav')
        if not os.path.exists(f) or f'{lid}_t{t}.wav' not in asr: continue
        r = asr[f'{lid}_t{t}.wav']
        lp = r['logprob'] if r['logprob'] is not None else -2.0   # None: Whisper hat nichts erkannt
        ratio = difflib.SequenceMatcher(None, norm(text), norm(r['text'])).ratio()
        mos = utmos(f)
        cands.append((ratio >= 0.9, mos + 0.5 * lp + ratio, t, ratio, mos))
        print(f'{lid} t{t} {spk:6} ratio={ratio:.2f} lp={lp:.2f} utmos={mos:.2f} | {r["text"]}')
    ok, score, t, ratio, mos = max(cands)
    pick[lid] = {'take': t, 'ratio': round(ratio, 3), 'utmos': round(mos, 2)}
json.dump(pick, open(os.path.join(HERE, 'auswahl.json'), 'w'), indent=1)
print({k: v['take'] for k, v in pick.items()})
print('unsicher:', [k for k, v in pick.items() if v['ratio'] < 0.9])
