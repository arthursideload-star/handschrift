// Landingpages: node --test tests/seiten.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGES } from '../scripts/seiten-inhalt.mjs';
import { build, fileFor, ROOT, SITE } from '../scripts/seiten.mjs';
import { inlineScriptHashes } from '../scripts/csp-hash.mjs';

const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const html = PAGES.map((p) => ({ p, h: read(fileFor(p.path)) }));
const one = (h, re) => { const m = [...h.matchAll(re)]; assert.equal(m.length, 1, String(re)); return m[0][1]; };
const hreflangs = (h) => Object.fromEntries([...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]));

test('erzeugte Dateien sind aktuell', () => {
  for (const [name, text] of Object.entries(build())) assert.equal(read(name), text, `${name}: node scripts/seiten.mjs ausführen`);
});

test('Titel und Beschreibungen: eindeutig und nicht zu lang; ein h1', () => {
  const titles = new Set(), descs = new Set();
  for (const { p, h } of html) {
    assert.ok(p.title.length <= 60, `${p.path} title ${p.title.length}`);
    assert.ok(p.description.length <= 155, `${p.path} description ${p.description.length}`);
    titles.add(p.title); descs.add(p.description);
    assert.equal(h.match(/<h1>/g).length, 1, p.path);
    assert.ok(h.includes(`<html lang="${p.lang}">`));
  }
  assert.equal(titles.size, PAGES.length);
  assert.equal(descs.size, PAGES.length);
});

test('330 bis 600 Wörter, 3 bis 4 Fragen, keine Gedankenstriche', () => {
  for (const { p, h } of html) {
    const text = h.match(/<h1>[\s\S]*<\/article>/)[0].replace(/<[^>]+>/g, ' ');
    const words = text.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
    assert.ok(words >= 330 && words <= 600, `${p.path}: ${words} Wörter`);
    assert.ok(p.faq.length >= 3 && p.faq.length <= 4, p.path);
    assert.ok(!h.includes('—'), p.path);
  }
});

test('canonical und hreflang passen zueinander', () => {
  const byUrl = new Map(html.map((x) => [SITE + x.p.path, x]));
  for (const { p, h } of html) {
    const url = SITE + p.path;
    assert.equal(one(h, /<link rel="canonical" href="([^"]+)">/g), url);
    const alt = hreflangs(h);
    assert.equal(alt[p.lang], url);
    assert.ok(byUrl.has(alt['x-default']), p.path);
    for (const [lang, target] of Object.entries(alt)) {
      if (lang === 'x-default') continue;
      assert.equal(hreflangs(byUrl.get(target).h)[p.lang], url, `${p.path} ↔ ${target}`);
    }
  }
});

test('interne Links und Anker führen zu Dateien', () => {
  for (const { p, h } of html) {
    for (const [, ref] of h.matchAll(/(?:href|src)="(?!https:|mailto:)([^"]*)"/g)) {
      assert.ok(!ref.startsWith('/'), `${p.path}: ${ref} muss relativ sein (github.io/handschrift/)`);
      const hash = ref.split('#')[1];
      const path = ref.startsWith('#') ? '' : new URL(ref, `http://x${p.path}`).pathname;
      if (!path) { assert.ok(h.includes(`id="${hash}"`), `${p.path}: ${ref}`); continue; }
      const clean = path.split('?')[0];
      const file = clean.endsWith('/') ? `${clean}index.html` : /\.\w+$/.test(clean) ? clean : `${clean}.html`;
      assert.ok(existsSync(join(ROOT, file)), `${p.path}: ${ref}`);
    }
  }
});

test('Vorschau-Element und Modul-Skript auf jeder Seite, Datei vorhanden', () => {
  for (const { p, h } of html) {
    assert.match(h, /<div class="demo" data-demo data-demo-lang="(de|en)" data-demo-paper="\w+" data-demo-text="[^"]+"><\/div>/, p.path);
    assert.ok(/<script type="module" src="\.\.?\/js\/demo\.js"><\/script>/.test(h), p.path);
    assert.ok(h.includes('<noscript>'), p.path);
    assert.ok(p.demo.text.length <= 140, `${p.path}: Demo-Text ${p.demo.text.length}`);
  }
  assert.ok(existsSync(join(ROOT, 'js/demo.js')), 'js/demo.js fehlt');
});

test('JSON-LD lässt sich lesen; keine anderen Inline-Skripte oder Handler', () => {
  for (const { p, h } of html) {
    const data = JSON.parse(one(h, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g));
    assert.deepEqual(data['@graph'].map((x) => x['@type']), ['SoftwareApplication', 'FAQPage', 'BreadcrumbList']);
    assert.equal(data['@graph'][0].offers.price, '0');
    assert.equal(inlineScriptHashes(h).length, 1, p.path);
    assert.doesNotMatch(h, /<[^>]+\son\w+=/, p.path);
  }
});

test('ChatGPT-Seiten: Anker vorhanden', () => {
  for (const [f, ids] of [['chatgpt.html', ['prompt', 'kurzbefehl', 'verbinden']], ['en/chatgpt.html', ['prompt', 'shortcut', 'connect']]]) {
    for (const id of ids) assert.ok(read(f).includes(`<section id="${id}">`), `${f}#${id}`);
  }
});

test('sitemap und robots', () => {
  const map = read('sitemap.xml');
  for (const path of ['/', ...PAGES.map((p) => p.path)]) assert.ok(map.includes(`<loc>${SITE}${path}</loc>`), path);
  const robots = read('robots.txt');
  for (const line of ['Disallow: /dashboard/', 'Disallow: /api/', `Sitemap: ${SITE}/sitemap.xml`]) assert.ok(robots.includes(line), line);
});
