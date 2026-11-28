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
3. **GoodNotes** – einmal eine leere Notiz aus GoodNotes (mit einem Kugelschreiber-Strich) als `.goodnotes` exportieren und hier laden. Danach erzeugt „GoodNotes radierbar" echte Stiftstriche.

Link mit vorausgefülltem Text: `…/#text=Dein%20Text` (der Text bleibt hinter dem `#` und wird nicht an einen Server geschickt).

## Technik

- Reines HTML/CSS/JS (ES-Module), kein Build-Schritt.
- `js/layout.js` – Text → Glyphen mit Zufallsvariation (Variante, Größe, Drehung, Grundlinie, Wackeln, Zeilendrift, Zeilenanfang, Wort-Höhe). Zu klein gezeichnete Großbuchstaben/Ziffern werden an der eigenen x-Höhe gemessen und vergrößert. Schreibschrift: Aus- und Einstiegspunkt jedes Buchstabens werden erkannt (Hauptstrich, untere Zone) und mit einer weichen Kurve verbunden.
- `js/diagrams.js` – Zeitstrahl, Mindmap und Tabelle: Eingabe parsen, Beschriftung mit `layoutText`, handgezeichnete Linien/Ellipsen/Pfeile, automatisch auf die Seite eingepasst.
- `js/auth-gate.js` – Login-Pflicht: Vollbild-Willkommensseite (Anmelden / Konto erstellen / „Check deine E-Mails“ mit Code / Passwort vergessen / Neues Passwort). Die App (`init()` in `main.js`) startet erst nach dem Anmelden. Wer schon einmal angemeldet war, kommt offline mit den lokalen Daten rein. Danach feuert `document` das Event `handschrift:authed` (`detail: { user, offline, initial }`); wer später lädt, prüft `document.body.dataset.auth === 'unlocked'`.
- `js/cloud.js` – Supabase: Anmelde-Funktionen, deutsche Fehlermeldungen, Abgleich von Schrift, Einstellungen und GoodNotes-Vorlage (eine Zeile pro Konto, Row Level Security).
- `js/pdf.js` – eigener Vektor-PDF-Writer.
- `js/goodnotes.js` – `.goodnotes`-Writer: ZIP + Protobuf-Records, Striche als TPL-Punktbilder in Apple-LZ4-Rahmen. Formatwissen aus eigenen Analysen und dem MIT-lizenzierten Projekt [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes).

Lokal starten: `node scripts/dev-server.mjs 4200` → http://localhost:4200

Tests für den Login: `node tests/auth.spec.mjs` (Playwright, Supabase wird durch `tests/fake-supabase.js` ersetzt – kein Netz nötig; Screenshots in `tests/screenshots/`).

### Supabase-Einstellungen für echte Bestätigungs-Mails

Solange in der Datenbank der Trigger `private.auto_confirm_user` aktiv ist (siehe `supabase/schema.sql`), werden neue Konten sofort bestätigt; die App kommt damit klar („Schon bestätigt? Weiter“). Bevor der Trigger entfernt wird:

1. **Authentication → SMTP Settings**: eigenen SMTP-Versand einrichten (z. B. Resend, Postmark, Brevo; Absender-Domain mit SPF/DKIM).
2. **Authentication → Email Templates → Confirm signup**: Code einbauen, z. B. `Dein Code: {{ .Token }}` (Link `{{ .ConfirmationURL }}` kann bleiben). Länge des Codes = 6 (**Authentication → Providers → Email → Email OTP Length**, passt zu `CODE_LENGTH` in `js/auth-gate.js`).
3. **Authentication → URL Configuration**: Site URL = Adresse der App, die App-Adresse auch unter Redirect URLs.
4. **Providers → Email**: „Confirm email“ an, Mindestlänge Passwort 8.
5. Dann den Trigger löschen (Befehle stehen in `supabase/schema.sql`).
