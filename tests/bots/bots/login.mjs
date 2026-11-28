// Bot 6 – „Login-Bot“ (leicht): Anmelde-Dialog, Validierung, Zustände Anmelden/Registrieren/Abmelden.
// Das externe supabase-js (jsdelivr) wird per page.route durch ein gefälschtes Modul ersetzt (lib/fakesupabase.mjs).
import { sleep } from '../lib/config.mjs';
import { expect } from '../lib/harness.mjs';
import { buildFont } from '../lib/glyphs.mjs';

export const title = 'Login-Bot';

export default async function (run) {
  const page = () => run.page;
  await run.open({ fakeSupabase: true });
  await run.ready();
  await run.dismissOverlays({ allowMockLogin: false });
  const fake = (fn, arg) => page().evaluate(fn, arg);
  const dlg = () => page().locator('dialog[open]').first();
  const label = async () => (await page().locator('#account-label').textContent()).trim();
  const openLogin = async () => {
    if (await dlg().count()) await page().keyboard.press('Escape');
    await run.tapLocator(page().locator('#account-btn'));
    await dlg().waitFor({ state: 'visible', timeout: 4000 });
  };
  const msg = () => page().locator('dialog[open] [data-msg]').first();
  const fill = async (email, pw) => {
    const f = dlg().locator('form');
    await f.locator('input[name=email]').fill(email);
    await f.locator('input[name=password]').fill(pw);
  };
  const submit = (which = 'signin') => dlg().locator(`button[type=submit][value=${which}]`).click();
  const waitFake = () => page().waitForFunction(() => !!window.__fakeSb && window.__fakeSb.listeners.length > 0, null, { timeout: 6000 });
  await waitFake();

  await run.step('Anmelde-Knopf sichtbar, Dialog öffnet sich', async () => {
    expect((await label()) === 'Anmelden', `Beschriftung „${await label()}“`);
    await openLogin();
    expect(await dlg().locator('input[name=email]').isVisible(), 'E-Mail-Feld fehlt');
    expect(await dlg().locator('input[name=password]').isVisible(), 'Passwort-Feld fehlt');
    const a = await run.audit({ scope: 'dialog[open]' });
    if (a.offscreen.length || a.obscured.length || a.hScroll) throw new Error(`Dialog-Layout (${run.device.label}): ${JSON.stringify({ off: a.offscreen, obs: a.obscured })}`);
  }, { shot: true });

  await run.step('Validierung: leere Felder werden nicht abgeschickt (Pflichtfeld-Meldung)', async () => {
    const calls0 = (await fake(() => window.__fakeSb.calls.length));
    await submit('signin');
    await sleep(200);
    const v = await dlg().locator('input[name=email]').evaluate((e) => ({ missing: e.validity.valueMissing, msg: e.validationMessage }));
    expect(v.missing && v.msg, `E-Mail-Feld meldet keinen Pflichtfehler: ${JSON.stringify(v)}`);
    expect(await dlg().count() === 1, 'Dialog hat sich geschlossen');
    await submit('signup');
    await sleep(150);
    expect((await fake(() => window.__fakeSb.calls.length)) === calls0, 'leeres Formular löst trotzdem Anfrage aus');
    run.note(`Browser-Meldung bei leerem E-Mail-Feld: „${v.msg}“`);
  }, { shot: true });

  await run.step('Validierung: ungültige E-Mail („abc“, „a@“, Leerzeichen), zu kurzes Passwort', async () => {
    const f = dlg().locator('form');
    const em = f.locator('input[name=email]');
    const pw = f.locator('input[name=password]');
    const res = [];
    for (const bad of ['abc', 'a@', 'a b@c.de', '@x.de']) {
      await em.fill('');
      await em.pressSequentially(bad, { delay: 2 });
      const v = await em.evaluate((e) => ({ ok: e.validity.valid, type: e.validity.typeMismatch, msg: e.validationMessage }));
      if (v.ok) res.push(`„${bad}“ gilt als gültig`);
    }
    await em.fill('');
    await em.pressSequentially('schueler@example.com', { delay: 2 });
    await pw.fill('');
    await pw.pressSequentially('123', { delay: 5 });
    const v2 = await pw.evaluate((e) => ({ short: e.validity.tooShort, valid: e.validity.valid }));
    if (!v2.short) res.push('Passwort „123“ wird nicht als zu kurz erkannt (minlength=6)');
    const calls0 = await fake(() => window.__fakeSb.calls.length);
    await submit('signin');
    await sleep(200);
    if ((await fake(() => window.__fakeSb.calls.length)) !== calls0) res.push('zu kurzes Passwort wurde trotzdem abgeschickt');
    if (res.length) throw new Error(res.join('; '));
  });

  await run.step('„Passwort vergessen?“ ohne E-Mail → Hinweis; mit E-Mail → Bestätigung', async () => {
    const f = dlg().locator('form');
    await f.locator('input[name=email]').fill('');
    await dlg().locator('[data-act=forgot]').click();
    await sleep(150);
    expect(/E-Mail/.test(await msg().textContent()), `Meldung: „${await msg().textContent()}“`);
    expect((await msg().getAttribute('data-kind')) === 'error', 'Meldung nicht als Fehler markiert');
    await f.locator('input[name=email]').fill('schueler@example.com');
    await dlg().locator('[data-act=forgot]').click();
    await sleep(250);
    expect(/Link zum Zurücksetzen/.test(await msg().textContent()), `Meldung: „${await msg().textContent()}“`);
  });

  await run.step('Falsches Passwort → verständliche Fehlermeldung, Knöpfe wieder aktiv', async () => {
    await fill('schueler@example.com', 'falschfalsch');
    await submit('signin');
    await page().waitForFunction(() => /stimmt nicht/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    expect((await msg().getAttribute('data-kind')) === 'error', 'Fehler nicht rot markiert');
    expect(!(await dlg().locator('button[type=submit]').first().isDisabled()), 'Anmelden-Knopf bleibt gesperrt');
    expect((await label()) === 'Anmelden', 'Beschriftung hat sich geändert');
  }, { shot: true });

  await run.step('Netzwerkfehler → „Keine Internetverbindung.“, Ratenlimit → „Zu viele Versuche“', async () => {
    await fake(() => { window.__fakeSb.fail = 'network'; });
    await fill('schueler@example.com', 'geheim123');
    await submit('signin');
    await page().waitForFunction(() => /Internetverbindung/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    await fake(() => { window.__fakeSb.fail = 'ratelimit'; });
    await submit('signin');
    await page().waitForFunction(() => /Zu viele/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    await fake(() => { window.__fakeSb.fail = null; });
  });

  await run.step('Anmelden mit richtigen Daten: Dialog zu, Meldung, Beschriftung „Konto“, Sync-Status', async () => {
    await fill('schueler@example.com', 'geheim123');
    await submit('signin');
    await dlg().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    expect((await dlg().count()) === 0, 'Dialog bleibt offen');
    await run.waitToast(/Angemeldet/);
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Konto', null, { timeout: 4000 });
    if (run.device.viewport.width > 560) {
      await page().waitForFunction(() => /Cloud/.test(document.getElementById('sync-status').textContent), null, { timeout: 5000 });
    }
    expect(/schueler@example\.com/.test(await page().locator('#account-btn').getAttribute('title')), 'Titel zeigt Konto nicht');
  }, { shot: true });

  await run.step('Konto-Dialog: E-Mail, „Jetzt abgleichen“, Abmelden → zurück auf „Anmelden“', async () => {
    await run.tapLocator(page().locator('#account-btn'));
    await dlg().waitFor({ state: 'visible' });
    expect(/schueler@example\.com/.test(await dlg().textContent()), 'E-Mail nicht im Konto-Dialog');
    await dlg().locator('[data-act=sync]').click();
    await sleep(300);
    await dlg().locator('[data-act=signout]').click();
    await run.waitToast(/Abgemeldet/);
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Anmelden', null, { timeout: 4000 });
    expect((await fake(() => window.__fakeSb.calls.some((c) => c[0] === 'signOut'))), 'signOut nie aufgerufen');
    if (run.device.viewport.width > 560) expect((await page().locator('#sync-status').textContent()).trim() === '', 'Sync-Status bleibt nach Abmelden stehen');
  }, { shot: true });

  await run.step('Neues Konto erstellen (E-Mail-Bestätigung automatisch) → angemeldet', async () => {
    await openLogin();
    await fill('neu@example.com', 'sicher123');
    await submit('signup');
    await run.waitToast(/Konto erstellt/);
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Konto', null, { timeout: 4000 });
    // abmelden für die nächsten Schritte
    await page().evaluate(() => window.__fakeSb.emit('SIGNED_OUT', null));
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Anmelden');
  });

  await run.step('Konto erstellen ohne Auto-Bestätigung: „Fast geschafft“ + Bestätigungsmail erneut senden', async () => {
    await fake(() => { window.__fakeSb.autoConfirm = false; });
    await openLogin();
    await fill('unbestaetigt@example.com', 'sicher123');
    await submit('signup');
    await page().waitForFunction(() => /Fast geschafft/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    await submit('signin');
    await page().waitForFunction(() => /bestätige/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    const resend = dlg().locator('[data-msg] button');
    expect(await resend.count() === 1, 'Knopf „Bestätigungs-Mail nochmal senden“ fehlt');
    await resend.click();
    await page().waitForFunction(() => /unterwegs/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    await fake(() => { window.__fakeSb.autoConfirm = true; });
  }, { shot: true });

  await run.step('Konto existiert schon / Passwort zu kurz (Server-Antwort) → klare Meldungen', async () => {
    await fill('schueler@example.com', 'irgendwas1');
    await submit('signup');
    await page().waitForFunction(() => /schon ein Konto/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
    // Passwort-Mindestlänge wird vom Browser vorher abgefangen (minlength=6) – Server-Variante direkt prüfen
    await dlg().locator('form').locator('input[name=password]').evaluate((e) => e.removeAttribute('minlength'));
    await fill('kurz@example.com', 'abc');
    await submit('signup');
    await page().waitForFunction(() => /zu kurz/.test(document.querySelector('dialog[open] [data-msg]')?.textContent || ''), null, { timeout: 4000 });
  });

  await run.step('Dialog schließen: „Schließen“ und Escape; Dialog-Layout auf diesem Gerät', async () => {
    await dlg().locator('[data-act=close]').click();
    expect((await dlg().count()) === 0, '„Schließen“ schließt nicht');
    await openLogin();
    await page().keyboard.press('Escape');
    await sleep(200);
    expect((await dlg().count()) === 0, 'Escape schließt nicht');
  });

  await run.step('Sitzung bleibt nach Neuladen erhalten', async () => {
    await openLogin();
    await fill('schueler@example.com', 'geheim123');
    await submit('signin');
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Konto', null, { timeout: 5000 });
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Konto', null, { timeout: 6000 });
  });

  await run.step('Anmelden mit lokaler Schrift und anderer Cloud-Schrift → Auswahldialog (Cloud/Lokal/Zusammenführen)', async () => {
    // über die Oberfläche abmelden (setzt die Sync-Buchführung zurück), lokale Schrift a–c, Cloud-Zeile mit d–e
    await run.tapLocator(page().locator('#account-btn'));
    await dlg().waitFor({ state: 'visible' });
    await dlg().locator('[data-act=signout]').click();
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Anmelden');
    await run.seedFont(buildFont({ variants: 1, cursive: false, chars: [...'abc'] }), { reload: false });
    const cloud = buildFont({ variants: 1, cursive: false, chars: [...'de'] });
    await page().evaluate((c) => localStorage.setItem('fakeSb.row', JSON.stringify({ font: c, settings: null, template: null, updated_at: '2020-01-01T00:00:00Z' })), cloud);
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    await openLogin();
    await fill('schueler@example.com', 'geheim123');
    await submit('signin');
    await page().waitForSelector('dialog[open] [data-v="merge"]', { timeout: 6000 });
    expect(/Zwei Versionen/.test(await dlg().textContent()), 'Überschrift des Auswahldialogs fehlt');
    await page().keyboard.press('Escape');
    await sleep(200);
    expect((await dlg().count()) === 1, 'Auswahldialog ließ sich mit Escape wegdrücken (soll Auswahl erzwingen)');
    const nav = page().waitForNavigation({ waitUntil: 'load', timeout: 8000 });
    await dlg().locator('[data-v="merge"]').click();
    await nav;
    await run.ready();
    const font = await run.idbGet('font');
    const keys = Object.keys(font.glyphs).sort().join('');
    expect(keys === 'abcde', `Zusammenführen ergab „${keys}“ statt „abcde“`);
    await run.waitToast(/zusammengeführt/, 4000).catch(() => {});
  }, { shot: true });

  await run.step('Cloud-Upload: lokale Schrift landet in der (gefälschten) Cloud-Zeile', async () => {
    await page().evaluate(() => { window.__fakeSb.row = null; localStorage.removeItem('fakeSb.row'); });
    await run.tapLocator(page().locator('#account-btn'));
    await dlg().waitFor({ state: 'visible' });
    await dlg().locator('[data-act=signout]').click();
    await page().waitForFunction(() => document.getElementById('account-label').textContent === 'Anmelden');
    await run.seedFont(buildFont({ variants: 1, cursive: false, chars: [...'xyz'] }), { reload: false });
    await page().reload({ waitUntil: 'load' });
    await run.ready();
    await openLogin();
    await fill('schueler@example.com', 'geheim123');
    await submit('signin');
    await page().waitForFunction(() => window.__fakeSb.row && window.__fakeSb.row.font && Object.keys(window.__fakeSb.row.font.glyphs).length === 3, null, { timeout: 10000 });
  });

  await run.step('Offline während angemeldet → Status „Offline“, später wieder „gespeichert“', async () => {
    if (run.device.viewport.width <= 560) return run.note('Sync-Status ist auf dem Handy ausgeblendet (CSS ≤ 560 px) – Offline-Hinweis dort nicht sichtbar');
    await fake(() => { window.__fakeSb.fail = 'network'; });
    await run.tab('font');
    await page().evaluate(() => window.dispatchEvent(new Event('online')));
    await run.tab('write');
    await page().locator('#set-paper').selectOption('kariert').catch(() => {});
    await page().waitForFunction(() => /Offline|Fehler/.test(document.getElementById('sync-status').textContent), null, { timeout: 12000 });
    await fake(() => { window.__fakeSb.fail = null; });
  });

  await run.step('XSS: bösartige E-Mail-Adresse in der Sitzung wird nur als Text gezeigt', async () => {
    const evil = '"><img src=x onerror=window.__xss=1>@example.com';
    await page().evaluate((e) => window.__fakeSb.emit('SIGNED_IN', { user: { id: 'u-evil', email: e }, access_token: 'x' }), evil);
    await sleep(300);
    await run.tapLocator(page().locator('#account-btn'));
    await dlg().waitFor({ state: 'visible' });
    const r = await page().evaluate(() => ({ xss: window.__xss, imgs: document.querySelectorAll('dialog img, #account-btn img').length }));
    expect(r.xss === undefined && r.imgs === 0, `XSS: ${JSON.stringify(r)}`);
    await page().keyboard.press('Escape');
  });

  await run.step('Supabase-Skript nicht erreichbar (CDN blockiert): freundliche Meldung statt Fehler', async () => {
    const ctx = page().context();
    const p2 = await ctx.newPage();
    run.attach(p2);
    const old = run.page;
    run.page = p2;
    await p2.unroute(/cdn\.jsdelivr\.net/).catch(() => {});
    await ctx.unroute(/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/).catch(() => {});
    await p2.route(/cdn\.jsdelivr\.net/, (r) => r.abort('internetdisconnected'));
    await p2.goto(run.base, { waitUntil: 'load' });
    await run.ready();
    await sleep(500);
    await run.tapLocator(p2.locator('#account-btn'));
    await run.waitToast(/Keine Verbindung zum Cloud-Speicher/);
    expect((await p2.locator('dialog[open]').count()) === 0, 'Dialog öffnet trotz fehlendem Cloud-Skript');
    await p2.close();
    run.page = old;
  }, { ignoreErrors: /jsdelivr|Failed to load|ERR_|Cloud nicht erreichbar/ });
}
