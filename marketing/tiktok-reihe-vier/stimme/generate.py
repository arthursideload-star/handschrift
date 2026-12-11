# Alle Zeilen aus script.json mit Fish Audio sprechen lassen (kostet Guthaben, ca. 0,03 $ pro Durchgang).
# Aufruf aus diesem Ordner: python3 generate.py [modell]   (Standard: drama-3)
import sys, json, concurrent.futures as cf
from tts import tts
MODEL = sys.argv[1] if len(sys.argv) > 1 else 'drama-3'
VOICES = {'student': '06e43704c489420cab97d20ea1d289a3', 'teacher': 'cf51ef6b18b34c6881c8bcb7a44a818e'}
lines = json.load(open('script.json'))
jobs = [(l['say'], VOICES[l['who']], f"d3_{l['id']}.wav", MODEL) for l in lines]
with cf.ThreadPoolExecutor(4) as ex:
    for j, code in zip(jobs, ex.map(lambda j: tts(*j), jobs)):
        print(j[2], code)
