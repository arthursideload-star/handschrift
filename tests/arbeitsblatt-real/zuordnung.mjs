// Prüft die Zuordnung der Antworten auf den echten Blättern gegen die Soll-Positionen (soll/<name>.json) – ohne Browser:
//   node tests/arbeitsblatt-real/zuordnung.mjs [Name,Name]            Quote je Blatt, falsche Stücke
//        --felder            erkannte Aufgaben und Felder ausgeben
//        --bild Ordner       Bilder (Antworten blau, richtige Stücke grün, falsche rot umrandet; braucht Playwright + --bilder von einlesen.mjs)
//        --seiten Ordner     andere Seitendaten (z. B. Fotos aus einlesen.mjs --photo --ziel …)
//        --einfrieren        Ist-Zustand als Soll speichern (nur nach Ansehen der Bilder!)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { alleBlaetter, ladeSeiten } from './gemeinsam.mjs';
import { analyzeSheet, fillSheet, pageFields, PT_MM } from '../../js/worksheet.js';
import { makeFont } from '../fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(HERE, '..', '..');
export const BASIS = { size: 1, messiness: 0.35, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 1234, cursive: false, stripMd: true };
const nrm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}×/]+/gu, '');

/** Alle geschriebenen Stücke eines Blatts: { t, p, x, y, x1, y1 } (pt) */
export function stuecke(res) {
  const out = [];
  const bb = (st) => { let x = 1e9, y = 1e9, x1 = -1e9, y1 = -1e9; for (const s of st) for (let i = 0; i < s.length; i += 3) { x = Math.min(x, s[i]); x1 = Math.max(x1, s[i]); y = Math.min(y, s[i + 1]); y1 = Math.max(y1, s[i + 1]); } return { x: x * PT_MM, y: y * PT_MM, x1: x1 * PT_MM, y1: y1 * PT_MM }; };
  for (const l of res.layouts.values()) {
    const ps = l.pieces && l.pieces.length ? l.pieces : [{ text: l.text, strokes: l.strokes }];
    for (const q of ps) if (q.strokes.length) out.push({ t: (l.kind === 'checks' ? '×' : '') + String(q.text).replace(/\s+/g, ' ').trim(), p: l.page, id: l.id, ...bb(q.strokes) });
  }
  return out;
}

export function pruefe(ist, soll) {
  const frei = new Set(ist);
  const fehlt = [];
  for (const s of soll) {
    const g = [...frei].find((q) => q.p === s.p && nrm(q.t) === nrm(s.t) && Math.abs(q.x - s.x) < 26 && Math.abs(q.y1 - s.y1) < 13 + 0.15 * (s.y1 - s.y));
    if (g) frei.delete(g), (g.ok = true); else fehlt.push(s);
  }
  return { ok: soll.length - fehlt.length, total: soll.length + frei.size, fehlt, zuviel: [...frei] };
}

export function rechne(name, { font = makeFont(), seiten, antwort } = {}) {
  const sheet = ladeSeiten(name, seiten);
  const f = join(HERE, 'answers', `${name}.txt`);
  if (!sheet || (antwort == null && !existsSync(f))) return null;
  const an = analyzeSheet(sheet);
  return { sheet, an, res: fillSheet(sheet, an, antwort ?? readFileSync(f, 'utf8'), { ...BASIS, font }) };
}
export const ladeSoll = (name, ordner = join(HERE, 'soll')) => { const f = join(ordner, `${name}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const SOLL = join(val('--seiten') || HERE, 'soll'); // Fotos haben ihr eigenes Soll (foto/soll)
  const mit = ['--bild', '--seiten', '--font', '--grund'];
  const filter = args.find((a, i) => !a.startsWith('--') && !mit.includes(args[i - 1]));
  const font = val('--font') ? JSON.parse(readFileSync(val('--font'), 'utf8')) : makeFont();
  const jobs = [];
  let ok = 0, total = 0;
  for (const { name } of alleBlaetter()) {
    if (filter && !filter.split(',').some((f) => name.includes(f))) continue;
    const r = rechne(name, { font, seiten: val('--seiten') || undefined });
    if (!r) continue;
    const ist = stuecke(r.res), soll = ladeSoll(name, SOLL);
    if (args.includes('--einfrieren')) {
      mkdirSync(SOLL, { recursive: true });
      const R = Math.round;
      writeFileSync(join(SOLL, `${name}.json`), `[\n${ist.map((q) => ` ${JSON.stringify({ t: q.t, p: q.p, x: R(q.x), y: R(q.y), x1: R(q.x1), y1: R(q.y1) })}`).join(',\n')}\n]\n`);
    }
    if (soll) {
      const w = pruefe(ist, soll);
      (ok += w.ok), (total += w.total);
      console.log(`${w.ok === w.total ? '✓' : '✗'} ${name} ${w.ok}/${w.total}`);
      if (filter || args.includes('-v')) { for (const q of w.fehlt) console.log(`    fehlt  S${q.p + 1} (${q.x},${q.y}) «${q.t.slice(0, 60)}»`); for (const q of w.zuviel) console.log(`    falsch S${q.p + 1} (${Math.round(q.x)},${Math.round(q.y)}) [${q.id}] «${q.t.slice(0, 60)}»`); }
    } else console.log(`? ${name} ${ist.length} Stücke (kein Soll)`);
    if (args.includes('--felder')) {
      console.log('  Aufgaben:', r.an.anchors.map((a) => `${a.id}@S${a.page + 1}`).join(' '));
      const rs = r.an.anchors.length ? r.an.regions.flatMap((q, p) => q.map((x) => [p, x])) : r.an.blocks.map((b) => [b.page, b.region]);
      for (const [p, x] of rs) console.log(`  S${p + 1} ${x.id}:${x.kind} x${Math.round(x.x)}–${Math.round(x.right)} y${Math.round(x.y0)}–${Math.round(x.y1)}${x.done ? ' fertig' : ''}${x.blanks ? ' ' + x.blanks.map((b) => `[${b.left.slice(-14)}|${b.right.slice(0, 14)}]`).join('') : ''}${x.slots ? ` ${x.slots.length} Linien` : ''}${x.checks ? ` ${x.checks.map((c) => c.label.slice(0, 12)).join('/')}` : ''}`);
      r.sheet.pages.forEach((pg, p) => { const F = pageFields(pg); console.log(`  S${p + 1} Linien:`, F.segs.map((s) => `${s.kind[0]}${Math.round(s.x0)}-${Math.round(s.x1)}@${Math.round(s.y)}${s.label ? `«${s.label}»` : ''}`).join(' ')); if (args.includes('--zeilen')) pg.lines.forEach((l, i) => console.log(`    ${i} (${Math.round(l.x0)},${Math.round(l.y0)}) ${l.text}`)); });
    }
    if (filter || args.includes('-v')) { const h = r.res.notes; if (h.length) console.log('  Hinweise:', h.join(' | ')); }
    if (val('--bild')) r.sheet.pages.forEach((pg, p) => jobs.push({ name, p, w: pg.wPt, h: pg.hPt, st: [...r.res.layouts.values()].filter((l) => l.page === p).flatMap((l) => l.strokes), ist: ist.filter((q) => q.p === p), soll: !!soll }));
  }
  if (total) console.log(`\nRICHTIG: ${ok}/${total} = ${(100 * ok / total).toFixed(1)} %`);
  if (jobs.length) {
    const grund = val('--grund'), dir = val('--bild');
    mkdirSync(dir, { recursive: true });
    const { chromium } = createRequire(join(REPO, 'package.json'))('playwright');
    const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1000, height: 1400 } });
    for (const j of jobs) {
      const K = 1000 / j.w, bild = join(grund, `${j.name}-${j.p + 1}.png`);
      const path = j.st.map((s) => { let d = ''; for (let i = 0; i < s.length; i += 3) d += `${i ? 'L' : 'M'}${(s[i] * PT_MM * K).toFixed(1)} ${(s[i + 1] * PT_MM * K).toFixed(1)}`; return d; }).join('');
      await pg.setContent(`<body style="margin:0"><div style="position:relative;width:1000px;height:${j.h * K}px">${existsSync(bild) ? `<img style="width:1000px" src="data:image/png;base64,${readFileSync(bild).toString('base64')}">` : ''}<svg style="position:absolute;left:0;top:0" width="1000" height="${j.h * K}"><path d="${path}" fill="none" stroke="#1326c9" stroke-width="2" stroke-linecap="round"/>${j.ist.map((q) => `<rect x="${q.x * K - 2}" y="${q.y * K - 2}" width="${(q.x1 - q.x) * K + 4}" height="${(q.y1 - q.y) * K + 4}" fill="none" stroke="${!j.soll ? '#c80' : q.ok ? '#0a0' : '#e00'}"/>`).join('')}</svg></div>`);
      await pg.locator('div').first().screenshot({ path: join(dir, `${j.name}-${j.p + 1}.png`) });
    }
    await b.close();
  }
}
