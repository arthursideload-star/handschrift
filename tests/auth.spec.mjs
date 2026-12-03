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
const CDN = /(cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js|\/js\/vendor\/supabase\.js)/;
const fakeSrc = await readFile(join(here, 'fake-supabase.js'), 'utf8');

// ------------------------------------------------------------------ tiny runner
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let browser;

// New context + page. opts: { fake, cdn: 'ok'|'fail', device, viewport, storage: {local:{}}, offline }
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

async function fillSignup(page, email, pw, pw2 = pw, consent = true) {
  await page.getByRole('tab', { name: 'Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(pw);
  await page.getByLabel('Passwort wiederholen').fill(pw2);
  if (consent) {
    await page.getByLabel(/Datenschutzerklärung.*gelesen/).check();
    await page.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  }
}

async function fillLogin(page, email, pw) {
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(pw);
}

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

test('Konto existiert schon → dieselbe neutrale „Check deine E-Mails“-Seite (keine Konten-Abfrage)', async () => {
  const { page, errors, context } = await open({ fake: { signUp: 'exists' } });
  await page.goto(BASE);
  await fillSignup(page, 'da@example.com', 'geheim123');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  assert((await page.getByText('Für diese E-Mail gibt es schon ein Konto').count()) === 0, 'must not reveal that the account exists');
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
  assert(await page.getByRole('button', { name: 'Anmelden', exact: true }).isEnabled(), 'button enabled again after error');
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
  await page.getByText('Das hat noch nicht geklappt – tipp zuerst auf den Link').waitFor();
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
  await page.waitForFunction(() => (window.__sbCalls || []).some((c) => c[0] === 'insert' || c[0] === 'update'));
  const up = (await calls(page)).find((c) => c[0] === 'insert' || c[0] === 'update');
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
  await page.goto(`${BASE}#access_token=abc&type=recovery&email=r@example.com`);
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

test('Bestätigungs-Link (#…type=signup) → angemeldet und in der App', async () => {
  const { page, errors, context } = await open();
  await page.goto(`${BASE}#access_token=abc&type=signup&email=link@example.com`);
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

// ------------------------------------------------------------------ sync safety (shared device, compare-and-swap, errors)
const G = (n) => Object.fromEntries(n.split('').map((c) => [c, [{ s: [[0, 0, 0.5, 0.5, 0, 0.5]] }]]));
const putIdb = (page, key, value) =>
  page.evaluate(
    ([key, value]) =>
      new Promise((res) => {
        const r = indexedDB.open('handschrift', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => {
          const tx = r.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, key);
          tx.oncomplete = () => (r.result.close(), res());
        };
      }),
    [key, value],
  );
const getIdb = (page, key) =>
  page.evaluate(
    (key) =>
      new Promise((res) => {
        const r = indexedDB.open('handschrift', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => {
          const q = r.result.transaction('kv').objectStore('kv').get(key);
          q.onsuccess = () => (r.result.close(), res(q.result ?? null));
        };
      }),
    key,
  );
const dbRow = (page, id) => page.evaluate((id) => JSON.parse(localStorage.getItem('fake.db') || '{}')[id] || null, id);
const signOutViaDialog = async (page) => {
  await page.locator('#account-btn').click();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await page.getByRole('heading', { name: 'Willkommen zurück!' }).waitFor();
};
const fontCount = (f) => Object.keys((f && f.glyphs) || {}).length + Object.keys((f && f.cursive && f.cursive.glyphs) || {}).length;
const loginAs = async (page, email) => {
  await fillLogin(page, email, 'richtig123');
  await page.keyboard.press('Enter');
};

test('Geteiltes Gerät: Konto B sieht/übernimmt NICHTS von Konto A (Schrift + Text), A bekommt seine Daten zurück', async () => {
  const fake = { users: { 'a@example.com': { password: 'richtig123' }, 'b@example.com': { password: 'richtig123' } } };
  const { page, errors, context } = await open({ fake, local: { 'handschrift.tourDone': '1' } });
  await page.goto(BASE);
  // A draws before the very first login (no owner yet) → adopted by A (README feature)
  await putIdb(page, 'font', { version: 1, glyphs: G('ab') });
  await page.evaluate(() => localStorage.setItem('handschrift.text', 'GEHEIMER TEXT VON A'));
  await page.reload();
  await loginAs(page, 'a@example.com');
  await expectUnlocked(page);
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('fake.db') || '{}')).length > 0);
  assert(Object.keys((await dbRow(page, 'u-a@example.com')).font.glyphs).length === 2, 'A has her letters in the cloud');
  assert((await page.evaluate(() => localStorage.getItem('handschrift.owner'))) === 'u-a@example.com', 'owner = A');
  await signOutViaDialog(page);
  // B signs in on the same device
  await loginAs(page, 'b@example.com');
  await page.waitForFunction(() => document.body.dataset.auth === 'unlocked' && localStorage.getItem('handschrift.owner') === 'u-b@example.com');
  await expectUnlocked(page);
  assert((await getIdb(page, 'font')) === null, "B must not get A's letters locally");
  const text = await page.evaluate(() => ({ ls: localStorage.getItem('handschrift.text'), ta: document.getElementById('text').value }));
  assert(!`${text.ls}${text.ta}`.includes('GEHEIMER TEXT'), "B must not see A's text");
  await page.waitForTimeout(2500); // a leak would be uploaded after the push delay
  const rowB = await dbRow(page, 'u-b@example.com');
  assert(!rowB || fontCount(rowB.font) === 0, `A's letters must not be uploaded into B's account: ${JSON.stringify(rowB && rowB.font)}`);
  // A comes back: her letters are in her cloud row and come back from there
  await signOutViaDialog(page);
  await loginAs(page, 'a@example.com');
  await page.waitForFunction(() => document.body.dataset.auth === 'unlocked' && localStorage.getItem('handschrift.owner') === 'u-a@example.com');
  await expectUnlocked(page);
  await page.waitForFunction(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('handschrift', 1);
        r.onsuccess = () => {
          const q = r.result.transaction('kv').objectStore('kv').get('font');
          q.onsuccess = () => res(!!q.result && Object.keys(q.result.glyphs).length === 2);
        };
      }),
    null,
    { timeout: 10000 },
  );
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Registrierung: Datenschutz-Häkchen und Altersangabe sind Pflicht, Auswahl landet in den Metadaten', async () => {
  const { page, errors, context } = await open();
  await page.goto(BASE);
  await fillSignup(page, 'kind@example.com', 'geheim123', 'geheim123', false);
  await page.keyboard.press('Enter');
  await page.getByText('Datenschutzerklärung gelesen hast').waitFor();
  await page.getByLabel(/Datenschutzerklärung.*gelesen/).check();
  await page.keyboard.press('Enter');
  await page.getByText('mindestens 16 bist').waitFor();
  assert((await calls(page)).filter((x) => x[0] === 'signUp').length === 0, 'no signUp without consent + age');
  assert(await page.locator('#gate-panel a[href="/datenschutz.html"]').getAttribute('target') === '_blank', 'privacy link opens in a new tab');
  await page.getByLabel('Ich bin jünger als 16 und meine Eltern sind einverstanden.').check();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Check deine E-Mails' }).waitFor();
  const su = (await calls(page)).find((x) => x[0] === 'signUp');
  assert(su && su[2].data.age_16 === false && !Number.isNaN(Date.parse(su[2].data.consent_at)), `signUp metadata: ${JSON.stringify(su && su[2])}`);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Lost update: Änderung eines anderen Geräts wird nicht überschrieben → Abgleich-Dialog, danach Zusammenführen', async () => {
  const fake = { users: { 'a@example.com': { password: 'richtig123' } } };
  const { page, errors, context } = await open({ fake });
  await page.goto(BASE);
  await putIdb(page, 'font', { version: 1, glyphs: G('ab') });
  await page.reload();
  await loginAs(page, 'a@example.com');
  await expectUnlocked(page);
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('fake.db') || '{}')).length > 0);
  await page.waitForFunction(() => document.getElementById('sync-status').textContent.includes('gespeichert ✓'));
  // another device uploads the letter z (new updated_at)
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('fake.db'));
    const row = Object.values(d)[0];
    row.font = { version: 1, glyphs: { ...row.font.glyphs, z: [{ s: [[0, 0, 1, 1, 0, 1]] }] } };
    row.updated_at = new Date(Date.now() + 5000).toISOString().replace('Z', '000+00:00');
    localStorage.setItem('fake.db', JSON.stringify(d));
  });
  // this device draws c (store change → upload attempt with compare-and-swap)
  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const f = await s.get('font');
    await s.set('font', { ...f, glyphs: { ...f.glyphs, c: [{ s: [[0, 0, 0.2, 0.2, 0, 0.2]] }] } });
  });
  await page.getByRole('heading', { name: 'Zwei Versionen deiner Schrift' }).waitFor({ timeout: 8000 });
  const row = await dbRow(page, 'u-a@example.com');
  assert(row.font.glyphs.z && !row.font.glyphs.c, 'cloud row of the other device was not overwritten');
  const upd = (await calls(page)).filter((c) => c[0] === 'update');
  assert(upd.length >= 1 && upd[0][2], 'upload was a compare-and-swap on updated_at');
  assert(!(await page.locator('#sync-status').textContent()).includes('gespeichert ✓'), 'must not claim "gespeichert"');
  await page.getByRole('button', { name: /Zusammenführen/ }).click();
  await page.waitForFunction(
    () => {
      const row = Object.values(JSON.parse(localStorage.getItem('fake.db')))[0];
      return ['a', 'b', 'c', 'z'].every((k) => row.font.glyphs[k]);
    },
    null,
    { timeout: 10000 },
  );
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Zu große Vorlage blockiert Schrift/Einstellungen nicht; Fehler ist sichtbar', async () => {
  const fake = { users: { 'a@example.com': { password: 'richtig123' } } };
  const { page, errors, context } = await open({ fake });
  await page.goto(BASE);
  await loginAs(page, 'a@example.com');
  await expectUnlocked(page);
  const rejected = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const big = { version: 2, items: [{ id: 'x', name: 'Groß', kind: '', isDefault: true, buffer: new ArrayBuffer(6 * 1024 * 1024) }] };
    let msg = '';
    try {
      await s.set('gnTemplate', big); // saving is refused with a German message
    } catch (err) {
      msg = err.message;
    }
    // a template that got in anyway (older version): written quietly, marked for upload
    await s.set('gnTemplate', big, { quiet: true });
    const meta = (await s.get('cloudMeta')) || { dirty: {}, seq: 0 };
    meta.dirty = { ...meta.dirty, gnTemplate: 99 };
    await s.set('cloudMeta', meta, { quiet: true });
    await s.set('font', { version: 1, glyphs: { a: [{ s: [[0, 0, 0.5, 0.5, 0, 0.5]] }] } });
    return msg;
  });
  assert(/zu groß/.test(rejected), `German size error when saving: "${rejected}"`);
  await page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('fake.db') || '{}'))[0]?.font?.glyphs?.a, null, { timeout: 8000 });
  await page.waitForFunction(() => /zu groß/.test(document.getElementById('sync-status').textContent));
  const row = await dbRow(page, 'u-a@example.com');
  assert(!row.template, 'oversized template was not uploaded');
  assert((await page.locator('#toast.show').count()) === 1, 'toast shown');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Abgelaufene Sitzung (401) → Gate „Bitte melde dich neu an“, lokale Daten bleiben, kein Dauer-Retry', async () => {
  const fake = { users: { 'a@example.com': { password: 'richtig123' } } };
  const { page, errors, context } = await open({ fake });
  await page.goto(BASE);
  await putIdb(page, 'font', { version: 1, glyphs: G('ab') });
  await page.reload();
  await loginAs(page, 'a@example.com');
  await expectUnlocked(page);
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('fake.db') || '{}')).length > 0);
  await page.evaluate(() => (window.__FAKE.dbStatus = 401));
  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const f = await s.get('font');
    await s.set('font', { ...f, glyphs: { ...f.glyphs, c: [{ s: [[0, 0, 0.2, 0.2, 0, 0.2]] }] } });
  });
  await page.getByText('Bitte melde dich neu an – deine Änderungen auf diesem Gerät bleiben erhalten.').waitFor({ timeout: 8000 });
  await gate(page).waitFor({ state: 'visible' });
  assert(await page.evaluate(() => document.body.classList.contains('auth-locked') && document.querySelector('main').inert), 'app locked again');
  assert(Object.keys((await getIdb(page, 'font')).glyphs).length === 3, 'local letters kept');
  assert(!(await page.evaluate(() => localStorage.getItem('handschrift.auth'))), 'session removed');
  const n = (await calls(page)).length;
  await page.waitForTimeout(2500);
  assert((await calls(page)).length === n, 'no retries with the dead session');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Passwort vergessen: zweite Mail erst nach 60 s Wartezeit', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'r@example.com': { password: 'x' } } } });
  await page.goto(BASE);
  await page.getByRole('tab', { name: 'Anmelden' }).click();
  await page.getByLabel('E-Mail').fill('r@example.com');
  await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
  await page.keyboard.press('Enter');
  await page.getByText('Mail ist unterwegs!').waitFor();
  const btn = page.locator('[data-form="forgot"] [type="submit"]');
  await page.waitForFunction(() => document.querySelector('[data-form="forgot"] [type="submit"]').disabled);
  assert(/\(\d+ s\)/.test(await btn.textContent()), 'countdown on the button');
  await page.locator('#gate-email').press('Enter'); // submit anyway
  await page.waitForTimeout(300);
  assert((await calls(page)).filter((c) => c[0] === 'reset').length === 1, 'only one reset mail requested');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Token aus dem Link wird aus der Adresszeile entfernt', async () => {
  const { page, errors, context } = await open({ fake: { keepHash: true } });
  await page.goto(`${BASE}#access_token=abc&type=signup&email=link@example.com`);
  await expectUnlocked(page);
  await page.waitForFunction(() => !location.hash);
  assert(!(await page.evaluate(() => location.href.includes('access_token'))), 'token removed from the URL');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Impressum / Datenschutz: Links im Gate und in der App, Seiten laden', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await page.goto(BASE);
  await gate(page).waitFor({ state: 'visible' });
  assert(await gate(page).locator('.gate-legal a[href="/impressum.html"]').isVisible() && await gate(page).locator('.gate-legal a[href="/datenschutz.html"]').isVisible(), 'legal links on the gate');
  await fillLogin(page, 'a@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
  assert(await page.locator('footer.site-footer a[href="/impressum.html"]').count() === 1, 'footer link Impressum');
  for (const [path, h1] of [['impressum.html', 'Impressum'], ['datenschutz.html', 'Datenschutzerklärung']]) {
    const res = await page.goto(BASE + path);
    assert(res.status() === 200, `${path} 200`);
    await page.getByRole('heading', { level: 1, name: h1 }).waitFor();
    assert((await page.locator('mark').count()) > 3, 'placeholders marked');
  }
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Offline-Entsperren braucht auch die gespeicherte Sitzung (Marker allein reicht nicht)', async () => {
  const local = { 'handschrift.lastUser': JSON.stringify({ id: 'u-a@example.com', email: 'a@example.com' }) };
  const { page, errors, context } = await open({ cdn: 'fail', local });
  await page.goto(BASE);
  await page.getByText('Du brauchst einmal Internet zum Anmelden').waitFor();
  await expectLocked(page);
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

async function loginViaGate(page) {
  await page.goto(BASE);
  await fillLogin(page, 'a@example.com', 'richtig123');
  await page.keyboard.press('Enter');
  await expectUnlocked(page);
}

test('Konto löschen: doppelte Bestätigung, Edge Function, lokale Daten weg, Gate mit Hinweis', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await loginViaGate(page);
  await page.evaluate(() => { localStorage.setItem('handschrift.ws.text', 'Geheim'); localStorage.setItem('handschrift.text', 'Hallo'); });
  await page.locator('#account-btn').click();
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  const go = page.getByRole('button', { name: 'Endgültig löschen' });
  assert(await go.isDisabled(), 'delete disabled before typing');
  await page.getByLabel(/LÖSCHEN/).fill('loeschen');
  assert(await go.isDisabled(), 'still disabled for a wrong word');
  await page.getByLabel(/LÖSCHEN/).fill('LÖSCHEN');
  assert(await go.isEnabled(), 'enabled after LÖSCHEN');
  await go.click();
  await gate(page).waitFor({ state: 'visible' });
  await page.getByText('Dein Konto und alle Daten wurden gelöscht.').waitFor();
  const s = await page.evaluate(() => ({ keys: Object.keys(localStorage).filter((k) => k.startsWith('handschrift.')), inert: document.querySelector('main').inert }));
  assert(s.keys.length === 0 && s.inert, `local data wiped: ${s.keys}`);
  assert(await page.evaluate(() => !localStorage.getItem('fake.db') || !JSON.parse(localStorage.getItem('fake.db'))['u-a@example.com']), 'row removed');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Konto löschen: Fehler vom Server → Meldung, Konto und Daten bleiben', async () => {
  const { page, errors, context } = await open({ fake: { deleteFails: true, users: { 'a@example.com': { password: 'richtig123' } } } });
  await loginViaGate(page);
  await page.locator('#account-btn').click();
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  await page.getByLabel(/LÖSCHEN/).fill('LÖSCHEN');
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await page.getByText('Das Konto konnte nicht gelöscht werden').waitFor();
  assert(await page.evaluate(() => !!localStorage.getItem('handschrift.auth')), 'session kept');
  assert(await gate(page).isHidden(), 'still in the app');
  assert(!errors.length, errors.join('\n'));
  await context.close();
});

test('Meine Daten herunterladen: JSON mit E-Mail, created_at, Schrift, Einstellungen, Vorlagen', async () => {
  const { page, errors, context } = await open({ fake: { users: { 'a@example.com': { password: 'richtig123' } } } });
  await loginViaGate(page);
  await page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('handschrift', 1);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ version: 1, glyphs: { a: [[[{ x: 1, y: 2 }]]] } }, 'font');
      tx.objectStore('kv').put({ size: 42 }, 'settings');
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    };
  }));
  await page.locator('#account-btn').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Meine Daten herunterladen' }).click()]);
  assert(/^handschrift-daten-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const data = JSON.parse(await readFile(await dl.path(), 'utf8'));
  assert(data.konto.email === 'a@example.com' && data.konto.created_at === '2026-01-02T03:04:05Z', 'account block');
  assert(data.font && data.font.glyphs.a && data.settings.size === 42 && 'templates' in data && 'cursive' in data, 'data blocks');
  const bad = errors.filter((e) => !/_download/.test(e)); // the download goes through the /_download route
  assert(!bad.length, bad.join('\n'));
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
