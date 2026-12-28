"""Objektive Stimm-Prüfung: Whisper-Transkript + Wortzeiten, Tonhöhe, Tempo, Pegel.
Aufruf: python qa.py datei1.wav [datei2.wav ...]
"""
import sys, os, json
import numpy as np
import soundfile as sf
import librosa
from faster_whisper import WhisperModel

MODEL = os.environ.get('WHISPER_MODELL', 'models/whisper-large-v3')
m = WhisperModel(MODEL, device='cpu', compute_type='int8', cpu_threads=4)

out = {}
for path in sys.argv[1:]:
    y, sr = sf.read(path)
    if y.ndim > 1:
        y = y.mean(axis=1)
    dur = len(y) / sr
    y16a = librosa.resample(y.astype(np.float32), orig_sr=sr, target_sr=16000)
    segs, info = m.transcribe(y16a, language='de', word_timestamps=True, beam_size=5,
                              vad_filter=False, condition_on_previous_text=False)
    words = []
    text = ''
    for s in segs:
        text += s.text
        for w in s.words:
            words.append((round(w.start, 2), round(w.end, 2), w.word.strip(), round(w.probability, 2)))
    # Tonhöhe
    y16 = librosa.resample(y.astype(np.float32), orig_sr=sr, target_sr=16000)
    f0, vflag, vprob = librosa.pyin(y16, fmin=70, fmax=500, sr=16000, frame_length=1024)
    f0v = f0[~np.isnan(f0)]
    rms = librosa.feature.rms(y=y16, frame_length=1024, hop_length=256)[0]
    voiced_ratio = float(np.mean(~np.isnan(f0)))
    peak = float(np.max(np.abs(y)))
    # Silbenrate grob: Wörter pro Sekunde gesprochener Zeit
    speech = (words[-1][1] - words[0][0]) if words else 0
    res = dict(
        dur=round(dur, 2), text=text.strip(),
        mean_prob=round(float(np.mean([w[3] for w in words])) if words else 0, 3),
        min_prob=min([w[3] for w in words]) if words else 0,
        words_per_s=round(len(words) / speech, 2) if speech else 0,
        f0_median=round(float(np.median(f0v)), 1) if len(f0v) else 0,
        f0_p10=round(float(np.percentile(f0v, 10)), 1) if len(f0v) else 0,
        f0_p90=round(float(np.percentile(f0v, 90)), 1) if len(f0v) else 0,
        f0_range_semitones=round(float(12 * np.log2(np.percentile(f0v, 90) / np.percentile(f0v, 10))), 1) if len(f0v) else 0,
        voiced_ratio=round(voiced_ratio, 2), peak=round(peak, 3),
        lead_silence=round(words[0][0], 2) if words else 0,
        words=words,
    )
    out[path] = res
    print(path)
    for k, v in res.items():
        if k != 'words':
            print(f'  {k}: {v}')
    print('  words:', ' | '.join(f'{w[2]}[{w[0]:.2f}-{w[1]:.2f} p{w[3]}]' for w in words))
    sys.stdout.flush()

json.dump(out, open(os.environ.get('QA_AUSGABE', 'qa_last.json'), 'w'), ensure_ascii=False, indent=1)
