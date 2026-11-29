#!/usr/bin/env node
// Bot-Suite für Handschrift:  node tests/bots/run.mjs [--bots=a,b] [--devices=desktop,ipad,phone] [--quick] [--base=URL] [--headed] [--jobs=N]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, BotRun } from './lib/harness.mjs';
import { ensureServer } from './lib/server.mjs';
import { BOT_NAMES, BOT_LABEL, DEVICES, BOTS_DIR, SHOT_DIR, DL_DIR } from './lib/config.mjs';
import { writeReport } from './report.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const bots = (args.bots ? String(args.bots).split(',') : BOT_NAMES).filter((b) => BOT_NAMES.includes(b));
const devices = (args.devices ? String(args.devices).split(',') : Object.keys(DEVICES)).filter((d) => DEVICES[d]);
const quick = !!args.quick || process.env.BOTS_QUICK === '1';
const jobs = Number(args.jobs || process.env.BOTS_JOBS || 2);
const BASE = String(args.base || process.env.BASE_URL || 'http://localhost:4200');
const TIMEOUT = { neuling: 8, schreiber: 25, diagramm: 12, chaos: 15, offline: 6, login: 6 };

mkdirSync(SHOT_DIR, { recursive: true });
mkdirSync(DL_DIR, { recursive: true });

const t0 = Date.now();
const server = await ensureServer(BASE);
const browser = await chromium.launch();
console.log(`Bots: ${bots.join(', ')} · Geräte: ${devices.join(', ')} · ${quick ? 'schnell' : 'vollständig'} · ${BASE}`);

const queue = [];
for (const bot of bots) for (const dev of devices) queue.push({ bot, dev });
const runs = [];

async function exec({ bot, dev }) {
  const run = new BotRun({ bot, deviceKey: dev, browser, base: BASE, quick });
  const label = `${BOT_LABEL[bot]} · ${DEVICES[dev].label}`;
  const started = Date.now();
  let timer;
  try {
    const mod = await import(`./bots/${bot}.mjs`);
    await Promise.race([
      mod.default(run),
      new Promise((_, rej) => (timer = setTimeout(() => rej(new Error(`Zeitüberschreitung (${TIMEOUT[bot]} min)`)), TIMEOUT[bot] * 60000))),
    ]);
  } catch (e) {
    const shot = run.page && !run.page.isClosed() ? await run.screenshot('abbruch', { quiet: true }) : null;
    run.steps.push({ bot, device: dev, step: 'Bot-Abbruch', status: '❌', error: String(e && e.message).slice(0, 400), shot, ms: 0 });
    run.issue({ key: `abort:${bot}`, sev: 'P1', title: `Bot ${BOT_LABEL[bot]} abgebrochen`, evidence: String(e && e.stack || e).split('\n').slice(0, 3).join(' | '), shot, auto: true, repro: [`node tests/bots/run.mjs --bots=${bot} --devices=${dev}`] });
  } finally {
    clearTimeout(timer);
    if (run.cleanup) run.cleanup();
    await run.close();
  }
  const f = run.steps.filter((s) => s.status === '❌').length;
  console.log(`${f ? '❌' : '✅'} ${label}: ${run.steps.length} Schritte, ${f} Fehler, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  runs.push(run);
}

const workers = Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) await exec(queue.shift());
});
await Promise.all(workers);
await browser.close();
server.stop();

// Teil-Läufe (--bots/--devices) ersetzen nur ihre Einträge in results.json; der Bericht zeigt immer den Gesamtstand.
const resultsPath = join(BOTS_DIR, 'results.json');
const fresh = runs.map((r) => ({ bot: r.bot, deviceKey: r.deviceKey, steps: r.steps, issues: r.issues, notes: r.notes, externals: [...r.externals].map(([h, u]) => [h, [...u]]) }));
let stored = [];
if (existsSync(resultsPath)) {
  try { stored = JSON.parse(readFileSync(resultsPath, 'utf8')).runs || []; } catch { /* altes Format */ }
}
const merged = [...stored.filter((o) => !fresh.some((n) => n.bot === o.bot && n.deviceKey === o.deviceKey)), ...fresh].map((o) => ({ ...o, externals: new Map((o.externals || []).map(([h, u]) => [h, new Set(u)])) }));
runs.length = 0;
runs.push(...merged);
runs.sort((a, b) => BOT_NAMES.indexOf(a.bot) - BOT_NAMES.indexOf(b.bot) || Object.keys(DEVICES).indexOf(a.deviceKey) - Object.keys(DEVICES).indexOf(b.deviceKey));
const out = writeReport({ runs, meta: { date: new Date().toISOString().slice(0, 16).replace('T', ' '), base: BASE, quick, durationMs: Date.now() - t0 } });
writeFileSync(resultsPath, JSON.stringify({ runs: runs.map((r) => ({ bot: r.bot, deviceKey: r.deviceKey, steps: r.steps, issues: r.issues, notes: r.notes, externals: [...r.externals].map(([h, u]) => [h, [...u]]) })) }, null, 1));
console.log(`\nBericht: tests/bots/report.md – ✅ ${out.ok} ❌ ${out.bad} ⚠️ ${out.warn}, Befunde: ${out.issues.length}`);
process.exit(out.bad ? 1 : 0);
