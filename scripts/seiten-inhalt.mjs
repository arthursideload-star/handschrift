// Inhalte der Landingpages (deutsch und englisch). Daraus baut scripts/seiten.mjs die HTML-Dateien.
// Nach jeder Änderung: node scripts/seiten.mjs && node --test tests/seiten.test.mjs
//
// Schreibweise in Texten: [Linktext](/adresse), `Code`, *Wort* (nur in h1: Akzentwort in Handschrift).
// Blöcke in einem Abschnitt (body): 'Absatz', { ol: [] }, { ul: [] }, { pre: '' }

export const PAGES = [
  {
    path: '/lernzettel', lang: 'de', pair: '/en/study-notes', nav: 'Lernzettel',
    title: 'Lernzettel in deiner Handschrift erstellen | Handschrift',
    description: 'Tipp deinen Lernstoff und hol dir einen Lernzettel in deiner eigenen Handschrift: Überschriften, Stichpunkte, Kästen, Tabellen. Kostenlos im Browser.',
    h1: 'Lernzettel in deiner *Handschrift*',
    lead: 'Du tippst den Stoff. Die App schreibt ihn mit deinen Buchstaben auf, gegliedert wie im Heft.',
    demo: { paper: 'liniert', text: '# Fotosynthese\n- findet in den Chloroplasten statt\n- braucht Licht, Wasser und CO2\n> Ergebnis: Zucker und Sauerstoff' },
    sections: [
      { h: 'So wird aus Text ein Lernzettel', body: [
        { ol: [
          'Zeichne deine Buchstaben, mit Apple Pencil, Finger oder Maus. Zum Testen reichen 14 davon.',
          'Tipp deinen Stoff ein oder füg ihn ein und wähle „Notizen“.',
          'Such dir Papier aus: liniert, kariert, gepunktet, leer oder Cornell.',
          'Speichere den Zettel als PDF, als Bild oder als GoodNotes-Datei.',
        ] },
      ] },
      { h: 'Ein Beispiel zum Abschauen', body: [
        'Ein paar Zeichen am Zeilenanfang reichen für die Gliederung:',
        { pre: '# Französische Revolution\n- 1789: Sturm auf die Bastille\n  - Auslöser: Hunger und Schulden\n> Merke: Freiheit, Gleichheit, Brüderlichkeit\n\n| Stand | Wer |\n| 1. | Klerus |\n| 2. | Adel |\n| 3. | alle anderen |' },
        '`#` macht eine Überschrift, `-` einen Stichpunkt, `>` einen Kasten. Zeilen mit `|` werden zur Tabelle. Formeln setzt du zwischen `$$`.',
      ] },
      { h: 'Tipps für Zettel, mit denen du lernen kannst', body: [
        { ul: [
          'Ein Thema pro Seite. Was nicht draufpasst, hast du noch nicht sortiert.',
          'Stichpunkte statt ganzer Sätze. Schreib so, wie du es in der Prüfung erklären würdest.',
          'Pack Definitionen und Formeln in Kästen, damit du sie beim Wiederholen sofort findest.',
          'Cornell-Papier eignet sich zum Abfragen: links die Fragen, rechts die Antworten.',
          'Lies den fertigen Zettel und ergänze mit dem Stift, was fehlt. Dabei merkst du, was noch wackelt.',
        ] },
        'Du hast eine Tafel voll Stoff? Mach ein Foto. Die App liest den Text und schreibt ihn in deiner Schrift neu. Prüf das Ergebnis, besonders bei Formeln und schwer lesbarer Kreide.',
      ] },
      { h: 'Was es nicht kann', body: [
        'Die App denkt sich keinen Inhalt aus und prüft keine Fakten. Sie schreibt, was du eingibst. Die Schrift wird so gut wie deine gezeichneten Buchstaben. Zeichne sie in Ruhe und in deiner normalen Größe.',
        'Passend dazu: [Mindmap in Handschrift](/mindmap) und [ChatGPT-Antworten übernehmen](/chatgpt).',
      ] },
    ],
    faq: [
      ['Kostet das etwas?', 'Nein. Die App ist kostenlos und hat derzeit kein Seitenlimit. Für die eigene Schrift und den Export brauchst du ein kostenloses Konto.'],
      ['Ist die Vorschau oben schon meine Schrift?', 'Nein. Dort siehst du eine Beispielschrift. Deine eigene entsteht, sobald du angemeldet deine Buchstaben gezeichnet hast.'],
      ['Kann ich den Zettel in GoodNotes weiterbearbeiten?', 'Ja. Die GoodNotes-Datei besteht aus echten Strichen, die du radieren und ergänzen kannst.'],
    ],
  },
  {
    path: '/chatgpt', lang: 'de', pair: '/en/chatgpt', nav: 'ChatGPT',
    title: 'ChatGPT-Text in deine Handschrift umwandeln | Handschrift',
    description: 'ChatGPT-Antwort in deiner eigenen Handschrift: kopieren und einfügen oder direkt im Chat schreiben lassen. Anleitung mit Bildern für iPad und Computer.',
    h1: 'Aus ChatGPT in deine *Handschrift*',
    lead: 'Kopieren, einfügen, fertig. Oder die Handschrift erscheint gleich im Chat.',
    demo: { paper: 'liniert', text: '# Zellatmung\n- läuft in den Mitochondrien\n- aus Zucker und Sauerstoff wird Energie' },
    sections: [
      { h: 'Am einfachsten: kopieren und einfügen', id: 'kopieren', body: [
        'Das geht auf jedem Gerät, auch auf Schul-iPads, auf denen du nichts installieren darfst.',
        { bilder: [
          ['kopieren', 'Antwort kopieren', 'Tipp unter der Antwort auf das Kopieren-Zeichen.'],
          ['einfuegen', 'In der App einfügen', 'Öffne die App und tipp auf „Einfügen“.'],
          ['fertig', 'Fertig', 'Überschriften, Stichpunkte und Formeln erkennt die App selbst.'],
        ] },
        'Lies vorher drüber: KI macht Fehler, und auf deinem Lernzettel sollte nur stehen, was stimmt.',
      ] },
      { h: 'Handschrift direkt im Chat', id: 'verbinden', body: [
        'Du verbindest die App einmal mit ChatGPT oder Claude. Danach steht die Antwort im Chat gleich in deiner Handschrift. Darunter sicherst du sie als GoodNotes-Datei, PDF oder Bild. In GoodNotes ist die Schrift echte Tinte, du kannst sie radieren und verschieben. Unordentlichkeit, Zeilenabstand, Schriftgröße und Rand stellst du direkt daneben ein. Auch Bilder gehen: Schreib „mit einem Bild vom Vulkan“ oder tipp auf „Bild einfügen“.',
        { bilder: [
          ['adresse', 'Adresse holen', 'Tipp in der App auf „Konto“ und „Mit ChatGPT verbinden“. Kopier deine Adresse.'],
          ['hinzufuegen', 'Im Chat einfügen', 'ChatGPT: chatgpt.com/plugins, Plus, „Add custom MCP server“. Claude: Einstellungen, Connectors.'],
          ['imchat', 'Losfragen', '„Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“'],
        ] },
        '[Adresse in der App holen](/?verbinden)',
        'In unserem Test ging das auch mit dem kostenlosen ChatGPT. OpenAI sagt das aber nicht für jeden Tarif zu. Fehlt das Plus bei dir, nimm Claude: Dort geht es laut Anthropic auch kostenlos, mit einer eigenen Verbindung.',
        'Dein Text geht dafür kurz durch unseren Server und wird dort nicht gespeichert. Eine Kopie deiner Schrift liegt dort, bis du die Verbindung löschst.',
      ] },
      { h: 'Fertiger Prompt', id: 'prompt', body: [
        'Damit passt die Antwort direkt zur App. Kopieren und unten dein Thema ergänzen.',
        { pre: 'Erstelle kurze Lernnotizen zum Thema unten.\nBenutze ausschließlich diese Formate:\n"# " für Überschriften\n"- " für Stichpunkte\nTabellen in der Form | Spalte | Spalte |\n$$ Formel $$ für Formeln\nKein Fettdruck, keine Emojis, keine Einleitung, kein Schlusssatz.\n\nThema: ' },
      ] },
      { h: 'Mit Kurzbefehl: kopieren, einmal tippen', id: 'kurzbefehl', body: [
        'Nur wenn du das oft machst und dein iPad die App „Kurzbefehle“ hat. Sie braucht zwei Bausteine:',
        { bilder: [
          ['aktion1', 'Baustein 1', 'Neuer Kurzbefehl, „URL codieren“ suchen. Als Eingabe „Zwischenablage“ wählen.'],
          ['aktion2', 'Baustein 2', '„URLs öffnen“ suchen. Adresse von unten einfügen, dahinter das Ergebnis von Baustein 1.'],
        ] },
        { pre: 'https://deinehandschrift.com/#text=' },
        'Ab jetzt: Antwort kopieren, Kurzbefehl antippen, und der Text steht in der App.',
        'Mehr zum Gestalten: [Lernzettel](/lernzettel) und [Mathe](/mathe).',
      ] },
    ],
    faq: [
      ['Muss ich ChatGPT bezahlen?', 'Nein. Kopieren geht immer, und die Verbindung im Chat ging in unserem Test auch mit dem kostenlosen ChatGPT.'],
      ['Mein Schul-iPad hat keine Kurzbefehle. Was nun?', 'Nimm kopieren und einfügen, dafür brauchst du nur den Browser. Auch die Verbindung mit Claude oder ChatGPT geht ohne Kurzbefehle.'],
      ['Werden Formeln richtig geschrieben?', 'Brüche und Wurzeln setzt die App als echte Brüche und Wurzeln. Kontrolliere lange Formeln trotzdem.'],
      ['Brauche ich ein Konto?', 'Für deine eigene Schrift und den Export ja, es ist kostenlos.'],    ],
  },
  {
    path: '/goodnotes', lang: 'de', pair: '/en/goodnotes', nav: 'GoodNotes',
    title: 'Getippten Text als Handschrift in GoodNotes | Handschrift',
    description: 'Exportiere getippten Text als GoodNotes-Datei in deiner eigenen Handschrift. Jeder Strich lässt sich radieren und ergänzen. Kostenlos im Browser.',
    h1: 'Deine *Handschrift* direkt in GoodNotes',
    lead: 'Kein eingefügtes Bild, sondern echte Striche. Du kannst radieren, ergänzen und weiterschreiben.',
    demo: { paper: 'gepunktet', text: 'Vokabeln bis Freitag:\n- to improve: verbessern\n- although: obwohl\n- journey: Reise' },
    sections: [
      { h: 'In vier Schritten zur GoodNotes-Seite', body: [
        { ol: [
          'Zeichne deine Buchstaben in der App, in Druckschrift oder Schreibschrift.',
          'Füg deinen Text ein und wähle Papier, Stift und wie unordentlich es aussehen darf.',
          'Exportiere als radierbare GoodNotes-Datei.',
          'Wähle auf dem iPad im Teilen-Menü GoodNotes. Am Computer lädst du die Datei herunter und öffnest sie später.',
        ] },
      ] },
      { h: 'Warum eine GoodNotes-Datei statt PDF', body: [
        'Ein PDF oder Bild liegt in GoodNotes wie ein Ausdruck unter deinem Stift. Du kannst darauf schreiben, aber nichts davon wegnehmen. In der GoodNotes-Datei ist jeder Buchstabe aus Strichen gebaut, so als hättest du ihn dort geschrieben. Ein falsches Wort radierst du weg und schreibst es neu.',
        'Ein Beispiel: Du tippst deine Vokabelliste, exportierst sie und ergänzt in GoodNotes mit dem Pencil die Betonung oder eine kleine Skizze.',
      ] },
      { h: 'Tipps', body: [
        { ul: [
          'Für dein gewohntes Papier oder Format kannst du eine leere Notiz mit einem Strich aus GoodNotes als Vorlage laden. Nötig ist das nicht.',
          'Zeichne die Buchstaben so groß, wie du normal schreibst. Dann passt der Text zu deinen handschriftlichen Ergänzungen.',
          'Für eine vorhandene Seite gibt es „Nur Schrift“: ein durchsichtiges Bild ohne Papier.',
        ] },
      ] },
      { h: 'Beispiel: Zusammenfassung weiterbearbeiten', body: [
        'Du hast deine Zusammenfassung am Computer getippt, willst sie aber im selben Notizbuch wie deine Mitschriften haben. Füg den Text ein, nimm dasselbe Papier wie in deinem Heft und exportiere. In GoodNotes ergänzt du Pfeile, markierst Wichtiges und streichst Überflüssiges. Prüf vorher in der Vorschau, ob Zeilen und Überschriften so umbrechen, wie du es willst.',
      ] },
      { h: 'Grenzen', body: [
        'Die radierbare Datei ist für GoodNotes gemacht. Für andere Apps nimm PDF oder Bild. GoodNotes entwickelt sich weiter, deshalb probier nach großen Updates erst eine Seite aus. Handschrift ist kein Produkt von GoodNotes.',
        'Passend dazu: [eigene Handschrift anlegen](/eigene-handschrift), [Lernzettel](/lernzettel) und [Arbeitsblatt ausfüllen](/arbeitsblatt).',
      ] },
    ],
    faq: [
      ['Kann ich die Schrift in GoodNotes wirklich radieren?', 'Ja, wenn du die GoodNotes-Datei exportierst. Bei PDF und Bild geht das nicht.'],
      ['Brauche ich einen Apple Pencil?', 'Nein. Du kannst die Buchstaben auch mit der Maus zeichnen. Mit dem Pencil sieht es meist natürlicher aus.'],
      ['Gibt es ein Seitenlimit?', 'Derzeit nicht. Die App ist kostenlos, für den Export brauchst du ein Konto.'],
    ],
  },
  {
    path: '/mathe', lang: 'de', pair: '/en/math', nav: 'Mathe',
    title: 'Mathe in Handschrift: Brüche, Wurzeln, Formeln | Handschrift',
    description: 'Formeln tippen oder aus ChatGPT einfügen und in deiner Handschrift bekommen, mit echten Brüchen und Wurzeln auf Kästchenpapier. Kostenlos.',
    h1: 'Mathe in deiner *Handschrift*',
    lead: 'Brüche mit Bruchstrich, Wurzeln mit Dach, Hochzahlen oben. Auf kariertem Papier.',
    demo: { paper: 'kariert', text: 'Bruchrechnen:\n$$ \\frac{1}{2} + \\frac{1}{4} = \\frac{3}{4} $$\n$$ \\sqrt{16} = 4 $$' },
    sections: [
      { h: 'So tippst du Formeln', body: [
        'Setz eine Formel zwischen zwei Dollarzeichen auf jeder Seite, dann steht sie mittig in einer eigenen Zeile. Die Schreibweise ist dieselbe, die ChatGPT meist benutzt (LaTeX).',
        { pre: '$$ \\frac{a}{b} \\cdot \\frac{c}{d} = \\frac{a \\cdot c}{b \\cdot d} $$\n$$ \\sqrt{25} = 5 $$\nA = a^2\nH_2O' },
        '`\\frac{1}{2}` wird ein Bruch, `\\sqrt{16}` eine Wurzel, `x^2` eine Hochzahl und `H_2O` eine tiefgestellte Zahl.',
      ] },
      { h: 'Schritt für Schritt zur Formelsammlung', body: [
        { ol: [
          'Zeichne deine Buchstaben, Ziffern und Rechenzeichen.',
          'Wähle „Notizen“ und kariertes Papier.',
          'Gliedere mit `#` je Thema und schreib die Formeln darunter.',
          'Exportiere als PDF zum Drucken oder als GoodNotes-Datei.',
        ] },
      ] },
      { h: 'Tipps', body: [
        { ul: [
          'Zeichne die Ziffern besonders sauber. Eine 1, die wie eine 7 aussieht, kostet beim Lernen Nerven.',
          'Griechische Buchstaben wie π oder Δ kannst du freiwillig selbst zeichnen. Sonst setzt die App eine einfache Ersatzform ein.',
          'Schreib zu jeder Formel ein kurzes Zahlenbeispiel. Das behältst du besser als die Formel allein.',
        ] },
      ] },
      { h: 'Beispiel: Binomische Formeln', body: [
        'Tippst du `# Binomische Formeln` und darunter `$$ (a+b)^2 = a^2 + 2ab + b^2 $$`, steht die Formel mittig unter der Überschrift. Ergänze darunter ein Beispiel mit Zahlen, etwa `(3+2)^2 = 25`. So siehst du beim Wiederholen sofort, ob du die Formel richtig anwendest.',
        'Auf kariertem Papier kannst du unter dem Beispiel in GoodNotes von Hand weiterrechnen. Lass dafür nach der Formel einfach ein paar Zeilen frei, dann hast du genug Platz.',
        'Für Physik und Chemie geht es genauso: Größen mit Einheit als Text, Indizes mit dem Unterstrich.',
      ] },
      { h: 'Grenzen', body: [
        'Die App rechnet nicht und prüft keine Ergebnisse. Sie ist auch kein vollständiger Formelsatz: Sehr verschachtelte Ausdrücke, große Matrizen oder seltene Symbole können anders aussehen als erwartet. Sieh dir die Vorschau an, bevor du speicherst.',
        'Passend dazu: [Formeln aus ChatGPT übernehmen](/chatgpt), [Lernzettel](/lernzettel) und [Arbeitsblätter](/arbeitsblatt).',
      ] },
    ],
    faq: [
      ['Muss ich LaTeX können?', 'Nein. Für die meisten Fälle reichen `\\frac{oben}{unten}`, `\\sqrt{Zahl}` und `^` für Hochzahlen. Du kannst ChatGPT auch um die Schreibweise bitten.'],
      ['Warum kariertes Papier?', 'Zahlen und Rechnungen lassen sich darauf sauber untereinander setzen. Du kannst aber jedes Papier wählen.'],
      ['Ist das kostenlos?', 'Ja. Für eigene Schrift und Export brauchst du ein kostenloses Konto.'],
    ],
  },
  {
    path: '/arbeitsblatt', lang: 'de', pair: '/en/worksheet', nav: 'Arbeitsblatt',
    title: 'Arbeitsblatt in deiner Handschrift ausfüllen | Handschrift',
    description: 'Arbeitsblatt als PDF oder Foto laden, deine Lösung mit Aufgabennummern einfügen: Jede Antwort landet in ihrem Feld, in deiner Handschrift.',
    h1: 'Arbeitsblatt sauber *ausfüllen*',
    lead: 'Du hast die Lösung getippt. Die App schreibt jede Antwort an ihre Stelle, für eine ordentliche Reinschrift.',
    demo: { paper: 'liniert', text: '1. Berlin\n2. Der Rhein fließt in die Nordsee.\n3. Die Zugspitze' },
    sections: [
      { h: 'So geht es', body: [
        { ol: [
          'Lade das Arbeitsblatt als PDF oder Foto.',
          'Füg deine Lösung ein. Vor jeder Antwort steht die Aufgabennummer.',
          'Die App sucht Aufgaben und Antwortfelder und setzt die Antworten ein.',
          'Verschiebe oder vergrößere Antworten, die nicht gut sitzen, und speichere das Blatt.',
        ] },
        'So kann die Lösung aussehen:',
        { pre: '1. Berlin\n2. Der Rhein fließt in die Nordsee.\n3a) 24 cm²\n3b) Umfang: 20 cm' },
      ] },
      { h: 'Was die App erkennt', body: [
        'Schreiblinien, Lücken im Text, Kästen, leere Tabellenzellen, Ankreuzkästchen und Rechenkästchen. Gibt es nichts davon, nimmt sie freien Platz neben der Aufgabe. Zeilen für Name und Datum bleiben leer.',
      ] },
      { h: 'Tipps für gute Ergebnisse', body: [
        { ul: [
          'Ein PDF ist besser als ein Foto.',
          'Beim Foto: Blatt flach hinlegen, alle vier Ecken zeigen, gutes Licht.',
          'Nummeriere deine Antworten genau wie auf dem Blatt.',
          'Lies jede Antwort vor dem Speichern noch einmal am richtigen Platz.',
        ] },
      ] },
      { h: 'Vor dem Speichern prüfen', body: [
        'Schau dir das Blatt einmal in Ruhe an. Stimmt die Nummer zur Aufgabe? Steht nichts über gedrucktem Text? Passt jede Antwort in ihre Zeile? Längere Sätze kannst du schmaler oder breiter ziehen, dann bricht der Text neu um. Mit der Anzeige der erkannten Felder siehst du, wo die App eine Aufgabe vermutet hat.',
        'Speichern kannst du als Bild, als PDF oder radierbar für GoodNotes. Bei GoodNotes ist das Blatt der Hintergrund.',
      ] },
      { h: 'Grenzen und fairer Einsatz', body: [
        'Die Erkennung trifft nicht immer. Ungewöhnliche Layouts, blasse Kopien oder schiefe Fotos brauchen Nacharbeit von Hand. Die App löst keine Aufgaben und prüft nicht, ob deine Antworten stimmen.',
        'Gedacht ist die Funktion für Reinschriften deiner eigenen Lösungen und für Lernunterlagen. Wenn eine Aufgabe von Hand geschrieben werden soll, schreib sie selbst. Dabei lernst du das meiste.',
        'Passend dazu: [Mathe in Handschrift](/mathe), [Lernzettel](/lernzettel) und [GoodNotes](/goodnotes).',
      ] },
    ],
    faq: [
      ['Welche Dateien kann ich laden?', 'PDF und Fotos.'],
      ['Was, wenn eine Antwort falsch liegt?', 'Tipp sie an und zieh sie an die richtige Stelle. Größe und Breite kannst du auch ändern.'],
      ['Kann ich das ausgefüllte Blatt in GoodNotes öffnen?', 'Ja. Das Blatt wird zum Hintergrund, deine Antworten sind radierbare Striche.'],
    ],
  },
  {
    path: '/mindmap', lang: 'de', pair: null, nav: 'Mindmap',
    title: 'Mindmap in eigener Handschrift erstellen | Handschrift',
    description: 'Aus eingerückten Stichpunkten wird eine handgezeichnete Mindmap in deiner Schrift, mit bunten Ästen, wenn du magst. Kostenlos im Browser.',
    h1: 'Mindmap aus *Stichpunkten*',
    lead: 'Tipp eine Liste. Die App zeichnet Äste und schreibt die Wörter mit deinen Buchstaben.',
    demo: { paper: 'leer', text: 'Klimawandel\n- Ursachen\n  - Verkehr\n  - Industrie\n- Folgen\n  - Hitze\n- Lösungen' },
    sections: [
      { h: 'So baust du deine Liste', body: [
        'Die erste Zeile kommt in die Mitte. Jede Zeile mit `-` wird ein Ast. Eingerückte Zeilen werden Unterpunkte.',
        { pre: 'Klimawandel\n- Ursachen\n  - Verkehr\n  - Industrie\n- Folgen\n  - Hitze\n  - steigender Meeresspiegel\n- Lösungen\n  - erneuerbare Energie' },
      ] },
      { h: 'In vier Schritten', body: [
        { ol: [
          'Zeichne deine Buchstaben.',
          'Wähle Mindmap und füg deine Liste ein.',
          'Entscheide, ob die Äste bunt sein sollen.',
          'Speichere als Bild, PDF oder radierbare GoodNotes-Datei.',
        ] },
      ] },
      { h: 'Tipps, damit die Karte lesbar bleibt', body: [
        { ul: [
          'Drei bis sechs Hauptäste reichen. Bei mehr lohnt sich eine zweite Karte.',
          'Pro Ast ein bis drei Wörter. Ganze Sätze gehören auf den Lernzettel.',
          'Mach höchstens zwei Ebenen unter der Mitte, sonst wird es eng.',
          'Gleiche Art nebeneinander: erst Ursachen, dann Folgen, dann Lösungen.',
        ] },
        'Zum Lernen kannst du die Karte erst ohne Unterpunkte ausgeben, sie aus dem Kopf ergänzen und dann mit der vollen Version vergleichen.',
      ] },
      { h: 'Ein Beispiel aus dem Unterricht', body: [
        'Für eine Klausur über den Wasserkreislauf kommt „Wasserkreislauf“ in die erste Zeile. Darunter die Äste Verdunstung, Kondensation, Niederschlag und Abfluss, jeweils mit zwei Stichworten. In wenigen Minuten hast du eine Übersicht, die du ausdrucken oder in GoodNotes mit Skizzen ergänzen kannst.',
        'Schreib die Stichworte so, dass du zu jedem in der Klausur einen ganzen Satz sagen könntest.',
      ] },
      { h: 'Grenzen und Alternativen', body: [
        'Die Anordnung macht die App selbst. Du verschiebst keine einzelnen Äste. Passt dir ein Ergebnis nicht, tausch die Reihenfolge der Stichpunkte oder nimm Querformat, dann ist nach links und rechts mehr Platz. Für eigene Verbindungen quer durch die Karte exportiere nach GoodNotes und zeichne sie dazu.',
        'Passt dein Stoff besser in eine Reihenfolge, gibt es den Zeitstrahl: eine Zeile pro Ereignis, zum Beispiel `1789: Sturm auf die Bastille`. Für Vergleiche nimm eine Tabelle.',
        'Passend dazu: [Lernzettel](/lernzettel), [Listen aus ChatGPT](/chatgpt) und [GoodNotes](/goodnotes).',
      ] },
    ],
    faq: [
      ['Kann ich eine Liste aus ChatGPT verwenden?', 'Ja. Stichpunktlisten mit Einrückungen gehen direkt. Nutz dafür den Prompt auf der [ChatGPT-Seite](/chatgpt).'],
      ['Sind die Linien auch handgezeichnet?', 'Ja, Äste und Schrift sehen aus wie von Hand.'],
      ['Kostet die Mindmap extra?', 'Nein. Alles ist kostenlos, für eigene Schrift und Export brauchst du ein Konto.'],
    ],
  },
  {
    path: '/eigene-handschrift', lang: 'de', pair: '/en/', nav: 'Eigene Schrift',
    title: 'Eigene Handschrift digital erstellen | Handschrift',
    description: 'Mach aus deiner Handschrift eine digitale Schrift für getippte Texte. Buchstaben einmal zeichnen, Druck- oder Schreibschrift, kostenlos im Browser.',
    h1: 'Tippen und wie *du* schreiben',
    lead: 'Du zeichnest deine Buchstaben einmal. Danach schreibt die App getippten Text mit ihnen.',
    demo: { paper: 'liniert', text: 'Das hier habe ich getippt.\nEs sieht aus wie von Hand.' },
    sections: [
      { h: 'Deine Schrift in wenigen Schritten', body: [
        { ol: [
          'Leg ein kostenloses Konto an.',
          'Entscheide dich für Druckschrift oder Schreibschrift.',
          'Mach den Schnelltest: 14 Buchstaben, jeder dreimal nebeneinander, mit Apple Pencil, Finger oder Maus. Danach steht „Das ist meine Handschrift“ in deiner Schrift da.',
          'Gefällt sie dir, zeichne den Rest: insgesamt 102 Zeichen, in kleinen Gruppen. Zeichen, die dir nicht gefallen, schreibst du neu.',
        ] },
      ] },
      { h: 'Warum jedes Zeichen dreimal?', body: [
        'Niemand schreibt ein e zweimal gleich. Deshalb stehen beim Zeichnen drei Felder nebeneinander: Du schreibst a, a, a, setzt kurz ab, und es geht von selbst weiter. Mit drei Varianten pro Zeichen wechselt die App ab, und die Zeile wirkt weniger gestempelt. Ein Beispiel: Im Wort „Seerose“ sehen die drei e nicht wie Kopien aus.',
        'Bei Schreibschrift zeichnest du die Buchstaben mit An- und Abstrich. Die App verbindet sie beim Schreiben eines Wortes selbst.',
      ] },
      { h: 'Tipps fürs Zeichnen', body: [
        { ul: [
          'Schreib so schnell wie sonst. Schönschrift sieht später fremd aus.',
          'Achte auf die Grundlinie, vor allem bei g, j, p, q und y.',
          'Mach eine Pause, wenn die Hand müde wird.',
        ] },
      ] },
      { h: 'Ein Testsatz zum Prüfen', body: [
        'Nimm einen Satz mit vielen verschiedenen Buchstaben, zum Beispiel: „Zwölf Boxkämpfer jagen Viktor quer über den großen Sylter Deich.“ Er enthält Umlaute, ß und seltene Buchstaben. Fällt ein Zeichen auf, zeichnest du nur dieses neu. Auch Größe, Stift und Unordentlichkeit kannst du danach einstellen.',
      ] },
      { h: 'Was du bekommst, und was nicht', body: [
        'Deine Schrift liegt in deinem Konto und ist auf jedem angemeldeten Gerät da. Die App läuft im Browser, lässt sich installieren und geht nach der ersten Anmeldung auch offline. Gemacht ist sie fürs iPad, sie läuft aber auch am Computer mit Maus.',
        'Du bekommst keine Schriftdatei für Word oder andere Programme. Ausgegeben werden PDF, Bild, durchsichtiges Bild und GoodNotes-Datei. Echtes Schreiben ersetzt das nicht, und es ist nicht dafür gedacht, sich für jemand anderen auszugeben.',
        'Weiter geht es mit [Lernzetteln](/lernzettel), [GoodNotes](/goodnotes) oder [Text aus ChatGPT](/chatgpt).',
      ] },
    ],
    faq: [
      ['Kann ich es ohne Konto ausprobieren?', 'Ja, mit der Vorschau oben. Sie nutzt eine Beispielschrift. Für deine eigene brauchst du ein kostenloses Konto.'],
      ['Wie lange dauert das Zeichnen?', 'Das hängt von dir ab. Du musst nicht alles auf einmal machen.'],
      ['Geht auch Schreibschrift?', 'Ja. Die Buchstaben eines Wortes werden automatisch verbunden.'],
    ],
  },

  {
    path: '/en/', lang: 'en', pair: '/eigene-handschrift', nav: 'Overview',
    title: 'Text to Handwriting in Your Own Writing | Handschrift',
    description: 'Turn typed text into your own handwriting. Draw your letters, then export PNG, PDF or erasable GoodNotes files. Free, in the browser.',
    h1: 'Text to *handwriting*, in yours',
    lead: 'Not a handwriting font picked from a list. You draw your own letters, and your typed text is written with them.',
    demo: { paper: 'liniert', text: 'I typed this.\nIt looks handwritten.' },
    sections: [
      { h: 'How it works', body: [
        { ol: [
          'Create a free account.',
          'Choose print or cursive and start with the quick test: 14 letters, three times each, with Apple Pencil, a finger or a mouse. Then you see a sentence in your handwriting. If you like it, draw the rest in small groups, 102 characters in all.',
          'Type or paste your text and pick the paper: lined, grid, dotted, blank or Cornell.',
          'Export as PNG, PDF, transparent PNG or a GoodNotes file with erasable strokes.',
        ] },
      ] },
      { h: 'What you can make', body: [
        { ul: [
          '[Study notes](/en/study-notes) with headings, bullets, boxes, formulas and tables.',
          '[Maths pages](/en/math) with real fractions and roots.',
          '[GoodNotes pages](/en/goodnotes) you can erase and edit.',
          '[Clean copies of worksheets](/en/worksheet).',
          '[Text straight from ChatGPT](/en/chatgpt).',
          'Tables, mind maps, timelines, and a photo of a blackboard rewritten in your hand.',
        ] },
        'For example, type `# Photosynthesis` and a few lines starting with `- `, and you get a titled page of bullet points.',
      ] },
      { h: 'Tips for a natural result', body: [
        { ul: [
          'Write at your normal speed while drawing the letters.',
          'Draw several variants. The app alternates them, so repeated letters do not look stamped.',
          'In cursive, draw letters with their entry and exit strokes. The app joins them within a word.',
        ] },
      ] },
      { h: 'Good to know', body: [
        'The app runs in the browser, can be installed and works offline after your first login. It is made for iPad but works on any computer with a mouse. It is free and currently has no page limit.',
        'Limits: you do not get a font file for other programs, and the result is only as good as the letters you draw. It is meant for your own notes and clean copies, not for passing off work as handwritten by someone else.',
      ] },
    ],
    faq: [
      ['Can I try it without an account?', 'Yes, with the preview above. It uses a sample handwriting, not yours. Your own handwriting needs a free account.'],
      ['Is it really free?', 'Yes, and there is currently no page limit.'],
      ['Do I need an iPad?', 'No. A computer with a mouse works too, though a pencil usually looks more natural.'],
    ],
  },
  {
    path: '/en/study-notes', lang: 'en', pair: '/lernzettel', nav: 'Study notes',
    title: 'Handwritten Study Notes from Typed Text | Handschrift',
    description: 'Type your material and get study notes in your own handwriting, with headings, bullets, boxes and tables. Free, in the browser.',
    h1: 'Study notes in your *own* hand',
    lead: 'You type the material. The app writes it with your letters, laid out like a notebook page.',
    demo: { paper: 'liniert', text: '# Photosynthesis\n- happens in the chloroplasts\n- needs light, water and CO2\n> Result: sugar and oxygen' },
    sections: [
      { h: 'From text to a study sheet', body: [
        { ol: [
          'Draw your letters. 14 of them are enough for a first test.',
          'Type or paste your material and choose the notes layout.',
          'Pick lined, grid, dotted, blank or Cornell paper.',
          'Save it as PDF, image or GoodNotes file.',
        ] },
      ] },
      { h: 'An example to copy', body: [
        'A few characters at the start of a line set the structure:',
        { pre: '# French Revolution\n- 1789: storming of the Bastille\n  - causes: hunger and debt\n> Remember: liberty, equality, fraternity\n\n| Estate | Who |\n| First | clergy |\n| Second | nobility |\n| Third | everyone else |' },
        '`#` makes a heading, `-` a bullet, `>` a box. Lines with `|` become a table. Put formulas between `$$`.',
      ] },
      { h: 'Tips for notes you can actually study with', body: [
        { ul: [
          'One topic per page. If it does not fit, sort it further.',
          'Use keywords instead of full sentences. Write it the way you would explain it in an exam.',
          'Put definitions and formulas in boxes so you find them quickly when revising.',
          'Cornell paper is good for self-testing: questions on the left, answers on the right.',
          'Read the finished page and add what is missing by hand.',
        ] },
        'Got a full blackboard? Take a photo. The app reads the text and rewrites it in your handwriting. Check the result, especially formulas and faint chalk.',
      ] },
      { h: 'What it does not do', body: [
        'It does not invent content or check facts. It writes what you give it. The handwriting is only as good as the letters you drew, so draw them calmly and at your normal size.',
        'Related: [maths in handwriting](/en/math), [GoodNotes export](/en/goodnotes) and [using ChatGPT](/en/chatgpt).',
      ] },
    ],
    faq: [
      ['What does it cost?', 'Nothing. There is currently no page limit. Your own handwriting and export need a free account.'],
      ['Is the preview my handwriting?', 'No. It is a sample handwriting. Yours appears once you have drawn your letters.'],
      ['Can I edit the page later?', 'Yes. The GoodNotes file is made of real strokes that you can erase and add to.'],
    ],
  },
  {
    path: '/en/chatgpt', lang: 'en', pair: '/chatgpt', nav: 'ChatGPT',
    title: 'ChatGPT Text to Your Own Handwriting | Handschrift',
    description: 'ChatGPT answers in your own handwriting: copy and paste, or let it write right in the chat. Picture guide for iPad and computer.',
    h1: 'From ChatGPT to your *handwriting*',
    lead: 'Copy, paste, done. Or the handwriting appears right in the chat.',
    demo: { paper: 'liniert', text: '# Cell respiration\n- happens in the mitochondria\n- sugar and oxygen become energy' },
    sections: [
      { h: 'The easiest way: copy and paste', id: 'copy', body: [
        'This works on every device, including school iPads where you cannot install anything.',
        { bilder: [
          ['kopieren', 'Copy the answer', 'Tap the copy icon below the answer.'],
          ['einfuegen', 'Paste it in the app', 'Open the app and tap “Paste”.'],
          ['fertig', 'Done', 'The app recognises headings, bullet points and formulas by itself.'],
        ] },
        'Read it first: AI makes mistakes, and your study notes should only contain what is true.',
      ] },
      { h: 'Handwriting right in the chat', id: 'connect', body: [
        'You connect the app to ChatGPT or Claude once. After that, answers appear in the chat in your handwriting. Below them you save a GoodNotes file, a PDF or a picture. In GoodNotes the writing is real ink that you can erase and move. Messiness, line spacing, text size and margin are right next to it. Pictures work too: write “with a picture of a volcano” or tap “Add a picture”.',
        { bilder: [
          ['adresse', 'Get your address', 'In the app, tap “Account”, then “Connect to ChatGPT”. Copy your address.'],
          ['hinzufuegen', 'Add it to the chat', 'ChatGPT: chatgpt.com/plugins, plus button, “Add custom MCP server”. Claude: Settings, Connectors.'],
          ['imchat', 'Ask', '“Write me study notes on volcanoes in my handwriting.”'],
        ] },
        '[Get your address in the app](/?lang=en&verbinden)',
        'In our test this also worked with free ChatGPT, but OpenAI does not promise it for every plan. If you do not see the plus button, use Claude: Anthropic says it works on the free plan too, with one custom connection.',
        'Your text passes through our server for this and is not stored there. A copy of your handwriting stays there until you delete the connection.',
      ] },
      { h: 'Ready prompt', id: 'prompt', body: [
        'With this, the answer fits the app straight away. Copy it and add your topic at the end.',
        { pre: 'Write short study notes on the topic below.\nUse only these formats:\n"# " for headings\n"- " for bullet points\ntables like | column | column |\n$$ formula $$ for formulas\nNo bold text, no emojis, no introduction, no closing line.\n\nTopic: ' },
      ] },
      { h: 'With a shortcut: copy, tap once', id: 'shortcut', body: [
        'Only worth it if you do this often and your iPad has the Shortcuts app. It takes two actions:',
        { bilder: [
          ['aktion1', 'Action 1', 'Create a shortcut and search for “URL Encode”. Choose “Clipboard” as its input.'],
          ['aktion2', 'Action 2', 'Search for “Open URLs”. Paste the address below, followed by the result of action 1.'],
        ] },
        { pre: 'https://deinehandschrift.com/#text=' },
        'From now on: copy the answer, tap the shortcut, and the text is in the app.',
        'See also [study notes](/en/study-notes) and [maths](/en/math).',
      ] },
    ],
    faq: [
      ['Do I need a paid ChatGPT plan?', 'No. Copying always works, and in our test the connection in the chat worked with free ChatGPT too.'],
      ['My school iPad has no Shortcuts app. What now?', 'Use copy and paste, all you need is the browser. Connecting Claude or ChatGPT also works without Shortcuts.'],
      ['Do formulas come out right?', 'Fractions and roots are written as real fractions and roots. Still check long formulas.'],
      ['Do I need an account?', 'For your own handwriting and export, yes. It is free.'],    ],
  },
  {
    path: '/en/goodnotes', lang: 'en', pair: '/goodnotes', nav: 'GoodNotes',
    title: 'Typed Text to Handwriting for GoodNotes | Handschrift',
    description: 'Export typed text as a GoodNotes file in your own handwriting. Every stroke can be erased and edited. Free, in the browser.',
    h1: 'Your *handwriting*, inside GoodNotes',
    lead: 'Not a picture pasted on the page, but real strokes you can erase, extend and write around.',
    demo: { paper: 'gepunktet', text: 'Vocabulary for Friday:\n- to improve\n- although\n- journey' },
    sections: [
      { h: 'Four steps to a GoodNotes page', body: [
        { ol: [
          'Draw your letters in the app, in print or cursive.',
          'Paste your text and choose paper, pen and how uneven it may look.',
          'Export as an erasable GoodNotes file.',
          'On iPad, pick GoodNotes in the share menu. On a computer, download the file and open it later.',
        ] },
      ] },
      { h: 'Why a GoodNotes file instead of a PDF', body: [
        'A PDF or image sits in GoodNotes like a printout under your pen. You can write on it but cannot remove anything. In the GoodNotes file every letter is built from strokes, as if you had written it there. Erase a wrong word and write it again.',
        'For example: type your vocabulary list, export it, then add stress marks or a small sketch with your pencil in GoodNotes.',
      ] },
      { h: 'Tips', body: [
        { ul: [
          'To use your usual paper or page size, you can load a blank GoodNotes note with one stroke as a template. It is optional.',
          'Draw your letters at your normal size, so typed text matches what you add by hand.',
          'To add text to an existing page, use the transparent image without paper.',
        ] },
      ] },
      { h: 'Example: edit a summary', body: [
        'You typed a summary on your laptop but want it in the same notebook as your class notes. Paste the text, pick the same paper as your notebook and export. In GoodNotes you add arrows, highlight what matters and cross out what does not. Check the preview first to see that headings and lines break the way you want.',
      ] },
      { h: 'Limits', body: [
        'The erasable file is made for GoodNotes. For other apps, use PDF or PNG. GoodNotes keeps changing, so try one page first after a big update. Handschrift is not a GoodNotes product.',
        'Related: [how to set up your handwriting](/en/), [study notes](/en/study-notes) and [worksheets](/en/worksheet).',
      ] },
    ],
    faq: [
      ['Can I really erase the text?', 'Yes, with the GoodNotes export. Not with PDF or PNG.'],
      ['Do I need an Apple Pencil?', 'No. You can draw with a mouse too.'],
      ['Is there a page limit?', 'Not at the moment. The app is free; export needs an account.'],
    ],
  },
  {
    path: '/en/math', lang: 'en', pair: '/mathe', nav: 'Maths',
    title: 'Math in Handwriting: Fractions and Roots | Handschrift',
    description: 'Type formulas or paste them from ChatGPT and get them in your own handwriting, with real fractions and roots on grid paper. Free.',
    h1: 'Math in your *handwriting*',
    lead: 'Fractions with a bar, roots with a roof, exponents up top. On grid paper.',
    demo: { paper: 'kariert', text: 'Fractions:\n$$ \\frac{1}{2} + \\frac{1}{4} = \\frac{3}{4} $$\n$$ \\sqrt{16} = 4 $$' },
    sections: [
      { h: 'How to type formulas', body: [
        'Put a formula between double dollar signs and it is centred on its own line. It is the notation ChatGPT usually uses (LaTeX).',
        { pre: '$$ \\frac{a}{b} \\cdot \\frac{c}{d} = \\frac{a \\cdot c}{b \\cdot d} $$\n$$ \\sqrt{25} = 5 $$\nA = a^2\nH_2O' },
        '`\\frac{1}{2}` becomes a fraction, `\\sqrt{16}` a root, `x^2` an exponent and `H_2O` a subscript.',
      ] },
      { h: 'Build a formula sheet', body: [
        { ol: [
          'Draw your letters, digits and operators.',
          'Choose the notes layout and grid paper.',
          'Add a `#` heading per topic and list the formulas below it.',
          'Export as PDF to print, or as a GoodNotes file.',
        ] },
      ] },
      { h: 'Tips', body: [
        { ul: [
          'Draw the digits carefully. A 1 that looks like a 7 is annoying when you revise.',
          'You may draw Greek letters such as π or Δ yourself. Otherwise the app uses a simple substitute shape.',
          'Add a short worked example under each formula. It is easier to remember than the formula alone.',
        ] },
      ] },
      { h: 'Example: a binomial formula', body: [
        'Type `# Binomial formulas` and below it `$$ (a+b)^2 = a^2 + 2ab + b^2 $$`, and the formula sits centred under the heading. Add a number example such as `(3+2)^2 = 25`. When you revise, you see at once whether you are applying the formula correctly.',
        'On grid paper you can keep calculating by hand underneath in GoodNotes.',
        'Physics and chemistry work the same way: write units as text and indices with an underscore.',
      ] },
      { h: 'Limits', body: [
        'The app does not calculate or check results. It is not a full typesetting system either: deeply nested expressions, large matrices or rare symbols may not look as expected. Check the preview before saving.',
        'Related: [formulas from ChatGPT](/en/chatgpt), [study notes](/en/study-notes) and [worksheets](/en/worksheet).',
      ] },
    ],
    faq: [
      ['Do I need to know LaTeX?', 'No. `\\frac{top}{bottom}`, `\\sqrt{number}` and `^` for exponents cover most cases. You can also ask ChatGPT for the notation.'],
      ['Do I have to use grid paper?', 'No. Every paper works; grid paper just keeps calculations tidy.'],
      ['Is it free?', 'Yes. Your own handwriting and export need a free account.'],
    ],
  },
  {
    path: '/en/worksheet', lang: 'en', pair: '/arbeitsblatt', nav: 'Worksheets',
    title: 'Fill In a Worksheet in Your Handwriting | Handschrift',
    description: 'Load a worksheet as PDF or photo and paste your numbered answers. Each one lands in its field, written in your own handwriting.',
    h1: 'A clean copy of your *worksheet*',
    lead: 'You typed your solutions. The app writes each answer in its place.',
    demo: { paper: 'liniert', text: '1. Paris\n2. The Thames flows into the North Sea.\n3. Ben Nevis' },
    sections: [
      { h: 'How it works', body: [
        { ol: [
          'Load the worksheet as PDF or photo.',
          'Paste your solutions, with the task number before each answer.',
          'The app looks for tasks and answer fields and places the answers.',
          'Move or resize any answer that does not sit well, then save the page.',
        ] },
        'Your solutions can look like this:',
        { pre: '1. Paris\n2. The Thames flows into the North Sea.\n3a) 24 cm²\n3b) perimeter: 20 cm' },
      ] },
      { h: 'What it recognises', body: [
        'Writing lines, gaps in a text, boxes, empty table cells, tick boxes and calculation grids. If there is none of these, it uses free space near the task. Name and date lines stay empty.',
      ] },
      { h: 'Tips for good results', body: [
        { ul: [
          'A PDF works better than a photo.',
          'For photos: lay the sheet flat, show all four corners and use good light.',
          'Number your answers exactly as on the sheet.',
          'Read every answer in its place before saving.',
        ] },
      ] },
      { h: 'Check before you save', body: [
        'Look over the page once. Does each number match its task? Is anything written across printed text? Longer sentences can be made narrower or wider, and the text wraps again. You can show the detected fields to see where the app assumed a task.',
        'Save it as an image, a PDF or an erasable GoodNotes file.',
      ] },
      { h: 'Limits and fair use', body: [
        'Detection is not perfect. Unusual layouts, faint copies or crooked photos need adjusting by hand. The app does not solve tasks or check whether your answers are right. The worksheet feature was built and tested mostly with German sheets, so check English ones closely.',
        'It is meant for clean copies of your own solutions and for study material. If a task is meant to be written by hand, write it yourself. That is where most of the learning happens.',
        'Related: [maths in handwriting](/en/math), [study notes](/en/study-notes) and [GoodNotes](/en/goodnotes).',
      ] },
    ],
    faq: [
      ['Which files can I load?', 'PDF files and photos.'],
      ['What if an answer is in the wrong spot?', 'Tap it and drag it where it belongs. You can change its size and width too.'],
      ['Can I open the filled sheet in GoodNotes?', 'Yes. The sheet becomes the background and your answers are erasable strokes.'],
    ],
  },
];

/** Feste Texte je Sprache */
export const UI = {
  de: {
    home: '/', overview: ['/eigene-handschrift', 'Handschrift'], app: '/', cta: 'Kostenlos starten', ctaTitle: 'Mit deiner eigenen Schrift schreiben',
    ctaText: 'Kostenlos, im Browser. Konto anlegen, Buchstaben zeichnen, losschreiben.', faq: 'Häufige Fragen', more: 'Weitere Seiten', main: 'Hauptnavigation',
    foot: 'Rechtliches', skip: 'Zum Inhalt',
    noscript: 'Für die Vorschau braucht dein Browser JavaScript.', other: ['en', 'English', '/en/'],
  },
  en: {
    home: '/en/', overview: ['/en/', 'Text to handwriting'], app: '/?lang=en', cta: 'Start for free', ctaTitle: 'Write in your own handwriting',
    ctaText: 'Free, in your browser. Create an account, draw your letters, start writing.', faq: 'Questions', more: 'More pages', main: 'Main',
    foot: 'Legal', skip: 'Skip to content',
    noscript: 'The preview needs JavaScript.', other: ['de', 'Deutsch', '/eigene-handschrift'],
  },
};
