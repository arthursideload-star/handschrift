// Foto → Handschrift: Dokumentmodell (js/board-doc.js). Run: node --test tests/board-doc.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderInline, parseMarkup, aiToMarkup, ocrLinesToMarkup, findUnsure, resolveUnsure, acceptAllUnsure,
  missingLines, markupToHtml, markupPlainText, latexToText, SUP, SUB, UNDER, STRIKE, UNSURE,
} from '../js/board-doc.js';

const styleAt = (r, ch, nth = 0) => {
  let k = -1;
  for (let i = 0; i < r.text.length; i++) if (r.text[i] === ch && ++k === nth) return r.styles[i];
  return undefined;
};

// ------------------------------------------------------------ Inline
test('Hoch-/Tiefstellung: Unicode und ^{}/_{} ergeben Grundzeichen mit Stil', () => {
  let r = renderInline('E = mc²');
  assert.equal(r.text, 'E = mc2');
  assert.equal(styleAt(r, '2'), SUP);
  r = renderInline('H₂O + CO₂');
  assert.equal(r.text, 'H2O + CO2');
  assert.equal(styleAt(r, '2', 0), SUB);
  assert.equal(styleAt(r, '2', 1), SUB);
  r = renderInline('a^{n+1} = x_{1} · 10^-3');
  assert.equal(r.text, 'an+1 = x1 · 10-3');
  assert.equal(styleAt(r, 'n'), SUP);
  assert.equal(styleAt(r, '+'), SUP);
  assert.equal(styleAt(r, '1', 1), SUB);
  assert.equal(styleAt(r, '-'), SUP);
  assert.equal(styleAt(r, '3'), SUP);
  assert.equal(styleAt(r, '·'), 0, 'Malpunkt bleibt ein Malpunkt (kein *)');
  r = renderInline('2^10 und H_2SO_4');
  assert.equal(r.text, '210 und H2SO4');
  assert.deepEqual([...r.styles.slice(1, 3)], [SUP, SUP]);
});

test('Rechenzeichen bleiben erhalten (× bleibt ×, nicht x)', () => {
  const r = renderInline('3 × 4 ÷ 2 ≈ 6 → fertig ≠ 7');
  assert.equal(r.text, '3 × 4 ÷ 2 ≈ 6 → fertig ≠ 7');
  assert.equal(renderInline('a – b … “c”').text, 'a - b ... "c"');
});

test('Unterstrichen, fett, durchgestrichen; Lücken ____ bleiben Text', () => {
  let r = renderInline('Das __Atom__ ist ~~klein~~ winzig');
  assert.equal(r.text, 'Das Atom ist klein winzig');
  assert.equal(styleAt(r, 'A'), UNDER);
  assert.equal(styleAt(r, 'k'), STRIKE);
  assert.equal(styleAt(r, 'w'), 0);
  r = renderInline('Die **Zelle** ist ____ groß');
  assert.equal(r.text, 'Die Zelle ist ____ groß');
  assert.equal(styleAt(r, 'Z'), UNDER);
  assert.equal(styleAt(r, '_'), 0);
});

test('Unsichere Stellen: Vorschlag + (?) bzw. [?], Zähler', () => {
  let r = renderInline('Die [?Mitochondrien?] sind [?] Kraftwerke');
  assert.equal(r.text, 'Die Mitochondrien(?) sind [?] Kraftwerke');
  assert.equal(r.unsure, 2);
  assert.ok(styleAt(r, 'M') & UNSURE);
  r = renderInline('Die [?Mitochondrien?] sind', { markUnsure: false });
  assert.equal(r.text, 'Die Mitochondrien sind');
});

test('Brüche und LaTeX aus ChatGPT werden lesbar und bleiben mathematisch gleich', () => {
  assert.equal(latexToText('$\\frac{a+b}{2}$'), '(a+b)/2');
  assert.equal(latexToText('\\frac{1}{x}'), '1/x');
  assert.equal(latexToText('a \\cdot b \\leq \\pi'), 'a · b ≤ π');
  assert.equal(latexToText('\\sqrt{2}'), '√2');
  const r = renderInline('½ Liter');
  assert.equal(r.text, '1/2 Liter');
  assert.equal(r.styles[0], SUP);
  assert.equal(r.styles[2], SUB);
});

// ------------------------------------------------------------ Markup
test('Markup → Blöcke: Überschriften, Listen, Kasten, Formel, Tabelle, Skizze, Trennlinie', () => {
  const md = [
    '# Die Zelle',
    'Die Zelle ist die kleinste Einheit.',
    '',
    '## Bestandteile',
    '- Zellkern',
    '  - enthält DNA',
    '- Zellmembran',
    '1. erstens',
    'a) Teilaufgabe',
    '',
    '> Definition: Ein Organell ist ein Bereich der Zelle.',
    '> - mit eigener Aufgabe',
    '',
    '$$ c = λ · f $$',
    '$$ E = h · f $$',
    '',
    '| Organell | Aufgabe |',
    '|---|---|',
    '| Zellkern | Steuerung |',
    '| Mitochondrium |',
    '',
    '[Skizze: Pflanzenzelle | Zellwand | Chloroplast]',
    '---',
    '  Bsp.: Bakterium',
    '\\> 5 ist größer',
  ].join('\n');
  const b = parseMarkup(md);
  const types = b.map((x) => x.type);
  assert.deepEqual(types, ['heading', 'lines', 'blank', 'heading', 'lines', 'blank', 'box', 'blank', 'formula', 'blank', 'table', 'blank', 'sketch', 'rule', 'lines']);
  assert.equal(b[0].level, 1);
  assert.equal(b[3].level, 2);
  const list = b[4].items;
  assert.deepEqual(list.map((i) => [i.kind, i.level]), [['bullet', 0], ['bullet', 1], ['bullet', 0], ['number', 0], ['number', 0]]);
  assert.equal(list[3].label, '1.');
  assert.equal(list[4].label, 'a)');
  assert.equal(b[6].items.length, 2);
  assert.equal(b[6].items[1].kind, 'bullet');
  assert.equal(b[8].lines.length, 2);
  assert.equal(b[10].header, true);
  assert.deepEqual(b[10].rows[2], ['Mitochondrium', ''], 'kurze Zeilen werden aufgefüllt');
  assert.equal(b[12].title, 'Pflanzenzelle');
  assert.deepEqual(b[12].labels, ['Zellwand', 'Chloroplast']);
  const last = b[14].items;
  assert.equal(last[0].level, 1, 'eingerückt');
  assert.equal(last[1].kind, 'text');
  assert.equal(last[1].text, '> 5 ist größer', 'Backslash schützt vor Markup');
});

// ------------------------------------------------------------ KI → Markup
const AI = {
  lines: [
    { id: 1, text: 'Photosynthese', area: 1 },
    { id: 2, text: 'Pflanzen stellen aus Licht Zucker her.', area: 1 },
    { id: 3, text: '• Ort: Chloroplasten', area: 1 },
    { id: 4, text: 'Zeit: tagsüber', area: 1 },
    { id: 5, text: '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂', area: 1 },
    { id: 6, text: 'Merke: Ohne Licht keine Photosynthese!', area: 2 },
    { id: 7, text: 'Stoff | Formel', area: 2 },
    { id: 8, text: 'Glucose | C₆H₁₂O₆', area: 2 },
    { id: 9, text: '- 5 + 3 = -2', area: 2 },
    { id: 10, text: 'Die [?Stomata?] regeln den Gasaustausch.', area: 2 },
  ],
  blocks: [
    { type: 'heading', level: 1, line_ids: [1] },
    { type: 'text', line_ids: [2] },
    { type: 'bullet', level: 1, line_ids: [3, 4] },
    { type: 'formula', line_ids: [5] },
    { type: 'box', line_ids: [6] },
    { type: 'table', header: true, line_ids: [7, 8, 7] },
    { type: 'text', line_ids: [9, 99] },
  ],
};

test('KI-Antwort → Markup: Text wortgetreu, Struktur übernommen, nichts verloren', () => {
  const r = aiToMarkup(AI);
  assert.equal(r.recovered, 1, 'Zeile 10 war keinem Block zugeordnet');
  assert.equal(r.dropped, 2, 'doppelte 7 und unbekannte 99');
  assert.deepEqual(missingLines(AI.lines, r.markup), []);
  const md = r.markup.split('\n');
  assert.equal(md[0], '# Photosynthese');
  assert.ok(md.includes('- Ort: Chloroplasten'), 'Aufzählungszeichen wird zum Stichpunkt, nicht verdoppelt');
  assert.ok(md.includes('- Zeit: tagsüber'));
  assert.ok(md.includes('$$ 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂ $$'));
  assert.ok(md.includes('---'), 'Bereichswechsel → Trennlinie');
  assert.ok(md.includes('> Merke: Ohne Licht keine Photosynthese!'));
  assert.ok(md.includes('| Stoff | Formel |') && md.includes('| --- | --- |'));
  assert.ok(md.includes('\\- 5 + 3 = -2'), 'Rechnung mit Minus wird kein Stichpunkt');
  assert.equal(md[md.length - 1], 'Die [?Stomata?] regeln den Gasaustausch.', 'fehlende Zeile an ihrer Stelle');
  const blocks = parseMarkup(r.markup);
  const minus = blocks.flatMap((b) => b.items || []).find((i) => i.text.startsWith('- 5'));
  assert.equal(minus.kind, 'text');
  // Alles, was auf dem Foto stand, wird auch geschrieben
  const plain = markupPlainText(r.markup, { markUnsure: false });
  for (const w of ['Photosynthese', 'Chloroplasten', 'Glucose', 'Stomata', 'Gasaustausch', 'Ohne Licht keine Photosynthese!']) assert.ok(plain.includes(w), w);
});

test('KI-Antwort ohne Blöcke: alle Zeilen als Text in Originalreihenfolge', () => {
  const r = aiToMarkup({ lines: AI.lines, blocks: [] });
  assert.equal(r.recovered, AI.lines.length);
  assert.deepEqual(missingLines(AI.lines, r.markup), []);
  assert.ok(r.markup.indexOf('Photosynthese') < r.markup.indexOf('Stomata'));
});

test('KI-Antwort mit Müll: Steuerzeichen, leere Zeilen, falsche Typen', () => {
  const r = aiToMarkup({ lines: [{ id: 'a', text: '  Hallo\u0007  Welt ' }, { id: 'b', text: '' }, { id: 'c', text: '# keine Überschrift' }], blocks: [{ type: 'quatsch', line_ids: ['a', 'c'] }] });
  assert.equal(r.markup, 'Hallo Welt\n\\# keine Überschrift');
  assert.equal(parseMarkup(r.markup)[0].items[1].text, '# keine Überschrift');
});

test('Skizze und Beispiel', () => {
  const r = aiToMarkup({
    lines: [{ id: 1, text: 'Zellwand' }, { id: 2, text: 'Zellkern' }, { id: 3, text: 'Bsp.: Zwiebelzelle' }],
    blocks: [{ type: 'sketch', title: 'Pflanzenzelle', line_ids: [1, 2] }, { type: 'example', line_ids: [3] }],
  });
  assert.equal(r.markup, '[Skizze: Pflanzenzelle | Zellwand | Zellkern]\n\n  Bsp.: Zwiebelzelle');
  assert.deepEqual(missingLines([{ text: 'Zellwand' }, { text: 'Zellkern' }, { text: 'Bsp.: Zwiebelzelle' }], r.markup), []);
});

// ------------------------------------------------------------ Tesseract
test('Tesseract-Zeilen → Markup: unsichere Wörter markiert, Überschrift, Stichpunkte, Absätze', () => {
  const L = (text, y, h, words) => ({ text, x0: 10, x1: 300, y0: y, y1: y + h, words });
  const md = ocrLinesToMarkup([
    L('Die Zelle', 10, 60, [{ text: 'Die', conf: 92 }, { text: 'Zelle', conf: 90 }]),
    L('Zellen sind klein', 100, 35, [{ text: 'Zellen', conf: 88 }, { text: 'sind', conf: 41 }, { text: 'klein', conf: 77 }]),
    L('• Zellkern', 145, 35, [{ text: '•', conf: 70 }, { text: 'Zellkern', conf: 85 }]),
    L('|||', 190, 35, [{ text: '|||', conf: 10 }]),
    L('neuer Absatz', 300, 35, [{ text: 'neuer', conf: 90 }, { text: 'Absatz', conf: 90 }]),
  ]);
  assert.equal(md, '# Die Zelle\nZellen [?sind?] klein\n- Zellkern\n\nneuer Absatz');
});

test('Erkennung auf dem Gerät: fast sicher falsch gelesene Wörter (mittlere Sicherheit < illegibleBelow) werden zu [?]', () => {
  const L = (y, words) => ({ text: words.map((w) => w.text).join(' '), x0: 10, x1: 300, y0: y, y1: y + 30, h: 30, region: 0, words });
  const lines = [
    L(10, [{ text: 'Kreide', conf: 95, mean: 98 }, { text: 'xq7', conf: 30, mean: 42 }, { text: 'Tafel', conf: 60, mean: 80 }]),
    L(50, [{ text: 'Wq', conf: 20, mean: 35 }]), // nur Unleserliches → Zeile entfällt (wie bisher bei [?]-Zeilen)
    L(90, [{ text: 'Zeile', conf: 90 }]), // ohne mean (Tesseract): Schwelle greift nicht
  ];
  // die entfallene Zeile hinterlässt eine Lücke → neuer Absatz (wie bei jeder größeren Lücke)
  assert.equal(ocrLinesToMarkup(lines, { unsureBelow: 75, illegibleBelow: 50 }), 'Kreide [?] [?Tafel?]\n\nZeile');
  // ohne Schwelle unverändert wie bisher
  assert.equal(ocrLinesToMarkup(lines, { unsureBelow: 75 }), 'Kreide [?xq7?] [?Tafel?]\n[?Wq?]\nZeile');
});

test('Zeilen der Erkennung auf dem Gerät: Leerzeile zwischen Tafelbereichen, Schrifthöhe aus gedrehten Boxen', () => {
  const L = (text, region, y, h, extra = {}) => ({ text, region, x0: 10, x1: 300, y0: y, y1: y + 40, h, words: [{ text, conf: 95 }], ...extra });
  // linke Spalte (Bereich 0) und rechte Spalte (Bereich 1) auf gleicher Höhe: ohne Leerzeile verschwämmen sie
  const md = ocrLinesToMarkup([L('links oben', 0, 10, 30), L('links unten', 0, 55, 30), L('rechts oben', 1, 10, 30), L('rechts unten', 1, 55, 30)]);
  assert.equal(md, 'links oben\nlinks unten\n\nrechts oben\nrechts unten');
  // schräge Zeile: Box 3× so hoch wie die Schrift – mit h (Schrifthöhe) keine falsche Überschrift
  const slanted = ocrLinesToMarkup([L('erste Zeile', 0, 10, 30), { ...L('schräge Zeile', 0, 60, 30), y1: 150 }, L('dritte Zeile', 0, 160, 30)]);
  assert.equal(slanted, 'erste Zeile\nschräge Zeile\ndritte Zeile');
});

// ------------------------------------------------------------ unsichere Stellen
test('Unsichere Stellen finden, einzeln auflösen, alle übernehmen', () => {
  const md = 'Die [?Mitochondrien?] sind\n# [?] der [?Zelle?]';
  const u = findUnsure(md);
  assert.equal(u.length, 3);
  assert.equal(u[0].guess, 'Mitochondrien');
  assert.equal(u[1].guess, null);
  assert.equal(u[1].line, 1);
  assert.match(u[2].context, /der …$/);
  let m = resolveUnsure(md, 0, 'Mitochondrien');
  assert.equal(m, 'Die Mitochondrien sind\n# [?] der [?Zelle?]');
  m = resolveUnsure(m, 0, 'Kraftwerke');
  assert.equal(m, 'Die Mitochondrien sind\n# Kraftwerke der [?Zelle?]');
  m = resolveUnsure(m, 0, null);
  assert.equal(m, 'Die Mitochondrien sind\n# Kraftwerke der [?]');
  assert.equal(acceptAllUnsure(md), 'Die Mitochondrien sind\n# [?] der Zelle');
});

// ------------------------------------------------------------ HTML-Vorschau
test('Vorschau: HTML ist maskiert, Struktur sichtbar', () => {
  const html = markupToHtml('# <b>Titel</b>\n- Punkt mit x²\n> Kasten [?unsicher?]\n| a | b |\n|---|---|\n| 1 | 2 |');
  assert.ok(html.includes('&lt;b&gt;Titel&lt;/b&gt;'));
  assert.ok(!html.includes('<b>Titel'));
  assert.ok(html.includes('<sup>2</sup>'));
  assert.ok(html.includes('<mark class="unsure">unsicher</mark>'));
  assert.ok(html.includes('<th>a</th>') && html.includes('<td>1</td>'));
});
