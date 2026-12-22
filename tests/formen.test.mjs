// Formen erkennen und Links lesen (js/formen.js): node --test tests/formen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectForm, readLink } from '../js/formen.js';

test('Tabelle: Markdown, aus Excel, mit Überschrift', () => {
  assert.equal(detectForm('| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |'), 'table');
  assert.equal(detectForm('Planeten\n| A | B |\n|---|---|\n| 1 | 2 |'), 'table');
  assert.equal(detectForm('Name\tNote\nAnna\t1\nBen\t2'), 'table');
  assert.equal(detectForm('# Thema\nEin Satz.\n| A | B |\n|---|---|\n| 1 | 2 |\nNoch ein Satz.'), 'notes');
});

test('Zeitstrahl: Jahreszahlen, Tage, Monate', () => {
  assert.equal(detectForm('1789: Sturm auf die Bastille\n1791: Verfassung\n1799: Napoleon'), 'timeline');
  assert.equal(detectForm('- **1914–1918**: Erster Weltkrieg\n- **1919**: Versailles\n- **1933**: Machtübernahme'), 'timeline');
  assert.equal(detectForm('3. Oktober 1990: Einheit\n9. November 1989: Mauerfall\n17.6.1953: Aufstand'), 'timeline');
  assert.equal(detectForm('753 v. Chr.: Gründung Roms\n509 v. Chr.: Republik\n27 v. Chr.: Augustus\n476 n. Chr.: Ende'), 'timeline');
});

test('Mindmap und Notizen', () => {
  assert.equal(detectForm('Revolution\n- Ursachen\n  - Hunger\n  - Schulden\n- Folgen'), 'mindmap');
  assert.equal(detectForm('# Fotosynthese\n- Licht\n- Wasser'), 'notes');
  assert.equal(detectForm('Einkauf:\n- Milch\n- Brot\n- Eier'), 'notes');
  assert.equal(detectForm('Es gilt\n$$ \\frac{1}{2} $$\nalso die Hälfte.'), 'notes');
});

test('normaler Text bekommt keinen Vorschlag', () => {
  assert.equal(detectForm(''), null);
  assert.equal(detectForm('Hallo! Das hier ist meine eigene Handschrift.'), null);
  assert.equal(detectForm('Liebe Oma,\ndanke für das Geschenk.\nIch freue mich sehr.\nDein Tim'), null);
  assert.equal(detectForm('Im Jahr 1789 begann die Revolution.\nDanach war alles anders.\n1799 kam Napoleon.'), null);
  assert.equal(detectForm('a | b oder c\nzweite Zeile\ndritte Zeile'), null);
});

test('Link mit Text und Form', () => {
  assert.deepEqual(readLink('#text=Hallo%20Welt'), { text: 'Hallo Welt', form: null });
  assert.deepEqual(readLink('#text=A%0AB&form=notizen'), { text: 'A\nB', form: 'notes' });
  assert.deepEqual(readLink('#text=1%20%7C%202&form=tabelle'), { text: '1 | 2', form: 'table' });
  assert.deepEqual(readLink('#text=x&form=quatsch'), { text: 'x', form: null });
  assert.deepEqual(readLink('#text=Tom & Jerry'), { text: 'Tom & Jerry', form: null });
  assert.deepEqual(readLink('#text=50% Rabatt'), { text: '50% Rabatt', form: null });
  assert.deepEqual(readLink('#text=a%26form%3Dtabelle'), { text: 'a&form=tabelle', form: null }); // kodiert: gehört zum Text
  assert.deepEqual(readLink('', '?text=Hi&form=mindmap'), { text: 'Hi', form: 'mindmap' });
  assert.equal(readLink('#access_token=abc', ''), null);
});
