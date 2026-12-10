// Prüft Zack ohne Browser: Rig, Texte, Service-Worker-Liste und Einbindung.
// Run: node --test tests/zack.test.mjs   (oder: node tests/zack.test.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { RIG } from '../js/zack-rig.js';
import { T, next } from '../js/zack-texts.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// ------------------------------------------------------------ Rig (erzeugt aus scripts/maskottchen/zack.py)
test('Rig: Pflichtteile und Farben der Figurenbibel', () => {
  assert.equal(RIG.viewBox, '0 0 240 240');
  assert.ok(RIG.headViewBox && RIG.pivot.length === 2 && RIG.scale > 0 && typeof RIG.body === 'string' && RIG.body.length > 100);
  assert.deepEqual(Object.keys(RIG.colors).sort(), ['blue', 'blueLight', 'cream', 'ink', 'pink', 'sky', 'yellow']);
  for (const c of Object.values(RIG.colors)) assert.match(c, /^#[0-9a-f]{6}$/i);
  assert.equal(RIG.colors.ink.toLowerCase(), '#1d2433');
  assert.equal(RIG.colors.blue.toLowerCase(), '#2b4acb');
});

test('Rig: jede Pose verweist auf ein vorhandenes Gesicht, alle Gesichter haben Augen, Brauen und Mund', () => {
  const faces = Object.keys(RIG.faces);
  for (const f of ['smirk', 'zwinkern', 'begeistert', 'staunen', 'konzentriert', 'muede', 'oops', 'cool', 'hero', 'dash', 'zeigen', 'offen', 'denken', 'wegschauen', 'kichern']) {
    assert.ok(faces.includes(f), `Gesicht fehlt: ${f}`);
  }
  for (const [name, f] of Object.entries(RIG.faces)) {
    for (const part of ['cheeks', 'eyes', 'eyesBlink', 'brows', 'mouth']) assert.equal(typeof f[part], 'string', `${name}.${part}`);
    assert.ok(f.eyes.length > 10 && f.mouth.length > 10, `${name}: leer`);
    assert.equal(typeof f.blink, 'boolean', `${name}.blink`);
  }
  for (const p of ['hero', 'dash', 'zeigen', 'staunen', 'winken', 'denken', 'schlafen', 'cool', 'jubeln']) {
    const pose = RIG.poses[p];
    assert.ok(pose, `Pose fehlt: ${p}`);
    assert.ok(faces.includes(pose.face), `${p}: Gesicht ${pose.face} unbekannt`);
    assert.equal(typeof pose.rot, 'number');
    assert.equal(typeof pose.dy, 'number');
    assert.equal(typeof pose.arms, 'string');
  }
});

test('Rig: blinzeln nur mit offenen Augen, und dann gibt es eine geschlossene Variante', () => {
  for (const [name, f] of Object.entries(RIG.faces)) {
    if (f.blink) assert.ok(f.eyesBlink && f.eyesBlink !== f.eyes, `${name}: blinzeln ohne andere Augen`);
  }
  assert.equal(RIG.faces.smirk.blink, true);
  assert.equal(RIG.faces.begeistert.blink, false, 'glückliche Augen sind schon geschlossen');
  assert.equal(RIG.faces.muede.blink, false);
});

test('Rig: Pupillen tragen die Blickgruppe, damit Zack dem Zeiger folgen kann', () => {
  assert.match(RIG.faces.smirk.eyes, /class="zk-look"/);
});

// ------------------------------------------------------------ Texte
function strings(o, out = []) {
  if (typeof o === 'string') out.push(o);
  else if (Array.isArray(o)) o.forEach((x) => strings(x, out));
  else if (o && typeof o === 'object') Object.values(o).forEach((x) => strings(x, out));
  return out;
}

test('Texte: nichts leer, nichts doppelt gesetzt, Ton kurz', () => {
  const all = strings(T);
  assert.ok(all.length > 60);
  for (const s of all) {
    assert.ok(s.trim().length > 1, 'leerer Text');
    assert.equal(s, s.trim(), `Leerraum am Rand: "${s}"`);
    assert.ok(s.length <= 170, `zu lang für eine Sprechblase (${s.length}): ${s}`);
    assert.ok(!/\s{2,}/.test(s), `doppelte Leerzeichen: ${s}`);
  }
  for (const [tab, tips] of Object.entries(T.tips)) assert.ok(tips.length >= 2, `zu wenige Tipps: ${tab}`);
  const tips = strings(T.tips);
  assert.equal(new Set(tips).size, tips.length, 'doppelter Tipp');
});

test('Texte: Dinge, die Zack nie tut (MASKOTTCHEN.md)', () => {
  const all = strings(T).join('\n');
  assert.ok(!/Stifti/.test(all), 'alter Name');
  assert.ok(!/!{2,}/.test(all), 'keine Ausrufezeichen-Ketten');
  assert.ok(!/\bKI\b|künstliche Intelligenz|Assistent/i.test(all), 'Zack ist ein Stift, kein Assistent');
});

test('Texte: Fehlende Zeichen werden benannt, bei vielen gekürzt', () => {
  const few = T.missing(['ä', 'ö'], 2);
  assert.match(few, /ä ö/);
  const many = T.missing(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], 10);
  assert.match(many, /10 Zeichen/);
  assert.ok(!many.includes('g'), 'nur die ersten sechs');
});

test('next(): nimmt reihum die nächste Variante, pro Liste getrennt', () => {
  const a = ['1', '2', '3'];
  const b = ['x', 'y'];
  assert.deepEqual([next(a), next(a), next(a), next(a)], ['1', '2', '3', '1']);
  assert.deepEqual([next(b), next(b), next(b)], ['x', 'y', 'x']);
});

// ------------------------------------------------------------ Einbindung
test('Service Worker: Version stimmt mit der App überein, alle Zack-Dateien werden gecacht und existieren', () => {
  const sw = read('sw.js');
  const main = read('js/main.js');
  const swVersion = sw.match(/const VERSION = 'v(\d+)'/)[1];
  const appVersion = main.match(/APP_VERSION = (\d+)/)[1];
  assert.equal(swVersion, appVersion, 'sw.js VERSION und APP_VERSION in js/main.js müssen gleich sein');
  const shell = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  for (const f of ['css/zack.css', 'css/fonts/caveat-700.woff2', 'js/zack.js', 'js/zack-rig.js', 'js/zack-texts.js', 'js/zack-companion.js', 'js/zack-gate.js']) {
    assert.ok(shell.includes(f), `${f} fehlt in der SHELL-Liste von sw.js`);
  }
  for (const f of shell) assert.ok(f === '' || existsSync(new URL(`../${f}`, import.meta.url)), `SHELL-Datei fehlt: ${f}`);
});

test('Einbindung: Stylesheet, Fußzeilen-Schalter, Laden mit Rückfall, Schrift lokal statt Google', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stylesheet" href="css\/zack\.css">/);
  assert.match(html, /data-zack-toggle/);
  const main = read('js/main.js');
  assert.match(main, /import\('\.\/zack-companion\.js'\)[\s\S]*\.catch\(/, 'Begleiter muss mit catch geladen werden, damit die App ohne Zack weiterläuft');
  const css = read('css/zack.css');
  assert.match(css, /fonts\/caveat-700\.woff2/);
  const all = [css, read('js/zack.js'), read('js/zack-companion.js'), read('js/zack-gate.js'), read('404.html')].join('\n');
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(all), 'keine Anfrage an Google Fonts (Datenschutz)');
  assert.ok(existsSync(new URL('../css/fonts/OFL-Caveat.txt', import.meta.url)), 'Lizenz der Schrift muss mitgeliefert werden');
});

test('Auto-Bewegung nur mit Rücksicht auf „Bewegung reduzieren“ und Druck', () => {
  const css = read('css/zack.css');
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media print/);
  assert.match(read('js/zack.js'), /prefers-reduced-motion/);
});
