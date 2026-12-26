// Login gate tests. Run: node tests/auth.spec.mjs   (needs Playwright + Chromium, no network)
// Starts scripts/dev-server.mjs, replaces the Supabase CDN module with tests/fake-supabase.js
// and drives the app. Screenshots land in tests/screenshots/ (not committed).

import { spawn } from 'node:child_process';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const PORT = Number(process.env.PORT || 4317);
const BASE = `http://localhost:${PORT}/`;
const SHOTS = join(here, 'screenshots');
const CDN = /\/js\/vendor\/supabase\.js/;
const fakeSrc = await readFile(join(here, 'fake-supabase.js'), 'utf8');

// ------------------------------------------------------------------ tiny runner
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let browser;

// New context + page. opts: { fake, cdn: 'ok'|'fail', device, viewport, storage: {local:{}}, offline, google: false (Google im Dashboard aus) }
async function open(opts = {}) {
  const ctxOpts = opts.device ? { ...devices[opts.device] } : { viewport: opts.viewport || { width: 1024, height: 768 }, deviceScaleFactor: opts.scale || 1 };
  ctxOpts.reducedMotion = 'reduce'; // finished handwriting animation in screenshots
  const context = await browser.newContext(ctxOpts);
  const errors = [];
  await context.addInitScript(
    ({ fake, local }) => {
      window.__FAKE = fake || {};
      if (local && !sessionStorage.getItem('__seeded')) {
        sessionStorage.setItem('__seeded', '1');
        for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
      }
    },
    { fake: opts.fake, local: opts.local },
  );
  const state = { cdn: opts.cdn || 'ok' };
  await context.route(CDN, (route) =>
    state.cdn === 'fail'
      ? route.abort('internetdisconnected')
      : route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fakeSrc }),
  );
  // Öffentliche Server-Einstellungen: ist Google im Dashboard an? (opts.google = false → aus)
  await context.route(/\/auth\/v1\/settings/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify({ external: { google: opts.google !== false, email: true } }),
    }),
  );
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (state.cdn === 'fail' && /Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch dynamically imported module/i.test(t)) return;
    errors.push(`console: ${t}`);
  });
  page.on('requestfailed', (r) => {
    if (!CDN.test(r.url())) errors.push(`requestfailed: ${r.url()}`);
  });
  return { context, page, errors, state };
}

const gate = (page) => page.locator('#auth-gate');
const calls = (page) => page.evaluate(() => window.__sbCalls || []);

async function expectLocked(page) {
  await gate(page).waitFor({ state: 'visible' });
  const s = await page.evaluate(() => ({
    locked: document.body.classList.contains('auth-locked'),
    inert: document.querySelector('main').inert && document.querySelector('header').inert,
    version: document.getElementById('app-version').textContent,
    tabVisible: !!document.querySelector('[data-tab="write"]').checkVisibility?.({ visibilityProperty: true }),
  }));
  assert(s.locked && s.inert, 'app should be locked (class + inert)');
  assert(s.version === '', 'app must not be initialised behind the gate');
  assert(!s.tabVisible, 'tabs must not be visible behind the gate');
}

async function expectUnlocked(page) {
  await page.waitForFunction(() => document.body.dataset.auth === 'unlocked', null, { timeout: 8000 });
  await page.waitForFunction(() => document.getElementById('app-version').textContent !== '');
  assert(await gate(page).isHidden(), 'gate should be hidden');
  assert(!(await page.evaluate(() => document.querySelector('main').inert)), 'main should not be inert');
  await page.locator('[data-tab="write"]').click(); // really usable
}

async function shot(page, name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

async function fillSignup(page, email, pw, pw2 = pw) {
  await page.getByRole('tab', { name: 'Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(pw);
  await page.getByLabel('Passwort wiederholen').fill(pw2);
  await page.locator('#gate-terms').check();
}

async function fillLogin(page, email, pw) {
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(pw);
}

// Token wie von Supabase: Inhalt lesbar, Unterschrift egal
const token = (email) => `kopf.${Buffer.from(JSON.stringify({ sub: `u-${email}`, email })).toString('base64url')}.unterschrift`;

const authedEvent = (page) =>
  page.evaluate(() => {
    window.__authed = [];
    document.addEventListener('handschrift:authed', (e) => window.__authed.push(e.detail));
  });

// ------------------------------------------------------------------ tests
test('Erster Besuch: Gate sichtbar, App gesperrt (iPad + Handy Screenshots)', async () => {
  const { page, errors, context } = await open({ scale: 2 });
  await page.goto(BASE);
  await expectLocked(page);
  await page.getByRole('tab', { name: 'Konto erstellen' }).waitFor();
  assert((await page.getByRole('tab', { name: 'Konto erstellen' }).getAttribute('aria-selected')) === 'true', 'signup tab default on first visit');
  await shot(page, 'ipad-gate-signup');
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await shot(page, 'ipad-gate-login');
  // Keyboard can't reach the app behind the gate
  await page.keyboard.press('Tab');
  const inApp = await page.evaluate(() => !!document.activeElement.closest('main, header'));
  assert(!inApp, 'focus must stay out of the locked app');
  assert(!errors.length, errors.join('\n'));
  await context.close();

  const phone = await open({ device: 'iPhone 13' });
  await phone.page.goto(BASE);
  await expectLocked(phone.page);
  await phone.page.getByRole('tab', { name: 'Konto erstellen' }).waitFor();
  await shot(phone.page, 'phone-gate-signup');
  assert(!phone.errors.length, phone.errors.join('\n'));
  await phone.context.close();
});

test('Registrierung ohne Session → „Check deine E-Mails“ → Code → App', async () => {
  const { page, errors, context } = await open({ scale: 2 });
  await page.goto(BASE);
  await authedEvent(page);
  await fillSignup(page, 'neu@example.com', 'kurz', 'kurz');
  await page.keyboard.press('Enter');
  await page.getByText('mindestens 8 Zeichen').first().waitFor();
  await fillSignup(page, 'neu@example.com', 'geheim123', 'geheim124');
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  await page.getByText('Die beiden Passwörter sind nicht gleich.').waitFor();
  await page.getByLabel('Passwort wiederholen').fill('geheim123');
  await page.keyboard.press('Enter'); // Enter submits
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  await page.getByText('neu@example.com').waitFor();
  const resend = page.getByRole('button', { name: /Mail erneut senden/ });
  assert(await resend.isDisabled(), 'resend has a cooldown right after signup');
  assert(/\(\d+ s\)/.test(await resend.textContent()), 'cooldown shows seconds');
  assert(await page.getByRole('button', { name: 'Andere E-Mail verwenden' }).isVisible(), 'other email link');
  const c = await calls(page);
  assert(c.filter((x) => x[0] === 'signIn').length === 0, 'no hidden signIn after signUp (hack removed)');
  assert(c[0][2].emailRedirectTo === BASE, 'emailRedirectTo = app URL');
  assert((await page.getByLabel('Code aus der Mail').getAttribute('autocomplete')) === 'one-time-code', 'one-time-code autocomplete');
  await shot(page, 'ipad-check-mail');
  await expectLocked(page);
  // wrong code → German error
  await page.getByLabel('Code aus der Mail').fill('999999');
  await page.getByText('Der Code stimmt nicht oder ist abgelaufen').waitFor();
  // right code (auto-submits at 6 digits)
  await page.getByLabel('Code aus der Mail').fill('123456');
  await expectUnlocked(page);
  const v = (await calls(page)).findLast((x) => x[0] === 'verifyOtp');
  assert(v && v[1].type === 'signup' && v[1].email === 'neu@example.com' && v[1].token === '123456', 'verifyOtp args');
  const ev = await page.evaluate(() => window.__authed);
  assert(ev.length === 1 && ev[0].initial && ev[0].user.email === 'neu@example.com' && !ev[0].offline, 'handschrift:authed fired once');
  await shot(page, 'ipad-app-unlocked');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Check-Mail auf dem Handy, Andere E-Mail verwenden', async () => {
  const { page, errors, context } = await open({ device: 'iPhone 13' });
  await page.goto(BASE);
  await fillSignup(page, 'handy@example.com', 'geheim123');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  await shot(page, 'phone-check-mail');
  await page.getByRole('button', { name: 'Andere E-Mail verwenden' }).click();
  await page.getByRole('heading', { name: 'Leg dein Konto an' }).waitFor();
  assert((await page.getByLabel('E-Mail').inputValue()) === '', 'email cleared');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Registrierung ohne Häkchen bei den AGB → Hinweis, kein Konto', async () => {
  const { page, errors, context } = await open({ fake: { signUp: 'session' } });
  await page.goto(BASE);
  await fillSignup(page, 'ohne@example.com', 'geheim123');
  await page.locator('#gate-terms').uncheck();
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  await page.getByText('Bitte stimme den AGB zu').waitFor();
  await shot(page, 'gate-signup-agb-error');
  assert((await page.locator('#gate-terms').getAttribute('aria-invalid')) === 'true', 'checkbox marked invalid');
  assert(await page.locator('.gate').isVisible(), 'gate stays open without consent');
  assert(await page.locator('.gate-terms a[href="./agb.html"]').count() === 1, 'AGB link next to the checkbox');
  assert(await page.locator('.gate-legal a[href="./impressum.html"]').count() === 1, 'Impressum link on the gate');
  assert(await page.locator('.lp-legal a').count() === 4, 'Impressum, Datenschutz, AGB, Kontakt on the landing page');
  assert(errors.length === 0, 'no page errors: ' + errors.join('; '));
  await context.close();
});

test('Registrierung mit Session (Server bestätigt automatisch) → direkt in die App', async () => {
  const { page, errors, context } = await open({ fake: { signUp: 'session' } });
  await page.goto(BASE);
  await fillSignup(page, 'auto@example.com', 'geheim123');
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  await expectUnlocked(page);
  assert(await page.evaluate(() => localStorage.getItem('handschrift.lastUser')).then((s) => JSON.parse(s).email === 'auto@example.com'), 'last user saved');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Mail-Versand schlägt fehl → Check-Mail mit Hinweis, „Schon bestätigt? Weiter“ klappt bei Auto-Bestätigung', async () => {
  const { page, errors, context } = await open({ fake: { signUp: 'mailfail', users: { 'm@example.com': { password: 'geheim123' } } } });
  await page.goto(BASE);
  await fillSignup(page, 'm@example.com', 'geheim123');
  await page.keyboard.press('Enter');
  await page.getByText('konnte gerade nicht verschickt werden').waitFor();
  await page.getByRole('button', { name: 'Schon bestätigt? Weiter' }).click();
  await expectUnlocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Konto existiert schon → Wechsel zu Anmelden', async () => {
  const { page, errors, context } = await open({ fake: { signUp: 'exists' } });
  await page.goto(BASE);
  await fillSignup(page, 'da@example.com', 'geheim123');
  await page.keyboard.press('Enter');
  await page.getByText('Für diese E-Mail gibt es schon ein Konto').waitFor();
  assert((await page.getByRole('tab', { name: 'Anmelden' }).getAttribute('aria-selected')) === 'true', 'login tab');
  assert((await page.getByLabel('E-Mail').inputValue()) === 'da@example.com', 'email kept');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Login: falsches Passwort → deutsche Fehlermeldung; nicht bestätigt → Check-Mail', async () => {
  const fake = { users: { 'a@example.com': { password: 'richtig123' }, 'u@example.com': { password: 'richtig123', unconfirmed: true } } };
  const { page, errors, context } = await open({ fake, scale: 2 });
  await page.goto(BASE);
  await fillLogin(page, 'a@example.com', 'falsch');
  await page.keyboard.press('Enter');
  await page.getByText('E-Mail oder Passwort stimmt nicht.').waitFor();
  // in der Karte suchen: auf der Startseite (erster Besuch) heißt der Navigations-Button auch „Anmelden“
  assert(await page.locator('#konto').getByRole('button', { name: 'Anmelden', exact: true }).isEnabled(), 'button enabled again after error');
  await shot(page, 'ipad-login-error');
  // show/hide toggle
  await page.getByRole('button', { name: 'Passwort anzeigen' }).click();
  assert((await page.getByLabel('Passwort', { exact: true }).getAttribute('type')) === 'text', 'password visible');
  await page.getByRole('button', { name: 'Passwort verbergen' }).click();
  // not confirmed
  await fillLogin(page, 'u@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  await page.getByText('noch nicht bestätigt').first().waitFor();
  await page.getByRole('button', { name: 'Schon bestätigt? Weiter' }).click();
  await page.getByText('Noch nicht bestätigt – tipp zuerst auf den Link').waitFor();
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Login klappt → App; Abmelden → Gate (App wieder gesperrt)', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await page.goto(BASE);
  await fillLogin(page, 'a@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  await page.locator('#account-btn').click();
  await page.getByText('Angemeldet als').waitFor();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await page.locator('#signout-dialog').getByRole('button', { name: 'Abmelden', exact: true }).click();
  await gate(page).waitFor({ state: 'visible' });
  await page.getByRole('heading', { name: 'Willkommen zurück!' }).waitFor();
  const s = await page.evaluate(() => ({ inert: document.querySelector('main').inert, auth: document.body.dataset.auth, last: localStorage.getItem('handschrift.lastUser') }));
  assert(s.inert && s.auth === 'locked' && !s.last, 'locked again after sign out');
  // reload: still locked
  await page.reload();
  await expectLocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Weiter mit Google: Knopf in beiden Reitern, Kontoauswahl, Rückkehr → App', async () => {
  const { page, errors, context } = await open({ scale: 2, fake: { googleEmail: 'schueler@gmail.com' } });
  await page.goto(BASE);
  await expectLocked(page);
  const btn = page.getByRole('button', { name: 'Weiter mit Google' });
  await btn.waitFor();
  assert((await btn.getAttribute('type')) === 'button', 'Google-Knopf löst das Formular nicht aus');
  assert(await page.locator('.gate-google-note a[href="./agb.html"]').count() === 1, 'Zustimmung (AGB) steht unter dem Google-Knopf');
  assert(await page.locator('.gate-google-note a[href="./datenschutz.html"]').count() === 1, 'Datenschutz steht unter dem Google-Knopf');
  await shot(page, 'ipad-gate-google-signup');
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  assert(await page.getByRole('button', { name: 'Weiter mit Google' }).isVisible(), 'Google-Knopf auch im Reiter „Anmelden“');
  await shot(page, 'ipad-gate-google-login');
  // Enter im Formular startet nicht Google
  await page.getByLabel('E-Mail').fill('x@example.com');
  await page.getByLabel('Passwort', { exact: true }).fill('falsch');
  await page.keyboard.press('Enter');
  await page.getByText('E-Mail oder Passwort stimmt nicht.').waitFor();
  assert((await calls(page)).every((c) => c[0] !== 'oauth'), 'Enter startet kein Google');
  // Klick → Seitenwechsel zu Google und zurück mit Sitzung
  await page.getByRole('button', { name: 'Weiter mit Google' }).click();
  await expectUnlocked(page);
  const last = await page.evaluate(() => JSON.parse(localStorage.getItem('handschrift.lastUser')));
  assert(last.email === 'schueler@gmail.com', 'Google-Konto ist angemeldet: ' + JSON.stringify(last));
  assert(!(await page.evaluate(() => location.search + location.hash)), 'Adresse nach der Rückkehr aufgeräumt');
  assert(!(await page.evaluate(() => sessionStorage.getItem('handschrift.google'))), 'Merker nach der Rückkehr gelöscht');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Google im Dashboard noch aus → kein Knopf, Anmeldung wie bisher', async () => {
  const { page, errors, context } = await open({ google: false, fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await page.goto(BASE);
  await expectLocked(page);
  await page.getByRole('tab', { name: 'Konto erstellen' }).waitFor();
  await page.waitForTimeout(600); // die Antwort des Servers ist längst da
  assert((await page.locator('.gate-google').count()) === 1, 'Knopf ist im Seitentext (nur versteckt)');
  assert(!(await page.locator('.gate-google').isVisible()), 'Knopf bleibt unsichtbar');
  assert((await page.getByRole('button', { name: 'Weiter mit Google' }).count()) === 0, 'Screenreader findet ihn auch nicht');
  assert(!(await page.locator('.gate-or').isVisible()), '„oder mit E-Mail“ bleibt weg');
  await shot(page, 'ipad-gate-google-off');
  await fillLogin(page, 'a@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Weiter mit Google: Aufruf mit Kontoauswahl und App-Adresse als Rückkehr', async () => {
  const { page, errors, context } = await open({ fake: { oauth: 'stay' } });
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Weiter mit Google' }).click();
  await page.getByRole('button', { name: /Weiter zu Google/ }).waitFor();
  const o = (await calls(page)).find((c) => c[0] === 'oauth');
  assert(o && o[1].provider === 'google', 'provider google');
  assert(o[1].options.redirectTo === BASE, 'redirectTo = App-Adresse: ' + o[1].options.redirectTo);
  assert(o[1].options.queryParams.prompt === 'select_account', 'Google zeigt die Kontoauswahl');
  assert(await page.getByRole('button', { name: /Weiter zu Google/ }).isDisabled(), 'Knopf ist beim Wechsel gesperrt');
  assert(await page.locator('.gate-submit').isDisabled(), 'Formular ist beim Wechsel gesperrt');
  assert(!!(await page.evaluate(() => sessionStorage.getItem('handschrift.google'))), 'Merker für die Rückkehr gesetzt');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Weiter mit Google: Abbruch bei Google → Hinweis, Anmeldung bleibt offen', async () => {
  const { page, errors, context } = await open({ fake: { oauth: 'cancel' }, scale: 2 });
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Weiter mit Google' }).click();
  await page.getByText('Die Anmeldung mit Google hat nicht geklappt oder wurde abgebrochen').waitFor();
  assert(!(await page.getByText('Link aus der Mail').count()), 'kein Hinweis auf einen Mail-Link');
  assert((await page.getByRole('tab', { name: 'Anmelden' }).getAttribute('aria-selected')) === 'true', 'Reiter Anmelden');
  assert(!(await page.evaluate(() => location.hash + location.search)), 'Fehler aus der Adresse entfernt');
  assert(await page.getByRole('button', { name: 'Weiter mit Google' }).isEnabled(), 'nochmal versuchen geht');
  await expectLocked(page);
  await shot(page, 'ipad-gate-google-cancel');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Weiter mit Google: Fehler beim Start → Meldung unter dem Knopf, Knopf wieder frei', async () => {
  const { page, errors, context } = await open({ fake: { oauth: 'fail' } });
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Weiter mit Google' }).click();
  await page.locator('[data-msg-google]').getByText('Keine Internetverbindung').waitFor();
  assert(await page.getByRole('button', { name: 'Weiter mit Google' }).isEnabled(), 'Knopf wieder frei');
  assert(!(await page.evaluate(() => sessionStorage.getItem('handschrift.google'))), 'Merker nach Fehler gelöscht');
  await expectLocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Wiederkehrend mit Session → sofort in die App', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await page.goto(BASE);
  await fillLogin(page, 'a@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  await page.reload();
  await expectUnlocked(page);
  assert(await page.locator('#offline-banner').count().then((n) => n === 0), 'no offline banner when online');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Offline mit früherer Anmeldung → App mit lokalen Daten + Offline-Hinweis', async () => {
  const local = {
    'handschrift.lastUser': JSON.stringify({ id: 'u-a@example.com', email: 'a@example.com' }),
    'handschrift.auth': JSON.stringify({ access_token: 'fake', user: { id: 'u-a@example.com', email: 'a@example.com' } }),
  };
  const { page, errors, context } = await open({ cdn: 'fail', local, scale: 2 });
  await page.goto(BASE);
  await expectUnlocked(page);
  await page.locator('#offline-banner').waitFor();
  await shot(page, 'ipad-offline-unlocked');
  // account dialog works offline; sign out locks
  await page.locator('#account-btn').click();
  await page.getByText('a@example.com').waitFor();
  assert(await page.getByRole('button', { name: 'Jetzt abgleichen' }).isDisabled(), 'sync disabled offline');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await page.locator('#signout-dialog').getByRole('button', { name: 'Abmelden', exact: true }).click();
  await page.getByRole('heading', { name: 'Willkommen zurück!' }).waitFor();
  assert(!(await page.evaluate(() => localStorage.getItem('handschrift.auth'))), 'session removed offline');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Supabase lädt, Token abgelaufen ohne Netz (Session bleibt gespeichert) → trotzdem rein', async () => {
  const local = {
    'handschrift.lastUser': JSON.stringify({ id: 'u-a@example.com', email: 'a@example.com' }),
    'handschrift.auth': JSON.stringify({ access_token: 'expired', user: { id: 'u-a@example.com', email: 'a@example.com' } }),
  };
  const { page, errors, context } = await open({ local, fake: { refreshFails: true } });
  await page.goto(BASE);
  await expectUnlocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Nie angemeldet + offline → Gate mit „Du brauchst einmal Internet“ + Nochmal versuchen', async () => {
  const { page, errors, context, state } = await open({ cdn: 'fail', scale: 2 });
  await page.goto(BASE);
  await page.getByText('Du brauchst einmal Internet zum Anmelden').waitFor();
  await expectLocked(page);
  await shot(page, 'ipad-offline-never-logged-in');
  await page.getByRole('button', { name: 'Nochmal versuchen' }).click();
  await page.getByText('Immer noch keine Verbindung').waitFor();
  state.cdn = 'ok';
  await page.getByRole('button', { name: 'Nochmal versuchen' }).click();
  await page.getByRole('tab', { name: 'Konto erstellen' }).waitFor();
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Lokale Buchstaben ohne Konto → Hinweis auf dem Gate, nach Login hochgeladen', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'l@example.com': { password: 'richtig123' } } } });
  await page.goto(BASE);
  await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('handschrift', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({ version: 1, glyphs: { a: [{ s: [[0, 0, 0.5, 0.5, 0, 0.5]] }], b: [{ s: [[0, 0, 0.5, 0.5, 0, 0.5]] }] } }, 'font');
          tx.oncomplete = () => (r.result.close(), res());
        };
      }),
  );
  await page.reload();
  await page.getByText('Deine bereits gezeichneten Buchstaben (2 Zeichen').waitFor();
  await fillLogin(page, 'l@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  await page.waitForFunction(() => (window.__sbCalls || []).some((c) => c[0] === 'insert'));
  const up = (await calls(page)).find((c) => c[0] === 'insert');
  assert(up[1].includes('font'), 'local font uploaded');
  const row = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('fake.db')))[0]);
  assert(Object.keys(row.font.glyphs).length === 2, 'cloud row has the 2 local letters');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Passwort vergessen → Link; Reset-Link → „Neues Passwort“ → App', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'r@example.com': { password: 'x' } } } });
  await page.goto(BASE);
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await page.getByLabel('E-Mail').fill('r@example.com');
  await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
  await page.getByRole('heading', { name: 'Passwort vergessen?' }).waitFor();
  assert((await page.getByLabel('E-Mail').inputValue()) === 'r@example.com', 'email carried over');
  await page.keyboard.press('Enter');
  await page.getByText('Mail ist unterwegs!').waitFor();
  const r = (await calls(page)).find((c) => c[0] === 'reset');
  assert(r && r[2].redirectTo === BASE, 'reset redirect');
  // open the link from the mail (new page load, not just a hash change)
  await page.goto('about:blank');
  await page.goto(`${BASE}#access_token=${token('r@example.com')}&refresh_token=r&type=recovery`);
  await page.getByRole('heading', { name: 'Neues Passwort' }).waitFor();
  await expectLocked(page);
  await page.getByRole('textbox', { name: 'Neues Passwort' }).fill('neuesPasswort1');
  await page.getByLabel('Passwort wiederholen').fill('neuesPasswort1');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  const u = (await calls(page)).find((c) => c[0] === 'updateUser');
  assert(u && u[1].password === 'neuesPasswort1', 'updateUser called');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Bestätigungs-Link im selben Browser (hier registriert) → ohne Rückfrage angemeldet und in der App', async () => {
  const { page, errors, context } = await open();
  await page.goto(BASE);
  await fillSignup(page, 'link@example.com', 'geheim1234');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  await page.goto('about:blank');
  await page.goto(`${BASE}#access_token=${token('link@example.com')}&refresh_token=r&type=signup`);
  await expectUnlocked(page);
  await page.getByText('E-Mail bestätigt').waitFor();
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

// Seit v88 meldet ein Link, den hier niemand angefordert hat, nicht mehr von selbst an (fremdes Konto unterschieben)
test('Bestätigungs-Link in einem anderen Browser → „Als … anmelden?“, nach „Ja“ in der App', async () => {
  const { page, errors, context } = await open({ scale: 2 });
  await page.goto(`${BASE}#access_token=${token('link@example.com')}&refresh_token=r&type=signup`);
  await page.getByRole('heading', { name: 'Als link@example.com anmelden?' }).waitFor();
  await expectLocked(page);
  assert(!/access_token/.test(page.url()), 'Token nicht mehr in der Adresse');
  await shot(page, 'ipad-link-frage');
  await page.getByRole('button', { name: 'Ja, das ist mein Konto' }).click();
  await expectUnlocked(page);
  await page.getByText('E-Mail bestätigt').waitFor();
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Abgelaufener Link (#error_code=otp_expired) → Hinweis auf dem Gate', async () => {
  const { page, errors, context } = await open();
  await page.goto(`${BASE}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  await page.getByText('Der Link aus der Mail ist abgelaufen').waitFor();
  assert(!(await page.evaluate(() => location.hash)), 'hash cleaned');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

// ------------------------------------------------------------------ main
await mkdir(SHOTS, { recursive: true });
const server = spawn(process.execPath, [join(root, 'scripts/dev-server.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes('dev server') && res());
  server.on('exit', (c) => rej(new Error(`dev server exited ${c}`)));
});
browser = await chromium.launch();
let failed = 0;
const only = process.argv[2];
for (const t of tests) {
  if (only && !t.name.toLowerCase().includes(only.toLowerCase())) continue;
  const t0 = Date.now();
  try {
    await t.fn();
    console.log(`✓ ${t.name} (${Date.now() - t0} ms)`);
  } catch (err) {
    failed++;
    console.log(`✗ ${t.name}\n  ${String(err.stack || err).split('\n').slice(0, 4).join('\n  ')}`);
  }
}
await browser.close();
server.kill();
console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : `\nAlle Tests bestanden. Screenshots: ${SHOTS}`);
process.exit(failed ? 1 : 0);
