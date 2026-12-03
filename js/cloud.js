// Login + cloud sync (Supabase). Login is required (see js/auth-gate.js, which
// shows the full-screen gate and uses the auth functions exported here).
// IndexedDB (store.js) stays the source the app reads from; this module only
// mirrors 'font', 'settings' and 'gnTemplate' to the user's own cloud row.
import * as store from './store.js';
import { toast, deliverFiles } from './util.js';
import { templatesToColumn, templatesFromColumn, templatesSignature } from './templates.js';

// Public project settings. The publishable key is meant to be in the page –
// Row Level Security in the database makes sure everybody only sees their own row.
const SUPABASE_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
const SUPABASE_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.1/+esm';
export const AUTH_STORAGE_KEY = 'handschrift.auth';

const TABLE = 'fonts';
const META_KEY = 'cloudMeta';
const KEYS = { font: 'font', settings: 'settings', gnTemplate: 'template' }; // local key -> column
const PUSH_DELAY = 1500;

let sb = null; // supabase client (loaded lazily, so offline start never breaks)
let user = null;
let status = 'local';
let pushing = false;
let pushAgain = false;
let pushTimer = 0;
let retryTimer = 0;
let syncing = null;
let connecting = null;
let attempts = 0;
let syncHeld = false; // true while a new password is set after a reset link
let listener = () => {};
let el = {};

// ------------------------------------------------------------------ meta (persisted sync bookkeeping)
// { userId, lastSyncedAt, dirty: { font: seq, … }, seq }
async function getMeta() {
  return (await store.get(META_KEY).catch(() => null)) || { userId: null, lastSyncedAt: null, dirty: {}, seq: 0 };
}
const saveMeta = (meta) => store.set(META_KEY, meta, { quiet: true });

async function markDirty(localKey) {
  const meta = await getMeta();
  meta.seq = (meta.seq || 0) + 1;
  meta.dirty = { ...meta.dirty, [localKey]: meta.seq };
  await saveMeta(meta);
}

// ------------------------------------------------------------------ public API
// `onEvent(type, payload)` tells the login gate what happens:
//   'ready'        – Supabase client loaded
//   'unavailable'  – Supabase JS could not be loaded (offline / CDN down), retries later
//   'auth'         – { event, user } after every auth change (user null = signed out)
export function initCloud(onEvent) {
  if (onEvent) listener = onEvent;
  buildUi();
  // Every local change to font/settings/template marks it for upload.
  store.onChange((key) => {
    if (!(key in KEYS)) return;
    markDirty(key).then(() => user && schedulePush());
  });
  connect();
  window.addEventListener('online', () => (sb ? user && schedulePush(0) : connect()));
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
  user = next;
  renderAccount();
  listener('auth', { event, user });
  // While a new password is being set the gate stays up; sync afterwards.
  if (changedUser && event !== 'PASSWORD_RECOVERY' && !syncHeld) await syncNow();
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
// `consent` = { consent_at, age_16 } is stored in the user metadata (privacy policy read, age notice).
export async function signUp(email, password, consent = null) {
  const options = { emailRedirectTo: appUrl() };
  if (consent) options.data = consent;
  const data = check(await client().auth.signUp({ email, password, options }));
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

// Signs out on this device. Local letters stay; works offline too.
export async function signOut() {
  clearTimeout(pushTimer);
  if (sb) {
    const { error } = await sb.auth.signOut({ scope: 'local' }).catch((err) => ({ error: err }));
    if (error) console.warn('Abmelden beim Server fehlgeschlagen', error);
  }
  // Without network (or without the Supabase library) the session would survive: drop it here.
  localStorage.removeItem(AUTH_STORAGE_KEY);
  const meta = await getMeta();
  await saveMeta({ ...meta, userId: null, lastSyncedAt: null });
  const wasUser = user;
  user = null;
  setStatus('local');
  renderAccount();
  if (wasUser || !sb) listener('auth', { event: 'SIGNED_OUT', user: null });
}

// ------------------------------------------------------------------ account deletion + data export
export const DELETED_KEY = 'handschrift.deletedNotice'; // sessionStorage: shown once on the login gate after a reload

// Removes everything this app keeps on the device: IndexedDB and all handschrift.* localStorage keys
// (login token, owner marker, texts, tour flag …).
export async function wipeLocalData() {
  clearTimeout(pushTimer);
  clearTimeout(retryTimer);
  await store.clearAll().catch((err) => console.warn('IndexedDB leeren fehlgeschlagen', err));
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
  await wipeLocalData();
  await keepSb.auth.signOut({ scope: 'local' }).catch(() => {});
  await wipeLocalData(); // the sign-out may have written bookkeeping again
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

const glyphCount = (font) => (font && font.glyphs ? Object.keys(font.glyphs).length : 0);

// GoodNotes templates: a list { version: 2, items } (old single { name, b64 } is still read).
async function toColumn(localKey, value) {
  if (localKey !== 'gnTemplate') return value ?? null;
  return templatesToColumn(value);
}

function fromColumn(localKey, value) {
  if (localKey !== 'gnTemplate') return value ?? null;
  return templatesFromColumn(value);
}

function mergeFonts(a, b) {
  const glyphs = {};
  for (const src of [a, b]) {
    for (const [ch, list] of Object.entries((src && src.glyphs) || {})) {
      const seen = new Set((glyphs[ch] || []).map((v) => JSON.stringify(v)));
      for (const v of list) {
        const k = JSON.stringify(v);
        if (!seen.has(k)) {
          seen.add(k);
          (glyphs[ch] ||= []).push(v);
        }
      }
    }
  }
  return { version: 1, glyphs };
}

// Write data into the local cache (without triggering an upload) and reload
// the page, so every part of the app shows the new letters/settings.
async function writeLocalAndReload(data, message) {
  for (const key of Object.keys(KEYS)) {
    if (!(key in data)) continue;
    if (data[key] == null) await store.del(key, { quiet: true });
    else await store.set(key, data[key], { quiet: true });
  }
  if (store.isMemoryOnly()) {
    // No IndexedDB: a reload would throw the data away again (and sync again → reload loop).
    document.dispatchEvent(new CustomEvent('handschrift:data-replaced'));
    toast(message, 'ok', 5000);
    return;
  }
  sessionStorage.setItem('handschrift.cloudToast', message);
  location.reload();
}

// ------------------------------------------------------------------ sync on login / on return
async function fetchRow() {
  const { data, error } = await sb.from(TABLE).select('*').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  return data;
}

export function syncNow() {
  if (syncHeld || !user) return Promise.resolve();
  if (!syncing) syncing = doSync().finally(() => (syncing = null));
  return syncing;
}

async function doSync() {
  if (!user) return;
  setStatus('syncing');
  let row;
  try {
    row = await fetchRow();
  } catch (err) {
    return pushFailed(err);
  }
  const meta = await getMeta();
  const local = await readLocal();
  const sameUser = meta.userId === user.id;
  const dirty = Object.keys(meta.dirty || {}).length > 0;

  if (!row) {
    // Nothing in the cloud yet: upload what this device has.
    const dirtyAll = allDirty(local, meta);
    await saveMeta({ ...meta, userId: user.id, lastSyncedAt: null, dirty: dirtyAll });
    if (Object.values(local).some((v) => v != null)) return push();
    return setStatus('ok');
  }

  const cloud = {
    font: row.font,
    settings: row.settings,
    gnTemplate: fromColumn('gnTemplate', row.template),
  };

  if (sameUser) {
    const cloudChanged = row.updated_at !== meta.lastSyncedAt;
    if (!cloudChanged) return dirty ? push() : setStatus('ok');
    if (!dirty) return adoptCloud(cloud, local, row.updated_at, 'Neuere Version aus der Cloud geladen ✓');
    // Changed here (offline) AND on another device: fall through and ask.
  } else {
    // First login on this device (or a different account).
    const localHas = glyphCount(local.font) > 0;
    const cloudHas = glyphCount(cloud.font) > 0;
    if (!localHas) return adoptCloud(cloud, local, row.updated_at, 'Deine Schrift wurde aus der Cloud geladen ✓');
    if (!cloudHas) return uploadLocal(local, cloud, meta);
    if (JSON.stringify(local.font.glyphs) === JSON.stringify(cloud.font.glyphs))
      return adoptCloud(cloud, local, row.updated_at, 'Mit der Cloud verbunden ✓');
  }

  const choice = await askConflict(glyphCount(local.font), glyphCount(cloud.font));
  if (choice === 'cloud') return adoptCloud(cloud, local, row.updated_at, 'Schrift aus der Cloud übernommen ✓');
  if (choice === 'local') return uploadLocal(local, cloud, meta);
  // merge
  const merged = {
    font: mergeFonts(cloud.font, local.font),
    settings: cloud.settings ?? local.settings,
    gnTemplate: cloud.gnTemplate ?? local.gnTemplate,
  };
  const dirtyMerged = allDirty(merged, meta);
  await saveMeta({ ...meta, userId: user.id, lastSyncedAt: row.updated_at, dirty: dirtyMerged });
  return writeLocalAndReload(merged, 'Schriften zusammengeführt ✓ – wird hochgeladen …');
}

function allDirty(data, meta) {
  const dirty = {};
  for (const k of Object.keys(KEYS)) if (data[k] != null) dirty[k] = ++meta.seq;
  return dirty;
}

async function adoptCloud(cloud, local, updatedAt, message) {
  const data = {
    font: cloud.font ?? local.font,
    settings: cloud.settings ?? local.settings,
    gnTemplate: cloud.gnTemplate ?? local.gnTemplate,
  };
  const meta = await getMeta();
  const dirty = {};
  // Keep local-only pieces (e.g. template not yet in the cloud) for upload.
  for (const k of Object.keys(KEYS)) if (cloud[k] == null && local[k] != null) dirty[k] = ++meta.seq;
  await saveMeta({ ...meta, userId: user.id, lastSyncedAt: updatedAt, dirty });
  const same = Object.keys(KEYS).every((k) => k === 'gnTemplate' || JSON.stringify(data[k]) === JSON.stringify(local[k]));
  const sameTpl = templatesSignature(data.gnTemplate) === templatesSignature(local.gnTemplate);
  if (same && sameTpl) {
    if (Object.keys(dirty).length) return push();
    return setStatus('ok');
  }
  return writeLocalAndReload(data, message);
}

async function uploadLocal(local, cloud, meta) {
  // Keep the cloud template if this device has none.
  if (!local.gnTemplate && cloud.gnTemplate) await store.set('gnTemplate', cloud.gnTemplate, { quiet: true });
  const data = { ...local, gnTemplate: local.gnTemplate ?? cloud.gnTemplate };
  const dirtyData = allDirty(data, meta);
  await saveMeta({ ...meta, userId: user.id, dirty: dirtyData });
  return push();
}

async function refreshFromCloud() {
  if (syncing || pushing) return;
  const meta = await getMeta();
  if (Object.keys(meta.dirty || {}).length) return schedulePush(0);
  try {
    const { data, error } = await sb.from(TABLE).select('updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (data && data.updated_at !== meta.lastSyncedAt) await syncNow();
    else setStatus('ok');
  } catch (err) {
    setStatus('offline');
  }
}

// ------------------------------------------------------------------ upload
function schedulePush(delay = PUSH_DELAY) {
  clearTimeout(pushTimer);
  setStatus('pending');
  pushTimer = setTimeout(() => push(), delay);
}

async function push() {
  if (!user || !sb) return;
  if (pushing) {
    pushAgain = true;
    return;
  }
  pushing = true;
  clearTimeout(retryTimer);
  try {
    const meta = await getMeta();
    const sent = { ...(meta.dirty || {}) };
    if (!Object.keys(sent).length) return setStatus('ok');
    setStatus('syncing');
    const payload = { user_id: user.id };
    for (const k of Object.keys(sent)) payload[KEYS[k]] = await toColumn(k, await store.get(k));
    const { data, error } = await sb.from(TABLE).upsert(payload, { onConflict: 'user_id' }).select('updated_at').single();
    if (error) throw error;
    const now = await getMeta();
    for (const [k, seq] of Object.entries(sent)) if (now.dirty[k] === seq) delete now.dirty[k];
    now.lastSyncedAt = data.updated_at;
    now.userId = user.id;
    await saveMeta(now);
    setStatus(Object.keys(now.dirty).length ? 'pending' : 'ok');
    if (Object.keys(now.dirty).length) pushAgain = true;
  } catch (err) {
    pushFailed(err);
  } finally {
    pushing = false;
    if (pushAgain) {
      pushAgain = false;
      schedulePush(300);
    }
  }
}

function pushFailed(err) {
  console.warn('Cloud-Sync fehlgeschlagen', err);
  const offline = !navigator.onLine || /fetch|network|load failed/i.test(String(err && (err.message || err)));
  setStatus(offline ? 'offline' : 'error');
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => (user ? syncNow() : null), offline ? 20000 : 60000);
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
    return JSON.parse(localStorage.getItem('handschrift.lastUser') || 'null')?.email || '';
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
      <p class="muted small">Beim Abmelden bleibt deine Schrift auf diesem Gerät, die App ist dann aber gesperrt, bis du dich wieder anmeldest. Auf fremden/Schul-iPads nach dem Benutzen abmelden.</p>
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
      toast('Abgemeldet. Deine Schrift bleibt auf diesem Gerät.');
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
