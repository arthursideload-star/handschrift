# QA-Bericht – Handschrift-Bots

Stand: 2026-11-29 00:49 · Ziel: `http://localhost:4200` · Modus: schnell (reduziert) · Dauer: 406 s

**Ergebnis:** 228 Schritte – ✅ 174 · ❌ 51 · ⚠️ 3 (Hinweis, kein Fehler). **19 Befunde** (P0: 2 · P1: 15 · P2: 2).

## Übersicht Bot × Gerät

| Bot | Desktop 1366×900 | iPad 1024×768 | Phone 390×844 |
|---|---|---|---|
| Neuling | ✅ 14/14 | ✅ 14/14 | ✅ 14/14 |
| Schreiber | ❌ 10/12 (1 Fehler) ⚠️1 | ❌ 10/12 (1 Fehler) ⚠️1 | ❌ 10/12 (1 Fehler) ⚠️1 |
| Diagramm-Bot | ❌ 9/16 (7 Fehler) | ❌ 9/16 (7 Fehler) | ❌ 9/16 (7 Fehler) |
| Chaos-Bot | ❌ 15/22 (7 Fehler) | ❌ 15/22 (7 Fehler) | ❌ 15/22 (7 Fehler) |
| Offline-Bot | ❌ 10/11 (1 Fehler) | ❌ 10/11 (1 Fehler) | ❌ 10/11 (1 Fehler) |
| Login-Bot | ❌ 0/1 (1 Fehler) | ❌ 0/1 (1 Fehler) | ❌ 0/1 (1 Fehler) |

## Priorisierte Bug-Liste

P0 = Absturz/Datenverlust · P1 = Funktion kaputt · P2 = Optik/Bedienung. Gleiche Befunde auf mehreren Geräten sind zusammengefasst.

### P0 – Absturz / Datenverlust

**P0-1 · Eine kaputte „Schrift laden“-Datei kann die gespeicherte Schrift zerstören / die App lahmlegen (Datenverlust)**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Meine Schrift → „Schrift laden“
  2. Datei wählen, deren Inhalt z. B. {"version":1,"glyphs":null} ist (oder glyphs:"abc", oder Varianten mit kaputten Strichen)
  3. „Vorhandene Buchstaben ersetzen?“ mit OK bestätigen → die Buchstaben sind weg; nach Neuladen startet die Schrift leer bzw. die Vorschau wirft Fehler
- Vermutete Ursache: js/main.js:784–801 importFont(): prüft nur typeof data.glyphs !== 'object' (null und Arrays gehen durch), prüft weder Varianten noch Strichformat, speichert das Ergebnis sofort mit store.set (main.js:797). Vorher alte Schrift sichern bzw. Struktur streng validieren (glyphs = Objekt, jede Variante {s:[[Zahlen…]]}).
- Beobachtung: varianten-kaputt.json [ersetzen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ varianten-kaputt.json [zusammenführen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ striche-nan.json [ersetzen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ striche-nan.json [zusammenführen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ cursive-null.json [ersetzen]: Schrift ersetzt (1/10 Zeichen übrig), Meldung: „Schrift

**P0-2 · Link mit ungültig kodiertem Text (#text=50% Rabatt …) legt die ganze App lahm**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. App im Browser öffnen: http://localhost:4200/#text=50% Rabatt auf alles
  2. Seite lädt, aber Reiter/Knöpfe reagieren nicht, Vorschau fehlt (Skriptfehler „URIError: URI malformed“)
  3. Auch bei dauerhaft gespeichertem Zustand: dieselbe Seite bleibt tot, solange der Link benutzt wird
- Vermutete Ursache: js/main.js:249 – readIncomingText() ruft decodeURIComponent() ohne try/catch auf; die Ausnahme bricht init() ab, bevor Reiter-Klicks (main.js:180), Export-Buttons (main.js:206) und der Editor registriert werden. Dasselbe gilt für ?text= nicht, hier ist URLSearchParams tolerant.
- Beobachtung: wörtliches %: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ abgeschnittenes UTF-8: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ nur %: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ %ZZ: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5

### P1 – Funktion kaputt

**P1-1 · Bot Login-Bot abgebrochen** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Login-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. node tests/bots/run.mjs --bots=login --devices=desktop
- Beobachtung: page.waitForFunction: Timeout 15000ms exceeded. \| at BotRun.ready (/home/user/handschrift/tests/bots/lib/harness.mjs:239:13) \| at Module.default (/home/user/handschrift/tests/bots/bots/login.mjs:12:13)
- Screenshot: `screenshots/desktop/login-abbruch.png`

**P1-2 · Ohne IndexedDB (Privatmodus/blockierter Speicher) wirkt „Speichern ✓“ wie kaputt: keine Rückmeldung, Variante erscheint nicht**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Seite mit blockiertem Speicher öffnen (Safari „Privat“, Firefox mit deaktiviertem Speicher)
  2. Meine Schrift → Zeichen zeichnen → „Speichern ✓“
  3. Nichts passiert; in der Konsole steht ein nicht abgefangener Fehler
- Vermutete Ursache: js/editor.js:saveVariant (await saveFont() wirft → renderVariants/renderCharset/onChange laufen nicht), js/store.js:db() (kein Fallback); main.js:163 saveFont: () => store.set(…) ohne catch
- Beobachtung: Varianten sichtbar: 1, Zeichen mit Zähler: 1; Fehler: Seitenfehler: SecurityError: The operation is insecure.

**P1-3 · Schritt fehlgeschlagen: GoodNotes-Vorlage laden** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Schreiber · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „schreiber“, Schritt „GoodNotes-Vorlage laden“
- Beobachtung: page.waitForFunction: Timeout 8000ms exceeded.
- Screenshot: `screenshots/desktop/schreiber-goodnotes-vorlage-laden.png`

**P1-4 · Schritt fehlgeschlagen: GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „chaos“, Schritt „GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage“
- Beobachtung: locator.textContent: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#gn-status')[22m
- Screenshot: `screenshots/desktop/chaos-goodnotes-vorlage-laden-kaputte-dateien-fehlermeldung-kein-a.png`

**P1-5 · Schritt fehlgeschlagen: HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS)** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „chaos“, Schritt „HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS)“
- Beobachtung: page.waitForFunction: Timeout 8000ms exceeded.
- Screenshot: `screenshots/desktop/chaos-html-skript-im-text-wird-als-text-gezeigt-nicht-ausgefuehrt-.png`

**P1-6 · Schritt fehlgeschlagen: Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m
- Screenshot: `screenshots/desktop/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png`

**P1-7 · Schritt fehlgeschlagen: Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes)** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes)“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m
- Screenshot: `screenshots/desktop/diagramm-mindmap-exporte-bild-nur-schrift-pdf-goodnotes.png`

**P1-8 · Schritt fehlgeschlagen: Offline: „Anmelden“ zeigt freundliche Meldung** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Offline-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „offline“, Schritt „Offline: „Anmelden“ zeigt freundliche Meldung“
- Beobachtung: page.waitForFunction: Timeout 4000ms exceeded.
- Screenshot: `screenshots/desktop/offline-offline-anmelden-zeigt-freundliche-meldung.png`

**P1-9 · Schritt fehlgeschlagen: Schrift einspielen (Seeding) + GoodNotes-Vorlage laden** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Schrift einspielen (Seeding) + GoodNotes-Vorlage laden“
- Beobachtung: page.waitForFunction: Timeout 8000ms exceeded.
- Screenshot: `screenshots/desktop/diagramm-schrift-einspielen-seeding-goodnotes-vorlage-laden.png`

**P1-10 · Schritt fehlgeschlagen: Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#table-orient button[data-v="hoch"]')[22m
- Screenshot: `screenshots/desktop/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png`

**P1-11 · Schritt fehlgeschlagen: URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji)** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „chaos“, Schritt „URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji)“
- Beobachtung: kodiert: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ plus als Leerzeichen: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ Emoji: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ roh <script>: Seitenfehler: SecurityE ‖ Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this do
- Screenshot: `screenshots/desktop/chaos-url-text-mit-sonderzeichen-umlaute-emoji.png`

**P1-12 · Schritt fehlgeschlagen: URL: sehr langer #text= (60.000 Zeichen)** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „chaos“, Schritt „URL: sehr langer #text= (60.000 Zeichen)“
- Beobachtung: Fehler: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7
- Screenshot: `screenshots/desktop/chaos-url-sehr-langer-text-60-000-zeichen.png`

**P1-13 · Schritt fehlgeschlagen: Zeitstrahl: „Bunt“ an/aus ändert die Farben** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Zeitstrahl: „Bunt“ an/aus ändert die Farben“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="quer"]')[22m
- Screenshot: `screenshots/desktop/diagramm-zeitstrahl-bunt-an-aus-aendert-die-farben.png`

**P1-14 · Schritt fehlgeschlagen: Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m
- Screenshot: `screenshots/desktop/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png`

**P1-15 · Schritt fehlgeschlagen: Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer)** _(automatisch, noch nicht eingeordnet)_

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Bot „diagramm“, Schritt „Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer)“
- Beobachtung: locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m
- Screenshot: `screenshots/desktop/diagramm-zeitstrahl-richtung-seite-waagerecht-senkrecht-auto-hoch-que.png`

### P2 – Optik / Bedienung

**P2-1 · „Nur Schrift“-Export ist auffallend langsam (7.0 s statt 1.3 s für das ganze Bild)**

- Bot(s): Offline-Bot · Geräte: iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Schrift anlegen, Text im Reiter Schreiben
  2. „Nur Schrift“ klicken – die Oberfläche steht mehrere Sekunden still
- Vermutete Ursache: js/main.js:504–524 exportCutout() (zeichnet mit 10 px/mm in eine auf die Schrift zugeschnittene Leinwand; deutlich langsamer als exportPng mit 8 px/mm auf der ganzen Seite)
- Beobachtung: {"Bild":1277,"PDF":374,"Nur Schrift":6955} (iPad 1024×768, Headless-Chromium ohne GPU)

**P2-2 · Nach dem GoodNotes-Export bleibt das Papierformat unbemerkt auf „Wie meine GoodNotes-Vorlage“ – Hoch/Quer-Tasten sind danach gesperrt, auch für Bild/PDF**

- Bot(s): Schreiber · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. GoodNotes-Vorlage laden
  2. Text schreiben
  3. „GoodNotes radierbar“ klicken
  4. Dann „Bild“ oder „PDF“ exportieren → Seite hat Vorlagengröße; Querformat lässt sich nicht mehr wählen, bis man das Papierformat von Hand zurückstellt
- Vermutete Ursache: js/main.js:539 writeForTemplate() ruft update({ pageFormat: 'vorlage' }) dauerhaft auf; js/main.js:358 sperrt die Orientierungstasten
- Beobachtung: format=vorlage, Hochformat-Taste disabled=true

## Methode und Abdeckung

- **Geräte:** Desktop 1366×900, iPad 1024×768 (Touch), Phone 390×844 (Touch, mobil) – jeder Bot läuft je Gerät in einem frischen Browser-Kontext (Chromium, headless, ohne GPU).
- **Schreiber:** zeichnet über echte Maus-/Pointer-Ereignisse alle Zeichen der App 3× (Druckschrift 102 Zeichen, Schreibschrift 60 Buchstaben), lädt neu und prüft IndexedDB, exportiert dann Bild + PDF für jede Papiervorlage (11) × Papierfarbe (4) × Hoch/Quer (2) mit reihum wechselnder Stiftdicke (0,1 / 0,3 / 2 mm; auf iPad/Phone jede zweite Kombination), dazu alle 13 Stiftdicken × Kugelschreiber/Füller für Bild, „Nur Schrift“ für 0,1/0,3/2 mm und GoodNotes-Exporte. Dateien werden unabhängig geprüft: PNG (Signatur, Maße, Papierfarbe, Tinte), PDF (Header, xref, %%EOF, Seitenzahl, Format, zusätzlich `pdfinfo`), `.goodnotes` (ZIP, CRC32, Pflichtdateien, Striche über den App-Parser).
- **GoodNotes-Vorlage:** Es liegt keine echte GoodNotes-Datei vor; die Bots erzeugen eine synthetische Vorlage (1 Seite, PDF-Hintergrund, kein Musterstrich). Der Pfad „Vorlage mit Musterstrich“ ist damit nicht abgedeckt.
- **Diagramm-Bot, Chaos-Bot, Offline-Bot:** Die Schrift wird direkt in IndexedDB eingespielt (synthetische Strichschrift) – das Zeichnen selbst testet der Schreiber.
- **Login-Bot:** supabase-js wird per `page.route` durch ein gefälschtes Modul ersetzt; Anfragen an `*.supabase.co` werden in allen Bots blockiert (kein Kontakt mit dem echten Backend).
- **Offline-Bot:** läuft über einen HTTPS-Spiegel mit selbstsigniertem Zertifikat, weil `js/main.js` den Service Worker nur auf `https:` registriert (auf `http://localhost` gibt es keinen Offline-Modus).
- **Nicht abgedeckt:** echter Apple Pencil/Druckstärke, Teilen-Menü auf echtem iPad (nur gemockt), Safari/WebKit, echtes Supabase, Schriftvorlagen-Import aus einer echten ausgefüllten GoodNotes-Datei.

## Alle Schritte

| Bot | Gerät | Schritt | Ergebnis | Fehler | Screenshot |
|---|---|---|---|---|---|
| Neuling | Desktop 1366×900 | App starten (frisches Profil) | ✅ |  | `screenshots/desktop/neuling-app-starten-frisches-profil.png` |
| Neuling | Desktop 1366×900 | Kopfzeile & Reiterleiste prüfen | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „Meine Schrift“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-meine-schrift-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Meine Schrift“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „Schreiben“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-schreiben-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Schreiben“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „Zeitstrahl“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-zeitstrahl-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ✅ |  |  |
| Neuling | Desktop 1366×900 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | Desktop 1366×900 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | Desktop 1366×900 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Neuling | iPad 1024×768 | App starten (frisches Profil) | ✅ |  | `screenshots/ipad/neuling-app-starten-frisches-profil.png` |
| Neuling | iPad 1024×768 | Kopfzeile & Reiterleiste prüfen | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „Meine Schrift“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-meine-schrift-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Meine Schrift“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „Schreiben“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-schreiben-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Schreiben“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „Zeitstrahl“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-zeitstrahl-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ✅ |  |  |
| Neuling | iPad 1024×768 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | iPad 1024×768 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | iPad 1024×768 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Neuling | Phone 390×844 | App starten (frisches Profil) | ✅ |  | `screenshots/phone/neuling-app-starten-frisches-profil.png` |
| Neuling | Phone 390×844 | Kopfzeile & Reiterleiste prüfen | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-meine-schrift-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Schreiben“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-schreiben-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Schreiben“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Zeitstrahl“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-zeitstrahl-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ✅ |  |  |
| Neuling | Phone 390×844 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | Phone 390×844 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | Phone 390×844 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Druckschrift: alle Zeichen 3× zeichnen (schnell: 14 Zeichen) | ✅ |  | `screenshots/desktop/schreiber-druckschrift-alle-zeichen-3-zeichnen-schnell-14-zeichen.png` |
| Schreiber | Desktop 1366×900 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreibschrift: Buchstaben 3× zeichnen (schnell: 10) | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-buchstaben-3-zeichnen-schnell-10.png` |
| Schreiber | Desktop 1366×900 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/desktop/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Desktop 1366×900 | GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/desktop/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | Desktop 1366×900 | Export-Matrix: 8 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Desktop 1366×900 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/desktop/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | Desktop 1366×900 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | Desktop 1366×900 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Druckschrift: alle Zeichen 3× zeichnen (schnell: 14 Zeichen) | ✅ |  | `screenshots/ipad/schreiber-druckschrift-alle-zeichen-3-zeichnen-schnell-14-zeichen.png` |
| Schreiber | iPad 1024×768 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreibschrift: Buchstaben 3× zeichnen (schnell: 10) | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-buchstaben-3-zeichnen-schnell-10.png` |
| Schreiber | iPad 1024×768 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/ipad/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | iPad 1024×768 | GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/ipad/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | iPad 1024×768 | Export-Matrix: 8 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | iPad 1024×768 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/ipad/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | iPad 1024×768 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | iPad 1024×768 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Druckschrift: alle Zeichen 3× zeichnen (schnell: 14 Zeichen) | ✅ |  | `screenshots/phone/schreiber-druckschrift-alle-zeichen-3-zeichnen-schnell-14-zeichen.png` |
| Schreiber | Phone 390×844 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreibschrift: Buchstaben 3× zeichnen (schnell: 10) | ✅ |  | `screenshots/phone/schreiber-schreibschrift-buchstaben-3-zeichnen-schnell-10.png` |
| Schreiber | Phone 390×844 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/phone/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Phone 390×844 | GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/phone/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | Phone 390×844 | Export-Matrix: 8 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Phone 390×844 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Phone 390×844 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/phone/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | Phone 390×844 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/phone/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | Phone 390×844 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/desktop/diagramm-schrift-einspielen-seeding-goodnotes-vorlage-laden.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/desktop/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/desktop/diagramm-zeitstrahl-richtung-seite-waagerecht-senkrecht-auto-hoch-que.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/desktop/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="quer"]')[22m | `screenshots/desktop/diagramm-zeitstrahl-bunt-an-aus-aendert-die-farben.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/desktop/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/desktop/diagramm-mindmap-exporte-bild-nur-schrift-pdf-goodnotes.png` |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/desktop/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#table-orient button[data-v="hoch"]')[22m | `screenshots/desktop/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/ipad/diagramm-schrift-einspielen-seeding-goodnotes-vorlage-laden.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/ipad/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/ipad/diagramm-zeitstrahl-richtung-seite-waagerecht-senkrecht-auto-hoch-que.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/ipad/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="quer"]')[22m | `screenshots/ipad/diagramm-zeitstrahl-bunt-an-aus-aendert-die-farben.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/ipad/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/ipad/diagramm-mindmap-exporte-bild-nur-schrift-pdf-goodnotes.png` |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/ipad/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#table-orient button[data-v="hoch"]')[22m | `screenshots/ipad/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/phone/diagramm-schrift-einspielen-seeding-goodnotes-vorlage-laden.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/phone/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/phone/diagramm-zeitstrahl-richtung-seite-waagerecht-senkrecht-auto-hoch-que.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="hoch"]')[22m | `screenshots/phone/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#timeline-orient button[data-v="quer"]')[22m | `screenshots/phone/diagramm-zeitstrahl-bunt-an-aus-aendert-die-farben.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/phone/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | Phone 390×844 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#mindmap-orient button[data-v="quer"]')[22m | `screenshots/phone/diagramm-mindmap-exporte-bild-nur-schrift-pdf-goodnotes.png` |
| Diagramm-Bot | Phone 390×844 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/phone/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | Phone 390×844 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ❌ | locator.click: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#table-orient button[data-v="hoch"]')[22m | `screenshots/phone/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | Phone 390×844 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/desktop/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | Desktop 1366×900 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/desktop/chaos-html-skript-im-text-wird-als-text-gezeigt-nicht-ausgefuehrt-.png` |
| Chaos-Bot | Desktop 1366×900 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/desktop/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | Desktop 1366×900 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ❌ | kodiert: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ plus als Leerzeichen: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is den | `screenshots/desktop/chaos-url-text-mit-sonderzeichen-umlaute-emoji.png` |
| Chaos-Bot | Desktop 1366×900 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ abgeschnittenes UTF-8: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access | `screenshots/desktop/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Desktop 1366×900 | URL: sehr langer #text= (60.000 Zeichen) | ❌ | Fehler: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. | `screenshots/desktop/chaos-url-sehr-langer-text-60-000-zeichen.png` |
| Chaos-Bot | Desktop 1366×900 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 7 Problemfälle: varianten-kaputt.json [ersetzen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ varianten-kaputt.json [zusammenführen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://local | `screenshots/desktop/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | Desktop 1366×900 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ❌ | locator.textContent: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#gn-status')[22m | `screenshots/desktop/chaos-goodnotes-vorlage-laden-kaputte-dateien-fehlermeldung-kein-a.png` |
| Chaos-Bot | Desktop 1366×900 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (1); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/desktop/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Chaos-Bot | iPad 1024×768 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/ipad/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | iPad 1024×768 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/ipad/chaos-html-skript-im-text-wird-als-text-gezeigt-nicht-ausgefuehrt-.png` |
| Chaos-Bot | iPad 1024×768 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/ipad/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | iPad 1024×768 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ❌ | kodiert: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ plus als Leerzeichen: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is den | `screenshots/ipad/chaos-url-text-mit-sonderzeichen-umlaute-emoji.png` |
| Chaos-Bot | iPad 1024×768 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ abgeschnittenes UTF-8: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access | `screenshots/ipad/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | iPad 1024×768 | URL: sehr langer #text= (60.000 Zeichen) | ❌ | Fehler: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. | `screenshots/ipad/chaos-url-sehr-langer-text-60-000-zeichen.png` |
| Chaos-Bot | iPad 1024×768 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 7 Problemfälle: varianten-kaputt.json [ersetzen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ varianten-kaputt.json [zusammenführen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://local | `screenshots/ipad/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | iPad 1024×768 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ❌ | locator.textContent: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#gn-status')[22m | `screenshots/ipad/chaos-goodnotes-vorlage-laden-kaputte-dateien-fehlermeldung-kein-a.png` |
| Chaos-Bot | iPad 1024×768 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (1); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/ipad/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Chaos-Bot | Phone 390×844 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/phone/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | Phone 390×844 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ❌ | page.waitForFunction: Timeout 8000ms exceeded. | `screenshots/phone/chaos-html-skript-im-text-wird-als-text-gezeigt-nicht-ausgefuehrt-.png` |
| Chaos-Bot | Phone 390×844 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/phone/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | Phone 390×844 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ❌ | kodiert: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ plus als Leerzeichen: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is den | `screenshots/phone/chaos-url-text-mit-sonderzeichen-umlaute-emoji.png` |
| Chaos-Bot | Phone 390×844 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ abgeschnittenes UTF-8: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access | `screenshots/phone/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Phone 390×844 | URL: sehr langer #text= (60.000 Zeichen) | ❌ | Fehler: Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. \| at <anonymous>:8:5 \| at <anonymous>:9:7 ‖ Seitenfehler: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document. | `screenshots/phone/chaos-url-sehr-langer-text-60-000-zeichen.png` |
| Chaos-Bot | Phone 390×844 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 7 Problemfälle: varianten-kaputt.json [ersetzen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://localhost:4200/js/main.js:992: ‖ varianten-kaputt.json [zusammenführen]: Konsole: Error: In der Datei sind keine brauchbaren Buchstaben. at importFont (http://local | `screenshots/phone/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | Phone 390×844 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ❌ | locator.textContent: Timeout 8000ms exceeded. Call log: [2m - waiting for locator('#gn-status')[22m | `screenshots/phone/chaos-goodnotes-vorlage-laden-kaputte-dateien-fehlermeldung-kein-a.png` |
| Chaos-Bot | Phone 390×844 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (1); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/phone/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Offline-Bot | Desktop 1366×900 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/desktop/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | Desktop 1366×900 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: „Anmelden“ zeigt freundliche Meldung | ❌ | page.waitForFunction: Timeout 4000ms exceeded. | `screenshots/desktop/offline-offline-anmelden-zeigt-freundliche-meldung.png` |
| Offline-Bot | Desktop 1366×900 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Wieder online: normale Nutzung, kein hängengebliebener Zustand | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/ipad/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | iPad 1024×768 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: „Anmelden“ zeigt freundliche Meldung | ❌ | page.waitForFunction: Timeout 4000ms exceeded. | `screenshots/ipad/offline-offline-anmelden-zeigt-freundliche-meldung.png` |
| Offline-Bot | iPad 1024×768 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Wieder online: normale Nutzung, kein hängengebliebener Zustand | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/phone/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | Phone 390×844 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: „Anmelden“ zeigt freundliche Meldung | ❌ | page.waitForFunction: Timeout 4000ms exceeded. | `screenshots/phone/offline-offline-anmelden-zeigt-freundliche-meldung.png` |
| Offline-Bot | Phone 390×844 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Wieder online: normale Nutzung, kein hängengebliebener Zustand | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Bot-Abbruch | ❌ | page.waitForFunction: Timeout 15000ms exceeded. | `screenshots/desktop/login-abbruch.png` |
| Login-Bot | iPad 1024×768 | Bot-Abbruch | ❌ | page.waitForFunction: Timeout 15000ms exceeded. | `screenshots/ipad/login-abbruch.png` |
| Login-Bot | Phone 390×844 | Bot-Abbruch | ❌ | page.waitForFunction: Timeout 15000ms exceeded. | `screenshots/phone/login-abbruch.png` |

## Notizen der Bots

- Neuling · Desktop 1366×900: Externe Hosts: keine
- Neuling · iPad 1024×768: Externe Hosts: keine
- Neuling · Phone 390×844: Externe Hosts: keine
- Schreiber · Desktop 1366×900: Druckschrift: 14 Zeichen / 42 Varianten in 17 s gezeichnet
- Schreiber · Desktop 1366×900: Schreibschrift: 10 Zeichen / 30 Varianten
- Schreiber · Desktop 1366×900: Nach Neuladen: 14 von 102 Zeichen gezeichnet
- Schreiber · Desktop 1366×900: Fehlende Zeichen-Hinweis: Diese Zeichen fehlen noch in deiner Schrift: o r s t u v w z A D F G I J K L M N R S T W Z ä ö ü Ü ß 0 1 2 3 4 5 6 7 9 .
- Schreiber · Desktop 1366×900: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · Desktop 1366×900: Export-Matrix: 16 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · Desktop 1366×900: Schreibschrift-Vorschau: screenshots/desktop/schreiber-schreibschrift-vorschau.png
- Schreiber · Desktop 1366×900: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · iPad 1024×768: Druckschrift: 14 Zeichen / 42 Varianten in 17 s gezeichnet
- Schreiber · iPad 1024×768: Schreibschrift: 10 Zeichen / 30 Varianten
- Schreiber · iPad 1024×768: Nach Neuladen: 14 von 102 Zeichen gezeichnet
- Schreiber · iPad 1024×768: Fehlende Zeichen-Hinweis: Diese Zeichen fehlen noch in deiner Schrift: o r s t u v w z A D F G I J K L M N R S T W Z ä ö ü Ü ß 0 1 2 3 4 5 6 7 9 .
- Schreiber · iPad 1024×768: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · iPad 1024×768: Export-Matrix: 16 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · iPad 1024×768: Schreibschrift-Vorschau: screenshots/ipad/schreiber-schreibschrift-vorschau.png
- Schreiber · iPad 1024×768: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · Phone 390×844: Druckschrift: 14 Zeichen / 42 Varianten in 17 s gezeichnet
- Schreiber · Phone 390×844: Schreibschrift: 10 Zeichen / 30 Varianten
- Schreiber · Phone 390×844: Nach Neuladen: 14 von 102 Zeichen gezeichnet
- Schreiber · Phone 390×844: Fehlende Zeichen-Hinweis: Diese Zeichen fehlen noch in deiner Schrift: o r s t u v w z A D F G I J K L M N R S T W Z ä ö ü Ü ß 0 1 2 3 4 5 6 7 9 .
- Schreiber · Phone 390×844: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · Phone 390×844: Export-Matrix: 16 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · Phone 390×844: Schreibschrift-Vorschau: screenshots/phone/schreiber-schreibschrift-vorschau.png
- Schreiber · Phone 390×844: Mehrseitig: 5 Seiten, PDF 5
- Diagramm-Bot · Desktop 1366×900: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Mindmap Tabs: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · Desktop 1366×900: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle sehr lange Zelle: 1 Seite
- Diagramm-Bot · iPad 1024×768: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · iPad 1024×768: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Mindmap Tabs: 1 Seite
- Diagramm-Bot · iPad 1024×768: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · iPad 1024×768: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle sehr lange Zelle: 1 Seite
- Diagramm-Bot · Phone 390×844: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · Phone 390×844: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Mindmap Tabs: 1 Seite
- Diagramm-Bot · Phone 390×844: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · Phone 390×844: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle sehr lange Zelle: 1 Seite
- Chaos-Bot · Desktop 1366×900: Emoji/RTL-Text: 35 „fehlt“-Chips
- Chaos-Bot · Desktop 1366×900: 20.000 Zeichen: 11 Seiten, Vorschau nach 1277 ms, längster UI-Stillstand 687 ms
- Chaos-Bot · Desktop 1366×900: PDF mit 11 Seiten in 1934 ms, 5528 KB
- Chaos-Bot · Desktop 1366×900: PNG ×11 in 20054 ms
- Chaos-Bot · Desktop 1366×900: Export nach Extremwerten: 1 Datei(en)
- Chaos-Bot · Desktop 1366×900: Doppelklick/Serie: 10 Dateien (Handschrift-…-1.png, Handschrift-…-1.png, Handschrift-….pdf, Handschrift-….pdf, Handschrift-Schrift-…-1.png, Handschrift-Schrift-…-1.png, Handschrift-….pdf, Handschrift-Schrift-…-1.png, Handschrift-…-)
- Chaos-Bot · iPad 1024×768: Emoji/RTL-Text: 35 „fehlt“-Chips
- Chaos-Bot · iPad 1024×768: 20.000 Zeichen: 11 Seiten, Vorschau nach 1780 ms, längster UI-Stillstand 957 ms
- Chaos-Bot · iPad 1024×768: PDF mit 11 Seiten in 2190 ms, 5528 KB
- Chaos-Bot · iPad 1024×768: PNG ×11 in 19902 ms
- Chaos-Bot · iPad 1024×768: Export nach Extremwerten: 1 Datei(en)
- Chaos-Bot · iPad 1024×768: Doppelklick/Serie: 10 Dateien (Handschrift-…-1.png, Handschrift-…-1.png, Handschrift-….pdf, Handschrift-….pdf, Handschrift-Schrift-…-1.png, Handschrift-Schrift-…-1.png, Handschrift-….pdf, Handschrift-…-1.png, Handschrift-Schrift-…-)
- Chaos-Bot · Phone 390×844: Emoji/RTL-Text: 35 „fehlt“-Chips
- Chaos-Bot · Phone 390×844: 20.000 Zeichen: 11 Seiten, Vorschau nach 1239 ms, längster UI-Stillstand 681 ms
- Chaos-Bot · Phone 390×844: PDF mit 11 Seiten in 2108 ms, 5528 KB
- Chaos-Bot · Phone 390×844: PNG ×11 in 19936 ms
- Chaos-Bot · Phone 390×844: Export nach Extremwerten: 1 Datei(en)

## Externe Hosts (im Sandkasten blockiert, nicht als Fehler gewertet)

_Keine._

## Erneut ausführen

```sh
node tests/bots/run.mjs                      # alle Bots, alle Geräte (startet den Dev-Server selbst)
node tests/bots/run.mjs --quick              # reduzierter Durchlauf (wenige Minuten)
node tests/bots/run.mjs --bots=chaos,login --devices=desktop
node tests/bots/run.mjs --base=http://localhost:4200   # gegen einen schon laufenden Server
```

Screenshots landen in `tests/bots/screenshots/`, Downloads in `tests/bots/downloads/` (beides in `.gitignore`).
