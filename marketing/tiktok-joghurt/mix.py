"""Ton für den Spot: Geräusche und Musik werden hier synthetisiert (keine fremden Samples, keine Lizenzfragen),
die Stimmen kommen aus voices.py/envelopes.py, die Zeiten aus build/timeline.json (render.mjs).
  python3 mix.py [build-Ordner]  →  <build>/mix.wav
"""
import json
import sys

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt
from scipy.io import wavfile

B = sys.argv[1] if len(sys.argv) > 1 else 'build'
SR = 44100
rng = np.random.default_rng(7)
TL = json.load(open(f'{B}/timeline.json'))
N = int((TL['total'] + 0.5) * SR)


def t_(d):
    return np.arange(int(d * SR)) / SR


def hz(n):  # MIDI → Hz
    return 440.0 * 2 ** ((n - 69) / 12)


NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


def m(name):  # 'C4' → MIDI
    return NOTE[name[:-1]] + 12 * (int(name[-1]) + 1)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def expd(d, k):
    return np.exp(-t_(d) * k)


def norm(x, peak=0.9):
    mx = np.abs(x).max() or 1
    return x / mx * peak


_IR = None


def reverb(x, wet=0.25, length=1.2):
    global _IR
    if _IR is None:
        n = int(length * SR)
        _IR = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 4.5)
        _IR = lp(_IR, 6000)
        _IR /= np.sqrt((_IR ** 2).sum())
    y = fftconvolve(x, _IR)[: len(x) + int(length * SR)]
    out = np.zeros(len(y))
    out[: len(x)] += x * (1 - wet)
    out += y * wet
    return out


def pluck(f, d, bright=0.5, decay=0.996):
    """Karplus-Strong (gezupfte Saite) über lfilter."""
    n = int(d * SR)
    P = max(2, int(SR / f))
    x = np.zeros(n)
    burst = rng.uniform(-1, 1, P)
    burst = lp(burst, 1500 + bright * 6000)
    x[:P] = burst
    a = np.zeros(P + 2)
    a[0] = 1
    a[P] = -decay / 2
    a[P + 1] = -decay / 2
    y = lfilter([1], a, x)
    return y * np.exp(-t_(d) * 1.5)


def saw(f, d, k=None, vib=0.0, vibf=5.0):
    t = t_(d)
    ph = 2 * np.pi * f * t + (vib / vibf) * np.sin(2 * np.pi * vibf * t)  # vib = Hub in Hz
    k = k or int(min(24, SR / 2 / f))
    return sum(np.sin(ph * i) / i for i in range(1, k + 1))


def piano(f, d):
    t = t_(d)
    y = sum(np.sin(2 * np.pi * f * i * t) * (0.6 ** (i - 1)) * np.exp(-t * (1.2 + i * 0.9)) for i in range(1, 7))
    return y * (1 - np.exp(-t * 300))


def epiano(f, d):
    t = t_(d)
    y = np.sin(2 * np.pi * f * t + 1.2 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 6)) * np.exp(-t * 2.2)
    return y * (1 + 0.15 * np.sin(2 * np.pi * 5 * t))


def kick(d=0.35):
    t = t_(d)
    f = 45 + 110 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def snare(d=0.22):
    t = t_(d)
    return (bp(rng.standard_normal(len(t)), 1200, 7000) * 0.8 + np.sin(2 * np.pi * 190 * t) * 0.5) * np.exp(-t * 18)


def hat(d=0.06, open_=False):
    t = t_(d if not open_ else 0.25)
    return hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * (60 if not open_ else 12))


def add(*xs):
    """Summe unterschiedlich langer Signale (kürzere werden mit Stille aufgefüllt)."""
    n = max(len(x) for x in xs)
    out = np.zeros(n)
    for x in xs:
        out[: len(x)] += x
    return out


def put(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i + len(x) <= 0:
        return
    if i < 0:
        x = x[-i:]
        i = 0
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n] * gain


# ------------------------------------------------------------------ Geräusche
def sfx_bell():
    """Schulgong: drei Töne, glockig."""
    out = np.zeros(int(2.6 * SR))
    for k, (note, at) in enumerate([('E5', 0.0), ('C5', 0.38), ('D5', 0.76)]):
        f = hz(m(note))
        t = t_(1.8)
        y = sum(np.sin(2 * np.pi * f * r * t) * a * np.exp(-t * dk) for r, a, dk in [(1, 1, 1.6), (2.76, 0.35, 3), (5.4, 0.15, 5), (0.5, 0.25, 1.2)])
        put(out, y, at)
    return reverb(out, 0.25)


def sfx_whoosh(d=0.45, up=True):
    t = t_(d)
    x = rng.standard_normal(len(t))
    sweep = np.linspace(400, 3500, len(t)) if up else np.linspace(3500, 400, len(t))
    y = np.zeros(len(t))
    for i in range(0, len(t), 512):  # gleitendes Bandpass
        seg = slice(i, i + 512)
        f = sweep[i]
        y[seg] = bp(x[max(0, i - 2048):i + 512], f * 0.7, min(f * 1.4, 18000))[-len(x[seg]):]
    return y * np.sin(np.pi * np.linspace(0, 1, len(t))) ** 1.5


def sfx_stampede():
    out = np.zeros(int(2.0 * SR))
    for i in range(34):
        at = rng.uniform(0, 1.7)
        step = kick(0.12) * 0.5
        step[: int(0.08 * SR)] += lp(rng.standard_normal(int(0.08 * SR)), 900) * np.exp(-t_(0.08) * 40) * 0.6
        put(out, step, at, rng.uniform(0.4, 1))
    rumble = lp(rng.standard_normal(len(out)), 300) * np.sin(np.pi * np.linspace(0, 1, len(out)))
    out += rumble * 0.6
    put(out, sfx_whoosh(0.8) * 0.4, 0.3)
    return out


def sfx_freeze():
    """Schock-Moment: tiefer Schlag + kurzer Streicher-Cluster."""
    t = t_(1.0)
    boom = np.sin(2 * np.pi * (40 + 60 * np.exp(-t * 6)) * t) * np.exp(-t * 3)
    cl = sum(saw(hz(m(n)), 1.0, k=12) for n in ['C4', 'C#4', 'F#4']) * np.exp(-t * 3.5) * 0.25
    return reverb(boom * 0.9 + lp(cl, 3000), 0.3)


def sfx_trombone():
    """Trauriges „wah wah wah waaah“."""
    out = np.zeros(int(2.2 * SR))
    notes = [('A#3', 0.0, 0.28), ('A3', 0.3, 0.28), ('G#3', 0.6, 0.28), ('G3', 0.9, 1.0)]
    for n, at, d in notes:
        f = hz(m(n))
        t = t_(d)
        vib = 0.0 if d < 0.5 else 1
        y = saw(f, d, k=18, vib=vib * 6, vibf=6)
        y = lp(y, 1400) * (1 - np.exp(-t * 30)) * np.minimum(1, (d - t) * 8)
        wah = 0.55 + 0.45 * np.sin(np.pi * np.clip(t / d, 0, 1))
        put(out, y * wah, at)
    return reverb(out, 0.18)


def sfx_sting():
    t = t_(1.4)
    boom = np.sin(2 * np.pi * (38 + 80 * np.exp(-t * 10)) * t) * np.exp(-t * 2.5)
    stab = sum(saw(hz(m(n)), 1.4, k=16) for n in ['E3', 'F3', 'B3', 'E4']) * np.exp(-t * 4) * 0.22
    trem = 1 + 0.4 * np.sin(2 * np.pi * 14 * t)
    return reverb(boom + lp(stab * trem, 4000) + hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 30) * 0.3, 0.3)


def sfx_hit():
    return add(kick(0.4) * 1.1, snare(0.18) * 0.4, lp(rng.standard_normal(int(0.4 * SR)), 200) * np.exp(-t_(0.4) * 10) * 0.5)


def sfx_slowmo():
    t = t_(1.2)
    f = 300 * np.exp(-t * 2.2) + 40
    return reverb(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.2) * 0.8 + lp(rng.standard_normal(len(t)), 500) * 0.25 * np.exp(-t * 2), 0.4)


def sfx_shutter():
    out = np.zeros(int(0.25 * SR))
    for at in (0.0, 0.07):
        put(out, hp(rng.standard_normal(int(0.03 * SR)), 2000) * np.exp(-t_(0.03) * 120), at)
        put(out, np.sin(2 * np.pi * 900 * t_(0.02)) * np.exp(-t_(0.02) * 200) * 0.5, at)
    return out


def sfx_squeak():
    t = t_(0.5)
    f = 1800 + 700 * np.sin(2 * np.pi * 9 * t) + 600 * t
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 18 * t)))
    return y * np.sin(np.pi * t / 0.5) * 0.6 + bp(rng.standard_normal(len(t)), 2500, 6000) * 0.15


def sfx_tap():
    return add(hp(rng.standard_normal(int(0.04 * SR)), 1500) * np.exp(-t_(0.04) * 150) * 0.6, np.sin(2 * np.pi * 1500 * t_(0.03)) * np.exp(-t_(0.03) * 160) * 0.4)


def sfx_montage():
    """Trainings-Fanfare: aufsteigende Blechbläser-Akkorde."""
    out = np.zeros(int(1.8 * SR))
    chords = [(['C4', 'E4', 'G4'], 0.0), (['D4', 'F4', 'A4'], 0.3), (['E4', 'G4', 'B4'], 0.6), (['G4', 'C5', 'E5'], 0.9)]
    for notes, at in chords:
        d = 0.28 if at < 0.9 else 0.85
        t = t_(d)
        y = sum(saw(hz(m(n)), d, k=14) for n in notes) * (1 - np.exp(-t * 40)) * np.minimum(1, (d - t) * 10)
        put(out, lp(y, 2600) * 0.35, at)
    for i in range(8):
        put(out, kick(0.2) * 0.8, i * 0.15)
        put(out, snare(0.12) * 0.25, i * 0.15 + 0.075)
    return reverb(out, 0.2)


def sfx_choir():
    """„Aaah“ – Chor aus Sägezähnen mit Formantfiltern (Vokal a)."""
    d = 2.4
    t = t_(d)
    notes = ['C4', 'E4', 'G4', 'C5', 'E5']
    y = np.zeros(len(t))
    for n in notes:
        for det in (-0.12, 0.0, 0.11):
            y += saw(hz(m(n) + det), d, k=20, vib=4, vibf=5.2 + det)
    f1 = bp(y, 650, 950)
    f2 = bp(y, 1050, 1350) * 0.6
    f3 = bp(y, 2400, 2900) * 0.25
    v = (f1 + f2 + f3) * np.minimum(1, t / 0.35) * np.minimum(1, (d - t) / 0.5)
    shimmer = sum(np.sin(2 * np.pi * hz(m(n)) * t) * np.exp(-((t - k * 0.12) % 0.6) * 8) for k, n in enumerate(['C6', 'E6', 'G6', 'C7'])) * 0.08
    return reverb(norm(v, 0.8) + shimmer * np.minimum(1, t / 0.2), 0.4)


def sfx_ting():
    t = t_(0.7)
    return (np.sin(2 * np.pi * 2637 * t) + 0.5 * np.sin(2 * np.pi * 5274 * t) + 0.25 * np.sin(2 * np.pi * 7900 * t)) * np.exp(-t * 7) * 0.5


def sfx_pop():
    t = t_(0.12)
    return np.sin(2 * np.pi * np.cumsum(300 + 900 * np.exp(-t * 40)) / SR) * np.exp(-t * 35)


def sfx_notif():
    out = np.zeros(int(0.7 * SR))
    for f, at in ((1318.5, 0.0), (1760, 0.12)):
        t = t_(0.5)
        put(out, (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2 * t)) * np.exp(-t * 9) * 0.5, at)
    return out


def sfx_scratch():
    t = t_(0.5)
    rate = np.sin(2 * np.pi * 3.2 * t) * 1.5
    ph = np.cumsum(np.abs(rate)) / SR
    y = bp(rng.standard_normal(len(t)), 300, 3000) * np.abs(rate) * 0.8
    y += np.sin(2 * np.pi * 220 * ph * 40) * np.abs(rate) * 0.3
    return y * np.minimum(1, (0.5 - t) * 10)


SFX = {
    'bell': (sfx_bell, 0.55), 'stampede': (sfx_stampede, 0.35), 'zoom': (lambda: sfx_whoosh(0.5), 0.35), 'whoosh': (lambda: sfx_whoosh(0.4), 0.35),
    'swipe': (lambda: sfx_whoosh(0.3), 0.25), 'freeze': (sfx_freeze, 0.7), 'trombone': (sfx_trombone, 0.55), 'sting': (sfx_sting, 0.75),
    'hit': (sfx_hit, 0.6), 'slowmo': (sfx_slowmo, 0.6), 'shutter': (sfx_shutter, 0.8), 'squeak': (sfx_squeak, 0.35), 'tap': (sfx_tap, 0.5),
    'montage': (sfx_montage, 0.55), 'choir': (sfx_choir, 0.5), 'ting': (sfx_ting, 0.45), 'pop': (sfx_pop, 0.45), 'sticker': (sfx_pop, 0.4),
    'notif': (sfx_notif, 0.55), 'scratch': (sfx_scratch, 0.7),
}


# ------------------------------------------------------------------ Musik (Schleifen)
def loop_intro(d):
    """Verschmitztes Pizzicato, 132 BPM, C-Dur."""
    beat = 60 / 132
    out = np.zeros(int(d * SR) + SR)
    mel = ['C5', 'E5', 'G5', 'E5', 'F5', 'A5', 'G5', 'E5', 'D5', 'F5', 'E5', 'C5', 'D5', 'B4', 'G4', None]
    bass = ['C3', 'C3', 'F2', 'F2', 'G2', 'G2', 'G2', 'C3']
    i = 0
    while i * beat / 2 < d:
        n = mel[i % len(mel)]
        if n:
            put(out, pluck(hz(m(n)), 0.4, 0.6, 0.993) * 0.35, i * beat / 2)
        if i % 2 == 0:
            put(out, pluck(hz(m(bass[(i // 2) % len(bass)])), 0.5, 0.3, 0.995) * 0.5, i * beat / 2)
        if i % 4 == 2:
            put(out, hat(0.05) * 0.12, i * beat / 2)
        i += 1
    return reverb(out, 0.15)


def loop_sad(d):
    out = np.zeros(int(d * SR) + SR)
    seq = [(['A3', 'C4', 'E4'], 0.0), (['F3', 'A3', 'C4'], 1.4), (['G3', 'B3', 'D4'], 2.8)]
    for notes, at in seq:
        for k, n in enumerate(notes):
            put(out, piano(hz(m(n)), 2.2) * 0.3, at + k * 0.12)
    for n, at in (('E5', 0.3), ('D5', 0.9), ('C5', 1.5), ('B4', 2.2)):
        put(out, piano(hz(m(n)), 1.4) * 0.35, at)
    return reverb(out, 0.35)


def loop_agent(d):
    """Agenten-Groove, 104 BPM, e-Moll: Zupfbass, Hi-Hats, dunkle Fläche."""
    beat = 60 / 104
    out = np.zeros(int(d * SR) + SR)
    bass = ['E2', None, 'E2', 'G2', 'E2', None, 'A2', 'A#2']
    i = 0
    while i * beat / 2 < d:
        at = i * beat / 2
        n = bass[i % len(bass)]
        if n:
            put(out, lp(pluck(hz(m(n)), 0.35, 0.2, 0.994), 900) * 0.9, at)
        put(out, hat(0.04) * (0.22 if i % 2 else 0.12), at)
        if i % 4 == 2:
            put(out, snare(0.12) * 0.25, at)
        if i % 8 == 0:
            put(out, kick(0.3) * 0.6, at)
        i += 1
    t = t_(d + 1)
    pad = lp(saw(hz(m('E3')), d + 1, k=10) + saw(hz(m('B3')), d + 1, k=10) * 0.7, 700) * 0.08
    out = add(out, pad)
    return reverb(out, 0.15)


def loop_glow(d):
    t = t_(d + 1)
    out = np.zeros(len(t))
    for n in ['C4', 'G4', 'D5', 'E5']:
        out += np.sin(2 * np.pi * hz(m(n)) * t) * 0.06 * (1 + 0.3 * np.sin(2 * np.pi * 0.7 * t))
    for k in range(int(d / 0.125)):
        n = ['C6', 'E6', 'G6', 'D6', 'E6', 'G6', 'C7', 'G6'][k % 8]
        put(out, np.sin(2 * np.pi * hz(m(n)) * t_(0.4)) * np.exp(-t_(0.4) * 9) * 0.08, k * 0.125)
    return reverb(out, 0.4)


def loop_cool(d):
    """Selbstbewusster Beat, 96 BPM: Kick, Snare, geswingte Hats, Bass, E-Piano (Fmaj7–Em7–Dm7–Cmaj7)."""
    beat = 60 / 96
    out = np.zeros(int(d * SR) + SR)
    chords = [['F3', 'A3', 'C4', 'E4'], ['E3', 'G3', 'B3', 'D4'], ['D3', 'F3', 'A3', 'C4'], ['C3', 'E3', 'G3', 'B3']]
    roots = ['F2', 'E2', 'D2', 'C2']
    bar = 0
    while bar * 4 * beat < d:
        b0 = bar * 4 * beat
        ch = chords[bar % 4]
        for n in ch:
            put(out, epiano(hz(m(n)), 4 * beat) * 0.12, b0)
            put(out, epiano(hz(m(n)), 2 * beat) * 0.07, b0 + 2.5 * beat)
        for at, n in ((0, 0), (1.5, 0), (2.5, 0), (3.5, 7)):
            put(out, lp(pluck(hz(m(roots[bar % 4]) + n), 0.45, 0.25, 0.995), 600) * 0.9, b0 + at * beat)
        for at in (0, 1.5, 2.5):
            put(out, kick() * 0.85, b0 + at * beat)
        for at in (1, 3):
            put(out, snare() * 0.45, b0 + at * beat)
        for k in range(8):
            put(out, hat(0.05) * (0.18 if k % 2 == 0 else 0.1), b0 + (k * 0.5 + (0.06 if k % 2 else 0)) * beat)
        bar += 1
    return reverb(out, 0.12)


LOOPS = {'intro': loop_intro, 'sad': loop_sad, 'agent': loop_agent, 'glow': loop_glow, 'cool': loop_cool}
MUSIC_GAIN = {'intro': 0.5, 'sad': 0.55, 'agent': 0.55, 'glow': 0.55, 'cool': 0.5}


# ------------------------------------------------------------------ Mischen
def main():
    voice = np.zeros(N)
    for l in TL['lines']:
        sr, x = wavfile.read(f"{B}/voices/{l['id']}.f.wav")
        x = x.astype(float) / 32768
        rms = np.sqrt((x ** 2).mean()) or 1
        x = x * min(0.1 / rms, 0.75 / (np.abs(x).max() or 1))  # gleiche Lautheit je Zeile, ohne Übersteuern
        put(voice, x, l['start'])
    voice = np.clip(voice, -0.98, 0.98)

    sfx = np.zeros(N)
    cache = {}
    for sh in TL['shots']:
        for e in sh['sfx']:
            fn, g = SFX[e['name']]
            if e['name'] not in cache:
                cache[e['name']] = norm(fn(), 0.9)
            put(sfx, cache[e['name']], e['at'], g * e['vol'])

    # Musik: zusammenhängende Szenen mit gleichem Stück, harte Schnitte bei „stop“
    music = np.zeros(N)
    runs = []
    for sh in TL['shots']:
        mu = sh['music']
        if runs and runs[-1][0] == mu:
            runs[-1][2] = sh['start'] + sh['d']
        else:
            runs.append([mu, sh['start'], sh['start'] + sh['d']])
    for mu, a, b in runs:
        if mu not in LOOPS:
            continue
        y = norm(LOOPS[mu](b - a + 0.5), 0.8) * MUSIC_GAIN[mu]
        n = int((b - a) * SR)
        y = y[:n]
        fade = min(len(y), int(0.03 * SR))
        y[-fade:] *= np.linspace(1, 0, fade)
        y[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
        put(music, y, a)
    # Ducking unter der Stimme
    env = np.convolve(np.abs(voice), np.ones(2205) / 2205, 'same')
    duck = 1 - 0.55 * np.clip(env / 0.03, 0, 1)
    duck = np.convolve(duck, np.ones(4410) / 4410, 'same')
    mix = voice * 1.0 + sfx * 0.55 + music * duck * 0.55
    mix = mix / max(1, np.abs(mix).max() / 0.95)
    wavfile.write(f'{B}/mix.wav', SR, (mix * 32767).astype(np.int16))
    print('mix.wav', round(len(mix) / SR, 2), 's; Spitze', round(float(np.abs(mix).max()), 2))


main()
