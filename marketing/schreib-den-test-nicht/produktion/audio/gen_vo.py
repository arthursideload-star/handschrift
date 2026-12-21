"""Sprachaufnahmen über Fish Audio (POST /v1/tts, kostenloses Modell s2.1-pro-free), seit Fassung 3 nur noch für Zack:
die Zack-Stimme aus dem Werbevideo (Take c33, Branch claude/busy-volta-jv5in5) als Zero-Shot-Referenz.
Alle anderen Figuren spricht audio/gen_vo_qwen.py (Qwen3-TTS, lokal).
  python3 audio/gen_vo.py            # alle fehlenden Takes (TAKES=2)
  python3 audio/gen_vo.py L04 L19    # nur diese Zeilen neu
"""
import json, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import msgpack

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, 'takes')
os.makedirs(OUT, exist_ok=True)
D = json.load(open(os.path.join(ROOT, 'drehbuch.json')))
TAKES = int(os.environ.get('TAKES', '2'))
MODEL = os.environ.get('FISH_MODEL', 's2.1-pro-free')
only = set(sys.argv[1:])


def tts(voice, text):
    body = {'text': text, 'format': 'wav', 'sample_rate': 44100, 'normalize': True, 'latency': 'normal',
            'temperature': 0.7, 'top_p': 0.7}
    if 'fish' in voice:
        body['reference_id'] = voice['fish']
    else:
        body['references'] = [{'audio': open(os.path.join(ROOT, voice['referenz']), 'rb').read(), 'text': voice['referenztext']}]
    req = urllib.request.Request('https://api.fish.audio/v1/tts', data=msgpack.packb(body), method='POST', headers={
        'Authorization': 'Bearer ' + os.environ.get('FISH_API_KEY', 'dummy'),
        'Content-Type': 'application/msgpack', 'model': MODEL})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def job(args):
    lid, spk, tag, text, t = args
    f = f'{OUT}/{lid}_t{t}.wav'
    if os.path.exists(f) and not only:
        return
    for attempt in range(4):
        try:
            open(f, 'wb').write(tts(D['stimmen'][spk], f'{tag} {text}'))
            print(lid, t, 'ok', flush=True)
            return
        except Exception as e:
            print('retry', lid, t, e, getattr(e, 'read', lambda: b'')()[:200], flush=True)
            time.sleep(5 * (attempt + 1))


jobs = [(lid, spk, tag, text, t) for lid, spk, tag, text in D['zeilen'] if 'qwen' not in D['stimmen'][spk] and (not only or lid in only)
        for t in range(1, TAKES + 1)]
with ThreadPoolExecutor(4) as ex:
    list(ex.map(job, jobs))
