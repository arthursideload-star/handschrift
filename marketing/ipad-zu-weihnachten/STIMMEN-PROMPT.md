# Stimmen dazu – mit einem Prompt

Sobald wieder ElevenLabs-Guthaben da ist: neue Claude-Sitzung mit diesem Repository öffnen und den Kasten hier hineinkopieren. Mehr ist nicht nötig.

```text
Füge dem TikTok „iPad zu Weihnachten“ die Stimmen hinzu. Alles ist vorbereitet in marketing/ipad-zu-weihnachten/ (liegt der Ordner nicht in main, dann im Branch claude/inspiring-dirac-cpfij2). Lies dort zuerst STIMMEN-PROMPT.md, Abschnitt „Ablauf für Claude“, und mach es genau so. Du darfst dafür mein ElevenLabs-Guthaben benutzen, höchstens 1.500 Zeichen. Schick mir am Ende beide fertigen Videos (mit und ohne Musik).
```

Das Guthaben im Gratistarif füllt sich am **4. Januar 2027 um 06:32 Uhr** wieder auf. Das Video passt am besten bis etwa 11. Januar.

---

## Ablauf für Claude

Bild, Untertitel, Geräusche und Musik richten sich von allein nach den neuen Stimmen. Es muss nichts an den Szenen geändert werden.

**1. Kosten ansehen (erzeugt nichts).**

```sh
cd marketing/ipad-zu-weihnachten/produktion
python3 stimmen.py --plan
```

Neun Zeilen, 453 Zeichen je Versuch, mit zwei Versuchen 906 Zeichen.

**2. Bauen.**

```sh
bash bauen.sh stimmen
```

Das holt die Stimmen über die ElevenLabs-API, rechnet den Zeitplan neu, rendert, mischt und prüft. Dauer etwa zwei Minuten.

- **Endet es mit „ALLES IN ORDNUNG“:** weiter mit Schritt 4.
- **Code 3 „Zu wenig Guthaben“:** Es wurde nichts erzeugt. Dem Nutzer das genannte Datum sagen und aufhören.
- **Code 2 „nicht frei“:** Das ist im Gratistarif normal. ElevenLabs sperrt dort Bibliotheksstimmen über die API (`paid_plan_required`, geprüft am 28.12.2026). Dann Schritt 3.

**3. Umweg über den ElevenLabs-Connector** (nur nach Code 2; so entstanden auch die Stimmen von „Reihe vier“).

1. Zuerst ein einziges Mal `creative_generate_speech` mit `estimate_only: true` aufrufen und sehen, ob es geht. Ist der Connector nicht verbunden, den Nutzer bitten, ihn zu verbinden.
2. Für jede Zeile aus `python3 stimmen.py --plan` einmal `creative_generate_speech` aufrufen: `prompt`, `voice_id` und `model_id` genau aus der Ausgabe, `generations_count: 2`. Die `flow_id` aus dem ersten Aufruf bei allen weiteren mitgeben. Einen Aufruf nie wiederholen, jeder kostet Guthaben.
3. Mit `creative_get_flow_run_status` warten, bis alles fertig ist, und die Dateien aus `generation_links` mit `curl` herunterladen: `stimmen/roh/Z1_1.mp3`, `stimmen/roh/Z1_2.mp3`, … `stimmen/roh/Z9_2.mp3`.
4. Noch einmal `bash bauen.sh stimmen`. Fehlende Zeitstempel sind kein Problem: Die Wortzeiten kommen dann aus dem Ton.

**4. Prüfen.** Die Ausgabe muss mit „ALLES IN ORDNUNG“ enden. Zusätzlich:

- Steht bei einer Zeile „ACHTUNG: Länge auffällig“, den anderen Versuch nehmen: `stimmen/auswahl.json` mit z. B. `{"Z3": 2}` anlegen und neu bauen. Das kostet nichts.
- Ein paar Bilder ansehen: `node bogen.mjs /tmp/bogen.jpg stimmen 0 2 4 6 8 10 12 14 16 18`.
- Wenn möglich eine Spracherkennung über das fertige Video laufen lassen und mit den Sätzen in `drehbuch.json` vergleichen.

**5. Abgeben.** Die fertigen Dateien liegen in `../final/`:

- `ipad-zu-weihnachten_mit-stimmen.mp4`
- `ipad-zu-weihnachten_mit-stimmen_ohne-musik.mp4` (wenn in TikTok ein eigener Sound darunter soll)
- `untertitel_mit-stimmen.srt`

Beide Videos dem Nutzer schicken. Die Videos und die Aufnahmen in `produktion/stimmen/roh/` einchecken (damit kein zweites Mal Guthaben nötig ist) und einen Pull Request anlegen. Dazu sagen:

- Beim Hochladen in TikTok den Schalter **„KI-generierter Inhalt“** einschalten, weil die Stimmen von einer KI sind.
- **Lizenz:** Der ElevenLabs-Gratistarif erlaubt nur nicht-kommerzielle Nutzung und verlangt „elevenlabs.io“ im Titel der Veröffentlichung. Kommerziell geht es ab dem Starter-Tarif, und zwar für Stimmen, die in diesem Tarif erzeugt wurden.

## Wer spricht was

| Zeile | Stimme | Text |
|---|---|---|
| Z1 | Timon | POV: Du hast ein iPad zu Weihnachten bekommen. |
| Z2 | Timon | Tag eins: Akku leer. |
| Z3 | Timon | Tag zwei: Vierzig Vorlagen geladen. |
| Z4 | Timon | Geschrieben: gar nichts. |
| Z5 | Timon | Tag drei: Deine Schrift? Zweite Klasse. |
| Z6 | Timon | Letzter Ferientag: Du schreibst jeden Buchstaben einmal in Ruhe. |
| Z7 | Zack | Gib mir den Text! |
| Z8 | Timon | Den Rest schreibt Zack. In deiner Schrift. |
| Z9 | Zack | Zack! |

Timon ist die Schüler-Stimme aus „Reihe vier“, Zack spricht mit „Barnaby Bunny“. Texte, Stimmen und Regieanweisungen stehen in `produktion/drehbuch.json` und lassen sich dort ändern. Danach gelten die neuen Texte für Stimme, Untertitel und Zeitplan. Ändert sich ein eingeblendetes Wort, auch `bild` in derselben Zeile anpassen.
