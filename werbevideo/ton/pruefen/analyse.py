import sys
import numpy as np
import soundfile as sf
import pyloudnorm as pyln
from scipy import signal

for path in sys.argv[1:]:
    x, sr = sf.read(path, always_2d=True)
    mono = x.mean(axis=1)
    print(path, 'sr', sr, 'dauer', round(len(x) / sr, 3), 'kanäle', x.shape[1])
    print('  nan/inf:', bool(np.isnan(x).any() or np.isinf(x).any()))
    pk = np.max(np.abs(x))
    print('  spitze', round(float(pk), 4), f'({20*np.log10(pk+1e-12):.2f} dBFS) bei', round(float(np.argmax(np.abs(mono)) / sr), 3), 's')
    meter = pyln.Meter(sr)
    print('  LUFS integriert', round(meter.integrated_loudness(x), 2))
    # True Peak grob (4x Überabtastung)
    up = signal.resample_poly(x, 4, 1, axis=0)
    tp = np.max(np.abs(up))
    print('  True Peak', f'{20*np.log10(tp+1e-12):.2f} dBTP')
    # Pegel je halbe Sekunde
    hop = sr // 2
    rms = [20 * np.log10(np.sqrt(np.mean(mono[i:i + hop] ** 2)) + 1e-9) for i in range(0, len(mono), hop)]
    print('  RMS je 0,5 s:', ' '.join(f'{r:.0f}' for r in rms))
    # Schwerpunkt Frequenz je Sekunde
    cent = []
    for i in range(0, len(mono) - sr, sr):
        seg = mono[i:i + sr] * np.hanning(sr)
        sp = np.abs(np.fft.rfft(seg))
        f = np.fft.rfftfreq(sr, 1 / sr)
        cent.append(float(np.sum(f * sp) / (np.sum(sp) + 1e-9)))
    print('  Klangschwerpunkt je s (Hz):', ' '.join(f'{c:.0f}' for c in cent))
    # Stereo-Korrelation
    if x.shape[1] == 2:
        c = np.corrcoef(x[:, 0], x[:, 1])[0, 1]
        print('  L/R-Korrelation', round(float(c), 3))
    # Clipping-Zählung
    print('  Samples >= 0.999:', int(np.sum(np.abs(x) >= 0.999)))
