"""Sprachaufnahmen Fassung 3: lokal und kostenlos mit Qwen3-TTS (Apache 2.0, läuft auf der CPU).
Jede Figur hat eine feste Referenzstimme (audio/stimmen/<STIMME>.wav). Sie wurde einmal per Qwen3-TTS-VoiceDesign aus
einer Beschreibung entworfen (Alter, Klang, Haltung; synthetisch, keine echte Person). Jeder Satz wird dann mit dem
Base-Modell im Klon-Modus (ICL) mit dieser Stimme gesprochen, Flüstersätze mit der Flüster-Referenz derselben Figur.
So bleibt jede Stimme über alle Sätze gleich. Zack behält seine Stimme aus dem Werbevideo (Fish-Takes, audio/gen_vo.py).
  python3 audio/gen_vo_qwen.py                  # fehlende Takes, TAKES=4 je Satz
  python3 audio/gen_vo_qwen.py S11 S25          # nur diese Zeilen neu
  python3 audio/gen_vo_qwen.py --entwurf LEO    # Kandidaten für eine Referenzstimme entwerfen (audio/stimmen/entwurf/)
Voraussetzung: pip install qwen-tts torch (CPU genügt, etwa 4-fache Echtzeit auf 4 Kernen; Modelle ca. 9 GB)."""
import json, os, sys, time
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
OUT = os.path.join(HERE, 'takes'); os.makedirs(OUT, exist_ok=True)
TAKES = int(os.environ.get('TAKES', '4'))
torch.set_num_threads(os.cpu_count() or 4)
LOAD = dict(device_map='cpu', dtype=torch.bfloat16, attn_implementation='sdpa')
args = sys.argv[1:]


def stimme(spk, tag):
    """Referenzstimme für einen Satz: Flüstern hat eine eigene Referenz derselben Figur."""
    q = D['stimmen'][spk]['qwen']
    return q['fluestern'] if 'whisper' in tag and 'fluestern' in q else q['normal']


if args[:1] == ['--entwurf']:
    vd = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', **LOAD)
    os.makedirs(os.path.join(HERE, 'stimmen', 'entwurf'), exist_ok=True)
    for spk in args[1:]:
        for reg, r in D['stimmen'][spk]['qwen'].items():
            if not isinstance(r, dict): continue
            for t in range(1, TAKES + 1):
                wavs, sr = vd.generate_voice_design(text=r['referenztext'], language='German', instruct=r['beschreibung'])
                f = os.path.join(HERE, 'stimmen', 'entwurf', f'{spk}_{reg}_{t}.wav'); sf.write(f, wavs[0], sr); print(f, flush=True)
    sys.exit()

only = set(args)
base = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', **LOAD)
prompts = {}
for lid, spk, tag, text in D['zeilen']:
    if 'qwen' not in D['stimmen'][spk] or (only and lid not in only):
        continue
    r = stimme(spk, tag)
    if r['referenz'] not in prompts:
        prompts[r['referenz']] = base.create_voice_clone_prompt(ref_audio=os.path.join(ROOT, r['referenz']), ref_text=r['referenztext'])
    todo = [t for t in range(1, TAKES + 1) if only or not os.path.exists(os.path.join(OUT, f'{lid}_t{t}.wav'))]
    if not todo:
        continue
    t0 = time.time()   # alle Takes eines Satzes in einem Durchgang (Stapel), jeder Take zufällig anders
    wavs, sr = base.generate_voice_clone(text=[text] * len(todo), language=['German'] * len(todo), voice_clone_prompt=prompts[r['referenz']])
    for t, w in zip(todo, wavs):
        sf.write(os.path.join(OUT, f'{lid}_t{t}.wav'), w, sr)
    print(lid, spk, len(todo), 'Takes', ' '.join(f'{len(w) / sr:.2f}' for w in wavs), f's Audio, {time.time() - t0:.0f} s', flush=True)
