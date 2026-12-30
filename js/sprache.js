// Englische Oberfläche. Die App ist auf Deutsch geschrieben; bei ?lang=en (gemerkt auf dem Gerät) übersetzt dieses Modul
// alles, was auf der Seite erscheint, mit dem Wörterbuch in js/sprache-en.js. Fehlt ein Eintrag, bleibt der deutsche Text
// stehen. Eigene Texte (Textfelder, Blätter) und alles mit translate="no" werden nie angefasst.
const KEY = 'handschrift.lang';
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP = 'textarea, script, style, canvas, code, .char, .chip, #cur-char, [translate="no"], [contenteditable]';

// Themenseiten, die es auch auf Englisch gibt (scripts/seiten-inhalt.mjs)
const PAGES = {
  lernzettel: 'study-notes', chatgpt: 'chatgpt', goodnotes: 'goodnotes', mathe: 'math', arbeitsblatt: 'worksheet', mindmap: 'study-notes',
  'eigene-handschrift': 'handwriting-font', 'handschrift-generator': '', kontakt: 'contact',
};
/** './chatgpt#prompt' oder './chatgpt.html' → './en/chatgpt#prompt'; ohne englische Fassung unverändert (null) */
export function pageInEnglish(href) {
  const m = /^\.\/([a-z-]+)(?:\.html)?([?#].*)?$/.exec(href || '');
  return m && Object.hasOwn(PAGES, m[1]) ? `./en/${PAGES[m[1]]}${m[2] || ''}` : null;
}

let dict = null;
let patterns = [];

export const lang = () => (dict ? 'en' : 'de');
/** Wörterbuch eines Teils, der erst später lädt (js/pro-en.js). Bestehende Einträge gehen vor. */
export function ergaenzen(mehr, muster) {
  if (!dict) return;
  dict = { ...mehr, ...dict };
  patterns = [...patterns, ...muster];
}
const squash = (s) => s.replace(/\s+/g, ' ').trim();

/** Deutscher Text → Text in der eingestellten Sprache (unbekannt: unverändert). */
export function t(s) {
  if (!dict || !s) return s;
  const key = squash(s);
  if (Object.hasOwn(dict, key)) return dict[key];
  for (const [re, to] of patterns) {
    const m = re.exec(key);
    if (m) return typeof to === 'function' ? to(...m.slice(1).map((x) => x ?? '')) : key.replace(re, to);
  }
  return s;
}

function text(node) {
  const v = node.nodeValue;
  if (!/\p{L}/u.test(v) || node.parentElement?.closest(SKIP)) return;
  const n = t(v);
  if (n !== v && n !== squash(v)) node.nodeValue = /^\s*/.exec(v)[0] + n + /\s*$/.exec(v)[0]; // Leerzeichen an den Rändern behalten
}

function attrs(el) {
  if (el.closest('[translate="no"]')) return;
  const page = el.tagName === 'A' && pageInEnglish(el.getAttribute('href'));
  if (page) el.setAttribute('href', page);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const n = t(v);
    if (n !== v) el.setAttribute(a, n);
  }
}

function tree(root) {
  if (root.nodeType === Node.TEXT_NODE) return text(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  attrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === Node.TEXT_NODE ? text(n) : attrs(n);
}

function wanted() {
  const q = new URLSearchParams(location.search).get('lang');
  try {
    if (q === 'en' || q === 'de') localStorage.setItem(KEY, q);
    return localStorage.getItem(KEY) === 'en';
  } catch (_) {
    return q === 'en';
  }
}

/** Vor dem Aufbau der Oberfläche aufrufen. Lädt das Wörterbuch nur, wenn Englisch eingestellt ist. */
export async function startLang() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-lang-switch]');
    if (!a) return;
    e.preventDefault();
    const next = lang() === 'en' ? 'de' : 'en';
    location.href = `${location.pathname}?lang=${next}`;
  });
  if (!wanted()) return;
  try {
    const m = await import('./sprache-en.js');
    dict = m.DICT;
    patterns = m.PATTERNS;
  } catch (err) {
    console.warn('Übersetzung nicht geladen', err);
    return;
  }
  document.documentElement.lang = 'en';
  document.title = t(document.title);
  const ask = window.confirm.bind(window);
  window.confirm = (msg) => ask(t(msg));
  tree(document.body);
  const switchLabel = () => document.querySelectorAll('[data-lang-switch]').forEach((a) => {
    if (a.textContent === 'Deutsch') return;
    a.textContent = 'Deutsch';
    a.lang = 'de';
  });
  switchLabel();
  new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'characterData') text(r.target);
      else if (r.type === 'attributes') attrs(r.target);
      else r.addedNodes.forEach(tree);
    }
    switchLabel();
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
