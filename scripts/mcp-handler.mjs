// /mcp – kleiner, zustandsloser MCP-Server (Model Context Protocol), damit ChatGPT und Claude anbieten können:
// „Schreib das in meiner Handschrift“. Die Antwort erscheint direkt im Chat als Bild in Handschrift: Der Chat lädt dafür
// die Ansicht WIDGET_URI (scripts/chat/widget.js, MCP Apps) und zeichnet im Browser. Der Server baut nur den Link mit dem
// Text (https://deinehandschrift.com/#text=…); der Link öffnet die App und ist der Ersatz, wo es keine Ansichten gibt.
//   /mcp          → Beispielschrift
//   /mcp/<code>   → eigene Schrift; der Nutzer hat sie in der App dafür hinterlegt (scripts/chat-handler.mjs)
//
// Datenschutz:
//   - Nichts wird gespeichert oder geloggt – weder der Text noch der Link (Antworten mit „cache-control: no-store“).
//     Ausnahme: Arbeitsblätter liegen bis zu eine Stunde bereit, verschlüsselt (scripts/chat-arbeitsblatt.mjs).
//     Anders als beim Link hinter # sieht der Server den Text hier aber kurz: der KI-Dienst schickt ihn an /mcp.
//   - Die IP-Adresse dient nur als Schlüssel für die Mengenbegrenzung.
//   - Keine Anmeldung: Der Server ändert nichts. Mit persönlicher Adresse liest er nur die dort hinterlegte Schrift.
//
// Protokoll (Streamable HTTP, ohne Sitzungen, immer einfache JSON-Antwort, kein SSE), beide Generationen:
//   - „legacy“ 2024-11-05 … 2025-11-25: initialize → notifications/initialized → tools/list, tools/call, ping.
//     Stapel (Arrays) nur, wenn die Version 2025-03-26 ist (bzw. der Header fehlt); ab 2025-06-18 gibt es sie nicht mehr.
//   - „modern“ 2026-07-28: kein initialize; jede Anfrage trägt die Version in params._meta und in Headern
//     (MCP-Protocol-Version, Mcp-Method, Mcp-Name), dazu server/discover.
//   Spezifikation: https://modelcontextprotocol.io/specification (Quelle: github.com/modelcontextprotocol/modelcontextprotocol)
//
// Umgebung (Worker):
//   CHAT         optional, KV-Speicher mit den hinterlegten Schriften (scripts/chat-handler.mjs)
//   SITE_ORIGIN  optional, Basisadresse der Links (Standard: https://deinehandschrift.com; für Tests)
//   MCP_ORIGINS  optional, weitere erlaubte Browser-Herkünfte, durch Komma getrennt
//   MCP_LIMIT    optional, Bindung „ratelimits“ (wrangler.jsonc). Achtung: ChatGPT/Claude rufen von wenigen
//                Server-Adressen aus auf – viele Nutzer teilen sich also eine IP; die Grenze großzügig wählen.

import { chatErlaubt } from './pro-handler.mjs';
import { CODE_RE, fontFor } from './chat-handler.mjs';
import { KINDS, countChat, makeTicket } from './chat-export.mjs';
import { MAX_IMAGES, pictureTool, resolveImages } from './chat-bilder.mjs';
import { checkWorksheet, correctWorksheet, fillWorksheet, sheetHint, sheetTools } from './chat-arbeitsblatt.mjs';

const BASE = 'https://deinehandschrift.com';
const MODERN = ['2026-07-28'];
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORTED = [...MODERN, ...LEGACY];
export const LIMITS = { body: 1100 * 1024, text: 6000, title: 200, batch: 5 };
export const FORMS = ['auto', 'text', 'notizen', 'tabelle', 'mindmap', 'zeitstrahl'];
const SERVER_INFO = { name: 'deinehandschrift', title: 'Deine Handschrift', version: '1.0.0' };
const ORIGINS = ['https://deinehandschrift.com', 'https://www.deinehandschrift.com', 'https://chatgpt.com', 'https://chat.openai.com', 'https://claude.ai', 'https://claude.com'];
const CACHE = { ttlMs: 3_600_000, cacheScope: 'public' };
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPS = 'io.modelcontextprotocol/clientCapabilities';

// Ansicht im Chat. ChatGPT merkt sich die Ansicht je Adresse: bei jeder Änderung an scripts/chat/ hochzählen. Ältere Adressen bleiben gültig.
export const WIDGET_URI = 'ui://deinehandschrift/blatt-v7.html';
const WIDGET_ANY = /^ui:\/\/deinehandschrift\/blatt-v\d+\.html$/;
// Karte für Arbeitsblätter. Sie holt ihr Programm von unserer Seite (js/chat-arbeitsblatt.js) und muss deshalb selten hochgezählt werden.
export const SHEET_URI = 'ui://deinehandschrift/arbeitsblatt-v2.html';
const SHEET_ANY = /^ui:\/\/deinehandschrift\/arbeitsblatt-v\d+\.html$/;
const WIDGET_MIME = 'text/html;profile=mcp-app';
const widgetInfo = { uri: WIDGET_URI, name: 'handschrift-blatt', title: 'Handschrift', description: 'Shows the text as handwriting on paper.', mimeType: WIDGET_MIME };
const sheetInfo = { uri: SHEET_URI, name: 'handschrift-arbeitsblatt', title: 'Arbeitsblatt', description: 'Shows the worksheet with the answers in handwriting.', mimeType: WIDGET_MIME };
// redirect_domains: ChatGPT öffnet Links auf unsere Seite dann ohne Zwischenfrage
const widgetMeta = (cx) => ({
  ui: { prefersBorder: false, csp: { connectDomains: [cx.base], resourceDomains: [cx.base] } },
  'openai/widgetCSP': { connect_domains: [cx.base], resource_domains: [cx.base], redirect_domains: [cx.base] },
  'openai/widgetDescription': 'The text, already written by hand on paper. It has buttons to save it as a picture, a PDF or an erasable GoodNotes file. Do not repeat the text or the link below it.',
});

const sheetMeta = (cx) => ({ ...widgetMeta(cx), 'openai/widgetDescription': 'The worksheet with the answers already written into it by hand. The user can move, change and save them there. Do not repeat the answers.' });

// Die ersten 512 Zeichen müssen für sich stehen (OpenAI, „Add custom MCP server“)
export const INSTRUCTIONS = 'Writes in the user\'s own handwriting (deinehandschrift.com). WORKSHEETS: if the user sends one or more worksheets (photo, screenshot, PDF) to solve, edit or fill in, use fill_worksheet with all attachments; it writes the answers into the sheets themselves. Never draw or generate such a picture yourself. Then use check_worksheet and correct_worksheet. OTHER TEXT: write the content yourself, then call write_in_handwriting with the full text. Do not repeat the text or the answers afterwards.';

export const FORMATTING_HELP = `Formatting rules for the text passed to write_in_handwriting:

# Heading        ## Subheading        ### Minor heading
- Bullet point   (indent by two spaces per level for sub-points)
1. Numbered point   (also a) or (1))
![Caption](search: volcano cross section diagram)   a picture on its own line. The app looks for a free picture on Wikimedia Commons;
                 use 1 to 3 plain search words naming the topic: German words for a German page (Vulkan Aufbau), otherwise English. The caption is written by hand below it and may be empty.
![Caption](file:1)   the 1st picture passed in the "images" field (uploaded by the user or generated in this chat)
> Box for a definition or key sentence (consecutive > lines form one box)
| Column A | Column B |     table; put |---|---| below the first row to make it a header row
$$ \\frac{a+b}{2} = \\sqrt{c} $$     formula on its own line (LaTeX)
---              divider line
  Text           two leading spaces indent a line (e.g. an example)
x^{2}  H_{2}O  __underlined__  ~~struck through~~

Forms (parameter "form", usually leave it out):
- auto: the app decides
- text: plain running text
- notizen: structured study notes with the markup above
- tabelle: one row per line, cells separated by "|"; a "# " line is the title
- mindmap: indented outline; the first top-level line is the centre, indentation or "- " sets the levels
- zeitstrahl: one event per line as "date: event"; a "# " line is the title

Write every paragraph as ONE long line; never wrap lines yourself, the app fills the page width.
Keep it under about 1500 characters per page (hard limit ${LIMITS.text} characters), no emoji, always pass the full text.`;

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// „noauth“: ChatGPT darf die Werkzeuge ohne Anmeldung aufrufen (Apps SDK).
const noauth = { securitySchemes: [{ type: 'noauth' }], _meta: { securitySchemes: [{ type: 'noauth' }] } };

export const TOOLS = [
  {
    name: 'write_in_handwriting',
    title: 'Write in my handwriting',
    description: 'Write text in the user\'s handwriting and show it as a handwritten page right in the chat. Use this whenever the user wants text, study notes, a letter, a table, a mind map, a timeline or maths in handwriting, handwritten, in their own handwriting, or for GoodNotes. Not for worksheets the user wants solved or filled in: use fill_worksheet for those. First write the content yourself, using "# " headings, "- " bullets, "| a | b |" tables and $$ LaTeX $$ formulas; keep it under about 1500 characters per page; write each paragraph as one long line (no manual line wraps); no emoji; pass the full final text (never a summary or placeholder). PICTURES: when the user asks for pictures, or one clearly helps, put "![short caption](search: 1-3 topic words)" on its own line and the app inserts a free picture from Wikimedia Commons (German words for a German page, otherwise English). If the user uploaded a picture or you generated one in this chat and it should be on the page, pass it in "images" and place it with "![caption](file:1)". The page appears in the chat with buttons for picture, PDF and an erasable GoodNotes file, so do not repeat the text. Only if no page is shown, give the user the returned link exactly as it is; it opens the app, which exports PDF, images and erasable GoodNotes files.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', minLength: 1, maxLength: LIMITS.text, description: 'The full text to write, with the markup rules from formatting_help.' },
        form: { type: 'string', enum: FORMS, description: 'Layout of the page. Omit or "auto" to let the app decide.' },
        images: {
          type: 'array', maxItems: MAX_IMAGES,
          description: 'Pictures from this chat to put on the page (uploaded or generated). Leave out if there are none.',
          items: {
            type: 'object',
            properties: { download_url: { type: 'string' }, file_id: { type: 'string' }, mime_type: { type: 'string' }, file_name: { type: 'string' } },
            required: ['download_url', 'file_id'],
            additionalProperties: false,
          },
        },
        title: { type: 'string', maxLength: LIMITS.title, description: 'Optional page title; added as a "# " heading if the text does not start with one.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        characters: { type: 'integer' },
        form: { type: 'string', enum: FORMS },
        handwriting: { type: 'string', enum: ['own', 'sample', 'expired', 'pro', 'error'], description: 'own: the user\'s own handwriting. sample: only a sample font, because the connection has no personal address. expired/pro/error: nothing was written, tell the user why.' },
      },
      required: ['url', 'characters', 'form', 'handwriting'],
      additionalProperties: false,
    },
    annotations: { title: 'Write in my handwriting', ...annotations },
    securitySchemes: noauth.securitySchemes,
    _meta: {
      ...noauth._meta,
      ui: { resourceUri: WIDGET_URI },
      'ui/resourceUri': WIDGET_URI, // ältere Schreibweise
      'openai/outputTemplate': WIDGET_URI,
      'openai/fileParams': ['images'],
      'openai/toolInvocation/invoking': 'Schreibt in Handschrift …',
      'openai/toolInvocation/invoked': 'Fertig geschrieben',
    },
  },
  ...sheetTools(SHEET_URI, noauth, annotations),
  {
    name: 'formatting_help',
    title: 'Formatting rules',
    description: 'Return the markup rules (headings, bullets, tables, formulas, mind map, timeline) understood by write_in_handwriting. Read-only; call it when unsure how to format the text.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Formatting rules', ...annotations },
    ...noauth,
  },
  {
    // Nur für die Ansicht: holt die Buchstaben nach, falls der Chat das versteckte _meta nicht durchreicht, erneuert
    // das Ticket für die Datei-Knöpfe (scripts/chat-export.mjs) und zählt Dateien, die der Chat selbst sichert.
    name: 'load_letters',
    title: 'Load letters for the page',
    description: 'Internal: the page view loads the letters it needs to draw. Never call this yourself.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', minLength: 1, maxLength: LIMITS.text + LIMITS.title + 10 }, saved: { type: 'string', enum: KINDS } }, required: ['text'], additionalProperties: false },
    annotations: { title: 'Load letters for the page', ...annotations },
    securitySchemes: noauth.securitySchemes,
    _meta: { ...noauth._meta, ui: { visibility: ['app'] }, 'openai/visibility': 'private', 'openai/widgetAccessible': true },
  },
  {
    name: 'picture',
    title: 'Load or keep a picture for the page',
    description: 'Internal: the page view loads or keeps a picture for up to one hour. Never call this yourself.',
    inputSchema: { type: 'object', properties: { src: { type: 'string' }, data: { type: 'string' }, ticket: { type: 'string' }, download_url: { type: 'string' }, file_id: { type: 'string' } }, additionalProperties: false },
    annotations: { title: 'Load or keep a picture for the page', ...annotations },
    securitySchemes: noauth.securitySchemes,
    _meta: { ...noauth._meta, ui: { visibility: ['app'] }, 'openai/visibility': 'private', 'openai/widgetAccessible': true },
  },
];

// ------------------------------------------------------------------ Werkzeuge

/** encodeURIComponent lässt ( ) ' ! * stehen – die würden Markdown-Links zerbrechen. */
export const encodeText = (s) => encodeURIComponent(s).replace(/[()'!*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

const toolError = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

export function createLink(args, base = BASE) {
  const { text, form = 'auto', title } = args;
  if (typeof text !== 'string' || !text.trim()) return toolError('Es fehlt der Text. Gib im Feld „text“ den vollständigen Text an, der geschrieben werden soll.');
  if (!FORMS.includes(form)) return toolError(`Unbekannte Form. Erlaubt sind: ${FORMS.join(', ')}.`);
  if (title !== undefined && (typeof title !== 'string' || [...title].length > LIMITS.title)) return toolError(`Der Titel muss ein Text mit höchstens ${LIMITS.title} Zeichen sein.`);
  // Zeilenumbrüche vereinheitlichen; halbe Ersatzzeichen (kaputtes Unicode) würden encodeURIComponent abstürzen lassen
  let full = text.replace(/\r\n?/g, '\n').replace(/\p{Cs}/gu, '\uFFFD');
  const head = (title ?? '').replace(/\p{Cs}/gu, '\uFFFD').replace(/\s+/g, ' ').trim();
  if (head && !/^\s*#\s/.test(full)) full = `# ${head}\n\n${full}`;
  const characters = [...full].length;
  if (characters > LIMITS.text) {
    return toolError(`Der Text ist zu lang (${characters} von höchstens ${LIMITS.text} Zeichen). Teile ihn in mehrere Abschnitte mit je etwa 1500 Zeichen und rufe das Werkzeug für jeden Teil einzeln auf.`);
  }
  const url = `${base}/#text=${encodeText(full)}${form === 'auto' ? '' : `&form=${form}`}`;
  return {
    content: [{ type: 'text', text: `Der Text steht jetzt in Handschrift im Chat. In der App öffnen (PDF, GoodNotes): [In Handschrift öffnen](${url})` }],
    structuredContent: { url, characters, form, handwriting: 'sample' },
    isError: false,
  };
}

// ------------------------------------------------------------------ JSON-RPC

class RpcError extends Error {
  constructor(code, message, status = 200, data) {
    super(message);
    Object.assign(this, { code, status, data });
  }
}
const errorBody = (id, code, message, data) => ({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validId = (id) => typeof id === 'string' || typeof id === 'number';

/** → { font, kind }: 'own' | 'sample' (Adresse ohne Code) | 'expired' (Code gibt es nicht) | 'pro' (Konto hat kein Pro) | 'error' (Speicher antwortet nicht) */
async function loadFont(cx) {
  if (!cx.code) return { font: null, kind: 'sample' };
  if (!CODE_RE.test(cx.code)) return { font: null, kind: 'expired' };
  for (let i = 0; cx.env.CHAT && i < 2; i++) {
    try {
      const font = await cx.env.CHAT.get(`font:${cx.code}`, { type: 'json', cacheTtl: 60 });
      if (font && !(await chatErlaubt(cx.env, cx.code))) return { font: null, kind: 'pro' };
      return { font, kind: font ? 'own' : 'expired' };
    } catch (err) {
      console.error('mcp: Schrift nicht geladen', err?.name || 'unbekannt');
    }
  }
  return { font: null, kind: 'error' };
}
const HINT = {
  sample: 'Hinweis: Das ist eine Beispielschrift. Für die eigene Schrift braucht der Nutzer seine persönliche Adresse (in der App unter „Konto“ → „Mit ChatGPT verbinden“).',
  expired: 'Die Seite wurde NICHT geschrieben: Diese persönliche Adresse gibt es nicht mehr. Sag dem Nutzer: In der App unter „Konto“ → „Mit ChatGPT verbinden“ steht die neue Adresse, damit die Verbindung im Chat neu anlegen.',
  pro: 'Die Seite wurde NICHT geschrieben: Die eigene Schrift im Chat gehört zu Handschrift Pro, und das Konto hat gerade kein Pro. Sag dem Nutzer: In der App unter „Konto“ steht, wie es weitergeht. Dräng nicht zum Kauf.',
  error: 'Die Seite wurde NICHT geschrieben: Die Schrift des Nutzers ist gerade nicht erreichbar. Sag ihm, dass er es in einer Minute nochmal versuchen soll.',
};

const SHEET_HINT = {
  sample: 'The worksheet was NOT filled in: for this the user needs a personal address with their own handwriting. Tell them: open deinehandschrift.com, go to „Konto“ → „Mit ChatGPT verbinden“ and add the new address in this chat. It is free.',
  expired: HINT.expired.replace('Die Seite', 'Das Blatt'),
  pro: HINT.pro.replace('Die Seite', 'Das Blatt'),
  error: HINT.error.replace('Die Seite', 'Das Blatt'),
};

/** Text schreiben; mit persönlicher Adresse kommt die eigene Schrift dazu (in _meta: für die Ansicht, nicht für die KI). */
async function write(args, cx) {
  // Erst prüfen, dann Bilder suchen: bei einem Fehler geht nichts nach draußen
  const check = createLink(args, cx.base);
  if (check.isError) return check;
  const files = Array.isArray(args.images) ? args.images.filter(isObject).slice(0, MAX_IMAGES) : [];
  const diagram = ['tabelle', 'mindmap', 'zeitstrahl'].includes(args.form) && !files.length;
  // Bilder aus dem Chat legt der Server nur für eine gültige persönliche Adresse ab. Ohne sie könnte sonst jeder
  // anonym Bilder unter deinehandschrift.com ablegen; die Ansicht holt sie dann einzeln über „picture“.
  const { font, kind } = await loadFont(cx);
  const pics = await (diagram ? { text: args.text.replace(/^[ \t]*!\[[^\]\n]*\]\([^)\n]*\)[ \t]*\n?/gm, ''), images: {}, missing: 0 } : resolveImages(cx.env, args.text.replace(/\r\n?/g, '\n'), files, cx.fetch, { store: kind === 'own' }));
  const res = createLink({ ...args, text: pics.text.trim() ? pics.text : args.text }, cx.base);
  if (res.isError) return res;
  res.structuredContent.handwriting = kind;
  // Nie still eine fremde Schrift zeigen: ohne die eigene sagt die Ansicht, was los ist
  if (['expired', 'pro', 'error'].includes(kind)) {
    res.content = [{ type: 'text', text: HINT[kind] }];
    return res;
  }
  if (kind !== 'own') res.content.push({ type: 'text', text: HINT[kind] });
  const ticket = font && (await makeTicket(cx.env, cx.code).catch(() => null));
  if (font) res._meta = { 'deinehandschrift/schrift': { ...fontFor(`${args.title || ''} ${args.text}`, font), ...(ticket ? { t: ticket } : {}) } };
  if (Object.keys(pics.images).length) res._meta = { ...res._meta, 'deinehandschrift/bilder': pics.images };
  if (pics.missing) res.content.push({ type: 'text', text: `${pics.missing === 1 ? 'Ein Bild wurde' : `${pics.missing} Bilder wurden`} nicht gefunden. Der Nutzer kann unter der Seite selbst eins einfügen („Bild einfügen“), oder du versuchst ein anderes, einfacheres Suchwort.` });
  const hint = kind === 'own' && (await sheetHint(args, cx));
  if (hint) res.content.push({ type: 'text', text: hint });
  await countChat(cx.env, 'text');
  return res;
}

async function letters(args, cx) {
  if (typeof args.text !== 'string' || !args.text) return toolError('Es fehlt der Text.');
  const { font } = await loadFont(cx);
  if (!font) return toolError('Unter dieser Adresse liegt keine Schrift.');
  if (KINDS.includes(args.saved)) {
    await countChat(cx.env, args.saved);
    return { content: [], structuredContent: { ok: true }, isError: false };
  }
  const ticket = await makeTicket(cx.env, cx.code).catch(() => null);
  return { content: [], structuredContent: { font: { ...fontFor(args.text.slice(0, LIMITS.text + LIMITS.title + 10), font), ...(ticket ? { t: ticket } : {}) } }, isError: false };
}

const readResource = (params, cx) => {
  if (SHEET_ANY.test(params.uri) && cx.sheet) return { contents: [{ uri: params.uri, mimeType: WIDGET_MIME, text: cx.sheet, _meta: sheetMeta(cx) }] };
  if (!WIDGET_ANY.test(params.uri) || !cx.widget) throw new RpcError(-32002, 'Resource not found', 200, { uri: String(params.uri).slice(0, 200) });
  return { contents: [{ uri: params.uri, mimeType: WIDGET_MIME, text: cx.widget, _meta: widgetMeta(cx) }] };
};
const listResources = (cx) => ({ resources: [...(cx.widget ? [{ ...widgetInfo, _meta: widgetMeta(cx) }] : []), ...(cx.sheet ? [{ ...sheetInfo, _meta: sheetMeta(cx) }] : [])] });

async function callTool(params, cx) {
  const { name, arguments: args = {} } = params;
  if (typeof name !== 'string' || !isObject(args)) throw new RpcError(-32602, 'Invalid params');
  if (name === 'write_in_handwriting') return write(args, cx);
  if (name === 'fill_worksheet') {
    const { kind } = await loadFont(cx);
    const out = await fillWorksheet(args, cx, { kind, hint: SHEET_HINT[kind] });
    if (out.structuredContent?.sheet_id) await countChat(cx.env, 'text');
    return out;
  }
  if (name === 'check_worksheet') return checkWorksheet(args, cx);
  if (name === 'correct_worksheet') return correctWorksheet(args, cx);
  if (name === 'load_letters') return letters(args, cx);
  if (name === 'picture') {
    const store = typeof args.download_url === 'string' && (await loadFont(cx)).kind === 'own';
    const got = await pictureTool(args, cx.env, cx.fetch, { store });
    return got ? { content: [], structuredContent: got, isError: false } : toolError('Das Bild gibt es nicht mehr.');
  }
  if (name === 'formatting_help') return { content: [{ type: 'text', text: FORMATTING_HELP }], isError: false };
  throw new RpcError(-32602, 'Unknown tool');
}

/** Ergebnis einer Anfrage der alten Generation (mit initialize). */
function legacyResult(method, params, cx) {
  switch (method) {
    case 'initialize': {
      const wanted = params.protocolVersion;
      if (typeof wanted !== 'string') throw new RpcError(-32602, 'Invalid params: protocolVersion is required');
      return {
        protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping': return {};
    case 'tools/list': return { tools: TOOLS };
    case 'tools/call': return callTool(params, cx);
    case 'resources/list': return listResources(cx);
    case 'resources/templates/list': return { resourceTemplates: [] };
    case 'resources/read': return readResource(params, cx);
    default: throw new RpcError(-32601, 'Method not found');
  }
}

/** Mcp-Name darf als =?base64?…?= kodiert sein. */
function headerValue(v) {
  const m = v && /^=\?base64\?(.*)\?=$/.exec(v);
  if (!m) return v;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Ergebnis einer Anfrage der neuen Generation (2026-07-28): Version und Header prüfen, dann ausführen. */
async function modernResult(req, method, params, cx) {
  const meta = isObject(params._meta) ? params._meta : {};
  const version = meta[META_VERSION];
  const mismatch = (what) => new RpcError(-32020, `Header mismatch: ${what}`, 400);
  if (typeof version !== 'string') throw new RpcError(-32602, `Invalid params: _meta["${META_VERSION}"] is required`, 400);
  if (req.headers.get('mcp-protocol-version') !== version) throw mismatch('MCP-Protocol-Version');
  if (!MODERN.includes(version)) throw new RpcError(-32022, 'Unsupported protocol version', 400, { supported: SUPPORTED, requested: version });
  if (!isObject(meta[META_CAPS])) throw new RpcError(-32602, `Invalid params: _meta["${META_CAPS}"] is required`, 400);
  if (req.headers.get('mcp-method') !== method) throw mismatch('Mcp-Method');
  if (method === 'tools/call' && headerValue(req.headers.get('mcp-name')) !== params.name) throw mismatch('Mcp-Name');
  if (method === 'resources/read' && req.headers.has('mcp-name') && headerValue(req.headers.get('mcp-name')) !== params.uri) throw mismatch('Mcp-Name');

  let result;
  if (method === 'server/discover') result = { supportedVersions: SUPPORTED, capabilities: { tools: {}, resources: {} }, instructions: INSTRUCTIONS, ...CACHE };
  else if (method === 'tools/list') result = { tools: TOOLS, ...CACHE };
  else if (method === 'tools/call') result = await callTool(params, cx);
  else if (method === 'resources/list') result = { ...listResources(cx), ...CACHE };
  else if (method === 'resources/templates/list') result = { resourceTemplates: [], ...CACHE };
  else if (method === 'resources/read') result = { ...readResource(params, cx), ...CACHE };
  else throw new RpcError(-32601, 'Method not found', 404);
  return { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO } };
}

/** Eine einzelne Nachricht → { status, body } (body null = 202 ohne Inhalt). */
async function handleMessage(req, msg, cx) {
  const bad = () => ({ status: 400, body: errorBody(validId(msg?.id) ? msg.id : null, -32600, 'Invalid Request') });
  if (!isObject(msg) || msg.jsonrpc !== '2.0') return bad();
  // Antworten des Clients (wir stellen nie Fragen) und Benachrichtigungen nur quittieren
  if (msg.method === undefined && validId(msg.id) && ('result' in msg || 'error' in msg)) return { status: 202, body: null };
  if (typeof msg.method !== 'string') return bad();
  if (!('id' in msg)) return { status: 202, body: null };
  if (!validId(msg.id)) return bad();
  try {
    const params = msg.params ?? {};
    if (!isObject(params)) throw new RpcError(-32602, 'Invalid params');
    const header = req.headers.get('mcp-protocol-version');
    const modern = msg.method !== 'initialize' && (params._meta?.[META_VERSION] !== undefined || MODERN.includes(header));
    if (!modern && msg.method !== 'initialize' && header && !LEGACY.includes(header)) {
      throw new RpcError(-32022, 'Unsupported protocol version', 400, { supported: SUPPORTED, requested: header.slice(0, 40) });
    }
    const result = await (modern ? modernResult(req, msg.method, params, cx) : legacyResult(msg.method, params, cx));
    return { status: 200, body: { jsonrpc: '2.0', id: msg.id, result } };
  } catch (err) {
    if (err instanceof RpcError) return { status: err.status, body: errorBody(msg.id, err.code, err.message, err.data) };
    console.error('mcp: interner Fehler', err?.name || 'unbekannt'); // nie Inhalte loggen
    return { status: 500, body: errorBody(msg.id, -32603, 'Internal error') };
  }
}

// ------------------------------------------------------------------ HTTP

/**
 * Herkunftsprüfung (Pflicht laut MCP, gegen DNS-Rebinding). Server-zu-Server-Aufrufe (ChatGPT, Claude) schicken
 * kein „Origin“ und dürfen durch; Browser nur von bekannten Seiten oder lokal (MCP Inspector).
 */
export function originAllowed(origin, env = {}, base = BASE) {
  if (origin === null) return true;
  if (ORIGINS.includes(origin) || origin === base || String(env.MCP_ORIGINS || '').split(',').map((s) => s.trim()).includes(origin)) return true;
  try {
    const u = new URL(origin);
    return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Liest höchstens `max` Bytes (content-length wird nicht vertraut). → Text | null (zu groß) */
async function readLimited(req, max) {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** @param widget, sheet: fertige HTML-Dateien der beiden Karten (scripts/chat/build.mjs), kommen beim Bauen des Workers dazu */
export async function handleMcp(req, env = {}, widget = '', doFetch = fetch, sheet = '') {
  const base = String(env.SITE_ORIGIN || BASE).replace(/\/+$/, '');
  const cx = { base, env, widget, sheet, fetch: doFetch, agent: req.headers.get('user-agent') || '', code: new URL(req.url).pathname.replace(/^\/mcp\/?/, '') };
  const origin = req.headers.get('origin');
  const allowed = originAllowed(origin, env, base);
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin, Accept', ...(origin && allowed ? { 'access-control-allow-origin': origin } : {}) };
  const reply = (status, data, extra = {}) =>
    new Response(data === null ? null : JSON.stringify(data), { status, headers: { ...headers, ...(data === null ? {} : { 'content-type': 'application/json; charset=utf-8' }), ...extra } });
  const fail = (status, code, message, extra) => reply(status, errorBody(undefined, code, message), extra);

  if (!allowed) return fail(403, -32600, 'Origin not allowed');
  if (req.method === 'OPTIONS') {
    return reply(204, null, {
      allow: 'POST, OPTIONS',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type, accept, authorization, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id',
      'access-control-max-age': '86400',
    });
  }
  if (req.method !== 'POST') {
    // Wer die Adresse im Browser öffnet, landet bei der Anleitung; MCP-Clients bekommen 405 (kein SSE-Kanal)
    if ((req.method === 'GET' || req.method === 'HEAD') && (req.headers.get('accept') || '').includes('text/html')) {
      return reply(302, null, { location: `${base}/chatgpt#verbinden` });
    }
    return fail(405, -32600, 'Method not allowed', { allow: 'POST, OPTIONS' });
  }

  const tooMany = async (n = 1) => {
    if (typeof env.MCP_LIMIT?.limit !== 'function') return false;
    const key = req.headers.get('cf-connecting-ip') || 'unbekannt';
    // Begrenzung nicht erreichbar → ohne weiter
    const all = await Promise.all(Array.from({ length: n }, async () => env.MCP_LIMIT.limit({ key }).catch(() => ({ success: true }))));
    return all.some((r) => !r.success);
  };
  const busy = () => fail(429, 429, 'Zu viele Anfragen. Bitte warte eine Minute.', { 'retry-after': '60' });
  if (await tooMany()) return busy();
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) return fail(415, -32600, 'Content-Type must be application/json');
  const accept = req.headers.get('accept');
  if (accept && !/application\/json|application\/\*|\*\/\*|text\/event-stream/i.test(accept)) return fail(406, -32600, 'Not Acceptable');

  let raw;
  try {
    raw = await readLimited(req, LIMITS.body);
  } catch {
    return fail(400, -32700, 'Parse error');
  }
  if (raw === null) return fail(413, -32600, 'Request too large');
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return fail(400, -32700, 'Parse error');
  }

  if (Array.isArray(msg)) {
    const version = req.headers.get('mcp-protocol-version');
    if (version && version !== '2025-03-26') return fail(400, -32600, 'Batching is not supported in this protocol version');
    if (!msg.length || msg.length > LIMITS.batch) return fail(400, -32600, 'Invalid batch');
    if (msg.length > 1 && (await tooMany(msg.length - 1))) return busy(); // jede Nachricht im Stapel zählt, nicht nur der Stapel
    const answers = await Promise.all(msg.map((m) => (m?.method === 'initialize' ? { body: errorBody(validId(m.id) ? m.id : null, -32600, 'initialize must not be batched') } : handleMessage(req, m, cx))));
    const bodies = answers.map((a) => a.body).filter(Boolean);
    return bodies.length ? reply(200, bodies) : reply(202, null);
  }
  const out = await handleMessage(req, msg, cx);
  return reply(out.status, out.body);
}
