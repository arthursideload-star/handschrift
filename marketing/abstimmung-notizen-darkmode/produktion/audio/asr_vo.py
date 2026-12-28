"""Wortzeiten und Textprüfung je Take über Fish Audio ASR (POST /v1/asr). Ergebnis: vo/asr_<take>.json"""
import json, os, re, subprocess, sys, glob
HERE = os.path.dirname(os.path.abspath(__file__))
SPOKEN = {
    'p1': 'Jetzt dürft ihr entscheiden! Wir überlegen, welche Funktion als Nächstes kommen soll.',
    'p2': 'Kurz zu uns: deine Handschrift Punkt com macht deinen Text zu deiner eigenen Handschrift. Auch als Mindmap, Zeitstrahl oder radierbar in GoodNotes.',
    'p3': 'Option eins: Ästhetische Notizen. Deine Notizen werden farbig und besser angeordnet. Mit Markern, Kästen und Überschriften. Pastell, clean oder bunt.',
    'p4': 'Option zwei: Dark Mode. Die ganze Seite in Dunkel. Angenehm für die Augen und perfekt fürs Lernen am Abend.',
    'p5': 'Ihr entscheidet! Schreibt in die Kommentare: Ästhetische Notizen oder Dark Mode. Ihr habt zwei Tage Zeit. Die Funktion mit den meisten Stimmen setzen wir als Nächstes um!',
}
def norm(s):
    s = s.lower().replace('deinehandschrift.com', 'deine handschrift punkt com').replace('.com', ' punkt com')
    s = s.replace('2 tage', 'zwei tage').replace('-', ' ')
    return re.findall(r"[a-zäöüß0-9]+", s)
def wer(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[len(b)] / max(1, len(a))
if __name__ == '__main__':
    files = sorted(glob.glob(f'{HERE}/vo/p?_t?.wav'))
    for f in files:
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
        print(f'{key} wer={w:.2f} dur={d.get("duration", 0):.2f} | {d.get("text")}')
