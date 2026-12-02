// Erzeugt tests/bots/report.md (Deutsch) aus den Ergebnissen der Bots.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOTS_DIR, DEVICES, BOT_LABEL } from './lib/config.mjs';

const cell = (s, n = 320) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .slice(0, n)
    .trim();
const SEV_ORDER = { P0: 0, P1: 1, P2: 2 };
const SEV_TITLE = {
  P0: 'P0 – Absturz / Datenverlust',
  P1: 'P1 – Funktion kaputt',
  P2: 'P2 – Optik / Bedienung',
};

export function writeReport({ runs, meta }) {
  const steps = runs.flatMap((r) => r.steps);
  const issues = new Map();
  for (const r of runs) {
    for (const i of r.issues) {
      const ex = issues.get(i.key);
      if (ex) {
        ex.devices.add(r.deviceKey);
        ex.bots.add(r.bot);
        if (SEV_ORDER[i.sev] < SEV_ORDER[ex.sev]) ex.sev = i.sev;
        if (!ex.shot && i.shot) ex.shot = i.shot;
      } else issues.set(i.key, { ...i, devices: new Set([r.deviceKey]), bots: new Set([r.bot]) });
    }
  }
  const list = [...issues.values()].sort((a, b) => SEV_ORDER[a.sev] - SEV_ORDER[b.sev] || a.title.localeCompare(b.title));
  const ok = steps.filter((s) => s.status === '✅').length;
  const bad = steps.filter((s) => s.status === '❌').length;
  const warn = steps.filter((s) => s.status === '⚠️').length;
  const L = [];
  L.push('# QA-Bericht – Handschrift-Bots');
  L.push('');
  L.push(`Stand: ${meta.date} · Ziel: \`${meta.base}\` · Modus: ${meta.quick ? 'schnell (reduziert)' : 'vollständig'} · Dauer: ${Math.round(meta.durationMs / 1000)} s`);
  L.push('');
  L.push(`**Ergebnis:** ${steps.length} Schritte – ✅ ${ok} · ❌ ${bad} · ⚠️ ${warn} (Hinweis, kein Fehler). **${list.length} Befunde** (${['P0', 'P1', 'P2'].map((s) => `${s}: ${list.filter((i) => i.sev === s).length}`).join(' · ')}).`);
  L.push('');
  L.push('## Integrierter Stand');
  L.push('');
  L.push('Dieser Lauf gilt dem integrierten Stand (`main`, Version 16): Pflicht-Login mit Vollbild-Gate (`js/auth-gate.js`), GoodNotes-Vorlagenliste (`#gn-list .gn-item`, Auswahl `[data-gn-pick]`), Rundgang (`js/tour.js`), Schrift-Prüfung (`js/fontcheck.js`) und Arbeitsspeicher-Fallback im Speicher (`js/store.js`), seit Version 16 außerdem Arbeitsblatt-Reiter (`js/worksheet-ui.js`), Foto → Text (`js/ocr.js`) und Server-Download (`POST /_download`). Alle Bots außer dem Login-Bot arbeiten über `signedIn()` (tests/login-helper.mjs) als angemeldeter Nutzer, der Rundgang gilt dort als gesehen; Neuling und Login-Bot prüfen Gate und Rundgang selbst.');
  L.push('');
  L.push('Gegenüber dem ersten Bericht (Version 12) von den Bots als **behoben bestätigt**: Link mit ungültig kodiertem `#text=` (Seite startet), kaputte „Schrift laden“-Dateien (werden mit Meldung abgelehnt, die alte Schrift bleibt unverändert – das wird jetzt als gewollt geprüft, nicht als Fehler gezählt), beschädigte Daten in IndexedDB (App startet), Handy-Layout „Meine Schrift“ (kein seitliches Scrollen mehr, „›“ erreichbar). Die offenen Punkte stehen in der Bug-Liste unten.');
  L.push('');
  L.push('## Übersicht Bot × Gerät');
  L.push('');
  const devKeys = Object.keys(DEVICES);
  L.push(`| Bot | ${devKeys.map((d) => DEVICES[d].label).join(' | ')} |`);
  L.push(`|---|${devKeys.map(() => '---').join('|')}|`);
  const botKeys = [...new Set(runs.map((r) => r.bot))];
  for (const b of botKeys) {
    const cells = devKeys.map((d) => {
      const r = runs.find((x) => x.bot === b && x.deviceKey === d);
      if (!r) return '–';
      const s = r.steps;
      const f = s.filter((x) => x.status === '❌').length;
      const w = s.filter((x) => x.status === '⚠️').length;
      return `${f ? '❌' : '✅'} ${s.length - f - w}/${s.length}${f ? ` (${f} Fehler)` : ''}${w ? ` ⚠️${w}` : ''}`;
    });
    L.push(`| ${BOT_LABEL[b] || b} | ${cells.join(' | ')} |`);
  }
  L.push('');
  L.push('## Priorisierte Bug-Liste');
  L.push('');
  L.push('P0 = Absturz/Datenverlust · P1 = Funktion kaputt · P2 = Optik/Bedienung. Gleiche Befunde auf mehreren Geräten sind zusammengefasst.');
  L.push('');
  if (!list.length) L.push('_Keine Befunde._\n');
  for (const sev of ['P0', 'P1', 'P2']) {
    const items = list.filter((i) => i.sev === sev);
    if (!items.length) continue;
    L.push(`### ${SEV_TITLE[sev]}`);
    L.push('');
    items.forEach((i, n) => {
      L.push(`**${sev}-${n + 1} · ${i.title}**${i.auto ? ' _(automatisch, noch nicht eingeordnet)_' : ''}`);
      L.push('');
      L.push(`- Bot(s): ${[...i.bots].map((b) => BOT_LABEL[b] || b).join(', ')} · Geräte: ${[...i.devices].map((d) => DEVICES[d].label).join(', ')}`);
      if (i.repro && i.repro.length) {
        L.push('- Reproduktion:');
        i.repro.forEach((r, k) => L.push(`  ${k + 1}. ${r}`));
      }
      if (i.where) L.push(`- Vermutete Ursache: ${i.where}`);
      if (i.evidence) L.push(`- Beobachtung: ${cell(i.evidence, 700)}`);
      if (i.shot) L.push(`- Screenshot: \`${i.shot}\``);
      L.push('');
    });
  }
  L.push('## Methode und Abdeckung');
  L.push('');
  L.push('- **Geräte:** Desktop 1366×900, iPad 1024×768 (Touch), Phone 390×844 (Touch, mobil) – jeder Bot läuft je Gerät in einem frischen Browser-Kontext (Chromium, headless, ohne GPU).');
  L.push('- **Schreiber:** zeichnet über echte Maus-/Pointer-Ereignisse alle Zeichen der App 3× (Druckschrift 102 Zeichen, Schreibschrift 60 Buchstaben), lädt neu und prüft IndexedDB, exportiert dann Bild + PDF für jede Papiervorlage (11) × Papierfarbe (4) × Hoch/Quer (2) mit reihum wechselnder Stiftdicke (0,1 / 0,3 / 2 mm; auf iPad/Phone jede zweite Kombination), dazu alle 13 Stiftdicken × Kugelschreiber/Füller für Bild, „Nur Schrift“ für 0,1/0,3/2 mm und GoodNotes-Exporte. Dateien werden unabhängig geprüft: PNG (Signatur, Maße, Papierfarbe, Tinte), PDF (Header, xref, %%EOF, Seitenzahl, Format, zusätzlich `pdfinfo`), `.goodnotes` (ZIP, CRC32, Pflichtdateien, Striche über den App-Parser).');
  L.push('- **GoodNotes-Vorlage:** Es liegt keine echte GoodNotes-Datei vor; die Bots erzeugen eine synthetische Vorlage (1 Seite, PDF-Hintergrund, kein Musterstrich). Der Pfad „Vorlage mit Musterstrich“ ist damit nicht abgedeckt.');
  L.push('- **Diagramm-Bot, Chaos-Bot, Offline-Bot:** Die Schrift wird direkt in IndexedDB eingespielt (synthetische Strichschrift) – das Zeichnen selbst testet der Schreiber.');
  L.push('- **Login-Bot:** supabase-js wird per `page.route` durch ein gefälschtes Modul ersetzt; Anfragen an `*.supabase.co` werden in allen Bots blockiert (kein Kontakt mit dem echten Backend).');
  L.push('- **Offline-Bot:** läuft über einen HTTPS-Spiegel mit selbstsigniertem Zertifikat, weil `js/main.js` den Service Worker nur auf `https:` registriert (auf `http://localhost` gibt es keinen Offline-Modus).');
  L.push('- **Nicht abgedeckt:** echter Apple Pencil/Druckstärke, Teilen-Menü auf echtem iPad (nur gemockt), Safari/WebKit, echtes Supabase, Schriftvorlagen-Import aus einer echten ausgefüllten GoodNotes-Datei.');
  L.push('');
  L.push('## Alle Schritte');
  L.push('');
  L.push('| Bot | Gerät | Schritt | Ergebnis | Fehler | Screenshot |');
  L.push('|---|---|---|---|---|---|');
  for (const s of steps) {
    L.push(`| ${BOT_LABEL[s.bot] || s.bot} | ${DEVICES[s.device].label} | ${cell(s.step, 120)} | ${s.status} | ${cell(s.error, 300)} | ${s.shot ? `\`${s.shot}\`` : ''} |`);
  }
  L.push('');
  const notes = runs.flatMap((r) => r.notes.map((n) => `- ${BOT_LABEL[r.bot] || r.bot} · ${DEVICES[r.deviceKey].label}: ${n}`));
  if (notes.length) {
    L.push('## Notizen der Bots');
    L.push('');
    L.push(...[...new Set(notes)].slice(0, 80));
    L.push('');
  }
  const ext = new Map();
  for (const r of runs) for (const [h, urls] of r.externals) { if (!ext.has(h)) ext.set(h, new Set()); urls.forEach((u) => ext.get(h).add(u)); }
  L.push('## Externe Hosts (im Sandkasten blockiert, nicht als Fehler gewertet)');
  L.push('');
  if (!ext.size) L.push('_Keine._');
  for (const [h, urls] of ext) L.push(`- \`${h}\`: ${[...urls].slice(0, 4).map((u) => `\`${u}\``).join(', ')}`);
  L.push('');
  L.push('## Erneut ausführen');
  L.push('');
  L.push('```sh');
  L.push('node tests/bots/run.mjs                      # alle Bots, alle Geräte (startet den Dev-Server selbst)');
  L.push('node tests/bots/run.mjs --quick              # reduzierter Durchlauf (wenige Minuten)');
  L.push('node tests/bots/run.mjs --bots=chaos,login --devices=desktop');
  L.push('node tests/bots/run.mjs --base=http://localhost:4200   # gegen einen schon laufenden Server');
  L.push('```');
  L.push('');
  L.push('Screenshots landen in `tests/bots/screenshots/`, Downloads in `tests/bots/downloads/` (beides in `.gitignore`).');
  L.push('');
  writeFileSync(join(BOTS_DIR, 'report.md'), L.join('\n'));
  return { issues: list, ok, bad, warn };
}
