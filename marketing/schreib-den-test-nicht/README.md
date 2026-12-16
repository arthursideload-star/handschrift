# TikTok „Schreib den Test nicht – Teil 1“

Animierte POV-Geschichte (Ich-Perspektive) im Stil der Storytime-TikToks: Eine Klasse schreibt eine „Prüfung“, deren Fragen Familiengeheimnisse abfragen. **Zack** ersetzt das Handy der Vorlage: Leo hält ihn in der linken Hand, Zack schreibt ihm die Regeln aufs Blatt und spricht nur dreimal, jedes Mal überraschend.

> Dieser Ordner wird **nicht** mit der Website ausgeliefert (`scripts/build-worker.mjs` packt nur die App-Dateien, Liste `SITE`). An der App ist nichts geändert, ein Deploy ist nicht nötig.

## Lieferumfang

| Datei | Inhalt |
|---|---|
| [`final/schreib-den-test-nicht-teil-1_1080x1920.mp4`](final/schreib-den-test-nicht-teil-1_1080x1920.mp4) | **Fertiges Video:** 59,9 s, 9:16, Stimmen, Geräusche, Musik |
| [`final/schreib-den-test-nicht-teil-1_1080x1920_ohne-musik.mp4`](final/schreib-den-test-nicht-teil-1_1080x1920_ohne-musik.mp4) | Gleiches Video ohne Musik (für einen Sound aus der TikTok-Bibliothek) |
| [`final/untertitel.srt`](final/untertitel.srt) | Untertitel mit Sprecher, aus dem Zeitplan |
| [`final/caption.txt`](final/caption.txt) | Beschreibung zum Einfügen |
| [`final/cover.jpg`](final/cover.jpg) | Titelbild |
| `produktion/` | Alles zum Neu-Erzeugen |

## Vorlage und Umsetzung

Vorlage: das vorgegebene Referenz-TikTok (<https://vm.tiktok.com/ZGd4v9pkw/>, „POV: In der Prüfung steht „Wie lautet Mamas Handy-PIN?“ 😳 (Teil 1)“, 181 s). Übernommen sind Ausgangslage, Reihenfolge der Ereignisse, Ich-Perspektive, Schnittmuster (Blick nach vorn, auf den Tisch, zum Freund, aus dem Fenster), die fünf Regeln als Einblendung und der Cliffhanger mit Frage an die Zuschauer. **Eigen** sind alle Dialoge, Namen, Figuren, Bilder und Stimmen. Die 181 s sind auf 60 s verdichtet: Jede Szene der Vorlage kommt vor, Nebensätze sind weggelassen.

| Zeit | Szene (wie in der Vorlage) | Zack |
|---|---|---|
| 0–2,7 s | Titel „Schreib den Test nicht – Teil 1“. Frau Brandt: „Ihr habt dreißig Minuten. Niemand verlässt den Raum.“ | schläft (sieht aus wie ein normaler Stift) |
| 2,7–8,2 s | Blick aufs Blatt: Fragen nach Vater, Mutter, Handy-PIN, Ersatzschlüssel. Leo: „Das ist kein Mathe-Test.“ Emil: „Was sind das für Fragen?“ | öffnet die Augen: **„Psst. Nicht erschrecken.“** |
| 8,2–12,3 s | **Regel 1** „Beantworte KEINE Frage ehrlich.“ Emil: „Wer hat das geschrieben?“ Frau Brandt: „Ruhe! Beantwortet alle Fragen.“ | schreibt |
| 12,3–17,5 s | **Regel 2** „Pass auf, wer zuerst fertig ist.“ Noah gibt ab, Herr Voss holt ihn: „Fertig, Noah? Mitkommen.“ | erschrickt |
| 17,5–20,2 s | Fenster: Noah wird in einen Lieferwagen gebracht, Leo klopft: „Noah! Noah!“ **Regel 3** „…nur in EINEM Raum. In DEINEM.“ – drüben ganz normaler Unterricht | schreibt |
| 20,2–25,7 s | „Leo. Abgeben.“ – „Frau Brandt, ihm ist schlecht!“ – „Herr Voss. Krankenzimmer, die zwei.“ | schaut weg |
| 25,7–30,5 s | Flur: „Das Krankenzimmer ist da lang.“ – „Planänderung.“ **Regel 4** „Voss arbeitet NICHT an dieser Schule.“ Flucht | **„Lauf!“** |
| 30,5–36,4 s | Tür der Schulleitung: „Herr Hahn! Machen Sie auf!“ Herr Hahn liest das Blatt: „Mein Gott … die haben zu früh angefangen.“ – „Zu früh?!“ | staunt |
| 36,4–39,0 s | Bildschirm: Elternkartei der 9B, „Abholung 11:30 · Kleinbus“. „Das sind unsere Familien.“ **Regel 5** „Dein Vater hat das herausgefunden. Darum bist du in dieser Klasse.“ | schreibt |
| 39,0–44,8 s | „Mein Vater ist seit zwei Jahren tot.“ – „Hat man dir das erzählt? Dein Vater lebt. Und du bringst mich zu ihm.“ | schaut weg |
| 44,8–46,8 s | Herr Voss packt Emil: „Geh, Leo! Hol die Polizei!“ | erschrickt |
| 46,8–54,6 s | „Lassen Sie alle frei. Dann finde ich meinen Vater.“ – „Ich hab seine Nummer nicht.“ – **„Nein? Und wer, glaubst du, schreibt dir die ganze Zeit?“** Blick nach unten auf Zack: Er schaut ertappt hoch. | Cliffhanger |
| 54,6–59,9 s | Schlussbild: „8. Was würdest du tun? ☐ Papa finden (Emil retten) ODER ☐ Schweigen (Papa schützen) – Schreib’s in die Kommentare!“, danach der Zettel: „Übrigens: Bei jeweils 100 neuen Nutzern auf deinehandschrift.com kommt eine neue Folge! …“ | **„Du entscheidest. Zack, zack.“** |

Der Community-Hinweis steht bewusst nur als kleiner P.S.-Zettel (handgeschrieben, Website gelb markiert) nach dem letzten Satz; er wird nicht gesprochen, damit das Ende wie das Ende der Geschichte wirkt. Es zählen **neue Nutzer** der Website, nicht Follower.

## Figuren und Stimmen

Alle Stimmen sind synthetisch (Fish Audio, kostenloses Modell `s2.1-pro-free`; das ElevenLabs- und das bezahlte Fish-Kontingent waren leer). Keine Stimme ahmt eine echte Person nach: Fish-Official-Stimmen (per Voice Design erzeugt) und für Zack die Zack-Stimme aus dem Werbevideo (Take c33, Branch `claude/busy-volta-jv5in5`) als Referenz.

| Figur | Aussehen | Stimme |
|---|---|---|
| Leo (Kamera) | nur Hände, weinroter Pulli | Nico, Tonhöhe ×1,12 (jünger) |
| Emil, sein Freund | dunkle Locken, oranger Hoodie | Lukas, ×1,14 |
| Noah | rote Haare, grauer Hoodie | Leon, ×1,16 |
| Frau Brandt, Aufsicht | graue Haare mit Dutt, Brille, petrolfarbene Strickjacke | Amelie |
| Herr Voss | schwarzer Anzug, Sonnenbrille, Ausweis „AUFSICHT“ | Stefan, ×0,9 |
| Herr Hahn, Schulleiter | Glatze, weißer Haarkranz, Schnurrbart, Weste, weinrote Krawatte | Markus |
| Zack | unverändert aus `js/zack-rig.js` (Posen `zeigen`, `staunen`; Gesichter u. a. `benommen`, `staunen`, `offen`, `konzentriert`, `wegschauen`, `oops`) | Zack-Stimme (Werbevideo) |

Regeln aus `MASKOTTCHEN.md`: nur Zack, keine Nebenfiguren; Zack immer unten links; Untertitel fett, groß, weiß mit Kontur, das gesprochene Wort gelb; das Video endet mit „Zack“.

## Prüfungen

- **Länge/Format:** 59,9 s, 1080 × 1920, 30 fps, H.264 High, AAC 48 kHz.
- **Stimmen:** Jede Zeile von Whisper (medium) gegen das Drehbuch geprüft, pro Zeile der sicherere von zwei Takes (`produktion/audio/auswahl.json`, Ergebnisse in `audio/takes/asr.jsonl`). Abweichungen nur bei „Psst“ (Flüstern, wird nicht transkribiert) und „die 2“ statt „die zwei“.
- **Fertige Tonspur:** Whisper (medium) auf dem fertigen Mix: alle 27 Sätze in der richtigen Reihenfolge erkannt (Wortübereinstimmung 96 %; Abweichungen: „30“ statt „dreißig“, einmal „nur“ statt „Noah“ – im Ausschnitt allein richtig erkannt – und eine erfundene Zeile in der Stille am Ende, typisch für Whisper). Lautheit −13,8 LUFS, True Peak −1,5 dBFS, LRA 5,4 LU.
- **Schlüsselsatz:** „…schreibt **dir** die ganze Zeit?“ wird ohne rubberband gestreckt (`ATEMPO` in `prep_vo.py`), weil rubberband das „d“ verschluckte („schreibt ihr“).
- **Bild:** Kontaktbögen an allen Szenenwechseln geprüft; Texte und Zack außerhalb der TikTok-Knöpfe (rechts) und über der Beschreibung.

## Neu erzeugen

Voraussetzungen: Node mit Playwright (Chromium), ffmpeg (mit rubberband), Python 3 mit `numpy scipy soundfile msgpack faster-whisper`. Neue Stimmen brauchen einen Fish-Audio-Schlüssel in `FISH_API_KEY` (nie committen); für Bild und Ton reicht `build.sh`.

```bash
cd marketing/schreib-den-test-nicht/produktion
# Stimmen (nur bei geändertem Text): Takes → Whisper → Auswahl → Schnitt/Tonhöhe/Tempo
python3 audio/gen_vo.py
python3 audio/asr.py --model medium --words audio/takes/*.wav > audio/takes/asr.jsonl
python3 audio/pick.py && python3 audio/prep_vo.py
# Bild, Ton, Untertitel, Export → ../final
bash build.sh
```

Standbilder zum Prüfen: `node render/render.mjs --standbild 3.5,12,40` (→ `out/standbilder/`). Der Zeitplan steht in `render/stage.js` (`buildTimeline`), die Szenen in `render/scenes.js`, Figuren und Blatt in `render/lib.js`.

## Vor dem Posten

1. **KI-Stimmen:** in TikTok „KI-generierter Inhalt“ einschalten.
2. **Vorlage:** Die Handlung folgt eng einem fremden TikTok (eigene Dialoge, Figuren und Bilder). Bitte selbst einschätzen, ob das so veröffentlicht werden soll.
3. **Versprechen:** Der Zettel kündigt pro 100 neue Nutzer eine neue Folge an – Teil 2 einplanen.
4. **Musik und Geräusche** sind selbst synthetisiert (`produktion/audio/mix.py`), ohne Samples.
