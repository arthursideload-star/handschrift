// Englisches Wörterbuch (js/sprache-en.js): Form der Einträge, Zeilenstruktur der Beispiele und Stichproben.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DICT, PATTERNS } from '../js/sprache-en.js';
import { pageInEnglish, t } from '../js/sprache.js';
import { parseMindmap, parseTable, parseTimeline } from '../js/diagrams.js';

const squash = (s) => s.replace(/\s+/g, ' ').trim();
const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');

// EXAMPLES aus js/main.js auslesen (reines Objekt aus Zeichenketten und Listen)
const examples = new Function(`return ${/const EXAMPLES = (\{[\s\S]*?\n\});/.exec(main)[1]}`)();

/** Wie t() im Browser, wenn Englisch eingestellt ist. */
function en(s) {
  const key = squash(s);
  if (Object.hasOwn(DICT, key)) return DICT[key];
  for (const [re, to] of PATTERNS) {
    const m = re.exec(key);
    if (m) return typeof to === 'function' ? to(...m.slice(1).map((x) => x ?? '')) : key.replace(re, to);
  }
  return s;
}

test('Einträge: nicht leer, ohne Geviertstrich, Schlüssel zusammengefasst', () => {
  for (const [key, value] of Object.entries(DICT)) {
    assert.equal(key, squash(key), `Schlüssel nicht zusammengefasst: ${key}`);
    assert.equal(typeof value, 'string', key);
    assert.ok(value.trim(), `leer: ${key}`);
    assert.ok(!value.includes('—'), `Geviertstrich: ${key}`);
  }
});

test('Einträge: eine Übersetzung wird nicht noch einmal übersetzt', () => {
  // Der MutationObserver sieht auch die eigenen Änderungen: Englisch muss stabil bleiben
  for (const value of Object.values(DICT)) assert.equal(squash(en(value)), squash(value), value);
});

test('Muster: verankert und ohne Geviertstrich', () => {
  for (const [re, to] of PATTERNS) {
    assert.ok(re.source.startsWith('^') && re.source.endsWith('$'), String(re));
    assert.ok(!String(to).includes('—'), String(re));
  }
});

test('Beispiele behalten Zeilen, Einrückung und Trennzeichen', () => {
  const shape = (s) => s.split('\n').map((l) => [/^\s*(?:- )?/.exec(l)[0], (l.match(/\|/g) || []).length, /^\d{4}: /.test(l)]);
  for (const key of ['table', 'timeline', 'mindmap']) {
    const de = examples[key];
    const out = en(de);
    assert.notEqual(out, de, key);
    assert.deepEqual(shape(out), shape(de), key);
  }
  const n = (key) => examples[key].split('\n').length;
  assert.equal(parseTable(en(examples.table)).rows.length, n('table'));
  assert.equal(parseTimeline(en(examples.timeline)).events.length, n('timeline'));
  assert.ok(parseMindmap(en(examples.mindmap)));
  for (const key of ['tableTitle', 'timelineTitle']) assert.notEqual(en(examples[key]), examples[key]);
  const sample = /const SAMPLE_TEXT = '([^']*)';/.exec(main)[1];
  assert.notEqual(en(sample), sample);
});

test('Links auf Themenseiten: englische Fassung, mit und ohne .html', () => {
  for (const [de, en] of [['./lernzettel', './en/study-notes'], ['./lernzettel.html', './en/study-notes'], ['./chatgpt#prompt', './en/chatgpt#prompt'],
    ['./eigene-handschrift', './en/handwriting-font'], ['./kontakt.html?thema=konto', './en/contact?thema=konto'], ['./impressum.html', null], ['./', null], ['#', null]]) {
    assert.equal(pageInEnglish(de), en, de);
    if (en) assert.ok(existsSync(new URL(`../${en.replace(/[?#].*/, '')}.html`, import.meta.url)), en);
  }
});

test('Stichproben', () => {
  assert.equal(t('Schreiben'), 'Schreiben'); // ohne ?lang=en bleibt alles deutsch
  const cases = {
    'Meine Schrift': 'My handwriting',
    'In GoodNotes öffnen': 'Open in GoodNotes',
    'Neu würfeln': 'Shuffle',
    'Nur Schrift': 'Ink only',
    Impressum: 'Legal notice (German)',
    '1 Seite': '1 page',
    '3 Seiten': '3 pages',
    'Als Tabelle schreiben': 'Write as table',
    '0,35 mm': '0.35 mm',
    'A4 (210 × 297 mm)': 'A4 (210 × 297 mm)',
    'Für deinen Text: noch 4 Zeichen': 'For your text: 4 characters to go',
    '210 × 297 mm · Papier: Linien 8,5 mm · Muster-Strich ✓': '210 × 297 mm · Paper: lines 8.5 mm · Sample stroke ✓',
    'Antwortfelder: 2× Linien, 1× Kasten': 'Answer fields: 2× lines, 1× box',
    'ZACK! Zack, PDF fertig.': 'ZACK! Zack, PDF done.',
    'Farben und Dunkelmodus': 'Colours and dark mode',
    'Beispiel: Tabelle in Handschrift': 'Example: table in handwriting',
    'Seite 2 von 3 … 40 %': 'Page 2 of 3 … 40%',
  };
  for (const [de, out] of Object.entries(cases)) assert.equal(en(de), out, de);
  assert.equal(en('Mein eigener Satz'), 'Mein eigener Satz');
});
