// Bilder für Handschrift-Seiten aus dem Chat (/api/chat-bild/…, scripts/mcp-handler.mjs, scripts/chat/widget.js).
//
// Im Text steht ein Bild als eigene Zeile:  ![Beschriftung](suche: volcano cross section)  oder  ![…](datei:1)
//   suche:  freie Bilder von Wikimedia Commons (Suche dort, sonst aus dem Wikipedia-Artikel). Nur der Suchbegriff geht dorthin, vom Server aus (keine Nutzerdaten).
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
const THUMB = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/thumb\/[^\s?#]+$/;
const AGENT = 'DeineHandschrift/1.0 (https://deinehandschrift.com/kontakt)'; // Wikimedia verlangt Name und Kontakt, sonst lehnt es fast alles ab (429)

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
export async function readCapped(body, max = MAX_BYTES) {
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

// Azure-Namen kann jeder anlegen, deshalb nur das bekannte Konto von OpenAI, kein Muster wie „oai…“
const HOSTS = ['chatgpt.com', 'files.openai.com', 'oaidalleapiprodscus.blob.core.windows.net'];

/** Nur Dateispeicher von OpenAI: Der Server holt nie beliebige Adressen ab. */
export function chatFileAllowed(url) {
  try {
    const u = new URL(url);
    const h = u.hostname;
    return u.protocol === 'https:' && !u.port && !u.username && (HOSTS.includes(h) || h.endsWith('.oaiusercontent.com'));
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

/** Datei von ChatGPT holen. Weiterleitungen nur, wenn auch das Ziel erlaubt ist (vor dem Abruf geprüft). → Uint8Array | null */
export async function loadChatFile(address, doFetch, max = MAX_BYTES) {
  let url = address;
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!chatFileAllowed(url)) return null;
      const r = await doFetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'manual' });
      if (r.url && !chatFileAllowed(r.url)) return null;
      const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
      if (!to) return r.ok ? await readCapped(r.body, max) : null;
      url = new URL(to, url).href;
    }
    return null;
  } catch (err) {
    console.error('chat-bilder: Datei nicht geladen', err?.name || 'unbekannt');
    return null;
  }
}

/** Datei von ChatGPT holen und kurz ablegen (nur mit persönlicher Adresse aufrufen). → src | null */
export async function takeChatFile(env, file, doFetch = fetch) {
  return env.CHAT ? storeImage(env, await loadChatFile(file?.download_url, doFetch)) : null;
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

// Nur gelungene Bilder zwischenspeichern, sonst bliebe eine Ablehnung (429) tagelang stehen
const keep = (ttl) => ({ cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': 0 } });

/** Wikimedia begrenzt Anfragen je Absender, und den teilen wir uns bei Cloudflare mit anderen: höchstens zweimal kurz warten. */
async function wiki(url, opt, doFetch) {
  for (let i = 0; ; i++) {
    const r = await doFetch(url, opt);
    const wait = Math.max(700 * (i + 1), 1000 * (Number(r.headers.get('retry-after')) || 0));
    if ((r.status !== 429 && r.status !== 503) || i === 2 || wait > 3000) return r;
    await new Promise((ok) => setTimeout(ok, wait));
  }
}

/** Anfrage an die MediaWiki-API → data | null. Fehler kommen dort oft mit Status 200 („too-busy“), deshalb ohne Zwischenspeicher. */
async function ask(host, params, doFetch) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;
  for (let i = 0; i < 2; i++) {
    const r = await wiki(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(7000) }, doFetch);
    const d = r.ok ? await r.json() : { error: { code: r.status } };
    if (!d.error) return d;
    if (!/busy/.test(d.error.code) || i) {
      console.error('chat-bilder: Wikimedia', d.error.code); // ohne Suchbegriff
      return null;
    }
    await new Promise((ok) => setTimeout(ok, 600));
  }
  return null;
}

const INFO = { prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: '960' };
const FILLER = /(?<!\p{L})(?:cross[- ]sections?|labell?ed|diagrams?|schematics?|illustrations?|drawings?|pictures?|images?|photos?|photographs?|charts?|graphs?|maps?|simple|structure|anatomy|of|the|an?|in|for|with|aufbau|querschnitt|schnitt|schema|schaubild|diagramm|skizze|zeichnung|bild|foto|karte|beschriftet\p{L}*|einfach\p{L}*|der|die|das|des|dem|den|eine?r?s?|von|vom|im|mit|und|zur?|durch)(?!\p{L})/giu;
const DECO = /logo|icon|symbol|flag of|padlock|ambox|question|wiki|edit-|folder|portal|crystal|nuvola|signature|pronunciation|loudspeaker|qsicon|disambig/i;
const clean = (title) => String(title || '').toLowerCase().replace(/^file:/, '').replace(/[_-]+/g, ' ');
/** Beschriftung in einer anderen Sprache, am Dateinamen zu erkennen: „Water Cycle - id.svg“ */
const FOREIGN = /[ (](?:id|fr|es|it|pt|nl|pl|ru|ar|cs|sv|no|nb|da|fi|tr|uk|he|hu|ro|ca|eu|gl|el|bg|hr|sr|sl|sk|lt|lv|et|fa|hi|ja|ko|vi|zh(?: \w+)?|ta|te|ml|bn|mk|be|ms|eo|cy|ga|la|numbered|blank)\)?\.\w+$|[\u0400-\u04ff\u0600-\u06ff\u4e00-\u9fff\u3040-\u30ff]/;

/** Mögliche Artikel zum Suchbegriff, längste Wortgruppe zuerst: „human heart diagram“ → human heart, human, heart */
export function articleNames(q) {
  const words = q.replace(FILLER, ' ').split(/\s+/).filter(Boolean).slice(0, 5);
  const out = [];
  for (let n = words.length; n > 0; n--) for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '));
  return [...new Set(out)];
}

/** Bilder aus dem Wikipedia-Artikel zum Thema → [{ page, bonus }] */
async function articleImages(q, lang, doFetch) {
  const names = articleNames(q);
  if (!names.length) return [];
  for (const host of lang === 'de' ? ['de.wikipedia.org', 'en.wikipedia.org'] : ['en.wikipedia.org', 'de.wikipedia.org']) {
    const d = await ask(host, { titles: names.join('|'), redirects: '1', prop: 'pageimages|pageprops', piprop: 'name', pilimit: '20', ppprop: 'disambiguation' }, doFetch);
    const target = (name) => {
      let t = name.toLowerCase();
      for (const list of [d?.query?.normalized, d?.query?.redirects]) t = (list?.find((x) => x.from.toLowerCase() === t)?.to || t).toLowerCase();
      return d?.query?.pages?.find((p) => p.title.toLowerCase() === t && !p.missing && !p.pageprops);
    };
    const article = names.map(target).find(Boolean);
    if (!article) continue;
    const got = await ask(host, { titles: article.title, generator: 'images', gimlimit: '50', ...INFO }, doFetch);
    const title = clean(article.pageimage);
    return Object.values(got?.query?.pages || {}).filter((p) => !DECO.test(p.title)).map((page) => ({ page, bonus: title && clean(page.title).replace(/^[^:]*:/, '') === title ? 3 : 0 }));
  }
  return [];
}

async function commonsImages(q, doFetch) {
  const d = await ask('commons.wikimedia.org', { generator: 'search', gsrsearch: `filetype:bitmap|drawing ${q}`, gsrnamespace: '6', gsrlimit: '20', ...INFO }, doFetch);
  return Object.values(d?.query?.pages || {}).sort((a, b) => a.index - b.index).map((page, i) => ({ page, bonus: Math.max(0, 3 - i) }));
}

/** Beide Wege gleichzeitig: Die Suche passt oft genauer, ist für Server aber oft überlastet. Der Artikel geht fast immer. */
export async function searchImages(query, doFetch = fetch, lang = 'en') {
  const q = String(query).replace(/[^\p{L}\p{N}\s'-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!q) return [];
  const safe = (p) => p.catch((err) => (console.error('chat-bilder: Suche ging nicht', err?.name || 'unbekannt'), []));
  const all = (await Promise.all([safe(commonsImages(q, doFetch)), safe(articleImages(q, lang, doFetch))])).flat();
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const score = ({ page, bonus }) => {
    const name = clean(page.title);
    return bonus + words.filter((w) => name.includes(w)).length * 2
      + (/diagram|scheme|schema|section|querschnitt|structure|aufbau|anatomy|labell?ed/.test(name) ? 1 : 0)
      + (/[ (](?:de|german|deutsch)\)?[ .]/.test(name) ? (lang === 'de' ? 3 : -4) : FOREIGN.test(name) ? -6 : 0);
  };
  const best = all.map((x) => ({ ...x.page, s: score(x) })).sort((a, b) => b.s - a.s);
  const seen = new Set();
  return pickImages({ query: { pages: best.filter((p) => !seen.has(clean(p.title).replace(/^[^:]*:/, '')) && seen.add(clean(p.title).replace(/^[^:]*:/, ''))).map((p, i) => ({ ...p, index: i + 1 })) } });
}

/** Deutsch oder nicht? Danach richtet sich, welche Wikipedia gefragt wird. */
export const isGerman = (text) => (text.match(/[äöüß]|(?<!\p{L})(?:und|der|die|das|ist|nicht|eine?|mit|wird|sich)(?!\p{L})/giu) || []).length > text.length / 120;

// ------------------------------------------------------------------ Text der KI

const MARK = /^[ \t]*!\[([^\]\n]{0,200})\]\(([^)\n]*)\)[ \t]*$/gm;

/**
 * Bildzeilen im Text auflösen. files = Bilder, die ChatGPT mitgeschickt hat.
 * store: false → Bilder aus dem Chat nicht ablegen, nur ihre file_id nennen (die Ansicht holt sie selbst)
 * → { text, images: { [n]: { list: [{ src, credit? }], file?: file_id } }, missing: number }
 */
export async function resolveImages(env, text, files = [], doFetch = fetch, { store = true } = {}) {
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
  const lang = isGerman(text) ? 'de' : 'en';
  const found = await Promise.all(jobs.map(async (j) => {
    if (j.query !== undefined) return { list: await searchImages(j.query, doFetch, lang) };
    const file = typeof j.file.file_id === 'string' ? { file: j.file.file_id.slice(0, 200) } : {};
    if (!store) return { list: [], ...file };
    const src = await takeChatFile(env, j.file, doFetch);
    return { list: src ? [{ src }] : [], ...file };
  }));
  const images = {};
  let missing = 0;
  found.forEach((x, i) => {
    if (x.list.length || x.file) images[i + 1] = x;
    if (x.list.length || (x.file && !store)) return;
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
    // Erst vereinfachen, dann prüfen: „…/thumb/../../anderes“ würde sonst aus dem erlaubten Ordner herausführen
    if (!THUMB.test(url)) return null;
    url = new URL(url).href;
    if (!THUMB.test(url)) return null;
    const r = await wiki(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(12_000), cf: keep(604800) }, doFetch);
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

const inline = (u8) => {
  const type = u8 && u8.length < 4e6 && sniff(u8);
  return type ? { type, data: b64(u8) } : null;
};

/** Werkzeug „picture“ für die Ansicht, falls sie unsere Adresse nicht direkt laden darf. store: Bild aus dem Chat ablegen? */
export async function pictureTool(args, env, doFetch = fetch, { store = false } = {}) {
  if (typeof args.src === 'string') {
    const got = await readImage(env, args.src, doFetch);
    return got && inline(got.u8);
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
    // Ohne persönliche Adresse geht das Bild nur durch (direkt an die Ansicht), gespeichert wird nichts
    if (!store) return inline(await loadChatFile(args.download_url, doFetch));
    const src = await takeChatFile(env, args, doFetch);
    return src && { src };
  }
  return null;
}
