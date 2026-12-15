"""Sprecher-Takes für Zack erzeugen (Qwen3-TTS VoiceDesign, Apache-2.0, läuft auf der CPU).
Eine Generierung = ein kompletter Take, damit die Stimme im ganzen Video gleich klingt.
Aufruf: TTS_MODELL=<pfad> python stimme_erzeugen.py <ausgabeordner> <anzahl> [startseed]
Verwendet im Video: take_c33.wav (Stimme „c“, Seed 33; Aufruf mit anzahl 3, startseed 31) – liegt in stimme/,
weil Generierungen auf anderer Hardware nicht bitgleich wiederholbar sind.
Danach: Whisper-Prüfung (pruefen/qa.py, pruefen/zeilen_qa.py) und Schnitt mit stimme.py.
"""
import sys, os, time, json
import torch, soundfile as sf
from qwen_tts import Qwen3TTSModel

out_dir, n = sys.argv[1], int(sys.argv[2])
seed0 = int(sys.argv[3]) if len(sys.argv) > 3 else 1
os.makedirs(out_dir, exist_ok=True)
torch.set_num_threads(3)
m = Qwen3TTSModel.from_pretrained(os.environ.get('TTS_MODELL', 'models/Qwen3-TTS-12Hz-1.7B-VoiceDesign'), dtype=torch.float32, device_map='cpu')

TEXT = ('Getippt? Zack – handgeschrieben! '
        'Keine Schriftart – deine Schrift! '
        'Einmal deine Buchstaben zeichnen. '
        'Text rein – zack, fertig! '
        'Mindmap! Zeitstrahl! Tabelle! '
        'Und in GoodNotes? Jeder Strich radierbar! '
        'Kostenlos, im Browser: deine Handschrift Punkt com! '
        'Zack!')
VOICES = {
    'e': 'Sehr energiegeladene, freche Stimme eines jungen Kerls, begeistert und selbstsicher, wie ein Zeichentrick-Held in einem Werbespot. Schnelle, knackige Ausrufe mit viel Betonung und einem Grinsen in der Stimme, sehr deutliches Hochdeutsch.',
    'c': 'Helle, freche Cartoon-Stimme eines jungen Kerls, sehr lebhaft und schnell, verschmitzt und selbstsicher, wie eine Zeichentrickfigur in einem Werbespot, deutliches Hochdeutsch.',
    'x_d': 'Freche, energiegeladene Stimme eines jungen Kerls um die 18, schnell und selbstsicher, mit einem Grinsen in der Stimme, wie eine coole Zeichentrickfigur in einem TikTok-Werbespot. Kurze, knackige Sätze, sehr deutliches Hochdeutsch.',
}
log = {}
for i in range(n):
    for key, ins in VOICES.items():
        if key.startswith('x_'): continue
        seed = seed0 + i
        torch.manual_seed(seed)
        t0 = time.time()
        wavs, sr = m.generate_voice_design(text=TEXT, instruct=ins, language='German')
        name = f'take_{key}{seed}.wav'
        sf.write(os.path.join(out_dir, name), wavs[0], sr)
        log[name] = dict(gen=round(time.time() - t0, 1), dur=round(len(wavs[0]) / sr, 2), sr=sr)
        print(name, log[name], flush=True)
json.dump(log, open(os.path.join(out_dir, 'takes.json'), 'w'), indent=1)
print('FERTIG', flush=True)
