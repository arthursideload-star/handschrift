// Mails zu Pro. Zwei Wege:
//   Resend (https://resend.com, Secret RESEND_API_KEY): an alle. Kann Mails selbst für später vormerken, so kommt die Erinnerung
//     zwei Tage vor der Zahlung ohne Zeitplan.
//   Cloudflare (Bindung EMAIL), wenn der Schlüssel fehlt: im Gratis-Tarif nur an bestätigte Adressen des Cloudflare-Kontos, also
//     an uns selbst. Reicht für die Testseite. Die Erinnerung verschickt dann erinnern() in scripts/pro-handler.mjs.
import { PLAENE, euro } from '../js/pro-plaene.js';

const VON = 'pro@deinehandschrift.com';
const ANTWORT = 'kontakt@deinehandschrift.com';
export const SPAETER = 'spaeter'; // vorgemerkt in unserer Datenbank statt bei Resend
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const datum = (ms, en) => new Date(ms).toLocaleDateString(en ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
const zeit = (ms, en) => new Date(ms).toLocaleTimeString(en ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const zeitpunkt = (ms, en) => (en ? `${datum(ms, en)} at ${zeit(ms, en)}` : `${datum(ms)} um ${zeit(ms)} Uhr`);
const geld = (cent, en) => (en ? `€${(cent / 100).toFixed(2)}` : euro(cent));
const NAME_EN = { jahr: '1 year', monat: '30 days', immer: 'forever' };

const WIDERRUF = {
  de: (bis) => `Widerruf: Du kannst deine Bestellung bis zum ${bis} ohne Grund widerrufen. Das geht in der App unter „Konto“ mit dem Knopf „Vertrag widerrufen“ oder mit einer Antwort auf diese Mail. Du bekommst dann dein ganzes Geld auf demselben Weg zurück.`,
  en: (bis) => `Withdrawal: you can withdraw from your order until ${bis} without giving a reason. Use the button “Withdraw from contract” under “Account” in the app, or reply to this email. You then get all your money back the same way you paid.`,
};

// Muster-Widerrufsbelehrung (Anlage 1 zu Art. 246a § 1 Abs. 2 EGBGB, Fassung vom 22.10.2026). Steht wörtlich auch in
// pro-bedingungen.html und gehört in jede Bestellbestätigung. Nicht umformulieren: Nur der amtliche Wortlaut ist sicher.
export const VERKAEUFER = 'Arthur Frank, Hans-Sachs-Straße 12, 14471 Potsdam, Telefon: [Nummer], E-Mail: kontakt@deinehandschrift.com';
export const BELEHRUNG = (verkaeufer) => [
  'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.',
  'Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.',
  `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${verkaeufer}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist. Sie können Ihr Widerrufsrecht auch online unter deinehandschrift.com im Fenster „Konto“ mit dem Knopf „Vertrag widerrufen“ ausüben. Wenn Sie diese Online-Funktion nutzen, übermitteln wir Ihnen auf einem dauerhaften Datenträger (z. B. durch eine E-Mail) unverzüglich eine Eingangsbestätigung mit Informationen zum Inhalt der Widerrufserklärung sowie dem Datum und der Uhrzeit ihres Eingangs.`,
  'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.',
  'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.',
];
export const FORMULAR = (verkaeufer) => [
  'Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.',
  `An ${verkaeufer}`,
  'Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)',
  'Bestellt am (*)/erhalten am (*)', 'Name des/der Verbraucher(s)', 'Anschrift des/der Verbraucher(s)',
  'Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)', 'Datum', '(*) Unzutreffendes streichen.',
];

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
      ? ['Cancelled', [`We received your cancellation on ${zeitpunkt(o.jetzt, en)}. You cancelled: Handschrift Pro, ${plan}. Pro stays open until ${bis} and then ends. You will not be charged again.`, 'Your handwriting and all your pages stay.']]
      : ['Gekündigt', [`Deine Kündigung ist am ${zeitpunkt(o.jetzt, en)} bei uns angekommen. Gekündigt hast du: Handschrift Pro, ${plan}. Pro bleibt bis zum ${bis} offen und endet dann. Es wird nichts mehr abgebucht.`, 'Deine Schrift und alle Blätter bleiben dir.']],
    widerrufen: en
      ? ['Withdrawn', [`We received your withdrawal on ${zeitpunkt(o.jetzt, en)}. Handschrift Pro is off.`, `You withdrew from: Handschrift Pro, ${plan}, ordered on ${datum(o.bestellt, en)}. Account: ${o.konto || '–'}.${o.name ? ` Name: ${o.name}.` : ''}`, o.cent ? `You get ${p} back the same way you paid. This usually takes 5 to 10 days.` : 'Nothing was charged.']]
      : ['Widerrufen', [`Dein Widerruf ist am ${zeitpunkt(o.jetzt, en)} bei uns angekommen. Handschrift Pro ist aus.`, `Widerrufen hast du: Handschrift Pro, ${plan}, bestellt am ${datum(o.bestellt)}. Konto: ${o.konto || '–'}.${o.name ? ` Name: ${o.name}.` : ''}`, o.cent ? `Du bekommst ${p} auf demselben Weg zurück. Das dauert meist 5 bis 10 Tage.` : 'Es wurde nichts abgebucht.']],
    fehlgeschlagen: en
      ? ['Your payment did not go through', [`We could not charge ${p} for Handschrift Pro.`, 'If you want to keep Pro, order it again in the app. If not, you don’t have to do anything.']]
      : ['Deine Zahlung hat nicht geklappt', [`Wir konnten die ${p} für Handschrift Pro nicht abbuchen.`, 'Willst du Pro behalten, bestell es in der App noch einmal. Wenn nicht, musst du nichts tun.']],
  };
  const [betreff, text] = M[art];
  if (o.widerruf) text.push(en ? 'You asked for Pro to start right away, not only after the 14 days.' : 'Du wolltest, dass Pro sofort startet, nicht erst nach den 14 Tagen.');
  return { betreff, text };
}

const html = (titel, absaetze, fuss, recht) => `<!doctype html><html><body style="margin:0;background:#f4f2ec;padding:24px 12px;font:16px/1.5 -apple-system,'Segoe UI',system-ui,sans-serif;color:#1d2433">
<div style="max-width:520px;margin:auto;background:#fffefb;border:1px solid #e4e0d6;border-radius:16px;padding:24px"><h1 style="margin:0 0 12px;font-size:24px;color:#2b4acb">${esc(titel)}</h1>
${absaetze.map((a) => `<p style="margin:0 0 12px">${esc(a)}</p>`).join('\n')}</div>${recht.length ? `<div style="max-width:520px;margin:16px auto;font-size:13px;color:#565d6d">${recht.map((a) => `<p style="margin:0 0 8px">${esc(a)}</p>`).join('\n')}</div>` : ''}<p style="max-width:520px;margin:12px auto;font-size:13px;color:#565d6d">${esc(fuss)}</p></body></html>`;

/**
 * Mail schicken oder für später vormerken (wann, ms). Fehler werden nur gemeldet: Am Kauf ändert eine fehlende Mail nichts.
 * @returns {Promise<string|null>} Nummer bei Resend zum Zurückziehen, oder SPAETER
 */
export async function schicken(env, doFetch, an, art, o, wann) {
  const cloudflare = !env.RESEND_API_KEY && typeof env.EMAIL?.send === 'function';
  if ((!env.RESEND_API_KEY && !cloudflare) || !an) return null;
  if (cloudflare && wann) return SPAETER;
  const { betreff, text } = mail(art, o);
  const fuss = `Handschrift · deinehandschrift.com · ${env.PRO_ANBIETER || 'Anbieter: deinehandschrift.com/impressum'}`;
  const testet = env.PRO_GELD !== 'echt' ? '[Test] ' : '';
  const von = env.PRO_MAIL_VON || VON;
  const subject = testet + betreff;
  const verkaeufer = env.PRO_ANBIETER || VERKAEUFER;
  const recht = o.widerruf ? ['Widerrufsbelehrung', ...BELEHRUNG(verkaeufer), 'Muster-Widerrufsformular', ...FORMULAR(verkaeufer)] : []; // § 312f BGB: muss in der Mail selbst stehen
  const klar = `${[betreff, ...text, ...recht].join('\n\n')}\n\n--\n${fuss}`;
  const bunt = html(betreff, text, fuss, recht);
  try {
    if (cloudflare) {
      await env.EMAIL.send({ to: an, from: { email: von, name: 'Handschrift' }, replyTo: ANTWORT, subject, text: klar, html: bunt });
      return null;
    }
    const r = await doFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `Handschrift <${von}>`, to: [an], reply_to: ANTWORT, subject, text: klar, html: bunt, ...(wann ? { scheduled_at: new Date(wann).toISOString() } : {}) }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}`);
    return (await r.json())?.id || null;
  } catch (err) {
    console.error('pro: Mail nicht verschickt', art, err?.code || err?.message); // nie die Adresse
    return null;
  }
}

/** Vorgemerkte Mail zurückziehen */
export async function zurueckziehen(env, doFetch, id) {
  if (!env.RESEND_API_KEY || !id || id === SPAETER) return;
  await doFetch(`https://api.resend.com/emails/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}` } }).catch((err) => console.error('pro: Mail nicht zurückgezogen', err?.message));
}
