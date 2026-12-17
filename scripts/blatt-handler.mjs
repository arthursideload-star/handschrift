// POST /api/blatt-ocr – Arbeitsblatt-Foto: Texterkennung mit Claude verbessern.
//
// Der Browser liest das Foto zuerst selbst (Tesseract/Paddle) und kennt damit die genauen Positionen der Wörter.
// Er schickt das entzerrte Foto und die Liste seiner Wörter (Nummer, Text, Rahmen) hierher. Die KI vergleicht
// jedes Wort mit dem Bild und liefert nur Korrekturen zurück:
//   fixes: [{ i, t }]      Wort Nr. i heißt in Wirklichkeit t   (t = "" → war kein Text, wegwerfen)
//   extra: [{ t, b }]      Text, den die lokale Erkennung ganz übersehen hat, mit grobem Rahmen b = [x0, y0, x1, y1]
// Die Rahmen (und damit die Lage der Antwortfelder) bleiben so die der lokalen Erkennung; die KI liefert nur
// den richtigen Wortlaut. Fällt der Server aus oder ist das Tageslimit erreicht, bleibt die lokale Erkennung.
//
// Gleiche Regeln wie /api/tafel: Anmeldung (Supabase-Token) + Tageslimit (Funktion tafel_take, zählt gemeinsam),
// Schlüssel nur als Worker-Secret ANTHROPIC_API_KEY, nichts wird gespeichert.
// GET /api/blatt-ocr → { configured, limit }.
//
// Umgebung zusätzlich: BLATT_MODEL, BLATT_EFFORT (Standard: wie TAFEL_MODEL, Effort „medium“).

import { json, fail, config, takeQuota, apiError } from './tafel-handler.mjs';

const MAX_B64 = Math.floor((5 * 1024 * 1024 * 4) / 3);
const MAX_BODY = 8 * 1024 * 1024;
const MAX_WORDS = 1800;
const MEDIA = ['image/jpeg', 'image/png', 'image/webp'];

export const SCHEMA = {
  type: 'object',
  properties: {
    fixes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { i: { type: 'integer' }, t: { type: 'string' } },
        required: ['i', 't'],
        additionalProperties: false,
      },
    },
    extra: {
      type: 'array',
      items: {
        type: 'object',
        properties: { t: { type: 'string' }, b: { type: 'array', items: { type: 'integer' } } },
        required: ['t', 'b'],
        additionalProperties: false,
      },
    },
    notes: { type: 'string' },
  },
  required: ['fixes', 'extra', 'notes'],
  additionalProperties: false,
};

export const SYSTEM = `Du korrigierst die Texterkennung eines Arbeitsblatt-Fotos. Eine App schreibt anschließend die Antworten eines Schülers in die Lücken, Zeilen und Kästchen dieses Blattes; sie findet die Aufgaben über die erkannten Wörter („1.“, „a)“, „Aufgabe 2“, „Setze ein“ …). Ein falsch gelesenes Wort kann eine ganze Aufgabe unauffindbar machen.

Du bekommst das Foto (Bild 1) und eine nummerierte Liste der Wörter, die eine einfache lokale Texterkennung gelesen hat: „Nr: Text @ [x0, y0, x1, y1]“ in Pixeln des Fotos, Ursprung oben links. Diese Erkennung macht oft Fehler: verwechselte Buchstaben und Ziffern („l“/„1“/„I“, „0“/„O“, „5“/„S“), zerrissene oder zusammengeklebte Wörter, Umlaute ohne Punkte, Müll aus Linien, Tabellenrahmen, Kästchen und Bildern („|“, „—“, „EE“, „ial“).

Aufgabe:
1. Prüfe jedes Wort gegen das Bild. Steht dort etwas anderes, liefere es in fixes mit der richtigen Schreibweise (genau wie gedruckt, mit Umlauten, Satzzeichen und Aufgabennummern wie „1.“, „2a)“, „b)“). Stimmt ein Wort, lass es weg – liefere NUR Änderungen.
2. Ist ein „Wort“ in Wirklichkeit kein Text (Rahmen, Linie, Kästchen, Fleck, Zeichnung, Schreiblinie aus Punkten oder Unterstrichen), setze t auf "".
3. Ein Wort, das aus zwei Wörtern besteht, gib mit Leerzeichen zurück („Setzeein“ → „Setze ein“). Ein zerrissenes Wort: setze den ganzen Wortlaut in das erste Teilstück und leere die übrigen („Auf“, „gabe“ → Nr. a: „Aufgabe“, Nr. b: "").
4. Fehlt gedruckter Text, den die Liste gar nicht enthält (vor allem Aufgabennummern, Überschriften, Anweisungen), liefere ihn in extra mit einem groben Rahmen b = [x0, y0, x1, y1] in Pixeln des Fotos. Nur gedruckter Text des Blattes, kein Gekritzel.
5. Handschrift, die jemand schon auf das Blatt geschrieben hat (Ausgefülltes), gehört nicht zum Blatt: setze solche Wörter auf "" und nimm sie nicht in extra auf.
6. Lücken und Schreiblinien („____“, „……“) bleiben unverändert, sie sind keine Fehler. Lösungen darfst du nie ergänzen oder erraten – gib nur wieder, was gedruckt dasteht.

notes: ein kurzer deutscher Satz, falls etwas schwer zu lesen war (sonst leer).`;

/** → { image, words } oder { error, message } */
export function validateBlatt(body) {
  const im = body && body.image;
  if (!im || typeof im.data !== 'string' || !MEDIA.includes(im.media_type)) return { error: 'bad_request', message: 'Das Bildformat wird nicht unterstützt (JPG, PNG oder WebP).' };
  if (im.data.length > MAX_B64) return { error: 'too_large', message: 'Das Bild ist zu groß. Bitte ein kleineres Foto wählen.' };
  if (im.data.length < 100 || !/^[A-Za-z0-9+/]+=*$/.test(im.data.slice(0, 2000))) return { error: 'bad_request', message: 'Das Bild ist beschädigt.' };
  if (!Array.isArray(body.words) || !body.words.length) return { error: 'bad_request', message: 'Es wurden keine Wörter geschickt.' };
  if (body.words.length > MAX_WORDS) return { error: 'bad_request', message: 'Zu viele Wörter auf einem Foto.' };
  const words = [];
  for (const w of body.words) {
    const b = w && w.b;
    if (!w || !Number.isInteger(w.i) || typeof w.t !== 'string' || !Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(+v)))
      return { error: 'bad_request', message: 'Die Wortliste ist ungültig.' };
    words.push({ i: w.i, t: w.t.slice(0, 80), b: b.map((v) => Math.round(+v)) });
  }
  const num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : null);
  return { image: { data: im.data, media_type: im.media_type, w: num(im.w), h: num(im.h) }, words };
}

export function buildBlattContent({ image, words }) {
  const size = image.w && image.h ? ` (${image.w} × ${image.h} Pixel)` : '';
  const list = words.map((w) => `${w.i}: ${w.t} @ [${w.b.join(', ')}]`).join('\n');
  return [
    { type: 'text', text: `Bild 1 – das Arbeitsblatt${size}. Alle Rahmen beziehen sich auf dieses Bild.` },
    { type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } },
    { type: 'text', text: `Wörter der lokalen Erkennung:\n${list}\n\nLiefere jetzt nur die Korrekturen (fixes) und den übersehenen Text (extra).` },
  ];
}

/** Antwort der KI prüfen: nur bekannte Nummern, Texte kurz, Rahmen im Bild. */
export function sanitizeBlatt(d, words, size = {}) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.fixes) || !Array.isArray(d.extra)) return null;
  const known = new Set(words.map((w) => w.i));
  const seen = new Set();
  const fixes = [];
  for (const f of d.fixes) {
    if (!f || !Number.isInteger(f.i) || !known.has(f.i) || seen.has(f.i) || typeof f.t !== 'string') continue;
    seen.add(f.i);
    fixes.push({ i: f.i, t: f.t.replace(/\s+/g, ' ').trim().slice(0, 120) });
  }
  const W = size.w || 100000, H = size.h || 100000;
  const extra = [];
  for (const e of d.extra.slice(0, 200)) {
    if (!e || typeof e.t !== 'string' || !Array.isArray(e.b) || e.b.length !== 4 || !e.b.every((v) => Number.isFinite(+v))) continue;
    const t = e.t.replace(/\s+/g, ' ').trim().slice(0, 200);
    let [x0, y0, x1, y1] = e.b.map((v) => Math.round(+v));
    x0 = Math.max(0, Math.min(W, x0)); x1 = Math.max(0, Math.min(W, x1));
    y0 = Math.max(0, Math.min(H, y0)); y1 = Math.max(0, Math.min(H, y1));
    if (!t || x1 - x0 < 4 || y1 - y0 < 4) continue;
    extra.push({ t, b: [x0, y0, x1, y1] });
  }
  return { fixes, extra, notes: typeof d.notes === 'string' ? d.notes.slice(0, 500) : '' };
}

/** @param {{ client?: object, fetch?: Function, sdk?: object }} deps  für Tests */
export async function handleBlatt(req, env = {}, deps = {}) {
  const cfg = config(env);
  if (req.method === 'GET') return json(200, { configured: !!cfg.key || !!deps.client, limit: cfg.limit });
  if (req.method !== 'POST') return fail(405, 'method', 'Nur POST ist erlaubt.');
  if (!cfg.key && !deps.client) return fail(503, 'not_configured', 'Die KI-Erkennung ist auf diesem Server nicht eingerichtet.');
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'Das Foto ist zu groß. Bitte ein kleineres Foto wählen.');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return fail(401, 'unauthorized', 'Bitte melde dich an, um die KI-Erkennung zu nutzen.');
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
  const v = validateBlatt(body);
  if (v.error) return fail(v.error === 'too_large' ? 413 : 400, v.error, v.message);

  const quota = await takeQuota(token, cfg, deps.fetch || fetch);
  if (!quota.ok) return fail(quota.status, quota.error, quota.message);

  const sdk = deps.sdk || (await import('@anthropic-ai/sdk'));
  const Anthropic = sdk.default || sdk.Anthropic || sdk;
  const client = deps.client || new Anthropic({ apiKey: cfg.key, maxRetries: 2, timeout: 120_000 });
  const effort = ['low', 'medium', 'high', 'xhigh', 'max'].includes(env.BLATT_EFFORT) ? env.BLATT_EFFORT : 'medium';
  const params = {
    model: env.BLATT_MODEL || cfg.model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort, format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: buildBlattContent(v) }],
  };
  let msg;
  try {
    msg = await client.messages.stream(params).finalMessage();
  } catch (err) {
    return apiError(err, Anthropic);
  }
  if (msg.stop_reason === 'refusal') return fail(422, 'refusal', 'Die KI hat dieses Foto nicht bearbeitet. Die Erkennung auf dem Gerät wird verwendet.');
  if (msg.stop_reason === 'max_tokens') return fail(422, 'too_long', 'Auf dem Blatt steht zu viel Text für einen Durchgang.');
  const text = (msg.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data = null;
  try {
    data = sanitizeBlatt(JSON.parse(text), v.words, v.image);
  } catch {
    data = null;
  }
  if (!data) return fail(502, 'ai_error', 'Die Antwort der KI war unvollständig.');
  return json(200, { ...data, model: msg.model, quota: { used: quota.used, limit: quota.limit } });
}
