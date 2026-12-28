# Stimmen holen und fertig machen. Schreibt stimmen/fertig/Z1.wav … und stimmen/zeiten.json (Länge und Wortzeiten).
#   python3 stimmen.py --plan       zeigt, was erzeugt würde und wie viele Zeichen das kostet (erzeugt nichts)
#   python3 stimmen.py              nimmt die Dateien aus stimmen/roh/ und holt fehlende über die ElevenLabs-API
#   python3 stimmen.py --ohne-api   nur die Dateien aus stimmen/roh/
# Dateien in stimmen/roh/: Z1_1.mp3, Z1_2.mp3 … (Zeile_Versuch, auch wav/m4a/ogg/flac). Bei mehreren Versuchen
# gewinnt der mit dem passendsten Tempo; stimmen/auswahl.json, z. B. {"Z1": 2}, erzwingt einen bestimmten.
# Endet mit Code 2, wenn die API die Stimmen nicht freigibt (Gratistarif) – dann über den ElevenLabs-Connector
# erzeugen, in stimmen/roh/ ablegen und noch einmal starten. Code 3: zu wenig Guthaben.
import base64, datetime, glob, json, os, re, subprocess, sys
import numpy as np
from scipy.io import wavfile

DIR = os.path.dirname(os.path.abspath(__file__))
ROH, FERTIG = DIR + '/stimmen/roh', DIR + '/stimmen/fertig'
API = os.environ.get('ELEVEN_API', 'https://api.elevenlabs.io')
TAKES = int(os.environ.get('TAKES', '2'))
SR = 48000
BUCH = json.load(open(DIR + '/drehbuch.json', encoding='utf8'))
ENDUNG = ('.mp3', '.wav', '.m4a', '.ogg', '.opus', '.flac')
nur = lambda s: re.sub(r'[\W_]', '', s).lower()


class Gesperrt(Exception): pass


# ---------------------------------------------------------------- API
def ruf(pfad, daten=None, formular=None):
    key = os.environ.get('ELEVENLABS_API_KEY', 'dummy')  # in der Cloud-Sitzung setzt der Proxy den echten Schlüssel ein
    cmd = ['curl', '-sS', '-m', '120', '--config', '-', '-w', '\n%{http_code}', API + pfad]
    conf = f'header = "xi-api-key: {key}"\n'
    if daten is not None: cmd += ['-H', 'content-type: application/json', '--data-binary', json.dumps(daten)]
    if formular: 
        for k, v in formular.items(): cmd += (['-F', f'{k}=@{v[1:]}'] if v.startswith('@') else ['--form-string', f'{k}={v}'])
    r = subprocess.run(cmd, input=conf, capture_output=True, text=True)
    if r.returncode: raise RuntimeError('curl: ' + r.stderr.strip())
    text, code = r.stdout.rsplit('\n', 1)
    if code in ('401', '402', '403'): raise Gesperrt(f'HTTP {code}: {text[:300]}')
    if code != '200': raise RuntimeError(f'HTTP {code} bei {pfad}: {text[:400]}')
    return json.loads(text)

def auftrag(z): return f"{z['regie']} {z['text']}".strip()

def guthaben():
    a = ruf('/v1/user/subscription')
    wann = a.get('next_character_count_reset_unix')
    return a['character_limit'] - a['character_count'], datetime.datetime.fromtimestamp(wann, datetime.timezone.utc).strftime('%d.%m.%Y %H:%M UTC') if wann else '?'

def dateien(zid): return sorted(f for f in glob.glob(f'{ROH}/{zid}*') if f.endswith(ENDUNG) and re.fullmatch(zid + r'(_\d+)?', os.path.basename(f).rsplit('.', 1)[0]))

def erzeuge(z, n):
    v = BUCH['stimmen'][z['sprecher']]
    a = ruf(f"/v1/text-to-speech/{v['voice_id']}/with-timestamps?output_format=mp3_44100_128",
            {'text': auftrag(z), 'model_id': BUCH['modell'], 'language_code': 'de'})
    basis = f"{ROH}/{z['id']}_{n}"
    open(basis + '.mp3', 'wb').write(base64.b64decode(a['audio_base64']))
    json.dump(a.get('alignment') or a.get('normalized_alignment'), open(basis + '.json', 'w'))
    print(f"  {z['id']} Versuch {n} geholt")

# ---------------------------------------------------------------- Wortzeiten
def gewicht(w): return 0.46 if w.startswith('POV') else max(0.14, 0.055 + 0.042 * len(nur(w)))
def pause_nach(w): return 0.3 if w[-1] in '.?!' else 0.14 if w[-1] in ':,' else 0.015
def ziel(text):
    w = text.split(' ')
    return sum(gewicht(x) for x in w) + sum(pause_nach(x) for x in w[:-1])

def aus_zeichen(al, worte):
    """Wortzeiten aus den Zeichenzeiten der API. Regie in […] und Satzzeichen zählen nicht mit."""
    if not al: return None
    folge, tiefe = [], 0
    for c, a, b in zip(al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']):
        if c == '[': tiefe += 1
        elif c == ']': tiefe = max(0, tiefe - 1)
        elif not tiefe and nur(c): folge += [(x, a, b) for x in nur(c)]
    if ''.join(x for x, _, _ in folge) != ''.join(nur(w) for w in worte): return None
    out, i = [], 0
    for w in worte:
        n = len(nur(w)); out.append([folge[i][1], folge[i + n - 1][2]]); i += n
    return out

def aus_dienst(datei, text, worte):
    """Wortzeiten über die Zuordnung von ElevenLabs (forced alignment)."""
    a = ruf('/v1/forced-alignment', formular={'file': '@' + datei, 'text': text})
    w = [x for x in a['words'] if nur(x['text'])]
    if ''.join(nur(x['text']) for x in w) != ''.join(nur(x) for x in worte): return None
    out, i = [], 0
    for x in worte:
        n, t0, t1, stand = len(nur(x)), None, None, 0
        while stand < n: q = w[i]; stand += len(nur(q['text'])); t0 = q['start'] if t0 is None else t0; t1 = q['end']; i += 1
        if stand != n: return None
        out.append([t0, t1])
    return out

def huelle(x, h=0.01):
    n = int(SR * h); k = len(x) // n
    return np.sqrt((x[: k * n].reshape(k, n) ** 2).mean(1) + 1e-12)

def luecken(x, ab=-30, mind=0.07):
    e = 20 * np.log10(huelle(x)); laut = e > np.percentile(e, 95) + ab
    idx = np.flatnonzero(laut); a, b = idx[0], idx[-1] + 1
    out, i = [], a
    while i < b:
        if laut[i]: i += 1; continue
        j = i
        while j < b and not laut[j]: j += 1
        if (j - i) * 0.01 >= mind: out.append((i * 0.01, j * 0.01))
        i = j
    return a * 0.01, b * 0.01, out

def aus_ton(x, worte):
    """Ohne Zeitstempel: echte Pausen den Satzzeichen zuordnen, dazwischen nach Wortlänge verteilen."""
    a, b, gaps = luecken(x)
    soll = [i for i, w in enumerate(worte[:-1]) if w[-1] in '.?!:,']
    gesamt = sum(map(gewicht, worte)); netto = (b - a) - sum(j - i for i, j in gaps)
    erwartet = lambda i: sum(map(gewicht, worte[: i + 1])) / gesamt
    def anteil(g): return (g[0] - a - sum(j - i for i, j in gaps if j <= g[0])) / max(netto, 0.01)
    best = (1e9, [])
    def suche(k, ab, kosten, wahl):  # jede Satzpause bekommt eine Lücke oder keine
        nonlocal best
        if kosten >= best[0]: return
        if k == len(soll): best = (kosten, wahl); return
        for g in range(ab, len(gaps)):
            suche(k + 1, g + 1, kosten + abs(anteil(gaps[g]) - erwartet(soll[k])) * 6 - min(0.5, gaps[g][1] - gaps[g][0]), wahl + [(soll[k], gaps[g])])
        suche(k + 1, ab, kosten + 0.35, wahl)
    suche(0, 0, 0.0, [])
    out, von, t = [], 0, a
    for i, (p, q) in best[1] + [(len(worte) - 1, (b, b))]:  # Abschnitt bis zur nächsten Satzpause
        teil = worte[von : i + 1]; k = (p - t) / sum(map(gewicht, teil))
        for w in teil: out.append([t, t + gewicht(w) * k]); t += gewicht(w) * k
        von, t = i + 1, q
    return out

# ---------------------------------------------------------------- Ton
def lade(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-af', 'highpass=f=70', '-f', 'f32le', '-'], capture_output=True)
    if r.returncode or len(r.stdout) < SR // 10 * 4: raise RuntimeError(f'{f}: nicht lesbar oder leer {r.stderr.decode()[:200]}')
    return np.frombuffer(r.stdout, np.float32).astype(np.float64)

def kuerze(x, w, maxpause=0.32):
    """Stille am Rand weg, lange Pausen auf höchstens maxpause, Wortzeiten wandern mit."""
    a, b, gaps = luecken(x, ab=-38, mind=maxpause + 0.02)
    schnitte = [(0, max(0, a - 0.03))] + [((i + j) / 2 - (j - i - maxpause) / 2, (i + j) / 2 + (j - i - maxpause) / 2) for i, j in gaps] + [(min(len(x) / SR, b + 0.07), len(x) / SR)]
    stuecke = [x[int(schnitte[i][1] * SR) : int(schnitte[i + 1][0] * SR)].copy() for i in range(len(schnitte) - 1)]
    f = int(0.006 * SR)
    for s in stuecke: s[:f] *= np.linspace(0, 1, f); s[-f:] *= np.linspace(1, 0, f)
    def neu(t): return max(0.0, t - sum(max(0, min(t, q) - p) for p, q in schnitte))
    return np.concatenate(stuecke), [[neu(p), neu(q)] for p, q in w]

def tempo(x, f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', f'atempo={f:.4f}', '-f', 'f32le', '-'], input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(np.float64)

def bearbeite(z, f, api):
    worte = z['text'].split(' '); x = lade(f); w = None; art = 'Zeichenzeiten'
    jf = f.rsplit('.', 1)[0] + '.json'
    if os.path.exists(jf): w = aus_zeichen(json.load(open(jf)), worte)
    if w is None and api:
        try: w = aus_dienst(f, z['text'], worte); art = 'Zuordnung'
        except Gesperrt: print('  Wort-Zuordnung über die API ist gesperrt, die Wortzeiten kommen aus dem Ton (das reicht)'); api[:] = []
        except Exception as e: print(f"  {z['id']}: Zuordnung nicht möglich ({str(e)[:90]}), schätze aus dem Ton")
    if w is None: w = aus_ton(x, worte); art = 'aus dem Ton'
    y, w = kuerze(x, w); soll = ziel(z['text'])
    platz = max(z['mindestens'] - z['vor'] - z['nach'], soll * 1.1); fak = min(1.12, len(y) / SR / platz)  # nur schneller, wenn die Szene sonst länger würde
    if fak > 1.02: y = tempo(y, fak); w = [[a / fak, b / fak] for a, b in w]
    else: fak = 1
    d = len(y) / SR; w = [[min(a, d), min(max(b, a + 0.04), d)] for a, b in w]
    e = huelle(y); y *= 0.1 / np.sqrt((e[e > e.max() * 0.08] ** 2).mean())           # gleiche Lautheit für alle Zeilen
    y /= max(1, np.abs(y).max() / 0.97)
    return dict(y=y, worte=w, dauer=d, art=art, tempo=fak, note=abs(np.log(d / soll)), datei=f)

def main():
    os.makedirs(ROH, exist_ok=True); os.makedirs(FERTIG, exist_ok=True)
    api = [] if '--ohne-api' in sys.argv else ['an']
    fehlt = [z for z in BUCH['zeilen'] if not dateien(z['id'])]
    n = sum(len(auftrag(z)) for z in fehlt)
    if '--plan' in sys.argv:
        for z in BUCH['zeilen']:
            v = BUCH['stimmen'][z['sprecher']]; print(json.dumps({'datei': f"stimmen/roh/{z['id']}_<Versuch>.mp3", 'voice_id': v['voice_id'], 'stimme': v['name'], 'model_id': BUCH['modell'], 'prompt': auftrag(z)}, ensure_ascii=False))
        print(f'{len(fehlt)} Zeilen fehlen, {n} Zeichen je Versuch')
        return
    if fehlt and api:
        try:
            rest, wann = guthaben(); takes = TAKES if rest >= n * TAKES else 1
            print(f'Guthaben {rest} Zeichen, gebraucht {n} × {takes}')
            if rest < n: print(f'Zu wenig Guthaben. Neues Guthaben ab {wann}. Es wurde nichts erzeugt.'); sys.exit(3)
            for z in fehlt:
                for k in range(1, takes + 1): erzeuge(z, k)
        except Gesperrt as e:
            print(f'ElevenLabs gibt die Stimmen über die API nicht frei: {e}\nWeiter über den ElevenLabs-Connector, siehe STIMMEN-PROMPT.md. Aufträge: python3 stimmen.py --plan'); sys.exit(2)
    fehlt = [z['id'] for z in BUCH['zeilen'] if not dateien(z['id'])]
    if fehlt: print('In stimmen/roh/ fehlen: ' + ', '.join(fehlt)); sys.exit(2)
    wahl = json.load(open(DIR + '/stimmen/auswahl.json')) if os.path.exists(DIR + '/stimmen/auswahl.json') else {}
    zeiten = {}
    for z in BUCH['zeilen']:
        erg = [bearbeite(z, f, api) for f in dateien(z['id'])]
        k = wahl.get(z['id']); b = erg[k - 1] if k else min(erg, key=lambda r: r['note'])
        w = b['worte']
        if len(w) != len(z['text'].split(' ')) or any(w[i][0] < w[i - 1][0] for i in range(1, len(w))): raise SystemExit(f"{z['id']}: Wortzeiten passen nicht")
        wavfile.write(f"{FERTIG}/{z['id']}.wav", SR, (np.clip(b['y'], -1, 1) * 32767).astype(np.int16))
        zeiten[z['id']] = {'datei': f"stimmen/fertig/{z['id']}.wav", 'dauer': round(b['dauer'], 3), 'worte': [[round(p, 3), round(q, 3)] for p, q in w]}
        warn = '  ACHTUNG: Länge auffällig, bitte prüfen' if b['note'] > 0.6 else ''
        print(f"  {z['id']} {os.path.basename(b['datei'])}  {b['dauer']:.2f} s (gedacht {ziel(z['text']):.2f})  Tempo {b['tempo']:.2f}  {b['art']}{warn}")
    json.dump(zeiten, open(DIR + '/stimmen/zeiten.json', 'w'), ensure_ascii=False, indent=1)
    print('stimmen/zeiten.json geschrieben')

if __name__ == '__main__': main()
