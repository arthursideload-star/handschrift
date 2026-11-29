// Bot 6 – „Login-Bot“: das Vollbild-Gate (js/auth-gate.js) – Anmelden / Konto erstellen / Code aus der Mail /
// Passwort vergessen / Link aus der Mail / Offline-Zustände. Supabase wird durch tests/fake-supabase.js ersetzt
// (Konfiguration über window.__FAKE); es gibt nie Kontakt zum echten Backend.
import { sleep } from '../lib/config.mjs';
import { expect } from '../lib/harness.mjs';
import { buildFont } from '../lib/glyphs.mjs';

export const title = 'Login-Bot';

const CDN = /cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/;
const USERS = {
  'schueler@example.com': { password: 'geheim1234' },
  'neu@example.com': { password: 'geheim1234', unconfirmed: true },
};

export default async function (run) {
  const page = () => run.page;
  const gate = () => page().locator('#auth-gate');
  const msg = () => gate().locator('[data-msg]').first();
  const calls = () => page().evaluate(() => (window.__sbCalls || []).map((c) => c[0]));
  const view = () => page().evaluate(() => document.getElementById('auth-gate')?.dataset.view);

  /** Frischer Kontext (ohne Sitzung) mit Fake-Supabase-Konfiguration; wartet, bis das Gate die Anmeldung zeigt. */
  async function fresh(cfg = {}, { local = {}, url = '/', wait = 'auth', cdnFail = false } = {}) {
    await run.close();
    await run.open({ gate: { users: USERS, ...cfg }, local: { 'handschrift.tourDone': '1', ...local }, goto: false });
    if (cdnFail) await run.context.route(CDN, (r) => r.abort('internetdisconnected'));
    await page().goto(new URL(url, run.base).href, { waitUntil: 'load' });
    if (wait !== null) await gate().waitFor({ state: 'visible', timeout: 8000 });
    if (wait) await page().waitForFunction((v) => document.getElementById('auth-gate').dataset.view === v, wait, { timeout: 12000 });
  }
  const tab = (name) => page().getByRole('tab', { name });
  const fillLogin = async (email, pw) => {
    await tab('Anmelden').click();
    await gate().locator('#gate-email').fill(email);
    await gate().locator('#gate-pw').fill(pw);
  };
  const fillSignup = async (email, pw, pw2 = pw) => {
    await tab('Konto erstellen').click();
    await gate().locator('#gate-email').fill(email);
    await gate().locator('#gate-pw').fill(pw);
    await gate().locator('#gate-pw2').fill(pw2);
  };
  const submit = () => gate().locator('button[type=submit]').click();
  const unlocked = () => page().waitForFunction(() => document.body.dataset.auth === 'unlocked' && document.getElementById('app-version').textContent !== '', null, { timeout: 12000 });
  const msgText = async () => ((await msg().textContent()) || '').trim();

  // ------------------------------------------------------------------ Erster Besuch
  await run.step('Erster Besuch: Gate sichtbar, App gesperrt, kein Zugriff per Tastatur, Layout passt', async () => {
    await fresh({});
    const s = await page().evaluate(() => ({
      locked: document.body.classList.contains('auth-locked') && document.body.dataset.auth === 'locked',
      inert: document.querySelector('main').inert && document.querySelector('header').inert,
      version: document.getElementById('app-version').textContent,
      tabs: !!document.querySelector('[data-tab="write"]').checkVisibility?.({ visibilityProperty: true }),
    }));
    expect(s.locked && s.inert, 'App ist hinter dem Gate nicht gesperrt (Klasse/inert)');
    expect(s.version === '' && !s.tabs, 'App wurde hinter dem Gate schon initialisiert');
    expect((await tab('Konto erstellen').getAttribute('aria-selected')) === 'true', 'Beim ersten Besuch sollte „Konto erstellen“ vorgewählt sein');
    for (let i = 0; i < 6; i++) await page().keyboard.press('Tab');
    expect(!(await page().evaluate(() => !!document.activeElement.closest('main, header'))), 'Tastaturfokus erreicht die gesperrte App');
    const a = await run.audit({ scope: '#auth-gate' });
    if (a.offscreen.length || a.obscured.length) {
      run.issue({ key: `gate-layout:${run.deviceKey}`, sev: 'P1', title: `Login-Gate: Bedienelemente außerhalb/verdeckt (${run.device.label})`, evidence: JSON.stringify({ off: a.offscreen.slice(0, 3), obs: a.obscured.slice(0, 3) }), repro: [`Viewport ${run.device.viewport.width}×${run.device.viewport.height}`, 'App ohne Anmeldung öffnen'], where: 'css/auth.css' });
      throw new Error(`Gate-Layout: ${JSON.stringify({ off: a.offscreen.slice(0, 2), obs: a.obscured.slice(0, 2) })}`);
    }
    if (a.hScroll) throw new Error(`Gate lässt sich seitlich scrollen (${a.docScrollW}px > ${a.vw}px)`);
    await run.screenshot('gate-konto-erstellen', { quiet: true });
    await tab('Anmelden').click();
    await run.screenshot('gate-anmelden', { quiet: true });
  }, { shot: true });

  await run.step('Konto erstellen: Prüfmeldungen (leere Felder, ungültige E-Mail, kurzes Passwort, ungleiche Passwörter)', async () => {
    await tab('Konto erstellen').click();
    const cases = [
      ['', 'geheim1234', 'geheim1234', /gültige E-Mail/],
      ['abc', 'geheim1234', 'geheim1234', /gültige E-Mail/],
      ['a@', 'geheim1234', 'geheim1234', /gültige E-Mail/],
      ['a b@c.de', 'geheim1234', 'geheim1234', /gültige E-Mail/],
      ['x@example.com', 'kurz', 'kurz', /mindestens 8/],
      ['x@example.com', 'geheim1234', 'andereres1', /nicht gleich/],
    ];
    const bad = [];
    for (const [em, pw, pw2, want] of cases) {
      await gate().locator('#gate-email').fill(em);
      await gate().locator('#gate-pw').fill(pw);
      await gate().locator('#gate-pw2').fill(pw2);
      await submit();
      await sleep(120);
      const t = await msgText();
      if (!want.test(t)) bad.push(`„${em}“/${pw.length}/${pw2.length}: Meldung „${t}“`);
      const invalid = await page().evaluate(() => !!document.querySelector('#auth-gate [aria-invalid="true"]'));
      if (!invalid) bad.push(`„${em}“: Feld nicht als ungültig markiert (aria-invalid)`);
    }
    expect(!(await calls()).includes('signUp'), 'ungültige Eingaben lösen trotzdem signUp aus');
    expect(!bad.length, bad.join(' ‖ '));
  }, { shot: true });

  await run.step('Anmelden: Prüfmeldungen, Passwort anzeigen/verbergen', async () => {
    await tab('Anmelden').click();
    await gate().locator('#gate-email').fill('');
    await gate().locator('#gate-pw').fill('x');
    await submit();
    expect(/gültige E-Mail/.test(await msgText()), `Meldung: „${await msgText()}“`);
    await gate().locator('#gate-email').fill('schueler@example.com');
    await gate().locator('#gate-pw').fill('');
    await submit();
    expect(/Passwort/.test(await msgText()), `Meldung: „${await msgText()}“`);
    const toggle = gate().locator('[data-act="toggle-pw"]');
    await gate().locator('#gate-pw').fill('geheim');
    await toggle.click();
    expect((await gate().locator('#gate-pw').getAttribute('type')) === 'text' && (await toggle.getAttribute('aria-pressed')) === 'true', 'Passwort anzeigen funktioniert nicht');
    await toggle.click();
    expect((await gate().locator('#gate-pw').getAttribute('type')) === 'password', 'Passwort verbergen funktioniert nicht');
    expect(!(await calls()).includes('signIn'), 'ungültige Eingabe löst signIn aus');
  });

  await run.step('Anmelden mit falschem Passwort: verständliche deutsche Meldung, Formular wieder bedienbar', async () => {
    await fillLogin('schueler@example.com', 'falschfalsch');
    await submit();
    await page().waitForFunction(() => (document.querySelector('#auth-gate [data-msg]')?.textContent || '').trim().length > 0, null, { timeout: 5000 });
    const t = await msgText();
    if (/Invalid login credentials/i.test(t)) run.issue({ key: 'gate-english-error', sev: 'P2', title: 'Login-Gate zeigt Server-Fehler auf Englisch („Invalid login credentials“)', evidence: t, repro: ['Mit falschem Passwort anmelden'], where: 'js/cloud.js authError()' });
    expect(/E-Mail oder Passwort|stimmt nicht|falsch/i.test(t), `Meldung: „${t}“`);
    expect((await msg().getAttribute('data-kind')) === 'error', 'Meldung nicht als Fehler gekennzeichnet');
    expect(!(await gate().locator('button[type=submit]').isDisabled()), 'Anmelden-Knopf bleibt gesperrt');
    expect(!(await gate().locator('form').getAttribute('aria-busy')), 'Formular bleibt aria-busy');
    expect((await view()) === 'auth', `Ansicht ist „${await view()}“`);
  }, { shot: true });

  await run.step('Anmelden erfolgreich: Gate weg, App entsperrt, Konto-Knopf zeigt E-Mail, Ereignis „authed“', async () => {
    await page().evaluate(() => {
      window.__authed = [];
      document.addEventListener('handschrift:authed', (e) => window.__authed.push(e.detail));
    });
    await fillLogin('schueler@example.com', 'geheim1234');
    await submit();
    await unlocked();
    expect(await gate().isHidden(), 'Gate bleibt sichtbar');
    expect(!(await page().evaluate(() => document.querySelector('main').inert)), 'main bleibt inert');
    expect(/schueler@example\.com/.test((await page().locator('#account-btn').getAttribute('title')) || ''), 'Konto-Knopf zeigt die E-Mail nicht');
    const ev = await page().evaluate(() => window.__authed);
    expect(ev.length === 1 && ev[0].initial === true && ev[0].offline === false, `authed-Ereignis: ${JSON.stringify(ev)}`);
    await page().locator('[data-tab="write"]').click();
    expect(await page().locator('#text').isVisible(), 'Schreiben-Reiter nicht nutzbar');
  }, { shot: true });

  await run.step('Sitzung bleibt: Neuladen → direkt in der App, kein Login mehr', async () => {
    await page().reload({ waitUntil: 'load' });
    await unlocked();
    expect(await gate().isHidden(), 'Gate nach Neuladen sichtbar');
    expect(!!(await page().evaluate(() => localStorage.getItem('handschrift.lastUser'))), 'lastUser nicht gespeichert (Offline-Einstieg unmöglich)');
  });

  await run.step('Abmelden: Gate kommt zurück (Reiter „Anmelden“, E-Mail vorbelegt), App gesperrt, Schrift bleibt auf dem Gerät', async () => {
    await page().evaluate(() => new Promise((res) => { const r = indexedDB.open('handschrift', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ version: 1, glyphs: { a: [{ s: [[0, 0, 0.5, 0.3, -0.5, 0.5, 0.6, 0, 0.5]] }] } }, 'font'); tx.oncomplete = res; }; }));
    await run.tapLocator(page().locator('#account-btn'));
    const dlg = page().locator('dialog[open]');
    await dlg.waitFor({ state: 'visible' });
    expect(/schueler@example\.com/.test(await dlg.textContent()), 'E-Mail nicht im Konto-Dialog');
    await dlg.locator('[data-act="signout"]').click();
    await gate().waitFor({ state: 'visible', timeout: 6000 });
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'auth');
    expect((await tab('Anmelden').getAttribute('aria-selected')) === 'true', 'Nach Abmelden nicht auf „Anmelden“');
    expect((await gate().locator('#gate-email').inputValue()) === 'schueler@example.com', 'E-Mail nicht vorbelegt');
    expect(await page().evaluate(() => document.querySelector('main').inert), 'App nach Abmelden nicht gesperrt');
    const font = await page().evaluate(() => new Promise((res) => { const r = indexedDB.open('handschrift'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('font'); g.onsuccess = () => res(g.result); }; }));
    expect(font && font.glyphs && font.glyphs.a, 'Schrift nach Abmelden nicht mehr auf dem Gerät');
    expect(!(await page().evaluate(() => localStorage.getItem('handschrift.lastUser'))), 'lastUser nach Abmelden noch gesetzt (Offline-Einstieg trotz Abmeldung)');
  }, { shot: true });

  // ------------------------------------------------------------------ Registrierung
  await run.step('Konto erstellen (Mail-Bestätigung): „Check deine E-Mails“, falscher/richtiger Code, Mail erneut senden', async () => {
    await fresh({});
    await fillSignup('klasse@example.com', 'geheim1234');
    await submit();
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'check', null, { timeout: 5000 });
    expect(/Check deine E-Mails/.test(await gate().locator('h2').textContent()), 'Überschrift fehlt');
    expect(/klasse@example\.com/.test(await gate().locator('.gate-addr').textContent()), 'Adresse nicht angezeigt');
    const resend = gate().locator('[data-act="resend"]');
    expect(await resend.isDisabled() && /\(\d+ s\)/.test(await resend.textContent()), `„Mail erneut senden“ sollte zunächst gesperrt sein: „${await resend.textContent()}“`);
    // zu kurzer Code
    await gate().locator('#gate-code').fill('12');
    await gate().locator('button[type=submit]').click();
    expect(/6 Ziffern/.test(await msgText()), `Meldung: „${await msgText()}“`);
    // Buchstaben werden herausgefiltert
    await gate().locator('#gate-code').fill('');
    await gate().locator('#gate-code').pressSequentially('1a2b3', { delay: 5 });
    expect((await gate().locator('#gate-code').inputValue()) === '123', 'Code-Feld lässt Buchstaben zu');
    // falscher Code (6 Ziffern lösen automatisch aus)
    await gate().locator('#gate-code').fill('');
    await gate().locator('#gate-code').pressSequentially('000000', { delay: 5 });
    await page().waitForFunction(() => (document.querySelector('#auth-gate [data-msg]')?.textContent || '').trim().length > 0, null, { timeout: 5000 });
    const bad = await msgText();
    if (/Token has expired|invalid/i.test(bad)) run.issue({ key: 'gate-english-error-code', sev: 'P2', title: 'Falscher Bestätigungscode: Meldung auf Englisch („Token has expired or is invalid“)', evidence: bad, repro: ['Konto erstellen', 'falschen 6-stelligen Code eingeben'], where: 'js/cloud.js authError()' });
    expect(bad.length > 0 && (await view()) === 'check', `nach falschem Code: Ansicht ${await view()}, Meldung „${bad}“`);
    await run.screenshot('gate-check-mail', { quiet: true });
    // richtiger Code
    await gate().locator('#gate-code').fill('');
    await gate().locator('#gate-code').pressSequentially('123456', { delay: 5 });
    await unlocked();
    expect((await calls()).includes('verifyOtp'), 'verifyOtp nie aufgerufen');
  }, { shot: true });

  await run.step('Konto erstellen: Mail-Versand fehlgeschlagen → Hinweis + erneut senden; „Andere E-Mail verwenden“', async () => {
    await fresh({ signUp: 'mailfail' });
    await fillSignup('klasse@example.com', 'geheim1234');
    await submit();
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'check', null, { timeout: 5000 });
    expect(/nicht verschickt/.test(await gate().locator('.gate-notice').textContent()), 'Hinweis zum Mail-Fehler fehlt');
    expect(!(await gate().locator('[data-act="resend"]').isDisabled()), '„Mail erneut senden“ sollte sofort möglich sein');
    await gate().locator('[data-act="resend"]').click();
    await page().waitForFunction(() => /unterwegs/.test(document.querySelector('#auth-gate [data-msg]')?.textContent || ''), null, { timeout: 5000 });
    await sleep(300);
    const stuck = await page().evaluate(() => [...document.querySelectorAll('#auth-gate button')].filter((b) => b.disabled && !/erneut senden/.test(b.textContent)).map((b) => b.textContent.trim()));
    if (stuck.length) {
      run.issue({
        key: 'gate-resend-disables-buttons',
        sev: 'P1',
        title: 'Login-Gate: Nach „Mail erneut senden“ bleiben alle Knöpfe gesperrt („Bestätigen“, „Schon bestätigt? Weiter“, „Andere E-Mail verwenden“)',
        evidence: `gesperrt: ${stuck.join(', ')}`,
        repro: ['Konto erstellen → „Check deine E-Mails“', '60 s warten, „Mail erneut senden“ klicken', 'Alle anderen Knöpfe auf der Seite sind dauerhaft grau; nur Neuladen oder ein 6-stelliger Code (Auto-Absenden) hilft'],
        where: 'js/auth-gate.js:454 – busy(null) liefert eine Wiederherstellungsfunktion, die bei form === null sofort zurückkehrt (`if (!form || !form.isConnected) return;`), die Knöpfe werden also nie wieder aktiviert; betrifft actions.resend (Zeile 557) und actions.continue (Zeile 574)',
      });
      throw new Error(`Knöpfe nach „Mail erneut senden“ gesperrt: ${stuck.join(', ')}`);
    }
    await gate().locator('[data-act="other"]').click();
    expect((await view()) === 'auth' && (await tab('Konto erstellen').getAttribute('aria-selected')) === 'true', 'Andere E-Mail → falsche Ansicht');
  });

  await run.step('Konto erstellen: automatisch bestätigt → direkt in der App; Konto existiert schon → Hinweis + Anmelden', async () => {
    await fresh({ signUp: 'session' });
    await fillSignup('auto@example.com', 'geheim1234');
    await submit();
    await unlocked();
    await fresh({ signUp: 'exists' });
    await fillSignup('schueler@example.com', 'geheim1234');
    await submit();
    await page().waitForFunction(() => /schon ein Konto/.test(document.querySelector('#auth-gate [data-msg]')?.textContent || ''), null, { timeout: 5000 });
    expect((await tab('Anmelden').getAttribute('aria-selected')) === 'true', 'wechselt nicht auf „Anmelden“');
  });

  await run.step('Unbestätigtes Konto meldet sich an → Code-Ansicht mit Hinweis; „Schon bestätigt? Weiter“', async () => {
    await fresh({});
    await fillLogin('neu@example.com', 'geheim1234');
    await submit();
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'check', null, { timeout: 5000 });
    expect(/noch nicht bestätigt/.test(await gate().locator('.gate-notice').textContent()), 'Hinweis fehlt');
    await gate().locator('[data-act="continue"]').click();
    await page().waitForFunction(() => /Noch nicht bestätigt/.test(document.querySelector('#auth-gate [data-msg]')?.textContent || ''), null, { timeout: 5000 });
  });

  // ------------------------------------------------------------------ Passwort / Links
  await run.step('Passwort vergessen: Prüfung, Mail unterwegs, zurück zur Anmeldung', async () => {
    await fresh({});
    await tab('Anmelden').click();
    await gate().locator('[data-act="forgot"]').click();
    expect((await view()) === 'forgot', 'Ansicht „Passwort vergessen“ fehlt');
    await gate().locator('#gate-email').fill('nope');
    await submit();
    expect(/gültige E-Mail/.test(await msgText()), `Meldung: „${await msgText()}“`);
    await gate().locator('#gate-email').fill('schueler@example.com');
    await submit();
    await page().waitForFunction(() => /unterwegs/.test(document.querySelector('#auth-gate [data-msg]')?.textContent || ''), null, { timeout: 5000 });
    await gate().locator('[data-act="back"]').click();
    expect((await view()) === 'auth' && (await gate().locator('#gate-email').inputValue()) === 'schueler@example.com', 'Zurück verliert die E-Mail');
  });

  await run.step('Link „Passwort zurücksetzen“ (#access_token…&type=recovery): Neues Passwort, Prüfung, danach in der App', async () => {
    await fresh({}, { url: '/#access_token=x&type=recovery&email=schueler@example.com', wait: 'newpw' });
    expect(/Neues Passwort/.test(await gate().locator('h2').textContent()), 'Ansicht „Neues Passwort“ fehlt');
    await gate().locator('#gate-pw').fill('kurz');
    await gate().locator('#gate-pw2').fill('kurz');
    await submit();
    expect(/mindestens 8/.test(await msgText()), `Meldung: „${await msgText()}“`);
    await gate().locator('#gate-pw').fill('geheim5678');
    await gate().locator('#gate-pw2').fill('geheim9999');
    await submit();
    expect(/nicht gleich/.test(await msgText()), `Meldung: „${await msgText()}“`);
    await gate().locator('#gate-pw2').fill('geheim5678');
    await submit();
    await unlocked();
    await run.waitToast(/Passwort geändert/, 5000);
    expect(!/access_token/.test(page().url()), 'Token bleibt in der Adresszeile');
  });

  await run.step('Link aus der Bestätigungsmail (#…&type=signup) → „E-Mail bestätigt ✓“; abgelaufener Link → Hinweis', async () => {
    await fresh({}, { url: '/#access_token=x&type=signup&email=klasse@example.com', wait: null });
    await unlocked();
    await run.waitToast(/bestätigt/, 6000);
    await fresh({}, { url: '/?error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' });
    expect(/abgelaufen|benutzt/.test(await gate().locator('.gate-notice').textContent()), 'Hinweis zum abgelaufenen Link fehlt');
    expect((await tab('Anmelden').getAttribute('aria-selected')) === 'true', 'kein Wechsel auf „Anmelden“');
    expect(!/error_code/.test(page().url()), 'Fehlercode bleibt in der Adresszeile');
  });

  // ------------------------------------------------------------------ lokale Daten, Cloud, Offline
  await run.step('Lokale Buchstaben vorhanden: Gate weist darauf hin, dass sie ins Konto übernommen werden', async () => {
    await fresh({});
    await page().evaluate((font) => new Promise((res) => { const r = indexedDB.open('handschrift', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(font, 'font'); tx.oncomplete = res; }; }), buildFont({ variants: 1, cursive: false, chars: [...'abc'] }));
    await page().reload({ waitUntil: 'load' });
    await gate().waitFor({ state: 'visible' });
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'auth');
    await page().waitForFunction(() => { const p = document.querySelector('#auth-gate [data-local]'); return p && !p.hidden; }, null, { timeout: 5000 });
    expect(/3 Zeichen/.test(await gate().locator('[data-local]').textContent()), `Hinweis: „${await gate().locator('[data-local]').textContent()}“`);
  });

  await run.step('Lokale Schrift + andere Schrift im Konto → Auswahldialog (Cloud/Lokal/Zusammenführen)', async () => {
    const cloudRow = { font: buildFont({ variants: 1, cursive: false, chars: [...'de'] }), settings: null, template: null, updated_at: '2020-01-01T00:00:00Z' };
    await fresh({}, { local: { 'fake.db': JSON.stringify({ 'u-schueler@example.com': cloudRow }) } });
    await page().evaluate((font) => new Promise((res) => { const r = indexedDB.open('handschrift', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(font, 'font'); tx.oncomplete = res; }; }), buildFont({ variants: 1, cursive: false, chars: [...'abc'] }));
    await page().reload({ waitUntil: 'load' });
    await page().waitForFunction(() => document.getElementById('auth-gate').dataset.view === 'auth');
    await fillLogin('schueler@example.com', 'geheim1234');
    await submit();
    await page().waitForSelector('dialog[open] [data-v="merge"]', { timeout: 10000 });
    expect(/Zwei Versionen/.test(await page().locator('dialog[open]').textContent()), 'Überschrift des Auswahldialogs fehlt');
    await page().keyboard.press('Escape');
    await sleep(200);
    expect((await page().locator('dialog[open]').count()) === 1, 'Auswahldialog ließ sich mit Escape wegdrücken (soll Auswahl erzwingen)');
    const nav = page().waitForNavigation({ waitUntil: 'load', timeout: 12000 });
    await page().locator('dialog[open] [data-v="merge"]').click();
    await nav.catch(() => {});
    await unlocked();
    const font = await run.idbGet('font');
    const keys = Object.keys(font.glyphs).sort().join('');
    expect(keys === 'abcde', `Zusammenführen ergab „${keys}“ statt „abcde“`);
  }, { shot: true });

  await run.step('Nie angemeldet + offline/Server nicht erreichbar: Gate erklärt „Du brauchst einmal Internet“, Nochmal versuchen', async () => {
    await fresh({}, { wait: 'offline', cdnFail: true });
    expect(/Internet zum Anmelden/.test(await gate().textContent()), 'Erklärung fehlt');
    expect(await page().evaluate(() => document.querySelector('main').inert), 'App sollte gesperrt bleiben');
    await gate().locator('[data-act="retry"]').click();
    await page().waitForFunction(() => /Immer noch keine Verbindung/.test(document.querySelector('#auth-gate [data-msg]')?.textContent || ''), null, { timeout: 8000 });
  }, { shot: true, ignoreErrors: /jsdelivr|Failed to load|ERR_|Cloud nicht erreichbar|dynamically imported/ });

  await run.step('Früher angemeldet + Server nicht erreichbar: App öffnet offline mit Hinweisband', async () => {
    await run.close();
    await run.open({ gate: {}, local: { 'handschrift.lastUser': JSON.stringify({ id: 'u-schueler@example.com', email: 'schueler@example.com' }), 'handschrift.tourDone': '1' }, goto: false });
    await run.context.route(CDN, (r) => r.abort('internetdisconnected'));
    await page().goto(new URL('/', run.base).href, { waitUntil: 'load' });
    await unlocked();
    await page().waitForSelector('#offline-banner:not([hidden])', { timeout: 5000 });
    expect(/Offline/.test(await page().locator('#offline-banner').textContent()), 'Hinweisband ohne „Offline“');
    await page().locator('[data-tab="write"]').click();
    expect(await page().locator('#text').isVisible(), 'App nicht nutzbar');
    await run.tapLocator(page().locator('#account-btn'));
    const dlg = page().locator('dialog[open]');
    await dlg.waitFor({ state: 'visible' });
    expect(/schueler@example\.com/.test(await dlg.textContent()), 'E-Mail im Konto-Dialog fehlt offline');
    expect(await dlg.locator('[data-act="sync"]').isDisabled(), '„Jetzt abgleichen“ sollte offline gesperrt sein');
    await run.screenshot('gate-offline-banner', { quiet: true });
  }, { shot: true, ignoreErrors: /jsdelivr|Failed to load|ERR_|Cloud nicht erreichbar|dynamically imported/ });

  await run.step('Gesperrte Sitzung nach Fehler: gespeicherte Sitzung, aber Token-Erneuerung scheitert → bleibt drin (offline)', async () => {
    await run.close();
    await run.open({ gate: { refreshFails: true }, local: { 'handschrift.lastUser': JSON.stringify({ id: 'u-schueler@example.com', email: 'schueler@example.com' }), 'handschrift.auth': JSON.stringify({ access_token: 'x', user: { id: 'u-schueler@example.com', email: 'schueler@example.com' } }), 'handschrift.tourDone': '1' } });
    await unlocked();
    await page().waitForSelector('#offline-banner:not([hidden])', { timeout: 5000 });
  });
}
