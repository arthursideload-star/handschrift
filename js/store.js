// Tiny IndexedDB key-value store. Everything stays on this device.
//
// change(keys, fn) ist der sichere Weg für „lesen, ändern, schreiben“: alles in EINER Transaktion, auch gegenüber anderen
// Tabs. Alles andere (get, set, del) ist nur eine kurze Form davon.

const DB_NAME = 'handschrift';
const STORE = 'kv';
let opening = null;

const OPEN_MS = 10_000; // Safari antwortet manchmal gar nicht; danach hilft nur Neuladen

function open() {
  if (opening) return opening;
  const mine = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    const timer = setTimeout(() => reject(new DOMException('Der Speicher antwortet nicht', 'TimeoutError')), OPEN_MS);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      clearTimeout(timer);
      const d = req.result;
      // Safari schließt die Verbindung manchmal von sich aus (App im Hintergrund, Speicher knapp): beim nächsten Mal neu öffnen
      const forget = () => opening === mine && (opening = null);
      d.onclose = forget;
      d.onversionchange = () => (d.close(), forget());
      resolve(d);
    };
    req.onerror = () => (clearTimeout(timer), reject(req.error));
  });
  opening = mine;
  mine.catch(() => opening === mine && (opening = null));
  return mine;
}

// Nur im Arbeitsspeicher: Werte, die sich gerade nicht auf dem Gerät ablegen lassen.
//  - IndexedDB ist gesperrt (manche privaten Modi): dann liegt alles hier, bis zum Neuladen.
//  - Der Speicher ist voll: dann liegt nur das hier, was nicht mehr gepasst hat. Lesen und Hochladen gehen normal weiter, und
//    beim nächsten Speichern wird es wieder versucht.
const memory = new Map(); // Schlüssel → Wert (undefined = gelöscht)
let memoryOnly = false;
export const isMemoryOnly = () => memoryOnly;
const copy = (v) => {
  try {
    return structuredClone(v);
  } catch (_) {
    return v;
  }
};

const fullListeners = new Set();
/** fn(keys): Diese Werte liegen nur noch im Arbeitsspeicher, weil der Gerätespeicher voll oder gesperrt (isMemoryOnly) ist */
export const onFull = (fn) => fullListeners.add(fn);

export const isFull = (err) => err?.name === 'QuotaExceededError';
// Verbindung weg, nicht der Inhalt falsch: neu öffnen und noch einmal. (Eine abgebrochene Transaktion hat nichts geschrieben.)
const isBroken = (err) => ['InvalidStateError', 'UnknownError', 'AbortError', 'TransactionInactiveError'].includes(err?.name);

async function withDb(work) {
  for (let attempt = 0; ; attempt++) {
    let d;
    try {
      d = await open();
    } catch (err) {
      if (err?.name === 'TimeoutError') throw err; // nicht „gesperrt“: Dort liegen vielleicht Daten, also nicht so tun, als wäre alles leer
      if (attempt < 1) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      if (!memoryOnly) console.warn('Speicher nicht verfügbar – Daten bleiben nur bis zum Neuladen', err);
      memoryOnly = true;
      throw err;
    }
    try {
      return await work(d);
    } catch (err) {
      if (!isBroken(err) || attempt >= 2) throw err;
      opening = null;
      try {
        d.close();
      } catch (_) {
        /* war schon zu */
      }
    }
  }
}

const readTx = (d, keys) =>
  new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readonly');
    const s = tx.objectStore(STORE);
    const reqs = keys.map((k) => [k, s.get(k)]);
    tx.oncomplete = () => resolve(Object.fromEntries(reqs.map(([k, r]) => [k, r.result])));
    tx.onerror = tx.onabort = () => reject(tx.error || new DOMException('abgebrochen', 'AbortError'));
  });

const changeTx = (d, keys, fn) =>
  new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    const s = tx.objectStore(STORE);
    const values = {};
    let patch = {};
    let failed = null;
    let held = [];
    const write = () => {
      try {
        patch = fn({ ...values, ...fromMemory(keys) }) || {};
        held = [...memory]; // was beim letzten Mal nicht gepasst hat, gleich mit ablegen
        for (const [k, v] of Object.entries({ ...Object.fromEntries(held), ...patch })) v == null ? s.delete(k) : s.put(v, k);
      } catch (err) {
        failed = err;
        tx.abort();
      }
    };
    let left = keys.length;
    if (!left) write();
    for (const k of keys) {
      const r = s.get(k);
      r.onsuccess = () => {
        values[k] = r.result;
        if (!--left) write();
      };
    }
    tx.oncomplete = () => {
      for (const [k, v] of held) if (memory.get(k) === v) memory.delete(k);
      resolve(patch);
    };
    tx.onabort = () => reject(failed || tx.error || new DOMException('abgebrochen', 'AbortError'));
  });

const fromMemory = (keys) => Object.fromEntries(keys.filter((k) => memory.has(k)).map((k) => [k, memory.get(k)]));

async function read(keys) {
  if (!memoryOnly) {
    try {
      return { ...(await withDb((d) => readTx(d, keys))), ...fromMemory(keys) };
    } catch (err) {
      if (!memoryOnly) throw err;
    }
  }
  return fromMemory(keys);
}

// Change listeners (used by cloud sync). `quiet` writes don't notify, e.g.
// when cloud data is written into the local cache.
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

// Andere Tabs derselben Seite erfahren von jeder Änderung und lesen dann neu (js/main.js)
const channel = typeof BroadcastChannel === 'function' && typeof window !== 'undefined' ? new BroadcastChannel('handschrift.daten') : null;
const otherTabs = new Set();
/** fn(keys): In einem anderen Tab wurden diese Schlüssel geändert */
export const onOtherTab = (fn) => otherTabs.add(fn);
if (channel) channel.onmessage = (e) => Array.isArray(e.data?.keys) && otherTabs.forEach((fn) => fn(e.data.keys));

/**
 * Lesen, ändern, schreiben in einem Zug. fn bekommt { Schlüssel: Wert } und gibt zurück, was geschrieben wird
 * (null/undefined = löschen). fn darf mehrmals laufen und muss jedes Mal vom übergebenen Stand ausgehen.
 * strict: Ist der Speicher voll, den Fehler werfen, statt im Arbeitsspeicher weiterzumachen.
 * → das Geschriebene
 */
export async function change(keys, fn, { quiet = false, strict = false } = {}) {
  let patch;
  if (!memoryOnly) {
    try {
      patch = await withDb((d) => changeTx(d, keys, fn));
    } catch (err) {
      if (!memoryOnly && (strict || !isFull(err))) throw err;
    }
  }
  if (!patch) {
    // gesperrt oder voll: im Arbeitsspeicher weitermachen, damit wenigstens der Upload klappt
    const now = await read(keys);
    patch = fn(now) || {};
    for (const [k, v] of Object.entries(patch)) memory.set(k, v == null ? undefined : copy(v));
    if (Object.keys(patch).length) fullListeners.forEach((l) => l(Object.keys(patch)));
  }
  const changed = Object.keys(patch);
  if (changed.length) channel?.postMessage({ keys: changed });
  if (!quiet) changed.forEach((k) => listeners.forEach((l) => l(k)));
  return patch;
}

export const get = async (key) => (await read([key]))[key];
/** Mehrere Schlüssel auf einmal, alle vom selben Zeitpunkt → { Schlüssel: Wert } */
export const getAll = (keys) => read(keys);
export const set = (key, value, opts) => change([], () => ({ [key]: value }), opts);
export const del = (key, opts) => change([], () => ({ [key]: undefined }), opts);

// Ask the browser not to evict our data (Safari deletes site data after
// 7 days without a visit unless the app is on the home screen).
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (_) {
    /* ignore */
  }
  return false;
}
