// Sprachaufnahmen für ein TikTok-Skript erzeugen (Fish Audio, Text → Sprache), eine Datei pro Zeile.
// Aufruf: FISH_API_KEY=… node scripts/tiktok/tts.mjs scripts/tiktok/deutschlehrerin.json [--neu]
// Vorhandene Dateien in scripts/tiktok/audio/<name>/ bleiben, außer mit --neu (kostet jedes Mal Guthaben).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const file = process.argv[2];
if (!file) { console.error('Skript-Datei fehlt, z. B. scripts/tiktok/deutschlehrerin.json'); process.exit(1); }
const script = JSON.parse(readFileSync(file, 'utf8'));
if ((script.voice.provider ?? 'fish') !== 'fish') {
  console.error(`Stimme kommt von „${script.voice.provider}“, nicht von Fish Audio. Diese Aufnahmen werden nicht hier erzeugt, siehe scripts/tiktok/README.md und audio/<name>/quelle.json.`);
  process.exit(1);
}
const key = process.env.FISH_API_KEY;
if (!key) { console.error('FISH_API_KEY fehlt (Schlüssel von fish.audio, nie ins Repository).'); process.exit(1); }
const fresh = process.argv.includes('--neu');
const out = join(dirname(file), 'audio', basename(file, '.json'));
mkdirSync(out, { recursive: true });

for (const line of script.lines) {
  const target = join(out, line.id + '.mp3');
  if (existsSync(target) && !fresh) continue;
  const res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', model: script.voice.model },
    body: JSON.stringify({
      text: line.tts,
      reference_id: script.voice.reference_id,
      format: 'mp3', mp3_bitrate: 192,
      normalize: true, latency: 'normal',
      prosody: { speed: script.voice.speed ?? 1 },
    }),
  });
  if (!res.ok) { console.error(line.id, res.status, await res.text()); process.exit(1); }
  writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  console.log('✓', line.id, line.tts);
}
