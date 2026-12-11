"""Tonspur für ein TikTok: Sprecher + selbst erzeugte Geräusche und Musik (keine fremden Samples, keine Lizenzfragen).

Aufruf (macht render.mjs automatisch): python3 scripts/tiktok/mix.py deutschlehrerin
Liest scripts/tiktok/out/<name>.events.json (Zeitpunkte aus der Bühne) und audio/<name>/<id>.wav,
schreibt scripts/tiktok/out/<name>.wav (48 kHz, Stereo, Lautheit ca. -14 LUFS wie bei TikTok üblich).
Braucht: numpy, scipy, ffmpeg.
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

SR = 48000
MUSIC = 0.16  # Musikbett gesamt; Ziel: etwa 12–14 LU unter der Stimme (mit --spuren nachmessen)
SFX = 0.8  # Geräusche gesamt; Ziel: etwa 4 LU unter der Stimme
DEESS = 0.9  # so weit weichen die Höhen von Geräuschen und Musik, während die Stimme Zischlaute hat
PROTECT = 0.85  # so weit werden die Geräusche am Anfang jedes gesprochenen „Zack“ abgesenkt
HERE = os.path.dirname(os.path.abspath(__file__))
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


GAIN = {'tick': 0.55, 'whoosh': 0.5, 'cut': 0.22, 'flash': 0.6, 'boom': 0.8, 'scare': 0.9, 'sting': 0.75, 'chime': 0.6,
        'vs': 0.8, 'heart': 0.7, 'type': 0.6, 'clock': 0.7, 'knock': 1.0, 'creak': 0.7, 'stamp': 0.8, 'card': 0.6,
        'zack': 0.8, 'glint': 0.6, 'chalk': 0.7, 'wind': 0.8, 'outro': 0.8}


def make(ev, i):
    k = ev['type']
    if k == 'tick': return s_tick()
    if k == 'whoosh': return s_whoosh()
    if k == 'cut': return s_whoosh(0.3, 0.5)
    if k == 'flash': return s_flash()
    if k == 'boom': return s_boom(ev.get('soft', False))
    if k == 'scare': return s_scare(ev.get('soft', False))
    if k == 'sting': return s_sting()
    if k == 'chime': return s_chime()
    if k == 'vs': return s_vs()
    if k == 'heart': return s_heart()
    if k == 'type': return s_type()
    if k == 'clock': return s_clock(i)
    if k == 'knock': return s_knock()
    if k == 'creak': return s_creak()
    if k == 'stamp': return s_stamp()
    if k == 'card': return s_card()
    if k == 'zack': return s_zack()
    if k == 'glint': return s_glint()
    if k == 'chalk': return s_chalk(ev.get('dur', 1.0))
    if k == 'wind': return s_wind(ev.get('dur', 3.0))
    if k == 'outro': return s_outro()
    raise ValueError('unbekanntes Geräusch: ' + k)


# ---------------------------------------------------------------- Musikbett
def music(total, scenes):
    n = int(total * SR) + SR
    t = np.arange(n) / SR
    names = {s['name']: s for s in scenes}
    story = names['houseNight']['start']
    bright = [(names['zackArrives']['start'], names['knock']['start']), (names['zackReady']['start'], total + 1)]

    def mask(ranges, fade=0.6):
        m = np.zeros(n)
        for a, b in ranges:
            m += np.clip((t - a) / fade, 0, 1) * np.clip((b - t) / fade, 0, 1)
        return np.clip(m, 0, 1)

    mb = mask(bright)
    md = 1 - mb
    # dunkles Brummen (A1/E2, leicht verstimmt) mit langsamer Bewegung
    drone = sum(np.sin(2 * np.pi * f * t + 0.3 * np.sin(2 * np.pi * 0.07 * t * (i + 1))) for i, f in enumerate((55, 55.4, 82.4, 110.3)))
    drone += 0.3 * lp(rng.standard_normal(n), 180)
    drone *= 0.55 + 0.45 * np.sin(2 * np.pi * 0.11 * t) ** 2
    eerie = sum(np.sin(2 * np.pi * f * t * (1 + 0.003 * np.sin(2 * np.pi * 5 * t))) for f in (622, 659)) * 0.12
    eerie *= np.clip(np.sin(2 * np.pi * 0.05 * t), 0, 1)
    dark = lp(drone, 400) * 0.16 + eerie * 0.5
    # Puls im Roulette (Spannung)
    pulse = np.zeros(n)
    kick = sweep(110, 40, 0.25) * env(0.25, 0.001, 0.12)
    for b in np.arange(0, story - 0.2, 0.5):
        i = int(b * SR)
        pulse[i:i + len(kick)] += kick
    # helle Fläche (C-Dur) mit Zupf-Arpeggio, wenn Zack da ist
    pad = sum(np.sin(2 * np.pi * f * t) for f in (130.8, 164.8, 196.0, 246.9)) * 0.05
    pad *= 0.8 + 0.2 * np.sin(2 * np.pi * 0.2 * t)
    arp = np.zeros(n)
    seq = (523, 659, 784, 988, 784, 659)
    for a, b in bright:
        for j, s0 in enumerate(np.arange(a, min(b, total), 0.3)):
            x = bell(seq[j % len(seq)], 0.4, 0.06)
            i = int(s0 * SR)
            arp[i:i + len(x)] += x[: max(0, min(len(x), n - i))]
    return dark * md + pulse * 0.35 * (t < story) + (pad + arp) * mb


# ---------------------------------------------------------------- Mischen
def main():
    name = sys.argv[1] if len(sys.argv) > 1 else 'deutschlehrerin'
    ev = json.load(open(os.path.join(HERE, 'out', name + '.events.json')))
    total = ev['total']
    n = int((total + 0.5) * SR)
    voice = np.zeros(n)
    for ln in ev['lines']:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(HERE, 'audio', name, ln['id'] + '.wav'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                             capture_output=True, check=True).stdout
        x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
        x = hp(x, 70)
        i = int(ln['start'] * SR)
        m = min(len(x), n - i)
        voice[i:i + m] += x[:m]
    voice = norm(voice, 0.9)
    # Stimme etwas wärmer und präsenter
    voice = voice + 0.25 * bp(voice, 2500, 5000) + 0.2 * lp(voice, 180)
    voice = norm(voice, 0.9)

    sfxL, sfxR = np.zeros(n), np.zeros(n)
    for i, e in enumerate(ev['events']):
        x = make(e, i) * GAIN[e['type']]
        a = int(e['t'] * SR)
        if a >= n: continue
        m = min(len(x), n - a)
        pan = 0.5 + (0.15 * np.sin(i * 1.7) if e['type'] in ('tick', 'type') else 0)
        sfxL[a:a + m] += x[:m] * np.sqrt(1 - pan)
        sfxR[a:a + m] += x[:m] * np.sqrt(pan)

    mus = music(total, ev['scenes'])[:n]
    # Musik unter der Stimme absenken (Ducking)
    v_env = sosfiltfilt(butter(2, 3, 'low', fs=SR, output='sos'), np.abs(voice))
    duck = 1 - 0.6 * np.clip(v_env / 0.05, 0, 1)
    mus = mus * duck
    duck_s = 1 - 0.35 * np.clip(v_env / 0.05, 0, 1)
    sfxL, sfxR = sfxL * duck_s, sfxR * duck_s
    # Zischlaute schützen: Glocke, Blitz und Wischen liegen im selben Band wie „Z“ (/ts/), „S“, „T“.
    # Solange die Stimme dort Energie hat, weichen die Höhen der Geräusche (dynamischer EQ),
    # sonst hört man „Sack“ statt „Zack“. Nullphasig geglättet, setzt also kurz vor dem Laut ein.
    v_hi = sosfiltfilt(butter(2, 30, 'low', fs=SR, output='sos'), np.abs(bp(voice, 2500, 9000)))
    g_hi = 1 - DEESS * np.clip(v_hi / (0.3 * np.percentile(v_hi[v_hi > 1e-4], 95)), 0, 1)
    g_hi = sosfiltfilt(butter(1, 40, 'low', fs=SR, output='sos'), g_hi)
    for s in (sfxL, sfxR):
        hi = hp(s, 1800, 4)
        s -= hi * (1 - g_hi)
    mus = mus - hp(mus, 1800, 4) * (1 - g_hi)
    # Der Name „Zack“ muss immer klar sein: um jeden Wortanfang die Geräusche kurz fast ganz weg
    g_p = np.ones(n)
    for a in ev.get('protect', []):
        g_p[max(0, int((a - 0.06) * SR)):int((a + 0.2) * SR)] = 1 - PROTECT
    g_p = sosfiltfilt(butter(1, 12, 'low', fs=SR, output='sos'), g_p)  # weich ein- und ausblenden
    sfxL, sfxR = sfxL * g_p, sfxR * g_p
    mus = mus * g_p
    # Schluss: alles sanft ausblenden
    fade = np.clip((total - 0.02 - np.arange(n) / SR) / 0.9, 0, 1)  # endet genau mit dem Bild
    mus = mus * MUSIC
    sfxL, sfxR = sfxL * SFX, sfxR * SFX
    if '--spuren' in sys.argv:  # einzelne Spuren zum Nachmessen (Lautheit von Stimme, Geräuschen, Musik)
        for nm, x in (('stimme', voice * 0.71), ('geraeusche', (sfxL + sfxR) / 2), ('musik', mus)):
            pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                            os.path.join(HERE, 'out', f'{name}.spur-{nm}.wav')], input=pcm, check=True)
    L = (voice * 0.71 + sfxL + mus) * fade
    R = (voice * 0.71 + sfxR + mus) * fade
    st = np.stack([L, R], 1)
    st = np.tanh(st / 1.2) * 1.2  # sanfte Begrenzung
    st = st / np.max(np.abs(st)) * 0.95
    tmp = os.path.join(HERE, 'out', name + '.roh.wav')
    pcm = (st * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', tmp], input=pcm, check=True)
    out = os.path.join(HERE, 'out', name + '.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', str(SR), out], check=True)
    os.remove(tmp)
    print('Ton:', out)


if __name__ == '__main__':
    main()
