"""Erzeugt alle Sprechzeilen mit Fish Audio (Modell s1) und misst Wort-Zeitstempel per Fish-ASR.
Der API-Schlüssel kommt NICHT von hier: in der Claude-Cloud-Umgebung setzt ihn der Proxy ein.
Lokal: FISH_API_KEY=... python3 voices.py <ausgabeordner>
Ausgabe: <id>.wav (Stille an den Rändern entfernt) und lines.json (Text, Dauer, Wörter mit Zeiten).
"""
import json
import os
import re
import subprocess
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else 'build/voices'
ONLY = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
KEY = os.environ.get('FISH_API_KEY', 'proxy')

# Stimmen aus der öffentlichen Fish-Audio-Bibliothek (keine Klone bekannter Personen)
VOICES = {
    'jonas': 'ccb82cbe148e402fa14f038589507a80',   # „Junge“
    'lea': '37bab8e91a5a44fa853b41bc6a8730e8',     # „Lebhafte junge Frau“
    'typ': 'f55aa5a0cad04ab193261367c5faa9e9',     # tiefe, ruhige Männerstimme
    'lehrerin': '285f00e53ff14eb1b111532fb39569d3',  # klare Frauenstimme
}

# id, Figur, Text (Emotion in Klammern steuert s1, wird nicht gesprochen), Tempo, erwarteter Wortlaut (für die Prüfung)
LINES = [
    ('L01', 'jonas', '(nervous)(whispering) Ähm… hast du vielleicht einen Tintenkiller?', 1.2, 'Ähm hast du vielleicht einen Tintenkiller'),
    ('L02', 'lea', '(friendly) Klar, ähm…', 1.0, 'Klar ähm'),
    ('L03', 'lea', '(delighted) Hier, Joghurt!', 1.0, 'Hier Joghurt'),
    ('L04', 'jonas', '(confused) Joghurt?', 1.0, 'Joghurt'),
    ('L05', 'jonas', '(sad) Drei Jahre in einer Klasse… und sie denkt, ich heiß Joghurt.', 1.25, 'Drei Jahre in einer Klasse und sie denkt ich heiß Joghurt'),
    ('L06', 'lehrerin', '(shouting) Pause! Und morgen kommt das ganze Tafelbild dran!', 1.25, 'Pause Und morgen kommt das ganze Tafelbild dran'),
    ('L07', 'jonas', '(scared)(screaming) Aaah!', 1.0, 'Ah'),
    ('L08', 'typ', '(confident) Keine Pause für dich.', 1.0, 'Keine Pause für dich'),
    ('L09', 'jonas', '(scared) Wer bist du?!', 1.1, 'Wer bist du'),
    ('L10', 'typ', '(serious) Handy. Tafel. Jetzt.', 1.2, 'Handy Tafel Jetzt'),
    ('L11', 'typ', '(confident) Foto rein. Handschrift raus.', 1.0, 'Foto rein Handschrift raus'),
    ('L12', 'jonas', '(frustrated) Meine Schrift kann nicht mal ich lesen.', 1.15, 'Meine Schrift kann nicht mal ich lesen'),
    ('L13', 'typ', '(confident) Jeden Buchstaben dreimal. Einmal im Leben ordentlich.', 1.2, 'Jeden Buchstaben dreimal Einmal im Leben ordentlich'),
    ('L14', 'jonas', '(surprised) Das ist meine Schrift?', 1.0, 'Das ist meine Schrift'),
    ('L15', 'typ', '(satisfied) Nur lesbar.', 1.0, 'Nur lesbar'),
    ('L16', 'jonas', '(confident) Wer ist Joghurt?', 1.0, 'Wer ist Joghurt'),
    ('L17', 'lea', '(frustrated) Nein! Ich war noch nicht fertig mit Abschreiben!', 1.1, 'Nein Ich war noch nicht fertig mit Abschreiben'),
    ('L18', 'jonas', '(confident) Brauchst du Hilfe?', 1.0, 'Brauchst du Hilfe'),
    ('L19', 'lea', '(delighted)(soft tone) Jonas… schöner Name.', 1.0, 'Jonas schöner Name'),
    ('L20', 'jonas', '(nervous) Danke… Lisa.', 1.0, 'Danke Lisa'),
    ('L21', 'lea', '(sarcastic) Ich heiß Lea.', 1.05, 'Ich heiß Lea'),
    ('L22', 'lea', '(laughing) Komm, Joghurt. Wir lernen zusammen.', 1.05, 'Komm Joghurt Wir lernen zusammen'),
    ('L23', 'typ', '(confident) Deine Handschrift. Punkt kom.', 1.0, 'deine handschrift punkt kom'),
]


def norm(s):
    return re.sub(r'[^a-zäöüß ]', '', s.lower().replace('-', ' ')).split()


def tts(text, voice, speed, path):
    body = json.dumps({'text': text, 'reference_id': voice, 'format': 'wav', 'sample_rate': 44100,
                       'normalize': True, 'latency': 'normal', 'prosody': {'speed': speed, 'volume': 0}})
    subprocess.run(['curl', '-s', '-f', '-X', 'POST', 'https://api.fish.audio/v1/tts', '-H', f'Authorization: Bearer {KEY}',
                    '-H', 'Content-Type: application/json', '-H', 'model: s1', '-d', body, '-o', path], check=True)


def asr(path):
    out = subprocess.run(['curl', '-s', '-f', '-X', 'POST', 'https://api.fish.audio/v1/asr', '-H', f'Authorization: Bearer {KEY}',
                          '-F', f'audio=@{path}', '-F', 'language=de', '-F', 'ignore_timestamps=false'],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def trim(path):
    """Stille am Anfang/Ende entfernen (mit 40 ms Rand) → (Versatz in s, Länge in s)."""
    w = wave.open(path)
    sr, n = w.getframerate(), w.getnframes()
    x = np.frombuffer(w.readframes(n), np.int16)
    w.close()
    env = np.convolve(np.abs(x.astype(float)), np.ones(441) / 441, 'same')
    idx = np.where(env > 300)[0]
    if not len(idx):
        return 0.0, n / sr
    a = max(0, idx[0] - int(0.04 * sr))
    b = min(n, idx[-1] + int(0.06 * sr))
    y = x[a:b]
    w = wave.open(path, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes(y.tobytes())
    w.close()
    return a / sr, len(y) / sr


def make(line):
    lid, who, text, speed, expect = line
    path = f'{OUT}/{lid}.wav'
    best = None
    for attempt in range(3):
        tmp = f'{OUT}/{lid}.try{attempt}.wav'
        tts(text, VOICES[who], speed, tmp)
        r = asr(tmp)
        score = SequenceMatcher(None, norm(expect), norm(r.get('text', ''))).ratio()
        if best is None or score > best[0]:
            best = (score, tmp, r)
        if score >= 0.95:
            break
    score, tmp, r = best
    os.replace(tmp, path)
    for f in os.listdir(OUT):
        if f.startswith(lid + '.try'):
            os.remove(f'{OUT}/{f}')
    off, dur = trim(path)
    words = [{'w': s['text'], 'a': round(max(0, s['start'] - off), 3), 'b': round(max(0, s['end'] - off), 3)}
             for s in r.get('segments', [])]
    return {'id': lid, 'who': who, 'text': re.sub(r'\([^)]*\)\s*', '', text), 'heard': r.get('text'),
            'score': round(score, 2), 'dur': round(dur, 3), 'words': words}


todo = [l for l in LINES if not ONLY or l[0] in ONLY]
with ThreadPoolExecutor(4) as ex:
    res = list(ex.map(make, todo))
meta_path = f'{OUT}/lines.json'
meta = json.load(open(meta_path)) if os.path.exists(meta_path) and ONLY else {}
for r in res:
    meta[r['id']] = r
    print(f"{r['id']} {r['who']:8s} {r['dur']:5.2f}s score={r['score']:.2f} | {r['heard']}")
json.dump(meta, open(meta_path, 'w'), ensure_ascii=False, indent=1)
