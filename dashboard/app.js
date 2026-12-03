'use strict';
const SB_URL = 'https://bzoqgzvnoxiygxulncjp.supabase.co';
const SB_KEY = 'sb_publishable__nme3P2nKV-ap1K1LQ-Ciw_7oDqcDYp'; // öffentlicher Schlüssel, steht auch in js/cloud.js
const POLL_MS = 10000;
const STORE = 'handschrift.zentrale';
const LINKS = [
  { href: 'https://deinehandschrift.com', label: 'App', sub: 'live', icon: '<path d="M7 17 17 7M8 7h9v9"/>' },
  { href: 'https://github.com/arthursideload-star/handschrift', label: 'GitHub', sub: 'Code', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/>' },
  { href: 'https://supabase.com/dashboard/project/bzoqgzvnoxiygxulncjp', label: 'Supabase', sub: 'Daten', icon: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>' },
  { href: 'https://dash.cloudflare.com', label: 'Cloudflare', sub: 'Hosting', icon: '<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z"/>' },
];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = (v) => Math.round(v * 10) / 10;
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const dayDate = (d) => new Date(d + 'T00:00:00');
const fmtDay = (d) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
const fmtTime = (d) => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtLong = (d) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

// ------------------------------------------------------------------ Sitzung
const session = {
  get() { try { const s = JSON.parse(sessionStorage.getItem(STORE) || 'null'); return s && s.token && new Date(s.exp) > new Date() ? s : null; } catch (_) { return null; } },
  set(s) { try { sessionStorage.setItem(STORE, JSON.stringify(s)); } catch (_) {} mem = s; },
  clear() { try { sessionStorage.removeItem(STORE); } catch (_) {} mem = null; },
};
let mem = null; // falls der Speicher gesperrt ist (privater Modus)
const token = () => (session.get() || mem || {}).token;

async function rpc(name, body) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000), t0 = performance.now();
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store', signal: ctl.signal,
      headers: { apikey: SB_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const ms = performance.now() - t0;
    let data = null; try { data = await res.json(); } catch (_) {}
    return { ok: res.ok, status: res.status, data, ms };
  } finally { clearTimeout(to); }
}
const notSetUp = (r) => r && (r.status === 404 || (r.data && r.data.code === 'PGRST202'));

// ------------------------------------------------------------------ Login
const form = $('#lockForm'), pw = $('#pw'), msg = $('#msg'), go = $('#go');
let lockTimer = null;
function say(text, kind = 'error') { msg.textContent = text; msg.dataset.kind = kind; }
function busy(on) {
  go.disabled = on;
  $('#goTxt').textContent = on ? 'Prüfe …' : 'Entsperren';
  $('svg', go).style.display = on ? 'none' : '';
  let sp = $('.spin', go);
  if (on && !sp) { sp = document.createElement('span'); sp.className = 'spin'; go.prepend(sp); }
  if (!on && sp) sp.remove();
}
function lockedFor(sec) {
  clearInterval(lockTimer);
  const end = Date.now() + sec * 1000;
  const tick = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    if (!left) { clearInterval(lockTimer); go.disabled = false; say('Du kannst es wieder versuchen.', 'info'); return; }
    go.disabled = true;
    say(`Zu viele Fehlversuche. Wieder möglich in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`);
  };
  tick(); lockTimer = setInterval(tick, 1000);
}
function showLogin(note, kind) {
  $('#app').hidden = true; document.body.classList.remove('enter');
  const l = $('#login'); l.hidden = false; l.classList.remove('leave');
  form.classList.remove('ok'); $('#lockState span').textContent = 'Gesperrt';
  busy(false); pw.value = ''; pw.removeAttribute('aria-invalid');
  say(note || '', kind || 'info');
  document.title = 'Zentrale · Handschrift';
  setTimeout(() => pw.focus(), 60);
}
$('#eye').addEventListener('click', (e) => {
  const on = pw.type === 'password'; pw.type = on ? 'text' : 'password';
  e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.setAttribute('aria-label', on ? 'Code verbergen' : 'Code anzeigen'); pw.focus();
});
pw.addEventListener('input', () => { pw.removeAttribute('aria-invalid'); if (msg.dataset.kind === 'error' && !go.disabled) say(''); });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (go.disabled) return;
  const code = pw.value;
  if (!code) { say('Bitte gib deinen Zugangscode ein.'); pw.setAttribute('aria-invalid', 'true'); pw.focus(); return; }
  busy(true); say('', 'info');
  let r;
  try { r = await rpc('dashboard_login', { pw: code }); } catch (_) { r = null; }
  busy(false);
  const d = r && r.data;
  if (!r) return say('Keine Verbindung zum Server. Internet prüfen und nochmal versuchen.');
  if (notSetUp(r)) return say('Der Login ist auf dem Server noch nicht eingerichtet: supabase/dashboard.sql im Supabase-SQL-Editor ausführen.');
  if (!r.ok || !d) return say('Der Server antwortet gerade nicht richtig. Bitte gleich nochmal versuchen.');
  if (d.ok && d.token) {
    session.set({ token: d.token, exp: d.expires_at });
    form.classList.add('ok'); $('#lockState span').textContent = 'Entsperrt'; $('#goTxt').textContent = 'Entsperrt'; say('', 'ok');
    pw.blur();
    const first = load();               // Daten schon holen, während die Animation läuft
    await wait(reduced ? 0 : 650);
    $('#login').classList.add('leave');
    await wait(reduced ? 0 : 380);
    enterApp(); await first;
    return;
  }
  if (d.error === 'locked') return lockedFor(d.retry_in || 900);
  if (d.error === 'no_password') return say('Es ist noch kein Zugangscode gesetzt. Das geht im Supabase-SQL-Editor (siehe supabase/dashboard.sql).');
  pw.setAttribute('aria-invalid', 'true');
  form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
  pw.select();
  const left = Number(d.left);
  say('Falscher Zugangscode.' + (left >= 0 && left <= 5 ? ` Noch ${left} ${left === 1 ? 'Versuch' : 'Versuche'}, dann 15 Minuten Pause.` : ''));
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ App-Zustand
let stats = null, prev = null, version = null, lastOk = 0, connected = null, pollT = null, firstRender = true;
const lat = [];
function enterApp() {
  $('#login').hidden = true;
  renderLinks();
  $('#app').hidden = false;
  document.body.classList.add('enter');
  const s = session.get() || mem; $('#sExp').textContent = s && s.exp ? fmtLong(new Date(s.exp)) : '–';
  if (stats) render();
  schedule();
}
function schedule() { clearTimeout(pollT); pollT = setTimeout(() => { if (!document.hidden) load(); else schedule(); }, POLL_MS); }

async function load() {
  const t = token();
  if (!t) return showLogin();
  const live = $('#live');
  live.classList.remove('tick');
  if (!stats) live.dataset.state = 'load';
  let r;
  try { r = await rpc('dashboard_stats', { token: t }); } catch (_) { r = null; }
  if (r && r.ok && r.data && r.data.error === 'auth') { session.clear(); clearTimeout(pollT); return showLogin('Deine Sitzung ist abgelaufen. Bitte melde dich neu an.'); }
  if (r && notSetUp(r)) { session.clear(); clearTimeout(pollT); return showLogin('Der Login ist auf dem Server noch nicht eingerichtet (supabase/dashboard.sql).', 'error'); }
  if (r && r.ok && r.data && typeof r.data.total === 'number') {
    lat.push(Math.round(r.ms)); if (lat.length > 30) lat.shift();
    prev = stats; stats = r.data; lastOk = Date.now(); connected = true;
    live.dataset.state = 'ok'; $('#liveTxt').textContent = 'Live';
    render();
  } else {
    connected = false; live.dataset.state = 'err'; $('#liveTxt').textContent = 'Keine Verbindung';
    renderSystem();
  }
  void live.offsetWidth; live.classList.add('tick');
  schedule();
}
async function loadVersion() {
  try { const t = await (await fetch('/sw.js', { cache: 'no-store' })).text(); const m = t.match(/const VERSION = '([^']+)'/); if (m) version = m[1]; } catch (_) {}
  $('#ver').textContent = version || 'v–'; renderSystem();
}
$('#live').addEventListener('click', () => load());
$('#logout').addEventListener('click', async () => {
  const t = token();
  let failed = false;
  if (t) { try { const r = await rpc('dashboard_logout', { token: t }); failed = !r || !r.ok; } catch (_) { failed = true; } }
  session.clear(); clearTimeout(pollT); stats = prev = null; firstRender = true;
  showLogin(failed ? 'Lokal abgemeldet. Der Server war nicht erreichbar – die Sitzung dort läuft bis zum Ablauf weiter.' : 'Du bist abgemeldet.', 'info');
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#app').hidden) load(); });

// ------------------------------------------------------------------ Darstellung
function countTo(el, to) {
  const from = Number(el.dataset.cur ?? 0); el.dataset.cur = to;
  if (from === to || reduced) { el.textContent = to.toLocaleString('de-DE'); return; }
  const t0 = performance.now(), dur = firstRender ? 1300 : 800;
  (function step(t) {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = Math.round(from + (to - from) * e).toLocaleString('de-DE');
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
function flash(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

function render() {
  if ($('#app').hidden) return; // wird beim Einblenden nachgeholt (enterApp)
  const s = stats, days = s.per_day || [];
  const this7 = days.slice(-7).reduce((a, d) => a + d.n, 0), last7 = days.slice(-14, -7).reduce((a, d) => a + d.n, 0);
  const today = days.length ? days[days.length - 1].n : 0;

  // Hero
  countTo($('#total'), s.total);
  if (prev && s.total > prev.total) { flash($('#total')); const n = s.total - prev.total; toast(n === 1 ? 'Neue Anmeldung' : `${n} neue Anmeldungen`, `Jetzt ${s.total.toLocaleString('de-DE')} Nutzer`); }
  $('#heroChips').innerHTML =
    `<span class="chip ${s.new_24h ? 'up' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg>+${s.new_24h} in 24 h</span>` +
    `<span class="chip">${s.confirmed} bestätigt · ${pct(s.confirmed, s.total)} %</span>`;
  document.title = `${s.total} Nutzer · Zentrale`;
  drawHero();

  // KPIs
  kpi('new_24h', s.new_24h, { spark: days.map((d) => d.n), hi: 1, foot: `Heute bisher <b>${today}</b>` });
  const diff = this7 - last7;
  kpi('new_7d', s.new_7d, { spark: days.map((d) => d.n), hi: 7,
    foot: `<span class="delta ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : '± '}${diff}</span> ggü. Vorwoche` });
  kpi('active_24h', s.active_24h, { gauge: pct(s.active_24h, s.total) });
  kpi('active_7d', s.active_7d, { gauge: pct(s.active_7d, s.total) });

  renderFeed(); renderFunnel(); renderHours(); renderSystem();
  firstRender = false;
}

function kpi(key, v, o) {
  const card = $(`.kpi[data-k="${key}"]`), n = $('[data-v]', card);
  if (prev && prev[key] !== v) flash(n);
  countTo(n, v);
  if (o.foot != null) $('[data-f]', card).innerHTML = o.foot;
  if (o.spark) {
    const svg = $('[data-spark]', card), a = o.spark, max = Math.max(1, ...a), w = 108 / a.length;
    svg.innerHTML = a.map((x, i) => { const h = Math.max(2, (x / max) * 36); return `<rect class="${i >= a.length - o.hi ? 'hi' : ''}" x="${f1(i * w + w * 0.16)}" y="${f1(40 - h)}" width="${f1(w * 0.68)}" height="${f1(h)}" rx="1.5"/>`; }).join('');
  }
  if (o.gauge != null) {
    $('[data-g]', card).setAttribute('stroke-dasharray', `${Math.max(0.01, o.gauge)} 100`);
    $('[data-p]', card).textContent = o.gauge + '%';
  }
}

// ---- Hauptdiagramm: Nutzer insgesamt (Linie) + neue Konten pro Tag (Balken)
let geo = null, drawnW = -1;
function smooth(p) { // monotone Kurve (Fritsch–Carlson): kein Überschwingen
  const n = p.length; if (n < 2) return n ? `M${p[0][0]},${p[0][1]}` : '';
  const m = [], t = [];
  for (let i = 0; i < n - 1; i++) m[i] = (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]);
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${f1(p[0][0])},${f1(p[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1][0] - p[i][0]) / 3;
    d += `C${f1(p[i][0] + h)},${f1(p[i][1] + t[i] * h)} ${f1(p[i + 1][0] - h)},${f1(p[i + 1][1] - t[i + 1] * h)} ${f1(p[i + 1][0])},${f1(p[i + 1][1])}`;
  }
  return d;
}
function drawHero() {
  const box = $('#heroChart'); if (!stats) return;
  const days = stats.per_day || [], n = days.length;
  if (!n) { box.innerHTML = '<p class="empty">Noch keine Daten.</p>'; return; }
  const W = Math.max(260, box.clientWidth), H = Math.max(200, box.clientHeight);
  const L = 36, R = 14, T = 12, B = 26, PH = H - T - B, PW = W - L - R;
  const cum = new Array(n); cum[n - 1] = stats.total;
  for (let i = n - 1; i > 0; i--) cum[i - 1] = Math.max(0, cum[i] - days[i].n);
  const hi0 = Math.max(...cum), lo0 = Math.min(...cum), span = Math.max(2, hi0 - lo0);
  const lo = Math.max(0, Math.floor(lo0 - span * 0.35)), hi = Math.ceil(hi0 + span * 0.12);
  const x = (i) => L + PW * ((i + 0.5) / n), y = (v) => T + PH * (1 - (v - lo) / (hi - lo || 1));
  const maxN = Math.max(1, ...days.map((d) => d.n)), BH = PH * 0.34, bw = Math.min(22, (PW / n) * 0.56);
  const ticks = [...new Set([lo, Math.round((lo + hi) / 2), hi])];
  const pts = cum.map((v, i) => [x(i), y(v)]), line = smooth(pts);
  const area = `${line}L${f1(pts[n - 1][0])},${T + PH}L${f1(pts[0][0])},${T + PH}Z`;
  const xl = [0, Math.floor((n - 1) / 2), n - 1];
  box.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nutzer insgesamt in den letzten ${n} Tagen: von ${cum[0]} auf ${cum[n - 1]}. Neue Konten pro Tag zwischen 0 und ${maxN}.">
      <defs><linearGradient id="gArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2b4acb" stop-opacity=".2"/><stop offset="1" stop-color="#2b4acb" stop-opacity="0"/></linearGradient></defs>
      <g class="grid">${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/><text class="axis" x="${L - 8}" y="${f1(y(v) + 3.5)}" text-anchor="end">${v}</text>`).join('')}</g>
      <g>${days.map((d, i) => { const h = Math.max(2, (d.n / maxN) * BH); return `<rect class="bar${d.n === maxN && d.n ? ' hot' : ''}" data-i="${i}" x="${f1(x(i) - bw / 2)}" y="${f1(T + PH - h)}" width="${f1(bw)}" height="${f1(h)}" rx="3"/>`; }).join('')}</g>
      <path class="area" d="${area}" ${firstRender && !reduced ? '' : 'style="opacity:1;animation:none"'}/>
      <path class="cum${firstRender && !reduced ? ' draw' : ''}" pathLength="1" d="${line}"/>
      <circle class="endring" cx="${f1(pts[n - 1][0])}" cy="${f1(pts[n - 1][1])}" r="5"/>
      <circle cx="${f1(pts[n - 1][0])}" cy="${f1(pts[n - 1][1])}" r="4.5" fill="#fffefb" stroke="#2b4acb" stroke-width="2.6"/>
      ${xl.map((i) => `<text class="axis" x="${f1(x(i))}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" ${i === 0 ? `dx="${-bw / 2}"` : i === n - 1 ? `dx="${bw / 2}"` : ''}>${i === n - 1 ? 'Heute' : fmtDay(dayDate(days[i].d))}</text>`).join('')}
      <g id="hov" style="display:none"><line class="xhair" y1="${T}" y2="${T + PH}"/><circle r="5.5" fill="#2b4acb" stroke="#fffefb" stroke-width="2.5"/></g>
      <rect id="hit" x="${L}" y="0" width="${PW}" height="${H}" fill="transparent"/>
    </svg><div class="tip" id="tip"></div>`;
  geo = { L, PW, n, x, y, cum, days, W }; drawnW = box.clientWidth;
}
(function heroHover() {
  const box = $('#heroChart');
  const show = (e) => {
    if (!geo || !e.target.closest('#hit')) return;
    const r = box.getBoundingClientRect(), px = e.clientX - r.left;
    const i = Math.max(0, Math.min(geo.n - 1, Math.floor(((px - geo.L) / geo.PW) * geo.n)));
    const cx = geo.x(i), cy = geo.y(geo.cum[i]), d = geo.days[i];
    const g = $('#hov', box); g.style.display = '';
    $('line', g).setAttribute('x1', cx); $('line', g).setAttribute('x2', cx);
    $('circle', g).setAttribute('cx', cx); $('circle', g).setAttribute('cy', cy);
    $$('.bar', box).forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === i));
    const tip = $('#tip', box), dt = dayDate(d.d);
    tip.innerHTML = `<b>${esc(i === geo.n - 1 ? 'Heute' : dt.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }))}</b>` +
      `<div><span>Nutzer</span><strong class="num">${geo.cum[i]}</strong></div><div><span>Neu</span><strong class="num">+${d.n}</strong></div>`;
    tip.style.left = Math.max(80, Math.min(geo.W - 80, cx)) + 'px'; tip.style.top = cy + 'px';
    tip.classList.add('show');
  };
  const hide = () => { const g = $('#hov', box); if (g) g.style.display = 'none'; const t = $('#tip', box); if (t) t.classList.remove('show'); $$('.bar', box).forEach((b) => b.classList.remove('on')); };
  box.addEventListener('pointermove', show); box.addEventListener('pointerdown', show);
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) hide(); });
  new ResizeObserver(() => { if (!stats || $('#app').hidden || Math.abs(box.clientWidth - drawnW) < 2) return; const fr = firstRender; firstRender = false; drawHero(); firstRender = fr; }).observe(box);
})();

// ---- Feed: letzte Anmeldungen (Konto-Nummer = Reihenfolge der Anmeldung)
function rel(d) {
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  const days = Math.floor(s / 86400); return days === 1 ? 'vor 1 Tag' : `vor ${days} Tagen`;
}
function renderFeed() {
  const list = stats.signups || [], box = $('#feed');
  const before = new Set((prev && prev.signups) || []);
  $('#feedTag').textContent = list.length ? `Letzte ${list.length}` : 'Live';
  if (!list.length) { box.innerHTML = '<p class="empty">Noch keine Anmeldungen.</p>'; return; }
  const key = (d) => d.toDateString(), now = new Date(), yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const name = (d) => key(d) === key(now) ? 'Heute' : key(d) === key(yest) ? 'Gestern' : d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  let html = '', cur = null, groups = {};
  list.forEach((iso) => { const k = key(new Date(iso)); groups[k] = (groups[k] || 0) + 1; });
  list.forEach((iso, idx) => {
    const d = new Date(iso), k = key(d);
    if (k !== cur) { cur = k; html += `<div class="dayh mono"><span>${esc(name(d))}</span><span>${groups[k]}</span></div>`; }
    const isNew = prev && !before.has(iso);
    html += `<div class="ev${isNew ? ' new' : ''}"><time datetime="${esc(iso)}">${fmtTime(d)}</time><span>Konto Nr. ${(stats.total - idx).toLocaleString('de-DE')}</span><em data-rel="${esc(iso)}">${rel(d)}</em></div>`;
  });
  box.innerHTML = html;
}

// ---- Trichter
function renderFunnel() {
  const s = stats, t = s.total;
  const rows = [['Konten', t], ['E-Mail bestätigt', s.confirmed], ['Schrift gespeichert', s.fonts], ['Mit GoodNotes-Vorlage', s.with_template]];
  const box = $('#steps');
  if (!box.children.length) box.innerHTML = rows.map(() => '<div class="step"><span></span><b class="num"></b><div class="track"><i></i></div></div>').join('');
  rows.forEach(([l, v], i) => {
    const el = box.children[i];
    $('span', el).textContent = l;
    $('b', el).innerHTML = `${v.toLocaleString('de-DE')}<small>${pct(v, t)} %</small>`;
    requestAnimationFrame(() => { $('i', el).style.width = (t ? Math.max(1.5, (v / t) * 100) : 0) + '%'; });
  });
}

// ---- Tageszeit (Ortszeit) der letzten Anmeldungen
function renderHours() {
  const list = stats.signups || [], h = new Array(24).fill(0);
  list.forEach((iso) => h[new Date(iso).getHours()]++);
  const top = Math.max(...h), max = Math.max(1, top), peaks = h.map((v, i) => (top && v === top ? i : -1)).filter((i) => i >= 0), nowH = new Date().getHours();
  const box = $('#hbars');
  if (!box.children.length) {
    box.innerHTML = h.map(() => '<i></i>').join('');
    $('.hlab').innerHTML = h.map((_, i) => `<span>${i % 6 === 0 ? i : ''}</span>`).join('');
  }
  h.forEach((v, i) => {
    const el = box.children[i];
    el.style.setProperty('--h', Math.max(3, (v / max) * 100) + '%');
    el.className = (peaks.includes(i) ? 'peak' : '') + (i === nowH ? ' now' : '');
    el.title = `${i}–${i + 1} Uhr: ${v}`;
  });
  const at = peaks.length > 3 ? null : peaks.length > 1 ? peaks.slice(0, -1).join(', ') + ' und ' + peaks[peaks.length - 1] : String(peaks[0]);
  box.setAttribute('aria-label', `Anmeldungen nach Uhrzeit, letzte ${list.length}.` + (at ? ` Am meisten um ${at} Uhr.` : ''));
  $('#hoursTag').textContent = `Letzte ${list.length}`;
  $('#hnote').innerHTML = !list.length ? 'Noch keine Anmeldungen.' : (at ? `Am meisten um <b>${at} Uhr</b> (${peaks.length > 1 ? 'je ' : ''}${top}). ` : `Gleichmäßig über den Tag verteilt (bis ${top} pro Stunde). `) + 'Umrandet: jetzt.';
}

// ---- System
function renderSystem() {
  $('#sVer').textContent = version || '–';
  if (lat.length) {
    $('#sLat').textContent = lat[lat.length - 1] + ' ms';
    const max = Math.max(...lat, 1), min = Math.min(...lat), w = 80 / Math.max(1, lat.length - 1);
    $('#latSpark').innerHTML = `<polyline points="${lat.map((v, i) => `${f1(i * w)},${f1(20 - ((v - min) / Math.max(1, max - min)) * 18)}`).join(' ')}"/>`;
  }
  $('#sConn').innerHTML = connected == null ? '–' : connected ? '<span class="okdot"></span>verbunden' : 'unterbrochen';
  if (stats && stats.first_signup) $('#sFirst').textContent = fmtLong(new Date(stats.first_signup));
  tickClock();
}
function tickClock() {
  const now = new Date();
  $('#clock').textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + now.toLocaleTimeString('de-DE');
  if (lastOk) {
    const s = Math.round((Date.now() - lastOk) / 1000);
    $('#sUpd').textContent = `${new Date(lastOk).toLocaleTimeString('de-DE')} · vor ${s} s`;
    $('#liveTime').textContent = s < 2 ? 'jetzt' : `vor ${s} s`;
  }
  $$('[data-rel]').forEach((el) => { el.textContent = rel(new Date(el.dataset.rel)); });
}
setInterval(() => { if (!$('#app').hidden) tickClock(); }, 1000);

function renderLinks() { // only after login: no project/GitHub links in the page before that
  $('#links').innerHTML = LINKS.map((l) =>
  `<a class="lk" href="${esc(l.href)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${l.icon}</svg><span>${esc(l.label)}<em>${esc(l.sub)} ↗</em></span></a>`).join('');
}

// ---- Toast
let toastT;
function toast(title, sub) {
  const t = $('#toast');
  t.innerHTML = `<span class="logo"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 23c4-1 6-7 9-11s6-6 8-4-2 6-5 8-6 4-3 5 6-3 9-3" stroke="#fff" stroke-width="2.6"/></svg></span><div><b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 5200);
}

// ---- Leuchtender Rand unter dem Mauszeiger
document.addEventListener('pointermove', (e) => {
  const c = e.target.closest && e.target.closest('.card'); if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px');
}, { passive: true });

// ------------------------------------------------------------------ Start
document.documentElement.style.setProperty('--poll', POLL_MS + 'ms');
try { localStorage.removeItem(STORE); } catch (_) {} // old versions kept the token in localStorage
loadVersion();
if (token()) { enterApp(); load(); }
else showLogin();
