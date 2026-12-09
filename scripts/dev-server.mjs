// Tiny static dev server: node scripts/dev-server.mjs [port]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleDownload } from './download-handler.mjs';
import { securityHeaders } from './security-headers.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const port = Number(process.argv[2] || 4200);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

http
  .createServer(async (req, res) => {
    try {
      if (new URL(req.url, 'http://x').pathname === '/api/tafel') {
        // KI-Erkennung (Foto → Handschrift): braucht npm install und ANTHROPIC_API_KEY in der Umgebung
        const chunks = [];
        for await (const c of req) chunks.push(c);
        let r;
        try {
          const { handleTafel } = await import('./tafel-handler.mjs');
          r = await handleTafel(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' }), process.env);
        } catch (err) {
          console.error('api/tafel', err);
          r = new Response(JSON.stringify({ error: 'not_configured', message: 'Die KI-Erkennung ist auf diesem Server nicht eingerichtet.' }), { status: 503, headers: { 'content-type': 'application/json' } });
        }
        res.writeHead(r.status, Object.fromEntries(r.headers));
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
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      if (new URL(req.url, 'http://x').pathname === '/_download') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const r = await handleDownload(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks), duplex: 'half' }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root)) throw new Error('outside');
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      // Dieselben Sicherheits-Header wie live (CSP mit Hashes der Inline-Skripte, X-Frame-Options); kein HSTS und kein
      // upgrade-insecure-requests, damit http://localhost funktioniert. /api/* und /_download oben bleiben ohne.
      const type = types[extname(file)] || 'application/octet-stream';
      const data = await readFile(file);
      const rel = '/' + file.slice(root.length + 1).split(sep).join('/');
      res.writeHead(200, { ...securityHeaders(rel, type, type.startsWith('text/html') ? data.toString('utf8') : ''), 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    } catch {
      // wie im Worker: Seiten bekommen 404.html, alles andere kurzen Text
      if ((req.headers.accept || '').includes('text/html')) {
        const nf = await readFile(join(root, '404.html')).catch(() => null);
        res.writeHead(404, { ...(nf ? securityHeaders('/404.html', types['.html'], nf.toString('utf8')) : {}), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(nf || 'not found');
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  })
  .listen(port, () => console.log(`handschrift dev server on http://localhost:${port}`));
