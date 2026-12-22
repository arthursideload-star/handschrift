// node --test tests/doc-import.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeZip } from '../js/zip.js';
import { parseMarkup } from '../js/board-doc.js';
import { DOC_ACCEPT, LIMITS, docxXmlToMarkup, parseXmlTree, pdfItemsToMarkup, readDocument } from '../js/doc-import.js';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const docXml = (body) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`;
const t = (s, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${s}</w:t></w:r>`;
const p = (content, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${content}</w:p>`;
const style = (s) => `<w:pStyle w:val="${s}"/>`;
const num = (id, ilvl = 0) => `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${id}"/></w:numPr>`;
const mr = (s) => `<m:r><m:t>${s}</m:t></m:r>`;
const tc = (content, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${content}</w:tc>`;
const md = (body, extra = {}) => docxXmlToMarkup({ document: docXml(body), ...extra }).markup;

const lvl = (i, fmt, text, start = 1) => `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/></w:lvl>`;
const NUMBERING = `<w:numbering ${W}>
<w:abstractNum w:abstractNumId="0">${lvl(0, 'bullet', '•')}${lvl(1, 'bullet', 'o')}</w:abstractNum>
<w:abstractNum w:abstractNumId="1">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '%2)')}${lvl(2, 'lowerRoman', '%3.')}</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
<w:num w:numId="3"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num>
</w:numbering>`;
const STYLES = `<w:styles ${W}>
<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/></w:style>
<w:style w:type="paragraph" w:styleId="Kap"><w:name w:val="Mein Kapitel"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Kind"><w:name w:val="Kind"/><w:basedOn w:val="Kap"/></w:style>
<w:style w:type="paragraph" w:styleId="Punkt"><w:name w:val="Punkt"/><w:pPr>${num(1)}</w:pPr></w:style>
</w:styles>`;

test('Überschriften: Vorlagen-Id, Name, Gliederungsebene, Basisvorlage', () => {
  const out = md(
    p(t('Titel'), style('Titel')) + p(t('Eins'), style('berschrift1')) + p(t('Zwei'), style('Heading2')) +
    p(t('Drei'), style('Kind')) + p(t('Vier'), '<w:outlineLvl w:val="5"/>') + p(t('Text')),
    { styles: STYLES },
  );
  assert.equal(out, '# Titel\n\n# Eins\n\n## Zwei\n\n## Drei\n\n### Vier\nText');
});

test('Listen: Punkte, Nummern mit Ebenen, Neustart, Liste aus der Vorlage', () => {
  const out = md(
    p(t('a'), num(1)) + p(t('b'), num(1, 1)) + p(t('eins'), num(2)) + p(t('x'), num(2, 1)) + p(t('y'), num(2, 1)) +
    p(t('i'), num(2, 2)) + p(t('zwei'), num(2)) + p(t('neu'), num(2, 1)) + p(t('fünf'), num(3)) + p(t('Vorlage'), style('Punkt')),
    { numbering: NUMBERING, styles: STYLES },
  );
  assert.equal(out, '- a\n  - b\n1. eins\n  a) x\n  b) y\n    i) i\n2. zwei\n  a) neu\n5. fünf\n- Vorlage');
  assert.equal(md(p(t('ohne'), style('ListBullet'))), '- ohne');
});

test('Listenebene aus dem Vorlagennamen („List Bullet 2“)', () => {
  const styles = `<w:styles ${W}><w:style w:styleId="LB2"><w:name w:val="List Bullet 2"/><w:pPr>${num(1)}</w:pPr></w:style></w:styles>`;
  assert.equal(md(p(t('tief'), style('LB2')), { numbering: NUMBERING, styles }), '  - tief');
});

test('Tabellen: Kopfzeile, | ersetzt, verbundene Zellen, verschachtelt; 1×1 ist keine Tabelle', () => {
  const nested = `<w:tbl><w:tr>${tc(p(t('in')))}${tc(p(t('nen')))}</w:tr></w:tbl>`;
  const out = md(
    `<w:tbl><w:tr>${tc(p(t('A|B')))}${tc(p(t('C')))}</w:tr><w:tr>${tc(p(t('lang')), '<w:gridSpan w:val="2"/>')}</w:tr><w:tr>${tc(nested + p(''))}${tc(p(t('1')) + p(t('2')))}</w:tr></w:tbl>`,
  );
  assert.equal(out, '| A/B | C |\n| --- | --- |\n| lang |  |\n| in nen | 1 2 |');
  assert.equal(md(`<w:tbl><w:tr>${tc(p(t('Kasten')) + p(t('Zeile 2')))}</w:tr></w:tbl>`), 'Kasten\nZeile 2');
});

test('Umbrüche, Tabs, Trennstriche, Links, Änderungsverfolgung, Textfelder', () => {
  const box = `<w:txbxContent>${p(t('Im Feld'))}</w:txbxContent>`;
  const out = md(
    p(`${t('Hand')}<w:r><w:softHyphen/></w:r>${t('schrift')}<w:r><w:tab/><w:t>E</w:t><w:noBreakHyphen/><w:t>Mail</w:t><w:br/><w:t>neu</w:t></w:r>`) +
    p(`<w:hyperlink>${t('Link')}</w:hyperlink><w:ins>${t(' dazu')}</w:ins><w:del><w:r><w:delText>weg</w:delText></w:r></w:del>`) +
    p(`${t('Vor')}<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${box}</w:drawing></mc:Choice><mc:Fallback><w:pict>${box}</w:pict></mc:Fallback></mc:AlternateContent></w:r>`),
  );
  assert.equal(out, 'Handschrift E-Mail\nneu\nLink dazu\nVor\nIm Feld');
});

test('Hoch/tief, unterstrichen (auch Lücke)', () => {
  const sup = '<w:vertAlign w:val="superscript"/>', sub = '<w:vertAlign w:val="subscript"/>', u = '<w:u w:val="single"/>';
  assert.equal(md(p(t('x') + t('2', sup) + t(' H') + t('2', sub) + t('O'))), 'x^{2} H_{2}O');
  assert.equal(md(p(t('Das ') + t('ist ', u) + t('wichtig', u) + t(' ') + t('      ', u) + t(' .'))), 'Das __ist wichtig__ ______ .');
  assert.equal(md(p(t('nicht', '<w:u w:val="none"/>'))), 'nicht');
});

test('Office Math → LaTeX', () => {
  const f = `<m:f><m:num>${mr('a+1')}</m:num><m:den>${mr('2')}</m:den></m:f>`;
  const sqrt = `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${mr('x')}</m:e></m:rad>`;
  const root = `<m:rad><m:deg>${mr('3')}</m:deg><m:e>${mr('8')}</m:e></m:rad>`;
  const sum = `<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${mr('i=1')}</m:sub><m:sup>${mr('n')}</m:sup><m:e>${mr('i')}</m:e></m:nary>`;
  const pow = `<m:sSup><m:e>${mr('x')}</m:e><m:sup>${mr('2')}</m:sup></m:sSup><m:sSub><m:e>${mr('a')}</m:e><m:sub>${mr('1')}</m:sub></m:sSub><m:sSubSup><m:e>${mr('b')}</m:e><m:sub>${mr('0')}</m:sub><m:sup>${mr('n')}</m:sup></m:sSubSup>`;
  const d = `<m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e>${mr('y')}</m:e></m:d><m:d><m:e>${mr('z')}</m:e></m:d>`;
  const para = (x) => p(`<m:oMathPara><m:oMath>${x}</m:oMath></m:oMathPara>`);
  assert.equal(md(para(f)), '$$ \\frac{a+1}{2} $$');
  assert.equal(md(para(sqrt + mr('+') + root)), '$$ \\sqrt{x}+\\sqrt[3]{8} $$');
  assert.equal(md(para(sum)), '$$ Σ_{i=1}^{n} i $$');
  assert.equal(md(para(pow)), '$$ x^{2}a_{1}b_{0}^{n} $$');
  assert.equal(md(para(d)), '$$ [y](z) $$');
  assert.equal(md(p(t('Es gilt ') + `<m:oMath>${f}</m:oMath>` + t(' immer.'))), 'Es gilt $\\frac{a+1}{2}$ immer.');
  assert.equal(md(p(t('Also:') + `<m:oMathPara><m:oMath>${mr('x=1')}</m:oMath></m:oMathPara>`)), 'Also:\n$$ x=1 $$');
});

test('Absätze, die wie Markup aussehen, werden geschützt; Leerzeilen zusammengefasst', () => {
  const lines = ['# keine', '- kein', '1. Januar', '| nein', '> nein', '---', '[Skizze]', '$$ a', '\\x', 'normal'];
  const out = md(p('') + lines.map((l) => p(t(l.replace('>', '&gt;')))).join('') + p('') + p('') + p(t('Ende')) + p(''));
  assert.equal(out, [...lines.slice(0, -1).map((l) => `\\${l}`), 'normal', '', 'Ende'].join('\n'));
  assert.ok(parseMarkup(out).every((b) => b.type === 'blank' || b.items.every((i) => i.kind === 'text')));
});

test('Bilder → genau eine Warnung', () => {
  const pic = '<w:r><w:drawing><pic:pic xmlns:pic="x"/></w:drawing></w:r>';
  assert.deepEqual(docxXmlToMarkup({ document: docXml(p(pic) + p(pic)) }).warnings, ['Bilder werden nicht übernommen.']);
});

test('XML-Leser: Entities, CDATA, fremde Kürzel, DTD und zu tiefe Verschachtelung', () => {
  const tree = parseXmlTree('<?xml version="1.0"?><!-- c --><a x="1>2 &amp; &#65;"><b/>&lt;t&gt;<![CDATA[<z>]]></a>');
  assert.equal(tree.children[0].attrs.x, '1>2 & A');
  assert.deepEqual(tree.children[0].children.slice(1), ['<t>', '<z>']);
  const other = docXml(p(t('ns'))).replace(/w:/g, 'ns0:').replace('xmlns:w=', 'xmlns:ns0=');
  assert.equal(docxXmlToMarkup({ document: other }).markup, 'ns');
  assert.throws(() => parseXmlTree('<!DOCTYPE a [<!ENTITY x "y">]><a/>'), /beschädigt/);
  assert.throws(() => parseXmlTree('<a>'.repeat(100000)), /verschachtelt/);
  assert.throws(() => parseXmlTree('<a></b>'), /beschädigt/);
});

// ---------------------------------------------------------------- PDF
const W_ = 595, H = 842;
const it = (str, x, y, h = 11, w = str.length * h * 0.5) => ({ str, x, y, w, h });
const page = (items) => ({ width: W_, height: H, items });
const pdf = (...pages) => pdfItemsToMarkup(pages.map(page)).markup;
const full = (s) => s.padEnd(80, 'n'); // Zeile bis zum rechten Rand (80 × 5,5 = 440 pt)

test('PDF: Zeilen zu Absätzen, Silbentrennung', () => {
  const a = full('Das ist eine Hand-').slice(0, 75) + ' Hand-';
  const b = full('schrift und eine E-').slice(0, 77) + ' E-';
  const c = 'Mail zum Ein- und';
  const out = pdf([it(a, 60, 100), it(b, 60, 115), it(c, 60, 130), it('Neuer Absatz.', 60, 165)]);
  assert.match(out, /Handschrift und/);
  assert.match(out, /E-Mail zum/);
  assert.match(out, /\n\nNeuer Absatz\.$/);
  assert.equal(out.split('\n').length, 3);
  assert.match(pdf([it(full('x').slice(0, 74) + ' Mathe-', 60, 100), it('Arbeit', 60, 115)]), /Mathe-Arbeit/);
  assert.match(pdf([it(full('x').slice(0, 76) + ' Sauer\u2010', 60, 100), it('stoff', 60, 115)]), /Sauerstoff/);
  assert.match(pdf([it(full('x').slice(0, 76) + ' Ein-', 60, 100), it('und Ausgang', 60, 115)]), /Ein- und Ausgang/);
});

test('PDF: Überschriften, Punkte mit Ebenen, Nummern, Kopf-/Fußzeilen, Seitenzahlen', () => {
  const one = (n) => [
    it('Gymnasium Musterstadt', 60, 30, 9), it(`Seite ${n}`, 280, 815, 9),
    ...(n === 1 ? [it('Die Zelle', 60, 90, 20), it('Aufbau', 60, 130, 14), it('Jede Zelle hat Teile.', 60, 160), it('•', 70, 180), it('Kern', 85, 180), it('• Membran', 70, 195), it('– innen', 90, 210), it('1. Erstens', 70, 240), it('2. Zweitens', 70, 255)] : [it('Zweite Seite.', 60, 100)]),
  ];
  assert.equal(pdf(one(1), one(2)), '# Die Zelle\n\n## Aufbau\nJede Zelle hat Teile.\n- Kern\n- Membran\n  - innen\n\n1. Erstens\n2. Zweitens\n\nZweite Seite.');
});

test('PDF: zwei Spalten werden nacheinander gelesen', () => {
  const items = [it('Überschrift über die ganze Seite und noch viel weiter', 60, 60, 16, 470)];
  for (let i = 0; i < 6; i++) items.push(it(`links ${i} ${'l'.repeat(30)}`, 50, 100 + i * 15, 11, 230), it(`rechts ${i} ${'r'.repeat(30)}`, 310, 100 + i * 15, 11, 230));
  const out = pdf(items);
  assert.ok(out.indexOf('links 5') < out.indexOf('rechts 0'), out);
  assert.ok(out.startsWith('# Überschrift'));
});

test('PDF: hoch- und tiefgestellt; Datum am Zeilenanfang ist keine Liste', () => {
  assert.equal(pdf([it('x', 60, 100), it('2', 65.5, 95, 7), it(' + H', 69, 100), it('2', 91, 102, 7), it('O', 94.5, 100)]), 'x^{2} + H_{2}O');
  const out = pdf([it(full('Wir treffen uns am').slice(0, 76) + ' am', 60, 100), it('3. Mai in Bonn.', 60, 115)]);
  assert.equal(out.split('\n').length, 1, out);
});

// ---------------------------------------------------------------- readDocument
const enc = new TextEncoder();
const file = (data, name, type = '') => new File([data], name, { type });
const docx = (body, extra = []) => writeZip([{ name: 'word/document.xml', data: enc.encode(docXml(body)) }, ...extra]);

test('readDocument: .docx, strukturiert und schlicht', async () => {
  const s = await readDocument(file(docx(p(t('Kopf'), style('Heading1')) + p(t('Text')), [{ name: 'word/media/bild.png', data: new Uint8Array(10) }]), 'a.docx'));
  assert.deepEqual(s, { markup: '# Kopf\nText', structured: true, name: 'a.docx', warnings: [] });
  const plain = await readDocument(file(docx(p(t('- 5 Grad kalt')) + p(t('Hallo'))), 'b.docx'));
  assert.equal(plain.markup, '- 5 Grad kalt\nHallo');
  assert.equal(plain.structured, false);
});

test('readDocument: Text und Markdown', async () => {
  const a = await readDocument(file('Hallo\nWelt, grüß dich', 'a.txt', 'text/plain'));
  assert.equal(a.structured, false);
  assert.equal(a.markup, 'Hallo\nWelt, grüß dich');
  const b = await readDocument(file('# T\n\n- *a* [b](http://x)\n  - c\n![i](x.png)\n```\nx\n```', 'b.md'));
  assert.equal(b.markup, '# T\n\n- a b\n  - c\n\nx');
  assert.equal(b.structured, true);
  assert.equal(b.warnings.length, 1);
  const c = await readDocument(file(new Uint8Array([0x67, 0x72, 0xfc, 0xdf]), 'c.txt'));
  assert.equal(c.markup, 'grüß');
});

test('readDocument: Fehlermeldungen', async () => {
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const no = (f, re) => assert.rejects(readDocument(f), re);
  await no(file(ole, 'alt.doc'), /speichere sie in Word als \.docx/);
  await no(file(ole, 'geheim.docx'), /Passwort/);
  await no(file('x', 'a.pages'), /Pages/);
  await no(file('x', 'a.odt'), /odt/);
  await no(file('x', 'a.jpg', 'image/jpeg'), /Foto → Handschrift/);
  await no(file('kein zip', 'a.docx'), /beschädigt/);
  await no(file('PK\u0003\u0004 kaputt', 'a.docx'), /beschädigt/);
  await no(file(writeZip([{ name: 'x.txt', data: enc.encode('1') }]), 'a.zip'), /nicht lesen/);
  await no(file(docx(p('')), 'leer.docx'), /keinen Text/);
  await no(file('', 'leer.txt'), /keinen Text/);
  await no(file(new Uint8Array([1, 0, 2]), 'bin.txt'), /nicht lesen/);
  await no({ name: 'x.pdf', size: LIMITS.fileBytes + 1, type: '' }, /zu groß/);
});

test('readDocument: sehr lange Texte werden gekürzt; DOC_ACCEPT', async () => {
  const r = await readDocument(file('Wort und noch eins\n'.repeat(20000), 'l.txt'));
  assert.ok(r.markup.length <= LIMITS.chars);
  assert.match(r.warnings[0], /ersten Teil/);
  assert.ok(DOC_ACCEPT.includes('.docx') && DOC_ACCEPT.includes('application/pdf'));
});
