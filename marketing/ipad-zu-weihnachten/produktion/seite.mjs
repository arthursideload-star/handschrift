// Kleiner Server und Browser für die Bühne. Liefert produktion/ aus und unter /repo/ das ganze Repository
// (Zack, Logo, Caveat), damit nichts doppelt liegt.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const ROOT = new URL('.', import.meta.url).pathname;
const REPO = new URL('../../../', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

export function server() {
  const srv = createServer(async (req, res) => {
    try {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const basis = url.startsWith('/repo/') ? REPO : ROOT;
      const pfad = join(basis, normalize(url.replace(/^\/repo\//, '/')).replace(/^(\.\.[/\\])+/, ''));
      if (!pfad.startsWith(basis)) throw new Error('außerhalb');
      const b = await readFile(pfad);
      res.writeHead(200, { 'content-type': MIME[extname(pfad)] || 'application/octet-stream' });
      res.end(b);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}
export async function browser() {
  for (const ort of [REPO + 'package.json', '/opt/node22/lib/node_modules/x.js']) {
    try { return await createRequire(ort)('playwright').chromium.launch(); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  }
  throw new Error('Playwright fehlt');
}
/** Bühne öffnen und warten, bis Bilder, Schriften und Zeitplan geladen sind. */
export async function buehne(b, srv, fassung = 'stumm', datei = 'buehne/index.html') {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const fehler = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') fehler.push(m.text()); });
  p.on('pageerror', (e) => fehler.push('pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${datei}?fassung=${fassung}`);
  await p.waitForFunction(() => window.fertig === true || window.kaputt, null, { timeout: 60000 });
  const k = await p.evaluate(() => window.kaputt);
  if (k) throw new Error(k + '\n' + fehler.join('\n'));
  return { p, fehler };
}
