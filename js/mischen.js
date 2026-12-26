// Mischen für den Abgleich: aus dem letzten gemeinsamen Stand (base), dem eigenen und dem anderen Stand wird EIN neuer.
// Gebraucht von js/cloud.js (Gerät ↔ Cloud) und js/geraet.js (Tab ↔ Gerätespeicher). Reine Funktionen ohne DOM, Tests:
// tests/mischen.test.mjs.
//
// Drei Dinge werden abgeglichen (Schlüssel auf dem Gerät → Spalte in der Cloud):
//   font        eigene Schrift: je Zeichen und Variante (js/schriftformat.js)
//   settings    Einstellungen: je Feld
//   gnTemplate  GoodNotes-Vorlagen: je Vorlage; im gemerkten Stand steht statt der Datei nur ihre Prüfsumme
//
// Der Stamm: Apps bis v87 haben beim Speichern alles ersetzt, auch was ein anderes Gerät gerade gezeichnet hatte. Fehlt also eine
// Variante, ist sie nur dann gelöscht worden, wenn seit base ausschließlich mischende Apps geschrieben haben. Dafür trägt jede
// abgelegte Schrift (und Vorlagen-Liste) eine Kennung `stamm`. Mischende Apps reichen sie weiter, alte Apps lassen sie weg, und
// wer einen Stand ohne Kennung vorfindet, vergibt eine neue (in der Cloud aus dem Zeitpunkt genau dieses Schreibvorgangs, damit
// zwei Geräte auf dieselbe kommen). Nur bei gleichem Stamm gelten Löschungen der anderen Seite.
// Im Zweifel taucht so etwas Gelöschtes wieder auf, aber nie verschwindet etwas Gezeichnetes.
import { copyFont, countGlyphs, mergeFonts, sameFont } from './schriftformat.js';
import { fixDefault, normalizeStored, templatesFromColumn, templatesToColumn, toStored } from './templates.js';
import { uuidUpper } from './util.js';

export const COLUMNS = { font: 'font', settings: 'settings', gnTemplate: 'template' };
export const KEYS = Object.keys(COLUMNS);

const stammOf = (v) => (typeof v?.stamm === 'string' && v.stamm) || null;
const trusted = (base, theirs) => !!stammOf(base) && stammOf(base) === stammOf(theirs);
/** Beim Ablegen: den Stamm dessen weiterführen, was dort lag (previous, vorher hineingemischt), sonst einen neuen beginnen */
export const stamp = (key, value, previous) => (value == null || key === 'settings' ? value : { ...value, stamm: stammOf(previous) || uuidUpper().slice(0, 8) });

// ------------------------------------------------------------------ Einstellungen
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** JSON mit fester Reihenfolge der Felder (Postgres sortiert sie um) */
const canon = (v) => JSON.stringify(v, (_, x) => (isObject(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? 'null';
const sameValue = (a, b) => a === b || canon(a) === canon(b);

/** Je Feld: Wer es geändert hat, gewinnt. Haben beide geändert (oder ist base unbekannt), entscheidet mineWins. */
export function mergeSettings(base, mine, theirs, mineWins = true) {
  if (!isObject(mine)) return isObject(theirs) ? theirs : null;
  if (!isObject(theirs)) return mine;
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const m = mine[k];
    const o = theirs[k];
    if (m === undefined || o === undefined) out[k] = m === undefined ? o : m;
    else if (sameValue(m, o)) out[k] = o;
    else if (isObject(base) && sameValue(m, base[k])) out[k] = o;
    else if (isObject(base) && sameValue(o, base[k])) out[k] = m;
    else out[k] = mineWins ? m : o;
  }
  return out;
}

// ------------------------------------------------------------------ GoodNotes-Vorlagen
const hashes = new WeakMap();
/** Prüfsumme einer Vorlagen-Datei */
export function hashOf(buffer) {
  let h = hashes.get(buffer);
  if (h) return h;
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const x of new Uint8Array(buffer)) {
    a = Math.imul(a ^ x, 2654435761);
    b = Math.imul(b ^ x, 1597334677);
  }
  h = `${buffer.byteLength}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
  hashes.set(buffer, h);
  return h;
}

/** Vorlagen (gespeicherte Form) oder schon ihre Kurzform { list } → [{ id, name, kind, isDefault, hash }] */
export function digests(value) {
  if (Array.isArray(value?.list)) return value.list;
  return normalizeStored(value).items.map((t) => ({ id: t.id, name: t.name, kind: t.kind || '', isDefault: !!t.isDefault, hash: hashOf(t.buffer) }));
}

const defaultOf = (list) => list.find((t) => t.isDefault)?.id;
const sameTemplate = (a, b) => a.hash === b.hash && a.name === b.name && a.kind === b.kind;

/** base: Kurzform oder null · mine, theirs: gespeicherte Form → gespeicherte Form (leere Liste statt null) */
export function mergeTemplates(base, mine, theirs, { trust = true, mineWins = true } = {}) {
  const items = (v) => new Map(normalizeStored(v).items.map((t) => [t.id, t]));
  const short = (v) => new Map(digests(v).map((t) => [t.id, t]));
  const M = items(mine);
  const m = short(mine);
  const O = items(theirs);
  const o = short(theirs);
  const b = new Map(digests(base).map((t) => [t.id, t]));
  const out = [];
  for (const [id, item] of O) {
    if (!M.has(id)) {
      if (b.has(id) && sameTemplate(b.get(id), o.get(id))) continue; // hier gelöscht
      out.push(item);
    } else if (m.get(id).hash !== o.get(id).hash) {
      if (b.get(id)?.hash === m.get(id).hash) out.push(item);
      else if (b.get(id)?.hash === o.get(id).hash) out.push(M.get(id));
      else out.push(item, { ...M.get(id), id: uuidUpper(), isDefault: false }); // zwei verschiedene Dateien: beide behalten
    } else {
      const pick = (f) => (b.has(id) ? (m.get(id)[f] === b.get(id)[f] ? o.get(id)[f] : m.get(id)[f]) : (mineWins ? m : o).get(id)[f]);
      // kind null heißt „noch nicht erkannt“ (alte Vorlagen), '' heißt „Sonstiges“
      out.push({ ...item, name: pick('name'), kind: pick('kind') || ([item.kind, M.get(id).kind].includes('') ? '' : null) });
    }
  }
  for (const [id, item] of M) {
    if (O.has(id) || (trust && b.has(id) && sameTemplate(b.get(id), m.get(id)))) continue; // schon drin bzw. dort gelöscht
    out.push(item);
  }
  const [dm, dob, db] = [defaultOf([...m.values()]), defaultOf([...o.values()]), defaultOf([...b.values()])];
  const want = base ? (dm === db ? dob : dm) : mineWins ? dm : dob;
  const has = out.some((t) => t.id === want);
  const list = out.map((t) => ({ ...t, isDefault: has ? t.id === want : t.isDefault }));
  return toStored(list.length ? fixDefault(list) : []) || NO_TEMPLATES; // auch eine leere Liste bleibt gespeichert, sonst käme Gelöschtes zurück
}
const NO_TEMPLATES = { version: 2, items: [] };

// ------------------------------------------------------------------ alle drei gleich behandeln
/** Kopie bzw. Kurzform als gemerkter Stand */
export function remember(key, value) {
  if (value == null) return null;
  const stamm = stammOf(value) ? { stamm: value.stamm } : {};
  if (key === 'font') return { ...copyFont(value), ...stamm };
  if (key === 'gnTemplate') return { list: digests(value), ...stamm };
  return JSON.parse(JSON.stringify(value));
}

/** Gleicher Inhalt? Bei Vorlagen darf jede Seite auch die Kurzform sein; nichts und leer ist dasselbe. */
export function same(key, a, b) {
  if (key === 'font') return sameFont(a, b);
  if (key === 'gnTemplate') return canon(digests(a)) === canon(digests(b));
  return sameValue(a ?? null, b ?? null);
}

/** Zwei Stände mischen. base: remember(…) des letzten gemeinsamen Stands oder null. */
export function merge(key, base, mine, theirs, { mineWins = true } = {}) {
  if (key === 'settings') return mergeSettings(base, mine, theirs, mineWins);
  if (!mine && !theirs) return null;
  const trust = trusted(base, theirs);
  return key === 'font' ? mergeFonts(base, mine, theirs, trust) : mergeTemplates(base, mine, theirs, { trust, mineWins });
}

/** Leerer Wert, der trotzdem „gelöscht“ bedeutet (statt „noch nie etwas da gewesen“) */
export const emptyValue = (key) => (key === 'font' ? { version: 1, glyphs: {} } : NO_TEMPLATES);

/** Gibt es überhaupt etwas zu sichern? */
export const isEmpty = (key, value) => (key === 'font' ? !countGlyphs(value) : key === 'gnTemplate' ? !digests(value).length : !isObject(value) || !Object.keys(value).length);

/** Liegt alles von diesem Gerät so in der Cloud? base = letzter bestätigter Cloud-Stand */
export const isSafe = (local, base) => KEYS.every((k) => (base ? same(k, local[k], base[k]) : isEmpty(k, local[k])));

// ------------------------------------------------------------------ Spalten der Tabelle fonts
/** stand: letzter bekannter Cloud-Stand dieses Teils. Wirft bei Vorlagen, die zusammen zu groß für die Spalte sind (deutsche Meldung). */
export function toColumn(key, value, stand) {
  if (value == null) return null;
  return stamp(key, key === 'gnTemplate' ? templatesToColumn(value) || NO_TEMPLATES : value, stand);
}

/** at: updated_at der Zeile, wird zum Stamm, wenn eine alte App geschrieben hat */
export function fromColumn(key, value, at) {
  if (value == null || key === 'settings') return value ?? null;
  const content = key === 'gnTemplate' ? templatesFromColumn(value) || (stammOf(value) ? NO_TEMPLATES : null) : value;
  return content && { ...content, stamm: stammOf(value) || `alt ${at}` };
}
/** Hat eine alte App (bis v87) das geschrieben? Gilt für die Spalte in der Cloud und für den Wert auf dem Gerät. */
export const isOld = (key, value) => value != null && key !== 'settings' && !stammOf(value);
