// Wem gehören die Daten auf diesem Gerät?
//
// Auf dem Gerät liegt immer nur EIN aktueller Satz Daten (Schrift, Einstellungen, Vorlagen in IndexedDB, Texte in localStorage).
// Er gehört dem Konto in cloudMeta.ownerId, auch nach dem Abmelden. Meldet sich ein anderes Konto an, werden die Daten des
// Vorgängers weggelegt (konto:<id>) und kommen zurück, wenn er sich wieder anmeldet. Was schon sicher in seiner Cloud liegt,
// wird nicht aufgehoben, das lädt er sich von dort.
//
// IndexedDB-Schlüssel: font, settings, gnTemplate, fontBackup · cloudMeta { ownerId, userId, lastSyncedAt, dirty, seq, texte? }
//   cloudBase { userId, at, font, settings, gnTemplate } = letzter bestätigter Cloud-Stand (Grundlage fürs Mischen)
//   konto:<id> = weggelegte Daten eines Kontos · konto:? = Besitzer unbekannt (Geräte, die vor v88 abgemeldet wurden)
import * as store from './store.js';
import { KEYS, isEmpty, isSafe, merge, remember, same, stamp } from './mischen.js';

export const META = 'cloudMeta';
export const BASE = 'cloudBase';
const DATA = [...KEYS, 'fontBackup', BASE];
const UNKNOWN = '?';
const parked = (id) => `konto:${id}`;

/** Persönliches in localStorage: Texte und der Merker der Chat-Verbindung. Der Rest dort sind Vorlieben dieses Geräts. */
export const TEXT_KEYS = ['text', 'table', 'table.title', 'mindmap', 'timeline', 'timeline.title', 'ws.text', 'chat'].map((k) => `handschrift.${k}`);

function readTexts() {
  const out = {};
  try {
    for (const k of TEXT_KEYS) {
      const v = localStorage.getItem(k);
      if (v != null) out[k] = v;
    }
  } catch (_) {
    /* kein Speicher: nichts da */
  }
  return out;
}
const hasTexts = (t) => Object.entries(t || {}).some(([k, v]) => k !== 'handschrift.chat' && v.trim());

export const newMeta = (m) => ({ userId: null, lastSyncedAt: null, dirty: {}, seq: 0, ...(m || {}) });

/** Konto, dem die Daten auf diesem Gerät gehören (null: keins oder unbekannt) */
export const ownerOf = (meta) => meta?.ownerId || meta?.userId || null;

// ------------------------------------------------------------------ Kontowechsel
/** Der Satz Daten von `from` geht zur Seite, der von `id` (falls vorhanden) wird aktuell. */
function swap(v, from, id, texts) {
  const meta = newMeta(v[META]);
  const patch = {};
  const local = Object.fromEntries(KEYS.map((k) => [k, v[k]]));
  const old = v[parked(from)]; // Reste, die ein anderer Tab nachgereicht hat (saveShared)
  const safe = from !== UNKNOWN && v[BASE]?.userId === from && isSafe(local, v[BASE]);
  const keep = { at: Date.now(), texte: { ...(old?.texte || {}), ...texts } };
  if (!safe) {
    for (const k of DATA) if (v[k] != null) keep[k] = v[k];
    keep.meta = { lastSyncedAt: meta.lastSyncedAt, dirty: meta.dirty, ...(meta.vorher ? { vorher: meta.vorher } : {}) };
  }
  if (old) for (const k of KEYS) if (old[k] != null) keep[k] = stamp(k, merge(k, null, keep[k] ?? null, old[k]));
  if (!safe || old || hasTexts(texts)) patch[parked(from)] = keep;

  const mine = v[parked(id)];
  for (const k of DATA) patch[k] = mine?.[k] ?? null;
  patch[parked(id)] = null;
  // texte: wird gleich nach dem Schreiben in localStorage übertragen (applyTexts), auch wenn die Seite dazwischen schließt
  patch[META] = { ownerId: id, userId: mine?.[BASE] ? id : null, lastSyncedAt: null, dirty: {}, ...(mine?.meta || {}), seq: meta.seq + 1, texte: mine?.texte || {} };
  return patch;
}

/** Texte des neuen Besitzers einsetzen, die des alten entfernen */
async function applyTexts() {
  const meta = await store.get(META);
  if (!meta?.texte) return;
  try {
    for (const k of TEXT_KEYS) k in meta.texte ? localStorage.setItem(k, meta.texte[k]) : localStorage.removeItem(k);
    sessionStorage.removeItem('handschrift.linkAgain'); // „Alten Text zurückholen“ (js/main.js)
  } catch (_) {
    /* kein Speicher: dann liegt dort auch nichts */
  }
  await store.change([META], (v) => (v[META] ? { [META]: { ...v[META], texte: undefined } } : {}), { quiet: true });
}

/** War dieses Konto hier zuletzt angemeldet? Andere Merker (handschrift.hallo, handschrift.chat) taugen nicht: Sie bleiben stehen, wenn danach ein anderes Konto hier gezeichnet hat. */
function seenHere(id) {
  try {
    return JSON.parse(localStorage.getItem('handschrift.lastUser') || 'null')?.id === id;
  } catch (_) {
    return false;
  }
}

/**
 * Das Konto `id` hat sich angemeldet: seine Daten zu den aktuellen machen. Muss fertig sein, bevor etwas angezeigt oder
 * hochgeladen wird.
 * @param askOwner  async ('schrift' | 'text') → true (gehört mir) | false | null (nicht beantwortet)
 * @returns true: es liegen jetzt andere Daten auf dem Gerät als vorher
 */
export async function claim(id, askOwner) {
  await applyTexts();
  let meta = await store.get(META);
  if (meta?.ownerId === id && !meta.offen) return false; // der Normalfall
  const texts = readTexts();
  const known = seenHere(id);
  let result = await tryClaim(id, texts, known);
  if (result.ask) result = await tryClaim(id, texts, known, (await askOwner(result.ask)) ?? null);
  else await offerUnknown(id, askOwner);
  await applyTexts();
  return result.switched;
}

/** answer: undefined = noch nicht gefragt. → { ask } (erst fragen) oder { switched } */
async function tryClaim(id, texts, known, answer) {
  for (;;) {
    const from = ownerOf(await store.get(META));
    const other = from && from !== id ? [parked(from)] : [];
    let result = null;
    const decide = (v) => {
      const meta = v[META];
      const owner = ownerOf(meta);
      if (owner !== from) return {}; // ein anderer Tab war schneller: noch einmal von vorn
      if (owner === id) {
        result = { switched: false };
        return { [META]: { ...meta, ownerId: id } };
      }
      if (owner) {
        result = { switched: true };
        return swap(v, owner, id, texts);
      }
      const letters = KEYS.some((k) => k !== 'settings' && !isEmpty(k, v[k]));
      // Nie ein Konto auf diesem Gerät (kein cloudMeta): ohne Konto gezeichnet, geht ins neue Konto über.
      if (!meta || known || answer === true || (!letters && !hasTexts(texts))) {
        result = { switched: false };
        return { [META]: { ...newMeta(meta), ownerId: id } };
      }
      if (answer === undefined) {
        result = { ask: letters ? 'schrift' : 'text' };
        return {};
      }
      result = { switched: true };
      const patch = swap(v, UNKNOWN, id, texts);
      patch[parked(UNKNOWN)].nicht = [...(v[parked(UNKNOWN)]?.nicht || []), ...(answer === false ? [id] : [])];
      if (answer == null) patch[META].offen = true; // ohne Antwort geschlossen: beim nächsten Start noch einmal fragen
      return patch;
    };
    const keys = [META, ...DATA, parked(id), parked(UNKNOWN), ...other];
    try {
      await store.change(keys, decide, { quiet: true, strict: true });
    } catch (err) {
      // Voll: Die Daten eines anderen Kontos nur im Arbeitsspeicher wegzulegen hieße, sie zu verlieren
      if (!store.isFull(err) || result?.switched) throw err;
      await store.change(keys, decide, { quiet: true });
    }
    if (result) return result;
  }
}

/** Daten ohne bekannten Besitzer, die schon zur Seite gelegt sind: dieses Konto einmal fragen, ob sie ihm gehören. */
async function offerUnknown(id, askOwner) {
  const rest = await store.get(parked(UNKNOWN));
  const letters = KEYS.some((k) => k !== 'settings' && !isEmpty(k, rest?.[k]));
  const open = rest && !rest.nicht?.includes(id) && (letters || hasTexts(rest.texte));
  const answer = open ? await askOwner(letters ? 'schrift' : 'text') : false;
  const texts = readTexts();
  await store.change([META, ...KEYS, parked(UNKNOWN)], (v) => {
    const patch = { [META]: { ...newMeta(v[META]), offen: answer == null } };
    const r = v[parked(UNKNOWN)];
    if (!open || !r || answer == null) return patch;
    if (!answer) return { ...patch, [parked(UNKNOWN)]: { ...r, nicht: [...(r.nicht || []), id] } };
    for (const k of KEYS) if (r[k] != null) patch[k] = stamp(k, merge(k, null, v[k] ?? null, r[k]), v[k]);
    patch[META].texte = hasTexts(texts) ? texts : { ...r.texte, ...texts };
    patch[parked(UNKNOWN)] = null;
    return patch;
  }, { quiet: true });
}

/** Alles von diesem Konto auf diesem Gerät löschen (Abmelden mit Löschen, Konto löschen). Danach die Seite neu laden. */
export async function wipe(id) {
  if (!loaded || loaded === id) closed = true;
  const texte = {};
  // Die Kopie für den Chat ließ sich noch nicht löschen: Der Merker bleibt, bis es klappt (js/chat-verbinden.js)
  const chat = readTexts()['handschrift.chat'];
  if (/"weg":true/.test(chat || '')) texte['handschrift.chat'] = chat;
  await store.change([META, parked(id)], (v) => {
    const owner = ownerOf(v[META]);
    if (owner && owner !== id) return { [parked(id)]: null };
    return { ...Object.fromEntries([...DATA, parked(id)].map((k) => [k, null])), [META]: { ...newMeta(), seq: (v[META]?.seq || 0) + 1, ownerId: null, texte, leer: true } };
  }, { quiet: true });
  await applyTexts();
  // Ganz leer wie ein neues Gerät: Wer sich als Nächstes anmeldet, wird nichts gefragt
  await store.change([META], (v) => (v[META]?.leer ? { [META]: null } : {}), { quiet: true });
  try {
    for (const k of ['hallo', 'lastSeen', 'feedback', 'mail', 'maillink', 'pwfrage']) localStorage.removeItem(`handschrift.${k}`);
  } catch (_) {
    /* kein Speicher */
  }
}

// ------------------------------------------------------------------ Tabs
// Mehrere Tabs teilen sich einen Speicher, jeder hat aber seinen eigenen Stand im Arbeitsspeicher. Gespeichert wird deshalb nie
// „alles von mir“, sondern: mein Stand, verglichen mit dem, was ich zuletzt gelesen habe, gemischt mit dem, was inzwischen da ist.
let loaded = null;
let closed = false; // Daten gelöscht, gleich wird neu geladen: aus dem Arbeitsspeicher darf nichts mehr zurückkommen
/** Konto, dessen Daten gerade in der App stehen (js/auth-gate.js, vor dem Start der App) */
export const setLoaded = (id) => (loaded = id || null);
export const loadedFor = () => loaded;

async function saveShared(key, value, base, replace) {
  if (closed) return null;
  let result;
  const own = parked(loaded || UNKNOWN);
  await store.change([key, META, own, ...(key === 'settings' ? [BASE] : [])], (v) => {
    const owner = ownerOf(v[META]);
    // Auf dem Gerät ist inzwischen ein anderes Konto (Anmeldung in einem anderen Tab): nichts vermischen, für später weglegen
    const foreign = loaded && owner && owner !== loaded;
    const there = foreign ? v[own]?.[key] : v[key];
    result = stamp(key, replace ? merge(key, null, value, null) : merge(key, base, value, there ?? null), there);
    if (foreign) return { [own]: { at: Date.now(), ...(v[own] || {}), [key]: result } };
    // Einstellungen geändert, bevor es einen gemeinsamen Stand mit der Cloud gibt: merken, wie sie vorher waren (js/cloud.js, runSync)
    const vorher = key === 'settings' && loaded && !v[BASE] && !v[META]?.vorher && base ? { vorher: base } : null;
    return { [key]: result, ...((loaded && !owner) || vorher ? { [META]: { ...newMeta(v[META]), ...(owner || !loaded ? {} : { ownerId: loaded }), ...vorher } } : {}) };
  });
  return result;
}

/**
 * Ein Teil der Daten (font, settings, gnTemplate) in der laufenden App.
 *   read()        aktueller Wert in der App
 *   write(value)  neuer Wert von außen (anderer Tab, Cloud), sofort einsetzen
 *   prepare(value)  optional, vorher: was Zeit braucht (Vorlagen einlesen)
 */
export function sharedDoc(key, { read, write, prepare }) {
  let base = null; // zuletzt gelesener bzw. geschriebener Stand auf dem Gerät
  let chain = Promise.resolve();
  const next = (fn) => {
    const p = chain.then(fn);
    chain = p.catch(() => {});
    return p;
  };
  // was: Stand der App, auf den sich stored bezieht. Was seitdem in der App dazukam, bleibt.
  const settle = async (was, stored) => {
    if (prepare) await prepare(merge(key, was, read(), stored));
    write(merge(key, was, read(), stored));
  };
  return {
    /** Nach dem Laden: So stand es auf dem Gerät */
    loaded: (value) => (base = value == null ? null : remember(key, value)),
    /** Aktuellen Wert speichern. replace: alles andere verwerfen („Alles löschen“) */
    save: ({ replace = false } = {}) =>
      next(async () => {
        const was = remember(key, read());
        const stored = await saveShared(key, read(), base, replace);
        base = stored == null ? null : remember(key, stored);
        if (stored == null || same(key, stored, was)) return;
        // Ein anderer Tab hatte auch etwas geändert. stored ist aus was entstanden, also gilt alles darin, auch Löschungen
        await settle(key === 'settings' ? was : { ...was, stamm: stored.stamm }, stored);
      }),
    /** Stand auf dem Gerät übernehmen, eigene ungespeicherte Änderungen bleiben. → true, wenn sich etwas geändert hat */
    refresh: () =>
      next(async () => {
        const v = await store.getAll([key, META]);
        const owner = ownerOf(v[META]);
        if (closed || (loaded && owner && owner !== loaded)) return false; // hier liegt inzwischen ein anderes Konto
        const stored = v[key] ?? null;
        const was = base;
        // Noch nie etwas gespeichert: Bei den Einstellungen bleibt der Stand vom Start (die Standardwerte) der Vergleich
        base = stored == null ? (key === 'settings' ? base : null) : remember(key, stored);
        if (stored == null || same(key, merge(key, was, read(), stored), read())) return false;
        await settle(was, stored);
        return true;
      }),
    idle: () => chain,
  };
}
