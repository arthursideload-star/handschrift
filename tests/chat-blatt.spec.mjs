// Browser-Test: Arbeitsblatt im Chat. Spielt ChatGPT und Claude nach: Blatt schicken, Karte füllt aus, „KI“ schaut sich das
// Ergebnis an und verbessert, von Hand ändern, sichern, Handy.
//   node tests/chat-blatt.spec.mjs [Ordner für Bilder]   (startet den Dev-Server selbst auf Port 4297)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './server.mjs';
import { readStrokes } from '../js/goodnotes.js';
import { packGlyphs } from '../js/schriftformat.js';
import { buildFont } from './bots/lib/glyphs.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = Number(process.env.PORT || 4297), BASE = `http://localhost:${PORT}/`, SHOTS = process.argv[2];
const FOTOS = mkdtempSync(join(tmpdir(), 'chat-blatt-')); // Dateispeicher von ChatGPT für Bilder
await startServer(PORT, { FAKE_BILDER: FOTOS });
const browser = await chromium.launch();
let failed = 0;
// Regel aus der MCP-Apps-Spezifikation mit unserer Adresse in connectDomains und resourceDomains; ohne WASM und ohne Worker
const STRICT = `default-src 'none'; script-src 'self' 'unsafe-inline' ${BASE}; style-src 'self' 'unsafe-inline' ${BASE}; img-src 'self' data: ${BASE}; font-src 'self' ${BASE}; connect-src 'self' ${BASE}`;
// So viel erlaubt ChatGPT zusätzlich
const OPENAI = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline' 'unsafe-eval' blob: ${BASE}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' ${BASE}; img-src 'self' data: blob: ${BASE}; font-src 'self' data: ${BASE}; connect-src 'self' blob: data: ${BASE}`;

const font = { ...buildFont({ variants: 2 }) };
const made = await (await fetch(`${BASE}api/chat`, { method: 'PUT', headers: { authorization: 'Bearer fake', 'content-type': 'application/json', origin: BASE.slice(0, -1) }, body: JSON.stringify({ font: { g: packGlyphs(font.glyphs), s: 'print', p: { type: 'ballpoint', color: '#1f2f6b', width: 0.4 } } }) })).json();
assert.match(made.code || '', /^[\w-]{22}$/, 'Schrift angelegt');
const PATH = `mcp/${made.code}`;
const rpc = async (method, params, path = PATH, agent = 'test') => (await (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': agent }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
const call = (name, args, path, agent) => rpc('tools/call', { name, arguments: args }, path, agent);
const GPT = 'openai-mcp/1.0.0';
const answers = (name) => readFileSync(new URL(`./arbeitsblatt-real/answers/${name}.txt`, import.meta.url), 'utf8');
const fileOf = (name) => ({ download_url: `https://files.oaiusercontent.com/blatt/${name}`, file_id: 'file_1', mime_type: 'application/pdf', file_name: `${name}.pdf` });

async function chat({ name = 'de-06-artikel', file = true, openai = false, phone = 0, width = 700, locale = 'de-DE', caps = {}, result: given = null, args: own = null, more = '', ua }) {
  const max = phone ? phone - 210 : 0;
  const args = own || { answers: answers(name), ...(file ? { worksheets: [fileOf(name)] } : {}) };
  const t = (await rpc('tools/list')).tools.find((x) => x.name === 'fill_worksheet');
  const html = (await rpc('resources/read', { uri: t._meta.ui.resourceUri })).contents[0].text;
  const result = given || (await call('fill_worksheet', args, undefined, openai ? GPT : undefined));
  const ctx = await browser.newContext({ viewport: { width: width + (phone ? 20 : 40), height: phone || 1300 }, deviceScaleFactor: 2, locale, hasTouch: !!phone, isMobile: !!phone, ...(ua ? { userAgent: ua } : {}) });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => (m.type() === 'error' ? p.errors.push(m.text()) : process.env.LOG && console.log('   ', m.text())));
  const fake = `<script>window.openai=${JSON.stringify({ toolOutput: result.structuredContent, toolInput: args, locale })};window.ups=[];Object.assign(openai,{uploadFile:async f=>{ups.push(f.size);return{fileId:'sediment://file_'+ups.length}},setWidgetState:async s=>{parent.postMessage({state:s},'*')},sendFollowUpMessage:async m=>{parent.postMessage({follow:m},'*')},openExternal:async o=>{parent.postMessage({method:'ui/open-link',params:{url:o.href}},'*')}});${more}</script>`;
  await p.route('http://chat.test/**', (r) => r.fulfill(r.request().url().endsWith('/blatt')
    ? { contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': openai ? OPENAI : STRICT }, body: openai ? html.replace('<script>', () => `${fake}<script>`) : html }
    : { contentType: 'text/html; charset=utf-8', body: phone
      ? `<meta name="viewport" content="width=device-width"><body style="margin:0"><div style="height:100px;background:#ddd"></div><div id="chat" style="height:${max}px;overflow-y:auto"><div style="height:400px;background:#dfe">Prompt</div><iframe id="f" sandbox="allow-scripts" style="display:block;border:0;width:${width}px;margin:0 10px;height:60px"></iframe><div style="height:900px">Antwort</div></div><div style="height:110px;background:#ddd"></div>`
      : `<body style="margin:20px;background:#fff"><iframe id="f" sandbox="allow-scripts" style="border:0;width:${width}px;height:60px"></iframe>` }));
  // Der Test-Chat ist kein https: Chromium ließe ihn sonst nicht an localhost
  await p.route(`${BASE}**`, async (r) => {
    try {
      await r.fulfill({ response: await r.fetch({ timeout: 60_000 }) });
    } catch (_) {
      await r.abort().catch(() => {});
    }
  });
  await p.goto('http://chat.test/');
  await p.exposeFunction('werkzeug', (params) => rpc('tools/call', params));
  await p.evaluate(({ result, args, locale, openai, caps, max }) => {
    window.got = [];
    const f = document.getElementById('f');
    addEventListener('message', (e) => {
      if (e.source !== f.contentWindow) return;
      const m = e.data;
      got.push(m);
      if (m.method === 'ui/notifications/size-changed') f.style.height = `${max ? Math.min(max, m.params.height) : m.params.height}px`;
      if (openai) return;
      const send = (x) => f.contentWindow.postMessage({ jsonrpc: '2.0', ...x }, '*');
      if (m.method === 'ui/initialize') send({ id: m.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: { openLinks: {}, ...caps }, hostContext: { theme: 'light', locale, ...(max ? { containerDimensions: { maxHeight: max } } : {}) } } });
      if (m.method === 'ui/notifications/initialized') {
        send({ method: 'ui/notifications/tool-input', params: { arguments: args } });
        send({ method: 'ui/notifications/tool-result', params: result });
      }
      if (m.method === 'tools/call') window.werkzeug(m.params).then((r) => send({ id: m.id, result: r }));
      if (['ui/download-file', 'ui/open-link', 'ui/message'].includes(m.method)) send({ id: m.id, result: {} });
    });
    f.src = '/blatt';
  }, { result, args, locale, openai, caps, max });
  const f = p.frameLocator('#f');
  return { p, f, result, id: result.structuredContent.sheet_id, ready: () => f.locator('#blatt').waitFor({ state: 'visible', timeout: 25_000 }) };
}
const inkAt = (f) => f.locator('#blatt').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 2]) | 0; return h; });
/** Erste Seite eines PDFs als Foto */
async function photo(name) {
  const p = await browser.newPage();
  await p.goto(`${BASE}impressum.html`);
  const data = await p.evaluate(async (path) => {
    const { loadWorksheet } = await import('/js/pdfimport.js');
    const s = await loadWorksheet(new File([await (await fetch(path)).blob()], 'x.pdf', { type: 'application/pdf' }));
    return s.pages[0].canvas.toDataURL('image/jpeg', 0.9);
  }, `/tests/arbeitsblatt-real/pdfs/${name}.pdf`);
  await p.context().close();
  return { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data.split(',')[1], 'base64') };
}

/** Screenshot vom iPhone: Statusleiste, dunkler Rand, darin das Blatt */
async function screenshot(name, to) {
  const { buffer } = await photo(name), p = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });
  await p.setContent(`<body style="margin:0;background:#1c1c1e;height:852px;font:600 16px system-ui;color:#fff"><div style="display:flex;justify-content:space-between;padding:16px 28px"><span>21:47</span><span>5G 82 %</span></div><div style="padding:8px 16px 60px">‹ Dateien</div><img style="width:393px;display:block" src="data:image/jpeg;base64,${buffer.toString('base64')}"></body>`);
  await p.locator('img').evaluate((i) => i.decode());
  writeFileSync(join(FOTOS, to), await p.screenshot());
  await p.context().close();
  return { download_url: `https://files.oaiusercontent.com/foto/${to}`, file_id: `file_${to.replace(/\W/g, '')}`, mime_type: 'image/png', file_name: to };
}
const count = (list) => (list.match(/«/g) || []).length;
/** Zwei Blätter, beide mit Aufgabe 1: Antworten mit den Trennzeilen aus der Beschreibung des Werkzeugs */
const ZWEI = ['de-06-artikel', 'de-07-praesens'];
const zwei = () => ZWEI.map((n, i) => `=== ${i + 1}: Blatt ===\n${answers(n)}`).join('\n\n');

async function check(name, fn) {
  try {
    const p = await fn();
    assert.deepEqual(p?.errors || [], []);
    if (SHOTS && p) await p.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}.png` });
    await p?.context().close();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '\n ', String(e.message).split('\n').slice(0, 8).join('\n  '));
  }
}
const jpg = (r, n) => SHOTS && r.content.filter((c) => c.type === 'image').forEach((c, i) => writeFileSync(`${SHOTS}/${n}-${i + 1}.jpg`, Buffer.from(c.data, 'base64')));

const alle = [
  ['ChatGPT: zwei Screenshots auf einmal, jedes Blatt bekommt seine Antworten', async () => {
    const worksheets = [await screenshot(ZWEI[0], 'eins.png'), await screenshot(ZWEI[1], 'zwei.png')];
    const { p, f, result, id } = await chat({ openai: true, args: { answers: zwei(), worksheets } });
    assert.equal(result.structuredContent.status, 'filling', result.content[0].text);
    await f.locator('#blatt').waitFor({ state: 'visible', timeout: 150_000 });
    const r = await call('check_worksheet', { sheet_id: id });
    jpg(r, 'zwei');
    const list = r.content[0].text;
    if (SHOTS) writeFileSync(`${SHOTS}/zwei.txt`, list);
    assert.equal(r.content.filter((c) => c.type === 'image').length, 2, 'beide Seiten im Prüfbild');
    assert.match(list, /Worksheet 1 = page 1, Worksheet 2 = page 2/);
    const [eins, two] = list.split(/^Page 2:$/m);
    console.log('   Antworten auf den Blättern:', count(eins), count(two), '· auffällig:', (list.match(/!!/g) || []).length);
    assert.ok(count(eins) >= 12 && count(two) >= 8, list.slice(0, 3000));
    // Statusleiste und schwarze Ränder gehören nicht auf das fertige Blatt
    const form = await f.locator('#blatt').evaluate((c) => c.height / c.width);
    assert.ok(form < 1.5, `Seitenverhältnis ${form}`);
    await f.locator('#vor').click();
    return p;
  }],
  ['ChatGPT schickt nur die Kennung der Datei: die Karte holt sie selbst', async () => {
    const { p, f, result, id, ready } = await chat({ openai: true, args: { answers: answers(ZWEI[0]), worksheets: ['file_abc123'] }, more: `openai.getFileDownloadUrl=async o=>({downloadUrl:o.fileId==='file_abc123'?'https://files.oaiusercontent.com/blatt/${ZWEI[0]}':''});` });
    assert.equal(result.structuredContent.status, 'filling');
    await ready();
    assert.ok(count((await call('check_worksheet', { sheet_id: id })).content[0].text) >= 12);
    return p;
  }],
  ['iPhone, Bild kommt nicht an: auf der Website auswählen (verkehrte Reihenfolge), die Karte im Chat holt es sich', async () => {
    const args = { answers: zwei() };
    const first = await call('fill_worksheet', args, undefined, GPT);
    assert.match(first.content[0].text, /exactly one more time/);
    const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
    const { p, f, result, id, ready } = await chat({ openai: true, args, phone: 844, width: 370, ua: iPhone });
    assert.equal(result.structuredContent.status, 'needs_file');
    assert.doesNotMatch(result.content[0].text, /one more time/);
    assert.match(result.content[0].text, new RegExp(`${BASE}blatt#${id}`));
    await f.locator('#knopf', { hasText: 'Auf der Website auswählen' }).click();
    assert.equal(await f.locator('#datei').count(), 0, 'keine tote Dateiauswahl');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/iphone-ohne-bild.png` });
    const url = await p.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url);
    const web = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'de-DE' })).newPage();
    const bad = [];
    web.on('pageerror', (e) => bad.push(e.message));
    await web.goto(url);
    await web.locator('#knopf', { hasText: 'Blatt auswählen' }).waitFor();
    if (SHOTS) await web.screenshot({ path: `${SHOTS}/blatt-seite-1.png` });
    await web.locator('#datei').setInputFiles([1, 0].map((i) => `tests/arbeitsblatt-real/pdfs/${ZWEI[i]}.pdf`));
    await web.locator('#blatt').waitFor({ state: 'visible', timeout: 30_000 });
    await ready();
    await p.waitForFunction(() => got.some((m) => m.follow), null, { timeout: 25_000 });
    const list = (await call('check_worksheet', { sheet_id: id })).content[0].text;
    assert.match(list, /Wie «heißt» du/);
    assert.match(list, /«Der» Freund/);
    await web.waitForTimeout(2800);
    if (SHOTS) await web.screenshot({ path: `${SHOTS}/blatt-seite-2.png`, fullPage: true });
    await web.locator('[data-art=pdf]').click();
    await web.waitForURL(/\/datei#blatt=/, { timeout: 25_000 });
    assert.deepEqual(bad, []);
    await web.context().close();
    return p;
  }],
  ['Alte Verbindung ohne fill_worksheet: der Link im Ergebnis füllt das Blatt aus', async () => {
    const shot = await screenshot(ZWEI[0], 'alt.png');
    const r = await call('write_in_handwriting', { text: `# Lösung\n${answers(ZWEI[0])}`, images: [shot] }, undefined, GPT);
    const link = r.content.map((c) => c.text).join('\n').match(/http\S+\/blatt#[\w-]{22}/)?.[0];
    assert.ok(link, JSON.stringify(r.content));
    const p = await (await browser.newContext({ viewport: { width: 900, height: 1200 }, locale: 'de-DE' })).newPage();
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(e.message));
    await p.goto(link);
    await p.locator('#blatt').waitFor({ state: 'visible', timeout: 90_000 });
    const list = (await call('check_worksheet', { sheet_id: link.slice(-22) })).content[0].text;
    assert.ok(count(list) >= 12, list.slice(0, 2000));
    const plain = await call('write_in_handwriting', { text: '# Vulkane\n- Magma steigt auf' }, undefined, GPT);
    assert.ok(!plain.content.some((c) => /blatt#/.test(c.text)), 'normale Texte ohne Hinweis');
    return p;
  }],
  ['ChatGPT: ausfüllen, ansehen, verbessern', async () => {
    const { p, f, result, id, ready } = await chat({ openai: true });
    assert.equal(result.structuredContent.status, 'filling');
    assert.match(result.content[0].text, /check_worksheet/);
    const seen = call('check_worksheet', { sheet_id: id }); // die KI fragt sofort, die Karte braucht noch
    await ready();
    const r = await seen;
    jpg(r, 'pruefbild');
    assert.ok(r.content.some((c) => c.type === 'image' && c.data.length > 20_000), 'Bild');
    const list = r.content[0].text;
    if (SHOTS) writeFileSync(`${SHOTS}/liste.txt`, list);
    const [a, b] = [...list.matchAll(/^(\d+)\. .*«([^»]+)»/gm)];
    assert.ok(a && b, list.slice(0, 600));
    await p.waitForTimeout(2800);
    const before = await inkAt(f);
    // zwei Stellen vertauschen, eine löschen; Bild nicht gesehen → die Karte schickt es in den Chat
    const c = await call('correct_worksheet', { sheet_id: id, picture_code: '', fixes: [{ place: Number(a[1]), text: 'Quatsch' }, { place: Number(b[1]), text: '' }] });
    assert.match(c.content[0].text, /Quatsch/);
    assert.match(c.content[0].text, /could not see the picture/);
    assert.notEqual(await inkAt(f), before);
    await p.waitForFunction(() => got.some((m) => m.follow), null, { timeout: 25_000 });
    const g = await p.evaluate(() => ({ s: got.find((m) => m.state)?.state, f: got.find((m) => m.follow).follow }));
    assert.match(g.s.imageIds[0], /^sediment:/);
    assert.match(g.f.prompt, /ausgefüllt/);
    await p.waitForTimeout(500);
    const again = await call('check_worksheet', { sheet_id: id });
    assert.match(again.content[0].text, /Quatsch/);
    const end = await call('correct_worksheet', { sheet_id: id, picture_code: '', fixes: [] });
    assert.match(end.content[0].text, /finished/, 'fragt nicht noch einmal nach dem Bild');
    return p;
  }],
  ['Claude: Blatt auswählen, dann ruft die Karte zum Prüfen', async () => {
    const { p, f, result, id, ready } = await chat({ file: false, caps: { downloadFile: {} } });
    assert.equal(result.structuredContent.status, 'needs_file');
    await f.locator('#knopf', { hasText: 'Blatt auswählen' }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/claude-waehlen.png` });
    await f.locator('#datei').setInputFiles('tests/arbeitsblatt-real/pdfs/de-06-artikel.pdf');
    await ready();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/message'), null, { timeout: 25_000 });
    const r = await call('check_worksheet', { sheet_id: id });
    assert.ok(r.content.some((c) => c.type === 'image'));
    await f.locator('[data-art=pdf]').click();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/download-file'), null, { timeout: 25_000 });
    const [uri, blob] = await p.evaluate(() => { const x = got.find((m) => m.method === 'ui/download-file').params.contents[0].resource; return [x.uri, x.blob.slice(0, 4)]; });
    assert.equal(uri, 'file:///de-06-artikel.pdf');
    assert.equal(blob, 'JVBE');
    p.errors = p.errors.filter((e) => !/Content Security Policy/.test(e)); // Worker verboten: pdf.js rechnet ohne
    return p;
  }],
  ['Von Hand: ändern, verschieben, löschen, neu; bleibt beim erneuten Öffnen', async () => {
    const { p, f, result, id, ready } = await chat({ openai: true });
    await ready();
    const r = await call('check_worksheet', { sheet_id: id });
    const n = (r.content[0].text.match(/«/g) || []).length;
    await p.waitForTimeout(2800);
    await f.locator('#blatt').focus();
    await p.keyboard.press('Enter');
    await f.locator('#griff').waitFor();
    const box = await f.locator('#griff').boundingBox();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/auswahl.png` });
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 30, { steps: 5 });
    await p.mouse.up();
    const moved = await f.locator('#griff').boundingBox();
    assert.ok(Math.abs(moved.x - box.x - 40) < 6 && Math.abs(moved.y - box.y - 30) < 6, `verschoben um ${moved.x - box.x}, ${moved.y - box.y}`);
    await f.locator('#wort').fill('Apfel');
    await f.locator('#plus').click();
    await f.locator('#fertig').click();
    await f.locator('#griff').waitFor({ state: 'hidden' });
    // freie Stelle oben rechts im Rand
    const s = await f.locator('#blatt').boundingBox();
    await f.locator('#blatt').click({ position: { x: s.width * 0.7, y: s.height * 0.965 } });
    await f.locator('#wort').fill('Hallo');
    await f.locator('#fertig').click();
    const { content } = await (await p.waitForTimeout(4000), call('check_worksheet', { sheet_id: id }));
    assert.match(content[0].text, /«Apfel»/);
    assert.match(content[0].text, /«Hallo»/);
    assert.equal((content[0].text.match(/«/g) || []).length, n + 1);
    const ink = await inkAt(f);
    await p.context().close();
    const two = await chat({ openai: true, result });
    await two.ready();
    await two.p.waitForTimeout(2800);
    assert.equal(await inkAt(two.f), ink, 'sieht wieder genauso aus');
    await two.f.locator('#blatt').focus();
    await two.p.keyboard.press('Enter');
    await two.f.locator('#weg').click();
    await two.f.locator('#pruefen').click();
    await two.p.waitForFunction(() => got.some((m) => m.follow), null, { timeout: 25_000 });
    assert.ok((((await call('check_worksheet', { sheet_id: id })).content[0].text.match(/«/g)) || []).length === n);
    return two.p;
  }],
  ['ChatGPT: sichern über den Browser', async () => {
    const { p, f, ready } = await chat({ openai: true });
    await ready();
    for (const art of ['goodnotes', 'pdf', 'png']) {
      await p.evaluate(() => (window.got = []));
      await f.locator(`[data-art=${art}]`).click();
      await p.waitForFunction(() => got.some((m) => m.method === 'ui/open-link'), null, { timeout: 25_000 });
      const other = await browser.newContext({ locale: 'de-DE', acceptDownloads: true });
      const d = await other.newPage();
      const wait = d.waitForEvent('download', { timeout: 15_000 });
      await d.goto(await p.evaluate(() => got.find((m) => m.method === 'ui/open-link').params.url));
      const file = await wait;
      assert.match(file.suggestedFilename(), new RegExp(`^de-06-artikel.*\\.${art}$`));
      const bytes = readFileSync(await file.path());
      assert.equal(bytes.subarray(0, 4).toString('latin1'), { goodnotes: 'PK\x03\x04', pdf: '%PDF', png: '\x89PNG' }[art]);
      if (art === 'goodnotes') assert.ok((await readStrokes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)))[0].strokes.length > 10, 'radierbare Tinte');
      if (SHOTS) await d.screenshot({ path: `${SHOTS}/datei-${art}.png` });
      await other.close();
    }
    return p;
  }],
  ...[['', 844, 370], [' klein', 667, 355]].map(([name, phone, width]) => [`Handy${name}: Wischen bewegt den Chat, Tippen wählt aus`, async () => {
    const { p, f, ready } = await chat({ openai: true, phone, width });
    await ready();
    await p.waitForTimeout(2800);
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
    for (const tab of ['sichern', 'schrift']) {
      await f.locator(`#reiter [data-tab=${tab}]`).click();
      await p.waitForTimeout(200);
      const { height, over } = await f.locator('body').evaluate((b) => ({ height: innerHeight, over: b.offsetHeight - innerHeight }));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/handy${name.trim()}-${tab}.png` });
      assert.ok(over <= 1 && height < phone - 210, `${tab}: Karte ${height}, ${over} zu viel, Platz ${phone - 210}`);
      await p.evaluate(() => (document.getElementById('chat').scrollTop = 390));
      assert.ok((await swipe(300, -120)) > 60, `${tab}: hoch`);
      assert.ok((await swipe(300, 120)) < -60, `${tab}: zurück`);
    }
    await f.locator('#blatt').focus();
    await p.keyboard.press('Enter');
    await f.locator('#griff').waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/handy${name.trim()}-auswahl.png` });
    const a = await f.locator('#griff').evaluate((g) => g.style.top);
    const b = await f.locator('#griff').boundingBox();
    const drag = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: b.x + b.width / 2, y }] });
    const before = await top();
    await drag('touchStart', b.y + b.height / 2);
    for (let i = 1; i <= 6; i++) await drag('touchMove', b.y + b.height / 2 + 5 * i);
    await drag('touchEnd');
    await p.waitForTimeout(250);
    assert.equal(await top(), before, 'beim Verschieben scrollt nichts');
    assert.notEqual(await f.locator('#griff').evaluate((g) => g.style.top), a);
    await f.locator('#fertig').click();
    await f.locator('#vor').click();
    assert.match(await f.locator('#nr').textContent(), /^\d+ von/);
    return p;
  }]),
  ['Foto in ChatGPT: Text wird gelesen', async () => {
    const { p, f, id, ready } = await chat({ openai: true, file: false });
    await f.locator('#datei').setInputFiles(await photo('de-06-artikel'));
    await f.locator('#blatt').waitFor({ state: 'visible', timeout: 60_000 });
    await ready();
    await p.waitForFunction(() => got.some((m) => m.follow), null, { timeout: 25_000 });
    const list = (await call('check_worksheet', { sheet_id: id })).content[0].text;
    assert.ok((list.match(/«/g) || []).length >= 12, list.slice(400, 1500));
    assert.equal(await p.frames()[1].evaluate(() => window.openai.toolInput.answers.length > 0), true);
    return p;
  }],
  ['Foto, wo der Chat die Texterkennung verbietet: die KI setzt die Antworten selbst', async () => {
    const { p, f, id } = await chat({ file: false });
    await f.locator('#datei').setInputFiles(await photo('de-06-artikel'));
    await f.locator('#blatt').waitFor({ state: 'visible', timeout: 60_000 });
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/message'), null, { timeout: 25_000 });
    const list = (await call('check_worksheet', { sheet_id: id })).content;
    if (SHOTS) (writeFileSync(`${SHOTS}/ohne-text.txt`, list[0].text), jpg({ content: list }, 'ohne-text'));
    assert.match(list[0].text, /could not be read/);
    assert.match(await f.locator('#tipp').textContent(), /nicht lesen/);
    const c = await call('correct_worksheet', { sheet_id: id, picture_code: 'x', fixes: [{ text: 'Der', page: 1, x: 20, y: 38 }] });
    assert.match(c.content[0].text, /«Der»/);
    p.errors = p.errors.filter((e) => !/Content Security Policy/.test(e));
    return p;
  }],
  ['Nach einer Stunde: Blatt neu wählen, Antworten sind noch im Chat', async () => {
    const old = await call('fill_worksheet', { answers: 'x' });
    old.structuredContent.sheet_id = 'A'.repeat(22);
    const { p, f, ready } = await chat({ result: old, caps: { downloadFile: {} } });
    await f.locator('#warten', { hasText: 'gelöscht' }).waitFor();
    await f.locator('#datei').setInputFiles('tests/arbeitsblatt-real/pdfs/de-06-artikel.pdf');
    await ready();
    await f.locator('[data-art=png]').click();
    await p.waitForFunction(() => got.some((m) => m.method === 'ui/download-file'), null, { timeout: 25_000 });
    p.errors = p.errors.filter((e) => !/Content Security Policy|404/.test(e));
    return p;
  }],
  ['Nur Beispielschrift: nichts ausfüllen, sagen warum', async () => {
    const r = await call('fill_worksheet', { answers: '1. a', worksheet: fileOf('de-06-artikel') }, 'mcp');
    assert.equal(r.structuredContent.status, 'not_filled');
    assert.match(r.content[0].text, /personal address/);
    const { p, f } = await chat({ result: r });
    await f.locator('#knopf', { hasText: 'Auf der Website öffnen' }).waitFor();
    return p;
  }],
];
// höchstens vier Karten gleichzeitig: jede liest ein Blatt, zwei davon mit Texterkennung
const offen = alle.filter(([name]) => !process.env.NUR || name.includes(process.env.NUR));
await Promise.all(Array.from({ length: 4 }, async () => {
  while (offen.length) await check(...offen.shift());
}));
await browser.close();
console.log(failed ? `${failed} fehlgeschlagen` : 'alles ok');
process.exit(failed ? 1 : 0);
