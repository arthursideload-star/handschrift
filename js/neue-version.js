// Service Worker anmelden (Offline-Start) und nach einem Update auf die neue Version wechseln.
//
// Von selbst neu geladen wird nur eine Seite, in der noch niemand etwas getan hat. Sonst erscheint die Leiste „Neue Version –
// neu laden“: Ein offenes Arbeitsblatt oder ein halb gezeichneter Buchstabe darf nie verschwinden.
// Vertrag mit sw.js: Die neue Version wartet, bis die Seite { type: 'SKIP_WAITING' } schickt, und übernimmt dann alle Tabs.
// Übernimmt sie ohne zu warten (sw.js bis v87), gilt dasselbe ab dem Wechsel.
const KEY = 'handschrift.neugeladen'; // sessionStorage: wann zuletzt von selbst neu geladen wurde (Schutz vor Schleifen)
const LOOP_MS = 60_000;

let touched = false;
for (const type of ['pointerdown', 'keydown', 'input', 'drop']) addEventListener(type, () => (touched = true), { capture: true, passive: true });

const busy = () => touched || !!navigator.userActivation?.hasBeenActive || !!document.querySelector('dialog[open], #auth-gate[data-view="link"]:not([hidden])');
const signingIn = () => !!document.querySelector('#auth-gate[data-view="loading"]:not([hidden]), #auth-gate[data-view="syncing"]:not([hidden])');

/** Noch nicht gerade erst von selbst neu geladen? */
function mayReload() {
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY) || 0) > LOOP_MS;
  } catch (_) {
    return false;
  }
}

let reloading = false;
function reload() {
  if (reloading) return;
  reloading = true;
  try {
    sessionStorage.setItem(KEY, Date.now());
  } catch (_) {
    /* dann eben ohne Merker; ohne ihn lädt nichts von selbst neu */
  }
  location.reload();
}

export function startUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  const sw = navigator.serviceWorker;
  let reg = null;
  let controlled = !!sw.controller; // beim allerersten Besuch gibt es keinen: Dann ist die Seite schon die neueste
  let silent = false;

  const apply = () => {
    if (!reg?.waiting) return reload();
    reg.waiting.postMessage({ type: 'SKIP_WAITING' }); // → controllerchange
    setTimeout(reload, 3000);
  };

  // Eine neue Version wartet oder hat schon übernommen
  const offer = async () => {
    if (reloading) return;
    // sw.js bis v87 holte alles zuerst aus dem Netz: Eine frisch geöffnete Seite ist dann schon die neue Version
    const names = await caches.keys().catch(() => []);
    if (performance.now() < LOOP_MS && names.some((n) => /^handschrift-v\d+$/.test(n))) {
      silent = true;
      reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
      return;
    }
    if (signingIn()) return void setTimeout(offer, 500);
    if (!busy() && mayReload()) apply();
    else showBar(apply);
  };

  sw.addEventListener('controllerchange', () => {
    const first = !controlled;
    controlled = true;
    if (first || silent) return void (silent = false);
    if (bar?.dataset.wanted) reload();
    else offer();
  });

  sw.register('sw.js', { updateViaCache: 'none' })
    .then((r) => {
      reg = r;
      const watch = (worker) => worker?.addEventListener('statechange', () => worker.state === 'installed' && sw.controller && reg.waiting && offer());
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      if (reg.waiting && sw.controller) offer();
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
    })
    .catch((err) => console.warn('Offline-Modus nicht verfügbar', err));
}

let bar = null;
function showBar(apply) {
  if (bar?.isConnected) return;
  bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<button type="button" class="btn primary" data-reload>Neue Version – neu laden</button><button type="button" class="update-x" data-later aria-label="Später">×</button>';
  bar.querySelector('[data-later]').onclick = () => bar.remove();
  bar.querySelector('[data-reload]').onclick = async (e) => {
    e.currentTarget.disabled = true;
    bar.dataset.wanted = '1';
    // Angefangenes ablegen (js/main.js), höchstens zwei Sekunden warten
    const saves = [];
    document.dispatchEvent(new CustomEvent('handschrift:sichern', { detail: { wait: (p) => saves.push(p) } }));
    await Promise.race([Promise.allSettled(saves), new Promise((r) => setTimeout(r, 2000))]);
    apply();
  };
  document.body.append(bar);
}
