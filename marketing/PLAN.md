# Marketing-Automatisierung: 5 TikTok- + 5 Instagram-Kanäle für „Deine Handschrift“

Stand: 29.11.2026 · Status: **Plan, noch nichts gebaut** · Zielgruppe dieses Dokuments: die Session, die das umsetzt (und der Projektinhaber, der entscheidet).

Dieses Dokument trennt bewusst **Geprüftes** (mit Quelle, siehe Abschnitt 11) von **Annahmen** (mit „Annahme“ markiert). Zu Reichweite und Conversion in dieser Nische gibt es **keine harten Daten**, die Schätzungen dazu sind Erfahrungswerte und kein Beleg. Deshalb ist der Plan als 28-Tage-Test mit Abbruchkriterien gebaut, nicht als Versprechen.

---

## 0. Kurzfassung

1. **Composio ist für TikTok der falsche Weg.** Composio bietet für TikTok kein verwaltetes OAuth. Man braucht eine eigene TikTok-Developer-App. Solange TikTok diese App nicht geprüft hat („Audit“), sind **alle** per API gepostete Videos **privat** (`SELF_ONLY`), und es dürfen nur 5 Nutzer pro 24 h posten. Der Audit hat keine veröffentlichte Bearbeitungszeit, und TikTok lehnt Apps „für den eigenen Gebrauch“ tendenziell ab.
   → **Lösung:** ein Posting-Dienst, dessen TikTok-App schon geprüft ist (Erstwahl: **Blotato**, Alternativen: Zernio, Upload-Post). Der postet auf TikTok **und** Instagram. Composio wird dann gar nicht gebraucht (für Instagram allein wäre es möglich, aber ein Werkzeug weniger ist besser).
2. **5 Accounts: ja, aber als 5 verschiedene Formate, nie dasselbe Video auf allen.** TikToks Richtlinien führen „Automatisierung, um viele Accounts zu betreiben oder repetitive Inhalte zu senden“ als Spam, und wiederverwendetes Material „ohne etwas Neues“ ist für die For-You-Seite nicht zugelassen. Gleiches Video auf 5 Accounts ist also die schlechteste Option.
3. **Beste Videos für dieses Produkt:** (a) echte Ergebnisse der App, Strich für Strich geschrieben („satisfying“), (b) Lernzettel/Zeitstrahl/Mindmap in Sekunden, (c) echte iPad-Aufnahmen inkl. „Radieren in GoodNotes“, (d) Meme-Format „In dieser Stadt …“ als **Verpackung** um einen echten Produktmoment, (e) „Echt oder Fake?“-Vergleich. Voll-KI-Skits nur als begrenztes Experiment.
4. **Automatisierung lohnt sich**, weil das Produkt selbst das Video liefert: Die App erzeugt die Handschrift als Vektor-Striche, daraus rendern wir Videos **kostenlos in der Cloud** (Headless-Chromium + ffmpeg). Teure KI-Videogeneratoren sind nicht nötig.
5. **Menschliche Freigabe bleibt drin:** Claude erzeugt wöchentlich einen Batch (35 Videos), du gibst in ca. 10 Minuten frei, täglich rendert und postet eine GitHub Action. Voll autonom erst, wenn die Qualität über Wochen stimmt.
6. **Nach 28 Tagen wird entschieden:** die 2 schwächsten Formate sterben, die stärksten werden ausgebaut. Gemessen wird **Anmeldungen pro 1000 Views**, nicht Views.

---

## 1. Antworten auf deine Fragen

### 1.1 Lohnen sich 5 Accounts?

**Ja, als Experiment, nicht als Dauerzustand.**

- Jedes neue Video bekommt auf TikTok zunächst eine kleine Testgruppe. Mehr Videos in klar unterschiedlichen Formaten = mehr Würfe und vor allem **schnelleres Lernen**, welches Format bei Schülern/Studenten zündet. Das ist der eigentliche Wert der 5 Accounts.
- Nischen-Accounts werden von der Empfehlung besser eingeordnet als ein Misch-Account (Quellen sprechen von „Micro-Virality“ und dass spezifische Inhalte generische schlagen). Ein Account „alles über Handschrift“ wäre unschärfer als fünf scharfe.
- **Kosten:** Pro Account nur die Einrichtung. Die Produktion ist durch Rendering fast kostenlos; der Engpass ist **Qualität**, nicht Menge: 35 gute Videos pro Woche sind nur mit Vorlagen und Freigabe realistisch.
- **Risiko:** Fünf Accounts mit automatisiertem Posting sind das Muster, das Spam-Erkennung sucht. Gegenmittel in Abschnitt 6. Ein Restrisiko, dass Accounts eingeschränkt werden, bleibt. Deshalb: **keine Abhängigkeit** (die Website/App ist davon nicht betroffen), und die Accounts sind austauschbar.
- Die 28-Tage-Regel (Abschnitt 7) beendet den Betrieb schwacher Accounts frühzeitig.

### 1.2 Alle Videos auf alle Accounts?

**Nein.** Siehe Kurzfassung Punkt 2. Jeder Account bekommt eigene, inhaltlich unterschiedliche Videos. **Plattformübergreifend** ist Wiederverwendung dagegen unproblematisch: Das TikTok-Video von Account A läuft als Reel auf Instagram-Account A (ohne TikTok-Wasserzeichen, wir exportieren selbst). Also: 5 TikTok-Accounts + 5 Instagram-Accounts, je Paar ein Format, gleicher Handle.

### 1.3 Was kommt besser an: Automatisiertes oder selbst gemachtes?

Ehrliche Antwort: **Beides, in einer festen Mischung.** Belegbar ist nur, dass das Genre „Satisfying/ASMR Handschrift & iPad-Notizen“ auf TikTok existiert (Suchtreffer). Ob die automatisch gerenderte Version genauso gut läuft wie echte Aufnahmen, wissen wir nicht, das misst der Test.

| Typ | Stärke | Schwäche | Rolle im Plan |
|---|---|---|---|
| **Gerenderte App-Ergebnisse** (Strich für Strich) | Echt, markentreu, 100 % automatisierbar, kostenlos, unendlich variierbar | Wirkt schneller „generisch“, kein Mensch | Rückgrat (Kanäle A, B, E) |
| **Echte iPad-Aufnahmen** (du, 30–45 min pro Monat) | Vertrauen, zeigt „radierbar in GoodNotes“, was gerendert nicht geht | Braucht dich einmal pro Monat | Kanal C, plus Zwischenschnitte |
| **Meme „In dieser Stadt …“** | Sehr hohes Views-Potenzial (Beispiel mit 20,7 Mio. Views gefunden) | Gesättigt, kurze Halbwertszeit, Publikum oft jünger/Roblox, **Views ≠ Nutzer**; viele Beispiele hängen an einem Meme-Sound, den man per API **nicht auswählen** kann (nur Ton im Video selbst; Annahme, im Spike prüfen) | Kanal D, als Hülle um einen echten Produktmoment (siehe 2) |
| **Voll-KI-Videos** (Skits) | Skalierbar | Teuer pro Clip, Konsistenz schwer, Kennzeichnungspflicht für realistische KI, wirkt schnell nach „KI-Müll“ | Nur Phase 6, begrenzt |

**Meine Empfehlung zu „In this town“:** nicht komplett ablehnen, aber nicht als Hauptkanal. Die gute Variante: 3–4 s Meme-Hook („In dieser Stadt schreibt jeder seine Zusammenfassung von Hand … außer mir.“), danach sofort der **echte Produktmoment** (Text wird in deiner Handschrift geschrieben). So bekommt das Meme-Publikum sofort die Auflösung, und die Automatisierung bleibt einfach.

**Markenrisiko:** Nicht als „Lehrer austricksen / Betrug“ vermarkten. Der Winkel „Lernzettel/Zusammenfassungen in meiner Handschrift, schneller fertig“ trägt genauso und ist sicherer (Plattform, Presse, Schulen).

### 1.4 Funktioniert die Automatisierung und bringt sie etwas?

- **Technisch: ja.** Rendern (Headless-Chromium + ffmpeg), hochladen (R2), posten (Posting-Dienst per API) sind erprobte Bausteine. Die kritische Stelle ist das **öffentliche Posten** auf TikTok, und die wird in Phase 1 als erstes getestet, bevor irgendetwas anderes gebaut wird.
- **Wirkung: unbekannt, aber billig zu testen.** Realistische Erwartung (Annahme, Erfahrungswert): Die meisten Videos neuer Accounts bleiben im Bereich einiger Hundert Views; Ausreißer sind der Zweck des Systems. Wenn nach 28 Tagen kein Format Ausreißer oder brauchbare Anmeldungsraten zeigt, ist die Antwort „nein, das lohnt nicht“, und wir haben fast nichts verbrannt.
- **Was sicher wirkt:** TikTok-Suche ist inzwischen eine Entdeckungsquelle. Videos mit konkreten Suchbegriffen („Handschrift Schriftart iPad“, „GoodNotes Vorlage“, „Zusammenfassung schneller schreiben“) in Text-Overlay und Caption bringen auch kleine Accounts Dauerläufer.

### 1.5 Warum nicht Composio?

| | TikTok | Instagram |
|---|---|---|
| Composio | Kein Composio-OAuth, eigene TikTok-App nötig, ohne Audit nur privat, 5 Posting-Nutzer/24 h, Audit-Dauer offen | Posting möglich (Business/Creator-Konto nötig); **Annahme:** Composio-OAuth vorhanden, in Phase 1 prüfen |
| Posting-Dienst mit geprüfter App | Öffentlich posten sofort möglich, 25 Posts/Konto/24 h | Reels per API, Meta-Limit 100 Posts/24 h/Konto |

Dein Browser-Login bei TikTok in Chrome wird **nicht** für Automatisierung benutzt: Browser-Automation auf einem eingeloggten Konto verstößt gegen die Nutzungsbedingungen, ist fragil und gefährdet das Konto. Der Posting-Dienst ist der saubere Weg.

**Notfall-Plan, falls öffentliches Posten nicht klappt:** TikTok-„Upload in den Posteingang“ (kein Audit nötig). Das Video landet als Entwurf in der App, du tippst einmal pro Account auf „Posten“ (ca. 5 min/Tag).

---

## 2. Die fünf Kanäle

Gemeinsame Regeln: Deutsch (App und Domain sind deutsch; Annahme: DACH-Schüler/Studenten mit iPad zuerst, Englisch später als eigener Test), Format 1080×1920, 9:16, 8–20 s, Text-Overlay in der sicheren Zone (TikToks Oberfläche verdeckt unten ca. 20 % und rechts), 1 Video/Tag/Account, Link in der Bio (Business-Account; **Annahme**, dass ein Link dort ohne 1000 Follower geht, prüfen).

| # | Kanal (Arbeitsname) | Format | Quelle des Videos | Produktion | Ziel |
|---|---|---|---|---|---|
| **A** | *Satisfying* | Text wird Strich für Strich auf Papier geschrieben, Stift-ASMR, kein Sprecher, Schleife | Gerendert aus der App | 100 % auto | Reichweite, Wiedersehen |
| **B** | *Lernzettel* | „Geschichte-Zeitstrahl in 10 s“, Mindmap/Tabelle entsteht von Hand | Gerendert (`diagrams.js`) | 100 % auto | Suchtreffer, Anmeldungen |
| **C** | *iPad & GoodNotes* | Echte Bildschirmaufnahmen: Datei in GoodNotes öffnen, **alles radieren**, ChatGPT-Text → Handschrift, Tipps | Du filmst 1×/Monat einen Stapel Clips, Automatik schneidet, untertitelt, setzt Hooks | halb auto | Vertrauen, Anmeldungen |
| **D** | *Memes* | „In dieser Stadt …“, POV, Reaktions-Skits | 3–4 s Hook (Text/Stock/KI-Loop) + **echter Render** als Auflösung | auto + Hook-Bibliothek | Reichweite, Wiedererkennung |
| **E** | *Echt oder Fake?* | Zwei Handschriften nebeneinander (echt von dir / gerendert), Zuschauer raten im Kommentar | Render + dein echtes Handschrift-Foto | auto | Kommentare (starkes Signal) |

Instagram: je Kanal dasselbe Video als Reel auf dem Instagram-Account mit gleichem Namen (Caption anders formuliert, weniger Hashtags).

Später (nicht jetzt): YouTube Shorts mit denselben Dateien, wenn der Posting-Dienst es kann.

---

## 3. Architektur

```
Wöchentlich (Claude-Session / geplanter Task, du gibst frei)
  └─ erzeugt marketing/queue/KW-xx.json   (35 Einträge: Text, Hook, Caption, Vorlage)
       └─ du: Review (Pull Request oder Chat) → status: "approved"

Täglich ca. 03:00 UTC (GitHub Action, Cron)
  1. liest die heute freigegebenen Einträge (5 Stück)
  2. rendert je Eintrag MP4  (Playwright + eigene Render-Seite + ffmpeg)
  3. lädt MP4 nach Cloudflare R2 (öffentliche URL)
  4. ruft Posting-Dienst per API:  TikTok + Instagram, geplanter Zeitpunkt je Konto (±Jitter)
  5. schreibt state/log (Post-IDs, Status) zurück, bei Fehler: Benachrichtigung

Wöchentlich (selbe Session wie der Batch)
  └─ holt Statistiken je Account, schreibt marketing/stats/KW-xx.json + Kurzbericht
```

**Warum so?**
- **Rendern in GitHub Actions**, weil ffmpeg und Chromium dort laufen (ein Cloudflare Worker kann das nicht). Kosten: im Rahmen der freien Minuten (Schätzung: 5 Videos × ~3 min × 30 Tage ≈ 450 min/Monat; vor Start gegen das Kontingent des Repos prüfen).
- **KI-Erzeugung nur in den Claude-Sessions** (Texte, Hooks, Sprecher via ElevenLabs, Musik/SFX via Artlist, Kennzahlen). Die tägliche CI braucht deshalb **keine KI-Schlüssel**, nur zwei Geheimnisse: Posting-Dienst-Key und R2-Zugang. Weniger Angriffsfläche, kein Überraschungs-Rechnungsrisiko.
- **Posten über den Dienst-Scheduler** (Zeitpunkt wird mitgegeben) statt GitHub-Cron-Genauigkeit (kann Minuten verspäten).
- **Repo-Hygiene:** `scripts/build-worker.mjs` packt nur eine feste Liste (`SITE`) in den Worker. `marketing/` landet **nicht** auf deinehandschrift.com. Beim Anlegen trotzdem gegenprüfen.
- Das Verzeichnis `marketing/` wird **nicht** mit der App deployt und hat eigene `package.json` (Playwright ist im Repo schon durch die Tests vorhanden).

Geplantes Layout:

```
marketing/
  PLAN.md                    (diese Datei)
  README.md                  Bedienung, Notbremse, Fehlersuche
  config/accounts.json       5 Kanäle: Handle, Format, Papier/Stift, Posting-Fenster, Hashtag-Pool, IG-Account-ID
  assets/
    schrift.json             die Marken-Handschrift (Export „Schrift sichern“) – du zeichnest sie einmal
    audio/                   lizenzierte Stift-/Papier-SFX und Musik (einmal geladen, Lizenz notieren)
    clips/                   deine iPad-Aufnahmen (Kanal C), ggf. in R2 statt Git
  render/
    scene.html               importiert ../../js/layout.js, render.js, paper.js, diagrams.js; Auth-frei
    render-video.mjs         Playwright → Frames → ffmpeg → MP4
    templates/               a-satisfying.mjs, b-lernzettel.mjs, c-clip.mjs, d-meme.mjs, e-echt-fake.mjs
  queue/KW-48.json …         Wochen-Batches
  state/posted.json          Idempotenz: was wurde schon gepostet (Post-ID je Eintrag)
  stats/                     Wochenstatistiken
  scripts/
    daily.mjs                lesen → rendern → hochladen → posten → Log
    post.mjs                 dünner Adapter zum Posting-Dienst (austauschbar)
    validate-queue.mjs       Schema- und Regelprüfung
.github/workflows/marketing-daily.yml
```

---

## 4. Umsetzung in Phasen (für die Opus-Session)

Reihenfolge ist Absicht: **erst das Riskanteste testen**, dann bauen.

### Phase 0: Vorbereitung durch den Inhaber (ca. 1–2 h, kein Code)

- [ ] 5 TikTok-Accounts + 5 Instagram-Accounts anlegen (**von Hand, auf dem Handy**, je eigene E-Mail, Instagram als Creator/Business). Profilbild, Bio, Link auf `deinehandschrift.com/?src=tt-a` usw. 2–3 Tage normal benutzen (ansehen, folgen), bevor automatisiert gepostet wird.
- [ ] Marken-Handschrift: in der App einmal die Schrift zeichnen (iPad, ruhige Hand, Druckschrift **und** Schreibschrift), „Schrift sichern“ → Datei bereitstellen (`marketing/assets/schrift.json`).
- [ ] Posting-Dienst wählen und **Preis für 5 TikTok + 5 Instagram-Konten prüfen**. Blotatos Solo-Tarif erlaubt laut Herstellerseite höchstens 3 verschiedene TikTok-Konten in 24 h, also wird ein höherer Tarif nötig sein (Preis hier **nicht geprüft**). Erst Testzugang, dann zahlen.
- [ ] Optional, aber stark: 10–15 kurze iPad-Bildschirmaufnahmen (Radieren in GoodNotes, Text einfügen → Handschrift, Export) für Kanal C.
- [ ] Entscheidungen aus Abschnitt 10 bestätigen oder korrigieren.

### Phase 1: Spike „Kann ich öffentlich posten?“ (½ Tag)  ← **Gate für alles Weitere**

1. Ein Testvideo (ffmpeg-generiert, 1080×1920, H.264/AAC, 10 s) auf R2 legen (Bucket per Cloudflare-MCP/API anlegen, öffentliche Domain z. B. `media.deinehandschrift.com`, oder zunächst r2.dev).
2. Über den Posting-Dienst **öffentlich** auf **einem** TikTok-Testaccount und **einem** Instagram-Account posten (API **und** MCP/Claude-Weg ausprobieren).
3. Prüfen: wirklich öffentlich (ohne Login sichtbar), Caption/Hashtags ok, Flag „KI-generiert“ setzbar, Zeitplan-Parameter funktioniert, Fehlermeldungen lesbar, tatsächliche Limits des gebuchten Tarifs, ob ein Business-Konto problemlos verbunden werden kann.
4. Zusätzlich klären: Kann man per API einen TikTok-Sound wählen? (Annahme: nein.)
5. **Ergebnis dokumentieren.** Gate: Klappt öffentliches Posten nicht, wechselt der Plan auf Dienst B, dann auf „Posteingang-Entwurf“ (1.5). Test-Posts danach löschen.

### Phase 2: Render-Engine (1–2 Tage)

Ziel: `node marketing/render/render-video.mjs queue/KW-48.json#id` erzeugt ein fertiges MP4.

- `scene.html` ist eine **auth-freie** Seite, die nur die reinen Module des Repos importiert (`layout.js`, `render.js`, `paper.js`, `diagrams.js`, `geom.js`) und die Marken-Schrift aus `assets/schrift.json` lädt. **Nicht** die App mit Login starten. Format der Schrift-Datei aus `js/store.js`/`js/cloud.js` ableiten.
- **Strich-Animation:** `layoutText()` liefert Striche als Punktfolgen in Schreibreihenfolge; die Animation zeichnet Striche nach Fortschritt `t` (Punkt für Punkt mit konstanter Schreibgeschwindigkeit, Pausen zwischen Wörtern). Die Funktion `window.renderFrame(t)` ist **deterministisch** (kein Zufall außer festem Seed), damit Frames reproduzierbar sind.
- **Frames:** Playwright schaltet pro Frame (30 fps) `renderFrame(t)` und macht `page.screenshot` oder `canvas.toBlob`, per Pipe in ffmpeg (`libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart`). Text-Overlays als HTML/CSS in derselben Seite (sicher in der Safe-Zone), mit installierten Schriften in der CI.
- **Ton:** Stift-/Papier-SFX (einmal aus Artlist laden, **Lizenz für Social Media prüfen**, dokumentieren), optional Musik, optional Sprecher (ElevenLabs, Datei kommt aus dem Batch). **Kein Trend-Sound/keine fremde Musik eingebrannt** (Urheberrecht, Instagram stumm schaltet sowas).
- **Vorlagen** a–e laut Abschnitt 2. Papier/Stift/Farbe je Kanal fest, innerhalb eines Kanals mit kleiner Variation (Papier, Farbe, Schreibtempo, Schriftgröße, Hook-Platzierung), damit Videos **nicht** pixelidentisch aussehen.
- **Akzeptanz:** Jede Vorlage rendert in unter 3 min auf einem GitHub-Runner; Screenshot-Test gegen Referenzbild; 1080×1920, ≤ 50 MB, Audio 44,1/48 kHz; ein Test, dass derselbe Eintrag zweimal gerendert dasselbe Video ergibt.

### Phase 3: Queue, Schema, Wochen-Batch (1 Tag)

- JSON-Schema + `validate-queue.mjs` (Abschnitt 5). Regeln: Länge, Pflichtfelder, kein identischer Hook in 14 Tagen je Account, Hashtag-Limit, keine verbotenen Aussagen (Abschnitt 6).
- Batch-Prompt/Skill im Repo: erzeugt 35 Einträge je Woche (7 × 5) mit **konkreten Inhalten** (echte Zeitstrahl-Themen, echte Lernzettel-Themen aus Schulfächern, Hooks), abwechslungsreich.
- Review-Weg: Batch als Pull Request/Entwurf; du setzt `status: "approved"` (oder bestätigst im Chat, Claude setzt es). Alles ohne Freigabe wird **nicht** gepostet.
- Optional: geplanter Claude-Task jeden Sonntag erzeugt den Batch und meldet sich zur Freigabe.

### Phase 4: Tägliche Pipeline (1 Tag)

- `.github/workflows/marketing-daily.yml`: Cron + manueller Start (`workflow_dispatch` mit `dry_run`), Node 22, Playwright-Chromium, ffmpeg, Schriften.
- `daily.mjs`: heutige freigegebene Einträge lesen → rendern → R2 → `post.mjs` → `state/posted.json`.
- **Idempotenz:** Vor dem Posten prüfen, ob der Eintrag in `posted.json` steht; nach der Antwort **sofort** speichern; bei Wiederholung nie doppelt posten.
- **Zeitpunkte:** je Konto ein festes Fenster (Annahme: 16–21 Uhr Mitteleuropäische Zeit) plus Zufallsverschiebung ±25 min, keine zwei Konten zur gleichen Minute. Sommer-/Winterzeit im Skript berücksichtigen.
- **Fehlerbehandlung:** Dienst-Fehler → 2 Wiederholungen mit Wartezeit, dann Eintrag `failed` + Benachrichtigung (GitHub-Issue oder E-Mail). Teilausfälle (TikTok ok, Instagram fehlgeschlagen) einzeln wiederholbar.
- **Notbremse:** Datei `marketing/PAUSE` oder Repo-Variable `MARKETING_PAUSED=1` → Workflow beendet sich sofort, ohne zu posten.
- **Geheimnisse** nur als GitHub-Secrets (`POSTING_API_KEY`, `R2_*`), nie im Repo, nie in Logs.
- **Akzeptanz:** Trockenlauf rendert 5 Videos ohne zu posten; Echtlauf postet genau 5 und beim zweiten Start 0; absichtlich falscher API-Key erzeugt eine Fehlermeldung und keinen Absturz mit Teilzustand.

### Phase 5: Messen (½ Tag, läuft dann weiter)

- Anmeldung nach Quelle: Link-Parameter `?src=tt-a … ig-e` beim Aufruf erfassen und bei der Registrierung (Supabase) speichern; `cloud.js` / `auth-gate.js` dafür ansehen. **Datenschutz:** nur die Kennung der Quelle, keine Tracking-Cookies; cookielose Cloudflare-Web-Analytics reicht für Besuche. Datenschutzerklärung der App prüfen/anpassen.
- Wöchentliche Statistik je Video (Views, Likes, Kommentare, Shares, Saves), per Posting-Dienst, falls angeboten, sonst über öffentliche Profil-Daten (z. B. die Firecrawl-Alexandria-Anbieter `scrapecreators`/`tiktok/user-videos`, ca. 2 Credits je Abruf) oder TikTok Studio von Hand im ersten Monat.
- Wochenbericht (`stats/KW-xx.md`): je Account Median-Views, bestes Video, Anmeldungen, Tendenz, Empfehlung.

### Phase 6 (optional, erst nach Auswertung): KI-Skits

Nur wenn Kanal D funktioniert. Kleine Experimente mit einem Videomodell (Artlist/Videoslash-Konnektoren), `isAiGenerated: true` setzen. Budget vorher festlegen.

---

## 5. Datenformate

Queue-Eintrag (Entwurf, in Phase 3 finalisieren):

```json
{
  "id": "2026-12-01-A-01",
  "date": "2026-12-01",
  "account": "A",
  "template": "a-satisfying",
  "status": "draft",
  "hook": "Hausaufgaben, aber in deiner Handschrift",
  "text": "Die Französische Revolution begann 1789 …",
  "paper": "lined",
  "pen": { "color": "#1f3a8a", "type": "ballpoint" },
  "speed": 1.0,
  "audio": { "sfx": "pen-scratch-1", "music": null, "voiceover": null },
  "caption": "Wer schreibt das noch von Hand? 😅 Link in der Bio",
  "hashtags": ["handschrift", "ipad", "goodnotes", "lernen", "studytok"],
  "ai_generated": false,
  "src": "tt-a"
}
```

Posting-Aufruf (Beispiel Blotato, laut deren Seite, vor Nutzung gegen die aktuelle Doku prüfen):

```json
POST https://backend.blotato.com/v2/posts   (Header: blotato-api-key)
{ "post": {
    "accountId": "<id>",
    "content": { "text": "<caption>", "mediaUrls": ["https://media…/x.mp4"], "platform": "tiktok" },
    "target": { "targetType": "tiktok", "privacyLevel": "PUBLIC_TO_EVERYONE",
                "disabledComments": false, "disabledDuet": false, "disabledStitch": false,
                "isBrandedContent": false, "isYourBrand": true, "isAiGenerated": false } } }
```

`post.mjs` kapselt das hinter `publish({account, platform, mediaUrl, caption, scheduledAt, flags})`, damit der Dienst später austauschbar ist.

---

## 6. Regeln gegen Spam, Sperren und Ärger

**Pflicht:**
1. **Nie dasselbe Video auf mehreren TikTok-Accounts.** Jedes Video hat genau einen Account (plus dessen Instagram-Gegenstück).
2. **Keine Interaktion der eigenen Accounts untereinander** (kein gegenseitiges Liken/Kommentieren/Folgen).
3. **Posting-Zeiten streuen**, Captions und Hashtags je Video verschieden (Pool, nie dieselben 5 Tags identisch jeden Tag).
4. **Maximal 1 Video/Tag/Account**, in den ersten 3 Tagen nur 1 Video je Account.
5. Konten **von Hand** anlegen und kurz normal benutzen. Wir bauen **keine** Tricks zur Verschleierung (Gerätekennung, Proxys o. ä.): Das ist gegen die Regeln und wird nicht Teil dieses Projekts.
6. **KI-Kennzeichnung:** Realistische KI-Inhalte müssen markiert werden. Gerenderte Handschrift ist keine KI. Sobald KI-Video/KI-Stimme vorkommt, `ai_generated: true`.
7. **Urheberrecht:** nur lizenzierte oder selbst erzeugte Musik/SFX, keine Trend-Sounds eingebrannt, keine fremden Clips.
8. **Aussagen:** Nichts versprechen, was die App nicht kann (z. B. „unerkennbar“, „besteht jede Prüfung“). Keine erfundenen Nutzerstimmen. Werbung als solche erkennbar halten (eigene Produkt-Werbung, „Link in Bio“ reicht, keine versteckte Werbung).
9. **Notbremse** (Abschnitt 4, Phase 4) und Beobachtung: Bei Hinweisen auf Einschränkung eines Accounts (Reichweite fällt auf ~0 über mehrere Posts, Warnungen) sofort pausieren, nicht „durchdrücken“.

---

## 7. Messen und entscheiden

**Kennzahlen je Account und Woche:** Median-Views, Anteil Videos > 1000 Views, bestes Video, Follower-Zuwachs, Profil-Link-Klicks (falls verfügbar), **Anmeldungen nach `src`**, Kommentare.

**Entscheidung nach 28 Tagen (≥ 25 Videos je Account); Startwerte, anpassbar:**
- Ein Format gilt als **Gewinner**, wenn es klar bessere Anmeldungen pro 1000 Views hat **oder** mehrere Videos deutlich über Median hinausschießen (Ausreißer wiederholbar, nicht nur ein Zufallstreffer).
- Die **2 schwächsten Accounts** werden stillgelegt; ihr Aufwand geht in Varianten der Gewinner (z. B. zweites Format derselben Art mit neuem Thema).
- Gibt es nach 28 Tagen **gar keinen** Account mit Anzeichen von Wirkung: Plan stoppen oder auf manuelles, echtes Material (Kanal C) umstellen.
- Sofortige Warnung, wenn ein Account über 7 Tage auf nahezu 0 Views fällt (Verdacht auf Einschränkung, siehe 6.9).

Echte Anmeldungen zählen mehr als Views. Ein Format mit 1 Mio. Views und 2 Anmeldungen verliert gegen eines mit 20 000 Views und 40 Anmeldungen.

---

## 8. Risiken

| Risiko | Wahrscheinlichkeit/Folge | Gegenmaßnahme |
|---|---|---|
| Öffentliches Posten klappt nicht oder Dienst ändert Regeln | mittel, blockiert alles | Phase 1 vor allem anderen; Adapter austauschbar; Notfall: Entwurf im Posteingang |
| Accounts werden wegen Automatisierung/Wiederholung eingeschränkt | mittel | Abschnitt 6, nur einzigartige Inhalte, Notbremse; Accounts sind austauschbar |
| Reichweite trotz allem gering | hoch (neue Accounts) | 28-Tage-Test, geringe Fixkosten, Entscheidung nach Daten |
| Qualitätsausreißer (falscher/peinlicher Text, Rechtschreibung) geht live | mittel | Freigabe-Schritt, Validator, Rechtschreib-/Faktencheck im Batch |
| Views ohne Nutzer (z. B. Meme-Publikum) | hoch bei D | Anmeldungen als Kennzahl, Auflösung mit echtem Produkt |
| Posting-Dienst kostet mehr als gedacht | unbekannt | Preis vor Zahlung prüfen (Phase 0), Testzugang |
| Doppelposts / Teilzustände | gering | Idempotenz-Datei, Trockenlauf |
| Lizenzprobleme bei Musik/SFX | gering | nur lizenziert, Lizenz im Repo dokumentieren |
| Geheimnis-Leck (API-Keys) | gering | nur GitHub-Secrets, nie ausgeben |

---

## 9. Aufwand und Reihenfolge (Schätzung, nicht zugesichert)

| Phase | Wer | Aufwand |
|---|---|---|
| 0 Vorbereitung | Inhaber | 1–2 h plus 2–3 Tage Account-Aufwärmen |
| 1 Spike Posting | Opus-Session | ½ Tag |
| 2 Render-Engine | Opus-Session | 1–2 Tage |
| 3 Queue + Batch | Opus-Session | 1 Tag |
| 4 Tägliche Pipeline | Opus-Session | 1 Tag |
| 5 Messen | Opus-Session | ½ Tag |
| Betrieb | Inhaber | ca. 10 min/Woche Freigabe |

Empfohlener Start der Videos: **Woche 1 nur A und B** live (am besten automatisierbar, schnelle Qualitätskontrolle), **Woche 2 C, D, E dazu**. Die 28 Tage zählen ab dem Start des jeweiligen Kanals.

---

## 10. Annahmen / offene Entscheidungen (bitte korrigieren)

1. **Sprache:** Deutsch zuerst. Englisch erst nach der ersten Auswertung (und nur, wenn die App-Oberfläche das hergibt).
2. **Posting-Dienst:** Blotato als Erstwahl, nach Preisprüfung. Alternativen Zernio, Upload-Post, selbst gehostetes Postiz (laut Community-Bericht funktioniert dort der „TikTok for Business“-Anbieter ohne Direct-Post-Audit, mehr Eigenaufwand).
3. **Freigabe** durch dich bleibt im ersten Monat Pflicht.
4. **Du filmst** einmal pro Monat 30–45 min iPad-Clips für Kanal C (sonst entfällt C oder wird gerendert nachgestellt).
5. **Marken-Handschrift** ist deine eigene.
6. **Budget:** Posting-Dienst-Abo + ggf. wenige KI-Credits, sonst nichts; Obergrenze nennen, bevor Phase 6 beginnt.
7. **Datenschutz:** Quelle-Erfassung (`src`) nur als Kennung; Datenschutzerklärung der App prüfen.
8. **Kanalnamen/Handles** wählst du; sie sollten das Produkt erkennbar machen, aber nicht identisch sein.

---

## 11. Quellen (am 29.11.2026 abgerufen)

- Composio, TikTok: Kein Composio-OAuth, eigene App nötig, öffentliches Posten braucht Audit: <https://docs.composio.dev/toolkits/tiktok>, <https://docs.composio.dev/kb/guide/toolkits-tiktok>
- TikTok Content Posting API: Unaudited = nur `SELF_ONLY`, 5 Nutzer/24 h, Konten müssen privat sein: <https://developers.tiktok.com/doc/content-sharing-guidelines>, <https://developers.tiktok.com/doc/content-posting-api-reference-direct-post>
- TikTok-Audit-Praxis und Ablehnungsrisiko (Herstellerseite von Blotato, also **interessengeleitet**, die Aussagen zu Posting-Limits und privatem Modus decken sich aber mit den TikTok-Dokumenten): <https://www.blotato.com/blog/tiktok-api-pricing>, <https://www.blotato.com/api/tiktok>, <https://www.blotato.com/mcp/tiktok>
- TikTok Community Guidelines, „Integrity and Authenticity“ (unoriginale Inhalte, Spam durch Automatisierung): <https://www.tiktok.com/community-guidelines/integrity-authenticity>; Auslegung Mehrfach-Accounts: <https://noobclaw.com/blog/same-video-two-tiktok-accounts-2026/>
- Instagram Content Publishing (Reels per API, Business/Creator, 100 API-Posts/24 h): <https://developers.facebook.com/documentation/instagram-platform/content-publishing>
- Postiz-Erfahrungsbericht „TikTok for Business“-Anbieter: <https://github.com/gitroomhq/postiz-app/issues/1563>
- „In this town“-Trend (Beispiele, Anleitungen, 20,7 Mio.-Views-Beispiel): Suchtreffer auf TikTok/YouTube/Facebook, einzelne Quellen nicht im Detail geprüft.
- KI-Kennzeichnung auf TikTok: <https://www.creativo.ai/ai-ad-disclosure-rules>
