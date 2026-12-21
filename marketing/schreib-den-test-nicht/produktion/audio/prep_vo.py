"""Gewählte Takes → audio/vo/<id>.wav (48 kHz mono): Stille am Rand abschneiden, lange Pausen leicht kürzen,
Lautheit angleichen (ITU-R BS.1770, wie LUFS). Keine Tonhöhenänderung; Tempo nur für Zack per atempo, die Qwen-Stimmen
(Fassung 3) bleiben unverändert. Schreibt render/data/vo.json (Dauer, Wortzeiten, Lautstärke-Hüllkurve für Lippen).
  python3 audio/prep_vo.py"""
import json, os, subprocess, numpy as np
from scipy.signal import butter, lfilter, sosfiltfilt
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
pick = json.load(open(os.path.join(HERE, 'auswahl.json')))
asr = {}
for line in open(os.path.join(HERE, 'takes', 'asr.jsonl')):
    if line.startswith('{'): asr.update({os.path.basename(k): v for k, v in json.loads(line).items()})
SR = 48000; FPS = 30
TEMPO = {'ZACK': 1.04}  # je Sprecher (Zack wie in Fassung 2); die Qwen-Stimmen bleiben im Originaltempo, ohne Zeitdehnung
DEFAULT_TEMPO = float(os.environ.get('VO_TEMPO', '1.0'))
KEEP_WORDS = {}  # nur die ersten n Wörter des Takes
MAXPAUSE = {'S02': 0.4, 'S13': 0.35, 'S15': 0.4, 'S27': 0.45, 'S29': 0.35, 'S33': 0.4, 'S38': 0.35}  # sonst 0.28 s
# Lautheit je Zeile (LUFS): Flüstern 3 dB leiser, Rufen 1,5 dB lauter
LUFS = -23.0; LUFS_FLUESTERN = -26.0; LUFS_RUFEN = -21.5
# Leos Flüsterstimme ist tonlos; was unter ~160 Hz liegt, ist nur Rumpeln (Atem am Mikrofon), wie beim Filmton weg damit
FLUESTER_HOCHPASS = {'LEO': 160}
os.makedirs(os.path.join(HERE, 'vo'), exist_ok=True); os.makedirs(os.path.join(ROOT, 'render', 'data'), exist_ok=True)

def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()

def lufs(y):
    """integrierte Lautheit nach ITU-R BS.1770-4 (K-Filter für 48 kHz, 400-ms-Blöcke, Gates −70 LUFS und −10 LU)"""
    k = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], y)
    k = lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], k)
    n, h = int(0.4 * SR), int(0.1 * SR)
    ms = np.array([np.mean(k[i:i + n] ** 2) for i in range(0, max(1, len(k) - n + 1), h)]) if len(k) >= n else np.array([np.mean(k ** 2)])
    ms = ms[-0.691 + 10 * np.log10(ms + 1e-12) > -70]
    if not len(ms): return -70.0
    rel = -0.691 + 10 * np.log10(np.mean(ms)) - 10
    ms = ms[-0.691 + 10 * np.log10(ms) > rel]
    return float(-0.691 + 10 * np.log10(np.mean(ms)))

out = {}
for lid, spk, tag, text in D['zeilen']:
    take = pick[lid]['take']; src = os.path.join(HERE, 'takes', f'{lid}_t{take}.wav')
    v = D['stimmen'][spk]; tempo = TEMPO.get(spk, DEFAULT_TEMPO)
    tmp = f'/tmp/_vo_{lid}.wav'
    af = f'atempo={tempo}' if abs(tempo - 1) > 1e-3 else 'anull'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'{af},aresample={SR}', '-ac', '1', tmp], check=True)
    x = load(tmp); os.remove(tmp)
    if 'whisper' in tag and spk in FLUESTER_HOCHPASS:
        x = sosfiltfilt(butter(4, FLUESTER_HOCHPASS[spk], 'high', fs=SR, output='sos'), x).astype(np.float32)
    # Stille: 20-ms-Fenster unter -42 dBFS (relativ zur Spitze) am Rand abschneiden, 40 ms Rand lassen
    win = int(0.02 * SR); n = len(x) // win
    rms = np.sqrt(np.mean(x[:n * win].reshape(n, win) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms / (np.max(np.abs(x)) + 1e-9))
    on = np.where(db > -46)[0]
    a = max(0, on[0] * win - int(0.06 * SR)); b = min(len(x), (on[-1] + 1) * win + int(0.1 * SR))
    if lid in KEEP_WORDS:
        w = asr[f'{lid}_t{take}.wav']['words'][KEEP_WORDS[lid] - 1]
        b = min(b, int((w[2] / tempo + 0.07) * SR))
    y = x[a:b]
    # lange Pausen innerhalb der Zeile kürzen
    mp = MAXPAUSE.get(lid, 0.28); keep = np.ones(len(y), bool); i0 = a // win; i1 = b // win
    sil = db[i0:i1] < -44; run = 0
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
    # Pegel: gleiche Lautheit je Zeile, Flüstern leiser, Rufen lauter
    ziel = LUFS_FLUESTERN if 'whisper' in tag else LUFS_RUFEN if 'shout' in tag else LUFS
    y = y * 10 ** ((ziel - lufs(y)) / 20); pk = np.max(np.abs(y))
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
