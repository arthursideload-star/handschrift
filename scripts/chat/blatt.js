// Karte „Arbeitsblatt“ im Chat, nur die Hülle: Verbindung zum Chat und Laden des Programms von unserer Seite
// (js/chat-arbeitsblatt.js). So klein, weil ChatGPT und Claude sich diese Datei unter ihrer Adresse merken: Verbesserungen am
// Programm kommen damit sofort an, ohne dass die Adresse (SHEET_URI in scripts/mcp-handler.mjs) hochgezählt werden muss.
// Die Verbindung ist dieselbe wie in widget.js. Sie steht hier noch einmal, damit jene Karte unverändert bleiben kann.
const $ = (id) => document.getElementById(id);
const T = {
  de: { wait: 'Ich lade dein Blatt …', none: 'Das Blatt wurde nicht ausgefüllt.', fail: 'Das Programm ließ sich hier nicht laden.', open: 'Auf der Website öffnen', retry: 'Nochmal versuchen' },
  en: { wait: 'Loading your sheet …', none: 'The sheet was not filled in.', fail: 'The program could not be loaded here.', open: 'Open on the website', retry: 'Try again' },
};
const host = { caps: {}, most: 0, lang: 'de', input: null };
let app = null;
let started = '';

// ------------------------------------------------------------ Verbindung zum Chat
let nextId = 1;
const waiting = new Map();
const send = (msg) => parent.postMessage({ jsonrpc: '2.0', ...msg }, '*');
const request = (method, params) => new Promise((ok, no) => {
  const id = nextId++;
  waiting.set(id, { ok, no });
  send({ id, method, params });
});

let lastH = 0;
function size() {
  requestAnimationFrame(() => {
    // Passt alles hinein, gibt es in der Karte nichts zu scrollen: Wischen soll den Chat bewegen
    document.documentElement.style.overflow = document.body.offsetHeight <= innerHeight + 2 ? 'hidden' : '';
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (Math.abs(height - lastH) < 2) return;
    lastH = height;
    send({ method: 'ui/notifications/size-changed', params: { width: document.documentElement.clientWidth, height } });
    window.openai?.notifyIntrinsicHeight?.(height);
  });
}

function open(url) {
  if (window.openai?.openExternal) return window.openai.openExternal({ href: url, redirectUrl: false });
  // Antwortet der Chat gar nicht, nach 5 Sekunden selbst öffnen
  const silent = new Promise((_, no) => setTimeout(() => no(new Error('Zeit')), 5000));
  return Promise.race([request('ui/open-link', { url }), silent]).then((r) => {
    if (r?.isError) throw new Error('Link abgelehnt');
  }).catch(() => window.open(url, '_blank', 'noopener'));
}

function context(c = {}) {
  host.most = c.containerDimensions?.maxHeight || c.containerDimensions?.height || host.most;
  if (c.theme === 'dark' || c.theme === 'light') document.documentElement.dataset.theme = c.theme;
  host.lang = /^de/i.test(c.locale || window.openai?.locale || navigator.language || 'de') ? 'de' : 'en';
  document.documentElement.lang = host.lang;
  if (!started) $('warten').textContent = T[host.lang].wait;
  app?.context?.();
}

function button(label, run) {
  $('knopf').hidden = !label;
  $('knopf').textContent = label || '';
  $('knopf').onclick = run;
}

// ------------------------------------------------------------ Start
async function result(data) {
  if (!data?.url || started === (data.sheet_id || data.url)) return;
  started = data.sheet_id || data.url;
  const base = new URL(data.url).origin, t = T[host.lang];
  if (!data.sheet_id) {
    $('warten').textContent = t.none;
    button(data.handwriting === 'own' ? '' : t.open, () => open(`${base}/?verbinden`));
    return size();
  }
  try {
    app = await import(`${base}/js/chat-arbeitsblatt.js`);
    app.start({ ...data, base, host, request, send, open, size, button });
  } catch (err) {
    console.error('Arbeitsblatt im Chat', err?.message);
    $('warten').textContent = t.fail;
    button(t.retry, () => {
      button('');
      started = '';
      $('warten').textContent = t.wait;
      result(data);
    });
  }
  size();
}

window.addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (!m || m.jsonrpc !== '2.0') return;
  if (m.id !== undefined && !m.method) {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    return m.error ? w?.no(m.error) : w?.ok(m.result);
  }
  if (m.method === 'ui/notifications/tool-input') host.input = m.params?.arguments || host.input;
  else if (m.method === 'ui/notifications/tool-result') result(m.params?.structuredContent);
  else if (m.method === 'ui/notifications/host-context-changed') context(m.params);
  else if (m.id !== undefined) send({ id: m.id, result: {} }); // ping, ui/resource-teardown
});
new ResizeObserver(size).observe(document.body);
addEventListener('resize', size);

// ChatGPT reicht die Daten zusätzlich über window.openai – falls die Nachricht schon weg war
const fromOpenai = () => {
  if (!window.openai) return;
  host.input = window.openai.toolInput || host.input;
  if (window.openai.toolOutput) result(window.openai.toolOutput);
};
context();
window.addEventListener('openai:set_globals', fromOpenai);
fromOpenai();

request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'deinehandschrift', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] } })
  .then((r) => {
    host.caps = r?.hostCapabilities || {};
    context(r?.hostContext);
    send({ method: 'ui/notifications/initialized', params: {} });
    size();
  })
  .catch((err) => console.warn('Chat hat die Karte nicht begrüßt', err?.message));
