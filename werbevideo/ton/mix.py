"""Endmischung: Musik (unter der Stimme abgesenkt) + Stimme + Geräusche → −14 LUFS, Spitze ≤ −1 dBTP.

Aufruf: python mix.py <musik.wav> <stimme.wav> <ereignisse.json> <aus.wav> [ohne_musik.wav]
  ereignisse.json: node werbevideo/render.mjs ereignisse … (Geräusch-Zeitpunkte + Kritzel-/Radier-Aktivität je Bild)
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # auch mit python -I
import numpy as np
import soundfile as sf
import pyloudnorm as pyln
from scipy import signal
from pedalboard import Pedalboard, Compressor, HighpassFilter, Reverb

import geraeusche as G
from musik import begrenze

SR = 48000
DAUER = 30.0
N = int(DAUER * SR)
ZIEL_LUFS = -14.0
DECKE_DB = -1.2  # true peak, mit Reserve für AAC


def lade(pfad):
    x, sr = sf.read(pfad, dtype='float32', always_2d=True)
    assert sr == SR, (pfad, sr)
    x = x.T
    if x.shape[0] == 1:
        x = np.vstack([x, x])
    out = np.zeros((2, N), dtype=np.float32)
    n = min(N, x.shape[1])
    out[:, :n] = x[:, :n]
    return out


def lege(bus, x, t, db=0.0):
    i = int(round(t * SR))
    if i >= N:
        return
    n = min(x.shape[1], N - i)
    bus[:, i:i + n] += x[:, :n] * (10 ** (db / 20))


def lufs(x):
    return pyln.Meter(SR).integrated_loudness(x.T.astype(np.float64))


def true_peak_db(x):
    up = signal.resample_poly(x, 4, 1, axis=1)
    return 20 * np.log10(np.max(np.abs(up)) + 1e-12)


def huelle(x, attack_ms, release_ms):
    """Pegelfolger (Mono) für Ducking."""
    a = np.exp(-1 / (attack_ms * SR / 1000))
    r = np.exp(-1 / (release_ms * SR / 1000))
    v = np.abs(x).max(axis=0)
    # zuerst grob glätten (schnell, vektoriell), dann Attack/Release blockweise
    blk = 48
    vb = v[: len(v) // blk * blk].reshape(-1, blk).max(axis=1)
    out = np.empty_like(vb)
    cur = 0.0
    ab, rb = a ** blk, r ** blk
    for i, s in enumerate(vb):
        cur = s + (cur - s) * (ab if s > cur else rb)
        out[i] = cur
    voll = np.repeat(out, blk)
    if len(voll) < x.shape[1]:
        voll = np.pad(voll, (0, x.shape[1] - len(voll)), mode='edge')
    return voll[: x.shape[1]]


def main(musik_p, stimme_p, ev_p, aus_p, ohne_p=None):
    musik = lade(musik_p)
    stimme = lade(stimme_p)
    ev = json.load(open(ev_p))
    fps = ev['fps']
    akt = np.array(ev['proBild'], dtype=float)

    # --- Geräusche
    fx = np.zeros((2, N), dtype=np.float32)
    for e in ev['sfx']:
        typ = e['typ']
        if typ in ('kritzel', 'radier'):
            continue  # beides kommt über die Aktivität je Bild (die Bühne meldet jeden Strich)
        x = G.ARTEN[typ](e)
        if x is None:
            continue
        lege(fx, x, e['t'], G.PEGEL.get(typ, -8))
    # Schreiben/Radieren nach Aktivität auf der Bühne
    if akt.size:
        k = G.kritzeln(akt[:, 0], fps)
        lege(fx, k, 0.0, -7)
        r = G.radieren(akt[:, 1], fps)
        lege(fx, r, 0.0, -3)

    # --- Pegel der Busse (vor der Summenbearbeitung)
    st_l = lufs(stimme)
    stimme *= 10 ** ((-16.0 - st_l) / 20)          # Sprache führt
    fx_ref = lufs(fx)
    fx *= 10 ** ((-23.5 - fx_ref) / 20)              # Geräusche klar darunter
    mu_l = lufs(musik)
    musik *= 10 ** ((-19.5 - mu_l) / 20)             # Musik trägt, drückt aber nicht

    # --- Ducking: Musik unter der Stimme um bis zu 6 dB absenken
    h = huelle(stimme, attack_ms=25, release_ms=280)
    spricht = np.clip((20 * np.log10(h + 1e-9) + 50) / 14, 0, 1)  # −50 dBFS → 0, −36 dBFS → 1
    duck_db = -6.0 * spricht
    musik *= 10 ** (duck_db / 20)

    summe = musik + stimme + fx
    # sanfte Summenkompression
    summe = Pedalboard([HighpassFilter(25), Compressor(threshold_db=-16, ratio=1.8, attack_ms=12, release_ms=150)])(summe, SR)

    # Lautheit + Spitzen: iterativ auf −14 LUFS bei ≤ −1,2 dBTP
    g = 0.0
    for _ in range(6):
        y = begrenze(summe * 10 ** (g / 20), DECKE_DB - 0.2)
        L = lufs(y)
        if abs(L - ZIEL_LUFS) < 0.1:
            break
        g += ZIEL_LUFS - L
    # Ende: harter Schnitt bei 30 s, 30 ms Ausblende gegen Knackser
    f = int(0.03 * SR)
    y[:, -f:] *= np.linspace(1, 0, f)
    tp = true_peak_db(y)
    print(f'Stimme {st_l:.1f} → −16 LUFS · Geräusche {fx_ref:.1f} → −23,5 · Musik {mu_l:.1f} → −19,5')
    print(f'Ergebnis: {lufs(y):.2f} LUFS · true peak {tp:.2f} dBTP · Verstärkung {g:+.2f} dB')
    sf.write(aus_p, y.T, SR, subtype='PCM_24')

    if ohne_p:  # Variante ohne Musik (z. B. um eigenen TikTok-Sound zu nutzen)
        s2 = Pedalboard([HighpassFilter(25), Compressor(threshold_db=-16, ratio=1.8, attack_ms=12, release_ms=150)])(stimme + fx, SR)
        g2 = 0.0
        for _ in range(6):
            y2 = begrenze(s2 * 10 ** (g2 / 20), DECKE_DB - 0.2)
            L2 = lufs(y2)
            if abs(L2 - ZIEL_LUFS) < 0.1:
                break
            g2 += ZIEL_LUFS - L2
        y2[:, -f:] *= np.linspace(1, 0, f)
        sf.write(ohne_p, y2.T, SR, subtype='PCM_24')
        print(f'Ohne Musik: {lufs(y2):.2f} LUFS · true peak {true_peak_db(y2):.2f} dBTP')


if __name__ == '__main__':
    main(*sys.argv[1:6])
