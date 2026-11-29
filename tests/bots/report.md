# QA-Bericht – Handschrift-Bots

Stand: 2026-11-29 00:24 · Ziel: `http://localhost:4200` · Modus: vollständig · Dauer: 206 s

**Ergebnis:** 291 Schritte – ✅ 274 · ❌ 14 · ⚠️ 3 (Hinweis, kein Fehler). **15 Befunde** (P0: 2 · P1: 3 · P2: 10).

## Übersicht Bot × Gerät

| Bot | Desktop 1366×900 | iPad 1024×768 | Phone 390×844 |
|---|---|---|---|
| Neuling | ✅ 18/18 | ✅ 18/18 | ❌ 16/18 (2 Fehler) |
| Schreiber | ✅ 11/12 ⚠️1 | ✅ 11/12 ⚠️1 | ✅ 11/12 ⚠️1 |
| Diagramm-Bot | ✅ 16/16 | ✅ 16/16 | ✅ 16/16 |
| Chaos-Bot | ❌ 18/22 (4 Fehler) | ❌ 18/22 (4 Fehler) | ❌ 18/22 (4 Fehler) |
| Offline-Bot | ✅ 11/11 | ✅ 11/11 | ✅ 11/11 |
| Login-Bot | ✅ 18/18 | ✅ 18/18 | ✅ 18/18 |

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
- Beobachtung: glyphs-null.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":null}), Schrift nach Neuladen weg/defekt ‖ glyphs-array.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":[]}) ‖ varianten-kaputt.json [ersetzen]: Schrift ersetzt (4/10 Zeichen übrig), Meldung: „list.forEach is not a function“, App startet nach Neuladen nicht mehr ‖ striche-nan.json [ersetzen]: Schrift ersetzt (2/10 Zeichen übrig), Meldung: „Schrift geladen.“ ‖ cursive-null.json [ersetzen]: Schrift ersetzt (1/10 Zeichen übrig), Meldung: „Schrift geladen.“ ‖ riesig-leer.json [ersetzen]: Schrift ersetzt (0/10 Zeichen übrig), Meldung: „Schrift geladen.“

**P0-2 · Link mit ungültig kodiertem Text (#text=50% Rabatt …) legt die ganze App lahm**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. App im Browser öffnen: http://localhost:4200/#text=50% Rabatt auf alles
  2. Seite lädt, aber Reiter/Knöpfe reagieren nicht, Vorschau fehlt (Skriptfehler „URIError: URI malformed“)
  3. Auch bei dauerhaft gespeichertem Zustand: dieselbe Seite bleibt tot, solange der Link benutzt wird
- Vermutete Ursache: js/main.js:249 – readIncomingText() ruft decodeURIComponent() ohne try/catch auf; die Ausnahme bricht init() ab, bevor Reiter-Klicks (main.js:180), Export-Buttons (main.js:206) und der Editor registriert werden. Dasselbe gilt für ?text= nicht, hier ist URLSearchParams tolerant.
- Beobachtung: wörtliches %: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/js/main.j ‖ abgeschnittenes UTF-8: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/ ‖ nur %: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/js/main.js:158:3 ‖ %ZZ: Reiter tot, Seitenfehler: URIError: URI malformed \|

### P1 – Funktion kaputt

**P1-1 · Beschädigte gespeicherte Daten (IndexedDB) verhindern den Start der App**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Gespeicherte Einstellungen/Schrift beschädigen (z. B. durch Fehler in einem Update oder kaputten Import)
  2. App neu laden → Vorschau/Reiter reagieren nicht, Nutzer kann sich nicht selbst helfen
- Vermutete Ursache: js/main.js:131–143 (init: Werte aus IndexedDB werden ungeprüft übernommen), js/main.js:418 render() ohne try/catch
- Beobachtung: Glyphen kaputt: Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http://

**P1-2 · Ohne IndexedDB (Privatmodus/blockierter Speicher) wirkt „Speichern ✓“ wie kaputt: keine Rückmeldung, Variante erscheint nicht**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Seite mit blockiertem Speicher öffnen (Safari „Privat“, Firefox mit deaktiviertem Speicher)
  2. Meine Schrift → Zeichen zeichnen → „Speichern ✓“
  3. Nichts passiert; in der Konsole steht ein nicht abgefangener Fehler
- Vermutete Ursache: js/editor.js:saveVariant (await saveFont() wirft → renderVariants/renderCharset/onChange laufen nicht), js/store.js:db() (kein Fallback); main.js:163 saveFont: () => store.set(…) ohne catch
- Beobachtung: Varianten sichtbar: 0, Zeichen mit Zähler: 0; Fehler: Seitenfehler: SecurityError: The operation is insecure.

**P1-3 · Schaltfläche „›“ (next-char) liegt außerhalb des Bildschirms und lässt sich nicht antippen (Phone 390×844)**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Viewport 390×844
  2. Reiter „font“ öffnen
  3. „›“ antippen → nichts passiert / nur über seitliches Wischen erreichbar
- Vermutete Ursache: css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)
- Beobachtung: Reiter „font“: Rand rechts 436px bei Viewport-Breite 390px – Seite ist breiter als der Bildschirm

### P2 – Optik / Bedienung

**P2-1 · „Nur Schrift“-Export ist auffallend langsam (6.9 s statt 1.3 s für das ganze Bild)**

- Bot(s): Offline-Bot · Geräte: Desktop 1366×900, Phone 390×844
- Reproduktion:
  1. Schrift anlegen, Text im Reiter Schreiben
  2. „Nur Schrift“ klicken – die Oberfläche steht mehrere Sekunden still
- Vermutete Ursache: js/main.js:504–524 exportCutout() (zeichnet mit 10 px/mm in eine auf die Schrift zugeschnittene Leinwand; deutlich langsamer als exportPng mit 8 px/mm auf der ganzen Seite)
- Beobachtung: {"Bild":1301,"PDF":363,"Nur Schrift":6936} (Desktop 1366×900, Headless-Chromium ohne GPU)

**P2-2 · Element ragt über den Bildschirmrand: aside.panel.charset-panel „Schrift aus GoodNotes übernehm“ (Phone 390×844)**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Viewport 390×844
  2. Reiter „Meine Schrift“ öffnen
- Vermutete Ursache: css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem breitesten Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)
- Beobachtung: Reiter „Meine Schrift“: links 12px, rechts 436px bei Breite 390px

**P2-3 · Element ragt über den Bildschirmrand: div.editor „Druckschrift Schreibschrift Sc“ (Phone 390×844)**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Viewport 390×844
  2. Reiter „Meine Schrift“ öffnen
- Vermutete Ursache: css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem breitesten Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)
- Beobachtung: Reiter „Meine Schrift“: links 12px, rechts 436px bei Breite 390px

**P2-4 · Nach dem GoodNotes-Export bleibt das Papierformat unbemerkt auf „Wie meine GoodNotes-Vorlage“ – Hoch/Quer-Tasten sind danach gesperrt, auch für Bild/PDF**

- Bot(s): Schreiber · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. GoodNotes-Vorlage laden
  2. Text schreiben
  3. „GoodNotes radierbar“ klicken
  4. Dann „Bild“ oder „PDF“ exportieren → Seite hat Vorlagengröße; Querformat lässt sich nicht mehr wählen, bis man das Papierformat von Hand zurückstellt
- Vermutete Ursache: js/main.js:539 writeForTemplate() ruft update({ pageFormat: 'vorlage' }) dauerhaft auf; js/main.js:358 sperrt die Orientierungstasten
- Beobachtung: format=vorlage, Hochformat-Taste disabled=true

**P2-5 · Nach dem Laden einer GoodNotes-Vorlage sind Hoch-/Querformat in Zeitstrahl, Mindmap und Tabelle ausgegraut – ohne Erklärung und ohne dort sichtbaren Weg zurück**

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Reiter GoodNotes → Vorlage laden
  2. Reiter Zeitstrahl (oder Mindmap/Tabelle) öffnen
  3. Querformat antippen: nichts passiert, die Tasten sind grau
- Vermutete Ursache: js/main.js:733–744 loadTemplate() → update({ pageFormat: 'vorlage' }); js/main.js:363–366 syncSettingsUi() sperrt die Tasten; kein Hinweistext in index.html
- Beobachtung: Die Tasten „Hochformat/Querformat“ sind disabled, weil pageFormat = „vorlage“. Das Papierformat lässt sich nur im Reiter „Schreiben“ zurückstellen.

**P2-6 · Seite scrollt waagerecht (Reiter „Meine Schrift (Kopfzeile)“ · Phone 390×844)**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Fenster auf 390×844 stellen
  2. Reiter „Meine Schrift (Kopfzeile)“ öffnen
  3. Seite lässt sich seitwärts verschieben
- Vermutete Ursache: css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem breitesten Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)
- Beobachtung: scrollWidth 436px > Viewport 390px. Überlaufende Elemente: –

**P2-7 · Seite scrollt waagerecht (Reiter „Meine Schrift“ · Phone 390×844)**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Fenster auf 390×844 stellen
  2. Reiter „Meine Schrift“ öffnen
  3. Seite lässt sich seitwärts verschieben
- Vermutete Ursache: css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem breitesten Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)
- Beobachtung: scrollWidth 436px > Viewport 390px. Überlaufende Elemente: div.editor „Druckschrift Schreibschrift Sc“ (12…436); aside.panel.charset-panel „Schrift aus GoodNotes übernehm“ (12…436)

**P2-8 · Vorlagen-Prüfung ist zu lasch: Eine „.goodnotes“-Datei ohne Seiten-Datei und mit Müll in index.events.pb wird als Vorlage akzeptiert und gespeichert**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. GoodNotes-Reiter → Vorlage laden
  2. ZIP wählen, dessen index.notes.pb auf eine nicht vorhandene Seite zeigt
  3. Statt Fehlermeldung „Vorlage gespeichert“; erst GoodNotes lehnt später den Export ab
- Vermutete Ursache: js/goodnotes.js:analyzeTemplate (Zeile ~413: byName.get(page.path)?.data || new Uint8Array() – fehlende Seite wird still durch leere Daten ersetzt)
- Beobachtung: seitenpfad-fehlt.goodnotes → Status „Dateiseitenpfad-fehlt.goodnotes Seitengröße210 × 297 mm Fo“

**P2-9 · Zu kleine Touch-Ziele (< 28 px) auf iPad 1024×768**

- Bot(s): Neuling · Geräte: iPad 1024×768
- Reproduktion:
  1. Viewport 1024×768
  2. Bedienelemente mit dem Finger antippen
- Vermutete Ursache: css/app.css
- Beobachtung: summary „Schrift aus GoodNotes übernehm“ 266×20

**P2-10 · Zu kleine Touch-Ziele (< 28 px) auf Phone 390×844**

- Bot(s): Neuling · Geräte: Phone 390×844
- Reproduktion:
  1. Viewport 390×844
  2. Bedienelemente mit dem Finger antippen
- Vermutete Ursache: css/app.css
- Beobachtung: summary „Schrift aus GoodNotes übernehm“ 390×20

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
| Neuling | Desktop 1366×900 | Reiter „Zeitstrahl“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Mindmap“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „Tabelle“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Desktop 1366×900 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/desktop/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | Desktop 1366×900 | Reiter „GoodNotes“: alle Bedienelemente durchklicken | ✅ |  |  |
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
| Neuling | iPad 1024×768 | Reiter „Zeitstrahl“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Mindmap“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „Tabelle“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/ipad/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | iPad 1024×768 | Reiter „GoodNotes“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | iPad 1024×768 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ✅ |  |  |
| Neuling | iPad 1024×768 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | iPad 1024×768 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | iPad 1024×768 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Neuling | Phone 390×844 | App starten (frisches Profil) | ✅ |  | `screenshots/phone/neuling-app-starten-frisches-profil.png` |
| Neuling | Phone 390×844 | Kopfzeile & Reiterleiste prüfen | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-meine-schrift-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: alle Bedienelemente durchklicken | ❌ | 1 Problem(e) bei 13/16 Elementen: button[button]#next-char „›“: nicht klickbar – locator.tap: Timeout 3500ms exceeded. | `screenshots/phone/neuling-reiter-meine-schrift-alle-bedienelemente-durchklicken.png` |
| Neuling | Phone 390×844 | Reiter „Schreiben“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-schreiben-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Schreiben“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Zeitstrahl“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-zeitstrahl-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Zeitstrahl“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Mindmap“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-mindmap-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Mindmap“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Tabelle“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-tabelle-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Tabelle“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „GoodNotes“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-goodnotes-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „GoodNotes“: alle Bedienelemente durchklicken | ✅ |  |  |
| Neuling | Phone 390×844 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ❌ | locator.tap: Timeout 3500ms exceeded. Call log: [2m - waiting for locator('#next-char')[22m | `screenshots/phone/neuling-zeichenkacheln-meine-schrift-antippen-stichprobe.png` |
| Neuling | Phone 390×844 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | Phone 390×844 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | Phone 390×844 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/desktop/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | Desktop 1366×900 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | Desktop 1366×900 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/desktop/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Desktop 1366×900 | GoodNotes-Vorlage laden | ✅ |  | `screenshots/desktop/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | Desktop 1366×900 | Export-Matrix: 88 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Desktop 1366×900 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/desktop/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | Desktop 1366×900 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | Desktop 1366×900 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/ipad/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | iPad 1024×768 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | iPad 1024×768 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/ipad/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | iPad 1024×768 | GoodNotes-Vorlage laden | ✅ |  | `screenshots/ipad/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | iPad 1024×768 | Export-Matrix: 44 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | iPad 1024×768 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/ipad/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | iPad 1024×768 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | iPad 1024×768 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/phone/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | Phone 390×844 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/phone/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | Phone 390×844 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/phone/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Phone 390×844 | GoodNotes-Vorlage laden | ✅ |  | `screenshots/phone/schreiber-goodnotes-vorlage-laden.png` |
| Schreiber | Phone 390×844 | Export-Matrix: 44 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Phone 390×844 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Phone 390×844 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/phone/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | Phone 390×844 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/phone/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | Phone 390×844 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/desktop/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ✅ |  | `screenshots/desktop/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ✅ |  | `screenshots/desktop/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/desktop/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ✅ |  | `screenshots/desktop/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | Desktop 1366×900 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/ipad/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ✅ |  | `screenshots/ipad/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ✅ |  | `screenshots/ipad/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/ipad/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ✅ |  | `screenshots/ipad/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | iPad 1024×768 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Schrift einspielen (Seeding) + GoodNotes-Vorlage laden | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch) | ✅ |  | `screenshots/phone/diagramm-zeitstrahl-beispiel-zeigt-vorschau-waagerecht-automatisch.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen | ✅ |  | `screenshots/phone/diagramm-zeitstrahl-40-ereignisse-senkrecht-mehrere-seiten-exporte-st.png` |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: „Bunt“ an/aus ändert die Farben | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Zeitstrahl: leer, 1 Ereignis, Datum ohne Text | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer | ✅ |  | `screenshots/phone/diagramm-mindmap-beispiel-tief-verschachtelt-bunt-an-aus-hoch-quer.png` |
| Diagramm-Bot | Phone 390×844 | Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage) | ✅ |  | `screenshots/phone/diagramm-tabelle-markdown-tabelle-aus-chatgpt-ueber-einfuegen-zwische.png` |
| Diagramm-Bot | Phone 390×844 | Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen | ✅ |  | `screenshots/phone/diagramm-tabelle-90-zeilen-seitenumbruch-mit-wiederholter-kopfzeile-e.png` |
| Diagramm-Bot | Phone 390×844 | Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur \|\|\|) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle) | ✅ |  |  |
| Diagramm-Bot | Phone 390×844 | Papiervorlagen in Diagrammen (alle Optionen je Reiter) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/desktop/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | Desktop 1366×900 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/desktop/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | Desktop 1366×900 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/js/main.j ‖ abgeschnittenes UTF-8: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeU | `screenshots/desktop/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Desktop 1366×900 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 6 Problemfälle: glyphs-null.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":null}), Schrift nach Neuladen weg/defekt ‖ glyphs-array.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":[]}) ‖ varianten-kaputt.json [ersetzen]: Schrift ersetzt (4/10 Zeichen übrig), M | `screenshots/desktop/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | Desktop 1366×900 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ❌ | Glyphen kaputt: Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http:// ‖ Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http://localhost:420 | `screenshots/desktop/chaos-beschaedigter-speicher-indexeddb-schrift-einstellungen-vorla.png` |
| Chaos-Bot | Desktop 1366×900 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (0); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/desktop/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Chaos-Bot | iPad 1024×768 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/ipad/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | iPad 1024×768 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/ipad/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | iPad 1024×768 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/js/main.j ‖ abgeschnittenes UTF-8: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeU | `screenshots/ipad/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | iPad 1024×768 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 6 Problemfälle: glyphs-null.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":null}), Schrift nach Neuladen weg/defekt ‖ glyphs-array.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":[]}) ‖ varianten-kaputt.json [ersetzen]: Schrift ersetzt (4/10 Zeichen übrig), M | `screenshots/ipad/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | iPad 1024×768 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ❌ | Glyphen kaputt: Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http:// ‖ Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http://localhost:420 | `screenshots/ipad/chaos-beschaedigter-speicher-indexeddb-schrift-einstellungen-vorla.png` |
| Chaos-Bot | iPad 1024×768 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (0); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/ipad/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Chaos-Bot | Phone 390×844 | Schrift einspielen (Seeding) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Leerer Text: Vorschau ok, Export mit Meldung | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Nur Leerzeichen / Zeilenumbrüche / Tabs | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite | ✅ |  | `screenshots/phone/chaos-emoji-rtl-arabisch-hebraeisch-cjk-kombinierende-zeichen-null.png` |
| Chaos-Bot | Phone 390×844 | HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | 20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen | ✅ |  | `screenshots/phone/chaos-20-000-zeichen-vorschau-export-pdf-png-ui-freeze-messen.png` |
| Chaos-Bot | Phone 390×844 | Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Alle Regler auf Extremwerte (min/max/ungültig) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ❌ | wörtliches %: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeURIComponent (<anonymous>) \| at readIncomingText (http://localhost:4200/js/main.js:249:42) \| at init (http://localhost:4200/js/main.j ‖ abgeschnittenes UTF-8: Reiter tot, Seitenfehler: URIError: URI malformed \| at decodeU | `screenshots/phone/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Phone 390×844 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Schrift laden: kaputte/seltsame JSON-Dateien (Ersetzen und Zusammenführen) – Schrift darf nicht beschädigt werden | ❌ | 6 Problemfälle: glyphs-null.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":null}), Schrift nach Neuladen weg/defekt ‖ glyphs-array.json [ersetzen]: gespeicherte Schrift defekt ({"version":1,"glyphs":[]}) ‖ varianten-kaputt.json [ersetzen]: Schrift ersetzt (4/10 Zeichen übrig), M | `screenshots/phone/chaos-schrift-laden-kaputte-seltsame-json-dateien-ersetzen-und-zus.png` |
| Chaos-Bot | Phone 390×844 | GoodNotes-Vorlage laden: kaputte Dateien → Fehlermeldung, kein Absturz, keine gespeicherte Vorlage | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ❌ | Glyphen kaputt: Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http:// ‖ Seitenfehler: TypeError: strokes.map is not a function \| at clean (http://localhost:4200/js/layout.js:13:45) \| at xHeightOf (http://localhost:420 | `screenshots/phone/chaos-beschaedigter-speicher-indexeddb-schrift-einstellungen-vorla.png` |
| Chaos-Bot | Phone 390×844 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): Zeichnen + Speichern | ❌ | Variante nicht sichtbar (0); Seitenfehler: SecurityError: The operation is insecure. ‖ Seitenfehler: SecurityError: The operation is insecure. | `screenshots/phone/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Offline-Bot | Desktop 1366×900 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/desktop/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | Desktop 1366×900 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: „Anmelden“ zeigt freundliche Meldung | ✅ |  |  |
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
| Offline-Bot | iPad 1024×768 | Offline: „Anmelden“ zeigt freundliche Meldung | ✅ |  |  |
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
| Offline-Bot | Phone 390×844 | Offline: „Anmelden“ zeigt freundliche Meldung | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Wieder online: normale Nutzung, kein hängengebliebener Zustand | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Anmelde-Knopf sichtbar, Dialog öffnet sich | ✅ |  | `screenshots/desktop/login-anmelde-knopf-sichtbar-dialog-oeffnet-sich.png` |
| Login-Bot | Desktop 1366×900 | Validierung: leere Felder werden nicht abgeschickt (Pflichtfeld-Meldung) | ✅ |  | `screenshots/desktop/login-validierung-leere-felder-werden-nicht-abgeschickt-pflichtfel.png` |
| Login-Bot | Desktop 1366×900 | Validierung: ungültige E-Mail („abc“, „a@“, Leerzeichen), zu kurzes Passwort | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | „Passwort vergessen?“ ohne E-Mail → Hinweis; mit E-Mail → Bestätigung | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Falsches Passwort → verständliche Fehlermeldung, Knöpfe wieder aktiv | ✅ |  | `screenshots/desktop/login-falsches-passwort-verstaendliche-fehlermeldung-knoepfe-wiede.png` |
| Login-Bot | Desktop 1366×900 | Netzwerkfehler → „Keine Internetverbindung.“, Ratenlimit → „Zu viele Versuche“ | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Anmelden mit richtigen Daten: Dialog zu, Meldung, Beschriftung „Konto“, Sync-Status | ✅ |  | `screenshots/desktop/login-anmelden-mit-richtigen-daten-dialog-zu-meldung-beschriftung-.png` |
| Login-Bot | Desktop 1366×900 | Konto-Dialog: E-Mail, „Jetzt abgleichen“, Abmelden → zurück auf „Anmelden“ | ✅ |  | `screenshots/desktop/login-konto-dialog-e-mail-jetzt-abgleichen-abmelden-zurueck-auf-an.png` |
| Login-Bot | Desktop 1366×900 | Neues Konto erstellen (E-Mail-Bestätigung automatisch) → angemeldet | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Konto erstellen ohne Auto-Bestätigung: „Fast geschafft“ + Bestätigungsmail erneut senden | ✅ |  | `screenshots/desktop/login-konto-erstellen-ohne-auto-bestaetigung-fast-geschafft-bestae.png` |
| Login-Bot | Desktop 1366×900 | Konto existiert schon / Passwort zu kurz (Server-Antwort) → klare Meldungen | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Dialog schließen: „Schließen“ und Escape; Dialog-Layout auf diesem Gerät | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Sitzung bleibt nach Neuladen erhalten | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Anmelden mit lokaler Schrift und anderer Cloud-Schrift → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/desktop/login-anmelden-mit-lokaler-schrift-und-anderer-cloud-schrift-auswa.png` |
| Login-Bot | Desktop 1366×900 | Cloud-Upload: lokale Schrift landet in der (gefälschten) Cloud-Zeile | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Offline während angemeldet → Status „Offline“, später wieder „gespeichert“ | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | XSS: bösartige E-Mail-Adresse in der Sitzung wird nur als Text gezeigt | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Supabase-Skript nicht erreichbar (CDN blockiert): freundliche Meldung statt Fehler | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Anmelde-Knopf sichtbar, Dialog öffnet sich | ✅ |  | `screenshots/ipad/login-anmelde-knopf-sichtbar-dialog-oeffnet-sich.png` |
| Login-Bot | iPad 1024×768 | Validierung: leere Felder werden nicht abgeschickt (Pflichtfeld-Meldung) | ✅ |  | `screenshots/ipad/login-validierung-leere-felder-werden-nicht-abgeschickt-pflichtfel.png` |
| Login-Bot | iPad 1024×768 | Validierung: ungültige E-Mail („abc“, „a@“, Leerzeichen), zu kurzes Passwort | ✅ |  |  |
| Login-Bot | iPad 1024×768 | „Passwort vergessen?“ ohne E-Mail → Hinweis; mit E-Mail → Bestätigung | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Falsches Passwort → verständliche Fehlermeldung, Knöpfe wieder aktiv | ✅ |  | `screenshots/ipad/login-falsches-passwort-verstaendliche-fehlermeldung-knoepfe-wiede.png` |
| Login-Bot | iPad 1024×768 | Netzwerkfehler → „Keine Internetverbindung.“, Ratenlimit → „Zu viele Versuche“ | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Anmelden mit richtigen Daten: Dialog zu, Meldung, Beschriftung „Konto“, Sync-Status | ✅ |  | `screenshots/ipad/login-anmelden-mit-richtigen-daten-dialog-zu-meldung-beschriftung-.png` |
| Login-Bot | iPad 1024×768 | Konto-Dialog: E-Mail, „Jetzt abgleichen“, Abmelden → zurück auf „Anmelden“ | ✅ |  | `screenshots/ipad/login-konto-dialog-e-mail-jetzt-abgleichen-abmelden-zurueck-auf-an.png` |
| Login-Bot | iPad 1024×768 | Neues Konto erstellen (E-Mail-Bestätigung automatisch) → angemeldet | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Konto erstellen ohne Auto-Bestätigung: „Fast geschafft“ + Bestätigungsmail erneut senden | ✅ |  | `screenshots/ipad/login-konto-erstellen-ohne-auto-bestaetigung-fast-geschafft-bestae.png` |
| Login-Bot | iPad 1024×768 | Konto existiert schon / Passwort zu kurz (Server-Antwort) → klare Meldungen | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Dialog schließen: „Schließen“ und Escape; Dialog-Layout auf diesem Gerät | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Sitzung bleibt nach Neuladen erhalten | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Anmelden mit lokaler Schrift und anderer Cloud-Schrift → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/ipad/login-anmelden-mit-lokaler-schrift-und-anderer-cloud-schrift-auswa.png` |
| Login-Bot | iPad 1024×768 | Cloud-Upload: lokale Schrift landet in der (gefälschten) Cloud-Zeile | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Offline während angemeldet → Status „Offline“, später wieder „gespeichert“ | ✅ |  |  |
| Login-Bot | iPad 1024×768 | XSS: bösartige E-Mail-Adresse in der Sitzung wird nur als Text gezeigt | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Supabase-Skript nicht erreichbar (CDN blockiert): freundliche Meldung statt Fehler | ✅ |  |  |
| Login-Bot | Phone 390×844 | Anmelde-Knopf sichtbar, Dialog öffnet sich | ✅ |  | `screenshots/phone/login-anmelde-knopf-sichtbar-dialog-oeffnet-sich.png` |
| Login-Bot | Phone 390×844 | Validierung: leere Felder werden nicht abgeschickt (Pflichtfeld-Meldung) | ✅ |  | `screenshots/phone/login-validierung-leere-felder-werden-nicht-abgeschickt-pflichtfel.png` |
| Login-Bot | Phone 390×844 | Validierung: ungültige E-Mail („abc“, „a@“, Leerzeichen), zu kurzes Passwort | ✅ |  |  |
| Login-Bot | Phone 390×844 | „Passwort vergessen?“ ohne E-Mail → Hinweis; mit E-Mail → Bestätigung | ✅ |  |  |
| Login-Bot | Phone 390×844 | Falsches Passwort → verständliche Fehlermeldung, Knöpfe wieder aktiv | ✅ |  | `screenshots/phone/login-falsches-passwort-verstaendliche-fehlermeldung-knoepfe-wiede.png` |
| Login-Bot | Phone 390×844 | Netzwerkfehler → „Keine Internetverbindung.“, Ratenlimit → „Zu viele Versuche“ | ✅ |  |  |
| Login-Bot | Phone 390×844 | Anmelden mit richtigen Daten: Dialog zu, Meldung, Beschriftung „Konto“, Sync-Status | ✅ |  | `screenshots/phone/login-anmelden-mit-richtigen-daten-dialog-zu-meldung-beschriftung-.png` |
| Login-Bot | Phone 390×844 | Konto-Dialog: E-Mail, „Jetzt abgleichen“, Abmelden → zurück auf „Anmelden“ | ✅ |  | `screenshots/phone/login-konto-dialog-e-mail-jetzt-abgleichen-abmelden-zurueck-auf-an.png` |
| Login-Bot | Phone 390×844 | Neues Konto erstellen (E-Mail-Bestätigung automatisch) → angemeldet | ✅ |  |  |
| Login-Bot | Phone 390×844 | Konto erstellen ohne Auto-Bestätigung: „Fast geschafft“ + Bestätigungsmail erneut senden | ✅ |  | `screenshots/phone/login-konto-erstellen-ohne-auto-bestaetigung-fast-geschafft-bestae.png` |
| Login-Bot | Phone 390×844 | Konto existiert schon / Passwort zu kurz (Server-Antwort) → klare Meldungen | ✅ |  |  |
| Login-Bot | Phone 390×844 | Dialog schließen: „Schließen“ und Escape; Dialog-Layout auf diesem Gerät | ✅ |  |  |
| Login-Bot | Phone 390×844 | Sitzung bleibt nach Neuladen erhalten | ✅ |  |  |
| Login-Bot | Phone 390×844 | Anmelden mit lokaler Schrift und anderer Cloud-Schrift → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/phone/login-anmelden-mit-lokaler-schrift-und-anderer-cloud-schrift-auswa.png` |
| Login-Bot | Phone 390×844 | Cloud-Upload: lokale Schrift landet in der (gefälschten) Cloud-Zeile | ✅ |  |  |
| Login-Bot | Phone 390×844 | Offline während angemeldet → Status „Offline“, später wieder „gespeichert“ | ✅ |  |  |
| Login-Bot | Phone 390×844 | XSS: bösartige E-Mail-Adresse in der Sitzung wird nur als Text gezeigt | ✅ |  |  |
| Login-Bot | Phone 390×844 | Supabase-Skript nicht erreichbar (CDN blockiert): freundliche Meldung statt Fehler | ✅ |  |  |

## Notizen der Bots

- Neuling · Desktop 1366×900: Externe Hosts: cdn.jsdelivr.net (1 URL)
- Neuling · iPad 1024×768: Externe Hosts: cdn.jsdelivr.net (1 URL)
- Neuling · Phone 390×844: Externe Hosts: cdn.jsdelivr.net (1 URL)
- Schreiber · Desktop 1366×900: Druckschrift: 102 Zeichen / 306 Varianten in 103 s gezeichnet
- Schreiber · Desktop 1366×900: Schreibschrift: 60 Zeichen / 180 Varianten
- Schreiber · Desktop 1366×900: Nach Neuladen: 102 von 102 Zeichen gezeichnet
- Schreiber · Desktop 1366×900: Fehlende Zeichen-Hinweis: keiner
- Schreiber · Desktop 1366×900: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · Desktop 1366×900: Export-Matrix: 176 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · Desktop 1366×900: Schreibschrift-Vorschau: screenshots/desktop/schreiber-schreibschrift-vorschau.png
- Schreiber · Desktop 1366×900: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · iPad 1024×768: Druckschrift: 102 Zeichen / 306 Varianten in 103 s gezeichnet
- Schreiber · iPad 1024×768: Schreibschrift: 60 Zeichen / 180 Varianten
- Schreiber · iPad 1024×768: Nach Neuladen: 102 von 102 Zeichen gezeichnet
- Schreiber · iPad 1024×768: Fehlende Zeichen-Hinweis: keiner
- Schreiber · iPad 1024×768: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · iPad 1024×768: Export-Matrix: 88 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · iPad 1024×768: Schreibschrift-Vorschau: screenshots/ipad/schreiber-schreibschrift-vorschau.png
- Schreiber · iPad 1024×768: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · Phone 390×844: Druckschrift: 102 Zeichen / 306 Varianten in 103 s gezeichnet
- Schreiber · Phone 390×844: Schreibschrift: 60 Zeichen / 180 Varianten
- Schreiber · Phone 390×844: Nach Neuladen: 102 von 102 Zeichen gezeichnet
- Schreiber · Phone 390×844: Fehlende Zeichen-Hinweis: keiner
- Schreiber · Phone 390×844: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · Phone 390×844: Export-Matrix: 88 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · Phone 390×844: Schreibschrift-Vorschau: screenshots/phone/schreiber-schreibschrift-vorschau.png
- Schreiber · Phone 390×844: Mehrseitig: 5 Seiten, PDF 5
- Diagramm-Bot · Desktop 1366×900: Zeitstrahl Seiten: auto/hoch: 1, auto/quer: 1, waagerecht/hoch: 1, waagerecht/quer: 1, senkrecht/hoch: 1, senkrecht/quer: 1
- Diagramm-Bot · Desktop 1366×900: Zeitstrahl 40 Ereignisse senkrecht/130 %: 4 Seiten
- Diagramm-Bot · Desktop 1366×900: Zeitstrahl Farbtöne bunt/einfarbig: 5/1
- Diagramm-Bot · Desktop 1366×900: Mindmap Farbtöne: {"quer-true":4,"quer-false":1,"hoch-true":4,"hoch-false":1}
- Diagramm-Bot · Desktop 1366×900: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Mindmap Tabs: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · Desktop 1366×900: Tabelle 90 Zeilen: 5 Seiten
- Diagramm-Bot · Desktop 1366×900: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Desktop 1366×900: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · Desktop 1366×900: Tabelle sehr lange Zelle: 1 Seite
- Diagramm-Bot · iPad 1024×768: Zeitstrahl Seiten: auto/hoch: 1, auto/quer: 1, waagerecht/hoch: 1, waagerecht/quer: 1, senkrecht/hoch: 1, senkrecht/quer: 1
- Diagramm-Bot · iPad 1024×768: Zeitstrahl 40 Ereignisse senkrecht/130 %: 4 Seiten
- Diagramm-Bot · iPad 1024×768: Zeitstrahl Farbtöne bunt/einfarbig: 5/1
- Diagramm-Bot · iPad 1024×768: Mindmap Farbtöne: {"quer-true":4,"quer-false":1,"hoch-true":4,"hoch-false":1}
- Diagramm-Bot · iPad 1024×768: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · iPad 1024×768: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Mindmap Tabs: 1 Seite
- Diagramm-Bot · iPad 1024×768: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · iPad 1024×768: Tabelle 90 Zeilen: 5 Seiten
- Diagramm-Bot · iPad 1024×768: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · iPad 1024×768: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · iPad 1024×768: Tabelle sehr lange Zelle: 1 Seite
- Diagramm-Bot · Phone 390×844: Zeitstrahl Seiten: auto/hoch: 1, auto/quer: 1, waagerecht/hoch: 1, waagerecht/quer: 1, senkrecht/hoch: 1, senkrecht/quer: 1
- Diagramm-Bot · Phone 390×844: Zeitstrahl 40 Ereignisse senkrecht/130 %: 4 Seiten
- Diagramm-Bot · Phone 390×844: Zeitstrahl Farbtöne bunt/einfarbig: 5/1
- Diagramm-Bot · Phone 390×844: Mindmap Farbtöne: {"quer-true":4,"quer-false":1,"hoch-true":4,"hoch-false":1}
- Diagramm-Bot · Phone 390×844: Mindmap nur Zentrum: 1 Seite
- Diagramm-Bot · Phone 390×844: Mindmap 60 Äste: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Mindmap Tabs: 1 Seite
- Diagramm-Bot · Phone 390×844: Mindmap 12 Ebenen: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Mindmap Markdown-Überschriften: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle Farbtöne bunt/einfarbig: 3/1
- Diagramm-Bot · Phone 390×844: Tabelle 90 Zeilen: 5 Seiten
- Diagramm-Bot · Phone 390×844: Tabelle 1 Spalte: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle ungleiche Zeilen: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle leere Zellen: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle 12 Spalten: 1 Seite · Schrift verkleinert, damit alles draufpasst
- Diagramm-Bot · Phone 390×844: Tabelle nur Trenner: 1 Seite
- Diagramm-Bot · Phone 390×844: Tabelle sehr lange Zelle: 1 Seite
- Chaos-Bot · Desktop 1366×900: Emoji/RTL-Text: 35 „fehlt“-Chips
- Chaos-Bot · Desktop 1366×900: 20.000 Zeichen: 11 Seiten, Vorschau nach 1502 ms, längster UI-Stillstand 779 ms

## Externe Hosts (im Sandkasten blockiert, nicht als Fehler gewertet)

- `cdn.jsdelivr.net`: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/+esm`

## Erneut ausführen

```sh
node tests/bots/run.mjs                      # alle Bots, alle Geräte (startet den Dev-Server selbst)
node tests/bots/run.mjs --quick              # reduzierter Durchlauf (wenige Minuten)
node tests/bots/run.mjs --bots=chaos,login --devices=desktop
node tests/bots/run.mjs --base=http://localhost:4200   # gegen einen schon laufenden Server
```

Screenshots landen in `tests/bots/screenshots/`, Downloads in `tests/bots/downloads/` (beides in `.gitignore`).
