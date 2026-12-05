# Klangspur für „Der GoodNotes-Detektiv“: Musik (Noir-Jazz, komplett synthetisiert), Geräusche nach
# out/cues.json (von tools/render.mjs --meta), Stimme aus audio/vo/*.wav nach src/timeline_vo.json.
# Musik und Geräusche werden unter der Stimme abgesenkt (Ducking). Ergebnis: out/mix_raw.wav (+ Stems).
#   python tools/sound.py      (braucht numpy + scipy)
import json
import os
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
OUT = os.path.join(PROJ, 'out')
SR = 48000
DUR = 39.9
N = int(SR * (DUR + 0.6))
rng = np.random.default_rng(11)
CUES = json.load(open(os.path.join(OUT, 'cues.json')))
VO = json.load(open(os.path.join(PROJ, 'src', 'timeline_vo.json')))


def T(d):
    return np.arange(int(d * SR)) / SR


def flt(x, kind, f, order=2):
    sos = butter(order, f, btype=kind, fs=SR, output='sos')
    return sosfilt(sos, x)


def noise(d):
    return rng.uniform(-1, 1, int(d * SR))


def brown(d):
    x = np.cumsum(rng.normal(0, 1, int(d * SR)))
    x = flt(x, 'highpass', 20)
    return x / (np.abs(x).max() + 1e-9)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


class Bus:
    def __init__(self):
        self.b = np.zeros((N, 2))

    def add(self, x, t0, g=1.0, pan=0.0):
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)], 1)
        i0 = int(round(t0 * SR))
        if i0 < 0:
            x = x[-i0:]
            i0 = 0
        n = min(len(x), N - i0)
        if n > 0:
            self.b[i0:i0 + n] += x[:n] * g


def reverb_ir(d=2.2, decay=0.5, seed=3):
    r = np.random.default_rng(seed)
    t = T(d)
    ir = np.stack([r.normal(0, 1, len(t)), r.normal(0, 1, len(t))], 1) * np.exp(-t / decay)[:, None]
    ir[:, 0] = flt(ir[:, 0], 'lowpass', 6000)
    ir[:, 1] = flt(ir[:, 1], 'lowpass', 6000)
    ir[: int(0.012 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(0)).max()


def reverb(buf, ir, wet):
    out = np.zeros_like(buf)
    for c in range(2):
        out[:, c] = fftconvolve(buf[:, c], ir[:, c])[: len(buf)]
    return buf + out * wet


# ---------------------------------------------------------------- Instrumente
def ks(f, d, damp=0.995, bright=0.6):
    """Gezupfte Saite (Karplus-Strong, blockweise)."""
    n = int(d * SR)
    p = max(2, int(SR / f))
    buf = rng.uniform(-1, 1, p)
    buf = flt(np.tile(buf, 3), 'lowpass', 1500 + 6000 * bright)[p:2 * p]
    out = np.zeros(n)
    for i in range(0, n, p):
        m = min(p, n - i)
        out[i:i + m] = buf[:m]
        buf = damp * 0.5 * (buf + np.roll(buf, -1))
    return out * np.minimum(1, T(d) / 0.002 + 1e-9)


def bass(m, d=0.62):
    f = mtof(m)
    x = ks(f, d + 0.4, damp=0.997, bright=0.25) * 0.9 + np.sin(2 * np.pi * f * T(d + 0.4)) * np.exp(-T(d + 0.4) / 0.35) * 0.5
    x = flt(x, 'lowpass', 900)
    e = np.ones(len(x))
    rel = int(0.08 * SR)
    e[int(d * SR):] = np.linspace(1, 0, len(x) - int(d * SR)) ** 2
    return x * e


def vibe(m, d=1.8, v=1.0):
    f = mtof(m)
    t = T(d)
    x = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.12) + 0.08 * np.sin(2 * np.pi * 9.8 * f * t) * np.exp(-t / 0.04)
    e = np.exp(-t / 0.7) * np.minimum(1, t / 0.003)
    return x * e * (1 + 0.22 * np.sin(2 * np.pi * 5.2 * t)) * v


def pad(ms, d, a=0.4, r=0.6, cut=1100):
    t = T(d + r)
    x = np.zeros(len(t))
    for m in ms:
        f = mtof(m)
        for det in (-0.12, 0.0, 0.13):
            ph = 2 * np.pi * f * (2 ** (det / 12)) * t + rng.uniform(0, 6.28)
            x += ((ph / np.pi) % 2 - 1)  # Sägezahn
    x = flt(x, 'lowpass', cut, 2)
    e = np.minimum(1, t / a)
    e[int(d * SR):] *= np.linspace(1, 0, len(t) - int(d * SR))
    return x * e / (len(ms) * 3)


def stab(ms, d=0.7):
    """Bläser-Akkord: Sägezähne mit schnell schließendem Filter."""
    t = T(d)
    x = np.zeros(len(t))
    for m in ms:
        f = mtof(m)
        x += (2 * np.pi * f * t / np.pi) % 2 - 1
        x += (2 * np.pi * f * 1.004 * t / np.pi) % 2 - 1
    out = np.zeros(len(t))
    # zeitvariabler Tiefpass in Blöcken
    blk = 512
    zi = None
    for i in range(0, len(t), blk):
        fc = 400 + 4200 * np.exp(-t[i] / 0.12)
        sos = butter(2, fc, 'lowpass', fs=SR, output='sos')
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        out[i:i + blk], zi = sosfilt(sos, x[i:i + blk], zi=zi)
    e = np.exp(-t / 0.35) * np.minimum(1, t / 0.008)
    return out * e / (len(ms) * 2)


def kick():
    t = T(0.45)
    f = 44 + 90 * np.exp(-t / 0.035)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    x[:200] += noise(200 / SR) * np.linspace(0.4, 0, 200)
    return x


def brush(d=0.22):
    t = T(d)
    return flt(noise(d), 'bandpass', [1800, 7000]) * np.exp(-t / 0.08) * np.minimum(1, t / 0.006)


def hat(d=0.06):
    t = T(d)
    return flt(noise(d), 'highpass', 7000) * np.exp(-t / 0.018)


def cymbal(d=2.2, swell=False):
    t = T(d)
    x = flt(noise(d), 'highpass', 4500) * 0.8
    for k, f in enumerate([3120, 4410, 5230, 6870, 8100]):
        x += np.sin(2 * np.pi * f * t + k) * 0.08
    e = (t / d) ** 2 if swell else np.exp(-t / 0.9) * np.minimum(1, t / 0.004)
    return x * e


# ---------------------------------------------------------------- Geräusche
def whoosh(d=0.42, lo=250, hi=2600, up=True):
    t = T(d)
    x = noise(d)
    out = np.zeros(len(x))
    blk = 256
    zi = None
    for i in range(0, len(x), blk):
        k = t[i] / d
        c = lo + (hi - lo) * (np.sin(k * np.pi) if not up else k)
        sos = butter(2, [max(60, c * 0.6), min(18000, c * 1.6)], 'bandpass', fs=SR, output='sos')
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        out[i:i + blk], zi = sosfilt(sos, x[i:i + blk], zi=zi)
    e = np.sin(np.pi * np.minimum(1, t / d)) ** 2
    return out * e


def impact(big=1.0):
    d = 1.6
    t = T(d)
    f = 38 + 70 * np.exp(-t / 0.08)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.35 * big))
    burst = flt(noise(d), 'lowpass', 2500) * np.exp(-t / 0.06)
    return sub * 0.9 + burst * 0.5


def thunder(d=3.2, crack=True):
    t = T(d)
    x = flt(brown(d), 'lowpass', 300) * 1.4
    rumble = np.exp(-t / 1.1) * np.minimum(1, t / 0.12) * (0.7 + 0.3 * np.sin(2 * np.pi * 3.1 * t) * np.sin(2 * np.pi * 0.7 * t))
    x = x * rumble
    if crack:
        x += flt(noise(d), 'highpass', 1200) * np.exp(-t / 0.05) * 0.7
        x += flt(noise(d), 'bandpass', [300, 3000]) * np.exp(-t / 0.25) * 0.35
    return x


def rain(d):
    x = flt(noise(d), 'bandpass', [400, 7000]) * 0.25
    drops = np.zeros(int(d * SR))
    for _ in range(int(d * 60)):
        i = rng.integers(0, len(drops) - 600)
        drops[i:i + 400] += flt(noise(400 / SR), 'bandpass', [2000, 6000]) * np.exp(-np.arange(400) / 60) * rng.uniform(0.2, 1)
    return x + drops * 0.5


def stamp():
    t = T(0.35)
    thud = np.sin(2 * np.pi * 85 * t) * np.exp(-t / 0.05)
    slap = flt(noise(0.35), 'bandpass', [700, 3500]) * np.exp(-t / 0.025)
    return thud * 0.9 + slap * 0.8


def pop(f0=320, f1=950):
    t = T(0.11)
    f = f0 + (f1 - f0) * np.minimum(1, t / 0.06)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.035) * np.minimum(1, t / 0.002)


def click():
    t = T(0.04)
    return flt(noise(0.04), 'highpass', 2500) * np.exp(-t / 0.003) + np.sin(2 * np.pi * 1900 * t) * np.exp(-t / 0.006) * 0.4


def key():
    t = T(0.05)
    return flt(noise(0.05), 'bandpass', [1800, 6500]) * np.exp(-t / 0.006) + np.sin(2 * np.pi * 140 * t) * np.exp(-t / 0.01) * 0.5


def scratch(d):
    t = T(d)
    x = flt(noise(d), 'bandpass', [2500, 8000])
    strokes = np.abs(np.sin(2 * np.pi * (6.5 + 2 * np.sin(2 * np.pi * 0.9 * t)) * t)) ** 0.7
    return x * strokes * np.minimum(1, t / 0.03) * np.minimum(1, (d - t) / 0.05)


def chimes(notes, gap=0.035, d=0.9):
    out = np.zeros(int((d + gap * len(notes)) * SR))
    for i, m in enumerate(notes):
        t = T(d)
        x = (np.sin(2 * np.pi * mtof(m) * t) + 0.3 * np.sin(2 * np.pi * mtof(m) * 2.76 * t)) * np.exp(-t / 0.25)
        i0 = int(i * gap * SR)
        out[i0:i0 + len(x)] += x
    return out / len(notes) ** 0.5


def ding():
    t = T(1.2)
    return sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / dd) for f, a, dd in [(1318.5, 1, 0.18), (2637, 0.5, 0.1), (3955, 0.25, 0.06)])


def flutter(d):
    t = T(d)
    return flt(noise(d), 'bandpass', [600, 5000]) * (0.5 + 0.5 * np.sin(2 * np.pi * 14 * t)) * np.sin(np.pi * t / d)


def paperflip():
    return whoosh(0.16, 1500, 7000, up=False) * 1.2


def erase(d):
    t = T(d)
    k = t / d
    return flt(noise(d), 'bandpass', [500, 2600]) * np.abs(np.sin(np.pi * 9 * k)) ** 0.8 * np.minimum(1, t / 0.02)


def step():
    t = T(0.25)
    return np.sin(2 * np.pi * 70 * t) * np.exp(-t / 0.05) + flt(noise(0.25), 'bandpass', [300, 2000]) * np.exp(-t / 0.02) * 0.6


def riser(d):
    t = T(d)
    x = flt(noise(d), 'highpass', 1500) * (t / d) ** 2 * 0.6
    f = 180 * 2 ** (2.2 * t / d)
    x += np.sin(2 * np.pi * np.cumsum(f) / SR) * (t / d) ** 1.5 * 0.35
    x += np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR) * (t / d) ** 2 * 0.2
    return x


# ---------------------------------------------------------------- Musik
music = Bus()
BPM = 100
BEAT = 60 / BPM

# 0 – 2,35: Gewitter-Grundton (D) + Spannung
dr = T(5.6)
drone = (np.sin(2 * np.pi * mtof(38) * dr) * 0.5 + np.sin(2 * np.pi * mtof(50) * dr) * 0.25 + pad([50, 53, 57], 5.2, a=1.0, r=0.4, cut=600)[: len(dr)] * 1.2)
drone *= np.minimum(1, dr / 0.6) * np.clip((5.6 - dr) / 0.4, 0, 1)
music.add(drone, 0.0, 0.32)
# Tremolo-Streicher (2,85 – 5,45): Auftritt des Detektivs
tr = pad([50, 57, 62, 65], 2.5, a=0.25, r=0.35, cut=1500)
tr *= 1 + 0.35 * np.sin(2 * np.pi * 7 * T(len(tr) / SR))
music.add(tr, 2.95, 0.55)
for i, m in enumerate([62, 65, 69, 72]):
    music.add(vibe(m, 1.6, 0.9), 3.05 + i * 0.3, 0.16, pan=-0.3 + i * 0.2)
music.add(bass(38, 1.5), 2.85, 0.5)

# Akkordfolgen (Grundton MIDI, Akkordtöne)
DM, GM, BB, A7, C, DMAJ, G, A = (38, [50, 53, 57, 60]), (43, [50, 55, 58, 62]), (46, [50, 53, 58, 62]), (45, [49, 52, 55, 57]), (48, [52, 55, 60, 64]), (38, [50, 54, 57, 61]), (43, [50, 55, 59, 62]), (45, [49, 52, 57, 61])


def walk(root, nxt, t0, beats=4, major=False, gain=0.55):
    third = 4 if major else 3
    pat = [root, root + third, root + 7, nxt + (1 if (nxt - root) % 12 < 6 else -1)]
    for b in range(beats):
        music.add(bass(pat[b % 4] if b < 3 else pat[3], BEAT * 0.92), t0 + b * BEAT, gain)


def drums(t0, beats, kick_on=True, hats=True, snare=0.5, k=0.6):
    for b in range(beats):
        tb = t0 + b * BEAT
        if kick_on and b % 2 == 0:
            music.add(kick(), tb, k)
        if b % 2 == 1:
            music.add(brush(), tb, snare, pan=0.15)
        if hats:
            music.add(hat(), tb, 0.12, pan=-0.35)
            music.add(hat(), tb + BEAT * 0.66, 0.08, pan=-0.35)  # geswingt


def comp(ch, t0, d, g=0.22):
    music.add(pad(ch[1], d, a=0.15, r=0.4, cut=1300), t0, g)


# 5,45 – 12,6: Ermittlung (Walking Bass, Besen, sparsames Vibraphon)
t = 5.45
prog = [DM, DM, BB, A7]
for i, ch in enumerate(prog):
    nxt = prog[(i + 1) % 4][0]
    walk(ch[0], nxt, t)
    drums(t, 4, kick_on=False, hats=True, snare=0.32)
    comp(ch, t, 4 * BEAT, 0.16)
    t += 4 * BEAT
MOTIF = [(0.5, 74), (1.5, 77), (2.0, 76), (3.5, 69)]
for bar in range(3):
    for off, m in MOTIF:
        music.add(vibe(m, 1.6, 0.8), 5.45 + bar * 4 * BEAT + off * BEAT, 0.12, pan=0.35)

# 12,6 – 29,4: Beweise (Groove mit Kick, mehr Vibraphon)
t = 5.45 + 12 * BEAT  # = 12,65
prog = [DM, GM, BB, A7, DM, GM, BB, A7]
bar = 0
while t < 29.3:
    ch = prog[bar % len(prog)]
    nxt = prog[(bar + 1) % len(prog)][0]
    walk(ch[0], nxt, t, gain=0.6)
    drums(t, 4, kick_on=True, hats=True, snare=0.42, k=0.55 if t < 18.7 else 0.7)
    comp(ch, t, 4 * BEAT, 0.17)
    arp = [ch[1][0] + 12, ch[1][1] + 12, ch[1][2] + 12, ch[1][3] + 12]
    for j in range(4):
        if (j + bar) % 2 == 0:
            music.add(vibe(arp[j], 1.2, 0.7), t + j * BEAT + BEAT * 0.5, 0.1, pan=0.3)
    t += 4 * BEAT
    bar += 1

# 29,4 – 32,02: Export → Aufbau (Bb, C), Trommelwirbel
t = 29.45
for ch, nb in [(BB, 2), (C, 2), (A7, 0)]:
    if nb == 0:
        break
    for b in range(nb):
        music.add(bass(ch[0] + (7 if b % 2 else 0), BEAT * 0.9), t + b * BEAT, 0.6)
        music.add(kick(), t + b * BEAT, 0.6)
    comp(ch, t, nb * BEAT, 0.2)
    t += nb * BEAT
roll_t = np.arange(31.45, 32.0, 0.045)
for i, tt in enumerate(roll_t):
    music.add(brush(0.08), tt, 0.15 + 0.35 * i / len(roll_t), pan=0.1)
music.add(cymbal(0.6, swell=True), 31.42, 0.25)

# 32,02 – 34,6: gelöst (D-Dur, hell)
music.add(pad(DMAJ[1], 2.5, a=0.05, r=0.5, cut=2200), 32.02, 0.3)
music.add(bass(38, 1.2), 32.02, 0.7)
for i, m in enumerate([62, 66, 69, 74, 78, 81, 86]):
    music.add(vibe(m, 1.4, 0.8), 32.9 + i * 0.09, 0.12, pan=-0.4 + i * 0.13)
t = 32.02 + 2 * BEAT
for b in range(int((34.6 - t) / BEAT)):
    music.add(bass([38, 42, 45, 47][b % 4], BEAT * 0.9), t + b * BEAT, 0.55)
    music.add(hat(), t + b * BEAT, 0.12)
    if b % 2 == 1:
        music.add(brush(), t + b * BEAT, 0.35)

# 34,6 – 39,9: Call-to-Action (D – G – A – D, treibend), Schlussakkord 39,55
t = 34.62
prog = [DMAJ, G, A, DMAJ]
seg = (39.55 - t) / 4
for i, ch in enumerate(prog):
    n = max(1, round(seg / BEAT))
    for b in range(n):
        tb = t + b * (seg / n)
        music.add(bass(ch[0] + [0, 7, 12, 7][b % 4], seg / n * 0.9), tb, 0.6)
        if b % 2 == 0:
            music.add(kick(), tb, 0.65)
        else:
            music.add(brush(), tb, 0.45)
        music.add(hat(), tb, 0.12)
        music.add(hat(), tb + seg / n * 0.66, 0.08)
    comp(ch, t, seg, 0.2)
    music.add(vibe(ch[1][3] + 12, 1.0, 0.8), t + seg * 0.5, 0.12, pan=0.3)
    t += seg
music.add(pad([50, 54, 57, 62, 66], 0.9, a=0.01, r=0.6, cut=3000), 39.55, 0.45)
music.add(bass(38, 0.9), 39.55, 0.8)
music.add(stab([62, 66, 69, 74], 0.8), 39.55, 0.6)

# ---------------------------------------------------------------- Geräusche
sfx = Bus()
C_ = CUES
sfx.add(rain(5.7) * np.clip((5.7 - T(5.7)) / 0.5, 0, 1) * np.where(T(5.7) > 2.85, 0.45, 1.0), 0.0, 0.32)
sfx.add(thunder(3.0, crack=False), -0.15, 0.26)
sfx.add(thunder(3.4, crack=True), 2.35, 0.8)
sfx.add(flutter(0.5), C_['folderFall'], 0.25, pan=0.5)
sfx.add(flt(step(), 'lowpass', 600), C_['folderLand'], 0.5, pan=0.6)
r0, r1 = C_['riser']
sfx.add(riser(r1 - r0), r0, 0.35)
sfx.add(impact(1.3), C_['titleHit'], 0.9)
sfx.add(cymbal(2.4), C_['titleHit'], 0.22)
sfx.add(whoosh(0.5, 200, 1200), C_['door'] - 0.05, 0.3)
for s_ in C_['steps']:
    sfx.add(step(), s_, 0.45)
sfx.add(chimes([96, 100, 103, 108], 0.03, 0.8), C_['glint'], 0.16, pan=0.4)
for i, w in enumerate(C_['whoosh']):
    sfx.add(whoosh(0.4, 250, 2400, up=i % 2 == 0), w - 0.08, 0.32, pan=(-0.4 if i % 2 else 0.4))
sfx.add(chimes([84, 88, 91, 96, 100], 0.06, 1.0), C_['reveal'], 0.12)
sfx.add(bass(50, 0.4) * 0.8 + vibe(62, 0.8, 0.6)[: len(bass(50, 0.4))], C_['sting'], 0.25)
sfx.add(impact(0.9), C_['clue'], 0.6)
sfx.add(stab([62, 65, 69, 74], 0.7), C_['clue'], 0.38)
sfx.add(stamp(), C_['clue'] + 0.05, 0.4)
for sp in C_['sparkle']:
    sfx.add(chimes([91, 96, 98, 103], 0.04, 0.8), sp, 0.14, pan=0.2)
for p_ in C_['pop']:
    sfx.add(pop(), p_, 0.22)
ta, tb_ = C_['typing']
tt = ta
while tt < tb_:
    sfx.add(key(), tt, rng.uniform(0.16, 0.28), pan=rng.uniform(-0.3, 0.3))
    tt += rng.uniform(0.055, 0.1)
for a, b in C_['pen']:
    sfx.add(scratch(b - a), a, 0.12)
for c_ in C_['click']:
    sfx.add(click(), c_, 0.4)
for s_ in C_['stamp']:
    sfx.add(stamp(), s_, 0.55)
sfx.add(impact(0.8), C_['found'], 0.45)
sfx.add(stab([62, 65, 69, 74], 0.6), C_['found'], 0.32)
for a, b in C_['ticks']:
    tt = a
    while tt < b:
        sfx.add(click() * 0.5, tt, 0.18)
        tt += 0.075
for p_ in C_['paper']:
    sfx.add(paperflip(), p_, 0.3)
for i, p_ in enumerate(C_['pluck']):
    sfx.add(ks(196 * (1 + i * 0.12), 0.9, damp=0.998, bright=0.9), p_, 0.25, pan=0.2)
for i, p_ in enumerate(C_['mmPop']):
    sfx.add(pop(300 + i * 60, 800 + i * 90), p_, 0.18, pan=-0.3 + i * 0.08)
sfx.add(ding(), C_['ding'], 0.13)
a, b = C_['erase']
sfx.add(erase(b - a), a, 0.35)
sfx.add(impact(1.2), C_['solved'], 0.8)
sfx.add(cymbal(2.6), C_['solved'], 0.3)
sfx.add(stab([62, 66, 69, 74], 0.9), C_['solved'], 0.5)
sfx.add(chimes([86, 90, 93, 98, 102], 0.05, 1.0), C_['cheer'], 0.14)
for c_ in (C_['cta1'], C_['cta2']):
    sfx.add(impact(0.8), c_, 0.55)
    sfx.add(stamp(), c_, 0.3)
sfx.add(cymbal(1.2), C_['end'], 0.3)

# ---------------------------------------------------------------- Stimme
vo = Bus()
for l in VO['lines']:
    with wave.open(os.path.join(PROJ, 'audio', 'vo', l['id'] + '.wav')) as w:
        assert w.getframerate() == SR and w.getnchannels() == 1
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768
    vo.add(x, l['start'], 1.0, pan=0.0)
vo.b *= np.sqrt(2)  # Mitte: Pan-Gesetz ausgleichen

# ---------------------------------------------------------------- Ducking + Mischung
mono = np.abs(vo.b[:, 0])
hop = int(0.01 * SR)
fr = mono[: len(mono) // hop * hop].reshape(-1, hop).max(1)
env = np.zeros_like(fr)
e = 0.0
for i, v in enumerate(fr):
    e = v if v > e else e * np.exp(-0.01 / 0.28)  # schneller Anstieg, 280 ms Abfall
    env[i] = e
env = np.clip(env / 0.18, 0, 1)
env = np.convolve(env, np.ones(5) / 5, mode='same')
g = np.repeat(env, hop)
g = np.concatenate([g, np.full(N - len(g), g[-1])])
duck_m = 1 - 0.62 * g  # Musik bis ca. −8,5 dB unter der Stimme
duck_s = 1 - 0.5 * g

ir = reverb_ir()
mus = reverb(music.b, ir, 0.28) * duck_m[:, None]
fxb = reverb(sfx.b, reverb_ir(1.4, 0.3, 5), 0.18) * duck_s[:, None]
vob = reverb(vo.b, reverb_ir(0.6, 0.12, 9), 0.05)

MUS_G, SFX_G, VO_G = 0.63, 0.75, 1.0
mix = mus * MUS_G + fxb * SFX_G + vob * VO_G
mix = mix[: int(DUR * SR)]
fade = int(0.08 * SR)
mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
peak = np.abs(mix).max()
print('Spitze vor Normalisierung', round(20 * np.log10(peak), 2), 'dBFS')
mix = mix / peak * 0.89


def save(path, x):
    x = np.clip(x, -1, 1)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


os.makedirs(os.path.join(OUT, 'stems'), exist_ok=True)
save(os.path.join(OUT, 'mix_raw.wav'), mix)
for name, b in (('musik', mus * MUS_G), ('geraeusche', fxb * SFX_G), ('stimme', vob)):
    save(os.path.join(OUT, 'stems', name + '.wav'), b[: int(DUR * SR)] / peak * 0.89)
print('ok', os.path.join(OUT, 'mix_raw.wav'))
