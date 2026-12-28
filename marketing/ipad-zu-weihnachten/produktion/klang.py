# Klangbausteine: Geräusche und Instrumente, alles selbst erzeugt (keine Samples, keine Lizenzfragen).
# Übernommen aus dem Video „Ihr entwickelt unsere Website“.
import numpy as np
from scipy import signal
SR = 48000
rng = np.random.default_rng(11)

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

def schelle(d=0.16, seed=0):
    """Schlittenglöckchen"""
    r = np.random.default_rng(seed); t = tt(d)
    x = sum(np.sin(2 * np.pi * f * t + r.uniform(0, 6)) for f in (5200, 6130, 7040, 8350, 9210)) * np.exp(-t / 0.035)
    return norm(x + 0.5 * filt(r.standard_normal(len(t)), 'high', 7000) * np.exp(-t / 0.02))
def kratzen(d, seed=0):
    """Stift auf Glas: leises, unregelmäßiges Schaben"""
    r = np.random.default_rng(seed); t = tt(d)
    h = np.clip(0.35 + signal.sosfilt(sos('low', 9), r.standard_normal(len(t))) * 22, 0, 1)
    k = np.minimum(1, np.minimum(t / 0.02, (d - t) / 0.03))
    return norm(filt(r.standard_normal(len(t)), 'band', (1800, 6500)) * h * k)
