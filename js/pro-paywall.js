// Paywall: Plan wählen, prüfen und bestellen. Danach läuft die passende Szene (js/szene.js).
// Regeln (Recherche Dezember 2026): Preis und Ende stehen immer dabei, Schließen geht sofort, kein Countdown, keine
// Aufforderung an Kinder zu kaufen, der Bestellknopf heißt „Zahlungspflichtig bestellen“.
import { PLAENE, euro, istPro, kasse, lesen, preis } from './pro-stand.js';
import { sprache, szene, tag } from './szene.js';
import { t } from './sprache.js';
import { toast } from './util.js';

const geld = (cent) => t(euro(cent)); // Preis allein: der Übersetzer fasst Texte ohne Buchstaben sonst nicht an

const HAKEN = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9.5l4 4L15 4.5"/></svg>';
const KREUZ = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const PFEIL = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 3.5L6 10l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SPUR = '<svg class="pw-spur" viewBox="0 0 350 30" aria-hidden="true"><path d="M12 15l14-9 14 18 14-18 14 18 14-18 14 18 14-18 14 18 14-18 14 18 14-18 13 9" stroke="#2b4acb"/><path d="M175 15l14-9 14 18 14-18 14 18 14-18 14 18 14-18 14 18 14-18 14 18 14-18 9 9" stroke="#c3cdf1"/><circle cx="12" cy="15" r="9" fill="#2b4acb"/><circle cx="175" cy="15" r="9" fill="#f5c542" stroke="#1d2433" stroke-width="2"/><circle cx="338" cy="15" r="9" fill="#fffefb" stroke="#1d2433" stroke-width="2"/></svg>';

/** Warum die Paywall aufgeht: Bild, Überschrift, Satz darunter */
const ANLASS = {
  limit: ['start', 'Schreib ohne Limit.', 'Deine Gratis-Exporte für diesen Monat sind verbraucht. Mit Pro geht es gleich weiter.'],
  foto: ['start', 'Mehr Fotos?', 'Deine Gratis-Fotos für diesen Monat sind verbraucht. Mit Pro geht es gleich weiter.'],
  arbeitsblatt: ['arbeitsblatt', 'Dein Blatt ist fertig.', 'Mit Pro speicherst du es, und jedes weitere auch.'],
  mindmap: ['mindmap', 'Deine Mindmap ist fertig.', 'Mit Pro speicherst du sie, und jede weitere auch.'],
  zeitstrahl: ['zeitstrahl', 'Dein Zeitstrahl ist fertig.', 'Mit Pro speicherst du ihn, und jeden weiteren auch.'],
  chat: ['text', 'Deine Schrift in ChatGPT.', 'Mit Pro schreiben ChatGPT und Claude direkt in deiner Handschrift.'],
  konto: ['text', 'Handschrift Pro', 'Alles ohne Limit.'],
};
const KANN = ['So viele Exporte, wie du willst', 'Direkt in ChatGPT und Claude schreiben', 'Arbeitsblätter ausfüllen lassen', 'Mindmaps und Zeitstrahlen', 'Fotos in Handschrift, ohne Limit'];
const ZAHLART = ['PayPal', 'Karte', 'Apple Pay oder Google Pay', 'Überweisung'];

function stil() {
  if (document.getElementById('pro-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = Object.assign(document.createElement('link'), { id: 'pro-css', rel: 'stylesheet', href: new URL('../css/pro.css', import.meta.url).href });
    l.onload = l.onerror = ok;
    document.head.append(l);
  });
}
export { stil as proStil };

const texte = (plan, og, bank) => {
  const p = euro(preis(plan, og));
  const test = !!PLAENE[plan].test && !og && !bank;
  const am = tag(PLAENE.jahr.test);
  return {
    p, test, am,
    knopf: PLAENE[plan].test && !og ? '7 Tage gratis testen' : 'Weiter zur Bestellung',
    kurz: PLAENE[plan].test && !og ? `Heute 0 €, am ${am} einmal ${p}. Vorher abbrechen kostet nichts.` : plan === 'jahr' ? `Einmal ${p}, endet nach einem Jahr von selbst.` : plan === 'monat' ? `Einmal ${p}, endet nach 30 Tagen von selbst.` : `Einmal ${p}. Pro, solange es die App gibt.`,
    lang: (test ? `7 Tage gratis, dann am ${am} einmal ${p} für ein Jahr. Danach endet Pro von selbst.` : plan === 'jahr' ? 'Einmal zahlen, ein Jahr Pro. Danach endet es von selbst.' : plan === 'monat' ? 'Einmal zahlen, 30 Tage Pro. Danach endet es von selbst.' : 'Einmal zahlen. Pro, solange es die App gibt.') + (bank ? ' Bei Überweisung gibt es keine Testzeit, und Pro startet, sobald das Geld da ist.' : ''),
  };
};

/** @returns {Promise<boolean>} true, wenn danach Pro an ist */
export async function paywall(grund = 'konto') {
  if (document.getElementById('paywall')) return false;
  await Promise.all([stil(), sprache()]);
  const og = lesen().og;
  const [bild, titel, satz] = ANLASS[grund] || ANLASS.konto;
  const s = { seite: 'plan', plan: 'jahr', zahlart: 'PayPal', sofort: false, fehlt: false, laeuft: false };
  const dlg = document.createElement('dialog');
  dlg.id = 'paywall';
  dlg.className = 'pw';
  dlg.setAttribute('aria-labelledby', 'pw-titel');

  const planKnopf = (k) => {
    const p = PLAENE[k];
    const alt = og ? `<s>${geld(p.cent)}</s> ` : '';
    const breit = k === 'jahr';
    return `<button type="button" class="pw-plan${breit ? ' breit' : ''}" data-plan="${k}" aria-pressed="${s.plan === k}">
      <span><b>${p.name}</b>${breit && !og ? '<em>7 Tage gratis testen</em>' : ''}</span>
      <span class="pw-preis"><b>${alt}${geld(preis(k, og))}</b>${breit ? `<small>nur ${euro(Math.round(preis(k, og) / 12))} im Monat</small>` : ''}</span></button>`;
  };
  const seitePlan = () => {
    const x = texte(s.plan, og, false);
    return `<div class="pw-links"><div class="pw-blatt"><img src="img/beispiele/${bild}.svg" alt=""></div><img class="pw-zack" src="img/maskottchen/zack-zeigen.svg" alt="" width="150" height="150">
        <h2 id="pw-titel" tabindex="-1">${titel}</h2><p>${satz} <b>Kein Abo, Pro endet von selbst.</b></p></div>
      <div class="pw-rechts"><div class="pw-rollt">
        <ul class="pw-kann">${KANN.map((k) => `<li>${HAKEN}<span>${k}</span></li>`).join('')}</ul>
        <div role="group" aria-label="Plan wählen" class="pw-plaene">${planKnopf('jahr')}${planKnopf('monat')}${planKnopf('immer')}</div>
        ${x.test ? `<div class="pw-zeit">${SPUR}<div><span><b>Heute</b><br>Pro ist an, 0 €</span><span><b>${tag(5)}</b><br>Wir erinnern dich</span><span><b>${x.am}</b><br>Einmal ${x.p}</span></div></div>` : ''}
      </div><div class="pw-fuss"><button type="button" class="pw-haupt" data-weiter>${x.knopf}</button><p>${x.kurz}</p></div></div>`;
  };
  const seiteBestellen = () => {
    const bank = s.zahlart === 'Überweisung';
    const x = texte(s.plan, og, bank);
    return `<div class="pw-bestellen"><div class="pw-rollt"><div class="pw-kopf"><button type="button" class="pw-ikon" data-zurueck aria-label="Zurück">${PFEIL}</button><h2 id="pw-titel" tabindex="-1">Prüfen und bestellen</h2></div>
        <fieldset><legend>Womit?</legend><div class="pw-arten">${ZAHLART.map((z) => `<label><input type="radio" name="pw-art" value="${z}"${z === s.zahlart ? ' checked' : ''}><span>${z}</span></label>`).join('')}<p>Die sichere Eingabe kommt von Stripe. Wir sehen deine Zahlungsdaten nie.</p></div></fieldset>
        <label class="pw-haken"><input type="checkbox" data-sofort${s.sofort ? ' checked' : ''}><span>Pro soll sofort starten, nicht erst nach der Widerrufsfrist von 14 Tagen. Widerrufen kann ich trotzdem.</span></label>
        ${s.fehlt ? '<p role="alert" class="pw-fehlt">Setz das Häkchen, dann ist Pro gleich da.</p>' : ''}
        <p class="pw-klein">Es gelten die <a href="./agb.html" target="_blank" rel="noopener">AGB</a>. Lies auch die Widerrufsbelehrung darin und den <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>.</p></div>
      <div class="pw-fuss links"><div class="pw-zeile"><b>Handschrift Pro, ${PLAENE[s.plan].name}</b><b>${geld(preis(s.plan, og))}</b></div><div class="pw-zeile gut"><span>Heute zahlst du</span><span>${geld(x.test ? 0 : preis(s.plan, og))}</span></div><p>${x.lang}</p>
        <button type="button" class="pw-haupt" data-bestellen${s.laeuft ? ' disabled' : ''}>Zahlungspflichtig bestellen</button></div></div>`;
  };

  const zeigen = (fokus) => {
    dlg.innerHTML = `<div class="pw-in ${s.seite}">${s.seite === 'plan' ? seitePlan() : seiteBestellen()}<button type="button" class="pw-ikon pw-zu" data-zu aria-label="Schließen">${KREUZ}</button></div>`;
    dlg.querySelector(fokus || '#pw-titel')?.focus();
  };
  return new Promise((fertig) => {
    let ergebnis = null;
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('zu' in b.dataset) return dlg.close();
      if (b.dataset.plan) return (s.plan = b.dataset.plan), zeigen(`[data-plan="${s.plan}"]`);
      if ('weiter' in b.dataset) return (s.seite = 'bestellen'), zeigen();
      if ('zurueck' in b.dataset) return (s.seite = 'plan'), zeigen();
      if (!('bestellen' in b.dataset) || s.laeuft) return;
      if (!s.sofort) return (s.fehlt = true), zeigen('[data-sofort]');
      s.laeuft = b.disabled = true;
      try {
        ergebnis = await kasse.bestellen({ plan: s.plan, zahlart: s.zahlart });
        dlg.close();
      } catch (err) {
        s.laeuft = b.disabled = false;
        toast(err?.message || 'Das hat nicht geklappt. Versuch es noch einmal.', 'error', 6000);
      }
    });
    dlg.addEventListener('change', (e) => {
      if (e.target.name === 'pw-art') (s.zahlart = e.target.value), zeigen(`[value="${s.zahlart}"]`);
      else if ('sofort' in e.target.dataset) (s.sofort = e.target.checked), (s.fehlt = false), zeigen('[data-sofort]');
    });
    dlg.addEventListener('close', async () => {
      dlg.remove();
      if (ergebnis === 'test') await szene('testwoche', { preis: euro(preis(s.plan, og)) });
      else if (ergebnis === 'pro') await szene('main', { sub: s.plan === 'immer' ? 'Bezahlt. Fertig. Nie wieder etwas zahlen.' : `Bis ${tag(PLAENE[s.plan].tage, { day: 'numeric', month: 'long', year: 'numeric' })}. Endet von selbst.` });
      else if (ergebnis === 'wartet') toast('Sobald deine Überweisung da ist, geht es los. Die Bankdaten kommen per Mail.', 'ok', 8000);
      fertig(istPro(lesen()));
    });
    document.body.append(dlg);
    zeigen();
    dlg.showModal();
    dlg.querySelector('#pw-titel').focus();
  });
}
