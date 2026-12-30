// Pro im Konto-Fenster und auf der Ergebniskarte nach dem Export.
import { GRATIS, PLAENE, euro, istPro, kasse, lesen, preis, uebrig } from './pro-stand.js';
import { paywall, proStil } from './pro-paywall.js';
import { sprache, szene, tag } from './szene.js';
import { lang } from './sprache.js';

const monat = (n = 0) => new Date(new Date().getFullYear(), new Date().getMonth() + n, 1).toLocaleDateString(lang() === 'en' ? 'en-GB' : 'de-DE', { month: 'long' });
const datum = (iso, jahr = true) => tag(0, { day: 'numeric', month: 'long', ...(jahr ? { year: 'numeric' } : {}) }, new Date(iso));
const balken = (n, von, was) => `<div class="pro-balken" role="img" aria-label="${n} von ${von} ${was} benutzt">${Array.from({ length: von }, (_, i) => `<i${i < n ? ' class="voll"' : ''}></i>`).join('')}</div>`;
const zeile = (a, b) => `<div class="pro-zeile"><span>${a}</span><b>${b}</b></div>`;

export const abzeichen = (s) => (!istPro(s) ? (s.wartet ? 'Wartet' : 'Gratis') : s.art === 'test' ? 'Testwoche' : `Pro, ${PLAENE[s.plan].name.toLowerCase().replace('jahr', 'Jahr').replace('tage', 'Tage')}`);

function inhalt(s) {
  if (s.wartet) return `<div class="pro-kasten"><b>Wartet auf deine Überweisung</b><p>Sobald das Geld da ist, startet Pro von selbst.</p></div>`;
  if (!istPro(s)) {
    const e = Math.min(GRATIS.exporte, s.zahl.exporte);
    const f = Math.min(GRATIS.fotos, s.zahl.fotos);
    return `<div class="pro-kasten"><div class="pro-zeile"><b>Exporte im ${monat()}</b><span>${e} von ${GRATIS.exporte}</span></div>${balken(e, GRATIS.exporte, 'Exporten')}
        <div class="pro-zeile"><b>Fotos im ${monat()}</b><span>${f} von ${GRATIS.fotos}</span></div>${balken(f, GRATIS.fotos, 'Fotos')}<p>Am 1. ${monat(1)} geht es wieder von vorn los.</p></div>
      <div class="pro-werbung"><div><b>Schreib ohne Limit.</b><p>Ein Jahr für ${euro(preis('jahr', s.og))}. Endet von selbst.</p></div><img src="img/maskottchen/zack-hero.svg" alt="" width="84" height="84"><button type="button" class="btn primary" data-pro="ansehen">${s.og ? 'Pro ansehen' : '7 Tage gratis testen'}</button></div>`;
  }
  const kuendigen = '<button type="button" class="btn" data-pro="kuendigen">Verträge hier kündigen</button>';
  const widerruf = '<a class="btn" href="./kontakt.html" target="_blank" rel="noopener">Vertrag widerrufen</a>';
  if (s.plan === 'immer') return `<div class="pro-immer"><img src="img/maskottchen/zack-cool.svg" alt="" width="96" height="96"><div><b>Bezahlt. Fertig.</b><p>Alles ohne Limit, solange es die App gibt. Es wird nie wieder etwas abgebucht.</p></div></div><div class="pro-knoepfe">${widerruf}</div>`;
  const test = s.art === 'test';
  const kopf = `<div class="pro-kopf"><img src="img/maskottchen/zack-gesicht-zwinkern.svg" alt="" width="50" height="50"><div><b>${test ? 'Testwoche' : 'Pro'} bis ${datum(s.bis)}</b><span>${s.gekuendigt ? 'Gekündigt, läuft noch bis dahin' : 'Läuft, alles ohne Limit'}</span></div></div>`;
  const infos = test
    ? zeile(s.gekuendigt ? 'Danach' : `Am ${datum(s.bis, false)}`, s.gekuendigt ? 'Kostet nichts' : `Einmal ${euro(preis(s.plan, s.og))}`)
    : (s.bezahltAm ? zeile('Bezahlt', `${euro(preis(s.plan, s.og))} am ${datum(s.bezahltAm)}`) : zeile('Bezahlt', 'Geschenkt')) + zeile('Danach', 'Endet von selbst');
  return `<div class="pro-kasten an">${kopf}${infos}</div><div class="pro-knoepfe">${s.gekuendigt || !(s.bezahltAm || test) ? '' : kuendigen}${test || !s.bezahltAm ? '' : widerruf}</div>`;
}

/** Block in das offene Konto-Fenster setzen (js/cloud.js meldet es mit handschrift:account) */
export async function kontoBlock(dlg) {
  await Promise.all([proStil(), sprache()]);
  const oben = dlg.querySelector('h2');
  if (!oben) return;
  const box = dlg.querySelector('.pro-konto') || document.createElement('div');
  const s = lesen();
  box.className = 'pro-konto';
  box.innerHTML = inhalt(s);
  if (!box.isConnected) oben.nextElementSibling.after(box);
  oben.classList.add('pro-titel');
  let marke = oben.querySelector('.pro-marke');
  if (!marke) oben.append((marke = document.createElement('span')));
  marke.className = `pro-marke ${!istPro(s) ? 'gratis' : s.plan === 'immer' ? 'immer' : 'pro'}`;
  marke.textContent = abzeichen(s);
  box.querySelector('[data-pro="ansehen"]')?.addEventListener('click', () => {
    dlg.close();
    paywall('konto');
  });
  box.querySelector('[data-pro="kuendigen"]')?.addEventListener('click', () => {
    dlg.close();
    kuendigen();
  });
}

/** Erst fragen (Knöpfe stehen sofort da), dann kündigen, dann Tschüss sagen. */
export async function kuendigen() {
  const s = lesen();
  const test = s.art === 'test';
  const wahl = await szene('kuendigen', {
    end: datum(s.bis, false),
    info: test ? 'Kein Problem. Du zahlst dann keinen Cent.' : 'Kein Problem. Du zahlst dann nichts mehr.',
  });
  if (wahl !== 'kuendigen') return false;
  await kasse.kuendigen();
  await szene('gekuendigt', { end: datum(s.bis, false) });
  return true;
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
