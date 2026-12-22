// Bot 4 – „Chaos-Bot“: absurde Eingaben, Doppelklicks, Fenstergrößen, kaputte Dateien, blockierter Speicher.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from '../lib/config.mjs';
import { expect, settleRender } from '../lib/harness.mjs';
import { buildFont } from '../lib/glyphs.mjs';
import { checkPng, checkPdf } from '../lib/validators.mjs';
import { goodnotesTemplate, BROKEN_GOODNOTES, BROKEN_FONT_JSON, GERMAN_PARAGRAPH } from '../lib/fixtures.mjs';

export const title = 'Chaos-Bot';

// Mock für das Teilen-Menü (iPad): nur aktiv, wenn sessionStorage.shareMode gesetzt ist.
const SHARE_MOCK = `
(() => {
  let mode; try { mode = sessionStorage.getItem('shareMode'); } catch (_) {}
  if (!mode) return;
  window.__shared = [];
  let calls = 0;
  navigator.canShare = () => true;
  navigator.share = async (d) => {
    calls++;
    if (mode === 'abort') throw new DOMException('abgebrochen', 'AbortError');
    if (mode === 'expired' && calls === 1) throw new DOMException('Tippen abgelaufen', 'NotAllowedError');
    window.__shared.push(...(d.files || []).map((f) => f.name + ':' + f.size));
  };
})();`;

// Von der App absichtlich per console.error + Meldung gemeldete Fehler (abgefangen) – nur für console, nie für uncaught Seitenfehler
const HANDLED = /brauchbar|Leg zuerst unter|Gib zuerst einen Text|Das ist keine|keine GoodNotes|Keine gültige ZIP|ZIP-Verzeichnis|keine Seite gefunden|JSON|nicht gelesen|Cannot convert|is not iterable|list\.forEach|Cannot read prop|ZIP-Kompression|varint|Unexpected|is not a function|undefined|null/;

async function mark(run) {
  return { n: run.downloads.length, m: run.mark() };
}

const LAX = new Set();

export default async function (run) {
  const page = () => run.page;
  run.ignoreErrors = /Leg zuerst unter|Gib zuerst einen Text/;
  await run.open({ initScripts: [SHARE_MOCK], permissions: ['clipboard-read', 'clipboard-write'] });
  await run.ready();
  await run.dismissOverlays();
  await run.step('Schrift einspielen (Seeding)', async () => {
    await run.seedFont(buildFont());
    await run.dismissOverlays();
  });

  const text = () => page().locator('#text');
  const setText = async (t) => {
    await run.tab('write');
    await text().fill(t);
    await settleRender(page(), 500);
  };
  const alive = async (label) => {
    await run.tab('timeline');
    await run.tab('write');
    const ok = await page().evaluate(() => document.querySelectorAll('.tab.active').length === 1 && !!document.getElementById('app-version').textContent);
    expect(ok, `${label}: App reagiert nicht mehr auf Reiterwechsel`);
  };

  // ---------------------------------------------------------------- Texteingaben
  await run.step('Leerer Text: Vorschau ok, Export mit Meldung', async () => {
    await setText('');
    expect((await page().locator('#pages canvas.page').count()) >= 1, 'keine Vorschau bei leerem Text');
    const d0 = run.downloads.length;
    await page().locator('#export-png').click();
    await run.waitToast(/Gib zuerst einen Text/);
    await page().locator('#export-pdf').click();
    await run.waitToast(/Gib zuerst einen Text/);
    expect(run.downloads.length === d0, 'leerer Text erzeugt eine Datei');
  });

  await run.step('Nur Leerzeichen / Zeilenumbrüche / Tabs', async () => {
    for (const t of ['     ', '\n\n\n\n\n', '\t\t\t', ' \n \n ', '\u00a0\u2003\u200b']) {
      await setText(t);
      await page().locator('#export-png').click();
      await sleep(200);
    }
    await alive('nur Leerzeichen');
  });

  await run.step('Emoji, RTL (Arabisch/Hebräisch), CJK, kombinierende Zeichen, Nullbreite', async () => {
    const t = 'Emoji 😀🎉👨‍👩‍👧‍👦 🇩🇪 ❤️ | RTL: مرحبا بالعالم · שלום עולם | 你好世界 こんにちは | e\u0301 a\u0308 \u200b\u200d\u202e Ende';
    await setText(t);
    const miss = await page().locator('#missing').isVisible();
    expect(miss, 'Hinweis auf fehlende Zeichen fehlt');
    const chips = await page().locator('#missing .chip').count();
    run.note(`Emoji/RTL-Text: ${chips} „fehlt“-Chips`);
    const dls = await run.collectDownloads(() => page().locator('#export-png').click(), { min: 1, timeout: 30000 });
    expect(dls.length >= 1, 'kein Export mit Emoji-Text');
    const r = checkPng(readFileSync(dls[0].path), { minInk: 20 });
    dls.forEach((d) => run.deleteDownload(d));
    expect(r.ok, r.errors.join('; '));
    // Chip anklicken mit exotischem Zeichen → Editor wählt Zeichen
    if (chips) {
      await page().locator('#missing .chip').first().click();
      await sleep(300);
      expect(await page().evaluate(() => document.getElementById('tab-font').classList.contains('active')), 'Chip führt nicht zu „Meine Schrift“');
      await run.tab('write');
    }
  }, { shot: true });

  await run.step('HTML/Skript im Text: wird als Text gezeigt, nicht ausgeführt (XSS)', async () => {
    const payload = `<script>window.__xss=1</script><img src=x onerror="window.__xss=2"><svg onload="window.__xss=3"><b onmouseover="window.__xss=4">fett</b>" onfocus="window.__xss=5" '><a href="javascript:window.__xss=6">x</a>`;
    await page().evaluate(() => { delete window.__xss; });
    await setText(payload);
    for (const [tab, ta, title] of [['timeline', '#timeline-text', '#timeline-title'], ['mindmap', '#mindmap-text', null], ['table', '#table-text', '#table-title']]) {
      await run.tab(tab);
      await page().locator(ta).fill(payload + '\n' + payload);
      if (title) await page().locator(title).fill(payload);
      await settleRender(page(), 400);
    }
    await run.tab('write');
    const res = await page().evaluate(() => ({
      xss: window.__xss,
      imgs: document.querySelectorAll('.missing img, #missing img, .missing script, #missing script, .missing svg, #missing svg').length,
      html: document.getElementById('missing').innerHTML.slice(0, 300),
    }));
    expect(res.xss === undefined, `XSS: window.__xss=${res.xss}`);
    expect(res.imgs === 0, `Eingeschleuste Elemente im Hinweis: ${res.html}`);
    // Vorlagenname als Angriffsfläche (Name steht in der Vorlagenliste)
    const name = '<img src=x onerror=window.__xss=7>.goodnotes';
    await run.loadTemplates({ name, mimeType: 'application/octet-stream', buffer: goodnotesTemplate() });
    await sleep(300);
    const x2 = await page().evaluate(() => ({ xss: window.__xss, imgs: document.querySelectorAll('#gn-list img, #tab-gn img[onerror]').length }));
    expect(x2.xss === undefined && x2.imgs === 0, `XSS über Dateinamen der Vorlage: ${JSON.stringify(x2)}`);
    await run.removeTemplates();
  });

  await run.step('20.000 Zeichen: Vorschau, Export PDF/PNG, UI-Freeze messen', async () => {
    const long = Array.from({ length: 60 }, (_, i) => `${i}. ${'Das ist ein längerer Satz mit Umlauten äöüß und Zahlen 12345, der immer weiter geht. '.repeat(4)}`).join('\n').slice(0, 20000);
    await run.tab('write');
    await page().evaluate(() => { window.__gap = 0; let last = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - last); last = n; }, 50); });
    const t0 = Date.now();
    await text().fill(long);
    await page().waitForFunction(() => /\d+ Seiten/.test(document.getElementById('page-info').textContent), null, { timeout: 90000 });
    const render = Date.now() - t0;
    const pages = Number((await page().locator('#page-info').textContent()).match(/(\d+)/)[1]);
    const gap = await page().evaluate(() => window.__gap);
    run.note(`20.000 Zeichen: ${pages} Seiten, Vorschau nach ${render} ms, längster UI-Stillstand ${Math.round(gap)} ms`);
    if (gap > 4000) run.issue({ key: 'freeze-long-text', sev: gap > 15000 ? 'P1' : 'P2', title: `Oberfläche friert bei langem Text ein (${Math.round(gap / 1000)} s)`, evidence: `20.000 Zeichen → ${pages} Seiten, längster Stillstand ${Math.round(gap)} ms (${run.device.label})`, repro: ['Reiter Schreiben', '20.000 Zeichen einfügen', 'Eingabe/Scrollen hängt'], where: 'js/main.js:renderWrite/showPages rendert alle Seiten synchron' });
    const t1 = Date.now();
    const dls = await run.collectDownloads(() => page().locator('#export-pdf').click(), { min: 1, timeout: 180000 });
    const r = checkPdf(readFileSync(dls[0].path), { pages });
    run.note(`PDF mit ${pages} Seiten in ${Date.now() - t1} ms, ${Math.round(dls[0].size / 1024)} KB`);
    dls.forEach((d) => run.deleteDownload(d));
    expect(r.ok, r.errors.join('; '));
    // PNG aller Seiten (viele große Canvas)
    const t2 = Date.now();
    const dp = await run.collectDownloads(() => page().locator('#export-png').click(), { min: pages, timeout: 240000, quiet: 4000 });
    run.note(`PNG ×${dp.length} in ${Date.now() - t2} ms`);
    dp.forEach((d) => run.deleteDownload(d));
    expect(dp.length === pages, `${dp.length} PNG-Dateien statt ${pages}`);
    await run.screenshot('langer-text', { quiet: true });
  }, { shot: true });

  await run.step('Ein einziges Riesenwort ohne Leerzeichen (5.000 Zeichen) + 3.000 Zeilenumbrüche', async () => {
    await setText('Donau'.repeat(1000));
    expect(await page().locator('#page-info').textContent().then((t) => /\d/.test(t)), 'keine Seitenanzahl');
    await setText('\n'.repeat(3000) + 'Ende');
    await alive('Riesenwort');
  });

  await run.step('Sonderzeichen-Mix: Markdown, LaTeX, Steuerzeichen, Backslashes', async () => {
    await setText('# Titel\n**fett** *kursiv* `code`\n\\( x^2 \\) $$a/b$$ \\frac{1}{2} \\sqrt{9}\n\0\x01\x07\x1b[31m rot \x7f\n\\\\ \\n %s %d ${x} {{y}} <%= z %> ../../etc/passwd');
    await alive('Sonderzeichen');
    await page().locator('#set-strip').click();
    await settleRender(page());
    await page().locator('#set-strip').click();
  });

  await run.step('Alle Regler auf Extremwerte (min/max/ungültig)', async () => {
    await run.tab('write');
    await run.expandAll();
    await setText(GERMAN_PARAGRAPH);
    const ranges = await page().locator('#tab-write input[type=range]').evaluateAll((rs) => rs.map((r) => ({ id: r.id, min: r.min, max: r.max })));
    for (const r of ranges) {
      for (const v of [r.min, r.max, '99999', '-5', 'abc']) {
        await page().locator(`#${r.id}`).evaluate((el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
      }
    }
    await settleRender(page(), 600);
    await alive('Extremwerte');
    // nach allen Extremen noch exportierbar?
    const dls = await run.collectDownloads(() => page().locator('#export-png').click(), { min: 1, timeout: 30000 });
    run.note(`Export nach Extremwerten: ${dls.length} Datei(en)`);
    dls.forEach((d) => run.deleteDownload(d));
  });

  // ---------------------------------------------------------------- #text= Vorbelegung
  const prefill = async (label, url, expectText, { expectAlive = true } = {}) => {
    const m = run.mark();
    await page().goto('about:blank'); // sonst wäre es nur ein Hash-Wechsel im selben Dokument (kein Neustart der App)
    await page().goto(new URL(url, run.base).href, { waitUntil: 'load' });
    await sleep(500);
    const alive = await page().evaluate(() => !!document.getElementById('app-version')?.textContent && document.querySelectorAll('.tab.active').length === 1);
    const val = await page().locator('#text').inputValue().catch(() => null);
    const errs = run.since(m);
    return { alive, val, errs, label };
  };
  await run.step('URL #text= mit Sonderzeichen (% & + <> Umlaute Emoji)', async () => {
    const cases = [
      ['kodiert', '/#text=Hallo%20W%C3%B6rld%20%26%20%25%20%2B%20%3Cb%3E', 'Hallo Wörld & % + <b>'],
      ['plus als Leerzeichen', '/#text=a+b+c', 'a b c'],
      ['Emoji', '/#text=%F0%9F%98%80%20ok', '😀 ok'],
      ['roh <script>', '/#text=<script>window.__xss=9</script>', '<script>window.__xss=9</script>'],
      ['leer', '/#text=', ''],
      ['?text=', '/?text=Frage%3F%20Antwort', 'Frage? Antwort'],
    ];
    const bad = [];
    for (const [label, url, want] of cases) {
      const r = await prefill(label, url, want);
      if (r.val !== want) bad.push(`${label}: „${r.val}“ statt „${want}“`);
      if (!r.alive || r.errs.length) bad.push(`${label}: ${r.errs[0] || 'App tot'}`);
      const xss = await page().evaluate(() => window.__xss);
      if (xss) bad.push(`${label}: XSS ausgeführt`);
      const url2 = page().url();
      if (/#text=|\?text=/.test(url2)) bad.push(`${label}: Text bleibt in der Adresszeile (${url2.slice(0, 60)})`);
    }
    if (bad.length) throw new Error(bad.join(' ‖ '));
  });

  await run.step('URL #text= mit ungültiger Kodierung (50% Rabatt, %E0%A4%A, einzelnes %)', async () => {
    const bad = [];
    for (const [label, url] of [['wörtliches %', '/#text=50% Rabatt auf alles'], ['abgeschnittenes UTF-8', '/#text=%E0%A4%A'], ['nur %', '/#text=%'], ['%ZZ', '/#text=100%ZZ']]) {
      const r = await prefill(label, url, null);
      // wie sieht die App aus? Reiter klickbar?
      const tabsWork = await page().evaluate(() => { document.querySelector('[data-tab="timeline"]').click(); return document.getElementById('tab-timeline').classList.contains('active'); }).catch(() => false);
      if (!r.alive || !tabsWork || r.errs.length) bad.push(`${label}: ${!tabsWork ? 'Reiter tot, ' : ''}${r.errs[0] || (r.alive ? '' : 'App nicht initialisiert')}`.slice(0, 220));
    }
    if (bad.length) {
      run.issue({
        key: 'hash-text-uri-malformed',
        sev: 'P0',
        title: 'Link mit ungültig kodiertem Text (#text=50% Rabatt …) legt die ganze App lahm',
        evidence: bad.join(' ‖ '),
        repro: ['App im Browser öffnen: http://localhost:4200/#text=50% Rabatt auf alles', 'Seite lädt, aber Reiter/Knöpfe reagieren nicht, Vorschau fehlt (Skriptfehler „URIError: URI malformed“)', 'Auch bei dauerhaft gespeichertem Zustand: dieselbe Seite bleibt tot, solange der Link benutzt wird'],
        where: 'js/main.js:249 – readIncomingText() ruft decodeURIComponent() ohne try/catch auf; die Ausnahme bricht init() ab, bevor Reiter-Klicks (main.js:180), Export-Buttons (main.js:206) und der Editor registriert werden. Dasselbe gilt für ?text= nicht, hier ist URLSearchParams tolerant.',
      });
      throw new Error(bad.join(' ‖ '));
    }
  }, { shot: true });

  await run.step('URL: sehr langer #text= (60.000 Zeichen)', async () => {
    const r = await prefill('lang', '/#text=' + encodeURIComponent('Lang '.repeat(12000)), null);
    expect(r.alive && !r.errs.length, `Fehler: ${r.errs[0] || 'App tot'}`);
    expect(r.val && r.val.length >= 59000, `Text gekürzt auf ${r.val && r.val.length}`);
  });
  // Den 60.000-Zeichen-Text nicht in den folgenden Schritten mitschleppen (sonst blockiert jedes Rendern die Oberfläche)
  await page().evaluate(() => localStorage.setItem('handschrift.text', 'Kurz'));
  await page().goto(run.base, { waitUntil: 'load' });
  await run.ready();

  // ---------------------------------------------------------------- Reiterwechsel, Doppelklicks, Fenstergröße
  await run.step('300× schneller Reiterwechsel + Tippen dazwischen', async () => {
    const tabs = ['write', 'timeline', 'mindmap', 'table', 'font', 'gn'];
    await page().evaluate((tabs) => {
      for (let i = 0; i < 300; i++) document.querySelector(`[data-tab="${tabs[(i * 7 + 3) % tabs.length]}"]`).click();
    }, tabs);
    await sleep(600);
    await page().evaluate(() => { document.querySelector('[data-tab="write"]').click(); });
    for (let i = 0; i < 40; i++) {
      await page().locator(`[data-tab="${tabs[i % tabs.length]}"]`).click({ noWaitAfter: true, timeout: 3000 });
      if (i % 5 === 0 && (await page().locator('#tab-write').isVisible())) await text().type('x', { delay: 0 }).catch(() => {});
    }
    await sleep(500);
    const act = await page().evaluate(() => ({ tabs: document.querySelectorAll('.tab.active').length, btns: document.querySelectorAll('.tabs button.active').length }));
    expect(act.tabs === 1 && act.btns === 1, `Aktive Reiter: ${act.tabs}, aktive Reiter-Schalter: ${act.btns}`);
  });

  await run.step('Doppelklick auf Exportknöpfe (Bild, PDF, Nur Schrift) + alle vier in Serie', async () => {
    await setText(GERMAN_PARAGRAPH);
    const before = run.downloads.length;
    for (const sel of ['#export-png', '#export-pdf', '#export-cut']) {
      await run.collectDownloads(() => page().locator(sel).dblclick(), { min: 1, timeout: 30000, quiet: 1500 });
    }
    // schnelle Serie ohne Warten
    await page().evaluate(() => { for (const id of ['export-png', 'export-pdf', 'export-cut', 'export-png']) document.getElementById(id).click(); });
    await sleep(6000);
    const files = run.downloads.slice(before);
    run.note(`Doppelklick/Serie: ${files.length} Dateien (${files.map((f) => f.name.replace(/\d{12}/, '…')).join(', ').slice(0, 200)})`);
    const bad = [];
    for (const d of files) {
      const buf = readFileSync(d.path);
      const r = /\.pdf$/.test(d.name) ? checkPdf(buf) : checkPng(buf, { transparent: /Schrift/.test(d.name) });
      if (!r.ok) bad.push(`${d.name}: ${r.errors.join(';')}`);
      run.deleteDownload(d);
    }
    expect(!bad.length, bad.join(' ‖ '));
    expect(files.length >= 3, `nur ${files.length} Dateien nach 3 Doppelklicks + Serie`);
    expect((await page().locator('#share-ready').count()) === 0, 'Teilen-Knopf bleibt hängen');
  });

  await run.step('Fenstergröße mitten im Rendern ändern (1366 ⇄ 390 ⇄ 1024 ⇄ 240 ⇄ 1920)', async () => {
    await setText(Array.from({ length: 6 }, () => GERMAN_PARAGRAPH).join('\n\n'));
    const sizes = [[1366, 900], [390, 844], [1024, 768], [240, 320], [1920, 1080], [320, 480], [768, 1024], [200, 200], [1366, 900]];
    for (let i = 0; i < 3; i++) {
      for (const [w, h] of sizes) {
        await page().setViewportSize({ width: w, height: h });
        await text().evaluate((t, n) => { t.value += n; t.dispatchEvent(new Event('input', { bubbles: true })); }, '.').catch(() => {});
        await sleep(60);
      }
    }
    await page().setViewportSize(run.device.viewport);
    await settleRender(page(), 900);
    const info = await page().evaluate(() => { const c = document.querySelector('#pages canvas.page'); return { n: document.querySelectorAll('#pages canvas.page').length, w: c && c.getBoundingClientRect().width, cw: document.getElementById('pages').clientWidth }; });
    expect(info.n >= 1 && info.w <= info.cw + 2, `Vorschau nach Größenwechsel: ${JSON.stringify(info)}`);
  });

  // ---------------------------------------------------------------- Teilen-Menü (iPad)
  await run.step('Teilen-Menü: Erfolg, abgebrochen, abgelaufen („Tippen abgelaufen“ → Teilen-Knopf)', async () => {
    const results = [];
    for (const mode of ['ok', 'abort', 'expired']) {
      await page().evaluate((m) => sessionStorage.setItem('shareMode', m), mode);
      await page().reload({ waitUntil: 'load' });
      await run.ready();
      await setText(GERMAN_PARAGRAPH);
      const dl0 = run.downloads.length;
      await page().locator('#export-png').click();
      await sleep(1500);
      const shared = await page().evaluate(() => window.__shared);
      const btn = await page().locator('#share-ready').count();
      if (mode === 'ok') expect(shared.length === 1 && run.downloads.length === dl0, `Teilen-Menü nicht genutzt: ${JSON.stringify(shared)}, Downloads +${run.downloads.length - dl0}`);
      if (mode === 'abort') expect(!shared.length && run.downloads.length === dl0 && btn === 0, 'Abbrechen löst trotzdem Download/Knopf aus');
      if (mode === 'expired') {
        expect(btn === 1, 'Nach NotAllowedError erscheint kein „sichern/teilen“-Knopf');
        await page().locator('#share-ready').click();
        await sleep(500);
        const s2 = await page().evaluate(() => window.__shared);
        expect(s2.length === 1, 'Knopf teilt die Datei nicht');
      }
      results.push(mode);
    }
    await page().evaluate(() => sessionStorage.removeItem('shareMode'));
    await page().reload({ waitUntil: 'load' });
    await run.ready();
  });

  // ---------------------------------------------------------------- kaputte Dateien
  await run.step('Schrift laden: kaputte/seltsame JSON-Dateien → ablehnen (alte Schrift bleibt) oder nur brauchbare Buchstaben übernehmen', async () => {
    // Ablehnung mit Meldung („Das ist keine Handschrift-Datei.“, „keine brauchbaren Buchstaben“) ist gewollt und kein Fehler,
    // solange die vorhandene Schrift unverändert bleibt und die App danach normal weiterläuft.
    const bad = [];
    const seed = buildFont({ variants: 2, cursive: false, chars: [...'abcdefghij'] });
    const ACCEPT = new Set(['cursive-null.json']); // enthält eine brauchbare Variante → darf übernommen werden
    let rejected = 0;
    for (const [name, content] of Object.entries(BROKEN_FONT_JSON)) {
      for (const replace of [true, false]) {
        await run.seedFont(seed);
        run.dialogPolicy = () => replace; // confirm(): Ersetzen = OK, Zusammenführen = Abbrechen
        const m = run.mark();
        await run.tab('font');
        await page().locator('#font-import').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) });
        await sleep(600);
        const toast = (await run.toastText()) || { text: '' };
        const font = await run.idbGet('font');
        const okShape = font && typeof font.glyphs === 'object' && font.glyphs !== null && !Array.isArray(font.glyphs);
        const errs = run.since(m, null, HANDLED);
        const unchanged = okShape && JSON.stringify(font.glyphs) === JSON.stringify(seed.glyphs);
        // Nach dem Import: Vorschau + Neuladen müssen noch gehen
        await run.tab('write');
        const preview = await page().locator('#pages canvas.page').count();
        await page().reload({ waitUntil: 'load' });
        const booted = await run.ready().then(() => true).catch(() => false);
        const after = await run.idbGet('font');
        const status = [];
        if (!okShape) status.push(`gespeicherte Schrift defekt (${JSON.stringify(font).slice(0, 60)})`);
        else if (!ACCEPT.has(name)) {
          if (!unchanged) status.push(`alte Schrift wurde verändert (Meldung: „${toast.text}“)`);
          else if (!/keine Handschrift|keine brauchbaren|nicht/i.test(toast.text)) status.push(`Ablehnung ohne verständliche Meldung („${toast.text}“)`);
          else rejected++;
        }
        if (!preview) status.push('Vorschau leer nach Import');
        if (!booted) status.push('App startet nach Neuladen nicht mehr');
        const pageErr = errs.filter((e) => /^Seitenfehler/.test(e));
        if (pageErr.length) status.push(pageErr[0].slice(0, 140));
        if (!after || typeof after.glyphs !== 'object' || after.glyphs === null) status.push('Schrift nach Neuladen weg/defekt');
        if (status.length) bad.push(`${name} [${replace ? 'ersetzen' : 'zusammenführen'}]: ${status.join(', ')}`);
      }
    }
    run.dialogPolicy = () => true;
    run.note(`Schrift laden: ${rejected} von ${Object.keys(BROKEN_FONT_JSON).length * 2 - 2} Fehl-Importen mit Meldung abgelehnt, alte Schrift jeweils unverändert`);
    if (bad.length) {
      run.issue({
        key: 'font-import-corrupt',
        sev: 'P0',
        title: 'Eine kaputte „Schrift laden“-Datei kann die gespeicherte Schrift zerstören / die App lahmlegen (Datenverlust)',
        evidence: bad.slice(0, 6).join(' ‖ ') + (bad.length > 6 ? ` … (+${bad.length - 6})` : ''),
        repro: ['Meine Schrift → „Schrift laden“', 'Datei wählen, deren Inhalt z. B. {"version":1,"glyphs":null} ist (oder glyphs:"abc", oder Varianten mit kaputten Strichen)', '„Vorhandene Buchstaben ersetzen?“ mit OK bestätigen → die Buchstaben sind weg oder die App startet nicht mehr'],
        where: 'js/main.js importFont() / js/fontcheck.js cleanFont()',
      });
      throw new Error(`${bad.length} Problemfälle: ${bad.slice(0, 3).join(' ‖ ')}`);
    }
  }, { ignoreConsole: HANDLED });

  await run.step('GoodNotes-Vorlagen laden: kaputte Dateien → Fehlermeldung, kein Eintrag in der Liste, gültige Vorlagen bleiben', async () => {
    await run.seedFont(buildFont({ variants: 1, cursive: false, chars: [...'abcdefghij'] }));
    await run.removeTemplates();
    const bad = [];
    for (const [name, buf] of Object.entries(BROKEN_GOODNOTES)) {
      const m = run.mark();
      await run.tab('gn');
      const n0 = await run.templateCount();
      await page().locator('#gn-template').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: buf });
      await sleep(600);
      const n1 = await run.templateCount();
      const t = await run.toastText();
      const errs = run.since(m, null, HANDLED);
      const problems = [];
      if (n1 > n0 && LAX.has(name)) {
        run.issue({ key: 'template-lax-validation', sev: 'P2', title: 'Vorlagen-Prüfung ist zu lasch: Eine „.goodnotes“-Datei ohne Seiten-Datei und mit Müll in index.events.pb wird als Vorlage akzeptiert und gespeichert', evidence: `${name} → erscheint in der Vorlagenliste`, repro: ['GoodNotes-Reiter → Vorlage hinzufügen', 'ZIP wählen, dessen index.notes.pb auf eine nicht vorhandene Seite zeigt', 'Statt Fehlermeldung erscheint sie in der Liste; erst GoodNotes lehnt später den Export ab'], where: 'js/goodnotes.js analyzeTemplate (fehlende Seite wird still durch leere Daten ersetzt)' });
        await page().locator('#gn-list .gn-item .gn-del').last().click();
        await sleep(200);
        continue;
      }
      if (n1 > n0) problems.push('kaputte Vorlage steht in der Liste');
      if (!t || !/./.test(t.text)) problems.push('keine Fehlermeldung');
      if (errs.length) problems.push(errs[0].slice(0, 120));
      if (problems.length) bad.push(`${name}: ${problems.join(', ')}`);
    }
    // Mehrere Dateien auf einmal, eine davon kaputt: die guten kommen an, die kaputte nicht
    const n0 = await run.templateCount();
    await page().locator('#gn-template').setInputFiles([
      { name: 'Gut-1.goodnotes', mimeType: 'application/octet-stream', buffer: goodnotesTemplate() },
      { name: 'kaputt.goodnotes', mimeType: 'application/octet-stream', buffer: BROKEN_GOODNOTES['zufallsbytes.goodnotes'] },
      { name: 'Gut-2.goodnotes', mimeType: 'application/octet-stream', buffer: goodnotesTemplate({ wPt: 419.53, hPt: 595.28 }) },
    ]);
    await sleep(1200);
    const n1 = await run.templateCount();
    if (n1 - n0 !== 2) bad.push(`3 Dateien (1 kaputt) ergaben ${n1 - n0} neue Einträge statt 2`);
    // Export mit gültiger Vorlage klappt weiterhin
    await run.tab('write');
    await text().fill('Test');
    const dls = await run.collectDownloads(() => page().locator('#export-gn').click(), { min: 1, timeout: 20000 });
    if (!dls.length) bad.push('Export nach kaputter Datei nicht mehr möglich');
    dls.forEach((d) => run.deleteDownload(d));
    await run.removeTemplates();
    if (bad.length) throw new Error(bad.join(' ‖ '));
  }, { ignoreConsole: HANDLED });

  await run.step('Schreibblatt laden: kaputte .goodnotes-Dateien → lesbare Meldung', async () => {
    await run.tab('font');
    const bad = [];
    for (const [name, buf] of Object.entries(BROKEN_GOODNOTES)) {
      const m = run.mark();
      await page().locator('.sheet-panel input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: buf });
      await sleep(600);
      const res = await page().locator('.sheet-result').textContent();
      const errs = run.since(m, null, HANDLED);
      if (!/konnte nicht gelesen|Keine Buchstaben|keine/i.test(res)) bad.push(`${name}: Ergebnis „${res.trim().slice(0, 80)}“`);
      if (errs.length) bad.push(`${name}: ${errs[0].slice(0, 100)}`);
    }
    if (bad.length) throw new Error(bad.join(' ‖ '));
  }, { ignoreConsole: HANDLED });

  await run.step('Beschädigter Speicher (IndexedDB): Schrift/Einstellungen/Vorlage kaputt → App startet trotzdem', async () => {
    const bad = [];
    const cases = {
      'settings = Text': { settings: 'kaputt' },
      'settings mit Unsinn': { settings: { paper: 'xyz', paperColor: 'rosa', pageFormat: 'a99', penWidth: 'abc', size: null, margin: 1e9, seed: 'x', script: 5, timelinePaper: null } },
      'font = Zahl': { font: 42 },
      'font ohne glyphs': { font: { version: 1 } },
      'Glyphen kaputt': { font: { version: 1, glyphs: { a: [{ s: 'x' }], b: 'y', c: [null] } } },
      'Vorlage kaputt (alt)': { gnTemplate: { name: 'x.goodnotes', buffer: new Uint8Array([1, 2, 3]).buffer } },
      'Vorlagenliste kaputt': { gnTemplate: { version: 2, items: [{ id: 'x', name: 'x', kind: 'kariert', isDefault: true, buffer: new Uint8Array([1, 2, 3]).buffer }, null, 'text', 5, { id: 'y' }] } },
    };
    for (const [label, kv] of Object.entries(cases)) {
      await page().goto(run.base, { waitUntil: 'load' });
      await run.ready().catch(() => {});
      for (const k of ['font', 'settings', 'gnTemplate']) await run.idbSet(k, null).catch(() => {});
      for (const [k, v] of Object.entries(kv)) await run.idbSet(k, v);
      const m = run.mark();
      await page().reload({ waitUntil: 'load' });
      const booted = await run.ready().then(() => true).catch(() => false);
      await sleep(400);
      const tabsWork = booted && (await page().evaluate(() => { document.querySelector('[data-tab="mindmap"]').click(); return document.getElementById('tab-mindmap').classList.contains('active'); }).catch(() => false));
      const errs = run.since(m, /Vorlage konnte nicht|Speicher nicht/);
      if (!booted || !tabsWork || errs.length) bad.push(`${label}: ${!booted ? 'App startet nicht' : !tabsWork ? 'Reiter tot' : errs[0].slice(0, 140)}`);
    }
    for (const k of ['font', 'settings', 'gnTemplate']) await run.idbSet(k, null).catch(() => {});
    if (bad.length) {
      run.issue({ key: 'idb-corrupt-boot', sev: 'P1', title: 'Beschädigte gespeicherte Daten (IndexedDB) verhindern den Start der App', evidence: bad.join(' ‖ '), repro: ['Gespeicherte Einstellungen/Schrift beschädigen (z. B. durch Fehler in einem Update oder kaputten Import)', 'App neu laden → Vorschau/Reiter reagieren nicht, Nutzer kann sich nicht selbst helfen'], where: 'js/main.js:131–143 (init: Werte aus IndexedDB werden ungeprüft übernommen), js/main.js:418 render() ohne try/catch' });
      throw new Error(bad.join(' ‖ '));
    }
  });

  await run.step('„Alles löschen“: Abbrechen behält die Schrift, Bestätigen leert sauber', async () => {
    await run.seedFont(buildFont({ variants: 1, cursive: false, chars: [...'abcdefghij'] }));
    await run.tab('font');
    run.dialogPolicy = () => false;
    await page().locator('#font-reset').click();
    await sleep(300);
    expect(Object.keys((await run.idbGet('font')).glyphs).length === 10, 'Schrift trotz „Abbrechen“ verändert');
    run.dialogPolicy = () => true;
    await page().locator('#font-reset').click();
    await sleep(400);
    expect(Object.keys((await run.idbGet('font')).glyphs).length === 0, 'Schrift nach Bestätigen nicht gelöscht');
    await run.tab('write');
    await sleep(300);
    expect(await page().locator('#missing').isVisible(), 'Hinweis „noch keine Buchstaben“ fehlt nach Löschen');
  });

  await run.step('Speicher blockiert (IndexedDB nicht verfügbar, z. B. privater Modus): kein Neuladen-Schleife, Zeichnen + Speichern geht im Arbeitsspeicher', async () => {
    const cloudRow = { font: buildFont({ variants: 1, cursive: false, chars: [...'abc'] }), settings: null, template: null, updated_at: '2020-01-01T00:00:00Z' };
    const blockIdb = () => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); }, configurable: true });
    const ctx = await run.browser.newContext({ viewport: run.device.viewport, deviceScaleFactor: run.device.deviceScaleFactor, hasTouch: run.device.hasTouch, isMobile: run.device.isMobile });
    const { signedIn } = await import('../../login-helper.mjs');
    await signedIn(ctx, 'bot@example.com');
    await ctx.addInitScript(blockIdb);
    const p2 = await ctx.newPage();
    run.attach(p2);
    const old = run.page;
    run.page = p2;
    let navs = 0;
    p2.on('framenavigated', (f) => { if (f === p2.mainFrame()) navs++; });
    // Fall A: Konto hat schon Daten in der Cloud (typisch: zweites Gerät mit gesperrtem Speicher)
    await p2.addInitScript((row) => { try { if (!localStorage.getItem('fake.db')) localStorage.setItem('fake.db', JSON.stringify({ 'u-bot@example.com': row })); } catch (_) {} }, cloudRow);
    await p2.goto(run.base, { waitUntil: 'load' });
    await sleep(5000);
    const loop = navs;
    let loopMsg = '';
    if (loop > 3) {
      run.issue({
        key: 'idb-blocked-reload-loop',
        sev: 'P0',
        title: 'Endlose Neuladeschleife, wenn der Speicher blockiert ist (IndexedDB gesperrt) und im Konto schon Daten liegen',
        evidence: `${loop} Seitenladungen in 5 s (${run.device.label}); die App ist nicht bedienbar`,
        repro: ['Browser mit gesperrtem Website-Speicher (z. B. Firefox ohne Cookies/Speicher) → IndexedDB wirft SecurityError', 'Anmelden mit einem Konto, in dem schon eine Schrift liegt', 'Die Seite lädt in Dauerschleife neu'],
        where: 'js/cloud.js:226–233 writeLocalAndReload() lädt nach „Cloud übernehmen“ neu; js/store.js:21 hält die Sync-Buchführung (meta.userId/lastSyncedAt) nur im Arbeitsspeicher, der beim Neuladen verloren geht → jede Seite sieht wieder „erster Login ohne lokale Schrift“ → adoptCloud (cloud.js:312–329) → wieder Neuladen',
      });
      loopMsg = `Neuladeschleife: ${loop} Navigationen in 5 s`;
    }
    await ctx.close();
    // Fall B: nichts in der Cloud – Zeichnen und Speichern muss im Arbeitsspeicher klappen
    const ctxB = await run.browser.newContext({ viewport: run.device.viewport, deviceScaleFactor: run.device.deviceScaleFactor, hasTouch: run.device.hasTouch, isMobile: run.device.isMobile });
    await signedIn(ctxB, 'bot@example.com');
    await ctxB.addInitScript(blockIdb);
    const pB = await ctxB.newPage();
    run.attach(pB);
    run.page = pB;
    await pB.goto(run.base, { waitUntil: 'load' });
    await run.ready();
    const { drawAndSave } = await import('../lib/draw.mjs');
    await run.tab('font');
    const m = run.mark();
    await drawAndSave(pB, 'a', 0, 'print');
    await sleep(500);
    const variants = await pB.locator('#charset .char.partial, #charset .char.done').count(); // nach dem Speichern geht es gleich zum nächsten Zeichen
    const errs = run.since(m, /Speicher nicht verfügbar/);
    await ctxB.close();
    run.page = old;
    if (loopMsg) throw new Error(loopMsg + (variants ? '; Zeichnen im Arbeitsspeicher geht (ohne Cloud-Daten)' : '; Zeichnen im Arbeitsspeicher geht NICHT'));
    if (!variants || errs.length) {
      run.issue({ key: 'idb-blocked-save', sev: 'P1', title: 'Ohne IndexedDB wirkt „Speichern ✓“ wie kaputt: keine Rückmeldung, Variante erscheint nicht', evidence: `Varianten sichtbar: ${variants}; Fehler: ${errs[0] || '–'}`, repro: ['Seite mit blockiertem Speicher öffnen', 'Meine Schrift → Zeichen zeichnen → „Speichern ✓“'], where: 'js/editor.js saveVariant, js/store.js' });
      throw new Error(`Variante nicht sichtbar (${variants}); ${errs[0] || ''}`);
    }
  }, { ignoreErrors: /Speicher nicht verfügbar/, ignoreConsole: /Speicher nicht verfügbar/ });
}
