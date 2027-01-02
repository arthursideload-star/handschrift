// Baut, was auf deinehandschrift.com läuft:
//   dist/worker.js   Cloudflare Worker: HTML-Seiten (eigene CSP, Zähler, 301, 404), /api, /mcp, /zahlen.json, /_download
//   dist/static/     alles andere als statische Dateien (CSS, JS, Bilder, Schriften, /lib/, /models/), siehe scripts/statik.mjs
// Hochladen: node scripts/fetch-models.mjs && node scripts/build-worker.mjs && npx wrangler deploy
// Anderer Zielordner (Tests): node scripts/build-worker.mjs --out <Ordner>
// Alles in den Worker packen, nur /models/ und /lib/ statisch: --im-worker. Für Umgebungen, die keine neuen statischen Dateien hochladen
//   dürfen (Cloud-Sitzung: Der Proxy ersetzt den Upload-Schlüssel, Cloudflare antwortet mit 401). Jede Datei zählt dann als
//   Worker-Anfrage; mit --ohne-modelle geht es auch für die Testseite, die beide Ordner noch nicht hat (pdf.js und Tesseract kommen dann von jsDelivr,
//   Arbeitsblätter im Chat gehen dort deshalb nicht). Der normale Bau ist besser, sobald er sich hochladen lässt.
// (GitHub Pages liefert dieselben Dateien als Ausweich-Adresse, siehe .github/workflows/deploy.yml.)
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCsp } from './security-headers.mjs';
import { inlineScriptHashes } from './csp-hash.mjs';
import { headersFile, headersFor, ICON_COPIES, isThema, LIMITS, SITE } from './statik.mjs';
import { LIBS } from './libs.mjs';
import { checkStand } from './sw-stand.mjs';
import { sheetHtml, widgetHtml } from './chat/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)); // .pathname ging unter Windows schief („/C:/…“)
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? resolve(process.argv[outArg + 1]) : join(ROOT, 'dist');
const SCRIPTS = outArg > 0 ? pathToFileURL(join(ROOT, 'scripts')).href : '../scripts';
const IM_WORKER = process.argv.includes('--im-worker');
const STATIC = join(OUT, 'static');
const DOWNLOAD = readFileSync(new URL('./download-handler.mjs', import.meta.url), 'utf8').replace('export async function', 'async function');

/** Dateien eines Eintrags einsammeln: { '/css/app.css': '<Pfad auf der Platte>' } */
const files = {};
const collect = (rel, keep = () => true) => {
  const p = join(ROOT, rel);
  if (statSync(p).isDirectory()) for (const n of readdirSync(p)) collect(`${rel}/${n}`, keep);
  else if (keep(rel)) files['/' + rel] = p;
};
SITE.forEach((item) => collect(item));

checkStand(); // sw.js muss zu den Dateien passen, sonst bekämen Nutzer mit Offline-Speicher die Änderung nie

// Erkennung auf dem Gerät (~46 MB), pdf.js und Tesseract (~11 MB): node scripts/fetch-models.mjs. Fehlen die Ordner,
// lädt die App sie aus den öffentlichen Quellen, und nur dann erlaubt die CSP diese Quellen.
const OHNE = process.argv.includes('--ohne-modelle');
const ownModels = !OHNE && existsSync(join(ROOT, 'models')) && readdirSync(join(ROOT, 'models')).filter((n) => /\.(onnx|wasm|mjs)$/.test(n)).length === 4;
const ownLibs = !(IM_WORKER && OHNE) && LIBS.every((f) => existsSync(join(ROOT, 'lib', f.file)));
if (ownModels) collect('models', (f) => /\.(onnx|wasm|mjs|txt)$/.test(f));
if (ownLibs) collect('lib');

// ------------------------------------------------------------------ HTML → Worker
const csp = (o) => buildCsp({ ownLibs, ownModels, ...o });
const BASE_CSP = csp();
const pages = {};
for (const [path, src] of Object.entries(files)) {
  if (!path.endsWith('.html')) continue;
  const b = readFileSync(src, 'utf8');
  const c = csp({ scriptHashes: inlineScriptHashes(b) });
  // Die CSP gehört zur Prüfsumme: Ändert sich nur sie, darf der Browser nicht mit 304 bei der alten bleiben
  pages[path] = { b, c, e: createHash('sha256').update(b).update(c).digest('hex').slice(0, 32), ...(isThema(path) ? { thema: true } : {}) };
  delete files[path];
}

for (const [to, from] of Object.entries(ICON_COPIES)) files[to] = files[from];
const inline = {};
if (IM_WORKER) {
  for (const [path, from] of Object.entries(files)) {
    if (/^\/(?:models|lib)\//.test(path) && !path.endsWith('.txt')) continue; // die großen Dateien kennt Cloudflare schon, dann gibt es nichts hochzuladen
    const b = readFileSync(from);
    const h = headersFor(path, BASE_CSP);
    delete h['content-security-policy']; // setzt secure()
    inline[path] = { b: b.toString('base64'), e: createHash('sha256').update(b).update(BASE_CSP).digest('hex').slice(0, 32), h };
    delete files[path];
  }
}

// /api/tafel (Foto → Handschrift) bindet das Anthropic-SDK ein: echtes import, wrangler bündelt es (esbuild).
// Seitenaufrufe für die Zentrale: scripts/pageviews.mjs (nur eine Zahl pro Stunde und Seite, keine Personendaten).
// /api/besucher (iPhone-Widget „Besucher“): scripts/besucher-api.mjs, nur Summen, ohne Login.
const src = `import { handleTafel } from '${SCRIPTS}/tafel-handler.mjs';
import { handleBlatt } from '${SCRIPTS}/blatt-handler.mjs';
import { handleKontakt } from '${SCRIPTS}/kontakt-handler.mjs';
import { handleBesucher } from '${SCRIPTS}/besucher-api.mjs';
import { handleZahlen } from '${SCRIPTS}/zahlen-handler.mjs';
import { handleMcp } from '${SCRIPTS}/mcp-handler.mjs';
import { handleChat } from '${SCRIPTS}/chat-handler.mjs';
import { erinnern, handlePro } from '${SCRIPTS}/pro-handler.mjs';
import { handleChatBild } from '${SCRIPTS}/chat-bilder.mjs';
import { handleChatDatei, handleChatZahlen } from '${SCRIPTS}/chat-export.mjs';
import { handleChatBlatt, sweep } from '${SCRIPTS}/chat-arbeitsblatt.mjs';
import { handleSeite, handleDatei } from '${SCRIPTS}/seiten-handler.mjs';
import { secure } from '${SCRIPTS}/security-headers.mjs';
const CHAT_WIDGET = ${JSON.stringify(widgetHtml())}; // Ansicht im Chat (scripts/chat/)
let geputzt = 0;
const CHAT_BLATT = ${JSON.stringify(sheetHtml())}; // Karte für Arbeitsblätter
const BASE_CSP = ${JSON.stringify(BASE_CSP)};
const PAGES = ${JSON.stringify(pages)};
const OHNE_PRO = Object.fromEntries(Object.entries(PAGES).filter(([p]) => !p.startsWith('/pro-'))); // die Seiten zu Pro gibt es nur, wo Pro an ist
const FILES = ${JSON.stringify(inline)}; // leer, außer im Bau mit --im-worker
${DOWNLOAD}
async function handle(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/_download') return handleDownload(req);
    if (url.pathname === '/api/tafel') return handleTafel(req, env);
    if (url.pathname === '/api/blatt-ocr') return handleBlatt(req, env);
    if (url.pathname === '/api/kontakt') return handleKontakt(req, env);
    if (url.pathname === '/zahlen.json') return handleZahlen(req, ctx); // Summen fürs iPhone-Widget (supabase/widget.sql)
    if (url.pathname === '/api/besucher') return handleBesucher(req);
    if (url.pathname === '/api/pro' || url.pathname.startsWith('/api/pro/')) return handlePro(req, env); // Pro: Stand, Kasse, Meldungen von Stripe
    if (url.pathname === '/api/chat') return handleChat(req, env); // persönliche Adresse für den Chat
    if (url.pathname.startsWith('/api/chat-bild')) return handleChatBild(req, env); // Bilder für den Chat (1 Stunde) und von Wikimedia Commons
    if (url.pathname.startsWith('/api/chat-blatt/')) return handleChatBlatt(req, env); // Arbeitsblätter im Chat (1 Stunde)
    if (url.pathname === '/api/chat-datei') return handleChatDatei(req, env); // Dateien aus dem Chat (js/datei.js)
    if (url.pathname === '/api/chat-zahlen') return handleChatZahlen(req, env); // Exporte im Chat für die Zentrale
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) return handleMcp(req, env, CHAT_WIDGET, fetch, CHAT_BLATT); // ChatGPT und Claude verbinden (scripts/mcp-handler.mjs)
    return handleDatei(req, FILES) || handleSeite(req, ctx, { pages: env.PRO === 'an' ? PAGES : OHNE_PRO, baseCsp: BASE_CSP });
}
export default {
  async fetch(req, env, ctx) {
    // Abgelaufene Arbeitsblätter löschen: beim nächsten Besuch auf der Seite, höchstens alle zehn Minuten
    if (Date.now() - geputzt > 600_000) {
      geputzt = Date.now();
      ctx?.waitUntil?.(Promise.all([sweep(env), erinnern(env)]).catch((err) => console.error('Aufräumen', err?.message)));
    }
    // secure() setzt nur fehlende Header: Seiten haben ihre eigene CSP (mit Hashes), alles andere bekommt die Grundregel.
    const res = secure(await handle(req, env, ctx), BASE_CSP);
    if (new URL(req.url).hostname.startsWith('test.')) res.headers.set('x-robots-tag', 'noindex, nofollow'); // Testseite nicht in Suchmaschinen
    return res;
  },
};
`;
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'worker.js'), src);

// ------------------------------------------------------------------ alles andere → statische Dateien
rmSync(STATIC, { recursive: true, force: true });
mkdirSync(STATIC, { recursive: true });
let bytes = 0;
for (const [path, from] of Object.entries(files)) {
  const data = readFileSync(from);
  if (data.length > LIMITS.bytes) throw new Error(`${path} ist größer als 25 MiB (Grenze für statische Dateien bei Cloudflare)`);
  mkdirSync(dirname(join(STATIC, path)), { recursive: true });
  writeFileSync(join(STATIC, path), data);
  bytes += data.length;
}
if (Object.keys(files).length > LIMITS.files) throw new Error('Mehr als 20.000 statische Dateien (Grenze im Gratis-Tarif)');
writeFileSync(join(STATIC, '_headers'), headersFile(BASE_CSP));

console.log(`Worker: ${Object.keys(pages).length} Seiten, ${(src.length / 1024).toFixed(0)} KB · statisch: ${Object.keys(files).length} Dateien, ${(bytes / 1e6).toFixed(1)} MB`);
if (!ownModels || !ownLibs) console.warn(`Hinweis: ${[!ownModels && 'models/', !ownLibs && 'lib/'].filter(Boolean).join(' und ')} fehlt (node scripts/fetch-models.mjs) – die App lädt das dann von jsDelivr/Hugging Face.`);
