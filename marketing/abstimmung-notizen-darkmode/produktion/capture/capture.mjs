// Echte Bildschirme der App für das Video, jeweils hell (heute) und als Dark-Mode-Vorschau.
// Lokaler Dev-Server = derselbe Code wie deinehandschrift.com, Login über tests/fake-supabase.js,
// Handschrift = die Testschrift der Startseiten-Beispiele (tests/bots/lib/glyphs.mjs, siehe scripts/beispiele.mjs).
// Die Dark-Mode-Fassung entsteht NUR in dieser Aufnahme (darkify unten), an der App selbst wird nichts geändert.
//   node capture/capture.mjs            alles
//   node capture/capture.mjs notizen    nur den Notizen-Modus „heute“
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { chromium, startServer, openApp, setText, REPO } from './lib.mjs';
const { buildFont } = await import(`${REPO}/tests/bots/lib/glyphs.mjs`);

const S = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const OUT = `${S}/render/assets/ui`;
mkdirSync(OUT, { recursive: true });
const FONT = `${S}/capture/website-schrift.json`;
writeFileSync(FONT, JSON.stringify(buildFont({ variants: 3 })));

const TEXT = 'Die Französische Revolution\nSie begann 1789 mit dem Sturm auf die Bastille. Das Volk forderte Freiheit, Gleichheit und Brüderlichkeit. 1792 wurde Frankreich zur Republik.';
const MIND = 'Photosynthese\n  Licht\n    Sonne\n  Wasser\n    Wurzeln\n  CO2\n    Luft\n  Ergebnis\n    Zucker\n    Sauerstoff';

// ---- Dark-Mode-Vorschau: jede Fläche, Schrift und Linie der echten Seite auf eine dunkle Palette abbilden.
// Helle Flächen werden dunkel (heller = höhere Ebene, wie Karten über dem Grund), dunkle Schrift wird hell,
// Farben (Blau, Grün, Warnung) behalten ihren Farbton. Grundton: das Tintenblau der App (#1d2433).
function darkify() {
  const parse = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const hsl = ({ r, g, b }) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return { h, s, l };
  };
  const lum = ({ r, g, b }) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const out = (h, s, l, a) => `hsla(${h.toFixed(0)}, ${(s * 100).toFixed(0)}%, ${(l * 100).toFixed(1)}%, ${a})`;
  const NAVY = 226;
  // Buntheit als Abstand max−min (HSL-Sättigung übertreibt bei sehr hellen Tönen: Papierbeige wäre sonst „bunt“).
  const chroma = ({ r, g, b }) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  const bgMap = (c) => {
    const L = lum(c), { h } = hsl(c), C = chroma(c);
    if (L < 0.3) return null; // schon dunkel (zweiter Durchlauf) oder bewusst dunkel
    if (C > 0.35 && L < 0.75) return null; // kräftige Farbflächen (Blau-Knopf) bleiben
    if (C > 0.07) return out(h, 0.3, 0.15, c.a); // zarte Farbflächen (Hinweise) → dunkle Tönung
    const t = Math.max(0, Math.min(1, (L - 0.84) / 0.16));
    const l = L >= 0.84 ? 0.055 + Math.pow(t, 2.2) * 0.105 : 0.17 + (0.84 - L) * 0.2;
    return out(NAVY, 0.26, l, c.a);
  };
  const fgMap = (c) => {
    const L = lum(c), { h, s } = hsl(c), C = chroma(c);
    if (L > 0.6) return null; // helle Schrift (auf Blau) bleibt
    if (C > 0.25) return out(h, Math.min(1, s + 0.1), 0.72, c.a); // farbige Schrift aufhellen
    return out(NAVY, 0.18, L < 0.2 ? 0.92 : 0.70, c.a); // Tinte → fast weiß, Grau → hellgrau
  };
  const lineMap = (c) => {
    const L = lum(c), C = chroma(c);
    if (L < 0.3) return null;
    if (C > 0.35 && L < 0.75) return null;
    return out(NAVY, 0.2, L > 0.8 ? 0.2 : 0.27, c.a);
  };
  document.documentElement.style.setProperty('color-scheme', 'dark');
  for (const el of [document.documentElement, document.body, ...document.body.querySelectorAll('*')]) {
    if (el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg') continue;
    if (el.closest('.zack, [data-friend], .zack-companion')) continue;
    const cs = getComputedStyle(el);
    const set = (p, v) => v && el.style.setProperty(p, v, 'important');
    const swatch = el.closest('.swatches');
    const bg = parse(cs.backgroundColor);
    if (bg && bg.a > 0.01 && !swatch) set('background-color', bgMap(bg));
    if (cs.backgroundImage && cs.backgroundImage.includes('gradient')) el.style.setProperty('background-image', 'none', 'important');
    const fg = parse(cs.color);
    if (fg) set('color', fgMap(fg));
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const w = parseFloat(cs[`border-${side}-width`] || cs.getPropertyValue(`border-${side}-width`));
      if (w > 0) { const bc = parse(cs.getPropertyValue(`border-${side}-color`)); if (bc) set(`border-${side}-color`, lineMap(bc)); }
    }
    if (cs.boxShadow && cs.boxShadow !== 'none') el.style.setProperty('box-shadow', '0 1px 0 rgba(255,255,255,0.03), 0 8px 24px rgba(0,0,0,0.35)', 'important');
    if (cs.backdropFilter && cs.backdropFilter !== 'none') el.style.setProperty('backdrop-filter', 'none', 'important');
  }
}

const srv = await startServer(4319);
const browser = await chromium.launch();
const log = (...a) => console.log(...a);
const quiet = async (context) => {
  await context.addInitScript(() => {
    try {
      localStorage.setItem('handschrift.zack', 'off');
      localStorage.setItem('handschrift.zackIntro', '1');
      localStorage.setItem('handschrift.tourDone', '1');
    } catch (_) {}
  });
};
const hideBanners = (page) => page.addStyleTag({ content: '#offline-banner,[data-state="offline"],.toast,#update-banner,.zack-companion,[data-friend]{display:none!important}' });

async function shoot(page, name, { dark = false, clip, el } = {}) {
  if (dark) await page.evaluate(darkify);
  await page.waitForTimeout(250);
  const path = `${OUT}/${name}_${dark ? 'dark' : 'light'}.png`;
  if (el) await (await page.$(el)).screenshot({ path });
  else await page.screenshot({ path, clip });
  log('shot', name, dark ? 'dark' : 'light');
}

const ONLY = process.argv[2] || '';
const NOTES = JSON.parse(readFileSync(`${S}/capture/notizen-texte.json`, 'utf8'));

try {
  // ---------- Startseite auf dem Handy (abgemeldet) ----------
  for (const dark of ONLY ? [] : [false, true]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: 'de-DE' });
    await quiet(context);
    const page = await context.newPage();
    await page.goto(srv.base);
    await page.waitForTimeout(1500);
    await hideBanners(page);
    await shoot(page, 'phone_landing', { dark });
    await context.close();
  }

  // ---------- App auf dem Handy und dem iPad: Schreiben (hell + dunkel mit dunklem Papier) ----------
  for (const dev of ONLY ? [] : [{ n: 'phone', w: 390, h: 844, dpr: 3 }, { n: 'ipad', w: 820, h: 1180, dpr: 2 }]) {
    for (const dark of [false, true]) {
      const { context: c2, page } = await openApp(browser, srv.base, { width: dev.w, height: dev.h, dpr: dev.dpr, font: FONT, settings: { paper: 'liniert', messiness: 35, size: 115, slant: 0, seed: 3 } });
      await hideBanners(page);
      await page.click('[data-tab="write"]');
      await setText(page, '#text', TEXT);
      if (dark) { await page.click('#set-paper-color button[data-v="dunkel"]'); }
      await page.waitForTimeout(900);
      await shoot(page, `${dev.n}_write`, { dark });
      if (dev.n === 'ipad') {
        await shoot(page, 'page_write', { dark, el: '#tab-write #pages > *' });
        if (!dark) await shoot(page, 'export_bar', { el: '#tab-write .preview-bar' });
        // Mindmap (bunt)
        await page.click('[data-tab="mindmap"]');
        await page.waitForTimeout(400);
        await setText(page, '#tab-mindmap textarea', MIND);
        if (!(await page.isChecked('#mindmap-color'))) await page.check('#mindmap-color');
        await page.waitForTimeout(900);
        await shoot(page, 'ipad_mindmap', { dark });
        await shoot(page, 'page_mindmap', { dark, el: '#tab-mindmap .pages > *' });
        // Zeitstrahl (Beispiel der App, bunt)
        await page.click('[data-tab="timeline"]');
        await page.waitForTimeout(400);
        await page.click('#tab-timeline button:has-text("Beispiel")');
        if (!(await page.isChecked('#timeline-color'))) await page.check('#timeline-color');
        await page.waitForTimeout(1000);
        await shoot(page, 'ipad_timeline', { dark });
        await shoot(page, 'page_timeline', { dark, el: '#tab-timeline .pages > *' });
      }
      await c2.close();
    }
  }

  // ---------- Notizen-Modus, wie er HEUTE aussieht (einfarbig): dieselben Texte wie die neuen Designs ----------
  {
    const { context: c3, page } = await openApp(browser, srv.base, { width: 820, height: 1180, dpr: 2, font: FONT, settings: { paper: 'punkte', messiness: 35, size: 100, slant: 0, seed: 3 } });
    await hideBanners(page);
    await page.click('[data-tab="write"]');
    await page.click('#set-writemode button[data-v="notes"]');
    await page.selectOption('#set-format', 'a5');
    for (const [name, n] of Object.entries(NOTES)) {
      if (name.startsWith('_')) continue;
      await page.selectOption('#set-paper', n.paper);
      await setText(page, '#text', n.markup);
      await page.waitForTimeout(900);
      await shoot(page, `notizen_heute_${name}`, { el: '#tab-write #pages > *' });
      if (name === 'pastell') await shoot(page, 'ipad_notizen_heute');
    }
    await c3.close();
  }
} finally {
  await browser.close();
  srv.proc.kill();
}
