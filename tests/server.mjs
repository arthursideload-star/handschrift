// Startet scripts/dev-server.mjs und wartet, bis er wirklich lauscht (statt eine feste Zeit zu warten).
// Ist der Port schon belegt, bricht der Test ab – sonst prüfte er still den Server einer anderen Arbeitskopie.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/dev-server.mjs', import.meta.url));

export function startServer(port, env = {}) {
  const srv = spawn(process.execPath, [script, String(port)], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  process.on('exit', () => srv.kill());
  return new Promise((resolve, reject) => {
    let err = '';
    srv.stderr.on('data', (d) => (err += d));
    srv.stdout.on('data', (d) => String(d).includes('dev server on') && resolve(srv));
    srv.on('exit', (code) => reject(new Error(`Dev-Server auf Port ${port} nicht gestartet (${code}): ${err.slice(0, 400)}`)));
  });
}
