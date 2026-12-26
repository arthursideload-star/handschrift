// Baut den Worker in einen eigenen Wegwerf-Ordner (Testdateien laufen gleichzeitig) → { worker, dir }
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function bauen(...args) {
  const dir = mkdtempSync(join(tmpdir(), 'handschrift-worker-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, ['scripts/build-worker.mjs', '--out', dir, ...args], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'ignore', 'pipe'] });
  return { dir, worker: (await import(pathToFileURL(join(dir, 'worker.js')).href)).default };
}
