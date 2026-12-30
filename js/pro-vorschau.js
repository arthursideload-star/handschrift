// Nur Testseite und lokal (#vorschau): kleiner Knopf, um jede Szene, die Paywall und jeden Stand im Konto anzusehen.
import { WERTE, karte, szene } from './szene.js';
import { LEER, merken, monatVon } from './pro-stand.js';
import { paywall } from './pro-paywall.js';
import { makeDialog, toast } from './util.js';

const NAMEN = {
  main: 'Pro gekauft', testwoche: 'Testwoche', erinnerung: 'Erinnerung', geschenk: 'Geschenk', limit: 'Limit erreicht', neuermonat: 'Neuer Monat', kuendigen: 'Kündigen wollen', gekuendigt: 'Gekündigt',
  allezeichen: 'Alle Zeichen', ersterexport: 'Erster Export', meilenstein: '10 Blätter', keininternet: 'Kein Internet', wiederonline: 'Wieder online',
};
const in_ = (n) => new Date(Date.now() + n * 86400e3).toISOString();
const STAENDE = {
  Gratis: {},
  'Gratis, Limit voll': { zahl: { monat: monatVon(), exporte: 5, fotos: 3 } },
  Testwoche: { art: 'test', plan: 'jahr', bis: in_(7) },
  'Test, noch 2 Tage': { art: 'test', plan: 'jahr', bis: in_(2) },
  'Pro, 1 Jahr': { art: 'pro', plan: 'jahr', bis: in_(365), bezahltAm: in_(0) },
  'Pro, für immer': { art: 'pro', plan: 'immer', bezahltAm: in_(0) },
  'Altes Konto': { og: true },
};
const knoepfe = (art, liste) => liste.map((k) => `<button type="button" class="btn small" data-${art}="${k}">${NAMEN[k] || k}</button>`).join('');

export function vorschauKnopf() {
  if (document.getElementById('vorschau-btn')) return;
  const b = Object.assign(document.createElement('button'), { id: 'vorschau-btn', type: 'button', className: 'btn small', textContent: 'Vorschau' });
  b.style.cssText = 'position:fixed;left:8px;top:50%;z-index:70;min-height:44px';
  b.onclick = () => {
    const dlg = makeDialog('vorschau-dialog', 'Vorschau (nur Testseite)', `<p><b>Szenen</b></p><div class="cloud-actions">${knoepfe('szene', Object.keys(NAMEN))}</div>
      <p><b>Paywall</b></p><div class="cloud-actions">${knoepfe('wall', ['limit', 'arbeitsblatt', 'mindmap', 'chat', 'konto'])}</div>
      <p><b>Stand im Konto</b> (danach neu laden, damit auch die Szenen beim Start kommen)</p><div class="cloud-actions">${knoepfe('stand', Object.keys(STAENDE))}</div>
      <div class="cloud-actions"><button type="button" class="btn" data-close>Schließen</button></div>`);
    dlg.addEventListener('click', (e) => {
      const d = e.target.closest('button')?.dataset;
      if (!d) return;
      if (d.szene) {
        dlg.close();
        if (WERTE[d.szene] || !/internet|online/.test(d.szene)) szene(d.szene);
        else karte(d.szene);
      } else if (d.wall) {
        dlg.close();
        paywall(d.wall);
      } else if (d.stand) {
        merken({ ...LEER, ...STAENDE[d.stand] });
        toast(`Stand: ${d.stand}`, 'ok');
      }
    });
  };
  document.body.append(b);
}
