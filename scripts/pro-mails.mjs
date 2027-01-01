// Mails zu Pro über Resend (https://resend.com). Ohne Schlüssel (Secret RESEND_API_KEY) passiert nichts.
// Resend kann Mails selbst zu einem späteren Zeitpunkt schicken: So kommt die Erinnerung zwei Tage vor der Zahlung ohne Zeitplan.
import { PLAENE, euro } from '../js/pro-plaene.js';

const VON = 'Handschrift <pro@deinehandschrift.com>';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const datum = (ms, en) => new Date(ms).toLocaleDateString(en ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
const geld = (cent, en) => (en ? `€${(cent / 100).toFixed(2)}` : euro(cent));
const NAME_EN = { jahr: '1 year', monat: '30 days', immer: 'forever' };

const WIDERRUF = {
  de: (bis) => `Widerruf: Du kannst deine Bestellung bis zum ${bis} ohne Grund widerrufen. Das geht in der App unter „Konto“ mit dem Knopf „Vertrag widerrufen“ oder mit einer Antwort auf diese Mail. Du bekommst dann dein ganzes Geld auf demselben Weg zurück.`,
  en: (bis) => `Withdrawal: you can withdraw from your order until ${bis} without giving a reason. Use the button “Withdraw from contract” under “Account” in the app, or reply to this email. You then get all your money back the same way you paid.`,
};

/** @returns {{ betreff: string, text: string[] }} */
export function mail(art, o) {
  const en = o.sprache === 'en';
  const plan = en ? NAME_EN[o.plan] : PLAENE[o.plan]?.name;
  const p = o.cent == null ? '' : geld(o.cent, en);
  const bis = o.bis ? datum(o.bis, en) : '';
  const w = o.widerruf ? [WIDERRUF[en ? 'en' : 'de'](datum(o.widerruf, en))] : [];
  const konto = en ? 'Open the app, tap “Account”.' : 'Öffne die App und tipp auf „Konto“.';
  const M = {
    test: en
      ? ['Your trial is on', [`You have ordered Handschrift Pro, ${plan}. It is free until ${bis}, then you pay ${p} once. After one year Pro ends by itself.`, `You can cancel any time before that and pay nothing. ${konto}`, ...w]]
      : ['Deine Testwoche läuft', [`Du hast Handschrift Pro bestellt, ${plan}. Bis zum ${bis} ist es gratis, dann zahlst du einmal ${p}. Nach einem Jahr endet Pro von selbst.`, `Bis dahin kannst du jederzeit kündigen und zahlst nichts. ${konto}`, ...w]],
    gekauft: en
      ? ['You have Pro', [`Thank you for your order: Handschrift Pro, ${plan}, ${p}, paid once.`, o.plan === 'immer' ? 'You will never be charged again.' : `Pro is on until ${bis} and then ends by itself.`, ...w]]
      : ['Du hast Pro', [`Danke für deine Bestellung: Handschrift Pro, ${plan}, einmal ${p}.`, o.plan === 'immer' ? 'Es wird nie wieder etwas abgebucht.' : `Pro ist bis zum ${bis} an und endet dann von selbst.`, ...w]],
    erinnerung: en
      ? ['2 trial days left', [`On ${bis} you pay ${p} once for a year of Handschrift Pro.`, `Don’t want that? Cancel before then and you pay nothing. ${konto}`]]
      : ['Noch 2 Tage testen', [`Am ${bis} zahlst du einmal ${p} für ein Jahr Handschrift Pro.`, `Du willst das nicht? Dann kündige vorher, und du zahlst nichts. ${konto}`]],
    gekuendigt: en
      ? ['Cancelled', [`We have received your cancellation on ${datum(o.jetzt, en)}. Handschrift Pro stays open until ${bis} and then ends. You will not be charged again.`, 'Your handwriting and all your pages stay.']]
      : ['Gekündigt', [`Deine Kündigung ist am ${datum(o.jetzt, en)} bei uns angekommen. Handschrift Pro bleibt bis zum ${bis} offen und endet dann. Es wird nichts mehr abgebucht.`, 'Deine Schrift und alle Blätter bleiben dir.']],
    widerrufen: en
      ? ['Withdrawn', [`We have received your withdrawal on ${datum(o.jetzt, en)}. Handschrift Pro is off.`, o.cent ? `You get ${p} back the same way you paid. This usually takes 5 to 10 days.` : 'Nothing was charged.']]
      : ['Widerrufen', [`Dein Widerruf ist am ${datum(o.jetzt, en)} bei uns angekommen. Handschrift Pro ist aus.`, o.cent ? `Du bekommst ${p} auf demselben Weg zurück. Das dauert meist 5 bis 10 Tage.` : 'Es wurde nichts abgebucht.']],
    fehlgeschlagen: en
      ? ['Your payment did not go through', [`We could not charge ${p} for Handschrift Pro.`, 'If you want to keep Pro, order it again in the app. If not, you don’t have to do anything.']]
      : ['Deine Zahlung hat nicht geklappt', [`Wir konnten die ${p} für Handschrift Pro nicht abbuchen.`, 'Willst du Pro behalten, bestell es in der App noch einmal. Wenn nicht, musst du nichts tun.']],
  };
  const [betreff, text] = M[art];
  return { betreff, text };
}

const html = (titel, absaetze, fuss) => `<!doctype html><html><body style="margin:0;background:#f4f2ec;padding:24px 12px;font:16px/1.5 -apple-system,'Segoe UI',system-ui,sans-serif;color:#1d2433">
<div style="max-width:520px;margin:auto;background:#fffefb;border:1px solid #e4e0d6;border-radius:16px;padding:24px"><h1 style="margin:0 0 12px;font-size:24px;color:#2b4acb">${esc(titel)}</h1>
${absaetze.map((a) => `<p style="margin:0 0 12px">${esc(a)}</p>`).join('\n')}</div><p style="max-width:520px;margin:12px auto;font-size:13px;color:#565d6d">${esc(fuss)}</p></body></html>`;

/**
 * Mail schicken oder für später vormerken (wann, ms). Fehler werden nur gemeldet: Am Kauf ändert eine fehlende Mail nichts.
 * @returns {Promise<string|null>} Nummer bei Resend, zum Zurückziehen
 */
export async function schicken(env, doFetch, an, art, o, wann) {
  if (!env.RESEND_API_KEY || !an) return null;
  const { betreff, text } = mail(art, o);
  const fuss = `Handschrift · deinehandschrift.com · ${env.PRO_ANBIETER || 'Anbieter: deinehandschrift.com/impressum'}`;
  const testet = env.PRO_GELD !== 'echt' ? '[Test] ' : '';
  try {
    const r = await doFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.PRO_MAIL_VON || VON, to: [an], reply_to: 'kontakt@deinehandschrift.com', subject: testet + betreff, text: `${[betreff, ...text].join('\n\n')}\n\n--\n${fuss}`, html: html(betreff, text, fuss), ...(wann ? { scheduled_at: new Date(wann).toISOString() } : {}) }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}`);
    return (await r.json())?.id || null;
  } catch (err) {
    console.error('pro: Mail nicht verschickt', art, err?.message);
    return null;
  }
}

/** Vorgemerkte Mail zurückziehen */
export async function zurueckziehen(env, doFetch, id) {
  if (!env.RESEND_API_KEY || !id) return;
  await doFetch(`https://api.resend.com/emails/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}` } }).catch((err) => console.error('pro: Mail nicht zurückgezogen', err?.message));
}
