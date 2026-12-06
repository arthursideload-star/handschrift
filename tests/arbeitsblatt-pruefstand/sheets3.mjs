// Dritte Runde: viele Arbeitsblätter, aus Bausteinen mit festem Zufall (Seed) zusammengesetzt.
// Soll-Positionen stehen wie in sheets.mjs als data-field / data-wline / data-blank im HTML; die Antworten
// sind in ChatGPT-typischen Formen geschrieben (nummeriert, „Aufgabe 1“, Markdown, Aufzählung, mit Einleitung/Schluss).
// Aufruf: run.mjs --set3  (oder --all)

// ---------------------------------------------------------------- Zufall & Inhalte
const rng0 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const mk = (seed) => {
  const r = rng0(seed);
  const o = { f: r, int: (a, b) => a + Math.floor(r() * (b - a + 1)), pick: (arr) => arr[Math.floor(r() * arr.length)] };
  o.sample = (arr, n) => { const c = [...arr]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  return o;
};

// Frage, ausführliche Antwort, Stichwort (kommt nur in dieser Antwort vor)
const QA = [
  ['Wie heißt die Hauptstadt von Frankreich?', 'Die Hauptstadt von Frankreich ist Paris.', 'Paris'],
  ['Nenne den längsten Fluss Deutschlands.', 'Der Rhein ist der längste Fluss Deutschlands.', 'Rhein'],
  ['Wann begann der Zweite Weltkrieg?', 'Der Zweite Weltkrieg begann 1939 mit dem Überfall auf Polen.', '1939'],
  ['Was ist Fotosynthese?', 'Bei der Fotosynthese bilden Pflanzen mit Licht Traubenzucker und Sauerstoff.', 'Traubenzucker'],
  ['Welche Aufgabe hat das Herz?', 'Das Herz pumpt das Blut durch den Körper.', 'pumpt'],
  ['Wie viele Bundesländer hat Deutschland?', 'Deutschland hat sechzehn Bundesländer.', 'sechzehn'],
  ['Was bedeutet das Wort „Demokratie“?', 'Demokratie bedeutet Herrschaft des Volkes.', 'Herrschaft'],
  ['Nenne drei Laubbäume.', 'Eiche, Buche und Ahorn sind Laubbäume.', 'Ahorn'],
  ['Warum gibt es Jahreszeiten?', 'Die Erdachse ist geneigt, deshalb treffen die Sonnenstrahlen unterschiedlich auf.', 'Erdachse'],
  ['Wer erfand den Buchdruck mit beweglichen Lettern?', 'Johannes Gutenberg erfand den Buchdruck um 1450.', 'Gutenberg'],
  ['Wie nennt man Tiere, die nur Pflanzen fressen?', 'Tiere, die nur Pflanzen fressen, heißen Pflanzenfresser.', 'Pflanzenfresser'],
  ['Was ist die Hauptstadt von Italien?', 'Die Hauptstadt von Italien ist Rom.', 'Rom'],
  ['Wie heißt der höchste Berg Deutschlands?', 'Die Zugspitze ist der höchste Berg Deutschlands.', 'Zugspitze'],
  ['Erkläre das Wort „Nomen“.', 'Ein Nomen ist ein Namenwort für Menschen, Tiere und Dinge.', 'Namenwort'],
  ['Was passiert beim Schmelzen von Eis?', 'Beim Schmelzen wird Eis bei null Grad flüssig.', 'flüssig'],
  ['Wofür braucht der Mensch Vitamine?', 'Vitamine helfen dem Körper, gesund zu bleiben und sich zu schützen.', 'Vitamine'],
  ['Welche Farbe entsteht aus Blau und Gelb?', 'Aus Blau und Gelb entsteht Grün.', 'Grün'],
  ['Nenne zwei Merkmale von Säugetieren.', 'Säugetiere säugen ihre Jungen und haben ein Fell.', 'säugen'],
  ['Was ist ein Vulkan?', 'Ein Vulkan ist ein Berg, aus dem Lava und Asche austreten.', 'Lava'],
  ['Warum ist Wasser für Pflanzen wichtig?', 'Pflanzen brauchen Wasser zum Wachsen und für die Fotosynthese.', 'Wachsen'],
  ['Wer war Karl der Große?', 'Karl der Große war ein Frankenkönig und wurde im Jahr 800 Kaiser.', 'Frankenkönig'],
  ['Was ist ein Adjektiv?', 'Ein Adjektiv beschreibt, wie etwas ist, zum Beispiel „schnell“.', 'beschreibt'],
  ['Wie heißt das Gegenteil von „früh“?', 'Das Gegenteil von „früh“ ist „spät“.', 'spät'],
  ['Welcher Planet ist der Sonne am nächsten?', 'Der Merkur ist der Sonne am nächsten.', 'Merkur'],
  ['Was versteht man unter Recycling?', 'Recycling bedeutet, dass Abfälle wiederverwertet werden.', 'wiederverwertet'],
  ['Nenne den Kontinent, auf dem Ägypten liegt.', 'Ägypten liegt auf dem Kontinent Afrika.', 'Afrika'],
  ['Was ist eine Quelle?', 'Eine Quelle ist die Stelle, an der ein Fluss entspringt.', 'entspringt'],
  ['Welche Aufgabe hat die Lunge?', 'Die Lunge nimmt Sauerstoff aus der Luft auf.', 'Lunge nimmt'],
  ['Wie heißt der Erfinder der Glühbirne?', 'Thomas Edison verbesserte die Glühbirne und machte sie bekannt.', 'Edison'],
  ['Was ist ein Gedicht?', 'Ein Gedicht besteht aus Versen und Strophen und reimt sich oft.', 'Strophen'],
  ['In welchem Land steht der Eiffelturm?', 'Der Eiffelturm steht in Frankreich.', 'Eiffelturm steht'],
  ['Wie viele Minuten hat eine Stunde?', 'Eine Stunde hat sechzig Minuten.', 'sechzig'],
  ['Was ist ein Magnet?', 'Ein Magnet zieht Eisen an.', 'zieht Eisen'],
  ['Wofür benutzt man einen Kompass?', 'Ein Kompass zeigt die Himmelsrichtung Norden an.', 'Kompass zeigt'],
  ['Nenne eine Folge der Industrialisierung.', 'Viele Menschen zogen vom Land in die Städte.', 'Städte'],
  ['Was ist der Unterschied zwischen Wetter und Klima?', 'Das Wetter gilt für kurze Zeit, das Klima für viele Jahre.', 'Klima für'],
  ['Was ist ein Bruch?', 'Ein Bruch besteht aus Zähler und Nenner.', 'Zähler'],
  ['Wie heißt die Ostsee-Insel mit den Kreidefelsen?', 'Die Kreidefelsen liegen auf der Insel Rügen.', 'Rügen'],
];
const EN = [
  ['What is your name?', 'My name is Anna.', 'Anna'], ['Where do you live?', 'I live in Berlin.', 'Berlin'],
  ['How old are you?', 'I am twelve years old.', 'twelve'], ['What is your favourite colour?', 'My favourite colour is green.', 'green'],
  ['Do you have a pet?', 'Yes, I have a dog called Max.', 'called Max'], ['What time do you get up?', 'I get up at seven o’clock.', 'seven'],
  ['What do you eat for breakfast?', 'I eat bread with honey for breakfast.', 'honey'], ['Who is your best friend?', 'My best friend is Tom.', 'Tom'],
  ['Which sport do you like?', 'I like playing football.', 'football'], ['How do you go to school?', 'I go to school by bike.', 'by bike'],
];
const TITLES = ['Geschichte', 'Biologie', 'Erdkunde', 'Deutsch', 'Sachunterricht', 'Politik', 'Physik', 'Religion', 'Ethik', 'Geografie'];

// ---------------------------------------------------------------- HTML-Bausteine
const pageTpl = (body, o = {}) => `<div class="page" style="${o.style || ''}">${o.frame ? '<div style="position:absolute;inset:8mm;border:1.2pt solid #333;border-radius:3mm"></div>' : ''}${body}<div class="foot">${o.foot || 'Seite 1'}</div></div>`;
const head = (rg, title) => {
  const k = rg.int(0, 3);
  const nm = k === 1 ? '<table style="width:100%;margin-bottom:5mm"><tr><td style="width:55%">Name:</td><td style="width:20%">Klasse:</td><td>Datum:</td></tr></table>' : k === 2 ? '<p style="margin-bottom:3mm;font-size:10pt;color:#444">Name: ______________________ Datum: ___________</p>' : '';
  return `${nm}<h1>${title}</h1>`;
};
const LINE_STYLES = ['border-bottom:0.6pt solid #9a9a9a', 'border-bottom:1pt dotted #777', 'border-bottom:0.7pt dashed #aaa', 'border-bottom:0.8pt solid #222', 'border-bottom:0.5pt solid #bbb'];
const wl = (id, n, st, h = 9) => `<div data-field="${id}">${Array.from({ length: n }, () => `<div data-wline="${id}" style="height:${h}mm;${st}"></div>`).join('')}</div>`;
const free = (id, h) => `<div data-field="${id}" style="height:${h}mm"></div>`;
const gridBox = (id, h) => `<div data-field="${id}" style="height:${h}mm;background-image:linear-gradient(#b8c4d0 0.5pt, transparent 0.5pt),linear-gradient(90deg,#b8c4d0 0.5pt, transparent 0.5pt);background-size:5mm 5mm;margin-top:2mm"></div>`;
const roundBox = (id, h) => `<div data-field="${id}" class="box" style="height:${h}mm;margin:1mm 0 2mm"></div>`;
const blank = (id, w = 32) => `<span class="blank" data-blank="${id}" style="width:${w}mm"></span>`;
const NUMSTYLES = [(n) => `${n}.`, (n) => `${n})`, (n) => `Aufgabe ${n}:`, (n) => `(${n})`, (n) => `Aufgabe ${n}`, (n) => `${n}`];
const qn = (num, text) => `<p class="q"><span class="n">${num}</span> ${text}</p>`;

// ---------------------------------------------------------------- Antwort-Stile
// items: [{ n: '1', text, subs?: [{ l:'a', text }] }]
export function renderAnswer(items, style, opts = {}) {
  const intro = opts.intro ?? 'Hier sind die Lösungen:';
  const outro = opts.outro ?? 'Ich hoffe, das hilft dir weiter! Sag Bescheid, wenn du noch Fragen hast.';
  const body = (it, f) => {
    const subs = (it.subs || []).map((s) => `${s.l}) ${s.text}`).join('\n');
    return f(it, it.text ? `${it.text}${subs ? '\n' : ''}` + subs : subs);
  };
  switch (style) {
    case 0: return items.map((it) => body(it, (i, t) => `${i.n}. ${t}`)).join('\n');
    case 1: return `${intro}\n\n${items.map((it) => body(it, (i, t) => `**Aufgabe ${i.n}**\n${t}`)).join('\n\n')}\n\n${outro}`;
    case 2: return items.map((it) => body(it, (i, t) => `${i.n}) ${t}`)).join('\n');
    case 3: return `${items.map((it) => body(it, (i, t) => `**${i.n}.** ${t}`)).join('\n\n')}`;
    case 4: return `${items.map((it) => body(it, (i, t) => `### Aufgabe ${i.n}\n${t}`)).join('\n\n')}\n\n${outro}`;
    case 5: return `${intro}\n\n${items.map((it) => body(it, (i, t) => `- ${t.replace(/\n/g, '\n  ')}`)).join('\n')}`; // Aufzählung ohne Nummern
    default: return items.map((it) => body(it, (i, t) => `Aufgabe ${i.n}: ${t}`)).join('\n');
  }
}
const STYLES_NUM = [0, 1, 2, 3, 4, 6, 1, 0];

// ---------------------------------------------------------------- Familien
const fam = {};

fam.frei = (rg) => {
  const n = rg.int(3, 5), qs = rg.sample(QA, n), ns = rg.pick(NUMSTYLES);
  let body = head(rg, `${rg.pick(TITLES)} – Fragen`);
  qs.forEach((x, i) => { body += qn(ns(i + 1), x[0]) + free(String(i + 1), rg.int(24, 42)) + '<div style="height:3mm"></div>'; });
  const st = rg.pick(STYLES_NUM);
  return { html: pageTpl(body, { frame: rg.f() < 0.25 }), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), st), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.linien = (rg) => {
  const n = rg.int(3, 5), qs = rg.sample(QA, n), ns = rg.pick(NUMSTYLES), ls = rg.pick(LINE_STYLES);
  let body = head(rg, `${rg.pick(TITLES)} – Übung`);
  qs.forEach((x, i) => { body += qn(ns(i + 1), x[0]) + wl(String(i + 1), rg.int(2, 4), ls, rg.pick([8, 9, 10])) + '<div style="height:3mm"></div>'; });
  const st = rg.pick(STYLES_NUM);
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), st), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.teilaufgaben = (rg) => {
  const qs = rg.sample(QA, 6), ls = rg.pick(LINE_STYLES);
  let body = head(rg, `${rg.pick(TITLES)}`);
  body += qn('1.', 'Beantworte die Fragen.');
  ['a', 'b', 'c'].forEach((l, i) => { body += `<p style="margin:2mm 0 1mm">${l}) ${qs[i][0]}</p>` + wl(`1${l}`, rg.int(1, 2), ls); });
  body += '<div style="height:4mm"></div>' + qn('2.', qs[3][0]) + wl('2', 3, ls);
  const keys = { '1a': qs[0][2], '1b': qs[1][2], '1c': qs[2][2], 2: qs[3][2] };
  const items = [{ n: 1, text: '', subs: [{ l: 'a', text: qs[0][1] }, { l: 'b', text: qs[1][1] }, { l: 'c', text: qs[2][1] }] }, { n: 2, text: qs[3][1] }];
  return { html: pageTpl(body), answer: renderAnswer(items, rg.pick([0, 1, 3, 4, 6])), keys };
};

fam.lueckensaetze = (rg) => {
  const pool = [
    ['Die Hauptstadt von Deutschland ist {}.', 'Berlin'], ['Der Rhein fließt in die {}.', 'Nordsee'], ['Wasser kocht bei {} Grad.', '100'],
    ['Ein Dreieck hat {} Ecken.', 'drei'], ['Die Sonne geht im {} auf.', 'Osten'], ['Pflanzen nehmen {} aus der Luft auf.', 'Kohlendioxid'],
    ['Der Wal ist ein {}.', 'Säugetier'], ['Im Winter fällt oft {}.', 'Schnee'], ['Der Mond umkreist die {}.', 'Erde'], ['Ein Jahr hat {} Monate.', 'zwölf'],
    ['Der Frosch ist ein {}.', 'Lurch'], ['Das Gegenteil von groß ist {}.', 'klein'],
  ];
  const n = rg.int(3, 5), its = rg.sample(pool, n), ns = rg.pick(NUMSTYLES), bw = rg.pick([26, 32, 40]);
  let body = head(rg, 'Lückentext') + '<p class="q">Fülle die Lücken aus.</p><div style="height:3mm"></div>';
  its.forEach((x, i) => { body += `<div data-field="${i + 1}" style="margin-bottom:6mm;line-height:9mm"><span class="n">${ns(i + 1)}</span> ${x[0].replace('{}', blank(String(i + 1), bw))}</div>`; });
  const full = rg.f() < 0.4;
  const items = its.map((x, i) => ({ n: i + 1, text: full ? x[0].replace('{}', `**${x[1]}**`) : x[1] }));
  return { html: pageTpl(body), answer: renderAnswer(items, rg.pick([0, 1, 2, 3, 6])), keys: Object.fromEntries(its.map((x, i) => [i + 1, [x[1]]])) };
};

fam.matheSpalten = (rg) => {
  const cols = rg.pick([2, 3]), rows = rg.int(2, 3), op = rg.pick(['+', '−', '·']);
  const cell = (id, a, b, r) => `<div data-field="${id}" style="flex:1;font-size:12pt;padding:1mm 0"><span>${id.slice(-1)}) ${a} ${op} ${b} = </span>${blank(id, 16)}</div>`;
  let body = head(rg, 'Mathe – Rechnen') + qn('1.', 'Rechne aus.');
  const items = [], keys = {};
  const sub = [];
  let k = 0;
  for (let r = 0; r < rows; r++) {
    body += '<div style="display:flex;gap:6mm;margin:3mm 0 7mm">';
    for (let c = 0; c < cols; c++) {
      const L = 'abcdefghi'[k++];
      const a = rg.int(12, 90), b = rg.int(3, 9);
      const res = op === '+' ? a + b : op === '−' ? a - b : a * b;
      body += cell(`1${L}`, a, b);
      sub.push({ l: L, text: `${res}` });
      keys[`1${L}`] = [`${res}`];
    }
    body += '</div>';
  }
  items.push({ n: 1, text: '', subs: sub });
  // zweite Aufgabe mit Linie für den Rechenweg
  body += qn('2.', 'Eine Kiste hat 24 Äpfel. Wie viele Äpfel sind in 3 Kisten? Schreibe den Rechenweg auf.') + wl('2', 2, rg.pick(LINE_STYLES));
  items.push({ n: 2, text: '24 · 3 = 72, in 3 Kisten sind 72 Äpfel.' });
  keys['2'] = '72';
  return { html: pageTpl(body), answer: renderAnswer(items, rg.pick([0, 1, 3, 6])), keys };
};

fam.gleichungen = (rg) => {
  const cols = rg.pick([2, 3]);
  let body = head(rg, 'Gleichungen lösen') + qn('1', 'Löse die Gleichung.');
  const sub = [], keys = {};
  let k = 0;
  for (let r = 0; r < 2; r++) {
    body += '<div style="display:flex;gap:8mm;margin:2mm 0 4mm">';
    for (let c = 0; c < cols; c++) {
      const L = 'abcdefghi'[k++], x = rg.int(2, 9), a = rg.int(2, 5), b = rg.int(3, 20);
      const rhs = a * x + b;
      body += `<div data-field="1${L}" style="flex:1"><div>${L}) ${a}x + ${b} = ${rhs}</div><div style="margin-top:3mm">x = ${blank('1' + L, 18)}</div></div>`;
      sub.push({ l: L, text: `x = ${x}` });
      keys[`1${L}`] = [`${x}`];
    }
    body += '</div>';
  }
  return { html: pageTpl(body), answer: renderAnswer([{ n: 1, text: '', subs: sub }], rg.pick([0, 1, 3, 4])), keys };
};

fam.wortluecken = (rg) => {
  const words = [['Wei', 'z', 'en'], ['Her', 'z', ''], ['Pla', 'tz', ''], ['Kat', 'z', 'e'], ['Spa', 'tz', ''], ['Ker', 'z', 'e'], ['Wi', 'tz', 'e'], ['Hei', 'z', 'ung'], ['Mü', 'tz', 'e'], ['Blit', 'z', ''], ['Sa', 'tz', ''], ['Her', 'z', 'og']];
  const n = rg.pick([6, 8, 10]), ws = rg.sample(words, n);
  let body = head(rg, 'Rechtschreibung') + '<p class="q">Setze z oder tz ein.</p><div style="height:3mm"></div><div data-field="1"><table style="width:100%">';
  for (let i = 0; i < n; i += 2) body += `<tr>${[ws[i], ws[i + 1]].map((w) => `<td style="height:9mm;width:50%">${w[0]}${blank('1', 10)}${w[2]}</td>`).join('')}</tr>`;
  body += '</table></div>';
  const colwise = rg.f() < 0.5;
  const order = colwise ? [...ws.filter((_, i) => i % 2 === 0), ...ws.filter((_, i) => i % 2 === 1)] : ws;
  const list = order.map((w) => `${w[0]}${w[1]}${w[2]}`);
  const st = rg.pick(['- ', '• ', '', '1. ']);
  const ans = (rg.f() < 0.5 ? 'Hier sind die ergänzten Wörter:\n\n' : '') + list.map((w, i) => (st === '1. ' ? `${i + 1}. ` : st) + w).join('\n') + '\n\nViel Erfolg!';
  return { html: pageTpl(body), answer: ans, keys: { 1: ws.map((w) => w[1]) } };
};

fam.tabelle = (rg) => {
  const tiere = [['Forelle', 'Fisch', 'Kiemen'], ['Frosch', 'Amphibie', 'Haut und Lunge'], ['Amsel', 'Vogel', 'Lunge'], ['Hund', 'Säugetier', 'Lunge'], ['Eidechse', 'Reptil', 'Lunge']];
  const n = rg.int(3, 4), ts = rg.sample(tiere, n);
  let body = head(rg, 'Biologie – Wirbeltiere') + qn('1.', 'Ergänze die Tabelle.') + '<table style="width:100%;margin-top:3mm"><tr><th style="width:30%">Tier</th><th style="width:35%">Klasse</th><th>Atmung</th></tr>';
  ts.forEach((t) => (body += `<tr><td>${t[0]}</td><td data-field="1" data-cell="1" style="height:10mm"></td><td data-field="1" data-cell="1"></td></tr>`));
  body += '</table><div style="height:10mm"></div>' + qn('2.', 'Was haben alle Wirbeltiere gemeinsam?') + wl('2', 2, rg.pick(LINE_STYLES));
  const md = `| Tier | Klasse | Atmung |\n|---|---|---|\n${ts.map((t) => `| ${t.join(' | ')} |`).join('\n')}`;
  const answer = rg.pick([`1.\n${md}\n\n2. Alle Wirbeltiere haben eine Wirbelsäule.`, `**Aufgabe 1**\n\n${md}\n\n**Aufgabe 2**\nAlle Wirbeltiere haben eine Wirbelsäule.\n\nIch hoffe, das hilft!`]);
  return { html: pageTpl(body), answer, keys: { 1: ts.flatMap((t) => [t[1], t[2]]), 2: 'Wirbelsäule' } };
};

fam.ohneNummernFrei = (rg) => {
  const n = rg.int(2, 3), qs = rg.sample(QA, n);
  let body = head(rg, `${rg.pick(TITLES)} – Lernkarte`);
  qs.forEach((x, i) => { body += `<p class="q" style="margin-top:5mm"><span class="n">${x[0].split(' ').slice(0, 3).join(' ')}</span></p><p class="q">${x[0]}</p>` + free(String(i + 1), rg.int(26, 36)); });
  const answer = `Hier die Lösungen:\n\n${qs.map((x) => `**${x[0].split(' ').slice(0, 3).join(' ')}**\n${x[1]}`).join('\n\n')}`;
  return { html: pageTpl(body), answer, keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.ohneNummernLinien = (rg) => {
  const n = rg.int(2, 4), qs = rg.sample(QA, n), ls = rg.pick(LINE_STYLES);
  let body = head(rg, `${rg.pick(TITLES)}`);
  qs.forEach((x, i) => { body += `<p class="q" style="margin-top:4mm">${x[0]}</p>` + wl(String(i + 1), rg.int(2, 3), ls); });
  const answer = rg.pick([qs.map((x) => x[1]).join('\n\n'), qs.map((x) => `- ${x[1]}`).join('\n'), `Gerne!\n\n${qs.map((x) => x[1]).join('\n\n')}\n\nViel Erfolg!`]);
  return { html: pageTpl(body), answer, keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.ohneNummernLuecken = (rg) => {
  const words = rg.sample([['Sonne', 'Mond', 'Erde'], ['Frühling', 'Sommer', 'Herbst', 'Winter'], ['rot', 'blau', 'gelb'], ['Hund', 'Katze', 'Maus', 'Vogel']], 1)[0];
  const sents = ['Am Tag scheint die', 'Der Hund bellt laut und die', 'Im Garten sitzt eine', 'Wir sehen einen großen'];
  let body = head(rg, 'Lückentext') + '<p class="q">Setze die passenden Wörter ein.</p><div data-field="1" style="line-height:11mm;margin-top:3mm">';
  words.forEach((w, i) => (body += `<p>${sents[i]} ${blank('1', 30)}.</p>`));
  body += '</div>';
  const answer = rg.pick([words.join('\n'), words.map((w) => `- ${w}`).join('\n'), words.join(', '), `Klar, hier sind die Wörter:\n${words.map((w, i) => `${i + 1}. ${w}`).join('\n')}`]);
  return { html: pageTpl(body), answer, keys: { 1: words } };
};

fam.versuche = (rg) => {
  const obs = [['Das Wasser färbt sich blau.', 'blau'], ['Der Magnet zieht die Büroklammer an.', 'Büroklammer'], ['Die Kerze erlischt unter dem Glas.', 'erlischt'], ['Das Salz löst sich im Wasser auf.', 'Salz löst'], ['Das Eis schmilzt in der Hand.', 'schmilzt']];
  const n = rg.int(2, 3), os = rg.sample(obs, n), ls = rg.pick(LINE_STYLES);
  let body = head(rg, 'Experimente');
  os.forEach((o, i) => (body += `<p class="q" style="margin-top:4mm"><span class="n">V${i + 1}:</span> Versuch ${i + 1} wird durchgeführt und genau beobachtet.</p><p class="q">Beobachtung:</p>` + wl(String(i + 1), 2, ls)));
  const answer = rg.pick([os.map((o, i) => `V${i + 1}: ${o[0]}`).join('\n'), `${os.map((o, i) => `**V${i + 1}**\nBeobachtung: ${o[0]}`).join('\n\n')}`, os.map((o, i) => `V${i + 1} – ${o[0]}`).join('\n')]);
  return { html: pageTpl(body), answer, keys: Object.fromEntries(os.map((o, i) => [i + 1, o[1]])) };
};

fam.textaufgaben = (rg) => {
  const T = [
    ['Tom kauft 3 Hefte für je 2 €. Wie viel bezahlt er?', ['3 · 2 = 6', 'Tom bezahlt 6 €.'], '6 €'],
    ['Ein Bus hat 45 Plätze. 38 sind besetzt. Wie viele sind frei?', ['45 − 38 = 7', 'Es sind 7 Plätze frei.'], '7 Plätze'],
    ['Lena spart jede Woche 4 €. Wie viel hat sie nach 8 Wochen?', ['4 · 8 = 32', 'Lena hat 32 € gespart.'], '32 €'],
    ['Eine Klasse hat 28 Kinder. Sie bilden 4 gleiche Gruppen. Wie groß ist eine Gruppe?', ['28 : 4 = 7', 'Jede Gruppe hat 7 Kinder.'], '7 Kinder'],
  ];
  const n = rg.int(2, 3), ts = rg.sample(T, n), ls = rg.pick(LINE_STYLES);
  let body = head(rg, 'Textaufgaben');
  ts.forEach((t, i) => (body += qn(`${i + 1}.`, t[0]) + `<div data-field="${i + 1}"><div style="height:10mm"></div><p style="margin:0">Rechnung: <span data-wline="${i + 1}" style="display:inline-block;width:110mm;${ls}">&nbsp;</span></p><div style="height:4mm"></div><p style="margin:0">Antwort: <span data-wline="${i + 1}" style="display:inline-block;width:120mm;${ls}">&nbsp;</span></p></div><div style="height:6mm"></div>`));
  const items = ts.map((t, i) => ({ n: i + 1, text: `Rechnung: ${t[1][0]}\nAntwort: ${t[1][1]}` }));
  return { html: pageTpl(body), answer: renderAnswer(items, rg.pick([0, 1, 3, 6])), keys: Object.fromEntries(ts.map((t, i) => [i + 1, t[2]])) };
};

fam.kariert = (rg) => {
  const n = rg.int(2, 3), qs = rg.sample(QA, n);
  let body = head(rg, 'Rechnen und Schreiben');
  qs.forEach((x, i) => (body += qn(`${i + 1}.`, x[0]) + gridBox(String(i + 1), rg.int(22, 34))));
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick([0, 1, 3])), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.kaesten = (rg) => {
  const n = rg.int(3, 4), qs = rg.sample(QA, n), ns = rg.pick(NUMSTYLES);
  let body = head(rg, `${rg.pick(TITLES)} – Kästen`);
  qs.forEach((x, i) => (body += qn(ns(i + 1), x[0]) + roundBox(String(i + 1), rg.int(18, 30))));
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick(STYLES_NUM)), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.zweiSpalten = (rg) => {
  const n = 6, qs = rg.sample(QA, n), ls = rg.pick(LINE_STYLES);
  const col = (from) => qs.slice(from, from + 3).map((x, i) => qn(`${from + i + 1}.`, x[0]) + wl(String(from + i + 1), 2, ls, 9) + '<div style="height:3mm"></div>').join('');
  const body = head(rg, 'Zwei Spalten') + `<div style="display:flex;gap:10mm"><div style="flex:1">${col(0)}</div><div style="flex:1">${col(3)}</div></div>`;
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick([0, 1, 2, 3])), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.zweiSeiten = (rg) => {
  const qs = rg.sample(QA, 6), ls = rg.pick(LINE_STYLES), ns = rg.pick(NUMSTYLES);
  const mkp = (from, foot) => pageTpl((from === 0 ? head(rg, `${rg.pick(TITLES)}`) : '<h1>Fortsetzung</h1>') + qs.slice(from, from + 3).map((x, i) => qn(ns(from + i + 1), x[0]) + wl(String(from + i + 1), 3, ls) + '<div style="height:8mm"></div>').join(''), { foot });
  return { html: mkp(0, 'Seite 1') + mkp(3, 'Seite 2'), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick([0, 1, 3, 4])), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.englisch = (rg) => {
  const qs = rg.sample(EN, rg.int(3, 5)), ls = rg.pick(LINE_STYLES), ns = rg.pick(NUMSTYLES);
  let body = head(rg, 'English – Questions');
  qs.forEach((x, i) => (body += qn(ns(i + 1), x[0]) + wl(String(i + 1), 1, ls, 10) + '<div style="height:3mm"></div>'));
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick(STYLES_NUM)), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.frageAntwortTabelle = (rg) => {
  const qs = rg.sample(EN, 3);
  const body = head(rg, 'Questions') + '<table style="width:100%"><tr><th style="width:50%">Question</th><th>Answer</th></tr>' + qs.map((x, i) => `<tr><td style="height:14mm"><span class="n">${i + 1}.</span> ${x[0]}</td><td data-field="${i + 1}"></td></tr>`).join('') + '</table>';
  return { html: pageTpl(body), answer: renderAnswer(qs.map((x, i) => ({ n: i + 1, text: x[1] })), rg.pick([0, 1, 2])), keys: Object.fromEntries(qs.map((x, i) => [i + 1, x[2]])) };
};

fam.lueckenMitWortliste = (rg) => {
  const sets = [['Wurzel', 'Stängel', 'Blatt', 'Blüte'], ['Herz', 'Lunge', 'Leber', 'Niere'], ['Nord', 'Süd', 'Ost', 'West']];
  const ws = rg.pick(sets), sents = ['Die {} nimmt Wasser auf.', 'Der {} trägt das Blatt.', 'Das {} macht Zucker.', 'Die {} lockt Bienen an.'];
  let body = head(rg, 'Bauteile') + `<p class="q" style="border:0.8pt solid #333;padding:2mm;margin-bottom:4mm">Wörter: ${ws.join(' · ')}</p><div data-field="1" style="line-height:11mm">`;
  ws.forEach((w, i) => (body += `<p>${i + 1}. ${sents[i].replace('{}', blank('1', 30))}</p>`));
  body += '</div>';
  return { html: pageTpl(body), answer: rg.pick([ws.map((w, i) => `${i + 1}. ${w}`).join('\n'), ws.join(', '), `Gern!\n${ws.map((w) => `- ${w}`).join('\n')}`]), keys: { 1: ws } };
};

// ---------------------------------------------------------------- Zusammenstellung
const PLAN = [
  ['frei', 6], ['linien', 7], ['teilaufgaben', 5], ['lueckensaetze', 6], ['matheSpalten', 6], ['gleichungen', 4], ['wortluecken', 5], ['tabelle', 4],
  ['ohneNummernFrei', 4], ['ohneNummernLinien', 5], ['ohneNummernLuecken', 4], ['versuche', 4], ['textaufgaben', 4], ['kariert', 3], ['kaesten', 4],
  ['zweiSpalten', 4], ['zweiSeiten', 3], ['englisch', 3], ['frageAntwortTabelle', 2], ['lueckenMitWortliste', 3],
];
export const SHEETS3 = PLAN.flatMap(([name, n], fi) => Array.from({ length: n }, (_, i) => {
  const rg = mk(1000 * (fi + 1) + 17 * i + 3);
  const s = fam[name](rg);
  return { name: `gen-${name}-${i + 1}`, ...s };
}));

// Unabhängige Kontrollmenge: andere Zufallsstarts und andere Verteilung (nicht zum Verbessern der App benutzt)
const PLAN4 = [['frei', 6], ['linien', 6], ['teilaufgaben', 4], ['lueckensaetze', 6], ['matheSpalten', 4], ['gleichungen', 4], ['wortluecken', 4], ['tabelle', 3],
  ['ohneNummernFrei', 4], ['ohneNummernLinien', 4], ['ohneNummernLuecken', 3], ['versuche', 3], ['textaufgaben', 4], ['kariert', 3], ['kaesten', 3],
  ['zweiSpalten', 4], ['zweiSeiten', 4], ['englisch', 4], ['frageAntwortTabelle', 3], ['lueckenMitWortliste', 3]];
export const SHEETS4 = PLAN4.flatMap(([name, n], fi) => Array.from({ length: n }, (_, i) => {
  const rg = mk(777000 + 1301 * (fi + 1) + 97 * i + 11);
  return { name: `hold-${name}-${i + 1}`, ...fam[name](rg) };
}));
