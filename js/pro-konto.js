// Pro im Konto-Fenster und auf der Ergebniskarte nach dem Export.
import { GRATIS, PLAENE, euro, istPro, kasse, laden, lesen, preis, uebrig } from './pro-stand.js';
import { ask } from './frage.js';
import { toast } from './util.js';
import { paywall, proStil } from './pro-paywall.js';
import { sprache, szene, tag } from './szene.js';
import { lang } from './sprache.js';
import { getUser } from './cloud.js';

const monat = (n = 0) => new Date(new Date().getFullYear(), new Date().getMonth() + n, 1).toLocaleDateString(lang() === 'en' ? 'en-GB' : 'de-DE', { month: 'long' });
const datum = (iso, jahr = true) => tag(0, { day: 'numeric', month: 'long', ...(jahr ? { year: 'numeric' } : {}) }, new Date(iso));
const balken = (n, von, was) => `<div class="pro-balken" role="img" aria-label="${n} von ${von} ${was} benutzt">${Array.from({ length: von }, (_, i) => `<i${i < n ? ' class="voll"' : ''}></i>`).join('')}</div>`;
const zeile = (a, b) => `<div class="pro-zeile"><span>${a}</span><b>${b}</b></div>`;

export const abzeichen = (s) => (s.wartet && !istPro(s) ? 'Wartet' : !istPro(s) ? 'Gratis' : s.art === 'test' ? 'Testwoche' : { jahr: 'Pro, 1 Jahr', monat: 'Pro, 30 Tage', immer: 'Pro, für immer' }[s.plan]);

const CODE = '<button type="button" class="btn" data-pro="code">Code einlösen</button>';

function inhalt(s) {
  if (s.wartet && !istPro(s)) return '<div class="pro-kasten"><b>Deine Zahlung ist unterwegs.</b><p>Sobald das Geld da ist, startet Pro von selbst.</p></div>';
  if (!istPro(s)) {
    const e = Math.min(GRATIS.exporte, s.zahl.exporte);
    const f = Math.min(GRATIS.fotos, s.zahl.fotos);
    return `${s.problem ? '<div class="pro-kasten"><b>Deine Zahlung hat nicht geklappt.</b><p>Es wurde nichts abgebucht. Willst du Pro behalten, bestell es noch einmal.</p></div>' : ''}
      <div class="pro-kasten"><div class="pro-zeile"><b>Exporte im ${monat()}</b><span>${e} von ${GRATIS.exporte}</span></div>${balken(e, GRATIS.exporte, 'Exporten')}
        <div class="pro-zeile"><b>Fotos im ${monat()}</b><span>${f} von ${GRATIS.fotos}</span></div>${balken(f, GRATIS.fotos, 'Fotos')}<p>Am 1. ${monat(1)} geht es wieder von vorn los.</p></div>
      <div class="pro-werbung"><div><b>Schreib ohne Limit.</b><p>Ein Jahr für ${euro(preis('jahr', s.og, s.rabatt?.prozent))}. Endet von selbst.</p></div><img src="img/maskottchen/zack-hero.svg" alt="" width="84" height="84"><button type="button" class="btn primary" data-pro="ansehen">${s.testFrei ? '7 Tage gratis testen' : 'Pro ansehen'}</button></div>${CODE}`;
  }
  const kuendigen = s.gekuendigt || s.geschenk || s.plan === 'immer' ? '' : '<button type="button" class="btn" data-pro="kuendigen">Verträge hier kündigen</button>';
  const widerruf = s.widerrufBis ? '<button type="button" class="btn" data-pro="widerrufen">Vertrag widerrufen</button>' : '';
  const knoepfe = `<div class="pro-knoepfe">${kuendigen}${widerruf}</div>`;
  if (s.plan === 'immer') return `<div class="pro-immer"><img src="img/maskottchen/zack-cool.svg" alt="" width="96" height="96"><div><b>${s.geschenk ? 'Geschenkt. Für immer.' : 'Bezahlt. Fertig.'}</b><p>${s.geschenk ? 'Alles ohne Limit, solange es die App gibt. Du zahlst nichts.' : 'Alles ohne Limit, solange es die App gibt. Es wird nie wieder etwas abgebucht.'}</p></div></div>${knoepfe}`;
  const test = s.art === 'test';
  const kopf = `<div class="pro-kopf"><img src="img/maskottchen/zack-gesicht-zwinkern.svg" alt="" width="50" height="50"><div><b>${test ? 'Testwoche' : 'Pro'} bis ${datum(s.bis)}</b><span>${s.gekuendigt ? 'Gekündigt, läuft noch bis dahin' : 'Läuft, alles ohne Limit'}</span></div></div>`;
  const infos = test
    ? s.gekuendigt ? zeile('Danach', 'Kostet nichts') : zeile(`Am ${datum(s.bis, false)}`, `Einmal ${euro(s.cent)}`)
    : zeile('Bezahlt', s.geschenk ? 'Geschenkt' : `${euro(s.cent)} am ${datum(s.bezahltAm)}`) + zeile('Danach', 'Endet von selbst');
  return `<div class="pro-kasten an">${kopf}${infos}</div>${s.geschenk ? `<div class="pro-knoepfe"><button type="button" class="btn" data-pro="ansehen">${s.og ? 'Pro zum halben Preis ansehen' : 'Pro ansehen'}</button></div>` : knoepfe}${test ? CODE : ''}`;
}

/** Block in das offene Konto-Fenster setzen (js/cloud.js meldet es mit handschrift:account), dann frisch vom Server */
export async function kontoBlock(dlg) {
  await Promise.all([proStil(), sprache()]);
  const oben = dlg.querySelector('h2');
  if (!oben) return;
  const box = document.createElement('div');
  box.className = 'pro-konto';
  const marke = document.createElement('span');
  oben.nextElementSibling.after(box);
  oben.classList.add('pro-titel');
  oben.append(marke);
  const zeichnen = () => {
    const s = lesen();
    box.innerHTML = inhalt(s);
    marke.className = `pro-marke ${!istPro(s) ? 'gratis' : s.plan === 'immer' ? 'immer' : 'pro'}`;
    marke.textContent = abzeichen(s);
  };
  box.onclick = (e) => {
    const was = e.target.closest('[data-pro]')?.dataset.pro;
    if (!was) return;
    dlg.close();
    ({ ansehen: () => paywall('konto'), code: () => paywall('konto', { code: '' }), kuendigen, widerrufen })[was]();
  };
  zeichnen();
  await laden().then(() => box.isConnected && zeichnen(), () => {}); // ohne Internet bleibt der gemerkte Stand stehen
}

const fehler = (err) => toast(err?.message || 'Das hat nicht geklappt. Versuch es noch einmal.', 'error', 7000);

/** Erst fragen (Knöpfe stehen sofort da), dann kündigen, dann Tschüss sagen. */
export async function kuendigen() {
  const s = lesen();
  const wahl = await szene('kuendigen', {
    end: datum(s.bis, false),
    info: s.art === 'test' ? 'Kein Problem. Du zahlst dann keinen Cent.' : 'Kein Problem. Du zahlst dann nichts mehr.',
  });
  if (wahl !== 'kuendigen') return;
  try {
    await kasse.kuendigen();
  } catch (err) {
    return fehler(err);
  }
  await szene('gekuendigt', { end: datum(s.bis, false) });
}

/** Widerruf in der 14-Tage-Frist: Pro ist sofort aus, das Geld geht automatisch zurück */
export async function widerrufen() {
  const s = lesen();
  const mail = getUser()?.email;
  let name = '';
  const antwort = ask({
    id: 'widerruf-dialog',
    title: 'Vertrag widerrufen?',
    text: [`Handschrift Pro, ${PLAENE[s.plan].name}`, s.bezahltAm ? `Pro ist dann sofort aus, und du bekommst ${euro(s.cent)} zurück.` : 'Pro ist dann sofort aus, und es wird nichts abgebucht.', 'Deine Schrift und alle Blätter bleiben dir.',
      { html: '<label class="pro-name">Dein Name (freiwillig)<input type="text" autocomplete="name" maxlength="100"></label>' }, ...(mail ? [`Die Bestätigung geht an ${mail}.`] : [])],
    buttons: [{ value: true, label: 'Widerruf bestätigen', kind: 'danger' }, { value: false, label: 'Abbrechen', kind: '' }],
  });
  document.querySelector('#widerruf-dialog .pro-name input').oninput = (e) => (name = e.target.value);
  if (!(await antwort)) return;
  try {
    await kasse.widerrufen(name);
    toast(s.bezahltAm ? 'Widerrufen. Das Geld ist in 5 bis 10 Tagen zurück.' : 'Widerrufen. Es wurde nichts abgebucht.', 'ok', 8000);
  } catch (err) {
    fehler(err);
  }
}

/** „Noch 2 Exporte im Januar“ unter die Ergebniskarte */
export async function restAufKarte() {
  const s = lesen();
  const karte = document.getElementById('fb-card');
  if (istPro(s) || !karte || karte.querySelector('.pro-rest')) return;
  await Promise.all([proStil(), sprache()]);
  const n = uebrig(s, 'exporte');
  const rest = document.createElement('div');
  rest.className = 'pro-rest';
  rest.innerHTML = `<div class="pro-zeile"><b>${n === 0 ? `Das war dein letzter im ${monat()}` : `Noch ${n} ${n === 1 ? 'Export' : 'Exporte'} im ${monat()}`}</b><button type="button" class="link" data-pro>Pro ansehen</button></div>${balken(GRATIS.exporte - n, GRATIS.exporte, 'Exporten')}`;
  rest.querySelector('button').onclick = () => paywall('konto');
  karte.querySelector('[data-more-card]')?.before(rest);
}
