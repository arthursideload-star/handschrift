# Maskottchen: Zack

Diese Datei ist die Figurenbibel. Wer Bilder, Texte, Videos oder Oberflächen mit dem Maskottchen macht, hält sich hieran, damit es überall gleich aussieht und klingt.

**Stand:** Entwurf. Der Name „Zack“ ist ein **Arbeitsname** (vorher „Stifti“). Im Code der App ist noch nichts eingebaut. Die Entwürfe liegen in `img/maskottchen/`, die Ideen für Webseite und Video im Design-Canvas (siehe unten).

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

Gesichter als Ausschnitte (`zack-gesicht-<name>.svg`): `smirk` (Grundgesicht), `zwinkern`, `begeistert`, `staunen`, `konzentriert`, `muede`, `oops`, `cool`, `zunge`.

## Nebenfiguren

Nur auf der **Webseite und in der App**, **nie in TikToks**. Sie sind Zubehör, Zack bleibt die Hauptfigur und ist immer die größte Figur im Bild.

- **Karo** (`karo.svg`): ein Blatt Karopapier, „die Ordentliche“. Freundlich, ein bisschen perfektionistisch. Erscheint bei Arbeitsblatt, Papier, Hilfslinien.
- **Gummi** (`gummi.svg`): ein Radiergummi, „der Trockene“. Kommentiert alles ohne Miene, sagt wenig und trifft meistens. Erscheint bei GoodNotes („radierbar“) und bei Fehlern.

## Einsatz

**Webseite und App** (Details und Mockups im Canvas): Anmeldeseite (winken), Rundgang (zeigen, pro Schritt eine Pose), Fortschritt und Export (`dash`, Spur als Balken), leerer Zustand (`schlafen`), Erfolg (`jubeln`), 404 (`staunen`), Fehler (`denken`). Technik: `<img>` mit `alt=""`, wenn daneben Text steht; Animationen nur klein (Wippen, Blinzeln, Spur zeichnen) und hinter `prefers-reduced-motion`. Neue Bilder in `img/maskottchen/` stehen nicht in der SHELL-Liste von `sw.js`. Werden sie dort aufgenommen, die Cache-Version in `sw.js` erhöhen.

**TikTok:** Nur Zack. Pro Szene eine Pose und höchstens ein Satz. Immer unten links, außerhalb der TikTok-Bedienung. Jedes Video endet mit „ZACK!“. Untertitel: fette Großbuchstaben, weiß mit dunkler Kontur, das gesprochene Wort in Gelb. Mehr dazu im Canvas, Blatt „Zack im Video“.

**Tutorial:** Zack zeigt auf die Stelle, die gemeint ist (`zeigen`), die Sprechblase hat höchstens zwei Sätze.

## Neu erzeugen

Die SVGs entstehen aus Python-Skripten, ohne Abhängigkeiten:

```bash
python3 scripts/maskottchen/zack.py        # zack-*.svg
python3 scripts/maskottchen/sidekicks.py   # karo.svg, gummi.svg
```

Änderungen am Aussehen gehören in die Skripte, danach die SVGs neu erzeugen und mit einchecken. Nicht von Hand an den SVGs ändern.

## Design-Canvas

Entwürfe, Duell Tinti gegen Stifti, Charakterblatt, Webseite und Video: <https://claude.ai/artifact/RYbyxaDLiMUE5hxk1ujfHc>

Die Boards „Zack: Charakterblatt“, „Zack auf der Webseite“ und „Zack im Video“ sind der aktuelle Stand, ältere Boards sind die Vorstufen.
