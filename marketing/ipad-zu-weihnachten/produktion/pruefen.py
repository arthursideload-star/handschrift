# Prüft die fertigen Dateien: python3 pruefen.py <stumm|stimmen> <video.mp4> …   Endet mit Code 1, wenn etwas nicht stimmt.
import json, os, re, subprocess, sys
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); fassung, videos = sys.argv[1], sys.argv[2:]
plan = json.load(open(f'{HIER}/daten/zeitplan-{fassung}.json')); fehler = 0
def ok(gut, text):
    global fehler; fehler += not gut; print(('  ok    ' if gut else '  FEHLER ') + text)
def ff(*a): return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *a], capture_output=True, text=True).stderr

print('Zeitplan'); ok(15 <= plan['dauer'] <= 34, f"Länge {plan['dauer']:.2f} s")
for a, b in zip(plan['zeilen'], plan['zeilen'][1:]): 
    if abs(a['s1'] - b['s0']) > 1e-6 or a['t1'] > b['t0']: ok(False, f"{a['id']} und {b['id']} überschneiden sich")
for z in plan['zeilen']:  # jede Textseite muss lange genug stehen: 0,5 s und dazu 0,055 s je Zeichen, ab dem ersten Wort gerechnet
    seiten, akt = [], []
    for x in z['bild']:
        if x == '||': seiten.append(akt); akt = []
        elif x != '|': akt.append(x)
    seiten.append(akt)
    for i, s in enumerate(seiten):
        von = z['s0'] if z['sofort'] else z['worte'][s[0][1]]['t0']; bis = z['worte'][seiten[i + 1][0][1]]['t0'] if i + 1 < len(seiten) else z['s1']
        n = sum(len(w) for w, _ in s); ok(bis - von >= 0.5 + 0.035 * n and z['s1'] - z['worte'][s[-1][1]]['t0'] > 0.3, f"{z['id']} „{' '.join(w for w, _ in s)}“ steht {bis - von:.2f} s ({n / (bis - von):.0f} Zeichen/s)")
for v in videos:
    print(os.path.basename(v))
    p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', v], capture_output=True, text=True, check=True).stdout)
    b = [s for s in p['streams'] if s['codec_type'] == 'video'][0]; t = [s for s in p['streams'] if s['codec_type'] == 'audio']
    ok((b['width'], b['height'], b['r_frame_rate'], b['pix_fmt'], b['codec_name'], b.get('color_space')) == (1080, 1920, '60/1', 'yuv420p', 'h264', 'bt709'), '1080×1920, 60 fps, H.264, BT.709')
    ok(int(b['nb_frames']) == plan['bilder'], f"{b['nb_frames']} Bilder wie im Plan"); ok(int(p['format']['size']) < 72e6, f"{int(p['format']['size']) / 1e6:.1f} MB")
    log = ff('-i', v, '-an', '-vf', 'scale=270:-2,blackdetect=d=0.03:pix_th=0.06,freezedetect=n=0.0004:d=0.7', '-f', 'null', '-')
    ok('black_start' not in log, 'keine schwarzen Bilder'); st = re.findall(r'freeze_duration: ([\d.]+)', log); ok(not st, 'kein Stillstand über 0,7 s' + (f' {st}' if st else ''))
    if fassung == 'stumm': ok(not t, 'keine Tonspur'); continue
    ok(len(t) == 1 and t[0]['codec_name'] == 'aac', 'Tonspur AAC'); ok(abs(float(t[0]['duration']) - float(b['duration'])) < 0.06, 'Ton so lang wie das Bild')
    e = ff('-i', v, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'); e = e[e.rindex('Summary:') :]
    lufs, tp = float(re.search(r'I:\s+(-?[\d.]+)', e)[1]), float(re.search(r'Peak:\s+(-?[\d.]+)', e)[1])
    ok(-15.5 <= lufs <= -12.5, f'{lufs} LUFS'); ok(tp <= -0.8, f'Spitze {tp} dBTP')
    # Ist jede Zeile auch wirklich zu hören, wo der Untertitel steht? Vergleich mit der einzelnen Stimmdatei.
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', v, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
    for z in plan['zeilen']:
        y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f"{HIER}/{z['datei']}", '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
        a = max(0, int((z['t0'] - 0.1) * 16000)); s = x[a : a + len(y) + 3200]; k = np.correlate(s, y, 'valid'); i = int(np.argmax(np.abs(k)))
        versatz = (a + i) / 16000 - z['t0']; r = abs(k[i]) / (np.linalg.norm(y) * np.linalg.norm(s[i : i + len(y)]) + 1e-9)
        ok(abs(versatz) < 0.03 and r > 0.3, f"{z['id']} sitzt ({versatz * 1000:+.0f} ms, Deckung {r:.2f})")
print('ALLES IN ORDNUNG' if not fehler else f'{fehler} FEHLER'); sys.exit(bool(fehler))
