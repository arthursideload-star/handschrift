// Login + cloud sync (Supabase). Login is required (see js/auth-gate.js, which
// shows the full-screen gate and uses the auth functions exported here).
// IndexedDB (store.js) stays the source the app reads from; this module only
// mirrors 'font', 'settings' and 'gnTemplate' to the user's own cloud row.
//
// Safety rules of the sync:
//  * Local data has ONE owner (localStorage 'handschrift.owner', survives sign-out).
//    When another account signs in, the previous person's data is wiped from this
//    device first (claimLocalData) and never uploaded. Only data without an owner
//    (drawn before the first login) is adopted by the first account.
//  * Uploads are compare-and-swap: UPDATE … WHERE updated_at = <last synced value>.
//    If the row changed meanwhile (another device), nothing is overwritten – the normal
//    fetch/conflict flow (doSync) runs instead.
//  * Known limitation: there are no tombstones. A letter variant deleted on one device
//    can come back when the user explicitly chooses "Zusammenführen" in the conflict
//    dialog (union of both sides). Without that choice a deletion is never undone:
//    CAS either uploads the deletion or asks.
import * as store from './store.js';
import { toast, deliverFiles } from './util.js';
import { templatesToColumn, templatesFromColumn, templatesSignature, mergeTemplates, checkTemplateSize } from './templates.js';

// Public project settings. The publishable key is meant to be in the page –
// Row Level Security in the database makes sure everybody only sees their own row.
const SUPABASE_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
const SUPABASE_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp';
const SUPABASE_JS = new URL('./vendor/supabase.js', import.meta.url).href; // selbst ausgeliefert (früher jsDelivr-CDN)
export const AUTH_STORAGE_KEY = 'handschrift.auth';
const OWNER_KEY = 'handschrift.owner'; // id of the account the local data belongs to
const LAST_USER_KEY = 'handschrift.lastUser';
// localStorage keys (prefix) that survive a wipe: login session, offline-entry marker, tour, owner.
const KEEP_PREFIXES = [AUTH_STORAGE_KEY, LAST_USER_KEY, 'handschrift.tourDone', OWNER_KEY];

// Reject too-large template lists when they are saved (instead of silently blocking the sync later).
store.setValidator('gnTemplate', checkTemplateSize);

const TABLE = 'fonts';
const META_KEY = 'cloudMeta';
const KEYS = { font: 'font', settings: 'settings', gnTemplate: 'template' }; // local key -> column
const PUSH_DELAY = 1500;

let sb = null; // supabase client (loaded lazily, so offline start never breaks)
let user = null;
let status = 'local';
let statusDetail = '';
let pendingN = 0; // number of local changes not uploaded yet
let pushing = false;
let pushAgain = false;
let pushTimer = 0;
let retryTimer = 0;
let failCount = 0;
let syncing = null;
let connecting = null;
let attempts = 0;
let syncHeld = false; // true while a new password is set after a reset link
let appReady = false; // the app (main.js init) has read the local data already
let ignoreChanges = false; // local data was just wiped, a reload follows
let listener = () => {};
let el = {};
let lastToast = { msg: '', at: 0 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ meta (persisted sync bookkeeping)
// { userId, lastSyncedAt, dirty: { font: seq, … }, seq }
const emptyMeta = () => ({ userId: null, lastSyncedAt: null, dirty: {}, seq: 0 });

async function getMeta() {
  const m = (await store.get(META_KEY).catch(() => null)) || {};
  return { ...emptyMeta(), ...m, dirty: { ...(m.dirty || {}) } };
}

async function saveMeta(meta) {
  pendingN = Object.keys(meta.dirty || {}).length;
  await store.set(META_KEY, meta, { quiet: true });
  setStatus(status, statusDetail);
}

// Read-modify-write of the meta record, one at a time (change events and uploads overlap).
let metaChain = Promise.resolve();
function updateMeta(fn) {
  const run = metaChain.then(async () => {
    const meta = await getMeta();
    await fn(meta);
    await saveMeta(meta);
    return meta;
  });
  metaChain = run.catch(() => {});
  return run;
}

const markDirty = (localKey) =>
  updateMeta((meta) => {
    meta.seq = (meta.seq || 0) + 1;
    meta.dirty[localKey] = meta.seq;
  });

// ------------------------------------------------------------------ owner of the local data
const lsGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch (_) {
    return null;
  }
};

/** Account id the local data belongs to (null = drawn before any login). */
export const getOwner = () => lsGet(OWNER_KEY) || null;

function setOwner(id) {
  try {
    localStorage.setItem(OWNER_KEY, id);
  } catch (_) {
    /* private mode */
  }
}

function lastUserId() {
  try {
    return JSON.parse(lsGet(LAST_USER_KEY) || 'null')?.id || null;
  } catch (_) {
    return null;
  }
}

// Remove everything of the previous person: IndexedDB (font, cursive, settings, templates,
// backup, sync bookkeeping) and the app's text fields in localStorage.
async function wipeLocalData() {
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  await store.clear().catch((err) => console.warn('Lokale Daten löschen fehlgeschlagen', err));
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('handschrift.') && !KEEP_PREFIXES.some((p) => k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch (_) {
    /* private mode */
  }
  pendingN = 0;
}

let claimId = null;
let claimP = null;

/**
 * Must run when an account is signed in and BEFORE its sync (and before the app reads the
 * local data): makes sure this device's data belongs to `u`.
 * Resolves to 'same' | 'adopted' (data without owner now belongs to u) | 'wiped' (data of
 * another account removed) | 'reload' (the page is reloading to drop in-memory data).
 */
export function claimLocalData(u) {
  if (!u) return Promise.resolve('same');
  if (claimId === u.id && claimP) return claimP;
  claimId = u.id;
  claimP = (async () => {
    let owner = getOwner();
    if (!owner) owner = (await getMeta()).userId || lastUserId(); // data of older app versions
    if (!owner) {
      setOwner(u.id);
      return 'adopted';
    }
    if (owner === u.id) {
      setOwner(u.id);
      return 'same';
    }
    ignoreChanges = true;
    await wipeLocalData();
    setOwner(u.id);
    if (appReady) {
      // The page still holds the other person's letters/text in memory: start clean.
      try {
        sessionStorage.setItem('handschrift.cloudToast', 'Die Daten des vorherigen Kontos wurden von diesem Gerät entfernt.');
      } catch (_) {
        /* ignore */
      }
      location.reload();
      return 'reload';
    }
    ignoreChanges = false;
    return 'wiped';
  })();
  return claimP;
}

// main.js has read the local data (auth-gate calls this after init): from now on cloud data
// that replaces the local copy needs a reload / refresh of the UI.
export const setAppReady = () => (appReady = true);

// ------------------------------------------------------------------ public API
// `onEvent(type, payload)` tells the login gate what happens:
//   'ready'        – Supabase client loaded
//   'unavailable'  – Supabase JS could not be loaded (offline / CDN down), retries later
//   'auth'         – { event, user } after every auth change (user null = signed out)
export function initCloud(onEvent) {
  if (onEvent) listener = onEvent;
  buildUi();
  getMeta().then((m) => {
    pendingN = Object.keys(m.dirty).length;
    setStatus(status, statusDetail);
  });
  // Every local change to font/settings/template marks it for upload.
  store.onChange((key) => {
    if (!(key in KEYS) || ignoreChanges) return;
    markDirty(key).then(() => user && schedulePush());
  });
  connect();
  // Back online: always fetch first (syncNow), never upload blindly.
  window.addEventListener('online', () => (sb ? user && syncNow() : connect()));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && user) refreshFromCloud();
  });
}

export const getUser = () => user;
// Pause syncing (e.g. while the "Neues Passwort" screen is open), resume with holdSync(false) + syncNow().
export const holdSync = (on) => (syncHeld = !!on);
export const isConnected = () => !!sb;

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
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_STORAGE_KEY },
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
      setTimeout(() => onAuth(event, session), 0);
    });
    return true;
  })();
  return connecting;
}

// Tokens from mail links (#access_token=…&type=recovery) must not stay in the address bar / history.
function stripAuthHash() {
  if (/(^|[#&])(access_token|refresh_token|provider_token|token_hash|type|expires_in|token_type)=/.test(location.hash)) {
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (_) {
      /* ignore */
    }
  }
}

async function onAuth(event, session) {
  stripAuthHash(); // supabase-js has processed the URL by now
  const next = session?.user || null;
  if (event === 'SIGNED_OUT' || !next) {
    user = null;
    claimId = claimP = null;
    setStatus('local');
    renderAccount();
    listener('auth', { event, user: null });
    return;
  }
  const changedUser = !user || user.id !== next.id;
  user = next;
  renderAccount();
  listener('auth', { event, user });
  // While a new password is being set the gate stays up; sync afterwards.
  if (changedUser && event !== 'PASSWORD_RECOVERY' && !syncHeld) await syncNow();
}

// The server rejected our token (expired session, refresh token revoked / invalid):
// treat as signed out. Local changes stay (they belong to this account and sync after
// the next login). The gate shows "Bitte melde dich neu an …". No retry loop.
let expiring = false;
async function handleExpired() {
  if (expiring) return;
  expiring = true;
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  try {
    await sb?.auth.signOut({ scope: 'local' }).catch(() => {});
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (_) {
      /* ignore */
    }
    if (user) await onAuth('SIGNED_OUT', null);
  } finally {
    expiring = false;
  }
}

function isAuthExpired(err) {
  if (!err) return false;
  const m = String(err.message || err);
  return (
    err.status === 401 ||
    err.code === 'PGRST301' ||
    err.code === 'PGRST303' ||
    /jwt (expired|invalid)|invalid jwt|invalid refresh token|refresh_token_not_found|refresh token not found|session.*(expired|not found)/i.test(m)
  );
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
// { exists: true } when the address already has an account (Supabase hides that behind a
// fake user without identities). The gate must show the SAME neutral "Check deine E-Mails"
// screen for both, so nobody can find out which addresses are registered.
// `consent` = { consent_at, age_16 } is stored in the user metadata (privacy policy read, age notice).
export async function signUp(email, password, consent = null) {
  const options = { emailRedirectTo: appUrl() };
  if (consent) options.data = consent;
  let data;
  try {
    data = check(await client().auth.signUp({ email, password, options }));
  } catch (err) {
    if (/user_already_exists|email_exists/.test(err.code || '')) return { session: null, exists: true };
    throw err;
  }
  if (!data.session && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return { session: null, exists: true };
  return { session: data.session || null, exists: false };
}

// 6-digit code from the confirmation mail (template must contain {{ .Token }}).
export async function verifySignupCode(email, token) {
  return check(await client().auth.verifyOtp({ email, token, type: 'signup' }));
}

export async function resendSignup(email) {
  return check(await client().auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl() } }));
}

export async function sendPasswordReset(email) {
  return check(await client().auth.resetPasswordForEmail(email, { redirectTo: appUrl() }));
}

export async function updatePassword(password) {
  return check(await client().auth.updateUser({ password }));
}

// Signs out. Online: on all devices (scope 'global', so the session is dead on the server
// too); offline or if that fails: on this device only. The local letters stay (they belong
// to this account; another account signing in later wipes them, see claimLocalData).
export async function signOut() {
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  // Last chance to upload what was just drawn (while the token is still valid).
  if (user && sb && navigator.onLine && pendingN) await Promise.race([push().catch(() => {}), sleep(4000)]);
  // The offline entry marker goes first: whatever happens next, nobody gets in offline.
  try {
    localStorage.removeItem(LAST_USER_KEY);
  } catch (_) {
    /* ignore */
  }
  if (sb) {
    const online = navigator.onLine;
    let res = await sb.auth.signOut({ scope: online ? 'global' : 'local' }).catch((err) => ({ error: err }));
    if (res.error && online) res = await sb.auth.signOut({ scope: 'local' }).catch((err) => ({ error: err }));
    if (res.error) console.warn('Abmelden beim Server fehlgeschlagen', res.error);
  }
  // Without network (or without the Supabase library) the session would survive: drop it here.
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (_) {
    /* ignore */
  }
  const wasUser = user;
  user = null;
  claimId = claimP = null;
  setStatus('local');
  renderAccount();
  if (wasUser || !sb) listener('auth', { event: 'SIGNED_OUT', user: null });
}

// ------------------------------------------------------------------ account deletion + data export
export const DELETED_KEY = 'handschrift.deletedNotice'; // sessionStorage: shown once on the login gate after a reload

// Removes everything this app keeps on the device: IndexedDB and all handschrift.* localStorage keys
// (login token, owner marker, texts, tour flag …).
async function wipeAllLocalData() {
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  await store.clear().catch((err) => console.warn('IndexedDB leeren fehlgeschlagen', err));
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('handschrift.')) localStorage.removeItem(k);
  } catch (_) {
    /* storage blocked */
  }
}

// Deletes the account on the server (Edge Function "delete-account", user JWT), then wipes local data
// and reloads into the login gate.
export async function deleteAccount() {
  if (!sb || !user) throw new Error('Keine Verbindung zum Server. Bist du online?');
  const { error } = await sb.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    const e = new Error('Das Konto konnte nicht gelöscht werden. Bist du online? Probier es gleich nochmal.');
    e.raw = String(error.message || '');
    throw e;
  }
  const keepSb = sb;
  user = null; // stops any pending upload
  await wipeAllLocalData();
  await keepSb.auth.signOut({ scope: 'local' }).catch(() => {});
  await wipeAllLocalData(); // the sign-out may have written bookkeeping again
  sessionStorage.setItem(DELETED_KEY, 'Dein Konto und alle Daten wurden gelöscht.');
  location.reload();
}

// JSON file with everything stored about this account (Art. 15/20 DSGVO).
export async function exportData() {
  let row = null;
  if (sb && user) {
    try {
      row = await fetchRow();
    } catch (err) {
      console.warn('Cloud-Daten für den Export nicht geladen', err);
    }
  }
  const local = await readLocal();
  let templates = null;
  try {
    templates = await toColumn('gnTemplate', local.gnTemplate);
  } catch (_) {
    templates = row ? row.template ?? null : null;
  }
  const data = {
    exportiert_am: new Date().toISOString(),
    konto: { email: accountEmail(), id: user ? user.id : null, created_at: (user && user.created_at) || null },
    font: local.font,
    cursive: (local.font && local.font.cursive) || null,
    settings: local.settings,
    templates,
    cloud: row,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File([JSON.stringify(data, null, 2)], `handschrift-daten-${stamp}.json`, { type: 'application/json' });
  return deliverFiles([file]);
}

// ------------------------------------------------------------------ local data helpers
async function readLocal() {
  const [font, settings, tpl] = await Promise.all([store.get('font'), store.get('settings'), store.get('gnTemplate')]);
  return { font: font || null, settings: settings || null, gnTemplate: tpl || null };
}

const glyphsOf = (font) => (font && font.glyphs) || {};
const cursiveOf = (font) => (font && font.cursive && font.cursive.glyphs) || {};

/** Number of characters with at least one variant: Druckschrift + Schreibschrift. */
export const fontCount = (font) => Object.keys(glyphsOf(font)).length + Object.keys(cursiveOf(font)).length;

/** Same letters (print and cursive)? */
export const fontEqual = (a, b) =>
  JSON.stringify(glyphsOf(a)) === JSON.stringify(glyphsOf(b)) && JSON.stringify(cursiveOf(a)) === JSON.stringify(cursiveOf(b));

// GoodNotes templates: a list { version: 2, items } (old single { name, b64 } is still read).
async function toColumn(localKey, value) {
  if (localKey !== 'gnTemplate') return value ?? null;
  return templatesToColumn(value);
}

function fromColumn(localKey, value) {
  if (localKey !== 'gnTemplate') return value ?? null;
  return templatesFromColumn(value);
}

// Union of two glyph maps; identical variants are kept once.
function mergeGlyphMaps(a, b) {
  const glyphs = {};
  for (const src of [a, b]) {
    for (const [ch, list] of Object.entries(src || {})) {
      const seen = new Set((glyphs[ch] || []).map((v) => JSON.stringify(v)));
      for (const v of list || []) {
        const k = JSON.stringify(v);
        if (!seen.has(k)) {
          seen.add(k);
          (glyphs[ch] ||= []).push(v);
        }
      }
    }
  }
  return glyphs;
}

/** All variants of both fonts, print AND cursive (font.cursive.glyphs). */
export function mergeFonts(a, b) {
  const out = { version: 1, glyphs: mergeGlyphMaps(glyphsOf(a), glyphsOf(b)) };
  const cursive = mergeGlyphMaps(cursiveOf(a), cursiveOf(b));
  if (Object.keys(cursive).length) out.cursive = { glyphs: cursive };
  return out;
}

// Write data into the local cache (without triggering an upload). When the app already
// shows the old data, reload the page (or, without IndexedDB, tell main.js to re-read).
// Resolves to true when the page is reloading.
async function writeLocal(data, message) {
  for (const key of Object.keys(KEYS)) {
    if (!(key in data)) continue;
    if (data[key] == null) await store.del(key, { quiet: true });
    else await store.set(key, data[key], { quiet: true });
  }
  if (!appReady) {
    // The app has not read its data yet (login gate still up): it will see the new data.
    toast(message, 'ok', 5000);
    return false;
  }
  if (store.isMemoryOnly()) {
    // No IndexedDB: a reload would throw the data away again (and sync again → reload loop).
    document.dispatchEvent(new CustomEvent('handschrift:data-replaced'));
    toast(message, 'ok', 5000);
    return false;
  }
  sessionStorage.setItem('handschrift.cloudToast', message);
  location.reload();
  return true;
}

// ------------------------------------------------------------------ sync on login / on return
async function fetchRow() {
  const { data, error } = await sb.from(TABLE).select('*').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}

export function syncNow() {
  if (syncHeld || !user || !sb) return Promise.resolve();
  if (!syncing) syncing = doSync().finally(() => (syncing = null));
  return syncing;
}

const sameData = (a, b) =>
  Object.keys(KEYS).every((k) =>
    k === 'gnTemplate' ? templatesSignature(a[k]) === templatesSignature(b[k]) : JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null),
  );

async function doSync(depth = 0) {
  if (!user) return;
  setStatus('syncing');
  if ((await claimLocalData(user)) === 'reload') return;
  let row;
  try {
    row = await fetchRow();
  } catch (err) {
    return pushFailed(err);
  }
  const meta = await getMeta();
  const local = await readLocal();
  const sameUser = meta.userId === user.id;
  const dirty = Object.keys(meta.dirty).length > 0;

  if (!row) {
    // Nothing in the cloud (yet / any more): upload what this device has (INSERT).
    const dirtyAll = allDirty(local, meta);
    await saveMeta({ ...meta, userId: user.id, lastSyncedAt: null, dirty: dirtyAll });
    if (Object.keys(dirtyAll).length) return pushInSync(depth);
    return setStatus('ok');
  }

  const cloud = {
    font: row.font,
    settings: row.settings,
    gnTemplate: fromColumn('gnTemplate', row.template),
  };

  if (sameUser) {
    if (row.updated_at === meta.lastSyncedAt) return dirty ? pushInSync(depth) : setStatus('ok');
    if (!dirty) return adoptCloud(cloud, local, row.updated_at, 'Neuere Version aus der Cloud geladen ✓', depth);
    // Changed here (offline) AND in the cloud (another device). Often that is no real conflict:
    const auto = autoResolve(local, cloud, meta.dirty);
    if (auto) return applyData(auto.data, local, row.updated_at, auto.dirty, 'Änderungen von mehreren Geräten zusammengefügt ✓', depth);
    // Both sides changed the letters: ask below.
  } else {
    // First login on this device (data without owner) or sync bookkeeping was lost.
    const localHas = fontCount(local.font) > 0;
    const cloudHas = fontCount(cloud.font) > 0;
    if (!localHas) return adoptCloud(cloud, local, row.updated_at, 'Deine Schrift wurde aus der Cloud geladen ✓', depth);
    if (!cloudHas) return uploadLocal(local, cloud, meta, row.updated_at, depth);
    if (fontEqual(local.font, cloud.font)) return adoptCloud(cloud, local, row.updated_at, 'Mit der Cloud verbunden ✓', depth);
  }

  const choice = await askConflict(fontCount(local.font), fontCount(cloud.font));
  if (choice === 'cloud') return adoptCloud(cloud, local, row.updated_at, 'Schrift aus der Cloud übernommen ✓', depth);
  if (choice === 'local') return uploadLocal(local, cloud, meta, row.updated_at, depth);
  // merge: union of all variants of both sides (print + cursive) and of the templates.
  // This is the only place where a deletion can be undone (see the note at the top).
  const merged = {
    font: mergeFonts(cloud.font, local.font),
    settings: meta.dirty.settings ? local.settings ?? cloud.settings : cloud.settings ?? local.settings,
    gnTemplate: mergeTemplates(cloud.gnTemplate, local.gnTemplate),
  };
  return applyData(merged, local, row.updated_at, allDirty(merged, meta), 'Schriften zusammengeführt ✓ – wird hochgeladen …', depth);
}

function allDirty(data, meta) {
  const dirty = {};
  for (const k of Object.keys(KEYS)) if (data[k] != null) dirty[k] = ++meta.seq;
  return dirty;
}

// Local and cloud both changed: combine without asking when the letters did not change on
// both sides. Cloud wins for what was not touched here, local wins for what was.
// Returns { data, dirty } or null (the letters differ on both sides → ask).
function autoResolve(local, cloud, dirtyMap) {
  const fontDirty = 'font' in dirtyMap;
  if (fontDirty && !fontEqual(local.font, cloud.font) && fontCount(cloud.font) > 0) return null;
  const data = {
    font: fontDirty ? local.font : cloud.font,
    settings: 'settings' in dirtyMap ? local.settings : cloud.settings,
    gnTemplate: 'gnTemplate' in dirtyMap ? (local.gnTemplate ? mergeTemplates(local.gnTemplate, cloud.gnTemplate) : null) : cloud.gnTemplate,
  };
  const dirty = {};
  let seq = Math.max(0, ...Object.values(dirtyMap));
  for (const k of Object.keys(KEYS)) {
    if (!(k in dirtyMap)) continue;
    const differs = k === 'gnTemplate' ? templatesSignature(data[k]) !== templatesSignature(cloud[k]) : JSON.stringify(data[k] ?? null) !== JSON.stringify(cloud[k] ?? null);
    if (differs) dirty[k] = dirtyMap[k] || ++seq;
  }
  return { data, dirty };
}

// Make `data` the local state, remember `updatedAt` as the synced cloud version and keep
// `dirty` marked for upload.
async function applyData(data, local, updatedAt, dirty, message, depth) {
  const meta = await getMeta();
  await saveMeta({ ...meta, userId: user.id, lastSyncedAt: updatedAt, dirty });
  const hasDirty = Object.keys(dirty).length > 0;
  if (sameData(data, local)) return hasDirty ? pushInSync(depth) : setStatus('ok');
  if (await writeLocal(data, message)) return; // page reloads, the upload happens afterwards
  return hasDirty ? pushInSync(depth) : setStatus('ok');
}

async function adoptCloud(cloud, local, updatedAt, message, depth) {
  const data = {
    font: cloud.font ?? local.font,
    settings: cloud.settings ?? local.settings,
    gnTemplate: cloud.gnTemplate ?? local.gnTemplate,
  };
  const meta = await getMeta();
  const dirty = {};
  // Keep local-only pieces (e.g. template not yet in the cloud) for upload.
  for (const k of Object.keys(KEYS)) if (cloud[k] == null && local[k] != null) dirty[k] = ++meta.seq;
  return applyData(data, local, updatedAt, dirty, message, depth);
}

async function uploadLocal(local, cloud, meta, updatedAt, depth) {
  // Keep the cloud template if this device has none.
  const data = { ...local, gnTemplate: local.gnTemplate ?? cloud.gnTemplate };
  if (!local.gnTemplate && cloud.gnTemplate) await store.set('gnTemplate', cloud.gnTemplate, { quiet: true });
  const dirtyData = allDirty(data, meta);
  await saveMeta({ ...meta, userId: user.id, lastSyncedAt: updatedAt, dirty: dirtyData });
  return pushInSync(depth);
}

async function refreshFromCloud() {
  if (syncing || pushing || syncHeld || !user || !sb) return;
  const meta = await getMeta();
  if (Object.keys(meta.dirty).length) return syncNow(); // fetch first, then upload (never blind)
  try {
    const { data, error } = await sb.from(TABLE).select('updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (data && data.updated_at !== meta.lastSyncedAt) await syncNow();
    else setStatus('ok');
  } catch (err) {
    pushFailed(err);
  }
}

// ------------------------------------------------------------------ upload
function schedulePush(delay = PUSH_DELAY) {
  clearTimeout(pushTimer);
  setStatus('pending');
  pushTimer = setTimeout(async () => {
    // 'conflict' = the row changed in the cloud since we last synced → fetch + merge flow.
    if ((await push()) === 'conflict') await syncNow();
  }, delay);
}

// Upload inside a sync run: a conflict starts the sync over (fetch the row again), at most twice.
async function pushInSync(depth) {
  const r = await push();
  if (r !== 'conflict') return;
  if (depth < 2) return doSync(depth + 1);
  return pushFailed(new Error('Die Cloud wurde gerade von einem anderen Gerät geändert. Wird gleich nochmal abgeglichen.'));
}

/**
 * Upload the marked changes with compare-and-swap:
 *   UPDATE … WHERE user_id = me AND updated_at = <value we synced last>   (or INSERT if no row yet).
 * Never overwrites a newer cloud version. Resolves to 'ok' | 'conflict' | 'error' | 'skipped'.
 * Columns are sent separately from each other's problems: a too-large GoodNotes template
 * does not stop letters and settings from syncing (it stays marked and is reported).
 */
async function push() {
  if (!user || !sb) return 'skipped';
  if (pushing) {
    pushAgain = true;
    return 'skipped';
  }
  pushing = true;
  clearTimeout(retryTimer);
  const uid = user.id;
  let result = 'ok';
  try {
    if ((await claimLocalData(user)) === 'reload') return 'skipped';
    if (getOwner() !== uid) return 'skipped'; // never upload data that is not this account's
    const meta = await getMeta();
    const sent = { ...meta.dirty };
    const keys = Object.keys(sent);
    if (!keys.length) {
      setStatus('ok');
      return 'ok';
    }
    setStatus('syncing');
    const payload = {};
    const blocked = {};
    for (const k of keys) {
      try {
        const value = await store.get(k);
        if (k === 'gnTemplate') checkTemplateSize(value);
        payload[KEYS[k]] = await toColumn(k, value);
      } catch (err) {
        blocked[k] = String((err && err.message) || err);
      }
    }
    const sendable = keys.filter((k) => !(k in blocked));
    let updatedAt = meta.lastSyncedAt;
    if (sendable.length) {
      if (meta.lastSyncedAt) {
        const { data, error } = await sb.from(TABLE).update(payload).eq('user_id', uid).eq('updated_at', meta.lastSyncedAt).select('updated_at');
        if (error) throw error;
        if (!data || !data.length) {
          pushAgain = false;
          return (result = 'conflict');
        }
        updatedAt = data[0].updated_at;
      } else {
        const { data, error } = await sb.from(TABLE).insert({ user_id: uid, ...payload }).select('updated_at').single();
        if (error) {
          if (error.code === '23505') {
            pushAgain = false;
            return (result = 'conflict'); // somebody else created the row first
          }
          throw error;
        }
        updatedAt = data.updated_at;
      }
    }
    const now = await updateMeta((m) => {
      for (const k of sendable) if (m.dirty[k] === sent[k]) delete m.dirty[k];
      if (sendable.length) {
        m.lastSyncedAt = updatedAt;
        m.userId = uid;
      }
    });
    failCount = 0;
    const left = Object.keys(now.dirty).filter((k) => !(k in blocked));
    if (Object.keys(blocked).length) {
      const msg = Object.values(blocked)[0];
      setStatus('error', `${msg} Buchstaben und Einstellungen sind gespeichert.`);
      notify(`${msg} Deine Buchstaben und Einstellungen werden trotzdem gespeichert.`);
    } else {
      setStatus(left.length ? 'pending' : 'ok');
    }
    if (left.length) pushAgain = true;
    return result;
  } catch (err) {
    pushFailed(err);
    return (result = 'error');
  } finally {
    pushing = false;
    if (pushAgain) {
      pushAgain = false;
      schedulePush(300);
    }
  }
}

// Visible message for the user (toast), not more than once a minute for the same text.
function notify(msg) {
  const now = Date.now();
  if (lastToast.msg === msg && now - lastToast.at < 60000) return;
  lastToast = { msg, at: now };
  toast(msg, 'error', 8000);
}

function pushFailed(err) {
  console.warn('Cloud-Sync fehlgeschlagen', err);
  if (isAuthExpired(err)) return handleExpired(); // no endless retries with a dead session
  const offline = !navigator.onLine || /fetch|network|load failed/i.test(String(err && (err.message || err)));
  clearTimeout(retryTimer);
  if (offline) {
    setStatus('offline');
  } else {
    const why = String((err && err.message) || err || '').slice(0, 140);
    setStatus('error', `Cloud-Fehler${why ? ` (${why})` : ''} – wird erneut versucht`);
    notify('Deine Änderungen konnten nicht in der Cloud gespeichert werden. Sie bleiben auf diesem Gerät und es wird erneut versucht.');
  }
  // Retry with fetch-first (syncNow). Back off up to 10 minutes while errors keep coming.
  failCount++;
  const delay = offline ? 20000 : Math.min(60000 * 2 ** (failCount - 1), 600000);
  retryTimer = setTimeout(() => (user ? syncNow() : null), delay);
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

function statusText(s, detail) {
  let t = (s === 'error' && detail) || STATUS_TEXT[s] || '';
  if (pendingN && ['pending', 'offline', 'error'].includes(s)) t += ` (${pendingN} ${pendingN === 1 ? 'Änderung wartet' : 'Änderungen warten'})`;
  return t;
}

function setStatus(s, detail = '') {
  status = s;
  statusDetail = detail;
  if (!el.status) return;
  el.status.textContent = user || s === 'offline' ? statusText(s, detail) : '';
  el.status.dataset.state = s;
  if (el.dlgStatus) el.dlgStatus.textContent = statusText(s, detail);
}

// ------------------------------------------------------------------ UI (account dialog)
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

  const msg = sessionStorage.getItem('handschrift.cloudToast');
  if (msg) {
    sessionStorage.removeItem('handschrift.cloudToast');
    setTimeout(() => toast(msg, 'ok', 5000), 300);
  }
}

function renderAccount() {
  if (!el.label) return;
  el.label.textContent = 'Konto';
  const email = accountEmail();
  el.btn.title = email ? `Angemeldet als ${email}` : 'Dein Konto';
  setStatus(status);
}

// Email for the account dialog – also when offline (no Supabase), from the gate's marker.
function accountEmail() {
  if (user) return user.email || '';
  try {
    return JSON.parse(localStorage.getItem(LAST_USER_KEY) || 'null')?.email || '';
  } catch (_) {
    return '';
  }
}

function openDialog(view) {
  const dlg = el.dlg;
  if (!dlg) return;
  if (!sb) connect();
  dlg.innerHTML = views[view]();
  el.dlgStatus = dlg.querySelector('[data-status]');
  bind[view]?.(dlg);
  if (!dlg.open) dlg.showModal();
  setStatus(status);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const views = {
  account: () => `
    <div class="cloud-form">
      <h2>Dein Konto</h2>
      <p>Angemeldet als <b>${esc(accountEmail())}</b></p>
      <p class="muted small" data-status></p>
      <p class="muted small">Deine Buchstaben, Einstellungen und die GoodNotes-Vorlage werden automatisch gespeichert. Auf einem anderen iPad einfach mit derselben E-Mail anmelden.</p>
      <div class="cloud-actions">
        <button type="button" class="btn" data-act="sync"${sb && user ? '' : ' disabled'}>Jetzt abgleichen</button>
        <button type="button" class="btn danger" data-act="signout">Abmelden</button>
      </div>
      <div class="cloud-actions">
        <button type="button" class="btn" data-act="export">Meine Daten herunterladen</button>
        <button type="button" class="btn danger" data-act="delete"${sb && user ? '' : ' disabled'}>Konto löschen</button>
      </div>
      <p class="muted small">Beim Abmelden bist du auch auf deinen anderen Geräten abgemeldet. Deine Schrift bleibt auf diesem Gerät, die App ist dann aber gesperrt. Meldet sich hier später jemand anderes an, wird sie von diesem Gerät entfernt. Auf fremden/Schul-iPads nach dem Benutzen abmelden.</p>
      <div class="cloud-actions between"><span class="muted small"><a href="/impressum.html" target="_blank" rel="noopener">Impressum</a> · <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a></span><button type="button" class="link" data-act="close">Schließen</button></div>
    </div>`,
  delete: () => `
    <form class="cloud-form" data-form="delete" novalidate>
      <h2>Konto löschen?</h2>
      <p>Dein Konto, deine in der Cloud gespeicherte Schrift, die Einstellungen und die GoodNotes-Vorlagen werden <b>endgültig gelöscht</b>. Auch die Daten auf diesem Gerät werden entfernt. Das lässt sich nicht rückgängig machen.</p>
      <p class="muted small">Tipp: Lade vorher mit „Meine Daten herunterladen“ eine Kopie herunter.</p>
      <label class="cloud-field">Zur Bestätigung tippe LÖSCHEN
        <input type="text" name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="del-msg">
      </label>
      <p class="cloud-msg" id="del-msg" data-msg role="alert"></p>
      <div class="cloud-actions between">
        <button type="button" class="btn" data-act="cancel">Abbrechen</button>
        <button type="submit" class="btn danger" data-act="confirm-delete" disabled>Endgültig löschen</button>
      </div>
    </form>`,
};

const bind = {
  account(dlg) {
    dlg.querySelector('[data-act="sync"]').onclick = () => syncNow();
    const out = dlg.querySelector('[data-act="signout"]');
    out.onclick = async () => {
      out.disabled = true;
      out.textContent = 'Abmelden …';
      await signOut();
      dlg.close();
      toast('Abgemeldet.');
    };
    dlg.querySelector('[data-act="close"]').onclick = () => dlg.close();
    const exp = dlg.querySelector('[data-act="export"]');
    exp.onclick = async () => {
      exp.disabled = true;
      try {
        await exportData();
      } catch (err) {
        console.warn('Export fehlgeschlagen', err);
        toast('Der Download hat nicht geklappt.', 'error');
      } finally {
        exp.disabled = false;
      }
    };
    dlg.querySelector('[data-act="delete"]').onclick = () => openDialog('delete');
  },
  delete(dlg) {
    const form = dlg.querySelector('form');
    const input = form.confirm;
    const go = form.querySelector('[data-act="confirm-delete"]');
    const msg = form.querySelector('[data-msg]');
    const matches = () => input.value.trim().toLocaleUpperCase('de') === 'LÖSCHEN';
    input.oninput = () => (go.disabled = !matches());
    form.querySelector('[data-act="cancel"]').onclick = () => openDialog('account');
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!matches()) return;
      go.disabled = true;
      input.disabled = true;
      go.textContent = 'Wird gelöscht …';
      msg.textContent = '';
      try {
        await deleteAccount();
      } catch (err) {
        msg.textContent = err.message;
        msg.dataset.kind = 'error';
        input.disabled = false;
        go.textContent = 'Endgültig löschen';
        go.disabled = !matches();
      }
    };
    input.focus();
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

// Ask once what to do when this device and the cloud both have letters.
function askConflict(localCount, cloudCount) {
  return new Promise((resolve) => {
    const dlg = el.dlg;
    dlg.innerHTML = `
      <div class="cloud-form">
        <h2>Zwei Versionen deiner Schrift</h2>
        <p>Auf diesem Gerät: <b>${localCount}</b> Zeichen · In der Cloud: <b>${cloudCount}</b> Zeichen.</p>
        <p class="muted small">Was soll gelten?</p>
        <div class="cloud-choices">
          <button type="button" class="btn primary" data-v="cloud">Cloud übernehmen<small>Version dieses Geräts wird ersetzt</small></button>
          <button type="button" class="btn" data-v="local">Lokal hochladen<small>Cloud-Version wird ersetzt</small></button>
          <button type="button" class="btn" data-v="merge">Zusammenführen<small>alle Varianten aus beiden behalten</small></button>
        </div>
      </div>`;
    dlg.querySelectorAll('[data-v]').forEach(
      (b) =>
        (b.onclick = () => {
          dlg.close();
          resolve(b.dataset.v);
        }),
    );
    dlg.oncancel = (e) => e.preventDefault(); // must choose
    if (!dlg.open) dlg.showModal();
  }).finally(() => (el.dlg.oncancel = null));
}
