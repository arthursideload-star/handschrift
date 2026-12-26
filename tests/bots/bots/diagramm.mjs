// Bot 3 – „Diagramm-Bot“: Zeitstrahl, Mindmap und Tabelle mit allen Einstellungen und Exporten.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sleep, REPO_ROOT } from '../lib/config.mjs';
import { expect, settleRender } from '../lib/harness.mjs';
import { buildFont } from '../lib/glyphs.mjs';
import { checkPng, checkPdf, checkGoodnotes, hueBuckets } from '../lib/validators.mjs';
import { goodnotesTemplate, CHATGPT_TABLE, longTable, manyEvents, NESTED_MINDMAP } from '../lib/fixtures.mjs';

export const title = 'Diagramm-Bot';

const info = async (page, tab) => {
  const t = (await page.locator(`#tab-${tab} .page-info`).textContent()) || '';
  const m = t.match(/(\d+)\s+Seite/);
  return { pages: m ? Number(m[1]) : null, text: t.trim(), shrunk: /verkleinert/.test(t) };
};

export default async function (run) {
  const page = () => run.page;
  await run.open({ permissions: ['clipboard-read', 'clipboard-write'] });
  await run.ready();
  await run.dismissOverlays();

  await run.step('Schrift einspielen (Seeding) + GoodNotes-Vorlage laden', async () => {
    await run.seedFont(buildFont());
    await run.dismissOverlays();
    const tpl = join(run.dlDir, 'Kariert.goodnotes');
    writeFileSync(tpl, goodnotesTemplate());
    await run.loadTemplates(tpl);
    // Beobachtung: Die Vorlage setzt das Papierformat auf „Vorlage“ → Hoch/Quer in den Diagramm-Reitern sind gesperrt
    await run.tab('timeline');
    const locked = await page().locator('#timeline-orient button').first().isDisabled();
    if (locked) {
      run.issue({
        key: 'orient-locked-after-template',
        sev: 'P2',
        title: 'Nach dem Laden einer GoodNotes-Vorlage sind Hoch-/Querformat in Zeitstrahl, Mindmap und Tabelle ausgegraut – ohne Erklärung und ohne dort sichtbaren Weg zurück',
        evidence: 'Die Tasten „Hochformat/Querformat“ sind disabled, weil pageFormat = „vorlage“. Das Papierformat lässt sich nur im Reiter „Schreiben“ zurückstellen.',
        repro: ['Reiter GoodNotes → Vorlage laden', 'Reiter Zeitstrahl (oder Mindmap/Tabelle) öffnen', 'Querformat antippen: nichts passiert, die Tasten sind grau'],
        where: 'js/main.js:733–744 loadTemplate() → update({ pageFormat: \'vorlage\' }); js/main.js:363–366 syncSettingsUi() sperrt die Tasten; kein Hinweistext in index.html',
      });
    }
    await run.tab('write');
    await page().locator('#set-format').selectOption('a4');
  });

  /** Alle vier Exporte eines Reiters; prüft Dateien gegen die Seitenzahl der Vorschau. */
  async function exportAll(tab, expectPages, label, { gn = true } = {}) {
    const errs = [];
    await run.tab(tab);
    const sec = `#tab-${tab}`;
    // PNG / Nur Schrift / PDF brauchen A4, nicht „Vorlage“
    for (const [kind, sel] of [['png', 'png'], ['cut', 'cut'], ['pdf', 'pdf']]) {
      const dls = await run.collectDownloads(() => page().locator(`${sec} [data-export="${sel}"]`).click(), { min: kind === 'pdf' ? 1 : expectPages, timeout: 90000 });
      if (!dls.length) { errs.push(`${kind}: keine Datei`); continue; }
      if (kind !== 'pdf' && dls.length !== expectPages) errs.push(`${kind}: ${dls.length} Dateien statt ${expectPages}`);
      for (const d of dls) {
        const buf = readFileSync(d.path);
        const r = kind === 'pdf' ? checkPdf(buf, { pages: expectPages }) : checkPng(buf, { transparent: kind === 'cut', minInk: kind === 'png' ? 60 : undefined });
        if (!r.ok) errs.push(`${d.name}: ${r.errors.join('; ')}`);
        if (kind === 'png' && !/png$/i.test(d.name)) errs.push(`Dateiname ${d.name}`);
        run.deleteDownload(d);
      }
    }
    if (gn) {
      const dls = await run.collectDownloads(() => page().locator(`${sec} [data-export="gn"]`).click(), { min: expectPages, timeout: 90000 });
      if (dls.length !== expectPages) errs.push(`GoodNotes: ${dls.length} Dateien statt ${expectPages}`);
      for (const d of dls) {
        const r = await checkGoodnotes(readFileSync(d.path), { minStrokes: 3 });
        if (!r.ok) errs.push(`${d.name}: ${r.errors.join('; ')}`);
        run.deleteDownload(d);
      }
      // GoodNotes-Export stellt auf Vorlagenformat – für die nächsten Prüfungen zurück auf A4
      await run.tab('write');
      await page().locator('#set-format').selectOption('a4');
    }
    if (errs.length) throw new Error(`${label}: ${errs.slice(0, 4).join(' ‖ ')}`);
  }

  // ------------------------------------------------------------ Zeitstrahl
  await run.step('Zeitstrahl: Beispiel zeigt Vorschau (waagerecht/automatisch)', async () => {
    await run.tab('timeline');
    await run.expandAll();
    await settleRender(page());
    const i = await info(page(), 'timeline');
    expect(i.pages === 1, `Beispiel sollte auf 1 Seite passen: ${i.text}`);
    expect(await page().locator('#tab-timeline canvas.page').count() === 1, 'keine Vorschau-Leinwand');
  }, { shot: true });

  await run.step('Zeitstrahl: Richtung × Seite (waagerecht/senkrecht/auto × Hoch/Quer)', async () => {
    const seen = [];
    for (const dir of ['auto', 'waagerecht', 'senkrecht']) {
      for (const o of ['hoch', 'quer']) {
        await page().locator(`#timeline-dir button[data-v="${dir}"]`).click();
        await page().locator(`#timeline-orient button[data-v="${o}"]`).click();
        await settleRender(page(), 300);
        const i = await info(page(), 'timeline');
        seen.push(`${dir}/${o}: ${i.pages}${i.shrunk ? ' (verkleinert)' : ''}`);
        const canvas = page().locator('#tab-timeline canvas.page').first();
        const box = await canvas.evaluate((c) => ({ w: c.width, h: c.height }));
        expect((o === 'hoch') === (box.h > box.w), `${dir}/${o}: Leinwand ${box.w}×${box.h} passt nicht zum Format`);
        if (dir !== 'auto' && o === 'quer' || (dir === 'senkrecht' && o === 'hoch')) await run.screenshot(`zeitstrahl-${dir}-${o}`, { locator: canvas, quiet: true });
      }
    }
    run.note(`Zeitstrahl Seiten: ${seen.join(', ')}`);
  });

  await run.step('Zeitstrahl: 40 Ereignisse senkrecht → mehrere Seiten, Exporte stimmen', async () => {
    await page().locator('#timeline-title').fill('Sehr lange Geschichte');
    await page().locator('#timeline-text').fill(manyEvents(40));
    await page().locator('#timeline-dir button[data-v="senkrecht"]').click();
    await page().locator('#timeline-orient button[data-v="hoch"]').click();
    await page().locator('#timeline-size').evaluate((r) => { r.value = 130; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await settleRender(page(), 700);
    const i = await info(page(), 'timeline');
    run.note(`Zeitstrahl 40 Ereignisse senkrecht/130 %: ${i.text}`);
    expect(i.pages >= 2, `40 Ereignisse bei 130 % sollten mehrere Seiten ergeben, Anzeige: „${i.text}“`);
    await run.screenshot('zeitstrahl-mehrseitig', { locator: page().locator('#tab-timeline .pages'), quiet: true });
    await exportAll('timeline', i.pages, 'Zeitstrahl mehrseitig');
  }, { shot: true });

  await run.step('Zeitstrahl: „Bunt“ an/aus ändert die Farben', async () => {
    await run.tab('timeline');
    await page().locator('#timeline-text').fill('1789: Sturm auf die Bastille\n1791: Erste Verfassung\n1793: Hinrichtung\n1799: Napoleon');
    await page().locator('#timeline-dir button[data-v="waagerecht"]').click();
    await page().locator('#timeline-orient button[data-v="quer"]').click();
    const res = {};
    for (const on of [true, false]) {
      const cb = page().locator('#timeline-color');
      if ((await cb.isChecked()) !== on) await cb.click();
      await settleRender(page(), 300);
      const dls = await run.collectDownloads(() => page().locator('#tab-timeline [data-export="png"]').click(), { min: 1 });
      res[on] = hueBuckets(readFileSync(dls[0].path));
      dls.forEach((d) => run.deleteDownload(d));
    }
    expect(res.true > res.false, `„Bunt“ bringt nichts: ${res.true} Farbtöne bunt, ${res.false} Farbtöne einfarbig`);
    run.note(`Zeitstrahl Farbtöne bunt/einfarbig: ${res.true}/${res.false}`);
  });

  await run.step('Zeitstrahl: leer, 1 Ereignis, Datum ohne Text', async () => {
    for (const txt of ['', '1789: Bastille', '1789:', ': nur Text', '   \n\n  ']) {
      await page().locator('#timeline-text').fill(txt);
      await settleRender(page(), 250);
      const i = await info(page(), 'timeline');
      expect(i.pages >= 1, `„${txt}“ → ${i.text}`);
    }
  });

  // ------------------------------------------------------------ Mindmap
  await run.step('Mindmap: Beispiel + tief verschachtelt, bunt an/aus, Hoch/Quer', async () => {
    await run.tab('mindmap');
    await run.expandAll();
    await settleRender(page());
    const ex = await info(page(), 'mindmap');
    expect(ex.pages === 1, `Beispiel sollte 1 Seite sein: ${ex.text}`);
    await run.screenshot('mindmap-beispiel', { locator: page().locator('#tab-mindmap canvas.page').first(), quiet: true });
    await page().locator('#mindmap-text').fill(NESTED_MINDMAP);
    const res = {};
    for (const o of ['quer', 'hoch']) {
      await page().locator(`#mindmap-orient button[data-v="${o}"]`).click();
      for (const on of [true, false]) {
        const cb = page().locator('#mindmap-color');
        if ((await cb.isChecked()) !== on) await cb.click();
        await settleRender(page(), 300);
        const i = await info(page(), 'mindmap');
        expect(i.pages >= 1, `Mindmap ${o}/${on}: ${i.text}`);
        const dls = await run.collectDownloads(() => page().locator('#tab-mindmap [data-export="png"]').click(), { min: 1 });
        res[`${o}-${on}`] = hueBuckets(readFileSync(dls[0].path));
        if (o === 'quer' && on) copyFileSync(dls[0].path, join(run.shotDir, 'diagramm-mindmap-bunt.png'));
        dls.forEach((d) => run.deleteDownload(d));
      }
    }
    expect(res['quer-true'] > res['quer-false'], `Mindmap „Bunt“ ohne Wirkung: ${JSON.stringify(res)}`);
    run.note(`Mindmap Farbtöne: ${JSON.stringify(res)}`);
  }, { shot: true });

  await run.step('Mindmap: Exporte (Bild, Nur Schrift, PDF, GoodNotes)', async () => {
    await page().locator('#mindmap-orient button[data-v="quer"]').click();
    await page().locator('#mindmap-color').isChecked().then((c) => c || page().locator('#mindmap-color').click());
    await settleRender(page(), 300);
    const i = await info(page(), 'mindmap');
    await exportAll('mindmap', i.pages, 'Mindmap');
  });

  await run.step('Mindmap: Sonderfälle (nur Zentrum, 60 Äste, Einrückung mit Tabs, 12 Ebenen)', async () => {
    await run.tab('mindmap');
    const cases = {
      'nur Zentrum': 'Thema',
      '60 Äste': 'Zentrum\n' + Array.from({ length: 60 }, (_, i) => `- Ast ${i + 1} mit etwas Text`).join('\n'),
      'Tabs': 'Thema\n\t- Eins\n\t\t- Zwei\n\t\t\t- Drei',
      '12 Ebenen': Array.from({ length: 12 }, (_, i) => `${'  '.repeat(i)}- Ebene ${i}`).join('\n'),
      'Markdown-Überschriften': '# Haupt\n## Unter\n### Unterunter\n- Punkt\n  - Unterpunkt',
    };
    for (const [name, txt] of Object.entries(cases)) {
      await page().locator('#mindmap-text').fill(txt);
      await settleRender(page(), 350);
      const i = await info(page(), 'mindmap');
      expect(i.pages >= 1, `${name}: ${i.text}`);
      run.note(`Mindmap ${name}: ${i.text}`);
    }
    await run.screenshot('mindmap-60-aeste', { locator: page().locator('#tab-mindmap canvas.page').first(), quiet: true });
  });

  // ------------------------------------------------------------ Tabelle
  await run.step('Tabelle: Markdown-Tabelle aus ChatGPT über „Einfügen“ (Zwischenablage)', async () => {
    await run.tab('table');
    await run.expandAll();
    await page().evaluate((t) => navigator.clipboard.writeText(t), CHATGPT_TABLE);
    await page().locator('#tab-table [data-paste]').click();
    await sleep(300);
    const v = await page().locator('#table-text').inputValue();
    expect(v === CHATGPT_TABLE, `Einfügen hat nicht den Zwischenablage-Text übernommen (${v.length} Zeichen)`);
    await settleRender(page(), 500);
    // Parser-Orakel: Trennzeile weg, ** entfernt, 6 Zeilen × 4 Spalten
    const mod = await import(pathToFileURL(join(REPO_ROOT, 'js/diagrams.js')).href);
    const t = mod.parseTable(CHATGPT_TABLE);
    const rows = t.rows || t;
    const flat = JSON.stringify(rows);
    expect(!/---/.test(flat), `Trennzeile |---| landet in der Tabelle: ${flat.slice(0, 160)}`);
    expect(!/\*\*/.test(flat), `Markdown-Sternchen bleiben stehen: ${flat.slice(0, 160)}`);
    expect(rows.length === 6, `${rows.length} Zeilen statt 6`);
    await run.screenshot('tabelle-chatgpt', { locator: page().locator('#tab-table canvas.page').first(), quiet: true });
  }, { shot: true });

  await run.step('Tabelle: Kopfzeile an/aus, bunt an/aus, Trennzeichen ; und Tab', async () => {
    for (const hdr of [true, false]) {
      const cb = page().locator('#table-header');
      if ((await cb.isChecked()) !== hdr) await cb.click();
      await settleRender(page(), 250);
      expect((await info(page(), 'table')).pages === 1, 'Tabelle nicht 1 Seite');
    }
    await page().locator('#table-text').fill('A;B;C\n1;2;3\n4;5;6');
    await settleRender(page(), 250);
    const mod = await import(pathToFileURL(join(REPO_ROOT, 'js/diagrams.js')).href);
    expect((mod.parseTable('A;B;C\n1;2;3').rows || mod.parseTable('A;B;C\n1;2;3')).length === 2, 'Semikolon-Trennung nicht erkannt');
    expect((mod.parseTable('A\tB\tC\n1\t2\t3').rows || mod.parseTable('A\tB\tC\n1\t2\t3'))[0].length === 3, 'Tab-Trennung nicht erkannt');
    await page().locator('#table-text').fill(CHATGPT_TABLE);
    await page().locator('#table-header').isChecked().then((c) => c || page().locator('#table-header').click());
    const res = {};
    for (const on of [true, false]) {
      const cb = page().locator('#table-color');
      if ((await cb.isChecked()) !== on) await cb.click();
      await settleRender(page(), 250);
      const dls = await run.collectDownloads(() => page().locator('#tab-table [data-export="png"]').click(), { min: 1 });
      res[on] = hueBuckets(readFileSync(dls[0].path));
      dls.forEach((d) => run.deleteDownload(d));
    }
    expect(res.true >= res.false, `Tabelle bunt: ${JSON.stringify(res)}`);
    run.note(`Tabelle Farbtöne bunt/einfarbig: ${res.true}/${res.false}`);
  });

  await run.step('Tabelle: 90 Zeilen → Seitenumbruch mit wiederholter Kopfzeile, Exporte stimmen', async () => {
    await run.tab('table');
    await page().locator('#table-text').fill(longTable(90));
    await page().locator('#table-orient button[data-v="hoch"]').click();
    await settleRender(page(), 900);
    const i = await info(page(), 'table');
    run.note(`Tabelle 90 Zeilen: ${i.text}`);
    expect(i.pages >= 2, `90 Zeilen sollten mehrere Seiten ergeben, Anzeige: „${i.text}“`);
    // Kopfzeile wiederholt? Vorschau jeder Seite braucht Tinte im oberen Bereich
    // Die Vorschau zeichnet nur Seiten in der Nähe des Bildschirms: jede erst ins Bild holen
    const tops = await page().locator('#tab-table canvas.page').evaluateAll(async (cs) => {
      const out = [];
      for (const c of cs) {
        c.scrollIntoView();
        for (let k = 0; k < 40 && !c.width; k++) await new Promise((r) => setTimeout(r, 50));
        const h = Math.round(c.height * 0.12);
        const d = c.getContext('2d').getImageData(0, 0, c.width, h).data;
        let n = 0;
        for (let k = 0; k < d.length; k += 16) if (d[k] < 120 && d[k + 1] < 120) n++;
        out.push(n);
      }
      return out;
    });
    expect(tops.every((n) => n > 20), `Seiten ohne Kopfzeile oben: ${JSON.stringify(tops)}`);
    await run.screenshot('tabelle-lang', { locator: page().locator('#tab-table .pages'), quiet: true });
    await exportAll('table', i.pages, 'Tabelle lang');
  }, { shot: true });

  await run.step('Tabelle: Sonderfälle (1 Spalte, ungleich lange Zeilen, leere Zellen, 12 Spalten, nur |||)', async () => {
    await run.tab('table');
    const cases = {
      '1 Spalte': 'Eins\nZwei\nDrei',
      'ungleiche Zeilen': 'A | B | C\n1 | 2\n3\n4 | 5 | 6 | 7',
      'leere Zellen': 'A |  | C\n | x | \n | | ',
      '12 Spalten': Array.from({ length: 4 }, (_, r) => Array.from({ length: 12 }, (_, c) => `Z${r}S${c}`).join(' | ')).join('\n'),
      'nur Trenner': '|||\n|||',
      'sehr lange Zelle': 'A | ' + 'Lorem ipsum dolor sit amet '.repeat(12) + '\n1 | 2',
    };
    for (const [name, txt] of Object.entries(cases)) {
      await page().locator('#table-text').fill(txt);
      await settleRender(page(), 350);
      const i = await info(page(), 'table');
      expect(i.pages >= 1, `${name}: ${i.text}`);
      run.note(`Tabelle ${name}: ${i.text}`);
    }
    await run.screenshot('tabelle-12-spalten', { locator: page().locator('#tab-table canvas.page').first(), quiet: true });
  });

  await run.step('Tabelle: Exporte kurze Tabelle (Bild, Nur Schrift, PDF, GoodNotes)', async () => {
    await run.tab('table');
    await page().locator('#table-text').fill(CHATGPT_TABLE);
    await page().locator('#table-title').fill('Die Planeten');
    await settleRender(page(), 500);
    const i = await info(page(), 'table');
    await exportAll('table', i.pages, 'Tabelle kurz');
  });

  await run.step('Schreibschrift in Diagrammen (Zeitstrahl/Mindmap/Tabelle)', async () => {
    for (const tab of ['timeline', 'mindmap', 'table']) {
      await run.tab(tab);
      await page().locator(`#tab-${tab} [data-script] button[data-v="cursive"]`).click();
      await settleRender(page(), 500);
      const i = await info(page(), tab);
      expect(i.pages >= 1, `${tab}: ${i.text}`);
      await run.screenshot(`${tab}-schreibschrift`, { locator: page().locator(`#tab-${tab} canvas.page`).first(), quiet: true });
    }
    await page().locator('#tab-table [data-script] button[data-v="print"]').click();
  });

  await run.step('Papiervorlagen in Diagrammen (alle Optionen je Reiter)', async () => {
    for (const tab of ['timeline', 'mindmap', 'table']) {
      await run.tab(tab);
      const vals = await page().locator(`#${tab}-paper option`).evaluateAll((os) => os.map((o) => o.value));
      for (const v of vals) {
        await page().locator(`#${tab}-paper`).selectOption(v);
        await settleRender(page(), 120);
      }
      await page().locator(`#${tab}-paper`).selectOption('leer');
    }
  });
}
