// Lädt Schriften, Zeitplan und Handschrift und stellt window.bild(nummer) bereit. Die Seite dazu steht in ../seite.mjs.
import { vorbereiten, zeichne, geraeusche } from './buehne.js';
try {
  const fassung = new URLSearchParams(location.search).get('fassung') || 'stumm';
  const lade = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('fehlt: ' + u); return r.json(); };
  await Promise.all(['900 40px IWDisplay', '600 40px IWText', '700 40px IWCaveat'].map((f) => document.fonts.load(f, 'Aäß')));
  for (const f of ['900 40px IWDisplay', '600 40px IWText', '700 40px IWCaveat']) if (!document.fonts.check(f, 'Aäß')) throw new Error('Schrift fehlt: ' + f);
  const plan = await lade(`/daten/zeitplan-${fassung}.json`);
  await vorbereiten(plan, await lade('/daten/handschrift.json'));
  const c = document.getElementById('c'), ctx = c.getContext('2d', { alpha: false });
  window.bild = (i, q = 0.97) => { zeichne(ctx, i / plan.fps); return q ? c.toDataURL('image/jpeg', q) : c.toDataURL('image/png'); };
  window.plan = plan; window.geraeusche = geraeusche();
  window.fertig = true;
} catch (e) { window.kaputt = String((e && e.stack) || e); }
