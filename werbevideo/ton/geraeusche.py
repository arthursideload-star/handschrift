"""Geräusche für das Werbevideo, synthetisiert (keine Samples). Jede Funktion liefert Stereo (2, n) float32 bei 48 kHz."""
import numpy as np
from scipy import signal

SR = 48000
_rng = np.random.default_rng(23)

def _t(n):
    return np.arange(n) / SR

def _bp(x, lo, hi, order=2):
    b, a = signal.butter(order, [lo, min(hi, SR / 2 * 0.95)], btype='band', fs=SR)
    return signal.lfilter(b, a, x)

def _lp(x, fc, order=2):
    b, a = signal.butter(order, min(fc, SR / 2 * 0.95), btype='low', fs=SR)
    return signal.lfilter(b, a, x)

def _hp(x, fc, order=2):
    b, a = signal.butter(order, fc, btype='high', fs=SR)
    return signal.lfilter(b, a, x)

def _st(x, pan=0.0):
    """Mono → Stereo mit Panorama (-1 links … 1 rechts), gleich laut."""
    l = np.cos((pan + 1) * np.pi / 4)
    r = np.sin((pan + 1) * np.pi / 4)
    return np.stack([x * l * 1.414, x * r * 1.414]).astype(np.float32)

def _sweep_bp(noise, f0, f1, q=1.4, blk=240):
    n = len(noise)
    out = np.zeros(n)
    zi = None
    for s0 in range(0, n, blk):
        k = s0 / n
        fc = f0 * (f1 / f0) ** k
        lo, hi = fc / q, min(fc * q, SR / 2 * 0.9)
        b, a = signal.butter(2, [lo, hi], btype='band', fs=SR)
        if zi is None:
            zi = np.zeros(max(len(a), len(b)) - 1)
        out[s0:s0 + blk], zi = signal.lfilter(b, a, noise[s0:s0 + blk], zi=zi)
    return out

def tippen(dauer=0.5):
    """Tastatur: schnelle Anschläge"""
    n = int((dauer + 0.1) * SR)
    x = np.zeros(n)
    t = 0.0
    while t < dauer:
        m = int(0.03 * SR)
        tt = _t(m)
        click = _bp(_rng.standard_normal(m), 1800, 6000) * np.exp(-tt * 380)
        thump = np.sin(2 * np.pi * 170 * tt) * np.exp(-tt * 90) * 0.5
        i = int(t * SR)
        x[i:i + m] += (click + thump) * (0.6 + 0.4 * _rng.random())
        t += 0.04 + 0.04 * _rng.random()
    return _st(x * 0.5, -0.1)

def whoosh(dauer=0.5, von=-0.7, nach=0.7):
    n = int(dauer * SR)
    tt = _t(n)
    k = tt / dauer
    env = np.sin(np.pi * np.clip(k, 0, 1)) ** 1.5
    x = _sweep_bp(_rng.standard_normal(n), 350, 3200) * env
    pan = von + (nach - von) * k
    l = np.cos((pan + 1) * np.pi / 4) * 1.414
    r = np.sin((pan + 1) * np.pi / 4) * 1.414
    return np.stack([x * l, x * r]).astype(np.float32) * 0.9

def swoosh():
    return whoosh(0.26, 0.5, -0.5) * 0.7

def impact():
    n = int(1.6 * SR)
    tt = _t(n)
    f = 35 + 60 * np.exp(-tt * 10)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 2.6)
    crack = _hp(_rng.standard_normal(n), 900) * np.exp(-tt * 55) * 0.8
    body = _bp(_rng.standard_normal(n), 120, 900) * np.exp(-tt * 9) * 0.6
    x = np.tanh(1.3 * (sub + crack + body))
    # kleiner Raum
    tail = _lp(_rng.standard_normal(n), 3000) * np.exp(-tt * 4.5) * 0.08
    return _st(x + tail) * 0.9

def pop():
    n = int(0.09 * SR)
    tt = _t(n)
    f = 500 + 900 * (1 - np.exp(-tt * 60))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 45)
    return _st(x * 0.6, -0.3)

def stempel():
    n = int(0.18 * SR)
    tt = _t(n)
    thud = np.sin(2 * np.pi * 110 * tt) * np.exp(-tt * 38)
    slap = _bp(_rng.standard_normal(n), 400, 3500) * np.exp(-tt * 70) * 0.7
    return _st(np.tanh(1.5 * (thud + slap)) * 0.75, 0.15)

def ding():
    n = int(1.0 * SR)
    tt = _t(n)
    x = (np.sin(2 * np.pi * 1318.5 * tt) + 0.45 * np.sin(2 * np.pi * 2637 * tt) + 0.2 * np.sin(2 * np.pi * 3950 * tt)) * np.exp(-tt * 5.5)
    x *= np.minimum(1, tt / 0.002)
    return _st(x * 0.32, 0.25)

def klick():
    n = int(0.05 * SR)
    tt = _t(n)
    x = np.sin(2 * np.pi * 1900 * tt) * np.exp(-tt * 160) + _hp(_rng.standard_normal(n), 3000) * np.exp(-tt * 400) * 0.4
    return _st(x * 0.45, 0.1)

def konfetti():
    n = int(1.6 * SR)
    tt = _t(n)
    knall = _hp(_rng.standard_normal(n), 600) * np.exp(-tt * 40) * 0.25
    x = knall.copy()
    for _ in range(26):
        t0 = 0.05 + _rng.random() * 1.1
        f = 2400 + _rng.random() * 3200
        m = int(0.12 * SR)
        i = int(t0 * SR)
        if i + m >= n:
            continue
        tb = _t(m)
        x[i:i + m] += np.sin(2 * np.pi * f * tb) * np.exp(-tb * 40) * 0.12 * (1 - t0 / 1.3)
    l = x * (0.8 + 0.2 * np.sin(tt * 7))
    r = x * (0.8 + 0.2 * np.cos(tt * 7))
    return np.stack([l, r]).astype(np.float32) * 0.8

def kritzeln(aktivitaet, fps):
    """Stift auf Papier: kratziges Rauschen, moduliert wie einzelne Striche. aktivitaet: Wert je Videobild (0..1)."""
    n = int(len(aktivitaet) / fps * SR)
    a = np.interp(np.arange(n) / SR, np.arange(len(aktivitaet)) / fps, aktivitaet)
    a = _lp(a, 30)  # weich
    base = _bp(_rng.standard_normal(n), 1600, 7000)
    grain = _bp(_rng.standard_normal(n), 300, 1400) * 0.35
    tt = _t(n)
    # Striche: Lautstärke schwankt mit 9–13 Hz (Auf- und Abstriche)
    f_mod = 9 + 2 * np.sin(tt * 0.7)
    mod = 0.55 + 0.45 * np.abs(np.sin(2 * np.pi * np.cumsum(f_mod) / SR))
    x = _lp((base + grain) * mod * np.clip(a, 0, 1), 6000)
    return _st(x * 0.33, 0.05)

def radieren(aktivitaet, fps):
    """Radiergummi: dumpfes Reiben, hin und her."""
    n = int(len(aktivitaet) / fps * SR)
    a = np.interp(np.arange(n) / SR, np.arange(len(aktivitaet)) / fps, aktivitaet)
    a = _lp(a, 20)
    tt = _t(n)
    rub = _bp(_rng.standard_normal(n), 180, 1600) * (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 6.5 * tt)))
    return _st(rub * np.clip(a, 0, 1) * 0.5, -0.05)

ARTEN = {
    'tippen': lambda e: tippen(e.get('dauer', 0.5)),
    'whoosh': lambda e: whoosh(e.get('dauer', 0.5)),
    'swoosh': lambda e: swoosh(),
    'impact': lambda e: impact(),
    'pop': lambda e: pop(),
    'stempel': lambda e: stempel(),
    'ding': lambda e: ding(),
    'klick': lambda e: klick(),
    'konfetti': lambda e: konfetti(),
    'kritzel': lambda e: None,   # kommt über die Aktivität je Bild
    'radier': lambda e: None,
}

PEGEL = {  # dB relativ (Feinabstimmung im Mix)
    'tippen': -8, 'whoosh': -6, 'swoosh': -9, 'impact': -2, 'pop': -10, 'stempel': -6, 'ding': -9, 'klick': -10, 'konfetti': -9,
}
