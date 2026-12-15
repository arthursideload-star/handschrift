// Prüft Zack ohne Browser: Rig, Texte, Service-Worker-Liste und Einbindung.
// Run: node --test tests/zack.test.mjs   (oder: node tests/zack.test.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { RIG } from '../js/zack-rig.js';
import { T, next, tipText } from '../js/zack-texts.js';
import { boxFor, placeBubble, pointAngle, figureSize, PLACES, SPOT_IDS, GENERIC, FOOT } from '../js/zack-places.js';
import { writeMs } from '../js/zack-writes.js';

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
  const tips = Object.values(T.tips).flat().map(tipText);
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
  for (const f of ['css/zack.css', 'css/fonts/caveat-700.woff2', 'js/zack.js', 'js/zack-rig.js', 'js/zack-texts.js', 'js/zack-companion.js', 'js/zack-gate.js', 'js/zack-places.js', 'js/zack-doodle.js', 'js/zack-writes.js', 'js/zack-friends.js', 'img/maskottchen/karo.svg', 'img/maskottchen/gummi.svg']) {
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

// ------------------------------------------------------------ Plätze, Zeigen, Schreiben (Runde 2)
test('Rig: Gähnen, Spähen, Benommen und der drehbare Zeigearm sind da', () => {
  for (const pose of ['gaehnen', 'spaehen', 'zeigen']) assert.ok(RIG.poses[pose], `Pose ${pose}`);
  for (const face of ['gaehnen', 'spaehen', 'benommen']) assert.ok(RIG.faces[face], `Gesicht ${face}`);
  const z = RIG.poses.zeigen;
  assert.ok(z.ptr && z.armsBase && z.ptrPivot?.length === 2, 'Zeigearm steht einzeln im Rig');
  assert.ok(RIG.poses.spaehen.cut > 100 && RIG.poses.spaehen.cut < 240, 'Spähen schneidet unten ab');
});

test('Plätze: jeder Bereich hat Stammplätze und Streifzug-Orte, die es gibt', () => {
  assert.ok(figureSize(1280, 800).S === 128 && figureSize(1280, 800).head === false);
  assert.ok(figureSize(390, 844).head === true && figureSize(390, 844).S < 128, 'schmal: nur der Kopf');
  assert.ok(figureSize(900, 480).S === 96, 'niedriges Querformat: kleiner');
  for (const tab of ['write', 'worksheet', 'timeline', 'mindmap', 'table', 'font', 'gn']) {
    const p = PLACES[tab];
    assert.ok(p && p.home.length >= 1, `Stammplatz für ${tab}`);
    for (const id of [...p.home, ...(p.roam || [])]) assert.ok(SPOT_IDS.includes(id), `${tab}: unbekannter Platz ${id}`);
    assert.ok(p.home.includes('br') || p.home.length >= 2, `${tab}: mit Rückfallplatz`);
  }
  for (const id of GENERIC) assert.ok(SPOT_IDS.includes(id), `unbekannter Platz ${id}`);
});

test('boxFor: Stehen mit Fuß auf dem Fußpunkt, Spähen ragt nur zum Teil herein', () => {
  const stand = boxFor({ kind: 'stand', fx: 500, fy: 700, face: 'left' }, 128, false);
  assert.equal(stand.x, 500 - 64);
  assert.ok(Math.abs(stand.y + FOOT * 128 - 700) < 0.001);
  assert.equal(stand.clip, 0);
  const peek = boxFor({ kind: 'peekB', fx: 300, fy: 800, face: 'left' }, 128, false);
  assert.ok(peek.clip > 0 && peek.clip < 128 * 0.5, 'unterer Teil ist abgeschnitten');
  assert.ok(peek.y + 128 - peek.clip <= 800.001 + 1, 'sichtbarer Teil endet an der Kante');
});

test('placeBubble: bleibt im Fenster, meidet das Ziel, Spitze zeigt zu Zack', () => {
  const vw = 1280, vh = 800;
  const box = { x: 1100, y: 640, S: 128, clip: 0 };
  const b = placeBubble(box, 220, 70, { vw, vh });
  const L = box.x + b.left, T = box.y + b.top;
  assert.ok(L >= 0 && L + 220 <= vw && T >= 0 && T + 70 <= vh, 'liegt ganz im Fenster');
  assert.ok(['up', 'down', 'left', 'right'].includes(b.side));
  // ein Ziel direkt über Zack: die Blase weicht aus
  const target = { left: L - 10, right: L + 230, top: T - 10, bottom: T + 80 };
  const b2 = placeBubble(box, 220, 70, { vw, vh, avoid: target });
  assert.notDeepEqual([b2.side, b2.left, b2.top], [b.side, b.left, b.top], 'weicht dem Ziel aus');
  // ganz oben am Rand: nie über den oberen Rand hinaus
  const top = placeBubble({ x: 600, y: 10, S: 128, clip: 0 }, 220, 70, { vw, vh });
  assert.ok(10 + top.top >= 0, 'nicht über den oberen Rand');
});

test('pointAngle: zeigt zum Ziel, gespiegelt zeigt er nach links, nie ganz senkrecht', () => {
  const box = { x: 600, y: 400, S: 128, clip: 0 };
  const level = pointAngle(box, false, 1200, 400 + 128 * 0.4);
  assert.ok(Math.abs(level) < 25, `Ziel auf Schulterhöhe rechts ≈ waagerecht (${level})`);
  assert.ok(pointAngle(box, false, 1200, 100) < level, 'Ziel weiter oben: Arm hoch');
  assert.ok(pointAngle(box, false, 1200, 760) > level, 'Ziel weiter unten: Arm runter');
  const left = pointAngle(box, true, 100, 100);
  assert.ok(left < 0, 'gespiegelt, Ziel links oben: Arm hoch');
  for (const a of [pointAngle(box, false, 610, -5000), pointAngle(box, false, 610, 9000)]) assert.ok(Math.abs(a) <= 85, 'Winkel begrenzt');
});

test('Texte: Tipps mit Ziel haben Selektor und gültige Art; Schreiben und Wecken haben Sprüche', () => {
  for (const [tab, list] of Object.entries(T.tips)) {
    for (const item of list) {
      assert.ok(tipText(item).length > 3, `Tipp ohne Text: ${tab}`);
      if (typeof item === 'object') {
        assert.ok(typeof item.at === 'string' && item.at.length > 1, `${tab}: Selektor fehlt`);
        assert.ok(!item.kind || ['auto', 'circle', 'box', 'underline'].includes(item.kind), `${tab}: Art ${item.kind}`);
      }
    }
  }
  for (const key of ['wrote', 'found', 'wakeDraw']) assert.ok(Array.isArray(T[key]) && T[key].length >= 2, `T.${key}`);
  assert.equal(typeof T.wakeFont, 'string');
});

test('writeMs: kurze Texte schnell, lange nicht ewig', () => {
  assert.equal(writeMs(10), 1300);
  assert.ok(writeMs(200) > 1300 && writeMs(200) < 3200);
  assert.equal(writeMs(100000), 3200);
});

// ------------------------------------------------------------ Karo und Gummi (Runde 3)
test('Nebenfiguren: Sprüche für jeden Platz und jeden Anlass sind da', () => {
  const F = T.friends;
  for (const who of ['karo', 'gummi']) {
    assert.ok(Array.isArray(F[who].say) && F[who].say.length >= 3, `${who}: zu wenige Sprüche`);
    assert.ok(F.label[who].includes(who === 'karo' ? 'Karo' : 'Gummi'), `${who}: Beschriftung für Screenreader fehlt`);
  }
  // jede data-lines-Angabe im Markup muss es als Liste geben
  const slots = [...read('index.html').matchAll(/data-friend="(karo|gummi)"(?:\s+data-lines="(\w+)")?/g)];
  assert.equal(slots.length, 2, 'Plätze in der App: Arbeitsblatt (Karo) und GoodNotes (Gummi)');
  assert.match(read('js/zack-gate.js'), /data-friend="\$\{who\}" data-lines="landing"/, 'Startseite: beide Figuren mit data-lines="landing"');
  slots.push(['', 'karo', 'landing'], ['', 'gummi', 'landing']);
  for (const [, who, key] of slots) if (key) assert.ok(Array.isArray(F[who][key]) && F[who][key].length >= 2, `${who}.${key} fehlt in T.friends`);
  for (const [who, key] of [['gummi', 'exported'], ['gummi', 'error'], ['karo', 'paper']]) assert.ok(F[who][key].length >= 2, `${who}.${key}`);
  assert.equal(typeof F.gummi.nf, 'string');
});

test('Nebenfiguren: Gummi steht auf der 404-Seite, beide werden mit catch geladen, mit „Zack ausblenden“ verschwinden sie', () => {
  const nf = read('404.html');
  assert.match(nf, /img\/maskottchen\/gummi\.svg/);
  assert.ok(nf.includes('War ich nicht.'), 'Spruch auf 404 muss zu T.friends.gummi.nf passen');
  assert.equal(T.friends.gummi.nf, 'War ich nicht.');
  assert.match(read('js/main.js'), /import\('\.\/zack-friends\.js'\)[\s\S]*?\.catch\(/);
  assert.match(read('js/zack-gate.js'), /import\('\.\/zack-friends\.js'\)/);
  const css = read('css/zack.css');
  assert.match(css, /html\.zack-off \.fr-slot/);
  assert.match(css, /@media print \{ \.fr,/);
  assert.match(read('js/zack-companion.js'), /classList\.toggle\('zack-off'/);
});

test('Startseite: nach der Anmeldung verschwindet das Gate wirklich (hidden schlägt .gate.lp-on)', () => {
  // .gate.lp-on setzt display: block und steht weiter unten – ohne !important bliebe die Startseite nach dem
  // Anmelden über der App stehen („Angemeldet ✓ – Deine Schrift wird geladen …“), bis man neu lädt.
  const css = read('css/auth.css');
  assert.match(css, /\.gate\.lp-on\s*\{[^}]*display:\s*block/);
  assert.match(css, /\.gate\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  assert.match(read('js/auth-gate.js'), /root\.hidden = true;/);
});
