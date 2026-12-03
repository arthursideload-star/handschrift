// Tiny IndexedDB key-value store. Everything stays on this device.

const DB_NAME = 'handschrift';
let dbPromise;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => {
        const d = req.result;
        // The browser may close the connection (storage cleared, version change): open anew next time.
        d.onclose = d.onversionchange = () => {
          dbPromise = null;
          try {
            d.close();
          } catch (_) {
            /* already closed */
          }
        };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
    }).catch((err) => {
      dbPromise = null; // a failed open must not be remembered: the next operation tries again
      throw err;
    });
  }
  return dbPromise;
}

// Fallback when IndexedDB is blocked (some private modes, disabled storage): keep the
// data in memory, so drawing and exporting still work. The cloud copy (when signed in)
// is then the only lasting one. This is NOT permanent: every operation tries IndexedDB
// again first, and once it opens, what was written meanwhile is copied over.
const memory = new Map();
const memoryDeleted = new Set();
let memoryOnly = false;
let warned = false;
export const isMemoryOnly = () => memoryOnly;

function memoryOp(fn) {
  const fake = {
    clear: () => (memory.clear(), { result: undefined }),
    get: (k) => ({ result: memory.get(k) }),
    put: (v, k) => (memory.set(k, v), memoryDeleted.delete(k), { result: k }),
    delete: (k) => (memory.delete(k), memoryDeleted.add(k), { result: undefined }),
    clear: () => {
      for (const k of memory.keys()) memoryDeleted.add(k);
      memory.clear();
      return { result: undefined };
    },
  };
  const req = fn(fake);
  return req && req.result;
}

// IndexedDB is back: write what happened in memory meanwhile into it.
async function flushMemory(d) {
  if (!memory.size && !memoryDeleted.size) return;
  const entries = [...memory];
  const gone = [...memoryDeleted];
  await runDb(d, 'readwrite', (s) => {
    for (const k of gone) s.delete(k);
    for (const [k, v] of entries) s.put(v, k);
  });
  memory.clear();
  memoryDeleted.clear();
}

function run(mode, fn) {
  return db().then(
    async (d) => {
      if (memoryOnly) {
        try {
          await flushMemory(d);
          memoryOnly = false;
        } catch (err) {
          console.warn('Speicher: Zwischenstand konnte nicht übernommen werden', err);
          return memoryOp(fn);
        }
      }
      return runDb(d, mode, fn);
    },
    (err) => {
      if (!warned) console.warn('Speicher nicht verfügbar – Daten bleiben vorerst nur bis zum Neuladen', err);
      warned = true;
      memoryOnly = true;
      return memoryOp(fn);
    },
  );
}

function runDb(d, mode, fn) {
  return Promise.resolve().then(
    () =>
      new Promise((resolve, reject) => {
        const tx = d.transaction('kv', mode);
        const req = fn(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

// Change listeners (used by cloud sync). `quiet` writes don't notify, e.g.
// when cloud data is written into the local cache.
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const notify = (key, quiet) => (result) => {
  if (!quiet) listeners.forEach((fn) => fn(key));
  return result;
};

// Optional per-key checks before a (non-quiet) write: fn(value) throws an Error with a
// German message. Used so e.g. too-large GoodNotes templates are rejected when saving
// instead of silently blocking the cloud sync later.
const validators = new Map();
export const setValidator = (key, fn) => validators.set(key, fn);

export const get = (key) => run('readonly', (s) => s.get(key));
export const set = (key, value, { quiet = false } = {}) => {
  if (!quiet && validators.has(key)) {
    try {
      validators.get(key)(value);
    } catch (err) {
      return Promise.reject(err);
    }
  }
  return run('readwrite', (s) => s.put(value, key)).then(notify(key, quiet));
};
export const del = (key, { quiet = false } = {}) =>
  run('readwrite', (s) => s.delete(key)).then(notify(key, quiet));
// Remove everything (used when another account signs in on this device).
export const clear = () => run('readwrite', (s) => s.clear());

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
