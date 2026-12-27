// Siebte Reihe: Lücken mitten im Wort („Wei__en“, „Hun__“, „Schr__nke“), aus Bausteinen mit festem Zufall.
//   run.mjs --set7            zum Verbessern der App benutzt
//   run.mjs --set8            Kontrollmenge: andere Zufallsstarts und zusätzlich Themen, die in --set7 nicht vorkommen
const rng = (seed) => {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const o = { f, int: (x, y) => x + Math.floor(f() * (y - x + 1)), pick: (l) => l[Math.floor(f() * l.length)] };
  o.mix = (l) => { const c = [...l], r = []; while (c.length) r.push(c.splice(Math.floor(f() * c.length), 1)[0]); return r; };
  return o;
};
const seite = (body) => `<div class="page">${body}<div class="foot">Seite 1</div></div>`;
// „Wei|z|en“: vor der Lücke, in der Lücke, dahinter
const W = (s) => s.trim().split(/\s+/).map((w) => w.split('|'));
const THEMEN = {
  z: { q: 'z oder tz', w: W('Wei|z|en Her|z| Pla|tz| Ka|tz|e Spa|tz| Ker|z|e Wi|tz|e Hei|z|ung Mü|tz|e Bli|tz| Sa|tz| Her|z|og Pil|z| Hi|tz|e Spi|tz|e Kreu|z| Ne|tz| Sal|z| Ar|z|t Schmer|z| Pfü|tz|e Hol|z| Ta|tz|e Gewür|z|') },
  k: { q: 'k oder ck', w: W('Bä|ck|er Ha|k|en Glo|ck|e Mü|ck|e Schau|k|el De|ck|e Wol|k|e Brü|ck|e Par|k| Zu|ck|er Pa|k|et Ja|ck|e Ro|ck| Ban|k| So|ck|e Schne|ck|e Gur|k|e Dre|ck| Pau|k|e Lü|ck|e') },
  s: { q: 's, ss oder ß', w: W('Stra|ß|e Wa|ss|er Ha|s|e Fu|ß| Schlü|ss|el Na|s|e Ta|ss|e Gru|ß| Kla|ss|e Ho|s|e Strau|ß| Me|ss|er Rei|s|e Ki|ss|en Spa|ß| Ro|s|e Nu|ss| Fü|ß|e') },
  ie: { q: 'i oder ie', w: W('W|ie|se T|i|sch B|ie|ne K|i|nd Br|ie|f F|i|sch Z|ie|ge B|i|ld Sp|ie|l W|i|nd L|ie|be M|i|lch R|ie|se H|i|mmel T|ie|r Sch|i|ff Fl|ie|ge R|i|ng') },
  dt: { q: 'd oder t', w: W('Hun|d| Bro|t| Wal|d| Zel|t| Kin|d| Hu|t| Ra|d| Boo|t| Han|d| Bre|tt| Fel|d| Hef|t| Aben|d| Gel|d| Wel|t| Mon|d| Bar|t| San|d|').filter((o) => o[1].length === 1) },
  ae: { q: 'e oder ä', w: W('|Ä|pfel B|ä|ume Gl|ä|ser H|e|cke Bl|ä|tter R|ä|der T|e|ller K|ä|lte F|e|nster St|ä|dte M|e|sser N|ä|chte Z|e|lt W|ä|lder B|e|rge B|ä|nke').filter((o) => o[0]) },
  vf: { q: 'V oder F', w: W('|V|ogel |F|isch |V|ater |F|enster |V|ase |F|lasche |V|ulkan |F|eder |V|erkehr |F|amilie |V|iertel |F|uchs |V|orhang |F|reund') },
  mm: { q: 'einen oder zwei Mitlaute', w: W('So|nn|e Ha|mm|er Bru|m|men Te|ll|er Bla|tt| Schi|ff| Ke|ll|er Ka|nn|e Bre|tt| Schwi|mm|bad Pu|pp|e Ka|mm| Sta|ll| Kla|mm|er Ba|ll| Spi|nn|e Te|pp|ich').filter((o) => o[0] !== 'Bru') },
};
// nur in der Kontrollmenge
const NEU = {
  bp: { q: 'b oder p', w: W('Kor|b| Lam|p|e Gra|b| Rau|p|e Die|b| Hu|p|e Stau|b| Sie|b| Tul|p|e Kal|b| O|p|a Lau|b| Pa|p|ier Kre|b|s Schna|b|el') },
  gk: { q: 'g oder k', w: W('Zu|g| Bur|g| Wer|k| Ber|g| Schran|k| Ta|g| Köni|g| Volk|s|fest Ban|k| We|g| Köf|f|er Zwer|g| Fabri|k| Käfi|g| Honi|g| Musi|k|').filter((o) => /[gk]/.test(o[1])) },
  h: { q: 'h, wenn nötig', w: W('Fa|h|ne Stu|h|l Za|h|n Mü|h|le U|h|r Hu|h|n Rei|h|e Ze|h|n Bo|h|ne Wo|h|nung Ja|h|r Fe|h|ler Ku|h| Schu|h|e') },
  eu: { q: 'eu oder äu', w: W('B|äu|me |Eu|le H|äu|ser L|eu|te Kr|äu|ter Fr|eu|nd M|äu|se F|eu|er Z|äu|ne H|eu|te R|äu|ber B|eu|le Tr|äu|me Sch|eu|ne') },
};
const SATZ = { // ganze Sätze mit einem Lückenwort
  dt: ['Der Hun|d| bellt laut.', 'Das Bro|t| ist frisch.', 'Im Wal|d| ist es dunkel.', 'Wir schlafen im Zel|t|.', 'Das Kin|d| lacht.', 'Sein Hu|t| ist blau.', 'Das Ra|d| ist neu.', 'Das Boo|t| schaukelt.', 'Am Aben|d| lese ich.', 'Das Hef|t| ist voll.'],
  z: ['Die Ka|tz|e schläft.', 'Auf dem Pla|tz| steht ein Baum.', 'Die Ker|z|e brennt.', 'Der Bli|tz| ist hell.', 'Das Her|z| klopft.', 'Seine Mü|tz|e ist rot.', 'Der Ar|z|t hilft mir.', 'Im Ne|tz| sind Fische.', 'Der Wi|tz| war gut.', 'Die Hei|z|ung ist warm.'],
  s: ['Die Stra|ß|e ist lang.', 'Das Wa|ss|er ist kalt.', 'Der Ha|s|e hoppelt.', 'Mein Fu|ß| tut weh.', 'Wo ist der Schlü|ss|el?', 'Die Ta|ss|e ist leer.', 'Die Rei|s|e war schön.', 'Das macht Spa|ß|.', 'Das Me|ss|er ist scharf.', 'Die Ro|s|e duftet.'],
};
function wort(rg, themen) {
  const T = themen[rg.pick(Object.keys(themen))], art = rg.pick(['tabelle', 'tabelle', 'spalten', 'spalten', 'nummern', 'fluss', 'satz']);
  const breit = rg.pick([7, 9, 11, 14]), pt = rg.pick([11, 12, 13, 14]), font = rg.pick(['', '', "font-family:'DejaVu Sans',Verdana,sans-serif;", "font-family:'Liberation Serif',serif;"]);
  const strich = rg.f() < 0.25; // „Wei___en“ mit Unterstrichen statt einer Linie
  const luecke = () => (strich ? `<span class="blank" data-blank="1" style="border-bottom:none;width:auto">${'_'.repeat(Math.max(3, Math.round(breit / 2.4)))}</span>` : `<span class="blank" data-blank="1" style="width:${breit}mm"></span>`);
  const zeig = (w) => `${w[0]}${luecke()}${w[2]}`, stil = `font-size:${pt}pt;${font}`;
  let ws, inhalt, q = T.q, saetze = null;
  if (art === 'satz') {
    const k = rg.pick(Object.keys(SATZ));
    q = THEMEN[k].q;
    saetze = rg.mix(SATZ[k]).slice(0, rg.int(6, 9)).map((s) => s.split('|'));
    ws = saetze;
    inhalt = saetze.map((w, i) => `<div style="line-height:9.5mm">${i + 1}. ${zeig(w)}</div>`).join('');
  } else {
    const sp = art === 'nummern' ? 2 : rg.pick([2, 3, 3, 4]), n = Math.min(sp * rg.int(3, 5), Math.floor(T.w.length / sp) * sp);
    ws = rg.mix(T.w).slice(0, n);
    const z = rg.pick([8, 9, 10.5]), Z = Array.from({ length: n / sp }, (_, i) => ws.slice(i * sp, (i + 1) * sp));
    if (art === 'tabelle') inhalt = `<table style="width:100%">${Z.map((r) => `<tr>${r.map((w) => `<td style="height:${z}mm;width:${100 / sp}%">${zeig(w)}</td>`).join('')}</tr>`).join('')}</table>`;
    else if (art === 'fluss') inhalt = `<div style="line-height:10mm">${ws.map((w) => `<span style="white-space:nowrap">${zeig(w)}</span>`).join(rg.pick([', ', ' – ', ' &nbsp; &nbsp; ']))}</div>`;
    else inhalt = Z.map((r, i) => `<div style="display:flex;height:${z}mm">${r.map((w, j) => `<span style="width:${100 / sp}%">${art === 'nummern' ? `${i * sp + j + 1}. ` : ''}${zeig(w)}</span>`).join('')}</div>`).join('');
  }
  const ganz = (w) => w.join(''), fett = (w) => `${w[0]}**${w[1]}**${w[2]}`, f = art === 'satz' ? rg.pick(['ganz', 'fett', 'wort']) : rg.pick(['ganz', 'ganz', 'fett', 'gruppen', 'komma']);
  const nur = (w) => w.join('').split(/\s+/).find((_, i, l) => { let p = 0; for (let k = 0; k < i; k++) p += l[k].length + 1; return p <= w[0].length && p + l[i].length >= w[0].length; }).replace(/[.?!]$/, '');
  const pkt = art === 'satz' || art === 'nummern' ? (i) => `${i + 1}. ` : rg.pick([() => '- ', () => '• ', () => '', (i) => `${i + 1}. `]);
  let ans = f === 'komma' ? ws.map(ganz).join(', ') : ws.map((w, i) => pkt(i) + (f === 'fett' ? fett(w) : f === 'wort' ? nur(w) : ganz(w))).join('\n');
  if (f === 'gruppen') { const G = {}; for (const w of ws) (G[w[1].toLowerCase()] ||= []).push(ganz(w)); ans = Object.entries(G).map(([k, l]) => `Wörter mit ${k}: ${l.join(', ')}`).join('\n'); }
  if (rg.f() < 0.5) ans = `Hier sind die ergänzten Wörter:\n\n${ans}`;
  const body = `<h1>${rg.pick(['Rechtschreibung', 'Richtig schreiben', 'Übungsblatt Deutsch'])}</h1><p class="q" style="margin:4mm 0 3mm">${rg.pick([`Setze ${q} ein.`, `Setze richtig ein: ${q}`, `Ergänze die fehlenden Buchstaben: ${q}.`])}</p><div data-field="1" style="${stil}">${inhalt}</div>`;
  return { html: seite(body), answer: ans, keys: { 1: ws.map((w) => w[1]) } };
}
const reihe = (pre, s0, n, themen) => Array.from({ length: n }, (_, i) => ({ name: `${pre}wort-${i + 1}`, ...wort(rng(s0 + 41 * i), themen) }));
export const SHEETS7 = reihe('', 71000, 40, THEMEN);
export const SHEETS8 = [...reihe('hold-', 880021, 24, THEMEN), ...reihe('hold-neu-', 990017, 16, NEU)];
