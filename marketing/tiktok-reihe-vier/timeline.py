import json, re, sys
V = sys.argv[1]  # voice dir
S = json.load(open(f'{V}/script.json')); W = json.load(open(f'{V}/words.json'))
GAP = {"L1": .15, "S1": .12, "S2": .3, "S3": .28, "L2": .3, "S4": .06, "S5": .12, "S6": .15, "S7": .3, "L3": .4, "L4": .32, "S8": .3, "S9": 1.9}
norm = lambda s: re.sub(r'[^a-z0-9äöüß]', '', s.lower())
t = 0.12; lines = []
for l in S:
    w = W[l['id']]; cap = l['cap'].split()
    asr = w['words']
    words = []; j = 0
    for c in cap:
        if j >= len(asr): a0 = a1 = asr[-1]
        else:
            a0 = asr[j]; acc = norm(asr[j]['w']); j += 1
            while len(acc) < len(norm(c)) and j < len(asr): acc += norm(asr[j]['w']); j += 1
            a1 = asr[j - 1]
        words.append({"w": c, "s": round(t + a0['s'], 3), "e": round(t + a1['e'], 3)})
    lines.append({"id": l['id'], "who": l['who'], "start": round(t, 3), "end": round(t + w['dur'], 3), "words": words})
    t += w['dur'] + GAP[l['id']]
dur = round(t, 3)
open('timeline.js', 'w').write('window.TL = ' + json.dumps({"lines": lines, "dur": dur}, ensure_ascii=False) + ';\n')
for l in lines: print(l['id'], l['start'], l['end'], ' '.join(f"{w['w']}@{w['s']:.2f}" for w in l['words']))
print('dur', dur)
