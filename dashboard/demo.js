// Demo-Daten für die Zentrale: dashboard/?demo
// Zeigt das Dashboard mit erfundenen Zahlen – ohne Login, ohne Server, ohne echte Nutzerdaten.
// Unten links: Knöpfe, um eine neue Anmeldung (Konfetti + Ton), Exporte oder Seitenaufrufe auszulösen.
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

  // Seitenaufrufe: seit ~150 Tagen, Tagesrhythmus (nachmittags/abends mehr), langsam wachsend, zuletzt stärker
  const HOUR = 36e5;
  const RATE = [0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.4, 1.2, 1.6, 1.2, 1, 1, 1.3, 2.2, 2.8, 2.6, 2.4, 2.6, 3, 3.2, 2.6, 1.8, 1, 0.5];
  const pvStart = (() => { const d = new Date(Date.now() - 150 * DAY); d.setMinutes(0, 0, 0); return d.getTime(); })();
  const pv = []; // { t: Stundenbeginn, n, e }
  for (let t = pvStart; t <= Date.now(); t += HOUR) {
    const day = (t - pvStart) / DAY, d = new Date(t);
    const level = 2 + day * 0.22 + Math.max(0, day - 120) * 1.1;
    const n = Math.round(level * RATE[d.getHours()] * (d.getDay() % 6 === 0 ? 0.75 : 1) * (0.6 + rnd() * 0.8));
    const e = rnd() < 0.12 ? 1 : 0;
    pv.push({ t, n: n + e, e });
  }
  const cur = pv[pv.length - 1]; cur.n = Math.round(cur.n * (new Date().getMinutes() / 60)); cur.e = 0;
  const addView = (k) => { const t = new Date(); t.setMinutes(0, 0, 0); let h = pv[pv.length - 1]; if (h.t !== t.getTime()) pv.push((h = { t: t.getTime(), n: 0, e: 0 })); h.n += k; };
  function pageViews() {
    const now = Date.now(), days = new Map();
    pv.forEach((h) => { const k = dayKey(h.t), x = days.get(k) || { n: 0, e: 0 }; x.n += h.n; x.e += h.e; days.set(k, x); });
    const per_day = []; const d = new Date(Math.max(pvStart, now - 399 * DAY)); d.setHours(0, 0, 0, 0);
    for (const end = new Date(now); d <= end; d.setDate(d.getDate() + 1)) { const k = dayKey(d), x = days.get(k) || { n: 0, e: 0 }; per_day.push({ d: k, n: x.n, e: x.e }); }
    const per_hour = pv.slice(-48).map((h) => ({ h: iso(h.t), n: h.n, e: h.e }));
    const by = { '/': 0, 404: 0 }; pv.forEach((h) => { by['/'] += h.n - h.e; by['404'] += h.e; });
    return { tz: 'Europe/Berlin', since: iso(pvStart), total: by['/'] + by['404'], by_path: by, per_day, per_hour, now: iso(now) };
  }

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
    if (name === 'dashboard_page_views') { if (rnd() < 0.6) addView(1 + Math.floor(rnd() * 3)); return { ok: true, status: 200, data: pageViews(), ms }; }
    if (name === 'dashboard_seiten') {
      const rows = [['seite', '/goodnotes', 212], ['seite', '/chatgpt', 148], ['seite', '/en/', 61], ['seite', '/mathe', 0], ['kuerzel', 'tiktok-1', 97]].map(([art, name, n]) => ({ art, name, heute: Math.round(n / 9), d7: Math.round(n / 2), d30: n, all: n * 2 }));
      return { ok: true, status: 200, data: { since: iso(Date.now() - 30 * DAY).slice(0, 10), rows }, ms };
    }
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
    bar.innerHTML = '<b>Demo-Daten</b><button type="button" data-a="signup">🎉 Neue Anmeldung</button><button type="button" data-a="export">+ 3 Exporte</button><button type="button" data-a="online">Online würfeln</button><button type="button" data-a="visit">+ 5 Aufrufe</button>';
    bar.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'signup') { accounts.push({ at: Date.now(), font: false, template: false, exports: 0 }); online.add(accounts.length - 1); seen24.add(accounts.length - 1); }
      if (a === 'export') for (let i = 0; i < 3; i++) exports.push({ at: Date.now(), kind: ['goodnotes', 'pdf', 'png'][i] });
      if (a === 'online') tickOnline();
      if (a === 'visit') addView(5);
      load();
    });
    document.body.append(bar);
  }

  // Exporte im Chat (wie /api/chat-zahlen): rund halb so viele wie auf der Website, erst seit zwei Wochen
  function chat() {
    const s = stats();
    const part = (x, f) => { const o = { png: Math.round(x.png * f), pdf: Math.round(x.pdf * f), goodnotes: Math.round(x.goodnotes * f) }; return { ...o, all: o.png + o.pdf + o.goodnotes, text: Math.round((o.png + o.pdf + o.goodnotes) * 2.3) }; };
    return { exports: Object.fromEntries(Object.entries(s.exports).map(([k, x]) => [k, part(x, k === 'all' || k === '30d' ? 0.35 : 0.5)])), per_day: s.exports_per_day.map((d, i) => ({ d: d.d, n: i < 16 ? 0 : Math.round(d.n * 0.5) })) };
  }

  // Codes für Pro (wie /api/pro/codes), nur im Speicher
  const codes = [
    { code: 'FREUNDE-DEMO', art: 'gratis', plan: 'immer', prozent: null, max: 20, bis: null, an: true, notiz: 'Freunde', benutzt: 3 },
    { code: 'SOMMER20', art: 'rabatt', plan: null, prozent: 20, max: 100, bis: iso(Date.now() + 30 * DAY), an: true, notiz: 'TikTok', benutzt: 12 },
  ];
  async function codesApi(methode, d) {
    if (methode === 'GET') return { status: 200, codes };
    const da = codes.find((c) => c.code === String(d.code).toUpperCase());
    if (methode === 'PATCH') return (da.an = d.an), { status: 200 };
    if (da) return { status: 409, message: 'Diesen Code gibt es schon.' };
    const c = { plan: null, prozent: null, ...d, code: d.code.toUpperCase() || 'DEMO-' + Math.floor(1000 + rnd() * 9000), an: true, benutzt: 0 };
    codes.unshift(c);
    return { status: 200, code: c };
  }

  window.ZentraleDemo = { rpc, mount, chat, codes: codesApi };
})();
