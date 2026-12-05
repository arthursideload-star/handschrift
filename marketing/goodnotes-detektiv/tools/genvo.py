# Erzeugt die Sprachaufnahmen mit Fish Audio (je Zeile zwei Takes) nach audio/vo_takes/.
#   python3 tools/genvo.py
# Der Schlüssel wird nicht im Code geführt: Die Sitzung hängt ihn über den Netzwerk-Proxy an
# (sonst FISH_API_KEY setzen). Stimmen aus dem kostenlosen Fish-Tarif, nur nicht-kommerziell.
# Die Domain steht hier als „deine Handschrift Punkt com“, damit sie richtig ausgesprochen wird.
import json, os, urllib.request, concurrent.futures as cf

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio', 'vo_takes')
DET = "e4b53a5fc70c4d55ba1478670297a367"   # Detektiv: „Fish A – Geheimnisvoller Erzähler“
STU = "dd750ed23a6f4373ab501c331e3213cc"   # Schüler: junger Sprecher
L = {
    "S1": (STU, "Wie soll ich das denn alles schaffen?!"),
    "D1": (DET, "Keine Sorge. Ich übernehme die Ermittlungen."),
    "D2": (DET, "Hmm … nur getippter Text? Moment mal – wir brauchen eine bessere Lösung."),
    "D3": (DET, "Aha! deine Handschrift Punkt com – genau das habe ich gesucht."),
    "D4": (DET, "Erster Beweis: Hier wird getippter Text zu Handschrift – und zwar zu deiner eigenen!"),
    "D5a": (DET, "Eigene Buchstaben, einmal gezeichnet? Check!"),
    "D5b": (DET, "Druck- oder Schreibschrift? Check!"),
    "D5c": (DET, "Größe, Abstände, Papier? Alles einstellbar."),
    "D5d": (DET, "Mindmaps? Auch gefunden!"),
    "D6": (DET, "Und das Beste: radierbar in GoodNotes. Fall gelöst – deine Notizen sind bereit!"),
    "D7": (DET, "Dein Fall? Deine Handschrift. Jetzt selbst ausprobieren – Link in Bio!"),
}


def tts(job):
    k, take = job
    ref, text = L[k]
    body = {"text": text, "reference_id": ref, "format": "wav", "normalize": True, "latency": "normal"}
    req = urllib.request.Request(
        "https://api.fish.audio/v1/tts", data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ.get("FISH_API_KEY", "dummy"),
                 "model": "s2.1-pro-free", "Content-Type": "application/json"})
    err = ""
    for _ in range(3):
        try:
            with urllib.request.urlopen(req, timeout=240) as r:
                open(os.path.join(OUT, f"{k}_t{take}.wav"), "wb").write(r.read())
            return f"{k}_t{take} ok"
        except Exception as e:  # noqa: BLE001
            err = str(e)
    return f"{k}_t{take} FEHLER {err}"


os.makedirs(OUT, exist_ok=True)
with cf.ThreadPoolExecutor(3) as ex:
    for r in ex.map(tts, [(k, t) for k in L for t in (1, 2)]):
        print(r, flush=True)
json.dump({k: v[1] for k, v in L.items()}, open(os.path.join(OUT, "lines.json"), "w"), ensure_ascii=False, indent=1)
