# Sound design + music for "The Pencil Superhero" (38 s, 48 kHz stereo).
# Everything is synthesized here (no samples), so there are no licensing questions.
# Writes: sfx.wav, music.wav, vo.wav, mix_raw.wav (before loudness normalisation)
import json, numpy as np, soundfile as sf
from scipy import signal

SR = 48000
DUR = 38.0
N = int(SR * DUR)
rng = np.random.default_rng(7)
HERE = __file__.rsplit('/', 1)[0]
VO = json.load(open(HERE + '/../render/data/vo.json'))
TIPS = json.load(open(HERE + '/../render/assets/ui/draw/tips.json'))['tips']

def wt(key, i):
    return next(l for l in VO['lines'] if l['key'] == key)['words'][i]['t0']

# ---------------------------------------------------------------- helpers
def tt(d):
    return np.arange(int(d * SR)) / SR

def noise(d):
    return rng.standard_normal(int(d * SR))

def sos(kind, f, order=2):
    if kind == 'band':
        return signal.butter(order, [f[0] / (SR / 2), f[1] / (SR / 2)], 'bandpass', output='sos')
    return signal.butter(order, f / (SR / 2), kind, output='sos')

def filt(x, kind, f, order=2):
    return signal.sosfilt(sos(kind, f, order), x)

def svf(x, fc, q=0.7, mode='bp'):
    """time-varying state variable filter; fc is an array (Hz) the length of x"""
    fc = np.broadcast_to(fc, x.shape)
    f = 2 * np.sin(np.pi * np.clip(fc, 20, SR / 6) / SR)
    damp = 1 / q
    lp = bp = 0.0
    out = np.empty_like(x)
    for i in range(len(x)):
        hp = x[i] - lp - damp * bp
        bp += f[i] * hp
        lp += f[i] * bp
        out[i] = bp if mode == 'bp' else (lp if mode == 'lp' else hp)
    return out

def env_ad(d, a, decay_tau, curve=1.0):
    t = tt(d)
    e = np.where(t < a, (t / max(a, 1e-4)) ** curve, np.exp(-(t - a) / decay_tau))
    return e

def norm(x, peak=1.0):
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x

def pan(x, p):
    """p in [-1, 1] -> stereo (equal power)"""
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1)

def add(buf, x, t0, gain=1.0, p=0.0):
    if x.ndim == 1:
        x = pan(x, p)
    i0 = int(round(t0 * SR))
    if i0 < 0:
        x = x[-i0:]; i0 = 0
    n = min(len(x), len(buf) - i0)
    if n > 0:
        buf[i0:i0 + n] += x[:n] * gain

def reverb_ir(d=1.6, tone=5000, seed=3):
    r = np.random.default_rng(seed)
    t = tt(d)
    e = np.exp(-t / (d / 6.5))
    ir = np.stack([r.standard_normal(len(t)) * e, r.standard_normal(len(t)) * e], 1)
    ir = signal.sosfilt(sos('low', tone), ir, axis=0)
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0, keepdims=True))

def reverb(x, d=1.6, tone=5000, wet=0.25):
    ir = reverb_ir(d, tone)
    if x.ndim == 1:
        x = pan(x, 0)
    y = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    return x * (1 - wet) + y * wet

# ---------------------------------------------------------------- sound atoms
def whoosh(d=0.5, f0=300, f1=2500, f2=None, q=1.3, peak=0.6):
    """band-passed noise sweep; peak = position of loudest point (0..1)"""
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    f2 = f0 if f2 is None else f2
    fc = np.where(t < peak, f0 + (f1 - f0) * (t / peak) ** 1.5, f1 + (f2 - f1) * ((t - peak) / (1 - peak)))
    x = svf(noise(d), fc, q)
    e = np.where(t < peak, (t / peak) ** 2.2, ((1 - t) / (1 - peak)) ** 1.6)
    return norm(x * e)

def kick(d=0.45, f0=160, f1=42, tau=0.12, click=0.4):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * np.exp(-t / tau)
    c = filt(noise(d), 'high', 2500) * np.exp(-t / 0.004) * click
    return norm(np.tanh(1.6 * (x + c)))

def snare(d=0.3, tone=190, tau=0.09, bright=5000):
    t = tt(d)
    body = np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.05)
    nz = filt(noise(d), 'band', (1200, bright)) * np.exp(-t / tau)
    return norm(0.55 * body + nz)

def clap(d=0.3):
    t = tt(d)
    nz = filt(noise(d), 'band', (900, 3500))
    e = np.zeros_like(t)
    for k, o in enumerate([0, 0.011, 0.022]):
        e += (t >= o) * np.exp(-np.clip(t - o, 0, None) / (0.006 if k < 2 else 0.11))
    return norm(nz * e)

def hat(d=0.08, tau=0.025, open_=False):
    t = tt(d if not open_ else 0.35)
    x = filt(noise(len(t) / SR), 'high', 7500)
    return norm(x * np.exp(-t / (0.12 if open_ else tau)))

def crash(d=2.4, tau=0.7):
    t = tt(d)
    x = filt(noise(d), 'high', 3500) + 0.4 * filt(noise(d), 'band', (5000, 12000))
    return norm(x * np.exp(-t / tau) * (1 - np.exp(-t / 0.003)))

def boom(d=1.8, f0=110, f1=32, tau=0.55):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.18)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * np.exp(-t / tau)
    rumble = filt(noise(d), 'low', 180) * np.exp(-t / (tau * 0.8)) * 0.8
    return norm(np.tanh(1.3 * (x + rumble)))

def pop(d=0.12, f0=1100, f1=320, tau=0.04):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.018)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau)
    return norm(x + 0.15 * filt(noise(d), 'high', 3000) * np.exp(-t / 0.003))

def click(d=0.06, f=2400, tau=0.008):
    t = tt(d)
    x = filt(noise(d), 'band', (f * 0.6, f * 1.6)) * np.exp(-t / tau)
    x += 0.6 * np.sin(2 * np.pi * f * 0.5 * t) * np.exp(-t / 0.012)
    return norm(x)

def bell(freq, d=1.2, tau=0.35, partials=((1, 1), (2.76, 0.4), (5.4, 0.2), (8.93, 0.1))):
    t = tt(d)
    x = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t / (tau / (1 + 0.6 * k))) for k, (r, a) in enumerate(partials))
    return norm(x * (1 - np.exp(-t / 0.002)))

def sparkle_cloud(d=1.0, n=14, lo=2200, hi=6500, seed=1):
    r = np.random.default_rng(seed)
    out = np.zeros((int(d * SR) + SR, 2))
    for i in range(n):
        f = r.uniform(lo, hi)
        add(out, bell(f, 0.5, 0.09), r.uniform(0, d), r.uniform(0.25, 0.6), r.uniform(-0.8, 0.8))
    return out

def glint(d=0.6):
    t = tt(d)
    f = 2500 + 4500 * t / d
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.15) * (1 - np.exp(-t / 0.01))
    return norm(x)

def zap_beam(d=1.4):
    """magic transformation beam: FM buzz + shimmer, rising"""
    t = tt(d)
    fc = 330 * (1 + 0.6 * t / d)
    mod = np.sin(2 * np.pi * fc * 2.01 * t) * (2.2 + np.sin(2 * np.pi * 7 * t))
    x = np.sin(2 * np.pi * np.cumsum(fc) / SR + mod)
    x = filt(x, 'band', (250, 4000))
    sh = filt(noise(d), 'band', (5000, 11000)) * (0.5 + 0.5 * np.sin(2 * np.pi * 23 * t))
    e = np.minimum(1, t / 0.08) * np.minimum(1, (d - t) / 0.25)
    return norm((0.7 * x + 0.35 * sh) * e)

def riser(d=1.4, f0=180, f1=1400):
    t = tt(d)
    f = f0 * (f1 / f0) ** (t / d)
    tone = sum(np.sin(2 * np.pi * np.cumsum(f * m) / SR + m) / m for m in (1, 2, 3))
    nz = svf(noise(d), f * 2.5, 1.5)
    e = (t / d) ** 2.4
    return norm((0.55 * tone + 0.8 * norm(nz)) * e)

def rub(d=0.85, rate=9.0):
    """eraser on glass: rhythmic bandpassed friction"""
    t = tt(d)
    m = np.abs(np.sin(np.pi * rate * t)) ** 0.7
    x = filt(noise(d), 'band', (700, 3200)) * m
    x += 0.25 * filt(noise(d), 'band', (3000, 7000)) * m ** 2
    e = np.minimum(1, t / 0.04) * np.minimum(1, (d - t) / 0.08)
    return norm(x * e)

def scratch_writing(t0, t1, speeds):
    """Apple-Pencil-on-glass: soft plastic friction, loudness follows stroke speed"""
    d = t1 - t0
    t = tt(d)
    sp = np.interp(np.linspace(0, 1, len(t)), np.linspace(0, 1, len(speeds)), speeds)
    sp = signal.sosfiltfilt(sos('low', 12), sp)
    sp = np.clip(sp / (sp.max() + 1e-9), 0, 1)
    x = filt(noise(d), 'band', (1800, 6500)) * (0.25 + 0.75 * sp)
    x += 0.2 * filt(noise(d), 'band', (400, 1200)) * sp
    e = np.minimum(1, t / 0.03) * np.minimum(1, (d - t) / 0.05)
    tap = np.zeros_like(x)
    tap[: int(0.02 * SR)] = click(0.02, 3000, 0.004)[: int(0.02 * SR)] * 2
    return norm(x * e + tap)

def tick(d=0.05):
    t = tt(d)
    return norm(filt(noise(d), 'band', (2000, 5000)) * np.exp(-t / 0.006) + 0.5 * np.sin(2 * np.pi * 1800 * t) * np.exp(-t / 0.01))

def rustle(d=0.6, seed=0):
    r = np.random.default_rng(seed)
    t = tt(d)
    m = np.clip(signal.sosfilt(sos('low', 30), r.standard_normal(len(t))) * 8, 0, None)
    x = filt(r.standard_normal(len(t)), 'band', (1500, 7000)) * m
    return norm(x * np.sin(np.pi * t / d))

def chime_up(base=880, d=0.9):
    out = np.zeros((int(d * SR) + SR, 2))
    for i, r in enumerate([1, 5 / 4, 3 / 2, 2]):
        add(out, bell(base * r, 0.9, 0.25), i * 0.06, 0.6, -0.3 + 0.2 * i)
    return out

# ---------------------------------------------------------------- SFX timeline
sfx = np.zeros((N, 2))
FLASH, LAND = 2.45, 3.02
# --- scene 1: night, too much homework
for k in range(3):
    add(sfx, tick(), 0.15 + k * 0.6, 0.10, 0.5)  # quiet clock
add(sfx, rustle(1.0, 1), 0.25, 0.10, -0.4)
add(sfx, rustle(0.8, 2), 1.4, 0.08, 0.4)
add(sfx, riser(0.9, 300, 2400), FLASH - 0.9, 0.30, 0)
add(sfx, glint(0.5), FLASH - 0.38, 0.16, 0.6)
add(sfx, boom(2.0, 120, 30, 0.6), FLASH, 0.95)
add(sfx, crash(2.6, 0.8), FLASH, 0.30)
add(sfx, reverb(sparkle_cloud(0.6, 12, 2500, 7000, 4), 1.2, 7000, 0.4), FLASH + 0.02, 0.28)
add(sfx, whoosh(0.62, 500, 3200, 900, 1.6, 0.85), FLASH + 0.02, 0.62, 0.5)  # flight
add(sfx, kick(0.5, 170, 40, 0.16, 0.6), LAND, 1.0)
add(sfx, snare(0.35, 160, 0.12, 4000), LAND, 0.45)
add(sfx, boom(1.0, 90, 35, 0.25), LAND, 0.55)
add(sfx, crash(1.6, 0.5), LAND - 0.04, 0.22)
add(sfx, rustle(0.7, 3), LAND + 0.02, 0.22, -0.3)  # papers blown away
add(sfx, reverb(pop(0.2, 700, 180, 0.07), 1.0, 5000, 0.3), LAND - 0.04, 0.35)  # title slam
add(sfx, reverb(sparkle_cloud(0.5, 6, 3000, 7000, 5), 1.0, 7000, 0.3), wt('s1_hero', 4) - 0.05, 0.16)  # emblem glow
# --- transitions
for t0 in (5.95, 27.95, 31.3):
    add(sfx, whoosh(0.34, 700, 4200, 1500, 1.4, 0.55), t0 - 0.12, 0.55, 0.0)
for t0 in (11.0, 15.4, 19.1, 22.6):
    add(sfx, whoosh(0.22, 2000, 6000, 3000, 1.2, 0.6), t0 - 0.12, 0.30, 0)
    add(sfx, glint(0.45), t0 - 0.02, 0.10, 0.3)
# --- chips / labels (pops)
for t0 in (6.05, 11.1, 15.45, 19.15, 22.7):
    add(sfx, pop(0.14, 900, 300, 0.05), t0, 0.40, -0.2)
add(sfx, pop(0.14, 1200, 400, 0.05), 6.3, 0.32, 0.2)
# --- scene 2: text -> handwriting
add(sfx, whoosh(0.45, 300, 1800, 600, 1.2, 0.5), 5.95, 0.30, 0.6)  # pencil enters
zapT = wt('s2_text', 4)
add(sfx, reverb(zap_beam(8.70 - zapT + 0.2), 1.2, 6000, 0.3), zapT - 0.15, 0.30, -0.1)
add(sfx, reverb(sparkle_cloud(1.2, 16, 2500, 7000, 8), 1.0, 7000, 0.35), zapT, 0.18)
add(sfx, kick(0.35, 200, 60, 0.08, 0.5), wt('s2_text', 8), 0.40)
add(sfx, snare(0.25, 220, 0.07, 6000), wt('s2_text', 8), 0.25)
add(sfx, whoosh(0.7, 2500, 600, 300, 1.0, 0.35), 9.35, 0.28)  # zoom out
add(sfx, chime_up(1047), 9.7, 0.14)
# --- scene 3a: drawing own letters
add(sfx, whoosh(0.4, 400, 2200, 800, 1.3, 0.6), 10.98, 0.26, 0.5)
fps_d = (13.25 - 11.45) / (len(TIPS) - 1)
sp = [0.0]
for a, b in zip(TIPS[:-1], TIPS[1:]):
    sp.append(np.hypot(b['x'] - a['x'], b['y'] - a['y']) if (a['down'] and b['down']) else 0.0)
down = [i for i, q in enumerate(TIPS) if q['down']]
w0 = 11.45 + down[0] * fps_d
w1 = 11.45 + (down[-1] + 1) * fps_d
add(sfx, scratch_writing(w0, w1, sp[down[0]: down[-1] + 2]), w0, 0.26, -0.1)
add(sfx, reverb(boom(0.8, 140, 45, 0.18), 1.0, 5000, 0.2), wt('s3_font', 4) - 0.05, 0.40)
add(sfx, crash(1.4, 0.35), wt('s3_font', 4) - 0.05, 0.12)
add(sfx, chime_up(1175, 0.8), wt('s3_font', 7) - 0.1, 0.16)  # saved in account
add(sfx, whoosh(0.5, 600, 1500, 500, 1.2, 0.5), 13.45, 0.12, 0.3)
# --- scene 3b: controls
T = [wt('s3_ctrl', 0), wt('s3_ctrl', 1), wt('s3_ctrl', 2), wt('s3_ctrl', 4), 17.45, wt('s3_ctrl', 6)]
for k, t0 in enumerate(T):
    add(sfx, click(0.06, 2600 + 150 * k), t0, 0.36, 0.35)
    if k < 5:
        add(sfx, pop(0.12, 1000 + 80 * k, 350, 0.045), t0 + 0.02, 0.22, -0.3)
add(sfx, reverb(boom(0.8, 150, 50, 0.2), 1.0, 5000, 0.2), T[5] - 0.02, 0.40)
add(sfx, crash(1.2, 0.3), T[5] - 0.02, 0.10)
# --- scene 3c: mindmap magic
zap = wt('s3_mind', 3)
add(sfx, reverb(riser(0.5, 500, 2500), 1.0, 6000, 0.3), zap - 0.45, 0.16)
add(sfx, reverb(sparkle_cloud(0.8, 18, 1800, 6000, 11), 1.4, 7000, 0.4), zap - 0.05, 0.28)
add(sfx, reverb(chime_up(784, 1.0), 1.4, 7000, 0.4), zap - 0.05, 0.16)
add(sfx, reverb(boom(0.7, 150, 50, 0.18), 1.0, 5000, 0.2), wt('s3_mind', 5) - 0.05, 0.32)
add(sfx, whoosh(0.45, 600, 3000, 1500, 1.4, 0.6), 21.55, 0.34, 0.6)  # pencil flies off
for t0, p in ((21.65, -0.4), (21.95, 0.4)):
    add(sfx, whoosh(0.25, 1500, 4000, 2000, 1.0, 0.5), t0 - 0.12, 0.16, p)
    add(sfx, pop(0.12, 800, 260, 0.05), t0 + 0.05, 0.28, p)
# --- scene 4a: export
tBild, tPdf, tTap, tGn = wt('s4_export', 3), wt('s4_export', 4), wt('s4_export', 6), wt('s4_export', 8)
fileT = tGn + 0.15; openT = fileT + 0.55; eraseT = openT + 0.35; eraseEnd = eraseT + 0.85
add(sfx, pop(0.1, 1300, 600, 0.03), tBild, 0.26, -0.3)
add(sfx, pop(0.1, 1450, 650, 0.03), tPdf, 0.26, 0.0)
add(sfx, whoosh(0.3, 800, 2400, 1200, 1.2, 0.5), tTap - 0.4, 0.14, 0.4)
add(sfx, click(0.07, 2200, 0.01), tTap, 0.55, 0.3)
add(sfx, pop(0.12, 1600, 700, 0.04), tGn, 0.26, 0.3)
add(sfx, whoosh(0.55, 500, 3500, 2500, 1.5, 0.7), fileT, 0.32, 0)
add(sfx, pop(0.16, 600, 200, 0.06), openT, 0.32)
add(sfx, rub(eraseEnd - eraseT, 8.5), eraseT, 0.30, 0.2)
add(sfx, pop(0.14, 1000, 300, 0.05), eraseT + 0.2, 0.30, -0.1)
# --- scene 4b: ready
add(sfx, whoosh(0.4, 500, 2500, 900, 1.2, 0.6), 28.05, 0.22, -0.4)
add(sfx, pop(0.14, 1000, 320, 0.05), 28.45, 0.30, -0.3)
add(sfx, reverb(chime_up(1047, 1.0), 1.2, 7000, 0.3), 28.5, 0.20)
wow = wt('s4_wow', 0)
add(sfx, reverb(boom(0.6, 170, 60, 0.15), 0.8, 5000, 0.2), wow - 0.03, 0.30)
add(sfx, reverb(sparkle_cloud(0.5, 8, 3000, 7000, 13), 1.0, 7000, 0.3), wow, 0.14)
# --- scene 5: finale
add(sfx, whoosh(0.6, 400, 2800, 900, 1.5, 0.75), 31.3, 0.50, -0.5)
add(sfx, pop(0.16, 800, 250, 0.06), wt('s5_claim', 0) - 0.04, 0.30, -0.2)
add(sfx, pop(0.16, 950, 300, 0.06), wt('s5_claim', 2) - 0.04, 0.30, 0.2)
add(sfx, kick(0.5, 170, 40, 0.15, 0.5), 33.55, 0.70)
add(sfx, boom(1.2, 100, 35, 0.35), 33.55, 0.45)
add(sfx, reverb(chime_up(1047, 1.2), 1.6, 7000, 0.35), 33.6, 0.22)
add(sfx, reverb(glint(0.7), 1.0, 8000, 0.3), 33.9, 0.16, 0.0)
add(sfx, pop(0.1, 1200, 500, 0.03), 34.0, 0.12)
add(sfx, pop(0.18, 900, 280, 0.06), wt('s5_cta', 4) - 0.05, 0.34)
add(sfx, reverb(sparkle_cloud(0.8, 14, 2500, 7000, 17), 1.4, 7000, 0.4), wt('s5_cta', 4), 0.18)

# ---------------------------------------------------------------- music
BAR = (31.3 - LAND) / 14          # 2.02 s per bar -> 118.8 BPM, scene 5 starts on a downbeat
BEAT = BAR / 4
E8 = BEAT / 2

def mtof(m):
    return 440 * 2 ** ((m - 69) / 12)

def saw(freq, d, detune=(0,), phase_seed=0):
    t = tt(d)
    r = np.random.default_rng(phase_seed)
    x = 0
    for dc in detune:
        f = freq * 2 ** (dc / 1200)
        x = x + (2 * ((f * t + r.random()) % 1) - 1)
    return x / len(detune)

def brass(freq, d, vel=1.0, bright=1.0, seed=0):
    """additive brass: harmonics open up during the attack"""
    t = tt(d)
    att = 1 - np.exp(-t / 0.035)
    rel = np.minimum(1, (d - t) / 0.06)
    cut = (3 + 9 * bright * (1 - np.exp(-t / 0.05)) * np.exp(-t / 0.6)) + 2
    x = 0
    r = np.random.default_rng(seed)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / 0.3)
    for h in range(1, 18):
        w = 1 / h * np.clip(1 - (h - 1) / cut, 0, 1) ** 1.5
        for dc in (-6, 6):
            x = x + w * np.sin(2 * np.pi * np.cumsum(freq * h * vib * 2 ** (dc / 1200)) / SR + r.random() * 6.28)
    return x * att * rel * vel

def pad(freqs, d, cutoff=1400, attack=0.4):
    t = tt(d)
    x = sum(saw(f, d, (-9, 0, 9), int(f)) for f in freqs) / len(freqs)
    x = filt(x, 'low', cutoff, 2)
    e = np.minimum(1, t / attack) * np.minimum(1, (d - t) / 0.3)
    return x * e

def bassnote(freq, d, vel=1.0):
    t = tt(d)
    x = saw(freq, d, (-4, 4), int(freq * 10)) * 0.6 + np.sin(2 * np.pi * freq * t) * 0.8
    x = filt(x, 'low', 700, 2)
    e = (1 - np.exp(-t / 0.004)) * np.exp(-t / 0.35) * np.minimum(1, (d - t) / 0.02)
    return x * e * vel

def pluck(freq, d=0.6):
    t = tt(d)
    x = saw(freq, d, (0,), int(freq)) * np.exp(-t / 0.18)
    return filt(x, 'low', 1800) * (1 - np.exp(-t / 0.003))

# chord tones (MIDI): heroic bVI-bVII-I in C
CH = {
    'C': ([48], [60, 64, 67], [72, 76, 79]),
    'Ab': ([44], [56, 60, 63], [68, 72, 75]),
    'Bb': ([46], [58, 62, 65], [70, 74, 77]),
    'F': ([41], [57, 60, 65], [69, 72, 77]),
    'G': ([43], [55, 59, 62], [67, 71, 74]),
    'Cm': ([48], [60, 63, 67], [72, 75, 79]),
    'Fm': ([41], [56, 60, 65], [68, 72, 77]),
}
PROG = ['C', 'Ab', 'Bb', 'C', 'C', 'Ab', 'F', 'G']

drums = np.zeros((N, 2)); bass = np.zeros((N, 2)); keys = np.zeros((N, 2)); brs = np.zeros((N, 2)); pads = np.zeros((N, 2))

# intro (0 – flash): tense minor pad + plucks
add(pads, pad([mtof(m) for m in (48, 55, 63)], FLASH + 0.1, 900, 0.8), 0.0, 0.22)
for k, m in enumerate([60, 63, 67, 63, 62, 63, 67, 70]):
    add(keys, pluck(mtof(m), 0.5), 0.05 + k * 0.29, 0.12, -0.3 + 0.08 * k)
add(bass, bassnote(mtof(36), 1.2, 0.6), 0.05, 0.5)
add(bass, bassnote(mtof(36), 1.0, 0.6), 1.2, 0.5)
# flash hit: big brass chord C major
for m in (48, 55, 60, 64, 67, 72):
    add(brs, brass(mtof(m), 0.55, 0.9, 1.2, m), FLASH, 0.10, (m - 60) / 30)
# landing hit + sustained heroic chord through the hero's line
for m in (48, 55, 60, 64, 67, 72, 76):
    add(brs, brass(mtof(m), 0.45, 1.0, 1.3, m + 1), LAND, 0.10, (m - 62) / 30)

def section_groove(b0, b1, level=1.0, fills=True, sparse=False):
    for b in range(b0, b1):
        t0 = LAND + b * BAR
        ch = CH[PROG[b % len(PROG)]]
        # drums
        for q in range(4):
            tq = t0 + q * BEAT
            if q in (0, 2) or (not sparse and q == 3 and b % 2 == 1):
                add(drums, kick(0.4, 150, 45, 0.11, 0.3), tq, 0.55 * level)
            if q in (1, 3) and not sparse:
                add(drums, snare(0.28, 190, 0.09), tq, 0.30 * level)
                add(drums, clap(), tq, 0.16 * level)
            for e in range(2):
                add(drums, hat(0.07), tq + e * E8, (0.07 if e == 0 else 0.11) * level, 0.35)
        if fills and b % 4 == 3 and not sparse:
            for k in range(4):
                add(drums, snare(0.2, 210, 0.05), t0 + 3 * BEAT + k * BEAT / 4, (0.12 + 0.05 * k) * level, -0.1)
        # bass: driving 8ths with octave jumps
        root = mtof(ch[0][0])
        for e in range(8):
            f = root * (2 if e in (3, 7) else 1)
            add(bass, bassnote(f, E8 * 0.92, 0.9 if e % 2 == 0 else 0.7), t0 + e * E8, 0.42 * level)
        # pad
        add(pads, pad([mtof(m) for m in ch[1]], BAR, 1600, 0.25), t0, 0.12 * level)
        # brass stabs: syncopated (1, and-of-2, 4)
        if not sparse:
            for pos, ln, v in ((0, 0.22, 1.0), (1.5, 0.18, 0.8), (3, 0.3, 0.9)):
                for m in ch[1]:
                    add(brs, brass(mtof(m), ln, v, 0.9, m + b), t0 + pos * BEAT, 0.055 * level, (m - 62) / 24)

section_groove(0, 4, 0.9)            # 3.02 – 11.1
section_groove(4, 12, 1.0)           # 11.1 – 27.26 features
section_groove(12, 13, 0.75, sparse=True)  # breakdown at "ready"
# build into the finale: snare roll + riser
t0 = LAND + 13 * BAR
section_groove(13, 14, 0.85, fills=False)
for k in range(16):
    add(drums, snare(0.15, 230, 0.04), t0 + 2 * BEAT + k * BEAT / 8, 0.05 + 0.18 * (k / 15) ** 1.5, 0)
add(drums, riser(BAR * 0.5, 200, 1800), t0 + BAR * 0.5, 0.10)

# finale (31.3 – 38): bigger
FIN = 31.3
add(drums, crash(2.6, 0.8), FIN, 0.30)
add(drums, boom(1.4, 100, 35, 0.4), FIN, 0.35)
fin_prog = ['C', 'Ab', 'Bb']
for b, name in enumerate(fin_prog):
    tb = FIN + b * BAR
    ch = CH[name]
    for q in range(4):
        tq = tb + q * BEAT
        if b == 2 and q >= 2:
            break
        add(drums, kick(0.4, 150, 45, 0.11, 0.3), tq, 0.6)
        if q in (1, 3):
            add(drums, snare(0.28, 190, 0.09), tq, 0.32); add(drums, clap(), tq, 0.18)
        for e in range(2):
            add(drums, hat(0.07), tq + e * E8, 0.1, 0.35)
    for e in range(8 if b < 2 else 4):
        add(bass, bassnote(mtof(ch[0][0]) * (2 if e in (3, 7) else 1), E8 * 0.92, 0.9), tb + e * E8, 0.45)
    add(pads, pad([mtof(m) for m in ch[1] + ch[2][:1]], BAR if b < 2 else BAR / 2, 2000, 0.2), tb, 0.13)
    for pos, ln in ((0, 0.25), (1.5, 0.2), (3, 0.32)):
        if b == 2 and pos > 1.5:
            continue
        for m in ch[1] + [ch[2][0]]:
            add(brs, brass(mtof(m), ln, 1.0, 1.0, m + 40 + b), tb + pos * BEAT, 0.06, (m - 62) / 24)
# the domain banner lands on the "and" of beat 1 of bar 2 (33.57 s)
add(brs, sum(brass(mtof(m), 0.35, 1.0, 1.4, m + 77) for m in (56, 60, 63, 68)) / 2, FIN + BAR + E8, 0.11)
# final chord at beat 3 of bar 3, rings out
END = FIN + 2 * BAR + 2 * BEAT
add(drums, crash(3.0, 1.0), END, 0.34)
add(drums, kick(0.6, 140, 38, 0.2, 0.4), END, 0.7)
add(drums, boom(2.0, 90, 30, 0.7), END, 0.4)
for m in (36, 48, 55, 60, 64, 67, 72, 76, 79):
    add(brs, brass(mtof(m), DUR - END, 0.9, 1.1, m + 99) * np.exp(-tt(DUR - END) / 0.9), END, 0.085, (m - 60) / 30)
add(pads, pad([mtof(m) for m in (48, 55, 60, 64, 67)], DUR - END, 1800, 0.05) * np.exp(-tt(DUR - END) / 1.2), END, 0.16)

brs = reverb(brs, 1.8, 6000, 0.3)
pads = reverb(pads, 2.2, 5000, 0.35)
keys = reverb(keys, 1.8, 5000, 0.4)
drums = drums * 0.9 + reverb(drums, 0.9, 6000, 1.0) * 0.12
bass = signal.sosfilt(sos('high', 32), bass, axis=0)
music = drums + bass * 0.9 + keys + brs + pads
music = np.tanh(music * 1.1) / 1.1

# ---------------------------------------------------------------- VO
def load(f):
    x, sr = sf.read(f)
    assert sr == SR
    return x[:N] if len(x) >= N else np.pad(x, (0, N - len(x)))

def active_rms(x):
    fr = 1024
    r = np.sqrt(np.mean(x[: len(x) // fr * fr].reshape(-1, fr) ** 2, 1))
    r = r[r > 0.02]
    return np.sqrt(np.mean(r ** 2))

vP = load(HERE + '/vo_track_P.wav'); vS = load(HERE + '/vo_track_S.wav')
# gentle cleanup: high-pass, presence, de-harsh, match speaker loudness
def voice_chain(x, presence=2.5):
    x = filt(x, 'high', 85, 2)
    pres = filt(x, 'band', (2500, 5000), 1)
    x = x + pres * (10 ** (presence / 20) - 1) * 0.5
    return x
vP = voice_chain(vP); vS = voice_chain(vS, 2.0)
vS = vS * (active_rms(vP) / active_rms(vS)) * 0.95
# light compression (soft knee)
def compress(x, thr=0.25, ratio=3.0):
    env = np.maximum(signal.sosfiltfilt(sos("low", 30), np.abs(x)), 1e-6)
    g = np.where(env > thr, (thr * (env / thr) ** (1 / ratio)) / env, 1.0)
    return x * g
vP = compress(vP); vS = compress(vS)
vo = pan(vP, 0.0) + pan(vS, -0.08)

# ducking envelope from the voice
v_env = signal.sosfiltfilt(sos('low', 6), np.abs(vP) + np.abs(vS))
v_env = v_env / (v_env.max() + 1e-9)
duck = 1 - 0.55 * np.clip(v_env * 6, 0, 1)        # up to ~ -8.5 dB under speech
duck_sfx = 1 - 0.30 * np.clip(v_env * 6, 0, 1)

def peak_db(x):
    return 20 * np.log10(np.abs(x).max() + 1e-12)

music_n = music / np.abs(music).max()
sfx_n = sfx / np.abs(sfx).max()
mix = vo * 1.0 + music_n[:N] * duck[:, None] * 0.45 + sfx_n[:N] * duck_sfx[:, None] * 0.75
# final fade
mix[-int(0.25 * SR):] *= np.linspace(1, 0, int(0.25 * SR))[:, None]
K = 0.89 / np.abs(mix).max()
for name, x in (('stem_vo', vo * K), ('stem_music', music_n[:N] * duck[:, None] * 0.45 * K), ('stem_sfx', sfx_n[:N] * duck_sfx[:, None] * 0.75 * K)):
    sf.write(HERE + f'/{name}.wav', x[:N].astype(np.float32), SR, subtype='FLOAT')
for name, x in (('sfx', sfx_n), ('music', music_n), ('vo', vo / np.abs(vo).max()), ('mix_raw', mix / np.abs(mix).max() * 0.89)):
    sf.write(HERE + f'/{name}.wav', x[:N].astype(np.float32), SR, subtype='FLOAT')
# version without music (voice + sfx)
nm = vo + sfx_n[:N] * duck_sfx[:, None] * 0.75
nm[-int(0.25 * SR):] *= np.linspace(1, 0, int(0.25 * SR))[:, None]
sf.write(HERE + '/mix_nomusic_raw.wav', (nm / np.abs(nm).max() * 0.89).astype(np.float32), SR, subtype='FLOAT')
print('ok', peak_db(mix))
