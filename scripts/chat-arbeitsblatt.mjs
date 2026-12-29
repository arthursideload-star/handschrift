// Arbeitsblätter im Chat: ChatGPT oder Claude löst das Blatt, die Karte im Chat schreibt die Antworten in der eigenen Handschrift
// hinein (js/chat-arbeitsblatt.js, im Browser), und die KI schaut sich das Ergebnis an und verbessert es.
//
//   fill_worksheet     Antworten + Blatt → Blatt-ID; die Karte füllt aus und meldet das Ergebnis (Liste aller Stellen + Bild)
//   check_worksheet    wartet auf diese Meldung und gibt sie der KI
//   correct_worksheet  Verbesserungen je Stelle; die Karte übernimmt sie und meldet das neue Ergebnis
//
// Zwischen Karte und Werkzeugen vermittelt Cloudflare D1 (Bindung DB), auch die Dateien liegen dort. KV wäre erst nach bis zu einer
// Minute überall gleich und erlaubt im Gratis-Tarif nur 1.000 Schreibvorgänge am Tag; die brauchen neue Verbindungen (/api/chat).
//
// Datenschutz: Alles gilt höchstens 1 Stunde (LIFE). Danach gibt der Server es nicht mehr heraus und löscht es beim nächsten Besuch auf
// der Seite (sweep). In D1 steht nichts Lesbares: Jeder Inhalt ist mit der Blatt-ID oder dem Schlüssel der Datei verschlüsselt, und
// beides speichern wir nicht (nur eine Prüfsumme). Auch aus einer Sicherung lässt sich also nichts lesen. Geloggt wird nie ein Inhalt.
//
//   GET  /api/chat-blatt/<id>            → Antworten, Schrift, Verbesserungen;  ?seit=<nr>.<blick> wartet auf Neues
//   GET  /api/chat-blatt/<id>/datei?n=0  → das erste Blatt (PDF oder Bild), n=1 das zweite …
//   POST /api/chat-blatt/<id>/datei?n=0&von=2   Blatt aus der Karte oder von der Seite /blatt ablegen (Claude gibt Dateien nicht weiter,
//                                        ChatGPT vergisst sie manchmal); mit &art=adresse steht im Inhalt { url } vom Dateispeicher von OpenAI
//   GET  /api/chat-blatt/<id>/da         → { da: Anzahl } Blätter, 0 solange noch eins fehlt
//   POST /api/chat-blatt/<id>            { nr, text, bilder, code } Ergebnis melden · { blick: 3 } Bild ist im Chat · { stand } von Hand Geändertes
//   POST /api/chat-blatt/<id>/fertig     fertige Datei ablegen → { key };  GET /api/chat-blatt/fertig/<key> holt sie (js/datei.js)
import { CODE_RE, fontFor } from './chat-handler.mjs';
import { makeTicket, readTicket } from './chat-export.mjs';
import { loadChatFile, readCapped, sniff } from './chat-bilder.mjs';

export const LIFE = 3600; // Sekunden
export const MAX_SHEET = 12 * 1024 * 1024;
const MAX_REPORT = 1_300_000; // D1 erlaubt 2 MB je Zeile, verschlüsselt wird ein Drittel mehr daraus
const MAX_ROUNDS = 8;
export const MAX_SHEETS = 6; // Bilder oder PDFs je Aufruf
const ID = /^[\w-]{22}$/;
const ABC = 'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜéèàçñ?!„“"&%€§·×÷√²³°';

const id22 = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
const utf8 = (s) => new TextEncoder().encode(s);
const sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', utf8(s))).toString('base64url');

// ------------------------------------------------------------------ Speicher

const TABLE = `create table if not exists chat_blaetter (k text primary key, wer text not null, bis integer not null, inhalt text not null,
  fix text, fix_nr integer not null default 0, bericht text, bericht_nr integer not null default -1, blick integer not null default 0, stand text) without rowid`;
const FILES = 'create table if not exists chat_dateien (k text not null, teil integer not null, bis integer not null, art text not null, daten text not null, primary key (k, teil)) without rowid';

/** Abfrage; legt die Tabelle beim ersten Mal an */
async function sql(env, text, ...args) {
  const go = () => env.DB.prepare(text).bind(...args).all();
  try {
    return (await go()).results || [];
  } catch (err) {
    if (!/no such table/i.test(String(err?.message))) throw err;
    await env.DB.prepare(TABLE).run();
    await env.DB.prepare(FILES).run();
    return (await go()).results || [];
  }
}

const keyOf = async (id) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', utf8(`blatt-inhalt:${id}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function sealBytes(id, u8) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${Buffer.from(iv).toString('base64')}.${Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(id), u8)).toString('base64')}`;
}
async function openBytes(id, text) {
  const [iv, body] = text.split('.');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(iv, 'base64') }, await keyOf(id), Buffer.from(body, 'base64'));
}
const seal = (id, data) => sealBytes(id, utf8(JSON.stringify(data)));
const unseal = async (id, text) => (text ? JSON.parse(new TextDecoder().decode(await openBytes(id, text))) : null);

const now = () => Math.floor(Date.now() / 1000);
/** Abgelaufenes löschen; läuft bei jedem neuen Blatt und bei Besuchen auf der Seite (scripts/build-worker.mjs). Ein Zeitplan (cron) geht nicht: Dafür bräuchte das Cloudflare-Konto eine workers.dev-Adresse. */
export async function sweep(env) {
  if (!env.DB) return;
  await sql(env, 'delete from chat_blaetter where bis < ?1', now());
  await sql(env, 'delete from chat_dateien where bis < ?1', now());
}

const PART = 1_500_000; // Zeichen je Zeile (D1: höchstens 2 MB)
/** Datei verschlüsselt ablegen → Schlüssel zum Abholen */
async function putFile(env, u8, art) {
  const key = id22(), k = await sha(key), text = await sealBytes(key, u8);
  for (let i = 0; i * PART < text.length; i++) await sql(env, 'insert into chat_dateien (k, teil, bis, art, daten) values (?1, ?2, ?3, ?4, ?5)', k, i, now() + LIFE, art, text.slice(i * PART, (i + 1) * PART));
  return key;
}
/** → { data, art } | null */
async function getFile(env, key) {
  if (typeof key !== 'string' || !ID.test(key)) return null;
  const parts = await sql(env, 'select art, daten from chat_dateien where k = ?1 and bis >= ?2 order by teil', await sha(key), now());
  return parts.length ? { art: parts[0].art, data: await openBytes(key, parts.map((p) => p.daten).join('')) } : null;
}

async function row(env, id, cols = '*') {
  if (!env.DB || typeof id !== 'string' || !ID.test(id)) return null;
  const [r] = await sql(env, `select ${cols} from chat_blaetter where k = ?1 and bis >= ?2`, await sha(id), now());
  return r || null;
}
const set = async (env, id, part, ...args) => sql(env, `update chat_blaetter set ${part} where k = ?1`, await sha(id), ...args);

/** Warten, bis test(Zeile) zutrifft. Höchstens ms; D1 erlaubt im Gratis-Tarif 50 Abfragen je Aufruf. */
async function waitFor(env, id, cols, test, ms, step = 900) {
  const end = Date.now() + ms;
  for (;;) {
    const r = await row(env, id, cols);
    if (!r || test(r) || Date.now() + step > end) return r;
    await new Promise((ok) => setTimeout(ok, step));
  }
}

// ------------------------------------------------------------------ Datei

/** Art an den ersten Bytes erkennen → 'application/pdf' | 'image/…' | null */
export function sheetType(u8) {
  if (!u8 || u8.length < 8) return null;
  for (let i = 0; i < Math.min(1024, u8.length - 4); i++) if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46) return 'application/pdf';
  const t = sniff(u8);
  return t === 'image/gif' ? null : t;
}

async function keepFile(env, u8) {
  const type = sheetType(u8);
  return type ? { key: await putFile(env, u8, type), type } : null;
}

const cleanName = (s) => String(s || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/[^\p{L}\p{N}\- ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

// ------------------------------------------------------------------ Werkzeuge

const text = (t) => ({ type: 'text', text: t });
const FORMAT = 'one block per task, starting with the task number exactly as printed on the sheet ("1.", "2a)"). '
  + 'SEVERAL pictures or files: before the answers of each one put a line "=== 1: heading printed on it ===", "=== 2: heading printed on it ===" and so on, in the order of "worksheets"; below it only the answers that belong on that picture. '
  + 'Gap texts: write every sentence completely, with the missing words in **bold**, in the order of the sheet. '
  + 'Tick-box tasks: write the printed text of the option(s) to tick. '
  + 'Tables: repeat the whole table as "| a | b |" rows including its printed headers. '
  + 'Crosswords: "1. WORD" per number. '
  + 'Questions with writing lines: only the answer, as short as the lines allow. '
  + 'Write what a student would write by hand: no explanations, no hints, no emoji.';

const SHEETS = {
  type: 'array', maxItems: MAX_SHEETS,
  description: 'ALL worksheets the user attached in this chat (photos, screenshots, PDFs), each exactly once, in the order of the chat. Two pictures = two entries. Always pass the attachments themselves. Leave this out only if this app cannot hand over files.',
  items: {
    type: 'object',
    properties: { download_url: { type: 'string' }, file_id: { type: 'string' }, mime_type: { type: 'string' }, file_name: { type: 'string' } },
    required: ['download_url', 'file_id'],
    additionalProperties: false,
  },
};
const SHEET_ID = { type: 'string', pattern: '^[\\w-]{22}$', description: 'The sheet_id that fill_worksheet returned.' };

export const SHEET_LIMITS = { answers: 14_000, fixes: 80 };

/**
 * @param uri Adresse der Karte · noauth, annotations wie bei den anderen Werkzeugen (scripts/mcp-handler.mjs)
 * readOnlyHint gilt auch hier: Die Werkzeuge rechnen nur und ändern nichts außerhalb der Unterhaltung. Das Blatt ist ein
 * Zwischenstand der Karte, der nach einer Stunde weg ist; Konto, Schrift und Dateien des Nutzers bleiben unberührt.
 */
export const sheetTools = (uri, noauth, annotations) => [
  {
    name: 'fill_worksheet',
    title: 'Fill in a worksheet by hand',
    description: 'Solve worksheets and write the answers INTO the sheets themselves, in the user\'s own handwriting: into gaps, onto lines, into tables and tick boxes. Use this whenever the user sends one or more worksheets, exercise sheets, gap texts or homework sheets (photo, screenshot or PDF) and wants them solved, filled in, edited or completed, even if they do not mention handwriting. Never create or edit a picture of the sheet yourself (no image generation, no Python): only this tool has the user\'s handwriting. First read every sheet and solve all tasks yourself, then call this ONCE for all sheets together, with all attachments in "worksheets" and all answers in "answers". If you are unsure about an answer, give your best one and tell the user afterwards. Then call check_worksheet with the returned sheet_id before you answer.',
    inputSchema: {
      type: 'object',
      properties: {
        answers: { type: 'string', minLength: 1, maxLength: SHEET_LIMITS.answers, description: `All answers: ${FORMAT}` },
        worksheets: SHEETS,
        title: { type: 'string', maxLength: 80, description: 'Short name of the sheet, used as file name.' },
      },
      required: ['answers'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        sheet_id: { type: 'string' },
        status: { type: 'string', enum: ['filling', 'needs_file', 'not_filled'], description: 'filling: the card is writing now. needs_file: the user has to pick the sheet in the card. not_filled: nothing was written, tell the user why.' },
        handwriting: { type: 'string', enum: ['own', 'sample', 'expired', 'error'] },
      },
      required: ['url', 'status', 'handwriting'],
      additionalProperties: false,
    },
    annotations: { title: 'Fill in a worksheet by hand', ...annotations, idempotentHint: false },
    securitySchemes: noauth.securitySchemes,
    _meta: {
      ...noauth._meta,
      ui: { resourceUri: uri },
      'ui/resourceUri': uri,
      'openai/outputTemplate': uri,
      'openai/fileParams': ['worksheets'],
      'openai/toolInvocation/invoking': 'Füllt das Blatt aus …',
      'openai/toolInvocation/invoked': 'Blatt ausgefüllt',
    },
  },
  {
    name: 'check_worksheet',
    title: 'Look at the filled worksheet',
    description: 'Look at the worksheet after fill_worksheet has written on it. Returns a picture of the filled sheet, on which every writing place has a small number, and a list of these places with what is written there. Compare it with the sheet: is every answer in the right gap, is a gap still empty, does something lie on printed text? Then call correct_worksheet. Always do this once after fill_worksheet, and again when the user asks you to check the sheet.',
    inputSchema: { type: 'object', properties: { sheet_id: SHEET_ID }, required: ['sheet_id'], additionalProperties: false },
    annotations: { title: 'Look at the filled worksheet', ...annotations },
    ...noauth,
  },
  {
    name: 'correct_worksheet',
    title: 'Correct the filled worksheet',
    description: 'Report the result of your check and correct wrong places on the filled worksheet. "fixes" is empty if everything is right. Each fix names a place by its number from check_worksheet: {place: 4, text: "Hund"} writes that text there instead; {place: 4, text: ""} erases it; {place: 4, text: "x"} ticks a tick box; {place: 4, to_place: 7} moves the writing from place 4 to place 7 (give both directions to swap two). If no numbered place fits, use {text, page, x, y} with x and y in percent of the page (left end of the writing line). Returns the corrected sheet.',
    inputSchema: {
      type: 'object',
      properties: {
        sheet_id: SHEET_ID,
        picture_code: { type: 'string', maxLength: 12, description: 'The code printed at the top of the picture of the filled sheet (after "Code"). Leave it empty if you cannot see any picture; never guess it.' },
        fixes: {
          type: 'array', maxItems: SHEET_LIMITS.fixes,
          items: {
            type: 'object',
            properties: {
              place: { type: 'integer', description: 'Number of the place.' },
              text: { type: 'string', maxLength: 1500, description: 'What should be written there. Empty string erases.' },
              to_place: { type: 'integer', description: 'Move the writing to this place.' },
              page: { type: 'integer', minimum: 1 },
              x: { type: 'number', minimum: 0, maximum: 100 },
              y: { type: 'number', minimum: 0, maximum: 100 },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['sheet_id', 'fixes'],
      additionalProperties: false,
    },
    annotations: { title: 'Correct the filled worksheet', ...annotations, idempotentHint: false },
    ...noauth,
  },
];

const fail = (message) => ({ content: [text(message)], isError: true });
const GONE = 'This sheet no longer exists (sheets are kept for one hour). Call fill_worksheet again with the answers and the worksheet.';

/** @param kind siehe loadFont in scripts/mcp-handler.mjs; hint: Erklärung dazu */
export async function fillWorksheet(args, cx, { kind, hint }) {
  const answers = typeof args.answers === 'string' ? args.answers.replace(/\r\n?/g, '\n').replace(/\p{Cs}/gu, '\uFFFD').trim() : '';
  if (!answers) return fail('The field "answers" is missing. Solve the worksheet first and pass all answers.');
  if (answers.length > SHEET_LIMITS.answers) return fail(`The answers are too long (${answers.length} of at most ${SHEET_LIMITS.answers} characters). Pass only what has to be written on the sheet.`);
  const url = `${cx.base}/arbeitsblatt`;
  const no = (why, k = kind) => ({ content: [text(why)], structuredContent: { url, status: 'not_filled', handwriting: k }, isError: false });
  if (kind !== 'own') return no(hint);
  if (!cx.env.DB || !cx.env.CHAT) return no('The worksheet was NOT filled in: this is not available right now. Tell the user to try again later or to use the website.', 'error');
  const given = filesOf(args);
  const files = await Promise.all(given.map(async (g) => {
    const u8 = g.url && (await loadChatFile(g.url, cx.fetch, MAX_SHEET));
    return u8 ? keepFile(cx.env, u8).catch((err) => (console.error('chat-arbeitsblatt: Datei', err?.name), null)) : null;
  }));
  const lost = files.filter((f) => !f).length;
  const id = await create(cx, { answers, name: cleanName(args.title) || cleanName(given[0]?.name) || 'Arbeitsblatt', files, ids: given.map((g) => g.id) });
  const link = `${cx.base}/blatt#${id}`;
  const done = (status, why) => ({ content: [text(why)], structuredContent: { url, sheet_id: id, status, handwriting: 'own' }, isError: false });
  const gpt = /openai/i.test(cx.agent || '');
  // Eine Kennung reicht der Karte in ChatGPT, um die Datei selbst zu holen (getFileDownloadUrl)
  if (files.length && given.every((g, i) => files[i] || (gpt && g.id))) {
    return done('filling', `The card is writing the answers into the sheet${files.length > 1 ? 's' : ''} now (sheet_id ${id}). Before you answer the user, call check_worksheet with this sheet_id and look at the result.`);
  }
  const which = files.length > 1 && lost < files.length ? `${lost} of ${files.length} attachments` : 'The attachment';
  const choose = `The user can choose the sheet${files.length > 1 ? 's' : ''} in the card above, or on this page, which already has all answers: [Arbeitsblatt ausfüllen](${link}). Tell them that in one or two short sentences, give them the link exactly as it is, and end your turn; do not call check_worksheet yet. The sheet_id is ${id}.`;
  // ChatGPT vergisst Anhänge bei etwa jedem zehnten Aufruf, der zweite Versuch klappt meistens. Danach hilft nur noch Auswählen.
  if (gpt && !(await triedBefore(cx, id))) {
    return done('needs_file', `${which} did not reach the app (only PDF, JPG, PNG or WebP up to 12 MB work). Call fill_worksheet exactly one more time now, with the same answers and with every picture or PDF the user attached as an entry of "worksheets" (the attachments themselves, not a path or a description). If that is not possible: ${choose}`);
  }
  return done('needs_file', `${given.length ? `${which} could not be read here (only PDF, JPG, PNG or WebP up to 12 MB).` : 'This app did not hand over the file.'} ${choose}`);
}

/** Angehängte Dateien, so wie die Chats sie wirklich schicken: Objekt, Liste oder nur eine Kennung als Text (dann ohne Adresse) */
export function filesOf(args) {
  const raw = [args.worksheets, args.worksheet, args.images].find((v) => v && (!Array.isArray(v) || v.length)) || [];
  const seen = new Set();
  return (Array.isArray(raw) ? raw : [raw]).map((f) => {
    const s = typeof f === 'string' ? f.trim() : '';
    const id = s || (typeof f?.file_id === 'string' ? f.file_id : '');
    return { url: /^https:/.test(s) ? s : typeof f?.download_url === 'string' ? f.download_url : '', id: /^(?:sediment:\/\/)?file[-_][\w-]{1,180}$/.test(id) ? id : '', name: typeof f?.file_name === 'string' ? f.file_name : '' };
  }).filter((f) => {
    const k = f.id || f.url;
    return !k || (!seen.has(k) && seen.add(k));
  }).slice(0, MAX_SHEETS);
}

/** Neues Blatt anlegen → Blatt-ID */
async function create(cx, { answers, name, files = [], ids = [] }) {
  const id = id22();
  const ticket = await makeTicket(cx.env, cx.code);
  await sweep(cx.env);
  await sql(cx.env, 'insert into chat_blaetter (k, wer, bis, inhalt) values (?1, ?2, ?3, ?4)', await sha(id), await sha(cx.code), now() + LIFE, await seal(id, { answers, name, ticket, files, ids }));
  return id;
}

/** Kam in den letzten drei Minuten schon ein Aufruf ohne Datei an? Merkt sich diesen. */
async function triedBefore(cx, id) {
  const [r] = await sql(cx.env, 'select count(*) n from chat_blaetter where wer = ?1 and bericht_nr = -2 and bis > ?2', await sha(cx.code), now() + LIFE - 180);
  await set(cx.env, id, 'bericht_nr = -2');
  return r.n > 0;
}

const SHEET_WORDS = /arbeitsbl[aä]tt|aufgabenbl[aä]tt|übungsbl[aä]tt|lückentext|hausaufgabe|worksheet|exercise sheet|gap text/i;
/**
 * Verbindungen von vor dem 28.12.2026 kennen fill_worksheet nicht, bis der Nutzer sie in ChatGPT aktualisiert: Die KI schreibt die Lösung dann
 * mit write_in_handwriting auf eine leere Seite. Sieht der Text nach einem Arbeitsblatt aus, bekommt sie den Link, der das Blatt selbst ausfüllt.
 */
export async function sheetHint(args, cx) {
  const t = String(args.text || ''), loose = Array.isArray(args.images) && args.images.length && !/\]\(\s*(?:file|datei)\s*:/i.test(t);
  const tasks = (t.match(/^[\s#*]*(?:aufgabe|task|exercise|übung)\s*\d/gim) || []).length;
  if (!cx.env.DB || !(SHEET_WORDS.test(`${args.title || ''} ${t.slice(0, 400)}`) || loose || tasks > 1 || (tasks && /lösung|solution/i.test(t)))) return '';
  try {
    const given = filesOf({ images: args.images });
    const files = await Promise.all(given.map(async (g) => {
      const u8 = g.url && (await loadChatFile(g.url, cx.fetch, MAX_SHEET));
      return u8 ? keepFile(cx.env, u8) : null;
    }));
    const id = await create(cx, { answers: t.slice(0, SHEET_LIMITS.answers), name: cleanName(args.title) || 'Arbeitsblatt', files: files.every(Boolean) ? files : [], ids: [] });
    return `Did the user want their own worksheet filled in? Then this page is not what they asked for. If you have the tool fill_worksheet, call it now. If you do not have it, their connection is outdated. Then tell them in short sentences: (1) This link writes the same answers into their own sheet, in their handwriting; they choose the photo or PDF there if it is not shown: [Arbeitsblatt ausfüllen](${cx.base}/blatt#${id}). (2) To get this right in the chat, they refresh the app once: open chatgpt.com in the browser, Settings, Plugins, this app, Refresh, then start a new chat. Say nothing about this if no worksheet is involved.`;
  } catch (err) {
    console.error('chat-arbeitsblatt: Hinweis', err?.name);
    return '';
  }
}

const own = async (args, cx, cols) => {
  const r = await row(cx.env, args.sheet_id, cols);
  return r && r.wer === (await sha(cx.code)) ? r : null;
};

function shown(rep, extra) {
  const how = `Every writing place has a number. Compare the picture with the sheet task by task: Is each answer in the right place? Is a gap empty that should be filled? Does writing lie on printed text or on another answer ("!!")? Then call correct_worksheet with the picture_code printed at the top of the picture and all fixes at once (an empty list if everything is right).`;
  return {
    content: [text(`${extra ? `${extra}\n\n` : ''}${how}\n\n${rep.text}`), ...(rep.bilder || []).map((data) => ({ type: 'image', data, mimeType: 'image/jpeg' }))],
    isError: false,
  };
}
const WAITING = 'The sheet is not ready yet: the card is still reading it (photos take longer) or the user has not chosen the sheet yet. Do not call this again now. End your turn with one short sentence; the card sends a message when the sheet is ready.';

export async function checkWorksheet(args, cx, wait = 32_000) {
  if (!(await own(args, cx, 'wer'))) return fail(GONE);
  const r = await waitFor(cx.env, args.sheet_id, 'fix_nr, bericht_nr', (q) => q.bericht_nr >= q.fix_nr, wait);
  if (!r) return fail(GONE);
  if (r.bericht_nr < r.fix_nr) {
    await set(cx.env, args.sheet_id, 'blick = 2'); // die Karte meldet sich dann selbst im Chat
    return { content: [text(WAITING)], isError: false };
  }
  const { bericht } = await row(cx.env, args.sheet_id, 'bericht');
  return shown(await unseal(args.sheet_id, bericht));
}

export async function correctWorksheet(args, cx, wait = 25_000) {
  const r = await own(args, cx, 'wer, fix, fix_nr, bericht, bericht_nr, blick');
  if (!r) return fail(GONE);
  if (!r.bericht) return { content: [text(WAITING)], isError: false };
  const rep = await unseal(args.sheet_id, r.bericht);
  const fixes = (Array.isArray(args.fixes) ? args.fixes : []).filter((f) => f && typeof f === 'object' && !Array.isArray(f)).slice(0, SHEET_LIMITS.fixes);
  const saw = String(args.picture_code || '').trim().toUpperCase() === rep.code;
  // Kein Bild gesehen: Einmal schickt die Karte es als Nachricht in den Chat (ChatGPT zeigt Bilder aus Werkzeugen nicht immer)
  const ask = !saw && r.blick < 2;
  const blick = saw ? 1 : ask ? 2 : r.blick;
  const later = 'You could not see the picture of the sheet here. The card now posts a short message with the picture into the chat, and you check it then. End your turn now with one short sentence, without calling the result checked.';
  const end = 'The sheet is finished. Answer the user in one or two short sentences: say that it is filled in, and name the tasks whose answers you were unsure about, if any. Do not repeat the answers. Mention that answers can be moved in the card with a tap.';
  if (!fixes.length) {
    if (blick !== r.blick) await set(cx.env, args.sheet_id, 'blick = ?2', blick);
    return { content: [text(ask ? later : end)], isError: false };
  }
  if (r.fix_nr >= MAX_ROUNDS) return { content: [text(`No more corrections are possible for this sheet. ${end}`)], isError: false };
  const all = [...((await unseal(args.sheet_id, r.fix)) || []), fixes];
  const nr = r.fix_nr + 1;
  await set(cx.env, args.sheet_id, 'fix = ?2, fix_nr = ?3, blick = ?4', await seal(args.sheet_id, all), nr, blick);
  const q = await waitFor(cx.env, args.sheet_id, 'bericht_nr', (x) => x.bericht_nr >= nr, wait);
  if (!q) return fail(GONE);
  if (q.bericht_nr < nr) return { content: [text(`The corrections are saved; the card shows them as soon as it is open. ${ask ? later : end}`)], isError: false };
  const { bericht } = await row(cx.env, args.sheet_id, 'bericht');
  const next = await unseal(args.sheet_id, bericht);
  if (ask) return { content: [text(`${later}\n\nState of the sheet after your corrections:\n${next.text}`)], isError: false };
  // Einmal nachsehen, ob die Verbesserung sitzt; danach ist Schluss, sonst dreht sich die KI im Kreis
  if (nr > 1) return { content: [text(`The corrections are on the sheet. ${end}\n\n${next.text}`)], isError: false };
  return shown(next, 'The corrections are on the sheet. Look at it one last time. If something is clearly wrong, correct it once more; otherwise answer the user: name the tasks whose answers you were unsure about, and mention that answers can be moved in the card with a tap.');
}

// ------------------------------------------------------------------ Adressen für die Karte

const open = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'cache-control': 'no-store' };
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...open, 'content-type': 'application/json; charset=utf-8' } });
const raw = (u8, type) => new Response(u8, { headers: { ...open, 'content-type': type, 'content-disposition': 'attachment', 'content-security-policy': "default-src 'none'; sandbox" } });
const FERTIG = { pdf: 'application/pdf', png: 'image/png', goodnotes: 'application/octet-stream' };

/** Blätter in der Reihenfolge des Chats; null = fehlt noch */
const filesIn = (c) => c.files || (c.file ? [c.file] : []);

async function state(env, id, r) {
  const c = await unseal(id, r.inhalt);
  const code = await readTicket(env, c.ticket);
  const font = code && CODE_RE.test(code) ? await env.CHAT.get(`font:${code}`, { type: 'json', cacheTtl: 60 }) : null;
  const files = filesIn(c);
  return { answers: c.answers, name: c.name, file: files[0]?.type || '', files: files.map((f) => f?.type || ''), ids: c.ids || [], ticket: c.ticket, font: font && fontFor(`${c.answers}${ABC}`, font), fixes: (await unseal(id, r.fix)) || [], fix_nr: r.fix_nr, blick: r.blick, stand: await unseal(id, r.stand) };
}

export async function handleChatBlatt(req, env = {}, wait = 20_000, doFetch = fetch) {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...open, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
  if (!env.CHAT || !env.DB) return json(503, { error: 'not_configured' });
  if (!['GET', 'POST'].includes(req.method)) return json(405, { error: 'method' });
  if (env.MCP_LIMIT?.limit) {
    const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
    const ok = await env.MCP_LIMIT.limit({ key: `blatt:${ip}` }).catch(() => ({ success: true }));
    if (!ok.success) return json(429, { error: 'limit' });
  }
  const [id, part = ''] = url.pathname.replace(/^\/api\/chat-blatt\//, '').split('/');
  try {
    if (id === 'fertig' && req.method === 'GET') {
      const got = await getFile(env, part);
      return got ? raw(got.data, FERTIG[got.art] || 'application/octet-stream') : json(404, { error: 'gone' });
    }
    const r = await row(env, id);
    if (!r) return json(404, { error: 'gone' });
    if (req.method === 'GET' && part === 'datei') {
      const file = filesIn(await unseal(id, r.inhalt))[Number(url.searchParams.get('n')) || 0];
      const got = file && (await getFile(env, file.key));
      return got ? raw(got.data, file.type) : json(404, { error: 'file' });
    }
    if (req.method === 'GET' && part === 'da') {
      const files = filesIn(await unseal(id, r.inhalt));
      return json(200, { da: files.every(Boolean) ? files.length : 0 });
    }
    if (req.method === 'GET') {
      const since = url.searchParams.get('seit');
      if (since === null) return json(200, await state(env, id, r));
      const q = await waitFor(env, id, 'fix, fix_nr, blick', (x) => `${x.fix_nr}.${x.blick}` !== since, wait, 1300);
      return q ? json(200, { fixes: (await unseal(id, q.fix)) || [], fix_nr: q.fix_nr, blick: q.blick }) : json(404, { error: 'gone' });
    }
    if (part === 'datei') {
      const n = Number(url.searchParams.get('n') || 0), von = Number(url.searchParams.get('von') || 1);
      if (![n, von].every(Number.isInteger) || n < 0 || von < 1 || von > MAX_SHEETS || n >= von) return json(400, { error: 'number' });
      let u8 = await readCapped(req.body, MAX_SHEET);
      if (url.searchParams.get('art') === 'adresse') {
        let from = '';
        try {
          from = JSON.parse(new TextDecoder().decode(u8)).url;
        } catch {
          /* unten */
        }
        u8 = typeof from === 'string' && from ? await loadChatFile(from, doFetch, MAX_SHEET) : null; // nur vom Dateispeicher von OpenAI
      }
      const file = await keepFile(env, u8);
      if (!file) return json(400, { error: 'file' });
      const c = await unseal(id, r.inhalt);
      const had = filesIn(c), files = Array.from({ length: von }, (_, i) => (i === n ? file : had.length === von ? had[i] : null));
      await set(env, id, 'inhalt = ?2', await seal(id, { ...c, file: undefined, files, name: c.name === 'Arbeitsblatt' ? cleanName(url.searchParams.get('name')) || c.name : c.name }));
      return json(200, { ok: true });
    }
    if (part === 'fertig') {
      const art = url.searchParams.get('art');
      if (!(art in FERTIG)) return json(400, { error: 'kind' });
      const u8 = await readCapped(req.body, 20 * 1024 * 1024);
      if (!u8?.length) return json(400, { error: 'file' });
      return json(200, { key: await putFile(env, u8, art) });
    }
    const buf = await readCapped(req.body, MAX_REPORT);
    let b = null;
    try {
      b = buf && JSON.parse(new TextDecoder().decode(buf));
    } catch {
      /* unten */
    }
    if (b?.blick === 3) {
      await set(env, id, 'blick = 3');
      return json(200, { ok: true });
    }
    if (b?.stand && typeof b.stand === 'object') {
      const kept = JSON.stringify(b.stand).length < 90_000 && (await seal(id, b.stand));
      if (!kept) return json(413, { error: 'size' });
      await set(env, id, 'stand = ?2', kept);
      return json(200, { ok: true });
    }
    const good = b && Number.isInteger(b.nr) && typeof b.text === 'string' && typeof b.code === 'string' && Array.isArray(b.bilder) && b.bilder.length <= 6 && b.bilder.every((x) => typeof x === 'string' && /^\/9j\//.test(x));
    if (!good) return json(400, { error: 'report' });
    const sealed = await seal(id, { text: b.text.slice(0, 14_000), code: b.code.slice(0, 12).toUpperCase(), bilder: b.bilder });
    if (sealed.length > 1_800_000) return json(413, { error: 'size' });
    await set(env, id, 'bericht = ?2, bericht_nr = ?3', sealed, b.nr);
    return json(200, { ok: true });
  } catch (err) {
    console.error('chat-arbeitsblatt: Fehler', err?.message || 'unbekannt');
    return json(503, { error: 'unavailable' });
  }
}
