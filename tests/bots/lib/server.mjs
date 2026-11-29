// Startet (falls nötig) den Dev-Server der App und einen HTTPS-Spiegel für den Offline-Bot.
// Hintergrund: main.js registriert den Service Worker nur auf https: – auf http://localhost
// gibt es im Browser gar keinen Offline-Modus, also braucht der Offline-Bot https.
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import { X509Certificate, createHash } from 'node:crypto';
import { join } from 'node:path';
import { REPO_ROOT, CACHE_DIR, sleep } from './config.mjs';

async function up(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch {
    return false;
  }
}

/** @returns {{ base: string, stop: () => void, spawned: boolean }} */
export async function ensureServer(base) {
  if (await up(base)) return { base, stop() {}, spawned: false };
  const url = new URL(base);
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error(`Server ${base} nicht erreichbar`);
  const child = spawn('node', [join(REPO_ROOT, 'scripts/dev-server.mjs'), url.port || '4200'], { stdio: 'ignore', cwd: REPO_ROOT });
  for (let i = 0; i < 40; i++) {
    if (await up(base)) return { base, stop: () => child.kill(), spawned: true };
    await sleep(250);
  }
  child.kill();
  throw new Error('Dev-Server startete nicht');
}

/** HTTPS-Reverse-Proxy (selbstsigniertes Zertifikat) vor den HTTP-Dev-Server. */
export async function startHttpsProxy(httpBase) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const key = join(CACHE_DIR, 'key.pem');
  const cert = join(CACHE_DIR, 'cert.pem');
  if (!existsSync(key) || !existsSync(cert)) {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '30', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
  }
  const target = new URL(httpBase);
  let down = false;
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (down) return req.socket.destroy(); // Server "weg": Verbindung bricht ab
    const p = http.request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    p.on('error', () => {
      res.writeHead(502);
      res.end('bad gateway');
    });
    req.pipe(p);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  // Chromium lässt Service Worker nur bei vertrauenswürdigem Zertifikat zu – der SPKI-Hash erlaubt unser selbstsigniertes.
  const spki = createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  return { base: `https://localhost:${port}`, spki, stop: () => server.close(), setDown: (v) => (down = !!v) };
}
