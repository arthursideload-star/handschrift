// Kleiner statischer Server für die Video-Bühne (liefert das ganze Repository aus, ohne CSP,
// damit die Bühne die Module der App direkt laden kann). Nur lokal benutzen.
//   node werbevideo/server.mjs [port] [zusatzordner]
// Ein optionaler Zusatzordner (z. B. mit App-Aufnahmen) liegt unter /extra/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || 4300);
const EXTRA = process.argv[3] ? path.resolve(process.argv[3]) : null;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file;
    if (EXTRA && url.startsWith('/extra/')) file = path.join(EXTRA, url.slice(7));
    else file = path.join(ROOT, url);
    const base = EXTRA && url.startsWith('/extra/') ? EXTRA : ROOT;
    if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('nicht gefunden'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Bühne: http://127.0.0.1:${PORT}/werbevideo/buehne/`));
