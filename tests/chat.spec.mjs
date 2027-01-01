// Browser-Test: Handschrift im Chat. Spielt einen Chat nach (abgeschottetes iframe mit der strengen Regel aus der
// MCP-Apps-Spezifikation) und prüft den Dialog „Mit ChatGPT verbinden“ in der App.
//   node tests/chat.spec.mjs [Ordner für Bilder]   (startet den Dev-Server selbst auf Port 4296)
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readStrokes } from '../js/goodnotes.js';
import { signedIn } from './login-helper.mjs';
import { buildFont } from './bots/lib/glyphs.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4296), BASE = `http://localhost:${PORT}/`, SHOTS = process.argv[2];
const srv = await startServer(PORT, { FAKE_BILDER: '1' });
const browser = await chromium.launch();
let failed = 0;
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'";
const rpc = async (path, method, params) => (await (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;

// So verpackt ChatGPT das Ergebnis in window.openai.toolResponseMetadata (developers.openai.com/plugins/reference)
const envelope = (r) => ({ status: 'completed', call_tool_result: { content: r.content, structuredContent: r.structuredContent }, mcp_tool_result: r });

/** Chat nachspielen: Werkzeug aufrufen, Ansicht laden, Ergebnis hineinreichen */
async function chat({ path = 'mcp', args, width = 700, locale = 'de-DE', theme = 'light', openai = false, host = '', caps = {}, net = false, ready = '#bild', phone = 0 }) {
  // phone: Bildschirmhöhe. Wie in ChatGPT: Der Chat liegt zwischen Kopf und Eingabe, eine Karte wird höchstens so hoch wie er
  const max = phone ? phone - 210 : 0;
  const tool = (await rpc(path, 'tools/list')).tools[0];
  const html = (await rpc(path, 'resources/read', { uri: tool._meta.ui.resourceUri })).contents[0].text;
  const result = await rpc(path, 'tools/call', { name: tool.name, arguments: args });
  const ctx = await browser.newContext({ viewport: { width: width + (phone ? 20 : 40), height: phone || 900 }, deviceScaleFactor: 2, locale, hasTouch: !!phone, isMobile: !!phone });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()));
  await p.route('http://chat.test/**', (r) => r.fulfill(r.request().url().endsWith('/blatt')
    ? { contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': net ? CSP.replace("connect-src 'none'", `connect-src ${BASE}`) : CSP }, body: openai ? html.replace('<script>', () => `<script>window.openai=${JSON.stringify({ toolOutput: result.structuredContent, toolResponseMetadata: host === 'spaet' ? null : envelope(result), locale })};${host === 'spaet' ? `setTimeout(()=>{window.openai.toolResponseMetadata=${JSON.stringify(envelope(result))};dispatchEvent(new CustomEvent('openai:set_globals',{detail:{}}))},250)` : ''}</script><script>`) : html }
    : phone ? { contentType: 'text/html; charset=utf-8', body: `<meta name="viewport" content="width=device-width"><body style="margin:0"><div style="height:100px;background:#ddd"></div><div id="chat" style="height:${max}px;overflow-y:auto"><div style="height:400px;background:#dfe">Prompt</div><iframe id="f" sandbox="allow-scripts" style="display:block;border:0;width:${width}px;margin:0 10px;height:60px"></iframe><div style="height:900px">Antwort</div></div><div style="height:110px;background:#ddd"></div>` }
    : { contentType: 'text/html', body: `<body style="margin:20px;background:${theme === 'dark' ? '#212121' : '#fff'}"><iframe id="f" sandbox="allow-scripts" style="border:0;width:${width}px;height:60px"></iframe>` }));
  // Der Test-Chat ist kein https: Chromium ließe ihn sonst nicht an localhost
  if (net) await p.route(`${BASE}api/chat-bild/**`, async (r) => r.fulfill({ response: await r.fetch() }));
  await p.goto('http://chat.test/');
  await p.exposeFunction('werkzeug', (params) => rpc(path, 'tools/call', params));
  await p.evaluate(({ result, locale, theme, openai, host, caps, max }) => {
    window.got = [];
    if (host === 'ohne') result = { content: result.content, structuredContent: result.structuredContent }; // Chat lässt _meta weg
    const f = document.getElementById('f');
    addEventListener('message', (e) => {
      if (e.source !== f.contentWindow) return;
      const m = e.data;
      got.push(m);
      if (openai) return; // Gastgeber ohne MCP-Apps-Nachrichten
      const send = (x) => f.contentWindow.postMessage({ jsonrpc: '2.0', ...x }, '*');
      if (m.method === 'ui/initialize') send({ id: m.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: { openLinks: {}, ...caps }, hostContext: { theme, locale, ...(max ? { containerDimensions: { maxHeight: max } } : {}) } } });
      if (m.method === 'ui/notifications/initialized') send({ method: 'ui/notifications/tool-result', params: result });
      if (m.method === 'tools/call') window.werkzeug(m.params).then((r) => send({ id: m.id, result: r }));
      if (m.method === 'ui/download-file') send({ id: m.id, result: {} });
      if (m.method === 'ui/open-link') send({ id: m.id, result: {} });
      if (m.method === 'ui/notifications/size-changed') f.style.height = `${max ? Math.min(max, m.params.height) : m.params.height}px`;
    });
    f.src = '/blatt';
  }, { result, locale, theme, openai, host, caps, max });
  const f = p.frameLocator('#f');
  await f.locator(ready).waitFor({ state: 'visible', timeout: 9000 });
  await p.waitForTimeout(150);
  return { p, f, result };
}
async function check(name, fn) {
  try {
    const p = await fn();
    assert.deepEqual(p?.errors || [], []);
    if (SHOTS && p) await p.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}.png` });
    await p?.context().close();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '\n ', String(e.message).split('\n').slice(0, 6).join('\n  '));
  }
}

const NOTES = '# Vulkane\n- Magma steigt auf, wenn der Druck groß genug ist\n- Lava heißt es erst an der Oberfläche\n\nBeispiel: $$ \\frac{1}{2} + \\sqrt{9} $$';
const PHONES = [
  ['', 844, 370, { text: `# Vulkane\n${'- Magma steigt auf, wenn der Druck groß genug ist\n'.repeat(12)}` }],
  [' klein', 667, 355, { text: `# Vulkane\n${'- Magma steigt auf, wenn der Druck groß genug ist\n'.repeat(12)}` }],
  [' Tabelle', 844, 370, { form: 'tabelle', text: `Planet | Monde\n${Array.from({ length: 24 }, (_, i) => `Planet ${i + 1} | ${i}`).join('\n')}` }],
  [' Bilder', 844, 370, { text: `# Vulkane\nMagma steigt auf.\n![Schnitt](suche: volcano cross section)\n${'Lava fließt den Hang hinab. '.repeat(20)}` }],
];
await Promise.all([
  check('Beispielschrift, Papier, Würfeln, Link', async () => {
    const { p, f, result } = await chat({ args: { text: NOTES } });
    assert.match(await f.locator('#hinweis').textContent(), /Beispielschrift/);
    const src = () => f.locator('#bild').getAttribute('src');
    const a = await src();
    await f.locator('[data-paper="kariert"]').click();
    await p.waitForTimeout(300);
    assert.notEqual(await src(), a);
    await f.locator('#oeffnen').click();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'));
    assert.equal(await p.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url), result.structuredContent.url);
    const h = await p.locator('#f').evaluate((n) => [n.clientHeight, 0]);
    assert.ok(h[0] > 200 && h[0] < 1200, `Höhe ${h[0]}`);
    return p;
  }),
  check('Handy, dunkel, Englisch', async () => {
    const { p, f } = await chat({ args: { text: 'Dear Grandma,\nthank you for the book!' }, width: 340, locale: 'en-US', theme: 'dark' });
    assert.equal(await f.locator('#neu').textContent(), 'Shuffle');
    assert.ok(await f.locator('body').evaluate((b) => b.scrollWidth <= innerWidth), 'nichts ragt hinaus');
    return p;
  }),
  ...PHONES.map(([name, phone, width, args]) => check(`Handy${name}: Wischen auf dem Blatt bewegt den Chat, alles erreichbar`, async () => {
    const { p, f } = await chat({ args, phone, width, net: true });
    if (name === ' Bilder') await f.locator('.zeile').waitFor({ state: 'attached' });
    const top = () => p.evaluate(() => document.getElementById('chat').scrollTop);
    const cdp = await p.context().newCDPSession(p);
    const swipe = async (y, d) => {
      const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x: 150, y: at }] });
      const before = await top();
      await touch('touchStart', y);
      for (let i = 1; i <= 8; i++) await touch('touchMove', y + (d * i) / 8);
      await touch('touchEnd');
      await p.waitForTimeout(350);
      return (await top()) - before;
    };
    for (const tab of ['sichern', 'schrift', 'papier', 'bilder']) {
      const button = f.locator(`#reiter [data-tab=${tab}]`);
      if (name === ' Tabelle' && tab === 'bilder') {
        assert.ok(await button.isHidden());
        continue;
      }
      await button.click();
      await p.waitForTimeout(200);
      const { height, over } = await f.locator('body').evaluate((b) => ({ height: innerHeight, over: b.offsetHeight - innerHeight }));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/handy${name.trim()}-${tab}.png` });
      assert.ok(over <= 1 && height < phone - 210, `${tab}: Karte ${height}, ${over} zu viel`);
      await p.evaluate(() => (document.getElementById('chat').scrollTop = 390));
      assert.ok((await swipe(300, -120)) > 60, `${tab}: hoch`);
      assert.ok((await swipe(300, 120)) < -60, `${tab}: zurück`);
    }
    await f.locator('#reiter [data-tab=schrift]').click();
    const src = await f.locator('#bild').getAttribute('src');
    await f.locator('#r-chaos').fill('90');
    await p.waitForTimeout(300);
    assert.notEqual(await f.locator('#bild').getAttribute('src'), src, 'Regler wirkt');
    await f.locator('#vor').click();
    assert.match(await f.locator('#nr').textContent(), /^2 von/);
    return p;
  })),
  check('Tabelle', async () => (await chat({ args: { title: 'Planeten', form: 'tabelle', text: 'Planet | Monde\nErde | 1\nMars | 2' } })).p),
  check('Mindmap', async () => (await chat({ args: { form: 'mindmap', text: 'Bäume\n- Nadelbäume\n  - Fichte\n  - Kiefer\n- Laubbäume\n  - Eiche\n  - Buche' } })).p),
  check('Zeitstrahl', async () => (await chat({ args: { form: 'zeitstrahl', text: '1789: Sturm auf die Bastille\n1791: Erste Verfassung\n1799: Napoleon' } })).p),
  check('Mehrere Seiten blättern', async () => {
    const { p, f } = await chat({ args: { text: 'Ein langer Satz, der sich oft wiederholt und Platz braucht. '.repeat(40) } });
    assert.match(await f.locator('#nr').textContent(), /^1 von \d/);
    await f.locator('#vor').click();
    assert.match(await f.locator('#nr').textContent(), /^2 von/);
    await f.locator('#bild').waitFor({ state: 'visible' });
    return p;
  }),
  check('Regler: Unordentlichkeit, Abstand, Größe, Rand', async () => {
    const { p, f } = await chat({ args: { text: NOTES } });
    const src = () => f.locator('#bild').getAttribute('src');
    for (const [k, v] of [['chaos', 90], ['zeile', 11], ['gross', 80], ['rand', 20]]) {
      const before = await src();
      await f.locator(`#r-${k}`).fill(String(v));
      await p.waitForTimeout(250);
      assert.notEqual(await src(), before, k);
    }
    assert.equal(await f.locator('#w-chaos').textContent(), '90 %');
    await f.locator('[data-art="pdf"]').click();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'));
    assert.match(await p.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url), /[#&]r=90_80_11_20(&|$)/);
    // Farbe: Knopf und eigene Farbe
    for (const pick of [() => f.locator('#farben button[data-c="#b3261e"]').click(), () => f.locator('#eigen').fill('#00aa88')]) {
      const before = await src();
      await pick();
      await p.waitForTimeout(250);
      assert.notEqual(await src(), before, 'Farbe');
    }
    assert.ok(await f.locator('#farben button[data-c="#f2f2f2"]').isHidden(), 'kein Weiß auf weißem Papier');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/farbe.png` });
    await f.locator('#standard').click();
    assert.ok(await f.locator('#standard').isHidden());
    return p;
  }),
  check('Bilder: gesucht, tauschen, größer, verschieben, eigenes, in der Datei', async () => {
    const { p, f } = await chat({ args: { text: '# Vulkane\nMagma steigt auf und sammelt sich in der Kammer.\n![Schnitt durch einen Vulkan](suche: volcano cross section)\nLava fließt.' }, net: true });
    await f.locator('.zeile').waitFor();
    await p.waitForTimeout(300);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/bild-im-chat.png` });
    const src = () => f.locator('#bild').getAttribute('src');
    for (const name of ['Anderes Bild', 'Größer', 'Nach oben']) {
      const before = await src();
      await f.getByRole('button', { name, exact: true }).click();
      await p.waitForTimeout(400);
      assert.notEqual(await src(), before, name);
    }
    for (const art of ['pdf', 'goodnotes']) {
      await p.evaluate(() => (window.got = []));
      await f.locator(`[data-art="${art}"]`).click();
      await p.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'));
      const d = await p.context().newPage();
      const wait = d.waitForEvent('download', { timeout: 9000 });
      await d.goto(await p.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url));
      const file = await wait;
      if (SHOTS) await file.saveAs(`${SHOTS}/bild.${art}`);
      const bytes = readFileSync(await file.path()).toString('latin1');
      if (art === 'pdf') assert.match(bytes, /\/DCTDecode/);
      assert.ok(bytes.length > 9000);
      await d.close();
    }
    await f.locator('#datei').setInputFiles('icon-180.png');
    await f.locator('.zeile').nth(1).waitFor();
    await f.locator('[data-art="png"]').click();
    await f.locator('#meldung', { hasText: 'eigenen Verbindung' }).waitFor(); // ohne Verbindung wird nichts hochgeladen
    await f.locator('.zeile').nth(1).getByRole('button', { name: 'Entfernen' }).click();
    assert.equal(await f.locator('.zeile').count(), 1);
    return p;
  }),
  check('Bilder auch, wenn der Chat unsere Adresse sperrt', async () => {
    const { p, f } = await chat({ args: { text: 'Oben\n![Zelle](search: plant cell)' } });
    await f.locator('.zeile').waitFor();
    p.errors = p.errors.filter((e) => !/Content Security Policy/.test(e));
    return p;
  }),
  check('ChatGPT nur mit window.openai', async () => (await chat({ args: { text: 'Hallo Welt' }, openai: true })).p),
  check('Unbekannte Adresse', async () => {
    const { p, f } = await chat({ path: 'mcp/gibtsnicht', args: { text: 'Hallo' }, ready: '#knopf' });
    assert.match(await f.locator('#warten').textContent(), /gibt es nicht mehr/);
    assert.ok(await f.locator('#bild').isHidden() && await f.locator('#blatt').isHidden(), 'keine fremde Schrift');
    await f.locator('#knopf').click();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/open-link' && m.params.url.endsWith('/?verbinden')));
    return p;
  }),
  check('App: Adresse anlegen, im Chat mit eigener Schrift, wieder löschen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2, locale: 'de-DE', permissions: ['clipboard-read', 'clipboard-write'] });
    await signedIn(ctx);
    const p = await ctx.newPage();
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(e.message));
    p.setDefaultTimeout(8000);
    await p.goto(`${BASE}impressum.html`);
    await p.evaluate(async (font) => (await import('/js/store.js')).set('font', font), buildFont({ variants: 2 }));
    await p.goto(`${BASE}?verbinden`);
    await p.waitForFunction(() => document.body.dataset.auth === 'unlocked');
    assert.ok(!p.url().includes('verbinden'));
    await p.click('[data-make]');
    await p.waitForSelector('[data-pick]');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/dialog.png` });
    // Fremde Seiten werden hier nur nachgestellt
    await ctx.route(/^https:\/\/(chatgpt\.com|claude\.ai)\//, (r) => r.fulfill({ contentType: 'text/html', body: 'Chat' }));
    const open = async (which) => {
      const [tab] = await Promise.all([ctx.waitForEvent('page'), p.click(`[data-go=${which}]`)]);
      await tab.waitForLoadState();
      const to = new URL(tab.url());
      assert.equal(await tab.evaluate(() => document.referrer), '');
      await tab.close();
      return to;
    };
    // ChatGPT: erst die Anleitung mit Bildern, dann mit einem Tipp Adresse kopieren und die Plugin-Seite öffnen
    await p.click('[data-pick]');
    assert.equal(await p.locator('.chat-anleitung > li').count(), 4);
    for (const word of ['Benutzerdefinierten MCP-Server hinzufügen', 'Server-URL', 'Keine Authentifizierung', 'Handschrift']) assert.ok((await p.textContent('.chat-anleitung')).includes(word), word);
    await p.waitForFunction(() => [...document.querySelectorAll('.chat-anleitung img')].every((i) => i.complete && i.naturalWidth === 320));
    assert.ok(await p.locator('[data-go=chatgpt]').isVisible());
    const box = await p.locator('[data-go=chatgpt]').boundingBox();
    assert.ok(box.y + box.height <= 900, 'der Knopf ist ohne Scrollen zu sehen');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/dialog-chatgpt.png` });
    const gpt = await open('chatgpt');
    assert.equal(gpt.href, 'https://chatgpt.com/plugins?no_universal_links=1');
    const url = await p.evaluate(() => navigator.clipboard.readText());
    assert.match(url, /\/mcp\/[\w-]{22}$/);
    const copyAgain = async () => {
      await p.evaluate(() => navigator.clipboard.writeText('anderes'));
      await p.click('[data-copy]');
      await p.waitForFunction((u) => navigator.clipboard.readText().then((t) => t === u), url);
    };
    await copyAgain();
    // Zurück zur Auswahl; Claude bekommt Name und Adresse gleich mit
    await p.click('[data-back]');
    const cl = await open('claude');
    assert.deepEqual([cl.origin + cl.pathname, Object.fromEntries(cl.searchParams)], ['https://claude.ai/customize/connectors', { modal: 'add-custom-connector', connectorName: 'Handschrift', connectorUrl: url }]);
    assert.match(await p.textContent('[data-steps]'), /stehen schon da/);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/dialog-claude.png` });
    await copyAgain();
    // Kopieren gesperrt: Die Adresse erscheint zum Kopieren von Hand
    await p.click('[data-pick]');
    assert.ok(await p.locator('[data-url]').isHidden());
    await p.evaluate(() => { document.execCommand = () => false; navigator.clipboard.writeText = () => Promise.reject(new Error('gesperrt')); });
    await p.click('[data-copy]');
    assert.equal(await p.locator('[data-url]').inputValue(), url);
    assert.ok(await p.locator('[data-url]').isVisible());
    const { p: c, f } = await chat({ path: url.slice(BASE.length), args: { text: 'Hallo, das ist meine eigene Schrift.' } });
    assert.doesNotMatch(await f.locator('#hinweis').textContent(), /Beispielschrift|Fehlt/);
    await c.context().close();
    // Einstellungen der Website gelten im Chat, auch wenn man sie später ändert
    await p.click('[data-close]');
    await p.evaluate(() => document.querySelector('[data-tab="write"]').click());
    const set = (id, v) => p.evaluate(([i, x]) => { const el = document.getElementById(i); el.value = x; el.dispatchEvent(new Event('input')); }, [id, v]);
    await set('set-mess', 80);
    await set('set-size', 85);
    const synced = p.waitForResponse((r) => r.url().endsWith('/api/chat') && r.request().method() === 'PUT', { timeout: 11000 });
    await p.evaluate(() => document.querySelector('#set-ink [data-v="#1c1c1e"]').click());
    assert.equal((await synced).status(), 200);
    const { p: m, f: mf } = await chat({ path: url.slice(BASE.length), args: { text: 'Hallo, das ist meine eigene Schrift.' } });
    assert.deepEqual([await mf.locator('#r-chaos').inputValue(), await mf.locator('#r-gross').inputValue(), await mf.locator('#farben [aria-pressed=true]').getAttribute('data-c')], ['80', '85', '#1c1c1e']);
    assert.ok(await mf.locator('#standard').isHidden());
    if (SHOTS) await m.screenshot({ path: `${SHOTS}/eigene.png` });
    await m.context().close();
    // Alle Wege, auf denen ein Chat das Ergebnis weitergibt, müssen bei der eigenen Schrift ankommen
    for (const way of [{ openai: true }, { openai: true, host: 'spaet' }, { host: 'ohne' }]) {
      const { p: q, f: g } = await chat({ path: url.slice(BASE.length), args: { text: 'Hallo, das ist meine eigene Schrift.' }, ...way });
      await q.waitForTimeout(700);
      assert.doesNotMatch(await g.locator('#hinweis').textContent(), /Beispielschrift/, JSON.stringify(way));
      await q.context().close();
    }
    // Knöpfe: über den Browser (ChatGPT) – die Seite /datei baut die Datei mit der eigenen Schrift, ohne Anmeldung
    const text = '# Vulkane\n- Magma steigt auf\n- Lava fließt';
    const { p: q, f: g } = await chat({ path: url.slice(BASE.length), args: { text } });
    for (const art of ['goodnotes', 'pdf', 'png']) {
      await q.evaluate(() => (window.got = []));
      await g.locator(`[data-art="${art}"]`).click();
      await q.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'));
      const link = await q.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url);
      assert.ok(!link.includes(url.split('/').pop()), 'die persönliche Adresse steht nicht im Link');
      const other = await browser.newContext({ locale: 'de-DE', acceptDownloads: true }); // anderer Browser, nicht angemeldet
      const d = await other.newPage();
      const sent = [];
      d.on('request', (r) => sent.push(r.url() + (r.url().includes('/api/') ? r.postData() || '' : '')));
      const wait = d.waitForEvent('download', { timeout: 9000 });
      await d.goto(link);
      const file = await wait;
      assert.equal(file.suggestedFilename(), `Vulkane.${art}`);
      const bytes = readFileSync(await file.path());
      assert.equal(bytes.subarray(0, 4).toString('latin1'), { goodnotes: 'PK\x03\x04', pdf: '%PDF', png: '\x89PNG' }[art]);
      if (art === 'goodnotes') assert.ok((await readStrokes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)))[0].strokes.length > 20, 'echte, radierbare Tinte');
      assert.doesNotMatch(await d.locator('#stand').textContent(), /Beispielschrift/);
      assert.ok(!sent.some((s) => /Magma/.test(s.split('#')[0])), 'der Text geht nicht an den Server');
      await other.close();
    }
    // Eigenes Bild einfügen: wird kurz abgelegt und kommt in der Datei an
    await q.evaluate(() => (window.got = []));
    await g.locator('#datei').setInputFiles('icon-180.png');
    await g.locator('.zeile').waitFor();
    await g.locator('[data-art="pdf"]').click();
    await q.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'));
    const d2 = await browser.newPage();
    const got2 = d2.waitForEvent('download', { timeout: 9000 });
    await d2.goto(await q.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url));
    assert.match(readFileSync(await (await got2).path()).toString('latin1'), /\/DCTDecode/);
    await d2.context().close();
    await q.context().close();
    // … und direkt, wenn der Chat Dateien selbst sichern kann (Claude)
    const { p: s, f: h } = await chat({ path: url.slice(BASE.length), args: { text }, caps: { downloadFile: {} } });
    for (const [art, head] of [['goodnotes', 'UEsD'], ['pdf', 'JVBE'], ['png', 'iVBO']]) {
      await s.evaluate(() => (window.got = []));
      await h.locator(`[data-art="${art}"]`).click();
      await s.waitForFunction(() => got.some((m) => m.method === 'tools/call'));
      const all = await s.evaluate(() => got.filter((m) => /download|open-link|tools/.test(m.method)).map((m) => [m.method, m.params.contents?.[0].resource.uri, m.params.contents?.[0].resource.blob.slice(0, 4), m.params.arguments?.saved]));
      assert.deepEqual(all, [['ui/download-file', `file:///Vulkane.${art}`, head, undefined], ['tools/call', undefined, undefined, art]]);
    }
    await s.context().close();
    await p.click('#account-btn');
    await p.click('#account-dialog [data-chat]');
    await p.click('[data-delete]');
    await p.waitForSelector('[data-make]');
    assert.equal((await rpc(url.slice(BASE.length), 'tools/call', { name: 'write_in_handwriting', arguments: { text: 'a' } })).structuredContent.handwriting, 'expired');
    await p.click('[data-close]');
    await p.click('#account-btn');
    await p.click('#account-dialog [data-chat]');
    await p.waitForSelector('#chat-dialog [data-make]');
    return p;
  }),
]);
await browser.close();
srv.kill();
console.log(failed ? `${failed} fehlgeschlagen` : 'alles gut');
process.exit(failed ? 1 : 0);
