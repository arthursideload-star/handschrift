# Mischt Stimmen, Geräusche und Musik: python3 ton.py <ordner für die WAV-Dateien> [fassung]
# Schreibt mix.wav (mit Musik) und mix-ohne-musik.wav, beide auf -14 LUFS. Musik und Geräusche sind selbst erzeugt.
# Die Zeiten kommen aus daten/zeitplan-<fassung>.json und daten/geraeusche-<fassung>.json.
import json, os, subprocess, sys
import numpy as np
from scipy import signal
from scipy.io import wavfile
from klang import *

HIER = os.path.dirname(os.path.abspath(__file__))
ziel = sys.argv[1]; fassung = sys.argv[2] if len(sys.argv) > 2 else 'stimmen'
PLAN = json.load(open(f'{HIER}/daten/zeitplan-{fassung}.json')); CUES = json.load(open(f'{HIER}/daten/geraeusche-{fassung}.json'))
DUR = PLAN['dauer']; N = int(round(DUR * SR))
Z = {z['id']: z for z in PLAN['zeilen']}; S = {z['szene']: z for z in PLAN['zeilen']}
cue = lambda art: [c['t'] for c in CUES if c['art'] == art]

# ---------------------------------------------------------------- Stimmen
stimme = np.zeros((N, 2))
for z in PLAN['zeilen']:
    if not z['datei']: raise SystemExit(f"{z['id']} hat keine Stimme. Erst python3 stimmen.py")
    sr, x = wavfile.read(f"{HIER}/{z['datei']}"); assert sr == SR
    add(stimme, x.astype(np.float64) / 32768 * np.sqrt(2), z['t0'], 1.0)
def verdichten(x):  # leise Silben anheben, laute bremsen
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'acompressor=threshold=0.09:ratio=2.6:attack=6:release=110:makeup=1.6,equalizer=f=3200:t=q:w=1:g=1.5', '-f', 'f32le', '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)[:N]
stimme = verdichten(stimme)

# ---------------------------------------------------------------- Geräusche
R1 = lambda x, d=1.0, w=0.3: reverb(x, d, 6500, w)
karten = [norm(rustle(0.14, k)) * 0.6 + np.pad(pop(0.09, 520 + 60 * k, 210, 0.03), (0, int(0.14 * SR) - int(0.09 * SR))) * 0.7 for k in range(6)]
tasten = [keytap(k) for k in range(8)]
FEST = {
    'papier': [(np.concatenate([rustle(0.16, 3), rustle(0.42, 4)]), 0, 0.5), (whoosh(0.4, 500, 4200, 1200, 1.2, 0.4), 0.06, 0.3), (kick(0.4, 150, 45, 0.12, 0.4), 0.12, 0.42)],
    'funkeln': [(R1(sparkles(0.6, 12, 2400, 7000, 1), 1.2, 0.35), 0, 0.2), (R1(chime_up(1047), 1.4), 0, 0.12)],
    'wisch': [(whoosh(0.34, 500, 3600, 1000, 1.2, 0.6), -0.16, 0.3)],
    'aus': [(power_down(0.9), 0, 0.42), (click(0.05, 1800), 0, 0.25)],
    'tipp': [(click(0.05, 1500, 0.008), 0, 0.3), (pop(0.08, 420, 200, 0.02), 0, 0.2)],
    'treffer': [(kick(0.5, 170, 42, 0.16, 0.5), 0, 0.5), (R1(clap()), 0, 0.12), (bell(1568, 0.8, 0.25), 0.02, 0.1)],
    'wegfegen': [(whoosh(0.55, 700, 3400, 600, 1.0, 0.35), 0, 0.42), (rustle(0.5, 9), 0, 0.3)],
    'plopp': [(pop(0.13, 1000, 320, 0.045), 0, 0.32)],
    'klatsch': [(kick(0.35, 190, 60, 0.08, 0.7), 0.06, 0.45), (clap(), 0.06, 0.25), (R1(chime_up(1568, 0.045), 1.0), 0.16, 0.12)],
    'tick': [(click(0.03, 3400, 0.005), 0, 0.14)],
    'pling': [(R1(chime_up(1319, 0.05), 1.3), 0, 0.2)],
    'zack': [(kick(0.6, 170, 40, 0.2, 0.6), 0, 0.7), (R1(snare(0.3, 210, 0.1), 1.2), 0, 0.32), (clap(), 0, 0.22), (crash(2.0, 0.7), 0, 0.2), (boom(1.4, 110, 35, 0.4), 0, 0.3)],
}
fx = np.zeros((N, 2))
for k, c in enumerate(CUES):
    if c['art'] == 'karte': teile, p = [(karten[k % 6], 0, 0.3)], 0.5 * np.sin(k * 1.7)
    elif c['art'] == 'taste': teile, p = [(tasten[k % 8], 0, 0.17)], 0.2 * np.sin(k * 2.1)
    elif c['art'] == 'kratzen': teile, p = [(kratzen(max(0.06, c['d']), k), 0, 0.1)], 0.1
    elif c['art'] == 'schreiben': teile, p = [(kratzen(c['d'], 77), 0, 0.12), (R1(sparkles(c['d'], int(c['d'] * 9), 2200, 7000, 5), 1.2, 0.35), 0, 0.09)], 0
    else: teile, p = FEST[c['art']], 0
    for x, dt, g in teile: add(fx, x, c['t'] + dt, g * c['laut'], p)

# ---------------------------------------------------------------- Musik
A, B = cue('papier')[0] + 0.42, Z['Z9']['t0']       # Auspacken und „ZACK!“ liegen genau auf einem Taktanfang
NB = max(4, round((B - A) / 1.95)); BAR = (B - A) / NB; BEAT, E8, E16 = BAR / 4, BAR / 8, BAR / 16
spur = {k: np.zeros((N, 2)) for k in ('schlag', 'bass', 'glocken', 'flaeche', 'schellen', 'extra')}
AKK = [(41, [65, 69, 72, 76]), (36, [64, 67, 72, 74]), (38, [65, 69, 72, 74]), (34, [62, 65, 69, 72])]
hats, kicks, claps = hat(0.05, 0.016), kick(0.38, 150, 46, 0.10, 0.25), clap()
schellen = [schelle(0.16, k) for k in range(4)]
for b in range(NB):
    t0 = A + b * BAR; grund, noten = AKK[b % 4]
    for q in range(4):
        add(spur['schlag'], kicks, t0 + q * BEAT, 0.42)
        if q % 2: add(spur['schlag'], claps, t0 + q * BEAT, 0.17, 0.05)
        for s in range(2):
            add(spur['schlag'], hats, t0 + q * BEAT + s * E8, 0.05 + 0.03 * s, 0.3); add(spur['schellen'], schellen[(q * 2 + s) % 4], t0 + q * BEAT + s * E8, 0.05 + 0.035 * (s == 0), -0.3)
    for e in range(8): add(spur['bass'], bassnote(mtof(grund) * (2 if e in (3, 6) else 1), E8 * 0.9, 1.0 if e % 2 == 0 else 0.75), t0 + e * E8, 0.34)
    add(spur['flaeche'], pad([mtof(m) for m in noten], BAR, 1600, 0.2), t0, 0.08)
    for s, m in enumerate([0, 2, 1, 3, 2, 1, 3, 2]): add(spur['glocken'], bellnote(mtof(noten[m] + 12), 0.45), t0 + s * E8, 0.055 if s % 2 else 0.075, 0.5 * np.sin(s))
    for pos in (0.5, 1.5, 2.5, 3.5):
        for i, m in enumerate(noten[:3]): add(spur['glocken'], pluck(mtof(m + 12), 0.26, 2800), t0 + pos * BEAT, 0.035, -0.4 + 0.4 * i)
# Lautstärke je Szene: Akku leer und „gar nichts“ sind die stillen Pointen, beim Schreiben spielt alles
PEGEL = {  #            schlag bass glocken flaeche schellen
    'geschenk':        (0.9, 0.9, 1.0, 1.0, 1.0), 'akku':      (0.0, 0.0, 0.0, 0.55, 0.0), 'vorlagen':  (1.0, 1.0, 1.0, 0.8, 1.0),
    'leer':            (0.0, 0.0, 0.0, 0.25, 0.0), 'krakel':   (0.35, 0.6, 0.5, 0.6, 0.3), 'alphabet':  (0.0, 0.35, 0.9, 1.0, 0.45),
    'text':            (0.7, 0.8, 0.7, 0.9, 0.7), 'schreiben': (1.0, 1.0, 1.0, 1.0, 1.0), 'zack':      (0.0, 0.0, 0.0, 0.0, 0.0)}
tachse = np.arange(N) / SR
for i, name in enumerate(('schlag', 'bass', 'glocken', 'flaeche', 'schellen')):
    k = np.zeros(N)
    for z in PLAN['zeilen']: k[int(z['s0'] * SR) :] = PEGEL[z['szene']][i]
    ak = S['akku']; k[(tachse >= ak['s0']) & (tachse < cue('aus')[0])] = PEGEL['geschenk'][i]          # erst wenn der Bildschirm ausgeht, ist Ruhe
    k = signal.lfilter([1 - np.exp(-1 / (0.02 * SR))], [1, -np.exp(-1 / (0.02 * SR))], k)
    spur[name] *= k[:, None]
ex = spur['extra']
add(ex, R1(riser(A, 300, 2200), 1.0, 0.2), 0, 0.07); add(ex, crash(1.6, 0.5), A, 0.12)
add(ex, R1(riser(1.3, 250, 2400), 1.0, 0.2), B - 1.3, 0.09)
for k in range(12): add(ex, snare(0.12, 240, 0.035), B - (12 - k) * E16 / 2 * 1.0, 0.03 + 0.1 * (k / 11) ** 1.6)
rest = DUR - B
add(ex, bassnote(mtof(29), rest) * np.exp(-tt(rest) / 0.8), B, 0.45); add(ex, pad([mtof(m) for m in (53, 57, 60, 64, 69)], rest, 2200, 0.02) * np.exp(-tt(rest) / 0.9), B, 0.12)
for k, m in enumerate((65, 69, 72, 77, 81)): add(ex, bellnote(mtof(m + 12), 1.2), B + k * 0.04, 0.06, -0.4 + 0.2 * k)
musik = reverb(sum(spur.values()), 1.0, 6000, 0.14)

# ---------------------------------------------------------------- Mischung
h = signal.sosfiltfilt(sos('low', 6), np.abs(stimme).mean(1)); h = np.clip(h / (np.percentile(h[h > 1e-3], 90) + 1e-9), 0, 1)
musik *= (1 - 0.5 * h)[:, None]; fx *= (1 - 0.35 * h)[:, None]
rms = lambda x: 20 * np.log10(np.sqrt((x[np.abs(x).max(1) > 1e-4] ** 2).mean()) + 1e-12)
stimme *= 10 ** ((-19 - rms(stimme)) / 20); musik *= 10 ** ((-32 - rms(musik)) / 20) ; fx *= 0.42
ende = np.minimum(1, (DUR - tachse) / 0.12)[:, None]  # am Schluss weich aus
print(f'Pegel: Stimme {rms(stimme):.1f}, Musik {rms(musik):.1f}, Geräusche {rms(fx):.1f} dB, {240 / BAR:.0f} BPM')
def fertig(x, name):
    roh = f'{ziel}/roh.wav'; wavfile.write(roh, SR, (np.tanh(x * ende * 1.15) / 1.15).astype(np.float32))
    a = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', roh, '-af', 'loudnorm=I=-14:TP=-2:LRA=11:print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = json.loads(a[a.rindex('{') : a.rindex('}') + 1])
    plus = min(-14 - float(m['input_i']), 14)  # feste Verstärkung, Spitzen fängt der Begrenzer
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', roh, '-af', f'volume={plus:.2f}dB,aresample=192000,alimiter=limit=0.79:attack=2:release=60:level=0,aresample=48000', '-ar', '48000', '-c:a', 'pcm_s16le', f'{ziel}/{name}'], check=True)
    os.remove(roh); print(f'{name}: {plus:+.1f} dB')
fertig(stimme + musik + fx, 'mix.wav'); fertig(stimme + fx, 'mix-ohne-musik.wav')
