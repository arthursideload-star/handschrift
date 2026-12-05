"""Trim chosen voice takes, place them on the timeline, get word timings (faster-whisper)
and per-frame mouth openness. Writes render/data/vo.json and audio/vo_track_*.wav (48 kHz)."""
import os, json
os.environ.setdefault('HF_HUB_DISABLE_XET', '1')
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
from faster_whisper import WhisperModel

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VO = f'{S}/audio/vo'
SR = 48000
FPS = 30
DUR = 38.0
# key, take, speaker, start (s), subtitle text (as spoken, correct spelling)
PLAN = [
    ('s1_student', 1, 'S', 0.30, 'Boah, das soll ich alles abschreiben?'),
    ('s1_hero', 2, 'P', 3.10, 'Keine Sorge! Dein persönlicher Schreib-Superheld ist da!'),
    ('s2_text', 2, 'P', 6.30, 'Ich verwandle deine getippten Texte in deine echte Handschrift!'),
    ('s3_font', 2, 'P', 11.20, 'Superkraft zwei: deine eigene Schrift! Einmal zeichnen, immer nutzen.'),
    ('s3_ctrl', 2, 'P', 15.70, 'Größe, Neigung, Stift und Papier: volle Kontrolle!'),
    ('s3_mind', 2, 'P', 19.20, 'Und aus Stichpunkten zaubere ich Mindmaps!'),
    ('s4_export', 2, 'P', 23.00, 'Fertig? Export als Bild, PDF, oder radierbar für GoodNotes!'),
    ('s4_ready', 1, 'P', 28.30, 'Und schon sind deine Notizen bereit!'),
    ('s4_wow', 2, 'S', 30.35, 'Krass!'),
    ('s5_claim', 2, 'P', 31.90, 'Dein Text. Deine Handschrift.'),
    ('s5_cta', 2, 'P', 34.40, 'Probier es jetzt aus! Link in Bio!'),
]
model = WhisperModel('small', device='cpu', compute_type='int8')
N = int(DUR * SR)
tracks = {'P': np.zeros(N), 'S': np.zeros(N)}
out = {'lines': [], 'fps': FPS, 'dur': DUR}

def trim(x, sr, thr=0.012, pad=0.04):
    env = np.convolve(np.abs(x), np.ones(int(sr * 0.01)) / int(sr * 0.01), 'same')
    idx = np.where(env > thr)[0]
    a = max(0, idx[0] - int(pad * sr)); b = min(len(x), idx[-1] + int(pad * sr))
    y = x[a:b].copy()
    f = int(0.008 * sr)
    y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    return y

for key, take, spk, start, text in PLAN:
    x, sr = sf.read(f'{VO}/{key}_t{take}.wav')
    if x.ndim > 1: x = x.mean(1)
    x = trim(x, sr)
    x = resample_poly(x, SR, sr)
    a16 = resample_poly(x, 16000, SR).astype(np.float32)
    segs, _ = model.transcribe(a16, language='de', word_timestamps=True, initial_prompt=text)
    words = [(w.start, w.end, w.word.strip()) for s in segs for w in s.words]
    sub0 = text.split()
    if len(words) != len(sub0):
        segs, _ = model.transcribe(a16, language='de', word_timestamps=True)
        words = [(w.start, w.end, w.word.strip()) for s in segs for w in s.words]
    # merge split hyphen words ("Schreib" + "-Superheld")
    mw = []
    for w in words:
        if mw and w[2].startswith('-'):
            mw[-1] = (mw[-1][0], w[1], mw[-1][2] + w[2])
        else:
            mw.append(w)
    words = mw
    i0 = int(start * SR)
    tracks[spk][i0:i0 + len(x)] += x
    # map recognized word timings onto the intended subtitle words (same count usually)
    sub = text.split()
    if len(words) != len(sub):
        print('WORD COUNT MISMATCH', key, [w[2] for w in words], sub)
        # fall back: distribute evenly by character count
        tot = sum(len(w) for w in sub); d = len(x) / SR; t = 0; words = []
        for w in sub:
            dd = d * len(w) / tot; words.append((t, t + dd, w)); t += dd
    wl = [{'w': sub[i], 't0': round(start + words[i][0], 3), 't1': round(start + words[i][1], 3)} for i in range(len(sub))]
    out['lines'].append({'key': key, 'spk': spk, 'start': start, 'end': round(start + len(x) / SR, 3), 'text': text, 'words': wl})
    print(key, spk, start, '->', round(start + len(x) / SR, 2), [w[2] for w in words])

# mouth openness per frame from the envelope (per speaker)
for spk in 'PS':
    x = tracks[spk]
    hop = SR // FPS
    env = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) for i in range(int(DUR * FPS))])
    m = np.clip((20 * np.log10(env + 1e-6) + 42) / 26, 0, 1)
    m = np.convolve(m, [0.25, 0.5, 0.25], 'same')
    out['mouth' + spk] = [round(float(v), 3) for v in m]
    sf.write(f'{S}/audio/vo_track_{spk}.wav', x.astype(np.float32), SR)

os.makedirs(f'{S}/render/data', exist_ok=True)
json.dump(out, open(f'{S}/render/data/vo.json', 'w'), ensure_ascii=False)
print('ok')
