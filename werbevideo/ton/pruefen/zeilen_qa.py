"""Jeden geschnittenen Satz einzeln transkribieren (Whisper large-v3) und mit dem Soll vergleichen.
Aufruf: python zeilen_qa.py <ordner> [<ordner> ...]"""
import sys, glob, os, re, json
import numpy as np, soundfile as sf, librosa
from faster_whisper import WhisperModel
SOLL = ['Getippt?', 'Zack!', 'handgeschrieben!', 'Keine Schriftart –', 'deine Schrift.', 'Einmal deine Buchstaben zeichnen.',
        'Text rein –', 'zack,', 'fertig!', 'Mindmap!', 'Zeitstrahl!', 'Tabelle!', 'Und in GoodNotes?', 'Jeder Strich radierbar!',
        'Kostenlos, im Browser:', 'deine Handschrift Punkt com', 'Zack!']
m = WhisperModel(os.environ.get('WHISPER_MODELL', 'models/whisper-large-v3'), device='cpu', compute_type='int8', cpu_threads=4)
def norm(s):
    s = s.lower().replace('.com', 'punktcom').replace('punkt com', 'punktcom')
    return re.sub(r'[^a-zäöüß]', '', s)
res = {}
for d in sys.argv[1:]:
    fehler = 0
    probs = []
    print('==', d)
    for i, f in enumerate(sorted(glob.glob(os.path.join(d, '*.wav')))):
        y, sr = sf.read(f, dtype='float32')
        y16 = librosa.resample(np.concatenate([np.zeros(int(0.3*sr), np.float32), y, np.zeros(int(0.3*sr), np.float32)]), orig_sr=sr, target_sr=16000)
        segs, _ = m.transcribe(y16, language='de', word_timestamps=True, beam_size=5, vad_filter=False, condition_on_previous_text=False,
                               initial_prompt='Handschrift, GoodNotes, Mindmap, Zeitstrahl, Tabelle, deinehandschrift.com')
        text, ws = '', []
        for s in segs:
            text += s.text
            ws += [(w.word.strip(), round(w.probability, 2)) for w in s.words]
        ok = norm(text) == norm(SOLL[i])
        fehler += not ok
        probs += [p for _, p in ws]
        print(f'  {i:02d} {"OK " if ok else "XX "} soll: {SOLL[i]:<36} ist: {text.strip():<40} {" ".join(f"{w}:{p}" for w, p in ws)}')
    print(f'  Fehler: {fehler} · mittlere Sicherheit {np.mean(probs):.3f} · min {min(probs):.2f}')
    sys.stdout.flush()
