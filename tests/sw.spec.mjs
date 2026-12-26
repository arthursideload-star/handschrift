// Browser-Test für den Offline-Speicher (sw.js) und die Startprüfung in index.html:  node tests/sw.spec.mjs
// Braucht Playwright und openssl, kein echtes Konto. Die Seite kommt über https aus dem gebauten Worker und seinen
// statischen Dateien (wie auf deinehandschrift.com); der Testserver kann hängen, weg sein und neue Versionen „veröffentlichen“.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { bauen } from './worker-bauen.mjs';
import { signedIn } from './login-helper.mjs';
import { shellFiles } from '../scripts/sw-stand.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const { worker, dir } = await bauen();
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const FAKE = readFileSync(here('fake-supabase.js'));
const V87 = readFileSync(here('fixtures/sw-v87.js'), 'utf8'); // der Service Worker, der bei allen Nutzern noch installiert ist
const LEER = '/leer-test'; // neutrale Seite ohne Programm: steuert den Service Worker, ohne dass die App mitredet

// ------------------------------------------------------------------ Testserver
const haengend = new Set(); // Leitungen, die im Modus „hang“ offen blieben: beim Wechsel abbrechen, sonst sind alle sechs des Browsers belegt
let modus = 'ok';
const ctl = { get mode() { return modus; }, set mode(m) { modus = m; if (m !== 'hang') { haengend.forEach((x) => x.destroy()); haengend.clear(); } }, drop: new Set(), missing: new Set(), patch: {}, log: [] };
const tmp = mkdtempSync(join(tmpdir(), 'hs-sw-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(tmp, 'k.pem'), '-out', join(tmp, 'c.pem'), '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
const cert = readFileSync(join(tmp, 'c.pem'));
const server = https.createServer({ key: readFileSync(join(tmp, 'k.pem')), cert }, async (req, res) => {
  const path = new URL(req.url, 'https://x').pathname;
  if (ctl.mode === 'hang') return void haengend.add(req.socket); // nimmt die Verbindung an und antwortet nie
  if (ctl.mode === 'down' || ctl.drop.has(path)) return req.socket.destroy();
  const send = (status, headers, body) => {
    ctl.log.push({ path, status, accept: req.headers.accept || '', dest: req.headers['sec-fetch-dest'] });
    res.writeHead(status, headers);
    res.end(body);
  };
  if (path === LEER) return send(200, { 'content-type': 'text/html' }, '<!doctype html><title>leer</title>');
  if (ctl.missing.has(path)) return send(404, { 'content-type': 'text/plain' }, 'weg');
  const file = join(dir, 'static', path);
  let body = path === '/js/vendor/supabase.js' ? FAKE : existsSync(file) && statSync(file).isFile() ? readFileSync(file) : null;
  if (!body) {
    const r = await worker.fetch(new Request(`https://localhost:${PORT}${req.url}`, { method: req.method, headers: { ...req.headers, 'user-agent': 'curl/8' } }), {}, { waitUntil() {} });
    return send(r.status, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
  }
  if (ctl.patch[path]) body = Buffer.from(ctl.patch[path](body.toString('utf8')));
  const etag = `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"`;
  const headers = { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', etag };
  if ((req.headers['if-none-match'] || '').replace('W/', '') === etag) return send(304, headers);
  send(200, headers, body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port, U = `https://localhost:${PORT}/`;
const spki = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');

/** Version n veröffentlichen. util.js bekommt eine neue Funktion, main.js braucht sie: gemischt startet die App nicht. */
const deploy = (n) => {
  ctl.patch = {
    '/sw.js': (s) => s.replace(/const VERSION = '[^']+'/, `const VERSION = '${n}'`).replace(/const STAND = '[^']*'/, `const STAND = 'test-${n}'`),
    '/js/main.js': (s) => s.replace(/const APP_VERSION = \d+/, `const APP_VERSION = ${n.slice(1)}`).replace(/import \{ ([^}]*) \} from '\.\/util\.js'/, `import { $1, neuIn_${n} } from './util.js'; window.__passt = neuIn_${n}`),
    '/js/util.js': (s) => `${s}\nexport const neuIn_${n} = '${n}';\n`,
  };
};
const reset = () => Object.assign(ctl, { mode: 'ok', drop: new Set(), missing: new Set(), log: [] });

// ------------------------------------------------------------------ Hilfen
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms = 15_000) {
  for (const end = Date.now() + ms; ; await wait(100)) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`Zeit abgelaufen: ${what}`);
  }
}
const profiles = [];
/** Neues Gerät mit einem Tab. Geräte haben eigenen Speicher; „neu gestartet“ = alle Tabs zu, dann neuer Tab. */
async function device({ login = true } = {}) {
  const prof = mkdtempSync(join(tmpdir(), 'hs-sw-prof-'));
  const ctx = await chromium.launchPersistentContext(prof, { headless: true, args: [`--ignore-certificate-errors-spki-list=${spki}`], ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 } });
  profiles.push([ctx, prof]);
  if (login) await signedIn(ctx);
  await ctx.unroute(/\/js\/vendor\/supabase\.js/).catch(() => {}); // liefert der Testserver, damit auch der Service Worker ihn bekommt
  const errors = [];
  ctx.on('weberror', (e) => errors.push(e.error().message));
  const p = ctx.pages()[0] || (await ctx.newPage());
  return { ctx, p, errors };
}
const open = (p, ms = 15_000) => p.waitForFunction(() => document.body?.dataset.auth === 'unlocked', null, { timeout: ms }).then(() => true, () => false);
const goto = (p, path = '') => p.goto(U + path, { waitUntil: 'commit', timeout: 45_000 }).catch((e) => console.log('   goto:', e.message.split('\n')[0]));
/** Service Worker von der neutralen Seite aus registrieren/fragen */
const neutral = async (ctx) => { const q = await ctx.newPage(); await q.goto(U.slice(0, -1) + LEER); return q; };
const register = (q) => q.evaluate(() => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(() => true));
const state = (q) => q.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/'); return { active: r?.active?.state, waiting: !!r?.waiting, installing: !!r?.installing, caches: (await caches.keys()).filter((k) => k.startsWith('handschrift-')).sort() }; });
const update = (q) => q.evaluate(() => navigator.serviceWorker.getRegistration('/').then((r) => r.update()).then(() => true, (e) => String(e)));
const skip = (q) => q.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/'); r.waiting?.postMessage({ type: 'SKIP_WAITING' }); });
const version = (p) => p.evaluate(async () => { const m = /const APP_VERSION = (\d+)/.exec(await (await fetch('/js/main.js')).text())[1]; return { main: `v${m}`, passt: window.__passt }; });
const step = (s) => console.log('•', s);

const only = process.argv[2];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('Installieren: alles da, nichts doppelt geladen, danach offline und mit hängendem Netz', async () => {
  deploy('v88');
  const { ctx, p, errors } = await device();
  await goto(p);
  assert.ok(await open(p));
  const q = await neutral(ctx);
  await register(q);
  await until('Service Worker aktiv', async () => (await state(q)).active === 'activated');
  const { caches: names } = await state(q);
  assert.deepEqual(names, ['handschrift-v88-test-v88']);
  const have = await q.evaluate(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname), names[0]);
  for (const f of shellFiles()) assert.ok(have.includes(f === 'index.html' ? '/' : `/${f}`), `${f} fehlt im Speicher`);
  // Jede Datei kommt höchstens einmal ganz über die Leitung, der Rest sind 304
  const full = ctl.log.filter((r) => r.status === 200 && /\.(js|css|woff2|json|svg|png)$/.test(r.path) && r.path !== '/sw.js').map((r) => r.path);
  assert.deepEqual(full.filter((x, i) => full.indexOf(x) !== i), []);
  await q.close();

  // Aus dem Speicher gestartet, zählt der Server den Aufruf trotzdem (Accept der Seite, scripts/pageviews.mjs)
  ctl.log.length = 0;
  await goto(p);
  assert.ok(await open(p));
  await until('Aufruf beim Server', async () => ctl.log.some((r) => r.path === '/' && r.accept.includes('text/html')));
  assert.ok(ctl.log.find((r) => r.path === '/').status === 304);
  assert.deepEqual(ctl.log.filter((r) => /^\/(js|css)\//.test(r.path)), [], 'Programm kommt aus dem Speicher');

  for (const mode of ['down', 'hang']) {
    ctl.mode = mode;
    const t = Date.now();
    await goto(p, '?lang=de');
    assert.ok(await open(p, 6000), `App startet nicht (${mode})`);
    step(`  ${mode}: App offen nach ${Date.now() - t} ms`);
  }
  // Textseite: 3 Sekunden Geduld, dann der gespeicherte Stand; Themenseite offline → App
  let t = Date.now();
  await goto(p, 'impressum');
  assert.match(await p.locator('h1').first().innerText(), /Impressum/);
  assert.ok(Date.now() - t > 2500 && Date.now() - t < 12_000, `Impressum nach ${Date.now() - t} ms`);
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).fontFamily !== ''), true);
  ctl.mode = 'down';
  await goto(p, 'impressum.html');
  assert.match(await p.locator('h1').first().innerText(), /Impressum/);
  await goto(p, 'goodnotes');
  assert.ok(await open(p, 6000));
  assert.equal(p.url(), U);
  ctl.mode = 'ok';
  await goto(p, 'goodnotes.html?k=a'); // Weiterleitung vom Server durch den Service Worker hindurch
  assert.equal(p.url(), `${U}goodnotes?k=a`);
  await goto(p, 'impressum.html');
  assert.equal(p.url(), `${U}impressum`);
  assert.deepEqual(errors, []);
});

test('Neue Version: lädt im Hintergrund, wartet, die alte läuft unvermischt weiter, dann Wechsel', async () => {
  deploy('v88');
  const { ctx, p, errors } = await device();
  const q = await neutral(ctx);
  await register(q);
  await until('aktiv', async () => (await state(q)).active === 'activated');
  deploy('v89');
  await update(q);
  await until('neue Version wartet', async () => (await state(q)).waiting);
  await wait(500);
  const s = await state(q);
  assert.ok(s.waiting, 'übernimmt nicht von selbst, solange eine Seite offen ist');
  assert.deepEqual(s.caches, ['handschrift-v88-test-v88', 'handschrift-v89-test-v89']);
  await goto(p);
  assert.ok(await open(p));
  const v = await version(p);
  assert.equal(v.main, v.passt, 'HTML, main.js und util.js aus derselben Version');
  await skip(q);
  await until('Wechsel', async () => { const x = await state(q); return !x.waiting && x.caches.length === 1; });
  assert.deepEqual((await state(q)).caches, ['handschrift-v89-test-v89']);
  ctl.mode = 'down';
  await goto(p);
  assert.ok(await open(p, 6000));
  assert.deepEqual(await version(p), { main: 'v89', passt: 'v89' });
  assert.deepEqual(errors, []);
});

test('Keine halbe Version: bricht eine Datei ab oder antwortet der Server gemischt, bleibt die alte', async () => {
  deploy('v88');
  const { ctx, p } = await device();
  const q = await neutral(ctx);
  await register(q);
  await until('aktiv', async () => (await state(q)).active === 'activated');
  deploy('v89');
  ctl.drop.add('/js/util.js');
  await update(q);
  await until('Installation beendet', async () => !(await state(q)).installing);
  let s = await state(q);
  assert.deepEqual([s.waiting, s.caches], [false, ['handschrift-v88-test-v88']], 'nichts Halbes bleibt liegen');
  await goto(p);
  assert.ok(await open(p), 'App läuft mit der alten Version, obwohl der Server schon neue Dateien hat');
  assert.deepEqual(await version(p), { main: 'v88', passt: 'v88' });
  // Der Browser sucht nach dem Öffnen der App selbst nach Updates: das erst auslaufen lassen, sonst mischt sich der Rest hier ein
  await p.goto('about:blank');
  await wait(3000);
  await until('Installation beendet', async () => !(await state(q)).installing);
  // sw.js ist schon neu, main.js noch alt (Veröffentlichung läuft gerade)
  ctl.drop.clear();
  const alt = ctl.patch['/js/main.js'];
  ctl.patch['/js/main.js'] = (x) => x;
  await update(q);
  await until('Installation beendet', async () => !(await state(q)).installing);
  assert.equal((await state(q)).waiting, false);
  // Eine einzelne fehlende Nebendatei hält das Update nicht auf
  ctl.patch['/js/main.js'] = alt;
  ctl.missing.add('/img/maskottchen/karo.svg');
  await update(q);
  await until('wartet', async () => (await state(q)).waiting);
  await skip(q);
  await until('Wechsel', async () => (await state(q)).caches.join() === 'handschrift-v89-test-v89');
  ctl.mode = 'down';
  await goto(p);
  assert.ok(await open(p, 6000));
});

test('Umstieg von v87 durch Schließen aller Tabs, danach offline', async () => {
  deploy('v88');
  const neu = ctl.patch;
  ctl.patch = { '/sw.js': () => V87 };
  const { ctx, p, errors } = await device();
  let q = await neutral(ctx);
  await register(q);
  await until('v87 aktiv', async () => (await state(q)).active === 'activated');
  assert.deepEqual((await state(q)).caches, ['handschrift-v87']);
  await goto(p);
  assert.ok(await open(p));
  await p.goto('about:blank');
  ctl.patch = neu;
  await update(q);
  await until('v88 wartet', async () => (await state(q)).waiting);
  // Solange v87 noch dran ist, startet die App (alles aus dem Netz, wie bisher)
  await goto(p);
  assert.ok(await open(p), 'App unter dem alten Service Worker');
  await q.close();
  await p.goto('about:blank');
  await wait(1500);
  q = await neutral(ctx);
  await until('v88 übernimmt', async () => { const s = await state(q); return !s.waiting && s.caches.join() === 'handschrift-v88-test-v88'; });
  ctl.mode = 'down';
  await goto(p);
  assert.ok(await open(p, 6000), 'offline nach dem Umstieg');
  assert.deepEqual(await version(p), { main: 'v88', passt: 'v88' });
  assert.deepEqual(errors, []);
});

test('Umstieg von v87 mit SKIP_WAITING, danach offline', async () => {
  // Eigener Chromium, nur die Tabs sind ferngesteuert: Playwright hängt sich an jeden Service Worker, und ein beobachteter
  // alter Worker gibt nie auf. Gemessen ohne Beobachter: meist 1 s, manchmal rund 39 s (v87 lässt Antworten offen).
  deploy('v88');
  const neu = ctl.patch;
  ctl.patch = { '/sw.js': () => V87 };
  const prof = mkdtempSync(join(tmpdir(), 'hs-sw-raw-'));
  const chrome = spawn(chromium.executablePath(), ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${prof}`, `--ignore-certificate-errors-spki-list=${spki}`, U.slice(0, -1) + LEER], { stdio: 'ignore' });
  try {
    const port = await until('Chromium', async () => readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
    const api = (path, o) => fetch(`http://127.0.0.1:${port}/json${path}`, o).then((r) => r.json());
    const attach = async (t) => {
      const ws = new WebSocket(t.webSocketDebuggerUrl), open = new Map();
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      ws.onmessage = (m) => { const d = JSON.parse(m.data); open.get(d.id)?.(d); };
      let id = 0;
      const send = (method, params = {}) => new Promise((ok) => { open.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
      return { send, js: async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value };
    };
    const q = await attach(await until('Tab', async () => (await api('')).find((t) => t.type === 'page')));
    const st = () => q.js("(async()=>{const r=await navigator.serviceWorker.getRegistration('/');return {active:r?.active?.state,waiting:!!r?.waiting,caches:(await caches.keys()).filter((k)=>k.startsWith('handschrift-')).join()}})()");
    await until('neutrale Seite', () => q.js("location.protocol==='https:'"));
    await q.js("navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>1)");
    await until('v87 aktiv', async () => (await st()).active === 'activated');
    const p = await attach(await api('/new?about:blank', { method: 'PUT' }));
    await p.send('Page.enable');
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin!=='null'){window.__FAKE={};const user={id:'u-t',email:'t@example.com',identities:[{provider:'email'}]};localStorage.setItem('handschrift.tourDone','1');sessionStorage.setItem('handschrift.visit','1');localStorage.setItem('handschrift.lastSeen',String(Date.now()));localStorage.setItem('handschrift.auth',JSON.stringify({access_token:'fake',user}));localStorage.setItem('handschrift.lastUser',JSON.stringify({id:user.id,email:user.email}));}` });
    const app = async () => {
      await p.send('Page.navigate', { url: 'about:blank' });
      await p.send('Page.navigate', { url: U });
      await until('App offen', () => p.js("document.body?.dataset.auth==='unlocked'"));
    };
    await app();
    ctl.patch = neu;
    await q.js("navigator.serviceWorker.getRegistration('/').then((r)=>r.update()).then(()=>1)");
    // Eine offene App bittet die neue Version selbst zu übernehmen (js/neue-version.js), der Rest passiert dann von allein
    await until('v88 geladen', async () => { const s = await st(); return s.waiting || s.caches.includes('handschrift-v88-test-v88'); });
    await app();
    await p.js('window.__steht = 1');
    const t = Date.now();
    await q.js("navigator.serviceWorker.getRegistration('/').then((r)=>r.waiting?.postMessage({type:'SKIP_WAITING'}))");
    await until('v88 übernimmt', async () => { const s = await st(); return !s.waiting && s.active === 'activated' && s.caches === 'handschrift-v88-test-v88'; }, 90_000);
    step(`  Wechsel nach ${Date.now() - t} ms`);
    await wait(1500);
    assert.equal(await p.js("window.__steht === 1 && !document.getElementById('update-bar')"), true, 'die offene Seite ist schon die neue Version: kein Neuladen, keine Leiste');
    ctl.mode = 'down';
    await app();
    assert.equal(await p.js('window.__passt'), 'v88');
  } finally {
    chrome.kill();
    await wait(500);
    rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});

test('Speicher vom Gerät geleert: App läuft aus dem Netz und füllt ihn wieder', async () => {
  deploy('v88');
  const { ctx, p } = await device();
  const q = await neutral(ctx);
  await register(q);
  await until('aktiv', async () => (await state(q)).active === 'activated');
  await q.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await goto(p);
  assert.ok(await open(p));
  await until('aufgefüllt', () => q.evaluate(async (n) => { const k = (await caches.keys()).find((x) => x.startsWith('handschrift-')); return k && (await (await caches.open(k)).keys()).length >= n; }, shellFiles().length - 1));
  ctl.mode = 'down';
  await goto(p);
  assert.ok(await open(p, 6000));
});

test('Startprüfung: Hinweis nach 8 Sekunden, verschwindet, wenn es doch noch klappt; ohne JavaScript ein Satz', async () => {
  deploy('v88');
  const { ctx, p } = await device({ login: false });
  const box = p.locator('#start-hilfe');
  ctl.missing.add('/js/util.js'); // ein Modul fehlt: die App startet nicht
  await goto(p);
  await wait(5000);
  assert.equal(await box.isVisible(), false, 'nicht zu früh');
  await box.waitFor({ state: 'visible', timeout: 8000 });
  assert.match(await box.innerText(), /Laden hat nicht geklappt/);
  assert.ok((await box.getByRole('button').boundingBox()).height >= 44);
  if (process.env.SHOTS) for (const [w, h] of [[390, 760], [1180, 800]]) { await p.setViewportSize({ width: w, height: h }); await p.screenshot({ path: join(process.env.SHOTS, `start-hilfe-${w}.png`) }); }
  ctl.missing.clear();
  await box.getByRole('button').click();
  const started = () => p.waitForFunction(() => document.documentElement.dataset.start === 'ok' || document.body.dataset.auth, null, { timeout: 15_000 }).then(() => true, () => false);
  assert.ok(await started(), 'Neu laden hilft');
  assert.equal(await box.isVisible(), false);
  // Merker „schon einmal neu geladen“ räumt die Prüfung beim nächsten Takt weg (alle 500 ms), sonst zählte der nächste Fehler als zweiter
  await p.waitForFunction(() => !sessionStorage.getItem('handschrift.neuGeladen'), null, { timeout: 5000 });

  // Kaputter Speicher: Hilft das erste Neuladen nicht, lässt das zweite den Offline-Speicher weg
  const q = await neutral(ctx);
  await register(q);
  await until('aktiv', async () => (await state(q)).active === 'activated');
  await q.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => k.startsWith('handschrift-'))); await c.put('/js/util.js', new Response('kaputt(', { headers: { 'content-type': 'text/javascript' } })); });
  for (let i = 0; i < 2; i++) {
    if (!i) await goto(p);
    await box.waitFor({ state: 'visible', timeout: 12_000 });
    await box.getByRole('button').click();
    await wait(1500);
  }
  assert.ok(await started(), 'startet frisch vom Server');

  const browser = await chromium.launch();
  try {
    const n = await (await browser.newContext({ javaScriptEnabled: false, ignoreHTTPSErrors: true })).newPage();
    await n.goto(U);
    assert.match(await n.locator('body').innerText(), /braucht JavaScript/);
  } finally {
    await browser.close();
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  if (only && !name.includes(only)) continue;
  reset();
  try {
    await fn();
    console.log('✓', name);
  } catch (err) {
    failed++;
    console.log('✗', name, '\n', err.stack);
  }
  for (const [ctx, prof] of profiles.splice(0)) {
    await ctx.close().catch(() => {});
    rmSync(prof, { recursive: true, force: true });
  }
}
server.closeAllConnections?.();
server.close();
rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : 'Alles in Ordnung');
process.exit(failed ? 1 : 0);
