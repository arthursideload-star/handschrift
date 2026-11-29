# QA-Bericht – Handschrift-Bots

Stand: 2026-11-29 08:23 · Ziel: `http://localhost:4200` · Modus: vollständig · Dauer: 169 s

**Ergebnis:** 303 Schritte – ✅ 294 · ❌ 6 · ⚠️ 3 (Hinweis, kein Fehler). **5 Befunde** (P0: 1 · P1: 1 · P2: 3).

## Integrierter Stand

Dieser Lauf gilt dem integrierten Stand (`main`, Version 14): Pflicht-Login mit Vollbild-Gate (`js/auth-gate.js`), GoodNotes-Vorlagenliste (`#gn-list .gn-item`, Auswahl `[data-gn-pick]`), Rundgang (`js/tour.js`), Schrift-Prüfung (`js/fontcheck.js`) und Arbeitsspeicher-Fallback im Speicher (`js/store.js`). Alle Bots außer dem Login-Bot arbeiten über `signedIn()` (tests/login-helper.mjs) als angemeldeter Nutzer, der Rundgang gilt dort als gesehen; Neuling und Login-Bot prüfen Gate und Rundgang selbst.

Gegenüber dem ersten Bericht (Version 12) von den Bots als **behoben bestätigt**: Link mit ungültig kodiertem `#text=` (Seite startet), kaputte „Schrift laden“-Dateien (werden mit Meldung abgelehnt, die alte Schrift bleibt unverändert – das wird jetzt als gewollt geprüft, nicht als Fehler gezählt), beschädigte Daten in IndexedDB (App startet), Handy-Layout „Meine Schrift“ (kein seitliches Scrollen mehr, „›“ erreichbar). Die offenen Punkte stehen in der Bug-Liste unten.

## Übersicht Bot × Gerät

| Bot | Desktop 1366×900 | iPad 1024×768 | Phone 390×844 |
|---|---|---|---|
| Neuling | ✅ 20/20 | ✅ 20/20 | ✅ 20/20 |
| Schreiber | ✅ 12/13 ⚠️1 | ✅ 12/13 ⚠️1 | ✅ 12/13 ⚠️1 |
| Diagramm-Bot | ✅ 16/16 | ✅ 16/16 | ✅ 16/16 |
| Chaos-Bot | ❌ 21/22 (1 Fehler) | ❌ 21/22 (1 Fehler) | ❌ 21/22 (1 Fehler) |
| Offline-Bot | ✅ 11/11 | ✅ 11/11 | ✅ 11/11 |
| Login-Bot | ❌ 18/19 (1 Fehler) | ❌ 18/19 (1 Fehler) | ❌ 18/19 (1 Fehler) |

## Priorisierte Bug-Liste

P0 = Absturz/Datenverlust · P1 = Funktion kaputt · P2 = Optik/Bedienung. Gleiche Befunde auf mehreren Geräten sind zusammengefasst.

### P0 – Absturz / Datenverlust

**P0-1 · Endlose Neuladeschleife, wenn der Speicher blockiert ist (IndexedDB gesperrt) und im Konto schon Daten liegen**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Browser mit gesperrtem Website-Speicher (z. B. Firefox ohne Cookies/Speicher) → IndexedDB wirft SecurityError
  2. Anmelden mit einem Konto, in dem schon eine Schrift liegt
  3. Die Seite lädt in Dauerschleife neu
- Vermutete Ursache: js/cloud.js:226–233 writeLocalAndReload() lädt nach „Cloud übernehmen“ neu; js/store.js:21 hält die Sync-Buchführung (meta.userId/lastSyncedAt) nur im Arbeitsspeicher, der beim Neuladen verloren geht → jede Seite sieht wieder „erster Login ohne lokale Schrift“ → adoptCloud (cloud.js:312–329) → wieder Neuladen
- Beobachtung: 59 Seitenladungen in 5 s (Desktop 1366×900); die App ist nicht bedienbar

### P1 – Funktion kaputt

**P1-1 · Login-Gate: Nach „Mail erneut senden“ bleiben alle Knöpfe gesperrt („Bestätigen“, „Schon bestätigt? Weiter“, „Andere E-Mail verwenden“)**

- Bot(s): Login-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Konto erstellen → „Check deine E-Mails“
  2. 60 s warten, „Mail erneut senden“ klicken
  3. Alle anderen Knöpfe auf der Seite sind dauerhaft grau; nur Neuladen oder ein 6-stelliger Code (Auto-Absenden) hilft
- Vermutete Ursache: js/auth-gate.js:454 – busy(null) liefert eine Wiederherstellungsfunktion, die bei form === null sofort zurückkehrt (`if (!form || !form.isConnected) return;`), die Knöpfe werden also nie wieder aktiviert; betrifft actions.resend (Zeile 557) und actions.continue (Zeile 574)
- Beobachtung: gesperrt: Bestätigen, Schon bestätigt? Weiter, Andere E-Mail verwenden

### P2 – Optik / Bedienung

**P2-1 · Nach dem GoodNotes-Export bleibt das Papierformat unbemerkt auf „Wie meine GoodNotes-Vorlage“ – Hoch/Quer-Tasten sind danach gesperrt, auch für Bild/PDF**

- Bot(s): Schreiber · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. GoodNotes-Vorlage laden
  2. Text schreiben
  3. „GoodNotes radierbar“ klicken
  4. Dann „Bild“ oder „PDF“ exportieren → Seite hat Vorlagengröße; Querformat lässt sich nicht mehr wählen, bis man das Papierformat von Hand zurückstellt
- Vermutete Ursache: js/main.js:539 writeForTemplate() ruft update({ pageFormat: 'vorlage' }) dauerhaft auf; js/main.js:358 sperrt die Orientierungstasten
- Beobachtung: format=vorlage, Hochformat-Taste disabled=true

**P2-2 · Nach dem Laden einer GoodNotes-Vorlage sind Hoch-/Querformat in Zeitstrahl, Mindmap und Tabelle ausgegraut – ohne Erklärung und ohne dort sichtbaren Weg zurück**

- Bot(s): Diagramm-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. Reiter GoodNotes → Vorlage laden
  2. Reiter Zeitstrahl (oder Mindmap/Tabelle) öffnen
  3. Querformat antippen: nichts passiert, die Tasten sind grau
- Vermutete Ursache: js/main.js:733–744 loadTemplate() → update({ pageFormat: 'vorlage' }); js/main.js:363–366 syncSettingsUi() sperrt die Tasten; kein Hinweistext in index.html
- Beobachtung: Die Tasten „Hochformat/Querformat“ sind disabled, weil pageFormat = „vorlage“. Das Papierformat lässt sich nur im Reiter „Schreiben“ zurückstellen.

**P2-3 · Vorlagen-Prüfung ist zu lasch: Eine „.goodnotes“-Datei ohne Seiten-Datei und mit Müll in index.events.pb wird als Vorlage akzeptiert und gespeichert**

- Bot(s): Chaos-Bot · Geräte: Desktop 1366×900, iPad 1024×768, Phone 390×844
- Reproduktion:
  1. GoodNotes-Reiter → Vorlage hinzufügen
  2. ZIP wählen, dessen index.notes.pb auf eine nicht vorhandene Seite zeigt
  3. Statt Fehlermeldung erscheint sie in der Liste; erst GoodNotes lehnt später den Export ab
- Vermutete Ursache: js/goodnotes.js analyzeTemplate (fehlende Seite wird still durch leere Daten ersetzt)
- Beobachtung: seitenpfad-fehlt.goodnotes → erscheint in der Vorlagenliste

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
| Neuling | Desktop 1366×900 | Login-Gate (nicht angemeldet): sichtbar, passt auf den Bildschirm | ✅ |  |  |
| Neuling | Desktop 1366×900 | Rundgang: startet beim ersten Besuch, alle Schritte passen auf den Bildschirm, wird gemerkt, „Rundgang starten“ + Übersp | ✅ |  |  |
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
| Neuling | iPad 1024×768 | Login-Gate (nicht angemeldet): sichtbar, passt auf den Bildschirm | ✅ |  |  |
| Neuling | iPad 1024×768 | Rundgang: startet beim ersten Besuch, alle Schritte passen auf den Bildschirm, wird gemerkt, „Rundgang starten“ + Übersp | ✅ |  |  |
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
| Neuling | Phone 390×844 | Login-Gate (nicht angemeldet): sichtbar, passt auf den Bildschirm | ✅ |  |  |
| Neuling | Phone 390×844 | Rundgang: startet beim ersten Besuch, alle Schritte passen auf den Bildschirm, wird gemerkt, „Rundgang starten“ + Übersp | ✅ |  |  |
| Neuling | Phone 390×844 | App starten (frisches Profil) | ✅ |  | `screenshots/phone/neuling-app-starten-frisches-profil.png` |
| Neuling | Phone 390×844 | Kopfzeile & Reiterleiste prüfen | ✅ |  |  |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: öffnen + Layout prüfen | ✅ |  | `screenshots/phone/neuling-reiter-meine-schrift-oeffnen-layout-pruefen.png` |
| Neuling | Phone 390×844 | Reiter „Meine Schrift“: alle Bedienelemente durchklicken | ✅ |  |  |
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
| Neuling | Phone 390×844 | Zeichenkacheln „Meine Schrift“ antippen (Stichprobe) | ✅ |  |  |
| Neuling | Phone 390×844 | Export ohne Schrift: verständliche Meldung statt Absturz | ✅ |  |  |
| Neuling | Phone 390×844 | Einstellungen bleiben nach Neuladen erhalten | ✅ |  |  |
| Neuling | Phone 390×844 | Externe Hosts (im Sandkasten blockiert) auflisten | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/desktop/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | Desktop 1366×900 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | Desktop 1366×900 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/desktop/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Desktop 1366×900 | GoodNotes-Vorlage laden (Liste „Deine GoodNotes-Vorlagen“) | ✅ |  | `screenshots/desktop/schreiber-goodnotes-vorlage-laden-liste-deine-goodnotes-vorlagen.png` |
| Schreiber | Desktop 1366×900 | Export-Matrix: 88 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Desktop 1366×900 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Desktop 1366×900 | Mehrere GoodNotes-Vorlagen: Liste, Art-Erkennung, automatische Wahl nach Papier, Auswahl neben „GoodNotes“ | ✅ |  | `screenshots/desktop/schreiber-mehrere-goodnotes-vorlagen-liste-art-erkennung-automatische-.png` |
| Schreiber | Desktop 1366×900 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/desktop/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | Desktop 1366×900 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/desktop/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | Desktop 1366×900 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/ipad/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | iPad 1024×768 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | iPad 1024×768 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/ipad/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | iPad 1024×768 | GoodNotes-Vorlage laden (Liste „Deine GoodNotes-Vorlagen“) | ✅ |  | `screenshots/ipad/schreiber-goodnotes-vorlage-laden-liste-deine-goodnotes-vorlagen.png` |
| Schreiber | iPad 1024×768 | Export-Matrix: 44 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | iPad 1024×768 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | iPad 1024×768 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | iPad 1024×768 | Mehrere GoodNotes-Vorlagen: Liste, Art-Erkennung, automatische Wahl nach Papier, Auswahl neben „GoodNotes“ | ✅ |  | `screenshots/ipad/schreiber-mehrere-goodnotes-vorlagen-liste-art-erkennung-automatische-.png` |
| Schreiber | iPad 1024×768 | Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung) | ⚠️ | Format wird still auf „Vorlage“ gestellt und bleibt so | `screenshots/ipad/schreiber-nach-goodnotes-export-papierformat-bleibt-vorlage-hoch-quer-.png` |
| Schreiber | iPad 1024×768 | Schreibschrift: Vorschau + Bild + PDF | ✅ |  | `screenshots/ipad/schreiber-schreibschrift-vorschau-bild-pdf.png` |
| Schreiber | iPad 1024×768 | Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Druckschrift: alle Zeichen 3× zeichnen | ✅ |  | `screenshots/phone/schreiber-druckschrift-alle-zeichen-3-zeichnen.png` |
| Schreiber | Phone 390×844 | Druckschrift: Variantenvorschau + Zeichenübersicht stimmen | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreibschrift: Buchstaben 3× zeichnen | ✅ |  | `screenshots/phone/schreiber-schreibschrift-buchstaben-3-zeichnen.png` |
| Schreiber | Phone 390×844 | Neuladen: Schrift bleibt erhalten (IndexedDB) | ✅ |  |  |
| Schreiber | Phone 390×844 | Schreiben: deutschen Absatz tippen, Vorschau erscheint | ✅ |  | `screenshots/phone/schreiber-schreiben-deutschen-absatz-tippen-vorschau-erscheint.png` |
| Schreiber | Phone 390×844 | GoodNotes-Vorlage laden (Liste „Deine GoodNotes-Vorlagen“) | ✅ |  | `screenshots/phone/schreiber-goodnotes-vorlage-laden-liste-deine-goodnotes-vorlagen.png` |
| Schreiber | Phone 390×844 | Export-Matrix: 44 Kombinationen × Bild/PDF | ✅ |  |  |
| Schreiber | Phone 390×844 | Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“ | ✅ |  |  |
| Schreiber | Phone 390×844 | GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche) | ✅ |  |  |
| Schreiber | Phone 390×844 | Mehrere GoodNotes-Vorlagen: Liste, Art-Erkennung, automatische Wahl nach Papier, Auswahl neben „GoodNotes“ | ✅ |  | `screenshots/phone/schreiber-mehrere-goodnotes-vorlagen-liste-art-erkennung-automatische-.png` |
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
| Chaos-Bot | Desktop 1366×900 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ✅ |  | `screenshots/desktop/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Desktop 1366×900 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schrift laden: kaputte/seltsame JSON-Dateien → ablehnen (alte Schrift bleibt) oder nur brauchbare Buchstaben übernehmen | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | GoodNotes-Vorlagen laden: kaputte Dateien → Fehlermeldung, kein Eintrag in der Liste, gültige Vorlagen bleiben | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Desktop 1366×900 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): kein Neuladen-Schleife, Zeichnen + Speichern geht | ❌ | Neuladeschleife: 59 Navigationen in 5 s; Zeichnen im Arbeitsspeicher geht (ohne Cloud-Daten) | `screenshots/desktop/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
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
| Chaos-Bot | iPad 1024×768 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ✅ |  | `screenshots/ipad/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | iPad 1024×768 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Schrift laden: kaputte/seltsame JSON-Dateien → ablehnen (alte Schrift bleibt) oder nur brauchbare Buchstaben übernehmen | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | GoodNotes-Vorlagen laden: kaputte Dateien → Fehlermeldung, kein Eintrag in der Liste, gültige Vorlagen bleiben | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | iPad 1024×768 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): kein Neuladen-Schleife, Zeichnen + Speichern geht | ❌ | Neuladeschleife: 64 Navigationen in 5 s; Zeichnen im Arbeitsspeicher geht (ohne Cloud-Daten) | `screenshots/ipad/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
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
| Chaos-Bot | Phone 390×844 | URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %) | ✅ |  | `screenshots/phone/chaos-url-text-mit-ungueltiger-kodierung-50-rabatt-e0-a4-a-einzeln.png` |
| Chaos-Bot | Phone 390×844 | URL: sehr langer #text= (60.000 Zeichen) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | 300× schneller Reiterwechsel + Tippen dazwischen | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf) | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Schrift laden: kaputte/seltsame JSON-Dateien → ablehnen (alte Schrift bleibt) oder nur brauchbare Buchstaben übernehmen | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | GoodNotes-Vorlagen laden: kaputte Dateien → Fehlermeldung, kein Eintrag in der Liste, gültige Vorlagen bleiben | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | „Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber | ✅ |  |  |
| Chaos-Bot | Phone 390×844 | Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): kein Neuladen-Schleife, Zeichnen + Speichern geht | ❌ | Neuladeschleife: 68 Navigationen in 5 s; Zeichnen im Arbeitsspeicher geht (ohne Cloud-Daten) | `screenshots/phone/chaos-speicher-blockiert-indexeddb-nicht-verfuegbar-z-b-privater-m.png` |
| Offline-Bot | Desktop 1366×900 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/desktop/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | Desktop 1366×900 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Offline: Konto-Dialog zeigt E-Mail, „Jetzt abgleichen“ ist gesperrt, Hinweisband sichtbar | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | Desktop 1366×900 | Wieder online: normale Nutzung, Hinweisband verschwindet | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/ipad/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | iPad 1024×768 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Offline: Konto-Dialog zeigt E-Mail, „Jetzt abgleichen“ ist gesperrt, Hinweisband sichtbar | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | iPad 1024×768 | Wieder online: normale Nutzung, Hinweisband verschwindet | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Erster Besuch (online): Service Worker wird registriert und füllt den Cache | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline (context.setOffline): Neuladen → App öffnet aus dem Cache | ✅ |  | `screenshots/phone/offline-offline-context-setoffline-neuladen-app-oeffnet-aus-dem-cach.png` |
| Offline-Bot | Phone 390×844 | Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: neue Variante zeichnen und speichern (IndexedDB) | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Offline: Konto-Dialog zeigt E-Mail, „Jetzt abgleichen“ ist gesperrt, Hinweisband sichtbar | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache | ✅ |  |  |
| Offline-Bot | Phone 390×844 | Wieder online: normale Nutzung, Hinweisband verschwindet | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Erster Besuch: Gate sichtbar, App gesperrt, kein Zugriff per Tastatur, Layout passt | ✅ |  | `screenshots/desktop/login-erster-besuch-gate-sichtbar-app-gesperrt-kein-zugriff-per-ta.png` |
| Login-Bot | Desktop 1366×900 | Konto erstellen: Prüfmeldungen (leere Felder, ungültige E-Mail, kurzes Passwort, ungleiche Passwörter) | ✅ |  | `screenshots/desktop/login-konto-erstellen-pruefmeldungen-leere-felder-ungueltige-e-mai.png` |
| Login-Bot | Desktop 1366×900 | Anmelden: Prüfmeldungen, Passwort anzeigen/verbergen | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Anmelden mit falschem Passwort: verständliche deutsche Meldung, Formular wieder bedienbar | ✅ |  | `screenshots/desktop/login-anmelden-mit-falschem-passwort-verstaendliche-deutsche-meldu.png` |
| Login-Bot | Desktop 1366×900 | Anmelden erfolgreich: Gate weg, App entsperrt, Konto-Knopf zeigt E-Mail, Ereignis „authed“ | ✅ |  | `screenshots/desktop/login-anmelden-erfolgreich-gate-weg-app-entsperrt-konto-knopf-zeig.png` |
| Login-Bot | Desktop 1366×900 | Sitzung bleibt: Neuladen → direkt in der App, kein Login mehr | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Abmelden: Gate kommt zurück (Reiter „Anmelden“, E-Mail vorbelegt), App gesperrt, Schrift bleibt auf dem Gerät | ✅ |  | `screenshots/desktop/login-abmelden-gate-kommt-zurueck-reiter-anmelden-e-mail-vorbelegt.png` |
| Login-Bot | Desktop 1366×900 | Konto erstellen (Mail-Bestätigung): „Check deine E-Mails“, falscher/richtiger Code, Mail erneut senden | ✅ |  | `screenshots/desktop/login-konto-erstellen-mail-bestaetigung-check-deine-e-mails-falsch.png` |
| Login-Bot | Desktop 1366×900 | Konto erstellen: Mail-Versand fehlgeschlagen → Hinweis + erneut senden; „Andere E-Mail verwenden“ | ❌ | Knöpfe nach „Mail erneut senden“ gesperrt: Bestätigen, Schon bestätigt? Weiter, Andere E-Mail verwenden | `screenshots/desktop/login-konto-erstellen-mail-versand-fehlgeschlagen-hinweis-erneut-s.png` |
| Login-Bot | Desktop 1366×900 | Konto erstellen: automatisch bestätigt → direkt in der App; Konto existiert schon → Hinweis + Anmelden | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Unbestätigtes Konto meldet sich an → Code-Ansicht mit Hinweis; „Schon bestätigt? Weiter“ | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Passwort vergessen: Prüfung, Mail unterwegs, zurück zur Anmeldung | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Link „Passwort zurücksetzen“ (#access_token…&type=recovery): Neues Passwort, Prüfung, danach in der App | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Link aus der Bestätigungsmail (#…&type=signup) → „E-Mail bestätigt ✓“; abgelaufener Link → Hinweis | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Lokale Buchstaben vorhanden: Gate weist darauf hin, dass sie ins Konto übernommen werden | ✅ |  |  |
| Login-Bot | Desktop 1366×900 | Lokale Schrift + andere Schrift im Konto → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/desktop/login-lokale-schrift-andere-schrift-im-konto-auswahldialog-cloud-l.png` |
| Login-Bot | Desktop 1366×900 | Nie angemeldet + offline/Server nicht erreichbar: Gate erklärt „Du brauchst einmal Internet“, Nochmal versuchen | ✅ |  | `screenshots/desktop/login-nie-angemeldet-offline-server-nicht-erreichbar-gate-erklaert.png` |
| Login-Bot | Desktop 1366×900 | Früher angemeldet + Server nicht erreichbar: App öffnet offline mit Hinweisband | ✅ |  | `screenshots/desktop/login-frueher-angemeldet-server-nicht-erreichbar-app-oeffnet-offli.png` |
| Login-Bot | Desktop 1366×900 | Gesperrte Sitzung nach Fehler: gespeicherte Sitzung, aber Token-Erneuerung scheitert → bleibt drin (offline) | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Erster Besuch: Gate sichtbar, App gesperrt, kein Zugriff per Tastatur, Layout passt | ✅ |  | `screenshots/ipad/login-erster-besuch-gate-sichtbar-app-gesperrt-kein-zugriff-per-ta.png` |
| Login-Bot | iPad 1024×768 | Konto erstellen: Prüfmeldungen (leere Felder, ungültige E-Mail, kurzes Passwort, ungleiche Passwörter) | ✅ |  | `screenshots/ipad/login-konto-erstellen-pruefmeldungen-leere-felder-ungueltige-e-mai.png` |
| Login-Bot | iPad 1024×768 | Anmelden: Prüfmeldungen, Passwort anzeigen/verbergen | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Anmelden mit falschem Passwort: verständliche deutsche Meldung, Formular wieder bedienbar | ✅ |  | `screenshots/ipad/login-anmelden-mit-falschem-passwort-verstaendliche-deutsche-meldu.png` |
| Login-Bot | iPad 1024×768 | Anmelden erfolgreich: Gate weg, App entsperrt, Konto-Knopf zeigt E-Mail, Ereignis „authed“ | ✅ |  | `screenshots/ipad/login-anmelden-erfolgreich-gate-weg-app-entsperrt-konto-knopf-zeig.png` |
| Login-Bot | iPad 1024×768 | Sitzung bleibt: Neuladen → direkt in der App, kein Login mehr | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Abmelden: Gate kommt zurück (Reiter „Anmelden“, E-Mail vorbelegt), App gesperrt, Schrift bleibt auf dem Gerät | ✅ |  | `screenshots/ipad/login-abmelden-gate-kommt-zurueck-reiter-anmelden-e-mail-vorbelegt.png` |
| Login-Bot | iPad 1024×768 | Konto erstellen (Mail-Bestätigung): „Check deine E-Mails“, falscher/richtiger Code, Mail erneut senden | ✅ |  | `screenshots/ipad/login-konto-erstellen-mail-bestaetigung-check-deine-e-mails-falsch.png` |
| Login-Bot | iPad 1024×768 | Konto erstellen: Mail-Versand fehlgeschlagen → Hinweis + erneut senden; „Andere E-Mail verwenden“ | ❌ | Knöpfe nach „Mail erneut senden“ gesperrt: Bestätigen, Schon bestätigt? Weiter, Andere E-Mail verwenden | `screenshots/ipad/login-konto-erstellen-mail-versand-fehlgeschlagen-hinweis-erneut-s.png` |
| Login-Bot | iPad 1024×768 | Konto erstellen: automatisch bestätigt → direkt in der App; Konto existiert schon → Hinweis + Anmelden | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Unbestätigtes Konto meldet sich an → Code-Ansicht mit Hinweis; „Schon bestätigt? Weiter“ | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Passwort vergessen: Prüfung, Mail unterwegs, zurück zur Anmeldung | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Link „Passwort zurücksetzen“ (#access_token…&type=recovery): Neues Passwort, Prüfung, danach in der App | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Link aus der Bestätigungsmail (#…&type=signup) → „E-Mail bestätigt ✓“; abgelaufener Link → Hinweis | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Lokale Buchstaben vorhanden: Gate weist darauf hin, dass sie ins Konto übernommen werden | ✅ |  |  |
| Login-Bot | iPad 1024×768 | Lokale Schrift + andere Schrift im Konto → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/ipad/login-lokale-schrift-andere-schrift-im-konto-auswahldialog-cloud-l.png` |
| Login-Bot | iPad 1024×768 | Nie angemeldet + offline/Server nicht erreichbar: Gate erklärt „Du brauchst einmal Internet“, Nochmal versuchen | ✅ |  | `screenshots/ipad/login-nie-angemeldet-offline-server-nicht-erreichbar-gate-erklaert.png` |
| Login-Bot | iPad 1024×768 | Früher angemeldet + Server nicht erreichbar: App öffnet offline mit Hinweisband | ✅ |  | `screenshots/ipad/login-frueher-angemeldet-server-nicht-erreichbar-app-oeffnet-offli.png` |
| Login-Bot | iPad 1024×768 | Gesperrte Sitzung nach Fehler: gespeicherte Sitzung, aber Token-Erneuerung scheitert → bleibt drin (offline) | ✅ |  |  |
| Login-Bot | Phone 390×844 | Erster Besuch: Gate sichtbar, App gesperrt, kein Zugriff per Tastatur, Layout passt | ✅ |  | `screenshots/phone/login-erster-besuch-gate-sichtbar-app-gesperrt-kein-zugriff-per-ta.png` |
| Login-Bot | Phone 390×844 | Konto erstellen: Prüfmeldungen (leere Felder, ungültige E-Mail, kurzes Passwort, ungleiche Passwörter) | ✅ |  | `screenshots/phone/login-konto-erstellen-pruefmeldungen-leere-felder-ungueltige-e-mai.png` |
| Login-Bot | Phone 390×844 | Anmelden: Prüfmeldungen, Passwort anzeigen/verbergen | ✅ |  |  |
| Login-Bot | Phone 390×844 | Anmelden mit falschem Passwort: verständliche deutsche Meldung, Formular wieder bedienbar | ✅ |  | `screenshots/phone/login-anmelden-mit-falschem-passwort-verstaendliche-deutsche-meldu.png` |
| Login-Bot | Phone 390×844 | Anmelden erfolgreich: Gate weg, App entsperrt, Konto-Knopf zeigt E-Mail, Ereignis „authed“ | ✅ |  | `screenshots/phone/login-anmelden-erfolgreich-gate-weg-app-entsperrt-konto-knopf-zeig.png` |
| Login-Bot | Phone 390×844 | Sitzung bleibt: Neuladen → direkt in der App, kein Login mehr | ✅ |  |  |
| Login-Bot | Phone 390×844 | Abmelden: Gate kommt zurück (Reiter „Anmelden“, E-Mail vorbelegt), App gesperrt, Schrift bleibt auf dem Gerät | ✅ |  | `screenshots/phone/login-abmelden-gate-kommt-zurueck-reiter-anmelden-e-mail-vorbelegt.png` |
| Login-Bot | Phone 390×844 | Konto erstellen (Mail-Bestätigung): „Check deine E-Mails“, falscher/richtiger Code, Mail erneut senden | ✅ |  | `screenshots/phone/login-konto-erstellen-mail-bestaetigung-check-deine-e-mails-falsch.png` |
| Login-Bot | Phone 390×844 | Konto erstellen: Mail-Versand fehlgeschlagen → Hinweis + erneut senden; „Andere E-Mail verwenden“ | ❌ | Knöpfe nach „Mail erneut senden“ gesperrt: Bestätigen, Schon bestätigt? Weiter, Andere E-Mail verwenden | `screenshots/phone/login-konto-erstellen-mail-versand-fehlgeschlagen-hinweis-erneut-s.png` |
| Login-Bot | Phone 390×844 | Konto erstellen: automatisch bestätigt → direkt in der App; Konto existiert schon → Hinweis + Anmelden | ✅ |  |  |
| Login-Bot | Phone 390×844 | Unbestätigtes Konto meldet sich an → Code-Ansicht mit Hinweis; „Schon bestätigt? Weiter“ | ✅ |  |  |
| Login-Bot | Phone 390×844 | Passwort vergessen: Prüfung, Mail unterwegs, zurück zur Anmeldung | ✅ |  |  |
| Login-Bot | Phone 390×844 | Link „Passwort zurücksetzen“ (#access_token…&type=recovery): Neues Passwort, Prüfung, danach in der App | ✅ |  |  |
| Login-Bot | Phone 390×844 | Link aus der Bestätigungsmail (#…&type=signup) → „E-Mail bestätigt ✓“; abgelaufener Link → Hinweis | ✅ |  |  |
| Login-Bot | Phone 390×844 | Lokale Buchstaben vorhanden: Gate weist darauf hin, dass sie ins Konto übernommen werden | ✅ |  |  |
| Login-Bot | Phone 390×844 | Lokale Schrift + andere Schrift im Konto → Auswahldialog (Cloud/Lokal/Zusammenführen) | ✅ |  | `screenshots/phone/login-lokale-schrift-andere-schrift-im-konto-auswahldialog-cloud-l.png` |
| Login-Bot | Phone 390×844 | Nie angemeldet + offline/Server nicht erreichbar: Gate erklärt „Du brauchst einmal Internet“, Nochmal versuchen | ✅ |  | `screenshots/phone/login-nie-angemeldet-offline-server-nicht-erreichbar-gate-erklaert.png` |
| Login-Bot | Phone 390×844 | Früher angemeldet + Server nicht erreichbar: App öffnet offline mit Hinweisband | ✅ |  | `screenshots/phone/login-frueher-angemeldet-server-nicht-erreichbar-app-oeffnet-offli.png` |
| Login-Bot | Phone 390×844 | Gesperrte Sitzung nach Fehler: gespeicherte Sitzung, aber Token-Erneuerung scheitert → bleibt drin (offline) | ✅ |  |  |

## Notizen der Bots

- Neuling · Desktop 1366×900: Rundgang: 7 Schritte
- Neuling · Desktop 1366×900: Externe Hosts: keine
- Neuling · iPad 1024×768: Rundgang: 7 Schritte
- Neuling · iPad 1024×768: Externe Hosts: keine
- Neuling · Phone 390×844: Rundgang: 7 Schritte
- Neuling · Phone 390×844: Externe Hosts: keine
- Schreiber · Desktop 1366×900: Druckschrift: 102 Zeichen / 306 Varianten in 101 s gezeichnet
- Schreiber · Desktop 1366×900: Schreibschrift: 60 Zeichen / 180 Varianten
- Schreiber · Desktop 1366×900: Nach Neuladen: 102 von 102 Zeichen gezeichnet
- Schreiber · Desktop 1366×900: Fehlende Zeichen-Hinweis: keiner
- Schreiber · Desktop 1366×900: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · Desktop 1366×900: Export-Matrix: 176 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · Desktop 1366×900: Schreibschrift-Vorschau: screenshots/desktop/schreiber-schreibschrift-vorschau.png
- Schreiber · Desktop 1366×900: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · iPad 1024×768: Druckschrift: 102 Zeichen / 306 Varianten in 102 s gezeichnet
- Schreiber · iPad 1024×768: Schreibschrift: 60 Zeichen / 180 Varianten
- Schreiber · iPad 1024×768: Nach Neuladen: 102 von 102 Zeichen gezeichnet
- Schreiber · iPad 1024×768: Fehlende Zeichen-Hinweis: keiner
- Schreiber · iPad 1024×768: Matrix: 11 Papiere × 4 Farben × 2 Formate × 3 Stiftdicken
- Schreiber · iPad 1024×768: Export-Matrix: 88 Dateien geprüft (PNG/PDF), 0 Auffälligkeiten
- Schreiber · iPad 1024×768: Schreibschrift-Vorschau: screenshots/ipad/schreiber-schreibschrift-vorschau.png
- Schreiber · iPad 1024×768: Mehrseitig: 5 Seiten, PDF 5
- Schreiber · Phone 390×844: Druckschrift: 102 Zeichen / 306 Varianten in 102 s gezeichnet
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
