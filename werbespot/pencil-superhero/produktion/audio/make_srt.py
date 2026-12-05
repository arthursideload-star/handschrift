# Writes untertitel.srt from the word timings in render/data/vo.json
# (one cue per sentence, max. 2 rows à 38 characters, split at punctuation where possible)
import json, sys
HERE = __file__.rsplit('/', 1)[0]
vo = json.load(open(HERE + '/../render/data/vo.json'))
out = sys.argv[1] if len(sys.argv) > 1 else HERE + '/untertitel.srt'
SPK = {'P': 'Epic Pencil', 'S': 'Schüler'}

def ts(t):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"

cues = []
for line in vo['lines']:
    words = line['words']
    # sentences
    sent, cur = [], []
    for w in words:
        cur.append(w)
        if w['w'][-1] in '.!?':
            sent.append(cur); cur = []
    if cur:
        sent.append(cur)
    for i, s in enumerate(sent):
        text = ' '.join(w['w'] for w in s)
        if len(text) > 38:  # break into two rows at the best place
            best = None
            for k in range(1, len(s)):
                a = ' '.join(w['w'] for w in s[:k]); b = ' '.join(w['w'] for w in s[k:])
                score = abs(len(a) - len(b)) - (20 if a[-1] in ',:' else 0)
                if max(len(a), len(b)) <= 38 and (best is None or score < best[0]):
                    best = (score, a + '\n' + b)
            text = best[1] if best else text
        t0 = s[0]['t0'] - 0.05
        nxt = sent[i + 1][0]['t0'] - 0.05 if i + 1 < len(sent) else line['end'] + 0.3
        cues.append((t0, nxt, text))
# no overlaps
for i in range(len(cues) - 1):
    a, b, txt = cues[i]
    cues[i] = (a, min(b, cues[i + 1][0] - 0.02), txt)
with open(out, 'w', encoding='utf-8') as f:
    for i, (a, b, txt) in enumerate(cues, 1):
        f.write(f"{i}\n{ts(a)} --> {ts(b)}\n{txt}\n\n")
print(open(out, encoding='utf-8').read())
