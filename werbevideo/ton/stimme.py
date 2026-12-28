"""Sprecherspur: Zacks Sätze aus einem durchgehend gesprochenen Take schneiden, bearbeiten und
genau auf die Szenen legen. Schreibt nebenbei den Zeitplan für die Untertitel.

Aufruf: python stimme.py <take.wav> <whisper.json> <aus.wav> <zeitplan.json>
  whisper.json: Ergebnis von qa.py (Wortzeiten des Takes)

Ablauf je Satz: Wortzeiten aus Whisper → Grenzen an echten Pausen nachschärfen (Pegelhüllkurve)
→ ggf. minimal stauchen (≤ 12 %, Tonhöhe bleibt) → EQ/Kompressor → auf den Ziel-Einsatz legen.
"""
import sys, json, re, difflib
import numpy as np
import soundfile as sf
from scipy import signal
from pedalboard import (Pedalboard, HighpassFilter, PeakFilter, HighShelfFilter, Compressor, Reverb,
                        Delay, Gain, time_stretch)

SR = 48000

# Satz, Ziel-Einsatz (s), spätestes Ende (s), Untertitel-Gruppe (None = kein Untertitel), Effekt.
# worte: geprüfte Wortanfänge (s nach Satzbeginn) für die gelbe Hervorhebung. Für Take c33 per Gegenprobe
# ermittelt (jeder Abschnitt zwischen zwei Wortanfängen einzeln transkribiert, siehe pruefen/grenztest.py);
# ohne Angabe schätzt das Skript aus Whisper-Wortzeiten und Zischlauten.
ZEILEN = [
    dict(text='Getippt?', t=0.08, bis=0.96, cue=1),
    dict(text='Zack!', t=1.00, bis=1.62, cue=None, fx='zack'),
    dict(text='handgeschrieben!', t=1.62, bis=2.60, cue=2),
    dict(text='Keine Schriftart –', t=2.64, bis=3.84, cue=3, worte={'schriftart': 0.26}),
    dict(text='deine Schrift.', t=3.90, bis=4.96, cue=3, worte={'schrift': 0.29}),
    dict(text='Einmal deine Buchstaben zeichnen.', t=5.12, bis=7.50, cue=4, worte={'deine': 0.33, 'buchstaben': 0.75, 'zeichnen': 1.35}),
    dict(text='Text rein –', t=7.62, bis=8.75, cue=5, worte={'rein': 0.32}),
    dict(text='zack,', t=10.57, bis=11.00, cue=6),
    dict(text='fertig!', t=11.02, bis=11.95, cue=6),
    dict(text='Mindmap!', t=12.05, bis=13.25, cue=7),
    dict(text='Zeitstrahl!', t=13.30, bis=14.50, cue=8),
    dict(text='Tabelle!', t=14.55, bis=15.90, cue=9),
    dict(text='Und in GoodNotes?', t=16.10, bis=18.05, cue=10, worte={'in': 0.32, 'goodnotes': 0.50}),
    dict(text='Jeder Strich radierbar!', t=18.15, bis=20.45, cue=11, worte={'strich': 0.61, 'radierbar': 1.12}),
    dict(text='Kostenlos, im Browser:', t=20.62, bis=22.52, cue=12, worte={'im': 0.90, 'browser': 1.09}),
    dict(text='deinehandschrift.com', t=22.58, bis=25.00, cue=13),
    dict(text='Zack!', t=27.00, bis=28.20, cue=None, fx='zack'),
]
MAX_STAUCHUNG = 1.12   # höchstens 12 % schneller
VOR = 0.018            # Vorlauf vor dem Einsatz (s)
NACH = 0.07            # Ausklang nach dem letzten Laut (s)


def norm(s):
    s = s.lower().replace('.com', 'com')
    return re.sub(r'[^a-zäöüß]', '', s)


def huellkurve(y, sr, hop=0.005, win=0.02):
    h, w = int(hop * sr), int(win * sr)
    pad = np.pad(y, (w // 2, w // 2))
    n = len(y) // h
    e = np.array([np.sqrt(np.mean(pad[i * h:i * h + w] ** 2) + 1e-12) for i in range(n)])
    return 20 * np.log10(e), hop


def main(take, wjson, aus, zplan):
    y, sr0 = sf.read(take, dtype='float32')
    if y.ndim > 1:
        y = y.mean(axis=1)
    y = signal.resample_poly(y, SR, sr0).astype(np.float32) if sr0 != SR else y
    d = json.load(open(wjson))
    rec = d.get(take) or next(v for k, v in d.items() if k.endswith(take.split('/')[-1]))
    worte = [dict(s=w[0], e=w[1], w=w[2]) for w in rec['words']]

    # --- Skript ↔ Whisper zeichenweise ausrichten
    S, s_zeile = '', []
    for zi, z in enumerate(ZEILEN):
        n = norm(z['text'])
        z['_s0'] = len(S)
        S += n
        s_zeile += [zi] * len(n)
    Wt, w_idx = '', []
    for wi, w in enumerate(worte):
        n = norm(w['w'])
        Wt += n
        w_idx += [wi] * len(n)
    sm = difflib.SequenceMatcher(None, S, Wt, autojunk=False)
    s2w = [None] * len(S)
    for a, b, size in sm.get_matching_blocks():
        for k in range(size):
            s2w[a + k] = w_idx[b + k]
    print('Übereinstimmung Skript/Take:', round(sm.ratio(), 3))

    env, hop = huellkurve(y, SR)
    ref = np.percentile(env, 99)
    schwelle = ref - 36
    laut = env >= schwelle

    for zi, z in enumerate(ZEILEN):
        n = len(norm(z['text']))
        idx = [s2w[z['_s0'] + k] for k in range(n) if s2w[z['_s0'] + k] is not None]
        if not idx:
            raise SystemExit(f'Satz nicht im Take gefunden: {z["text"]}')
        z['_w0'], z['_w1'] = min(idx), max(idx)
        z['_ws'], z['_we'] = worte[z['_w0']]['s'], worte[z['_w1']]['e']

    # Whisper-Wortzeiten liegen oft 0,3–0,5 s zu früh (Wortanfang = Ende des vorigen Wortes).
    # Gesamtverschiebung schätzen: Wortspannen sollen möglichst auf Lautem liegen.
    def deckung(dl):
        sc = 0.0
        for w in worte:
            i0, i1 = max(0, int((w['s'] + dl) / hop)), min(len(laut), int((w['e'] + dl) / hop))
            if i1 > i0:
                sc += laut[i0:i1].sum() - 0.6 * (i1 - i0)
        return sc
    kand = np.arange(-0.9, 0.9, 0.01)
    drift = float(kand[int(np.argmax([deckung(dl) for dl in kand]))])
    print('Whisper-Verschiebung:', round(drift, 2), 's')

    # Laute Inseln (Lücken < 50 ms gehören zum Wort, z. B. Verschlusslaute)
    inseln = []
    i = 0
    while i < len(laut):
        if laut[i]:
            j = i
            while j < len(laut) and laut[j]:
                j += 1
            if inseln and (i - inseln[-1][1]) * hop < 0.05:
                inseln[-1][1] = j
            else:
                inseln.append([i, j])
            i = j
        else:
            i += 1
    # Mögliche Satzgrenzen: jede Pause zwischen Inseln, dazu tiefe Täler in Inseln (falls ohne Pause gesprochen)
    grenzen = []  # (anfang, ende, stärke)
    for a, b in zip(inseln, inseln[1:]):
        lang = (b[0] - a[1]) * hop
        grenzen.append((a[1] * hop, b[0] * hop, 10 * min(lang, 0.35)))
    for a, b in inseln:
        k = int(0.06 / hop)
        for m in range(a + k, b - k):
            if env[m] == env[m - k:m + k + 1].min():
                tiefe = min(env[m - k:m].max(), env[m + 1:m + k + 1].max()) - env[m]
                if tiefe > 8:
                    grenzen.append((m * hop, m * hop, 0.05 * tiefe))
    grenzen.sort()
    erwartet = [(ZEILEN[k]['_we'] + ZEILEN[k + 1]['_ws']) / 2 + drift for k in range(len(ZEILEN) - 1)]

    # Dynamische Programmierung: genau eine Grenze pro Satzwechsel, in Reihenfolge, starke Pausen nahe der Erwartung
    K, N = len(erwartet), len(grenzen)
    def wert(k, c):
        mitte = (grenzen[c][0] + grenzen[c][1]) / 2
        return grenzen[c][2] - 6 * max(0.0, abs(mitte - erwartet[k]) - 0.12)
    best = np.full((K, N), -1e9)
    zur = np.zeros((K, N), dtype=int)
    for c in range(N):
        best[0, c] = wert(0, c)
    for k in range(1, K):
        lauf, arg = -1e9, -1
        for c in range(N):
            if c >= 1 and best[k - 1, c - 1] > lauf:
                lauf, arg = best[k - 1, c - 1], c - 1
            if arg >= 0:
                best[k, c] = lauf + wert(k, c)
                zur[k, c] = arg
    c = int(np.argmax(best[K - 1]))
    wahl = [c]
    for k in range(K - 1, 0, -1):
        c = zur[k, c]
        wahl.append(c)
    wahl = wahl[::-1]

    def erster_laut(t0, t1):
        i0, i1 = int(t0 / hop), int(t1 / hop)
        idx = np.where(laut[i0:i1])[0]
        return None if len(idx) == 0 else ((i0 + idx[0]) * hop, (i0 + idx[-1] + 1) * hop)

    # Leise Anlaute/Endlaute (Z, H, F, ch, t) liegen unter der Inselschwelle: mit tieferer Schwelle
    # nach außen erweitern, höchstens bis zur Mitte der Pause zum Nachbarsatz.
    tief_an, tief_ab = ref - 52, ref - 48
    for zi, z in enumerate(ZEILEN):
        a = inseln[0][0] * hop if zi == 0 else grenzen[wahl[zi - 1]][1]
        e = inseln[-1][1] * hop if zi == len(ZEILEN) - 1 else grenzen[wahl[zi]][0]
        r = erster_laut(a, e)
        if r is None:
            raise SystemExit(f'Kein Signal für {z["text"]}')
        on, off = r
        links = 0.0 if zi == 0 else (grenzen[wahl[zi - 1]][0] + grenzen[wahl[zi - 1]][1]) / 2
        rechts = len(y) / SR if zi == len(ZEILEN) - 1 else (grenzen[wahl[zi]][0] + grenzen[wahl[zi]][1]) / 2
        i = int(on / hop)
        while i > 0 and (i - 1) * hop > max(links, on - 0.14) and env[i - 1] >= tief_an:
            i -= 1
        z['_on'] = i * hop
        i = int(off / hop)
        while i < len(env) - 1 and (i + 1) * hop < min(rechts, off + 0.12) and env[i] >= tief_ab:
            i += 1
        z['_off'] = i * hop
        print(f"  {z['text']:<36} Whisper {z['_ws'] + drift:6.2f}–{z['_we'] + drift:6.2f}   Schnitt {z['_on']:6.2f}–{z['_off']:6.2f}")

    # --- Schnitt, Stauchung, Bearbeitung, Platzierung
    # Die Stimme ist hell (Cartoon-Stimme): etwas Körper dazu, Präsenz und Zischlaute leicht zurück
    kette = Pedalboard([
        HighpassFilter(90),
        PeakFilter(240, 2.0, 0.8),
        PeakFilter(3300, -2.0, 0.9),
        HighShelfFilter(7000, -1.5),
        Compressor(threshold_db=-22, ratio=3.0, attack_ms=3, release_ms=70),
    ])
    spur = np.zeros(int(30.0 * SR) + SR, dtype=np.float32)
    bericht = []
    import os
    roh_dir = os.environ.get('ZEILEN_DIR')
    if roh_dir:
        os.makedirs(roh_dir, exist_ok=True)
    for zi, z in enumerate(ZEILEN):
        s0 = max(0, int((z['_on'] - VOR) * SR))
        s1 = min(len(y), int((z['_off'] + NACH) * SR))
        # nicht in den Nachbarsatz hineinschneiden
        if zi + 1 < len(ZEILEN):
            s1 = min(s1, int((ZEILEN[zi + 1]['_on'] - 0.005) * SR))
        if zi > 0:
            s0 = max(s0, int((ZEILEN[zi - 1]['_off'] + 0.005) * SR))
        seg = y[s0:s1].copy()
        if roh_dir:
            sf.write(os.path.join(roh_dir, f'{zi:02d}.wav'), seg, SR)
        dauer = len(seg) / SR
        platz = z['bis'] - (z['t'] - VOR)
        faktor = 1.0
        if dauer > platz:
            faktor = min(MAX_STAUCHUNG, dauer / platz)
            seg = time_stretch(seg[None, :], SR, stretch_factor=faktor, high_quality=True,
                               transient_mode='crisp', preserve_formants=True)[0].astype(np.float32)
        # weiche Kanten
        f_in, f_out = int(0.006 * SR), int(0.03 * SR)
        seg[:f_in] *= np.linspace(0, 1, f_in)
        seg[-f_out:] *= np.linspace(1, 0, f_out) ** 2
        seg = kette(seg[None, :], SR)[0]
        # Satz-Pegel angleichen (RMS der lauten Hälfte)
        fr = int(0.02 * SR)
        rms = np.array([np.sqrt(np.mean(seg[i:i + fr] ** 2)) for i in range(0, len(seg) - fr, fr)])
        laut = np.sort(rms)[len(rms) // 2:]
        pegel = 20 * np.log10(np.mean(laut) + 1e-9)
        seg *= 10 ** ((-20 - pegel) / 20)
        z['_faktor'] = faktor
        z['_dauer'] = len(seg) / SR
        start = int((z['t'] - VOR) * SR)
        spur[start:start + len(seg)] += seg
        ende = z['t'] - VOR + len(seg) / SR
        ok = ende <= z['bis'] + 0.005
        bericht.append(f"{z['text']:<36} Take {z['_on']:6.2f}–{z['_off']:6.2f}  → {z['t']:6.2f}–{ende:6.2f}  ×{faktor:.3f}  {'OK' if ok else 'ZU LANG (bis ' + str(z['bis']) + ')'}")

    # Effekt für die beiden „Zack!“: kurzer Slap + Raum (in eigenen Spuren, damit sie dem Rest nicht schaden)
    zackfx = Pedalboard([Delay(delay_seconds=0.11, feedback=0.22, mix=0.22), Reverb(room_size=0.35, damping=0.6, wet_level=0.16, dry_level=0.9, width=0.8)])
    raum = Pedalboard([Reverb(room_size=0.18, damping=0.7, wet_level=0.06, dry_level=1.0, width=0.6)])
    stereo = np.stack([spur, spur])
    for z in ZEILEN:
        if z.get('fx') == 'zack':
            a = int((z['t'] - VOR) * SR)
            b = min(len(spur), a + int((z['_dauer'] + 1.2) * SR))
            teil = np.stack([spur[a:b], spur[a:b]])
            teil = zackfx(teil, SR)
            stereo[:, a:b] = teil
    stereo = raum(stereo, SR)
    stereo = stereo[:, :int(30.0 * SR)]
    sf.write(aus, stereo.T, SR, subtype='FLOAT')

    # --- Zeitplan für die Untertitel
    # Zischlaute (Sch, S, Z, F, Ch) im Take finden: viel Energie über 3 kHz, wenig darunter.
    # Wörter, die so anfangen, rasten auf den Beginn ihres Zischlauts ein (Whisper liegt dort oft 0,2 s daneben).
    fq, ft, Zs = signal.stft(y, SR, nperseg=960, noverlap=480)
    Pw = np.abs(Zs) ** 2
    hoch = Pw[(fq > 3000) & (fq < 8000)].sum(0)
    tief_b = Pw[(fq > 100) & (fq < 1000)].sum(0)
    ges = 10 * np.log10(Pw.sum(0) + 1e-12)
    zisch = (10 * np.log10((hoch + 1e-12) / (tief_b + 1e-12)) > 0) & (ges > np.percentile(ges, 99) - 45)
    zisch_starts = []
    i = 0
    while i < len(zisch):
        if zisch[i]:
            j = i
            while j < len(zisch) and zisch[j]:
                j += 1
            if (j - i) * 0.01 >= 0.05:
                zisch_starts.append(ft[i])
            i = j
        else:
            i += 1

    cues = {}
    for z in ZEILEN:
        if z['cue'] is None:
            continue
        f = z['_faktor']
        def zeit(take_t):
            return round(z['t'] + (take_t - z['_on']) / f, 3)
        # Untertitel-Wörter: Wortanfang aus Whisper (um die gemessene Verschiebung korrigiert)
        woerter = []
        pos = 0
        for teil in z['text'].split(' '):
            n = norm(teil)
            if not n:  # reines Satzzeichen wie „–“ an das vorige Wort hängen
                if woerter:
                    woerter[-1]['w'] += ' ' + teil
                continue
            si = z['_s0'] + pos
            wi = s2w[si] if si < len(s2w) else None
            if wi is None:
                t_w = woerter[-1]['t'] + 0.25 if woerter else z['t']
            else:
                t_take = min(max(worte[wi]['s'] + drift, z['_on']), z['_off'] - 0.05)
                if re.match(r'(sch|s|z|f|ch|v)', n):
                    # Whisper+Verschiebung liegt hier eher zu spät: frühester Zischlaut kurz davor zählt
                    nah = [s for s in zisch_starts if z['_on'] < s < z['_off'] and -0.28 < s - t_take < 0.08]
                    if nah:
                        t_take = min(nah)
                t_w = max(z['t'], zeit(t_take))
            if n in z.get('worte', {}):
                t_w = z['t'] + z['worte'][n]
            woerter.append(dict(w=teil, t=round(t_w, 3)))
            pos += n.__len__()
        woerter[0]['t'] = z['t']
        c = cues.setdefault(z['cue'], dict(t0=round(z['t'] - 0.03, 3), worte=[]))
        c['worte'] += woerter
        c['t1'] = round(z['t'] - VOR + z['_dauer'] + 0.25, 3)
        c['_bis'] = z['bis']
    liste = [cues[k] for k in sorted(cues)]
    for i, c in enumerate(liste):
        # nächster Untertitel verdrängt den vorigen
        if i + 1 < len(liste):
            c['t1'] = round(min(c['t1'], liste[i + 1]['t0'] - 0.13), 3)
        c.pop('_bis', None)
    json.dump(dict(quelle=take.split('/')[-1], cues=liste), open(zplan, 'w'), ensure_ascii=False, indent=1)
    print('\n'.join(bericht))
    print('Zeitplan:', zplan, '·', len(liste), 'Untertitel')


if __name__ == '__main__':
    main(*sys.argv[1:5])
