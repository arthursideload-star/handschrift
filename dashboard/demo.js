// Demo-Daten für die Zentrale: dashboard/?demo
// Zeigt das Dashboard mit erfundenen Zahlen – ohne Login, ohne Server, ohne echte Nutzerdaten.
// Unten links: Knöpfe, um eine neue Anmeldung (Konfetti + Ton) oder Exporte auszulösen.
(function () {
  'use strict';
  const DAY = 864e5;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const iso = (t) => new Date(t).toISOString();
  const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // ~35 Konten seit dem 18.11., mehr in der letzten Woche
  const start = new Date(); start.setDate(start.getDate() - 18); start.setHours(9, 0, 0, 0);
  const accounts = [];
  for (let d = 0; d <= 18; d++) {
    const n = d < 7 ? (rnd() < 0.35 ? 1 : 0) : Math.round(rnd() * 3.4);
    for (let i = 0; i < n; i++) {
      const t = start.getTime() + d * DAY + (7 + rnd() * 15) * 36e5;
      if (t < Date.now() - 6e5) accounts.push({ at: t, font: rnd() < 0.86, template: rnd() < 0.42, exports: 0 });
    }
  }
  accounts.sort((a, b) => a.at - b.at);
  accounts.forEach((a) => { if (a.font) a.exports = Math.round(rnd() * 9); });

  // Exporte: 30 Tage, Art zufällig (GoodNotes am häufigsten)
  const exports = [];
  for (let d = 0; d < 30; d++) {
    const k = d < 12 ? 0 : Math.round(rnd() * (4 + d / 3));
    for (let i = 0; i < k; i++) {
      const t = Date.now() - (29 - d) * DAY - rnd() * 20 * 36e5;
      const r = rnd();
      exports.push({ at: t, kind: r < 0.5 ? 'goodnotes' : r < 0.82 ? 'pdf' : 'png' });
    }
  }
  const online = new Set();
  const seen24 = new Set();
  accounts.forEach((a, i) => { if (rnd() < 0.5) seen24.add(i); });
  const tickOnline = () => {
    online.clear();
    const n = Math.round(rnd() * 3.6);
    for (let i = 0; i < n; i++) { const k = accounts.length - 1 - Math.floor(rnd() * Math.min(accounts.length, 14)); online.add(k); seen24.add(k); }
  };
  tickOnline();

  function stats() {
    const now = Date.now();
    const first = accounts.length ? accounts[0].at : now;
    const perDay = (from, to, list) => {
      const out = []; const d = new Date(from); d.setHours(0, 0, 0, 0);
      const end = new Date(to); end.setHours(0, 0, 0, 0);
      const counts = {}; list.forEach((x) => { const k = dayKey(x.at); counts[k] = (counts[k] || 0) + 1; });
      for (; d <= end; d.setDate(d.getDate() + 1)) { const k = dayKey(d); out.push({ d: k, n: counts[k] || 0 }); }
      return out;
    };
    const exIn = (ms) => {
      const l = exports.filter((e) => now - e.at < ms);
      return { all: l.length, png: l.filter((e) => e.kind === 'png').length, pdf: l.filter((e) => e.kind === 'pdf').length, goodnotes: l.filter((e) => e.kind === 'goodnotes').length };
    };
    const recent = accounts.map((a, i) => ({ ...a, i })).reverse().slice(0, 60);
    return {
      total: accounts.length,
      confirmed: accounts.length,
      new_24h: accounts.filter((a) => now - a.at < DAY).length,
      new_7d: accounts.filter((a) => now - a.at < 7 * DAY).length,
      active_24h: 0,
      active_7d: 0,
      fonts: accounts.filter((a) => a.font).length,
      with_template: accounts.filter((a) => a.template).length,
      first_signup: iso(first),
      signups: recent.map((a) => iso(a.at)),
      per_day: perDay(now - 13 * DAY, now, accounts),
      per_day_all: perDay(Math.min(first, now - 13 * DAY), now, accounts),
      online_now: online.size,
      online_24h: seen24.size,
      exports: { '24h': exIn(DAY), '7d': exIn(7 * DAY), '30d': exIn(30 * DAY), all: exIn(Infinity) },
      exports_per_day: perDay(now - 29 * DAY, now, exports),
      accounts: recent.map((a) => ({ at: iso(a.at), font: a.font, template: a.template, online: online.has(a.i), exports: a.exports })),
      now: iso(now),
    };
  }

  let polls = 0;
  async function rpc(name) {
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 90));
    const ms = 70 + Math.random() * 40;
    if (name === 'dashboard_login') return { ok: true, status: 200, data: { ok: true, token: 'demo', expires_at: iso(Date.now() + DAY) }, ms };
    if (name === 'dashboard_logout') return { ok: true, status: 200, data: { ok: true }, ms };
    if (name === 'dashboard_stats') {
      if (++polls % 3 === 0) tickOnline();
      if (rnd() < 0.3) exports.push({ at: Date.now(), kind: rnd() < 0.5 ? 'goodnotes' : 'pdf' });
      return { ok: true, status: 200, data: stats(), ms };
    }
    return { ok: false, status: 404, data: null, ms };
  }

  function mount({ load }) {
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = '<b>Demo-Daten</b><button type="button" data-a="signup">🎉 Neue Anmeldung</button><button type="button" data-a="export">+ 3 Exporte</button><button type="button" data-a="online">Online würfeln</button>';
    bar.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'signup') { accounts.push({ at: Date.now(), font: false, template: false, exports: 0 }); online.add(accounts.length - 1); seen24.add(accounts.length - 1); }
      if (a === 'export') for (let i = 0; i < 3; i++) exports.push({ at: Date.now(), kind: ['goodnotes', 'pdf', 'png'][i] });
      if (a === 'online') tickOnline();
      load();
    });
    document.body.append(bar);
  }

  window.ZentraleDemo = { rpc, mount };
})();
