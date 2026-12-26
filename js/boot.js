// Einstieg der Seite (einziges Skript am Ende von index.html). Abgemeldet lädt er nur, was Startseite und Anmeldekarte
// brauchen. Die App (js/main.js mit Arbeitsblatt, Export, Editor …) kommt erst, wenn sich jemand anmeldet; wer schon
// angemeldet ist, bekommt sie sofort.
import { startLang } from './sprache.js';
import { captureInvite, captureLink } from './link.js';
import { startAuthGate, hasSession } from './auth-gate.js';

let app = null;
const loadApp = () =>
  (app ||= import('./main.js').catch((err) => {
    app = null;
    throw err;
  }));

captureInvite();
captureLink();
if (hasSession()) loadApp().catch(() => {}); // nicht auf Sprache und Anmeldung warten; Fehler meldet auth-gate.js
startLang().then(() => {
  document.documentElement.classList.remove('uebersetzt'); // Startseite war bis hierher unsichtbar, damit kein Deutsch aufblitzt
  startAuthGate(loadApp);
});

// Offline-Speicher und neue Versionen. Er lädt beim ersten Mal die ganze App: Neue Besucher brauchen das erst nach dem Anmelden.
const startUpdates = () => import('./neue-version.js').then((m) => m.startUpdates()).catch((err) => console.warn('Offline-Modus nicht verfügbar', err));
if (hasSession() || navigator.serviceWorker?.controller) startUpdates();
else document.addEventListener('handschrift:authed', startUpdates, { once: true });
