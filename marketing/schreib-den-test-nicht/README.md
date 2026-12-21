# TikTok „Schreib den Test nicht – Teil 1“

Animierte POV-Geschichte (Ich-Perspektive) im Stil der Storytime-TikToks, als 3D-Trickfilm: Eine Klasse schreibt eine „Prüfung“, deren Fragen Familiengeheimnisse abfragen. **Zack** ersetzt das Handy der Vorlage. Leo hält ihn in der linken Hand, Zack schreibt ihm die Regeln aufs Blatt und spricht nur dreimal, jedes Mal überraschend.

> Dieser Ordner wird **nicht** mit der Website ausgeliefert (`scripts/build-worker.mjs` packt nur die App-Dateien, Liste `SITE`). An der App ist nichts geändert, ein Deploy ist nicht nötig.

## Lieferumfang

| Datei | Inhalt |
|---|---|
| [`final/schreib-den-test-nicht-teil-1_1080x1920.mp4`](final/schreib-den-test-nicht-teil-1_1080x1920.mp4) | **Fertiges Video:** 100 s, 9:16, Stimmen, Geräusche, Musik |
| [`final/untertitel.srt`](final/untertitel.srt) | Untertitel mit Sprecher, aus dem Zeitplan |
| [`final/caption.txt`](final/caption.txt) | Beschreibung zum Einfügen |
| [`final/cover.jpg`](final/cover.jpg) | Titelbild |
| `produktion/` | Alles zum Neu-Erzeugen |

## Fassung 3: neue Stimmen

Alle Menschen sprechen mit neuen Stimmen aus **Qwen3-TTS**. Das Modell ist frei (Apache 2.0) und läuft kostenlos auf der eigenen CPU.

- **Eigene Stimme je Figur:** Jede Stimme ist einmal aus einer Beschreibung entworfen (Alter, Klang, Haltung) und liegt als kurze Referenz in `produktion/audio/stimmen/`. Alle Sätze der Figur werden mit dieser Referenz gesprochen (Stimmklon). So bleibt jede Stimme über das ganze Video gleich.
- **Jugendliche klingen jung:** Leo, Emil und Noah haben jetzt Jungenstimmen statt erwachsener Sprecherstimmen. Flüstern hat eine eigene Flüsterstimme derselben Figur.
- **Natürliches Sprechen:** Es gibt keine Zeitdehnung mehr, die Pausen sind die des Modells. Gefühle entstehen aus dem Text und der Referenz und kippen nicht ins Kreischen. Das Video ist dadurch 100 s lang statt 94,9 s.
- **Auswahl der Takes:** Je Satz gibt es 4 Takes. Gewählt wird der natürlichste Take (UTMOS) unter denen, die Whisper wörtlich richtig erkennt.
- **Tonbearbeitung:** Jeder Satz hat dieselbe Lautheit (ITU-R BS.1770): Flüstern 3 dB leiser, Rufen 1,5 dB lauter. Aus Leos tonlosem Flüstern ist das Rumpeln unter 160 Hz entfernt. Geflüsterte Sätze bekommen weniger Raumhall, weil sie direkt neben Leo gesprochen werden.
- **Zack** behält seine Stimme aus dem Werbevideo.

## Fassung 2

Fassung 1 (60 s, flache 2D-Bühne) ist ersetzt. Neu sind:

- **3D-Trickfilm** statt Bildern: three.js mit Toon-Schattierung, Konturen, Weitwinkel-Verzeichnung, Bewegungsunschärfe und Filmkorn. Echte Räume (Klassenzimmer mit Blick auf Parkplatz und Nachbargebäude, Flur, Büro der Schulleitung), Figuren mit Skelett, Gehen und Rennen, Greifen, Lippen, Blicken und Gesichtsausdrücken. Die Kamera ist Leos Kopf.
- **Spannendere Handlung, näher an der Vorlage:** Entführung durchs Fenster, abgeschlossene Türen, Herr Voss mit Pistole, Flucht durch den Flur, der Schulleiter als Drahtzieher, Voss packt Emil.
- **Natürlichere Stimmen:** Fish-Official-Stimmen ohne Tonhöhenverschiebung (Fassung 1 hatte Stimmen künstlich hochgepitcht), Tempo nur leicht per `atempo`, natürliche Pausen. Raumklang je Ort: Klassenzimmer, halliger Flur, trockenes Büro mit Teppich.
- **Zack** bleibt die flache 2D-Figur aus `js/zack-rig.js`. Er liegt in Leos 3D-Hand, die mit fester Brennweite gezeichnet wird, damit sie bei Zooms nicht wächst.

## Vorlage und Umsetzung

Vorlage: das vorgegebene Referenz-TikTok (<https://vm.tiktok.com/ZGd4v9pkw/>, „POV: In der Prüfung steht „Wie lautet Mamas Handy-PIN?“ 😳 (Teil 1)“, 181 s). Übernommen sind:

- die Ausgangslage und die Reihenfolge der Ereignisse
- die Ich-Perspektive und das Schnittmuster: Blick nach vorn, auf das Blatt, zum Freund, aus dem Fenster
- die fünf Regeln als Einblendung und der Cliffhanger mit der Frage an die Zuschauer

**Eigen** sind alle Dialoge, Namen, Figuren, Bilder und Stimmen.

| Zeit | Szene | Zack |
|---|---|---|
| 0–3,6 s | Titel. Frau Brandt: „Ihr habt dreißig Minuten. Und niemand verlässt diesen Raum.“ Herr Voss schließt die Tür ab. | schläft (wie ein normaler Stift) |
| 3,6–10,1 s | Blick aufs Blatt: Fragen nach Vater, Abholung, Ersatzschlüssel, Mutter allein zu Hause, Handy-PIN. Leo: „Frau Brandt … das ist kein Mathetest.“ Emil: „Was sind das für Fragen?“ | wacht auf: **„Psst. Nicht erschrecken.“** |
| 10,1–16,5 s | **Regel 1** „Beantworte KEINE Frage ehrlich.“ Leo: „Emil! Schau dir das an.“ Emil: „Hat sich dein Stift gerade bewegt?“ Frau Brandt: „Ruhe! Keine Gespräche!“ | schreibt, schaut unschuldig weg |
| 16,5–24,4 s | **Regel 2** „Pass auf, wer zuerst fertig ist.“ Noah: „Fertig!“ Herr Voss: „Fertig, Noah? Dann komm mit.“ Beide gehen hinaus. Emil: „Wohin bringt der ihn?“ | schreibt, staunt |
| 24,4–29,1 s | Leo springt ans Fenster: Unten schiebt Voss Noah in einen Transporter. Leo hämmert gegen die Scheibe: „Noah! Noah!“ Frau Brandt: „Leo! Setz dich sofort hin!“ | staunt |
| 29,1–33,6 s | **Regel 3** „Diese Prüfung gibt es nur in EINEM Raum. In DEINEM.“ Zoom auf das Gebäude gegenüber. Emil: „Leo … drüben haben die ganz normal Unterricht.“ | schreibt, denkt nach |
| 33,6–45,5 s | „Leo. Gib deinen Test ab.“ – „Ich … bin noch nicht fertig.“ – „Du hast keine einzige Frage beantwortet.“ Emil: „Frau Brandt! Ihm ist schlecht!“ – „Herr Voss. Bringen Sie die beiden ins Krankenzimmer.“ | schaut weg |
| 45,5–50,4 s | Flur: „Das Krankenzimmer ist da hinten.“ Voss dreht sich um, zieht eine Pistole und sagt erst dann: „Planänderung.“ **Regel 4** „Voss arbeitet NICHT an dieser Schule.“ | **„Lauf!“** |
| 50,4–59,6 s | Flucht zur Schulleitung, Voss: „Stehen bleiben!“ – „Herr Hahn! Machen Sie auf!“ Herr Hahn: „Was ist denn hier los?“ Emil: „Die entführen unsere Mitschüler!“ – „Lesen Sie die Fragen!“ | rennt mit, staunt |
| 59,6–67,9 s | Hahn liest: „Mein Gott … die haben zu früh angefangen.“ – „Zu früh?!“ Sein Bildschirm: Elternkartei Klasse 10B, Leo als „GESUCHT“, „Abholung 11:30 Uhr, Kleinbus, Hinterhof“. Emil: „Leo … sein Bildschirm.“ – „Das sind unsere Familien.“ Voss schließt die Bürotür ab. | späht |
| 67,9–79,0 s | Hahn: „Das hättet ihr nicht sehen sollen.“ **Regel 5** „Dein Vater hat das herausgefunden. Darum bist du in dieser Klasse.“ – „Mein Vater ist seit zwei Jahren tot!“ – „Hat man dir das erzählt? Dein Vater lebt. Und du bringst mich zu ihm.“ | staunt, schreibt |
| 79,0–89,0 s | Voss packt Emil: „Lauf, Leo! Hol die Polizei!“ – „Ich lass dich nicht hier!“ Hahn: „Dann ruf deinen Vater an. Und dein Freund darf gehen.“ – „Ich hab nicht mal seine Nummer!“ | erschrickt |
| 89,0–93,8 s | Hahn: **„Nein? Und wer, glaubst du, schreibt dir die ganze Zeit?“** Blick nach unten auf Zack. | schaut weg, fühlt sich ertappt, grinst (Cliffhanger) |
| 93,8–100 s | Schlussbild: „6. Was würdest du tun? ☐ Papa anrufen (Emil retten) ODER ☐ Nicht anrufen (Papa schützen) – Schreib’s in die Kommentare!“ Danach der Zettel: „Übrigens: Bei jeweils 100 neuen Nutzern auf deinehandschrift.com kommt eine neue Folge! …“, zum Schluss „ZACK!“ | **„Du entscheidest. Zack!“**, zwinkert |

Der Community-Hinweis steht bewusst nur als kleiner P.S.-Zettel nach dem letzten Satz: handgeschrieben, die Website gelb markiert. Er wird nicht gesprochen, damit das Ende wie das Ende der Geschichte wirkt. Es zählen **neue Nutzer** der Website, nicht Follower.

**Waffe:** Die Pistole ist eine kantige, rundliche Comic-Form. Sie wird gezogen und zeigt nach unten auf den Boden. Es fällt kein Schuss, niemand wird verletzt, es gibt kein Blut und keinen Schussknall (nur das Klicken beim Ziehen).

## Figuren und Stimmen

Alle Stimmen sind synthetisch. Die Menschen spricht Qwen3-TTS (Base-Modell 1.7B, Stimmklon) mit Stimmen, die per Qwen3-TTS-VoiceDesign aus einer Beschreibung entworfen sind; die Beschreibungen stehen in `produktion/drehbuch.json`. Zack spricht wie bisher mit der Zack-Stimme aus dem Werbevideo (Fish Audio, `s2.1-pro-free`). Keine Stimme ahmt eine echte Person nach, die Tonhöhe ist nicht verändert.

| Figur | Aussehen | Stimme |
|---|---|---|
| Leo (Kamera) | nur Hände, weinroter Pulli | 16-jähriger Junge, heller Tenor, angespannt (eigene Flüsterstimme) |
| Emil, sein Freund | dunkle Locken, oranger Hoodie | 16-jähriger Junge, heller als Leo (eigene Flüsterstimme) |
| Noah | rote Haare, grauer Hoodie | 15-jähriger Junge, weich, entspannt |
| Frau Brandt, Aufsicht | graue Haare mit Dutt, Brille, petrolfarbene Strickjacke | Frau um 60, tief, leicht rau, streng |
| Herr Voss | schwarzer Anzug, Sonnenbrille, Ausweis | Mann um 45, tiefer Bariton, leise und kalt |
| Herr Hahn, Schulleiter | Glatze, weißer Haarkranz, Schnurrbart, Brille, Weste, weinrote Krawatte | Mann um 65, warmer, rauer Bariton, unheimlich ruhig |
| Zack | unverändert aus `js/zack-rig.js` (Posen und Gesichter des Rigs) | Zack-Stimme (Werbevideo, Take c33) |

Regeln aus `MASKOTTCHEN.md`:

- nur Zack, keine Nebenfiguren
- Zack immer unten links
- Untertitel fett, groß, weiß mit Kontur, das gesprochene Wort gelb
- das Video endet mit „ZACK!“

## Prüfungen

Ergebnisse der Prüfung am fertigen Video stehen im Pull Request.

- **Bild:** Standbilder und Kontaktbögen jeder Szene, vor allem an Schnitten, Zooms und Übergaben. Geprüft wurde:
  - Lesbarkeit von Blatt, Bildschirm und Schlusskarte
  - Größe von Leos Hand bei Zooms
  - Figuren außerhalb der Kamera, keine Wände in der Kamera
  - Untertitel über keinem Gesicht und über keinem Text
  - Texte und Zack außerhalb der TikTok-Knöpfe (rechts) und über der Beschreibung
- **Bewegung:** Arme, Hände, Blicke und Gesichtsausdrücke werden überblendet, keine Sprünge. Ein Blatt wird von Hand zu Hand übergeben.
  - Kopfdrehungen gleiten über etwa 0,35 s (`softLook`), Gesichtsausdrücke über 0,3 s (`moodMix`), Armwechsel über `blendArm`.
  - Sprungsuche am fertigen Video: Bild für Bild die Änderung je Bildzelle; jede auffällige Stelle als Bildfolge angesehen.
  - Türen: Herr Hahn steht beim Öffnen außerhalb des Türblatts und tritt dann vor; Leos Faust hebt sich zur Tür und sinkt danach wieder.
- **Stimmen:**
  - Whisper erkennt jeden gewählten Take wörtlich.
  - Natürlichkeit je Take per UTMOS.
  - Lautheit und Spitzenpegel je Satz; Knackser-Suche.
  - Tonhöhe je Figur passend zu Alter und Geschlecht.
  - Sprechererkennung (Resemblyzer): Jeder Satz klingt nach seiner Figur, Leo und Emil sind unterscheidbar.
  - Am fertigen Ton: Whisper über die ganze Mischung, Lautheit −14 LUFS.

## Neu erzeugen

Voraussetzungen:

- Node 22 mit Playwright (Chromium; WebGL läuft über SwiftShader, keine Grafikkarte nötig)
- three.js: `npm ci` in `produktion/`
- ffmpeg
- Python 3 mit `numpy scipy soundfile msgpack faster-whisper onnxruntime huggingface_hub`
- nur für neue Stimmen: `pip install qwen-tts torch` (CPU genügt; die Modelle laden beim ersten Lauf, etwa 9 GB)

Für Bild und Ton reicht `build.sh`. Nur neue Zack-Sätze brauchen einen Fish-Audio-Schlüssel in `FISH_API_KEY` (nie committen).

```bash
cd marketing/schreib-den-test-nicht/produktion
npm ci
# Stimmen (nur bei geändertem Text): Takes → Whisper → Auswahl → Schnitt
python3 audio/gen_vo_qwen.py      # alle Figuren außer Zack (ca. 20 min auf 4 Kernen)
python3 audio/gen_vo.py           # nur Zack (Fish Audio)
python3 audio/asr.py --model medium --words audio/takes/*.wav > audio/takes/asr.jsonl
python3 audio/pick.py && python3 audio/prep_vo.py
# Bild (4 Teile parallel, ca. 15 min auf 4 Kernen), Ton, Untertitel, Export → ../final
./build.sh
```

Zum Prüfen:

- Standbilder: `node render3d/render.mjs --standbild 3.5,40,62.8 --klein` (→ `out/standbilder/`)
- Zeitplan: `node render3d/render.mjs --zeitplan`
- Ausschnitt: `node render3d/render.mjs --von 45 --bis 50` (→ `out/teil.mp4`)

Wo was steht:

- Zeitplan aus den gemessenen Sprachlängen: `render3d/main.js` (`buildTimeline`)
- Kamera: `classView`, `hallView`
- Figuren-Regie: `updateClass`, `updateHall`
- Figuren: `render3d/people.js`
- Räume: `render3d/sets.js`
- Einblendungen (Untertitel, Regeln, Schlusskarte): `render3d/overlay.js`
- Ton: `audio/mix.py`

## Vor dem Posten

1. **KI-Stimmen:** in TikTok „KI-generierter Inhalt“ einschalten.
2. **Vorlage:** Die Handlung folgt eng einem fremden TikTok (eigene Dialoge, Figuren und Bilder). Bitte selbst einschätzen, ob das so veröffentlicht werden soll.
3. **Waffe:** Die Comic-Pistole wird nur gezeigt, nie benutzt. Fiktive Darstellungen sind nach den TikTok-Richtlinien erlaubt, TikTok kann solche Videos aber seltener auf „Für dich“ zeigen, besonders jüngeren Nutzern.
4. **Versprechen:** Der Zettel kündigt pro 100 neue Nutzer eine neue Folge an. Teil 2 einplanen.
5. **Musik und Geräusche** sind selbst synthetisiert (`produktion/audio/mix.py`), ohne Samples.
