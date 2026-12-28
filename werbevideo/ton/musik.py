"""Musik für das Werbevideo, komplett synthetisiert (keine Samples, keine fremden Rechte).
120 BPM, F-Dur (F – C – Dm – B), Drop beim ersten „ZACK!“ (1,0 s), Schlusstreffer bei 27,0 s, hartes Ende bei 30,0 s.

Aufruf: python musik.py <ausgabe.wav> [ereignisse.json]
"""
import sys, json
import numpy as np
from scipy import signal
from pedalboard import Pedalboard, Reverb, Compressor, Limiter, HighpassFilter, LowpassFilter, Delay, Gain, HighShelfFilter

SR = 48000
DAUER = 30.0
N = int(SR * DAUER)
BPM = 120
BEAT = 60 / BPM
DROP = 1.0          # erster Schlag des Grooves
SCHLUSS = 27.0      # letzter großer Treffer
rng = np.random.default_rng(7)

def t_arr(n):
    return np.arange(n) / SR

def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def place(buf, x, at, gain=1.0):
    i = int(round(at * SR))
    if i >= len(buf):
        return
    j = min(len(buf), i + len(x))
    if i < 0:
        x = x[-i:]
        i = 0
        j = min(len(buf), len(x))
    buf[i:j] += gain * x[: j - i]

def env_ad(n, a, d, curve=4.0):
    t = t_arr(n)
    e = np.minimum(1.0, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) * curve / max(d, 1e-4))
    return e

# ------------------------------------------------------------------ Instrumente
def kick(level=1.0):
    n = int(0.42 * SR)
    t = t_arr(n)
    f = 48 + 120 * np.exp(-t * 32)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 7.5)
    click = rng.standard_normal(n) * np.exp(-t * 320) * 0.35
    x = np.tanh(1.6 * (body + click)) * level
    return x

def clap(level=0.5):
    n = int(0.35 * SR)
    t = t_arr(n)
    noise = rng.standard_normal(n)
    e = np.zeros(n)
    for k, off in enumerate([0.0, 0.011, 0.022]):
        e += np.where(t >= off, np.exp(-(t - off) * (200 if k < 2 else 28)), 0)
    b, a = signal.butter(2, [900, 2600], btype='band', fs=SR)
    return signal.lfilter(b, a, noise * e) * level * 2.2

def snare(level=0.45):
    n = int(0.25 * SR)
    t = t_arr(n)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)
    noise = rng.standard_normal(n) * np.exp(-t * 22)
    b, a = signal.butter(2, 1800, btype='high', fs=SR)
    return (0.6 * tone + signal.lfilter(b, a, noise)) * level

def hat(level=0.18, offen=False):
    n = int((0.28 if offen else 0.06) * SR)
    t = t_arr(n)
    noise = rng.standard_normal(n)
    b, a = signal.butter(4, 6500, btype='high', fs=SR)
    b2, a2 = signal.butter(2, 12000, btype='low', fs=SR)
    return signal.lfilter(b2, a2, signal.lfilter(b, a, noise)) * np.exp(-t * (14 if offen else 75)) * level

def crash(level=0.35, dauer=2.5):
    n = int(dauer * SR)
    t = t_arr(n)
    noise = rng.standard_normal(n)
    b, a = signal.butter(2, [3500, 11000], btype='band', fs=SR)
    return signal.lfilter(b, a, noise) * np.exp(-t * 1.9) * level

def saw(f, t, detune=0.0):
    return signal.sawtooth(2 * np.pi * f * (1 + detune) * t + rng.uniform(0, 6.28))

def supersaw(freqs, n, spread=0.012, voices=5):
    t = t_arr(n)
    out = np.zeros(n)
    for f in freqs:
        for v in range(voices):
            d = (v - (voices - 1) / 2) / ((voices - 1) / 2) * spread
            out += saw(f, t, d)
    return out / (len(freqs) * voices)

def lowpass(x, fc, order=2):
    b, a = signal.butter(order, min(fc, SR / 2 * 0.95), btype='low', fs=SR)
    return signal.lfilter(b, a, x)

def pluck(f, dauer=0.32, level=0.22):
    n = int(dauer * SR)
    t = t_arr(n)
    x = (signal.square(2 * np.pi * f * t, 0.3) * 0.5 + np.sin(2 * np.pi * f * t)) * np.exp(-t * 9)
    x = lowpass(x, 5200)
    return x * level

def bass_note(f, dauer, level=0.5):
    n = int(dauer * SR)
    t = t_arr(n)
    x = 0.65 * np.sin(2 * np.pi * f * t) + 0.35 * lowpass(saw(f, t), 700)
    e = np.minimum(1, t / 0.005) * np.exp(-t * 3.2)
    return np.tanh(1.4 * x * e) * level

def stab(freqs, dauer=0.22, level=0.32, fc=4200):
    n = int(dauer * SR)
    x = supersaw(freqs, n, spread=0.015)
    t = t_arr(n)
    x = lowpass(x, fc) * np.exp(-t * 11) * np.minimum(1, t / 0.003)
    return x * level

# ------------------------------------------------------------------ Harmonie
# Akkorde je Takt (2 s) ab DROP: F – C – Dm – B
AKK = [
    (53, [65, 69, 72]),   # F:  F3 | F4 A4 C5
    (48, [64, 67, 72]),   # C:  C3 | E4 G4 C5
    (50, [62, 65, 69]),   # Dm: D3 | D4 F4 A4
    (46, [62, 65, 70]),   # B:  B♭2 | D4 F4 B♭4
]
def akkord(tt):
    bar = int(np.floor((tt - DROP) / (4 * BEAT)))
    return AKK[bar % 4]

# Melodie (16tel-Raster, 2 Takte = 32 Schritte, MIDI oder None)
MOTIV = [77, None, 81, None, 84, None, 81, 79, 77, None, None, None, 79, None, 81, None,
         84, None, 86, None, 84, None, 81, None, 79, None, 77, None, None, None, None, None]

def begrenze(x, ceil_db=-1.0, look_ms=5.0, rel_ms=80.0):
    """Spitzenbegrenzer mit Vorausschau (Stereo verknüpft), 4-fach überabgetastet geprüft."""
    ceil = 10 ** (ceil_db / 20)
    up = signal.resample_poly(x, 4, 1, axis=1)
    pk = np.max(np.abs(up), axis=0).reshape(-1, 4).max(axis=1)[: x.shape[1]]
    need = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    look = int(look_ms * SR / 1000)
    # Vorausschau: Minimum über das kommende Fenster
    from scipy.ndimage import minimum_filter1d
    g = minimum_filter1d(need, size=2 * look + 1, origin=0)
    g = np.concatenate([g[look:], np.full(look, g[-1])])
    # Rücklauf glätten
    rel = np.exp(-1.0 / (rel_ms * SR / 1000))
    out = np.empty_like(g)
    cur = 1.0
    for i in range(len(g)):
        cur = g[i] if g[i] < cur else g[i] + (cur - g[i]) * rel
        out[i] = cur
    # Angriff glätten (kurzes Fenster)
    k = np.hanning(2 * look + 1)
    k /= k.sum()
    out = np.minimum(out, np.convolve(out, k, mode='same'))
    return x * out

def main(out, ev=None):
    L = np.zeros(N)  # Mono-Busse, am Ende Stereo-Breite über Hall/Delay
    drums = np.zeros(N); bass = np.zeros(N); chords = np.zeros(N); lead = np.zeros(N); fx = np.zeros(N); pad = np.zeros(N)
    kicks = []

    # --- Intro (0 – DROP): gefiltertes Akkord-Pad steigt auf, Rauschen steigt
    n_in = int(DROP * SR)
    pin = supersaw([hz(m) for m in AKK[0][1]], n_in, spread=0.02)
    tt = t_arr(n_in)
    fc = 400 + 5200 * (tt / DROP) ** 2
    # zeitvariabler Tiefpass in Blöcken
    blk = 480
    y = np.zeros(n_in)
    zi = None
    for s0 in range(0, n_in, blk):
        b, a = signal.butter(2, fc[s0], btype='low', fs=SR)
        seg = pin[s0:s0 + blk]
        if zi is None:
            zi = signal.lfilter_zi(b, a) * 0
        y[s0:s0 + blk], zi = signal.lfilter(b, a, seg, zi=zi)
    pad[:n_in] += y * 0.38 * np.minimum(1, tt / 0.08)
    riser = rng.standard_normal(n_in)
    yb = np.zeros(n_in)
    for s0 in range(0, n_in, blk):
        f0 = 800 + 7000 * (s0 / n_in) ** 2
        b, a = signal.butter(2, [f0, min(f0 * 1.6, 20000)], btype='band', fs=SR)
        yb[s0:s0 + blk] = signal.lfilter(b, a, riser[s0:s0 + blk])
    fx[:n_in] += yb * 0.22 * (tt / DROP) ** 1.5

    # --- Groove ab DROP bis SCHLUSS
    t = DROP
    step = BEAT / 4
    i = 0
    while t < SCHLUSS - 1e-6:
        beat_pos = i % 4  # 16tel im Schlag
        beat_idx = i // 4
        in_beat = beat_idx % 4
        bass_root, chord = akkord(t)
        breakdown = 16.0 <= t < 19.5          # GoodNotes: etwas zurücknehmen
        energie = 12.0 <= t < 16.0 or t >= 20.5
        build = 25.0 <= t < SCHLUSS
        # Kick auf jedem Schlag (im Breakdown nur auf 1 und 3)
        if beat_pos == 0 and (not breakdown or in_beat in (0, 2)):
            place(drums, kick(1.0), t)
            kicks.append(t)
        # Clap auf 2 und 4
        if beat_pos == 0 and in_beat in (1, 3) and not breakdown:
            place(drums, clap(0.5), t)
        # Hats: 8tel offbeat, bei Energie 16tel
        if beat_pos == 2:
            place(drums, hat(0.12, offen=(in_beat == 3 and energie)), t)
        elif energie and beat_pos in (1, 3) and not breakdown:
            place(drums, hat(0.05), t)
        # Bass: Offbeat-8tel (pumpend)
        if beat_pos == 2 and not breakdown:
            place(bass, bass_note(hz(bass_root), BEAT / 2 * 0.95, 0.55), t)
        if beat_pos == 0 and breakdown and in_beat == 0:
            place(bass, bass_note(hz(bass_root), BEAT * 1.8, 0.4), t)
        # Akkord-Stabs auf den Offbeats (Hausmusik-Klassiker)
        if beat_pos == 2:
            place(chords, stab([hz(m) for m in chord], 0.2, 0.3 if not breakdown else 0.18, 3000 if not breakdown else 1500), t)
        # Melodie (leise, hoch, nur in Phasen mit wenig Sprache)
        if energie and not build:
            k = int(round((t - DROP) / step)) % 32
            m = MOTIV[k]
            if m:
                place(lead, pluck(hz(m), 0.3, 0.16), t)
        # Build: Snare-Wirbel im letzten Takt vor dem Schluss
        if build and t >= 25.0:
            dichte = 2 if t < 26.0 else 1
            if i % dichte == 0:
                prog = (t - 25.0) / 2.0
                place(drums, snare(0.18 + 0.35 * prog), t)
        t = DROP + (i + 1) * step
        i += 1

    # Riser vor dem Schluss
    n_r = int(2.0 * SR)
    tr = t_arr(n_r)
    rr = rng.standard_normal(n_r)
    yr = np.zeros(n_r)
    for s0 in range(0, n_r, blk):
        f0 = 600 + 9000 * (s0 / n_r) ** 2
        b, a = signal.butter(2, [f0, min(f0 * 1.5, 20000)], btype='band', fs=SR)
        yr[s0:s0 + blk] = signal.lfilter(b, a, rr[s0:s0 + blk])
    place(fx, yr * 0.25 * (tr / 2.0) ** 2, SCHLUSS - 2.0)

    # Crash beim Drop und beim Schluss, Pad unter dem Groove (leise)
    place(fx, crash(0.3, 2.8), DROP)
    place(fx, crash(0.38, 3.0), SCHLUSS)
    for b0 in np.arange(DROP, SCHLUSS, 4 * BEAT):
        root, chord = akkord(b0 + 0.01)
        n_p = int(4 * BEAT * SR)
        p = supersaw([hz(m) for m in chord], n_p, spread=0.02)
        p = lowpass(p, 2200 if not (16.0 <= b0 < 19.5) else 1200)
        place(pad, p * 0.12, b0)

    # Schluss: großer Akkord, klingt aus
    n_e = int((DAUER - SCHLUSS) * SR)
    te = t_arr(n_e)
    big = supersaw([hz(m) for m in [53, 65, 69, 72, 77]], n_e, spread=0.018)
    big = lowpass(big, 5000) * np.exp(-te * 1.3) * 0.42
    place(chords, big, SCHLUSS)
    place(bass, bass_note(hz(41), 2.5, 0.75), SCHLUSS)
    place(drums, kick(1.15), SCHLUSS)
    kicks.append(SCHLUSS)
    # kleiner Nachschlag („ZACK“-Echo) auf Schlag 3 des Schlusstaktes
    place(chords, stab([hz(m) for m in [72, 77, 81]], 0.3, 0.22, 6000), SCHLUSS + 1.0)
    place(drums, clap(0.35), SCHLUSS + 1.0)

    # --- Sidechain: Pad, Bass und Akkorde pumpen mit der Kick
    sc = np.ones(N)
    for k in kicks:
        i0 = int(k * SR)
        n_s = int(0.42 * SR)
        ts = t_arr(n_s)
        curve = 1 - 0.75 * np.exp(-ts * 9)
        j = min(N, i0 + n_s)
        sc[i0:j] = np.minimum(sc[i0:j], curve[: j - i0])
    pad *= sc
    bass *= 0.35 + 0.65 * sc
    chords *= 0.55 + 0.45 * sc

    # --- Effekte und Stereo
    def fxchain(x, board):
        return board(np.stack([x, x]).astype(np.float32), SR)

    drums_st = fxchain(drums, Pedalboard([Compressor(threshold_db=-12, ratio=3, attack_ms=3, release_ms=120)]))
    clapverb = fxchain(drums * 0.0, Pedalboard([]))  # Platzhalter (Hall auf Gesamt-Drums wäre zu matschig)
    chords_st = fxchain(chords, Pedalboard([HighpassFilter(180), Reverb(room_size=0.55, wet_level=0.22, dry_level=0.85, width=1.0)]))
    pad_st = fxchain(pad, Pedalboard([HighpassFilter(150), Reverb(room_size=0.8, wet_level=0.35, dry_level=0.7, width=1.0)]))
    lead_st = fxchain(lead, Pedalboard([HighpassFilter(400), Delay(delay_seconds=BEAT * 0.75, feedback=0.3, mix=0.25), Reverb(room_size=0.5, wet_level=0.2, width=1.0)]))
    bass_st = fxchain(bass, Pedalboard([LowpassFilter(1800)]))
    fx_st = fxchain(fx, Pedalboard([Reverb(room_size=0.7, wet_level=0.25, width=1.0)]))
    # Breite: Akkorde/Pad leicht links/rechts versetzt
    chords_st[0] = np.roll(chords_st[0], 9)
    pad_st[1] = np.roll(pad_st[1], 13)

    # Pegel nach Zahlen: jede Spur auf eine Ziel-Lautheit (LUFS) im Groove-Teil, dann summieren
    import pyloudnorm as pyln
    meter = pyln.Meter(SR)
    a0, a1 = int(DROP * SR), int(SCHLUSS * SR)
    def auf(x, ziel):
        l = meter.integrated_loudness(x[:, a0:a1].T)
        return x * (10 ** ((ziel - l) / 20)) if np.isfinite(l) else x
    busse = {
        'drums': auf(drums_st, -19.0), 'bass': auf(bass_st, -21.0), 'chords': auf(chords_st, -24.0),
        'pad': auf(pad_st, -28.0), 'lead': auf(lead_st, -28.5), 'fx': auf(fx_st, -34.0),
    }
    mix = sum(busse.values())
    mix = Pedalboard([HighpassFilter(28), HighShelfFilter(cutoff_frequency_hz=6500, gain_db=-4.5), Compressor(threshold_db=-18, ratio=2.0, attack_ms=15, release_ms=200)])(mix.astype(np.float32), SR)
    mix = begrenze(mix, -3.0)
    mix = auf(mix, -16.0)
    mix = begrenze(mix, -3.0)
    # hartes Ende bei 30,0 s mit 40 ms Blende (kein Knacken)
    fade = int(0.04 * SR)
    mix[:, -fade:] *= np.linspace(1, 0, fade)
    for name, b in busse.items():
        print(f'  {name}: {meter.integrated_loudness(b[:, a0:a1].T):.1f} LUFS')
    import soundfile as sf
    sf.write(out, mix.T, SR, subtype='FLOAT')
    print('Musik:', out, 'Spitze', float(np.max(np.abs(mix))))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
