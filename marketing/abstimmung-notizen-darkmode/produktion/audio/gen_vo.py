"""Sprecherstimme über Fish Audio (POST /v1/tts), Kanalstimme „Jonas-Design 2“ als Zero-Shot-Referenz
(stimme_jonas-design-2.wav + Referenztext, beides aus voice-takes/ auf dem Branch claude/tiktok-stimme-temp).
Je Teil mehrere Takes; die Auswahl steht in prep_vo.py.
  python3 gen_vo.py            # alle fehlenden Takes
  python3 gen_vo.py p3 p4      # nur diese Teile neu
"""
import json, os, sys, time, urllib.request
import msgpack

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'vo')
os.makedirs(OUT, exist_ok=True)
REF_AUDIO = open(os.path.join(HERE, 'stimme_jonas-design-2.wav'), 'rb').read()
REF_TEXT = 'Hey, schön, dass du da bist! Ich zeig dir kurz, woran wir gerade arbeiten. Schreibt mir gern, was ihr davon haltet – ich lese wirklich alles.'
MODEL = os.environ.get('FISH_MODEL', 'drama-3')

# Gesprochen wird nur der Text; [Regie] liest drama-3 als Anweisung und spricht sie nicht mit.
LINES = [
    ('p1', '[excited and direct, fast TikTok pace, confident, close to the mic] Jetzt dürft ihr entscheiden! [quick, curious] Wir überlegen, welche Funktion als Nächstes kommen soll.'),
    ('p2', '[relaxed, brisk, listing quickly] Kurz zu uns: deine Handschrift Punkt com macht deinen Text zu deiner eigenen Handschrift. Auch als Mindmap, Zeitstrahl oder radierbar in GoodNotes.'),
    ('p3', '[bright, enthusiastic, fast pace] Option eins: Ästhetische Notizen. [inviting] Deine Notizen werden farbig und besser angeordnet. [playful, quick] Mit Markern, Kästen und Überschriften. Pastell, clean oder bunt.'),
    ('p4', '[cool, smooth, slightly lower, fast pace] Option zwei: Dark Mode. Die ganze Seite in Dunkel. [warm] Angenehm für die Augen und perfekt fürs Lernen am Abend.'),
    ('p5', '[energetic, direct, fast TikTok pace] Ihr entscheidet! Schreibt in die Kommentare: Ästhetische Notizen oder Dark Mode. [clear] Ihr habt zwei Tage Zeit. [confident, upbeat] Die Funktion mit den meisten Stimmen setzen wir als Nächstes um!'),
]
TAKES = int(os.environ.get('TAKES', '2'))
only = set(sys.argv[1:])

def tts(text, seed):
    body = msgpack.packb({
        'text': text, 'format': 'wav', 'sample_rate': 44100, 'normalize': True, 'latency': 'normal',
        'references': [{'audio': REF_AUDIO, 'text': REF_TEXT}], 'temperature': 0.7, 'top_p': 0.7,
        'prosody': {'speed': float(os.environ.get('SPEED', '1.0'))},
    })
    req = urllib.request.Request('https://api.fish.audio/v1/tts', data=body, method='POST', headers={
        'Authorization': 'Bearer ' + os.environ.get('FISH_API_KEY', 'dummy'),
        'Content-Type': 'application/msgpack', 'model': MODEL})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()

for key, text in LINES:
    if only and key not in only:
        continue
    for t in range(1, TAKES + 1):
        f = f'{OUT}/{key}_t{t}.wav'
        if os.path.exists(f) and not only:
            continue
        for attempt in range(3):
            try:
                data = tts(text, t)
                open(f, 'wb').write(data)
                print(key, t, len(data), flush=True)
                break
            except Exception as e:
                print('retry', key, t, e, getattr(e, 'read', lambda: b'')()[:300], flush=True)
                time.sleep(4 * (attempt + 1))
json.dump({'model': MODEL, 'lines': LINES}, open(f'{OUT}/lines.json', 'w'), ensure_ascii=False, indent=1)
