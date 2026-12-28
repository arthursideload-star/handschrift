// Seite /datei: macht aus dem Text eines Chats ein Bild, PDF oder eine GoodNotes-Datei. Der Text steht hinter dem „#“
// (geht nie an den Server), die Schrift kommt mit einem Ticket, das 1 Stunde gilt (scripts/chat-export.mjs).
import { chatFiles, chatPages, loadBitmap, openFont, readFileLink, PX } from './chat-blatt.js';
import { analyzeTemplate } from './goodnotes.js';
import { renderPage } from './render.js';
import { downloadFiles } from './util.js';

const T = {
  de: {
    title: 'Deine Datei', busy: 'Ich baue deine Datei …', start: 'Der Download startet von selbst.', open: 'In GoodNotes öffnen', save: 'Sichern oder teilen', load: 'Herunterladen', again: 'Nochmal herunterladen',
    tapGn: 'Tipp auf den Knopf und wähl dann „GoodNotes“. Die Schrift ist echte Tinte: radieren, verschieben und umfärben geht.', tap: 'Tipp auf den Knopf und wähl, wohin damit.',
    gnPc: 'Öffne die Datei in GoodNotes über „Importieren“. Die Schrift ist echte Tinte und lässt sich radieren.', more: (n) => `${n} Seiten, eine Datei pro Seite.`,
    kinds: { goodnotes: 'GoodNotes', pdf: 'PDF', png: 'Bild' }, as: 'Als', sample: 'Das ist die Beispielschrift.', done: 'Fertig. Du kannst zurück in den Chat.',
    none: 'In diesem Link steht kein Text. Tipp im Chat nochmal auf den Knopf.', fail: 'Das hat nicht geklappt. Tipp im Chat nochmal auf den Knopf.', net: 'Keine Verbindung. Prüf dein Internet und lade die Seite neu.', alt: 'Vorschau deiner Seite',
    note: 'Dein Text bleibt auf diesem Gerät. Wir speichern ihn nicht.', nopic: 'Ein Bild gibt es nicht mehr. Es fehlt deshalb in der Datei; tipp im Chat nochmal auf den Knopf.',
    gone: 'Diese Datei gibt es nicht mehr, sie lag eine Stunde bereit. Tipp im Chat nochmal auf den Knopf.', noteSheet: 'Wir löschen dein Blatt nach einer Stunde.',
  },
  en: {
    title: 'Your file', busy: 'Making your file …', start: 'The download starts by itself.', open: 'Open in GoodNotes', save: 'Save or share', load: 'Download', again: 'Download again',
    tapGn: 'Tap the button, then choose “GoodNotes”. The writing is real ink: you can erase, move and recolour it.', tap: 'Tap the button and choose where it goes.',
    gnPc: 'Open the file in GoodNotes with “Import”. The writing is real ink and can be erased.', more: (n) => `${n} pages, one file per page.`,
    kinds: { goodnotes: 'GoodNotes', pdf: 'PDF', png: 'Picture' }, as: 'As', sample: 'This is the sample handwriting.', done: 'Done. You can go back to the chat.',
    none: 'There is no text in this link. Tap the button in the chat again.', fail: 'That did not work. Tap the button in the chat again.', net: 'No connection. Check your internet and reload the page.', alt: 'Preview of your page',
    note: 'Your text stays on this device. We do not store it.', nopic: 'A picture is no longer available, so it is missing in the file. Tap the button in the chat again.',
    gone: 'This file no longer exists, it was kept for one hour. Tap the button in the chat again.', noteSheet: 'We delete your sheet after one hour.',
  },
};
const $ = (id) => document.getElementById(id);
/** Fertiges Arbeitsblatt aus dem Chat (js/chat-arbeitsblatt.js): Die Datei liegt höchstens 1 Stunde bei uns */
function readSheetLink(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const keys = (p.get('blatt') || '').split('.').filter((k) => /^[\w-]{22}$/.test(k)).slice(0, 8);
  const art = p.get('art');
  if (!keys.length || !Object.hasOwn(TYPES, art)) return null;
  return { blatt: keys, art, ticket: p.get('t') || '', lang: p.get('l') === 'en' ? 'en' : 'de', name: (p.get('name') || '').replace(/[/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 60) || 'Arbeitsblatt' };
}
const TYPES = { png: 'image/png', pdf: 'application/pdf', goodnotes: 'application/octet-stream' };
const o = readSheetLink(location.hash) || readFileLink(location.hash);
const t = T[o?.lang || (/^de/i.test(navigator.language) ? 'de' : 'en')];
let raw = null;
let tpl = null;
let files = [];
let run = 0;

const say = (text, bad = false) => {
  $('stand').textContent = text;
  $('stand').classList.toggle('schlecht', bad);
};
const api = (body) => fetch(new URL('../api/chat-datei', import.meta.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', keepalive: true });
const count = () => (raw?.own || (o.blatt && o.ticket)) && api({ ticket: o.ticket, fertig: o.art }).catch(() => {}); // nur die Art, kein Inhalt

async function loadFont() {
  if (!o.ticket) return { ...openFont({ g: await (await fetch(new URL('./beispielschrift.json', import.meta.url))).json() }), own: false };
  const r = await api({ ticket: o.ticket });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.font) throw Object.assign(new Error('Schrift'), { say: o.lang === 'de' ? d?.message : null });
  return { ...openFont(d.font), own: true };
}

// Auf iPad und Handy führt nur das Teilen-Menü in andere Apps; am Computer ist der normale Download richtig
const canShare = () => matchMedia('(pointer: coarse)').matches && !!navigator.share && !!navigator.canShare?.({ files });

async function deliver() {
  if (!canShare()) {
    await downloadFiles(files);
    count();
    $('los').textContent = t.again;
    return;
  }
  try {
    await navigator.share({ files });
    count();
    say(t.done);
  } catch (err) {
    if (err?.name !== 'AbortError') {
      await downloadFiles(files);
      count();
    }
  }
}

/** Bilder zum Text laden (scripts/chat-bilder.mjs). → true, wenn alle da sind */
let pics = null;
const loadPictures = () => Promise.all(Object.entries(o.images).map(async ([n, im]) => {
  try {
    const r = await fetch(new URL(`../api/chat-bild/${im.src}`, import.meta.url));
    if (!r.ok) throw new Error('weg');
    Object.assign(im, await loadBitmap(await r.blob()));
    return true;
  } catch (_) {
    delete o.images[n];
    return false;
  }
})).then((all) => all.every(Boolean));

/** Fertige Dateien nur noch holen */
const fetchSheet = () => Promise.all(o.blatt.map(async (key, i) => {
  const r = await fetch(new URL(`../api/chat-blatt/fertig/${key}`, import.meta.url));
  if (!r.ok) throw Object.assign(new Error('weg'), { say: t.gone });
  return new File([await r.blob()], `${o.name}${o.blatt.length > 1 ? ` ${i + 1}` : ''}.${o.art}`, { type: TYPES[o.art] });
}));

function ready(auto, more = []) {
  const share = canShare();
  const gn = o.art === 'goodnotes';
  $('los').disabled = false;
  $('los').textContent = share ? (gn ? t.open : t.save) : t.load;
  say([share ? (gn ? t.tapGn : t.tap) : gn ? t.gnPc : auto ? t.start : '', files.length > 1 ? t.more(files.length) : '', ...more].filter(Boolean).join(' '));
  if (!share && auto) deliver();
}

async function make(auto) {
  const mine = ++run;
  document.querySelectorAll('[data-art]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.art === o.art)));
  $('los').disabled = true;
  say(t.busy);
  try {
    pics ||= loadPictures();
    raw ||= await loadFont();
    await pics;
    const opt = { ...o, ...raw, pen: { ...raw.pen, color: o.color || raw.pen.color } };
    const { pages } = chatPages(opt);
    if (!pages.length) return say(t.none, true);
    renderPage($('vorschau'), pages[0].page, pages[0].ops, opt.pen, pages[0].size, PX);
    $('vorschau').hidden = false;
    if (o.art === 'goodnotes') tpl ||= await analyzeTemplate(await (await fetch(new URL('../templates/standard.goodnotes', import.meta.url))).arrayBuffer());
    const made = await chatFiles(o.art, opt, tpl);
    if (mine !== run) return;
    files = made;
  } catch (err) {
    if (mine !== run) return;
    console.error('Datei aus dem Chat', err);
    return say(err.say || (navigator.onLine === false || err instanceof TypeError ? t.net : t.fail), true);
  }
  const whole = await pics;
  ready(auto, [raw.own ? '' : t.sample, whole ? '' : t.nopic]);
}

document.documentElement.lang = t === T.de ? 'de' : 'en';
document.title = t.title;
$('titel').textContent = t.title;
$('hinweis').textContent = t.note;
$('vorschau').setAttribute('aria-label', t.alt);
$('arten').setAttribute('aria-label', t.as);
document.querySelectorAll('[data-art]').forEach((b) => {
  b.textContent = t.kinds[b.dataset.art];
  b.onclick = () => ((o.art = b.dataset.art), make(false));
});
$('los').textContent = t.load;
$('los').onclick = deliver;
if (!o) {
  $('arten').hidden = $('los').hidden = true;
  say(t.none, true);
} else if (o.blatt) {
  $('arten').hidden = true;
  $('hinweis').textContent = t.noteSheet;
  say(t.busy);
  fetchSheet().then((made) => ((files = made), ready(true)), (err) => say(err.say || t.net, true));
} else make(true);
addEventListener('hashchange', () => location.reload()); // zweiter Knopf im Chat, gleicher Tab
