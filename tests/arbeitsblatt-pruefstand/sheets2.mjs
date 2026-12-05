// Zweite Runde: typische Stolperfallen echter Arbeitsblätter (Markierungen wie in sheets.mjs)
const page = (body, foot = 'Seite 1', style = '') => `<div class="page" style="${style}">${body}<div class="foot">${foot}</div></div>`;
const lines = (id, n, style = '') => `<div data-field="${id}">${Array.from({ length: n }, () => `<div class="wl" data-wline="${id}" style="${style}"></div>`).join('')}</div>`;
const q = (num, text, extra = '') => `<p class="q"${extra}><span class="n">${num}</span> ${text}</p>`;
const grid = (id, h) => `<div data-field="${id}" data-grid="1" style="height:${h}mm;background-image:linear-gradient(#b8c4d0 0.5pt, transparent 0.5pt),linear-gradient(90deg,#b8c4d0 0.5pt, transparent 0.5pt);background-size:5mm 5mm;margin-top:2mm"></div>`;

export const SHEETS2 = [
  {
    name: 'rahmen-seite',
    html: page(`<div style="position:absolute;inset:8mm;border:1.2pt solid #333;border-radius:3mm"></div>
      <table style="width:100%;margin-bottom:6mm"><tr><td style="width:55%">Name:</td><td style="width:20%">Klasse:</td><td>Datum:</td></tr></table>
      <h1>Geografie – Flüsse</h1>
      ${q('1.', 'Nenne den längsten Fluss Deutschlands.')}${lines('1', 2)}<div style="height:6mm"></div>
      ${q('2.', 'In welches Meer mündet die Elbe?')}${lines('2', 2)}<div style="height:6mm"></div>
      ${q('3.', 'Was ist eine Quelle?')}${lines('3', 3)}`),
    answer: `1. Der Rhein ist der längste Fluss in Deutschland.\n2. Die Elbe mündet in die Nordsee.\n3. Eine Quelle ist die Stelle, an der ein Fluss entspringt.`,
    keys: { 1: 'Rhein', 2: 'Nordsee', 3: 'entspringt' },
  },
  {
    name: 'frage-antwort-tabelle',
    html: page(`<h1>Englisch – Questions</h1>
      <table style="width:100%"><tr><th style="width:50%">Question</th><th>Answer</th></tr>
      <tr><td style="height:14mm">${'<span class="n">1.</span> What is your name?'}</td><td data-field="1"></td></tr>
      <tr><td style="height:14mm"><span class="n">2.</span> Where do you live?</td><td data-field="2"></td></tr>
      <tr><td style="height:14mm"><span class="n">3.</span> How old are you?</td><td data-field="3"></td></tr></table>`),
    answer: `1. My name is Anna.\n2. I live in Berlin.\n3. I am twelve years old.`,
    keys: { 1: 'Anna', 2: 'Berlin', 3: 'twelve' },
  },
  {
    name: 'punkte-rand',
    html: page(`<h1>Klassenarbeit Biologie</h1>
      <div style="display:flex;justify-content:space-between">${q('1.', 'Was ist Fotosynthese?')}<span>___ / 3 P.</span></div>${lines('1', 3)}<div style="height:6mm"></div>
      <div style="display:flex;justify-content:space-between">${q('2.', 'Nenne zwei Organe einer Pflanze.')}<span>___ / 2 P.</span></div>${lines('2', 2)}<div style="height:6mm"></div>
      <div style="display:flex;justify-content:space-between">${q('3.', 'Wozu braucht eine Pflanze Wasser?')}<span>___ / 2 P.</span></div>${lines('3', 2)}`),
    answer: `1. Bei der Fotosynthese stellt die Pflanze mit Licht aus Wasser und Kohlenstoffdioxid Traubenzucker und Sauerstoff her.\n2. Wurzel und Blatt.\n3. Für die Fotosynthese und um Nährstoffe zu transportieren.`,
    keys: { 1: 'Traubenzucker', 2: 'Wurzel', 3: 'Nährstoffe' },
  },
  {
    name: 'karo-raster',
    html: page(`<h1>Mathematik – Rechnen</h1>
      ${q('1.', 'Berechne: 345 + 278')}${grid('1', 22)}<div style="height:6mm"></div>
      ${q('2.', 'Berechne: 12 · 15')}${grid('2', 22)}<div style="height:6mm"></div>
      ${q('3.', 'Ein Heft kostet 1,50 €. Was kosten 4 Hefte?')}${grid('3', 30)}`),
    answer: `1. 345 + 278 = 623\n2. 12 · 15 = 180\n3. 4 · 1,50 € = 6,00 €. Vier Hefte kosten 6 €.`,
    keys: { 1: '623', 2: '180', 3: '6,00' },
  },
  {
    name: 'linie-in-fragezeile',
    html: page(`<h1>Deutsch – Wortarten</h1>
      <p style="margin-bottom:4mm">Schreibe die Wortart hinter das Wort.</p>
      <div style="line-height:11mm">
      <div style="display:flex"><span><span class="n">1.</span> laufen:</span><div data-field="1" style="flex:1;margin-left:3mm"><div data-wline="1" style="height:8mm;border-bottom:0.6pt solid #777"></div></div></div>
      <div style="display:flex"><span><span class="n">2.</span> der Baum:</span><div data-field="2" style="flex:1;margin-left:3mm"><div data-wline="2" style="height:8mm;border-bottom:0.6pt solid #777"></div></div></div>
      <div style="display:flex"><span><span class="n">3.</span> schön:</span><div data-field="3" style="flex:1;margin-left:3mm"><div data-wline="3" style="height:8mm;border-bottom:0.6pt solid #777"></div></div></div>
      <div style="display:flex"><span><span class="n">4.</span> und:</span><div data-field="4" style="flex:1;margin-left:3mm"><div data-wline="4" style="height:8mm;border-bottom:0.6pt solid #777"></div></div></div>
      </div>`),
    answer: `1. Verb\n2. Nomen\n3. Adjektiv\n4. Konjunktion`,
    keys: { 1: 'Verb', 2: 'Nomen', 3: 'Adjektiv', 4: 'Konjunktion' },
  },
  {
    name: 'vokabeltabelle',
    html: page(`<h1>Englisch – Vocabulary</h1>
      ${q('1.', 'Übersetze ins Englische.')}
      <table style="width:80%;margin-top:3mm"><tr><th style="width:50%">Deutsch</th><th>Englisch</th></tr>
      <tr><td style="height:9mm">der Hund</td><td data-field="1" data-cell="1"></td></tr>
      <tr><td style="height:9mm">die Katze</td><td data-field="1" data-cell="1"></td></tr>
      <tr><td style="height:9mm">das Haus</td><td data-field="1" data-cell="1"></td></tr>
      <tr><td style="height:9mm">die Schule</td><td data-field="1" data-cell="1"></td></tr></table>`),
    answer: `1.\n- der Hund – the dog\n- die Katze – the cat\n- das Haus – the house\n- die Schule – the school`,
    keys: { 1: ['dog', 'cat', 'house', 'school'] },
  },
  {
    name: 'teilaufgaben-linien',
    html: page(`<h1>Geschichte – Ägypten</h1>
      ${q('1.', 'Beantworte die Fragen zum Nil.')}
      <p style="margin:2mm 0 0 6mm">a) Wie heißt der längste Fluss Afrikas?</p><div style="margin-left:6mm">${lines('1a', 2)}</div>
      <p style="margin:3mm 0 0 6mm">b) Warum war das Hochwasser wichtig?</p><div style="margin-left:6mm">${lines('1b', 3)}</div>
      <div style="height:6mm"></div>
      ${q('2.', 'Wer war Tutanchamun?')}${lines('2', 3)}`),
    answer: `**1a)** Der Nil.\n**1b)** Das Hochwasser brachte fruchtbaren Schlamm auf die Felder.\n**2.** Tutanchamun war ein junger Pharao, dessen Grab 1922 gefunden wurde.`,
    keys: { '1a': 'Nil', '1b': 'Schlamm', 2: 'Pharao' },
  },
  {
    name: 'antwort-wiederholt-frage',
    html: page(`<h1>Sachkunde – Wetter</h1>
      ${q('1.', 'Was ist ein Thermometer?')}${lines('1', 2)}<div style="height:6mm"></div>
      ${q('2.', 'Woraus entsteht Regen?')}${lines('2', 2)}<div style="height:6mm"></div>
      ${q('3.', 'Was misst ein Barometer?')}${lines('3', 2)}`),
    answer: `Klar, hier sind die Antworten! 😊

1️⃣ Was ist ein Thermometer?
Ein Thermometer misst die Temperatur.

2️⃣ Woraus entsteht Regen?
Regen entsteht aus Wolken, wenn sich Wassertröpfchen verbinden und zu schwer werden.

3️⃣ Was misst ein Barometer? – Ein Barometer misst den Luftdruck.

Wenn du möchtest, kann ich dir noch mehr Fragen stellen!`,
    keys: { 1: 'Temperatur', 2: 'Wolken', 3: 'Luftdruck' },
    forbid: ['Was ist ein Thermometer', 'möchtest', 'Klar'],
  },
  {
    name: 'dicht-klein',
    html: page(`<h1 style="font-size:13pt;margin-bottom:3mm">Chemie – Atombau</h1>
      <div style="font-size:9.5pt">
      ${q('1.', 'Woraus besteht ein Atom?')}${lines('1', 2, 'height:6mm')}<div style="height:3mm"></div>
      ${q('2.', 'Was ist ein Proton?')}${lines('2', 2, 'height:6mm')}<div style="height:3mm"></div>
      ${q('3.', 'Was ist ein Elektron?')}${lines('3', 2, 'height:6mm')}<div style="height:3mm"></div>
      ${q('4.', 'Wo befinden sich die Neutronen?')}${lines('4', 1, 'height:6mm')}<div style="height:3mm"></div>
      ${q('5.', 'Was gibt die Ordnungszahl an?')}${lines('5', 2, 'height:6mm')}<div style="height:3mm"></div>
      ${q('6.', 'Wie viele Elektronen hat ein Wasserstoffatom?')}${lines('6', 1, 'height:6mm')}
      </div>`),
    answer: `1. Ein Atom besteht aus Atomkern und Atomhülle.\n2. Ein Proton ist ein positiv geladenes Teilchen im Kern.\n3. Ein Elektron ist ein negativ geladenes Teilchen in der Hülle.\n4. Im Atomkern.\n5. Die Ordnungszahl gibt die Anzahl der Protonen an.\n6. Eins.`,
    keys: { 1: 'Atomkern', 2: 'positiv', 3: 'negativ', 4: 'Atomkern', 5: 'Protonen', 6: 'Eins' },
  },
  {
    name: 'lesetext-dann-aufgaben',
    html: page(`<h1>Deutsch – Lesetext</h1>
      <p style="text-align:justify;font-size:10.5pt;line-height:1.45">Der Igel ist ein kleines Säugetier mit vielen Stacheln. Er lebt in Gärten, Hecken und am Waldrand. Tagsüber schläft er in einem Versteck, nachts geht er auf Nahrungssuche. Igel fressen vor allem Käfer, Würmer und Schnecken. Im Winter halten sie Winterschlaf, weil sie dann kaum Nahrung finden. Dafür fressen sie sich im Herbst ein Fettpolster an.</p>
      <div style="height:6mm"></div>
      ${q('1.', 'Wo lebt der Igel?')}${lines('1', 2)}<div style="height:5mm"></div>
      ${q('2.', 'Was frisst der Igel?')}${lines('2', 2)}<div style="height:5mm"></div>
      ${q('3.', 'Warum hält der Igel Winterschlaf?')}${lines('3', 2)}`),
    answer: `1. In Gärten, Hecken und am Waldrand.\n2. Käfer, Würmer und Schnecken.\n3. Weil er im Winter kaum Nahrung findet.`,
    keys: { 1: 'Hecken', 2: 'Würmer', 3: 'Nahrung' },
  },
  {
    name: 'luecken-im-absatz',
    html: page(`<h1>Biologie – Der Igel</h1>
      ${q('1.', 'Fülle die Lücken im Text aus.')}
      <p data-field="1" style="line-height:1.9;margin-top:3mm">Der Igel ist ein <span class="blank" data-blank="1" style="width:28mm"></span> mit vielen Stacheln. Er schläft am Tag und sucht in der <span class="blank" data-blank="1" style="width:24mm"></span> nach Futter. Er frisst gern Käfer und <span class="blank" data-blank="1" style="width:26mm"></span>. Im Winter hält er <span class="blank" data-blank="1" style="width:32mm"></span>.</p>`),
    answer: `1. Säugetier, Nacht, Schnecken, Winterschlaf`,
    keys: { 1: ['Säugetier', 'Nacht', 'Schnecken', 'Winterschlaf'] },
  },
  {
    name: 'mc-buchstaben',
    html: page(`<h1>Quiz – Hauptstädte</h1>
      ${q('1.', 'Was ist die Hauptstadt von Italien?')}
      <div style="margin:3mm 0 8mm 6mm;line-height:9mm"><p><span class="cb"></span>a) Mailand</p><p><span class="cb" data-box="1"></span>b) Rom</p><p><span class="cb"></span>c) Neapel</p></div>
      ${q('2.', 'Was ist die Hauptstadt von Spanien?')}
      <div style="margin:3mm 0 8mm 6mm;line-height:9mm"><p><span class="cb" data-box="2"></span>a) Madrid</p><p><span class="cb"></span>b) Barcelona</p><p><span class="cb"></span>c) Sevilla</p></div>`),
    answer: `1. b) Rom\n2. a`,
    keys: {},
  },
  {
    name: 'ohne-nummern',
    html: page(`<h1>Kunst – Farben</h1>
      <p class="q">• Welche drei Grundfarben gibt es?</p>${lines('1', 2)}<div style="height:6mm"></div>
      <p class="q">• Was entsteht, wenn man Blau und Gelb mischt?</p>${lines('2', 2)}<div style="height:6mm"></div>
      <p class="q">• Nenne eine warme Farbe.</p>${lines('3', 1)}`),
    answer: `1. Rot, Gelb und Blau.\n2. Es entsteht Grün.\n3. Orange.`,
    keys: { 1: 'Rot', 2: 'Grün', 3: 'Orange' },
  },  {
    name: 'nur-lueckentext',
    html: page(`<h1>Lückentext: Der Wald</h1>
      <p style="margin-bottom:4mm">Setze die passenden Wörter ein.</p>
      <div style="line-height:11mm" data-field="1">
      <p>Im Wald wachsen viele <span class="blank" data-blank="1"></span>.</p>
      <p>Der Specht klopft mit seinem <span class="blank" data-blank="1"></span> an den Baum.</p>
      <p>Im Herbst fallen die <span class="blank" data-blank="1"></span> von den Bäumen.</p></div>`),
    answer: `Bäume, Schnabel, Blätter`,
    keys: { 1: ['Bäume', 'Schnabel', 'Blätter'] },
  },
  {
    name: 'seitenumbruch',
    html: page(`<h1>Physik – Licht</h1>
      ${q('1.', 'Was ist eine Lichtquelle?')}${lines('1', 3)}<div style="height:8mm"></div>
      ${q('2.', 'Nenne zwei natürliche Lichtquellen.')}${lines('2', 3)}<div style="height:8mm"></div>
      <div style="height:150mm"></div>
      ${q('3.', 'Wie breitet sich Licht aus?')}`) +
      page(`${lines('3', 3)}<div style="height:8mm"></div>
      ${q('4.', 'Was ist ein Schatten?')}${lines('4', 3)}`, 'Seite 2'),
    answer: `1. Eine Lichtquelle sendet selbst Licht aus.\n2. Die Sonne und Blitze.\n3. Licht breitet sich geradlinig aus.\n4. Ein Schatten entsteht hinter einem Gegenstand, der das Licht abhält.`,
    keys: { 1: 'sendet', 2: 'Sonne', 3: 'geradlinig', 4: 'Gegenstand' },
  },
];
