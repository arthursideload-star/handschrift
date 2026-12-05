"""Generate all voice lines via Fish Audio (free model s2.1-pro-free).
Pencil = 'comic f' (voice already used in the earlier comic spot), Student = 'J3'."""
import json, os, subprocess, sys, time
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vo')
os.makedirs(OUT, exist_ok=True)
VOICES = {'P': '75170a1b845b4faabcff4d42e8b45524', 'S': '3486d80b93ac4d18931d773a142ee5b1'}
LINES = [
    ('s1_student', 'S', 'Boah, das soll ich alles abschreiben?'),
    ('s1_hero', 'P', 'Keine Sorge! Dein persönlicher Schreib-Superheld ist da!'),
    ('s2_text', 'P', 'Ich verwandle deine getippten Texte in deine echte Handschrift!'),
    ('s3_font', 'P', 'Superkraft zwei: deine eigene Schrift! Einmal zeichnen, immer nutzen.'),
    ('s3_ctrl', 'P', 'Größe, Neigung, Stift und Papier: volle Kontrolle!'),
    ('s3_mind', 'P', 'Und aus Stichpunkten zaubere ich Mindmaps!'),
    ('s4_export', 'P', 'Fertig? Export als Bild, PDF, oder radierbar für GoodNotes!'),
    ('s4_ready', 'P', 'Und schon sind deine Notizen bereit!'),
    ('s4_wow', 'S', 'Krass!'),
    ('s5_claim', 'P', 'Dein Text. Deine Handschrift.'),
    ('s5_cta', 'P', 'Probier es jetzt aus! Link in Bio!'),
]
only = set(sys.argv[1:])
takes = 2
for key, who, text in LINES:
    if only and key not in only:
        continue
    for t in range(1, takes + 1):
        f = f'{OUT}/{key}_t{t}.wav'
        if os.path.exists(f) and not only:
            continue
        body = json.dumps({'text': text, 'reference_id': VOICES[who], 'format': 'wav', 'normalize': True, 'latency': 'normal'})
        for attempt in range(3):
            r = subprocess.run(['curl', '-s', '-o', f, '-w', '%{http_code}', '-X', 'POST', 'https://api.fish.audio/v1/tts',
                                '-H', 'Authorization: Bearer ' + os.environ.get('FISH_API_KEY', 'dummy'), '-H', 'Content-Type: application/json',
                                '-H', 'model: s2.1-pro-free', '-d', body], capture_output=True, text=True)
            if r.stdout == '200':
                break
            print('retry', key, t, r.stdout, open(f, 'rb').read(200))
            time.sleep(3 * (attempt + 1))
        print(key, t, r.stdout, flush=True)
json.dump(LINES, open(f'{OUT}/lines.json', 'w'), ensure_ascii=False, indent=1)
