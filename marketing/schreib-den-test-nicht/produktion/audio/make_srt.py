"""Untertitel als SRT aus dem Zeitplan der Bühne (out/events.json) und den gemessenen Längen (render/data/vo.json)."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
ev = json.load(open(os.path.join(ROOT, 'out', 'events.json')))
vo = json.load(open(os.path.join(ROOT, 'render', 'data', 'vo.json')))
NAME = {'LEO': 'Leo', 'EMIL': 'Emil', 'NOAH': 'Noah', 'BRANDT': 'Frau Brandt', 'VOSS': 'Herr Voss', 'HAHN': 'Herr Hahn', 'ZACK': 'Zack'}
PS = 'Übrigens: Bei jeweils 100 neuen Nutzern auf deinehandschrift.com kommt eine neue Folge! Probier die Website aus und hilf uns, die Geschichte weiterzuerzählen.'

def f(s):
    ms = int(round(s * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'

q = ev['cues']
cues = [[ln['start'], ln['start'] + vo[ln['id']]['dur'] + 0.2, f"{NAME[ln['spk']]}: {vo[ln['id']]['text']}"] for ln in ev['lines']]
cues.append([q['ps'], q['fin'], PS])
for a, b in zip(cues, cues[1:]):  # keine Überlappung: Ende spätestens kurz vor dem nächsten Einsatz
    a[1] = min(a[1], b[0] - 0.02)
out = [f'{i + 1}\n{f(a)} --> {f(b)}\n{t}\n' for i, (a, b, t) in enumerate(cues)]
p = os.path.join(ROOT, '..', 'final', 'untertitel.srt')
open(p, 'w').write('\n'.join(out)); print('SRT:', os.path.normpath(p))
