"""Transcribe WAVs with faster-whisper and report median pitch, duration, loudness.
usage: python3 check_voice.py file1.wav [file2.wav ...]"""
import os, sys, json
os.environ.setdefault('HF_HUB_DISABLE_XET', '1')
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

model = WhisperModel('small', device='cpu', compute_type='int8')

def pitch(x, sr):
    # simple autocorrelation pitch over voiced frames
    hop = int(sr * 0.02); win = int(sr * 0.04)
    f0s = []
    for i in range(0, len(x) - win, hop):
        fr = x[i:i + win] * np.hanning(win)
        if np.sqrt(np.mean(fr ** 2)) < 0.02:
            continue
        ac = np.correlate(fr, fr, 'full')[win - 1:]
        lo, hi = int(sr / 600), int(sr / 70)
        k = lo + np.argmax(ac[lo:hi])
        if ac[k] > 0.3 * ac[0]:
            f0s.append(sr / k)
    return float(np.median(f0s)) if f0s else 0.0

for f in sys.argv[1:]:
    x, sr = sf.read(f)
    if x.ndim > 1:
        x = x.mean(1)
    from scipy.signal import resample_poly
    a16 = resample_poly(x, 16000, sr).astype(np.float32)
    segs, info = model.transcribe(a16, language='de', word_timestamps=True)
    words = []
    text = ''
    for s in segs:
        text += s.text
        for w in s.words:
            words.append((round(w.start, 2), round(w.end, 2), w.word.strip(), round(w.probability, 2)))
    print(json.dumps({'file': os.path.basename(f), 'dur': round(len(x) / sr, 2), 'f0': round(pitch(x, sr)),
                      'rms_db': round(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9), 1), 'text': text.strip(),
                      'minprob': min([w[3] for w in words], default=0)}, ensure_ascii=False))
