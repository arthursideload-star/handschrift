// /mcp – kleiner, zustandsloser MCP-Server (Model Context Protocol), damit ChatGPT und Claude anbieten können:
// „Schreib das in meiner Handschrift“. Er rechnet selbst nichts, sondern baut nur einen Link, der die App mit dem
// Text öffnet (https://deinehandschrift.com/#text=…). Die Handschrift bleibt auf dem Gerät des Nutzers.
//
// Datenschutz:
//   - Nichts wird gespeichert oder geloggt – weder der Text noch der Link (Antworten mit „cache-control: no-store“).
//     Anders als beim Link hinter # sieht der Server den Text hier aber kurz: der KI-Dienst schickt ihn an /mcp.
//   - Die IP-Adresse dient nur als Schlüssel für die Mengenbegrenzung.
//   - Keine Anmeldung: Der Server liest und ändert nichts, was jemandem gehört.
//
// Protokoll (Streamable HTTP, ohne Sitzungen, immer einfache JSON-Antwort, kein SSE), beide Generationen:
//   - „legacy“ 2024-11-05 … 2025-11-25: initialize → notifications/initialized → tools/list, tools/call, ping.
//     Stapel (Arrays) nur, wenn die Version 2025-03-26 ist (bzw. der Header fehlt); ab 2025-06-18 gibt es sie nicht mehr.
//   - „modern“ 2026-07-28: kein initialize; jede Anfrage trägt die Version in params._meta und in Headern
//     (MCP-Protocol-Version, Mcp-Method, Mcp-Name), dazu server/discover.
//   Spezifikation: https://modelcontextprotocol.io/specification (Quelle: github.com/modelcontextprotocol/modelcontextprotocol)
//
// Umgebung (Worker):
//   SITE_ORIGIN  optional, Basisadresse der Links (Standard: https://deinehandschrift.com; für Tests)
//   MCP_ORIGINS  optional, weitere erlaubte Browser-Herkünfte, durch Komma getrennt
//   MCP_LIMIT    optional, Bindung „ratelimits“ (wrangler.jsonc). Achtung: ChatGPT/Claude rufen von wenigen
//                Server-Adressen aus auf – viele Nutzer teilen sich also eine IP; die Grenze großzügig wählen.

const BASE = 'https://deinehandschrift.com';
const MODERN = ['2026-07-28'];
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORTED = [...MODERN, ...LEGACY];
export const LIMITS = { body: 64 * 1024, text: 6000, title: 200, batch: 10 };
export const FORMS = ['auto', 'text', 'notizen', 'tabelle', 'mindmap', 'zeitstrahl'];
const SERVER_INFO = { name: 'deinehandschrift', title: 'Deine Handschrift', version: '1.0.0' };
const ORIGINS = ['https://deinehandschrift.com', 'https://www.deinehandschrift.com', 'https://chatgpt.com', 'https://chat.openai.com', 'https://claude.ai', 'https://claude.com'];
const CACHE = { ttlMs: 3_600_000, cacheScope: 'public' };
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPS = 'io.modelcontextprotocol/clientCapabilities';

const INSTRUCTIONS = 'Turns text into a link that shows it in the user\'s own handwriting on deinehandschrift.com (German app). Write the content yourself first, then call create_handwriting_link and give the link to the user unchanged.';

export const FORMATTING_HELP = `Formatting rules for the text passed to create_handwriting_link:

# Heading        ## Subheading        ### Minor heading
- Bullet point   (indent by two spaces per level for sub-points)
1. Numbered point   (also a) or (1))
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

Keep it under about 1500 characters per page (hard limit ${LIMITS.text} characters), no emoji, always pass the full text.`;

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// „noauth“: ChatGPT darf die Werkzeuge ohne Anmeldung aufrufen (Apps SDK).
const noauth = { securitySchemes: [{ type: 'noauth' }], _meta: { securitySchemes: [{ type: 'noauth' }] } };

export const TOOLS = [
  {
    name: 'create_handwriting_link',
    title: 'Write in my handwriting',
    description: 'Create a link that shows text written in the user\'s handwriting. Use this when the user wants text, study notes, a table, a mind map, a timeline or maths in their own handwriting, handwritten, or for GoodNotes. First write the content yourself, using "# " headings, "- " bullets, "| a | b |" tables and $$ LaTeX $$ formulas; keep it under about 1500 characters per page; no emoji; pass the full final text (never a summary or placeholder). Then give the returned link to the user exactly as it is, without changing or shortening it. The app shows the text in the handwriting the user has drawn there (or a sample handwriting without an account) and exports it as PDF, image or an erasable GoodNotes file.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', minLength: 1, maxLength: LIMITS.text, description: 'The full text to write, with the markup rules from formatting_help.' },
        form: { type: 'string', enum: FORMS, description: 'Layout of the page. Omit or "auto" to let the app decide.' },
        title: { type: 'string', maxLength: LIMITS.title, description: 'Optional page title; added as a "# " heading if the text does not start with one.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { url: { type: 'string' }, characters: { type: 'integer' }, form: { type: 'string', enum: FORMS } },
      required: ['url', 'characters', 'form'],
      additionalProperties: false,
    },
    annotations: { title: 'Write in my handwriting', ...annotations },
    ...noauth,
  },
  {
    name: 'formatting_help',
    title: 'Formatting rules',
    description: 'Return the markup rules (headings, bullets, tables, formulas, mind map, timeline) understood by create_handwriting_link. Read-only; call it when unsure how to format the text.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Formatting rules', ...annotations },
    ...noauth,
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
    content: [{ type: 'text', text: `Dein Text ist bereit: [In Handschrift öffnen](${url})` }],
    structuredContent: { url, characters, form },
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

function callTool(params, base) {
  const { name, arguments: args = {} } = params;
  if (typeof name !== 'string' || !isObject(args)) throw new RpcError(-32602, 'Invalid params');
  if (name === 'create_handwriting_link') return createLink(args, base);
  if (name === 'formatting_help') return { content: [{ type: 'text', text: FORMATTING_HELP }], isError: false };
  throw new RpcError(-32602, 'Unknown tool');
}

/** Ergebnis einer Anfrage der alten Generation (mit initialize). */
function legacyResult(method, params, base) {
  switch (method) {
    case 'initialize': {
      const wanted = params.protocolVersion;
      if (typeof wanted !== 'string') throw new RpcError(-32602, 'Invalid params: protocolVersion is required');
      return {
        protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping': return {};
    case 'tools/list': return { tools: TOOLS };
    case 'tools/call': return callTool(params, base);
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
function modernResult(req, method, params, base) {
  const meta = isObject(params._meta) ? params._meta : {};
  const version = meta[META_VERSION];
  const mismatch = (what) => new RpcError(-32020, `Header mismatch: ${what}`, 400);
  if (typeof version !== 'string') throw new RpcError(-32602, `Invalid params: _meta["${META_VERSION}"] is required`, 400);
  if (req.headers.get('mcp-protocol-version') !== version) throw mismatch('MCP-Protocol-Version');
  if (!MODERN.includes(version)) throw new RpcError(-32022, 'Unsupported protocol version', 400, { supported: SUPPORTED, requested: version });
  if (!isObject(meta[META_CAPS])) throw new RpcError(-32602, `Invalid params: _meta["${META_CAPS}"] is required`, 400);
  if (req.headers.get('mcp-method') !== method) throw mismatch('Mcp-Method');
  if (method === 'tools/call' && headerValue(req.headers.get('mcp-name')) !== params.name) throw mismatch('Mcp-Name');

  let result;
  if (method === 'server/discover') result = { supportedVersions: SUPPORTED, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...CACHE };
  else if (method === 'tools/list') result = { tools: TOOLS, ...CACHE };
  else if (method === 'tools/call') result = callTool(params, base);
  else throw new RpcError(-32601, 'Method not found', 404);
  return { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO } };
}

/** Eine einzelne Nachricht → { status, body } (body null = 202 ohne Inhalt). */
function handleMessage(req, msg, base) {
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
    const result = modern ? modernResult(req, msg.method, params, base) : legacyResult(msg.method, params, base);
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

export async function handleMcp(req, env = {}) {
  const base = String(env.SITE_ORIGIN || BASE).replace(/\/+$/, '');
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

  if (env.MCP_LIMIT && typeof env.MCP_LIMIT.limit === 'function') {
    try {
      const { success } = await env.MCP_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'unbekannt' });
      if (!success) return fail(429, 429, 'Zu viele Anfragen. Bitte warte eine Minute.', { 'retry-after': '60' });
    } catch {
      /* Begrenzung nicht erreichbar → ohne weiter */
    }
  }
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
    const bodies = msg
      .map((m) => (m?.method === 'initialize' ? { body: errorBody(validId(m.id) ? m.id : null, -32600, 'initialize must not be batched') } : handleMessage(req, m, base)).body)
      .filter(Boolean);
    return bodies.length ? reply(200, bodies) : reply(202, null);
  }
  const out = handleMessage(req, msg, base);
  return reply(out.status, out.body);
}
