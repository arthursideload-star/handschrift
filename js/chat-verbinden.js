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
    if (err?.status === 402) return; // kein Pro: Die Verbindung ruht, bis es wieder da ist
    console.warn('Schrift für den Chat nicht aktualisiert', err?.message);
    again = setTimeout(() => syncChat(font, settings), 60_000);
  }
}

/**
 * Wege zum Hinzufügen beim Anbieter.
 * ChatGPT: die Plugin-Seite mit dem Knopf „Hinzufügen“. Einen Link, der das Formular öffnet oder ausfüllt, gibt es nicht
 *   (github.com/openai/openai-apps-sdk-examples/issues/223); der alte Anhang „#settings/Connectors?create-connector=true“ landet
 *   inzwischen bei den installierten Plugins. Deshalb zeigt der Dialog vorher eine Anleitung mit Bildern.
 *   no_universal_links hält iPhone und iPad im Browser, denn in der ChatGPT-App kann man keine eigenen Adressen hinzufügen (steht so in
 *   chatgpt.com/.well-known/apple-app-site-association).
 * Claude: Name und Adresse sind schon eingetragen (claude.com/docs/connectors/building/directory-vs-custom).
 */
export const addLinks = (url) => ({
  chatgpt: 'https://chatgpt.com/plugins?no_universal_links=1',
  claude: `https://claude.ai/customize/connectors?${new URLSearchParams({ modal: 'add-custom-connector', connectorName: 'Handschrift', connectorUrl: url })}`,
});

const picture = (name) => `<img src="${new URL(`../img/anleitung/${name}-${document.documentElement.lang === 'en' ? 'en' : 'de'}.svg`, import.meta.url).href}" alt="" width="320" height="220">`;

/** Anleitung für ChatGPT. Beschriftungen wörtlich aus der ChatGPT-Oberfläche, Bilder aus scripts/anleitung.mjs */
const guide = () => `<p><button type="button" class="link" data-back>Zurück</button></p>
    <h3 class="chat-frage" tabindex="-1">So geht es in ChatGPT</h3>
    <p>Du machst das nur einmal. Schau dir kurz die 4 Schritte an und tipp dann unten auf den Knopf. Er kopiert deine Adresse und öffnet ChatGPT.</p>
    <ol class="chat-anleitung">
      <li><h4>Auf „Hinzufügen“ tippen</h4>${picture('gptmenue')}
        <p>Der Knopf ist oben rechts, am Handy ist es ein Plus. Wähl dann „Benutzerdefinierten MCP-Server hinzufügen“.</p></li>
      <li><h4>Drei Felder ausfüllen</h4>${picture('gptformular')}
        <dl>
          <dt>Name</dt><dd>Handschrift</dd>
          <dt>Server-URL</dt><dd>Einfügen, die Adresse ist schon kopiert. <button type="button" class="link" data-copy>Nochmal kopieren</button></dd>
          <dt>Authentifizierung</dt><dd>„Keine Authentifizierung“ auswählen</dd>
        </dl>
        <p>Alles andere bleibt, wie es ist.</p></li>
      <li><h4>Haken setzen und erstellen</h4>${picture('gpterstellen')}
        <p>Ganz unten im Formular. Fragt ChatGPT danach noch einmal, tipp auf „Verbinden“ oder „Installieren“.</p></li>
      <li><h4>Losschreiben</h4>${picture('gptchat')}
        <p>Neuer Chat, @ tippen und „Handschrift“ wählen. Dann zum Beispiel: „Schreib mir einen Lernzettel über Vulkane.“</p>
        <p>Oder schick ein Foto, einen Screenshot oder ein PDF von deinem Arbeitsblatt und schreib „Füll das aus“.</p></li>
    </ol>
    <details class="chat-hilfe"><summary>Klappt etwas nicht?</summary>
      <p><b>Kein „Hinzufügen“ zu sehen?</b> Melde dich zuerst bei ChatGPT an und tipp links im Menü auf „Plugins“. Am Handy hilft im Browser-Menü „Desktop-Website“.</p>
      <p><b>Die ChatGPT-App geht auf?</b> Dort geht es nicht. Öffne Safari oder Chrome und gib chatgpt.com/plugins ein.</p>
      <p><b>Der Eintrag „Benutzerdefinierten MCP-Server hinzufügen“ fehlt?</b> Gibt es in den ChatGPT-Einstellungen unter „Sicherheit“ einen Entwicklermodus, schalt ihn ein und lade die Seite neu. Sonst erlaubt OpenAI es für dein Konto nicht. Kopier die Antwort dann einfach in die App.</p>
      <p><b>ChatGPT meldet einen Fehler bei der Verbindung?</b> Schau nach, ob „Keine Authentifizierung“ ausgewählt ist.</p>
      <p><b>Schon länger verbunden?</b> Dann einmal aktualisieren: chatgpt.com im Browser, Einstellungen, Plugins, diese App, „Aktualisieren“. Danach einen neuen Chat anfangen.</p>
    </details>
    <div class="chat-los"><a class="btn primary" data-go="chatgpt" target="_blank" rel="noopener noreferrer">Kopieren und ChatGPT öffnen</a></div>`;

const choice = () => `<h3 class="chat-frage" tabindex="-1">Womit willst du schreiben?</h3>
    <div class="chat-wahl">
      <button type="button" class="btn primary" data-pick>ChatGPT</button>
      <p class="muted small">Mit Anleitung in 4 Schritten. Ab 13, unter 18 nur mit Erlaubnis deiner Eltern.</p>
      <a class="btn primary" data-go="claude" target="_blank" rel="noopener noreferrer">Claude</a>
      <p class="muted small">Öffnet Claude, alles ist schon ausgefüllt. Du bestätigst nur noch. Erst ab 18.</p>
    </div>
    <div data-steps class="chat-steps" role="status"></div>
    <p><button type="button" class="link" data-copy>Nur Adresse kopieren</button></p>`;

const CLAUDE = `<h3>So geht es in Claude weiter</h3>
    <ol>
      <li>Name und Adresse stehen schon da. Tipp auf „Hinzufügen“.</li>
      <li>Neuer Chat: „Schreib mir einen Lernzettel über Vulkane in meiner Handschrift.“</li>
    </ol>
    <p class="muted small">Claude warnt, dass die Angaben von einem Link kommen. Das ist normal.</p>
    <p class="muted small"><b>Felder leer?</b> Dann kopier die Adresse unten und füg sie ein.</p>
    <p class="muted small">Das geht auch im kostenlosen Tarif, dort mit einer eigenen Verbindung.</p>`;

export async function openChatDialog(font, settings) {
  document.getElementById('chat-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'chat-dialog';
  dlg.className = 'cloud-dialog';
  dlg.innerHTML = `<div class="cloud-form">
      <h2>Mit ChatGPT verbinden</h2>
      <p data-intro>Du fragst im Chat, und die Antwort steht dort gleich in deiner Handschrift, mit Knöpfen für GoodNotes, PDF und Bild. Geht mit ChatGPT und Claude.</p>
      <div data-body><p class="muted" role="status">Einen Moment …</p></div>
      <div class="cloud-actions between"><button type="button" class="link" data-delete hidden>Verbindung löschen</button><button type="button" class="link" data-close>Schließen</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  const q = (s) => dlg.querySelector(s);
  const body = q('[data-body]');
  q('[data-close]').onclick = () => dlg.close();

  /** Der Server sagt „kein Pro“. Gibt es schon eine Verbindung, bleibt das Fenster offen: Löschen geht immer. */
  const ohnePro = (verbunden) => {
    const zeigen = () => (dlg.close(), import('./pro-paywall.js').then((m) => m.paywall('chat')));
    if (!verbunden) return zeigen();
    body.innerHTML = `<p><b>Deine Verbindung macht Pause.</b> Mit Pro schreibt der Chat sofort wieder in deiner Handschrift, du musst nichts neu einrichten.</p>
      <div class="cloud-actions"><button type="button" class="btn primary" data-pro>Pro ansehen</button></div>`;
    q('[data-pro]').onclick = zeigen;
  };
  const problem = (err) => {
    if (err?.status === 402) return ohnePro(false);
    body.innerHTML = '<p role="alert"></p>';
    body.firstChild.textContent = err.message;
  };

  const offer = () => {
    q('[data-delete]').hidden = true;
    q('[data-intro]').hidden = false;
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
    const show = (view) => {
      body.innerHTML = `${view()}
      <label class="chat-url" hidden><span>Deine Adresse</span><input type="text" readonly data-url></label>
      <p class="muted small">Farbe, Unordentlichkeit und Abstände kommen aus deinen Einstellungen unter „Schreiben“. Änderst du dort etwas, gilt es kurz danach auch im Chat.</p>
      <p class="muted small">Gib die Adresse nicht weiter: Wer sie hat, kann mit deiner Schrift schreiben.</p>`;
      const field = q('[data-url]');
      field.value = url;
      field.onfocus = (e) => e.target.select();
      const byHand = () => {
        field.closest('label').hidden = false;
        field.scrollIntoView({ block: 'center' });
        toast('Kopier die Adresse aus dem Feld.');
      };
      q('[data-copy]').onclick = async () => ((await copyText(url)) ? toast('Adresse kopiert.', 'ok') : byHand());
      // Der Link öffnet sich von selbst; vorher muss die Adresse schon in der Zwischenablage sein
      const go = q('[data-go]');
      go.href = links[go.dataset.go];
      go.onclick = () => {
        if (go.dataset.go === 'chatgpt') return void (copyNow(url) ? toast('Adresse kopiert.', 'ok') : byHand());
        q('[data-steps]').innerHTML = CLAUDE;
        q('[data-steps]').scrollIntoView({ block: 'nearest' });
      };
    };
    const change = (view) => {
      show(view);
      q('[data-intro]').hidden = view === guide;
      dlg.scrollTop = 0;
      q('.chat-frage').focus({ preventScroll: true });
      const other = q('[data-pick], [data-back]');
      other.onclick = () => change(view === choice ? guide : choice);
    };
    show(choice);
    q('[data-pick]').onclick = () => change(guide);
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
    else if (err?.status === 402) ohnePro(true);
  }
}
