// Bot 5 – „Offline-Bot“: einmal laden, Netz weg (context.setOffline + Server abgeschaltet), neu laden –
// die App muss aus dem Service Worker starten und die Kernfunktionen müssen gehen.
// Der Service Worker wird von der App nur auf https: registriert (js/main.js) – daher läuft dieser Bot über einen
// HTTPS-Spiegel des Dev-Servers mit selbstsigniertem Zertifikat.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, REPO_ROOT } from '../lib/config.mjs';
import { expect, settleRender, chromium } from '../lib/harness.mjs';
import { buildFont } from '../lib/glyphs.mjs';
import { checkPng, checkPdf } from '../lib/validators.mjs';
import { startHttpsProxy } from '../lib/server.mjs';
import { GERMAN_PARAGRAPH } from '../lib/fixtures.mjs';

export const title = 'Offline-Bot';

export default async function (run) {
  const page = () => run.page;

  // ---------------------------------------------------------------- statische Prüfung (ohne Browser)
  await run.step('Service-Worker-Liste (SHELL) deckt alle JS-Module, CSS, Icons ab; Versionen passen', async () => {
    const sw = readFileSync(join(REPO_ROOT, 'sw.js'), 'utf8');
    const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
    const missing = [];
    for (const f of readdirSync(join(REPO_ROOT, 'js')).filter((f) => f.endsWith('.js'))) if (!shell.includes(`js/${f}`)) missing.push(`js/${f}`);
    // Alle importierten Module + im HTML referenzierte Dateien
    const html = readFileSync(join(REPO_ROOT, 'index.html'), 'utf8');
    for (const m of html.matchAll(/(?:src|href)="([^":#]+\.(?:js|css|svg|png|webmanifest))"/g)) if (!shell.includes(m[1])) missing.push(m[1]);
    if (!shell.includes('') && !shell.includes('index.html')) missing.push('index.html');
    const imports = new Set();
    for (const f of readdirSync(join(REPO_ROOT, 'js')).filter((f) => f.endsWith('.js'))) {
      for (const m of readFileSync(join(REPO_ROOT, 'js', f), 'utf8').matchAll(/from '\.\/([\w.-]+\.js)'/g)) imports.add(`js/${m[1]}`);
    }
    for (const i of imports) if (!shell.includes(i)) missing.push(i);
    const swV = sw.match(/const VERSION = 'v(\d+)'/)[1];
    const appV = readFileSync(join(REPO_ROOT, 'js/main.js'), 'utf8').match(/const APP_VERSION = (\d+)/)[1];
    const errs = [];
    if (missing.length) errs.push(`nicht im Offline-Cache (sw.js SHELL): ${[...new Set(missing)].join(', ')}`);
    if (swV !== appV) errs.push(`sw.js VERSION v${swV} ≠ APP_VERSION ${appV} in js/main.js`);
    for (const f of shell) {
      try {
        readFileSync(join(REPO_ROOT, f || 'index.html'));
      } catch {
        errs.push(`SHELL verweist auf fehlende Datei ${f}`);
      }
    }
    if (errs.length) {
      run.issue({ key: 'sw-shell', sev: 'P1', title: 'Offline-Cache unvollständig oder Versionen nicht synchron', evidence: errs.join(' ‖ '), repro: ['sw.js öffnen, Liste SHELL mit js/*.js vergleichen', 'Gerät offline stellen und App neu laden – fehlende Module → leere/kaputte App'], where: 'sw.js:7–29 (SHELL) / sw.js:5 (VERSION) vs. js/main.js APP_VERSION' });
      throw new Error(errs.join(' ‖ '));
    }
  });

  // Eigener HTTPS-Spiegel pro Lauf (der Bot schaltet ihn ab, das darf andere Geräte-Läufe nicht stören)
  let https;
  try {
    https = await startHttpsProxy(run.base);
  } catch (e) {
    run.steps.push({ bot: run.bot, device: run.deviceKey, step: 'HTTPS-Spiegel für Service Worker', status: '❌', error: `kein HTTPS-Spiegel (openssl fehlt?): ${e.message}`, shot: null, ms: 0 });
    return;
  }
  // Eigener Browser, der unser selbstsigniertes Zertifikat (per SPKI-Hash) wie ein gültiges behandelt –
  // sonst verweigert Chromium die Service-Worker-Registrierung („SSL certificate error“).
  const ownBrowser = await chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${https.spki}`] });
  run.browser = ownBrowser;
  run.cleanup = () => { https.stop(); ownBrowser.close().catch(() => {}); };
  run.base = https.base;
  // Fake-Supabase (signedIn) wird nur geliefert, solange wir „online“ sind; offline bricht der CDN-Zugriff ab wie im echten Leben.
  let netDown = false;
  const CDN = /cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/;
  const hookCdn = () => run.context.route(CDN, (r) => (netDown ? r.abort('internetdisconnected') : r.fallback()));

  await run.step('Erster Besuch (online): Service Worker wird registriert und füllt den Cache', async () => {
    await run.open();
    await hookCdn();
    await run.ready();
    await run.dismissOverlays();
    const reg = await page().evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { err: 'kein serviceWorker' };
      const r = await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), 12000))]);
      return r ? { scope: r.scope, active: !!r.active } : { err: 'Service Worker wurde nicht aktiv' };
    });
    expect(!reg.err && reg.active, reg.err || 'Service Worker nicht aktiv');
    // Cache gefüllt?
    await page().waitForFunction(async () => {
      const keys = await caches.keys();
      if (!keys.length) return false;
      const c = await caches.open(keys[0]);
      return (await c.keys()).length >= 20;
    }, null, { timeout: 15000 });
    const info = await page().evaluate(async () => {
      const keys = await caches.keys();
      const c = await caches.open(keys[0]);
      return { keys, n: (await c.keys()).length };
    });
    run.note(`Cache ${info.keys.join(',')}: ${info.n} Einträge`);
  });

  await run.step('Schrift + Text vorbereiten, einmal neu laden (online, vom Service Worker kontrolliert)', async () => {
    await run.seedFont(buildFont({ variants: 2, cursive: true }));
    await run.tab('write');
    await page().locator('#text').fill(GERMAN_PARAGRAPH);
    await sleep(300);
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    const ctrl = await page().evaluate(() => !!navigator.serviceWorker.controller);
    expect(ctrl, 'Seite wird nach dem Neuladen nicht vom Service Worker kontrolliert');
  });

  await run.step('Export-Dauer: Bild, PDF und „Nur Schrift“ (Leistung)', async () => {
    await settleRender(page(), 600);
    const times = {};
    for (const [k, sel] of [['Bild', '#export-png'], ['PDF', '#export-pdf'], ['Nur Schrift', '#export-cut']]) {
      const t = Date.now();
      const dls = await run.collectDownloads(() => page().locator(sel).click(), { min: 1, timeout: 60000, quiet: 100 });
      times[k] = Date.now() - t;
      dls.forEach((d) => run.deleteDownload(d));
    }
    run.note(`Export-Dauer (ms, inkl. 100 ms Wartezeit): ${JSON.stringify(times)}`);
    if (times['Nur Schrift'] > 4000 && times['Nur Schrift'] > times['Bild'] * 2.5) {
      run.issue({ key: 'perf-cutout', sev: 'P2', title: `„Nur Schrift“-Export ist auffallend langsam (${(times['Nur Schrift'] / 1000).toFixed(1)} s statt ${(times['Bild'] / 1000).toFixed(1)} s für das ganze Bild)`, evidence: JSON.stringify(times) + ` (${run.device.label}, Headless-Chromium ohne GPU)`, repro: ['Schrift anlegen, Text im Reiter Schreiben', '„Nur Schrift“ klicken – die Oberfläche steht mehrere Sekunden still'], where: 'js/main.js:504–524 exportCutout() (zeichnet mit 10 px/mm in eine auf die Schrift zugeschnittene Leinwand; deutlich langsamer als exportPng mit 8 px/mm auf der ganzen Seite)' });
    }
  }, { warn: true });

  await run.step('Offline (context.setOffline): Neuladen → App öffnet aus dem Cache', async () => {
    netDown = true;
    await run.context.setOffline(true);
    await page().reload({ waitUntil: 'load', timeout: 20000 });
    await run.ready();
    await page().waitForSelector('#offline-banner:not([hidden])', { timeout: 8000 }).catch(() => { throw new Error('Kein „Offline“-Hinweisband, obwohl das Netz weg ist'); });
    const title = await page().title();
    expect(/Handschrift/.test(title), `Titel „${title}“`);
    expect(await page().locator('.tabs button').count() === 7, 'Reiter fehlen');
    const ok = await page().evaluate(() => getComputedStyle(document.querySelector('.topbar')).position === 'sticky');
    expect(ok, 'CSS nicht geladen (Topbar nicht sticky)');
    const txt = await page().locator('#text').inputValue();
    expect(txt === GERMAN_PARAGRAPH, 'Text ging beim Offline-Neuladen verloren');
    // Gegenprobe: Das Netz ist wirklich weg (unbekannte Datei lässt sich nicht laden), die App-Dateien aber schon
    const probe = await page().evaluate(async () => ({
      nope: await fetch('/__gibt-es-nicht-' + Date.now(), { cache: 'no-store' }).then(() => 'geladen', () => 'fehler'),
      main: await fetch('/js/main.js').then((r) => r.ok, () => false),
    }));
    expect(probe.nope === 'fehler' && probe.main === true, `Offline-Gegenprobe: ${JSON.stringify(probe)}`);
  }, { shot: true, ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR|__gibt-es-nicht/ });

  await run.step('Offline: Reiter, Vorschau, Schrift aus IndexedDB, Bild/PDF-Export', async () => {
    await settleRender(page(), 600);
    expect((await page().locator('#pages canvas.page').count()) >= 1, 'keine Vorschau');
    const dls = await run.collectDownloads(() => page().locator('#export-png').click(), { min: 1, timeout: 30000 });
    const r = checkPng(readFileSync(dls[0].path), { minInk: 100 });
    dls.forEach((d) => run.deleteDownload(d));
    expect(r.ok, r.errors.join('; '));
    const d2 = await run.collectDownloads(() => page().locator('#export-pdf').click(), { min: 1, timeout: 30000 });
    const r2 = checkPdf(readFileSync(d2[0].path));
    d2.forEach((d) => run.deleteDownload(d));
    expect(r2.ok, r2.errors.join('; '));
    for (const t of ['timeline', 'mindmap', 'table', 'font', 'gn', 'write']) {
      await run.tab(t);
      if (['timeline', 'mindmap', 'table'].includes(t)) {
        await settleRender(page(), 300);
        expect((await page().locator(`#tab-${t} canvas.page`).count()) >= 1, `${t}: keine Vorschau offline`);
      }
    }
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR/ });

  await run.step('Offline: neue Variante zeichnen und speichern (IndexedDB)', async () => {
    const { drawAndSave } = await import('../lib/draw.mjs');
    await run.tab('font');
    const before = (await run.idbGet('font')).glyphs.a.length;
    await page().locator('#charset .char').first().click();
    await drawAndSave(page(), 'a', 7, 'print');
    await sleep(400);
    const after = (await run.idbGet('font')).glyphs.a.length;
    expect(after === before + 1, `Variante nicht gespeichert (${before} → ${after})`);
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR/ });

  await run.step('Offline: Deep-Links (/index.html, ?x=1, #text=…) und neuer Tab', async () => {
    const bad = [];
    for (const path of ['/index.html', '/?utm=schule', '/#text=Offline%20Test', '/css/app.css']) {
      const resp = await page().goto(new URL(path, run.base).href, { waitUntil: 'load', timeout: 15000 }).catch((e) => ({ err: e.message }));
      if (resp && resp.err) { bad.push(`${path}: ${resp.err.slice(0, 80)}`); continue; }
      if (path === '/css/app.css') { if (!(await page().content()).includes('--bg')) bad.push('CSS offline nicht aus Cache'); continue; }
      await run.ready().catch(() => bad.push(`${path}: App startet nicht`));
      if (path.includes('#text')) expect((await page().locator('#text').inputValue()) === 'Offline Test', '#text= offline nicht übernommen');
    }
    // komplett neuer Tab im selben Kontext
    const p2 = await run.newPage();
    await p2.goto(new URL('/', run.base).href, { waitUntil: 'load', timeout: 15000 });
    await run.ready().catch(() => bad.push('neuer Tab: App startet nicht'));
    if (bad.length) throw new Error(bad.join(' ‖ '));
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR/ });

  await run.step('Offline: Konto-Dialog zeigt E-Mail, „Jetzt abgleichen“ ist gesperrt, Hinweisband sichtbar', async () => {
    await run.tapLocator(page().locator('#account-btn'));
    const dlg = page().locator('dialog[open]');
    await dlg.waitFor({ state: 'visible', timeout: 4000 });
    expect(/bot@example\.com/.test(await dlg.textContent()), 'E-Mail fehlt im Konto-Dialog');
    expect(await dlg.locator('[data-act="sync"]').isDisabled(), '„Jetzt abgleichen“ ist offline nicht gesperrt');
    await dlg.locator('[data-act="close"]').click();
    expect(/Offline/.test(await page().locator('#offline-banner').textContent()), 'Hinweisband ohne „Offline“');
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR|dynamically imported/ });

  await run.step('Server komplett weg (Verbindung bricht ab, nicht nur „offline“): App startet aus dem Cache', async () => {
    await run.context.setOffline(false);
    https.setDown(true); // Server weg; CDN bleibt „down“ (netDown)
    await page().goto(new URL('/', run.base).href, { waitUntil: 'load', timeout: 20000 });
    await run.ready();
    expect((await page().locator('#text').inputValue()).length > 0, 'Text weg');
    https.setDown(false);
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR|Failed to load/ });

  await run.step('Wieder online: normale Nutzung, Hinweisband verschwindet', async () => {
    netDown = false;
    await run.context.setOffline(false);
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    await run.tab('write');
    await page().locator('#text').fill('Wieder online');
    await settleRender(page(), 400);
    expect((await page().locator('#pages canvas.page').count()) >= 1, 'keine Vorschau');
    await page().waitForFunction(() => { const b = document.getElementById('offline-banner'); return !b || b.hidden; }, null, { timeout: 8000 }).catch(() => { throw new Error('Offline-Hinweisband bleibt nach Rückkehr des Netzes stehen'); });
  }, { ignoreErrors: /jsdelivr|Cloud nicht erreichbar|net::ERR/ });
}
