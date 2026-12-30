// „Mit ChatGPT verbinden“: persönliche Adresse für ChatGPT/Claude anlegen, damit die eigene Schrift direkt im Chat steht.
// Die Schrift geht nur auf ausdrücklichen Tipp an /api/chat (scripts/chat-handler.mjs) und wird danach still aktuell gehalten.
import { getAccessToken, getUser } from './cloud.js';
import { copyNow, copyText } from './inapp.js';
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

/**
 * Öffnet beim Anbieter gleich das richtige Fenster zum Hinzufügen.
 * ChatGPT: das leere Formular, ausfüllen lässt es sich per Link nicht. Wo es das Formular nicht gibt, erscheint die Plugin-Seite mit dem Plus.
 *   no_universal_links hält iPhone und iPad im Browser, denn in der ChatGPT-App kann man keine eigenen Adressen hinzufügen (steht so in
 *   chatgpt.com/.well-known/apple-app-site-association).
 * Claude: Name und Adresse sind schon eingetragen (claude.com/docs/connectors/building/directory-vs-custom).
 */
export const addLinks = (url) => ({
  chatgpt: 'https://chatgpt.com/plugins?no_universal_links=1#settings/Connectors?create-connector=true&redirectAfter=%2Fplugins',
  claude: `https://claude.ai/customize/connectors?${new URLSearchParams({ modal: 'add-custom-connector', connectorName: 'Handschrift', connectorUrl: url })}`,
});

const STEPS = {
  chatgpt: `<h3>So geht es in ChatGPT weiter</h3>
    <ol>
      <li>Name: „Handschrift“.</li>
      <li>Server URL: Adresse einfügen. Sie ist schon kopiert.</li>
      <li>Authentifizierung: „Keine“ (No authentication).</li>
      <li>Haken beim Hinweis setzen, erstellen und installieren.</li>
      <li>Neuer Chat: „Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“</li>
    </ol>
    <p class="muted small"><b>Arbeitsblatt:</b> Schick ein oder mehrere Fotos, Screenshots oder PDFs und schreib „Füll das aus“.</p>
    <p class="muted small"><b>Kein Formular zu sehen?</b> Tipp auf das Plus und dann auf „Add custom MCP server“. Es muss der Browser sein, nicht die ChatGPT-App.</p>
    <p class="muted small"><b>Kein Plus?</b> OpenAI erlaubt eigene Adressen nicht in jedem Tarif. Dann kopier die Antwort einfach in die App.</p>
    <p class="muted small"><b>Schon länger verbunden?</b> Dann einmal aktualisieren: chatgpt.com im Browser, Einstellungen, Plugins, diese App, „Aktualisieren“. Danach einen neuen Chat anfangen.</p>`,
  claude: `<h3>So geht es in Claude weiter</h3>
    <ol>
      <li>Name und Adresse stehen schon da. Tipp auf „Hinzufügen“.</li>
      <li>Neuer Chat: „Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“</li>
    </ol>
    <p class="muted small">Claude warnt, dass die Angaben von einem Link kommen. Das ist normal.</p>
    <p class="muted small"><b>Felder leer?</b> Dann kopier die Adresse unten und füg sie ein.</p>
    <p class="muted small">Das geht auch im kostenlosen Tarif, dort mit einer eigenen Verbindung.</p>`,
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
      <div class="cloud-actions"><button type="button" class="btn primary" data-make>Verbindung anlegen</button></div>`;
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
    const links = addLinks(url);
    body.innerHTML = `<h3 class="chat-frage">Womit willst du schreiben?</h3>
      <div class="chat-wahl">
        <a class="btn primary" data-go="chatgpt" target="_blank" rel="noopener noreferrer">ChatGPT</a>
        <p class="muted small">Kopiert deine Adresse und öffnet ChatGPT. Dort fügst du sie bei „Server URL“ ein und wählst bei Authentifizierung „Keine“. Ab 13, unter 18 nur mit Erlaubnis deiner Eltern.</p>
        <a class="btn primary" data-go="claude" target="_blank" rel="noopener noreferrer">Claude</a>
        <p class="muted small">Öffnet Claude, alles ist schon ausgefüllt. Du bestätigst nur noch. Erst ab 18.</p>
      </div>
      <div data-steps class="chat-steps" role="status"></div>
      <p><button type="button" class="link" data-copy>Nur Adresse kopieren</button></p>
      <label class="chat-url" hidden><span>Deine Adresse</span><input type="text" readonly data-url></label>
      <p class="muted small">Farbe, Unordentlichkeit und Abstände kommen aus deinen Einstellungen unter „Schreiben“. Änderst du dort etwas, gilt es kurz danach auch im Chat.</p>
      <p class="muted small">Gib die Adresse nicht weiter: Wer sie hat, kann mit deiner Schrift schreiben.</p>`;
    const field = q('[data-url]');
    field.value = url;
    field.onfocus = (e) => e.target.select();
    const byHand = () => {
      field.closest('label').hidden = false;
      toast('Kopier die Adresse aus dem Feld.');
    };
    for (const a of body.querySelectorAll('[data-go]')) {
      a.href = links[a.dataset.go];
      // Der Link öffnet sich von selbst; vorher muss die Adresse schon in der Zwischenablage sein
      a.onclick = () => {
        if (a.dataset.go === 'chatgpt') copyNow(url) ? toast('Adresse kopiert.', 'ok') : byHand();
        q('[data-steps]').innerHTML = STEPS[a.dataset.go];
        q('[data-steps]').scrollIntoView({ block: 'nearest' });
      };
    }
    q('[data-copy]').onclick = async () => ((await copyText(url)) ? toast('Adresse kopiert.', 'ok') : byHand());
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
