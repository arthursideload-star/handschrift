// Service Worker anmelden (Offline-Start) und nach einem Update auf die neue Version wechseln. Aufgerufen von js/boot.js.
export function startUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  // A new version took over (e.g. the old cache-first worker was replaced): reload once
  // so the page shows the new version right away instead of on the next visit.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
    })
    .catch((err) => console.warn('Offline-Modus nicht verfügbar', err));
}
