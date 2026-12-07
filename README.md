# Handschrift

Getippten Text in die **eigene Handschrift** umwandeln – als Bild, PDF oder als **radierbare GoodNotes-Datei**. Läuft im Browser, kostenlos. Zum Benutzen braucht man ein (kostenloses) Konto – damit ist die eigene Schrift auf jedem iPad da.

## So funktioniert's

0. **Anmelden** – beim ersten Öffnen ein Konto erstellen (E-Mail + Passwort, Bestätigung per Code oder Link aus der Mail) oder anmelden. Wer schon ohne Konto Buchstaben gezeichnet hat, nimmt sie beim ersten Anmelden mit. Danach geht die App auch offline.
1. **Meine Schrift** – jedes Zeichen 3× mit Apple Pencil (oder Maus) auf die Hilfslinien schreiben. Umschalter **Druckschrift / Schreibschrift**: für Schreibschrift nur die Buchstaben mit An- und Abstrich zeichnen; beim Schreiben werden die Buchstaben eines Wortes automatisch verbunden (Ziffern/Satzzeichen kommen aus der Druckschrift). Gespeichert wird auf dem Gerät (IndexedDB) und automatisch im eigenen Konto (Supabase). Über „Schrift sichern" zusätzlich als Datei sichern.
2. **Schreiben** – Text eintippen oder aus ChatGPT einfügen, Papier/Stift/Unordentlichkeit einstellen, exportieren. Wie nah die Schrift am Seitenrand beginnt, stellt „Abstand zum Rand“ ein.
   - **Zeitstrahl** – eine Zeile pro Ereignis (`1789: Sturm auf die Bastille`), optional mit Überschrift. Waagerecht (Querformat) oder senkrecht (Hochformat, geht bei vielen Ereignissen auf mehrere Seiten weiter).
   - **Mindmap** – Stichpunkte, eingerückt = Unterpunkt; die erste Zeile kommt in die Mitte. Äste wahlweise bunt.
   - **Tabelle** – eine Zeile pro Reihe, Zellen mit `|` getrennt (Markdown-Tabellen aus ChatGPT gehen direkt), Kopfzeile doppelt unterstrichen, lange Tabellen gehen mit wiederholter Kopfzeile auf der nächsten Seite weiter.
   - **Nur Schrift** – durchsichtiges, zugeschnittenes Bild ohne Papier zum Einfügen in eine vorhandene Seite.
   - Alles mit den eigenen Buchstaben, Linien und Pfeile von Hand gezeichnet – als Bild, PDF oder radierbar in GoodNotes.
   - **Foto → Text** – Foto von Tafel, Heft oder Buch wählen: der Text wird direkt im Browser erkannt (Tesseract, deutsches Sprachpaket) und ins Textfeld gesetzt, dort kurz prüfen und korrigieren. Dunkle Tafeln mit heller Schrift werden automatisch umgekehrt. Es wird nichts hochgeladen, nur die Programmteile kommen einmalig vom CDN (`js/ocr.js`).
3. **Arbeitsblatt** – Arbeitsblatt als **PDF oder Foto** laden, die Lösung (z. B. aus ChatGPT) einfügen: die App findet die Aufgaben auf dem Blatt und schreibt jede Antwort mit der eigenen Handschrift **in das Antwortfeld der Aufgabe**; das Blatt ist der Hintergrund. In der Lösung steht vor jeder Antwort die Nummer (`1.`, `Aufgabe 2:`, `3a)`, `1.1`, auch `1️⃣`). Landet eine Antwort nicht perfekt, **antippen** wie ein Textfeld in GoodNotes: ziehen zum Verschieben (rastet auf gedruckten Linien ein, Alt hält das aus), Punkte an der Seite ändern die Breite und der Text **bricht in mehr oder weniger Zeilen um**, Eckpunkte ändern die Schriftgröße (oder die Knöpfe bzw. Pfeil-, `+`/`-`-, `[`/`]`-Tasten; „Zurück“ setzt eine Antwort zurück, „✋ Verschieben“ erlaubt das Ziehen ohne vorheriges Antippen). Antworten aus mehreren Teilen (Lücken, Tabellen) lassen sich verschieben und strecken. Die Korrekturen gelten auch im Export; „Erkannte Aufgaben und Felder anzeigen“ zeigt je Aufgabe, welches Feld erkannt wurde. Export: Bild, PDF oder radierbar für GoodNotes (das Blatt ist dann der Hintergrund, die Seite hat die Größe der GoodNotes-Vorlage).
   - **Aufgaben**: `1.`, `1)`, `(1)`, `Aufgabe 2`, `A1`, `3a)`, `a)` unter einer Aufgabe, `1.1`/`1.2`, Nummern in einer eigenen Spalte ohne Punkt, ①②③. Gesucht wird die längste stimmige Folge in derselben Spalte – das Blatt darf auch bei Aufgabe 4 anfangen, nummerierte Listen in einer Frage stören nicht. Stehen gar keine Nummern auf dem Blatt, kommen die Antworten der Reihe nach in die gefundenen Antwortfelder.
   - **Antwortfelder** (aus dem Seitenbild, `js/ws-scan.js`): Schreiblinien – auch hellgrau, gepunktet, gestrichelt, aus Unterstrichen, „Antwort: ____“, in der Fragezeile („1. laufen: ____“) und oben auf der nächsten Seite –, **Lücken im Text** (jede Lücke bekommt ihr Wort: aus einer Liste, aus **fett** markierten Wörtern, aus ganzen Sätzen oder einer Kommaliste), **Kästen**, **Tabellen** (leere Zellen aus einer Markdown-Tabelle oder „Hund – dog“, Zeilen über die erste Spalte zugeordnet), **Ankreuzkästchen** (Kreuz bei den Möglichkeiten, die in der Antwort stehen, auch „b)“), **Rechenkästchen** (Schrift auf jeder zweiten Kästchenlinie) oder sonst **freier Platz** – nie über Text oder Bilder. Punktefelder am Rand („___ / 3 P.“) und Kopfzeilen (Name, Datum) bleiben leer.
   - **Schrift**: Größe passend zur Druckschrift des Blattes, auf Linien so groß, wie der Linienabstand erlaubt, die Grundlinie sitzt auf der Linie, jede Zeile hat ihre eigene Linie und deren Länge; fehlt Platz, wird die Schrift kleiner (nicht unter 2,3 mm).
   - **ChatGPT-Text**: Einleitung („Hier ist die Lösung“), Schlusssatz („Ich hoffe, das hilft!“), Emojis, wiederholte Fragen und „Antwort:“ werden weggelassen.
   - **Fotos und gescannte PDFs**: Blatt wird entzerrt (Perspektive, wenn die Blattkanten zu sehen sind) bzw. gerade gedreht, Schatten ausgeglichen; Linien und Rahmen werden vor der Texterkennung wegradiert (Tabellen werden so gelesen, Schreiblinien werden nicht zu „Wörtern“).
   - Logik: `js/worksheet.js` (Aufgaben, Felder, Antworten, Handschrift), `js/ws-scan.js` (Seitenbild: Linien, Kästen, Belegung, Schräglage, Entzerrung) – beide ohne Browser testbar; Laden: `js/pdfimport.js` (pdf.js vom CDN), Oberfläche: `js/worksheet-ui.js`.
4. **GoodNotes** – pro Papier einmal eine leere Notiz aus GoodNotes (mit einem Kugelschreiber-Strich) als `.goodnotes` exportieren und hier laden, z. B. „Liniert“, „Kariert“, „Gepunktet“, „Leer“ (mehrere Dateien auf einmal gehen). Die Liste zeigt Name (änderbar), erkanntes Papier und Seitengröße; eine Vorlage ist **Standard**. Beim Export nimmt die App automatisch die Vorlage, die zur gewählten Papiervorlage passt (sonst die Standard-Vorlage); neben „GoodNotes radierbar“ lässt sich auch selbst eine wählen (wird gemerkt).
   - **Papier der Vorlage behalten** aus: das gewählte Papier der App (liniert, kariert, gepunktet, leer, Cornell) wird als Hintergrund-PDF eingesetzt.
   - an: das Papier der Vorlage bleibt; die App erkennt dessen Linien/Kästchen/Punkte im PDF und schreibt genau darauf.

**Rundgang:** Beim ersten Besuch zeigt ein kurzer, überspringbarer Rundgang (`js/tour.js`, Schritte als Daten-Array `STEPS`) die wichtigsten Stellen. Er merkt sich das Ende in `localStorage` (`handschrift.tourDone`); über „Rundgang starten“ in der Fußzeile lässt er sich wiederholen. Start per `maybeStartTour()` (bei Login-Fenster erst nach dem Ereignis `handschrift:authed`).

Link mit vorausgefülltem Text: `…/#text=Dein%20Text` (der Text bleibt hinter dem `#` und wird nicht an einen Server geschickt).

## Technik

- Reines HTML/CSS/JS (ES-Module), kein Build-Schritt.
- `js/layout.js` – Text → Glyphen mit Zufallsvariation (Variante, Größe, Drehung, Grundlinie, Wackeln, Zeilendrift, Zeilenanfang, Wort-Höhe). Zu klein gezeichnete Großbuchstaben/Ziffern werden an der eigenen x-Höhe gemessen und vergrößert. Schreibschrift: Aus- und Einstiegspunkt jedes Buchstabens werden erkannt (Hauptstrich, untere Zone) und mit einer weichen Kurve verbunden.
- `js/diagrams.js` – Zeitstrahl, Mindmap und Tabelle: Eingabe parsen, Beschriftung mit `layoutText`, handgezeichnete Linien/Ellipsen/Pfeile, automatisch auf die Seite eingepasst.
- `js/auth-gate.js` – Login-Pflicht: Vollbild-Willkommensseite (Anmelden / Konto erstellen / „Check deine E-Mails“ mit Code / Passwort vergessen / Neues Passwort). Die App (`init()` in `main.js`) startet erst nach dem Anmelden. Wer schon einmal angemeldet war, kommt offline mit den lokalen Daten rein. Danach feuert `document` das Event `handschrift:authed` (`detail: { user, offline, initial }`); wer später lädt, prüft `document.body.dataset.auth === 'unlocked'`.
- `js/cloud.js` – Supabase: Anmelde-Funktionen, deutsche Fehlermeldungen, Abgleich von Schrift, Einstellungen und GoodNotes-Vorlage (eine Zeile pro Konto, Row Level Security).
- `js/pdf.js` – eigener Vektor-PDF-Writer.
- `js/templates.js` – Liste der GoodNotes-Vorlagen: Speicherformat (`gnTemplate` = `{ version: 2, items }`, alte Einzel-Vorlage wird übernommen), Cloud-Format (Spalte `template` = `{ version: 2, items: [{ id, name, kind, isDefault, b64 }] }`, altes `{ name, b64 }` wird weiter gelesen, Grenze 8 MB), Auswahl der passenden Vorlage.
- `js/gn-paper.js` – erkennt im Papier-PDF einer Vorlage Linien, Kästchen, Punkte, Cornell-Rand oder leeres Papier (kleiner PDF-Leser: Flate, Form-XObjects, Kachelmuster).
- `js/paper.js` – Papiere und Grundlinien; auf Kästchen/Punkten liegt jede Zeile auf einer Kästchenlinie (kleine Kästchen: jede zweite), der Text beginnt an einer Kästchenspalte.
- `js/goodnotes.js` – `.goodnotes`-Writer: ZIP + Protobuf-Records, Striche als TPL-Punktbilder in Apple-LZ4-Rahmen. Formatwissen aus eigenen Analysen und dem MIT-lizenzierten Projekt [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes).

**Downloads:** Dateien (GoodNotes, PDF, Bild) gehen auf dem iPad über das Teilen-Menü („In GoodNotes öffnen“). Sonst kommen sie über `POST /_download` (`scripts/download-handler.mjs`, im Worker und im Dev-Server) als echter Download mit festem Dateinamen und Endung `.goodnotes` – unabhängig davon, wie der Browser Blob-Downloads behandelt. Es wird nichts gespeichert. Nach jedem Download bleibt eine Leiste mit „Nochmal laden“ / „Teilen“.

Lokal starten: `node scripts/dev-server.mjs 4200` → http://localhost:4200

Tests: `node --test tests/unit.test.mjs tests/worksheet.test.mjs tests/worksheet-felder.test.mjs` (Vorlagen-Liste, Migration, Cloud-Format, Papier-Erkennung, GoodNotes-Export je Papier) und `node tests/e2e.mjs [Screenshot-Ordner]` (Playwright, startet den Dev-Server selbst). Die `.goodnotes`-Testvorlagen baut `tests/fixtures.mjs` – echte GoodNotes-Dateien sind nicht nötig.

Arbeitsblatt, Foto-Erkennung und Download im Browser: `node tests/worksheet.e2e.mjs` (die CDN-Bibliotheken werden auf lokale npm-Pakete umgeleitet: `OCR_LIB=<Ordner mit node_modules>` von `tesseract.js@5.1.1`, `tesseract.js-core@5.1.0`, `@tesseract.js-data/deu@1.0.0`, `pdfjs-dist@3.11.174`; ohne den Ordner wird der Test übersprungen).

**Prüfstand Arbeitsblatt** (`tests/arbeitsblatt-pruefstand/`): 39 realistische Arbeitsblätter (Linien in allen Varianten, Lücken, Kästen, Tabellen, Ankreuzen, Raster, Bilder, verschiedene Nummerierungen, mehrseitig, ohne Nummern …) mit typischen ChatGPT-Lösungen. Jedes Blatt wird als PDF gedruckt – mit `--photo` zusätzlich als schiefes, ungleich beleuchtetes JPEG-Foto, mit `--hard` als schlechtes Handyfoto (Perspektive, harter Schatten, niedrige Auflösung) – und automatisch bewertet: Antwort im richtigen Feld, auf den Linien, Lücken einzeln richtig, keine Überlappung mit Gedrucktem. `node tests/arbeitsblatt-pruefstand/run.mjs --all --photo` (braucht `OCR_LIB` wie oben; `--dbg` zeigt erkannte Linien/Felder, Bilder landen im Temp-Ordner bzw. `--out`).

**Prüfstand mit echten Arbeitsblättern** (`tests/arbeitsblatt-real/`): echte Blätter aus dem Netz (Deutsch, Englisch, Mathe, Biologie, Physik, Erdkunde, Sachunterricht, Geschichte) werden eingelesen, mit der Lösung aus dem Quell-PDF (`answers/*.txt`) ausgefüllt und als Bild ausgegeben (Antworten blau, erkannte Felder rot gestrichelt, Linien grün; dazu die Überlappung mit Gedrucktem). Die Quell-PDFs liegen in `tests/arbeitsblatt-real/pdfs/` (nur als Testmaterial; die Rechte liegen bei den Verlagen/Autoren, die Quellen stehen in `sheets.mjs`; `fetch.mjs` lädt sie neu). Aufruf: `node tests/arbeitsblatt-real/run.mjs [Name] [--font f.json] [--out Ordner] [--dbg]` (`OCR_LIB` und poppler-utils nötig). Am Ende steht eine **Quote** (Antworten der Lösungsdatei, die platziert wurden, ohne Überlauf und nicht über Gedrucktem); eine echte Soll-Position gibt es nicht – die Bilder werden angesehen.

Tests für den Login: `node tests/auth.spec.mjs` (Playwright, Supabase wird durch `tests/fake-supabase.js` ersetzt – kein Netz nötig; Screenshots in `tests/screenshots/`).

### Supabase-Einstellungen für echte Bestätigungs-Mails

Solange in der Datenbank der Trigger `private.auto_confirm_user` aktiv ist (siehe `supabase/schema.sql`), werden neue Konten sofort bestätigt; die App kommt damit klar („Schon bestätigt? Weiter“). Bevor der Trigger entfernt wird:

1. **Authentication → SMTP Settings**: eigenen SMTP-Versand einrichten (z. B. Resend, Postmark, Brevo; Absender-Domain mit SPF/DKIM).
2. **Authentication → Email Templates → Confirm signup**: Code einbauen, z. B. `Dein Code: {{ .Token }}` (Link `{{ .ConfirmationURL }}` kann bleiben). Länge des Codes = 6 (**Authentication → Providers → Email → Email OTP Length**, passt zu `CODE_LENGTH` in `js/auth-gate.js`).
3. **Authentication → URL Configuration**: Site URL = Adresse der App, die App-Adresse auch unter Redirect URLs.
4. **Providers → Email**: „Confirm email“ an, Mindestlänge Passwort 8.
5. Dann den Trigger löschen (Befehle stehen in `supabase/schema.sql`).

## Live-Dashboard

`dashboard/index.html` (live unter https://deinehandschrift.com/dashboard/) – die **Zentrale**, nur mit Zugangscode. In der App-Farbwelt auf Karopapier: Nutzer gesamt mit Verlauf (7 / 14 / 30 Tage / alle wählbar, Linie + neue Konten pro Tag, Werte beim Drüberfahren), Live-Liste der Anmeldungen (mit Symbolen für Schrift, GoodNotes-Vorlage und „gerade online“), Kennzahlen (neu in 24 h / 7 Tagen, gerade online, online in 24 h), Exporte (24 h / 7 / 30 Tage / alle, nach GoodNotes, PDF, Bild), Weg vom Konto zur eigenen Schrift, Tageszeit der Anmeldungen, System (Version, gemessene Antwortzeit) und Schnellzugriff. Alle Zahlen sind echt und kommen alle 10 Sekunden aus Supabase; bei einer neuen Anmeldung gibt es Konfetti und (abschaltbar) einen Ton. „Online“ meldet die App selbst (`public.ping()` etwa jede Minute, solange sie sichtbar ist), Exporte über `public.log_export(kind)` – nur Art und Zeitpunkt, kein Inhalt.

**Vorschau ohne Login:** `/dashboard/?demo` zeigt erfundene Daten (aus `dashboard/demo.js`) mit Knöpfen zum Ausprobieren (neue Anmeldung, Exporte, Online).

**Login:** Der Code wird nur in der Datenbank geprüft (`supabase/dashboard.sql`): `public.dashboard_login(pw)` vergleicht mit einem bcrypt-Hash und gibt eine Sitzung (7 Tage) zurück, `public.dashboard_stats(token)` liefert die Zahlen nur mit gültiger Sitzung, `public.dashboard_logout(token)` meldet ab. Nach 10 falschen Codes in 15 Minuten von derselben IP pausiert der Login für diese IP, nach 200 insgesamt für alle. Im Code und in diesem Repo steht kein Passwort.

Einrichten: `supabase/dashboard.sql` im Supabase-SQL-Editor ausführen (entfernt auch die alte, öffentliche Funktion), dann dort einmal `select private.set_dashboard_password('…');` – derselbe Befehl ändert den Code später und meldet alle Sitzungen ab.

## Veröffentlichen (live: https://deinehandschrift.com)

Die App läuft **nur** auf deinehandschrift.com (Cloudflare Worker `handschrift`, Domains deinehandschrift.com + www). GitHub Pages wird nicht mehr benutzt.

```sh
node scripts/build-worker.mjs   # packt alle Seiten-Dateien in dist/worker.js
npx wrangler deploy             # lädt den Worker hoch (wrangler.jsonc)
```

Vorher `APP_VERSION` in `js/main.js` und `VERSION` in `sw.js` gemeinsam erhöhen.
