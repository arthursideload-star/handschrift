// „Mit ChatGPT verbinden“: persönliche Adresse für ChatGPT/Claude anlegen, damit die eigene Schrift direkt im Chat steht.
// Die Schrift geht nur auf ausdrücklichen Tipp an /api/chat (scripts/chat-handler.mjs) und wird danach still aktuell gehalten.
import { getAccessToken, getUser } from './cloud.js';
import { countGlyphs, packGlyphs, packPressure, packSettings, thin } from './schriftformat.js';
import { toast } from './util.js';

const KEY = 'handschrift.chat'; // { user, hash } = es gibt eine Verbindung · { user, none: Zeitpunkt } = noch keine gefunden · { user, weg } = muss noch gelöscht werden
const DAY = 24 * 3600_000;
const API = new URL('../api/chat', import.meta.url);

const remember = (v) => {
  try {
    v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY);
  } catch (_) {
    /* kein Speicher: dann beim nächsten Öffnen des Dialogs aktualisieren */
  }
};
const recall = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (_) {
    return null;
  }
};

function pack(font, settings) {
  const g = packGlyphs(font.glyphs || {});
  const c = packGlyphs(font.cursive?.glyphs);
  const fountain = settings.penType === 'fountain'; // nur beim Füller ändert der Druck den Strich
  return thin({
    g, ...(Object.keys(c).length ? { c } : {}),
    ...(fountain ? { d: packPressure(font.glyphs), ...(Object.keys(c).length ? { dc: packPressure(font.cursive.glyphs) } : {}) } : {}),
    s: settings.script === 'cursive' ? 'cursive' : 'print',
    p: { color: settings.inkColor, width: settings.penWidth, type: fountain ? 'fountain' : 'ballpoint' },
    e: packSettings(settings),
  }, 1_000_000); // der Server nimmt höchstens 1 MB
}

const hashOf = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

async function api(method, body) {
  const token = await getAccessToken();
  if (!token) throw new Error('Dafür brauchst du Internet und musst angemeldet sein.');
  const r = await fetch(API, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body, cache: 'no-store' }).catch(() => null);
  const data = await r?.json().catch(() => null);
  if (!r?.ok || !data) throw Object.assign(new Error(data?.message || 'Das hat gerade nicht geklappt. Probier es gleich nochmal.'), { status: r?.status || 0, code: data?.error || '' });
  return data;
}

async function push(font, settings) {
  const body = JSON.stringify({ font: pack(font, settings) });
  const hash = await hashOf(body);
  const data = await api('PUT', body);
  remember({ user: getUser()?.id, hash });
  return data;
}

/**
 * Verbindung und Kopie der Schrift auf dem Server löschen („Alles löschen“, „Konto löschen“). Wirft, wenn es nicht geklappt hat.
 * later: dann merken und beim nächsten Abgleich nachholen (syncChat).
 */
export async function deleteChat({ later = false } = {}) {
  const user = getUser()?.id || recall()?.user;
  if (later && user) remember({ user, weg: true });
  try {
    await api('DELETE');
  } catch (err) {
    // Hier läuft gar kein Chat-Server (GitHub Pages, noch nicht eingerichtet): dann gibt es auch keine Kopie
    if (![404, 405].includes(err.status) && err.code !== 'not_configured') throw err;
  }
  remember({ user, none: Date.now() });
}

let again = 0;
/** Schrift und Einstellungen für den Chat aktuell halten, falls es eine Verbindung gibt (auch von einem anderen Gerät). */
export async function syncChat(font, settings) {
  const me = getUser()?.id;
  if (!me) return;
  clearTimeout(again);
  try {
    let had = recall();
    if (had?.user === me && had.weg) return void (await deleteChat());
    if (!countGlyphs(font)) return;
    if (had?.user !== me || (had.none && Date.now() - had.none > DAY)) {
      had = (await api('GET')).code ? { user: me, hash: '' } : { user: me, none: Date.now() };
      remember(had);
    }
    if (had.none) return;
    if ((await hashOf(JSON.stringify({ font: pack(font, settings) }))) === had.hash) return;
    // Auf einem anderen Gerät gelöscht? Dann nicht ungefragt neu anlegen.
    if (had.hash && !(await api('GET')).code) return remember({ user: me, none: Date.now() });
    await push(font, settings);
  } catch (err) {
    console.warn('Schrift für den Chat nicht aktualisiert', err?.message);
    again = setTimeout(() => syncChat(font, settings), 60_000);
  }
}

const STEPS = {
  chatgpt: `<ol>
      <li>Öffne <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener">chatgpt.com/plugins</a> im Browser.</li>
      <li>Tipp auf das Plus und dann auf „Add custom MCP server“.</li>
      <li>Füg die Adresse ein. Bei der Anmeldung wählst du „Keine“.</li>
      <li>Bestätige den Hinweis und installiere die Verbindung.</li>
      <li>Neuer Chat: „Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“</li>
    </ol>
    <p class="muted small"><b>Arbeitsblatt:</b> Schick ein oder mehrere Fotos, Screenshots oder PDFs und schreib „Füll das aus“.</p>
    <p class="muted small"><b>Schon länger verbunden?</b> Dann einmal aktualisieren: chatgpt.com im Browser, Einstellungen, Plugins, diese App, „Aktualisieren“. Danach einen neuen Chat anfangen.</p>
    <p class="muted small">Das Plus fehlt? OpenAI erlaubt eigene Adressen nicht in jedem Tarif. Dann kopier die Antwort einfach in die App.</p>
    <p class="muted small">ChatGPT gibt es ab 13, unter 18 nur mit Erlaubnis deiner Eltern.</p>`,
  claude: `<ol>
      <li>Öffne <a href="https://claude.ai/settings/connectors" target="_blank" rel="noopener">claude.ai/settings/connectors</a> im Browser.</li>
      <li>Tipp auf „Eigenen Connector hinzufügen“.</li>
      <li>Füg die Adresse ein und speichere.</li>
      <li>Neuer Chat: „Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“</li>
    </ol>
    <p class="muted small">Das geht auch im kostenlosen Tarif, dort mit einer eigenen Verbindung.</p>
    <p class="muted small">Claude ist erst ab 18.</p>`,
};

export async function openChatDialog(font, settings) {
  document.getElementById('chat-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'chat-dialog';
  dlg.className = 'cloud-dialog';
  dlg.innerHTML = `<div class="cloud-form">
      <h2>Mit ChatGPT verbinden</h2>
      <p>Du fragst im Chat, und die Antwort steht dort gleich in deiner Handschrift, mit Knöpfen für GoodNotes, PDF und Bild. Geht mit ChatGPT und Claude.</p>
      <div data-body><p class="muted" role="status">Einen Moment …</p></div>
      <div class="cloud-actions between"><button type="button" class="link" data-delete hidden>Verbindung löschen</button><button type="button" class="link" data-close>Schließen</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  const q = (s) => dlg.querySelector(s);
  const body = q('[data-body]');
  q('[data-close]').onclick = () => dlg.close();

  const problem = (err) => {
    body.innerHTML = '<p role="alert"></p>';
    body.firstChild.textContent = err.message;
  };

  const offer = () => {
    q('[data-delete]').hidden = true;
    if (!countGlyphs(font)) {
      body.innerHTML = '<p>Zeichne zuerst deine Schrift, der Schnelltest mit 14 Buchstaben reicht zum Ausprobieren.</p>';
      return;
    }
    body.innerHTML = `<p class="muted small">Dafür speichern wir eine Kopie deiner Schrift und deiner Einstellungen (Farbe, Unordentlichkeit, Abstände) auf unserem Server. ChatGPT oder Claude bekommt daraus die Buchstaben, die dein Text braucht. Du kannst die Verbindung jederzeit löschen.</p>
      <div class="cloud-actions"><button type="button" class="btn primary" data-make>Meine Adresse anlegen</button></div>`;
    q('[data-make]').onclick = async (e) => {
      e.target.disabled = true;
      try {
        ready((await push(font, settings)).code);
      } catch (err) {
        problem(err);
      }
    };
  };

  const ready = (code) => {
    const url = new URL(`../mcp/${code}`, import.meta.url).href;
    body.innerHTML = `<label class="chat-url"><span>Deine Adresse</span><input type="text" readonly data-url></label>
      <div class="cloud-actions"><button type="button" class="btn primary" data-copy>Adresse kopieren</button></div>
      <div class="segmented" role="group" aria-label="Womit verbinden?"><button type="button" data-v="chatgpt">ChatGPT</button><button type="button" data-v="claude">Claude</button></div>
      <div data-steps class="chat-steps"></div>
      <p class="muted small">Farbe, Unordentlichkeit und Abstände kommen aus deinen Einstellungen unter „Schreiben“. Änderst du dort etwas, gilt es kurz danach auch im Chat.</p>
      <p class="muted small">Gib die Adresse nicht weiter: Wer sie hat, kann mit deiner Schrift schreiben.</p>`;
    q('[data-url]').value = url;
    q('[data-url]').onfocus = (e) => e.target.select();
    q('[data-copy]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast('Adresse kopiert.', 'ok');
      } catch (_) {
        q('[data-url]').focus();
        toast('Kopier die Adresse aus dem Feld.');
      }
    };
    const pick = (v) => {
      q('[data-steps]').innerHTML = STEPS[v];
      body.querySelectorAll('.segmented button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    };
    body.querySelector('.segmented').onclick = (e) => e.target.dataset.v && pick(e.target.dataset.v);
    pick('chatgpt');
    const del = q('[data-delete]');
    del.hidden = false;
    del.onclick = async () => {
      del.disabled = true;
      try {
        await deleteChat();
        toast('Verbindung gelöscht. Die Adresse geht nicht mehr.', 'ok');
        offer();
      } catch (err) {
        toast(err.message, 'error');
      }
      del.disabled = false;
    };
  };

  try {
    const have = await api('GET');
    if (!have.code) return offer();
    ready(have.code);
    if (countGlyphs(font)) await push(font, settings); // neues Gerät oder geänderte Schrift
  } catch (err) {
    if (!q('[data-url]')) problem(err);
  }
}
