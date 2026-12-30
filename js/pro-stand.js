// Stand von Pro: Plan, Preise, was gratis geht und was davon verbraucht ist. Reine Rechnung, keine Oberfläche.
//
// WICHTIG: Noch liegt der Stand nur auf diesem Gerät (localStorage) und lässt sich dort ändern. Vor dem Einschalten
// (PRO_AN in js/pro-schalter.js) müssen `lesen`, `merken` und `kasse` an den Server: Stripe Checkout und Webhook,
// eine Tabelle je Konto, Zählen der Exporte dort. Alles andere in dieser Datei bleibt.
import { vorschau } from './pro-schalter.js';

export const PLAENE = {
  jahr: { name: '1 Jahr', cent: 2499, tage: 365, test: 7, imMonat: true },
  monat: { name: '30 Tage', cent: 499, tage: 30 },
  immer: { name: 'Für immer', cent: 4999 },
};
export const GRATIS = { exporte: 5, fotos: 3 };
const TAG = 86400e3;

export const euro = (cent) => `${(cent / 100).toFixed(2).replace('.', ',')} €`;
/** Preis in Cent; alte Konten zahlen die Hälfte (abgerundet auf ganze Cent) */
export const preis = (plan, og = false) => (og ? Math.floor(PLAENE[plan].cent / 2) : PLAENE[plan].cent);
export const monatVon = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const LEER = { art: 'gratis', plan: null, bis: null, og: false, geschenk: false, gekuendigt: false, erinnert: false, wartet: false, bezahltAm: null, zahl: { monat: '', exporte: 0, fotos: 0 }, vormonat: null };

/** Abgelaufenes und Monatswechsel nachziehen. Ändert `s` nicht, gibt den heutigen Stand zurück. */
export function aktuell(s, jetzt = new Date()) {
  const n = { ...LEER, ...s, zahl: { ...LEER.zahl, ...s?.zahl } };
  const monat = monatVon(jetzt);
  if (n.zahl.monat !== monat) {
    n.vormonat = n.zahl.monat ? n.zahl : null;
    n.zahl = { monat, exporte: 0, fotos: 0 };
  }
  if (n.bis && jetzt >= new Date(n.bis)) {
    // Testwoche vorbei: ohne Kündigung beginnt das bezahlte Jahr, sonst ist wieder Gratis
    if (n.art === 'test' && !n.gekuendigt) {
      const start = new Date(n.bis);
      Object.assign(n, { art: 'pro', bezahltAm: start.toISOString(), bis: new Date(+start + PLAENE[n.plan].tage * TAG).toISOString() });
    }
    if (jetzt >= new Date(n.bis)) Object.assign(n, { art: 'gratis', plan: null, bis: null, gekuendigt: false, erinnert: false });
  }
  return n;
}
export const istPro = (s) => s.art !== 'gratis' && !s.wartet;
/** Was in diesem Monat noch geht; mit Pro ohne Ende */
export const uebrig = (s, was) => (istPro(s) ? Infinity : Math.max(0, GRATIS[was] - s.zahl[was]));
/** Tage bis zum Ende, aufgerundet */
export const tageBis = (s, jetzt = new Date()) => (s.bis ? Math.ceil((new Date(s.bis) - jetzt) / TAG) : Infinity);

// ------------------------------------------------------------------ Speicher (nur bis der Server da ist)
const KEY = 'handschrift.pro.vorschau';
export function lesen() {
  try {
    return aktuell(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch (_) {
    return aktuell(null);
  }
}
export function merken(neu) {
  const s = aktuell({ ...lesen(), ...neu });
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* voll oder privat: gilt dann bis zum Neuladen nicht */ }
  document.dispatchEvent(new CustomEvent('handschrift:pro', { detail: s }));
  return s;
}
export function zaehlen(was, n = 1) {
  const s = lesen();
  return merken({ zahl: { ...s.zahl, [was]: s.zahl[was] + n } });
}

// ------------------------------------------------------------------ Kasse
const nurVorschau = () => {
  if (!vorschau()) throw new Error('Bezahlen ist noch nicht eingerichtet.');
};
const inTagen = (n) => new Date(Date.now() + n * TAG).toISOString();
export const kasse = {
  /** @returns {Promise<'test'|'pro'|'wartet'>} */
  async bestellen({ plan, zahlart }) {
    nurVorschau(); // hier kommt Stripe Checkout hin
    const p = PLAENE[plan];
    const og = lesen().og;
    if (zahlart === 'Überweisung') {
      merken({ art: 'pro', plan, wartet: true, bis: p.tage ? inTagen(p.tage) : null, gekuendigt: false });
      return 'wartet';
    }
    if (p.test && !og) {
      merken({ art: 'test', plan, wartet: false, bis: inTagen(p.test), gekuendigt: false, erinnert: false });
      return 'test';
    }
    merken({ art: 'pro', plan, wartet: false, bis: p.tage ? inTagen(p.tage) : null, gekuendigt: false, bezahltAm: new Date().toISOString() });
    return 'pro';
  },
  async kuendigen() {
    nurVorschau();
    return merken({ gekuendigt: true });
  },
  /** Alte Konten: ein Monat geschenkt, ohne Zahlungsart, endet von selbst */
  async geschenk() {
    nurVorschau();
    return merken({ art: 'pro', plan: 'monat', geschenk: true, bis: inTagen(30), bezahltAm: null });
  },
};
