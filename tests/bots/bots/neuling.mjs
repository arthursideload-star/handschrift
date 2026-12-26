// Bot 1 – „Neuling“: frisches Profil, klickt jeden Reiter und jedes Bedienelement durch,
// sammelt Konsolen-/Seitenfehler, Netzwerkfehler, Überläufe und verdeckte Schaltflächen.
import { sleep } from '../lib/config.mjs';
import { expect } from '../lib/harness.mjs';

export const title = 'Neuling';
const TABS = [
  ['font', 'Meine Schrift'],
  ['write', 'Schreiben'],
  ['worksheet', 'Arbeitsblatt'],
  ['timeline', 'Zeitstrahl'],
  ['mindmap', 'Mindmap'],
  ['table', 'Tabelle'],
  ['gn', 'GoodNotes'],
];

/** Bedienelemente einer Ansicht in stabiler Reihenfolge (ohne die vielen Zeichen-Kacheln). */
const CONTROL_SEL = 'button, select, input, textarea, summary, label.btn';
const SKIP = '#charset, .variants, #account-dialog';

async function listControls(page, tab) {
  return page.evaluate(
    ({ tab, CONTROL_SEL, SKIP }) => {
      const root = document.getElementById('tab-' + tab);
      const els = [...root.querySelectorAll(CONTROL_SEL)].filter((e) => !e.closest(SKIP));
      return els.map((e, i) => {
        const r = e.getBoundingClientRect();
        const text = (e.textContent || e.getAttribute('title') || e.getAttribute('aria-label') || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        e.dataset.botNr = i; // genau dieses Element anklicken: Die Nummer zählt ohne die ausgelassenen (SKIP)
        return { i, tag: e.tagName.toLowerCase(), type: e.type || '', id: e.id || '', text, hidden: e.hidden || r.width === 0 };
      });
    },
    { tab, CONTROL_SEL, SKIP },
  );
}

async function exerciseTab(run, tab) {
  const p = run.page;
  const problems = [];
  const ctls = await listControls(p, tab);
  let done = 0;
  for (const c of ctls) {
    if (c.type === 'file') continue;
    const label = `${c.tag}${c.type && c.type !== 'submit' ? `[${c.type}]` : ''}${c.id ? '#' + c.id : ''} „${c.text}“`;
    const m = run.mark();
    // Ansicht könnte durch einen Klick gewechselt haben (z. B. „GoodNotes radierbar“ springt zum Reiter GoodNotes)
    const active = await p.evaluate(() => document.querySelector('.tab.active')?.id);
    if (active !== `tab-${tab}`) await run.tab(tab);
    try {
      const el = p.locator(`#tab-${tab} [data-bot-nr="${c.i}"]`);
      if (!(await el.isVisible()) || !(await el.isEnabled())) continue; // deaktiviert = absichtlich nicht antippbar
      if (c.tag === 'select') {
        const vals = await el.evaluate((s) => [...s.options].filter((o) => !o.disabled).map((o) => o.value));
        for (const v of vals.slice(0, 14)) await el.selectOption(v, { timeout: 3000 });
      } else if (c.tag === 'summary') {
        await run.tapLocator(el, { timeout: 3500 });
        await run.tapLocator(el, { timeout: 3500 }); // wieder aufklappen
      } else if (c.type === 'checkbox') {
        await run.tapLocator(el, { timeout: 3500 });
        await run.tapLocator(el, { timeout: 3500 });
      } else if (c.type === 'range') {
        const bounds = await el.evaluate((r) => [r.min, r.max, (Number(r.min) + Number(r.max)) / 2]);
        for (const v of bounds) await el.evaluate((r, val) => { r.value = val; r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
      } else if (c.type === 'color') {
        await el.fill('#336699');
      } else if (c.tag === 'textarea' || c.type === 'text') {
        await el.fill('');
        await el.fill('Test äöüß 123 – "Zitat" & <b>fett</b>');
      } else {
        await run.tapLocator(el, { timeout: 3500 });
      }
      done++;
      await sleep(120);
      // geöffnete Dialoge schließen, damit der nächste Klick nicht blockiert
      const dlg = await p.locator('dialog[open]').count();
      if (dlg) await p.keyboard.press('Escape');
    } catch (e) {
      const msg = String(e.message).split('\n')[0];
      // Verdeckt/nicht klickbar wird von Playwright als Timeout gemeldet
      const pos = await p.evaluate(({ tab, i }) => {
        const el = document.querySelector(`#tab-${tab} [data-bot-nr="${i}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { right: Math.round(r.right), left: Math.round(r.left), vw: document.documentElement.clientWidth, vh: innerHeight, top: Math.round(r.top) };
      }, { tab, i: c.i }).catch(() => null);
      if (pos && (pos.right > pos.vw + 2 || pos.left < -2)) {
        run.issue({
          key: `unreachable:${run.deviceKey}:${c.id || c.text}`,
          sev: 'P1',
          title: `Schaltfläche „${c.text}“ (${c.id || c.tag}) liegt außerhalb des Bildschirms und lässt sich nicht antippen (${run.device.label})`,
          evidence: `Reiter „${tab}“: Rand rechts ${pos.right}px bei Viewport-Breite ${pos.vw}px – Seite ist breiter als der Bildschirm`,
          repro: [`Viewport ${run.device.viewport.width}×${run.device.viewport.height}`, `Reiter „${tab}“ öffnen`, `„${c.text}“ antippen → nichts passiert / nur über seitliches Wischen erreichbar`],
          where: 'css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)',
        });
      }
      problems.push(`${label}: ${/intercept|not visible|not stable|outside|Timeout/i.test(msg) ? 'nicht klickbar – ' : ''}${msg.slice(0, 160)}`);
      await p.keyboard.press('Escape').catch(() => {});
    }
    const errs = run.since(m);
    if (errs.length) problems.push(`${label}: ${errs[0].slice(0, 200)}`);
  }
  return { problems, done, total: ctls.length };
}

const FONT_WHERE = 'css/app.css:188 (.font-layout { grid-template-columns: 1fr } – ohne minmax(0,1fr) wächst die Spalte mit dem breitesten Inhalt) und css/app.css:141 (.editor-actions-Zeile ohne Umbruch)';

function reportAudit(run, tab, a) {
  const where = `Reiter „${tab}“ · ${run.device.label}`;
  if (a.hScroll) {
    run.issue({
      key: `overflow-doc:${run.deviceKey}:${tab}`,
      sev: 'P2',
      title: `Seite scrollt waagerecht (${where})`,
      evidence: `scrollWidth ${a.docScrollW}px > Viewport ${a.vw}px. Überlaufende Elemente: ${a.offscreen.slice(0, 4).map((o) => `${o.el} (${o.left}…${o.right})`).join('; ') || '–'}`,
      repro: [`Fenster auf ${run.device.viewport.width}×${run.device.viewport.height} stellen`, `Reiter „${tab}“ öffnen`, 'Seite lässt sich seitwärts verschieben'],
      where: /Schrift/.test(tab) ? FONT_WHERE : 'css/app.css (Topbar/Tabs/Layout)',
    });
  }
  for (const o of a.offscreen.slice(0, 8)) {
    run.issue({
      key: `overflow-el:${run.deviceKey}:${o.el}`,
      sev: 'P2',
      title: `Element ragt über den Bildschirmrand: ${o.el} (${run.device.label})`,
      evidence: `Reiter „${tab}“: links ${o.left}px, rechts ${o.right}px bei Breite ${a.vw}px`,
      repro: [`Viewport ${run.device.viewport.width}×${run.device.viewport.height}`, `Reiter „${tab}“ öffnen`],
      where: /Schrift/.test(tab) ? FONT_WHERE : 'css/app.css',
    });
  }
  for (const o of a.obscured) {
    run.issue({
      key: `obscured:${run.deviceKey}:${o.el}`,
      sev: 'P1',
      title: `Bedienelement verdeckt/nicht klickbar: ${o.el} (${run.device.label})`,
      evidence: `Reiter „${tab}“: Klickpunkt ${o.at.join(',')} trifft ${o.by}`,
      repro: [`Viewport ${run.device.viewport.width}×${run.device.viewport.height}`, `Reiter „${tab}“ öffnen`, `${o.el} antippen`],
      where: 'css/app.css (z-index/sticky Topbar)',
    });
  }
  if (a.small.length) {
    run.issue({
      key: `small-targets:${run.deviceKey}`,
      sev: 'P2',
      title: `Zu kleine Touch-Ziele (< 28 px) auf ${run.device.label}`,
      evidence: a.small.slice(0, 8).map((s) => `${s.el} ${s.w}×${s.h}`).join('; ') + (a.small.length > 8 ? ` … (+${a.small.length - 8})` : ''),
      repro: [`Viewport ${run.device.viewport.width}×${run.device.viewport.height}`, 'Bedienelemente mit dem Finger antippen'],
      where: 'css/app.css',
    });
  }
}

async function tourSteps(run) {
  const p = run.page;
  const card = p.locator('.tour-card');
  await card.waitFor({ state: 'visible', timeout: 6000 });
  let n = 0;
  const problems = [];
  for (let i = 0; i < 12; i++) {
    n++;
    const a = await run.audit({ scope: '.tour-card' });
    if (a.offscreen.length || a.obscured.length) problems.push(`Schritt ${n}: ${JSON.stringify({ o: a.offscreen.slice(0, 1), b: a.obscured.slice(0, 1) })}`);
    const box = await card.boundingBox();
    const vp = run.device.viewport;
    if (box && (box.x < -1 || box.y < -1 || box.x + box.width > vp.width + 1 || box.y + box.height > vp.height + 1)) problems.push(`Schritt ${n}: Karte (${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}×${Math.round(box.height)}) ragt aus dem Bildschirm`);
    const next = card.locator('.tour-next');
    const last = /Los geht/i.test((await next.textContent()) || '');
    await run.tapLocator(next, { timeout: 4000 });
    await sleep(250);
    if (last) break;
  }
  await card.waitFor({ state: 'hidden', timeout: 4000 });
  return { n, problems };
}

export default async function run(run) {
  const { quick } = run;
  // Gate: frisches Profil ohne Sitzung – Layout auf diesem Gerät (Funktionen prüft der Login-Bot)
  await run.step('Login-Gate (nicht angemeldet): sichtbar, passt auf den Bildschirm', async () => {
    await run.open({ gate: {}, local: { 'handschrift.tourDone': '1' } });
    await run.page.locator('#auth-gate').waitFor({ state: 'visible', timeout: 8000 });
    await run.page.waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'auth', null, { timeout: 8000 });
    const a = await run.audit({ scope: '#auth-gate' });
    if (a.offscreen.length || a.obscured.length || a.hScroll) throw new Error(`Gate-Layout: ${JSON.stringify({ off: a.offscreen.slice(0, 2), obs: a.obscured.slice(0, 2), h: a.hScroll })}`);
    await run.close();
  }, { shot: true });

  // Rundgang beim ersten Besuch nach dem Login
  await run.step('Rundgang: startet beim ersten Besuch, alle Schritte passen auf den Bildschirm, wird gemerkt, „Rundgang starten“ + Überspringen', async () => {
    await run.open({ tour: true });
    await run.ready();
    const r = await tourSteps(run);
    run.note(`Rundgang: ${r.n} Schritte`);
    if (r.problems.length) throw new Error(r.problems.slice(0, 3).join(' ‖ '));
    expect((await run.page.evaluate(() => localStorage.getItem('handschrift.tourDone'))) === '1', 'Rundgang wird nicht als gesehen gemerkt');
    await run.page.reload({ waitUntil: 'load' });
    await run.ready();
    await sleep(800);
    expect((await run.page.locator('.tour-card').count()) === 0, 'Rundgang startet nach dem Neuladen erneut');
    await run.tapLocator(run.page.locator('[data-tour-start]'));
    await run.page.locator('.tour-card').waitFor({ state: 'visible', timeout: 4000 });
    await run.tapLocator(run.page.locator('.tour-skip'));
    await run.page.locator('.tour-card').waitFor({ state: 'hidden', timeout: 4000 });
    // Rundgang darf die App danach nicht blockieren
    await run.tab('write');
    expect(await run.page.locator('#text').isEditable(), 'Text nicht bedienbar nach dem Rundgang');
    await run.close();
  }, { shot: true });

  // Die App meldet Eingabefehler (leerer Text, keine Schrift) per console.error + Meldung – das ist hier erwartet.
  run.ignoreErrors = /Leg zuerst unter|Gib zuerst einen Text|Lade zuerst ein Arbeitsblatt/;
  await run.step('App starten (frisches Profil)', async () => {
    await run.open();
    await run.ready();
    const h = await run.dismissOverlays();
    const title = await run.page.title();
    expect(/Handschrift/.test(title), `Seitentitel unerwartet: ${title}`);
    const active = await run.page.evaluate(() => document.querySelector('.tab.active')?.id);
    expect(active === 'tab-font', `Frisches Profil sollte auf „Meine Schrift“ starten, ist aber ${active}`);
    expect((await run.page.locator('#app-version').textContent()).includes('Version'), 'Versionsanzeige fehlt');
    void h;
  }, { shot: true });

  await run.step('Kopfzeile & Reiterleiste prüfen', async () => {
    const info = await run.page.evaluate(() => {
      const tb = document.querySelector('.topbar').getBoundingClientRect();
      const tabs = document.querySelector('.tabs');
      // Die Knöpfe selbst zählen, nicht scrollWidth: Der Kringel um den aktiven Reiter ragt absichtlich ein paar Pixel hinaus
      const box = tabs.getBoundingClientRect();
      const outside = [...tabs.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width && (r.left < box.left - 2 || r.right > box.right + 2)).length;
      return { topbarH: Math.round(tb.height), vh: innerHeight, outside, tabsClientW: tabs.clientWidth, tabsOverflowX: getComputedStyle(tabs).overflowX, vw: innerWidth };
    });
    if (info.topbarH > info.vh * 0.3) {
      run.issue({ key: `topbar-tall:${run.deviceKey}`, sev: 'P2', title: `Kopfzeile ist sehr hoch (${info.topbarH}px von ${info.vh}px) – bleibt wegen position:sticky immer sichtbar (${run.device.label})`, evidence: JSON.stringify(info), repro: [`Viewport ${info.vw}×${info.vh}`, 'Seite öffnen, nach unten scrollen – die Kopfzeile bleibt oben stehen und verdeckt Platz'], where: 'css/app.css:.topbar (position: sticky)' });
    }
    if (info.outside && !/auto|scroll/.test(info.tabsOverflowX)) {
      throw new Error(`Reiterleiste läuft über (${info.outside} Reiter außerhalb der ${info.tabsClientW}px) und ist nicht scrollbar`);
    }
  });

  // Jeden Reiter durchgehen
  for (const [tab, name] of TABS) {
    await run.step(`Reiter „${name}“: öffnen + Layout prüfen`, async () => {
      await run.tab(tab);
      await run.dismissOverlays();
      const a = await run.audit({ scope: `#tab-${tab}` });
      const top = await run.audit({ scope: '.topbar' });
      reportAudit(run, name, a);
      reportAudit(run, name + ' (Kopfzeile)', top);
    }, { shot: true });

    if (quick && !['font', 'write'].includes(tab)) continue;
    await run.step(`Reiter „${name}“: alle Bedienelemente durchklicken`, async () => {
      run.dialogPolicy = (d) => !/löschen|ersetzen/i.test(d.message()); // „Alles löschen“ ablehnen
      const r = await exerciseTab(run, tab);
      if (r.problems.length) throw new Error(`${r.problems.length} Problem(e) bei ${r.done}/${r.total} Elementen: ${r.problems.slice(0, 4).join(' ‖ ')}`);
    });
  }

  await run.step('Zeichenkacheln „Meine Schrift“ antippen (Stichprobe)', async () => {
    await run.tab('font');
    const chars = run.page.locator('#charset .char');
    const n = await chars.count();
    expect(n > 20, `nur ${n} Zeichenkacheln`);
    for (const i of [0, 1, Math.floor(n / 2), n - 1]) {
      await run.tapLocator(chars.nth(i), { timeout: 3500 });
    }
    await run.tapChecked(run.page.locator('#prev-char'), '‹ (vorheriges Zeichen)', 'prev-char');
    await run.tapChecked(run.page.locator('#next-char'), '› (nächstes Zeichen)', 'next-char');
    await run.page.locator('#pad-undo').click();
    await run.page.locator('#pad-clear').click();
    await run.page.locator('#pad-save').click(); // leer speichern → freundliche Meldung
    const t = await run.waitToast(/Erst das Zeichen/i);
    expect(t, 'keine Meldung beim Speichern ohne Strich');
  });

  await run.step('Export ohne Schrift: verständliche Meldung statt Absturz', async () => {
    const dl0 = run.downloads.length;
    // auch GoodNotes: Die eingebaute Vorlage ist immer da, es fehlt nur die Schrift
    for (const sel of ['#export-png', '#export-pdf', '#export-cut', '#export-gn']) {
      await run.tab('write');
      await run.page.evaluate(() => document.getElementById('toast')?.classList.remove('show')); // nicht die alte Meldung lesen
      await run.page.locator(sel).click();
      const t = await run.waitToast(/Leg zuerst/, 4000).catch(() => null);
      expect(t, `Export ohne Schrift zeigt keine passende Meldung (${sel})`);
    }
    await sleep(500);
    expect(run.downloads.length === dl0, `Export ohne Schrift hat ${run.downloads.length - dl0} Datei(en) erzeugt`);
  });

  await run.step('Einstellungen bleiben nach Neuladen erhalten', async () => {
    await run.tab('write');
    await run.page.locator('#set-paper').selectOption('kariert');
    await run.page.locator('#set-paper-color button[data-v="gelb"]').click();
    await sleep(700); // Speichern ist entprellt (300 ms)
    await run.page.reload({ waitUntil: 'load' });
    await run.ready();
    await run.dismissOverlays();
    await run.tab('write');
    const v = await run.page.locator('#set-paper').inputValue();
    const col = await run.page.locator('#set-paper-color button.on').getAttribute('data-v');
    expect(v === 'kariert' && col === 'gelb', `Einstellungen verloren: Papier=${v}, Farbe=${col}`);
  });

  await run.step('Externe Hosts (im Sandkasten blockiert) auflisten', async () => {
    const list = [...run.externals.entries()].map(([h, urls]) => `${h} (${urls.size} URL${urls.size === 1 ? '' : 's'})`);
    run.note(`Externe Hosts: ${list.join(', ') || 'keine'}`);
    run.externalList = list;
  }, { warn: true });
}
