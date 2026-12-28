"""Tonspur für „Schreib den Test nicht – Teil 1“: Stimmen + selbst erzeugte Geräusche und Musik
(keine fremden Samples). Grundlage: scripts/tiktok/mix.py (Branch claude/magical-thompson-x209xd).
Aufruf: python3 audio/mix.py   (liest out/events.json aus render3d/render.mjs und audio/vo/<id>.wav)
Schreibt out/mix.wav (48 kHz, Stereo, -14 LUFS).
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve

SR = 48000
MUSIC = 0.2
SFX = 0.9
DEESS = 0.9
PROTECT = 0.85
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'out')
rng = np.random.default_rng(7)


def tt(d):
    return np.arange(int(d * SR)) / SR


def env(d, a=0.005, r=None, curve=4.0):
    t = tt(d)
    e = np.minimum(1, t / max(a, 1e-4))
    if r is None:
        r = d
    return e * np.exp(-curve * t / r)


def lp(x, f, o=2):
    return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)


def hp(x, f, o=2):
    return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)


def bp(x, f1, f2, o=2):
    return sosfilt(butter(o, [f1, f2], 'band', fs=SR, output='sos'), x)


def noise(d):
    return rng.standard_normal(int(d * SR))


def sweep(f0, f1, d, kind='exp'):
    t = tt(d)
    f = f0 * (f1 / f0) ** (t / d) if kind == 'exp' else f0 + (f1 - f0) * t / d
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def fit(x, d):
    """auf genau d Sekunden kürzen oder mit Stille auffüllen"""
    n = int(d * SR)
    return x[:n] if len(x) >= n else np.concatenate([x, np.zeros(n - len(x))])


def norm(x, peak=1.0):
    m = np.max(np.abs(x)) or 1
    return x / m * peak


# ---------------------------------------------------------------- Geräusche
def s_tick():
    d = 0.05
    return norm(hp(noise(d), 2500) * env(d, 0.0005, 0.008) * 0.6 + np.sin(2 * np.pi * 2300 * tt(d)) * env(d, 0.0005, 0.02), 0.5)


def s_whoosh(d=0.5, g=0.5):
    n = noise(d)
    t = tt(d)
    shape = np.sin(np.pi * t / d) ** 2
    lo = bp(n, 300, 1500) * shape
    hi = bp(n, 1500, 6000) * shape ** 3
    return norm(lo + 0.6 * hi, g)


def s_flash():
    d = 0.6
    return norm(hp(noise(d), 3000) * env(d, 0.002, 0.15) * 0.7 + sweep(2400, 700, d) * env(d, 0.003, 0.3) * 0.5, 0.55)


def s_boom(soft=False):
    d = 1.4
    sub = sweep(90, 32, d) * env(d, 0.003, 0.9, 3)
    hit = lp(noise(d), 900) * env(d, 0.001, 0.08)
    return norm(sub + 0.6 * hit, 0.55 if soft else 0.9)


def s_scare(soft=False):
    d = 1.6
    t = tt(d)
    cl = sum(np.sign(np.sin(2 * np.pi * f * t * (1 + 0.004 * np.sin(2 * np.pi * 6 * t)))) for f in (311, 330, 349, 370, 622, 659))
    # schrille Streicher oberhalb der Sprachformanten + Tiefbass: der Name bleibt verständlich
    cl = bp(cl, 2600, 8000) * env(d, 0.004, 0.9, 3)
    scr = hp(np.sin(2 * np.pi * 3100 * t + 6 * np.sin(2 * np.pi * 173 * t)), 2400) * env(d, 0.01, 0.5, 3)
    return norm(cl + 0.5 * scr + 1.2 * fit(s_boom(), d), 0.6 if soft else 0.95)


def s_sting():
    d = 0.9
    t = tt(d)
    cl = sum(np.sin(2 * np.pi * f * t) for f in (466, 494, 523, 988))
    cl = cl * env(d, 0.003, 0.5, 3)
    return norm(cl + 0.8 * bp(noise(d), 2000, 7000) * env(d, 0.002, 0.15) + 0.9 * fit(s_boom(True), d), 0.75)


def bell(f, d, g=1.0):
    t = tt(d)
    return g * (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-6 * t)) * env(d, 0.002, d, 5)


def s_chime():
    d = 1.6
    out = np.zeros(int(d * SR))
    for i, f in enumerate((1047, 1319, 1568, 2093, 2637)):
        b = bell(f, d - i * 0.06, 0.6)
        o = int(i * 0.06 * SR)
        out[o:o + len(b)] += b
    sparkle = hp(noise(d), 6000) * env(d, 0.05, 0.6) * 0.15
    return norm(out + sparkle, 0.5)


def s_vs():
    d = 1.2
    t = tt(d)
    clang = sum(np.sin(2 * np.pi * f * t) * np.exp(-k * t) for f, k in ((523, 4), (1408, 6), (2310, 8), (3610, 10)))
    return norm(clang * env(d, 0.001, d, 1) + 1.2 * fit(s_boom(), d), 0.85)


def s_heart():
    d = 0.5
    out = np.zeros(int(d * SR))
    for o, g in ((0.0, 1.0), (0.18, 0.7)):
        dd = 0.15
        x = np.sin(2 * np.pi * 55 * tt(dd)) * env(dd, 0.004, 0.08) * g
        i = int(o * SR)
        out[i:i + len(x)] += x
    return norm(lp(out, 200), 0.8)


def s_type():
    d = 0.04
    return norm(bp(noise(d), 1800, 5000) * env(d, 0.0005, 0.01) + 0.4 * np.sin(2 * np.pi * 180 * tt(d)) * env(d, 0.001, 0.015), 0.28)


def s_clock(i=0):
    d = 0.06
    f = 1500 if i % 2 == 0 else 1150
    return norm(np.sin(2 * np.pi * f * tt(d)) * env(d, 0.0005, 0.012) + 0.4 * bp(noise(d), 1000, 4000) * env(d, 0.0005, 0.006), 0.3)


def s_knock():
    d = 0.35
    t = tt(d)
    body = sum(g * np.sin(2 * np.pi * f * t) * np.exp(-k * t) for f, g, k in ((150, 1.0, 22), (265, 0.6, 30), (420, 0.35, 40), (610, 0.2, 55)))
    return norm(body + 0.5 * lp(noise(d), 1500) * env(d, 0.0005, 0.02), 0.95)


def s_creak():
    d = 1.0
    t = tt(d)
    f = 95 + 40 * np.sin(2 * np.pi * 1.3 * t) + 15 * rng.standard_normal(len(t)).cumsum() / np.sqrt(len(t))
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    jitter = (np.sin(2 * np.pi * 37 * t) > 0.2).astype(float) * 0.6 + 0.4
    return norm(bp(saw * jitter, 400, 2500) * np.sin(np.pi * t / d), 0.4)


def s_stamp():
    d = 0.5
    return norm(np.sin(2 * np.pi * 95 * tt(d)) * env(d, 0.001, 0.12) + 0.7 * bp(noise(d), 400, 3000) * env(d, 0.0005, 0.03), 0.8)


def s_card():
    d = 0.18
    return norm(sweep(700, 1400, d) * env(d, 0.002, 0.08) + 0.2 * hp(noise(d), 4000) * env(d, 0.001, 0.03), 0.3)


def s_zack():
    d = 0.6
    w = s_whoosh(0.35, 0.5)
    pop = sweep(500, 1600, 0.12) * env(0.12, 0.001, 0.06)
    out = np.zeros(int(d * SR))
    out[: len(w)] += w
    o = int(0.25 * SR)
    out[o:o + len(pop)] += pop * 0.8
    b = bell(2093, 0.35, 0.3)
    out[o:o + len(b)] += b
    return norm(out, 0.75)


def s_glint():
    return norm(bell(3520, 0.8, 1) + fit(bell(4699, 0.7, 0.6), 0.8), 0.35)


def s_chalk(d=1.0):
    t = tt(d)
    am = np.clip(np.sin(2 * np.pi * 7 * t + 3 * np.sin(2 * np.pi * 1.7 * t)), 0, 1) ** 0.5
    return norm(bp(noise(d), 1800, 6000) * am * np.sin(np.pi * t / d) ** 0.3, 0.25)


def s_wind(d):
    t = tt(d)
    n = lp(noise(d), 500, 2)
    m = 0.6 + 0.4 * np.sin(2 * np.pi * 0.25 * t)
    return norm(n * m * np.minimum(1, t / 0.5) * np.minimum(1, (d - t) / 0.5), 0.18)


def s_outro():
    d = 2.2
    out = np.zeros(int(d * SR))
    notes = (523, 659, 784, 1047)
    for i, f in enumerate(notes):
        b = bell(f, 0.9, 0.5)
        o = int(i * 0.09 * SR)
        out[o:o + len(b)] += b
    chord = sum(np.sin(2 * np.pi * f * tt(1.8)) for f in (262, 330, 392, 523)) * env(1.8, 0.01, 1.8, 2.5) * 0.25
    o = int(0.36 * SR)
    out[o:o + len(chord)] += chord
    kick = sweep(150, 45, 0.3) * env(0.3, 0.001, 0.15)
    out[o:o + len(kick)] += kick * 0.8
    return norm(out, 0.6)



def s_scribble(d=0.95):
    t = tt(d)
    am = np.clip(np.sin(2 * np.pi * 9 * t + 2.5 * np.sin(2 * np.pi * 2.3 * t)), 0, 1) ** 0.6
    x = bp(noise(d), 2200, 7000) * am + 0.3 * bp(noise(d), 700, 1600) * am
    return norm(x * np.minimum(1, t / 0.03) * np.minimum(1, (d - t) / 0.08), 0.32)


def s_step(soft=False, heel=False, carpet=False):
    d = 0.18
    x = lp(noise(d), 700) * env(d, 0.002, 0.05) + 0.5 * np.sin(2 * np.pi * 80 * tt(d)) * env(d, 0.002, 0.06)
    if heel:    # Absatz: harter, heller Klack
        x = 0.5 * x + 1.2 * bp(noise(d), 1500, 5000) * env(d, 0.0005, 0.012) + 0.6 * np.sin(2 * np.pi * 1900 * tt(d)) * env(d, 0.0005, 0.02)
    if carpet:  # Teppich im Büro: dumpf
        x = lp(x, 320)
    return norm(x, 0.35 if soft else 0.6)


def s_glass():
    d = 0.3
    t = tt(d)
    body = sum(g * np.sin(2 * np.pi * f * t) * np.exp(-k * t) for f, g, k in ((420, 1.0, 26), (1180, 0.5, 40), (2300, 0.25, 60)))
    return norm(body + 0.4 * bp(noise(d), 1500, 5000) * env(d, 0.0005, 0.01), 0.8)


def s_door():
    d = 1.1
    return norm(fit(s_creak(), d) * 0.8 + 0.4 * lp(noise(d), 300) * env(d, 0.05, 0.4), 0.45)


def s_chair():
    d = 0.5
    t = tt(d)
    f = 180 + 120 * t / d
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    return norm(bp(saw, 300, 2200) * np.sin(np.pi * t / d) + 0.3 * lp(noise(d), 400) * env(d, 0.01, 0.3), 0.3)


def s_slam():
    d = 0.6
    return norm(lp(fit(s_boom(True), d), 400) + 0.5 * lp(noise(d), 1200) * env(d, 0.001, 0.05), 0.4)


def s_grab():
    d = 0.5
    return norm(fit(s_whoosh(0.25, 0.4), d) + 0.8 * lp(noise(d), 600) * env(d, 0.002, 0.06) + 0.6 * fit(s_boom(True), d), 0.7)

def place(out, x, t0):
    i = int(t0 * SR)
    m = max(0, min(len(x), len(out) - i))
    out[i:i + m] += x[:m]
    return out


def s_click(f, d=0.07, g=1.0):
    t = tt(d)
    ring = sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-k * t) for m, a, k in ((1, 1.0, 110), (1.47, 0.5, 150), (2.31, 0.3, 210)))
    return (ring + 0.7 * hp(noise(d), 3000) * env(d, 0.0003, 0.004)) * g


def s_lock(soft=False):
    """Türschloss: Schlüssel kratzt, Riegel schnappt (zwei metallische Klicks)"""
    d = 0.4
    x = np.zeros(int(d * SR))
    place(x, 0.25 * bp(noise(0.12), 1500, 5000) * env(0.12, 0.01, 0.12), 0.0)
    place(x, s_click(2500, 0.08, 0.8), 0.1)
    place(x, s_click(1650, 0.1, 1.0), 0.19)
    place(x, 0.35 * lp(noise(0.1), 400) * env(0.1, 0.001, 0.04), 0.19)
    return norm(x, 0.32 if soft else 0.65)


def s_vandoor():
    """Schiebetür des Transporters: rollt auf (Rumpeln), rastet ein"""
    d = 0.95
    t = tt(d)
    roll = lp(noise(d), 260) * (0.6 + 0.4 * np.sin(2 * np.pi * 23 * t)) * np.clip(t / 0.08, 0, 1) * np.clip((0.7 - t) / 0.1, 0, 1)
    rattle = bp(noise(d), 900, 2400) * (np.sin(2 * np.pi * 31 * t) > 0.6) * 0.25 * (t < 0.7)
    x = roll + rattle
    place(x, 0.9 * lp(noise(0.25), 500) * env(0.25, 0.001, 0.08) + fit(s_click(900, 0.12, 0.6), 0.25), 0.68)
    return norm(x, 0.7)


def s_gun():
    """Comic-Spielzeugpistole: aus der Jacke ziehen (Stoff), Schlitten klickt – kein Schuss"""
    d = 0.6
    x = np.zeros(int(d * SR))
    place(x, 0.5 * s_whoosh(0.22, 1.0) + 0.3 * bp(noise(0.22), 2000, 6000) * env(0.22, 0.02, 0.2), 0.0)
    place(x, s_click(3100, 0.06, 0.7), 0.26)
    place(x, s_click(2200, 0.09, 1.0), 0.36)
    return norm(x, 0.6)


def s_paper():
    """Blatt wird aus der Hand genommen: Rascheln"""
    d = 0.55
    t = tt(d)
    am = np.abs(lp(noise(d), 30))
    am = am / (np.max(am) or 1)
    x = bp(noise(d), 2000, 9000) * am ** 2 + 0.35 * bp(noise(d), 600, 1800) * am
    return norm(x * np.sin(np.pi * t / d) ** 0.5, 0.4)


GAIN = {'lock': 0.8, 'vandoor': 0.6, 'gun': 0.75, 'paper': 0.7, 'whoosh': 0.42, 'stamp': 0.7, 'card': 0.5, 'scribble': 0.8, 'clock': 0.35, 'chair': 0.5, 'door': 0.6, 'step': 0.7,
        'glass': 0.8, 'slam': 0.5, 'knock': 0.9, 'boom': 0.75, 'sting': 0.7, 'glint': 0.4, 'heart': 0.8, 'grab': 0.8}


def make(ev, i):
    k = ev['type']
    if k == 'whoosh': return s_whoosh(0.35, 0.5)
    if k == 'stamp': return s_stamp()
    if k == 'card': return s_card()
    if k == 'scribble': return s_scribble(ev.get('dur', 0.95))
    if k == 'clock': return s_clock(i)
    if k == 'chair': return s_chair() * (0.55 if ev.get('soft') else 1.0)
    if k == 'door': return s_door()
    if k == 'step': return s_step(ev.get('soft', False), ev.get('heel', False), ev.get('carpet', False))
    if k == 'lock': return s_lock(ev.get('soft', False))
    if k == 'vandoor': return s_vandoor()
    if k == 'gun': return s_gun()
    if k == 'paper': return s_paper()
    if k == 'glass': return s_glass()
    if k == 'slam': return s_slam() * (0.6 if ev.get('soft') else 1.0)
    if k == 'knock': return s_knock()
    if k == 'boom': return s_boom(ev.get('soft', False))
    if k == 'sting': return s_sting()
    if k == 'glint': return s_glint()
    if k == 'heart': return s_heart()
    if k == 'grab': return s_grab()
    raise ValueError('unbekanntes Geräusch: ' + k)


# ---------------------------------------------------------------- Musikbett: dunkles Brummen, Puls auf der Flucht, leise Spieluhr am Ende
def music(total, Q):
    n = int(total * SR) + SR
    t = np.arange(n) / SR

    def win(a, b, fa=0.5, fb=0.5):
        return np.clip((t - a) / fa, 0, 1) * np.clip((b - t) / fb, 0, 1)

    drone = sum(np.sin(2 * np.pi * f * t + 0.3 * np.sin(2 * np.pi * 0.07 * t * (i + 1))) for i, f in enumerate((55, 55.4, 82.4, 110.3)))
    drone += 0.3 * lp(rng.standard_normal(n), 180)
    drone *= 0.6 + 0.4 * np.sin(2 * np.pi * 0.09 * t) ** 2
    story = win(0.0, Q['end'] - 0.1, 1.5, 0.4)
    tense = np.clip(win(Q['r1'], Q['hall'], 1.0, 1.0) * 0.6 + win(Q['hall'], Q['end'] - 0.1, 0.8, 0.3), 0, 1)
    eerie = sum(np.sin(2 * np.pi * f * t * (1 + 0.003 * np.sin(2 * np.pi * 5 * t))) for f in (622, 659)) * 0.1 * tense
    dark = lp(drone, 400) * 0.18 * story + eerie * story
    pulse = np.zeros(n)
    kick = sweep(110, 40, 0.25) * env(0.25, 0.001, 0.12)
    for a, b, step, g in ((Q['hall'], Q['run'], 0.5, 0.5), (Q['run'], Q['doorOpen'], 0.3, 0.9), (Q['grab'], Q['tilt'] - 0.3, 0.75, 0.45)):
        for s0 in np.arange(a, b, step):
            i = int(s0 * SR)
            pulse[i:i + len(kick)] += kick[: max(0, min(len(kick), n - i))] * g
    # Anstieg vor der Enthüllung, danach kurze Stille
    rise = bp(rng.standard_normal(n), 300, 3000) * np.clip((t - (Q['tilt'] - 2.5)) / 2.5, 0, 1) ** 2 * (t < Q['tilt'] + 0.35) * 0.25
    box = np.zeros(n)
    seq = (440, 523, 659, 523, 494, 587, 698, 587)
    for j, s0 in enumerate(np.arange(Q['end'] + 0.3, total, 0.42)):
        x = bell(seq[j % len(seq)], 0.6, 0.05)
        i = int(s0 * SR)
        box[i:i + len(x)] += x[: max(0, min(len(x), n - i))]
    end_pad = sum(np.sin(2 * np.pi * f * t) for f in (110, 164.8, 220)) * 0.03 * win(Q['end'], total + 1, 0.8, 0.5)
    return dark + pulse * 0.4 + rise + box + end_pad

# ---------------------------------------------------------------- Raumklang je Ort (Nachhall in s, Anteil)
ROOMS = {'klasse': (0.6, 0.11), 'flur': (1.35, 0.17), 'buero': (0.38, 0.06)}
VOICE_ROOMS = {'klasse': (0.6, 0.09), 'flur': (1.1, 0.085), 'buero': (0.38, 0.05)}   # Stimmen: weniger Hall, damit jedes Wort verständlich bleibt
DIEGETISCH = {'step', 'chair', 'door', 'slam', 'glass', 'knock', 'lock', 'vandoor', 'gun', 'paper', 'clock', 'grab'}


def impulse(rt60, seed):
    r = np.random.default_rng(seed)
    t = tt(rt60 * 1.2)
    x = r.standard_normal(len(t)) * np.exp(-6.91 * t / rt60)
    x = lp(x, 4500)
    x[: int(0.006 * SR)] = 0
    return x / np.sqrt(np.sum(x ** 2))


def reverb(x, cues, scale=1.0, rooms=ROOMS):
    """Nachhall nach Ort: Klassenzimmer bis zum Flur, Flur bis ins Büro, dann Büro (Teppich, trocken)"""
    n = len(x)
    t = np.arange(n) / SR

    def edge(a, w=0.04):
        return np.clip((t - a) / w + 0.5, 0, 1)
    h, o = cues['hall'], cues['read'] + 0.2
    masks = {'klasse': 1 - edge(h), 'flur': edge(h) * (1 - edge(o)), 'buero': edge(o)}
    out = np.zeros(n)
    for i, (k, (rt, wet)) in enumerate(rooms.items()):
        out += fftconvolve(x * masks[k], impulse(rt, 11 + i))[:n] * wet * scale
    return out


def main():
    ev = json.load(open(os.path.join(OUT, 'events.json')))
    total = ev['total']
    n = int((total + 0.3) * SR)
    voice, vsend = np.zeros(n), np.zeros(n)
    SEND = {'ZACK': 0.0, 'LEO': 0.55}   # Zack ist in Leos Hand (trocken), Leo ist die Kamera (näher)
    TAG = {z[0]: z[2] for z in json.load(open(os.path.join(ROOT, 'drehbuch.json')))['zeilen']}
    for ln in ev['lines']:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(HERE, 'vo', ln['id'] + '.wav'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                             capture_output=True, check=True).stdout
        x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
        x = hp(x, 70)
        if ln['spk'] == 'ZACK':  # Zack ist klein und nah: etwas heller
            x = x + 0.15 * bp(x, 3000, 7000)
        i = int(ln['start'] * SR)
        m = min(len(x), n - i)
        voice[i:i + m] += x[:m]
        # Geflüstert wird direkt neben Leo: kaum Raumanteil, das klingt nah
        vsend[i:i + m] += x[:m] * SEND.get(ln['spk'], 1.0) * (0.45 if 'whisper' in TAG.get(ln['id'], '') else 1.0)
    g = 0.9 / (np.max(np.abs(voice)) or 1); voice *= g; vsend *= g
    voice = voice + 0.2 * bp(voice, 2500, 5000) + 0.15 * lp(voice, 180)
    g = 0.9 / (np.max(np.abs(voice)) or 1); voice *= g; vsend *= g
    # Raumklang: kurze Reflexionen + Nachhall je Ort (Flur halliger, Büro trocken)
    room = np.zeros(n)
    for d_, g_ in ((0.023, 0.12), (0.041, 0.08), (0.067, 0.05)):
        k = int(d_ * SR); room[k:] += vsend[:-k] * g_
    voice = voice + lp(room, 3000) + reverb(vsend, ev['cues'], rooms=VOICE_ROOMS)

    sfxL, sfxR, ssend = np.zeros(n), np.zeros(n), np.zeros(n)
    for i, e in enumerate(ev['events']):
        x = make(e, i) * GAIN[e['type']]
        if e.get('out'):   # draußen, durch die geschlossene Scheibe
            x = lp(x, 1100) * 0.7
        a = int(e['t'] * SR)
        if a >= n: continue
        m = min(len(x), n - a)
        if e['type'] in DIEGETISCH and not e.get('out'):
            ssend[a:a + m] += x[:m]
        pan = {'glass': 0.62, 'knock': 0.6, 'clock': 0.45, 'step': 0.5 + 0.08 * (-1) ** i}.get(e['type'], 0.5)
        sfxL[a:a + m] += x[:m] * np.sqrt(1 - pan)
        sfxR[a:a + m] += x[:m] * np.sqrt(pan)
    rv = reverb(ssend, ev['cues'], 1.2)
    sfxL += rv; sfxR += rv
    # Grundrauschen des Raums
    amb = lp(rng.standard_normal(n), 900) * 0.012
    sfxL += amb; sfxR += amb

    mus = music(total, ev['cues'])[:n]
    v_env = sosfiltfilt(butter(2, 3, 'low', fs=SR, output='sos'), np.abs(voice))
    mus = mus * (1 - 0.6 * np.clip(v_env / 0.05, 0, 1))
    duck_s = 1 - 0.35 * np.clip(v_env / 0.05, 0, 1)
    sfxL, sfxR = sfxL * duck_s, sfxR * duck_s
    v_hi = sosfiltfilt(butter(2, 30, 'low', fs=SR, output='sos'), np.abs(bp(voice, 2500, 9000)))
    g_hi = 1 - DEESS * np.clip(v_hi / (0.3 * np.percentile(v_hi[v_hi > 1e-4], 95)), 0, 1)
    g_hi = sosfiltfilt(butter(1, 40, 'low', fs=SR, output='sos'), g_hi)
    for s in (sfxL, sfxR):
        hi = hp(s, 1800, 4)
        s -= hi * (1 - g_hi)
    mus = mus - hp(mus, 1800, 4) * (1 - g_hi)
    g_p = np.ones(n)
    for a in ev.get('protect', []):
        g_p[max(0, int((a - 0.06) * SR)):int((a + 0.2) * SR)] = 1 - PROTECT
    g_p = sosfiltfilt(butter(1, 12, 'low', fs=SR, output='sos'), g_p)
    sfxL, sfxR = sfxL * g_p, sfxR * g_p
    mus = mus * g_p * MUSIC
    sfxL, sfxR = sfxL * SFX, sfxR * SFX
    fade = np.clip((total - np.arange(n) / SR) / 0.6, 0, 1)
    if '--spuren' in sys.argv:
        for nm, x in (('stimme', voice * 0.71), ('geraeusche', (sfxL + sfxR) / 2), ('musik', mus)):
            pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', os.path.join(OUT, f'spur-{nm}.wav')], input=pcm, check=True)
    for name, mg in (('mix', 1.0),):
        L = (voice * 0.71 + sfxL + mus * mg) * fade
        R = (voice * 0.71 + sfxR + mus * mg) * fade
        st = np.stack([L, R], 1)
        st = np.tanh(st / 1.2) * 1.2
        st = st / np.max(np.abs(st)) * 0.95
        tmp = os.path.join(OUT, name + '.roh.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', tmp], input=(st * 32767).astype('<i2').tobytes(), check=True)
        out = os.path.join(OUT, name + '.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', str(SR), '-t', f'{total:.3f}', out], check=True)
        os.remove(tmp)
        print('Ton:', out)


if __name__ == '__main__':
    main()
