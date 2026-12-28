"""Wortgrenzen prüfen: Abschnitte zwischen zwei Wortanfängen einzeln transkribieren."""
import sys, os, json, re
import numpy as np, soundfile as sf, librosa
from faster_whisper import WhisperModel
m = WhisperModel(os.environ.get('WHISPER_MODELL', 'models/whisper-large-v3'), device='cpu', compute_type='int8', cpu_threads=4)
y, sr = sf.read(sys.argv[1], dtype='float32'); y = y.mean(1)
tests = json.loads(sys.argv[2])
def tr(a, b):
    seg = np.concatenate([np.zeros(int(0.3*sr), np.float32), y[int(a*sr):int(b*sr)], np.zeros(int(0.3*sr), np.float32)])
    y16 = librosa.resample(seg, orig_sr=sr, target_sr=16000)
    segs, _ = m.transcribe(y16, language='de', beam_size=5, vad_filter=False, condition_on_previous_text=False, word_timestamps=False)
    return ''.join(s.text for s in segs).strip()
for name, grenzen in tests:
    print(name, grenzen)
    for a, b in zip(grenzen, grenzen[1:]):
        print(f'   {a:6.2f}–{b:6.2f}: {tr(a, b)}')
