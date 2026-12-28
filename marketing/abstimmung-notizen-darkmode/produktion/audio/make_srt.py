# Schreibt die Untertitel-Datei (SRT) aus render/data/subs.json (Wortzeiten der Aufnahme, Schreibweise wie im Bild).
# Ein Eintrag pro Satz, höchstens 2 Zeilen à 38 Zeichen. Für TikToks eigene Untertitel oder zum Prüfen.
#   python3 audio/make_srt.py ../final/untertitel.srt
import json, sys
HERE = __file__.rsplit('/', 1)[0]
subs = json.load(open(HERE + '/../render/data/subs.json'))
out = sys.argv[1]

def ts(t):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"

words = [w for s in subs for w in s['words']]
sent, cur = [], []
for w in words:
    cur.append(w)
    if w['w'][-1] in '.!?':
        sent.append(cur); cur = []
if cur: sent.append(cur)

def fits(s):
    text = ' '.join(w['w'] for w in s)
    if len(text) <= 38: return True
    return any(max(len(' '.join(w['w'] for w in s[:k])), len(' '.join(w['w'] for w in s[k:]))) <= 38 for k in range(1, len(s)))

def split(s):
    # zu lange Sätze an Doppelpunkt oder Komma in Teile zerlegen
    if fits(s): return [s]
    cuts = [k for k in range(1, len(s)) if s[k - 1]['w'][-1] in ':,']
    if not cuts: raise SystemExit('Satz zu lang: ' + ' '.join(w['w'] for w in s))
    k = min(cuts, key=lambda k: abs(k - len(s) / 2))
    return split(s[:k]) + split(s[k:])

sent = [part for s in sent for part in split(s)]
cues = []
for i, s in enumerate(sent):
    text = ' '.join(w['w'] for w in s)
    if len(text) > 38:
        best = None
        for k in range(1, len(s)):
            a = ' '.join(w['w'] for w in s[:k]); b = ' '.join(w['w'] for w in s[k:])
            score = abs(len(a) - len(b)) - (20 if a[-1] in ',:' else 0)
            if max(len(a), len(b)) <= 38 and (best is None or score < best[0]):
                best = (score, a + '\n' + b)
        if best is None:  # sehr lange Sätze: an Satzzeichen teilen
            raise SystemExit(f'Satz zu lang für 2 Zeilen: {text}')
        text = best[1]
    t0 = s[0]['t0'] - 0.05
    t1 = s[-1]['t1'] + 0.4
    cues.append([t0, t1, text])
for i in range(len(cues) - 1):
    cues[i][1] = min(cues[i][1], cues[i + 1][0] - 0.02)
with open(out, 'w', encoding='utf-8') as f:
    for i, (a, b, txt) in enumerate(cues, 1):
        f.write(f"{i}\n{ts(a)} --> {ts(b)}\n{txt}\n\n")
print(open(out, encoding='utf-8').read())
