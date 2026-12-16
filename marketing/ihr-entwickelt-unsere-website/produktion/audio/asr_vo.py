"""Wortzeiten und Textprüfung je Take über Fish Audio ASR (POST /v1/asr). Ergebnis: vo/asr_<take>.json"""
import json, os, re, subprocess, glob
HERE = os.path.dirname(os.path.abspath(__file__))
SPOKEN = {
    'p1': 'deinehandschrift.com wird jetzt eure Website!',
    'p2': 'Wir entwickeln sie ab jetzt mit euch weiter. Neue Funktionen haben wir schon im Kopf. Aber ihr dürft auch komplett eigene Ideen vorschlagen. Einfach in die Kommentare!',
    'p3': 'Gemeinsam machen wir sie zu eurer persönlichen Lieblings-App.',
    'p4': 'Und das Beste: Wer die beste Idee hat, bekommt ein eigenes Maskottchen auf unserer Website. Wie es aussieht, entscheidest du!',
    'p5': 'Also los: Schreibt eure Idee jetzt in die Kommentare!',
}
def norm(s):
    s = s.lower().replace('deinehandschrift.com', 'deine handschrift punkt com').replace('.com', ' punkt com')
    s = s.replace('-', ' ').replace('lieblingsapp', 'lieblings app')
    return re.findall(r"[a-zäöüß0-9]+", s)
def wer(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[len(b)] / max(1, len(a))
if __name__ == '__main__':
    for f in sorted(glob.glob(f'{HERE}/vo/p?_t?.wav')):
        key = os.path.basename(f)[:-4]
        out = f'{HERE}/vo/asr_{key}.json'
        if not os.path.exists(out):
            mp3 = f'/tmp/{key}.mp3'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-ac', '1', '-b:a', '128k', mp3], check=True)
            r = subprocess.run(['curl', '-s', '-m', '120', '-X', 'POST', 'https://api.fish.audio/v1/asr', '-H', 'Authorization: Bearer ' + os.environ.get('FISH_API_KEY', 'dummy'),
                                '-F', 'language=de', '-F', 'ignore_timestamps=false', '-F', f'audio=@{mp3}'], capture_output=True, text=True)
            open(out, 'w').write(r.stdout)
        d = json.load(open(out))
        w = wer(norm(SPOKEN[key[:2]]), norm(d.get('text', '')))
        print(f'{key} wer={w:.2f} dur={d.get("duration", 0):.2f} n={len(d.get("segments", []))} | {d.get("text")}')
