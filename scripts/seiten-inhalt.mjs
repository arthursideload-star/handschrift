// Inhalte der Landingpages (deutsch und englisch). Daraus baut scripts/seiten.mjs die HTML-Dateien.
// Nach jeder Änderung: node scripts/seiten.mjs && node --test tests/seiten.test.mjs
//
// Schreibweise in Texten: [Linktext](/adresse), `Code`, *Wort* (nur in h1: Akzentwort in Handschrift).
// Blöcke in einem Abschnitt (body): 'Absatz', { ol: [] }, { ul: [] }, { pre: '' }, { bilder: [] }, { label, table: [Kopf, …Zeilen] },
//   { vorlage: { name, text, form } } = leere Gliederung mit Knopf, der sie in der App öffnet (#text=…&form=…)
// group: Spalte unter „Weitere Seiten“ (UI.groups). stand: Tag der letzten inhaltlichen Änderung, wird lastmod in der Sitemap.
// Wer eine Seite neu anlegt: auch in scripts/build-worker.mjs (SITE) und .github/workflows/deploy.yml eintragen.

export const PAGES = [
  {
    path: '/lernzettel', lang: 'de', pair: '/en/study-notes', group: 'form', stand: '2026-12-26', nav: 'Lernzettel',
    title: 'Lernzettel erstellen in deiner Handschrift – kostenlos',
    description: 'Stoff tippen oder aus ChatGPT einfügen und als Lernzettel in deiner Handschrift speichern: liniert, kariert oder Cornell. Für Klausur und Abi.',
    h1: 'Lernzettel in deiner *Handschrift*',
    lead: 'Du tippst den Stoff. Die App schreibt ihn mit deinen Buchstaben auf, gegliedert wie im Heft.',
    demo: { paper: 'liniert', text: '# Fotosynthese\n- findet in den Chloroplasten statt\n- braucht Licht, Wasser und CO2\n> Ergebnis: Zucker und Sauerstoff' },
    sections: [
      { h: 'So wird aus Text ein Lernzettel', body: [
        { ol: [
          'Zeichne deine Buchstaben, mit Apple Pencil, Finger oder Maus. Zum Testen reichen 14 davon.',
          'Tipp deinen Stoff ein oder füg ihn ein und wähle die Form „Notizen“. So heißt der Lernzettel in der App.',
          'Such dir Papier aus: liniert, kariert, gepunktet, leer oder Cornell.',
          'Speichere den Zettel als PDF, als Bild oder als GoodNotes-Datei.',
        ] },
      ] },
      { h: 'Ein Beispiel zum Abschauen', body: [
        'Ein paar Zeichen am Zeilenanfang reichen für die Gliederung:',
        { pre: '# Französische Revolution\n- 1789: Sturm auf die Bastille\n  - Auslöser: Hunger und Schulden\n> Merke: Freiheit, Gleichheit, Brüderlichkeit\n\n| Stand | Wer |\n| 1. | Klerus |\n| 2. | Adel |\n| 3. | alle anderen |' },
        '`#` macht eine Überschrift, `-` einen Stichpunkt, `>` einen Kasten. Zeilen mit `|` werden zur Tabelle. Vor und hinter eine Formel setzt du `$$`.',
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
        'Passend dazu: [leere Gliederungen fürs Abi](/abi-lernzettel), [Mindmap in Handschrift](/mindmap) und [ChatGPT-Antworten übernehmen](/chatgpt).',
      ] },
    ],
    faq: [
      ['Kostet das etwas?', 'Nein. Die App ist kostenlos und hat derzeit kein Seitenlimit. Für die eigene Schrift und den Export brauchst du ein kostenloses Konto.'],
      ['Ist die Vorschau oben schon meine Schrift?', 'Nein. Dort siehst du eine Beispielschrift. Deine eigene entsteht, sobald du angemeldet deine Buchstaben gezeichnet hast.'],
      ['Kann ich den Zettel in GoodNotes weiterbearbeiten?', 'Ja. Die GoodNotes-Datei besteht aus echten Strichen, die du radieren und ergänzen kannst.'],
    ],
  },
  {
    path: '/chatgpt', lang: 'de', pair: '/en/chatgpt', group: 'weg', stand: '2026-12-29', nav: 'ChatGPT',
    title: 'ChatGPT in Handschrift: Antworten in deiner Schrift',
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
        'Du verbindest die App einmal mit ChatGPT oder Claude. Danach steht die Antwort im Chat gleich in deiner Handschrift. Darunter sicherst du sie als GoodNotes-Datei, PDF oder Bild. In GoodNotes kannst du die Schrift radieren und verschieben. Auch Bilder gehen: Schreib „mit einem Bild vom Vulkan“ oder tipp auf „Bild einfügen“.',
        { bilder: [
          ['adresse', 'Adresse holen', 'Tipp in der App auf „Konto“ und „Mit ChatGPT verbinden“. Kopier deine Adresse.'],
          ['hinzufuegen', 'Im Chat einfügen', 'ChatGPT: chatgpt.com/plugins, Plus, „Add custom MCP server“. Claude: Einstellungen, Connectors.'],
          ['imchat', 'Losfragen', '„Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“'],
        ] },
        '[Adresse in der App holen](/?verbinden)',
        'Ob du eigene Adressen hinzufügen kannst, hängt von deinem Tarif ab. Fehlt das Plus bei dir, nimm kopieren und einfügen.',
        'Alter: ChatGPT darfst du laut [OpenAI](https://openai.com/policies/eu-terms-of-use/) frühestens ab 13 nutzen, unter 18 nur mit Erlaubnis deiner Eltern. Claude ist laut [Anthropic](https://www.anthropic.com/legal/consumer-terms) erst ab 18. Kopieren und einfügen geht mit jedem Text, auch ohne eines der beiden Konten.',
        'Dein Text geht dafür kurz durch unseren Server und wird dort nicht gespeichert. Eine Kopie deiner Schrift liegt dort, bis du die Verbindung löschst.',
      ] },
      { h: 'Arbeitsblätter im Chat ausfüllen', id: 'arbeitsblatt', body: [
        'Schick ChatGPT oder Claude dein Arbeitsblatt als Foto, Screenshot oder PDF und schreib dazu „Füll das aus“. Auch mehrere Blätter auf einmal gehen. Die Antworten stehen dann in deiner Handschrift in den Lücken, auf den Linien und in den Tabellen.',
        { ol: [
          'Verbinde die App mit deiner eigenen Adresse (siehe oben).',
          'Schick das Blatt. In Claude wählst du es danach in der Karte noch einmal aus.',
          'Die KI schaut sich das ausgefüllte Blatt selbst noch einmal an und verbessert, was nicht passt.',
          'Tipp auf eine Antwort, um sie zu ändern, zu verschieben oder zu löschen. Danach sicherst du das Blatt.',
        ] },
        'Klappt nicht in ChatGPT? Verbindung einmal aktualisieren: chatgpt.com im Browser, Einstellungen, Plugins, unsere App, „Aktualisieren“. Dann neuer Chat.',
        'Lies alles durch, bevor du es abgibst: KI macht Fehler. Das Blatt und die Antworten löschen wir nach einer Stunde.',
      ] },
      { h: 'Fertiger Prompt', id: 'prompt', body: [
        'Damit passt die Antwort direkt zur App. Kopieren und unten dein Thema ergänzen.',
        { pre: 'Erstelle kurze Lernnotizen zum Thema unten.\nBenutze ausschließlich diese Formate:\n"# " für Überschriften\n"- " für Stichpunkte\nTabellen in der Form | Spalte | Spalte |\n$$ Formel $$ für Formeln\nKein Fettdruck, keine Emojis, keine Einleitung, kein Schlusssatz.\n\nThema: ' },
      ] },
      { h: 'Mit Kurzbefehl: kopieren, einmal tippen', id: 'kurzbefehl', body: [
        'Dein iPad braucht die App „Kurzbefehle“. Zwei Bausteine reichen:',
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
      ['Muss ich ChatGPT bezahlen?', 'Zum Kopieren nicht. Ob die Verbindung im Chat in deinem Tarif geht, legt OpenAI fest.'],
      ['Mein Schul-iPad hat keine Kurzbefehle. Was nun?', 'Nimm kopieren und einfügen, dafür brauchst du nur den Browser. Auch die Verbindung im Chat geht ohne Kurzbefehle.'],
      ['Werden Formeln richtig geschrieben?', 'Brüche und Wurzeln setzt die App als echte Brüche und Wurzeln. Kontrolliere lange Formeln trotzdem.'],
      ['Brauche ich ein Konto?', 'Für deine eigene Schrift und den Export ja, es ist kostenlos.'],
    ],
  },
  {
    path: '/goodnotes', lang: 'de', pair: '/en/goodnotes', group: 'weg', stand: '2026-12-26', nav: 'GoodNotes',
    title: 'GoodNotes: getippten Text in deine Handschrift umwandeln',
    description: 'Aus getipptem Text wird eine GoodNotes-Datei mit echten Stiftstrichen in deiner Handschrift: radierbar und zum Weiterschreiben. Kostenlos.',
    h1: 'Deine *Handschrift* direkt in GoodNotes',
    lead: 'Kein eingefügtes Bild, sondern echte Striche. Du kannst radieren, ergänzen und weiterschreiben.',
    demo: { paper: 'gepunktet', text: 'Vokabeln bis Freitag:\n- to improve: verbessern\n- although: obwohl\n- journey: Reise' },
    sections: [
      { h: 'Getippten Text in GoodNotes als Handschrift: vier Schritte', body: [
        { ol: [
          'Zeichne deine Buchstaben in der App, in Druckschrift oder Schreibschrift.',
          'Füg deinen Text ein und wähle Papier, Stift und wie unordentlich es aussehen darf.',
          'Exportiere als radierbare GoodNotes-Datei.',
          'Wähle auf dem iPad im Teilen-Menü GoodNotes. Am Computer lädst du die Datei herunter und öffnest sie später.',
        ] },
        'Die Seite kommt als neues Dokument in GoodNotes an. Klappt das Teilen nicht, öffne GoodNotes, tipp auf „Neu“ und dann auf „Importieren“.',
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
      { h: 'GoodNotes-Datei, PDF oder Bild?', body: [
        { label: 'Welche Datei wofür', table: [
          ['Datei', 'Radieren', 'Gut für'],
          ['GoodNotes', 'ja, Strich für Strich', 'Lernzettel, die du weiterbearbeitest'],
          ['PDF', 'nein', 'Drucken, Abheften, andere Notiz-Apps'],
          ['Bild', 'nein', 'Verschicken'],
          ['Nur Schrift', 'nein', 'auf eine Seite legen, die es schon gibt'],
        ] },
      ] },
      { h: 'Grenzen', body: [
        'Die radierbare Datei ist für GoodNotes gemacht. Für andere Apps nimm PDF oder Bild. GoodNotes entwickelt sich weiter, deshalb probier nach großen Updates erst eine Seite aus. Wir gehören nicht zu Goodnotes und arbeiten nicht mit Goodnotes zusammen.',
        'Passend dazu: [eigene Handschrift anlegen](/eigene-handschrift), [Lernzettel](/lernzettel) und [Arbeitsblatt ausfüllen](/arbeitsblatt).',
      ] },
    ],
    faq: [
      ['Kann ich die Schrift in GoodNotes wirklich radieren?', 'Ja, wenn du die GoodNotes-Datei exportierst. Mit dem Lasso kannst du die Striche auch verschieben.'],
      ['Brauche ich einen Apple Pencil?', 'Nein. Du kannst die Buchstaben auch mit der Maus zeichnen. Mit dem Pencil sieht es meist natürlicher aus.'],
      ['Gibt es ein Seitenlimit?', 'Derzeit nicht. Die App ist kostenlos, für den Export brauchst du ein Konto.'],
    ],
  },
  {
    path: '/mathe', lang: 'de', pair: '/en/math', group: 'form', stand: '2026-12-26', nav: 'Mathe',
    title: 'Mathe in Handschrift: Brüche, Wurzeln, Formeln | Handschrift',
    description: 'Formeln tippen oder aus ChatGPT einfügen und in deiner Handschrift bekommen, mit echten Brüchen und Wurzeln auf Kästchenpapier. Kostenlos.',
    h1: 'Mathe in deiner *Handschrift*',
    lead: 'Brüche mit Bruchstrich, Wurzeln mit Dach, Hochzahlen oben. Auf kariertem Papier.',
    demo: { paper: 'kariert', text: 'Bruchrechnen:\n$$ \\frac{1}{2} + \\frac{1}{4} = \\frac{3}{4} $$\n$$ \\sqrt{16} = 4 $$' },
    sections: [
      { h: 'So tippst du Formeln', body: [
        'Schreib vor und hinter die Formel je zwei Dollarzeichen, dann steht sie mittig in einer eigenen Zeile. Die Schreibweise ist dieselbe, die ChatGPT meist benutzt (LaTeX).',
        { pre: '$$ \\frac{a}{b} \\cdot \\frac{c}{d} = \\frac{a \\cdot c}{b \\cdot d} $$\n$$ \\sqrt{25} = 5 $$\nA = a^2\nH_2O' },
        '`\\frac{1}{2}` wird ein Bruch, `\\sqrt{16}` eine Wurzel, `x^2` eine Hochzahl und `H_2O` eine tiefgestellte Zahl.',
      ] },
      { h: 'Schritt für Schritt zur Formelsammlung', body: [
        { ol: [
          'Zeichne deine Buchstaben, Ziffern und Rechenzeichen.',
          'Wähle die Form „Notizen“ und kariertes Papier.',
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
    path: '/arbeitsblatt', lang: 'de', pair: '/en/worksheet', group: 'form', stand: '2026-12-28', nav: 'Arbeitsblatt',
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
          'Noch schneller: [Arbeitsblatt direkt in ChatGPT oder Claude ausfüllen](/chatgpt#arbeitsblatt).',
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
    path: '/mindmap', lang: 'de', pair: null, group: 'form', stand: '2026-12-26', nav: 'Mindmap',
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
    path: '/eigene-handschrift', lang: 'de', pair: '/en/handwriting-font', group: 'weg', stand: '2026-12-26', nav: 'Handschrift als Schriftart',
    title: 'Eigene Handschrift als Schriftart nutzen | Handschrift',
    description: 'Zeichne deine Buchstaben am iPad oder mit der Maus und schreib getippten Text damit. Ohne Vorlage drucken, ohne Scannen. Kostenlos im Browser.',
    h1: 'Deine Handschrift als *Schriftart*',
    lead: 'Du zeichnest deine Buchstaben einmal im Browser. Danach schreibt die App getippten Text mit ihnen.',
    demo: { paper: 'liniert', text: 'Das hier habe ich getippt.\nEs sieht aus wie von Hand.' },
    sections: [
      { h: 'Vorweg: Es gibt keine TTF-Datei', body: [
        'Brauchst du eine Schriftdatei für Word, Canva oder dein iPad, bist du hier falsch. Dafür gibt es Werkzeuge wie Calligraphr, siehe [Vergleich](/vergleich). Bei uns tippst du in der App und bekommst fertige Seiten: PDF, Bild oder eine GoodNotes-Datei.',
        'Der Vorteil: Eine einfache Schriftdatei hat für jeden Buchstaben eine Form. Die App wechselt zwischen mehreren ab und verschiebt sie leicht. Im Wort „Seerose“ sehen die drei e deshalb nicht wie Kopien aus.',
      ] },
      { h: 'So legst du deine Schrift an', body: [
        { ol: [
          'Leg ein kostenloses Konto an und öffne „Meine Schrift“.',
          'Entscheide dich für Druckschrift oder [Schreibschrift](/schreibschrift).',
          'Mach den Schnelltest: 14 Buchstaben, jeder dreimal nebeneinander, mit Apple Pencil, Finger oder Maus. Danach steht „Das ist meine Handschrift“ in deiner Schrift da.',
          'Gefällt sie dir, zeichne den Rest: insgesamt 102 Zeichen, in kleinen Gruppen.',
        ] },
      ] },
      { h: 'Im Browser zeichnen oder Vorlage ausfüllen?', body: [
        'Bei vielen Werkzeugen druckst du ein Blatt aus, füllst es aus und fotografierst oder scannst es. Das ist gut, wenn du lieber auf Papier schreibst. Hier zeichnest du direkt auf dem Bildschirm und siehst sofort, wie der Buchstabe im Text wirkt. Drucker und Scanner brauchst du nicht. Mit der Maus wird die Schrift allerdings wackliger als mit einem Stift.',
      ] },
      { h: 'Tipps fürs Zeichnen', body: [
        { ul: [
          'Schreib so schnell wie sonst. Schönschrift sieht später fremd aus.',
          'Achte auf die Grundlinie, vor allem bei g, j, p, q und y.',
          'Prüf mit „Zwölf Boxkämpfer jagen Viktor quer über den großen Sylter Deich.“ Fällt ein Zeichen auf, zeichnest du nur dieses neu.',
          'Lade ab und zu mit „Schrift sichern“ eine Kopie deiner Buchstaben herunter.',
        ] },
      ] },
      { h: 'Wo du deine Schrift benutzen kannst', body: [
        'Deine Schrift liegt in deinem Konto und ist auf jedem angemeldeten Gerät da. Die App läuft im Browser, lässt sich installieren und geht nach der ersten Anmeldung auch offline. In Word fügst du die Schrift als Bild ein, zum Beispiel durchsichtig ohne Papier.',
        'Benutze nur deine eigene Handschrift. Sie ist nicht dafür gedacht, sich für jemand anderen auszugeben.',
        'Weiter geht es mit [Lernzetteln](/lernzettel), [GoodNotes](/goodnotes) oder [Text aus ChatGPT](/chatgpt).',
      ] },
    ],
    faq: [
      ['Kann ich meine Handschrift in Word installieren?', 'Nein, eine Schriftdatei gibt es nicht. Du kannst die geschriebene Seite aber als Bild einfügen.'],
      ['Kann ich es ohne Konto ausprobieren?', 'Ja, mit der Vorschau oben. Sie nutzt eine Beispielschrift. Für deine eigene brauchst du ein kostenloses Konto.'],
      ['Wie lange dauert das Zeichnen?', 'Der Schnelltest etwa drei Minuten. Für alle Zeichen brauchst du länger, du musst aber nicht alles auf einmal machen.'],
    ],
  },
  {
    path: '/handschrift-generator', lang: 'de', pair: null, group: 'weg', nav: 'Handschrift-Generator', stand: '2026-12-26',
    title: 'Handschrift Generator mit deiner eigenen Schrift – kostenlos',
    description: 'Text tippen, Handschrift bekommen: erst mit Beispielschrift ohne Konto, dann mit deinen eigenen Buchstaben. Als PDF, Bild oder GoodNotes-Datei.',
    h1: 'Handschrift-Generator mit *deiner* Schrift',
    lead: 'Tipp etwas ein und schau, wie es von Hand aussieht. Ohne Konto, direkt hier.',
    demo: { paper: 'liniert', text: 'Liebe Oma,\ndanke für das Paket!\nDie Kekse sind schon weg.' },
    sections: [
      { h: 'Was die Vorschau zeigt und was nicht', body: [
        'Die Vorschau schreibt mit einer Beispielschrift. Sie zeigt dir Papier, Zeilen und Unordentlichkeit, aber nicht deine Hand. Deine eigene Schrift entsteht, wenn du in der App deine Buchstaben zeichnest. Zum Testen reichen 14.',
      ] },
      { h: 'Fertige Schrift oder eigene Schrift?', body: [
        'Viele Generatoren bieten eine Liste fertiger Handschriften. Das geht schneller, weil du nichts zeichnen musst. Dafür schreibt jeder, der dieselbe Schrift wählt, genau gleich.',
        'Hier ist es umgekehrt: Du brauchst einmal etwas Zeit fürs Zeichnen, danach sieht jeder Text nach dir aus. Fertige Schriften zur Auswahl hat die App nicht. Brauchst du nur schnell einen Zettel in irgendeiner Handschrift, ist ein Generator mit fertigen Schriften die bessere Wahl. Welche es gibt, steht im [Vergleich](/vergleich).',
      ] },
      { h: 'Was du einstellen kannst', body: [
        { ul: [
          'Papier: liniert, kariert, gepunktet, leer oder Cornell, in verschiedenen Größen.',
          'Stift: Farbe und Strichstärke, Kugelschreiber oder Füller.',
          'Unordentlichkeit: von ordentlich bis eilig. „Neu würfeln“ schreibt alles noch einmal ein bisschen anders.',
          'Form: Fließtext, Notizen mit Überschriften, Tabelle, Mindmap oder Zeitstrahl.',
        ] },
      ] },
      { h: 'So kommt der Text aufs Papier', body: [
        { ol: [
          'Tippen, einfügen oder aus Word, PDF oder einem Foto laden.',
          'Vorschau ansehen und Einstellungen ändern.',
          'Als PDF drucken, als Bild verschicken oder als GoodNotes-Datei öffnen, in der du jeden Strich radieren kannst.',
        ] },
        'Für einen Brief nimmst du leeres oder liniertes Papier und druckst das PDF in Originalgröße. Ein durchsichtiges Bild ohne Papier legst du auf eine Karte, die du schon gestaltet hast.',
      ] },
      { h: 'Grenzen', body: [
        'Aus der Nähe merkt man einem Ausdruck an, dass er gedruckt ist: Kein Stift hat sich ins Papier gedrückt. Fehlt dir ein Buchstabe, bleibt an der Stelle eine Lücke, die App zeigt dir dann, was du noch zeichnen musst. Und bitte nur die eigene Schrift: Die Handschrift oder Unterschrift anderer Leute nachzumachen ist in den Nutzungsbedingungen verboten.',
        'Weiter: [eigene Handschrift als Schriftart](/eigene-handschrift), [Schreibschrift](/schreibschrift) oder [Text aus ChatGPT](/chatgpt).',
      ] },
    ],
    faq: [
      ['Kostet der Generator etwas?', 'Nein. Es gibt derzeit kein Seitenlimit und kein Wasserzeichen. Für deine eigene Schrift und den Export brauchst du ein kostenloses Konto.'],
      ['Muss ich etwas installieren?', 'Nein, alles läuft im Browser. Du kannst die Seite aber auf den Home-Bildschirm legen, dann startet sie wie eine App.'],
      ['Was passiert mit meinem Text?', 'Was du in der Vorschau tippst, bleibt in deinem Browser. Genaues steht in der [Datenschutzerklärung](/datenschutz.html).'],
    ],
  },
  {
    path: '/schreibschrift', lang: 'de', pair: null, group: 'weg', nav: 'Schreibschrift', stand: '2026-12-26',
    title: 'Text in Schreibschrift umwandeln, mit deinen Buchstaben',
    description: 'Getippten Text in Schreibschrift umwandeln: Du zeichnest die Buchstaben mit An- und Abstrich, die App verbindet sie zu Wörtern. Kostenlos im Browser.',
    h1: 'Text in *Schreibschrift* umwandeln',
    lead: 'Du zeichnest einzelne Buchstaben. Die App verbindet sie zu ganzen Wörtern.',
    demo: { paper: 'liniert', text: 'So sieht getippter Text auf\nliniertem Papier aus.' },
    sections: [
      { h: 'Vorweg: Die Vorschau zeigt Druckschrift', body: [
        'Unsere Beispielschrift ist eine Druckschrift, deshalb siehst du oben keine verbundenen Buchstaben. Die gibt es, sobald du in der App deine eigene Schreibschrift gezeichnet hast.',
      ] },
      { h: 'So legst du deine Schreibschrift an', body: [
        { ol: [
          'Leg ein kostenloses Konto an und öffne „Meine Schrift“.',
          'Stell oben auf „Schreibschrift“.',
          'Zeichne jeden Buchstaben mit Anstrich und Abstrich, also so, wie er mitten im Wort steht.',
          'Wechsle zu „Schreiben“ und wähle als Schriftart „Schreibschrift“.',
        ] },
        'Du kannst Druckschrift und Schreibschrift nebeneinander anlegen und bei jedem Text neu entscheiden. Ziffern und Satzzeichen nimmt die App aus deiner Druckschrift.',
      ] },
      { h: 'Damit die Verbindungen gut aussehen', body: [
        { ul: [
          'Lass den Abstrich etwa dort enden, wo der nächste Buchstabe anfängt, meist knapp über der Grundlinie.',
          'Schreib vorher ein Wort wie „minimum“ auf Papier. Daran siehst du, wie deine Verbindungen laufen.',
          'Zeichne mehrere Varianten, besonders von e, n und r. Sie kommen oft vor.',
          'Prüf schwierige Paare: „br“, „ov“, „wi“. Bei b, o, v und w sitzt der Übergang oben statt unten.',
        ] },
      ] },
      { h: 'Nicht dasselbe wie „Schreibschrift zum Kopieren“', body: [
        'Manche Seiten machen aus Text besondere Zeichen wie 𝓗𝓪𝓵𝓵𝓸, die man in ein Profil oder eine Nachricht kopiert. Das sind Unicode-Zeichen: Umlaute fehlen meist, und Vorleseprogramme kommen damit schlecht zurecht.',
        'Hier entsteht kein kopierbarer Text, sondern eine geschriebene Seite: ein PDF zum Drucken, ein Bild oder eine GoodNotes-Datei mit Strichen, die du radieren kannst.',
      ] },
      { h: 'Wofür das praktisch ist', body: [
        'Für Karten und Briefe, für Merksätze im Heft oder für Lernzettel, die zu deinen Mitschriften passen sollen. Wenn du Schreibschrift erst lernst oder übst, ersetzt die App das Üben nicht. Dafür brauchst du Stift und Papier.',
        'Passend dazu: [Handschrift als Schriftart](/eigene-handschrift), [Lernzettel](/lernzettel) und [GoodNotes](/goodnotes).',
      ] },
    ],
    faq: [
      ['Muss ich alle Buchstaben zeichnen?', 'Nur die, die in deinem Text vorkommen. Fehlende Zeichen zeigt dir die App an.'],
      ['Gibt es Sütterlin oder Lateinische Ausgangsschrift zur Auswahl?', 'Nein, fertige Schriften gibt es nicht. Du kannst aber jede Schrift zeichnen, die du beherrschst.'],
      ['Ist das kostenlos?', 'Ja. Für die eigene Schrift und den Export brauchst du ein kostenloses Konto.'],
    ],
  },
  {
    path: '/abi-lernzettel', lang: 'de', pair: null, group: 'form', nav: 'Abi-Lernzettel', stand: '2026-12-26',
    title: 'Abi-Lernzettel: leere Gliederungen für sechs Fächer',
    description: 'Leere Gliederungen für Abi-Lernzettel in Geschichte, Bio, Deutsch, Mathe, Englisch und Politik. Antippen, ausfüllen, in deiner Handschrift speichern.',
    h1: 'Abi-Lernzettel, die *du* füllst',
    lead: 'Sechs leere Gliederungen. Antippen öffnet sie in der App, den Inhalt schreibst du.',
    demo: { paper: 'liniert', text: '# Weimarer Republik\n- Zeitraum: 1918 bis 1933\n- Auslöser: Novemberrevolution\n> Merke: erste Demokratie' },
    sections: [
      { h: 'So benutzt du die Gliederungen', body: [
        'Tipp unter einer Gliederung auf den Knopf. Sie steht dann als Text in der App, und zwar in der Form „Notizen“. Füll die Stichpunkte aus dem Kopf aus, bevor du ins Buch schaust. Die Lücken zeigen dir, was du noch wiederholen musst.',
        'Welche Themen drankommen, steht in den Vorgaben deines Bundeslandes. Die Gliederungen hier sind Vorschläge, keine Themenliste.',
      ] },
      { h: 'Gliederungen nach Fach', id: 'faecher', body: [
        { vorlage: { name: 'Geschichte', form: 'notizen', text: '# Epoche:\n- Zeitraum:\n- Auslöser:\n- Verlauf:\n- Folgen:\n- Wichtige Personen:\n> Deutung und Gegenposition:' } },
        { vorlage: { name: 'Biologie', form: 'notizen', text: '# Vorgang:\n- Ort in der Zelle oder im Körper:\n- Ausgangsstoffe:\n- Ablauf in Schritten:\n- Ergebnis:\n- Was passiert bei einer Störung:\n> Fachbegriffe:' } },
        { vorlage: { name: 'Deutsch', form: 'notizen', text: '# Werk:\n- Autor und Jahr:\n- Epoche und Merkmale:\n- Handlung in drei Sätzen:\n- Figuren und Beziehungen:\n- Sprache und Form:\n> Deutungsansatz mit Textstelle:' } },
        { vorlage: { name: 'Mathe', form: 'notizen', text: '# Thema:\n- Wann brauche ich das:\n- Formel:\n- Rechenweg in Schritten:\n- Beispiel mit Zahlen:\n> Typischer Fehler:' } },
        { vorlage: { name: 'Englisch', form: 'notizen', text: '# Topic:\n- Key facts:\n- Arguments for:\n- Arguments against:\n- Useful vocabulary:\n> My position:' } },
        { vorlage: { name: 'Politik', form: 'notizen', text: '# Streitfrage:\n- Beteiligte und Interessen:\n- Argumente dafür:\n- Argumente dagegen:\n- Rechtliche Grundlage:\n> Mein Urteil und Kriterium:' } },
      ] },
      { h: 'Ein Plan, der realistisch bleibt', body: [
        { ul: [
          'Pro Thema ein Zettel, höchstens eine Seite. Passt es nicht, teil das Thema.',
          'Am Tag danach: Zettel weglegen, Überschriften aufsagen, dann vergleichen.',
          'Eine Woche später nur noch das, was gefehlt hat.',
          'Mit Cornell-Papier kommt links die Frage hin, rechts die Antwort.',
        ] },
      ] },
      { h: 'Was die App nicht macht', body: [
        'Sie kennt deinen Stoff nicht und prüft keine Fakten. Und ehrlich: Einen Zettel selbst von Hand zu schreiben hilft vielen beim Merken. Tippen lohnt sich, wenn du viel umstellst, verbesserst oder den Zettel mehrfach brauchst.',
        'Mehr dazu: [Lernzettel gestalten](/lernzettel), [Formeln schreiben](/mathe) und [Mindmap](/mindmap).',
      ] },
    ],
    faq: [
      ['Brauche ich ein Konto, um eine Gliederung zu öffnen?', 'Ansehen kannst du sie ohne Konto. Für deine eigene Schrift und zum Speichern als Datei brauchst du ein kostenloses.'],
      ['Gibt es fertige Lernzettel zum Herunterladen?', 'Nein, mit Absicht. Das Ausfüllen ist der Teil, bei dem du lernst.'],
      ['Überschreibt der Link meinen Text in der App?', 'Er ersetzt den aktuellen Text im Feld. Direkt danach kannst du ihn zurückholen.'],
    ],
  },
  {
    path: '/vergleich', lang: 'de', pair: null, group: 'info', nav: 'Apps im Vergleich', stand: '2026-12-26',
    title: 'Text in Handschrift: 6 Werkzeuge im Vergleich | Handschrift',
    description: 'Calligraphr, Conwrite, TypedHand, Schriftify, handschrift-app.de und wir: was die Werkzeuge können und kosten. Mit Quellen, Stand Dezember 2026.',
    h1: 'Welches Werkzeug passt zu *dir*?',
    lead: 'Sechs Wege von getipptem Text zu Handschrift. Einer davon ist unserer, das solltest du beim Lesen wissen.',
    demo: { paper: 'kariert', text: 'Pro und Contra:\n- was brauche ich?\n- was kostet es?\n- was fehlt?' },
    sections: [
      { h: 'Überblick', body: [
        'Stand: 25. Dezember 2026. Alle Angaben stammen von den Seiten der Anbieter. Getestet haben wir die anderen Werkzeuge nicht. Preise ändern sich, schau vor dem Kauf dort nach.',
        { label: 'Vergleich der Werkzeuge, seitlich schiebbar', table: [
          ['Werkzeug', 'Handschrift', 'Ergebnis', 'Gratis', 'Bezahlt'],
          ['deinehandschrift.com (wir)', 'eigene, im Browser gezeichnet', 'PDF, Bild, radierbare GoodNotes-Datei', 'alles, derzeit ohne Seitenlimit', 'gibt es nicht'],
          ['[TypedHand](https://typedhand.com/de)', 'eigene, über eine Vorlage auf Tablet oder Papier', 'PDF, radierbar in GoodNotes', '3 Exporte im Monat, je 1 Seite, kleines Wasserzeichen', '2,99 € oder 5,99 € im Monat'],
          ['[handschrift-app.de](https://handschrift-app.de/)', '9 fertige oder eigene', 'PDF, PNG, radierbar in GoodNotes', 'laut Seite gerade alles', 'Preisliste: 1,99 € pro Woche, 2,99 € im Monat, 29,99 € einmalig'],
          ['[Conwrite](https://apps.apple.com/us/app/conwrite-text-to-handwriting/id1585355403)', 'eigene oder fertige', 'Dokumente in der App, Export', 'Laden kostenlos', 'In-App-Käufe, im US-Store z. B. 44,99 $ einmalig'],
          ['[Calligraphr](https://www.calligraphr.com/en/pricing/)', 'eigene', 'Schriftdatei (TTF, OTF)', '75 Zeichen, 2 Varianten je Zeichen', '10 $ für einen Monat oder 6 $ im Monat bei 6 Monaten'],
          ['[Schriftify](https://schriftify.com/)', 'fertige, eigene zum Hochladen in Pro', 'PDF', '500 Zeichen, 3 PDFs am Tag, Wasserzeichen', '2,99 € oder 5,99 € im Monat'],
        ] },
      ] },
      { h: 'Was wofür gut ist', body: [
        { ul: [
          'Du willst deine Schrift in Word oder Canva benutzen: Nimm Calligraphr. Dort bekommst du eine echte Schriftdatei, bei uns nicht.',
          'Du willst sofort loslegen, ohne etwas zu zeichnen: Nimm ein Werkzeug mit fertigen Schriften, etwa handschrift-app.de, Schriftify oder Conwrite.',
          'Du willst eine App aus dem App Store für iPhone, iPad und Mac: Conwrite. Es braucht iOS 26 oder neuer.',
          'Du schreibst lieber mit Stift auf Papier: TypedHand liest eine ausgefüllte Vorlage vom Foto ein.',
          'Du willst Arbeitsblätter ausfüllen, Mindmaps zeichnen oder direkt im Chat schreiben: Das kann unsere App.',
        ] },
      ] },
      { h: 'Was bei uns fehlt', body: [
        'Es gibt keine Schriftdatei, keine fertigen Schriften zur Auswahl und keine App im App Store. Für die eigene Schrift brauchst du ein Konto. Das Zeichnen aller 102 Zeichen kostet Zeit, auch wenn 14 zum Testen reichen. Und hinter der Seite steht kein großes Unternehmen, sondern eine einzelne Person.',
        'Mehr über unseren Weg: [eigene Handschrift](/eigene-handschrift), [Export nach GoodNotes](/goodnotes) und [Arbeitsblatt](/arbeitsblatt).',
      ] },
      { h: 'Etwas stimmt nicht?', body: [
        'Bist du Anbieter oder ist dir ein Fehler aufgefallen, [schreib uns](/kontakt.html). Wir korrigieren falsche Angaben. Alle genannten Namen gehören ihren Inhabern. Wir sind mit keinem der anderen Anbieter verbunden und bekommen kein Geld für die Links.',
      ] },
    ],
    faq: [
      ['Welches Werkzeug ist das beste?', 'Das hängt davon ab, was du brauchst: Schriftdatei, fertige Schrift oder eigene Schrift auf fertigen Seiten. Eine Rangliste machen wir nicht, weil wir selbst dabei sind.'],
      ['Warum ist eure App kostenlos?', 'Sie wird derzeit ohne Bezahlangebot betrieben. Kommt einmal etwas Kostenpflichtiges dazu, siehst du den Preis vorher und musst ausdrücklich zustimmen.'],
      ['Kann ich meine Schrift später mitnehmen?', 'Deine Buchstaben kannst du in der App als Datei sichern. Andere Programme lesen dieses Format nicht.'],
    ],
  },
  {
    path: '/wenn-schreiben-schwerfaellt', lang: 'de', pair: null, group: 'info', nav: 'Wenn Schreiben schwerfällt', stand: '2026-12-26',
    title: 'Wenn Schreiben schwerfällt: tippen in deiner Handschrift',
    description: 'Tippen geht, von Hand schreiben strengt an? So nutzt du die App für Notizen in deiner eigenen Schrift, und wo sie an Grenzen kommt.',
    h1: 'Wenn Schreiben *schwerfällt*',
    lead: 'Manche tippen leichter, als sie schreiben. Mit der App sehen getippte Notizen trotzdem nach dir aus.',
    demo: { paper: 'liniert', text: 'Heute in Erdkunde:\n- Vulkane haben eine Kammer\n- darin sammelt sich Magma' },
    sections: [
      { h: 'Was die App leisten kann', body: [
        'Lange von Hand zu schreiben ist für manche anstrengend, zum Beispiel weil die Hand schmerzt, schnell müde wird oder die Buchstaben unleserlich werden. Die App nimmt dir das Schreiben langer Texte ab: Du tippst oder diktierst mit der Tastatur deines Geräts, und auf dem Blatt steht deine Schrift.',
        'Sie ist ein Schreibwerkzeug, keine Therapie und kein Übungsprogramm. Sie verbessert weder Motorik noch Rechtschreibung und stellt nichts fest. Wenn Schreiben wehtut oder dauerhaft Mühe macht, sprich mit Ärztin oder Arzt, Ergotherapie oder deiner Schule.',
      ] },
      { h: 'Die Buchstaben in kleinen Portionen anlegen', body: [
        'Am Anfang musst du deine Buchstaben einmal zeichnen. So wird es leichter:',
        { ul: [
          'Beginne mit den 14 Buchstaben des Schnelltests. Danach siehst du schon einen Satz.',
          'Mach Pausen. Was du gezeichnet hast, bleibt gespeichert, du machst später weiter.',
          'Nimm, was am besten geht: Stift, Finger oder Maus. Das Feld ist groß.',
          'Misslingt ein Buchstabe, zeichnest du nur diesen neu.',
        ] },
        'Die Buchstaben sollten von dir selbst kommen. Es muss nicht schön sein.',
      ] },
      { h: 'Besser lesbar machen', body: [
        'Stell die Unordentlichkeit niedrig ein und wähle größere Zeilenabstände. Überschriften und Kästen gliedern den Text, dazu reichen `#` und `>` am Zeilenanfang. Als [Mindmap](/mindmap) oder Tabelle kommst du mit wenigen Wörtern aus.',
      ] },
      { h: 'In der Schule vorher absprechen', body: [
        'Ob du Aufgaben getippt abgeben darfst, entscheidet deine Schule. Für Klassenarbeiten und Prüfungen gelten eigene Regeln, und sie unterscheiden sich je nach Bundesland. Frag deine Klassenleitung oder die Beratung an deiner Schule nach einem Nachteilsausgleich. Sag dabei offen, dass du tippst und die App den Text in deine Schrift setzt.',
        'Lehrkräften hilft vielleicht unsere Seite [für Lehrkräfte](/lehrkraefte).',
      ] },
      { h: 'Was noch hakt', body: [
        'Zeichenfeld und Vorschau brauchen Sehen und Zeigen. Ganz ohne Zeichnen geht es nicht, denn fertige Schriften bietet die App nicht an. Stört dich etwas bei der Bedienung, [schreib uns](/kontakt.html). Solche Hinweise sind wertvoll.',
        'Weiter: [Schrift anlegen](/eigene-handschrift) und [Lernzettel schreiben](/lernzettel).',
      ] },
    ],
    faq: [
      ['Hilft die App bei LRS?', 'Sie korrigiert keine Rechtschreibung und fördert sie nicht. Sie schreibt genau das, was du tippst, auch Fehler.'],
      ['Kann ich diktieren?', 'Ja, wenn dein Gerät eine Diktierfunktion auf der Tastatur hat. Der Text landet dann im Textfeld wie getippt.'],
      ['Kostet das etwas?', 'Nein. Du brauchst nur ein kostenloses Konto. Unter 18 müssen deine Eltern einverstanden sein.'],
    ],
  },
  {
    path: '/lehrkraefte', lang: 'de', pair: null, group: 'info', nav: 'Für Lehrkräfte', stand: '2026-12-26',
    title: 'Für Lehrkräfte: was die App kann und wofür nicht',
    description: 'Was deinehandschrift.com kann, wofür die App nicht gedacht ist und wie du damit im Unterricht umgehst. Offen erklärt, mit Kontakt.',
    h1: 'Für *Lehrkräfte*',
    lead: 'Hier steht offen, was die App kann, wofür sie nicht gedacht ist und wie Sie uns erreichen.',
    demo: { paper: 'kariert', text: 'Hausaufgabe bis Montag:\n- Buch S. 42, Nr. 3\n- Rechenweg aufschreiben' },
    sections: [
      { h: 'Was die App kann', body: [
        'Nutzerinnen und Nutzer zeichnen ihre Buchstaben einmal selbst. Danach setzt die App getippten Text mit diesen Buchstaben auf liniertes oder kariertes Papier, auch Formeln, Tabellen und Mindmaps. Sie kann Antworten in ein Arbeitsblatt eintragen. Der Text kann aus einem Chat wie ChatGPT kommen. Das Ergebnis ist ein PDF, ein Bild oder eine Datei für GoodNotes.',
        'Die App erfindet keine Inhalte und löst keine Aufgaben. Aber sie sieht einem Text auch nicht an, woher er stammt.',
      ] },
      { h: 'Wofür sie gedacht ist', body: [
        { ul: [
          'eigene Lernzettel, Übersichten und Formelsammlungen',
          'Reinschriften selbst erarbeiteter Lösungen',
          'Karten, Briefe und persönliche Notizen',
          'Notizen von Menschen, denen das Schreiben von Hand [schwerfällt](/wenn-schreiben-schwerfaellt), in Absprache mit der Schule',
        ] },
      ] },
      { h: 'Wofür sie nicht gedacht ist', body: [
        'Nicht für Aufgaben, die ausdrücklich von Hand geschrieben werden sollen. Nicht für Prüfungen. Nicht, um fremde Texte als eigene Arbeit auszugeben, und nicht, um die Schrift oder Unterschrift anderer nachzumachen. Täuschung und Fälschung mit fremder Handschrift verbieten unsere [Nutzungsbedingungen](/agb.html). Für Abgaben gelten die Regeln der Schule.',
        'Verhindern können wir Missbrauch technisch nicht. Das wäre ein leeres Versprechen.',
      ] },
      { h: 'Was im Unterricht hilft', body: [
        { ul: [
          'Klar sagen, wann Handschrift Teil der Aufgabe ist und wann nur das Ergebnis zählt.',
          'Zwischenschritte sehen wollen: Entwurf, Stichpunkte, verworfene Ideen.',
          'Kurz nachfragen: Wer den Zettel selbst erarbeitet hat, kann ihn erklären.',
          'Schrift allein ist kein Beleg für eigene Arbeit. Umgekehrt ist gleichmäßige Schrift kein Beweis für eine App.',
        ] },
      ] },
      { h: 'Für eigene Materialien', body: [
        'Sie können Tafelbilder, Beispielhefte oder Rückmeldungen in Ihrer eigenen Schrift erstellen. Bitte laden Sie dabei keine Namen, Noten oder Arbeiten von Schülerinnen und Schülern hoch.',
        'Als Pflichtwerkzeug für eine Klasse ist die App nicht eingerichtet: Es gibt keine Klassenkonten und keine Verwaltung für Schulen. Wer unter 18 ist, braucht die Einwilligung der Eltern. Welche Daten verarbeitet werden, steht in der [Datenschutzerklärung](/datenschutz.html).',
      ] },
      { h: 'Kontakt', body: [
        'Fragen, Kritik oder ein konkreter Vorfall? [Schreiben Sie uns](/kontakt.html). Auskünfte über einzelne Konten können wir aus Datenschutzgründen nicht einfach herausgeben.',
      ] },
    ],
    faq: [
      ['Kann ich erkennen, ob ein Text mit der App geschrieben wurde?', 'Nicht zuverlässig. Wiederkehrende gleiche Buchstaben können ein Hinweis sein, beweisen aber nichts.'],
      ['Merkt die App, dass ein Text aus ChatGPT stammt?', 'Nein, sie prüft die Herkunft nicht.'],
      ['Kostet die App etwas?', 'Nein, sie ist derzeit kostenlos und zeigt keine Werbung.'],
    ],
  },

  {
    path: '/en/', lang: 'en', pair: '/', group: 'weg', stand: '2026-12-26', nav: 'Overview',
    title: 'Text to Handwriting in Your Own Handwriting – Free',
    description: 'Turn typed text into your own handwriting. Draw your letters, then export PNG, PDF or erasable GoodNotes files. Free, in the browser.',
    h1: 'Your text in *your* handwriting',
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
        'Limits: you do not get a font file for other programs (more on that under [your handwriting as a font](/en/handwriting-font)), and the result is only as good as the letters you draw. It is meant for your own notes and clean copies, not for passing off work as handwritten by someone else.',
      ] },
    ],
    faq: [
      ['Can I try it without an account?', 'Yes, with the preview above. It uses a sample handwriting, not yours. Your own handwriting needs a free account.'],
      ['Is it really free?', 'Yes, and there is currently no page limit.'],
      ['Do I need an iPad?', 'No. A computer with a mouse works too, though a pencil usually looks more natural.'],
    ],
  },
  {
    path: '/en/study-notes', lang: 'en', pair: '/lernzettel', group: 'form', stand: '2026-12-26', nav: 'Study notes',
    title: 'Handwritten Study Notes from Typed Text | Handschrift',
    description: 'Type your material and get study notes in your own handwriting, with headings, bullets, boxes and tables. Free, in the browser.',
    h1: 'Study notes in your *own* hand',
    lead: 'You type the material. The app writes it with your letters, laid out like a notebook page.',
    demo: { paper: 'liniert', text: '# Photosynthesis\n- happens in the chloroplasts\n- needs light, water and CO2\n> Result: sugar and oxygen' },
    sections: [
      { h: 'From text to a study sheet', body: [
        { ol: [
          'Draw your letters. 14 of them are enough for a first test.',
          'Type or paste your material and choose the form “Notes”.',
          'Pick lined, grid, dotted, blank or Cornell paper.',
          'Save it as PDF, image or GoodNotes file.',
        ] },
      ] },
      { h: 'An example to copy', body: [
        'A few characters at the start of a line set the structure:',
        { pre: '# French Revolution\n- 1789: storming of the Bastille\n  - causes: hunger and debt\n> Remember: liberty, equality, fraternity\n\n| Estate | Who |\n| First | clergy |\n| Second | nobility |\n| Third | everyone else |' },
        '`#` makes a heading, `-` a bullet, `>` a box. Lines with `|` become a table. Put `$$` before and after a formula.',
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
    path: '/en/chatgpt', lang: 'en', pair: '/chatgpt', group: 'weg', stand: '2026-12-29', nav: 'ChatGPT',
    title: 'ChatGPT Text in Your Own Handwriting | Handschrift',
    description: 'ChatGPT answers in your own handwriting: copy and paste, or let it write right in the chat. Picture guide for iPad and computer.',
    h1: 'ChatGPT in your *handwriting*',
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
        'You connect the app to ChatGPT or Claude once. After that, answers appear in the chat in your handwriting. Below them you save a GoodNotes file (real ink that you can erase and move), a PDF or a picture. Pictures work too: write “with a picture of a volcano” or tap “Add a picture”.',
        { bilder: [
          ['adresse', 'Get your address', 'In the app, tap “Account”, then “Connect to ChatGPT”. Copy your address.'],
          ['hinzufuegen', 'Add it to the chat', 'ChatGPT: chatgpt.com/plugins, plus button, “Add custom MCP server”. Claude: Settings, Connectors.'],
          ['imchat', 'Ask', '“Write me study notes on volcanoes in my handwriting.”'],
        ] },
        '[Get your address in the app](/?lang=en&verbinden)',
        'Whether you can add an address depends on your plan. No plus button? Use copy and paste.',
        'Age: according to [OpenAI](https://openai.com/policies/eu-terms-of-use/), you must be at least 13 to use ChatGPT, and under 18 you need a parent’s permission. Claude is for adults of 18 and over, says [Anthropic](https://www.anthropic.com/legal/consumer-terms). Copy and paste works with any text, without either account.',
        'Your text passes through our server for this and is not stored there. A copy of your handwriting stays there until you delete the connection.',
      ] },
      { h: 'Fill in worksheets in the chat', id: 'worksheet', body: [
        'Send ChatGPT or Claude your worksheet (photo, screenshot or PDF, several at once are fine) and write “Fill this in”. The answers appear on the sheet in your handwriting.',
        { ol: [
          'Connect the app with your own address (see above).',
          'Send the sheet. In Claude, choose it once more in the card.',
          'The AI checks the filled sheet itself and corrects it.',
          'Tap an answer to change or move it, then save.',
        ] },
        'Not working in ChatGPT? Refresh the connection once: chatgpt.com in the browser, Settings, Plugins, our app, “Refresh”. Then start a new chat.',
        'Read it before you hand it in. We delete it after an hour.',
      ] },
      { h: 'Ready prompt', id: 'prompt', body: [
        'Copy this and add your topic at the end.',
        { pre: 'Write short study notes on the topic below.\nUse only these formats:\n"# " for headings\n"- " for bullet points\ntables like | column | column |\n$$ formula $$ for formulas\nNo bold text, no emojis, no introduction, no closing line.\n\nTopic: ' },
      ] },
      { h: 'With a shortcut: copy, tap once', id: 'shortcut', body: [
        'Your iPad needs the Shortcuts app. It takes two actions:',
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
      ['Do I need a paid ChatGPT plan?', 'Not for copying. Whether the connection in the chat works on your plan is up to OpenAI.'],
      ['My school iPad has no Shortcuts app. What now?', 'Use copy and paste, all you need is the browser. The connection in the chat also works without Shortcuts.'],
      ['Do formulas come out right?', 'Fractions and roots are written as real fractions and roots. Still check long formulas.'],
      ['Do I need an account?', 'For your own handwriting and export, yes. It is free.'],
    ],
  },
  {
    path: '/en/goodnotes', lang: 'en', pair: '/goodnotes', group: 'weg', stand: '2026-12-26', nav: 'GoodNotes',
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
        'The erasable file is made for GoodNotes. For other apps, use PDF or PNG. GoodNotes keeps changing, so try one page first after a big update. We are not part of Goodnotes and do not work with them.',
        'Related: [how to set up your handwriting](/en/handwriting-font), [study notes](/en/study-notes) and [worksheets](/en/worksheet).',
      ] },
    ],
    faq: [
      ['Can I really erase the text?', 'Yes, with the GoodNotes export. Not with PDF or PNG.'],
      ['Do I need an Apple Pencil?', 'No. You can draw with a mouse too.'],
      ['Is there a page limit?', 'Not at the moment. The app is free; export needs an account.'],
    ],
  },
  {
    path: '/en/math', lang: 'en', pair: '/mathe', group: 'form', stand: '2026-12-26', nav: 'Maths',
    title: 'Maths in Handwriting: Fractions and Roots | Handschrift',
    description: 'Type formulas or paste them from ChatGPT and get them in your own handwriting, with real fractions and roots on grid paper. Free.',
    h1: 'Maths in your *handwriting*',
    lead: 'Fractions with a bar, roots with a roof, exponents up top. On grid paper.',
    demo: { paper: 'kariert', text: 'Fractions:\n$$ \\frac{1}{2} + \\frac{1}{4} = \\frac{3}{4} $$\n$$ \\sqrt{16} = 4 $$' },
    sections: [
      { h: 'How to type formulas', body: [
        'Put two dollar signs before and after a formula and it is centred on its own line. It is the notation ChatGPT usually uses (LaTeX).',
        { pre: '$$ \\frac{a}{b} \\cdot \\frac{c}{d} = \\frac{a \\cdot c}{b \\cdot d} $$\n$$ \\sqrt{25} = 5 $$\nA = a^2\nH_2O' },
        '`\\frac{1}{2}` becomes a fraction, `\\sqrt{16}` a root, `x^2` an exponent and `H_2O` a subscript.',
      ] },
      { h: 'Build a formula sheet', body: [
        { ol: [
          'Draw your letters, digits and operators.',
          'Choose the form “Notes” and grid paper.',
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
    path: '/en/worksheet', lang: 'en', pair: '/arbeitsblatt', group: 'form', stand: '2026-12-28', nav: 'Worksheets',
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
          'Even quicker: [fill in a worksheet right in ChatGPT or Claude](/en/chatgpt#worksheet).',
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
  {
    path: '/en/handwriting-font', lang: 'en', pair: '/eigene-handschrift', group: 'weg', nav: 'Your handwriting as a font', stand: '2026-12-26',
    title: 'Use Your Own Handwriting as a Font – Free, No Template',
    description: 'Draw your letters in the browser and write typed text with them. No template to print, no scanning. What you get, and what you do not: no TTF file.',
    h1: 'Your handwriting, used like a *font*',
    lead: 'Draw each letter in the browser. After that, whatever you type is written with your letters.',
    demo: { paper: 'liniert', text: 'No template, no scanner.\nJust my own letters.' },
    sections: [
      { h: 'First things first: no font file', body: [
        'If you need a TTF or OTF file for Word, Canva or your operating system, this is the wrong tool. Our app does not create one. You need a font maker such as Calligraphr for that.',
        'What you get here is finished pages: you type in the app and save a PDF, an image or a GoodNotes file with strokes you can erase.',
      ] },
      { h: 'Why not simply a font?', body: [
        'A basic font has one shape per letter, so every e looks the same. The app stores several drawings of each letter and alternates them. It also varies position and size a little. You decide how messy that gets. Formulas, tables, boxes and mind maps are written in the same hand.',
        'The price for that: it only works inside the app.',
      ] },
      { h: 'Set it up without printing', body: [
        { ol: [
          'Create a free account and open “My handwriting”.',
          'Do the quick test: 14 letters, three times each, with Apple Pencil, a finger or a mouse.',
          'Look at the sample sentence. If you like it, draw the rest, 102 characters in all, in small groups.',
          'Switch to “Write” and type or paste your text.',
        ] },
        'Do you have your letters in GoodNotes already? You can also import a sheet you filled in there.',
      ] },
      { h: 'Print, cursive or both', body: [
        'You can keep a print and a cursive set side by side and choose for each text. In cursive, draw the letters with their entry and exit strokes, and the app joins them within a word. Digits and punctuation come from your print letters.',
      ] },
      { h: 'Tips for letters that look like you', body: [
        { ul: [
          'Write at your usual speed. Careful letters look strange later.',
          'Mind the baseline, especially for g, j, p, q and y.',
          'Redraw single letters whenever you like. The rest stays.',
          'Save a backup file from time to time.',
        ] },
        'Only use your own handwriting. Imitating someone else’s hand or signature without permission is not allowed.',
        'Related: [overview](/en/), [GoodNotes export](/en/goodnotes) and [study notes](/en/study-notes).',
      ] },
    ],
    faq: [
      ['Can I install my handwriting in Word?', 'No. There is no font file. You can place an exported image or a transparent PNG in Word instead.'],
      ['Is it free?', 'Yes. You need a free account, and there is currently no page limit.'],
      ['Does it have accents such as é or ñ?', 'No. German umlauts and ß are included, other accented letters are not.'],
    ],
  },
];

/** Feste Texte je Sprache */
export const UI = {
  de: {
    home: '/', overview: ['/', 'Handschrift'], app: '/#konto', cta: 'Jetzt mit meiner Schrift', ctaTitle: 'Mit deiner eigenen Schrift schreiben',
    ctaText: 'Kostenlos, im Browser. Konto anlegen, Buchstaben zeichnen, losschreiben.', faq: 'Häufige Fragen', more: 'Weitere Seiten', main: 'Hauptnavigation',
    foot: 'Rechtliches', skip: 'Zum Inhalt',
    noscript: 'Für die Vorschau braucht dein Browser JavaScript.', other: ['en', 'English', '/en/'],
    groups: [['form', 'Was du schreiben kannst'], ['weg', 'Schrift, ChatGPT, GoodNotes'], ['info', 'Gut zu wissen']],
    image: 'vorschau.png', imageAlt: 'Dein Text. In deiner Handschrift. Ein handgeschriebener Zettel, daneben der Stift Zack.',
    marks: 'Unabhängiges Projekt, nicht verbunden mit Goodnotes, OpenAI, Anthropic oder Apple. Alle Marken gehören ihren Inhabern.',
  },
  en: {
    home: '/en/', overview: ['/en/', 'Text to handwriting'], app: '/?lang=en#konto', cta: 'Use my own handwriting', ctaTitle: 'Write in your own handwriting',
    ctaText: 'Free, in your browser. Create an account, draw your letters, start writing.', faq: 'Questions', more: 'More pages', main: 'Main',
    foot: 'Legal', skip: 'Skip to content',
    noscript: 'The preview needs JavaScript.', other: ['de', 'Deutsch', '/?lang=de'],
    groups: [['form', 'What you can write'], ['weg', 'Handwriting, ChatGPT, GoodNotes']],
    image: 'vorschau-en.png', imageAlt: 'Your text. In your handwriting. A handwritten note next to Zack the pen.',
    marks: 'Independent project, not affiliated with Goodnotes, OpenAI, Anthropic or Apple. All trademarks belong to their owners.',
  },
};
