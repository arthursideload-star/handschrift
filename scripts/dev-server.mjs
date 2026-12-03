// Tiny static dev server: node scripts/dev-server.mjs [port]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleDownload } from './download-handler.mjs';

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

// Only what the real worker ships (scripts/build-worker.mjs SITE list) – never .git, tests, supabase/ …
const ALLOWED = /^\/(index\.html|impressum\.html|datenschutz\.html|sw\.js|manifest\.webmanifest|robots\.txt|icon\.svg|icon-180\.png|icon-512\.png|(css|js|dashboard)\/.+)$/;

http
  .createServer(async (req, res) => {
    try {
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
      if (path.split('/').some((seg) => seg.startsWith('.')) || !ALLOWED.test(path)) throw new Error('not shipped');
      const file = normalize(join(root, path));
      if (!file.startsWith(root + '/')) throw new Error('outside');
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(await readFile(file));
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`handschrift dev server on http://localhost:${port}`));
