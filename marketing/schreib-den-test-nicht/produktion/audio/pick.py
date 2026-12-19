"""Wählt je Zeile den Take, den Whisper am sichersten als Drehbuchtext erkennt (asr.json aus tools/asr.py)."""
import json, os, re, sys, difflib, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
asr = {}
for line in open(os.path.join(HERE, 'takes', 'asr.jsonl')):
    if line.startswith('{'):
        asr.update(json.loads(line))
norm = lambda s: re.sub(r'[^a-zäöüß0-9 ]', '', s.lower().replace('30', 'dreißig').replace('-', '')).split()
pick = {}
for lid, spk, tag, text in D['zeilen']:
    best = None
    for t in (1, 2, 3, 4):
        k = next((k for k in asr if k.endswith(f'{lid}_t{t}.wav')), None)
        if not k: continue
        r = asr[k]
        ratio = difflib.SequenceMatcher(None, norm(text), norm(r['text'])).ratio()
        score = ratio * 2 + (r['logprob'] or -2)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', k], capture_output=True, text=True).stdout)
        print(f'{lid} t{t} {spk:6} ratio={ratio:.2f} lp={r["logprob"]:.2f} dur={dur:.2f} | {r["text"]}')
        if best is None or score > best[0]: best = (score, t, ratio)
    pick[lid] = {'take': best[1], 'ratio': round(best[2], 3)}
json.dump(pick, open(os.path.join(HERE, 'auswahl.json'), 'w'), indent=1)
print({k: v['take'] for k, v in pick.items()})
print('unsicher:', [k for k, v in pick.items() if v['ratio'] < 0.9])
