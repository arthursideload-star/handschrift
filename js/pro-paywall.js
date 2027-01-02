// Paywall: Plan wählen, prüfen, bestellen. Bezahlt wird auf der Seite von Stripe.
// Regeln (Recherche Dezember 2026): Preis und Ende stehen immer dabei, Schließen geht sofort, kein Countdown, keine
// Aufforderung an Kinder zu kaufen, der Bestellknopf heißt „Zahlungspflichtig bestellen“.
import { PLAENE, euro, kasse, laden, lesen, preis } from './pro-stand.js';
import { sprache, tag } from './szene.js';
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

function stil() {
  if (document.getElementById('pro-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = Object.assign(document.createElement('link'), { id: 'pro-css', rel: 'stylesheet', href: new URL('../css/pro.css', import.meta.url).href });
    l.onload = l.onerror = ok;
    document.head.append(l);
  });
}
export { stil as proStil };

const texte = (plan, cent, test) => {
  const p = euro(cent);
  const am = tag(PLAENE.jahr.test);
  return {
    p, test, am,
    knopf: test ? '7 Tage gratis testen' : 'Weiter zur Bestellung',
    kurz: test ? `Heute 0 €, am ${am} einmal ${p}. Vorher abbrechen kostet nichts.` : plan === 'jahr' ? `Einmal ${p}, endet nach einem Jahr von selbst.` : plan === 'monat' ? `Einmal ${p}, endet nach 30 Tagen von selbst.` : `Einmal ${p}. Pro, solange es die App gibt.`,
    lang: test ? `7 Tage gratis, dann am ${am} einmal ${p} für ein Jahr. Danach endet Pro von selbst.` : plan === 'jahr' ? 'Einmal zahlen, ein Jahr Pro. Danach endet es von selbst.' : plan === 'monat' ? 'Einmal zahlen, 30 Tage Pro. Danach endet es von selbst.' : 'Einmal zahlen. Pro, solange es die App gibt.',
  };
};

const TESTKARTE = '4242 4242 4242 4242';
const sicher = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * Bezahlt wird auf der Seite von Stripe. Zurück geht es mit ?pro=fertig, dann übernimmt js/pro-anlaesse.js.
 * @param o.code  gleich das Feld für einen Code zeigen, mit diesem Text darin
 */
export async function paywall(grund = 'konto', { code } = {}) {
  if (document.getElementById('paywall')?.open) return;
  await Promise.all([stil(), sprache()]);
  let { og, testFrei, rabatt } = lesen();
  const kostet = (plan) => preis(plan, og, rabatt?.prozent);
  const mitTest = (plan) => !!PLAENE[plan].test && testFrei;
  const [bild, titel, satz] = ANLASS[grund] || ANLASS.konto;
  const s = { seite: code == null ? 'plan' : 'code', plan: 'jahr', sofort: false, fehlt: false, laeuft: false, link: '', code: code || '', codeFehler: '' };
  const dlg = document.createElement('dialog');
  dlg.id = 'paywall';
  dlg.className = 'pw';
  dlg.setAttribute('aria-labelledby', 'pw-titel');

  const planKnopf = (k) => {
    const p = PLAENE[k];
    const alt = og || rabatt ? `<s>${geld(p.cent)}</s> ` : '';
    const breit = k === 'jahr';
    return `<button type="button" class="pw-plan${breit ? ' breit' : ''}" data-plan="${k}" aria-pressed="${s.plan === k}">
      <span><b>${p.name}</b>${mitTest(k) ? '<em>7 Tage gratis testen</em>' : ''}</span>
      <span class="pw-preis"><b>${alt}${geld(kostet(k))}</b>${breit ? `<small>nur ${euro(Math.round(kostet(k) / 12))} im Monat</small>` : ''}</span></button>`;
  };
  const seitePlan = () => {
    const x = texte(s.plan, kostet(s.plan), mitTest(s.plan));
    return `<div class="pw-links"><div class="pw-blatt"><img src="img/beispiele/${bild}.svg" alt=""></div><img class="pw-zack" src="img/maskottchen/zack-zeigen.svg" alt="" width="150" height="150">
        <h2 id="pw-titel" tabindex="-1">${titel}</h2><p>${satz} <b>Kein Abo, Pro endet von selbst.</b></p></div>
      <div class="pw-rechts"><div class="pw-rollt">
        <ul class="pw-kann">${KANN.map((k) => `<li>${HAKEN}<span>${k}</span></li>`).join('')}</ul>
        ${rabatt ? `<p class="pw-rabatt">Dein Code ist drin: ${rabatt.prozent} % weniger</p>` : ''}
        <div role="group" aria-label="Plan wählen" class="pw-plaene">${planKnopf('jahr')}${planKnopf('monat')}${planKnopf('immer')}</div>
        ${x.test ? `<div class="pw-zeit">${SPUR}<div><span><b>Heute</b><br>Pro ist an, 0 €</span><span><b>${tag(5)}</b><br>Wir erinnern dich</span><span><b>${x.am}</b><br>Einmal ${x.p}</span></div></div>` : ''}
      </div><div class="pw-fuss"><button type="button" class="pw-haupt" data-weiter>${x.knopf}</button><p>${x.kurz}</p>${rabatt ? '' : '<button type="button" class="pw-link" data-code>Code einlösen</button>'}</div></div>`;
  };
  const seiteCode = () => `<form class="pw-bestellen" novalidate><div class="pw-rollt"><div class="pw-kopf"><button type="button" class="pw-ikon" data-zurueck aria-label="Zurück">${PFEIL}</button><h2 id="pw-titel" tabindex="-1">Code einlösen</h2></div>
        <label class="pw-code">Dein Code<input name="code" value="${sicher(s.code)}" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"${s.codeFehler ? ' aria-invalid="true" aria-describedby="pw-codefehler"' : ''}></label>
        ${s.codeFehler ? `<p role="alert" class="pw-fehlt" id="pw-codefehler">${sicher(s.codeFehler)}</p>` : ''}
        <p>Mit einem Gratis-Code ist Pro sofort an, ganz ohne Karte. Ein Rabatt gilt für deine nächste Bestellung.</p></div>
      <div class="pw-fuss"><button type="submit" class="pw-haupt"${s.laeuft ? ' disabled' : ''}>${s.laeuft ? 'Einen Moment …' : 'Einlösen'}</button></div></form>`;
  const seiteBestellen = () => {
    const x = texte(s.plan, kostet(s.plan), mitTest(s.plan));
    return `<div class="pw-bestellen"><div class="pw-rollt"><div class="pw-kopf"><button type="button" class="pw-ikon" data-zurueck aria-label="Zurück">${PFEIL}</button><h2 id="pw-titel" tabindex="-1">Prüfen und bestellen</h2></div>
        <div class="pw-kasten"><div class="pw-zeile"><b>Handschrift Pro, ${PLAENE[s.plan].name}</b><b>${geld(kostet(s.plan))}</b></div><div class="pw-zeile gut"><span>Heute zahlst du</span><span>${geld(x.test ? 0 : kostet(s.plan))}</span></div><p>${x.lang}</p></div>
        ${lesen().kasse === 'test' ? `<div class="pw-kasten pw-test"><b>Testseite: Hier fließt kein echtes Geld.</b><p>Gib nicht deine echte Karte ein. Nimm diese Testkarte, ein Datum in der Zukunft und irgendeine Prüfnummer.</p><div class="pw-zeile"><code>${TESTKARTE}</code><button type="button" class="pw-link" data-testkarte>Nummer kopieren</button></div></div>` : ''}
        <div class="pw-kasten"><b>Womit du zahlst, wählst du gleich.</b><p>Zum Beispiel Karte, PayPal, Apple Pay oder Google Pay. Die sichere Seite kommt von Stripe. Wir sehen deine Zahlungsdaten nie.</p></div>
        <label class="pw-haken"><input type="checkbox" data-sofort${s.sofort ? ' checked' : ''}><span>Pro soll sofort starten, nicht erst nach der Widerrufsfrist von 14 Tagen. Widerrufen kann ich trotzdem.</span></label>
        ${s.fehlt ? '<p role="alert" class="pw-fehlt">Setz das Häkchen, dann ist Pro gleich da.</p>' : ''}
        <p class="pw-klein">Es gelten die <a href="./pro-bedingungen.html" target="_blank" rel="noopener">Bedingungen für Pro</a> und die <a href="./agb.html" target="_blank" rel="noopener">AGB</a>. Lies auch die <a href="./pro-bedingungen.html#widerruf" target="_blank" rel="noopener">Widerrufsbelehrung</a> und den <a href="./pro-bedingungen.html#datenschutz" target="_blank" rel="noopener">Datenschutz</a>.</p></div>
      <div class="pw-fuss"><button type="button" class="pw-haupt" data-bestellen${s.laeuft ? ' disabled' : ''}>${s.laeuft ? 'Einen Moment …' : 'Zahlungspflichtig bestellen'}</button>
        <button type="button" class="pw-link" data-teilen${s.laeuft ? ' disabled' : ''}>Jemand anders zahlt? Link kopieren</button></div></div>`;
  };
  const seiteLink = () => `<div class="pw-bestellen"><div class="pw-rollt"><div class="pw-kopf"><button type="button" class="pw-ikon" data-zurueck aria-label="Zurück">${PFEIL}</button><h2 id="pw-titel" tabindex="-1">Link zum Bezahlen</h2></div>
        <p>Schick den Link an die Person, die zahlt. Sie sieht dort den Preis und braucht kein Konto bei uns. Er gilt 24 Stunden.</p>
        <input class="pw-adresse" readonly aria-label="Link zum Bezahlen" value="${sicher(s.link)}">
        <p class="pw-wartet" role="status">Sobald bezahlt ist, geht Pro hier von selbst an.</p></div>
      <div class="pw-fuss"><button type="button" class="pw-haupt" data-kopieren>Link kopieren</button>${navigator.share ? '<button type="button" class="pw-link" data-senden>Link senden</button>' : ''}</div></div>`;

  const zeigen = (fokus) => {
    dlg.innerHTML = `<div class="pw-in ${s.seite === 'plan' ? 'plan' : 'bestellen'}">${{ plan: seitePlan, bestellen: seiteBestellen, link: seiteLink, code: seiteCode }[s.seite]()}<button type="button" class="pw-ikon pw-zu" data-zu aria-label="Schließen">${KREUZ}</button></div>`;
    dlg.querySelector(fokus || '#pw-titel')?.focus();
  };
  const kopieren = () => navigator.clipboard.writeText(s.link).then(() => toast('Link kopiert.', 'ok'), () => dlg.querySelector('.pw-adresse')?.select());
  /** Bestellung anlegen; teilen = Link für jemand anderen statt gleich selbst zahlen */
  async function bestellen(teilen) {
    if (s.laeuft) return;
    if (!s.sofort) return (s.fehlt = true), zeigen('[data-sofort]');
    s.laeuft = true;
    zeigen('#pw-titel');
    try {
      const url = await kasse.bestellen({ plan: s.plan, teilen });
      if (!teilen) return location.assign(url); // der Knopf bleibt gesperrt, bis die Seite von Stripe da ist
      Object.assign(s, { link: url, seite: 'link' });
      kopieren();
      warten();
    } catch (err) {
      toast(err?.message || 'Das hat nicht geklappt. Versuch es noch einmal.', 'error', 6000);
    }
    s.laeuft = false;
    zeigen();
  }
  async function einloesen() {
    if (s.laeuft) return;
    const feld = dlg.querySelector('[name="code"]');
    s.code = feld.value.trim();
    if (!s.code) return feld.focus();
    Object.assign(s, { laeuft: true, codeFehler: '' });
    zeigen();
    try {
      const neu = await kasse.einloesen(s.code);
      if (neu.momente.includes('main')) return dlg.close(); // Pro ist an, die Szene startet js/pro-anlaesse.js
      ({ og, testFrei, rabatt } = neu);
      s.seite = 'plan';
    } catch (err) {
      s.codeFehler = err?.message || 'Das hat nicht geklappt. Versuch es noch einmal.';
    }
    s.laeuft = false;
    if (dlg.isConnected) zeigen(s.seite === 'code' ? '[name="code"]' : undefined);
  }
  /** Solange der Link offen ist: alle paar Sekunden fragen, ob bezahlt wurde */
  async function warten() {
    while (dlg.isConnected && s.link) {
      await new Promise((r) => setTimeout(r, 8000));
      if (!document.hidden && dlg.isConnected && (await laden().catch(() => null))?.momente.length) return dlg.close(); // die Szene startet js/pro-anlaesse.js
    }
  }
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('zu' in b.dataset) return dlg.close();
    if (b.dataset.plan) return (s.plan = b.dataset.plan), zeigen(`[data-plan="${s.plan}"]`);
    if ('code' in b.dataset) return (s.seite = 'code'), zeigen('[name="code"]');
    if ('testkarte' in b.dataset) return void navigator.clipboard.writeText(TESTKARTE.replace(/ /g, '')).then(() => toast('Nummer kopiert.', 'ok'), () => {});
    if ('weiter' in b.dataset) return (s.seite = 'bestellen'), zeigen();
    if ('zurueck' in b.dataset) return (s.seite = s.seite === 'link' ? 'bestellen' : 'plan'), zeigen();
    if ('kopieren' in b.dataset) return kopieren();
    if ('senden' in b.dataset) return void navigator.share({ title: 'Handschrift Pro', url: s.link }).catch(() => {});
    if ('bestellen' in b.dataset) bestellen(false);
    if ('teilen' in b.dataset) bestellen(true);
  });
  dlg.addEventListener('submit', (e) => (e.preventDefault(), einloesen()));
  dlg.addEventListener('change', (e) => {
    if ('sofort' in e.target.dataset) (s.sofort = e.target.checked), (s.fehlt = false), zeigen('[data-sofort]');
  });
  dlg.addEventListener('close', () => dlg.remove());
  // Mit „Zurück“ von der Seite von Stripe: Safari zeigt die Seite genau so, wie sie war
  addEventListener('pageshow', (e) => e.persisted && dlg.isConnected && ((s.laeuft = false), zeigen()));
  document.body.append(dlg);
  zeigen();
  dlg.showModal();
  dlg.querySelector(s.seite === 'code' ? '[name="code"]' : '#pw-titel').focus();
}
