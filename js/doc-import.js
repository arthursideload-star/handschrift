// Word-, PDF- und Textdateien laden → Markup der Notizen (Schreibweise siehe js/board-doc.js).
//
// Die Dateien sind fremd (nicht vertrauenswürdig): nur benötigte ZIP-Teile mit Obergrenze entpacken,
// eigener kleiner XML-Leser ohne DTD/Entity-Auflösung (läuft in Browser und Node), Tiefen- und Mengen-
// grenzen, kein innerHTML, keine Ausdrücke mit explodierendem Backtracking.
// pdf.js (über pdfimport.js) wird erst geladen, wenn wirklich ein PDF kommt.

import { inflateLimited } from './zip.js';
import { parseMarkup } from './board-doc.js';

export const DOC_ACCEPT =
  '.docx,.pdf,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/plain,text/markdown';

export const LIMITS = {
  fileBytes: 20 * 1024 * 1024,
  xmlBytes: 40 * 1024 * 1024, // entpackt, je XML-Teil
  xmlDepth: 256,
  xmlNodes: 1_500_000,
  pdfPages: 40,
  pdfItems: 30000, // je Seite
  chars: 200_000, // mehr Text verträgt das Handschrift-Layout nicht sinnvoll
};

const MSG = {
  oldWord: 'Das ist eine alte Word-Datei (.doc). Bitte speichere sie in Word als .docx und lade sie dann noch einmal hoch.',
  pages: 'Pages-Dateien kann ich nicht lesen. Bitte exportiere das Dokument in Pages als Word (.docx) oder PDF.',
  odt: 'OpenDocument-Dateien (.odt) kann ich nicht lesen. Bitte speichere sie als .docx oder PDF.',
  rtf: 'RTF-Dateien kann ich nicht lesen. Bitte speichere sie als .docx oder PDF.',
  password: 'Die Datei ist mit einem Passwort geschützt. Bitte speichere sie ohne Passwort und lade sie dann noch einmal hoch.',
  broken: 'Die Datei ist beschädigt und lässt sich nicht öffnen. Speichere sie neu und versuch es noch einmal.',
  tooBig: 'Die Datei ist zu groß (höchstens 20 MB). Teile sie auf oder entferne große Bilder.',
  tooComplex: 'Das Dokument ist zu groß oder zu verschachtelt. Teile es auf und versuch es noch einmal.',
  scan: 'In diesem PDF steckt kein Text, es ist wahrscheinlich eingescannt. Nutze dafür „Foto → Handschrift“.',
  empty: 'Ich habe in der Datei keinen Text gefunden. Prüf, ob du die richtige Datei gewählt hast.',
  type: 'Diese Datei kann ich nicht lesen. Lade eine Word-Datei (.docx), ein PDF oder eine Textdatei hoch.',
  image: 'Das ist ein Bild. Nutze dafür „Foto → Handschrift“.',
};
const WARN_IMAGES = 'Bilder werden nicht übernommen.';
const WARN_ACCENTS = 'Zeichen über Formeln (z. B. Vektorpfeile oder Striche) werden nicht übernommen. Prüf die Formeln.';

/** Fehler mit verständlicher Meldung (wird unverändert durchgereicht). */
function fail(msg) {
  return Object.assign(new Error(msg), { friendly: true });
}

// ------------------------------------------------------------------ Gemeinsames

const RE_NUMBER_APP = /^(?:(?:\d{1,3}|[IVX]{1,5})[.)]|[a-z]\)|\(\d{1,3}\)|\([a-z]\))\s/;

/** Sieht eine gewöhnliche Zeile wie Markup aus? Dann mit \ schützen. */
function escapeLine(t) {
  const rule = t.length >= 3 && /^(?:-+|\*+|_+)$/.test(t);
  return rule || /^(?:#{1,6}\s|>|\||\$\$|\[Skizze|[-*•–·▪◦]\s|\\)/i.test(t) || RE_NUMBER_APP.test(t) ? `\\${t}` : t;
}

/** Steuerzeichen und weiche Trennstriche raus, Leerraum zusammenfassen. */
function clean(s) {
  return String(s)
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u00ad\u200b\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Zeilensammler: höchstens eine Leerzeile am Stück, keine am Anfang/Ende. */
function lineBuffer() {
  const out = [];
  return {
    push: (l) => out.push(l),
    blank: () => {
      if (out.length && out[out.length - 1] !== '') out.push('');
    },
    last: () => out[out.length - 1],
    text: () => {
      while (out.length && out[out.length - 1] === '') out.pop();
      return out.join('\n');
    },
  };
}

// ------------------------------------------------------------------ XML

// bekannte Namensräume → übliche Kürzel (falls ein Programm andere Kürzel schreibt)
const NAMESPACES = {
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w',
  'http://purl.oclc.org/ooxml/wordprocessingml/main': 'w',
  'http://schemas.openxmlformats.org/officeDocument/2006/math': 'm',
  'http://purl.oclc.org/ooxml/officeDocument/math': 'm',
  'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc',
};
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(s) {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (m, e) => {
    if (e[0] !== '#') return Object.hasOwn(ENTITIES, e) ? ENTITIES[e] : m;
    const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

/** Kleiner XML-Leser ohne Rekursion → { name, attrs, children: (Knoten|string)[] } (Wurzel: name ''). */
export function parseXmlTree(xml) {
  const root = { name: '', attrs: {}, children: [] };
  const stack = [root];
  const prefixes = new Map();
  const rename = (name) => {
    const c = name.indexOf(':');
    const p = c < 0 ? '' : name.slice(0, c);
    const to = prefixes.get(p);
    return to ? `${to}:${name.slice(c + 1)}` : name;
  };
  const skipTo = (end, from) => {
    const j = xml.indexOf(end, from);
    if (j < 0) throw fail(MSG.broken);
    return j + end.length;
  };
  let i = 0, count = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i && stack.length > 1) stack[stack.length - 1].children.push(decode(xml.slice(i, lt)));
    if (xml.startsWith('<!--', lt)) {
      i = skipTo('-->', lt + 4);
    } else if (xml.startsWith('<![CDATA[', lt)) {
      i = skipTo(']]>', lt + 9);
      stack[stack.length - 1].children.push(xml.slice(lt + 9, i - 3));
    } else if (xml[lt + 1] === '?') {
      i = skipTo('?>', lt + 2);
    } else if (xml[lt + 1] === '!') {
      // Word schreibt nie eine DTD; wir lösen auch nichts davon auf
      throw fail(MSG.broken);
    } else if (xml[lt + 1] === '/') {
      i = skipTo('>', lt + 2);
      if (stack.length < 2 || rename(xml.slice(lt + 2, i - 1).trim()) !== stack[stack.length - 1].name) throw fail(MSG.broken);
      stack.pop();
    } else {
      // Ende des Tags suchen (">" darf in Attributwerten stehen)
      let j = lt + 1, q = '';
      for (; j < n; j++) {
        const c = xml[j];
        if (q) {
          if (c === q) q = '';
        } else if (c === '"' || c === "'") q = c;
        else if (c === '>') break;
      }
      if (j >= n) throw fail(MSG.broken);
      const selfClosing = xml[j - 1] === '/';
      const tag = xml.slice(lt + 1, selfClosing ? j - 1 : j);
      const m = /^[^\s/>]+/.exec(tag);
      if (!m) throw fail(MSG.broken);
      const attrs = [];
      const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
      let k = m[0].length;
      while (k < tag.length) {
        if (/\s/.test(tag[k])) {
          k++;
          continue;
        }
        re.lastIndex = k;
        const a = re.exec(tag);
        if (!a) throw fail(MSG.broken);
        attrs.push([a[1], decode(a[2] ?? a[3])]);
        k = re.lastIndex;
      }
      for (const [key, val] of attrs) {
        if (Object.hasOwn(NAMESPACES, val) && (key === 'xmlns' || key.startsWith('xmlns:'))) prefixes.set(key.slice(6), NAMESPACES[val]);
      }
      const node = { name: rename(m[0]), attrs: Object.create(null), children: [] };
      for (const [key, val] of attrs) node.attrs[key.includes(':') ? rename(key) : key] = val;
      if (++count > LIMITS.xmlNodes || stack.length > LIMITS.xmlDepth) throw fail(MSG.tooComplex);
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
      i = j + 1;
    }
  }
  if (stack.length !== 1 || !root.children.some((c) => typeof c !== 'string')) throw fail(MSG.broken);
  return root;
}

const kid = (node, name) => node?.children.find((c) => c.name === name);
const kids = (node, name) => (node ? node.children.filter((c) => c.name === name) : []);
const val = (node, name) => kid(node, name)?.attrs['w:val'];
const mval = (node, name) => kid(node, name)?.attrs['m:val'];
/** w:val eines Ein/Aus-Elements: vorhanden und nicht "0/false/none" */
const on = (node, name) => {
  const e = kid(node, name);
  return !!e && !['0', 'false', 'off', 'none'].includes(e.attrs['w:val']);
};

// ------------------------------------------------------------------ Office-Math → LaTeX

const NARY = { '∑': 'Σ', '∏': 'Π' };

function math(node, ctx) {
  if (!node) return '';
  let out = '';
  const arg = (name, of) => math(kid(of, name), ctx).trim();
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    switch (c.name) {
      case 'm:r':
      case 'w:r':
        for (const t of c.children) if (t.name === 'm:t' || t.name === 'w:t') out += t.children.filter((x) => typeof x === 'string').join('').replace(/\$/g, '');
        break;
      case 'm:f': {
        const num = arg('m:num', c), den = arg('m:den', c);
        out += mval(kid(c, 'm:fPr'), 'm:type') === 'lin' ? `${num}/${den}` : `\\frac{${num}}{${den}}`;
        break;
      }
      case 'm:rad': {
        const pr = kid(c, 'm:radPr');
        const hide = ['1', 'on', 'true'].includes(mval(pr, 'm:degHide'));
        const deg = hide ? '' : arg('m:deg', c);
        out += `\\sqrt${deg ? `[${deg}]` : ''}{${arg('m:e', c)}}`;
        break;
      }
      case 'm:sSup':
        out += `${arg('m:e', c)}^{${arg('m:sup', c)}}`;
        break;
      case 'm:sSub':
        out += `${arg('m:e', c)}_{${arg('m:sub', c)}}`;
        break;
      case 'm:sSubSup':
        out += `${arg('m:e', c)}_{${arg('m:sub', c)}}^{${arg('m:sup', c)}}`;
        break;
      case 'm:sPre':
        out += `_{${arg('m:sub', c)}}^{${arg('m:sup', c)}}${arg('m:e', c)}`;
        break;
      case 'm:d': {
        const pr = kid(c, 'm:dPr');
        const beg = mval(pr, 'm:begChr') ?? '(', end = mval(pr, 'm:endChr') ?? ')', sep = mval(pr, 'm:sepChr') ?? '|';
        out += beg + kids(c, 'm:e').map((e) => math(e, ctx).trim()).join(sep) + end;
        break;
      }
      case 'm:nary': {
        const chr = mval(kid(c, 'm:naryPr'), 'm:chr') ?? '∫';
        const sub = arg('m:sub', c), sup = arg('m:sup', c);
        out += `${NARY[chr] ?? chr}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${arg('m:e', c)}`;
        break;
      }
      case 'm:func':
        out += `${arg('m:fName', c)} ${arg('m:e', c)}`;
        break;
      case 'm:limLow':
        out += `${arg('m:e', c)}_{${arg('m:lim', c)}}`;
        break;
      case 'm:limUpp':
        out += `${arg('m:e', c)}^{${arg('m:lim', c)}}`;
        break;
      case 'm:acc':
      case 'm:bar':
        ctx.warnings.add(WARN_ACCENTS);
        out += arg('m:e', c);
        break;
      case 'm:m':
        out += kids(c, 'm:mr').map((r) => kids(r, 'm:e').map((e) => math(e, ctx).trim()).join(', ')).join('; ');
        break;
      case 'm:eqArr':
        out += kids(c, 'm:e').map((e) => math(e, ctx).trim()).join('; ');
        break;
      default:
        if (!c.name.endsWith('Pr') && c.name !== 'w:del' && c.name !== 'w:moveFrom') out += math(c, ctx);
    }
  }
  return out;
}

// ------------------------------------------------------------------ Word: Formatvorlagen und Nummerierung

function readStyles(tree) {
  const map = new Map();
  for (const s of kids(kid(tree, 'w:styles'), 'w:style')) {
    const pPr = kid(s, 'w:pPr'), numPr = kid(pPr, 'w:numPr');
    map.set(s.attrs['w:styleId'], {
      name: val(s, 'w:name') ?? '',
      basedOn: val(s, 'w:basedOn'),
      outline: val(pPr, 'w:outlineLvl'),
      numId: val(numPr, 'w:numId'),
      ilvl: val(numPr, 'w:ilvl'),
    });
  }
  return map;
}

/** Vorlagenkette (Vorlage, Basis, Basis der Basis …) – gegen Kreise begrenzt */
function styleChain(styles, id) {
  const chain = [];
  for (let i = 0; id != null && i < 12; i++) {
    const s = styles.get(id) ?? { name: '' };
    chain.push({ id, ...s });
    id = s.basedOn;
  }
  return chain;
}

function headingLevel(chain, pPr) {
  const own = val(pPr, 'w:outlineLvl');
  for (const [i, s] of chain.entries()) {
    for (const label of [s.id, s.name]) {
      const m = /^(?:heading|berschrift|überschrift|ueberschrift|titre|ttulo|título|titolo|kop|rubrik|nagwek)\s?([1-9])$/i.exec(label);
      if (m) return Math.min(3, +m[1]);
      if (/^(?:title|titel)$/i.test(label)) return 1;
      if (/^(?:subtitle|untertitel)$/i.test(label)) return 2;
    }
    const o = i === 0 ? own ?? s.outline : s.outline;
    if (o != null && +o >= 0 && +o < 9) return Math.min(3, +o + 1);
  }
  return own != null && +own < 9 ? Math.min(3, +own + 1) : 0;
}

function readNumbering(tree) {
  const root = kid(tree, 'w:numbering');
  const abstracts = new Map(), styleLinks = new Map(), nums = new Map();
  const level = (l) => ({
    start: Number.isFinite(+val(l, 'w:start')) ? +val(l, 'w:start') : 1,
    fmt: val(l, 'w:numFmt') ?? 'decimal',
    text: val(l, 'w:lvlText'),
  });
  for (const a of kids(root, 'w:abstractNum')) {
    const id = a.attrs['w:abstractNumId'];
    abstracts.set(id, { id, link: val(a, 'w:numStyleLink'), levels: new Map(kids(a, 'w:lvl').map((l) => [+l.attrs['w:ilvl'], level(l)])) });
    if (val(a, 'w:styleLink')) styleLinks.set(val(a, 'w:styleLink'), id);
  }
  for (const n of kids(root, 'w:num')) {
    const over = new Map();
    for (const o of kids(n, 'w:lvlOverride')) {
      const start = val(o, 'w:startOverride');
      over.set(+o.attrs['w:ilvl'], { start: start == null ? null : +start, lvl: kid(o, 'w:lvl') ? level(kid(o, 'w:lvl')) : null });
    }
    nums.set(n.attrs['w:numId'], { abstractId: val(n, 'w:abstractNumId'), over });
  }
  const counters = new Map(), restarted = new Set();

  function roman(n) {
    if (!(n > 0 && n < 4000)) return String(n);
    let s = '';
    for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) {
      while (n >= v) (s += r), (n -= v);
    }
    return s;
  }
  const letters = (n) => (n > 0 && n <= 26 * 4 ? String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26)) : String(n));
  const format = (n, fmt) =>
    fmt === 'lowerLetter' ? letters(n)
    : fmt === 'upperLetter' ? letters(n).toUpperCase()
    : fmt === 'lowerRoman' ? roman(n)
    : fmt === 'upperRoman' ? roman(n).toUpperCase()
    : fmt === 'decimalZero' && n < 10 ? `0${n}`
    : String(n);

  /** Nächster Listenpunkt → { bullet } | { label } | null (keine sichtbare Nummer) */
  return function next(numId, ilvl) {
    const num = nums.get(numId);
    if (!num) return null;
    let abs = abstracts.get(num.abstractId);
    if (abs?.link && !abs.levels.size) abs = abstracts.get(styleLinks.get(abs.link));
    if (!abs) return null;
    const lvlOf = (l) => num.over.get(l)?.lvl ?? abs.levels.get(l) ?? { start: 1, fmt: 'decimal', text: `%${l + 1}.` };
    const lvl = lvlOf(ilvl);
    if (lvl.fmt === 'bullet') return { bullet: true };
    const c = counters.get(abs.id) ?? [];
    counters.set(abs.id, c);
    const key = `${numId}/${ilvl}`;
    const override = num.over.get(ilvl)?.start;
    if (override != null && !restarted.has(key)) {
      restarted.add(key);
      c[ilvl] = override - 1;
    }
    c[ilvl] = (c[ilvl] ?? lvl.start - 1) + 1;
    c.length = ilvl + 1;
    if (lvl.fmt === 'none') return null;
    const label = (lvl.text ?? `%${ilvl + 1}.`)
      .replace(/%([1-9])/g, (_, k) => format(c[k - 1] ?? lvlOf(k - 1).start, lvlOf(k - 1).fmt))
      .trim();
    // „a.“ erkennt die App nicht als Nummer, „a)“ schon
    return label ? { label: /^[a-z]\.$/.test(label) ? `${label[0]})` : label } : null;
  };
}

// ------------------------------------------------------------------ Word: Text

// Zeichen aus der Schrift „Symbol“ (w:sym), die in Schulaufgaben vorkommen
const SYMBOL = { '61': 'α', '62': 'β', '67': 'γ', '64': 'δ', '44': 'Δ', '70': 'π', '6c': 'λ', '6d': 'μ', '53': 'Σ', '57': 'Ω', b0: '°', b1: '±', b4: '×', b7: '•', d7: '·', b8: '÷', a3: '≤', b3: '≥', b9: '≠', bb: '≈', a5: '∞', d6: '√', ae: '→', de: '⇒' };

/** Ein Absatz → { segs, boxes }; segs: {t, u, v} (Text), {br}, {math, display} */
function readRuns(p, ctx) {
  const segs = [], boxes = [];
  const text = (t, u = false, v = '') => t && segs.push({ t, u, v });
  const run = (r) => {
    const rPr = kid(r, 'w:rPr');
    if (on(rPr, 'w:vanish')) return;
    const u = on(rPr, 'w:u');
    const va = val(rPr, 'w:vertAlign');
    const v = va === 'superscript' ? '^' : va === 'subscript' ? '_' : '';
    for (const c of r.children) {
      if (typeof c === 'string') continue;
      if (c.name === 'w:t') text(c.children.filter((x) => typeof x === 'string').join('').replace(/[\r\n\t]/g, ' '), u, v);
      else if (c.name === 'w:tab' || c.name === 'w:ptab') text(' ', u, v);
      else if (c.name === 'w:br' || c.name === 'w:cr') segs.push({ br: true });
      else if (c.name === 'w:noBreakHyphen') text('-', u, v);
      else if (c.name === 'w:sym') text(SYMBOL[(c.attrs['w:char'] ?? '').slice(-2).toLowerCase()] ?? '', u, v);
      else walk(c);
    }
  };
  const walk = (node) => {
    switch (node.name) {
      case 'w:r':
        return run(node);
      case 'w:pPr':
      case 'w:rPr':
      case 'w:del':
      case 'w:moveFrom':
        return;
      case 'mc:AlternateContent':
        // genau eine Variante lesen, sonst stünden Textfelder doppelt da
        for (const c of (kid(node, 'mc:Choice') ?? kid(node, 'mc:Fallback'))?.children ?? []) if (typeof c !== 'string') walk(c);
        return;
      case 'w:txbxContent':
        boxes.push(node);
        return;
      case 'm:oMathPara':
        for (const m of kids(node, 'm:oMath')) segs.push({ math: clean(math(m, ctx)), display: true });
        return;
      case 'm:oMath':
        segs.push({ math: clean(math(node, ctx)), display: false });
        return;
      default:
        if (node.name === 'pic:pic' || node.name === 'v:imagedata' || node.name === 'a:blip') ctx.warnings.add(WARN_IMAGES);
        for (const c of node.children) if (typeof c !== 'string') walk(c);
    }
  };
  for (const c of p.children) if (typeof c !== 'string') walk(c);
  return { segs, boxes };
}

/** Segmente → Zeilen { text, formula } */
function toLines(segs, { inline = false, cell = false } = {}) {
  const lines = [];
  let cur = '', group = [], lastMath = false;
  const flushText = () => {
    // benachbarte Stücke mit gleichem Format zusammenfassen (Word zerteilt Wörter in viele Läufe)
    const merged = [];
    for (const s of group) {
      const prev = merged[merged.length - 1];
      if (prev && prev.u === s.u && prev.v === s.v) prev.t += s.t;
      else merged.push({ ...s });
    }
    group = [];
    for (let i = 0; i < merged.length; ) {
      const u = merged[i].u;
      let part = '', plain = '';
      for (; i < merged.length && merged[i].u === u; i++) {
        let t = merged[i].t.replace(/\u00ad/g, '');
        if (cell) t = t.replace(/\|/g, '/');
        plain += t;
        const inner = t.trim();
        part += merged[i].v && inner ? `${merged[i].v}{${inner.replace(/\}/g, ')')}}` : t;
      }
      if (!u) cur += part;
      else if (part.trim()) cur += `${part.match(/^\s*/)[0]}__${part.trim()}__${part.slice(part.trimEnd().length)}`;
      else cur += plain.length >= 4 ? '_'.repeat(Math.min(40, plain.length)) : plain; // unterstrichene Lücke
    }
  };
  const end = () => {
    flushText();
    const t = clean(cur);
    if (t) lines.push({ text: t });
    cur = '';
    lastMath = false;
  };
  for (const s of segs) {
    if (s.br) end();
    else if (s.math != null) {
      if (!s.math) continue;
      const m = cell ? s.math.replace(/\|/g, '∣') : s.math;
      if (s.display && !inline) {
        end();
        lines.push({ text: `$$ ${m} $$`, formula: true });
      } else {
        flushText();
        // „$a$$b$“ vermeiden
        if (lastMath && cur.endsWith('$')) cur = `${cur.slice(0, -1)} ${m}$`;
        else cur += `$${m}$`;
        lastMath = true;
      }
    } else {
      group.push(s);
      lastMath = false;
    }
  }
  end();
  return lines;
}

/**
 * XML-Teile einer .docx → Markup. Kopf-/Fußzeilen, Fußnoten und Kommentare werden nicht gelesen.
 * @param {{document:string, numbering?:string, styles?:string}} parts
 * @param {(xml:string)=>object} [parseXml]
 * @returns {{ markup:string, warnings:string[] }}
 */
export function docxXmlToMarkup({ document, numbering, styles }, parseXml = parseXmlTree) {
  const ctx = { warnings: new Set() };
  const body = kid(kid(parseXml(document), 'w:document'), 'w:body');
  if (!body) throw fail(MSG.broken);
  const styleMap = styles ? readStyles(parseXml(styles)) : new Map();
  const nextNum = numbering ? readNumbering(parseXml(numbering)) : () => null;
  const out = lineBuffer();
  let chars = 0;
  const emit = (l) => {
    chars += l.length;
    if (chars > LIMITS.chars * 2) throw fail(MSG.tooComplex);
    out.push(l);
  };

  function paragraph(p) {
    const pPr = kid(p, 'w:pPr');
    const chain = styleChain(styleMap, val(pPr, 'w:pStyle'));
    const { segs, boxes } = readRuns(p, ctx);
    const level = headingLevel(chain, pPr);

    const numPr = kid(pPr, 'w:numPr');
    const numId = val(numPr, 'w:numId') ?? chain.find((s) => s.numId != null)?.numId;
    let ilvl = Math.max(0, Math.min(8, +(val(numPr, 'w:ilvl') ?? chain.find((s) => s.ilvl != null)?.ilvl ?? 0) || 0));
    // „List Bullet 2“ / „List Number 3“: eigene Vorlage je Ebene, die Ebene steht nur im Namen
    const deeper = !numPr && ilvl === 0 ? /^list (?:bullet|number) ([2-5])$/i.exec(chain[0]?.name ?? '') : null;
    let num = null;
    if (numId != null && numId !== '0') num = nextNum(numId, ilvl);
    if (deeper) ilvl = +deeper[1] - 1;
    // Listen-Vorlagen ohne numbering.xml
    if (!num && numId !== '0' && chain.some((s) => /^list ?bullet|^aufzählungszeichen/i.test(s.name) || /^(?:ListBullet|Aufzhlungszeichen)/.test(s.id))) num = { bullet: true };

    const lines = toLines(segs, { inline: level > 0 || !!num });
    if (level) {
      const t = lines.map((l) => l.text).join(' ');
      if (t) {
        out.blank();
        emit(`${'#'.repeat(level)} ${num?.label ? `${num.label} ` : ''}${t}`);
      }
    } else if (num && lines.length) {
      const indent = '  '.repeat(Math.min(4, ilvl));
      const [first, ...rest] = lines;
      if (num.bullet) emit(`${indent}- ${first.text}`);
      else emit(`${indent}${num.label} ${first.text}`);
      for (const l of rest) emit(`${indent}  ${escapeLine(l.text)}`);
    } else if (lines.length) {
      for (const l of lines) emit(l.formula ? l.text : escapeLine(l.text));
    } else if (!boxes.length && !kid(kid(pPr, 'w:rPr'), 'w:del')) {
      out.blank();
    }
    for (const b of boxes) blocks(b);
  }

  /** Text einer Tabellenzelle in einer Zeile (auch verschachtelte Tabellen) */
  function cellText(node, parts) {
    for (const c of node.children) {
      if (c.name === 'w:p') {
        const { segs, boxes } = readRuns(c, ctx);
        parts.push(...toLines(segs, { inline: true, cell: true }).map((l) => l.text));
        for (const b of boxes) cellText(b, parts);
      } else if (typeof c !== 'string' && c.name !== 'w:tcPr' && c.name !== 'w:del') cellText(c, parts);
    }
    return parts;
  }

  /** Kinder eines bestimmten Namens, auch hinter w:sdt / w:ins / customXml */
  function deep(node, name, found = []) {
    for (const c of node.children) {
      if (c.name === name) found.push(c);
      else if (['w:sdt', 'w:sdtContent', 'w:ins', 'w:moveTo', 'w:customXml', 'w:smartTag'].includes(c.name)) deep(c, name, found);
    }
    return found;
  }

  function table(tbl) {
    const trs = deep(tbl, 'w:tr').filter((tr) => !kid(kid(tr, 'w:trPr'), 'w:del'));
    const cells = trs.map((tr) => deep(tr, 'w:tc'));
    // ein Kasten mit nur einer Zelle ist Gestaltung, keine Tabelle
    if (cells.length === 1 && cells[0].length === 1) return blocks(cells[0][0]);
    const rows = cells.map((tcs) => {
      const row = [];
      for (const tc of tcs) {
        const pr = kid(tc, 'w:tcPr');
        const merge = kid(pr, 'w:vMerge');
        const t = merge && merge.attrs['w:val'] !== 'restart' ? '' : clean(cellText(tc, []).join(' '));
        row.push(/^:?-{2,}:?$/.test(t) ? '–' : t);
        for (let s = 1; s < Math.min(20, +val(pr, 'w:gridSpan') || 1); s++) row.push('');
      }
      return row;
    });
    const cols = Math.min(30, rows.reduce((m, r) => Math.max(m, r.length), 0));
    if (!cols || !rows.some((r) => r.some(Boolean))) return;
    out.blank();
    rows.forEach((r, i) => {
      while (r.length < cols) r.push('');
      emit(`| ${r.join(' | ')} |`);
      if (i === 0 && rows.length > 1) emit(`|${' --- |'.repeat(r.length)}`);
    });
    out.blank();
  }

  function blocks(node) {
    for (const c of node.children) {
      if (typeof c === 'string') continue;
      if (c.name === 'w:p') paragraph(c);
      else if (c.name === 'w:tbl') table(c);
      else if (c.name === 'mc:AlternateContent') {
        const v = kid(c, 'mc:Choice') ?? kid(c, 'mc:Fallback');
        if (v) blocks(v);
      } else if (c.name === 'm:oMathPara') {
        for (const m of kids(c, 'm:oMath')) emit(`$$ ${clean(math(m, ctx))} $$`);
      } else if (!['w:del', 'w:moveFrom', 'w:sectPr', 'w:tcPr', 'w:sdtPr'].includes(c.name)) blocks(c);
    }
  }

  blocks(body);
  return { markup: out.text(), warnings: [...ctx.warnings] };
}

// ------------------------------------------------------------------ Word: ZIP

/** Nur die genannten Teile entpacken (Bilder usw. bleiben liegen), jeweils mit Obergrenze. */
async function readZipParts(u8, wanted) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw fail(MSG.broken);
  const dec = new TextDecoder();
  const found = new Map();
  let p = dv.getUint32(eocd + 16, true);
  for (let i = 0, n = dv.getUint16(eocd + 10, true); i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw fail(MSG.broken);
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    if (!wanted.includes(name) || found.has(name)) continue;
    if (flags & 1) throw fail(MSG.password);
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    if (start + size > u8.length) throw fail(MSG.broken);
    const raw = u8.subarray(start, start + size);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      try {
        data = await inflateLimited(raw, 'deflate-raw', LIMITS.xmlBytes);
      } catch (err) {
        throw fail(/zu groß/.test(err.message) ? MSG.tooComplex : MSG.broken);
      }
    } else throw fail(MSG.broken);
    if (data.length > LIMITS.xmlBytes) throw fail(MSG.tooComplex);
    found.set(name, dec.decode(data));
  }
  return found;
}

async function readDocx(u8) {
  const parts = await readZipParts(u8, ['word/document.xml', 'word/numbering.xml', 'word/styles.xml']);
  if (!parts.has('word/document.xml')) throw fail(MSG.type);
  return docxXmlToMarkup({ document: parts.get('word/document.xml'), numbering: parts.get('word/numbering.xml'), styles: parts.get('word/styles.xml') });
}

// ------------------------------------------------------------------ PDF

const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : 0);
const RE_PAGE_NO = /^(?:(?:seite|page|s\.)\s*)?[-–—]?\s*\d{1,4}\s*[-–—]?(?:\s*(?:\/|von|of)\s*\d{1,4})?$/i;
const RE_PDF_BULLET = /^(?:([•▪◦‣●■∙·\uf0b7\uf0a7\uf0d8])\s*|([-–*]|o)\s+)(?=\S)/;
const RE_PDF_NUMBER = /^((?:\d{1,3}|[IVX]{1,5})[.)]|[a-z][.)]|\(\d{1,3}\)|\([a-z]\))\s+(?=\S)/;

/** Text einer Zeile aus ihren Stücken (nach x sortiert), mit hoch-/tiefgestellten Zeichen. */
function joinItems(items, size, base) {
  let out = '', end = null, script = '', buf = '';
  const close = () => {
    if (script) out += `${script}{${buf.replace(/\}/g, ')')}}`;
    script = buf = '';
  };
  for (const it of items) {
    const small = it.h < size * 0.87 && out !== '';
    const v = small && it.y < base - size * 0.2 ? '^' : small && it.y > base + size * 0.08 ? '_' : '';
    const space = end != null && it.x - end > size * 0.15;
    if (v !== script || space) close();
    if (space && !/\s$/.test(out)) out += ' ';
    if (v && it.str.trim()) (script = v), (buf += it.str.trim());
    else out += it.str;
    end = it.x + it.w;
  }
  close();
  return clean(out);
}

/** Stücke einer Seite → Zeilenabschnitte (an breiten Lücken geteilt), von oben nach unten */
function segmentsOf(items) {
  const rows = [];
  for (const it of [...items].sort((a, b) => b.h - a.h || a.y - b.y)) {
    // große Stücke zuerst, damit kleine (hochgestellte) sich an ihre Zeile hängen
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].y < it.y) lo = mid + 1;
      else hi = mid;
    }
    const near = [rows[lo - 1], rows[lo]].filter((r) => r && Math.abs(r.y - it.y) < r.h * 0.55);
    near.sort((a, b) => Math.abs(a.y - it.y) - Math.abs(b.y - it.y));
    if (near[0]) near[0].items.push(it);
    else rows.splice(lo, 0, { y: it.y, h: it.h, items: [it] });
  }
  const segs = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let part = [];
    const flush = () => {
      if (part.length) segs.push({ items: part, row, x0: part[0].x, x1: part.reduce((m, i) => Math.max(m, i.x + i.w), 0) });
      part = [];
    };
    let end = null;
    for (const it of row.items) {
      if (end != null && it.x - end > Math.max(9, row.h * 1.1)) flush();
      part.push(it);
      end = it.x + it.w;
    }
    flush();
  }
  return segs;
}

/** Zweispaltig? → x der Spaltenlücke, sonst null */
function findGutter(segs, width) {
  let best = null;
  for (let g = width * 0.35; g <= width * 0.65; g += 2) {
    const left = [], right = [];
    let cross = 0;
    for (const s of segs) {
      if (s.x1 <= g) left.push(s.x1 - s.x0);
      else if (s.x0 >= g) right.push(s.x1 - s.x0);
      else cross++;
    }
    // Spalten sind breit – schmale Stücke auf beiden Seiten wären eine Tabelle oder Formularfelder
    if (left.length < 5 || right.length < 5 || cross > segs.length * 0.25) continue;
    if (median(left) < width * 0.25 || median(right) < width * 0.25) continue;
    const score = left.length + right.length - cross;
    if (!best || score > best.score) best = { g, score };
  }
  return best?.g ?? null;
}

/** Seite → Zeilen in Lesereihenfolge, jede mit ihrem Textblock („flow“: Spalte bzw. volle Breite) */
function pageLines(page, pageNo) {
  const items = page.items.filter((i) => i.str && i.str.trim() && i.h > 0 && Number.isFinite(i.x + i.y + i.w));
  const segs = segmentsOf(items.slice(0, LIMITS.pdfItems));
  const gutter = findGutter(segs, page.width);
  const line = (list, flow) => {
    const all = list.flatMap((s) => s.items);
    // Schriftgröße = die mit den meisten Zeichen (nicht die eines Initials oder Exponenten)
    const sizes = new Map();
    for (const i of all) {
      const k = Math.round(i.h * 2) / 2;
      sizes.set(k, (sizes.get(k) ?? 0) + i.str.length);
    }
    const h = [...sizes].sort((a, b) => b[1] - a[1])[0][0];
    const base = median(all.filter((i) => i.h >= h * 0.9).map((i) => i.y)) || list[0].row.y;
    return { text: joinItems(all, h, base), x0: list[0].x0, x1: Math.max(...list.map((s) => s.x1)), y: base, h, page: pageNo, height: page.height, flow };
  };
  const byRow = (list, flow) => {
    const groups = new Map();
    for (const s of list) (groups.get(s.row) ?? groups.set(s.row, []).get(s.row)).push(s);
    return [...groups.values()].map((g) => line(g, flow));
  };
  if (gutter == null) return byRow(segs, `${pageNo}`);
  const out = [];
  let left = [], right = [], full = [], band = 0;
  const flushColumns = () => {
    out.push(...byRow(left, `${pageNo}l${band}`), ...byRow(right, `${pageNo}r${band}`));
    left = [];
    right = [];
    band++;
  };
  const flushFull = () => {
    out.push(...byRow(full, `${pageNo}f${band}`));
    full = [];
  };
  for (const s of segs) {
    if (s.x0 < gutter && s.x1 > gutter) {
      if (left.length || right.length) flushColumns();
      full.push(s);
    } else {
      if (full.length) flushFull();
      (s.x1 <= gutter ? left : right).push(s);
    }
  }
  flushFull();
  flushColumns();
  return out;
}

/** Wiederholte Kopf-/Fußzeilen und Seitenzahlen entfernen */
function dropRunningLines(pages) {
  const edge = (l, part) => l.y < l.height * part || l.y > l.height * (1 - part);
  const key = (l) => l.text.replace(/\d+/g, '#').toLowerCase();
  const seen = new Map();
  for (const lines of pages) {
    for (const k of new Set(lines.filter((l) => edge(l, 0.1)).map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const need = Math.max(2, Math.ceil(pages.length * 0.6));
  return pages.flatMap((lines) => lines.filter((l) => l.text && !(edge(l, 0.1) && (RE_PAGE_NO.test(l.text) || seen.get(key(l)) >= need))));
}

/** Zeilenende und nächste Zeile zusammensetzen (Trennstriche) */
function joinWrapped(a, b) {
  if (/\u00ad$/.test(a)) return a.slice(0, -1) + b;
  if (!/\p{L}[-\u2010]$/u.test(a)) return `${a} ${b}`;
  if (/^(?:und|oder|bzw\.?|sowie|als|wie|bis)(?!\p{L})/u.test(b)) return `${a} ${b}`; // „Ein- und Ausgang“
  if (/^\p{Ll}/u.test(b)) return a.slice(0, -1) + b; // „Hand-schrift“
  return a + b; // „E-Mail“, „Mathe-Arbeit“
}

/**
 * Textstücke der PDF-Seiten → Markup.
 * x = linker Rand, y = Grundlinie (von oben gemessen), w = Breite, h = Schriftgröße (alles in pt).
 * @param {{width:number, height:number, items:{str:string,x:number,y:number,w:number,h:number}[]}[]} pages
 * @returns {{ markup:string, warnings:string[] }}
 */
export function pdfItemsToMarkup(pages) {
  const lines = dropRunningLines((pages || []).map(pageLines));
  if (!lines.length) return { markup: '', warnings: [] };

  // Schriftgröße des Fließtexts (nach Zeichen gewichtet), Zeilenabstand, rechter Rand je Textblock
  const bySize = new Map();
  for (const l of lines) bySize.set(l.h, (bySize.get(l.h) ?? 0) + l.text.length);
  const body = [...bySize].sort((a, b) => b[1] - a[1])[0][0];
  const flows = new Map();
  const pitches = [];
  lines.forEach((l, i) => {
    const f = flows.get(l.flow) ?? { x0: Infinity, x1: 0 };
    f.x0 = Math.min(f.x0, l.x0);
    f.x1 = Math.max(f.x1, l.x1);
    flows.set(l.flow, f);
    const p = lines[i - 1];
    if (p && p.flow === l.flow && Math.abs(p.h - body) < 1 && Math.abs(l.h - body) < 1) {
      const d = l.y - p.y;
      if (d > body * 0.8 && d < body * 2.6) pitches.push(d);
    }
  });
  pitches.sort((a, b) => a - b);
  // eher der kleine Abstand: Absatzabstände sollen den „normalen“ nicht vergrößern
  const pitch = pitches.length ? pitches[Math.floor(pitches.length * 0.25)] : body * 1.35;
  const isHeadingSize = (h) => h >= body * 1.15;

  const paras = [];
  let cur = null, prev = null;
  for (const l of lines) {
    const bullet = RE_PDF_BULLET.exec(l.text);
    const number = !bullet && RE_PDF_NUMBER.exec(l.text);
    let fresh = !cur, gap = false;
    if (cur) {
      const same = prev.flow === l.flow;
      const d = l.y - prev.y;
      const lineStep = pitch * Math.max(1, l.h / body);
      gap = same && d > lineStep * 1.45;
      const flow = flows.get(prev.flow);
      const firstWord = l.text.split(' ', 1)[0];
      const wordWidth = ((l.x1 - l.x0) * (firstWord.length + 1)) / Math.max(1, l.text.length);
      // Hätte das nächste Wort noch in die Zeile gepasst, war der Umbruch Absicht.
      const short = prev.x1 + wordWidth < flow.x1 - prev.h * 0.5;
      const ended = /[.!?:;…"“)]$/.test(prev.text);
      const hyphen = /\p{L}[-\u00ad\u2010]$/u.test(prev.text) && /^\p{Ll}/u.test(l.text);
      const sizeChange = Math.abs(l.h - prev.h) > prev.h * 0.12;
      // „3. Mai …“ oder ein Gedankenstrich mitten im Satz ist kein Listenpunkt
      const startsItem = (bullet && (bullet[1] || cur.kind !== 'text' || short || ended || gap)) || (number && (cur.kind !== 'text' || short || ended || gap));
      if (sizeChange || gap || startsItem) fresh = true;
      else if (cur.kind === 'heading') fresh = false; // mehrzeilige Überschrift (gleiche Größe, kein Abstand)
      else if (hyphen) fresh = false;
      else if (!same) fresh = short || !/^\p{Ll}/u.test(l.text) && ended;
      else if (short) fresh = true;
      else if (cur.kind === 'text' && l.x0 > prev.x0 + l.h * 1.2) fresh = true; // Einzug erste Zeile
      else if (cur.kind !== 'text' && l.x0 < cur.x0 - l.h * 0.5) fresh = true; // zurück an den Rand
    }
    if (fresh) {
      let kind = 'text', label = '', text = l.text;
      if (bullet) (kind = 'bullet'), (text = l.text.slice(bullet[0].length));
      else if (number) (kind = 'number'), (label = /^[a-z]\.$/.test(number[1]) ? `${number[1][0]})` : number[1]), (text = l.text.slice(number[0].length));
      else if (isHeadingSize(l.h)) kind = 'heading';
      // Abstand auch erkennen, wenn die Zeile aus einem anderen Grund neu beginnt
      cur = { kind, label, text, x0: l.x0, h: l.h, gap };
      paras.push(cur);
    } else cur.text = joinWrapped(cur.text, l.text);
    prev = l;
  }

  // Überschriften, die zu lang sind, sind großer Fließtext
  for (const p of paras) if (p.kind === 'heading' && p.text.length > 160) p.kind = 'text';
  const sizes = [...new Set(paras.filter((p) => p.kind === 'heading').map((p) => Math.round(p.h)))].sort((a, b) => b - a);
  const indents = [];
  for (const x of paras.filter((p) => p.kind === 'bullet' || p.kind === 'number').map((p) => p.x0).sort((a, b) => a - b)) {
    if (!indents.length || x - indents[indents.length - 1] > body * 0.9) indents.push(x);
  }
  const level = (x) => {
    let i = 0;
    while (i + 1 < indents.length && x >= indents[i + 1] - body * 0.5) i++;
    // Spalten haben eigene linke Ränder: nie tiefer als 3 Ebenen
    return Math.min(2, i);
  };

  const out = lineBuffer();
  let lastKind = null;
  for (const p of paras) {
    const list = p.kind === 'bullet' || p.kind === 'number';
    const afterList = !list && (lastKind === 'bullet' || lastKind === 'number');
    if (p.kind === 'heading' || (lastKind !== 'heading' && (p.gap || afterList))) out.blank();
    if (p.kind === 'heading') out.push(`${'#'.repeat(Math.min(3, sizes.indexOf(Math.round(p.h)) + 1))} ${p.text}`);
    else if (p.kind === 'bullet') out.push(`${'  '.repeat(level(p.x0))}- ${p.text}`);
    else if (p.kind === 'number') out.push(`${'  '.repeat(level(p.x0))}${p.label} ${p.text}`);
    else out.push(escapeLine(p.text));
    lastKind = p.kind;
  }
  return { markup: out.text(), warnings: [] };
}

async function readPdf(u8, onProgress) {
  const { getPdfjs } = await import('./pdfimport.js');
  const pdfjs = await getPdfjs();
  let task;
  try {
    // isEvalSupported:false – siehe pdfimport.js (CVE-2024-4367)
    task = pdfjs.getDocument({ data: u8.slice(), isEvalSupported: false });
    const doc = await task.promise;
    const n = Math.min(doc.numPages, LIMITS.pdfPages);
    const pages = [], warnings = [];
    let chars = 0, emptyPages = 0;
    for (let i = 1; i <= n; i++) {
      onProgress({ status: `Seite ${i} von ${n}`, progress: (i - 1) / n });
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items.slice(0, LIMITS.pdfItems)) {
        if (!it.str || !it.str.trim()) continue;
        const [a, b, c, d, e, f] = it.transform;
        const [x, y] = vp.convertToViewportPoint(e, f);
        const h = Math.hypot(c, d) || it.height || 10;
        // schräg/senkrecht gedruckter Text (Wasserzeichen, Randvermerk) passt in keine Zeile
        const [x2, y2] = vp.convertToViewportPoint(e + a, f + b);
        if (Math.abs(y2 - y) > Math.abs(x2 - x) * 0.3) continue;
        items.push({ str: it.str, x, y, w: it.width, h, font: it.fontName, hasEOL: it.hasEOL });
        chars += it.str.length;
      }
      if (!items.length) emptyPages++;
      pages.push({ width: vp.width, height: vp.height, items });
      page.cleanup();
      if (chars > LIMITS.chars * 1.5) break;
    }
    if (chars < 15) throw fail(MSG.scan);
    if (doc.numPages > n) warnings.push(`Ich habe nur die ersten ${n} Seiten übernommen.`);
    if (emptyPages) warnings.push(`${emptyPages === 1 ? 'Eine Seite hat' : `${emptyPages} Seiten haben`} keinen lesbaren Text (vielleicht eingescannt).`);
    const r = pdfItemsToMarkup(pages);
    return { markup: r.markup, warnings: [...warnings, ...r.warnings] };
  } catch (err) {
    if (err.friendly) throw err;
    if (err.name === 'PasswordException') throw fail(MSG.password);
    throw fail(MSG.broken);
  } finally {
    await task?.destroy().catch(() => {});
  }
}

// ------------------------------------------------------------------ Text / Markdown

function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  if (u8.subarray(0, 4096).includes(0)) throw fail(MSG.type);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(u8);
  } catch {
    return new TextDecoder('windows-1252').decode(u8);
  }
}

function textToMarkup(src, markdown) {
  const warnings = new Set();
  const out = lineBuffer();
  let code = false;
  for (const raw of src.replace(/\r\n?/g, '\n').split('\n')) {
    const indent = /^[ \t]*/.exec(raw)[0].replace(/\t/g, '  ');
    let t = clean(raw);
    if (markdown) {
      if (/^(?:```|~~~)/.test(t)) {
        code = !code;
        continue;
      }
      if (!code) {
        t = t
          .replace(/!\[[^\][]{0,500}\]\([^()\s]{0,2000}\)/g, () => (warnings.add(WARN_IMAGES), ''))
          .replace(/\[([^\][]{1,500})\]\([^()\s]{0,2000}\)/g, '$1')
          .replace(/(^|[\s(])\*([^\s*](?:[^*]{0,300}[^\s*])?)\*(?=$|[\s.,;:!?)])/g, '$1$2')
          .replace(/`([^`]{1,500})`/g, '$1')
          .trim();
      }
    }
    if (!t) out.blank();
    else out.push(indent.slice(0, 8) + t);
  }
  return { markup: out.text(), warnings: [...warnings] };
}

// ------------------------------------------------------------------ Einstieg

/** Braucht der Text die „Notizen“-Form? (Überschriften, Listen, Tabellen, Formeln, Auszeichnungen) */
function isStructured(markup) {
  if (/\$[^$\n]+\$|[\^_]\{|__\p{L}|\\frac|\\sqrt/u.test(markup)) return true;
  return parseMarkup(markup).some((b) => (b.type === 'lines' ? b.items.some((i) => i.kind !== 'text') : b.type !== 'blank'));
}

/**
 * Hochgeladene Datei → Markup.
 * @param {File} file
 * @param {{ onProgress?: (p:{status:string, progress:number}) => void }} [opts]
 * @returns {Promise<{ markup:string, structured:boolean, name:string, warnings:string[] }>}
 */
export async function readDocument(file, { onProgress = () => {} } = {}) {
  const name = file?.name || 'Dokument';
  const ext = (/\.([a-z0-9]+)\/?$/i.exec(name)?.[1] ?? '').toLowerCase();
  const type = file?.type || '';
  if (ext === 'pages') throw fail(MSG.pages);
  if (ext === 'odt' || type === 'application/vnd.oasis.opendocument.text') throw fail(MSG.odt);
  if (ext === 'rtf') throw fail(MSG.rtf);
  if (/^image\//.test(type) || ['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif'].includes(ext)) throw fail(MSG.image);
  if (file.size > LIMITS.fileBytes) throw fail(MSG.tooBig);
  onProgress({ status: 'Datei wird gelesen', progress: 0 });
  let r, kind;
  try {
    const u8 = new Uint8Array(await file.arrayBuffer());
    if (!u8.length) throw fail(MSG.empty);
    const starts = (...b) => b.every((v, i) => u8[i] === v);
    if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw fail(ext === 'doc' || ext === 'dot' ? MSG.oldWord : ext === 'docx' ? MSG.password : MSG.type);
    if (ext === 'doc') throw fail(MSG.oldWord);
    if (new TextDecoder('latin1').decode(u8.subarray(0, 1024)).includes('%PDF-') && (ext === 'pdf' || type === 'application/pdf' || starts(0x25, 0x50, 0x44, 0x46))) {
      kind = 'pdf';
      r = await readPdf(u8, onProgress);
    } else if (starts(0x50, 0x4b)) {
      kind = 'docx';
      r = await readDocx(u8);
    } else if (ext === 'docx' || ext === 'pdf') {
      throw fail(MSG.broken);
    } else if (['txt', 'md', 'markdown', ''].includes(ext) || type.startsWith('text/')) {
      kind = 'text';
      r = textToMarkup(decodeText(u8), ext === 'md' || ext === 'markdown' || type === 'text/markdown');
    } else throw fail(MSG.type);
  } catch (err) {
    if (err.friendly || kind === 'pdf') throw err; // PDF: z. B. „PDF-Leser konnte nicht geladen werden“
    throw fail(MSG.broken);
  }
  let { markup } = r;
  const warnings = [...r.warnings];
  if (markup.length > LIMITS.chars) {
    markup = markup.slice(0, markup.lastIndexOf('\n', LIMITS.chars) + 1 || LIMITS.chars).trimEnd();
    warnings.push('Das Dokument ist sehr lang. Ich habe nur den ersten Teil übernommen.');
  }
  if (!/[\p{L}\p{N}]/u.test(markup)) throw fail(MSG.empty);
  const structured = isStructured(markup);
  // ohne Struktur landet der Text im normalen Textfeld – dort wären die Schutz-Backslashes sichtbar
  if (!structured && kind !== 'text') markup = markup.replace(/^\\/gm, '');
  onProgress({ status: 'Fertig', progress: 1 });
  return { markup, structured, name, warnings };
}
