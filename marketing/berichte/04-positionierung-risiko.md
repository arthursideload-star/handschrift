# Bericht 4: Positionierung & Risiko – wie offen mit „ChatGPT-Hausaufgaben“ werben?

*Stand: Dezember 2026. Erstellt vom Agent „Positionierung & Risiko“. Keine Rechtsberatung.*

## 0. So positioniert sich die App heute

Nach außen neutral, in der App ist ChatGPT aber überall genannt, und der Arbeitsblatt-Modus wirkt wie ein fertiger Ablauf zum Abgeben von Lösungen:
- Neutral: Meta-Description „Getippten Text in deine eigene Handschrift umwandeln – als Bild, PDF oder radierbar für GoodNotes.“, Claim „Dein Text – in deiner eigenen Handschrift.“ (`js/auth-gate.js`)
- ChatGPT als Standardquelle: „Text eintippen oder aus ChatGPT einfügen“ (Willkommensseite, Rundgang, Platzhalter in `index.html`), Häkchen „ChatGPT-Formatierung entfernen“, Hilfe „Direkt aus ChatGPT“.
- Am heikelsten: Arbeitsblatt-Feld „2 · Lösung (zum Beispiel aus ChatGPT)“; README „die Lösung (z. B. aus ChatGPT) einfügen …“, „ChatGPT-Text: Einleitung (‚Hier ist die Lösung‘) … werden weggelassen“; Prüfstand „mit typischen ChatGPT-Lösungen“; Regler „Unordentlichkeit“.
- Zusammen gelesen beschreibt das Schritt für Schritt, wie man ChatGPT-Antworten unauffällig abgibt – ein Journalist oder Ad-Reviewer braucht dafür keine eigene Deutung.

## 1. Reichweite und Gegenreaktionen

**Belegt:**
- „Homework Machine“ (Devadath P.R.): ChatGPT + eigene Handschrift auf Plotter, viral auf X (Juli 2024), Kontroverse ums Schummeln; der Erbauer musste nach dem Erwischtwerden 100 Seiten neu schreiben. https://cybernews.com/gadgets/homework-machine-ai-controversy/ · https://www.reddit.com/r/interestingasfuck/comments/1e9d6zp/
- Hackaday/PC Gamer 2023; Bruce Schneier: „detection/detection avoidance arms race“; China 2019: Schreibroboter einer Tochter → Nachricht in China Daily. Übersicht: https://vanja.io/homework-robots/
- Nano Banana Pro löst Matheaufgaben in Nutzer-Handschrift – Times of India: „worrying“. https://timesofindia.indiatimes.com/etimes/trending/ai-wrote-the-answer-in-his-handwriting-the-viral-math-solver-post-is-worrying/articleshow/125531317.cms
- Eigene Tool-Kategorie existiert: https://www.tiktok.com/discover/text-to-handwriting-converter
- **VG Hamburg, 15.12.2025 (Az. 2 E 8786/25):** ChatGPT bei teils zu Hause geschriebener Arbeit = Täuschung, auch ohne ausdrückliches Verbot. https://www.landesrecht-hamburg.de/bsha/document/NJRE001628420 · https://www.noz.de/deutschland-welt/panorama/artikel/duerfen-schueler-bei-hausaufgaben-kuenstliche-intelligenz-nutzen-49819190
- Schulen weichen bewusst auf Handschrift aus, weil KI-Detektoren versagen.

**Einschätzung:** Der „Hack“ verbreitet sich zuverlässig, die Reaktion ist fast immer: Anerkennung für die Technik, Empörung über den Zweck. Bekannt wird das Projekt, nicht ein Produkt.

## 2. Risiken

- **Google Ads:** „Enabling dishonest behavior“ verbietet „Services or products that enable academic dishonesty“. https://support.google.com/adspolicy/answer/6016086 – Einschätzung: auch die Landingpage kann zum Problem werden.
- **TikTok/Meta:** TikTok entfernte Anzeigen von KI-Essay-Mills und sperrte Konten. https://www.fastcompany.com/90951343/ai-essays-advertising-on-meta-and-tiktok · https://www.govtech.com/education/higher-ed/ai-essay-mills-advertise-on-social-media-help-students-cheat
- **Schul-iPads (größtes Risiko):** Schulen sperren mit Jamf einzelne URLs oder nutzen Whitelists. https://community.jamf.com/general-discussions-2/looking-for-blocking-chatgpt-acces-on-ipad-58813 · https://www.jamf.com/de/produkte/jamf-safe-internet/ – Einschätzung: ein Elternbrief „App macht ChatGPT-Hausaufgaben unsichtbar“ reicht für eine Sperre. Für eine iPad-Zielgruppe existenziell.
- **Eigene Schule:** Video mit „Lehrer merkt nix“ vom Schul-iPad kann gegen die Nutzungsordnung verstoßen.
- **Medien:** „Schüler bauen Schummel-App“ liegt näher als „Schüler bauen App“.
- **Nebenbefund:** 13 Verlags-PDFs (u. a. Klett, Westermann) in `tests/arbeitsblatt-real/pdfs/`. Wenn das Repo öffentlich ist: Urheberrechtsrisiko und Angriffsfläche.

## 3. Chancen einer ehrlichen Positionierung

- Legitime Anwendungen: Lernzettel/Mindmaps/Zeitstrahlen, Tafelfotos als eigene Mitschrift, **Barrierefreiheit** (Dysgraphie, motorische Einschränkungen, gebrochene Hand), Lehrkräfte (Tafelbilder, Musterlösungen), Bullet Journal, Karten, Briefe.
- **Presse/Wettbewerbe:** „Zwei Schüler bauen eigenen GoodNotes-Exporter und Texterkennung im Browser“ – Lokalpresse, Schülerzeitung, Jugend forscht. Geht nur mit sauberer Positionierung.

## 4. Empfehlung: Message House

- **Kernversprechen:** „Deine Handschrift. Ohne Handkrampf.“
- **Säule 1 – Wirklich deine Schrift:** einmal zeichnen, Druck-/Schreibschrift, radierbar in GoodNotes.
- **Säule 2 – Schneller lernen:** Lernzettel, Mindmap, Zeitstrahl, Tabelle, Tafelfoto → Text (läuft im Browser, nichts wird hochgeladen).
- **Säule 3 – Für alle, denen Schreiben schwerfällt:** Barrierefreiheit, Verletzungen, Lehrkräfte (Testimonials sammeln).
- **Tonalität:** frech, schülernah, selbstironisch über Handkrampf und Abschreiben – nie über das Täuschen von Lehrkräften.

| Sagen wir | Sagen wir nicht |
|---|---|
| „Abschreiben war gestern – dein Lernzettel schreibt sich selbst.“ | „ChatGPT-Hausaufgaben, die kein Lehrer erkennt.“ |
| „Tafelfoto rein, Mitschrift in deiner Schrift raus.“ | „Undetectable“, „Lehrer merkt nix“, „Hausaufgaben in 10 Sekunden“ |
| „Für alle mit Gips, Krampf oder Dysgraphie.“ | Bilder von Abgabe, Lehrkraft oder Schulgebäude |
| „Deine Notizen, deine Schrift, radierbar in GoodNotes.“ | „Lösung aus ChatGPT einfügen“ in Anzeigen |
| „Sieht aus wie von dir, weil es von dir ist.“ | „Unordentlichkeit hochdrehen, damit's echt aussieht“ |

**Augenzwinkern statt Anleitung:** Witz auf Handkrampf und Tintenflecken, nicht aufs Austricksen. Nie einen Abgabe-Moment zeigen. Standard-Antwort in Kommentaren: „Eure Schule, eure Regeln – wir sind fürs Lernen da.“

**Textvorschläge für App/README (nur Vorschläge):**
- „Text eintippen, einfügen oder Tafel fotografieren“ statt „aus ChatGPT einfügen“.
- Arbeitsblatt-Feld: „2 · Deine Antworten“, darunter „Nutze das nur, wo deine Schule es erlaubt.“
- „ChatGPT-Formatierung entfernen“ → „Formatierung entfernen“.
- README neutral fassen; Regler „Unordentlichkeit“ → „Natürlichkeit“.
- Footer: Impressum, Datenschutz, kurze Fair-Use-Erklärung.

## 5. Rechtliches Minimum (Hinweise, keine Rechtsberatung)

- **Impressum (§ 5 DDG):** sobald Werbung läuft; volljähriger Verantwortlicher (Elternteil) mit ladungsfähiger Anschrift. Heute fehlt der Link im Footer.
- **Datenschutzerklärung (DSGVO):** Konten/E-Mail, Supabase (Serverregion, AV-Vertrag), Cloudflare Worker, jsDelivr-CDN (IP beim Laden von OCR/pdf.js), IndexedDB/localStorage; Löschfunktion und Auskunftsweg.
- **Art. 8 DSGVO:** Altersgrenze 16 für Einwilligung. Konto auf Vertragserfüllung (Art. 6 Abs. 1 lit. b) stützen; Tracking/Pixel bei < 16 nur mit Eltern-Einwilligung. Cookie-Banner nur bei nicht notwendigen Diensten (TDDDG).
- **Werbekennzeichnung:** Kooperationen/Gratis-Leistungen als „Werbung/Anzeige“. https://www.die-medienanstalten.de/service/merkblaetter-und-leitfaeden/leitfaden-werbekennzeichnung-bei-online-medien/ – keine direkten Kaufappelle an Kinder (UWG Anhang Nr. 28).
- **Werbekonten:** Google (18+) und Meta nur über den Elternteil.
- **Urheberrecht:** Verlags-Arbeitsblätter nicht öffentlich ins Repo und nicht in Videos.
- **Schule:** Nutzungsordnung für Schul-iPads lesen, privat filmen.

**Fazit:** Die Funktion nicht verstecken, aber nie als Täuschungshilfe bewerben. Viralität über Humor rund ums Schreiben, Werbekonten und Schul-Zugang über die ehrlichen Säulen schützen.
