// Bot 2 – „Schreiber“: zeichnet ein komplettes Alphabet (Druck- und Schreibschrift) mit synthetischen
// Zeigerstrichen, lädt neu (IndexedDB), tippt einen deutschen Absatz und exportiert Bild/PDF/GoodNotes
// für jede Papiervorlage × Papierfarbe × Format × Stiftdicke. Prüft die Dateien (PNG/PDF/ZIP).
import { writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from '../lib/config.mjs';
import { expect, settleRender } from '../lib/harness.mjs';
import { drawAlphabet } from '../lib/draw.mjs';
import { checkPng, checkPdf, checkGoodnotes } from '../lib/validators.mjs';
import { goodnotesTemplate, GERMAN_PARAGRAPH } from '../lib/fixtures.mjs';

export const title = 'Schreiber';

const PAPER_BG = { weiss: '#ffffff', gelb: '#fdf7e3', grau: '#f1f1ef', dunkel: '#26272b' };
const PAGE_MM = { a4: [210, 297] };
const PENS = [0.1, 0.3, 2];

async function options(page, sel) {
  return page.locator(`${sel} option`).evaluateAll((os) => os.filter((o) => !o.disabled).map((o) => o.value));
}

async function setWrite(run, { paper, color, orient, pen, script }) {
  const p = run.page;
  if (paper) await p.locator('#set-paper').selectOption(paper);
  if (color) await p.locator(`#set-paper-color button[data-v="${color}"]`).click();
  if (orient) await p.locator(`#set-orient button[data-v="${orient}"]`).click({ timeout: 4000 });
  if (pen != null) await p.locator(`#set-width-presets button[data-v="${pen}"]`).click();
  if (script) await p.locator(`#tab-write [data-script] button[data-v="${script}"]`).click();
}

export default async function (run) {
  const { quick, device } = run;
  const page = () => run.page;
  await run.open();
  await run.ready();
  await run.dismissOverlays();
  // Die App entfernt die Auswahl der Hoch-/Querformat-Tasten bei „Vorlage“ – Bot setzt alles selbst.

  // ------------------------------------------------------------ 1. Druckschrift zeichnen
  const printLimit = quick ? 14 : Infinity;
  const printStats = await run.step('Druckschrift: alle Zeichen zeichnen (Runde 1)' + (quick ? ' (schnell: 14 Zeichen)' : ''), async () => {
    await run.tab('font');
    await run.expandAll();
    const t0 = Date.now();
    const st = await drawAlphabet(run, { mode: 'print', perChar: 1, limit: printLimit });
    run.note(`Druckschrift: ${st.drawn} Zeichen / ${st.saves} Varianten in ${Math.round((Date.now() - t0) / 1000)} s gezeichnet`);
    const prog = await page().locator('#font-progress').textContent();
    expect(new RegExp(`${Math.min(printLimit, st.total)}\\D+${st.total}`).test(prog) || st.drawn >= Math.min(printLimit, st.total), `Fortschrittsanzeige passt nicht: „${prog}“`);
    if (st.autoNextBroken > 2) {
      run.issue({ key: 'autonext', sev: 'P2', title: '„Nach dem Speichern weiter“ springt nicht zuverlässig zum nächsten Zeichen', evidence: `${st.autoNextBroken}× musste der Bot manuell „›“ klicken`, repro: ['Meine Schrift', 'Zeichen zeichnen und speichern', 'Haken „Nach dem Speichern …“ ist gesetzt – es bleibt beim selben Zeichen'], where: 'js/editor.js:saveVariant (select(nextChar(1, true)))' });
    }
    return st;
  }, { shot: true });

  await run.step('Druckschrift: Variantenvorschau + Zeichenübersicht stimmen', async () => {
    const done = await page().locator('#charset .char.done, #charset .char.partial').count(); // Runde 1: jedes Zeichen einmal
    const total = await page().locator('#charset .char:not(.wide)').count();
    expect(done >= Math.min(printLimit, total) - 1, `nur ${done}/${total} Zeichen als gezeichnet markiert`);
    await page().locator('#charset .char').first().click();
    const n = await page().locator('#variants .variant').count();
    expect(n === 1, `Zeichen „a“ zeigt ${n} Varianten statt 1`);
  });

  // ------------------------------------------------------------ 2. Schreibschrift zeichnen
  await run.step('Schreibschrift: Buchstaben zeichnen (Runde 1)' + (quick ? ' (schnell: 10)' : ''), async () => {
    await page().locator('#font-mode button[data-v="cursive"]').click();
    await sleep(200);
    const total = await page().locator('#charset .char:not(.wide)').count(); // ohne die freiwilligen Buchstabenpaare
    expect(total >= 50 && total <= 70, `Schreibschrift-Modus zeigt ${total} Kacheln (erwartet nur Buchstaben)`);
    const st = await drawAlphabet(run, { mode: 'cursive', perChar: 1, limit: quick ? 10 : Infinity });
    run.note(`Schreibschrift: ${st.drawn} Zeichen / ${st.saves} Varianten`);
  }, { shot: true });

  // ------------------------------------------------------------ 3. Neu laden → Persistenz
  await run.step('Neuladen: Schrift bleibt erhalten (IndexedDB)', async () => {
    const before = await run.idbGet('font');
    const nPrint = Object.keys(before.glyphs).length;
    const nCur = Object.keys((before.cursive && before.cursive.glyphs) || {}).length;
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    await run.dismissOverlays();
    const after = await run.idbGet('font');
    expect(Object.keys(after.glyphs).length === nPrint, `Druckschrift: ${nPrint} → ${Object.keys(after.glyphs).length} Zeichen`);
    expect(Object.keys((after.cursive && after.cursive.glyphs) || {}).length === nCur, 'Schreibschrift nach Neuladen verändert');
    const active = await page().evaluate(() => document.querySelector('.tab.active')?.id);
    expect(active === 'tab-write', `Mit vorhandener Schrift sollte „Schreiben“ starten, ist ${active}`);
    await run.tab('font');
    const prog = await page().locator('#font-progress').textContent();
    expect(/\d+\D+\d+/.test(prog), `Fortschritt fehlt: ${prog}`);
    run.note(`Nach Neuladen: ${prog.trim()}`);
  });

  // ------------------------------------------------------------ 4. Text tippen
  await run.step('Schreiben: deutschen Absatz tippen, Vorschau erscheint', async () => {
    await run.tab('write');
    await run.expandAll();
    await page().locator('#text').fill('');
    await page().locator('#text').pressSequentially(GERMAN_PARAGRAPH.slice(0, 40), { delay: 5 });
    await page().locator('#text').fill(GERMAN_PARAGRAPH);
    await settleRender(page());
    const canvases = await page().locator('#pages canvas.page').count();
    expect(canvases >= 1, 'keine Vorschau-Seite');
    const miss = await page().locator('#missing').isVisible();
    const missText = miss ? await page().locator('#missing').textContent() : '';
    run.note(`Fehlende Zeichen-Hinweis: ${miss ? missText.trim().slice(0, 120) : 'keiner'}`);
    // Vorschau ist nicht leer
    const ink = await page().locator('#pages canvas.page').first().evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      const [r, g, b] = [d[0], d[1], d[2]];
      for (let i = 0; i < d.length; i += 4 * 7) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) > 150) n++;
      return n;
    });
    expect(ink > 200, `Vorschau enthält kaum Schrift (${ink})`);
  }, { shot: true });

  // GoodNotes-Vorlage laden (synthetisch)
  const tplPath = join(run.dlDir, 'Liniert.goodnotes');
  writeFileSync(tplPath, goodnotesTemplate());
  await run.step('GoodNotes-Vorlage laden (Liste „Deine GoodNotes-Vorlagen“)', async () => {
    const n = await run.loadTemplates(tplPath);
    expect(n === 1, `${n} Einträge in der Vorlagenliste statt 1`);
    const item = page().locator('#gn-list .gn-item').first();
    expect(await item.locator('.gn-name').inputValue() !== '', 'Vorlage ohne Namen');
    expect(await item.evaluate((e) => e.classList.contains('is-default')), 'einzige Vorlage ist nicht Standard');
  }, { shot: true });

  // ------------------------------------------------------------ 5. Export-Matrix
  const papers = await options(page(), '#set-paper').catch(() => []);
  await run.tab('write');
  const paperKeys = await options(page(), '#set-paper');
  const colors = await page().locator('#set-paper-color button').evaluateAll((bs) => bs.map((b) => b.dataset.v));
  const formats = ['hoch', 'quer'];
  void papers;
  run.note(`Matrix: ${paperKeys.length} Papiere × ${colors.length} Farben × ${formats.length} Formate × ${PENS.length} Stiftdicken`);

  const combos = [];
  for (const paper of paperKeys) for (const color of colors) for (const orient of formats) combos.push({ paper, color, orient });
  // Stiftdicken reihum, damit jede Dicke mit jedem Papier/jeder Farbe vorkommt; ein Pen-Sweep deckt alle Dicken ab.
  combos.forEach((c, i) => (c.pen = PENS[i % PENS.length]));
  const subset = quick ? combos.filter((_, i) => i % 11 === 0) : device.viewport.width >= 1300 ? combos : combos.filter((_, i) => i % 2 === 0);
  const failures = [];
  const samples = new Set();
  let n = 0;
  let exportsDone = 0;
  const unsupportedA = 'a4';

  async function exportOne(kind, c, label) {
    const btn = { png: '#export-png', pdf: '#export-pdf', gn: '#export-gn', cut: '#export-cut' }[kind];
    const dls = await run.collectDownloads(() => page().locator(btn).click(), { timeout: 45000, min: 1 });
    exportsDone++;
    if (!dls.length) return `${kind}: keine Datei erzeugt`;
    const errs = [];
    for (const d of dls) {
      const buf = readFileSync(d.path);
      let r;
      const pageMm = await page().evaluate(() => null);
      void pageMm;
      if (kind === 'png') r = checkPng(buf, { bg: PAPER_BG[c.color], minInk: 100 });
      else if (kind === 'cut') r = checkPng(buf, { transparent: true });
      else if (kind === 'pdf') r = checkPdf(buf, { pages: null });
      else r = await checkGoodnotes(buf, { minStrokes: 10 });
      if (!r.ok) errs.push(`${d.name}: ${r.errors.join('; ')}`);
      if (kind === 'png' && r.info.w) {
        // Seitenverhältnis muss zum Format passen
        const portrait = r.info.h > r.info.w;
        if ((c.orient === 'hoch') !== portrait) errs.push(`${d.name}: Format ${c.orient} gewählt, Bild ist ${portrait ? 'hoch' : 'quer'} (${r.info.w}×${r.info.h})`);
      }
      if (kind === 'pdf' && r.info.mediaPt) {
        const portrait = r.info.mediaPt[1] > r.info.mediaPt[0];
        if ((c.orient === 'hoch') !== portrait) errs.push(`${d.name}: Format ${c.orient} gewählt, PDF ist ${portrait ? 'hoch' : 'quer'}`);
      }
      const keep = !samples.has(`${kind}-${c.paper}`) && samples.size < 40 && (kind === 'png' || kind === 'pdf');
      if (keep) {
        samples.add(`${kind}-${c.paper}`);
        const base = `schreiber-${kind}-${c.paper}-${c.color}-${c.orient}-${c.pen}mm`;
        if (kind === 'png') copyFileSync(d.path, join(run.shotDir, `${base}.png`));
        else checkPdf(buf, { rasterTo: join(run.shotDir, base) });
      }
      run.deleteDownload(d);
    }
    return errs.length ? `${kind}: ${errs.join(' | ')}` : null;
  }

  await run.step(`Export-Matrix: ${subset.length} Kombinationen × Bild/PDF`, async () => {
    for (const c of subset) {
      n++;
      await run.tab('write');
      // GoodNotes-Export stellt das Seitenformat auf „Vorlage“ – für Bild/PDF zurück auf A4 (siehe Befund)
      const fmt = await page().locator('#set-format').inputValue();
      if (fmt !== unsupportedA) await page().locator('#set-format').selectOption(unsupportedA);
      await setWrite(run, c);
      await settleRender(page(), 200);
      for (const kind of ['png', 'pdf']) {
        const e = await exportOne(kind, c, '');
        if (e) failures.push(`${c.paper}/${c.color}/${c.orient}/${c.pen}mm: ${e}`);
      }
    }
    run.note(`Export-Matrix: ${exportsDone} Dateien geprüft (PNG/PDF), ${failures.length} Auffälligkeiten`);
    if (failures.length) {
      run.issue({ key: 'export-matrix-invalid', sev: 'P1', title: 'Exportierte Bild-/PDF-Dateien sind fehlerhaft', evidence: failures.slice(0, 5).join(' ‖ '), repro: ['Text im Reiter Schreiben', 'Papiervorlage/Farbe/Format wie im Bericht wählen', 'Bild bzw. PDF exportieren und Datei prüfen'], where: 'js/main.js:exportPng / exportPdf, js/pdf.js' });
      throw new Error(`${failures.length} fehlerhafte Exporte, z. B. ${failures[0]}`);
    }
  }, { shot: false });

  // Stiftdicken-Sweep (Füller/Kugelschreiber) auf allen Dicken – "Nur Schrift" und Bild
  await run.step('Stiftdicken 0,1–2 mm: Bild + „Nur Schrift“', async () => {
    await run.tab('write');
    await page().locator('#set-format').selectOption('a4');
    await setWrite(run, { paper: 'liniert', color: 'weiss', orient: 'hoch' });
    const widths = await page().locator('#set-width-presets button').evaluateAll((bs) => bs.map((b) => b.dataset.v));
    const errs = [];
    for (const pen of ['ballpoint', 'fountain']) {
      await page().locator(`#set-pen button[data-v="${pen}"]`).click();
      for (const w of widths.filter((_, i) => quick ? i % 4 === 0 : true)) {
        await page().locator(`#set-width-presets button[data-v="${w}"]`).click();
        const d1 = await run.collectDownloads(() => page().locator('#export-png').click(), { min: 1, timeout: 30000 });
        // „Nur Schrift“ braucht im Browser ohne GPU ~7 s – nur für drei Dicken prüfen
        const cutNow = ['0.1', '0.3', '2'].includes(String(w));
        const d2 = cutNow ? await run.collectDownloads(() => page().locator('#export-cut').click(), { min: 1, timeout: 60000 }) : [];
        if (!d1.length) errs.push(`${pen} ${w}mm: PNG fehlt`);
        else {
          const r = checkPng(readFileSync(d1[0].path), { minInk: 50 });
          if (!r.ok) errs.push(`${pen} ${w}mm PNG: ${r.errors.join(';')}`);
        }
        if (cutNow && !d2.length) errs.push(`${pen} ${w}mm: Nur-Schrift fehlt`);
        else if (cutNow) {
          const r = checkPng(readFileSync(d2[0].path), { transparent: true });
          if (!r.ok) errs.push(`${pen} ${w}mm Nur-Schrift: ${r.errors.join(';')}`);
        }
        [...d1, ...d2].forEach((d) => run.deleteDownload(d));
      }
    }
    await page().locator('#set-pen button[data-v="ballpoint"]').click();
    await page().locator('#set-width-presets button[data-v="0.3"]').click();
    if (errs.length) throw new Error(errs.slice(0, 4).join(' ‖ '));
  });

  // ------------------------------------------------------------ 6. GoodNotes-Export
  const gnErrors = [];
  await run.step('GoodNotes-Export: Datei gültig (ZIP, Seiten, Striche)', async () => {
    await run.tab('write');
    const gnCombos = quick ? subset.slice(0, 3) : combos.filter((_, i) => i % 5 === 0).slice(0, 18);
    for (const c of gnCombos) {
      await run.tab('write');
      await setWrite(run, { paper: c.paper, color: c.color, pen: c.pen });
      await settleRender(page(), 200);
      const dls = await run.collectDownloads(() => page().locator('#export-gn').click(), { timeout: 45000, min: 1 });
      if (!dls.length) {
        gnErrors.push(`${c.paper}/${c.color}/${c.pen}mm: keine .goodnotes-Datei`);
        continue;
      }
      for (const d of dls) {
        const r = await checkGoodnotes(readFileSync(d.path), { minStrokes: 50 });
        if (!/\.goodnotes$/.test(d.name)) gnErrors.push(`Dateiname ${d.name}`);
        if (!r.ok) gnErrors.push(`${c.paper}/${c.color}/${c.pen}mm ${d.name}: ${r.errors.join('; ')}`);
        if (r.info.note) run.note(r.info.note);
        run.deleteDownload(d);
      }
    }
    if (gnErrors.length) {
      run.issue({ key: 'gn-export-invalid', sev: 'P1', title: 'GoodNotes-Export liefert ungültige Datei', evidence: gnErrors.slice(0, 4).join(' ‖ '), repro: ['GoodNotes-Vorlage laden', 'Text schreiben', '„GoodNotes radierbar“ klicken', '.goodnotes prüfen (ZIP, Striche)'], where: 'js/goodnotes.js:buildGoodnotes, js/main.js:exportGoodnotes' });
      throw new Error(gnErrors.slice(0, 3).join(' ‖ '));
    }
  });

  await run.step('Mehrere GoodNotes-Vorlagen: Liste, Art-Erkennung, automatische Wahl nach Papier, Auswahl neben „GoodNotes“', async () => {
    const A5 = join(run.dlDir, 'Kariert.goodnotes');
    const STD = join(run.dlDir, 'Gepunktet.goodnotes');
    writeFileSync(A5, goodnotesTemplate({ wPt: 419.53, hPt: 595.28 }));
    writeFileSync(STD, goodnotesTemplate({ wPt: 595.28, hPt: 793.7 }));
    const n = await run.loadTemplates([A5, STD]);
    expect(n === 3, `${n} Vorlagen statt 3`);
    const kinds = await page().locator('#gn-list .gn-kind').evaluateAll((els) => els.map((e) => e.value));
    expect(kinds.includes('kariert') && kinds.includes('gepunktet') && kinds.includes('liniert'), `Art nach Dateiname nicht erkannt: ${kinds.join(',')}`);
    const defaults = await page().locator('#gn-list .gn-item.is-default').count();
    expect(defaults === 1, `${defaults} Standard-Vorlagen statt genau 1`);
    await run.tab('write');
    await run.expandAll();
    const pick = page().locator('[data-gn-pick="write"]');
    expect(await pick.isVisible(), 'Vorlagen-Auswahl neben „GoodNotes“ fehlt bei mehreren Vorlagen');
    const mm = async (opt) => {
      if (opt) await pick.selectOption({ label: opt });
      const dls = await run.collectDownloads(() => page().locator('#export-gn').click(), { min: 1, timeout: 30000 });
      const r = await checkGoodnotes(readFileSync(dls[0].path), { minStrokes: 20 });
      dls.forEach((d) => run.deleteDownload(d));
      if (!r.ok) throw new Error(r.errors.join('; '));
      return r.info.mediaBox && [Math.round((r.info.mediaBox.w * 25.4) / 72), Math.round((r.info.mediaBox.h * 25.4) / 72)];
    };
    const bad = [];
    await page().locator('#set-paper').selectOption('kariert');
    await pick.selectOption('auto').catch(() => {});
    const auto = await mm();
    if (!auto || Math.abs(auto[0] - 148) > 2) bad.push(`automatisch zu „Kariert“ → Seite ${auto && auto.join('×')} mm statt A5 148×210`);
    const labels = await pick.locator('option').allTextContents();
    const dots = labels.find((l) => /Gepunktet/i.test(l));
    if (!dots) bad.push(`Auswahl ohne „Gepunktet“: ${labels.join(' | ')}`);
    else {
      const d = await mm(dots);
      if (!d || Math.abs(d[1] - 280) > 2) bad.push(`manuell „Gepunktet“ → Seite ${d && d.join('×')} mm statt 210×280`);
    }
    await pick.selectOption('auto').catch(() => {});
    await page().locator('#set-paper').selectOption('liniert');
    const lin = await mm();
    if (!lin || Math.abs(lin[0] - 210) > 2 || Math.abs(lin[1] - 297) > 2) bad.push(`automatisch zu „Liniert“ → Seite ${lin && lin.join('×')} mm statt A4`);
    if (bad.length) throw new Error(bad.join(' ‖ '));
  }, { shot: true });

  await run.step('Nach GoodNotes-Export: Papierformat bleibt „Vorlage“, Hoch/Quer gesperrt (Beobachtung)', async () => {
    await run.tab('write');
    const fmt = await page().locator('#set-format').inputValue();
    const disabled = await page().locator('#set-orient button').first().isDisabled();
    if (fmt === 'vorlage' && disabled) {
      run.issue({
        key: 'format-sticks-to-vorlage',
        sev: 'P2',
        title: 'Nach dem GoodNotes-Export bleibt das Papierformat unbemerkt auf „Wie meine GoodNotes-Vorlage“ – Hoch/Quer-Tasten sind danach gesperrt, auch für Bild/PDF',
        evidence: `format=${fmt}, Hochformat-Taste disabled=${disabled}`,
        repro: ['GoodNotes-Vorlage laden', 'Text schreiben', '„GoodNotes radierbar“ klicken', 'Dann „Bild“ oder „PDF“ exportieren → Seite hat Vorlagengröße; Querformat lässt sich nicht mehr wählen, bis man das Papierformat von Hand zurückstellt'],
        where: 'js/main.js:539 writeForTemplate() ruft update({ pageFormat: \'vorlage\' }) dauerhaft auf; js/main.js:358 sperrt die Orientierungstasten',
      });
      throw new Error('Format wird still auf „Vorlage“ gestellt und bleibt so');
    }
  }, { warn: true });

  // ------------------------------------------------------------ 7. Schreibschrift-Export
  await run.step('Schreibschrift: Vorschau + Bild + PDF', async () => {
    await run.tab('write');
    await page().locator('#set-format').selectOption('a4');
    await setWrite(run, { paper: 'liniert', color: 'weiss', orient: 'hoch', pen: 0.3, script: 'cursive' });
    await settleRender(page(), 500);
    const shot = await run.screenshot('schreibschrift-vorschau', { locator: page().locator('#pages canvas.page').first() });
    run.note(`Schreibschrift-Vorschau: ${shot}`);
    const dls = await run.collectDownloads(() => page().locator('#export-png').click(), { min: 1, timeout: 30000 });
    const r = checkPng(readFileSync(dls[0].path), { minInk: 100 });
    if (!r.ok) throw new Error(r.errors.join('; '));
    copyFileSync(dls[0].path, join(run.shotDir, 'schreiber-schreibschrift.png'));
    const d2 = await run.collectDownloads(() => page().locator('#export-pdf').click(), { min: 1, timeout: 30000 });
    const r2 = checkPdf(readFileSync(d2[0].path));
    if (!r2.ok) throw new Error(r2.errors.join('; '));
    [...dls, ...d2].forEach((d) => run.deleteDownload(d));
    await page().locator('#tab-write [data-script] button[data-v="print"]').click();
  }, { shot: true });

  await run.step('Mehrseitiger Text: Seitenzahl in Vorschau = Seiten in PDF', async () => {
    await run.tab('write');
    await page().locator('#text').fill(Array.from({ length: 12 }, () => GERMAN_PARAGRAPH).join('\n\n'));
    await settleRender(page(), 700);
    const info = await page().locator('#page-info').textContent();
    const pages = Number(info.match(/(\d+)\s+Seite/)[1]);
    expect(pages > 1, `erwartete mehrere Seiten, Anzeige: ${info}`);
    const dls = await run.collectDownloads(() => page().locator('#export-pdf').click(), { min: 1, timeout: 60000 });
    const r = checkPdf(readFileSync(dls[0].path), { pages });
    if (!r.ok) throw new Error(r.errors.join('; '));
    const d2 = await run.collectDownloads(() => page().locator('#export-png').click(), { min: pages, timeout: 90000 });
    expect(d2.length === pages, `${d2.length} PNG-Dateien statt ${pages}`);
    [...dls, ...d2].forEach((d) => run.deleteDownload(d));
    run.note(`Mehrseitig: ${pages} Seiten, PDF ${r.info.pages}`);
  });
}
