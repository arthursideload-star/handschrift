// Seitenaufrufe für die Zentrale (dashboard/) zählen – im Cloudflare Worker, ohne Skript im Browser.
//
// Datenschutz: Es wird nur eine Zahl pro Stunde und Seite hochgezählt (supabase/seitenaufrufe.sql).
// Nichts davon bezieht sich auf eine Person: keine IP-Adresse, kein User-Agent, keine Herkunft (Referrer),
// keine Cookies, nichts wird im Browser gespeichert oder ausgelesen. Der Worker sieht die Anfrage ohnehin,
// um die Seite auszuliefern; an Supabase geht nur „Seite X wurde aufgerufen“.
//
// Gezählt wird nur, was jemand im Browser als Seite öffnet:
//   - nur GET und nur Seiten (Startseite/App „/“, die Fehlerseite „404“, die Themenseiten), nicht Bilder, Skripte, die Zentrale selbst
//   - keine Bots, Link-Vorschauen (WhatsApp, iMessage …), Monitoring-Dienste und Programme ohne Browser
//   - keine Fehlerseiten durch Programme, die nach Lücken suchen (/.env, /wp-login.php …)
//   - kein Vorladen (Prefetch/Prerender) und nicht das Vorab-Speichern durch den Service Worker (sw.js)
// Themenseiten (/goodnotes, /en/ …) und Kampagnen-Kürzel (?k=…) zählt eine zweite Funktion (supabase/seitenaufrufe-v2.sql).
// Solange es sie in Supabase nicht gibt, laufen „/“ und „404“ unverändert weiter; der Rest wird einfach nicht gezählt.
// Lässt der Service Worker eine Seite neu aus dem Netz holen (sw.js: fetch(req, …)), zählt das wie ein Aufruf.

export const SB_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
export const SB_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp'; // öffentlicher Schlüssel, steht auch in js/cloud.js

/** Seiten, die gezählt werden (muss zu supabase/seitenaufrufe.sql passen). */
export const PAGES = ['/', '404'];
/** Themenseiten: welche es gibt, weiß der Worker (scripts/build-worker.mjs), welche gezählt werden, die Liste in seitenaufrufe-v2.sql. */
const THEMA = /^\/(?!dashboard)[a-z0-9-]+$|^\/en\/[a-z0-9-]*$/;

// Bekannte Bots, Vorschau-Dienste und Programme. Echte Browser (auch die In-App-Browser von TikTok, Instagram …)
// enthalten keines dieser Wörter.
const BOT = /(?<!cu)bot\b|bot\/|crawl|spider|slurp|scrape|preview|facebookexternalhit|meta-externalagent|whatsapp|telegram|discord|slack|skype|embedly|pinterest|vkshare|lighthouse|pagespeed|gtmetrix|headless|phantomjs|puppeteer|playwright|selenium|curl\/|wget|python|httpx|aiohttp|go-http|okhttp|java\/|node-fetch|undici|axios|postman|insomnia|uptime|pingdom|statuscake|monitor|validator|feedfetcher|^mozilla\/5\.0$/i;

/** Ist diese Anfrage ein echter Seitenaufruf im Browser? (ohne Seitenart: die entscheidet der Aufrufer) */
export function isPageView(req) {
  if (req.method !== 'GET') return false;
  if (/^https?:\/\/test\./.test(String(req.url))) return false; // Testseite zählt nicht mit
  const h = (n) => req.headers.get(n) || '';
  const ua = h('user-agent').trim();
  if (!ua || BOT.test(ua)) return false;
  if (/prefetch|prerender/i.test(`${h('sec-purpose')} ${h('purpose')} ${h('x-purpose')} ${h('x-moz')}`)) return false;
  const accept = h('accept').toLowerCase();
  const dest = h('sec-fetch-dest').toLowerCase();
  // Browser mit Sec-Fetch-Dest: „document“ = Seite im Tab. Holt der Service Worker die Seite für den Tab aus dem Netz,
  // kommt „empty“ mit dem Accept-Kopf der Seite (text/html). Sein Vorab-Speichern schickt dagegen Accept: */*.
  if (dest) return dest === 'document' || (dest === 'empty' && accept.includes('text/html'));
  // ältere Browser ohne Sec-Fetch-*
  return accept.includes('text/html');
}

/** Sucht hier ein Programm nach Lücken? Dann ist die Fehlerseite kein Besuch. (Pfad schon dekodiert) */
export function isScan(path) {
  const p = String(path).toLowerCase();
  return (
    p.includes('//') || // „//cms/wp-includes/…“
    /(^|\/)\.(?!well-known\/)/.test(p) || // .env, .git/config, .aws/…
    /\.(?!html?$)[a-z0-9~_-]{1,12}$/.test(p) || // Dateien (.php, .json, .js.map …): keine Seite, die jemand eintippt
    /(^|\/)(?:wp-|wp\b|wordpress|phpmyadmin|pma\b|admin(?:er)?\b|administrator\b|cgi-bin|xmlrpc|graphql|graphiql|actuator|swagger|api-docs|telescope|_profiler|_ignition|server-status|vendor\b|owa\b|autodiscover|boaform|hnap1|solr\b|jenkins|manager\b|rest\/v\d|v\d\/)/.test(p)
  );
}

/** Kampagnen-Kürzel aus dem Link (…/?k=tiktok-1) → Kürzel | null. Es sagt, welcher Link geklickt wurde, nie, von wem. */
export function campaign(search) {
  const k = new URLSearchParams(search || '').get('k');
  return k && /^[a-z0-9][a-z0-9-]{0,23}$/i.test(k) ? k.toLowerCase() : null;
}

// fehlt eine Funktion in Supabase noch (404), eine Weile nicht mehr fragen – je Funktion getrennt
const offUntil = { log_page_view: 0, log_seite: 0 };

function send(ctx, fn, body, { fetchImpl, now }) {
  if (now() < offUntil[fn]) return false;
  const done = fetchImpl(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
    .then((r) => {
      if (r.status === 404) offUntil[fn] = now() + 10 * 60_000;
    })
    .catch(() => {}); // Zählen darf die Seite nie stören
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(done);
  return true;
}

/**
 * Zählt einen Seitenaufruf, falls `req` einer ist. Läuft nach der Antwort weiter (ctx.waitUntil), die Seite wartet nicht.
 * @param {Request} req
 * @param {{ waitUntil?: (p: Promise<unknown>) => void } | undefined} ctx  Worker-Kontext
 * @param {string} page  '/', '404' oder der Pfad einer Themenseite ('/goodnotes', '/en/', …)
 * @param {{ search?: string }} [opt]  search: Abfrageteil der Adresse (nur das Kürzel ?k=… wird benutzt)
 * @returns {boolean} ob gezählt wird
 */
export function countPageView(req, ctx, page, { search = '', fetchImpl = fetch, now = Date.now } = {}) {
  if (!isPageView(req)) return false;
  const opt = { fetchImpl, now };
  const k = page === '404' ? null : campaign(search);
  if (PAGES.includes(page)) {
    const ok = send(ctx, 'log_page_view', { p: page }, opt);
    if (k) send(ctx, 'log_seite', { p: null, k }, opt); // Startseite zählt oben; hier nur das Kürzel
    return ok;
  }
  if (!THEMA.test(page)) return false;
  return send(ctx, 'log_seite', { p: page, k }, opt);
}

/** Nur für Tests: Sperre nach 404 zurücksetzen. */
export function _resetPageViews() {
  for (const fn of Object.keys(offUntil)) offUntil[fn] = 0;
}
