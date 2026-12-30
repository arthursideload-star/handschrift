// Schalter für alles, was schon eingebaut, aber noch unsichtbar ist.
//
//   PRO_AN     Paywall, Limits, Anzeige im Konto und die Szenen dazu. Erst einschalten, wenn Bezahlen (Stripe) und der
//              Stand auf dem Server da sind (js/pro-stand.js), sonst zählt nur dieses Gerät.
//   SZENEN_AN  Szenen für alle: alle Zeichen fertig, erster Export, 10/50/100 Blätter, Internet weg und wieder da.
//
// Ansehen, ohne etwas einzuschalten: nur auf der Testseite (test.…) und lokal, mit #vorschau hinter der Adresse.
// Beim Einschalten von SZENEN_AN die Dateien js/szenen/*.json in SHELL (sw.js) aufnehmen, sonst fehlen sie offline.
// Auf der echten Seite lädt nichts davon, solange beide Schalter aus sind.
export const PRO_AN = false;
export const SZENEN_AN = false;

const VORSCHAU = 'handschrift.vorschau'; // nur für diesen Tab
export const darfVorschau = (host = globalThis.location?.hostname || '') => host.startsWith('test.') || host === 'localhost' || host === '127.0.0.1';

export function vorschau() {
  if (!darfVorschau()) return false;
  try {
    if (location.hash === '#vorschau') sessionStorage.setItem(VORSCHAU, '1');
    return sessionStorage.getItem(VORSCHAU) === '1';
  } catch (_) {
    return location.hash === '#vorschau';
  }
}
export const proAn = () => PRO_AN || vorschau();
export const szenenAn = () => SZENEN_AN || vorschau();
