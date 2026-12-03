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
3. **Arbeitsblatt** – Arbeitsblatt als **PDF oder Foto** laden, die Lösung (z. B. aus ChatGPT) einfügen: die App findet die Aufgabennummern auf dem Blatt (`1.`, `Aufgabe 2`, `3a)`), setzt jede Antwort mit der eigenen Handschrift unter die passende Aufgabe (auf vorhandene Schreiblinien, sonst in den freien Platz) und nimmt das Blatt als Hintergrund. In der Lösung steht vor jeder Antwort die Nummer (`1.`, `Aufgabe 2:`, `3a)`). Antworten lassen sich mit „✋ Verschieben“ nachjustieren; „Erkannte Aufgaben und Platz anzeigen“ zeigt, was die App erkannt hat. Export: Bild, PDF oder radierbar für GoodNotes (das Blatt ist dann der Hintergrund, die Seite hat die Größe der GoodNotes-Vorlage). Logik: `js/worksheet.js` (ohne Browser testbar), Laden: `js/pdfimport.js` (pdf.js vom CDN), Oberfläche: `js/worksheet-ui.js`.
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

Tests: `node --test tests/unit.test.mjs tests/worksheet.test.mjs` (Vorlagen-Liste, Migration, Cloud-Format, Papier-Erkennung, GoodNotes-Export je Papier) und `node tests/e2e.mjs [Screenshot-Ordner]` (Playwright, startet den Dev-Server selbst). Die `.goodnotes`-Testvorlagen baut `tests/fixtures.mjs` – echte GoodNotes-Dateien sind nicht nötig.

Arbeitsblatt, Foto-Erkennung und Download im Browser: `node tests/worksheet.e2e.mjs` (die CDN-Bibliotheken werden auf lokale npm-Pakete umgeleitet: `OCR_LIB=<Ordner mit node_modules>` von `tesseract.js@5.1.1`, `tesseract.js-core@5.1.0`, `@tesseract.js-data/deu@1.0.0`, `pdfjs-dist@3.11.174`; ohne den Ordner wird der Test übersprungen).

Tests für den Login: `node tests/auth.spec.mjs` (Playwright, Supabase wird durch `tests/fake-supabase.js` ersetzt – kein Netz nötig; Screenshots in `tests/screenshots/`).

### Supabase-Einstellungen für echte Bestätigungs-Mails

Solange in der Datenbank der Trigger `private.auto_confirm_user` aktiv ist (siehe `supabase/schema.sql`), werden neue Konten sofort bestätigt; die App kommt damit klar („Schon bestätigt? Weiter“). Bevor der Trigger entfernt wird:

1. **Authentication → SMTP Settings**: eigenen SMTP-Versand einrichten (z. B. Resend, Postmark, Brevo; Absender-Domain mit SPF/DKIM).
2. **Authentication → Email Templates → Confirm signup**: Code einbauen, z. B. `Dein Code: {{ .Token }}` (Link `{{ .ConfirmationURL }}` kann bleiben). Länge des Codes = 6 (**Authentication → Providers → Email → Email OTP Length**, passt zu `CODE_LENGTH` in `js/auth-gate.js`).
3. **Authentication → URL Configuration**: Site URL = Adresse der App, die App-Adresse auch unter Redirect URLs.
4. **Providers → Email**: „Confirm email“ an, Mindestlänge Passwort 8.
5. Dann den Trigger löschen (Befehle stehen in `supabase/schema.sql`).

## Live-Dashboard

`dashboard/index.html` (live unter https://deinehandschrift.com/dashboard/) – die **Zentrale**, nur mit Zugangscode. In der App-Farbwelt auf Karopapier: Nutzer gesamt mit Verlauf (14 Tage, Linie + neue Konten pro Tag, Werte beim Drüberfahren), Live-Liste der Anmeldungen, Kennzahlen (neu/aktiv in 24 h und 7 Tagen), Weg vom Konto zur eigenen Schrift, Tageszeit der Anmeldungen, System (Version, gemessene Antwortzeit) und Schnellzugriff. Alle Zahlen sind echt und kommen alle 10 Sekunden aus Supabase; bei einer neuen Anmeldung erscheint ein Hinweis.

**Login:** Der Code wird nur in der Datenbank geprüft (`supabase/dashboard.sql`): `public.dashboard_login(pw)` vergleicht mit einem bcrypt-Hash und gibt eine Sitzung (30 Tage) zurück, `public.dashboard_stats(token)` liefert die Zahlen nur mit gültiger Sitzung, `public.dashboard_logout(token)` meldet ab. Nach 10 falschen Codes in 15 Minuten pausiert der Login. Im Code und in diesem Repo steht kein Passwort.

Einrichten: `supabase/dashboard.sql` im Supabase-SQL-Editor ausführen (entfernt auch die alte, öffentliche Funktion), dann dort einmal `select private.set_dashboard_password('…');` – derselbe Befehl ändert den Code später und meldet alle Sitzungen ab.

## Veröffentlichen (live: https://deinehandschrift.com)

Die App läuft **nur** auf deinehandschrift.com (Cloudflare Worker `handschrift`, Domains deinehandschrift.com + www). GitHub Pages wird nicht mehr benutzt.

```sh
node scripts/build-worker.mjs   # packt alle Seiten-Dateien in dist/worker.js
npx wrangler deploy             # lädt den Worker hoch (wrangler.jsonc)
```

Die Version des Service Workers (`sw.js`) wird beim Build automatisch aus einem Hash aller Dateien gesetzt – nur `APP_VERSION` in `js/main.js` (Anzeige) bei Bedarf erhöhen. Der Worker setzt CSP und weitere Sicherheits-Header; `js/vendor/supabase.js` ist ein gebündeltes `@supabase/supabase-js@2.119.1` (esbuild).
