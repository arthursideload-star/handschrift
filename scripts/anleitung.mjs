// Zeichnet die Bilder für die Anleitung auf /chatgpt und im Dialog „Mit ChatGPT verbinden“: node scripts/anleitung.mjs → img/anleitung/<name>-<de|en>.svg
// Bewusst schematisch (keine Bildschirmfotos): Menüs ändern sich, und fremde Oberflächen bilden wir nicht nach.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { layoutNotes } from '../js/notes-layout.js';
import { paperGeometry, paperOps } from '../js/paper.js';
import { unpackGlyphs } from '../js/schriftformat.js';

const root = new URL('..', import.meta.url);
const FONT = { version: 1, glyphs: unpackGlyphs(JSON.parse(readFileSync(new URL('js/beispielschrift.json', root), 'utf8'))) };
const W = 320, H = 220;
const C = { bg: '#efece4', card: '#fffefb', line: '#d9d4c7', grey: '#d5d2c9', ink: '#1d2433', blue: '#2b4acb', soft: '#e3e8fb' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const box = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 10}" fill="${o.fill || C.card}"${o.stroke === null ? '' : ` stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.5}"`}/>`;
const bar = (x, y, w, fill = C.grey) => `<rect x="${x}" y="${y}" width="${w}" height="8" rx="4" fill="${fill}"/>`;
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="${o.size || 14}" font-weight="${o.weight || 600}" fill="${o.fill || C.ink}" text-anchor="${o.anchor || 'start'}">${esc(s)}</text>`;
const button = (x, y, w, s, main = true) => box(x, y, w, 34, { fill: main ? C.blue : C.card, stroke: main ? C.blue : C.line }) + text(x + w / 2, y + 22, s, { anchor: 'middle', fill: main ? '#fff' : C.ink });
/** Fingertipp: zwei Ringe und ein Punkt */
const tap = (cx, cy, x = cx + 12, y = cy + 12) => `<g fill="none" stroke="#e08e0b" stroke-width="3"><circle cx="${x}" cy="${y}" r="11"/><circle cx="${x}" cy="${y}" r="19" opacity=".45"/></g><circle cx="${x}" cy="${y}" r="5" fill="#e08e0b"/>`;

/** Nummer, in welcher Reihenfolge man tippt */
const step = (x, y, n) => `<circle cx="${x}" cy="${y}" r="11" fill="#e08e0b" stroke="#fff" stroke-width="2"/>` + text(x, y + 4.5, String(n), { size: 13, weight: 700, anchor: 'middle', fill: '#fff' });
const field = (y, label, value, n) => text(38, y + 12, label, { size: 12, weight: 600 }) + box(38, y + 18, 248, 32, { r: 8, fill: '#fff', stroke: C.blue }) + text(56, y + 39, value, { size: 13, weight: 500 }) + step(38, y + 34, n);

/** Echter Text aus der App, als Pfade */
function sheet(x, y, w, h, markup, mm = 78) {
  const page = { w: mm, h: (mm * h) / w };
  const geo = paperGeometry('liniert', page, 0, 7);
  const k = w / mm;
  const n = (v) => Math.round(v * k * 10) / 10;
  const lines = paperOps('liniert', 'weiss', page, 0, 7).ops.filter((o) => o.t === 'line').map((o) => `<path d="M${n(o.x1)} ${n(o.y1)}L${n(o.x2)} ${n(o.y2)}" stroke="#c9d3ea"/>`).join('');
  const { strokes } = layoutNotes(markup, FONT, { page, geo, capHeight: geo.spacing * 0.62, messiness: 0.3, slant: 0, letterSpacing: 1, wordSpacing: 1, seed: 11, symbols: true }).pages[0];
  const d = strokes.map((s) => {
    let p = `M${n(s[0])} ${n(s[1])}`;
    for (let i = 3; i < s.length; i += 3) p += `L${n(s[i])} ${n(s[i + 1])}`;
    return p;
  }).join('');
  return `<g transform="translate(${x} ${y})">${box(0, 0, w, h, { r: 8, fill: '#fff' })}${lines}<path d="${d}" fill="none" stroke="#1f2f6b" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}

const T = {
  de: { ask: 'Lernzettel über Vulkane', copy: 'Kopieren', paste: 'Einfügen', notes: '# Vulkane\n- Magma steigt auf\n- Asche und Lava', add: 'Hinzufügen', enc: 'URL codieren', clip: 'Zwischenablage', openU: 'URLs öffnen', encoded: 'Text', name: 'Handschrift', chip: '@Handschrift', short: 'Lernzettel über Vulkane', menu: ['Plugin erstellen', 'Plugin-Archiv hochladen', 'Benutzerdefinierten MCP-Server hinzufügen'], url: 'Server-URL', auth: 'Authentifizierung', noAuth: 'Keine Authentifizierung', ok: 'Ich habe das verstanden …', create: 'Als Plugin erstellen' },
  en: { ask: 'Study notes on volcanoes', copy: 'Copy', paste: 'Paste', notes: '# Volcanoes\n- magma rises\n- ash and lava', add: 'Add', enc: 'URL Encode', clip: 'Clipboard', openU: 'Open URLs', encoded: 'Text', name: 'Handschrift', chip: '@Handschrift', short: 'Notes on volcanoes', menu: ['Create plugin', 'Upload plugin archive', 'Add custom MCP server'], url: 'Server URL', auth: 'Authentication', noAuth: 'No authentication', ok: 'I understand and want …', create: 'Create as a plugin' },
};

const chat = (ask) => box(16, 14, 288, 192) + box(118, 28, 172, 30, { r: 15, fill: C.soft, stroke: null }) + text(204, 48, ask, { size: 13, anchor: 'middle', weight: 500 });
const PICS = {
  kopieren: (t) => chat(t.ask) + bar(34, 80, 120) + bar(34, 100, 220) + bar(34, 118, 190) + bar(34, 136, 206) + button(34, 158, 104, t.copy, false) + tap(126, 180),
  einfuegen: (t) => box(16, 14, 288, 192) + button(34, 30, 104, t.paste) + tap(126, 52) + box(34, 80, 252, 108, { fill: '#fff' }) + bar(48, 98, 90) + bar(48, 118, 200) + bar(48, 138, 170) + bar(48, 158, 186),
  fertig: (t) => sheet(16, 14, 288, 192, t.notes),
  // Hinzufügen in ChatGPT: Beschriftungen wie in der deutschen und englischen Oberfläche (Stand Dezember 2026), sonst schematisch
  gptmenue: (t) => box(16, 14, 288, 192) + text(32, 44, 'Plugins', { size: 17 }) + bar(32, 62, 90) + button(168, 26, 122, `${t.add} ▾`) + step(168, 43, 1)
    + box(28, 76, 264, 112, { fill: '#fff' }) + text(42, 99, t.menu[0], { size: 12, weight: 500 }) + text(42, 129, t.menu[1], { size: 12, weight: 500 }) + box(33, 146, 254, 34, { r: 8, fill: C.soft, stroke: C.blue }) + text(42, 167, t.menu[2], { size: 10.6 }) + step(287, 146, 2),
  gptformular: (t) => box(16, 14, 288, 192) + field(24, 'Name', 'Handschrift', 1) + field(83, t.url, 'deinehandschrift.com/mcp/…', 2) + field(142, t.auth, `${t.noAuth} ▾`, 3),
  gpterstellen: (t) => box(16, 14, 288, 192) + bar(34, 34, 210) + bar(34, 52, 236) + bar(34, 70, 160) + box(34, 96, 26, 26, { r: 6, fill: C.blue, stroke: C.blue }) + `<path d="M41 109l5 6 9-12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` + text(70, 114, t.ok, { size: 13, weight: 500 }) + step(34, 96, 1) + button(94, 148, 192, t.create) + step(94, 148, 2),
  gptchat: (t) => box(16, 14, 288, 192) + sheet(34, 26, 252, 108, t.notes, 125) + box(34, 148, 252, 42, { r: 21, fill: '#fff', sw: 2 }) + box(44, 156, 100, 26, { r: 13, fill: C.soft, stroke: null }) + text(94, 173, t.chip, { size: 12, anchor: 'middle', fill: C.blue }) + text(152, 173, t.short, { size: 11, weight: 500 }),
  aktion1: (t) => box(16, 14, 288, 192) + text(34, 44, t.name, { size: 16 }) + box(34, 66, 252, 58, { fill: '#fff' }) + text(50, 90, t.enc) + box(50, 97, 118, 20, { r: 6, fill: C.soft, stroke: null }) + text(109, 112, t.clip, { size: 12, anchor: 'middle', fill: C.blue }) + tap(268, 95),
  aktion2: (t) => box(16, 14, 288, 192) + box(34, 30, 252, 58, { fill: '#fff' }) + text(50, 54, t.enc) + box(50, 61, 118, 20, { r: 6, fill: C.soft, stroke: null }) + text(109, 76, t.clip, { size: 12, anchor: 'middle', fill: C.blue }) + `<path d="M160 90v14" stroke="${C.line}" stroke-width="3"/>` + box(34, 106, 252, 84, { fill: '#fff' }) + text(50, 130, t.openU) + text(50, 152, 'https://deinehandschrift.com/', { size: 13, weight: 500 }) + text(50, 173, '#text=', { size: 13, weight: 500 }) + box(93, 159, 52, 20, { r: 6, fill: C.soft, stroke: null }) + text(119, 174, t.encoded, { size: 12, anchor: 'middle', fill: C.blue }),
};

mkdirSync(new URL('img/anleitung/', root), { recursive: true });
for (const lang of ['de', 'en']) {
  for (const [name, draw] of Object.entries(PICS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="14" fill="${C.bg}"/>${draw(T[lang])}</svg>\n`;
    writeFileSync(new URL(`img/anleitung/${name}-${lang}.svg`, root), svg);
  }
}
console.log(Object.keys(PICS).length * 2, 'Bilder geschrieben');
