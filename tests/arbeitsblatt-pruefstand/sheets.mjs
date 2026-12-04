// Realistische Testblätter. Markierungen:
//  data-field="ID"  Bereich, in den die Antwort zu Aufgabe ID gehört
//  data-wline="ID"  eine Schreiblinie (Unterkante = Linie) bzw. Unterstrich-Text (Grundlinie)
//  data-blank="ID"  eine Lücke im Lückentext (Reihenfolge = Reihenfolge im DOM)
//  class="pic"      Bild/Grafik (darf nicht überschrieben werden)
//  data-box="ID"    Ankreuzkästchen, das angekreuzt werden soll
export const CSS = `
@page { size: A4; margin: 0 }
html,body{margin:0;padding:0}
body{font:11.5pt/1.38 "Liberation Sans",Arial,Helvetica,sans-serif;color:#151515}
.page{width:210mm;height:297mm;box-sizing:border-box;padding:15mm 18mm 12mm;position:relative;overflow:hidden;break-after:page}
.page:last-child{break-after:auto}
h1{font-size:16pt;margin:0 0 7mm}
h2{font-size:13pt;margin:0 0 3mm}
p{margin:0}
.q{margin:0 0 1mm}
.n{font-weight:bold}
.wl{height:9mm;border-bottom:0.6pt solid #9a9a9a}
.sp{height:30mm}
.us{font-size:11.5pt;line-height:9mm;white-space:nowrap;overflow:hidden;letter-spacing:0}
.pic{background:#dfe6ee;border:1pt solid #8796a8;position:relative}
.pic::after{content:"";position:absolute;left:20%;top:25%;width:40%;height:45%;border-radius:50%;background:#9fb0c4}
.box{border:0.8pt solid #333;border-radius:2mm;box-sizing:border-box}
.blank{display:inline-block;width:32mm;border-bottom:0.7pt solid #333;height:1em;vertical-align:baseline}
.cb{display:inline-block;width:3.6mm;height:3.6mm;border:0.8pt solid #222;vertical-align:-0.5mm;margin-right:2mm;box-sizing:border-box}
table{border-collapse:collapse}
td,th{border:0.7pt solid #444;padding:1.5mm 2mm;text-align:left;vertical-align:top}
.foot{position:absolute;bottom:8mm;left:0;right:0;text-align:center;font-size:9pt;color:#666}
`;

const page = (body, foot = 'Seite 1') => `<div class="page">${body}<div class="foot">${foot}</div></div>`;
const lines = (id, n, cls = 'wl', style = '') => `<div data-field="${id}">${Array.from({ length: n }, () => `<div class="${cls}" data-wline="${id}" style="${style}"></div>`).join('')}</div>`;
const us = (id, n, len = 78) => `<div data-field="${id}">${Array.from({ length: n }, () => `<p class="us"><span data-wline="${id}">${'_'.repeat(len)}</span></p>`).join('')}</div>`;
const q = (num, text, extra = '') => `<p class="q"${extra}><span class="n">${num}</span> ${text}</p>`;
const free = (id, h) => `<div data-field="${id}" style="height:${h}mm"></div>`;

export const SHEETS = [
  {
    name: 'frei',
    html: page(`<h1>Geschichte – Die Französische Revolution</h1>
      ${q('1.', 'Wann begann die Französische Revolution und womit?')}${free('1', 38)}
      ${q('2.', 'Nenne drei Ursachen der Revolution.<br>Denke dabei an Steuern, Hunger und Stände.')}${free('2', 40)}
      ${q('3.', 'Beantworte die folgenden Fragen:')}
      <p style="margin:3mm 0 1mm">a) Wer war Robespierre?</p>${free('3a', 26)}
      <p style="margin:0 0 1mm">b) Was bedeutet „Menschenrechte“?</p>${free('3b', 30)}`),
    answer: `Hier ist die Lösung:

**Aufgabe 1**
Die Revolution begann 1789 mit dem Sturm auf die Bastille.

**Aufgabe 2**
- Hohe Steuern für das Volk
- Hunger durch schlechte Ernten
- Die ungerechte Ständegesellschaft

**Aufgabe 3**
a) Robespierre war ein Anwalt und führender Politiker der Jakobiner.
b) Die Rechte, die jedem Menschen von Geburt an zustehen.`,
  },
  {
    name: 'unterstrich',
    html: page(`<h1>Biologie – Die Zelle</h1>
      ${q('1.', 'Was ist eine Zelle?')}${us('1', 2)}<div style="height:6mm"></div>
      ${q('2.', 'Nenne die Aufgabe des Zellkerns.')}${us('2', 3)}<div style="height:6mm"></div>
      ${q('3.', 'Worin unterscheiden sich Pflanzenzellen und Tierzellen?')}${us('3', 4)}<div style="height:6mm"></div>
      ${q('4.', 'Was ist ein Mitochondrium?')}${us('4', 2)}`),
    answer: `1. Eine Zelle ist die kleinste lebende Einheit aller Lebewesen.
2. Der Zellkern steuert die Zelle und enthält die Erbinformation (DNA).
3. Pflanzenzellen haben eine Zellwand, Chloroplasten und eine große Vakuole. Tierzellen haben das nicht.
4. Das Mitochondrium ist das Kraftwerk der Zelle und stellt Energie her.`,
  },
  {
    name: 'linien-grau',
    html: page(`<h1>Erdkunde – Klimazonen</h1>
      ${q('1.', 'Welche Klimazonen gibt es auf der Erde?')}${lines('1', 3)}<div style="height:7mm"></div>
      ${q('2.', 'Beschreibe das Klima in der gemäßigten Zone.')}${lines('2', 4)}<div style="height:7mm"></div>
      ${q('3.', 'Warum ist es am Äquator so warm?')}${lines('3', 3)}<div style="height:7mm"></div>
      ${q('4.', 'In welcher Klimazone liegt Deutschland?')}${lines('4', 2)}`),
    answer: `1. Polare Zone, subpolare Zone, gemäßigte Zone, Subtropen und Tropen.
2. In der gemäßigten Zone gibt es vier Jahreszeiten. Die Sommer sind warm und die Winter kühl. Es regnet das ganze Jahr über.
3. Am Äquator fallen die Sonnenstrahlen fast senkrecht auf die Erde. Deshalb erwärmt sich der Boden stark.
4. Deutschland liegt in der gemäßigten Zone.`,
  },
  {
    name: 'linien-gepunktet',
    html: page(`<h1>Deutsch – Märchen</h1>
      ${q('1.', 'Nenne drei typische Merkmale von Märchen.')}${lines('1', 3, 'wl', 'height:8mm;border-bottom:1.2pt dotted #555')}<div style="height:8mm"></div>
      ${q('2.', 'Wer hat die bekanntesten deutschen Märchen gesammelt?')}${lines('2', 2, 'wl', 'height:8mm;border-bottom:1.2pt dotted #555')}<div style="height:8mm"></div>
      ${q('3.', 'Schreibe den Anfang eines Märchens auf.')}${lines('3', 4, 'wl', 'height:8mm;border-bottom:1.2pt dotted #555')}`),
    answer: `1. Märchen beginnen mit „Es war einmal“, es gibt Zauberei und das Gute siegt am Ende.
2. Die Brüder Grimm.
3. Es war einmal ein armer Müller, der hatte drei Söhne. Eines Tages schickte er den jüngsten in den Wald, um Holz zu holen.`,
  },
  {
    name: 'linien-gestrichelt-hell',
    html: page(`<h1>Physik – Strom</h1>
      ${q('1.', 'Was ist elektrischer Strom?')}${lines('1', 3, 'wl', 'height:10mm;border-bottom:1pt dashed #a9bccf')}<div style="height:8mm"></div>
      ${q('2.', 'Nenne zwei Leiter und zwei Nichtleiter.')}${lines('2', 2, 'wl', 'height:10mm;border-bottom:1pt dashed #a9bccf')}<div style="height:8mm"></div>
      ${q('3.', 'Wie schaltet man Lampen in Reihe?')}${lines('3', 3, 'wl', 'height:10mm;border-bottom:1pt dashed #a9bccf')}`),
    answer: `1. Elektrischer Strom ist die gerichtete Bewegung von elektrischen Ladungen, zum Beispiel Elektronen.
2. Leiter: Kupfer, Eisen. Nichtleiter: Holz, Kunststoff.
3. Man schließt die Lampen hintereinander an, sodass der Strom nacheinander durch alle Lampen fließt.`,
  },
  {
    name: 'antwort-zeile',
    html: page(`<h1>Mathematik – Textaufgaben</h1>
      ${q('1.', 'Lisa kauft 3 Hefte zu je 1,20 €. Wie viel bezahlt sie?')}
      <div data-field="1" style="margin-top:4mm"><div style="display:flex;align-items:flex-end;height:9mm"><span style="margin-right:2mm">Antwort:</span><div data-wline="1" style="flex:1;border-bottom:0.6pt solid #777"></div></div></div><div style="height:10mm"></div>
      ${q('2.', 'Ein Zug fährt 240 km in 3 Stunden. Wie schnell fährt er im Durchschnitt?')}
      <div data-field="2" style="margin-top:4mm"><div style="display:flex;align-items:flex-end;height:9mm"><span style="margin-right:2mm">Antwort:</span><div data-wline="2" style="flex:1;border-bottom:0.6pt solid #777"></div></div><div class="wl" data-wline="2" style="border-color:#777"></div></div><div style="height:10mm"></div>
      ${q('3.', 'Tom hat 45 Murmeln und gibt ein Drittel ab. Wie viele hat er noch?')}
      <div data-field="3" style="margin-top:4mm"><div style="display:flex;align-items:flex-end;height:9mm"><span style="margin-right:2mm">Antwort:</span><div data-wline="3" style="flex:1;border-bottom:0.6pt solid #777"></div></div></div>`),
    answer: `1. Lisa bezahlt 3,60 €.
2. Der Zug fährt im Durchschnitt 80 km/h, denn 240 km : 3 h = 80 km/h.
3. Tom hat noch 30 Murmeln.`,
  },
  {
    name: 'kasten',
    html: page(`<h1>Religion – Werte</h1>
      ${q('1.', 'Was bedeutet Nächstenliebe für dich?')}<div class="box" data-field="1" style="height:38mm;margin:3mm 0 8mm"></div>
      ${q('2.', 'Nenne ein Beispiel, wie du jemandem helfen kannst.')}<div class="box" data-field="2" style="height:30mm;margin:3mm 0 8mm"></div>
      ${q('3.', 'Warum sind Regeln in einer Gemeinschaft wichtig?')}<div class="box" data-field="3" style="height:40mm;margin:3mm 0 0"></div>`),
    answer: `1. Nächstenliebe bedeutet, dass man anderen Menschen hilft und freundlich zu ihnen ist, auch wenn man sie nicht gut kennt.
2. Ich kann meiner Nachbarin beim Tragen der Einkäufe helfen.
3. Regeln sorgen dafür, dass alle fair behandelt werden und man friedlich zusammenleben kann.`,
  },
  {
    name: 'kasten-linien',
    html: page(`<h1>Englisch – My Hobby</h1>
      ${q('1.', 'Describe your favourite hobby.')}<div class="box" data-field="1" style="padding:2mm 4mm 4mm;margin:3mm 0 8mm">${Array.from({ length: 4 }, () => '<div class="wl" data-wline="1" style="height:9mm"></div>').join('')}</div>
      ${q('2.', 'Why do you like it?')}<div class="box" data-field="2" style="padding:2mm 4mm 4mm;margin:3mm 0 0">${Array.from({ length: 3 }, () => '<div class="wl" data-wline="2" style="height:9mm"></div>').join('')}</div>`),
    answer: `1. My favourite hobby is playing football. I play in a club twice a week and we have matches on Saturdays.
2. I like it because I can be with my friends and it keeps me fit.`,
  },
  {
    name: 'bild',
    html: page(`<h1>Sachkunde – Der Wald</h1>
      ${q('1.', 'Betrachte das Bild. Welche Tiere leben im Wald?')}
      <div style="display:flex;gap:6mm;margin-top:3mm"><div data-field="1" style="flex:1;height:52mm"></div><div class="pic" style="width:62mm;height:52mm"></div></div><div style="height:6mm"></div>
      ${q('2.', 'Die Abbildung zeigt die Stockwerke des Waldes.')}
      <div class="pic" style="width:120mm;height:42mm;margin:3mm 0 2mm"></div>
      <p>Benenne die Stockwerke von unten nach oben.</p>${free('2', 40)}
      ${q('3.', 'Warum ist der Wald wichtig für uns?')}${free('3', 40)}`),
    answer: `1. Im Wald leben zum Beispiel Rehe, Füchse, Wildschweine, Eichhörnchen und viele Vögel.
2. Wurzelschicht, Moosschicht, Krautschicht, Strauchschicht und Baumschicht.
3. Der Wald produziert Sauerstoff, speichert Wasser und ist ein Lebensraum für viele Tiere.`,
  },
  {
    name: 'lueckentext',
    html: page(`<h1>Deutsch – Lückentext</h1>
      ${q('1.', 'Fülle die Lücken aus.')}
      <div style="line-height:11mm;margin-top:2mm" data-field="1">
      <p>Die Französische Revolution begann im Jahr <span class="blank" data-blank="1"></span>.</p>
      <p>Am 14. Juli stürmten die Bürger die <span class="blank" data-blank="1"></span> in Paris.</p>
      <p>Der König hieß <span class="blank" data-blank="1"></span> und wurde später hingerichtet.</p>
      </div><div style="height:12mm"></div>
      ${q('2.', 'Ergänze die Sätze.')}
      <div style="line-height:11mm;margin-top:2mm" data-field="2">
      <p>Die Hauptstadt von Frankreich ist <span class="blank" data-blank="2"></span>.</p>
      <p>Der Fluss in Paris heißt <span class="blank" data-blank="2"></span>.</p>
      </div>`),
    answer: `1.
- 1789
- Bastille
- Ludwig XVI.

2.
- Paris
- Seine`,
  },
  {
    name: 'lueckentext-saetze',
    html: page(`<h1>Biologie – Lückentext</h1>
      ${q('1.', 'Setze die fehlenden Wörter ein.')}
      <div style="line-height:11mm;margin-top:2mm" data-field="1">
      <p>Pflanzen stellen mit Hilfe von <span class="blank" data-blank="1"></span> ihre Nahrung selbst her.</p>
      <p>Dabei entsteht als Abfallprodukt <span class="blank" data-blank="1"></span>.</p>
      <p>Diesen Vorgang nennt man <span class="blank" data-blank="1" style="width:40mm"></span>.</p>
      </div>`),
    answer: `1. Pflanzen stellen mit Hilfe von **Sonnenlicht** ihre Nahrung selbst her. Dabei entsteht als Abfallprodukt **Sauerstoff**. Diesen Vorgang nennt man **Fotosynthese**.`,
  },
  {
    name: 'lueckentext-unterstrich',
    html: page(`<h1>Englisch – Simple Past</h1>
      ${q('1.', 'Complete the sentences.')}
      <div style="line-height:11mm;margin-top:2mm" data-field="1">
      <p>Yesterday I <span data-blank="1">____________</span> (go) to school.</p>
      <p>She <span data-blank="1">____________</span> (play) tennis last week.</p>
      <p>We <span data-blank="1">____________</span> (see) a film on Sunday.</p>
      </div>`),
    answer: `1. went, played, saw`,
  },
  {
    name: 'aufgabe-ueberschrift',
    html: page(`<h1>Chemie – Stoffe</h1>
      <h2 class="n">Aufgabe 1</h2><p>Was ist der Unterschied zwischen einem Reinstoff und einem Gemisch?</p>${lines('1', 3)}<div style="height:8mm"></div>
      <h2 class="n">Aufgabe 2</h2><p>Nenne zwei Trennverfahren.</p>${lines('2', 2)}<div style="height:8mm"></div>
      <h2 class="n">Aufgabe 3</h2><p>Wie kann man Salz aus Salzwasser gewinnen?</p>${lines('3', 3)}`),
    answer: `Aufgabe 1: Ein Reinstoff besteht nur aus einem Stoff, ein Gemisch aus mehreren Stoffen.
Aufgabe 2: Filtrieren und Destillieren.
Aufgabe 3: Man lässt das Wasser verdunsten, dann bleibt das Salz übrig.`,
  },
  {
    name: 'nummer-spalte',
    html: page(`<h1>Politik – Demokratie</h1>
      <div style="display:grid;grid-template-columns:10mm 1fr;row-gap:1mm">
      <div class="n" style="font-size:13pt">1</div><div><p>Was bedeutet das Wort „Demokratie“?</p>${lines('1', 2)}</div>
      <div style="height:6mm"></div><div></div>
      <div class="n" style="font-size:13pt">2</div><div><p>Nenne zwei Grundrechte.</p>${lines('2', 2)}</div>
      <div style="height:6mm"></div><div></div>
      <div class="n" style="font-size:13pt">3</div><div><p>Wer wählt den Bundestag?</p>${lines('3', 2)}</div>
      </div>`),
    answer: `1) Demokratie bedeutet Herrschaft des Volkes.
2) Meinungsfreiheit und Religionsfreiheit.
3) Die wahlberechtigten Bürgerinnen und Bürger.`,
  },
  {
    name: 'punkt-nummern',
    html: page(`<h1>Mathematik – Brüche</h1>
      ${q('1.1', 'Was ist ein Bruch?')}${lines('1.1', 2)}<div style="height:6mm"></div>
      ${q('1.2', 'Wie heißen Zähler und Nenner bei ¾?')}${lines('1.2', 2)}<div style="height:6mm"></div>
      ${q('2.1', 'Kürze den Bruch 6/8.')}${lines('2.1', 1)}<div style="height:6mm"></div>
      ${q('2.2', 'Erweitere 2/3 mit 4.')}${lines('2.2', 1)}`),
    answer: `1.1 Ein Bruch ist ein Teil eines Ganzen.
1.2 Der Zähler ist 3 und der Nenner ist 4.
2.1 6/8 = 3/4
2.2 2/3 = 8/12`,
  },
  {
    name: 'kopf-name',
    html: page(`<div style="display:flex;gap:6mm;margin-bottom:8mm"><span>Name:</span><div style="flex:1;border-bottom:0.6pt solid #777"></div><span>Datum:</span><div style="width:35mm;border-bottom:0.6pt solid #777"></div></div>
      <h1>Geschichte – Das Mittelalter</h1>
      ${q('1.', 'Wann begann das Mittelalter ungefähr?')}${lines('1', 2)}<div style="height:6mm"></div>
      ${q('2.', 'Wer lebte auf einer Burg?')}${lines('2', 2)}<div style="height:6mm"></div>
      ${q('3.', 'Was war ein Lehen?')}${lines('3', 3)}`),
    answer: `1. Das Mittelalter begann ungefähr um 500 nach Christus.
2. Auf einer Burg lebten der Burgherr mit seiner Familie, Ritter, Knechte und Mägde.
3. Ein Lehen war ein Stück Land, das der König oder ein Fürst an einen Vasallen verlieh.`,
  },
  {
    name: 'start-bei-4',
    html: page(`<h2>Fortsetzung</h2>
      ${q('4.', 'Was versteht man unter einem Ökosystem?')}${lines('4', 3)}<div style="height:6mm"></div>
      ${q('5.', 'Nenne einen Produzenten und einen Konsumenten.')}${lines('5', 2)}<div style="height:6mm"></div>
      ${q('6.', 'Was passiert, wenn ein Glied der Nahrungskette fehlt?')}${lines('6', 3)}`, 'Seite 2'),
    answer: `4. Ein Ökosystem ist ein Lebensraum mit allen Lebewesen, die darin leben, und ihren Beziehungen zueinander.
5. Produzent: Gras. Konsument: Hase.
6. Dann geraten die anderen Arten aus dem Gleichgewicht, weil Nahrung fehlt oder Feinde fehlen.`,
  },
  {
    name: 'zweiseitig',
    html: page(`<h1>Geschichte – Die Römer</h1>
      ${q('1.', 'Wann wurde Rom der Sage nach gegründet?')}${lines('1', 2)}<div style="height:8mm"></div>
      ${q('2.', 'Wer waren Romulus und Remus?')}${lines('2', 3)}<div style="height:8mm"></div>
      ${q('3.', 'Was war das Kolosseum?')}${lines('3', 3)}`) +
      page(`${q('4.', 'Nenne drei Dinge, die die Römer erfunden oder verbreitet haben.')}${lines('4', 3)}<div style="height:8mm"></div>
      ${q('5.', 'Warum ging das Weströmische Reich unter?')}${lines('5', 4)}`, 'Seite 2'),
    answer: `1. 753 vor Christus.
2. Romulus und Remus waren Zwillinge, die der Sage nach von einer Wölfin aufgezogen wurden. Romulus gründete Rom.
3. Das Kolosseum war ein großes Amphitheater, in dem Gladiatorenkämpfe stattfanden.
4. Straßen, Aquädukte und Fußbodenheizungen.
5. Es gab innere Krisen, viele Kriege an den Grenzen und die Völkerwanderung. 476 wurde der letzte Kaiser abgesetzt.`,
  },
  {
    name: 'material',
    html: page(`<h1>Deutsch – Sachtext</h1>
      ${q('1.', 'Lies den Text und beantworte die Frage darunter.')}
      <div style="border:0.8pt solid #555;padding:3mm 4mm;margin:3mm 0 3mm;font-size:10.5pt">Die Honigbiene lebt in einem Volk mit bis zu 50 000 Tieren. Es gibt eine Königin, viele Arbeiterinnen und im Sommer einige Drohnen. Die Arbeiterinnen sammeln Nektar und Pollen und kümmern sich um die Brut.</div>
      <p>Wie viele Bienen leben in einem Volk?</p>${lines('1', 2)}<div style="height:8mm"></div>
      ${q('2.', 'Welche Aufgaben haben die Arbeiterinnen?')}${lines('2', 3)}`),
    answer: `1. In einem Volk leben bis zu 50 000 Bienen.
2. Die Arbeiterinnen sammeln Nektar und Pollen und kümmern sich um die Brut.`,
  },
  {
    name: 'liste-in-frage',
    html: page(`<h1>Geschichte – Ständegesellschaft</h1>
      ${q('1.', 'Was war die Ständegesellschaft?')}${lines('1', 3)}<div style="height:6mm"></div>
      ${q('2.', 'Ordne die Gruppen den Ständen zu:')}
      <div style="margin:2mm 0 0 8mm"><p>1. Adel</p><p>2. Klerus</p><p>3. Bauern und Bürger</p></div>${lines('2', 3)}<div style="height:6mm"></div>
      ${q('3.', 'Welcher Stand musste die meisten Steuern zahlen?')}${lines('3', 2)}`),
    answer: `1. Die Ständegesellschaft war eine Ordnung, in der jeder Mensch durch Geburt einem Stand angehörte.
2. Der Klerus war der erste Stand, der Adel der zweite Stand und Bauern und Bürger bildeten den dritten Stand.
3. Der dritte Stand.`,
  },
  {
    name: 'kinder-gross',
    html: `<div class="page" style="font-size:16pt"><h1 style="font-size:22pt">Mein Haustier</h1>
      ${q('1.', 'Wie heißt dein Haustier?')}${lines('1', 2, 'wl', 'height:13mm;border-bottom:1pt solid #888')}<div style="height:8mm"></div>
      ${q('2.', 'Was frisst es gern?')}${lines('2', 2, 'wl', 'height:13mm;border-bottom:1pt solid #888')}<div style="height:8mm"></div>
      ${q('3.', 'Was machst du mit deinem Haustier?')}${lines('3', 3, 'wl', 'height:13mm;border-bottom:1pt solid #888')}</div>`,
    answer: `1. Mein Hund heißt Bello.
2. Er frisst gern Fleisch und Hundekuchen.
3. Ich gehe mit ihm spazieren und spiele Ball mit ihm.`,
  },
  {
    name: 'eng',
    html: page(`<h1 style="font-size:14pt;margin-bottom:4mm">Wirtschaft – Grundbegriffe</h1>
      ${q('1.', 'Erkläre den Begriff „Angebot und Nachfrage“.')}${lines('1', 2, 'wl', 'height:7mm')}<div style="height:4mm"></div>
      ${q('2.', 'Was ist Inflation?')}${lines('2', 2, 'wl', 'height:7mm')}<div style="height:4mm"></div>
      ${q('3.', 'Nenne drei Produktionsfaktoren.')}${lines('3', 1, 'wl', 'height:7mm')}<div style="height:4mm"></div>
      ${q('4.', 'Was versteht man unter Arbeitsteilung?')}${lines('4', 2, 'wl', 'height:7mm')}<div style="height:4mm"></div>
      ${q('5.', 'Was ist der Unterschied zwischen Brutto und Netto?')}${lines('5', 2, 'wl', 'height:7mm')}`),
    answer: `1. Angebot ist die Menge, die Verkäufer anbieten, Nachfrage die Menge, die Käufer kaufen wollen. Zusammen bestimmen sie den Preis.
2. Inflation bedeutet, dass die Preise allgemein steigen und das Geld an Wert verliert.
3. Arbeit, Boden und Kapital.
4. Arbeitsteilung heißt, dass eine Arbeit in Teilschritte zerlegt wird, die von verschiedenen Personen erledigt werden.
5. Brutto ist der Lohn vor Abzug von Steuern und Abgaben, Netto ist das, was ausgezahlt wird.`,
  },
  {
    name: 'ankreuzen',
    html: page(`<h1>Verkehrserziehung</h1>
      ${q('1.', 'Kreuze die richtige Antwort an: Was bedeutet ein rotes Ampelsignal?')}
      <div style="margin:3mm 0 8mm 6mm;line-height:9mm"><p><span class="cb"></span>Fahren</p><p><span class="cb" data-box="1"></span>Anhalten</p><p><span class="cb"></span>Hupen</p></div>
      ${q('2.', 'Welche Dinge gehören an ein verkehrssicheres Fahrrad? Kreuze an.')}
      <div style="margin:3mm 0 8mm 6mm;line-height:9mm"><p><span class="cb" data-box="2"></span>Klingel</p><p><span class="cb"></span>Radio</p><p><span class="cb" data-box="2"></span>Licht vorne und hinten</p><p><span class="cb" data-box="2"></span>zwei Bremsen</p></div>
      ${q('3.', 'Warum sollte man beim Radfahren einen Helm tragen?')}${lines('3', 2)}`),
    answer: `1. Anhalten
2. Klingel, Licht vorne und hinten, zwei Bremsen
3. Der Helm schützt den Kopf bei einem Sturz.`,
  },
  {
    name: 'tabelle',
    html: page(`<h1>Biologie – Wirbeltiere</h1>
      ${q('1.', 'Ergänze die Tabelle.')}
      <table style="width:100%;margin-top:3mm"><tr><th style="width:30%">Tier</th><th style="width:35%">Klasse</th><th>Atmung</th></tr>
      <tr><td>Forelle</td><td data-field="1" data-cell="1" style="height:10mm"></td><td data-field="1" data-cell="1"></td></tr>
      <tr><td>Frosch</td><td data-field="1" data-cell="1" style="height:10mm"></td><td data-field="1" data-cell="1"></td></tr>
      <tr><td>Amsel</td><td data-field="1" data-cell="1" style="height:10mm"></td><td data-field="1" data-cell="1"></td></tr></table>
      <div style="height:10mm"></div>
      ${q('2.', 'Was haben alle Wirbeltiere gemeinsam?')}${lines('2', 2)}`),
    answer: `1.
| Tier | Klasse | Atmung |
|---|---|---|
| Forelle | Fisch | Kiemen |
| Frosch | Amphibie | Lunge und Haut |
| Amsel | Vogel | Lunge |

2. Alle Wirbeltiere haben eine Wirbelsäule.`,
  },
];
