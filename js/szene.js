// Spielt eine Szene mit Zack ab (js/szenen/<name>.json, gebaut von scripts/szenen/bauen.py).
//
//   const wahl = await szene('ersterexport');          // 'weiter', 'pro', 'warten' … oder null (geschlossen)
//   await szene('meilenstein', { zahl: 50 });            // setzt {{ zahl }} ein
//   karte('keininternet');                                // kleine Karte unten, sperrt nichts
//
// Die Szene liegt in einem Shadow-DOM, damit sich ihre Stile und die der App nicht in die Quere kommen. Antippen spult ans
// Ende vor. Bei „Bewegung reduzieren“ steht sofort das fertige Bild da (Media-Query unten).
import { lang, t } from './sprache.js';

const BASIS = new URL('./szenen/', import.meta.url);
const B = 390;
const H = 844;
const geladen = new Map();

/** Szene holen (und behalten: „Kein Internet“ muss da sein, bevor das Internet weg ist). */
export function vorladen(name) {
  if (!geladen.has(name)) {
    const p = fetch(new URL(`${name}.json`, BASIS)).then((r) => {
      if (!r.ok) throw new Error(`Szene ${name}: ${r.status}`);
      return r.json();
    });
    p.catch(() => geladen.delete(name)); // später noch einmal versuchen
    geladen.set(name, p);
  }
  return geladen.get(name);
}

// ------------------------------------------------------------------ Werte für {{ … }}
/** Englisch nachladen, bevor der erste Text entsteht (lang() steht beim Start der App schon fest) */
export const sprache = () => (lang() === 'en' ? import('./pro-en.js').catch((err) => console.warn('Übersetzung nicht geladen', err)) : Promise.resolve());
/** Handschrift der Überschriften; für „Kein Internet“ schon laden, solange das Internet da ist */
export const schrift = () => document.fonts?.load("700 40px 'Caveat'").catch(() => {}) || Promise.resolve();
const ort = () => (lang() === 'en' ? 'en-GB' : 'de-DE');
export const tag = (n, form = { day: 'numeric', month: 'long' }, von = new Date()) => {
  const d = new Date(von);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString(ort(), form);
};
const kurz = (n) => tag(n, { day: 'numeric', month: 'short' });
const monat = (n, form = { month: 'long' }) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString(ort(), form);
};
const heute = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getDate();
};
/** Vorgaben je Szene; `o` sind die Angaben des Aufrufers und gehen immer vor. */
export const WERTE = {
  main: () => ({ knopf: 'Losschreiben', sub: 'Ein Jahr lang. Endet von selbst.' }),
  testwoche: () => ({ preis: '24,99 €', remind: kurz(5), charge: kurz(7), ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i}`, heute(i)])) }),
  erinnerung: () => ({ preis: '24,99 €', charge: tag(2), rest: 'Noch 2 Tage testen' }),
  geschenk: () => ({ end: tag(30) }),
  limit: () => ({ first: monat(1, { day: 'numeric', month: 'long' }), month: monat(1) }),
  neuermonat: () => ({ neu: monat(0), alt: monat(-1), last: new Date(new Date().getFullYear(), new Date().getMonth(), 0).getDate() }),
  kuendigen: () => ({ end: kurz(30), info: 'Kein Problem. Du zahlst dann nichts mehr.' }),
  gekuendigt: () => ({ end: tag(30) }),
  meilenstein: (o) => {
    const zahl = o.zahl || 10;
    return { zahl, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i + 1}`, Math.round((zahl / 10) * (i + 1))])) };
  },
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** {{ name }} ersetzen. Fehlt ein Wert, ist das ein Fehler im Aufruf und soll auffallen. */
export function fuellen(html, werte) {
  return html.replace(/\{\{ (\w+) \}\}/g, (_, k) => {
    if (werte[k] == null) throw new Error(`Szene: Wert „${k}“ fehlt`);
    return esc(werte[k]);
  });
}

const GRUND = `:host{all:initial}*{-webkit-tap-highlight-color:transparent}
button{font:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}
:focus-visible{outline:3px solid #8fa1e6;outline-offset:2px}
.s{position:relative;width:100%;height:100%;box-sizing:border-box;color:#1d2433;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-text-size-adjust:100%}`;
const STILL = '.s *{animation:none!important}';
// Ohne offset-path (alte Browser) lägen die Teile, die einer Bahn folgen, falsch: dann nur das fertige Bild
const RUHE = globalThis.CSS?.supports?.('offset-path', "path('M0 0L1 1')") ? `@media (prefers-reduced-motion:reduce){${STILL}}` : STILL;

function aufbauen(host, daten, werte) {
  const root = host.attachShadow({ mode: 'open' });
  let html = daten.html;
  if (lang() !== 'de') { // erst übersetzen, dann einsetzen: im Wörterbuch stehen die Sätze mit Platzhalter
    const vorlage = document.createElement('template');
    vorlage.innerHTML = html;
    const w = document.createTreeWalker(vorlage.content, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) w.currentNode.nodeValue = t(w.currentNode.nodeValue);
    html = vorlage.innerHTML;
    werte = Object.fromEntries(Object.entries(werte).map(([k, v]) => [k, typeof v === 'string' ? t(v) : v]));
  }
  root.innerHTML = `<style>${GRUND}${daten.css}${RUHE}</style><div class="s">${fuellen(html, werte)}</div>`;
  return root;
}
/** Ans Ende spulen; was danach endlos weiterläuft (Wippen, Blinzeln), läuft weiter. */
function vorspulen(root, dauer) {
  let etwas = false;
  for (const a of root.getAnimations?.() || []) {
    if (a.effect?.getTiming().iterations !== 1 || a.playState === 'finished') {
      if (a.currentTime < dauer) a.currentTime = dauer;
      continue;
    }
    a.finish();
    etwas = true;
  }
  return etwas;
}

let offen = null; // nur eine große Szene auf einmal

/**
 * Große Szene über allem.
 * @returns {Promise<string|null>} data-wahl des Knopfs; null, wenn geschlossen oder nicht möglich
 */
export async function szene(name, werte = {}) {
  if (offen) return null;
  const marke = (offen = {});
  let daten;
  try {
    [daten] = await Promise.all([vorladen(name), schrift(), sprache()]);
  } catch (err) {
    console.warn(err); // ohne Szene geht es genauso weiter
  }
  if (!daten || offen !== marke) {
    if (offen === marke) offen = null;
    return null;
  }
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'szene';
    dlg.dataset.szene = name;
    dlg.setAttribute('aria-label', t(daten.titel));
    dlg.setAttribute('translate', 'no'); // übersetzt wird beim Aufbauen
    dlg.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;outline:none;background:#f4f2ec;overflow:hidden';
    const rahmen = document.createElement('div');
    rahmen.style.cssText = `position:absolute;left:50%;top:50%;width:${B}px;height:${H}px;transform-origin:0 0;overflow:hidden`;
    dlg.append(rahmen);
    let root;
    try {
      root = aufbauen(rahmen, daten, { ...(WERTE[name]?.(werte) || {}), ...werte });
    } catch (err) {
      console.error(err);
      offen = null;
      return resolve(null);
    }
    const passen = () => {
      // Handy: ganzer Bildschirm. Tablet und Computer: Karte in der Mitte, wie die Paywall
      const breit = innerWidth >= 700;
      const k = breit ? Math.min((innerHeight - 40) / H, 1.15) : Math.min(innerWidth / B, innerHeight / H);
      dlg.style.background = breit ? 'rgba(20,24,33,.55)' : '#f4f2ec';
      Object.assign(rahmen.style, breit ? { background: '#f4f2ec', borderRadius: '26px', boxShadow: '0 0 0 2.5px #1d2433' } : { background: '', borderRadius: '', boxShadow: '' });
      rahmen.style.transform = `scale(${k}) translate(-50%, -50%)`;
    };
    let wahl = null;
    dlg.addEventListener('click', (e) => {
      const b = e.composedPath().find((n) => n.dataset?.wahl);
      if (b) {
        wahl = b.dataset.wahl;
        dlg.close();
      } else vorspulen(root, daten.dauer);
    });
    dlg.addEventListener('close', () => {
      removeEventListener('resize', passen);
      dlg.remove();
      offen = null;
      resolve(wahl);
    });
    addEventListener('resize', passen);
    passen();
    document.body.append(dlg);
    dlg.showModal();
    dlg.focus(); // nicht auf einem Knopf, der noch gar nicht zu sehen ist
  });
}

let karteOffen = null;
/** Kleine Karte unten: sperrt nichts, geht von selbst zu (ms) oder über das Kreuz. */
export async function karte(name, { ms = 7000 } = {}) {
  let daten;
  try {
    [daten] = await Promise.all([vorladen(name), schrift(), sprache()]);
  } catch (err) {
    return console.warn(err);
  }
  karteOffen?.();
  const host = document.createElement('section');
  host.className = 'szene-karte';
  host.dataset.szene = name;
  host.setAttribute('role', 'status');
  host.setAttribute('translate', 'no');
  const breit = 358;
  const hoch = 288;
  const k = Math.min(1, (innerWidth - 24) / breit) * (innerWidth < 700 ? 0.86 : 1);
  host.style.cssText = `position:fixed;z-index:60;right:${innerWidth < 700 ? (innerWidth - breit * k) / 2 : 20}px;bottom:calc(var(--nav-h,0px) + var(--dock-h,0px) + 14px + env(safe-area-inset-bottom,0px));width:${breit * k}px;height:${hoch * k}px`;
  const innen = document.createElement('div');
  innen.style.cssText = `width:${B}px;height:${hoch + 16}px;margin-left:${-16 * k}px;transform:scale(${k});transform-origin:0 0;position:absolute;left:0;top:0`;
  host.append(innen);
  aufbauen(innen, daten, {});
  const zu = document.createElement('button');
  zu.type = 'button';
  zu.setAttribute('aria-label', t('Schließen'));
  zu.textContent = '×';
  zu.style.cssText = 'position:absolute;right:2px;top:2px;width:44px;height:44px;border:0;background:transparent;color:#1d2433;font:24px/1 system-ui;cursor:pointer';
  host.append(zu);
  document.body.append(host);
  const weg = () => {
    clearTimeout(uhr);
    host.remove();
    if (karteOffen === weg) karteOffen = null;
  };
  const uhr = setTimeout(weg, ms);
  zu.onclick = weg;
  karteOffen = weg;
  return weg;
}
