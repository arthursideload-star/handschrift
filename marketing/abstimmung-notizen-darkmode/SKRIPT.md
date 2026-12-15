# TikTok „Ihr entscheidet: Ästhetische Notizen oder Dark Mode?“

Abstimmungsvideo für deinehandschrift.com im Stil von Novaire (@novaireapp, Video „Du entscheidest jetzt bevor es Live geht!“ vom 24.11.2026, 9.452 Aufrufe, 326 Kommentare bei 1.598 Likes, Stand 15.12.2026), angepasst an die Farben, die Schrift und das Maskottchen der Website.

## Sprechertext

Stimme: die Kanalstimme „Jonas-Design 2“ (Fish Audio, siehe `voice-takes/takes.json` auf dem Branch `claude/tiktok-stimme-temp`). Für die Aussprache steht im Text an Fish „deine Handschrift Punkt com“ und „zwei Tage“; im Bild steht „deinehandschrift.com“ und „2 Tage“.

| # | Teil | Gesprochen |
|---|---|---|
| 1 | Einstieg (Vorgabe, wörtlich) | Jetzt dürft ihr entscheiden! Wir überlegen, welche Funktion als Nächstes kommen soll. |
| 2 | Website extrem kurz | Kurz zu uns: deinehandschrift.com macht deinen Text zu deiner eigenen Handschrift. Auch als Mindmap, Zeitstrahl oder radierbar in GoodNotes. |
| 3 | Option 1 | Option eins: Ästhetische Notizen. Deine Notizen werden farbig und besser angeordnet. Mit Markern, Kästen und Überschriften. Pastell, clean oder bunt. |
| 4 | Option 2 | Option zwei: Dark Mode. Die ganze Seite in Dunkel. Angenehm für die Augen und perfekt fürs Lernen am Abend. |
| 5 | Abstimmung und Abschluss (Vorgabe, wörtlich; nur „Lernzettel“ durch „Notizen“ ersetzt) | Ihr entscheidet! Schreibt in die Kommentare: Ästhetische Notizen oder Dark Mode. Ihr habt 2 Tage Zeit. Die Funktion mit den meisten Stimmen setzen wir als Nächstes um! |

Option 1 hieß im ersten Auftrag „Ästhetische Lernzettel“ und wurde danach geändert in „schöner aussehende Notizen (farbig, besser angeordnet)“. Im Video heißt sie deshalb **„Ästhetische Notizen“**, und im vorgegebenen Schlusssatz ist nur dieses eine Wort getauscht.

## Die zwei Vorschauen

- **Option 1, Ästhetische Notizen:** zuerst eine echte Seite aus dem Modus „Notizen (Tafelbild)“, so wie die App sie heute zeichnet (einfarbig, alles untereinander; `produktion/capture/capture.mjs notizen`). Dann derselbe Text als Vorschau, farbig und besser angeordnet, in vier Designs: Pastell (Biologie), Clean (Geschichte, Verlauf als Zeitstrahl), Bunt (Englisch, Karte pro Typ) und Mint (Erdkunde). Die Designs enthalten nur den Text der Notiz, kein Wort mehr oder weniger (prüft `produktion/capture/notizen.mjs` bei jedem Lauf). Dazu kommen nur Farben, Anordnung, Textmarker, Kästen, Washi-Tape und Sterne.
- **Option 2, Dark Mode:** echte Bildschirme der Website (Startseite, Schreiben, Mindmap, Zeitstrahl) einmal hell und einmal dunkel. Die dunkle Fassung entsteht nur beim Aufnehmen: Ein Skript färbt die berechneten Farben der Seite um (Flächen dunkles Tintenblau, Text hell, Farbfelder bleiben farbig, Papier dunkel mit heller Schrift). An der App selbst ist nichts geändert.

## Ablauf im Bild

| Zeit | Bild | Zack |
|---|---|---|
| 0,0–4,5 s | „Jetzt dürft ihr“ Wort für Wort, dann der gelbe Sticker „entscheiden!“ mit Ruck. Danach „Wir überlegen, welche Funktion als **Nächstes** kommen soll.“ und zwei Karten mit Fragezeichen: „Option eins“ (Blau) und „Option zwei“ (Lila). | winkt |
| 4,5–14,0 s | „Kurz zu uns:“, dann die Adresse deinehandschrift.com mit Logo. Die Startseiten-Zeile „Dein Text. In deiner **Handschrift.**“ über einem iPad mit der echten Schreiben-Seite, das auf die Handschrift zoomt. Schnell hintereinander: Mindmap, Zeitstrahl und die Export-Leiste mit Tipp auf „GoodNotes radierbar“. | zeigt |
| 14,0–25,4 s | Chip „1 Option eins“ fliegt nach oben links, Titel „Ästhetische **Notizen**“ im Pastell-Verlauf. Eine echte Seite aus „Notizen (Tafelbild)“ („heute“), eine Lichtkante läuft darüber und dahinter steht derselbe Text farbig und neu angeordnet („neu!“). Ringe und Schilder bei „Marker“, „Kästen“, „Überschriften“. Zum Schluss der Fächer Pastell, Clean, Bunt. | staunt |
| 25,4–33,0 s | Chip „2 Option zwei“, ein Mond und „Dark Mode“, dabei geht das Licht aus. Der Schalter „Dark Mode · Vorschau“ wird angetippt, die Startseite im Handy wird mit einem Kreis dunkel. Dann die dunkle Schreiben-Seite („Angenehm für die Augen“) und ein iPad mit dunkler Mindmap vor Sternenhimmel („Lernen am Abend“). | cool |
| 33,0–45,8 s | Grünes Häkchen und „Ihr **entscheidet!**“. „Schreibt in die **Kommentare:**“ mit einem Kommentarfeld, das erst „Ästhetische Notizen“ und dann „Dark Mode“ tippt, beide Optionen als Karten. „Ihr habt **2 Tage** Zeit.“ groß und leuchtend. „Die Funktion mit den meisten **Stimmen** setzen wir als **Nächstes** um!“ mit zwei gleich auflaufenden Abstimmungsbalken. Endbild: Logo, deinehandschrift.com, „Ihr entscheidet.“, beide Optionen, dann der gelbe Stempel „ZACK!“. | jubelt |

Untertitel im Bild (fett, Großbuchstaben, weiß mit Kontur, das gesprochene Wort gelb, wie in `MASKOTTCHEN.md`) stehen dort, wo das Bild den Satz nicht schon Wort für Wort zeigt: in Teil 2, 3 und 4. In Teil 1 und 5 ist der große Text selbst der Untertitel (wie bei Novaire). Alle Sätze stehen zusätzlich in `final/untertitel.srt`.

## Was aus Novaires Video übernommen ist

Ausgewertet wurde genau ein Video (61,7 s, alle 0,5 s ein Bild, dazu das Transkript). Übernommen:

- **Bühne:** fast schwarzer Grund mit weichem Licht in der Mitte, dahinter riesige Konturschrift zum Thema („STOPP“, „01“, „IDEEN“). Bei uns: „WAHL“, „KURZ“, „01“, „02“, „48H“ und ein ganz leises Karo-Raster (unser Papier).
- **Text:** Wort für Wort im Takt der Stimme, jedes Wort kommt aus der Unschärfe. Kleine graue Zeile oben, darunter die große fette Zeile. Ein Wort pro Satz ist farbig und leuchtet.
- **Sticker:** schräg gestellte Farbflächen mit fetter Schrift („DAS IST WICHTIG.“, „ANDERS.“). Bei uns gelb wie ein Textmarker.
- **Chips:** „1 Frage eins“ oben links in Farbe. Bei uns „1 Option eins“ (Blau) und „2 Option zwei“ (Lila).
- **Oberfläche:** dunkle Karten mit runden Ecken, App-Kacheln, ein leuchtender Rahmen um das neue Feld, Handy-Rahmen mit echten Bildschirmen, getippte Kommentar-Box mit Senden-Knopf, Tipp-Punkt mit Welle.
- **Wechsel:** kurzer farbiger Lichtblitz und ein schräger Lichtstreif statt langer Übergänge.
- **Ende:** Logo, große Zeile, darunter die Aufforderung. Bei uns: Logo, deinehandschrift.com, „Ihr entscheidet.“ und die beiden Optionen als Schilder.

## An unsere Website angepasst

- Farben der App: Zack-Blau `#2b4acb` (hell `#6f8af0`), Gelb `#f5c542`, Rosa `#f4a3a8`, Papier `#f4f2ec`, Tinte `#1d2433`. Die Bühne ist ein sehr dunkles Tintenblau statt reinem Schwarz.
- Überschrift wie auf der Startseite: „Dein Text. In deiner Handschrift.“ (zweite Zeile blau).
- Caveat für alles Handgeschriebene (kleine Notizen), sonst eine fette Groteske wie bei Novaire.
- Zack (nur Zack, keine Nebenfiguren) steht unten links außerhalb der TikTok-Bedienung, eine Pose pro Teil, und am Ende steht „ZACK!“ (siehe `MASKOTTCHEN.md`).
- Alle Handschrift im Video kommt aus dem echten Layout-Code der App mit der Testschrift, mit der auch die Beispielbilder der Startseite gezeichnet sind (`scripts/beispiele.mjs`).
