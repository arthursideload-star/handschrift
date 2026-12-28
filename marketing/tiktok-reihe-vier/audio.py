# Ton für das TikTok: Stimmen + selbst erzeugte Soundeffekte + Musikbett (alles synthetisch, keine fremden Samples).
import json, sys, wave
import numpy as np

SR = 44100
VOICE = sys.argv[1]          # Ordner mit p_*.wav
OUT = sys.argv[2]            # Ausgabe-Präfix
ev = json.load(open('events.json'))
TL = {l['id']: l for l in ev['tl']['lines']}
SC = {s[0]: (s[1], s[2]) for s in ev['scenes']}
DUR = ev['tl']['dur']
N = int((DUR + 0.3) * SR)
rng = np.random.default_rng(3)
ws = lambda i, k: TL[i]['words'][k]['s']

def load(p):
    w = wave.open(p); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return x if w.getnchannels() == 1 else x.reshape(-1, 2).mean(1)
def put(buf, x, t, g=1.0):
    i = int(t * SR); j = min(len(buf), i + len(x))
    if j > i: buf[i:j] += x[: j - i] * g
def env(n, a=0.002, d=0.1):
    t = np.arange(n) / SR; return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)
def lp(x, fc):  # einfacher Tiefpass (1-Pol), mehrfach
    a = np.exp(-2 * np.pi * fc / SR); y = np.empty_like(x); s = 0.0
    for _ in range(2):
        for i in range(len(x)): s = (1 - a) * x[i] + a * s; y[i] = s
        x = y.copy()
    return y
def hp(x, fc): return x - lp(x, fc)
def bp(x, lo, hi): return lp(hp(x, lo), hi)
def noise(sec): return rng.standard_normal(int(sec * SR)).astype(np.float32)
def sine(f, sec, ph=0):
    t = np.arange(int(sec * SR)) / SR; return np.sin(2 * np.pi * f * t + ph).astype(np.float32)
db = lambda d: 10 ** (d / 20)

# ---------- Stimmen ----------
voice = np.zeros(N, np.float32)
for i, l in TL.items():
    put(voice, load(f'{VOICE}/p_{i}.wav'), l['start'])
voice /= np.abs(voice).max() + 1e-9; voice *= 0.89

# ---------- Soundeffekte ----------
sfx = np.zeros(N, np.float32)
n_click = int(0.05 * SR)
click = (bp(noise(0.05), 1800, 6000) * env(n_click, 0.0005, 0.008) + 0.6 * sine(2300, 0.05) * env(n_click, 0.0005, 0.02))
pop = sine(880, 0.12) * env(int(0.12 * SR), 0.001, 0.03) * np.linspace(1.4, 0.6, int(0.12 * SR))
def chime(fs, sec=0.7, d=0.25):
    out = np.zeros(int(sec * SR), np.float32)
    for k, f in enumerate(fs):
        s = (sine(f, sec) + 0.3 * sine(f * 2, sec)) * env(int(sec * SR), 0.002, d)
        o = int(k * 0.09 * SR); out[o:] += s[: len(out) - o]
    return out
def whoosh(sec=0.32, lo=500, hi=4000):
    n = int(sec * SR); x = noise(sec); t = np.arange(n) / n
    shape = np.sin(np.pi * t) ** 2
    return bp(x, lo, hi) * shape
def thump(f=58, sec=0.22):
    n = int(sec * SR); t = np.arange(n) / SR
    fr = f * (1 + 1.5 * np.exp(-t / 0.02)); ph = 2 * np.pi * np.cumsum(fr) / SR
    body = np.sin(ph) + 0.55 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph)
    click = bp(noise(sec), 800, 3000) * env(n, 0.0003, 0.006) * 0.6
    return ((body * env(n, 0.001, 0.07)) + click).astype(np.float32)
def tick_wood():
    n = int(0.06 * SR); return (sine(1250, 0.06) * env(n, 0.0005, 0.012) + 0.4 * bp(noise(0.06), 2000, 7000) * env(n, 0.0003, 0.004))

WH = whoosh()
for name in ['sheet', 'room2', 'flash', 'app', 'paper', 'gn', 'room3', 'punch', 'end']:
    put(sfx, WH, SC[name][0] - 0.16, db(-17))
# Einsammeln
for t in ev['collect']:
    put(sfx, click, t, db(-15))
# Uhr tickt im Raum (1/s), schneller unter dem Countdown (2/s)
for name in ['room1', 'room3']:
    a, b = SC[name]; t = a + 0.05
    while t < b - 0.05:
        if not (name == 'room3' and t > ws('L4', 1)): put(sfx, tick_wood(), t, db(-24))
        t += 1.0
c0, c1 = ws('S4', 2), SC['gn'][1]
t = c0
while t < c1: put(sfx, tick_wood(), t, db(-27)); t += 0.5
# Herzschlag beim leeren Blatt und in Reihe 3
for name, bpm in [('sheet', 84), ('room2', 104)]:
    a, b = SC[name]; t = a + 0.15
    while t < b:
        put(sfx, thump(), t, db(-9)); put(sfx, thump(52), t + 0.18, db(-13)); t += 60 / bpm
# leeres Blatt: "nichts" -> dumpfer Schlag
put(sfx, thump(45, 0.5), ws('S3', 7), db(-6))
# Blitz: kurzer heller Akzent
put(sfx, chime([1318.5], 0.5, 0.12), SC['flash'][0] + 0.02, db(-20))
# Einfügen + Zack
put(sfx, pop, ws('S5', 1), db(-12))
put(sfx, whoosh(0.5, 900, 7000), ws('S5', 2) - 0.2, db(-10))
put(sfx, chime([784, 1175], 0.5, 0.1), ws('S5', 2) + 0.02, db(-15))
# Stift kratzt beim Schreiben
a, b = SC['paper']; w_end = ws('S6', 9) + 0.3
n = int((w_end - a) * SR); sc = bp(noise(w_end - a), 2500, 7500)
mod = 0.5 + 0.5 * np.sin(2 * np.pi * 9 * np.arange(n) / SR + 2 * np.sin(2 * np.pi * 1.3 * np.arange(n) / SR))
fade = np.minimum(1, np.minimum(np.arange(n), n - np.arange(n)) / (0.08 * SR))
put(sfx, sc * mod ** 2 * fade, a, db(-21))
# GoodNotes: Toast + Radieren
put(sfx, chime([1046.5, 1568], 0.6, 0.14), SC['gn'][0] + 0.25, db(-19))
e0, e1 = ws('S7', 5) - 0.12, ws('S7', 6) + 0.5
n = int((e1 - e0) * SR); rub = bp(noise(e1 - e0), 700, 2600) * (0.6 + 0.4 * np.sin(2 * np.pi * 11 * np.arange(n) / SR)) ** 2
put(sfx, rub * np.minimum(1, np.minimum(np.arange(n), n - np.arange(n)) / (0.05 * SR)), e0, db(-18))
# Heft hoch + "Geht doch" = Erfolg
put(sfx, whoosh(0.22, 1200, 6000), ws('L3', 2) + 0.02, db(-18))
put(sfx, chime([1046.5, 1318.5, 1568], 0.9, 0.3), ws('L4', 1) + 0.05, db(-12))
# roter Haken
n = int(0.4 * SR); put(sfx, bp(noise(0.4), 1500, 5000) * np.sin(np.pi * np.arange(n) / n) ** 2, ws('S8', 0) + 0.1, db(-20))
# Endkarte: Logo-Pop, finales ZACK!
put(sfx, chime([784, 1175, 1568], 0.8, 0.2), SC['end'][0] + 0.02, db(-17))
fz = TL['S9']['end'] + 0.12
boom = thump(48, 0.9) * 1.0
put(sfx, boom, fz, db(-4)); put(sfx, whoosh(0.35, 1500, 9000), fz - 0.3, db(-12))
put(sfx, chime([1568, 2093, 2637], 1.0, 0.35), fz + 0.02, db(-12))

# ---------- Musikbett (100 BPM, Am – F – C – G) ----------
BPM = 100; beat = 60 / BPM
mus = np.zeros(N, np.float32)
chords = [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 261.63, 329.63], [196.0, 246.94, 293.66]]
roots = [110.0, 87.31, 130.81, 98.0]
bar = 4 * beat
def pad(fs, sec):
    n = int(sec * SR); t = np.arange(n) / SR; x = np.zeros(n, np.float32)
    for f in fs:
        for det in (-0.25, 0.25):
            x += np.sin(2 * np.pi * (f + det) * t) + 0.25 * np.sin(2 * np.pi * 2 * (f + det) * t)
    a = np.minimum(1, t / 0.25) * np.minimum(1, (sec - t) / 0.3)
    return (x * a / (len(fs) * 2)).astype(np.float32)
t = 0.0; i = 0
while t < DUR + 1:
    put(mus, pad(chords[i % 4], bar + 0.3), t, 0.33); i += 1; t += bar
drums = np.zeros(N, np.float32)
kick = thump(52, 0.35)
hat = bp(noise(0.05), 6000, 12000) * env(int(0.05 * SR), 0.0005, 0.012)
def bass(f, sec):
    n = int(sec * SR); t = np.arange(n) / SR
    return ((np.sin(2 * np.pi * f * t) + 0.2 * np.sin(4 * np.pi * f * t)) * np.minimum(1, t / 0.01) * np.exp(-t / 0.35)).astype(np.float32)
groove = [(ws('S4', 2) - 0.02, SC['room3'][0]), (ws('L4', 1) + 0.6, DUR + 0.3)]
for g0, g1 in groove:
    k = 0; t = g0
    while t < g1:
        put(drums, kick, t, 0.9 if k % 2 == 0 else 0.6)
        put(drums, hat, t + beat / 2, 0.35)
        if k % 4 in (1, 3): put(drums, bp(noise(0.12), 1200, 5000) * env(int(0.12 * SR), 0.001, 0.04), t, 0.25)
        idx = int((t // bar) % 4); put(drums, bass(roots[idx] / 2 * 2, beat * 0.95), t, 0.5)
        k += 1; t += beat
# Pause: in Reihe 4 nur Pad, ganz leise
music = mus + drums
gate = np.ones(N, np.float32)
a, b = SC['room3'][0], ws('L4', 1) + 0.5
ia, ib = int(a * SR), int(b * SR); gate[ia:ib] = 0.25
sm = int(0.15 * SR); gate = np.convolve(gate, np.ones(sm) / sm, mode='same').astype(np.float32)
music *= gate
# Ducking unter der Stimme
ve = np.abs(voice); w = int(0.05 * SR); ve = np.convolve(ve, np.ones(w) / w, mode='same')
duck = 1 - 0.55 * np.clip(ve / (ve.max() * 0.25), 0, 1)
music *= duck.astype(np.float32)
music /= np.abs(music).max() + 1e-9

def mix(with_music=True):
    m = voice * 1.0 + sfx * 0.9 + (music * db(-17) if with_music else 0)
    m = hp(m.astype(np.float64), 45).astype(np.float32)
    m = np.tanh(m * 1.1) / np.tanh(1.1)
    return m
for suffix, wm in [('', True), ('_ohne_musik', False)]:
    m = mix(wm)
    st = np.stack([m, m], 1)
    wv = wave.open(f'{OUT}{suffix}.wav', 'wb'); wv.setnchannels(2); wv.setsampwidth(2); wv.setframerate(SR)
    wv.writeframes((np.clip(st, -1, 1) * 32767).astype(np.int16).tobytes()); wv.close()
print('ok', DUR)
