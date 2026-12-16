# Musik und Geräusche für „Deinehandschrift.com wird jetzt eure Website!“ (48 kHz, Stereo).
# Übernommen aus marketing/abstimmung-notizen-darkmode: alles synthetisch (keine Samples, keine Lizenzfragen).
# Das Tempo ist so gewählt, dass die Taktanfänge auf den Sticker „eure Website!“, die Enthüllung des Maskottchens
# und „ZACK!“ fallen (scenes.js rechnet genauso). Vor dem Preis wird die Musik dünn und baut Spannung auf.
# Die Geräusche kommen aus render/data/cues.json (von den Szenen erzeugt, also am selben Wort wie das Bild).
# Schreibt: audio/music.wav, audio/sfx.wav, audio/mix_raw.wav (vor der Lautheitsanpassung)
#   python3 audio/sound.py
import json, numpy as np, soundfile as sf
from scipy import signal

HERE = __file__.rsplit('/', 1)[0]
SR = 48000
VO = json.load(open(HERE + '/../render/data/vo.json'))
CUES = json.load(open(HERE + '/../render/data/cues.json'))
DUR = VO['dur']
N = int(round(SR * DUR))
rng = np.random.default_rng(11)
P = {p['key']: p for p in VO['parts']}
wt = lambda k, i: P[k]['words'][i]['t0']
we = lambda k, i: P[k]['words'][i]['t1']

# ---------------------------------------------------------------- Hilfen
def tt(d): return np.arange(int(d * SR)) / SR
def noise(d): return rng.standard_normal(int(d * SR))
def sos(kind, f, order=2):
    if kind == 'band':
        return signal.butter(order, [f[0] / (SR / 2), f[1] / (SR / 2)], 'bandpass', output='sos')
    return signal.butter(order, f / (SR / 2), kind, output='sos')
def filt(x, kind, f, order=2): return signal.sosfilt(sos(kind, f, order), x, axis=0)
def norm(x, peak=1.0):
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x
def pan(x, p):
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1)
def add(buf, x, t0, gain=1.0, p=0.0):
    if x.ndim == 1: x = pan(x, p)
    i0 = int(round(t0 * SR))
    if i0 < 0: x = x[-i0:]; i0 = 0
    n = min(len(x), len(buf) - i0)
    if n > 0: buf[i0:i0 + n] += x[:n] * gain
def svf(x, fc, q=0.7):
    """Bandpass mit zeitlich veränderlicher Mittenfrequenz (fc als Array)."""
    fc = np.broadcast_to(fc, x.shape)
    f = 2 * np.sin(np.pi * np.clip(fc, 20, SR / 6) / SR)
    damp = 1 / q; lp = bp = 0.0
    out = np.empty_like(x)
    for i in range(len(x)):
        hp = x[i] - lp - damp * bp
        bp += f[i] * hp; lp += f[i] * bp
        out[i] = bp
    return out
def reverb(x, d=1.4, tone=6000, wet=0.25, seed=3):
    r = np.random.default_rng(seed)
    t = tt(d); e = np.exp(-t / (d / 6.5))
    ir = np.stack([r.standard_normal(len(t)) * e, r.standard_normal(len(t)) * e], 1)
    ir = filt(ir, 'low', tone)
    ir[: int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))[:, None]
    ir /= np.sqrt((ir ** 2).sum(0, keepdims=True))
    if x.ndim == 1: x = pan(x, 0)
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return x * (1 - wet) + y * wet

# ---------------------------------------------------------------- Geräusch-Bausteine
def whoosh(d=0.4, f0=400, f1=3500, f2=None, q=1.3, peak=0.7):
    n = int(d * SR); t = np.linspace(0, 1, n)
    f2 = f0 if f2 is None else f2
    fc = np.where(t < peak, f0 + (f1 - f0) * (t / peak) ** 1.5, f1 + (f2 - f1) * ((t - peak) / (1 - peak)))
    x = svf(noise(d), fc, q)
    e = np.where(t < peak, (t / peak) ** 2.2, ((1 - t) / (1 - peak)) ** 1.6)
    return norm(x * e)
def kick(d=0.45, f0=150, f1=45, tau=0.12, click=0.3):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.03)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau)
    c = filt(noise(d), 'high', 3000) * np.exp(-t / 0.003) * click
    return norm(np.tanh(1.8 * (x + c)))
def snare(d=0.25, tone=200, tau=0.08):
    t = tt(d)
    return norm(0.5 * np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.04) + filt(noise(d), 'band', (1500, 7000)) * np.exp(-t / tau))
def clap(d=0.3):
    t = tt(d); nz = filt(noise(d), 'band', (900, 4000)); e = np.zeros_like(t)
    for k, o in enumerate([0, 0.010, 0.021]):
        e += (t >= o) * np.exp(-np.clip(t - o, 0, None) / (0.005 if k < 2 else 0.1))
    return norm(nz * e)
def hat(d=0.06, tau=0.018):
    t = tt(d); return norm(filt(noise(d), 'high', 8000) * np.exp(-t / tau))
def shaker(d=0.09):
    t = tt(d); return norm(filt(noise(d), 'band', (5000, 11000)) * np.sin(np.pi * t / d) ** 2)
def crash(d=2.2, tau=0.7):
    t = tt(d)
    return norm((filt(noise(d), 'high', 4000) + 0.4 * filt(noise(d), 'band', (6000, 12000))) * np.exp(-t / tau) * (1 - np.exp(-t / 0.002)))
def boom(d=1.5, f0=100, f1=32, tau=0.5):
    t = tt(d); f = f1 + (f0 - f1) * np.exp(-t / 0.18)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau)
    return norm(np.tanh(1.3 * (x + 0.6 * filt(noise(d), 'low', 160) * np.exp(-t / (tau * 0.7)))))
def pop(d=0.12, f0=1100, f1=320, tau=0.04):
    t = tt(d); f = f1 + (f0 - f1) * np.exp(-t / 0.018)
    return norm(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau) + 0.12 * filt(noise(d), 'high', 3000) * np.exp(-t / 0.003))
def click(d=0.05, f=2600, tau=0.007):
    t = tt(d)
    return norm(filt(noise(d), 'band', (f * 0.6, min(f * 1.6, 20000))) * np.exp(-t / tau) + 0.5 * np.sin(np.pi * f * t) * np.exp(-t / 0.01))
def bell(freq, d=1.0, tau=0.3):
    t = tt(d)
    x = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t / (tau / (1 + 0.6 * k))) for k, (r, a) in enumerate(((1, 1), (2.76, 0.35), (5.4, 0.15))))
    return norm(x * (1 - np.exp(-t / 0.002)))
def sparkles(d=0.6, n=12, lo=2400, hi=7000, seed=1):
    r = np.random.default_rng(seed); out = np.zeros((int(d * SR) + SR, 2))
    for _ in range(n): add(out, bell(r.uniform(lo, hi), 0.45, 0.08), r.uniform(0, d), r.uniform(0.25, 0.6), r.uniform(-0.8, 0.8))
    return out
def chime_up(base=1047, step=0.06):
    out = np.zeros((int(1.4 * SR), 2))
    for i, r in enumerate([1, 5 / 4, 3 / 2, 2]): add(out, bell(base * r, 1.0, 0.28), i * step, 0.6, -0.3 + 0.2 * i)
    return out
def riser(d=1.2, f0=200, f1=1800):
    t = tt(d); f = f0 * (f1 / f0) ** (t / d)
    tone = sum(np.sin(2 * np.pi * np.cumsum(f * m) / SR + m) / m for m in (1, 2, 3))
    return norm((0.5 * tone + 0.8 * norm(svf(noise(d), f * 2.5, 1.5))) * (t / d) ** 2.4)
def rustle(d=0.25, seed=0):
    r = np.random.default_rng(seed); t = tt(d)
    m = np.clip(signal.sosfilt(sos('low', 40), r.standard_normal(len(t))) * 8, 0, None)
    return norm(filt(r.standard_normal(len(t)), 'band', (1500, 7000)) * m * np.sin(np.pi * t / d))
def power_down(d=0.9):
    t = tt(d); f = 60 + 340 * np.exp(-t / 0.18)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.3 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR)
    return norm(x * np.exp(-t / 0.35) * (1 - np.exp(-t / 0.004)))
def keytap(seed):
    r = np.random.default_rng(seed); d = 0.05; t = tt(d)
    f = r.uniform(2800, 4200)
    x = filt(r.standard_normal(len(t)), 'band', (f * 0.5, f * 1.4)) * np.exp(-t / 0.005)
    x += 0.4 * np.sin(2 * np.pi * r.uniform(180, 260) * t) * np.exp(-t / 0.01)
    return norm(x)

def sfx_for(c, k):
    ty, g = c['type'], c['gain']
    if ty == 'hit':
        return [(kick(0.5, 170, 42, 0.16, 0.5), 0, 0.55 * g), (boom(1.0, 120, 38, 0.3), 0, 0.30 * g), (reverb(clap(), 1.0, 5000, 0.3), 0, 0.12 * g)]
    if ty == 'pop': return [(pop(0.13, 1000 + 60 * (k % 5), 320, 0.045), 0, 0.30 * g)]
    if ty == 'tick': return [(click(0.04, 3200, 0.005), 0, 0.14 * g)]
    if ty == 'whoosh': return [(whoosh(0.42, 450, 3800, 900, 1.3, 0.68), -0.05, 0.34 * g)]
    if ty == 'swoosh': return [(whoosh(0.3, 900, 2800, 1300, 1.1, 0.5), 0, 0.18 * g)]
    if ty == 'riser': return [(reverb(riser(1.2, 220, 2000), 1.0, 6000, 0.25), 0, 0.16 * g)]
    if ty == 'zoom': return [(whoosh(0.55, 2400, 700, 400, 1.0, 0.35), 0, 0.16 * g)]
    if ty == 'card': return [(rustle(0.22, k), 0, 0.14 * g), (pop(0.1, 700, 240, 0.04), 0.01, 0.22 * g)]
    if ty == 'click': return [(click(0.06, 2400, 0.008), 0, 0.38 * g)]
    if ty == 'ding': return [(reverb(chime_up(1568, 0.045), 1.2, 7000, 0.3), 0, 0.16 * g)]
    if ty == 'sparkle': return [(reverb(sparkles(0.5, 10, 2600, 7000, k), 1.2, 7000, 0.35), 0, 0.18 * g)]
    if ty == 'magic':
        d = 1.3
        return [(reverb(sparkles(d, 22, 2000, 7500, 40), 1.4, 7000, 0.4), 0, 0.20 * g), (reverb(riser(d, 600, 3000), 1.0, 7000, 0.3), 0, 0.07 * g)]
    if ty == 'lightsoff': return [(power_down(1.0), 0, 0.42 * g), (boom(1.4, 90, 30, 0.45), 0, 0.32 * g), (click(0.05, 1800), 0, 0.25 * g)]
    if ty == 'switch': return [(click(0.04, 4200, 0.004), 0, 0.30 * g)]
    if ty == 'darkwhoosh': return [(reverb(whoosh(0.75, 2600, 380, 220, 1.0, 0.3), 1.2, 4000, 0.3), 0, 0.30 * g)]
    if ty == 'swipe': return [(whoosh(0.26, 1600, 4200, 2200, 1.1, 0.5), 0, 0.16 * g)]
    if ty == 'key': return [(keytap(k), 0, 0.20 * g)]
    if ty == 'send': return [(whoosh(0.35, 700, 4500, 3000, 1.2, 0.6), 0, 0.22 * g), (pop(0.12, 1500, 600, 0.04), 0.0, 0.18 * g)]
    if ty == 'chime': return [(reverb(chime_up(1047), 1.6, 7000, 0.35), 0, 0.18 * g)]
    if ty == 'zack':
        return [(kick(0.6, 170, 40, 0.2, 0.6), 0, 0.7 * g), (reverb(snare(0.3, 210, 0.1), 1.2, 6000, 0.3), 0, 0.35 * g), (clap(), 0, 0.25 * g),
                (crash(2.0, 0.7), 0, 0.22 * g), (boom(1.4, 110, 35, 0.4), 0, 0.30 * g)]
    raise ValueError(ty)

sfx = np.zeros((N, 2))
for k, c in enumerate(CUES):
    p = 0.25 * np.sin(k * 1.7) if c['type'] in ('pop', 'key', 'card', 'tick') else 0.0
    for x, dt, g in sfx_for(c, k):
        add(sfx, x, c['t'] + dt, g, p)

# ---------------------------------------------------------------- Musik
STICK = wt('p1', 4)
REVEAL = wt('p4', 11)
NB = max(1, round((REVEAL - STICK) / 1.875))
BAR = (REVEAL - STICK) / NB          # Takt NB = Enthüllung des Maskottchens
BEAT, E8, E16 = BAR / 4, BAR / 8, BAR / 16
bar = lambda k: STICK + k * BAR
ZB = int(np.ceil((we('p5', 8) + 0.27 - STICK) / BAR))
ZACK_T = bar(ZB)
K3 = int(round((wt('p3', 0) - STICK) / BAR))
def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def saw(f, d, det=(0,), seed=0):
    t = tt(d); r = np.random.default_rng(seed)
    return sum(2 * ((f * 2 ** (c / 1200) * t + r.random()) % 1) - 1 for c in det) / len(det)
def pad(freqs, d, cut=1500, att=0.3):
    t = tt(d)
    x = filt(sum(saw(f, d, (-8, 0, 8), int(f)) for f in freqs) / len(freqs), 'low', cut)
    return x * np.minimum(1, t / att) * np.minimum(1, (d - t) / 0.25)
def bassnote(f, d, vel=1.0):
    t = tt(d)
    x = filt(0.5 * saw(f, d, (-3, 3), int(f * 7)) + 0.9 * np.sin(2 * np.pi * f * t), 'low', 600)
    return x * (1 - np.exp(-t / 0.004)) * np.exp(-t / 0.4) * np.minimum(1, (d - t) / 0.015) * vel
def pluck(f, d=0.35, bright=2600):
    t = tt(d)
    x = 0.6 * saw(f, d, (-6, 6), int(f)) + 0.4 * np.sin(2 * np.pi * f * 2 * t)
    return filt(x * np.exp(-t / 0.12), 'low', bright) * (1 - np.exp(-t / 0.002))
def bellnote(f, d=0.5): return bell(f, d, 0.18)

BRIGHT = {'F': (41, [65, 69, 72, 76]), 'C': (36, [64, 67, 72, 74]), 'Dm': (38, [65, 69, 72, 74]), 'Bb': (34, [62, 65, 69, 72])}
DARK = {'Dm': (38, [62, 65, 69, 72]), 'Bb': (34, [62, 65, 70, 74]), 'Gm': (43, [62, 67, 70, 74]), 'A': (45, [61, 64, 69, 73])}
PROG_B = ['F', 'C', 'Dm', 'Bb']
PROG_D = ['Dm', 'Bb', 'Gm', 'A']

drums = np.zeros((N, 2)); bass = np.zeros((N, 2)); keys = np.zeros((N, 2)); pads = np.zeros((N, 2))

def groove(b0, b1, lvl=1.0, dark=False, arp=False, half=False, fill_last=True):
    for b in range(b0, b1):
        t0 = bar(b)
        if t0 >= DUR: break
        root, notes = (DARK[PROG_D[b % 4]] if dark else BRIGHT[PROG_B[b % 4]])
        for q in range(4):
            tq = t0 + q * BEAT
            if (q in (0, 2)) or (not half and q in (1, 3)):
                add(drums, kick(0.38, 150, 46, 0.10, 0.25), tq, 0.42 * lvl)
            if q in (1, 3) and not half:
                add(drums, clap(), tq, 0.16 * lvl, 0.05); add(drums, snare(0.2, 210, 0.06), tq, 0.10 * lvl)
            for s in range(2):
                add(drums, hat(0.05, 0.016), tq + s * E8 + (0.012 if s else 0), (0.05 if s == 0 else 0.08) * lvl, 0.3)
            if not dark:
                add(drums, shaker(), tq + E16 * 3, 0.03 * lvl, -0.35)
        if fill_last and b % 4 == 3 and not half:
            for k in range(4): add(drums, snare(0.15, 230, 0.04), t0 + 3 * BEAT + k * E16, (0.05 + 0.03 * k) * lvl, -0.1)
        for e in range(8):
            f = mtof(root) * (2 if e in (3, 6) else 1)
            add(bass, bassnote(f, E8 * 0.9, 1.0 if e % 2 == 0 else 0.75), t0 + e * E8, 0.34 * lvl)
        add(pads, pad([mtof(m) for m in notes], BAR, 1100 if dark else 1700, 0.2), t0, 0.07 * lvl)
        # Stabs auf den Off-Beats
        for pos in (0.5, 1.5, 2.5, 3.25, 3.5):
            for i, m in enumerate(notes[:3]):
                add(keys, pluck(mtof(m + 12), 0.28, 2000 if dark else 3200), t0 + pos * BEAT, 0.045 * lvl, -0.4 + 0.4 * i)
        if arp:
            seq = notes + [notes[1] + 12]
            for s in range(16):
                m = seq[(s * 3) % len(seq)] + 12
                add(keys, bellnote(mtof(m), 0.35), t0 + s * E16, (0.03 if s % 4 else 0.045) * lvl, 0.5 * np.sin(s))

# Vorspann (0 – Sticker): Pad + steigendes Rauschen, Ziel = Sticker „entscheiden!“
pre = bar(0)
add(pads, pad([mtof(m) for m in (53, 57, 60, 64)], pre + 0.05, 900, 0.1), 0.0, 0.08)
add(drums, reverb(riser(pre, 300, 2200), 1.0, 6000, 0.2), 0.0, 0.07)
for k, m in enumerate((72, 76, 79)):
    add(keys, pluck(mtof(m), 0.3), 0.12 + k * 0.17, 0.05, -0.3 + 0.3 * k)
add(drums, crash(1.6, 0.5), pre, 0.12)
groove(0, 1, 0.75, half=True)          # Einstieg
groove(1, K3, 0.9)                      # gemeinsam, Ideen, Kommentare
groove(K3, NB - 2, 0.95, arp=True)      # Lieblings-App
groove(NB - 2, NB - 1, 0.55, dark=True, half=True, fill_last=False)   # „Und das Beste:“ – Spannung
# Takt vor der Enthüllung: nur Herzschlag-Kick, Wirbel, Riser
tb = bar(NB - 1)
for q in range(4): add(drums, kick(0.38, 140, 44, 0.10, 0.2), tb + q * BEAT, 0.34 + 0.04 * q)
for k in range(16): add(drums, snare(0.12, 240, 0.035), tb + 2 * BEAT + k * E16 / 2, 0.03 + 0.12 * (k / 15) ** 1.6, 0)
root, notes = DARK['A']
add(pads, pad([mtof(m) for m in notes], BAR, 900, 0.3), tb, 0.08)
add(bass, bassnote(mtof(root), BAR * 0.9) * np.exp(-tt(BAR * 0.9) / 1.2), tb, 0.3)
add(drums, crash(2.4, 0.8), REVEAL, 0.2)
groove(NB, ZB - 1, 1.0, arp=True)       # Preis + Aufruf
# Takt vor „ZACK!“: Aufbau zum Schluss-Schlag
t22 = bar(ZB - 1)
for k in range(16): add(drums, snare(0.12, 240, 0.035), t22 + 2 * BEAT + k * E16 / 2, 0.03 + 0.12 * (k / 15) ** 1.6, 0)
add(drums, reverb(riser(BAR * 0.6, 250, 2400), 1.0, 6000, 0.2), t22 + BAR * 0.4, 0.08)
root, notes = BRIGHT['Bb']
for e in range(4): add(bass, bassnote(mtof(root), E8 * 0.9), t22 + e * E8, 0.34)
add(pads, pad([mtof(m) for m in notes], BAR, 1700, 0.2), t22, 0.07)
for q in range(2): add(drums, kick(0.38, 150, 46, 0.10, 0.25), t22 + q * BEAT, 0.42)
# Schluss-Akkord auf „ZACK!“
tail = DUR - ZACK_T
add(drums, crash(2.6, 0.9), ZACK_T, 0.18)
add(bass, bassnote(mtof(29), tail) * np.exp(-tt(tail) / 0.8), ZACK_T, 0.45)
add(pads, pad([mtof(m) for m in (53, 57, 60, 64, 69)], tail, 2200, 0.02) * np.exp(-tt(tail) / 0.9), ZACK_T, 0.12)
for k, m in enumerate((65, 69, 72, 77, 81)):
    add(keys, bellnote(mtof(m + 12), 1.2), ZACK_T + k * 0.04, 0.05, -0.4 + 0.2 * k)
music = drums + bass + keys * 1.0 + pads
# Bandmischung etwas zusammenkleben + Raum
music = reverb(music, 1.0, 6000, 0.12)

# ---------------------------------------------------------------- Ducking unter der Stimme
vo, sr = sf.read(HERE + '/vo_track.wav')
assert sr == SR
if vo.ndim == 1: vo = pan(vo, 0) * np.sqrt(2)
vo = vo[:N] if len(vo) >= N else np.pad(vo, ((0, N - len(vo)), (0, 0)))
env = np.abs(vo).mean(1)
env = signal.sosfilt(sos('low', 8), env)
env = np.clip(env / (np.percentile(env[env > 1e-4], 95) + 1e-9), 0, 1)
# schneller Angriff, langsames Loslassen
duck = np.empty_like(env); s = 0.0
a, r = np.exp(-1 / (0.015 * SR)), np.exp(-1 / (0.25 * SR))
for i, v in enumerate(env):
    s = a * s + (1 - a) * v if v > s else r * s + (1 - r) * v
    duck[i] = s
gain_m = 1 - 0.45 * duck
music *= gain_m[:, None]
# Geräusche ebenfalls etwas unter die Stimme drücken, damit die Schlagwörter unter den Treffern verständlich bleiben
sfx *= (1 - 0.4 * duck)[:, None]
# nach dem letzten Wort darf die Musik etwas lauter ausklingen
post = np.clip((np.arange(N) / SR - (we('p5', 8) + 0.02)) / 0.3, 0, 1)
music *= (1 + 1.0 * post)[:, None]

MUSIC_GAIN = 0.21  # Musik etwa 12 dB unter der Stimme
def rms_db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
vo_l = 0.62 * norm(vo, 1.0)
mix = vo_l + music * MUSIC_GAIN + sfx * 0.85
print(f'Pegel (RMS dBFS): Stimme {rms_db(vo_l):.1f}, Musik {rms_db(music * MUSIC_GAIN):.1f}, Geräusche {rms_db(sfx * 0.85):.1f}, Takt {BAR:.4f} s = {240 / BAR:.1f} BPM')
mix = np.tanh(mix * 1.1) / 1.1
sf.write(HERE + '/music.wav', (music * MUSIC_GAIN).astype(np.float32), SR)
sf.write(HERE + '/sfx.wav', (sfx * 0.85).astype(np.float32), SR)
sf.write(HERE + '/mix_raw.wav', mix.astype(np.float32), SR)
# Fassung ohne Musik (falls die Musik in TikTok gewählt werden soll)
dry = np.tanh((vo_l + sfx * 0.85) * 1.1) / 1.1
sf.write(HERE + '/mix_raw_ohne_musik.wav', dry.astype(np.float32), SR)
print('ok', N / SR, 's')
