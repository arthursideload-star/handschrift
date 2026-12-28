"""Sprecherstimme über Fish Audio (POST /v1/tts), Kanalstimme „Jonas-Design 2“ als Zero-Shot-Referenz
(stimme_jonas-design-2.wav + Referenztext, beides aus voice-takes/ auf dem Branch claude/tiktok-stimme-temp).
Übernommen aus marketing/abstimmung-notizen-darkmode (gleiche Stimme, gleiches Modell). Je Teil mehrere Takes;
die Auswahl steht in prep_vo.py.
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
    ('p1', '[excited, bold announcement, fast TikTok pace, confident, close to the mic] Deine Handschrift Punkt com wird jetzt eure Website!'),
    ('p2', '[energetic, brisk, direct, fast pace] Wir entwickeln sie ab jetzt mit euch weiter. Neue Funktionen haben wir schon im Kopf. [emphatic] Aber ihr dürft auch komplett eigene Ideen vorschlagen. [quick] Einfach in die Kommentare!'),
    ('p3', '[warm, confident, fast pace] Gemeinsam machen wir sie zu eurer persönlichen Lieblings-App.'),
    ('p4', '[excited, building suspense] Und das Beste: [thrilled, big reveal, fast pace] Wer die beste Idee hat, bekommt ein eigenes Maskottchen auf unserer Website. [playful, direct] Wie es aussieht, entscheidest du!'),
    ('p5', '[energetic, urgent, fast TikTok pace] Also los: Schreibt eure Idee jetzt in die Kommentare!'),
]
TAKES = int(os.environ.get('TAKES', '2'))
only = set(sys.argv[1:])

def tts(text):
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
                data = tts(text)
                open(f, 'wb').write(data)
                print(key, t, len(data), flush=True)
                break
            except Exception as e:
                print('retry', key, t, e, getattr(e, 'read', lambda: b'')()[:300], flush=True)
                time.sleep(4 * (attempt + 1))
json.dump({'model': MODEL, 'lines': LINES}, open(f'{OUT}/lines.json', 'w'), ensure_ascii=False, indent=1)
