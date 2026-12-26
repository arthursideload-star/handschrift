// Login + cloud sync (Supabase). Login is required (see js/auth-gate.js, which
// shows the full-screen gate and uses the auth functions exported here).
// IndexedDB (store.js) stays the source the app reads from; this module only
// mirrors 'font', 'settings' and 'gnTemplate' to the user's own cloud row.
//
// So läuft der Abgleich (runSync, der einzige Weg in die Cloud und zurück):
//   1. Cloud-Stand holen (nur wenn er sich seit dem letzten Mal geändert hat).
//   2. Gerät und Cloud mischen, Grundlage ist der letzte gemeinsame Stand (cloudBase). Regeln: js/mischen.js.
//   3. Hochladen, aber nur, wenn die Cloud noch genau auf dem Stand aus 1 ist (updated_at). Sonst war jemand schneller: zurück zu 1.
// Wem die Daten auf dem Gerät gehören, regelt js/geraet.js; für ein anderes Konto wird nie etwas hochgeladen.
import * as store from './store.js';
import { toast } from './util.js';
import { ask } from './frage.js';
import { COLUMNS, KEYS, emptyValue, fromColumn, isEmpty, isOld, isSafe, merge, remember, same, stamp, toColumn } from './mischen.js';
import { BASE, META, claim, newMeta, ownerOf, wipe } from './geraet.js';
import { forgetMail, rememberMail } from './anmelde-link.js';

// Public project settings. The publishable key is meant to be in the page –
// Row Level Security in the database makes sure everybody only sees their own row.
const SUPABASE_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
const SUPABASE_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp';
// Selbst gehostet (js/vendor/supabase.js, erzeugt von scripts/vendor-supabase.mjs): ein fremdes CDN könnte sonst Code
// einschleusen, der die Anmelde-Sitzung liest.
const SUPABASE_JS = './vendor/supabase.js';
export const AUTH_STORAGE_KEY = 'handschrift.auth';

const TABLE = 'fonts';
const PUSH_DELAY = 1500;
const TRIES = 6; // so oft wird neu gemischt, wenn ein anderes Gerät dazwischenkommt

let sb = null; // supabase client (loaded lazily, so offline start never breaks)
let user = null;
let status = 'local';
let pushTimer = 0;
let retryTimer = 0;
let syncing = null; // läuft gerade (Promise)
let again = false; // währenddessen wurde noch einmal gefragt
let goneAsked = false;
let autoLink = false; // Token in der Adresse gehört zu einer Anmeldung, die hier gestartet wurde (useLink)
let viaGoogle = false; // die nächste Anmeldung kommt von Google
let asking = null; // AbortController, solange eine Frage zum Konto offen ist
let authQueue = Promise.resolve();
let connecting = null;
let attempts = 0;
let syncHeld = false; // true while a new password is set after a reset link
let listener = () => {};
let el = {};

const dialogs = () => import('./konto-ui.js'); // Abmelden, Daten herunterladen, Konto löschen: erst bei Bedarf
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ public API
// `onEvent(type, payload)` tells the login gate what happens:
//   'ready'        – Supabase client loaded
//   'unavailable'  – Supabase JS could not be loaded (offline / CDN down), retries later
//   'speicher'     – the device storage could not be read, nobody was let in
//   'auth'         – { event, user } after every auth change (user null = signed out)
//   later: Supabase nicht gleich laden (neue Besucher), sondern erst beim ersten connect()
export function initCloud(onEvent, { later = false } = {}) {
  if (onEvent) listener = onEvent;
  buildUi();
  // Every local change to font/settings/template is uploaded a moment later. Was offen ist, ergibt der Vergleich mit dem
  // letzten Cloud-Stand; ein eigener Merker dafür kann also nicht verloren gehen.
  store.onChange((key) => KEYS.includes(key) && user && schedulePush());
  if (!later) connect();
  window.addEventListener('online', () => (sb ? user && schedulePush(0) : connect()));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && user) schedulePush(0);
    if (document.visibilityState === 'visible') ping();
  });
  // Statistik für die Zentrale (supabase/dashboard.sql): „gerade online“ und Anzahl der Exporte.
  setInterval(ping, PING_MS);
  document.addEventListener('handschrift:exported', (e) => logExport(e.detail?.kind));
}

// ------------------------------------------------------------------ Statistik (Zentrale)
// Nur „Konto X war um Uhrzeit Y da“ bzw. „hat ein PDF exportiert“ – kein Text, keine Dateien.
// Fehlt die Funktion auf dem Server noch (404 / PGRST202), wird es still übersprungen.
const PING_MS = 60_000;
let statsOff = false;
let lastPing = 0;
async function statsRpc(name, args) {
  if (statsOff || !sb || !user) return;
  try {
    const { error } = await sb.rpc(name, args);
    if (error && (error.code === 'PGRST202' || error.code === '42883' || /not find|does not exist/i.test(error.message || ''))) statsOff = true;
  } catch (_) {
    /* offline – nächster Versuch beim nächsten Mal */
  }
}
function ping() {
  if (document.visibilityState !== 'visible' || Date.now() - lastPing < PING_MS / 2) return;
  lastPing = Date.now();
  statsRpc('ping');
}
function logExport(kind) {
  if (kind) statsRpc('log_export', { kind });
}

// Einzelne Server-Funktion aufrufen (supabase/wachstum.sql) → { ok, data }. Fehlt sie auf dem Server noch, wird das
// gemerkt und nicht weiter gefragt; die Statistik oben ist davon unabhängig.
const missingRpc = new Set();
export async function callRpc(name, args) {
  if (!sb || !user || typeof sb.rpc !== 'function' || missingRpc.has(name)) return { ok: false };
  try {
    const { data, error } = await sb.rpc(name, args);
    if (!error) return { ok: true, data };
    if (error.code === 'PGRST202' || error.code === '42883') missingRpc.add(name);
  } catch (_) {
    /* offline */
  }
  return { ok: false };
}

export const getUser = () => user;
/** Aktuelles Anmelde-Token (für eigene Server-Endpunkte wie /api/tafel) oder null. */
export async function getAccessToken() {
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}
// Pause syncing (e.g. while the "Neues Passwort" screen is open), resume with holdSync(false) + syncNow().
export const holdSync = (on) => (syncHeld = !!on);
export const isConnected = () => !!sb;
/** Gerade ist eine Frage zum Konto offen (js/auth-gate.js wartet dann mit „keine Verbindung“) */
export const isAsking = () => !!asking;

// Try loading Supabase again right now (button "Nochmal versuchen").
export function connect() {
  if (sb) return Promise.resolve(true);
  if (connecting) return connecting;
  clearTimeout(retryTimer);
  connecting = (async () => {
    try {
      // Browsers remember a failed module import: retries need a fresh URL.
      const { createClient } = await import(attempts++ ? `${SUPABASE_JS}?retry=${attempts}` : SUPABASE_JS);
      sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: (_, params) => autoLink && !!params.access_token, storageKey: AUTH_STORAGE_KEY },
      });
    } catch (err) {
      console.warn('Cloud nicht erreichbar', err);
      setStatus('offline');
      retryTimer = setTimeout(connect, 30000);
      listener('unavailable', err);
      return false;
    } finally {
      connecting = null;
    }
    listener('ready');
    sb.auth.onAuthStateChange((event, session) => {
      // Supabase recommends not awaiting other calls inside this callback.
      setTimeout(() => {
        if (!session) asking?.abort(); // abgemeldet, während noch gefragt wird
        authQueue = authQueue.then(() => onAuth(event, session)).catch((err) => console.error(err));
      }, 0);
    });
    return true;
  })();
  return connecting;
}

async function onAuth(event, session) {
  const next = session?.user || null;
  if (event === 'SIGNED_OUT' || !next) {
    user = null;
    setStatus('local');
    renderAccount();
    listener('auth', { event, user: null });
    return;
  }
  const changedUser = !user || user.id !== next.id;
  if (changedUser) {
    user = null; // bis die Daten dieses Kontos bereitliegen, wird nichts hochgeladen
    asking = new AbortController();
    const { signal } = asking;
    try {
      await claim(next.id, (kind) => askOwner(kind, signal));
      if (viaGoogle) await checkPassword(next, signal);
    } catch (err) {
      // Ohne geklärten Besitzer nichts anzeigen und nichts hochladen
      console.error('Daten auf dem Gerät nicht lesbar', err);
      toast(store.isFull(err) ? 'Der Speicher auf diesem Gerät ist voll. Mach Platz frei und lade die Seite neu.' : 'Der Speicher auf diesem Gerät antwortet nicht. Lade die Seite neu.', 'error', 15000);
      listener('speicher', err);
      return;
    } finally {
      viaGoogle = false;
      asking = null;
    }
    if (signal.aborted) return;
    forgetMail();
  }
  user = next;
  renderAccount();
  listener('auth', { event, user });
  if (changedUser) {
    lastPing = 0;
    ping();
  }
  // While a new password is being set the gate stays up; sync afterwards.
  if (changedUser && event !== 'PASSWORD_RECOVERY' && !syncing) syncNow(); // die Anmeldung gleicht oft schon selbst ab
}

// Geräte, die vor v88 abgemeldet wurden: Niemand weiß mehr, wem die Daten darauf gehören
const askOwner = (kind, signal) =>
  ask({
    id: 'owner-dialog',
    signal,
    title: kind === 'schrift' ? 'Auf diesem Gerät liegt schon eine Schrift. Gehört sie dir?' : 'Auf diesem Gerät liegen schon Texte. Gehören sie dir?',
    text: ['Wenn ja, kommt alles in dein Konto. Wenn nicht, legen wir es zur Seite, und du startest leer.'],
    buttons: [
      { value: true, label: 'Ja, das ist von mir', kind: 'primary' },
      { value: false, label: 'Nein, nicht von mir' },
    ],
  });

// ------------------------------------------------------------------ Google und ein Passwort, das jemand anderes gesetzt hat
// Konten werden ohne Bestätigungs-Mail freigeschaltet (Trigger auto_confirm_user, supabase/schema.sql). Jemand kann also vorab
// ein Konto mit einer fremden Adresse anlegen. Meldet sich die Besitzerin der Adresse später mit Google an, verbindet Supabase
// beides, und das fremde Passwort gilt weiter. Deshalb einmal je Gerät und Konto fragen. Ganz schließen lässt sich die Lücke
// nur mit bestätigten Adressen (supabase/sicherheit.sql).
const PW_KEY = 'handschrift.pwfrage'; // Konten, die schon geantwortet haben
const pwAnswered = () => {
  try {
    return JSON.parse(localStorage.getItem(PW_KEY)) || [];
  } catch (_) {
    return [];
  }
};
const hasBoth = (u) => ['google', 'email'].every((p) => (u.identities || []).some((i) => i.provider === p));

async function checkPassword(u, signal) {
  if (!hasBoth(u) || pwAnswered().includes(u.id)) return;
  let own = await ask({
    id: 'password-dialog',
    signal,
    title: 'Hast du selbst ein Passwort festgelegt?',
    text: [`Für ${u.email} gibt es neben Google auch ein Passwort. Stammt es nicht von dir, kann sich jemand anderes damit bei dir anmelden.`],
    buttons: [
      { value: 'ja', label: 'Ja, das Passwort ist von mir' },
      { value: 'nein', label: 'Nein oder weiß nicht, Passwort sperren', kind: 'primary' },
    ],
  });
  while (own === 'nein') {
    try {
      await replacePassword();
      toast('Das alte Passwort gilt nicht mehr, und alle anderen Geräte sind abgemeldet. Mit Google kommst du weiter rein.', 'ok', 9000);
      break;
    } catch (err) {
      own = await ask({
        id: 'password-dialog',
        signal,
        title: 'Das Passwort konnte nicht gesperrt werden',
        text: [err.message, 'Wer es kennt, kommt noch in dein Konto. Wir fragen beim nächsten Anmelden mit Google wieder.'],
        buttons: [
          { value: 'nein', label: 'Nochmal versuchen', kind: 'primary' },
          { value: null, label: 'Später' },
        ],
      });
    }
  }
  if (own) {
    try {
      localStorage.setItem(PW_KEY, JSON.stringify([...pwAnswered(), u.id]));
    } catch (_) {
      /* dann wird beim nächsten Mal wieder gefragt */
    }
  }
}

/** Passwort durch ein zufälliges ersetzen, das niemand kennt, und alle anderen Sitzungen beenden */
async function replacePassword() {
  const random = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
  check(await client().auth.updateUser({ password: `${random}aA1!` })); // Ende: erfüllt auch strenge Regeln (groß, klein, Zahl, Zeichen)
  check(await client().auth.signOut({ scope: 'others' }));
}

// ------------------------------------------------------------------ Links mit fertiger Anmeldung (js/anmelde-link.js)
/** Vor connect(): Das Token in der Adresse darf der Client selbst übernehmen. */
export function useLink(link) {
  autoLink = true;
  viaGoogle = link.google;
}

/** Nach „Als x@y anmelden?“ mit Ja. Wirft, wenn der Link nicht (mehr) gilt. */
export async function acceptLink(link) {
  if (user && user.id !== link.id) await flush(3000); // was der Vorgänger noch nicht hochgeladen hat (sonst hebt es claim auf)
  viaGoogle = link.google;
  const { user: got } = check(await client().auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token }));
  if (link.email && got?.email !== link.email) {
    await signOut();
    throw new Error('Der Link passt nicht zu dieser Adresse.');
  }
}

// ------------------------------------------------------------------ auth (used by auth-gate.js)
// All functions throw an Error with a German message (see authError) on failure.
function client() {
  if (!sb) throw new Error('Keine Verbindung zum Server. Bist du online?');
  return sb;
}

function check({ data, error }) {
  if (error) {
    const e = new Error(authError(error));
    e.code = error.code || '';
    e.raw = String(error.message || '');
    throw e;
  }
  return data;
}

export async function signIn(email, password) {
  return check(await client().auth.signInWithPassword({ email, password }));
}

// Returns { session } when the server confirms right away (auto-confirm), otherwise
// { session: null } and a confirmation mail (link + code) is on its way.
// { exists: true } when the address already has an account (Supabase hides that
// behind a fake user without identities).
export async function signUp(email, password) {
  rememberMail(email); // der Link aus der Bestätigungs-Mail gilt dann in diesem Browser ohne Rückfrage
  const data = check(await client().auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } }));
  if (!data.session && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return { session: null, exists: true };
  return { session: data.session || null, exists: false };
}

// 6-digit code from the confirmation mail (template must contain {{ .Token }}).
export async function verifySignupCode(email, token) {
  return check(await client().auth.verifyOtp({ email, token, type: 'signup' }));
}

export async function resendSignup(email) {
  rememberMail(email);
  return check(await client().auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl() } }));
}

export async function sendPasswordReset(email) {
  rememberMail(email);
  return check(await client().auth.resetPasswordForEmail(email, { redirectTo: appUrl() }));
}

export async function updatePassword(password) {
  return check(await client().auth.updateUser({ password }));
}

// Ist Google im Supabase-Dashboard eingeschaltet? Der Server verrät das öffentlich (nur Schalter ja/nein, keine Schlüssel).
// Der Google-Knopf erscheint erst dann – vorher würde er auf eine Fehlerseite von Supabase führen. Kein Netz oder
// eine unerwartete Antwort heißt „nein“: dann bleibt die Anmeldung wie sie war. Die Antwort wird einmal pro Seitenstart geholt.
let googleOn = null;
export function googleEnabled() {
  googleOn ||= (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY }, signal: ctrl.signal }).finally(() => clearTimeout(timer));
      if (!res.ok) return false;
      return (await res.json())?.external?.google === true;
    } catch (_) {
      googleOn = null; // nächste Ansicht darf es nochmal versuchen
      return false;
    }
  })();
  return googleOn;
}

// „Weiter mit Google“: Supabase leitet die ganze Seite zu Google und danach (mit Sitzung im #-Teil der Adresse) zurück
// zur App; der Client liest sie beim Start selbst (useLink, detectSessionInUrl) und meldet SIGNED_IN. `select_account` zeigt
// Google jedes Mal die Kontoauswahl – wichtig auf geteilten iPads, auf denen sonst das zuletzt benutzte Konto durchrutscht.
// Voraussetzung (nur im Dashboard möglich): Authentication → Providers → Google an, App-Adresse unter Redirect URLs.
// Ohne das zeigt Supabase eine Fehlerseite statt Google (siehe README).
export async function signInWithGoogle() {
  return check(
    await client().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: appUrl(), queryParams: { prompt: 'select_account' } },
    }),
  );
}

// Signs out on this device. Local letters stay and keep belonging to this account (ownerId); works offline too.
export async function signOut() {
  clearTimeout(pushTimer);
  if (sb) {
    const { error } = await sb.auth.signOut({ scope: 'local' }).catch((err) => ({ error: err }));
    if (error) console.warn('Abmelden beim Server fehlgeschlagen', error);
  }
  // Without network (or without the Supabase library) the session would survive: drop it here.
  localStorage.removeItem(AUTH_STORAGE_KEY);
  await store.change([META], (v) => (v[META] ? { [META]: { ...v[META], ownerId: ownerOf(v[META]), userId: null } } : {}), { quiet: true }).catch((err) => console.warn(err));
  const wasUser = user;
  user = null;
  setStatus('local');
  renderAccount();
  if (wasUser || !sb) listener('auth', { event: 'SIGNED_OUT', user: null });
}

/** Alles sichern, was noch offen ist, höchstens ms lang. → true: alles von diesem Gerät liegt in der Cloud. */
export async function flush(ms) {
  clearTimeout(pushTimer);
  const saves = [];
  // js/main.js speichert angefangene Zeichen und Einstellungen sofort
  document.dispatchEvent(new CustomEvent('handschrift:sichern', { detail: { wait: (p) => saves.push(p) } }));
  await Promise.race([Promise.allSettled(saves).then(() => syncNow()), sleep(ms)]);
  const v = await store.getAll([META, BASE, ...KEYS]);
  const owner = ownerOf(v[META]);
  return isSafe(v, v[BASE] && v[BASE].userId === owner ? v[BASE] : null);
}

/**
 * Konto löschen: erst alles, was wir selbst löschen können, dann das Konto (supabase/konto-loeschen.sql).
 * Klappt einer der ersten beiden Schritte nicht, ist noch nichts verloren und der Fehler geht an den Aufrufer.
 * → { gone } false: Der Login selbst ist noch da und muss von Hand gelöscht werden.
 */
export async function deleteAccount(deleteChat) {
  const me = user;
  if (!me || !sb) throw new Error('Dafür brauchst du Internet und musst angemeldet sein.');
  syncHeld = true; // sonst lädt der Abgleich die Schrift gleich wieder hoch
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  let gone = false;
  try {
    await Promise.race([syncing, sleep(8000)]);
    await deleteChat();
    check(await sb.from(TABLE).delete().eq('user_id', me.id));
  } catch (err) {
    syncHeld = false;
    throw err;
  }
  try {
    const { error } = await sb.rpc('delete_my_account');
    gone = !error;
    if (error) console.warn('Konto noch nicht gelöscht', error);
  } catch (err) {
    console.warn('Konto noch nicht gelöscht', err);
  }
  await wipe(me.id);
  await signOut();
  return { gone };
}

/** Abmelden und nichts von diesem Konto auf dem Gerät lassen. Danach die Seite neu laden. */
export async function signOutAndWipe(id) {
  await wipe(id);
  await signOut();
}

// ------------------------------------------------------------------ Abgleich
/** Antwort der Datenbank auspacken; Fehler bleiben, wie sie sind (syncFailed erkennt daran, ob nur das Netz fehlt) */
function rows({ data, error }) {
  if (error) throw error;
  return data;
}

/** Jetzt abgleichen. Läuft schon ein Abgleich, folgt danach noch einer. → true, wenn alles in der Cloud liegt */
export function syncNow() {
  if (syncHeld || !user || !sb) return Promise.resolve(false);
  clearTimeout(pushTimer);
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    let ok;
    do {
      again = false;
      ok = await runSync().catch(syncFailed);
    } while (again && user && !syncHeld);
    return ok === true;
  })().finally(() => (syncing = null));
  return syncing;
}

/** Cloud-Stand: { same } (unverändert seit base) · { row } · { missing } (keine Zeile) · {} (nicht angemeldet, sagt nichts aus) */
async function readCloud(me, base) {
  const read = async (columns) => rows(await sb.from(TABLE).select(columns).eq('user_id', me).maybeSingle());
  const head = base?.at ? await read('updated_at') : null;
  if (head && head.updated_at === base.at) return { same: true };
  const row = head || !base?.at ? await read('*') : null;
  if (row) return { row };
  // Ohne gültige Anmeldung sähe die Tabelle genauso leer aus
  const { data } = await sb.auth.getSession();
  return data?.session?.user?.id === me ? { missing: true } : {};
}

async function runSync() {
  const me = user.id;
  const mine = () => user?.id === me && !syncHeld;
  setStatus('syncing');
  clearTimeout(retryTimer);
  let news = false;
  for (let i = 0; i < TRIES && mine(); i++) {
    const before = await store.getAll([META, BASE, 'font', 'gnTemplate']);
    const known = before[BASE]?.userId === me ? before[BASE] : null;
    // Hat ein alter Tab (bis v87) zuletzt gespeichert, dann seine ganze Schrift ohne das, was hier inzwischen dazukam. Was darin
    // fehlt, wurde nicht gelöscht: ohne gemeinsamen Stand mischen, dafür den ganzen Stand der Cloud holen.
    const oldTab = (v) => ['font', 'gnTemplate'].some((k) => isOld(k, v[k]));
    const cloud = await readCloud(me, known && !oldTab(before) ? known : null);
    if (!mine()) return false;
    if (!cloud.same && !cloud.row && !cloud.missing) throw new Error('Keine gültige Anmeldung beim Abgleich');
    if (cloud.missing && (known?.at || (before[META]?.userId === me && before[META].lastSyncedAt))) {
      // Die Zeile gab es schon einmal: Das Konto wurde auf einem anderen Gerät geleert. Mischen ergibt hier keinen Sinn.
      if (!(await askGone(me))) return setStatus('local'), false;
      continue;
    }

    // Mischen und auf dem Gerät ablegen, in einem Zug (js/store.js)
    let plan = null;
    await store.change([META, BASE, ...KEYS], (v) => {
      plan = null;
      if (ownerOf(v[META]) !== me) return {}; // inzwischen gehört das Gerät einem anderen Konto
      const base = v[BASE]?.userId === me ? v[BASE] : null;
      if ((base?.at || null) !== (known?.at || null)) return (plan = 'nochmal'), {}; // ein anderer Tab hat gerade abgeglichen
      if (cloud.same && oldTab(v)) return (plan = 'nochmal'), {}; // ein alter Tab hat gerade gespeichert
      const patch = {};
      const local = {};
      const changed = [];
      let stand = base;
      if (cloud.row) {
        const at = cloud.row.updated_at;
        stand = { userId: me, at, alt: KEYS.filter((k) => isOld(k, cloud.row[COLUMNS[k]])) };
        for (const k of KEYS) {
          const theirs = fromColumn(k, cloud.row[COLUMNS[k]], at);
          // Ohne gemeinsamen Stand (erstes Mal, Gerät von vor v88) gelten bei den Einstellungen die der Cloud, außer hier wurde etwas geändert
          const dirty = !!v[META].dirty?.[k]; // gesetzt von v87
          // Hier vor dem ersten Abgleich geändert (offline): Nur diese Felder gewinnen gegen die Cloud
          const vorher = k === 'settings' && !base && !dirty ? v[META].vorher || null : null;
          local[k] = merge(k, isOld(k, v[k]) ? null : base?.[k] ?? vorher, v[k] ?? null, theirs, { mineWins: !!base || dirty || !!vorher });
          if (local[k] != null && !same(k, local[k], v[k])) changed.push(k);
          if (changed.includes(k) || isOld(k, v[k])) patch[k] = stamp(k, local[k], v[k]);
          stand[k] = remember(k, theirs);
        }
        patch[BASE] = stand;
        patch[META] = { ...v[META], userId: me, lastSyncedAt: stand.at, dirty: {}, vorher: undefined };
      } else for (const k of KEYS) local[k] = v[k] ?? null;
      const upload = KEYS.filter((k) => (stand ? !same(k, local[k], stand[k]) : !isEmpty(k, local[k])));
      // Was eine alte App geschrieben hat, beim ersten Hochladen gleich mit dem Stamm versehen (js/mischen.js)
      if (upload.length) upload.push(...(stand?.alt || []).filter((k) => !upload.includes(k)));
      plan = { local, stand, at: stand?.at || null, upload, changed, first: !base };
      return patch;
    }, { quiet: true });
    if (plan === 'nochmal') continue;
    if (!plan) return false;
    if (plan.changed.length) {
      announce(plan.changed);
      news = plan.first ? 'Deine Schrift wurde aus der Cloud geladen ✓' : 'Neuere Version aus der Cloud geladen ✓';
    }

    const payload = {};
    let tooBig = null;
    for (const k of plan.upload) {
      try {
        payload[COLUMNS[k]] = toColumn(k, plan.local[k], plan.stand?.[k]);
      } catch (err) {
        tooBig = err; // Vorlagen zu groß: Schrift und Einstellungen gehen trotzdem hoch
      }
    }
    if (Object.keys(payload).length) {
      const at = await upload(me, payload, plan.at);
      if (!at) continue; // jemand war schneller: neu holen, neu mischen
      const open = await store.change([META, BASE], (v) => {
        const base = v[BASE]?.userId === me ? v[BASE] : null;
        if (ownerOf(v[META]) !== me || (base?.at || null) !== plan.at) return {}; // ein anderer Tab ist schon weiter
        const stand = { font: null, settings: null, gnTemplate: null, ...base, userId: me, at, alt: (base?.alt || []).filter((k) => !(COLUMNS[k] in payload)) };
        for (const k of KEYS) if (COLUMNS[k] in payload) stand[k] = remember(k, { ...plan.local[k], stamm: payload[COLUMNS[k]]?.stamm });
        return { [BASE]: stand, [META]: { ...newMeta(v[META]), userId: me, lastSyncedAt: at, dirty: {}, vorher: undefined } };
      }, { quiet: true });
      if (!open[BASE]) continue;
    }
    if (news) toast(news, 'ok', 5000);
    if (tooBig) {
      toast(tooBig.message, 'error', 8000);
      return setStatus('error'), false;
    }
    // Wurde währenddessen weitergezeichnet?
    const now = await store.getAll([BASE, ...KEYS]);
    if (!isSafe(now, now[BASE] || null)) return schedulePush(), false;
    return setStatus('ok'), true;
  }
  if (mine()) throw new Error('Der Abgleich kommt gerade nicht durch, andere Geräte speichern gleichzeitig.');
  return false;
}

/** Nur schreiben, wenn die Zeile noch auf dem Stand `at` ist (null: noch keine Zeile). → neuer Stand oder null (jemand war schneller) */
async function upload(me, payload, at) {
  if (at) return rows(await sb.from(TABLE).update(payload).eq('user_id', me).eq('updated_at', at).select('updated_at'))?.[0]?.updated_at || null;
  const { data, error } = await sb.from(TABLE).insert({ user_id: me, ...payload }).select('updated_at').single();
  if (error?.code === '23505') return null; // ein anderes Gerät hat die Zeile gerade angelegt
  if (error) throw error;
  return data.updated_at;
}

// Die laufende App (js/main.js) liest neu ein, ohne die Seite zu laden: ein offenes Arbeitsblatt bleibt stehen.
const announce = (keys) => document.dispatchEvent(new CustomEvent('handschrift:data-replaced', { detail: { keys } }));

/** Das Konto wurde woanders geleert, hier liegt noch etwas. → true: entschieden, weiter abgleichen */
async function askGone(me) {
  const v = await store.getAll(KEYS);
  let answer = 'weg';
  if (KEYS.some((k) => k !== 'settings' && !isEmpty(k, v[k]))) {
    if (goneAsked) return false;
    goneAsked = true;
    answer = await ask({
      id: 'gone-dialog',
      title: 'Deine Daten in der Cloud wurden gelöscht',
      text: ['Auf diesem Gerät ist deine Schrift noch da. Was soll damit passieren?'],
      buttons: [
        { value: 'hoch', label: 'Behalten und wieder hochladen', kind: 'primary' },
        { value: 'weg', label: 'Auch hier löschen', kind: 'danger' },
      ],
    });
    if (!answer || user?.id !== me) return false; // ohne Antwort: nichts tun, beim nächsten Öffnen wieder fragen
    goneAsked = false;
  }
  await store.change([META, BASE, ...KEYS], (x) => {
    if (ownerOf(x[META]) !== me) return {};
    const patch = { [BASE]: null, [META]: { ...x[META], userId: null, lastSyncedAt: null, dirty: {} } };
    if (answer === 'weg') for (const k of ['font', 'gnTemplate']) patch[k] = stamp(k, emptyValue(k), x[k]);
    return patch;
  }, { quiet: true });
  if (answer === 'weg') announce(['font', 'gnTemplate']);
  return true;
}

function schedulePush(delay = PUSH_DELAY) {
  clearTimeout(pushTimer);
  if (delay) setStatus('pending');
  pushTimer = setTimeout(syncNow, delay);
}

function syncFailed(err) {
  console.warn('Cloud-Sync fehlgeschlagen', err);
  const offline = !navigator.onLine || /fetch|network|load failed/i.test(String(err && (err.message || err)));
  setStatus(offline ? 'offline' : 'error');
  clearTimeout(retryTimer);
  retryTimer = setTimeout(syncNow, offline ? 20000 : 60000);
  return false;
}

// ------------------------------------------------------------------ UI
const STATUS_TEXT = {
  local: 'Nur auf diesem Gerät',
  pending: 'Änderungen werden gespeichert …',
  syncing: 'Wird mit der Cloud abgeglichen …',
  ok: 'In der Cloud gespeichert ✓',
  offline: 'Offline – wird später gespeichert',
  error: 'Cloud-Fehler – wird erneut versucht',
};

function setStatus(s) {
  status = s;
  if (!el.status) return;
  el.status.textContent = user || s === 'offline' ? STATUS_TEXT[s] : '';
  el.status.dataset.state = s;
  if (el.dlgStatus) el.dlgStatus.textContent = STATUS_TEXT[s];
}

function buildUi() {
  const slot = document.getElementById('account');
  if (!slot) return;
  slot.innerHTML = `
    <span id="sync-status" class="sync-status" aria-live="polite"></span>
    <button type="button" id="account-btn" class="btn small account-btn">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10.5a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6.4 10.1 4 4 0 0 0 7 18Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
      <span id="account-label">Konto</span>
    </button>`;
  el.status = slot.querySelector('#sync-status');
  el.btn = slot.querySelector('#account-btn');
  el.label = slot.querySelector('#account-label');
  el.btn.onclick = () => openDialog('account');

  const dlg = document.createElement('dialog');
  dlg.id = 'account-dialog';
  dlg.className = 'cloud-dialog';
  document.body.append(dlg);
  el.dlg = dlg;
  renderAccount();

}

function renderAccount() {
  if (!el.label) return;
  el.label.textContent = 'Konto';
  const email = accountEmail();
  el.btn.title = email ? `Angemeldet als ${email}` : 'Dein Konto';
  setStatus(status);
}

// Konto für den Dialog, auch offline (ohne Supabase): aus dem Merker der Anmeldung.
function lastUser() {
  try {
    return JSON.parse(localStorage.getItem('handschrift.lastUser') || 'null');
  } catch (_) {
    return null;
  }
}
const accountEmail = () => (user || lastUser())?.email || '';

function openDialog(view) {
  const dlg = el.dlg;
  if (!dlg) return;
  if (!sb) connect();
  dlg.innerHTML = views[view]();
  el.dlgStatus = dlg.querySelector('[data-status]');
  bind[view]?.(dlg);
  if (!dlg.open) dlg.showModal();
  setStatus(status);
  if (view === 'account') document.dispatchEvent(new CustomEvent('handschrift:account', { detail: { dialog: dlg } }));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const views = {
  account: () => `
    <div class="cloud-form">
      <h2>Dein Konto</h2>
      <p>Angemeldet als <b>${esc(accountEmail())}</b></p>
      <p class="muted small" data-status></p>
      <p class="muted small" data-pages hidden></p>
      <p class="muted small">Deine Buchstaben, Einstellungen und die GoodNotes-Vorlage werden automatisch gespeichert. Auf einem anderen iPad einfach mit derselben E-Mail anmelden.</p>
      <div class="cloud-actions">
        <button type="button" class="btn" data-act="sync"${sb && user ? '' : ' disabled'}>Jetzt abgleichen</button>
        <button type="button" class="btn" data-chat>Mit ChatGPT verbinden</button>
        <button type="button" class="btn" data-invite>Freunde einladen</button>
        <button type="button" class="btn danger" data-act="signout">Abmelden</button>
      </div>
      <p class="muted small">Auf fremden iPads oder in der Schule nach dem Benutzen abmelden. Dabei kannst du deine Schrift auch vom Gerät löschen.</p>
      <p class="cloud-msg" role="alert" data-error hidden></p>
      <div class="cloud-actions between">
        <span class="cloud-links">
          <button type="button" class="link" data-act="export">Meine Daten herunterladen</button>
          <button type="button" class="link danger" data-act="delete">Konto löschen</button>
        </span>
        <button type="button" class="link" data-act="close">Schließen</button>
      </div>
    </div>`,
};

const bind = {
  account(dlg) {
    dlg.querySelector('[data-act="sync"]').onclick = () => syncNow();
    const me = user || lastUser();
    const busy = (act, label, fn) => {
      const b = dlg.querySelector(`[data-act="${act}"]`);
      b.onclick = async () => {
        const was = b.textContent;
        b.disabled = true;
        b.textContent = label;
        dlg.querySelector('[data-error]').hidden = true;
        try {
          if (await fn()) dlg.close();
        } catch (err) {
          console.error(err);
          const msg = dlg.querySelector('[data-error]');
          msg.textContent = err?.message || 'Das hat nicht geklappt.';
          msg.hidden = false;
        }
        b.disabled = false;
        b.textContent = was;
      };
    };
    busy('signout', 'Sichern …', async () => (await dialogs()).signOutDialog({ me, flush, signOut, wipe: () => signOutAndWipe(me?.id) }));
    busy('export', 'Einen Moment …', async () => (await dialogs()).exportData({ me, flush, close: () => dlg.close() }));
    busy('delete', 'Einen Moment …', async () => (await dialogs()).deleteDialog({ me, deleteAccount }));
    dlg.querySelector('[data-act="close"]').onclick = () => dlg.close();
  },
};

function appUrl() {
  return location.origin + location.pathname;
}

// German message for every Supabase auth error (by error code where available, else by text).
export function authError(err) {
  const m = String((err && err.message) || err || '');
  const code = String((err && err.code) || '');
  const is = (codes, re) => codes.split(' ').includes(code) || re.test(m);
  const wait = m.match(/after (\d+) seconds?/i);
  if (wait) return `Bitte warte noch ${wait[1]} Sekunden und probier es dann nochmal.`;
  if (is('invalid_credentials', /invalid login credentials/i)) return 'E-Mail oder Passwort stimmt nicht.';
  if (is('email_not_confirmed', /email not confirmed/i)) return 'Deine E-Mail ist noch nicht bestätigt.';
  if (is('user_already_exists email_exists', /already registered|already been registered|already exists/i))
    return 'Für diese E-Mail gibt es schon ein Konto – melde dich an.';
  if (is('weak_password', /password should be at least|weak password|password should contain/i))
    return 'Das Passwort ist zu schwach – nimm mindestens 8 Zeichen, am besten mit Zahlen.';
  if (is('same_password', /should be different from the old/i)) return 'Das neue Passwort muss anders sein als das alte.';
  if (is('otp_expired', /token has expired|otp.*(expired|invalid)|invalid.*token/i)) return 'Der Code stimmt nicht oder ist abgelaufen. Lass dir eine neue Mail schicken.';
  if (is('email_address_invalid validation_failed', /invalid format|unable to validate email|invalid email/i)) return 'Diese E-Mail-Adresse sieht nicht richtig aus.';
  if (is('email_address_not_authorized', /not authorized/i)) return 'An diese E-Mail-Adresse kann gerade keine Mail geschickt werden.';
  if (is('over_email_send_rate_limit', /email rate limit/i)) return 'Gerade wurden zu viele E-Mails verschickt – probier es in einer Stunde nochmal.';
  if (/error sending .*email|sending email/i.test(m)) return 'Die E-Mail konnte gerade nicht verschickt werden – probier es gleich nochmal.';
  if (is('signup_disabled email_provider_disabled', /signups? not allowed|signups? (are )?disabled/i)) return 'Neue Konten können gerade nicht erstellt werden.';
  if (is('user_not_found', /user not found/i)) return 'Für diese E-Mail gibt es kein Konto.';
  if (is('session_not_found session_expired refresh_token_not_found', /session missing|session not found|session.*expired/i))
    return 'Deine Anmeldung ist abgelaufen – bitte melde dich neu an.';
  if (is('user_banned', /banned/i)) return 'Dieses Konto ist gesperrt.';
  if (is('over_request_rate_limit', /rate limit|too many/i)) return 'Zu viele Versuche – warte kurz und probier es nochmal.';
  if (/fetch|network|load failed|offline|timed? ?out/i.test(m)) return 'Keine Internetverbindung – probier es gleich nochmal.';
  if (/password/i.test(m) && /required|missing|empty/i.test(m)) return 'Bitte gib ein Passwort ein.';
  if (/email/i.test(m) && /required|missing|empty/i.test(m)) return 'Bitte gib deine E-Mail ein.';
  return `Das hat nicht geklappt (${m || 'unbekannter Fehler'}).`;
}

export function isMailSendError(err) {
  return /error sending .*email|sending email|not authorized/i.test(String((err && (err.raw || err.message)) || ''));
}
