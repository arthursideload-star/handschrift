// Bilder für Handschrift-Seiten aus dem Chat (/api/chat-bild/…, scripts/mcp-handler.mjs, scripts/chat/widget.js).
//
// Im Text steht ein Bild als eigene Zeile:  ![Beschriftung](suche: volcano cross section)  oder  ![…](datei:1)
//   suche:  freie Bilder von Wikimedia Commons. Nur der Suchbegriff geht dorthin, vom Server aus (keine Nutzerdaten).
//   datei:  Bild aus dem Chat (hochgeladen oder von ChatGPT erzeugt). ChatGPT schickt dafür eine kurzlebige Adresse.
// Daraus wird  ![Beschriftung](bild:1),  und die Ansicht bekommt die Bildadressen getrennt in _meta.
//
// Adressen (src):  w/<Pfad>  = Durchreiche zu Commons, wird nicht gespeichert, nur zwischengespeichert (Cache)
//                  <22 Zeichen> = Bild aus dem Chat oder vom Gerät, liegt höchstens 1 Stunde im KV-Speicher
import { readTicket } from './chat-export.mjs';

export const MAX_IMAGES = 6;
export const MAX_BYTES = 8 * 1024 * 1024;
const TTL = 3600;
const ID = /^[\w-]{22}$/;
const THUMB = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/(?:commons|de|en)\/thumb\/[^\s?#]+$/;
const AGENT = 'handwriting-notes/1.0'; // allgemeiner Name; Wikimedia hätte gern eine Kontaktadresse darin, das entscheidet der Besitzer

const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const urlSafe = (s) => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Dateiart an den ersten Bytes erkennen, nie an der Angabe des Absenders. SVG ist absichtlich nicht dabei. */
export function sniff(u8) {
  const at = (i, ...v) => v.every((x, k) => u8[i + k] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Antwort lesen, aber höchstens MAX_BYTES. → Uint8Array | null */
async function readCapped(body, max = MAX_BYTES) {
  if (!body) return null;
  const reader = body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

// ------------------------------------------------------------------ Bilder aus dem Chat

/** Nur Dateispeicher von OpenAI: Der Server holt nie beliebige Adressen ab. */
export function chatFileAllowed(url) {
  try {
    const u = new URL(url);
    const h = u.hostname;
    return u.protocol === 'https:' && !u.port && !u.username && (h === 'chatgpt.com' || h.endsWith('.oaiusercontent.com') || h === 'files.openai.com' || /^oai[a-z0-9]{0,40}\.blob\.core\.windows\.net$/.test(h));
  } catch {
    return false;
  }
}

export async function storeImage(env, u8) {
  if (!u8 || !sniff(u8)) return null;
  const id = urlSafe(b64(crypto.getRandomValues(new Uint8Array(16))));
  await env.CHAT.put(`bild:${id}`, u8, { expirationTtl: TTL });
  return id;
}

/** Datei von ChatGPT holen und kurz ablegen. → src | null */
export async function takeChatFile(env, file, doFetch = fetch) {
  if (!env.CHAT || !chatFileAllowed(file?.download_url)) return null;
  try {
    const r = await doFetch(file.download_url, { signal: AbortSignal.timeout(12_000) });
    if (!r.ok || (r.url && !chatFileAllowed(r.url))) return null;
    return await storeImage(env, await readCapped(r.body));
  } catch (err) {
    console.error('chat-bilder: Datei nicht geladen', err?.name || 'unbekannt');
    return null;
  }
}

// ------------------------------------------------------------------ Suche bei Wikimedia Commons

const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&(amp|quot|#0?39|nbsp);/g, (_, e) => ({ amp: '&', quot: '"', nbsp: ' ' }[e] || "'")).replace(/\s+/g, ' ').trim();

/** Antwort der Commons-API → brauchbare Bilder { src, ratio, credit }, beste zuerst */
export function pickImages(data, max = 6) {
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const out = [];
  for (const p of pages) {
    const i = p.imageinfo?.[0];
    if (!i || !/^image\/(?:png|jpeg|svg\+xml|gif|webp)$/.test(i.mime) || !(i.width >= 200) || !(i.height >= 150)) continue;
    const ratio = i.height / i.width;
    if (ratio < 0.25 || ratio > 2.6) continue;
    const thumb = String(i.thumburl || '').split(/[?#]/)[0];
    if (!THUMB.test(thumb) || !/\.(?:png|jpe?g|gif|webp)$/i.test(thumb)) continue;
    const license = plain(i.extmetadata?.LicenseShortName?.value).slice(0, 40);
    if (!license) continue; // ohne Lizenzangabe nicht verwenden
    const artist = plain(i.extmetadata?.Artist?.value).slice(0, 60) || 'Unbekannt';
    out.push({ src: `w/${urlSafe(b64(new TextEncoder().encode(thumb)))}`, credit: `Bild: ${artist}, ${license}, Wikimedia Commons` });
    if (out.length >= max) break;
  }
  return out;
}

export async function searchImages(query, doFetch = fetch) {
  const q = String(query).replace(/[^\p{L}\p{N}\s'-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!q) return [];
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: `filetype:bitmap|drawing ${q}`, gsrnamespace: '6', gsrlimit: '20',
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: '960',
  });
  try {
    const r = await doFetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(6000), cf: { cacheEverything: true, cacheTtl: 86400 } });
    return r.ok ? pickImages(await r.json()) : [];
  } catch (err) {
    console.error('chat-bilder: Suche ging nicht', err?.name || 'unbekannt');
    return [];
  }
}

// ------------------------------------------------------------------ Text der KI

const MARK = /^[ \t]*!\[([^\]\n]{0,200})\]\(([^)\n]*)\)[ \t]*$/gm;

/**
 * Bildzeilen im Text auflösen. files = Bilder, die ChatGPT mitgeschickt hat.
 * → { text, images: { [n]: { list: [{ src, credit? }], file?: file_id } }, missing: number }
 */
export async function resolveImages(env, text, files = [], doFetch = fetch) {
  const jobs = [];
  const used = new Set();
  let out = text.replace(MARK, (_, caption, target) => {
    if (jobs.length >= MAX_IMAGES) return '';
    const n = jobs.length + 1;
    const t = target.trim();
    const f = /^(?:datei|file|image|bild)\s*:?\s*(\d+)$/i.exec(t);
    if (f && files[f[1] - 1]) {
      used.add(f[1] - 1);
      jobs.push({ file: files[f[1] - 1] });
    } else {
      // Erfundene Adressen und unbekannte Dateien: lieber nach der Beschriftung suchen als nichts zeigen
      const s = /^(?:suche|search)\s*:?\s*(.+)$/i.exec(t);
      jobs.push({ query: s ? s[1] : caption });
    }
    return `![${caption.trim()}](bild:${n})`;
  });
  files.forEach((file, i) => {
    if (used.has(i) || jobs.length >= MAX_IMAGES) return;
    jobs.push({ file });
    out = `${out.trimEnd()}\n\n![](bild:${jobs.length})`;
  });
  const found = await Promise.all(jobs.map(async (j) => {
    if (j.query !== undefined) return { list: await searchImages(j.query, doFetch) };
    const src = await takeChatFile(env, j.file, doFetch);
    return { list: src ? [{ src }] : [], ...(typeof j.file.file_id === 'string' ? { file: j.file.file_id.slice(0, 200) } : {}) };
  }));
  const images = {};
  let missing = 0;
  found.forEach((x, i) => {
    if (x.list.length || x.file) images[i + 1] = x;
    if (x.list.length) return;
    missing++;
    if (!x.file) out = out.replace(new RegExp(`^!\\[[^\\]\\n]*\\]\\(bild:${i + 1}\\)\\n?`, 'm'), '');
  });
  return { text: out, images, missing };
}

// ------------------------------------------------------------------ Adressen

const open = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' };
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...open, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

/** Bildbytes zu einer src → { u8, type } | null */
export async function readImage(env, src, doFetch = fetch) {
  let u8 = null;
  if (ID.test(src)) {
    const buf = await env.CHAT?.get(`bild:${src}`, 'arrayBuffer');
    u8 = buf && new Uint8Array(buf);
  } else if (/^w\/[\w-]{10,900}$/.test(src)) {
    let url = '';
    try {
      url = new TextDecoder().decode(unb64(src.slice(2)));
    } catch {
      return null;
    }
    if (!THUMB.test(url) || new URL(url).href.includes('/../')) return null;
    const r = await doFetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(12_000), cf: { cacheEverything: true, cacheTtl: 604800 } });
    if (r.ok) u8 = await readCapped(r.body);
  }
  const type = u8 && sniff(u8);
  return type ? { u8, type } : null;
}

export async function handleChatBild(req, env = {}, doFetch = fetch) {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...open, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
  if (env.MCP_LIMIT?.limit) {
    const ip = req.headers.get('cf-connecting-ip') || 'unbekannt';
    const ok = await env.MCP_LIMIT.limit({ key: `bild:${ip}` }).catch(() => ({ success: true }));
    if (!ok.success) return json(429, { error: 'limit' });
  }
  try {
    if (req.method === 'GET') {
      const got = await readImage(env, url.pathname.replace(/^\/api\/chat-bild\//, ''), doFetch);
      if (!got) return json(404, { error: 'gone' });
      return new Response(got.u8, { headers: { ...open, 'content-type': got.type, 'cache-control': 'public, max-age=3600', 'content-security-policy': "default-src 'none'; sandbox" } });
    }
    if (req.method !== 'POST') return json(405, { error: 'method' });
    // Nur wer eine eigene Verbindung hat, darf ein Bild ablegen (für 1 Stunde)
    if (!env.CHAT || !(await readTicket(env, url.searchParams.get('t')))) return json(403, { error: 'ticket' });
    const src = await storeImage(env, await readCapped(req.body, 2 * 1024 * 1024));
    return src ? json(200, { src }) : json(400, { error: 'image' });
  } catch (err) {
    console.error('chat-bilder: Fehler', err?.message || 'unbekannt');
    return json(503, { error: 'unavailable' });
  }
}

/** Werkzeug „picture“ für die Ansicht, falls sie unsere Adresse nicht direkt laden darf */
export async function pictureTool(args, env, doFetch = fetch) {
  if (typeof args.src === 'string') {
    const got = await readImage(env, args.src, doFetch);
    return got && got.u8.length < 4e6 ? { type: got.type, data: b64(got.u8) } : null;
  }
  if (typeof args.data === 'string' && args.data.length < 1_000_000 && (await readTicket(env, args.ticket))) {
    try {
      const src = await storeImage(env, unb64(args.data));
      return src && { src };
    } catch {
      return null;
    }
  }
  if (typeof args.download_url === 'string') {
    const src = await takeChatFile(env, args, doFetch);
    return src && { src };
  }
  return null;
}
