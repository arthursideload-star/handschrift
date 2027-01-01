// Ansicht im Chat (ChatGPT, Claude …): zeichnet den Text als Handschrift direkt in die Unterhaltung.
// Läuft in einem abgeschotteten iframe (MCP Apps, Spezifikation 2026-01-26); alles Nötige ist eingebaut, nur Bilder kommen von uns
// (scripts/chat/build.mjs). Der Text steckt im Link des Ergebnisses, die eigene Schrift in _meta – das sieht die KI nicht.
import { bitmapJpeg, chatFiles, chatPages, fileLink, loadBitmap, openFont, paperOf, PX, REGLER, startRegler } from '../../js/chat-blatt.js';
import { analyzeTemplate } from '../../js/goodnotes.js';
import { renderPage } from '../../js/render.js';
import { readLink } from '../../js/formen.js';

const SAMPLE = JSON.parse(document.getElementById('beispielschrift').textContent);
const T = {
  de: {
    wait: 'Ich schreibe …', liniert: 'Liniert', kariert: 'Kariert', leer: 'Blanko', again: 'Neu würfeln', save: 'Sichern als', tabSave: 'Sichern', tabPen: 'Schrift', png: 'Bild', pdf: 'PDF', gn: 'GoodNotes', open: 'In der App bearbeiten', making: 'Einen Moment …', saved: 'Gesichert.', opened: 'Die Datei öffnet sich im Browser.', nosave: 'Das hat nicht geklappt. Probier es nochmal.', prev: 'Seite zurück', next: 'Seite weiter',
    page: (a, b) => `${a} von ${b}`,
    sample: 'Das ist eine Beispielschrift. Deine eigene kommt hierher, wenn du in der App unter „Konto“ auf „Mit ChatGPT verbinden“ tippst.',
    unknown: 'Diese Verbindung gibt es nicht mehr. Hol dir in der App deine neue Adresse und füg sie im Chat neu hinzu.', renew: 'Neue Adresse holen',
    pro: 'Deine Schrift im Chat gehört zu Handschrift Pro. Dein Konto hat gerade kein Pro.', proGo: 'In der App ansehen',
    lost: 'Deine Schrift ist gerade nicht angekommen.', retry: 'Nochmal versuchen',
    color: 'Farbe', custom: 'Eigene Farbe', colors: ['Blau', 'Schwarz', 'Hellblau', 'Rot', 'Grün', 'Lila', 'Weiß'], punkte: 'Gepunktet', mine: 'Meine Einstellungen',
    missing: (l) => `Fehlt noch in deiner Schrift: ${l}`, fail: 'Das ließ sich hier nicht zeichnen. Öffne es in der App.', alt: 'Text in Handschrift', paper: 'Papier',
    chaos: 'Unordentlichkeit', zeile: 'Zeilenabstand', gross: 'Schriftgröße', rand: 'Rand', std: 'Zurücksetzen', set: 'Einstellungen',
    add: 'Bild einfügen', pics: 'Bilder', pic: (n) => `Bild ${n}`, other: 'Anderes Bild', smaller: 'Kleiner', bigger: 'Größer', up: 'Nach oben', down: 'Nach unten', del: 'Entfernen', nopic: 'Dieses Bild ging nicht. Nimm ein JPG oder PNG.', gone: 'Ein Bild ließ sich nicht laden.', ownpic: 'Eigene Bilder lassen sich hier nur mit deiner eigenen Verbindung sichern. Hol sie dir in der App unter „Konto“.',
  },
  en: {
    wait: 'Writing …', liniert: 'Lined', kariert: 'Grid', leer: 'Blank', again: 'Shuffle', save: 'Save as', tabSave: 'Save', tabPen: 'Writing', png: 'Picture', pdf: 'PDF', gn: 'GoodNotes', open: 'Edit in the app', making: 'One moment …', saved: 'Saved.', opened: 'The file opens in your browser.', nosave: 'That did not work. Try again.', prev: 'Previous page', next: 'Next page',
    page: (a, b) => `${a} of ${b}`,
    sample: 'This is a sample handwriting. To see your own here, open the app, go to “Account” and tap “Connect to ChatGPT”.',
    unknown: 'This connection no longer exists. Get your new address in the app and add it to the chat again.', renew: 'Get a new address',
    pro: 'Your handwriting in the chat is part of Handschrift Pro. Your account does not have Pro right now.', proGo: 'See it in the app',
    lost: 'Your handwriting did not arrive.', retry: 'Try again',
    color: 'Colour', custom: 'Custom colour', colors: ['Blue', 'Black', 'Light blue', 'Red', 'Green', 'Purple', 'White'], punkte: 'Dotted', mine: 'My settings',
    missing: (l) => `Still missing in your handwriting: ${l}`, fail: 'This could not be drawn here. Open it in the app.', alt: 'Text in handwriting', paper: 'Paper',
    chaos: 'Messiness', zeile: 'Line spacing', gross: 'Text size', rand: 'Margin', std: 'Reset', set: 'Settings',
    add: 'Add a picture', pics: 'Pictures', pic: (n) => `Picture ${n}`, other: 'Another picture', smaller: 'Smaller', bigger: 'Larger', up: 'Move up', down: 'Move down', del: 'Remove', nopic: 'This picture did not work. Use a JPG or PNG.', gone: 'A picture could not be loaded.', ownpic: 'Your own pictures can only be saved here with your own connection. Get it in the app under “Account”.',
  },
};
const $ = (id) => document.getElementById(id);
const INKS = ['#1f2f6b', '#1c1c1e', '#0b5bd3', '#b3261e', '#1d7a46', '#6b2fa3', '#f2f2f2']; // wie auf der Website
const base = () => st.url.slice(0, st.url.indexOf('/#'));
const st = { url: '', text: '', form: null, font: null, own: false, pen: null, cursive: false, ticket: '', ticketAt: 0, paper: null, seed: 7, page: 0, pages: [], missing: [], lines: 0, regler: null, std: null, pics: {} };
let t = T.de;
let anim = 0;

// ------------------------------------------------------------ Handy
// ChatGPT lässt eine Karte höchstens so hoch werden wie der Bildschirm. Ist sie höher, scrollt sie in sich, und man kommt
// mit dem Finger nicht mehr zurück in den Chat. Deshalb: kurze Blätter zum Blättern, Regler und Papier hinter Reitern.
const phone = matchMedia('(max-width:480px)');
let most = 0; // so hoch darf die Karte laut Chat höchstens werden (0 = unbekannt)
const room = () => {
  const limit = most || window.openai?.maxHeight || 0;
  return Math.max(340, Math.min((window.screen?.height || 800) * 0.55, limit > 300 ? limit * 0.75 : Infinity));
};
const REST = 154; // Reiter, eine Zeile Knöpfe, Blättern und Abstände
/** Höhe : Breite eines Blatts, 0 = keine Grenze */
const shape = () => (phone.matches ? Math.round(((room() - REST) / Math.max(280, innerWidth - 4)) * 50) / 50 : 0);

function tab(name = document.body.dataset.tab || 'sichern') {
  if (name === 'bilder' && !st.lines) name = 'sichern'; // Tabelle, Mindmap und Zeitstrahl haben keinen Platz für Bilder
  document.body.dataset.tab = name;
  document.body.classList.toggle('klein', phone.matches);
  document.querySelectorAll('[data-tab]:not(body)').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.tab === name));
    b.hidden = b.dataset.tab === 'bilder' && !st.lines;
  });
  // Bei den Reglern und Bildern braucht es Platz: dann nur den Anfang des Blatts zeigen
  const frame = $('rahmen');
  frame.style.maxHeight = '';
  frame.classList.remove('knapp');
  if (phone.matches && (name === 'schrift' || name === 'bilder')) {
    const full = frame.offsetHeight;
    const max = Math.max(130, room() - (document.body.offsetHeight - full));
    if (full > max + 8) {
      frame.style.maxHeight = `${max}px`;
      frame.classList.add('knapp');
    }
  }
  size();
}

function compute() {
  st.hoch = shape();
  st.paper = paperOf(st);
  st.images = Object.fromEntries(Object.entries(st.pics).filter(([, im]) => im.bitmap));
  Object.assign(st, chatPages(st));
  st.page = Math.min(st.page, Math.max(0, st.pages.length - 1));
}

// ------------------------------------------------------------ Regler

/** Jede Seite startet mit den Einstellungen von der Website; Änderungen hier gelten nur für diese Seite. */
function start() {
  st.std = { ...startRegler(st), color: st.pen.color, paper: paperOf({ ...st, paper: null }) };
  const { color, paper, ...regler } = st.std;
  Object.assign(st, { regler, paper: null });
}
const family = (paper) => paper.split('-')[0];

function sliders() {
  for (const k of Object.keys(REGLER)) {
    const el = $(`r-${k}`);
    el.value = st.regler[k] || (k === 'zeile' ? st.lines : 0);
    const shown = { chaos: `${el.value} %`, gross: `${el.value} %` }[k] || `${Number(el.value).toLocaleString(t === T.de ? 'de' : 'en')} mm`;
    $(`w-${k}`).textContent = shown;
    el.setAttribute('aria-valuetext', shown);
  }
  $('f-zeile').hidden = !st.lines;
  $('standard').hidden = Object.keys(REGLER).every((k) => st.regler[k] === st.std[k]) && st.pen.color === st.std.color && st.paper === st.std.paper;
  $('standard').textContent = st.own ? t.mine : t.std;
  document.querySelectorAll('#farben button').forEach((b, i) => {
    b.setAttribute('aria-pressed', String(b.dataset.c === st.pen.color));
    b.title = t.colors[i];
    b.setAttribute('aria-label', t.colors[i]);
    b.hidden = b.dataset.c === '#f2f2f2' && st.mein.blatt !== 'dunkel' && st.std.color !== '#f2f2f2'; // Weiß auf Weiß sieht man nicht
  });
  $('eigen').value = st.pen.color;
  $('eigen').parentElement.classList.toggle('an', !INKS.includes(st.pen.color));
}

let soon = 0;
function changed() {
  sliders();
  cancelAnimationFrame(soon);
  soon = requestAnimationFrame(() => redraw());
}
for (const [k, d] of Object.entries(REGLER)) {
  Object.assign($(`r-${k}`), { min: d.min, max: d.max, step: d.step });
  $(`r-${k}`).oninput = (e) => ((st.regler[k] = Number(e.target.value)), changed());
}
const ink = (color) => ((st.pen = { ...st.pen, color }), changed());
for (const c of INKS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.c = c;
  b.style.setProperty('--c', c);
  b.onclick = () => ink(c);
  $('farben').insertBefore(b, $('farben').lastElementChild);
}
$('eigen').oninput = (e) => ink(e.target.value);
$('standard').onclick = () => {
  st.pen = { ...st.pen, color: st.std.color };
  start();
  redraw();
  $('r-chaos').focus();
};

// ------------------------------------------------------------ Bilder

const late = (p, ms = 5000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Zeit')), ms))]);
/** Werkzeug unseres Servers aufrufen, auf beiden Wegen, die es in Chats gibt → structuredContent | null */
async function tool(name, args, ms) {
  for (const call of [() => request('tools/call', { name, arguments: args }), () => window.openai?.callTool?.(name, args)]) {
    try {
      const r = await late(call(), ms);
      if (r?.structuredContent) return r.structuredContent;
    } catch (_) {
      /* nächster Weg */
    }
  }
  return null;
}

const fromData = async (d) => (d?.data ? loadBitmap(new Blob([Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0))], { type: d.type })).catch(() => null) : null);

async function fetchPicture(src) {
  try {
    const r = await late(fetch(`${base()}/api/chat-bild/${src}`), 12_000);
    if (r.ok) return await loadBitmap(await r.blob());
    if (r.status === 404) return null;
  } catch (_) {
    /* Chat lässt die Adresse nicht zu: über das Werkzeug holen */
  }
  return fromData(await tool('picture', { src }, 12_000));
}

/** Größe zu Beginn: gut die halbe Breite, hohe Bilder schmaler, damit noch Text auf die Seite passt */
const fit = (im) => Object.assign(im, { scale: im.scale || Math.max(0.2, Math.round(Math.min(0.6, 0.45 / im.ratio) * 20) / 20) });

/** Bild laden; geht ein Treffer nicht, den nächsten nehmen. dir: in welche Richtung blättern */
async function loadPicture(im, dir = 1) {
  for (let i = 0; i < im.list.length; i++) {
    const at = (im.at + i * dir + im.list.length) % im.list.length;
    const got = await fetchPicture(im.list[at].src);
    if (got) return fit(Object.assign(im, got, { at, src: im.list[at].src, credit: im.list[at].credit || '' }));
  }
  // Bild aus dem Chat, bei uns nicht (mehr) gespeichert: ChatGPT um eine frische Adresse bitten
  if (im.file && window.openai?.getFileDownloadUrl) {
    try {
      const { downloadUrl } = await late(window.openai.getFileDownloadUrl({ fileId: im.file }));
      const d = await tool('picture', { download_url: downloadUrl, file_id: im.file }, 15_000);
      const got = d?.src ? await fetchPicture(d.src) : await fromData(d); // ohne persönliche Adresse kommt das Bild direkt
      if (got) return fit(Object.assign(im, got, { src: d.src, credit: '' }));
    } catch (_) {
      /* bleibt weg */
    }
  }
  return null;
}

/** Bilder aus dem Ergebnis übernehmen und laden */
async function pictures(found) {
  const url = st.url;
  st.pics = Object.fromEntries(Object.entries(found).map(([n, x]) => [n, { list: x.list || [], file: x.file, at: 0 }]));
  const all = await Promise.all(Object.values(st.pics).map((im) => loadPicture(im).catch(() => null)));
  if (st.url !== url) return;
  if (all.some((x) => !x)) say(t.gone);
  if (st.pen) redraw();
}

const lineOf = (n) => new RegExp(`^!\\[([^\\]\\n]*)\\]\\(bild:${n}\\)$`);
/** Reihenfolge der Bilder im Text */
const order = () => st.text.split('\n').map((l) => /^!\[([^\]]*)\]\(bild:(\d+)\)$/.exec(l)).filter((m) => m && st.pics[m[2]]?.bitmap).map((m) => ({ n: m[2], caption: m[1] }));

function movePicture(n, dir) {
  const lines = st.text.split('\n');
  const i = lines.findIndex((l) => lineOf(n).test(l));
  const [own] = lines.splice(i, 1);
  let to = i;
  do to += dir;
  while (to > 0 && to < lines.length && !lines[dir > 0 ? to - 1 : to].trim());
  lines.splice(Math.min(lines.length, Math.max(0, to)), 0, own);
  st.text = lines.join('\n');
}

function pictureList() {
  const box = $('bilder');
  const list = order();
  box.hidden = !list.length;
  const focus = document.activeElement?.dataset?.b;
  box.replaceChildren(...list.map(({ n, caption }, i) => {
    const im = st.pics[n];
    const row = document.createElement('div');
    row.className = 'zeile';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', caption || t.pic(i + 1));
    const mini = document.createElement('canvas');
    mini.height = 72;
    mini.width = Math.round(Math.min(140, 72 / im.ratio));
    mini.getContext('2d').drawImage(im.bitmap, 0, 0, mini.width, mini.height);
    const name = document.createElement('span');
    name.textContent = caption || t.pic(i + 1);
    const button = (id, text, label, run, off = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.dataset.b = `${n}-${id}`;
      b.disabled = off;
      if (label) (b.title = label), b.setAttribute('aria-label', label);
      b.onclick = run;
      return b;
    };
    const act = (f) => () => (f(), redraw());
    const lines = st.text.split('\n');
    const at = lines.findIndex((l) => lineOf(n).test(l));
    row.append(mini, name,
      ...(im.list.length > 1 ? [button('mehr', t.other, '', async (e) => {
        e.currentTarget.disabled = true;
        im.at = (im.at + 1) % im.list.length;
        await loadPicture(im).catch(() => null);
        redraw();
      })] : []),
      button('minus', '−', t.smaller, act(() => (im.scale = Math.max(0.2, im.scale - 0.1))), im.scale < 0.25),
      button('plus', '+', t.bigger, act(() => (im.scale = Math.min(1, im.scale + 0.1))), im.scale > 0.95),
      button('hoch', '↑', t.up, act(() => movePicture(n, -1)), at <= 0),
      button('runter', '↓', t.down, act(() => movePicture(n, 1)), at === lines.length - 1),
      button('weg', '✕', t.del, act(() => {
        st.text = lines.filter((l) => !lineOf(n).test(l)).join('\n');
        delete st.pics[n];
      })));
    return row;
  }));
  if (focus) box.querySelector(`[data-b="${focus}"]`)?.focus();
}

/** Bild vom Gerät: sofort zeigen; hochgeladen wird erst beim Sichern über den Browser */
async function addPicture(file) {
  if (!file) return;
  try {
    const n = 1 + Math.max(0, ...Object.keys(st.pics).map(Number));
    st.pics[n] = { list: [], at: 0, credit: '', ...(await loadBitmap(file, 1100)) };
    fit(st.pics[n]);
    st.text = `${st.text.trimEnd()}\n![](bild:${n})`;
    say('');
    redraw();
    const page = st.pages.findIndex((p) => p.page.images?.some((im) => im.n === n));
    if (page > 0) (st.page = page), show();
  } catch (_) {
    say(t.nopic);
  }
}

/** Vor dem Weg über den Browser: Bilder ohne gültige Adresse bei uns ablegen (1 Stunde) */
async function uploadPictures() {
  await Promise.all(order().map(async ({ n }) => {
    const im = st.pics[n];
    if (im.src?.startsWith('w/')) return;
    if (im.src && (await fetch(`${base()}/api/chat-bild/${im.src}`, { cache: 'no-store' }).then((r) => r.ok, () => Date.now() - st.since < 50 * 60_000))) return;
    if (!st.ticket) throw Object.assign(new Error('Ticket'), { say: t.ownpic });
    const jpeg = await bitmapJpeg(im.bitmap);
    const sent = await fetch(`${base()}/api/chat-bild?t=${encodeURIComponent(st.ticket)}`, { method: 'POST', body: new Blob([jpeg], { type: 'image/jpeg' }) }).then((r) => (r.ok ? r.json() : null), () => null)
      || (await tool('picture', { data: await base64(new Blob([jpeg])), ticket: st.ticket }, 20_000));
    if (!sent?.src) throw new Error('Bild nicht abgelegt');
    im.src = sent.src;
  }));
}

$('datei').onchange = (e) => {
  addPicture(e.target.files[0]);
  e.target.value = '';
};
$('einfuegen').onclick = () => $('datei').click();

// ------------------------------------------------------------ Zeichnen

function show({ write = false } = {}) {
  cancelAnimationFrame(anim);
  const cur = st.pages[st.page];
  if (!cur) return fail();
  const canvas = $('blatt');
  const all = cur.page.strokes;
  const paint = (n) => renderPage(canvas, { ...cur.page, strokes: all.slice(0, n) }, cur.ops, st.pen, cur.size, PX);
  const done = () => {
    paint(all.length);
    const img = $('bild'); // als echtes Bild, damit Gedrückthalten und Ziehen gehen
    img.onload = () => {
      img.hidden = false;
      canvas.hidden = true;
      tab();
    };
    img.alt = `${t.alt}: ${st.text.slice(0, 300)}`;
    img.src = canvas.toDataURL('image/png');
  };
  canvas.hidden = false;
  $('bild').hidden = true;
  $('warten').hidden = true;
  $('leiste').hidden = $('oben').hidden = $('reiter').hidden = false;
  sliders();
  pictureList();
  $('einfuegen').hidden = !st.lines; // Tabelle, Mindmap und Zeitstrahl haben keinen Platz für Bilder
  $('seiten').hidden = st.pages.length < 2;
  $('nr').textContent = t.page(st.page + 1, st.pages.length);
  $('zurueck').disabled = st.page === 0;
  $('vor').disabled = st.page === st.pages.length - 1;
  document.querySelectorAll('[data-paper]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paper === family(st.paper))));
  $('punkte').hidden = family(st.std.paper) !== 'punkte';
  const own = st.own && st.missing.length ? t.missing(st.missing.slice(0, 12).join(' ')) : '';
  $('hinweis').textContent = st.own ? own : t.sample;
  $('hinweis').classList.toggle('wichtig', !st.own);
  $('knopf').hidden = true;
  tab();
  if (!write || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const ms = Math.min(3500, 500 + all.length * 14);
  const t0 = performance.now();
  let last = -1;
  const step = (now) => {
    const n = Math.min(all.length, Math.ceil(((now - t0) / ms) * all.length));
    if (n >= all.length) return done();
    if (n !== last) paint((last = n));
    anim = requestAnimationFrame(step);
  };
  paint(0);
  size();
  anim = requestAnimationFrame(step);
  setTimeout(() => $('bild').hidden && (cancelAnimationFrame(anim), done()), ms + 800); // Tab im Hintergrund: nicht hängen bleiben
}

function fail() {
  $('warten').hidden = false;
  $('warten').textContent = t.fail;
  $('leiste').hidden = !st.url;
  $('oben').hidden = $('reiter').hidden = $('bilder').hidden = true;
  $('blatt').hidden = $('bild').hidden = true;
  size();
}

/** Keine fremde Schrift zeigen, wenn die eigene fehlt: sagen, was los ist, und einen Knopf anbieten */
function notice(text, label, run) {
  cancelAnimationFrame(anim);
  $('warten').hidden = false;
  $('warten').textContent = text;
  $('oben').hidden = $('reiter').hidden = $('bilder').hidden = $('leiste').hidden = $('blatt').hidden = $('bild').hidden = true;
  $('hinweis').textContent = '';
  $('knopf').hidden = false;
  $('knopf').textContent = label;
  $('knopf').onclick = run;
  size();
}

async function fetchOwn(first) {
  const { url, text } = st;
  if (!first) {
    $('knopf').hidden = true;
    $('warten').textContent = t.wait;
  }
  const got = await loadLetters(text);
  if (st.own || st.url !== url) return;
  if (got) useFont(got);
  else notice(t.lost, t.retry, () => fetchOwn());
}

function redraw(o) {
  try {
    compute();
    show(o);
  } catch (err) {
    console.error('Handschrift im Chat', err);
    fail();
  }
}

/** Was nur wir sehen, steckt je nach Chat direkt in _meta oder eingepackt (ChatGPT: toolResponseMetadata.mcp_tool_result._meta). */
function find(x, key, depth = 0) {
  if (!x || typeof x !== 'object' || depth > 4) return null;
  if (x[key]) return x[key];
  for (const k of ['_meta', 'meta', 'mcp_tool_result', 'call_tool_result', 'result']) {
    const hit = find(x[k], key, depth + 1);
    if (hit) return hit;
  }
  return null;
}
const findOwn = (x) => {
  const own = find(x, 'deinehandschrift/schrift');
  return own?.g ? own : null;
};

/** Ergebnis des Werkzeugs: Link (mit dem Text), dazu versteckt die eigene Schrift. Darf mehrfach kommen, auch erst ohne Schrift. */
function result(data, meta) {
  if (!data?.url) return;
  const fresh = data.url !== st.url;
  const own = findOwn(meta);
  const found = find(meta, 'deinehandschrift/bilder');
  if (!fresh && found && !Object.keys(st.pics).length) pictures(found);
  if (!fresh && (st.own || !own)) return;
  const hash = data.url.slice(data.url.indexOf('#'));
  const link = readLink(hash, '');
  if (!link) return;
  Object.assign(st, { url: data.url, text: link.text, form: link.form, own: false, pen: null, page: 0, pics: {}, since: Date.now() });
  if (found) pictures(found);
  if (own || data.handwriting === 'sample') return useFont(own);
  if (data.handwriting === 'expired') return notice(t.unknown, t.renew, () => open(`${base()}/?verbinden`));
  if (data.handwriting === 'pro') return notice(t.pro, t.proGo, () => open(`${base()}/?verbinden`));
  if (data.handwriting === 'error') return notice(t.lost, t.retry, () => fetchOwn());
  // Die eigene Schrift gibt es, sie kam aber nicht mit: kurz warten, dann selbst holen
  setTimeout(() => !st.own && st.url === data.url && fetchOwn(true), 400);
}

const loadLetters = async (text) => {
  const d = await tool('load_letters', { text });
  return d?.font?.g ? d.font : null;
};

function useFont(own) {
  Object.assign(st, openFont(own || { g: SAMPLE }), { own: !!own, ticket: own?.t || '', ticketAt: Date.now() });
  start();
  redraw({ write: true });
}

// ------------------------------------------------------------ Verbindung zum Chat

let nextId = 1;
const waiting = new Map();
const send = (msg) => parent.postMessage({ jsonrpc: '2.0', ...msg }, '*');
const request = (method, params) => new Promise((ok, no) => {
  const id = nextId++;
  waiting.set(id, { ok, no });
  send({ id, method, params });
});

let lastH = 0;
function size() {
  requestAnimationFrame(() => {
    // Passt alles hinein, gibt es in der Karte nichts zu scrollen: Wischen soll den Chat bewegen
    document.documentElement.style.overflow = document.body.offsetHeight <= innerHeight + 2 ? 'hidden' : '';
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (Math.abs(height - lastH) < 2) return;
    lastH = height;
    send({ method: 'ui/notifications/size-changed', params: { width: document.documentElement.clientWidth, height } });
    window.openai?.notifyIntrinsicHeight?.(height);
  });
}

function context(c = {}) {
  const before = st.hoch;
  most = c.containerDimensions?.maxHeight || c.containerDimensions?.height || most;
  if (c.theme === 'dark' || c.theme === 'light') document.documentElement.dataset.theme = c.theme;
  const locale = c.locale || window.openai?.locale || navigator.language || 'de';
  t = /^de/i.test(locale) ? T.de : T.en;
  document.documentElement.lang = t === T.de ? 'de' : 'en';
  document.querySelectorAll('[data-t]').forEach((n) => (n.textContent = t[n.dataset.t]));
  document.querySelectorAll('[data-l]').forEach((n) => n.setAttribute('aria-label', t[n.dataset.l]));
  if (st.pages.length && st.std) (shape() === before ? show : redraw)();
}

window.addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (!m || m.jsonrpc !== '2.0') return;
  if (m.id !== undefined && !m.method) {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    return m.error ? w?.no(m.error) : w?.ok(m.result);
  }
  if (m.method === 'ui/notifications/tool-result') result(m.params?.structuredContent, m.params?._meta);
  else if (m.method === 'ui/notifications/host-context-changed') context(m.params);
  else if (m.id !== undefined) send({ id: m.id, result: {} }); // ping, ui/resource-teardown
});

function open(url) {
  // ChatGPT: eigener Weg, damit nichts an den Link gehängt wird; sonst der Weg aus der MCP-Apps-Spezifikation
  if (window.openai?.openExternal) return window.openai.openExternal({ href: url, redirectUrl: false });
  return request('ui/open-link', { url }).then((r) => {
    if (r?.isError) throw new Error('Link abgelehnt');
  }).catch(() => window.open(url, '_blank', 'noopener'));
}

// ------------------------------------------------------------ Dateien

let caps = {}; // was der Chat kann (hostCapabilities)
const say = (text) => {
  $('meldung').textContent = text;
  $('meldung').hidden = !text;
  size();
};
const base64 = async (file) => {
  const u8 = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
};
const template = async () => analyzeTemplate(Uint8Array.from(atob($('vorlage').textContent.trim()), (c) => c.charCodeAt(0)).buffer);

/** Kann der Chat selbst Dateien sichern (Claude), geht es ohne Umweg. → false: dann über den Browser */
async function saveInChat(kind) {
  if (!caps.downloadFile) return false;
  try {
    const files = await chatFiles(kind, st, kind === 'goodnotes' ? await template() : null);
    const contents = await Promise.all(files.map(async (f) => ({ type: 'resource', resource: { uri: `file:///${encodeURIComponent(f.name)}`, mimeType: f.type, blob: await base64(f) } })));
    const r = await request('ui/download-file', { contents });
    if (r?.isError) return true; // vom Nutzer abgebrochen
    if (st.own) request('tools/call', { name: 'load_letters', arguments: { text: 'a', saved: kind } }).catch(() => {}); // zählen
    say(t.saved);
    return true;
  } catch (err) {
    console.warn('Sichern im Chat ging nicht', err?.message);
    return false;
  }
}

async function save(kind) {
  if (!st.url || !st.pages.length) return;
  const buttons = [...document.querySelectorAll('[data-art]')];
  buttons.forEach((b) => (b.disabled = true));
  say(t.making);
  try {
    if (await saveInChat(kind)) return $('meldung').textContent === t.making && say('');
    // Das Ticket für die Schrift gilt 1 Stunde; in älteren Chats vorher ein neues holen
    if (st.own && (!st.ticket || Date.now() - st.ticketAt > 50 * 60_000)) {
      const fresh = await loadLetters(st.text);
      if (fresh?.t) Object.assign(st, { ticket: fresh.t, ticketAt: Date.now() });
    }
    await uploadPictures();
    compute();
    await open(fileLink(base(), kind, { ...st, lang: t === T.de ? 'de' : 'en' }));
    say(t.opened);
  } catch (err) {
    say(err?.say || t.nosave);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

document.querySelectorAll('[data-art]').forEach((b) => (b.onclick = () => save(b.dataset.art)));
document.querySelectorAll('[data-paper]').forEach((b) => (b.onclick = () => {
  st.paper = family(st.std.paper) === b.dataset.paper ? st.std.paper : b.dataset.paper; // eigene Lineatur (eng, weit) behalten
  st.regler.zeile = st.paper === st.std.paper ? st.std.zeile : 0;
  redraw();
}));
document.querySelectorAll('#reiter button').forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
$('neu').onclick = () => ((st.seed = (st.seed * 31 + 17) % 99991), redraw({ write: true }));
$('zurueck').onclick = () => (st.page--, show());
$('vor').onclick = () => (st.page++, show());
$('oeffnen').onclick = () => st.url && open(st.url);
context();
new ResizeObserver(size).observe(document.body);
let turned = 0;
addEventListener('resize', () => {
  size();
  clearTimeout(turned);
  turned = setTimeout(() => st.std && st.hoch !== shape() && redraw(), 150); // gedreht oder schmaler geworden
});

// ChatGPT reicht die Daten zusätzlich über window.openai – falls die Nachricht schon weg war
const fromOpenai = () => window.openai?.toolOutput && result(window.openai.toolOutput, window.openai.toolResponseMetadata);
window.addEventListener('openai:set_globals', fromOpenai);
fromOpenai();

request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'deinehandschrift', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] } })
  .then((r) => {
    caps = r?.hostCapabilities || {};
    context(r?.hostContext);
    send({ method: 'ui/notifications/initialized', params: {} });
    size();
  })
  .catch(() => {});
