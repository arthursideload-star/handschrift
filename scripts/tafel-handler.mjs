// POST /api/tafel – Foto → Handschrift: Texterkennung eines Tafel-/Whiteboard-/Heftfotos mit Claude.
//
// Ablauf: Anmeldung prüfen (Supabase-Token des Nutzers) → Tageslimit (Supabase-Funktion tafel_take,
// supabase/tafel.sql) → Bilder an die Claude-API (offizielles SDK, strukturierte JSON-Ausgabe) → Zeilen und
// Blöcke zurück. Der API-Schlüssel liegt nur hier auf dem Server (Worker-Secret ANTHROPIC_API_KEY), nie
// im Browser. Bilder werden nicht gespeichert.
//
// Die KI liefert jede Zeile wörtlich (mit Markierungen für unsichere Stellen) und ordnet sie nur über
// Zeilennummern Blöcken zu – umformulieren kann sie beim Gliedern also nichts (js/board-doc.js → aiToMarkup).
//
// GET /api/tafel → { configured, limit } (ob die KI-Erkennung eingerichtet ist).
//
// Umgebung: ANTHROPIC_API_KEY (Secret), TAFEL_KEY (Secret, Server-Schlüssel für tafel_take, siehe supabase/tafel.sql),
// optional TAFEL_MODEL, TAFEL_EFFORT, TAFEL_DAILY_LIMIT,
// SUPABASE_URL, SUPABASE_KEY (öffentlicher Schlüssel; Standard wie in js/cloud.js), TAFEL_ALLOW_NO_LIMIT=1 (nur lokal:
// ohne die Supabase-Funktion tafel_take nur die Anmeldung prüfen; auf dem Server fehlt die Funktion → KI aus).

const DEFAULTS = {
  model: 'claude-opus-5-5',
  effort: 'high',
  limit: 30,
  supabaseUrl: 'https://bzoqgzvnoxiygxulncjp.supabase.co',
  supabaseKey: 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp',
};
const MAX_IMAGES = 5;
const MAX_IMAGE_B64 = Math.floor((5 * 1024 * 1024 * 4) / 3); // 5 MB je Bild (Grenze der API)
const MAX_BODY = 18 * 1024 * 1024;
const MEDIA = ['image/jpeg', 'image/png', 'image/webp'];
const BLOCK_TYPES = ['heading', 'text', 'bullet', 'numbered', 'box', 'example', 'formula', 'table', 'sketch'];
const CONTENT_TYPES = ['tafel', 'whiteboard', 'heft', 'buch', 'arbeitsblatt', 'sonstiges'];

// Strukturierte Ausgabe: keine Rekursion, keine Längen-/Zahlengrenzen, additionalProperties: false
export const SCHEMA = {
  type: 'object',
  properties: {
    content_type: { type: 'string', enum: CONTENT_TYPES },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          text: { type: 'string' },
          area: { type: 'integer' },
          box: { type: 'array', items: { type: 'number' } },
        },
        required: ['id', 'text', 'area', 'box'],
        additionalProperties: false,
      },
    },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: BLOCK_TYPES },
          level: { type: 'integer' },
          line_ids: { type: 'array', items: { type: 'integer' } },
          header: { type: 'boolean' },
          title: { type: 'string' },
        },
        required: ['type', 'level', 'line_ids', 'header', 'title'],
        additionalProperties: false,
      },
    },
    notes: { type: 'string' },
  },
  required: ['content_type', 'lines', 'blocks', 'notes'],
  additionalProperties: false,
};

export const SYSTEM = `Du überträgst Fotos von Schultafeln, Whiteboards, Heften, Büchern und Arbeitsblättern in Text. Das Ergebnis schreibt eine App anschließend in der Handschrift des Nutzers ab. Ein Schüler verlässt sich darauf, dass genau das dasteht, was auf der Tafel steht.

Wichtigste Regeln, in dieser Reihenfolge:
1. Vollständig: Jede Zeile mit Inhalt wird übertragen – auch Daten, Seitenzahlen, Randnotizen, Beschriftungen, Aufgabennummern und Text in Ecken oder in kleinen Schriften. Nichts zusammenfassen, nichts weglassen.
2. Wörtlich: Text genau so, wie er dasteht – gleiche Wörter, gleiche Reihenfolge, gleiche Abkürzungen, gleiche Groß-/Kleinschreibung, auch Rechtschreibfehler bleiben. Nichts ergänzen, nichts erklären, nichts umformulieren, nichts „verbessern“, keine eigenen Überschriften erfinden.
3. Genau bei Zeichen: Umlaute und ß, Zahlen, Einheiten, Fachbegriffe und Formeln exakt. Hoch- und Tiefstellungen als Unicode (x², H₂O, 10⁻³, Fe³⁺) oder mit ^{…}/_{…}, wenn es kein Unicode-Zeichen gibt. Brüche als a/b, bei mehrteiligen Zählern/Nennern mit Klammern: (a+b)/(c−d). Pfeile und Zeichen als Unicode: → ← ↔ ⇒ ⇔ ↑ ↓ × · ÷ ± ≈ ≠ ≤ ≥ √ ∞ ° π Δ und weitere griechische Buchstaben. Minus in Rechnungen als −, Bindestrich in Wörtern als -. Malzeichen genau wie geschrieben (× oder ·), die Variable x bleibt x. Dezimalkomma bzw. -punkt wie geschrieben. Bei 0/O, 1/l/I, 5/S, 2/Z, u/v, rn/m aus dem Zusammenhang entscheiden.
4. Unsicherheit markieren statt raten: Ist ein Wort oder Zeichen nicht sicher lesbar, schreibe deine beste Lesung als [?Lesung?]. Ist eine Stelle gar nicht lesbar, schreibe [?]. Lieber eine Stelle markieren als einen falschen Inhalt liefern. Nicht markieren, was eindeutig lesbar ist.
5. Hervorhebungen: Unterstrichenes als __Text__, Durchgestrichenes als ~~Text~~. Weggewischte, nicht mehr lesbare Reste und alles, was nicht zum Inhalt gehört (Raum, Personen, Tafelrahmen, Magnete, Spiegelungen), ignorieren.

Zeilen (lines):
- Eine Zeile pro geschriebener Zeile, in Lesereihenfolge: Bereiche/Spalten der Tafel von links nach rechts, in jedem Bereich von oben nach unten. Lange Sätze, die auf der Tafel umbrechen, dürfen zu einer Zeile zusammengefasst werden – der Wortlaut bleibt gleich.
- id: fortlaufend ab 1. area: Nummer des Tafelbereichs/der Spalte (ab 1; alles in einem Bereich = 1). box: [x0, y0, x1, y1] in Pixeln von Bild 1 (Übersicht), Ursprung oben links.
- Aufzählungszeichen (•, -, Häkchen) gehören nicht in den Text, Nummern wie „1.“, „a)“ schon.
- Tabellen: eine Zeile pro Tabellenzeile, Zellen mit „ | “ getrennt, leere Zellen leer lassen.
- Formeln und Rechnungen: eine Zeile pro Formelzeile. Rechenwege bleiben in ihrer Reihenfolge.
- Zeichnungen/Diagramme: deren Beschriftungen sind normale Zeilen; Pfeile zwischen Wörtern in einer Zeile als →.

Gliederung (blocks): Ordne JEDE Zeile genau einem Block zu, in Lesereihenfolge, nur über line_ids. Typen: heading (Überschrift; level 1 = Hauptüberschrift, 2 = Unterüberschrift, 3 = kleine Überschrift), text, bullet (Stichpunkte; level = Einrückung 1–3), numbered (nummerierte Liste), box (Merksatz, Definition, eingerahmter Text), example (Beispiel), formula (Formel, Gleichung, Rechnung), table (Tabelle; header = erste Zeile ist Kopfzeile), sketch (Zeichnung/Diagramm: line_ids = Beschriftungen, title = kurze neutrale Bezeichnung wie „Kreislauf“ oder „Koordinatensystem“). Bei anderen Typen title leer lassen, header false, level 1.

notes: kurz auf Deutsch, was beim Lesen schwierig war (z. B. „rechter Rand abgeschnitten“, „Spiegelung in der Mitte, zwei Wörter unsicher“), sonst leer.
content_type: tafel, whiteboard, heft, buch, arbeitsblatt oder sonstiges.

Steht auf dem Bild gar kein lesbarer Text, gib lines und blocks leer zurück und erkläre es in notes.`;

// ------------------------------------------------------------------ Antworten
const json = (status, data, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
  });
const fail = (status, error, message) => json(status, { error, message });

const config = (env = {}) => ({
  key: env.ANTHROPIC_API_KEY || '',
  model: env.TAFEL_MODEL || DEFAULTS.model,
  effort: ['low', 'medium', 'high', 'xhigh', 'max'].includes(env.TAFEL_EFFORT) ? env.TAFEL_EFFORT : DEFAULTS.effort,
  limit: Math.max(1, Math.min(500, Number(env.TAFEL_DAILY_LIMIT) || DEFAULTS.limit)),
  supabaseUrl: (env.SUPABASE_URL || DEFAULTS.supabaseUrl).replace(/\/$/, ''),
  supabaseKey: env.SUPABASE_KEY || DEFAULTS.supabaseKey,
  allowNoLimit: env.TAFEL_ALLOW_NO_LIMIT === '1',
  // Server-Schlüssel für public.tafel_take (supabase/tafel.sql): nur damit zählt die Funktion – ein Nutzer kann sie
  // dann nicht mehr direkt über die Supabase-API aufrufen und das Gesamtlimit für alle aufbrauchen.
  tafelKey: env.TAFEL_KEY || '',
});

// ------------------------------------------------------------------ Anmeldung + Tageslimit
/**
 * → { ok:true, used, limit } | { ok:false, status, error, message }
 * Zählt eine Erkennung für den angemeldeten Nutzer (Supabase-Funktion tafel_take). Gibt es die Funktion noch
 * nicht, wird nur die Anmeldung geprüft (ohne Limit).
 */
export async function takeQuota(token, cfg, doFetch = fetch) {
  const headers = { apikey: cfg.supabaseKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  let r;
  try {
    const rpcHeaders = cfg.tafelKey ? { ...headers, 'x-tafel-key': cfg.tafelKey } : headers;
    r = await doFetch(`${cfg.supabaseUrl}/rest/v1/rpc/tafel_take`, { method: 'POST', headers: rpcHeaders, body: JSON.stringify({ p_limit: cfg.limit }) });
  } catch {
    return { ok: false, status: 503, error: 'auth_unavailable', message: 'Die Anmeldung konnte gerade nicht geprüft werden. Bitte versuch es gleich noch einmal.' };
  }
  if (r.status === 401 || r.status === 403) return { ok: false, status: 401, error: 'unauthorized', message: 'Bitte melde dich erneut an.' };
  if (r.ok) {
    const d = await r.json().catch(() => null);
    if (d && d.ok === false && d.error === 'key') {
      console.error('tafel: Server-Schlüssel fehlt oder passt nicht – TAFEL_KEY (Worker-Secret) und private.set_tafel_key (supabase/tafel.sql) setzen; KI-Erkennung ist bis dahin aus');
      return { ok: false, status: 503, error: 'not_configured', message: 'Die KI-Erkennung ist gerade nicht verfügbar. Bitte nutze die Erkennung auf dem Gerät.' };
    }
    if (d && d.ok === false && d.global) return { ok: false, status: 429, error: 'busy_today', message: 'Die KI-Erkennung ist heute für alle ausgelastet. Morgen geht es weiter – oder nutze die Erkennung auf dem Gerät.' };
    if (d && d.ok === false) return { ok: false, status: 429, error: 'limit', message: `Heute sind keine Foto-Erkennungen mehr frei (${d.limit ?? cfg.limit} pro Tag). Morgen geht es weiter – oder nutze die Erkennung auf dem Gerät.` };
    return { ok: true, used: d?.used ?? null, limit: d?.limit ?? cfg.limit };
  }
  if (r.status === 404) {
    // Funktion fehlt (supabase/tafel.sql nicht eingespielt). Ohne Limit darf die KI nichts kosten: Konten sind gratis
    // und lassen sich per Skript anlegen, „nur Anmeldung prüfen“ wäre ein unbegrenzter Zugang zum KI-Budget.
    // Nur wer es ausdrücklich will (lokal: TAFEL_ALLOW_NO_LIMIT=1), bekommt den alten Weg mit reiner Anmeldeprüfung.
    const u = await doFetch(`${cfg.supabaseUrl}/auth/v1/user`, { headers }).catch(() => null);
    if (u && (u.status === 401 || u.status === 403)) return { ok: false, status: 401, error: 'unauthorized', message: 'Bitte melde dich erneut an.' };
    if (u && u.ok && cfg.allowNoLimit) return { ok: true, used: null, limit: null };
    if (u && u.ok) {
      console.error('tafel: Tageslimit-Funktion fehlt – supabase/tafel.sql im Supabase-SQL-Editor ausführen (KI-Erkennung ist bis dahin aus)');
      return { ok: false, status: 503, error: 'not_configured', message: 'Die KI-Erkennung ist gerade nicht verfügbar. Bitte nutze die Erkennung auf dem Gerät.' };
    }
  }
  return { ok: false, status: 503, error: 'auth_unavailable', message: 'Die Anmeldung konnte gerade nicht geprüft werden. Bitte versuch es gleich noch einmal.' };
}

// ------------------------------------------------------------------ Anfrage prüfen
/** → { images, board } oder { error, message } */
export function validateBody(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.images)) return { error: 'bad_request', message: 'Es wurde kein Bild geschickt.' };
  const images = body.images;
  if (!images.length || images.length > MAX_IMAGES) return { error: 'bad_request', message: `Bitte 1 bis ${MAX_IMAGES} Bilder schicken.` };
  const out = [];
  for (const [i, im] of images.entries()) {
    if (!im || typeof im.data !== 'string' || !MEDIA.includes(im.media_type)) return { error: 'bad_request', message: 'Das Bildformat wird nicht unterstützt (JPG, PNG oder WebP).' };
    if (im.data.length > MAX_IMAGE_B64) return { error: 'too_large', message: 'Ein Bild ist zu groß. Bitte ein kleineres Foto wählen.' };
    if (!/^[A-Za-z0-9+/]+=*$/.test(im.data.slice(0, 2000)) || im.data.length < 100) return { error: 'bad_request', message: 'Das Bild ist beschädigt.' };
    const num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : null);
    const rel = (v) => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : null);
    out.push({
      data: im.data,
      media_type: im.media_type,
      role: i === 0 ? 'overview' : 'tile',
      w: num(im.w),
      h: num(im.h),
      x: rel(im.x),
      y: rel(im.y),
      tw: rel(im.tw),
      th: rel(im.th),
    });
  }
  const board = ['green', 'black', 'white'].includes(body.board) ? body.board : null;
  return { images: out, board };
}

/** Inhalt der Nutzernachricht: Bilder mit kurzer Beschriftung. */
export function buildContent({ images, board }) {
  const content = [];
  const pct = (v) => `${Math.round(v * 100)} %`;
  images.forEach((im, i) => {
    const size = im.w && im.h ? ` (${im.w} × ${im.h} Pixel)` : '';
    const label =
      i === 0
        ? `Bild 1 – Übersicht${size}. Alle box-Koordinaten beziehen sich auf dieses Bild.`
        : `Bild ${i + 1} – vergrößerter Ausschnitt zum genauen Lesen${im.x != null ? `: ab ${pct(im.x)} von links, ${pct(im.y)} von oben, ${pct(im.tw)} breit, ${pct(im.th)} hoch` : ''}. Ausschnitte überlappen sich – jede Zeile nur einmal übertragen.`;
    content.push({ type: 'text', text: label });
    content.push({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } });
  });
  const kind = { green: 'eine grüne Kreidetafel', black: 'eine dunkle Tafel', white: 'ein Whiteboard oder Papier' }[board];
  content.push({
    type: 'text',
    text: `Das Foto wurde bereits zugeschnitten, entzerrt und im Kontrast verbessert${kind ? ` (vermutlich ${kind})` : ''}. Übertrage jetzt den gesamten Inhalt nach den Regeln.`,
  });
  return content;
}

/** Ergebnis der KI prüfen und bereinigen (Typen, Längen). */
export function sanitizeResult(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.lines) || !Array.isArray(d.blocks)) return null;
  const lines = d.lines
    .filter((l) => l && (typeof l.id === 'number' || typeof l.id === 'string') && typeof l.text === 'string')
    .slice(0, 2000)
    .map((l) => ({
      id: l.id,
      text: l.text.slice(0, 2000),
      area: Number.isFinite(+l.area) ? Math.round(+l.area) : 1,
      box: Array.isArray(l.box) && l.box.length === 4 && l.box.every((v) => Number.isFinite(+v)) ? l.box.map((v) => Math.round(+v)) : null,
    }));
  const blocks = d.blocks
    .filter((b) => b && Array.isArray(b.line_ids))
    .slice(0, 2000)
    .map((b) => ({
      type: BLOCK_TYPES.includes(b.type) ? b.type : 'text',
      level: Number.isFinite(+b.level) ? Math.round(+b.level) : 1,
      line_ids: b.line_ids.filter((v) => typeof v === 'number' || typeof v === 'string').slice(0, 2000),
      header: !!b.header,
      title: typeof b.title === 'string' ? b.title.slice(0, 200) : '',
    }));
  return {
    content_type: CONTENT_TYPES.includes(d.content_type) ? d.content_type : 'sonstiges',
    lines,
    blocks,
    notes: typeof d.notes === 'string' ? d.notes.slice(0, 1000) : '',
  };
}

// ------------------------------------------------------------------ Handler
/**
 * @param {Request} req
 * @param {object} env  Umgebung (Worker: env, Node: process.env)
 * @param {{ client?: object, fetch?: Function, sdk?: object }} deps  für Tests: Claude-Client, fetch, SDK-Modul
 */
export async function handleTafel(req, env = {}, deps = {}) {
  const cfg = config(env);
  if (req.method === 'GET') return json(200, { configured: !!cfg.key || !!deps.client, limit: cfg.limit });
  if (req.method !== 'POST') return fail(405, 'method', 'Nur POST ist erlaubt.');
  if (!cfg.key && !deps.client) return fail(503, 'not_configured', 'Die KI-Erkennung ist auf diesem Server nicht eingerichtet.');
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'Die Bilder sind zu groß. Bitte ein kleineres Foto wählen.');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return fail(401, 'unauthorized', 'Bitte melde dich an, um Fotos erkennen zu lassen.');
  // Mengenbegrenzung je Adresse (Cloudflare-Bindung „ratelimits“, wrangler.jsonc). Das Tageslimit gilt je Konto – Konten
  // sind aber gratis; ohne diese Bremse könnte ein Skript mit vielen Wegwerf-Konten das KI-Budget leeren. Die Bindung ist
  // optional (lokal/Tests: keine); fällt sie aus, geht es mit dem Tageslimit weiter.
  if (env.TAFEL_LIMIT && typeof env.TAFEL_LIMIT.limit === 'function') {
    try {
      const { success } = await env.TAFEL_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'unbekannt' });
      if (!success) return fail(429, 'rate_limited', 'Es kommen gerade sehr viele Anfragen von deinem Netz. Bitte warte eine Minute und versuch es noch einmal.');
    } catch {
      /* Begrenzung nicht erreichbar → Tageslimit reicht */
    }
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'bad_request', 'Die Anfrage konnte nicht gelesen werden.');
  }
  const v = validateBody(body);
  if (v.error) return fail(v.error === 'too_large' ? 413 : 400, v.error, v.message);

  const quota = await takeQuota(token, cfg, deps.fetch || fetch);
  if (!quota.ok) return fail(quota.status, quota.error, quota.message);

  const sdk = deps.sdk || (await import('@anthropic-ai/sdk'));
  const Anthropic = sdk.default || sdk.Anthropic || sdk;
  const client = deps.client || new Anthropic({ apiKey: cfg.key, maxRetries: 2, timeout: 175_000 });
  const params = {
    model: cfg.model,
    max_tokens: 32000,
    thinking: { type: 'adaptive' },
    output_config: { effort: cfg.effort, format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: buildContent(v) }],
  };
  let msg;
  try {
    try {
      // Lehnt das Modell aus Richtlinien-Gründen ab, versucht die API es serverseitig mit einem Ersatzmodell
      msg = await client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }).finalMessage();
    } catch (err) {
      if (!(err instanceof Anthropic.BadRequestError)) throw err;
      msg = await client.messages.stream(params).finalMessage(); // ohne Ersatzmodell (falls das hier nicht unterstützt wird)
    }
  } catch (err) {
    return apiError(err, Anthropic);
  }

  if (msg.stop_reason === 'refusal') return fail(422, 'refusal', 'Die KI hat dieses Foto nicht bearbeitet. Bitte ein anderes Foto versuchen oder die Erkennung auf dem Gerät nutzen.');
  if (msg.stop_reason === 'max_tokens') return fail(422, 'too_long', 'Auf dem Foto steht zu viel Text für einen Durchgang. Bitte die Tafel in zwei Hälften fotografieren.');
  const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data = null;
  try {
    data = sanitizeResult(JSON.parse(text));
  } catch {
    data = null;
  }
  if (!data) return fail(502, 'ai_error', 'Die Antwort der KI war unvollständig. Bitte noch einmal versuchen.');
  const fallback = (msg.usage?.iterations || []).some((it) => it?.type === 'fallback_message');
  return json(200, {
    ...data,
    model: msg.model,
    fallback,
    usage: { input_tokens: msg.usage?.input_tokens ?? null, output_tokens: msg.usage?.output_tokens ?? null },
    quota: { used: quota.used, limit: quota.limit },
  });
}

function apiError(err, Anthropic) {
  const status = err?.status;
  console.error('tafel: Claude-Fehler', err?.constructor?.name, status ?? '');
  if (Anthropic.AuthenticationError && err instanceof Anthropic.AuthenticationError) return fail(503, 'not_configured', 'Die KI-Erkennung ist gerade nicht verfügbar (Server-Schlüssel ungültig).');
  if (Anthropic.RateLimitError && err instanceof Anthropic.RateLimitError) return fail(503, 'busy', 'Die KI ist gerade ausgelastet. Bitte in einer Minute noch einmal versuchen.');
  if (Anthropic.BadRequestError && err instanceof Anthropic.BadRequestError) return fail(400, 'bad_image', 'Das Foto konnte nicht verarbeitet werden. Bitte ein anderes Foto versuchen.');
  if (Anthropic.APIConnectionTimeoutError && err instanceof Anthropic.APIConnectionTimeoutError) return fail(504, 'timeout', 'Die Erkennung hat zu lange gedauert. Bitte noch einmal versuchen.');
  if (Anthropic.APIError && err instanceof Anthropic.APIError) return fail(503, 'busy', 'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.');
  return fail(502, 'ai_error', 'Bei der Erkennung ist ein Fehler aufgetreten. Bitte noch einmal versuchen.');
}
