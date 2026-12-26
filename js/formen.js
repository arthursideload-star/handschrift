// Formen unter „Schreiben“ (Text · Notizen · Tabelle · Mindmap · Zeitstrahl): erkennt, wonach ein eingefügter Text
// aussieht, und liest Links mit fertigem Text (#text=…&form=…, z. B. aus ChatGPT). Ohne DOM, siehe tests/formen.test.mjs.

/** Name im Link → Form in der App. „notes“ ist der Modus Notizen in „Schreiben“. */
export const FORM_OF_LINK = { text: 'text', notizen: 'notes', tabelle: 'table', mindmap: 'mindmap', zeitstrahl: 'timeline' };
export const FORM_NAMES = { text: 'Text', notes: 'Notizen', table: 'Tabelle', mindmap: 'Mindmap', timeline: 'Zeitstrahl' };

const MONTH = '(?:Jan|Feb|Mär|Mar|Apr|Mai|May|Jun|Jul|Aug|Sep|Okt|Oct|Nov|Dez|Dec)[a-zä]*\\.?';
const DATE_LINE = new RegExp(
  `^\\s*(?:[-*•]\\s+)?\\**(?:(?:um|ca\\.|seit|ab)\\s+)?(?:\\d{3,4}(?:\\s*[-–]\\s*\\d{2,4})?(?:\\s*[vn]\\. ?Chr\\.)?|\\d{1,2}\\.\\s?\\d{1,2}\\.(?:\\s?\\d{2,4})?|\\d{1,2}\\.\\s*${MONTH}(?:\\s+\\d{4})?|${MONTH}\\s+\\d{4})\\**\\s*[:–-]`,
  'i',
);
const BULLET = /^(\s*)(?:[-*•+]|\d+[.)])\s+\S/;
const isPipeRow = (l) => /^\s*\|.*\|\s*$/.test(l) || /\S\s\|\s\S/.test(l);
const isRule = (l) => /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);

/**
 * Wonach sieht der Text aus? 'table' | 'timeline' | 'mindmap' | 'notes' | null (ganz normaler Text).
 * Vorsichtig: lieber nichts vorschlagen als etwas Falsches.
 */
export function detectForm(raw) {
  const lines = String(raw ?? '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 3) return null;

  const pipes = lines.filter(isPipeRow).length;
  if (pipes >= 2 && (lines.some(isRule) || pipes >= 3)) return lines.length - pipes <= 1 ? 'table' : 'notes';
  const tabs = lines.map((l) => l.split('\t').length);
  if (tabs[0] > 1 && tabs.filter((n) => n === tabs[0]).length === lines.length) return 'table'; // aus Excel oder Word kopiert

  const dated = lines.filter((l) => DATE_LINE.test(l)).length;
  if (dated >= 3 && dated / lines.length >= 0.75) return 'timeline';

  const heads = lines.filter((l) => /^\s*#{1,6}\s+\S/.test(l)).length;
  const bullets = lines.map((l) => BULLET.exec(l)).filter(Boolean);
  const nested = new Set(bullets.map((m) => m[1].replace(/\t/g, '  ').length)).size > 1;
  if (!heads && nested && bullets.length >= 4 && lines.length - bullets.length <= 1 && !BULLET.test(lines[0])) return 'mindmap';
  const formulas = /\$\$|\\\[|\\frac|\\sqrt/.test(raw);
  if (heads || bullets.length >= 3 || formulas) return 'notes';
  return null;
}

// „#text=50% Rabatt“: ein einzelnes % ist keine gültige Kodierung – dann entziffern, was geht.
function decode(raw) {
  const s = raw.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(s);
  } catch (_) {
    return s.replace(/(%[0-9a-f]{2})+/gi, (m) => {
      try {
        return decodeURIComponent(m);
      } catch (_) {
        return m;
      }
    });
  }
}

/** Text und Form aus der Adresse lesen → { text, form } oder null. */
export function readLink(hash = '', search = '') {
  let text = null;
  let form = null;
  if (hash.startsWith('#text=')) {
    let raw = hash.slice(6);
    const m = /&form=([a-z]+)$/i.exec(raw); // nur am Ende: „#text=Tom & Jerry“ bleibt ganz
    if (m) {
      raw = raw.slice(0, m.index);
      form = FORM_OF_LINK[m[1].toLowerCase()] || null;
    }
    text = decode(raw);
  }
  const q = new URLSearchParams(search);
  if (q.get('text')) {
    text = q.get('text');
    form = FORM_OF_LINK[(q.get('form') || '').toLowerCase()] || form;
  }
  return text == null ? null : { text, form };
}

// ------------------------------------------------------------------ Text als Link verschicken
const NAME_OF_FORM = { text: 'text', notes: 'notizen', table: 'tabelle', mindmap: 'mindmap', timeline: 'zeitstrahl' };
/** Längere Texte passen nicht zuverlässig in einen Link: Viele Messenger schneiden Adressen ab etwa 4.000 Zeichen ab. */
export const LINK_LIMIT = 2000;
const URL_LIMIT = 4000;
/** Adresse mit Text und Form, die readLink wieder liest; null, wenn der Text zu lang ist. */
export function shareLink(base, text, form) {
  const t = String(text).trim();
  if (t.length > LINK_LIMIT) return null;
  // Klammern und Satzzeichen am Ende verschlucken manche Messenger, deshalb steht die Form immer dahinter
  const url = `${base}#text=${encodeURIComponent(t).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}&form=${NAME_OF_FORM[form] || 'text'}`;
  return url.length > URL_LIMIT ? null : url;
}
