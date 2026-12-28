"""ASR mit faster-whisper; Audio per ffmpeg dekodiert (umgeht die av-Inkompatibilität).
python3 asr.py [--model small] [--words] datei1 [datei2 ...]"""
import sys, json, subprocess, numpy as np
from faster_whisper import WhisperModel
args = sys.argv[1:]
model = 'small'; words = False
if '--model' in args: i = args.index('--model'); model = args[i+1]; del args[i:i+2]
if '--words' in args: args.remove('--words'); words = True
m = WhisperModel(model, device='cpu', compute_type='int8')
def load(f):
    raw = subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','f32le','-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32)
out = {}
for f in args:
    segs, _ = m.transcribe(load(f), language='de', word_timestamps=words, beam_size=5)
    segs = list(segs)
    txt = ' '.join(s.text.strip() for s in segs)
    rec = {'text': txt, 'logprob': float(np.mean([s.avg_logprob for s in segs])) if segs else None}
    if words: rec['words'] = [[w.word.strip(), round(w.start,3), round(w.end,3), round(w.probability,3)] for s in segs for w in s.words]
    out[f] = rec
    print(json.dumps({f: rec} if words else {f: [txt, rec['logprob']]}, ensure_ascii=False), flush=True)
