"""Gewählte Takes → audio/vo/<id>.wav (48 kHz mono): Stille abschneiden, Tonhöhe (Jugendstimmen) und Tempo per
rubberband, Pegel angleichen. Schreibt render/data/vo.json (Dauer, Wortzeiten, Lautstärke-Hüllkurve für Lippen).
  python3 audio/prep_vo.py"""
import json, os, subprocess, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
pick = json.load(open(os.path.join(HERE, 'auswahl.json')))
asr = {}
for line in open(os.path.join(HERE, 'takes', 'asr.jsonl')):
    if line.startswith('{'): asr.update({os.path.basename(k): v for k, v in json.loads(line).items()})
SR = 48000; FPS = 30
TEMPO = {'HAHN': 1.12, 'VOSS': 1.12}  # sonst 1.13: TikTok-Tempo
KEEP_WORDS = {'L14': 2}  # nur die ersten n Wörter des Takes
MAXPAUSE = {'L02': 0.3, 'L22': 0.3, 'L27': 0.26, 'L34': 0.22}  # sonst 0.14 s
ATEMPO = {'L34'}  # ohne Tonhöhe: atempo statt rubberband, sonst verschwimmt das „d“ in „schreibt dir“
os.makedirs(os.path.join(HERE, 'vo'), exist_ok=True); os.makedirs(os.path.join(ROOT, 'render', 'data'), exist_ok=True)

def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()

out = {}
for lid, spk, tag, text in D['zeilen']:
    take = pick[lid]['take']; src = os.path.join(HERE, 'takes', f'{lid}_t{take}.wav')
    v = D['stimmen'][spk]; pitch = v.get('pitch', 1.0); tempo = TEMPO.get(spk, 1.13)
    tmp = f'/tmp/_vo_{lid}.wav'
    af = f'atempo={tempo}' if lid in ATEMPO and pitch == 1.0 else f'rubberband=pitch={pitch}:tempo={tempo}:pitchq=quality:window=short'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'{af},aresample={SR}', '-ac', '1', tmp], check=True)
    x = load(tmp); os.remove(tmp)
    # Stille: 20-ms-Fenster unter -42 dBFS (relativ zur Spitze) am Rand abschneiden, 40 ms Rand lassen
    win = int(0.02 * SR); n = len(x) // win
    rms = np.sqrt(np.mean(x[:n * win].reshape(n, win) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms / (np.max(np.abs(x)) + 1e-9))
    on = np.where(db > -42)[0]
    a = max(0, on[0] * win - int(0.04 * SR)); b = min(len(x), (on[-1] + 1) * win + int(0.06 * SR))
    if lid in KEEP_WORDS:
        w = asr[f'{lid}_t{take}.wav']['words'][KEEP_WORDS[lid] - 1]
        b = min(b, int((w[2] / tempo + 0.07) * SR))
    y = x[a:b]
    # lange Pausen innerhalb der Zeile kürzen
    mp = MAXPAUSE.get(lid, 0.14); keep = np.ones(len(y), bool); i0 = a // win; i1 = b // win
    sil = db[i0:i1] < -40; run = 0
    cuts = []
    for i, s_ in enumerate(np.append(sil, False)):
        if s_: run += 1
        else:
            if run * win > mp * SR:
                st = (i - run) * win; en = i * win; extra = int(run * win - mp * SR)
                keep[st + (en - st - extra) // 2: st + (en - st - extra) // 2 + extra] = False
                cuts.append((st / SR, extra / SR))
            run = 0
    y = y[keep]
    fade = int(0.008 * SR); y[:fade] *= np.linspace(0, 1, fade); y[-fade:] *= np.linspace(1, 0, fade)
    # Pegel: aktive Teile auf gleichen RMS (-20 dBFS), Flüstern 4 dB leiser, Rufen 2 dB lauter
    act = y[np.abs(y) > 0.02] if np.any(np.abs(y) > 0.02) else y
    g = 10 ** (-20 / 20) / (np.sqrt(np.mean(act ** 2)) + 1e-9)
    if 'whisper' in tag: g *= 10 ** (-4 / 20)
    if 'shout' in tag: g *= 10 ** (2 / 20)
    y = y * g; pk = np.max(np.abs(y))
    if pk > 0.89: y *= 0.89 / pk
    import soundfile as sf
    sf.write(os.path.join(HERE, 'vo', f'{lid}.wav'), y.astype(np.float32), SR, subtype='PCM_24')
    # Wortzeiten (aus der ASR des Takes, auf Tempo und Schnitt umgerechnet)
    shift = lambda t: t - sum(d_ for c, d_ in cuts if c < t)
    words = [[w, max(0, shift(s / tempo - a / SR)), max(0, shift(e / tempo - a / SR))] for w, s, e, p in asr[f'{lid}_t{take}.wav'].get('words', [])]
    if lid in KEEP_WORDS: words = words[:KEEP_WORDS[lid]]
    # Hüllkurve für Lippen: RMS je Videobild, 0..1
    hop = SR // FPS; m = len(y) // hop + 1
    envl = [float(np.sqrt(np.mean(y[i * hop:(i + 1) * hop] ** 2))) if i * hop < len(y) else 0 for i in range(m)]
    mx = max(envl) or 1
    out[lid] = {'spk': spk, 'text': text, 'dur': round(len(y) / SR, 3), 'words': [[w, round(s, 3), round(e, 3)] for w, s, e in words],
                'env': [round(min(1, e / mx * 1.25), 2) for e in envl]}
    print(lid, spk, out[lid]['dur'])
json.dump(out, open(os.path.join(ROOT, 'render', 'data', 'vo.json'), 'w'), ensure_ascii=False)
print('Summe Sprache:', round(sum(v['dur'] for v in out.values()), 2), 's')
