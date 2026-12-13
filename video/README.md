# TikTok „Sonntag, 21:47“

Ein Video (9:16, 1080 × 1920, 47,5 s, 30 Bilder/s), das alle Funktionen der App zeigt. Rahmen: eine
handgeschriebene Liste „Bis morgen:“ mit sieben Hausaufgaben. Zack hakt sie eine nach der anderen ab,
jede Aufgabe zeigt eine Funktion, und die Uhr läuft von 21:47 bis 22:03.

| Zeit | Szene | Zacks Satz (Pose) |
| --- | --- | --- |
| 0,0 | Einstieg: Liste, „7 Hausaufgaben. Alle handschriftlich. 😐“ | „Gib mir die Liste.“ (spähen) |
| 3,0 | Vorher, einmal: Buchstaben zeichnen, Fortschritt, Schreibschrift | „Einmal deine Buchstaben, dann schreib ich.“ (zeigen) |
| 7,0 | 1/7 Aufsatz: Text aus ChatGPT, ohne Sternchen, kariert, Füller, unordentlich | „Text rein, zack, Handschrift raus.“ (dash) |
| 12,2 | 2/7 Mindmap (bunt) | „Stichpunkte rein, Mindmap raus.“ (zeigen) |
| 16,2 | 3/7 Zeitstrahl: waagerecht, dann senkrecht | „Jahreszahlen rein, Zeitstrahl raus.“ (dash) |
| 20,2 | 4/7 Vokabeln: Tabelle aus ChatGPT, Kopfzeile doppelt unterstrichen | „Auch Tabellen, direkt aus ChatGPT.“ (zeigen) |
| 24,2 | 5/7 Arbeitsblatt: Antworten in Lücken, Kästchen, Linien; eine Antwort verschieben | „Jede Antwort landet in ihrem Feld.“ (hero) |
| 30,4 | 6/7 Tafelbild: Foto, Ecken, Erkennung auf dem Gerät, Handschrift | „Foto rein, ich schreib’s ab.“ (zeigen) |
| 36,4 | 7/7 GoodNotes: Export, ein Wort wird wegradiert | „Radierbar, jeder Strich einzeln.“ (hero) |
| 41,4 | Auflösung: sieben Haken, 22:03, „16 Minuten. Noch Zeit für ’ne Folge.“ | „Zack, fertig.“ (cool) |
| 45,2 | Abspann: „ZACK!“, Handschrift · kostenlos im Browser · kein Abo | – (jubeln, Konfetti) |

## Erzeugen

```sh
node video/aufnahme.mjs      # echte App im Browser aufnehmen (Playwright, Testkonto, etwa 3 Minuten)
node video/render.mjs        # Ton erzeugen, jedes Bild zeichnen → video/out/tiktok-sonntag-2147.mp4
```

- `node video/aufnahme.mjs tafel arbeitsblatt` nimmt nur diese Szenen neu auf (`schrift`, `liste`, `aufsatz`,
  `mindmap`, `zeitstrahl`, `vokabeln`, `arbeitsblatt`, `tafel`).
- `node video/render.mjs --bilder 0,12.5,30` speichert nur Standbilder (`video/out/bilder/`),
  `--von 24 --bis 31` nur ein Stück.
- `node video/ton/ton.mjs` erzeugt nur den Ton (`video/out/ton.wav`).
- Bühne im Browser ansehen: `node scripts/dev-server.mjs 4200`, dann
  `http://localhost:4200/video/buehne/index.html?t=12.5` (Standbild) oder `?spielen` (abspielen, ohne Ton).

Gebraucht werden Node, Playwright mit Chromium und ffmpeg mit libx264. Für die Tafel-Szene müssen die
Modelle der Texterkennung in `models/` liegen (nicht im Repository). Alles Erzeugte landet in `video/out/`
und wird nicht eingecheckt.

## Wie es gebaut ist

- **Aufnahme** (`aufnahme.mjs`): bedient die echte App wie ein Mensch (Tippen, Einfügen, Zeichnen mit der
  Maus, Foto hochladen, Antwort verschieben) mit dem Testkonto aus `tests/fake-supabase.js`. Nichts geht an die
  echte Datenbank. Gespeichert werden Bildschirmfotos der App und die Seiten so, wie die App sie berechnet
  (Papier, Stift, Striche). Strichstärke 0,5 mm (eine Voreinstellung der App), damit die Schrift auf dem Handy
  lesbar ist.
- **Bühne** (`buehne/`): setzt jedes Bild aus den Aufnahmen zusammen. Die Seiten zeichnet der Zeichner der App
  (`js/render.js`) selbst, Strich für Strich. Jedes Bild ist eine reine Funktion der Zeit (`window.zeige(t)`),
  ohne eigene Uhr, damit beim Rendern jedes Bild genau gleich herauskommt.
- **Zeitplan** (`buehne/zeitplan.mjs`): alle Zeiten an einer Stelle (Szenen, Abläufe, Sätze, Haken,
  Übergänge, Geräusche). Bühne und Ton lesen beide daraus.
- **Ton** (`ton/ton.mjs`): alle Geräusche werden berechnet (Stift auf Papier, Wischen, Haken als Tonleiter,
  Tippen, Auslöser, Radieren, Glocke, „ZACK!“-Schlag). Keine fremden Aufnahmen, gleicher Ton bei jedem Lauf.
  Ohne Musik und ohne Stimme.
- **Inhalte** (`inhalte/`): Texte der Szenen, die selbst gebaute Tafel (`tafel.html`, wird fotografiert) und
  das Arbeitsblatt (`arbeitsblatt.html`, wird zum PDF).
- **Schrift** (`schrift/`): Ersatz-Handschrift aus zwei freien Strichschriften (EMS Felix, SIL Open Font
  License; Hershey Script 1, Hershey-Lizenz; Lizenzen stehen in den SVG-Dateien), bis echte Buchstaben da sind.

## Ehrlich bleiben

- Alle Bilder der App sind echte Aufnahmen im Browser, nichts ist nachgebaut. Die Erkennung der Tafel läuft
  wirklich auf dem Gerät und hat alle sechs Zeilen ohne unsichere Stelle erkannt.
- Die GoodNotes-Szene ist nachgestellt: Das Radieren läuft in der Vorschau der App, die Oberfläche von GoodNotes
  ist nicht zu sehen.
- Die Handschrift ist eine Ersatzschrift (siehe oben), nicht die Schrift eines Menschen.

## Zack im Video

Regeln aus `MASKOTTCHEN.md`: nur Zack (Karo und Gummi nie in TikToks), immer unten links außerhalb der
TikTok-Bedienung, pro Szene eine Pose und höchstens ein Satz, Untertitel fett in Großbuchstaben, weiß mit
dunkler Kontur, das aktuelle Wort gelb, und das Video endet mit „ZACK!“. Zack wird aus denselben Teilen wie in
der App zusammengesetzt (`js/zack-rig.js`), nichts daran ist von Hand geändert.

## Ändern

- Texte (Liste, Aufsatz, Mindmap, Zeitstrahl, Vokabeln, Lösungen, Zacks Sätze): `inhalte/inhalte.mjs`, danach
  neu aufnehmen.
- Zeiten: `buehne/zeitplan.mjs`; Ton und Bild passen sich an.
- Stimme später dazu: je Satz eine Aufnahme erzeugen und in `ton/ton.mjs` zur Zeit des Satzes (`SAETZE`)
  einmischen; die Zeiten der Wörter (`woerter()`) dann nach der Aufnahme richten.
