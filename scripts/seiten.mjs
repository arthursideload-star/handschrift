// Baut die Landingpages aus scripts/seiten-inhalt.mjs: node scripts/seiten.mjs
// Erzeugt die HTML-Dateien (de im Hauptordner, en unter en/) und sitemap.xml. Kein Build-Werkzeug nötig.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGES, UI } from './seiten-inhalt.mjs';

export const SITE = 'https://deinehandschrift.com';
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** '/en/' → 'en/index.html', '/mathe' → 'mathe.html' */
export const fileFor = (path) => (path.endsWith('/') ? `${path}index.html` : `${path}.html`).slice(1);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
const plain = (s) => s.replace(/`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

function block(b, lang) {
  if (typeof b === 'string') return `<p>${inline(b)}</p>`;
  if (b.pre != null) return `<pre tabindex="0"><code>${esc(b.pre)}</code></pre>`;
  if (b.bilder) {
    // Anleitung mit Bildern (scripts/anleitung.mjs). Das Bild wiederholt nur den Text daneben, deshalb alt=""
    return `<ol class="bilder">\n${b.bilder.map(([bild, h, txt]) => `          <li><img src="/img/anleitung/${bild}-${lang}.svg" alt="" width="320" height="220" loading="lazy"><div><b>${inline(h)}</b><p>${inline(txt)}</p></div></li>`).join('\n')}\n        </ol>`;
  }
  const tag = b.ol ? 'ol' : 'ul';
  return `<${tag}>\n${(b.ol || b.ul).map((x) => `          <li>${inline(x)}</li>`).join('\n')}\n        </${tag}>`;
}

const byPath = new Map(PAGES.map((p) => [p.path, p]));

/** hreflang-Einträge einer Seite; x-default zeigt auf die englische Fassung, ohne Paar auf die Seite selbst */
export function alternates(p) {
  const pair = p.pair ? byPath.get(p.pair) : null;
  const list = [p, pair].filter(Boolean).sort((a, b) => a.lang.localeCompare(b.lang)).reverse().map((x) => [x.lang, SITE + x.path]);
  list.push(['x-default', SITE + (pair && pair.lang === 'en' ? pair.path : p.path)]);
  return list;
}

function jsonLd(p, ui) {
  const crumbs = [[ui.overview[1], ui.overview[0]]];
  if (p.path !== ui.overview[0]) crumbs.push([p.nav, p.path]);
  const graph = [
    {
      '@type': 'SoftwareApplication', name: 'Handschrift', url: SITE + p.path, applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web', inLanguage: p.lang, description: p.description, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    },
    { '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(a) } })) },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

export function renderPage(p) {
  const ui = UI[p.lang];
  const url = SITE + p.path;
  const others = PAGES.filter((x) => x.lang === p.lang && x !== p);
  const [otherLang, otherName, otherFallback] = ui.other;
  const otherPath = p.pair || otherFallback;
  const h1 = esc(p.h1).replace(/\*([^*]+)\*/, '<span class="hand">$1</span>');
  const og = [['og:type', 'website'], ['og:site_name', 'Handschrift'], ['og:locale', p.lang === 'de' ? 'de_DE' : 'en_US'], ['og:title', p.title],
    ['og:description', p.description], ['og:url', url], ['og:image', `${SITE}/img/vorschau.png`], ['og:image:width', '1200'], ['og:image:height', '630']];
  // Adressen relativ, damit die Seiten auch unter github.io/handschrift/ laufen
  const up = p.path.startsWith('/en/') ? '../' : './';
  return `<!doctype html>
<!-- Erzeugt von scripts/seiten.mjs, nicht von Hand ändern (Texte: scripts/seiten-inhalt.mjs) -->
<html lang="${p.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${esc(p.title)}</title>
  <meta name="description" content="${esc(p.description)}">
  <link rel="canonical" href="${url}">
${alternates(p).map(([l, h]) => `  <link rel="alternate" hreflang="${l}" href="${h}">`).join('\n')}
${og.map(([k, v]) => `  <meta property="${k}" content="${esc(v)}">`).join('\n')}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#f4f2ec">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/icon-180.png">
  <script src="/js/theme.js"></script>
  <link rel="stylesheet" href="/css/demo.css">
  <link rel="stylesheet" href="/css/seiten.css">
  <script type="application/ld+json">${jsonLd(p, ui)}</script>
</head>
<body>
  <a class="skip" href="#inhalt">${ui.skip}</a>
  <header class="top">
    <nav aria-label="${ui.main}">
      <a class="brand" href="${ui.home}">Handschrift</a>
      <a class="lang" href="${otherPath}" lang="${otherLang}" hreflang="${otherLang}">${otherName}</a>
      <a class="btn small" href="${ui.app}">${ui.cta}</a>
    </nav>
  </header>
  <main id="inhalt">
    <div class="hero">
      <div>
        <h1>${h1}</h1>
        <p class="lead">${inline(p.lead)}</p>
        <p><a class="btn" href="${ui.app}">${ui.cta}</a></p>
      </div>
      <div class="visual">
        <div class="demo" data-demo data-demo-lang="${p.lang}" data-demo-paper="${p.demo.paper}" data-demo-text="${esc(p.demo.text).replace(/\n/g, '&#10;')}"></div>
        <noscript><p class="note">${ui.noscript}</p></noscript>
      </div>
    </div>
    <article>
${p.sections.map((s) => `      <section${s.id ? ` id="${s.id}"` : ''}>
        <h2>${esc(s.h)}</h2>
        ${s.body.map((b) => block(b, p.lang)).join('\n        ')}
      </section>`).join('\n')}
      <section class="faq">
        <h2>${ui.faq}</h2>
${p.faq.map(([q, a]) => `        <details>
          <summary>${inline(q)}</summary>
          <p>${inline(a)}</p>
        </details>`).join('\n')}
      </section>
    </article>
    <aside class="cta">
      <h2>${ui.ctaTitle}</h2>
      <p>${ui.ctaText}</p>
      <p><a class="btn" href="${ui.app}">${ui.cta}</a></p>
    </aside>
    <nav class="more" aria-label="${ui.more}">
      <h2>${ui.more}</h2>
      <ul>
${others.map((x) => `        <li><a href="${x.path}">${esc(x.nav)}</a></li>`).join('\n')}
      </ul>
    </nav>
  </main>
  <footer>
    <nav aria-label="${ui.foot}">
      <a href="/impressum.html">Impressum</a>
      <a href="/datenschutz.html">${p.lang === 'de' ? 'Datenschutz' : 'Privacy (German)'}</a>
      <a href="/agb.html">${p.lang === 'de' ? 'AGB' : 'Terms (German)'}</a>
      <a href="/kontakt.html">${p.lang === 'de' ? 'Kontakt' : 'Contact'}</a>
      <a href="${otherPath}" lang="${otherLang}" hreflang="${otherLang}">${otherName}</a>
    </nav>
  </footer>
  <script type="module" src="/js/demo.js"></script>
</body>
</html>
`.replace(/(href|src)="\/(?!\/)/g, `$1="${up}`);
}

export function renderSitemap() {
  const entries = PAGES.map((p) => `  <url>
    <loc>${SITE + p.path}</loc>
${alternates(p).map(([l, h]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${h}"/>`).join('\n')}
  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${SITE}/</loc>
  </url>
${entries.join('\n')}
</urlset>
`;
}

/** → { 'mathe.html': '…', …, 'sitemap.xml': '…' } */
export function build() {
  const out = Object.fromEntries(PAGES.map((p) => [fileFor(p.path), renderPage(p)]));
  out['sitemap.xml'] = renderSitemap();
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const files = build();
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(ROOT, name)), { recursive: true });
    writeFileSync(join(ROOT, name), text);
  }
  console.log(Object.keys(files).length, 'Dateien geschrieben');
}
