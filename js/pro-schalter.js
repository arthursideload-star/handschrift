// Schalter für Pro und die großen Szenen.
//
//   PRO_AN     Paywall, Limits, Pro im Konto und die Szenen dazu. Auf der echten Seite erst einschalten, wenn im Worker
//              PRO = "an" steht und der Stripe-Schlüssel da ist (README, „Pro“).
//   SZENEN_AN  Seit Version 100 auf der echten Seite an. Szenen für alle: alle Zeichen fertig, erster Export, 10/50/100 Blätter, Internet weg und wieder da.
//
// Auf der Testseite (test.…) ist beides immer an und verhält sich genau wie später auf der echten Seite, nur mit Testgeld.
// Lokal: localStorage.setItem('handschrift.pro.lokal', '1') und neu laden.
export const PRO_AN = false;
export const SZENEN_AN = true;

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

// Link mit Code (deinehandschrift.com/?gutschein=ABCD-EFGH): merken, bis jemand angemeldet ist (js/pro-anlaesse.js). Die Anmeldung
// kann über eine Mail oder Google führen, deshalb nicht nur in der Adresse.
export const GUTSCHEIN = 'handschrift.gutschein';
export function gutscheinMerken() {
  const q = new URLSearchParams(location.search);
  const code = q.get('gutschein');
  if (code == null) return;
  q.delete('gutschein');
  history.replaceState(null, '', location.pathname + (`${q}` ? `?${q}` : '') + location.hash);
  try { localStorage.setItem(GUTSCHEIN, code.trim().slice(0, 40)); } catch (_) { /* privater Modus: dann von Hand eingeben */ }
}
