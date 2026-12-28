// Kleiner Server für den Renderer. Liefert render/ aus und unter /repo/ die Dateien des Repos
// (Maskottchen-SVGs, Logo, Caveat), damit nichts kopiert werden muss.
// Einzelbild: node render/snap.mjs out.png <zeit>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const ROOT = new URL('.', import.meta.url).pathname;
const REPO = new URL('../../../../', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

export async function browser() {
  let pw;
  try { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); } catch { pw = await import('playwright'); }
  return pw.chromium.launch();
}

export function serve(port) {
  const srv = createServer(async (req, res) => {
    try {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const base = url.startsWith('/repo/') ? REPO : ROOT;
      const rel = normalize(url.replace(/^\/repo\//, '/')).replace(/^(\.\.[/\\])+/, '');
      const p = join(base, rel);
      if (!p.startsWith(base)) throw new Error('außerhalb');
      const b = await readFile(p);
      res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' });
      res.end(b);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => srv.listen(port, () => r(srv)));
}

// Seite öffnen und warten, bis alle Bilder und Schriften geladen sind.
export async function openPage(b, port) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await p.goto(`http://localhost:${port}/index.html`);
  await p.waitForFunction(() => window.done === true || window.failed, null, { timeout: 60000 });
  const failed = await p.evaluate(() => window.failed);
  if (failed) throw new Error(failed);
  return { p, errs };
}

if (process.argv[1] && process.argv[1].endsWith('snap.mjs')) {
  const [, , out = 'snap.png', t = '0'] = process.argv;
  const srv = await serve(8793);
  const b = await browser();
  const { p, errs } = await openPage(b, 8793);
  const d = await p.evaluate((t) => window.frame(+t, 0), t);
  const fs = await import('node:fs');
  fs.writeFileSync(out, Buffer.from(d.split(',')[1], 'base64'));
  if (errs.length) console.log(errs.join('\n'));
  await b.close(); srv.close();
}
