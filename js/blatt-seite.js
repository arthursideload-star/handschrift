// Seite /blatt#<Blatt-ID>: dieselbe Karte wie im Chat (js/chat-arbeitsblatt.js), nur auf unserer Seite. ChatGPT gibt Bilder nicht immer weiter,
// und in der iPhone-App lässt sich in der Karte keine Datei auswählen. Die KI schickt dann diesen Link: Die Antworten sind schon da, hier
// wählt man nur noch das Blatt. Die ID steht hinter dem „#“, geht also mit dem Seitenaufruf nicht an den Server.
import { context, start } from './chat-arbeitsblatt.js';

const T = {
  de: { title: 'Dein Arbeitsblatt', none: 'In diesem Link fehlt etwas. Tipp im Chat nochmal darauf, oder lad dein Blatt selbst in der App.', app: 'Zur App' },
  en: { title: 'Your worksheet', none: 'Something is missing in this link. Tap it in the chat again, or load your sheet in the app yourself.', app: 'Open the app' },
};
const $ = (id) => document.getElementById(id);
const lang = /^de/i.test(navigator.language) ? 'de' : 'en', t = T[lang];
const id = /^#([\w-]{22})$/.exec(location.hash)?.[1];
document.documentElement.lang = lang;
document.title = $('titel').textContent = t.title;

const button = (label, run) => {
  $('knopf').hidden = !label;
  $('knopf').textContent = label || '';
  $('knopf').onclick = run;
};
const no = async () => {
  throw new Error('kein Chat');
};
if (id) {
  start({
    page: true, sheet_id: id, base: new URL('..', import.meta.url).href.replace(/\/$/, ''), host: { caps: {}, most: 0, lang, input: null },
    request: no, send() {}, size() {}, button, open: (url) => void (location.href = url),
  });
  context();
} else {
  $('warten').textContent = t.none;
  button(t.app, () => (location.href = './'));
}
addEventListener('hashchange', () => location.reload());
