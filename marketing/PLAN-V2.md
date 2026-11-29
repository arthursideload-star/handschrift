# Marketing-Plan, Version 2 (Entscheidungen vom 29.11.2026)

Ergänzt `PLAN.md`. **Wo V2 und V1 sich widersprechen, gilt V2.** Alles in V1 zu Regeln gegen Spam (Abschnitt 6), Messen (7) und Risiken (8) gilt weiter, soweit hier nicht geändert.

## 1. Was sich geändert hat

| Thema | V1 | V2 (entschieden) |
|---|---|---|
| Kanäle | 5 | **4**, alle ohne dass der Inhaber filmen muss |
| Erzeugung | Render aus der App | Render aus der App **plus Hyperframes, ElevenLabs, Artlist, Higgsfield (Probe)** |
| Zeitpunkt | täglich ca. 03:00 UTC per GitHub Action | **nachts als geplanter Cloud-Task** (Claude-Limits des Inhabers werden tagsüber nicht belastet) |
| Hochladen | Posting-Dienst per API | **Inhaber lädt hoch** (TikTok-Planer im Browser), optional beaufsichtigt über Claude in Chrome |
| Posting-Dienst (Blotato o. ä.) | Pflicht | **entfällt vorerst**, bleibt Option, falls das manuelle Hochladen nervt |

Instagram wurde in V2 nicht erneut besprochen: gleiche Videos als Reels über Meta Business Suite (Planung dort ist kostenlos; **Annahme**, vor Nutzung prüfen), gleiches Wochenritual wie bei TikTok.

## 2. Die vier Kanäle

| # | Kanal | Inhalt | Werkzeuge |
|---|---|---|---|
| **A** | Satisfying | Text wird Strich für Strich in Handschrift geschrieben, Stift-Ton, Schleife | eigener Render (App-Module) in Hyperframes, Artlist-SFX |
| **B** | Lernzettel / Motion Graphics | Zeitstrahl, Mindmap, Tabelle entstehen, Kinetic Typography, Stimme erklärt in 15 s | Hyperframes + eigener Render, ElevenLabs |
| **C** | Memes | „In dieser Stadt …“, POV; kurzer Hook, dann echter Produktmoment | Higgsfield/Artlist-Clips (original, **keine** Roblox-/Markenlookalikes), ElevenLabs, Hyperframes für Text/Schnitt |
| **D** | Story/POV mit Stimme | faceless Voiceover („Du musst 4 Seiten von Hand schreiben …“), B-Roll + Produktrender | ElevenLabs, KI-B-Roll, Hyperframes |

„Echt oder Fake?“ und iPad-Bildschirmaufnahmen fallen weg, weil sie den Inhaber brauchen. Kann später als Kanal 5 zurückkommen.

## 3. Werkzeuge: was, warum, Stand der Prüfung

- **Hyperframes** (HeyGen, Open Source, Apache 2.0): schreibt man als HTML/CSS/JS, rendert Bild für Bild in Headless-Chrome, kodiert mit ffmpeg zu MP4. **Geprüft:** `npx hyperframes` läuft in der Cloud-Umgebung dieser Session, ein leeres 10-s-Hochformatvideo (1080×1920) rendert in ca. 21 s. Passt zu unserem Plan, weil `layoutText()`/`render.js` der App bereits „zeichne den Zustand zum Zeitpunkt t“ erlauben. „Hagen“ im Chat = HeyGen; deren kostenpflichtige Avatare werden **nicht** gebraucht.
- **ElevenLabs** (verbunden, Sprachausgabe geht): Standardstimme je Kanal fest wählen (deutsch, per `creative_list_voices`), Nutzung vorher mit `account_get_usage` prüfen. Fish Audio nur, falls ElevenLabs-Credits knapp werden (nicht geprüft).
- **Artlist** (Credits vorhanden): lizenzierte Musik und SFX (Stift/Papier/Whoosh), wenige KI-Hero-Clips. **Lizenz für Social Media im Plan des Inhabers prüfen und im Repo notieren.**
- **Higgsfield-Probe:** Laut Higgsfield-Seiten (Stand 21.11.2026) gibt es eine **3-Tage-MCP-Probe für 0 $ mit „Unlimited“ auf den Top-Modellen (u. a. Seedance 2.5)**. Sie **verlängert sich automatisch** in einen Ultra-Tarif, also **vor Ablauf kündigen**. Gilt für „berechtigte neue Nutzer“, das heißt: wer sie schon einmal hatte, bekommt sie evtl. nicht. Nicht geprüft: Warteschlangen/Fair-Use-Grenzen, Nutzungsrechte der Clips nach Kündigung (vorher in den AGB nachlesen).

## 4. Die 72-Stunden-Probe nutzen (Sprint)

Nur starten, wenn **alles andere fertig ist**, sonst verbrennen die 72 h.

Vorher fertig haben:
1. Hyperframes-Vorlagen A–D laufen mit Platzhalter-Clips.
2. Eine **Clip-Liste** liegt bereit (Prompts, Stil, Länge 4–8 s, Hochformat, mit Dateinamen), ca. 100–150 Clips: 40–60 Meme-Szenen (Kanal C, originale Figuren), 40–60 B-Roll (Schreibtisch, iPad, Schüler von hinten, Chaos-Heft, Uhr; Kanal D), 20–30 Hintergrund-Loops (A/B).
3. Ablageort für die Dateien (siehe 5) und ein Skript, das Ergebnisse **sofort herunterlädt** (Links/Konto können nach der Probe verfallen).
4. Kündigungs-Erinnerung (Kalender) 12 h vor Ablauf.

Dann: Probe aktivieren (Higgsfield-Konnektor in Claude verbinden), in einer langen Session die Liste abarbeiten, parallel anstoßen, alles herunterladen, Qualität prüfen, Verlierer wegwerfen, **kündigen**.

Realismus: Der Engpass sind nicht die Higgsfield-Credits, sondern **deine Claude-Nutzungsgrenzen** während der Session und die Wartezeit der Generierung. Deshalb Prompt-Liste vorbereiten und in Blöcken senden. Der Vorrat soll für ca. 30 Tage × 2 KI-Kanäle reichen und wird mit Artlist-Credits oder einer zweiten Probe (falls erlaubt) ergänzt.

## 5. Nacht-Automatik und Übergabe

```
Wochenplanung (1× pro Woche, kurze Session, du gibst frei)
  → marketing/queue/KW-xx.json  (28 Einträge = 4 Kanäle × 7 Tage: Text, Hook, Caption, Hashtags, KI-Flag)

Nacht (geplanter Cloud-Task, z. B. 02:00–05:00 Uhr MEZ)
  → je Eintrag: ElevenLabs-Stimme → Hyperframes-Render → MP4
  → Ablage + marketing/out/JJJJ-MM-TT/manifest.md (Caption, Hashtags, KI-Schalter ja/nein, Wunschzeit)

Du (ca. 30 min pro Woche oder 5 min pro Tag)
  → Videos laden, im TikTok-Planer (Desktop, bis zu 30 Tage im Voraus) pro Konto einplanen
```

- **Warum Stimme/Render in der Nacht-Session, aber Texte in der Wochenplanung:** Die Nacht-Session soll möglichst nur ausführen (billig, wenig Denkaufwand, wenig Limit-Verbrauch). Kreatives Planen passiert einmal pro Woche mit Freigabe.
- **Cloud-Task:** per geplantem Task (`create_trigger`, frische Session pro Lauf, benötigte Konnektoren ElevenLabs/Artlist ausdrücklich freigeben). **Zu klären im Spike:** ob Hyperframes + Headless-Chrome + ffmpeg dort zuverlässig laufen (hier: ja), ob Konnektoren im geplanten Task verfügbar sind, und wie viel Nutzungslimit ein Lauf braucht.
- **Ablage der fertigen Videos (im Spike entscheiden):** (1) Google Drive per Konnektor, falls Dateien dieser Größe (5–20 MB) damit zuverlässig hochgehen, am bequemsten (Handy/Browser); (2) Cloudflare R2; (3) eigener Git-Branch `media` (einfach, aber Repo wächst, alte Tage löschen). Die Container sind kurzlebig: **nichts, was behalten werden soll, nur im Container lassen.**
- **Manifest** je Tag mit Caption, Hashtags (Pool, nie identisch), Wunschzeit (Streuung), **Schalter „KI-generiert“** (bei KI-Clips/KI-Stimme **an**). Da du selbst hochlädst, setzt du den Schalter in TikTok.

## 6. Hochladen per Chrome: geht das?

- **Technisch:** Claude in Chrome steuert **deinen** Browser. Das geht nur aus einer **lokalen** Session auf deinem Rechner (Claude Code/Desktop mit der Chrome-Erweiterung), **nicht aus dieser Cloud-Session** und nicht unbeaufsichtigt nachts (Rechner an, Chrome offen, eingeloggt).
- **Regeln:** TikToks Bedingungen untersagen automatisierte Zugriffe. Eine Chrome-Steuerung ist daher eine **Grauzone mit Risiko für Kontoeinschränkungen** (wie hoch, ist nicht belegbar). Empfohlene Form: **beaufsichtigt, 1× pro Woche, nur Formular ausfüllen und Videos einplanen**, du schaust zu und klickst bei Rückfragen/Captchas selbst. **Keine** Tricks zur Verschleierung.
- **Praktisch:** je Konto ein **eigenes Chrome-Profil** (Cookies getrennt), sonst ständig Aus-/Einloggen. Weiterhin gilt: nie dasselbe Video auf mehreren Konten, keine Interaktion der Konten untereinander.
- Wenn dir 28 Uploads pro Woche zu viel sind, ist ein Posting-Dienst (V1 Abschnitt 1.5) der saubere Ersatz.

## 7. Phasen (neu geordnet)

1. **Phase 0 (Inhaber):** 4 TikTok-Konten (+ 4 Instagram) anlegen und 2–3 Tage normal nutzen; Marken-Handschrift zeichnen und „Schrift sichern“; Chrome-Profile; ElevenLabs-Stimmen anhören und je Kanal wählen; Artlist-Lizenz prüfen; prüfen, ob die Higgsfield-Probe für dein Konto noch verfügbar ist (nur ansehen, nicht starten).
2. **Phase 1 (Spike, ½ Tag):** Hyperframes-Projekt `marketing/hf/` mit Marken-Schrift-Strich-Animation; ein A-Video komplett (Render + Stift-SFX); ElevenLabs-Stimme einbauen; Ablage-Variante wählen; **einmal manuell** auf ein Testkonto im TikTok-Planer hochladen und prüfen, dass Qualität/Format passen.
3. **Phase 2 (1–2 Tage):** Vorlagen A–D, Queue-Schema + Validator, Manifest-Generator.
4. **Phase 3 (½ Tag):** geplanter Cloud-Task für die Nacht, Trockenlauf mit 4 Videos, Fehler-/Benachrichtigungs-Weg, Pausen-Schalter (`marketing/PAUSE`).
5. **Phase 4 (Sprint 72 h):** Higgsfield-Probe nach Abschnitt 4.
6. **Phase 5:** Messen und 28-Tage-Entscheidung nach V1 Abschnitt 7 (jetzt 4 Kanäle; die 1–2 schwächsten werden ersetzt).

## 8. Offene Punkte

- Instagram: ein Konto je Kanal oder erst später? (Standard: ja, gleiche Videos wie TikTok des Kanals.)
- Wunschzeit je Konto (Annahme 16–21 Uhr MEZ, mit Streuung) nach den ersten Daten anpassen.
- Wie viel Nutzungslimit darf die Nacht-Session verbrauchen? (Im Spike messen und Obergrenze festlegen.)
- Quellen: Hyperframes: <https://github.com/heygen-com/hyperframes>; Higgsfield-Probe: <https://higgsfield.ai/blog/higgsfield-11-11-deals>, <https://higgsfield.ai/blog/seedance-unlimited>; TikTok-Planer (Desktop bis 30 Tage, ältere Angabe 10 Tage): <https://buffer.com/resources/how-to-schedule-tiktok-posts/>, <https://ads.tiktok.com/business/en-US/blog/introducing-video-scheduler-now-you-can-plan-tiktoks-in-advance>
