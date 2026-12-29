// Arbeitsblatt im Chat (ChatGPT, Claude): liest das Blatt, schreibt die Antworten der KI in der eigenen Handschrift hinein,
// zeigt der KI das Ergebnis mit nummerierten Stellen und übernimmt ihre Verbesserungen. Läuft in der Karte des Chats; die Hülle mit
// der Verbindung zum Chat ist scripts/chat/blatt.js, vermittelt wird über scripts/chat-arbeitsblatt.mjs.
// Dasselbe Programm läuft auf der Seite /blatt (js/blatt-seite.js, card.page): für Chats, in denen das Bild nicht ankommt.
// Achtung: ohne localStorage und mit fremder Adresse, alles muss über import.meta.url oder card.base geladen werden.
import { analyzeSheet, fillSheet, PT_MM } from './worksheet.js';
import { loadWorksheet } from './pdfimport.js';
import { applyEdits, placesOf, report, takeFixes } from './ws-stellen.js';
import { drawSheet, jpegOf, sheetGoodnotes, sheetPdf, sheetPng } from './ws-datei.js';
import { openFont } from './chat-blatt.js';
import { analyzeTemplate } from './goodnotes.js';
import { drawStrokes } from './render.js';
import { inkOf, loadSample, sampleGlyphs } from './ausgabe.js';
import { tidy } from './ersatz.js';
import { assignAnswers, shareRoom, splitAnswers } from './ws-blaetter.js';

const T = {
  de: {
    load: 'Ich lade dein Blatt …', read: 'Ich lese das Blatt …', write: 'Ich schreibe …', pick: 'Blatt auswählen', pickInfo: 'Die Antworten sind fertig. Wähl dein Arbeitsblatt hier aus (Foto, Screenshot oder PDF, auch mehrere), dann trage ich sie ein.', web: 'Auf der Website auswählen', webInfo: 'Die Antworten sind fertig, nur dein Bild kam hier nicht an. Tipp auf den Knopf und wähl dein Blatt auf unserer Website aus.', one: (a, b) => `Blatt ${a} von ${b}`, again: 'Dieses Blatt lag eine Stunde bereit und ist jetzt gelöscht. Wähl es noch einmal aus, dann trage ich die Antworten wieder ein.',
    gone: 'Dieses Blatt lag eine Stunde bereit und ist jetzt gelöscht. Schick es im Chat noch einmal.', bad: 'Diese Datei ließ sich nicht lesen. Nimm ein PDF, JPG oder PNG.', net: 'Keine Verbindung. Prüf dein Internet.', retry: 'Nochmal versuchen', nofont: 'Diese Verbindung gibt es nicht mehr. Hol dir in der App deine neue Adresse und füg sie im Chat neu hinzu.', renew: 'Neue Adresse holen',
    prev: 'Zurück', next: 'Weiter', page: (a, b) => `${a} von ${b}`, save: 'Sichern', pen: 'Schrift', gn: 'GoodNotes', pdf: 'PDF', png: 'Bild', check: 'Nochmal prüfen', checkTab: 'Prüfen', tipShort: 'Tipp auf eine Antwort, um sie zu ändern.', color: 'Farbe', custom: 'Eigene Farbe', colors: ['Blau', 'Schwarz', 'Hellblau', 'Rot', 'Grün', 'Lila'], gross: 'Schriftgröße', chaos: 'Unordentlichkeit',
    tip: 'Tipp auf eine Antwort, um sie zu ändern oder zu verschieben. Tipp auf eine leere Stelle, um dort zu schreiben.', text: 'Text an dieser Stelle', smaller: 'Kleiner', bigger: 'Größer', del: 'Löschen', done: 'Fertig', move: 'Ausgewählte Antwort. Mit den Pfeiltasten verschieben.', alt: 'Dein ausgefülltes Arbeitsblatt',
    making: 'Einen Moment …', saved: 'Gesichert.', opened: 'Die Datei öffnet sich im Browser.', nosave: 'Das hat nicht geklappt. Probier es nochmal.', unread: 'Ich konnte den Text auf dem Blatt hier nicht lesen. Die Antworten können deshalb falsch sitzen, bis sie geprüft sind.', asked: 'Das Blatt wird geprüft.', noask: 'Schreib in den Chat: „Prüf das Blatt nochmal.“', fixed: (n) => (n === 1 ? '1 Stelle verbessert.' : `${n} Stellen verbessert.`), missing: (l) => `Fehlt noch in deiner Schrift: ${l}`, short: 'Nur die ersten 8 Seiten sind hier.',
    msgFirst: 'Das Blatt ist ausgefüllt. Prüf bitte, ob alles an der richtigen Stelle steht.', msgAgain: 'Prüf das ausgefüllte Blatt bitte nochmal und verbessere, was nicht passt.',
  },
  en: {
    load: 'Loading your sheet …', read: 'Reading the sheet …', write: 'Writing …', pick: 'Choose the sheet', pickInfo: 'The answers are ready. Choose your worksheet here (photo, screenshot or PDF, several are fine) and I will write them in.', web: 'Choose on the website', webInfo: 'The answers are ready, but your picture did not arrive here. Tap the button and choose your sheet on our website.', one: (a, b) => `Sheet ${a} of ${b}`, again: 'This sheet was kept for one hour and is now deleted. Choose it once more and I will write the answers in again.',
    gone: 'This sheet was kept for one hour and is now deleted. Send it in the chat again.', bad: 'This file could not be read. Use a PDF, JPG or PNG.', net: 'No connection. Check your internet.', retry: 'Try again', nofont: 'This connection no longer exists. Get your new address in the app and add it to the chat again.', renew: 'Get a new address',
    prev: 'Back', next: 'Next', page: (a, b) => `${a} of ${b}`, save: 'Save', pen: 'Writing', gn: 'GoodNotes', pdf: 'PDF', png: 'Picture', check: 'Check again', checkTab: 'Check', tipShort: 'Tap an answer to change it.', color: 'Colour', custom: 'Custom colour', colors: ['Blue', 'Black', 'Light blue', 'Red', 'Green', 'Purple'], gross: 'Text size', chaos: 'Messiness',
    tip: 'Tap an answer to change or move it. Tap an empty place to write there.', text: 'Text in this place', smaller: 'Smaller', bigger: 'Larger', del: 'Delete', done: 'Done', move: 'Selected answer. Move it with the arrow keys.', alt: 'Your filled worksheet',
    making: 'One moment …', saved: 'Saved.', opened: 'The file opens in your browser.', nosave: 'That did not work. Try again.', unread: 'I could not read the text on the sheet here. The answers may be in the wrong place until they are checked.', asked: 'The sheet is being checked.', noask: 'Write in the chat: “Check the sheet again.”', fixed: (n) => (n === 1 ? '1 place corrected.' : `${n} places corrected.`), missing: (l) => `Still missing in your handwriting: ${l}`, short: 'Only the first 8 pages are here.',
    msgFirst: 'The sheet is filled in. Please check that everything is in the right place.', msgAgain: 'Please check the filled sheet again and correct what is not right.',
  },
};
const INKS = ['#1f2f6b', '#1c1c1e', '#0b5bd3', '#b3261e', '#1d7a46', '#6b2fa3'];
const CSS = `
#karte{display:grid;gap:10px}
#blattrahmen{position:relative;overflow:hidden;border:1px solid var(--li);border-radius:10px;background:#fff}
#blattrahmen canvas{display:block;width:100%;cursor:pointer}
#blattrahmen canvas:focus-visible{outline:2px solid var(--ac);outline-offset:-2px}
#griff{position:absolute;touch-action:none;cursor:move;border:2px solid #2948cc;border-radius:6px;background:rgba(41,72,204,.08)}
#griff:focus-visible{outline:2px solid #2948cc;outline-offset:2px}
.reihe{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#seiten{justify-content:center;font-size:14px}
#aendern input{flex:1 1 180px;min-width:0;min-height:44px;padding:0 12px;font:inherit;font-size:16px;color:var(--fg);background:var(--bg);border:1px solid var(--li);border-radius:10px}
#aendern button{min-width:44px}
#schrift{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;font-size:13px}
#schrift label.r{display:grid;grid-template-columns:1fr auto;gap:0 6px}
#schrift output{color:var(--mu);font-variant-numeric:tabular-nums}
#schrift input[type=range]{grid-column:1/-1;width:100%;height:30px;margin:0;accent-color:var(--ac)}
#farben{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#farben button,#farben label{position:relative;overflow:hidden;width:34px;height:34px;min-height:0;padding:0;border-radius:50%;border:2px solid var(--bg);box-shadow:0 0 0 1px color-mix(in srgb,var(--mu) 60%,transparent);background:var(--c);cursor:pointer}
#farben label{background:conic-gradient(#e33,#ea3,#3b5,#39e,#83d,#e33)}
#farben input{position:absolute;inset:0;opacity:0;width:100%;height:100%}
#farben [aria-pressed=true],#farben .an{box-shadow:0 0 0 2px var(--ac)}
#farben label:focus-within{outline:2px solid var(--ac);outline-offset:3px}
#reiter{display:none;border-bottom:1px solid var(--li)}
#reiter button{flex:1;border:0;border-bottom:2px solid transparent;border-radius:0;background:none;color:var(--mu)}
#reiter [aria-pressed=true]{color:var(--fg);font-weight:600;border-color:var(--ac)}
#karte p{margin:0 2px;font-size:14px}#karte #tipp{font-size:13px;color:var(--mu)}
.klein #reiter{display:flex;gap:0}.klein #reiter+*{min-height:44px}
.klein #sichern button{flex:1;padding:0 6px}
.klein:not([data-tab=schrift]) #schrift,.klein[data-tab=schrift] #sichern,.klein[data-tab=sichern] #pruefen,.klein[data-tab=pruefen] #sichern [data-art]{display:none}
.klein #aendern{gap:8px}.klein #aendern input{flex:1 1 calc(100% - 104px)}.klein #weg,.klein #fertig{flex:1}
.klein.aendert #tipp,.klein[data-tab=schrift] #tipp{display:none}
.klein #seiten{justify-content:space-between}
.aendert #reiter,.aendert #sichern,.aendert #schrift{display:none!important}
`;
const HTML = `
<div id="blattrahmen"><canvas id="blatt" tabindex="0" role="img"></canvas><div id="griff" tabindex="0" role="button" hidden></div></div>
<div class="reihe" id="seiten" hidden><button type="button" id="zurueck"></button><span id="nr"></span><button type="button" id="vor"></button></div>
<div class="reihe" id="aendern" role="group" hidden><input id="wort" type="text" autocomplete="off" maxlength="600"><button type="button" id="minus">−</button><button type="button" id="plus">+</button><button type="button" id="weg"></button><button type="button" id="fertig" class="haupt"></button></div>
<div class="reihe" id="reiter" role="group"><button type="button" data-tab="sichern"></button><button type="button" data-tab="schrift"></button><button type="button" data-tab="pruefen"></button></div>
<div class="reihe" id="sichern" role="group"><button type="button" class="haupt" data-art="goodnotes"></button><button type="button" data-art="pdf"></button><button type="button" data-art="png"></button><button type="button" id="pruefen"></button></div>
<div id="schrift" role="group"><label class="r"><span id="t-gross"></span><output id="w-gross"></output><input type="range" id="r-gross" min="50" max="160"></label><label class="r"><span id="t-chaos"></span><output id="w-chaos"></output><input type="range" id="r-chaos" min="0" max="100"></label><div id="farben" role="group"></div></div>
<p id="meldung" role="status" hidden></p>
<p id="tipp"></p>`;

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const late = (p, ms) => Promise.race([p, sleep(ms).then(() => Promise.reject(new Error('Zeit')))]);
const phone = matchMedia('(max-width:480px)');
let card = null; // von der Hülle: { sheet_id, base, host, request, open, size, button }
let t = T.de;

const st = {
  local: false, // Server kennt das Blatt nicht mehr: nur anzeigen, ändern und sichern
  answers: '', name: 'Arbeitsblatt', ticket: '', raw: null, pen: null, gross: 100, chaos: 35,
  sheet: null, // alle Blätter hintereinander, wie ein Blatt mit mehreren Seiten
  groups: [], // [{ sheet, analysis, text, from }]: Blätter mit eigenen Antworten; from = Seiten davor
  base: [], places: [], pageOpts: null, numbers: new Map(), missing: [],
  edits: {}, // Verbesserungen der KI und von Hand, siehe applyEdits
  round: 0, // so viele Verbesserungen der KI sind drin
  blick: 0, view: 0, sel: null, active: Date.now(),
};

// ------------------------------------------------------------------ Server
const api = (part = '') => `${card.base}/api/chat-blatt/${card.sheet_id}${part}`;
const post = (part, body) => fetch(api(part), { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body) });

async function load() {
  wait(t.load);
  let r;
  try {
    r = await late(fetch(api()), 20_000);
  } catch (_) {
    return stop(t.net, t.retry, load);
  }
  if (r.status === 404) return expired();
  const d = r.ok && (await r.json().catch(() => null));
  if (!d) return stop(t.net, t.retry, load);
  if (!d.font) return stop(t.nofont, t.renew, () => card.open(`${card.base}/?verbinden`));
  Object.assign(st, { answers: d.answers, name: d.name, ticket: d.ticket, blick: d.blick, fixes: d.fixes, fixNr: d.fix_nr });
  setFont(d.font);
  if (d.stand) {
    st.edits = d.stand.edits || {};
    st.round = d.stand.round || 0;
    st.numbers = new Map(d.stand.numbers || []);
    Object.assign(st, { gross: d.stand.gross ?? st.gross, chaos: d.stand.chaos ?? st.chaos });
    if (d.stand.color) st.pen.color = d.stand.color;
  }
  const types = d.files || [];
  if ((!types.length || types.includes('')) && !(await fetchLost(types, d.ids || []))) return choose();
  try {
    const list = [];
    for (let i = 0; i < Math.max(1, types.length); i++) {
      const f = await late(fetch(api(`/datei?n=${i}`)), 60_000);
      if (!f.ok) return choose(t.again);
      list.push(new File([await f.blob()], st.name, { type: f.headers.get('content-type') || types[i] }));
    }
    await open(list);
    if (later) (later = false), await call();
  } catch (err) {
    console.error('Arbeitsblatt', err);
    choose(t.bad);
  }
}

/** ChatGPT hat nur die Kennung einer Datei geschickt: Adresse hier in der Karte erfragen, der Server holt sie dann. → alle da? */
async function fetchLost(types, ids) {
  const ask = window.openai?.getFileDownloadUrl;
  if (!ask || !ids.length || ids.some((id, i) => !id && !types[i])) return false;
  try {
    for (const [i, fileId] of ids.entries()) {
      if (types[i]) continue;
      const got = await late(ask.call(window.openai, { fileId }), 15_000);
      const r = await late(post(`/datei?n=${i}&von=${ids.length}&art=adresse`, { url: got?.downloadUrl || got?.download_url }), 40_000);
      if (!r.ok) return false;
      types[i] = 'da';
    }
    return true;
  } catch (err) {
    console.warn('Datei nicht nachgeladen', err?.message);
    return false;
  }
}

/** Nach einer Stunde: Die Antworten stehen noch im Chat, das Blatt wählt der Nutzer neu. Die Schrift holt das Werkzeug load_letters. */
async function expired() {
  const answers = card.host.input?.answers || window.openai?.toolInput?.answers;
  if (!answers) return stop(t.gone);
  st.local = true;
  const own = await letters(answers);
  if (!own) return stop(t.gone);
  Object.assign(st, { answers, ticket: own.t || '', name: card.host.input?.title || st.name });
  setFont(own);
  choose(t.again);
}

async function tool(name, args) {
  for (const call of [() => card.request('tools/call', { name, arguments: args }), () => window.openai?.callTool?.(name, args)]) {
    try {
      const r = await late(Promise.resolve(call()), 8000);
      if (r?.structuredContent) return r.structuredContent;
    } catch (_) {
      /* nächster Weg */
    }
  }
  return null;
}
const letters = async (text, more = {}) => (await tool('load_letters', { text: `${text.slice(0, 6000)}`, ...more }))?.font || null;

function setFont(raw) {
  st.raw = openFont(raw);
  st.pen = { ...st.raw.pen };
  st.gross = st.raw.mein.gross;
  st.chaos = st.raw.mein.chaos;
}

// ------------------------------------------------------------------ Hinweise, Blatt wählen
function wait(text) {
  $('warten').hidden = false;
  $('warten').textContent = text;
  $('karte').hidden = true;
  $('knopf2')?.remove();
  card.button('');
  card.size();
}
function stop(text, label = '', run, label2 = '', run2 = null) {
  wait(text);
  card.button(label, run);
  if (label2) {
    const b = document.createElement('button');
    Object.assign(b, { type: 'button', id: 'knopf2', textContent: label2, onclick: run2 });
    b.style.cssText = 'display:block;margin:-14px auto 24px';
    $('knopf').after(b);
  }
  card.size();
}
let sayTimer = 0;
function say(text, ms = 0) {
  clearTimeout(sayTimer);
  $('meldung').textContent = text;
  $('meldung').hidden = !text;
  if (ms) sayTimer = setTimeout(say, ms, '');
  fit();
}

/** In der ChatGPT-App auf iPhone und iPad öffnet sich in der Karte keine Dateiauswahl: dort geht es nur über unsere Seite */
const noPicker = () => !!window.openai && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
let later = false; // das Blatt kam erst nach der Antwort der KI: danach im Chat zum Prüfen rufen

function choose(text = '') {
  const web = !card.page && !st.local, toWeb = () => (card.open(`${card.base}/blatt#${card.sheet_id}`), watch());
  if (web) watch();
  if (web && noPicker()) return stop(t.webInfo, t.web, toWeb);
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = 'application/pdf,image/jpeg,image/png,image/webp,image/heic,.pdf';
  input.hidden = true;
  input.id = 'datei';
  $('datei')?.remove();
  document.body.append(input);
  input.onchange = async () => {
    const files = [...input.files].slice(0, 6);
    if (!files.length) return;
    watching++;
    const sent = st.local ? null : upload(files).catch(() => null); // für ein erneutes Öffnen
    if (st.name === 'Arbeitsblatt') st.name = files[0].name.replace(/\.\w+$/, '').slice(0, 60) || st.name;
    try {
      await open(files);
    } catch (err) {
      console.error('Arbeitsblatt', err);
      return choose(t.bad);
    }
    await sent;
    await call();
  };
  const pick = () => input.click();
  if (web && phone.matches) stop(text || t.pickInfo, t.pick, pick, t.web, toWeb);
  else stop(text || t.pickInfo, t.pick, pick);
}
async function upload(files) {
  for (const [i, f] of files.entries()) await post(`/datei?n=${i}&von=${files.length}&name=${encodeURIComponent(files[0].name)}`, f);
}
/** Die KI ist mit ihrer Antwort schon fertig: im Chat zum Prüfen rufen */
const call = async () => !st.local && !card.page && st.blick < 3 && ask(t.msgFirst);

let watching = 0;
/** Wartet, ob das Blatt auf unserer Seite ausgewählt wird */
async function watch() {
  const me = ++watching, end = Date.now() + 20 * 60_000;
  while (Date.now() < end) {
    await sleep(3500);
    if (me !== watching) return;
    if (document.hidden) continue;
    const d = await late(fetch(api('/da'), { cache: 'no-store' }), 10_000).then((r) => r.json()).catch(() => null);
    if (me !== watching) return;
    if (!d?.da) continue;
    watching++;
    later = true;
    return load();
  }
}

// ------------------------------------------------------------------ Lesen und Schreiben
async function open(files) {
  wait(t.read);
  const samples = loadSample();
  const sheets = await read(files);
  $('warten').textContent = t.write;
  await samples;
  await sleep(20); // Text zeigen, bevor gerechnet wird
  join(sheets);
  fill();
  takeRounds();
  build();
  st.view = Math.max(0, views().findIndex((v) => st.places.some((p) => p.strokes.length && inView(p, v))));
  show(true);
  await tell().catch((err) => console.warn('Bericht nicht gesendet', err?.message));
  if (!st.local) listen();
}

const MAX_PAGES = 8; // jede Seite ist ein großes Bild im Speicher
/** Alle Dateien nacheinander lesen */
async function read(files) {
  // Reicht der Speicher eines Handys für die Texterkennung nicht, lädt der Chat die Karte neu: dann beim nächsten Mal die kleine nehmen
  const mark = 'blatt-lesen', store = (f) => { try { return f(localStorage); } catch (_) { return null; } };
  const opts = { soft: true, paddle: !store((l) => l.getItem(mark)) };
  store((l) => l.setItem(mark, '1'));
  const out = [];
  try {
    for (const [i, file] of files.entries()) {
      const head = files.length > 1 ? `${t.read} ${t.one(i + 1, files.length)}` : t.read;
      out.push(await loadWorksheet(file, ({ progress }) => ($('warten').textContent = progress > 0.02 && progress < 1 ? `${head} ${files.length > 1 ? '· ' : ''}${Math.round(progress * 100)} %` : head), opts));
    }
  } finally {
    store((l) => l.removeItem(mark));
  }
  return out;
}

/** Blätter zusammenlegen und die Antworten verteilen: Jedes Blatt hat eigene Aufgabennummern */
function join(sheets) {
  let parts = sheets;
  // Eine Datei, aber Antworten für jede Seite einzeln
  const n = splitAnswers(st.answers).filter((p) => p.nr).length;
  if (sheets.length === 1 && n > 1 && n === sheets[0].pages.length) parts = sheets[0].pages.map((pg) => ({ ...sheets[0], pages: [pg] }));
  const room = shareRoom(parts.map((s) => s.pages.length), MAX_PAGES);
  parts = parts.map((s, i) => ({ ...s, pages: s.pages.slice(0, room[i]), cut: s.pages.length > room[i] }));
  st.sheet = { ...sheets[0], pages: parts.flatMap((s) => s.pages), unread: sheets.some((s) => s.unread), truncated: sheets.some((s) => s.truncated) || parts.some((s) => s.cut) };
  const texts = assignAnswers(st.answers, parts.map((s) => s.pages.flatMap((pg) => pg.lines.map((l) => l.text)).join('\n')));
  const list = texts ? parts.map((sheet, i) => ({ sheet, text: texts[i] })) : [{ sheet: st.sheet, text: st.answers }];
  let from = 0;
  st.groups = list.map((g) => {
    const out = { ...g, from, analysis: analyzeSheet(g.sheet) };
    from += g.sheet.pages.length;
    return out;
  });
}

/** Alles neu schreiben: aus den Antworten, mit den aktuellen Einstellungen */
function fill() {
  const m = st.raw.mein, missing = new Set();
  st.base = st.groups.flatMap((g, i) => {
    const res = fillSheet(g.sheet, g.analysis, tidy(g.text).text, {
      font: st.raw.font, cursive: st.raw.cursive, size: st.gross / 100, messiness: st.chaos / 100, slant: m.neigung, letterSpacing: m.buchstabe / 100, wordSpacing: m.wort / 100, seed: 7 + i, stripMd: true, fallback: sampleGlyphs(),
    });
    g.opts = res.pageOpts;
    for (const c of res.missing || []) missing.add(c);
    return placesOf(g.sheet, res, st.numbers, st.groups.length > 1 ? { prefix: `${i + 1}/`, from: g.from } : {});
  });
  st.pageOpts = (page) => {
    const g = st.groups.filter((q) => q.from <= page).pop();
    return g.opts(page - g.from);
  };
  st.missing = [...missing].filter((c) => c.trim());
  apply();
}
const apply = () => (st.places = applyEdits(st.sheet, st.base, st.edits, st.pageOpts, st.numbers));

/** Verbesserungen der KI, die noch fehlen. → Anzahl der Stellen */
function takeRounds() {
  let n = 0;
  for (const fixes of (st.fixes || []).slice(st.round)) {
    const r = takeFixes(st.sheet, st.places, st.edits, fixes);
    st.edits = r.edits;
    n += r.done;
    st.round++;
    apply();
  }
  if (n) keep();
  return n;
}

// ------------------------------------------------------------------ Der KI zeigen
const TAG = '#c2185b';
/** Seite mit Nummern an allen Stellen; oben der Code, an dem wir erkennen, dass die KI das Bild wirklich gesehen hat */
function checkPicture(page, code, width) {
  const pg = st.sheet.pages[page], k = width / pg.wPt, head = 26;
  const c = document.createElement('canvas');
  const sheet = drawSheet(document.createElement('canvas'), filePage(page), st.pen, (width / pg.wPt) * PT_MM);
  c.width = sheet.width;
  c.height = sheet.height + head;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(sheet, 0, head);
  ctx.fillStyle = TAG;
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`Page ${page + 1} · Code ${code}`, 8, 19);
  ctx.font = 'bold 12px sans-serif';
  ctx.textBaseline = 'middle';
  for (const p of st.places) {
    if (p.page !== page) continue;
    const w = ctx.measureText(String(p.n)).width + 5;
    const b = p.box;
    // unter dem Anfang der Linie, damit weder Schrift noch Aufgabe verdeckt ist; in Tabellen und Kästen oben rechts
    const corner = ['cell', 'box', 'grid', 'free'].includes(p.kind);
    const x = Math.max(0, p.kind === 'tick' ? b.x0 * k - w - 1 : corner ? b.x1 * k - w - 1 : b.x0 * k + 1), y = Math.max(0, corner ? b.y0 * k + 1 : p.kind === 'tick' ? b.y0 * k : (b.y1 - 3) * k + 2) + head;
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = TAG;
    ctx.fillRect(x, y, w, 13);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillText(String(p.n), x + 2.5, y + 7);
  }
  return c;
}

const base64 = async (blob) => {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
};
const PICTURES = 640_000; // Bytes für alle Bilder zusammen: Claude nimmt von Werkzeugen höchstens 1 MB an

async function pictures(code) {
  const pages = st.sheet.pages.map((_, i) => i).filter((i) => st.places.some((p) => p.page === i)).slice(0, 6);
  for (const [width, q] of [[1100, 0.8], [1100, 0.62], [950, 0.55], [800, 0.5], [640, 0.45]]) {
    const list = await Promise.all(pages.map((i) => jpegOf(checkPicture(i, code, width), q)));
    if (list.reduce((a, u) => a + u.length, 0) <= PICTURES) return list;
  }
  return [];
}

let telling = Promise.resolve();
/** Ergebnis melden: Liste aller Stellen und Bild */
function tell() {
  if (st.local) return Promise.resolve();
  return (telling = telling.catch(() => {}).then(async () => {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (v) => 'ACDEFHJKLMNPRTUVWXY34679'[v % 24]).join('');
    const nr = st.round;
    const text = `${st.sheet.unread ? 'The printed text of this sheet could not be read here, so the answers may be in wrong places or missing. Place them yourself with the numbers or with page, x, y.\n' : ''}${st.groups.length > 1 ? `${st.groups.map((g, i) => `Worksheet ${i + 1} = page ${g.from + 1}${g.sheet.pages.length > 1 ? `–${g.from + g.sheet.pages.length}` : ''}`).join(', ')}.\n` : ''}${report(st.sheet, st.places)}`;
    st.pictures = await pictures(code);
    const bilder = await Promise.all(st.pictures.map((u) => base64(new Blob([u]))));
    const r = await post('', { nr, text, code, bilder });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  }));
}

/** Die KI im Chat bitten, das Blatt anzusehen. ChatGPT bekommt das Bild mitgeschickt, Claude holt es über das Werkzeug. */
async function ask(prompt) {
  st.active = Date.now();
  if (card.page) return say(t.noask); // hier gibt es keinen Chat
  st.blick = 3;
  const sent = await askNow(prompt).catch((err) => (console.warn('Nachricht ging nicht', err?.message), false));
  if (!st.local) post('', { blick: 3 }).catch(() => {});
  say(sent ? t.asked : t.noask, sent ? 6000 : 0);
  listen();
}
async function askNow(prompt) {
  const o = window.openai;
  if (o?.sendFollowUpMessage) {
    if (o.uploadFile && o.setWidgetState && st.pictures?.length) {
      try {
        const ids = [];
        for (const [i, u] of st.pictures.slice(0, 4).entries()) ids.push((await late(o.uploadFile(new File([u], `blatt-${i + 1}.jpg`, { type: 'image/jpeg' })), 20_000)).fileId);
        await o.setWidgetState({ modelContent: `Filled worksheet, sheet_id ${card.sheet_id}. The attached pictures show it with numbered places.`, privateContent: null, imageIds: ids });
        await sleep(300);
      } catch (err) {
        console.warn('Bild nicht angehängt', err?.message);
      }
    }
    for (let i = 0; i < 4; i++) {
      try {
        await o.sendFollowUpMessage({ prompt });
        return true;
      } catch (_) {
        await sleep(4000); // die KI schreibt noch
      }
    }
    return false;
  }
  const r = await late(card.request('ui/message', { role: 'user', content: [{ type: 'text', text: prompt }] }), 60_000);
  return !r?.isError;
}

/** Auf Verbesserungen warten, bis sechs Minuten lang nichts mehr passiert */
let listening = false;
async function listen() {
  if (listening || st.local) return;
  listening = true;
  let bad = 0;
  while (Date.now() - st.active < 6 * 60_000 && bad < 8) {
    if (document.hidden) {
      await sleep(2000);
      continue;
    }
    try {
      const r = await late(fetch(`${api()}?seit=${st.fixNr}.${st.blick}`, { cache: 'no-store' }), 45_000);
      if (r.status === 404) break;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      bad = 0;
      const news = d.fix_nr > st.fixNr;
      Object.assign(st, { fixes: d.fixes, fixNr: d.fix_nr });
      if (news) {
        st.active = Date.now();
        const n = takeRounds();
        if (n && st.sel) unselect();
        show();
        await tell();
        if (n) say(t.fixed(n), 6000);
      }
      if (d.blick === 2 && st.blick < 2) {
        st.blick = 2;
        await sleep(3500); // erst soll die KI ihren Satz beenden
        await ask(t.msgFirst);
      } else st.blick = Math.max(st.blick, d.blick);
    } catch (_) {
      await sleep(Math.min(20_000, 2000 * 2 ** bad++));
    }
  }
  listening = false;
}
document.addEventListener('visibilitychange', () => !document.hidden && st.sheet && listen());

let keepTimer = 0;
/** Änderungen merken, damit sie beim erneuten Öffnen des Chats noch da sind; der KI den neuen Stand zeigen */
function keep(tellToo = false) {
  st.active = Date.now();
  if (st.local) return;
  clearTimeout(keepTimer);
  const go = () => {
    keepTimer = 0;
    post('', { stand: { edits: st.edits, round: st.round, numbers: [...st.numbers], gross: st.gross, chaos: st.chaos, color: st.pen.color } }).catch(() => {});
    if (st.dirty) (st.dirty = false), tell().catch(() => {});
  };
  st.dirty ||= tellToo;
  keepTimer = setTimeout(go, 2500);
  st.flush = go;
}

// ------------------------------------------------------------------ Ansicht
const wMm = (pg) => pg.wPt / PT_MM, hMm = (pg) => pg.hPt / PT_MM;
/** Auf dem Handy bleibt die Karte deutlich kürzer als der Bildschirm: Seiten in Abschnitten zum Blättern */
const room = () => {
  const limit = card.host.most || window.openai?.maxHeight || 0;
  return Math.max(340, Math.min((window.screen?.height || 800) * 0.6, limit > 300 ? limit * 0.8 : Infinity));
};
function views() {
  if (!phone.matches) return st.sheet.pages.map((pg, page) => ({ page, y0: 0, y1: hMm(pg) }));
  const share = (room() - 192) / Math.max(280, innerWidth - 6); // Höhe je Breite
  return st.sheet.pages.flatMap((pg, page) => {
    const H = hMm(pg), h = wMm(pg) * share;
    const n = Math.max(1, Math.ceil((H - h * 0.12) / (h * 0.88)));
    return Array.from({ length: n }, (_, i) => {
      const y0 = n > 1 ? (i * (H - h)) / (n - 1) : 0;
      return { page, y0, y1: Math.min(H, y0 + h) };
    });
  });
}
const inView = (p, v) => p.page === v.page && (p.box.y0 + p.box.y1) / 2 / PT_MM >= v.y0 && (p.box.y0 + p.box.y1) / 2 / PT_MM <= v.y1;
const strokesOn = (page) => st.places.filter((p) => p.page === page).flatMap((p) => p.strokes);
const filePage = (i) => ({ canvas: st.sheet.pages[i].canvas, wPt: st.sheet.pages[i].wPt, hPt: st.sheet.pages[i].hPt, strokes: inkOf(strokesOn(i), 'sample') });
const view = () => views()[Math.min(st.view, views().length - 1)];

function build() {
  if (!$('blattstil')) {
    const s = document.createElement('style');
    s.id = 'blattstil';
    s.textContent = CSS;
    document.head.append(s);
    $('karte').innerHTML = HTML;
    wire();
  }
  words();
  $('warten').hidden = true;
  $('karte').hidden = false;
  card.button('');
}

let anim = 0;
function show(write = false) {
  cancelAnimationFrame(anim);
  const list = views();
  st.view = Math.min(st.view, list.length - 1);
  const v = list[st.view], pg = st.sheet.pages[v.page], c = $('blatt');
  const cssW = Math.max(280, $('blattrahmen').clientWidth || innerWidth - 6), px = Math.min(10, (cssW * Math.min(3, devicePixelRatio || 1)) / wMm(pg)); // Pixel je mm
  c.width = Math.round(wMm(pg) * px);
  c.height = Math.round((v.y1 - v.y0) * px);
  const ctx = c.getContext('2d'), k = pg.canvas.width / wMm(pg);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(pg.canvas, 0, v.y0 * k, pg.canvas.width, (v.y1 - v.y0) * k, 0, 0, c.width, c.height);
  ctx.translate(0, -v.y0 * px);
  const all = strokesOn(v.page);
  const ms = write && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.min(2500, 300 + all.length * 6) : 0;
  let n = 0;
  const t0 = performance.now();
  const step = () => {
    const to = ms ? Math.min(all.length, Math.ceil(((performance.now() - t0) / ms) * all.length)) : all.length;
    if (to > n) drawStrokes(ctx, all.slice(n, to), st.pen, px);
    n = to;
    if (n < all.length) anim = requestAnimationFrame(step);
    else if (ms) show(); // in einem Zug, damit Überschneidungen gleich aussehen
  };
  step();
  $('seiten').hidden = list.length < 2;
  $('nr').textContent = t.page(st.view + 1, list.length);
  $('zurueck').disabled = st.view === 0;
  $('vor').disabled = st.view === list.length - 1;
  $('tipp').textContent = [st.sheet.unread ? t.unread : '', st.sheet.truncated ? t.short : '', st.missing.length ? t.missing(st.missing.slice(0, 12).join(' ')) : phone.matches ? t.tipShort : t.tip].filter(Boolean).join(' ');
  for (const k2 of ['gross', 'chaos']) (($(`r-${k2}`).value = st[k2]), ($(`w-${k2}`).textContent = `${st[k2]} %`));
  document.querySelectorAll('#farben button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === st.pen.color)));
  $('eigen').value = st.pen.color;
  $('eigen').parentElement.classList.toggle('an', !INKS.includes(st.pen.color));
  frame();
  fit();
}

function fit() {
  document.body.classList.toggle('klein', phone.matches);
  document.body.dataset.tab ||= 'sichern';
  document.querySelectorAll('#reiter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === document.body.dataset.tab)));
  card.size();
}

function words() {
  const set = (id, text) => ($(id).textContent = text);
  const label = (id, text) => (($(id).title = text), $(id).setAttribute('aria-label', text));
  set('zurueck', `‹ ${t.prev}`);
  set('vor', `${t.next} ›`);
  set('weg', t.del);
  set('fertig', t.done);
  set('pruefen', t.check);
  set('t-gross', t.gross);
  set('t-chaos', t.chaos);
  label('minus', t.smaller);
  label('plus', t.bigger);
  label('wort', t.text);
  label('griff', t.move);
  $('griff').title = '';
  label('blatt', t.alt);
  $('blatt').title = '';
  label('eigen', t.custom);
  $('farben').setAttribute('aria-label', t.color);
  document.querySelectorAll('#farben button').forEach((b, i) => ((b.title = t.colors[i]), b.setAttribute('aria-label', t.colors[i])));
  document.querySelector('[data-tab=sichern]').textContent = t.save;
  document.querySelector('[data-tab=schrift]').textContent = t.pen;
  document.querySelector('[data-tab=pruefen]').textContent = t.checkTab;
  $('sichern').setAttribute('aria-label', t.save);
  for (const [art, key] of [['goodnotes', 'gn'], ['pdf', 'pdf'], ['png', 'png']]) document.querySelector(`[data-art=${art}]`).textContent = t[key];
}

// ------------------------------------------------------------------ Von Hand ändern
const chosen = () => st.places.find((p) => p.key === st.sel);
/** Rahmen der gewählten Stelle in mm */
const boxOf = (p) => (p.bb ? p.bb : { x0: p.box.x0 / PT_MM, y0: p.box.y0 / PT_MM, x1: p.box.x1 / PT_MM, y1: p.box.y1 / PT_MM });

function frame() {
  const p = chosen(), v = view(), g = $('griff');
  document.body.classList.toggle('aendert', !!p);
  $('aendern').hidden = !p;
  g.hidden = !p || p.page !== v.page;
  if (!p) return;
  const k = ($('blatt').clientWidth || innerWidth - 6) / wMm(st.sheet.pages[p.page]); // CSS-Pixel je mm
  const b = boxOf(p), w = Math.max(44, (b.x1 - b.x0) * k + 12), h = Math.max(36, (b.y1 - b.y0) * k + 12);
  Object.assign(g.style, { left: `${((b.x0 + b.x1) / 2) * k - w / 2}px`, top: `${((b.y0 + b.y1) / 2 - v.y0) * k - h / 2}px`, width: `${w}px`, height: `${h}px` });
  const tick = p.kind === 'tick';
  $('wort').hidden = tick;
  $('minus').hidden = $('plus').hidden = tick;
  $('minus').disabled = $('plus').disabled = !p.strokes.length;
}

function select(p, focus = false) {
  st.sel = p.key;
  $('wort').value = p.text.replace(/\s*\n\s*/g, ' / ');
  frame();
  fit();
  if (focus) $('wort').focus({ preventScroll: true });
}
function unselect() {
  const p = chosen();
  st.sel = null;
  if (p && p.key.startsWith('neu:') && !p.strokes.length) delete st.edits[p.key], apply();
  frame();
  fit();
}

function edit(p, change) {
  const e = st.edits[p.key] || {};
  st.edits[p.key] = { ...e, ...change(e) };
  apply();
  show();
  keep(true);
}
const move = (p, dx, dy) => edit(p, (e) => ({ dx: (e.dx || 0) + dx, dy: (e.dy || 0) + dy }));
const zoom = (p, f) => edit(p, (e) => ({ k: Math.min(3, Math.max(0.4, (e.k || 1) * f)) }));

/** Tippen auf das Blatt: beschriebene Stelle, sonst leere Stelle, sonst neuer Text genau dort */
function tap(e) {
  const v = view(), pg = st.sheet.pages[v.page], r = $('blatt').getBoundingClientRect(), k = r.width / wMm(pg);
  const x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k + v.y0; // mm
  const pad = Math.max(1, 12 / k); // Finger
  const dist = (b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
  const near = (list, max) => list.filter((p) => p.page === v.page).map((p) => ({ p, d: dist(boxOf(p)) })).filter((q) => q.d <= max).sort((a, b) => a.d - b.d)[0]?.p;
  const hit = near(st.places.filter((p) => p.strokes.length), pad) || near(st.places.filter((p) => !p.strokes.length && p.kind !== 'free'), pad / 2);
  if (hit && hit.key === st.sel) return;
  if (st.sel) {
    unselect();
    if (!hit) return; // daneben getippt heißt: fertig
  }
  if (hit?.kind === 'tick' && !hit.strokes.length) return edit(hit, () => ({ text: 'x' })), select(chosenBy(hit.key));
  if (hit) return select(hit, !hit.strokes.length);
  const key = `neu:hand:${Date.now().toString(36)}`;
  st.edits[key] = { text: '', at: { page: v.page, x: x * PT_MM, y: (y + 1.5) * PT_MM } };
  apply();
  select(chosenBy(key), true);
}
const chosenBy = (key) => st.places.find((p) => p.key === key);

function wire() {
  $('zurueck').onclick = () => (unselect(), st.view--, show());
  $('vor').onclick = () => (unselect(), st.view++, show());
  $('blatt').onclick = tap;
  $('blatt').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const list = st.places.filter((p) => p.strokes.length && inView(p, view()));
    if (list.length) select(list[(list.findIndex((p) => p.key === st.last) + 1) % list.length]), (st.last = st.sel), $('griff').focus({ preventScroll: true });
  };
  document.querySelectorAll('#reiter button').forEach((b) => (b.onclick = () => ((document.body.dataset.tab = b.dataset.tab), fit())));
  document.querySelectorAll('[data-art]').forEach((b) => (b.onclick = () => save(b.dataset.art)));
  $('pruefen').onclick = async () => {
    $('pruefen').disabled = true;
    say(t.making);
    if (keepTimer) clearTimeout(keepTimer), st.flush();
    await telling.catch(() => {});
    await ask(t.msgAgain);
    $('pruefen').disabled = false;
  };
  for (const c of INKS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.c = c;
    b.style.setProperty('--c', c);
    b.onclick = () => ink(c);
    $('farben').append(b);
  }
  const own = document.createElement('label');
  own.innerHTML = '<input type="color" id="eigen">';
  $('farben').append(own);
  $('eigen').oninput = (e) => ink(e.target.value);
  let soon = 0;
  for (const k of ['gross', 'chaos']) $(`r-${k}`).oninput = (e) => {
    st[k] = Number(e.target.value);
    $(`w-${k}`).textContent = `${st[k]} %`;
    clearTimeout(soon);
    soon = setTimeout(() => (fill(), show(), keep(true)), 120);
  };

  // Gewählte Antwort
  let typing = 0;
  $('wort').oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => chosen() && edit(chosen(), () => ({ text: $('wort').value.replace(/\s*\/\s*(?=\S)/g, (m) => (chosen().text.includes('\n') ? '\n' : m)) })), 200);
  };
  $('wort').onkeydown = (e) => e.key === 'Enter' && $('fertig').click();
  $('minus').onclick = () => zoom(chosen(), 1 / 1.12);
  $('plus').onclick = () => zoom(chosen(), 1.12);
  $('weg').onclick = () => {
    const p = chosen();
    if (p.key.startsWith('neu:')) (delete st.edits[p.key]), apply();
    else edit(p, () => ({ text: '', dx: 0, dy: 0, k: 1 }));
    unselect();
    show();
    keep(true);
  };
  $('fertig').onclick = () => {
    clearTimeout(typing);
    const p = chosen();
    if (p && p.kind !== 'tick' && $('wort').value !== p.text.replace(/\s*\n\s*/g, ' / ')) $('wort').oninput(), clearTimeout(typing), edit(p, () => ({ text: $('wort').value }));
    unselect();
  };
  const g = $('griff');
  let drag = null;
  g.onpointerdown = (e) => {
    g.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, left: parseFloat(g.style.left), top: parseFloat(g.style.top), moved: false };
  };
  g.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) Object.assign(g.style, { left: `${drag.left + dx}px`, top: `${drag.top + dy}px` });
  };
  g.onpointerup = g.onpointercancel = (e) => {
    const d = drag;
    drag = null;
    if (!d?.moved || e.type === 'pointercancel') return frame();
    const k = $('blatt').clientWidth / wMm(st.sheet.pages[chosen().page]);
    move(chosen(), (e.clientX - d.x) / k, (e.clientY - d.y) / k);
  };
  g.onkeydown = (e) => {
    const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
    if (d) move(chosen(), d[0], d[1]);
    else if (e.key === 'Delete' || e.key === 'Backspace') $('weg').click();
    else if (e.key === 'Escape' || e.key === 'Enter') unselect(), $('blatt').focus({ preventScroll: true });
    else return;
    e.preventDefault();
  };
  let turned = 0, width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return; // nur die Höhe der Karte
    width = innerWidth;
    clearTimeout(turned);
    turned = setTimeout(show, 150);
  });
}
const ink = (color) => ((st.pen = { ...st.pen, color }), show(), keep(true));

// ------------------------------------------------------------------ Sichern
let tpl = null;
const TYPE = { png: 'image/png', pdf: 'application/pdf', goodnotes: 'application/octet-stream' };
async function files(kind) {
  const pages = st.sheet.pages.map((_, i) => filePage(i));
  const named = (data, i) => new File([data], `${st.name}${pages.length > 1 && kind !== 'pdf' ? ` ${i + 1}` : ''}.${kind}`, { type: TYPE[kind] });
  if (kind === 'pdf') return [named(await sheetPdf(pages, st.pen), 0)];
  if (kind === 'goodnotes') tpl ||= await analyzeTemplate(await (await fetch(new URL('../templates/standard.goodnotes', import.meta.url))).arrayBuffer());
  const out = [];
  for (const [i, pg] of pages.entries()) out.push(named(kind === 'png' ? await sheetPng(pg, st.pen) : await sheetGoodnotes(pg, st.pen, tpl), i));
  return out;
}

async function save(kind) {
  unselect();
  const buttons = [...document.querySelectorAll('[data-art]')];
  buttons.forEach((b) => (b.disabled = true));
  say(t.making);
  try {
    const made = await files(kind);
    if (card.host.caps.downloadFile) {
      const contents = await Promise.all(made.map(async (f) => ({ type: 'resource', resource: { uri: `file:///${encodeURIComponent(f.name)}`, mimeType: f.type, blob: await base64(f) } })));
      const r = await card.request('ui/download-file', { contents });
      if (!r?.isError) letters('a', { saved: kind }); // zählen, nur die Art
      return say(r?.isError ? '' : t.saved, 6000);
    }
    // ChatGPT kann in der Karte nichts sichern: Datei für eine Stunde ablegen und im Browser öffnen
    if (st.local) return card.open(`${card.base}/arbeitsblatt`);
    const keys = [];
    for (const f of made) {
      const r = await post(`/fertig?art=${kind}`, f);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      keys.push((await r.json()).key);
    }
    if (keepTimer) clearTimeout(keepTimer), st.flush();
    const p = new URLSearchParams({ blatt: keys.join('.'), art: kind, l: card.host.lang, name: st.name, ...(st.ticket ? { t: st.ticket } : {}) });
    await card.open(`${card.base}/datei#${String(p).replace(/\+/g, '%20')}`);
    say(t.opened, 8000);
  } catch (err) {
    console.error('Sichern', err);
    say(t.nosave);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

// ------------------------------------------------------------------ Start
export function context() {
  t = T[card?.host.lang || 'de'];
  if (st.sheet && !$('karte').hidden) words(), show();
}
export function start(c) {
  card = c;
  context();
  load();
}
