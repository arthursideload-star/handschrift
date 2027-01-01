// Pläne, Preise und Gratis-Grenzen. Gemeinsam für die App (js/pro-stand.js) und den Server (scripts/pro-handler.mjs):
// Was hier steht, wird bei Stripe wirklich berechnet.
export const PLAENE = {
  jahr: { name: '1 Jahr', cent: 2499, tage: 365, test: 7, imMonat: true },
  monat: { name: '30 Tage', cent: 499, tage: 30 },
  immer: { name: 'Für immer', cent: 4999 },
};
export const GRATIS = { exporte: 5, fotos: 3 };
export const WIDERRUF_TAGE = 14;
/** So lange nach der Testwoche darf die Abbuchung dauern, bevor Pro ausgeht (Stripe bucht etwa eine Stunde später ab, Banken brauchen länger) */
export const KULANZ_TAGE = 7;

export const euro = (cent) => `${(cent / 100).toFixed(2).replace('.', ',')} €`;
/** Preis in Cent; alte Konten zahlen die Hälfte (abgerundet auf ganze Cent) */
export const preis = (plan, og = false) => (og ? Math.floor(PLAENE[plan].cent / 2) : PLAENE[plan].cent);
