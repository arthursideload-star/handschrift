# Arbeitsplan: „POV: Du hast ein iPad zu Weihnachten bekommen“

Auftrag vom 28.12.2026: Idee 1 als fertiges TikTok bauen. Ohne Ton, weil gerade keine ElevenLabs-Tokens da sind. Die Stimmen sollen später mit einem einzigen Prompt dazukommen.

## Was das Video leisten muss

1. **Stumm verständlich.** Jeder Satz steht groß im Bild, jeder Witz funktioniert auch ohne Ton.
2. **Sofort klar.** Der Titel steht im ersten Bild vollständig da.
3. **Tempo.** Alle zwei bis drei Sekunden platzt eine Erwartung.
4. **Keine Werbeansage.** Die Adresse steht nur klein in der Adressleiste, erst ab der zweiten Hälfte.
5. **Ehrlich.** Das Schriftbild am Ende kommt aus der echten Schreib-Technik der App (`js/layout.js`). Es gibt kein Notenversprechen und kein „merkt keiner“.

## Ablauf (22 Sekunden)

| Nr. | Satz | Bild | Zack |
|---|---|---|---|
| Z1 | POV: Du hast ein iPad zu Weihnachten bekommen. | Zwei Hände reißen das Geschenkpapier auf, das iPad leuchtet auf | staunt |
| Z2 | Tag eins: Akku leer. | 1 %, Bildschirm schwarz, der Finger tippt, nichts passiert | schläft |
| Z3 | Tag zwei: Vierzig Vorlagen geladen. | Vorlagen stapeln sich, der Zähler rast auf 40 | staunt |
| Z4 | Geschrieben: gar nichts. | Alles weg, leere Seite, blinkender Strich, „0 Wörter“ | gähnt |
| Z5 | Tag drei: Deine Schrift? Zweite Klasse. | Die Hand krakelt „Regenwald“, am Rand wird es eng, dann klebt ein Fleißsticker drauf | denkt |
| Z6 | Letzter Ferientag: Du schreibst jeden Buchstaben einmal in Ruhe. | Abend, Lampe an, ein Feld nach dem anderen füllt sich, Aa bis ß | zeigt |
| Z7 | Gib mir den Text! | Der Text wird eingetippt | spricht |
| Z8 | Den Rest schreibt Zack. In deiner Schrift. | Zack flitzt über das Blatt, aus Tippschrift wird Handschrift | schreibt |
| Z9 | Zack! | Stempel „ZACK!“, das fertige Blatt bleibt stehen | cool, spricht |

Warum Z6 dabei ist: Am dritten Tag ist die Schrift krakelig, am Ende schön. Ohne den Zwischenschritt wäre das unlogisch. So sieht man auch, wie die App wirklich arbeitet.

## Schritte

- [x] 1. Drehbuch als Daten (`produktion/drehbuch.json`): Sätze, Sprecher, Regie, Mindestzeiten
- [x] 2. Zeitplan aus dem Drehbuch rechnen: ohne Stimme mit Lesezeit, mit Stimme aus der echten Länge
- [x] 3. Bühne zeichnen: Schreibtisch, iPad, Hände, Zack, Titelschrift
- [x] 4. Szenen Z1 bis Z9 bewegen, Standbilder ansehen, nachbessern
- [x] 5. Stimmen-Weg bauen: ElevenLabs-Skript, Tonmischung, ein Baubefehl
- [x] 6. Stimmen-Weg ohne Tokens testen: nachgebauter ElevenLabs-Server mit Platzhalterstimme
- [x] 7. Stummes Video rendern (1080 × 1920, 60 Bilder pro Sekunde)
- [x] 8. Prüfliste unten abarbeiten
- [x] 9. Titelbild, Untertitel, Beschreibung, Anleitung, Prompt für die Stimmen
- [x] 10. Pull Request, Übergabe

Offen bleibt nur eins: die echten Stimmen, sobald wieder Guthaben da ist (`STIMMEN-PROMPT.md`).

## Prüfliste

- [x] Jeder Satz richtig geschrieben, Bildtext und Sprechtext stimmen überein
- [x] Jeder Satz steht lange genug zum Lesen
- [x] Wichtiges liegt frei von TikTok-Knöpfen (rechts) und Beschreibung (unten)
- [x] Nur Zack, keine Nebenfiguren; eine Pose je Szene, höchstens ein Satz; am Ende „ZACK!“
- [x] Bild für Bild auf Sprünge, Lücken und abgeschnittene Teile geprüft
- [x] Technische Daten mit ffprobe geprüft, keine Tonspur
- [x] Stimmen-Weg läuft mit kürzeren und längeren Platzhaltern durch, Bild und Ton bleiben zusammen
- [x] Kein ElevenLabs-Token verbraucht
