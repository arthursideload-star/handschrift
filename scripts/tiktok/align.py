"""Sprachaufnahmen prüfen und Wort-Zeitpunkte für die Untertitel bestimmen.

Aufruf: python3 scripts/tiktok/align.py scripts/tiktok/deutschlehrerin.json
Braucht: ffmpeg, pip install faster-whisper numpy (Modell „small“, wird beim ersten Lauf geladen).

Schneidet Stille vorn/hinten weg (Datei <id>.wav neben der mp3), hört jede Zeile mit Whisper ab,
vergleicht mit dem Skript (meldet Abweichungen) und schreibt audio/<name>/timing.json:
{ "<id>": { "dur": Sekunden, "words": [[start, ende, "wort"], ...] } }
"""
import json, os, re, subprocess, sys
import numpy as np

SR = 44100


def decode(path, sr):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def trim(x, sr):
    win = int(0.01 * sr)
    n = len(x) // win
    env = np.sqrt((x[:n * win].reshape(n, win) ** 2).mean(axis=1))
    on = np.where(env > max(0.006, env.max() * 0.025))[0]
    if not len(on):
        return x
    a = max(0, on[0] * win - int(0.03 * sr))
    b = min(len(x), (on[-1] + 1) * win + int(0.12 * sr))
    y = x[a:b].copy()
    fade = int(0.01 * sr)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


def norm(s):
    s = s.lower().replace('ß', 'ss')
    s = re.sub(r'[^a-zäöü0-9 ]', ' ', s)
    return s.split()


def main():
    from faster_whisper import WhisperModel
    script_file = sys.argv[1]
    script = json.load(open(script_file))
    name = os.path.splitext(os.path.basename(script_file))[0]
    folder = os.path.join(os.path.dirname(script_file), 'audio', name)
    model = WhisperModel('small', device='cpu', compute_type='int8')
    timing, problems = {}, []
    for line in script['lines']:
        x = trim(decode(os.path.join(folder, line['id'] + '.mp3'), SR), SR)
        pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
        wav = os.path.join(folder, line['id'] + '.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', wav],
                       input=pcm, check=True)
        x16 = decode(wav, 16000)
        segs, _ = model.transcribe(x16, language='de', word_timestamps=True, initial_prompt=line['tts'])
        words = [[round(w.start, 3), round(w.end, 3), w.word.strip()] for s in segs for w in s.words]
        if words:
            # Die Datei ist auf den Sprechbeginn zugeschnitten; Whisper setzt das erste Wort manchmal zu spät an
            # (z. B. Zahlwörter), dann käme der Untertitel nach der Stimme.
            words[0][0] = 0.0
        heard = ' '.join(w[2] for w in words)
        timing[line['id']] = {'dur': round(len(x) / SR, 3), 'words': words}
        ok = norm(heard) == norm(line['tts'])
        if not ok:
            problems.append((line['id'], line['tts'], heard))
        print(('✓ ' if ok else '✗ ') + line['id'], f"{len(x) / SR:5.2f}s", heard)
    json.dump(timing, open(os.path.join(folder, 'timing.json'), 'w'), ensure_ascii=False, indent=1)
    if problems:
        print('\nAbweichungen (anhören; Zahlen/Englisch werden oft nur anders geschrieben):')
        for p in problems:
            print(' ', p[0], '| Skript:', p[1], '| gehört:', p[2])


if __name__ == '__main__':
    main()
