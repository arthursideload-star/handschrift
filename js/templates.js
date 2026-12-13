// Several GoodNotes templates (e.g. "Liniert", "Kariert", "Leer", "Gepunktet").
// Pure helpers without DOM, shared by main.js, cloud.js and the Node tests.
//
// Stored locally under the old key 'gnTemplate' (so cloud sync keeps its column
// mapping) but as a list:   { version: 2, items: [{ id, name, kind, isDefault, buffer }] }
// Cloud column 'template':   { version: 2, items: [{ id, name, kind, isDefault, b64 }] }
// Old shapes that are still read: local { name, buffer }, cloud { name, b64 }.

export const TEMPLATE_KINDS = {
  liniert: 'Liniert',
  kariert: 'Kariert',
  gepunktet: 'Gepunktet',
  leer: 'Leer',
  cornell: 'Cornell',
  '': 'Sonstiges',
};

// The cloud column must stay below 8 MB (pg_column_size). Base64 adds a third,
// so all templates together may have about 5.5 MB.
export const TEMPLATE_LIMIT_BYTES = 5.5 * 1024 * 1024;
const COLUMN_LIMIT_CHARS = 7.6 * 1024 * 1024;

// Id given to the single template of the old format (same on every device,
// so a migrated local list and a migrated cloud value compare as equal).
export const LEGACY_ID = 'legacy';

/** Template kind for a paper definition from paper.js (or its key's definition). */
export function paperKind(def) {
  if (!def) return '';
  if (def.cornell) return 'cornell';
  return { lines: 'liniert', grid: 'kariert', dots: 'gepunktet', blank: 'leer' }[def.kind] || '';
}

/** Guess the kind from a text (file name, GoodNotes paper name …); '' if nothing fits. */
export function kindFromText(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return '';
  if (/cornell/.test(t)) return 'cornell';
  if (/punkt|dot(s|ted)?\b|bullet/.test(t)) return 'gepunktet';
  if (/karier|kästchen|kaestchen|karo|grid|squared|square|mathe/.test(t)) return 'kariert';
  if (/linie|lineatur|lined|ruled|college|narrow|zeilen/.test(t)) return 'liniert';
  if (/\bleer|blank|blanko|plain|empty|unliniert/.test(t)) return 'leer';
  return '';
}

/** Kind from the detected paper geometry (see gn-paper.js). */
export function kindFromGeo(geo) {
  if (!geo) return '';
  if (geo.cornell) return 'cornell';
  return { lines: 'liniert', grid: 'kariert', dots: 'gepunktet', blank: 'leer' }[geo.kind] || '';
}

/**
 * Kind of a freshly added template: the file name says what the user meant
 * ("Kariert.goodnotes"), otherwise the paper we found in the PDF, otherwise
 * the names GoodNotes stores for the paper.
 */
export function detectKind(fileName, analysis) {
  return (
    kindFromText(stem(fileName)) ||
    kindFromGeo(analysis && analysis.paperGeo) ||
    kindFromText(analysis && analysis.paperNames && analysis.paperNames.join(' ')) ||
    ''
  );
}

const stem = (name) =>
  String(name || '')
    .replace(/\.goodnotes$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const GENERIC = /^(untitled|ohne titel|unbenannt|notizbuch|neues notizbuch|notebook|new notebook|vorlage|template|dokument|document|goodnotes)\b/i;

/** Name suggestion: the file name, unless it is generic – then the paper kind. */
export function suggestName(fileName, kind, existingNames = []) {
  let base = stem(fileName);
  if (!base || GENERIC.test(base) || !/[a-zäöüß]/i.test(base)) base = kind ? TEMPLATE_KINDS[kind] : 'Vorlage';
  base = base.slice(0, 40);
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

const byteLen = (b) => (b ? b.byteLength || 0 : 0);

/** Make sure exactly one item is the default (the first one if none is marked). */
export function fixDefault(items) {
  const i = Math.max(0, items.findIndex((t) => t.isDefault));
  items.forEach((t, k) => (t.isDefault = k === i));
  return items;
}

/**
 * Stored value (any version) → { items, migrated }. Items keep their buffer;
 * `kind` is null when unknown yet (old format), so the caller can detect it.
 */
export function normalizeStored(value) {
  if (!value) return { items: [], migrated: false };
  if (Array.isArray(value.items)) {
    const items = value.items
      .filter((t) => t && t.buffer && byteLen(t.buffer))
      .map((t, i) => ({
        id: String(t.id || `t${i}`),
        name: String(t.name || 'Vorlage'),
        kind: Object.prototype.hasOwnProperty.call(TEMPLATE_KINDS, t.kind) ? t.kind : null,
        isDefault: !!t.isDefault,
        buffer: t.buffer,
      }));
    return { items: fixDefault(items), migrated: false };
  }
  if (value.buffer && byteLen(value.buffer)) {
    // Version 1: one template { name, buffer }
    return {
      items: [{ id: LEGACY_ID, name: stem(value.name) || 'Vorlage', kind: null, isDefault: true, buffer: value.buffer }],
      migrated: true,
    };
  }
  return { items: [], migrated: false };
}

/** List → value for IndexedDB (only the fields worth keeping). */
export function toStored(items) {
  if (!items.length) return null;
  return {
    version: 2,
    items: items.map((t) => ({ id: t.id, name: t.name, kind: t.kind == null ? null : t.kind, isDefault: !!t.isDefault, buffer: t.buffer })),
  };
}

export const totalBytes = (items) => items.reduce((a, t) => a + byteLen(t.buffer), 0);

/** Short fingerprint to see whether two stored values differ (used by cloud sync). */
export function templatesSignature(value) {
  const { items } = normalizeStored(value);
  return items.map((t) => [t.id, byteLen(t.buffer), t.isDefault ? 1 : 0, t.name, t.kind || ''].join(':')).join('|');
}

// ------------------------------------------------------------------ cloud (de)serialisation
function toBase64(buffer) {
  const u8 = new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Local value (any version) → cloud column value (or null). Throws if too big for the column. */
export function templatesToColumn(value) {
  const { items } = normalizeStored(value);
  if (!items.length) return null;
  const out = {
    version: 2,
    items: items.map((t) => ({ id: t.id, name: t.name, kind: t.kind || '', isDefault: !!t.isDefault, b64: toBase64(t.buffer) })),
  };
  const chars = out.items.reduce((a, t) => a + t.b64.length + t.name.length + 80, 0);
  if (chars > COLUMN_LIMIT_CHARS) {
    throw new Error('Deine GoodNotes-Vorlagen sind zusammen zu groß für die Cloud (höchstens 8 MB). Lösch eine Vorlage, die du nicht brauchst.');
  }
  return out;
}

/** Cloud column value (old { name, b64 } or version 2) → local value (version 2) or null. */
export function templatesFromColumn(value) {
  if (!value) return null;
  if (Array.isArray(value.items)) {
    const items = value.items
      .filter((t) => t && t.b64)
      .map((t, i) => ({
        id: String(t.id || `t${i}`),
        name: String(t.name || 'Vorlage'),
        kind: Object.prototype.hasOwnProperty.call(TEMPLATE_KINDS, t.kind) ? t.kind : '',
        isDefault: !!t.isDefault,
        buffer: fromBase64(t.b64),
      }));
    return items.length ? toStored(fixDefault(items)) : null;
  }
  if (value.b64) {
    const { items } = normalizeStored({ name: value.name, buffer: fromBase64(value.b64) });
    return toStored(items);
  }
  return null;
}

// ------------------------------------------------------------------ choosing a template
/**
 * Template for one export. choice = 'auto' (or unknown id): the template whose
 * kind matches the paper (Standard first), otherwise the Standard template.
 */
export function pickTemplate(items, paperDef, choice) {
  if (!items.length) return null;
  if (choice && choice !== 'auto') {
    const t = items.find((x) => x.id === choice);
    if (t) return t;
  }
  const kind = paperKind(paperDef);
  const same = items.filter((t) => kind && t.kind === kind);
  return same.find((t) => t.isDefault) || same[0] || items.find((t) => t.isDefault) || items[0];
}
