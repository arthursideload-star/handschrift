// Schalter für Pro und die großen Szenen.
//
//   PRO_AN     Paywall, Limits, Pro im Konto und die Szenen dazu. Auf der echten Seite erst einschalten, wenn im Worker
//              PRO = "an" steht und der Stripe-Schlüssel da ist (README, „Pro“).
//   SZENEN_AN  Szenen für alle: alle Zeichen fertig, erster Export, 10/50/100 Blätter, Internet weg und wieder da.
//
// Auf der Testseite (test.…) ist beides immer an und verhält sich genau wie später auf der echten Seite, nur mit Testgeld.
// Lokal: localStorage.setItem('handschrift.pro.lokal', '1') und neu laden.
export const PRO_AN = false;
export const SZENEN_AN = false;

export function testseite(host = globalThis.location?.hostname || '') {
  if (host.startsWith('test.')) return true;
  if (host !== 'localhost' && host !== '127.0.0.1') return false;
  try {
    return localStorage.getItem('handschrift.pro.lokal') === '1';
  } catch (_) {
    return false;
  }
}
export const proAn = () => PRO_AN || testseite();
export const szenenAn = () => SZENEN_AN || testseite();
