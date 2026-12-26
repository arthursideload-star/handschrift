// Startseite: steht fertig in index.html (ohne JavaScript lesbar), ist ganz übersetzt, und abgemeldet lädt nur das Nötige.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { existsSync, readFileSync } from 'node:fs';
import { DICT } from '../js/sprache-en.js';
import { inApp } from '../js/inapp.js';
import { sheet, startText } from '../js/demo.js';
import { unpackGlyphs } from '../js/schriftformat.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('index.html');
const start = html.slice(html.indexOf('<div id="auth-gate"'), html.indexOf('<header'));
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

test('Startseite: Überschrift, Knöpfe und Links stehen ohne JavaScript da', () => {
  assert.equal((start.match(/<h1[ >]/g) || []).length, 1);
  assert.equal(plain(/<h1>([\s\S]*?)<\/h1>/.exec(start)[1]), 'Dein Text. In deiner Handschrift.');
  assert.match(start, /<a href="#konto"[^>]*data-act="lp-signup"/); // springt auch ohne JavaScript zur Karte
  for (const [, href] of start.matchAll(/href="\.\/([\w-]+)"/g)) assert.ok(existsSync(new URL(`../${href}.html`, import.meta.url)), href);
  for (const [img] of start.matchAll(/<img [^>]+>/g)) {
    assert.match(img, / alt="/, img);
    assert.ok(existsSync(new URL(`../${/src="([^"]+)"/.exec(img)[1]}`, import.meta.url)), img);
  }
});

test('Startseite: jeder Text und jeder Alternativtext ist übersetzt', () => {
  const de = start.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<noscript>[\s\S]*?<\/noscript>/g, '').replace(/<a [^>]*translate="no"[\s\S]*?<\/a>/g, '');
  const texts = [...de.matchAll(/>([^<]+)</g), ...de.matchAll(/ (?:alt|placeholder|aria-label)="([^"]+)"/g)].map((m) => plain(m[1])).filter((s) => /\p{L}/u.test(s));
  assert.ok(texts.length > 50);
  const same = ['Handschrift']; // Name der App
  assert.deepEqual([...new Set(texts)].filter((s) => !same.includes(s) && !Object.hasOwn(DICT, s)), []);
});

test('JSON-LD: gültig, kostenlos, Fragen wie auf der Seite', () => {
  const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'];
  assert.deepEqual(graph.map((g) => g['@type']), ['WebSite', 'Organization', 'WebApplication', 'FAQPage']);
  assert.equal(graph[2].offers.price, '0');
  const seen = [...start.matchAll(/<summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p>/g)].map((m) => [plain(m[1]), plain(m[2])]);
  assert.ok(seen.length >= 5);
  assert.deepEqual(graph[3].mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), seen);
});

test('Abgemeldet lädt weder die App noch Supabase', () => {
  assert.deepEqual([...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]), ['js/boot.js']);
  const files = new Set();
  const walk = (f) => {
    if (files.has(f)) return;
    files.add(f);
    const src = read(f).replace(/^\s*\/\/.*$/gm, '');
    for (const m of src.matchAll(/^(?:import|export)\s(?:[^'";]*?from\s*)?'\.\/([^']+)'/gm)) walk(`js/${m[1]}`);
  };
  walk('js/boot.js');
  for (const f of ['js/main.js', 'js/vendor/supabase.js', 'js/demo.js', 'js/sprache-en.js', 'js/editor.js']) assert.ok(!files.has(f), `${f} hängt am Einstieg`);
  assert.ok(files.size <= 16, [...files].join(', ')); // seit v88 gehört der Abgleich ohne Datenverlust (mischen, geraet, schriftformat …) dazu
  const kb = [...files].reduce((n, f) => n + gzipSync(read(f)).length, 0) / 1024;
  assert.ok(kb < 60, `Einstieg wiegt ${Math.round(kb)} KB (gepackt)`);
  const shell = read('sw.js');
  for (const f of files) assert.ok(shell.includes(`'./${f}'`), `${f} fehlt in SHELL (sw.js)`);
});

test('Kopf-Skript: jede vorab geladene Datei gibt es', () => {
  const names = /\('([\w /-]+)'\)\.split\(' '\)/.exec(html)[1].split(' ');
  assert.ok(names.includes('main') && names.includes('vendor/supabase'));
  for (const n of names) assert.ok(existsSync(new URL(`../js/${n}.js`, import.meta.url)), n);
});

test('Kopf-Skript: Angemeldete und Mail-Links sehen keine Startseite, neue Besucher schon', () => {
  const code = /<script>\s*\/\/ Vor dem ersten Zeichnen([\s\S]*?)<\/script>/.exec(html)[0].replace(/<\/?script>/g, '');
  const run = (url, store = {}) => {
    const u = new URL(url, 'https://x.de/');
    const cls = new Set();
    vm.runInNewContext(code, { // unser eigenes Skript aus index.html; vm trennt hier nur die Variablen, es ist kein Schutz
      location: { hash: u.hash, search: u.search }, localStorage: store === null ? undefined : { getItem: (k) => store[k] ?? null },
      document: { documentElement: { classList: { add: (c) => cls.add(c) } }, head: { appendChild() {} }, createElement: () => ({}) },
    });
    return [...cls].join(' ');
  };
  assert.equal(run('/'), '');
  assert.equal(run('/', null), ''); // Speicher gesperrt
  assert.equal(run('/#text=Hallo'), '');
  assert.equal(run('/#konto'), '');
  assert.equal(run('/', { 'handschrift.lastUser': '{"id":"1"}' }), 'kein-start');
  assert.equal(run('/', { 'handschrift.auth': '{}' }), 'kein-start');
  assert.equal(run('/#access_token=a&type=signup'), 'kein-start');
  assert.equal(run('/#error_code=otp_expired'), 'kein-start');
  assert.equal(run('/?error=access_denied'), 'kein-start');
  assert.equal(run('/?von=abc123'), 'eingeladen');
  assert.equal(run('/?lang=en'), 'uebersetzt');
  assert.equal(run('/?lang=de', { 'handschrift.lang': 'en' }), '');
  const mail = (min) => ({ 'handschrift.mail': JSON.stringify({ email: 'a@b.de', code: { at: Date.now() - min * 60000 } }) });
  assert.equal(run('/', mail(5)), 'kein-start');
  assert.equal(run('/', mail(61)), '');
  assert.equal(run('/', { 'handschrift.mail': '{"email":"a@b.de","code":null}' }), '');
  assert.equal(run('/', { 'handschrift.mail': 'kaputt' }), '');
});

test('Eingebettete Browser werden erkannt, echte Browser nicht', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const and = 'Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
  assert.equal(inApp(`${ios} Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/de BytedanceWebview/d8a21c6`), 'TikTok');
  assert.equal(inApp(`${and} trill_350103 BytedanceWebview/d8a21c6`), 'TikTok');
  assert.equal(inApp(`${ios} Mobile/15E148 Instagram 334.0.4.32.98 (iPhone14,5; iOS 17_5; de_DE)`), 'Instagram');
  assert.equal(inApp(`${ios} Mobile/15E148 [FBAN/FBIOS;FBAV/466.0.0.41.108]`), 'Facebook');
  assert.equal(inApp(`${ios} Version/17.5 Mobile/15E148 Safari/604.1 Snapchat/12.90.0.45 (like Safari/8617.2.4)`), 'Snapchat');
  assert.equal(inApp(and), ''); // unbekannte App
  assert.equal(inApp(`${ios} Mobile/15E148`), '');
  assert.equal(inApp(`${ios} Mobile/15E148`, { standalone: true }), null); // vom Home-Bildschirm
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  assert.equal(inApp(mac, { touch: true }), ''); // iPad in einer App
  for (const ua of [
    `${ios} Version/17.5 Mobile/15E148 Safari/604.1`, `${ios} CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1`, `${mac} Version/17.5 Safari/605.1.15`,
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
  ]) assert.equal(inApp(ua, { touch: true }), null, ua);
});

test('Beispielblatt: Bild und Vorschau zeigen dieselben Striche', () => {
  const font = { glyphs: unpackGlyphs(JSON.parse(read('js/beispielschrift.json'))) };
  for (const [lang, file] of [['de', 'start'], ['en', 'start-en']]) {
    const n = sheet(startText(lang), font).page.strokes.length;
    const ink = [...read(`img/beispiele/${file}.svg`).matchAll(/<path d="([^"]*)"/g)].map((m) => m[1]).join('');
    assert.ok(n > 30);
    assert.equal(ink.split('M').length - 1, n, `${file}.svg neu erzeugen: node scripts/beispiele.mjs`);
  }
});
