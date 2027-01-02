// Tiny static dev server: node scripts/dev-server.mjs [port]
import http from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleDownload } from './download-handler.mjs';
import { buildCsp, SECURITY_HEADERS } from './security-headers.mjs';
import { inlineScriptHashes } from './csp-hash.mjs';
import { LIBS } from './libs.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const port = Number(process.argv[2] || 4200);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Dieselben Sicherheits-Header wie auf deinehandschrift.com (scripts/security-headers.mjs), damit Tests und
// lokales Ausprobieren eine zu strenge Content-Security-Policy sofort zeigen. (Ohne upgrade-insecure-requests: http://localhost.)
// Ausweichquellen (jsDelivr, Hugging Face) nur, solange lib/ bzw. models/ fehlen – wie beim Bauen des Workers
const own = { ownLibs: LIBS.every((f) => existsSync(join(root, 'lib', f.file))), ownModels: existsSync(join(root, 'models', 'ort.wasm.bundle.min.mjs')) };
const BASE_CSP = buildCsp({ upgrade: false, ...own });
const sec = (h, csp = BASE_CSP) => {
  const o = { ...h };
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, 'content-security-policy': csp })) if (!(k in o)) o[k] = v;
  return o;
};

// Ersatz für den Cloudflare-KV-Speicher (persönliche Adressen für den Chat), nur im Arbeitsspeicher
const kv = new Map();
// … und für die Datenbank D1 (Arbeitsblätter im Chat, Zähler): SQLite im Arbeitsspeicher
const chatDb = async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const all = (sql, args) => ({ results: db.prepare(sql).all(...args) });
  const frage = (sql, args) => ({ los: () => all(sql, args), all: async () => all(sql, args), run: async () => all(sql, args) });
  const batch = async (fragen) => { // alles oder nichts, wie bei D1
    db.exec('begin');
    try {
      const r = fragen.map((f) => f.los());
      db.exec('commit');
      return r;
    } catch (err) {
      db.exec('rollback');
      throw err;
    }
  };
  return { prepare: (sql) => ({ ...frage(sql, []), bind: (...args) => frage(sql, args) }), batch };
};
let chatDbReady = null;
let fakeStripe = null;
const chatStore = {
  delete: async (k) => void kv.delete(k),
  get: async (k, o) => {
    const v = kv.get(k), type = o?.type || o;
    return v === undefined ? null : type === 'json' ? JSON.parse(v.value ?? v) : type === 'arrayBuffer' ? new Uint8Array(v.value ?? v).slice().buffer : (v.value ?? v);
  },
  getWithMetadata: async (k, o) => ({ value: await chatStore.get(k, o), metadata: kv.get(k)?.metadata || null }),
  put: async (k, v, o) => void kv.set(k, { value: v, metadata: o?.metadata }),
};

http
  .createServer(async (req, res) => {
    try {
      const apiPath = new URL(req.url, 'http://x').pathname;
      if (apiPath === '/api/tafel' || apiPath === '/api/blatt-ocr') {
        // KI-Erkennung (Foto → Handschrift): braucht npm install und ANTHROPIC_API_KEY in der Umgebung
        const chunks = [];
        for await (const c of req) chunks.push(c);
        let r;
        try {
          const handle = apiPath === '/api/blatt-ocr' ? (await import('./blatt-handler.mjs')).handleBlatt : (await import('./tafel-handler.mjs')).handleTafel;
          r = await handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' }), process.env);
        } catch (err) {
          console.error('api/tafel', err);
          r = new Response(JSON.stringify({ error: 'not_configured', message: 'Die KI-Erkennung ist auf diesem Server nicht eingerichtet.' }), { status: 503, headers: { 'content-type': 'application/json' } });
        }
        res.writeHead(r.status, sec(Object.fromEntries(r.headers)));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      if (new URL(req.url, 'http://x').pathname === '/api/kontakt') {
        // Kontaktformular lokal: die Mail wird nicht verschickt, sondern in der Konsole angezeigt
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const { handleKontakt } = await import('./kontakt-handler.mjs');
        const mailer = { send: async (m) => { console.log('[Kontaktformular – nicht verschickt]', JSON.stringify({ to: m.to, replyTo: m.replyTo, subject: m.subject })); console.log(m.text); } };
        const r = await handleKontakt(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' }), { CONTACT_TO: 'dev@localhost' }, { mailer });
        res.writeHead(r.status, sec(Object.fromEntries(r.headers)));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      if (new URL(req.url, 'http://x').pathname === '/_download') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const r = await handleDownload(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' }));
        res.writeHead(r.status, sec(Object.fromEntries(r.headers)));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      if (apiPath === '/api/pro' || apiPath.startsWith('/api/pro/') || apiPath.startsWith('/fake-stripe/')) {
        // Pro: derselbe Server-Teil wie im Worker, aber mit gespieltem Stripe (tests/fake-stripe.mjs) und gespielter Anmeldung
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const origin = `http://localhost:${port}`;
        fakeStripe ||= (await import('../tests/fake-stripe.mjs')).fakeStripe(origin);
        const request = new Request(origin + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' });
        const env = { PRO: 'an', SITE_ORIGIN: origin, STRIPE_SECRET_KEY: 'sk_test_lokal', DB: await (chatDbReady ||= chatDb()), CHAT: chatStore };
        const r = apiPath.startsWith('/fake-stripe/') ? await fakeStripe.seite(request) : await (await import('./pro-handler.mjs')).handlePro(request, env, fakeStripe.fetch);
        res.writeHead(r.status, sec(Object.fromEntries(r.headers)));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      if (apiPath === '/api/chat' || apiPath === '/api/chat-datei' || apiPath.startsWith('/api/chat-bild') || apiPath.startsWith('/api/chat-blatt/') || apiPath.startsWith('/mcp/') || apiPath === '/mcp') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const origin = `http://localhost:${port}`;
        const request = new Request(origin + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' });
        const env = { SITE_ORIGIN: origin, CHAT: chatStore, DB: await (chatDbReady ||= chatDb()) };
        const net = process.env.FAKE_BILDER ? (await import('../tests/fake-bilder.mjs')).fakeFetch : fetch;
        let r;
        if (apiPath === '/api/chat') {
          // Anmeldung nur gespielt: tests/fake-supabase.js benutzt immer das Token „fake“
          const auth = async (_, o) => (o.headers.authorization === 'Bearer fake' ? Response.json({ id: '00000000-0000-4000-8000-000000000001' }) : new Response('', { status: 401 }));
          r = await (await import('./chat-handler.mjs')).handleChat(request, env, auth);
        } else if (apiPath === '/api/chat-datei') {
          r = await (await import('./chat-export.mjs')).handleChatDatei(request, env);
        } else if (apiPath.startsWith('/api/chat-blatt/')) {
          r = await (await import('./chat-arbeitsblatt.mjs')).handleChatBlatt(request, env, undefined, net);
        } else if (apiPath.startsWith('/api/chat-bild')) {
          r = await (await import('./chat-bilder.mjs')).handleChatBild(request, env, net);
        } else {
          r = await (await import('./mcp-handler.mjs')).handleMcp(request, env, (await import('./chat/build.mjs')).widgetHtml(), net, (await import('./chat/build.mjs')).sheetHtml());
        }
        res.writeHead(r.status, sec(Object.fromEntries(r.headers)));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      let path = decodeURIComponent(apiPath);
      if (path === '/en') {
        res.writeHead(301, { location: '/en/' });
        res.end();
        return;
      }
      if (path.endsWith('/')) path += 'index.html';
      else if (!extname(path)) path += '.html'; // /lernzettel → lernzettel.html, wie im Worker
      const file = normalize(join(root, path));
      if (file !== root && !file.startsWith(root + sep)) throw new Error('outside');
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      const buf = await readFile(file);
      const type = types[extname(file)] || 'application/octet-stream';
      const csp = type.startsWith('text/html') ? buildCsp({ scriptHashes: inlineScriptHashes(buf.toString('utf8')), upgrade: false, ...own }) : BASE_CSP;
      // Wie auf der echten Seite (scripts/statik.mjs): Die Karte im Chat lädt das Programm von hier
      const foreign = /^\/(js|lib|models|templates)\//.test(path) ? { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } : {};
      res.writeHead(200, sec({ 'content-type': type, 'cache-control': 'no-store', ...foreign }, csp));
      res.end(buf);
    } catch {
      // wie im Worker: Seiten bekommen 404.html, alles andere kurzen Text
      if ((req.headers.accept || '').includes('text/html')) {
        const nf = await readFile(join(root, '404.html')).catch(() => 'not found');
        res.writeHead(404, sec({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, buildCsp({ scriptHashes: inlineScriptHashes(String(nf)), upgrade: false, ...own })));
        res.end(nf);
        return;
      }
      res.writeHead(404, sec({ 'content-type': 'text/plain' }));
      res.end('not found');
    }
  })
  .listen(port, () => console.log(`handschrift dev server on http://localhost:${port}`));
