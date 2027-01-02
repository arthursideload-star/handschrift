# Maskottchen: Zack

Diese Datei ist die Figurenbibel. Wer Bilder, Texte, Videos oder Oberflächen mit dem Maskottchen macht, hält sich hieran, damit es überall gleich aussieht und klingt.

**Stand:** Zack ist in der Webseite und in der App eingebaut (siehe „Im Code“). Der Name „Zack“ ist weiter ein **Arbeitsname** (vorher „Stifti“) und noch nicht rechtlich geprüft. Die Entwürfe liegen in `img/maskottchen/`, die Ideen für Webseite und Video im Design-Canvas (siehe unten).

## Wer ist Zack?

Zack ist ein blauer Stift und die **Hauptfigur** von Handschrift. Er ist in jedem TikTok, im Rundgang und auf der Webseite. Er macht die Arbeit („Text rein, zack, Handschrift raus“) und hilft dabei.

- **Charakter:** selbstsicher, schnell, hilfsbereit, ein kleines bisschen frech.
- **Spricht:** kurz, in einfachen Sätzen, gern in Dreiersätzen. Kein Fachchinesisch, kein Marketing-Deutsch.
- **Typische Sätze:** „Zack, fertig.“ · „Gib mir den Text.“ · „Läuft.“
- **Soundwort:** „ZACK!“ (Einblendung im Video, Überschrift bei Erfolg).
- **Kleine Schwäche:** wird kurz nervös, wenn Gummi zuschaut.
- **Bewegung:** Er hat **keine Beine**. Er steht auf seiner Spitze, hüpft, flitzt im Zickzack und lässt eine blaue Zickzack-Spur zurück. Diese Spur ist sein Markenzeichen und dient als Fortschrittsbalken.

Warum „Zack“: Es beschreibt, was die App tut, steckt im Stift (zackige Spitze, Zackenkante, Zickzack-Spur), funktioniert als Soundwort und hat nur eine Silbe. Andere Vorschläge: Spitze, Krakel, Mine, Nib. **Noch offen:** Es wurde keine Markenprüfung gemacht. Bevor der Name groß eingesetzt wird, nach gleichnamigen Apps und Marken suchen.

### Name ändern

Der Name steht nur in Texten, nicht in den Bildern. Zum Umbenennen reichen: diese Datei, die Dateinamen `zack-*.svg` (Verweise im Code und im Canvas anpassen) und die Texte in der App.

## Aussehen

Flache Vektorfigur, `viewBox="0 0 240 240"`, ohne Verläufe, mit dunkler Kontur.

| Teil | Beschreibung |
| --- | --- |
| Körper | Blaue Walze mit Zackenkante unten, Schatten links, helle Glanzkante rechts |
| Spitze | Holzfarbener Kegel mit Graphitspitze, darauf steht Zack |
| Zwinge | Silbernes Band oben |
| Radierer | Rosa, leicht schief („Tolle“), **ohne Gesicht** |
| Gesicht | Auf der Walze: weiße Augen mit dunkler Pupille, meist halb geschlossene Lider, Brauen, schiefes Grinsen, rosa Wangen |
| Arme | Dunkle Linien mit weißen Handschuhen (Daumen hoch, Zeigen, offene Hand, Faust) |

### Farben

| Name | Hex | Verwendung |
| --- | --- | --- |
| Tinte | `#1d2433` | Kontur, Pupillen, Text |
| Zack-Blau | `#2b4acb` | Walze (identisch mit dem Blau der App) |
| Blau dunkel | `#2139a8` | Schattenseite |
| Blau hell | `#6f8af0` | Glanzkante |
| Rosa | `#f4a3a8` (Schatten `#e5868f`) | Radierer, Wangen |
| Holz | `#f1d3a8` (Schatten `#dfb985`) | Spitze, Holzspäne |
| Silber | `#d3d8e2` | Zwinge |
| Gelb | `#f5c542` | Akzent, Konfetti, Soundwort |
| Himmel | `#dfe6fb` | Flächen, Sprechblasen |
| Papier | `#f4f2ec` | Hintergrund |

Schrift: **Caveat** für Überschriften und alles „Handgeschriebene“, sonst die Systemschrift der App.

### Immer

- Dunkle Kontur (etwa 5 px bei 240 px Figurhöhe), auch im Video.
- Weiße Augen mit dunkler Pupille.
- Walze mit Zackenkante unten und Schatten links.
- Zickzack-Spur, wenn er sich bewegt.
- Weiße Handschuhe an jeder Hand.
- Er steht auf der Spitze, nie auf dem Radierer.

### Nie

- Keine Beine oder Füße.
- Keine Verläufe, Weichzeichner oder Glanzeffekte.
- Kein Gesicht auf dem Radierer.
- Kein Text auf dem Körper.
- Farben nicht ändern, auch nicht für Sondervarianten ohne Absprache.
- Kleiner als etwa 96 px nur den Kopf zeigen (Profilbild). Das Favicon bleibt das Logo (`icon.svg`).

## Posen und Gesichter

Alle Dateien liegen in `img/maskottchen/`. Dieselbe Körperform, nur Arme, Neigung und Gesicht wechseln.

| Datei | Pose | Einsatz |
| --- | --- | --- |
| `zack-hero.svg` | Daumen hoch, zwinkert | Grundpose: Startseite, Cover, Profilbild |
| `zack-dash.svg` | Flitzt mit Zickzack-Spur | Laden, Fortschritt, Intro, Übergänge |
| `zack-zeigen.svg` | Zeigt zur Seite | Rundgang, Erklärungen |
| `zack-staunen.svg` | Arme hoch, staunt | „Das ist meine Schrift?!“, 404 |
| `zack-winken.svg` | Winkt | Begrüßung, Anmeldung, Videobeginn |
| `zack-denken.svg` | Fragezeichen | Hilfe, Fehler |
| `zack-schlafen.svg` | Schläft (zZz) | Leerer Zustand, Warten |
| `zack-cool.svg` | Sonnenbrille, Arme verschränkt | Export fertig, Abspann |
| `zack-jubeln.svg` | Arme hoch, Konfetti | Erfolg |
| `zack-gaehnen.svg` | Arme hoch, gähnt | Aufwachen, Müdigkeit |
| `zack-spaehen.svg` | Hände an der Kante, nur der obere Teil | Versteckt sich, späht über den Bildschirmrand |

Gesichter als Ausschnitte (`zack-gesicht-<name>.svg`): `smirk` (Grundgesicht), `zwinkern`, `begeistert`, `staunen`, `konzentriert`, `muede`, `oops`, `cool`, `zunge`, `gaehnen`, `spaehen`, `benommen` (kurz nach dem Aufwachen).

Im Code (`js/zack-rig.js`) hat die Pose `zeigen` den Zeigearm einzeln (`ptr`, `ptrPivot`), damit Zack ihn auf jedes Ziel drehen kann (`zack.point(grad)`); in `zack-zeigen.svg` steht er waagerecht.

## Nebenfiguren

Nur auf der **Webseite und in der App**, **nie in TikToks**. Sie sind Zubehör, Zack bleibt die Hauptfigur und ist immer die größte Figur im Bild.

- **Karo** (`karo.svg`): ein Blatt Karopapier, „die Ordentliche“. Freundlich, ein bisschen perfektionistisch. Erscheint bei Arbeitsblatt, Papier, Hilfslinien.
- **Gummi** (`gummi.svg`): ein Radiergummi, „der Trockene“. Kommentiert alles ohne Miene, sagt wenig und trifft meistens. Erscheint bei GoodNotes („radierbar“) und bei Fehlern.

**Wo sie stehen** (bewusst wenige Plätze, damit es nicht überladen wirkt; Code in `js/zack-friends.js`, Sprüche in `T.friends` in `js/zack-texts.js`):

| Ort | Wer | Wie |
|---|---|---|
| Startseite, über der Galerie „Das kommt raus“ | Karo | schaut hinter den Kacheln hervor, Antippen = Spruch (nur ab 761 px Breite) |
| Startseite, über den Schritten „So geht’s“ | Gummi | schaut hinter den Karten hervor (breit über der dritten, „radierbar“; nur ab 761 px Breite) |
| App, Reiter Arbeitsblatt, solange noch kein Blatt geladen ist | Karo | steht rechts unter der Ablagefläche, verschwindet mit dem ersten Blatt |
| App, Reiter GoodNotes | Gummi | steht unter der rechten Karte |
| 404 | Gummi | „War ich nicht.“ – steht links unter dem Blatt, Zack rechts |
| App, selten | beide | **Kurzauftritt neben Zack** (`cameo()`): Gummi bei einem Fehler (nach einem Export jubelt nur Zacks Kopf auf der Ergebniskarte), Karo beim Wechsel auf kariertes Papier; je Figur und Anlass höchstens einmal pro Sitzung, mindestens 60 s Pause dazwischen, nie wenn Zack schläft, läuft, späht oder nur als Kopf zu sehen ist. Steht die Figur gerade sichtbar an ihrem festen Platz, spricht sie dort statt doppelt aufzutauchen. |

Beide sind immer kleiner als Zack (Kurzauftritt: 74 % seiner Größe), sagen nur auf Antippen etwas, und mit „Zack ausblenden“ sind sie in der App mit weg (`html.zack-off`). Kurzauftritte warten, bis Zacks Sprechblase zu ist, damit sich die Blasen nicht überdecken.

## Einsatz

**Webseite und App** (Details und Mockups im Canvas): Anmeldeseite (winken), Rundgang (zeigen, pro Schritt eine Pose), Fortschritt und Export (`dash`, Spur als Balken), leerer Zustand (`schlafen`), Erfolg (`jubeln`), 404 (`staunen`), Fehler (`denken`). Technik: statische Stellen (404) nutzen `<img>` mit `alt=""`, wenn daneben Text steht; die beweglichen Stellen setzen Zack aus Teilen zusammen (siehe „Im Code“). Animationen nur klein (Wippen, Blinzeln, Spur zeichnen) und hinter `prefers-reduced-motion`. Die SVGs in `img/maskottchen/` stehen größtenteils nicht in der SHELL-Liste von `sw.js`; die Dateien für Zack im Code sowie `karo.svg`, `gummi.svg` und `js/zack-friends.js` stehen dort, und bei jeder Änderung daran die Cache-Version in `sw.js` (und `APP_VERSION` in `js/main.js`) erhöhen.

**TikTok:** Nur Zack. Pro Szene eine Pose und höchstens ein Satz. Immer unten links, außerhalb der TikTok-Bedienung. Jedes Video endet mit „ZACK!“. Untertitel: fette Großbuchstaben, weiß mit dunkler Kontur, das gesprochene Wort in Gelb. Mehr dazu im Canvas, Blatt „Zack im Video“.

**Tutorial:** Zack zeigt auf die Stelle, die gemeint ist (`zeigen`), die Sprechblase hat höchstens zwei Sätze.

## Im Code

Zack ist Dekoration und Hilfe, nie Pflicht: Lädt ein Modul nicht, läuft die App wie vorher weiter.

| Wo | Was | Datei |
|---|---|---|
| App (immer da, wenn angemeldet) | Begleiter: steht je Bereich an einem anderen Platz, streift ab und zu umher, späht manchmal über Kanten, blinzelt, schaut dem Zeiger nach, Sprechblase beim Antippen (zeigt dabei auf das, was der Tipp meint), reagiert auf Tippen, Einfügen, fehlende Buchstaben, Export, Fehler, Bereichswechsel, Schrift-Fortschritt, Leerlauf (gähnt, schläft), ohne Schrift in „Meine Schrift“ (müde), fünfmal schnell antippen (kitzelt), schreibt eingefügte Texte Strich für Strich | `js/zack-companion.js` |
| Handy | Steht nur auf freien Flächen, nie vor Knöpfen, Texten oder der Export-Leiste; ist nichts frei, bleibt er weg. Sprechblasen, die Bedienung verdecken würden, kommen dort nur auf Antippen | `js/zack-places.js` |
| Plätze | Wo Zack steht, rechnet `js/zack-places.js` aus dem aktuellen Layout aus (Fußpunkt, Blickrichtung, Spähen am Rand, Größe, Sprechblasen-Seite). **Welcher Bereich welche Plätze hat, steht dort in `PLACES`** (Stammplätze `home`, Streifzug-Orte `roam`), die Plätze selbst in `SPOTS` | `js/zack-places.js` |
| Zeigen | Handgezeichnete Markierungen (Kringel, Rahmen, Unterstreichen), Spur beim Rennen | `js/zack-doodle.js` |
| „Zack schreibt den Text“ | Beim Einfügen eines längeren Textes (ab ca. 40 Zeichen) zeichnet Zack die erste Seite der Vorschau Strich für Strich nach; am Ende zeichnet die App die Seite ganz normal, das Ergebnis ist also unverändert | `js/zack-writes.js` |
| Startseite (Vorschau-Blatt) und Anmeldekarte | steht auf der Karte mit dem Blatt (erst als Bild `zack-hero.svg`, im Leerlauf lebendig) und plaudert beim Antippen; auf der Karte schaut er beim Passwort weg („Ich guck nicht.“), denkt bei Fehlern nach, zeigt aufs Postfach | `js/zack-gate.js` |
| Rundgang | Auf breiten Bildschirmen steht Zack ganz neben der Karte und zeigt auf das Ziel des Schritts (rennt zwischen den Schritten); auf schmalen sitzt sein Kopf mit Spruch in der Karte. Pro Schritt Gesicht und Spruch (`zack: { face, say }` in `STEPS`); der Begleiter taucht währenddessen weg | `js/tour.js` |
| 404 | `zack-staunen.svg` mit Spruch, links unter dem Blatt Gummi („War ich nicht.“) | `404.html` |
| Karo und Gummi | feste Plätze (Startseite, Arbeitsblatt, GoodNotes) und seltene Kurzauftritte neben Zack, siehe „Nebenfiguren“; jedes Element mit `data-friend="karo\|gummi"` wird zur Figur | `js/zack-friends.js`, Plätze in `index.html` und `js/zack-gate.js`, Aussehen in `css/zack.css` |
| Figur selbst | setzt Körper, Gesicht, Arme und Pose aus Teilen zusammen (SVG-Attribute, kein CSS-Transform im SVG, damit Safari mitspielt) | `js/zack.js`, `js/zack-rig.js` |
| Alle Sätze | Ton: kurz, einfach, frech. Hier ändern, nicht im Code verteilt | `js/zack-texts.js` |
| Aussehen der Blase, des Begleiters, Konfetti | `css/zack.css`; Schrift Caveat liegt lokal in `css/fonts/` (SIL OFL, Lizenz daneben), es geht keine Anfrage an Google |  |

- **Ausschalten:** „Zack ausblenden“ in der Sprechblase oder in der Fußzeile; das Gerät merkt es sich (`localStorage`-Schlüssel `handschrift.zack` = `off`). Die Begrüßung kommt einmal pro Gerät (`handschrift.zackIntro`).
- **Ereignisse:** `handschrift:exported` und `handschrift:toast` (aus `js/util.js`), `handschrift:authed` (aus `js/auth-gate.js`) und `handschrift:tour` (`{ open, zackMet }`, aus `js/tour.js`) – Zack hört nur zu und ändert nichts an den Daten.
- **Datenschutz:** Zack liest nie den Inhalt von Texten, um ihn irgendwohin zu schicken; er schaut nur lokal auf Länge, Sternchen/Rauten und fehlende Zeichen und speichert nichts außer den zwei Schaltern oben.
- **Verhalten, das man einstellen kann** (alles in `js/zack-companion.js` und `js/zack-places.js`): Streifzug alle 50–120 s im Leerlauf (zu 30 % zurück zum Stammplatz, sonst ein neuer Ort), Einschlafen nach einer Minute ohne Eingabe, „Zack schreibt“ ab ca. 40 eingefügten Zeichen (`writeMs` in `js/zack-writes.js`: 1,3 bis 3,2 Sekunden). Bei „Bewegung reduzieren“ wechselt er den Platz ohne Laufen, schreibt nicht mit und markiert nicht animiert.
- **Ereignis `handschrift:preview`** (aus `showPages` in `js/main.js`): die Vorschau wurde neu gezeichnet (`{ res, canvas, wrap }`); darüber startet „Zack schreibt“.
- **Fußgänger-API zum Ausprobieren in der Konsole:** `handschriftZack.say('Hi')`, `.mood('cheer')`, `.confetti()`, `.tip()`, `.go('peek-b2')` (Platz ansteuern), `.roam()`, `.goHome()`, `.pointAt('#text', { text: 'Hier' })`.
- **Regeln aus dieser Datei, die im Code stehen:** unter ca. 96 px nur der Kopf; Spur nur in Bewegung; Karo und Gummi nur auf der Webseite und in der App, nie in TikToks; jede Animation hinter `prefers-reduced-motion`.
- **Test:** `node tests/zack.test.mjs` (Rig, Texte, Service-Worker-Liste, Einbindung) und `node tests/zack.spec.mjs` (Browser, Playwright).

## Neu erzeugen

Die SVGs entstehen aus Python-Skripten, ohne Abhängigkeiten:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/maskottchen/zack.py        # zack-*.svg und js/zack-rig.js
PYTHONDONTWRITEBYTECODE=1 python3 scripts/maskottchen/sidekicks.py   # karo.svg, gummi.svg
```

Änderungen am Aussehen gehören in die Skripte, danach die SVGs **und `js/zack-rig.js`** neu erzeugen und mit einchecken (das Rig ist die Teile-Fassung derselben Figur; das Skript prüft beim Erzeugen, dass beide übereinstimmen). Nicht von Hand an den SVGs oder am Rig ändern. Danach `sw.js`-Version erhöhen.

### Große Szenen

Die 13 Szenen (Pro, Limit, Kündigen, alle Zeichen, erster Export, Meilensteine, Internet) entstehen in `scripts/szenen/` aus demselben Zack (`js/zack-rig.js`). Nach einer Änderung am Rig: `python3 scripts/szenen/bauen.py`. Auf der Testseite sind sie an, auf der echten Seite noch aus (README, „Pro und die großen Szenen“).

## Design-Canvas

Entwürfe, Duell Tinti gegen Stifti, Charakterblatt, Webseite und Video: <https://claude.ai/artifact/RYbyxaDLiMUE5hxk1ujfHc>

Die Boards „Zack: Charakterblatt“, „Zack auf der Webseite“ und „Zack im Video“ sind der aktuelle Stand, ältere Boards sind die Vorstufen.
