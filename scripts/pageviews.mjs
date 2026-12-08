// Seitenaufrufe für die Zentrale (dashboard/) zählen – im Cloudflare Worker, ohne Skript im Browser.
//
// Datenschutz: Es wird nur eine Zahl pro Stunde und Seite hochgezählt (supabase/seitenaufrufe.sql).
// Nichts davon bezieht sich auf eine Person: keine IP-Adresse, kein User-Agent, keine Herkunft (Referrer),
// keine Cookies, nichts wird im Browser gespeichert oder ausgelesen. Der Worker sieht die Anfrage ohnehin,
// um die Seite auszuliefern; an Supabase geht nur „Seite X wurde aufgerufen“.
//
// Gezählt wird nur, was jemand im Browser als Seite öffnet:
//   - nur GET und nur Seiten (Startseite/App „/“ und die Fehlerseite „404“), nicht Bilder, Skripte, die Zentrale selbst
//   - keine Bots, Link-Vorschauen (WhatsApp, iMessage …), Monitoring-Dienste und Programme ohne Browser
//   - die Fehlerseite nur bei Browsern mit Sec-Fetch-Dest (sonst zählten Angriffs-Scanner mit, siehe isPageView)
//   - kein Vorladen (Prefetch/Prerender) und nicht das Vorab-Speichern durch den Service Worker (sw.js)
// Lässt der Service Worker eine Seite neu aus dem Netz holen (sw.js: fetch(req, …)), zählt das wie ein Aufruf.

export const SB_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
export const SB_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp'; // öffentlicher Schlüssel, steht auch in js/cloud.js

/** Seiten, die gezählt werden (muss zu supabase/seitenaufrufe.sql passen). */
export const PAGES = ['/', '404'];

// Bekannte Bots, Vorschau-Dienste und Programme. Echte Browser (auch die In-App-Browser von TikTok, Instagram …)
// enthalten keines dieser Wörter.
const BOT = /(?<!cu)bot\b|bot\/|crawl|spider|slurp|scrape|preview|facebookexternalhit|meta-externalagent|whatsapp|telegram|discord|slack|skype|embedly|pinterest|vkshare|lighthouse|pagespeed|gtmetrix|headless|phantomjs|puppeteer|playwright|selenium|curl\/|wget|python|httpx|aiohttp|go-http|okhttp|java\/|node-fetch|undici|axios|postman|insomnia|uptime|pingdom|statuscake|monitor|validator|feedfetcher|^mozilla\/5\.0$/i;

/**
 * Ist diese Anfrage ein echter Seitenaufruf im Browser?
 * @param {Request} req
 * @param {string} [page]  '/' oder '404' – für '404' gelten strengere Regeln (siehe unten)
 */
export function isPageView(req, page = '/') {
  if (req.method !== 'GET') return false;
  const h = (n) => req.headers.get(n) || '';
  const ua = h('user-agent').trim();
  if (!ua || BOT.test(ua)) return false;
  if (/prefetch|prerender/i.test(`${h('sec-purpose')} ${h('purpose')} ${h('x-purpose')} ${h('x-moz')}`)) return false;
  const accept = h('accept').toLowerCase();
  const dest = h('sec-fetch-dest').toLowerCase();
  // Browser mit Sec-Fetch-Dest: „document“ = Seite im Tab. Holt der Service Worker die Seite für den Tab aus dem Netz,
  // kommt „empty“ mit dem Accept-Kopf der Seite (text/html). Sein Vorab-Speichern schickt dagegen Accept: */*.
  if (dest) return dest === 'document' || (dest === 'empty' && accept.includes('text/html'));
  // Ohne Sec-Fetch-*: Alle aktuellen Browser schicken diese Köpfe (Chrome/Edge seit 2020, Firefox seit 2021,
  // Safari seit iOS/macOS 16.4). Ohne sie kommen fast nur Programme, vor allem Angriffs-Scanner, die sich als Chrome
  // ausgeben und /wp-login.php, /xmlrpc.php, /.env, /wp-includes/… abklappern. Die landeten bisher als „Aufruf der
  // Fehlerseite“ in der Zentrale (Dezember 2026: rund 80 am Tag). Darum: Fehlerseite nur mit Sec-Fetch-Dest zählen.
  if (page === '404') return false;
  // Startseite: ältere Browser (z. B. alte Schul-iPads) weiter zählen – aber nur mit Accept-Language, die jeder
  // Browser mitschickt und die Scanner meist weglassen.
  return accept.includes('text/html') && h('accept-language') !== '';
}

let offUntil = 0; // fehlt die Funktion in Supabase noch (404), eine Weile nicht mehr fragen

/**
 * Zählt einen Seitenaufruf, falls `req` einer ist. Läuft nach der Antwort weiter (ctx.waitUntil), die Seite wartet nicht.
 * @param {Request} req
 * @param {{ waitUntil?: (p: Promise<unknown>) => void } | undefined} ctx  Worker-Kontext
 * @param {string} page  '/' oder '404'
 * @returns {boolean} ob gezählt wird
 */
export function countPageView(req, ctx, page, { fetchImpl = fetch, now = Date.now } = {}) {
  if (!PAGES.includes(page) || !isPageView(req, page) || now() < offUntil) return false;
  const done = fetchImpl(`${SB_URL}/rest/v1/rpc/log_page_view`, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ p: page }),
  })
    .then((r) => {
      if (r.status === 404) offUntil = now() + 10 * 60_000;
    })
    .catch(() => {}); // Zählen darf die Seite nie stören
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(done);
  return true;
}

/** Nur für Tests: Sperre nach 404 zurücksetzen. */
export function _resetPageViews() {
  offUntil = 0;
}
