# TikTok „Deinehandschrift.com wird jetzt eure Website!“

Mitmach-Video für deinehandschrift.com im Novaire-Stil. Die Community soll eigene Ideen für die Website in die Kommentare schreiben. Die beste Idee bekommt ein eigenes Maskottchen auf der Website, und der Gewinner bestimmt, wie es aussieht.

Gebaut mit demselben Baukasten wie [`marketing/abstimmung-notizen-darkmode`](https://github.com/arthursideload-star/handschrift/tree/claude/serene-feynman-fbkhx4/marketing/abstimmung-notizen-darkmode) (Branch `claude/serene-feynman-fbkhx4`): `render/lib.js` (Novaire-Bausteine), Renderer, Kanalstimme „Jonas-Design 2“, Sounddesign und Mastering sind übernommen. Neu sind nur die Szenen, der Text und das Platzhalter-Maskottchen.

> Dieser Ordner wird **nicht** mit der Website ausgeliefert. `scripts/build-worker.mjs` packt nur die Dateien der App ein (Liste `SITE`). An der App selbst ist nichts geändert.

## Lieferumfang

| Datei | Inhalt |
|---|---|
| [`final/ihr-entwickelt-unsere-website_1080x1920.mp4`](final/ihr-entwickelt-unsere-website_1080x1920.mp4) | **Fertiges Video:** 27,4 s, 9:16, mit Stimme, Musik und Geräuschen |
| [`final/ihr-entwickelt-unsere-website_1080x1920_ohne-musik.mp4`](final/ihr-entwickelt-unsere-website_1080x1920_ohne-musik.mp4) | Gleiches Video nur mit Stimme und Geräuschen, z. B. für einen Sound aus der TikTok-Bibliothek |
| [`final/caption.txt`](final/caption.txt) | Beschreibung zum Einfügen in TikTok |
| [`final/untertitel.srt`](final/untertitel.srt) | Untertitel als SRT, aus den gemessenen Wortzeiten |
| [`final/cover.jpg`](final/cover.jpg) | Titelbild (Einstieg „deinehandschrift.com wird jetzt eure Website!“) |
| `produktion/` | Alles zum Neu-Erzeugen: Stimme, Ton, Renderer |

## Caption

> Deinehandschrift.com wird jetzt EURE Website 💡 Welche Funktion fehlt dir noch? Schreib deine Idee in die Kommentare! Die beste Idee bekommt ein eigenes Maskottchen auf der Website, und du bestimmst, wie es aussieht 🏆 #deinehandschrift #studytok #lernen #schule #handschrift #notizen #goodnotes #ideen #fyp

## Technische Daten (geprüft)

- **Länge:** 27,42 s (höchstens 30 s vorgegeben)
- **Video:** H.264 High, 1080 × 1920, 30 fps, yuv420p, `faststart`
- **Ton:** AAC 256 kbit/s, 48 kHz Stereo, −14,2 LUFS integriert, Spitze −1,7 dBFS
- **Stimme:** alle Takes per Fish-ASR geprüft, Wortfehlerrate 0,00 bei jedem gewählten Take. Im fertigen Mix liegt die Stimme im Median 12,4 dB über Musik und Geräuschen; die Geräusche werden unter der Stimme leiser gezogen. (Die ASR-Prüfung des fertigen Mixes, `check_mix.py`, ging diesmal nicht: Das Fish-Guthaben war nach den Aufnahmen aufgebraucht.)
- **Sichere Zonen:** Text und Bilder bleiben links von den TikTok-Knöpfen und über der Beschreibung (geprüft auf Kontaktbögen mit eingezeichneten Zonen, `render/frames.mjs`).
- **Synchron:** Jede Einblendung und jedes Geräusch hängt an einem Wort der Aufnahme (`produktion/render/data/vo.json`). Die Musik läuft mit 128 BPM; der Sticker „eure Website!“, die Enthüllung des Maskottchens und „ZACK!“ fallen auf Taktanfänge.

## Sprechertext

Stimme: Kanalstimme „Jonas-Design 2“ (Fish Audio, `drama-3`, Referenz in `produktion/audio/stimme_jonas-design-2.wav`), Tempo ×1,08.

| # | Teil | Gesprochen |
|---|---|---|
| 1 | Einstieg (Vorgabe, wörtlich) | Deinehandschrift.com wird jetzt eure Website! |
| 2 | Die Idee | Wir entwickeln sie ab jetzt mit euch weiter. Neue Funktionen haben wir schon im Kopf. Aber ihr dürft auch komplett eigene Ideen vorschlagen. Einfach in die Kommentare! |
| 3 | Lieblings-App | Gemeinsam machen wir sie zu eurer persönlichen Lieblings-App. |
| 4 | Der Preis | Und das Beste: Wer die beste Idee hat, bekommt ein eigenes Maskottchen auf unserer Website. Wie es aussieht, entscheidest du! |
| 5 | Aufruf | Also los: Schreibt eure Idee jetzt in die Kommentare! |

## Ablauf im Bild

| Zeit | Bild | Zack |
|---|---|---|
| 0,0–3,0 s | **Hook:** Adress-Pille mit Logo „deinehandschrift.com“, darunter steigt ein Handy mit der echten Startseite auf. „wird jetzt“ Wort für Wort, dann knallt der gelbe Sticker „eure Website!“ mit Ruck und Lichtblitz. | winkt |
| 3,0–5,3 s | „Wir entwickeln sie ab jetzt / mit **euch** weiter.“ Das App-Logo in der Mitte, rundherum ploppen acht Community-Avatare auf und schicken Lichtpunkte zur Website. | zeigt |
| 5,3–7,5 s | „Neue **Funktionen** haben wir schon im Kopf.“ Drei Karten: Ästhetische Notizen, Dark Mode (die Optionen aus dem letzten Abstimmungsvideo) und eine verschwommene „geheime“ Funktion. | zeigt |
| 7,5–10,5 s | „Aber ihr dürft auch / komplett eigene / **Ideen** vorschlagen!“ Leuchtende gestrichelte Karte mit Glühbirne, „Deine Idee …“ wird in Caveat getippt. | zeigt |
| 10,5–12,0 s | „Einfach in die **Kommentare!**“ Kommentarfeld tippt „Meine Idee: …“, Senden, zwei Kommentare mit Likes laufen ein. | zeigt |
| 12,0–15,2 s | „Gemeinsam machen wir sie zu eurer persönlichen“ – die Avatare fliegen in das App-Icon, rosa Sticker „Lieblings-App“, Herz-Abzeichen, aufsteigende Herzen. | Daumen hoch |
| 15,2–16,4 s | Bühne wird dunkel, Musik wird dünn: „Und das **Beste:**“ riesig in Gold. | staunt |
| 16,4–19,3 s | **Preis:** Lichtkegel auf ein Podest, eine Glühbirne (die Idee) bekommt bei „beste“ eine Krone. Bei „**Maskottchen**“ Goldblitz, Konfetti, Musik setzt voll ein: Die Glühbirne wird zum geheimnisvollen Maskottchen mit „?“ und Goldrand, Sticker „🏆 GEWINN!“. | staunt |
| 19,3–20,8 s | „auf unserer Website“: Das „?“-Maskottchen steht auf der echten Startseite im Handy, Notiz „deins!“ mit Pfeil. | staunt |
| 20,8–22,8 s | „Wie es aussieht, / entscheidest **du!**“ Ein Farb-Editor unter dem Podest: Fünf Tipps, das Maskottchen wechselt jedes Mal Farbe, Form und Zubehör (Antenne, Ohren, Krone, Hörner, Blatt). Schilder „Name“ und „Stil“. | staunt |
| 22,8–25,7 s | **Aufruf:** „Also los: / Schreibt eure **Idee** jetzt / in die **Kommentare!**“, große Sprechblase mit Tipp-Punkten, Schild „🏆 Gewinn: dein eigenes Maskottchen“, gelber Pfeil „hier!“ auf den Kommentar-Knopf von TikTok. | jubelt |
| 25,7–27,4 s | Endbild: Logo, deinehandschrift.com, „Eure **Idee.** Eure **App.**“, Schild „Beste Idee = eigenes Maskottchen“, Pfeil bleibt, dann der gelbe Stempel „ZACK!“ auf dem Taktschlag. | jubelt |

Untertitel: Wie bei Novaire ist der große Wort-für-Wort-Text selbst der Untertitel; jeder gesprochene Satz steht vollständig im Bild. Zusätzlich liegen alle Sätze in `final/untertitel.srt`.

## Stil (übernommen, nicht neu erfunden)

Novaire-Bühne aus dem Vorgängervideo: fast schwarzes Tintenblau `#090c17` mit weichem Licht in der Mitte, riesige Konturschrift dahinter („EURE“, „WIR“, „IDEEN“, „DEINE“, „IHR“, „APP“, „PREIS“, „DU“, „JETZT“), leises Karo-Raster, Wort für Wort aus der Unschärfe, ein leuchtendes Wort pro Satz, schräge Sticker, Glas-Karten, Lichtblitz und Lichtstreif als Schnitt. Farben der App: Zack-Blau `#2b4acb` / `#7b93ff`, Gelb `#f5c542` (hier als Gold für den Preis), Rosa `#f4a3a8`, Lila für „Funktionen“. Inter Display fett, Caveat für Handgeschriebenes.

## Das Maskottchen im Video

- **Zack** (nur Zack, keine Nebenfiguren) steht unten links außerhalb der TikTok-Bedienung, eine Pose pro Teil, am Ende „ZACK!“ – wie in `MASKOTTCHEN.md`.
- **Das Gewinner-Maskottchen** ist bewusst ein **Platzhalter**: zuerst ein dunkles „?“ mit Goldrand, im Editor fünf Beispiel-Looks. Es ist keine neue feste Figur und weder Karo noch Gummi. Gezeichnet in derselben Machart wie Zack (flach, dunkle Kontur, weiße Augen, weiße Handschuhe), Farben aus der App-Palette. Code: `mascot()` in `produktion/render/scenes.js`.

## Vor dem Posten

1. **Gewinnspiel-Regeln:** Es ist ein Wettbewerb mit Preis. Bitte in einem angehefteten Kommentar kurz nennen: bis wann Ideen zählen, wer auswählt (ihr), wie der Gewinner benachrichtigt wird (Antwort auf den Kommentar), und dass TikTok nichts damit zu tun hat. Da viele Zuschauer Schüler sind: keine persönlichen Daten öffentlich abfragen.
2. **Versprechen halten:** Das Video verspricht ein eigenes Maskottchen auf der Website, dessen Aussehen der Gewinner bestimmt. Vor dem Posten klären, wo es auf der Seite stehen soll (z. B. neben Zack auf der Startseite).
3. **KI-Stimme:** Beim Hochladen den Schalter „KI-generierter Inhalt“ einschalten. Für bezahlte Werbung die Fish-Audio-Bedingungen zur kommerziellen Nutzung prüfen.
4. **Musik und Geräusche** sind komplett selbst synthetisiert (`produktion/audio/sound.py`, keine Samples, keine Lizenzfragen).
5. **Echte Aufnahmen:** Die Handy-Bildschirme zeigen die echte Startseite (aus dem Vorgängervideo, App-Version 77). Die Karten „Ästhetische Notizen“ und „Dark Mode“ sind die Ideen aus dem letzten Abstimmungsvideo, die Kommentare im Video sind nur angedeutet (graue Balken, keine erfundenen Texte).

## Neu erzeugen

Voraussetzungen: Node mit Playwright (Chromium), ffmpeg, Python 3 mit `numpy scipy soundfile msgpack`, Systemschrift **Inter Display** und **Noto Color Emoji**. Caveat, Logo und Zack kommen direkt aus dem Repo.

```bash
cd marketing/ihr-entwickelt-unsere-website/produktion
# 1) Stimme (nur nötig, wenn sich der Text ändert): Takes je Teil, Wortzeiten, Zusammenschnitt
python3 audio/gen_vo.py && python3 audio/asr_vo.py && python3 audio/prep_vo.py
# 2) Ton, Bild, Untertitel und Titelbild → ../final
bash build.sh
```

Im Repo liegen nur die fünf gewählten Takes (`audio/vo/p1_t3.wav` …) und die ASR-Ergebnisse aller Takes. Einzelne Zeitpunkte prüfen: `node render/frames.mjs check.jpg 2.6 19.2 22.3` erzeugt einen Kontaktbogen mit eingezeichneten TikTok-Zonen.
