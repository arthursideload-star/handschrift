// Runder Knopf oben rechts mit dem Farbmischer. Die Farben selbst rechnet js/theme.js.
// Die Farben selbst rechnet js/theme.js.
const theme = window.HSTheme;
const btn = document.getElementById('theme-btn');
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function origin() {
  const r = btn?.getBoundingClientRect();
  return r && r.width ? [r.left + r.width / 2, r.top + r.height / 2] : [window.innerWidth - 40, 36];
}
const reach = ([x, y]) => Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

// Umschalten: das neue Design breitet sich als Kreis vom Knopf aus (wo der Browser es kann, sonst sofort)
function change(patch) {
  const run = () => { if (patch) theme.set(patch); else theme.reset(); render(); };
  if (calm() || !document.startViewTransition) return run();
  const [x, y] = origin();
  const root = document.documentElement;
  root.classList.add('theme-switching');
  const vt = document.startViewTransition(run);
  vt.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach([x, y])}px at ${x}px ${y}px)`] },
      { duration: 620, easing: 'cubic-bezier(.65,0,.25,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  vt.finished.finally(() => root.classList.remove('theme-switching'));
}

/* ------------------------------------------------------------ Mischer */
let panel = null;
const MODES = [['light', '☀️ Hell'], ['dark', '🌙 Dunkel'], ['auto', 'Auto']];

function build() {
  panel = document.createElement('div');
  panel.id = 'theme-panel';
  panel.className = 'theme-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Farben mischen');
  panel.hidden = true;
  panel.innerHTML = `
    <div class="segmented" data-modes>${MODES.map(([v, l]) => `<button type="button" data-mode="${v}">${l}</button>`).join('')}</div>
    <p class="theme-head">Fertige Designs</p>
    <div class="theme-presets">${theme.THEMES.map((t) => `<button type="button" data-preset="${t.id}"><i></i>${t.name}</button>`).join('')}</div>
    <p class="theme-head">Selber mischen</p>
    <label class="theme-row">Knöpfe &amp; Akzente <input type="color" data-mix="accent"></label>
    <label class="theme-row">Hintergrund-Ton <input type="color" data-mix="tone"></label>
    <label class="theme-range">Wie stark getönt?<input type="range" data-mix="tint" min="0" max="30" step="1"></label>
    <div class="theme-save">
      <input type="text" class="input" data-name maxlength="24" placeholder="Name (z. B. Meins)" aria-label="Name für diese Mischung">
      <button type="button" class="btn small" data-save>Speichern</button>
    </div>
    <p class="theme-head" data-saved-head>Meine Designs</p>
    <div class="theme-saved"></div>
    <p class="muted small">Die Schrift passt sich an, damit alles lesbar bleibt. Dein Blatt und deine Exporte ändern sich nicht.</p>
    <div class="theme-foot">
      <button type="button" class="btn small" data-reset>Zurück zu Standard</button>
    </div>`;
  document.body.append(panel);
  theme.THEMES.forEach((t) => { panel.querySelector(`[data-preset="${t.id}"] i`).style.background = t.light.accent; });

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) change({ mode: b.dataset.mode });
    else if (b.dataset.preset) change({ id: b.dataset.preset });
    else if ('reset' in b.dataset) change(null);
    else if ('save' in b.dataset) save();
    else if (b.dataset.use) { const m = theme.get().saved[b.dataset.use]; change({ id: 'mix', accent: m.accent, tone: m.tone, tint: m.tint }); }
    else if (b.dataset.del) { theme.set({ saved: theme.get().saved.filter((_, i) => i !== Number(b.dataset.del)) }); render(); }
  });
  panel.querySelector('[data-name]').addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  // Beim Ziehen direkt einfärben, ohne Übergang
  panel.addEventListener('input', (e) => {
    const k = e.target.dataset.mix;
    if (!k) return;
    theme.set({ id: 'mix', [k]: k === 'tint' ? Number(e.target.value) : e.target.value });
    render();
  });
}

// Aktuelle Mischung unter einem Namen merken; gleicher Name überschreibt
function save() {
  const s = theme.get();
  const input = panel.querySelector('[data-name]');
  let n = 1;
  while (s.saved.some((m) => m.name === `Mein Design ${n}`)) n++;
  const name = input.value.trim() || `Mein Design ${n}`;
  const saved = s.saved.filter((m) => m.name !== name);
  if (saved.length >= theme.MAX_SAVED) return;
  theme.set({ id: 'mix', saved: [...saved, { name, accent: s.accent, tone: s.tone, tint: s.tint }] });
  input.value = '';
  render();
}

function renderSaved(s) {
  const list = panel.querySelector('.theme-saved');
  panel.querySelector('[data-saved-head]').hidden = !s.saved.length;
  list.replaceChildren(...s.saved.map((m, i) => {
    const chip = document.createElement('span');
    const on = s.id === 'mix' && m.accent === s.accent && m.tone === s.tone && m.tint === s.tint;
    chip.className = on ? 'theme-chip on' : 'theme-chip';
    const use = document.createElement('button');
    use.type = 'button';
    use.dataset.use = i;
    use.setAttribute('aria-pressed', on);
    const dot = document.createElement('i');
    dot.style.background = `linear-gradient(135deg, ${m.accent} 55%, ${m.tone} 55%)`;
    use.append(dot, m.name);
    const del = document.createElement('button');
    del.type = 'button';
    del.dataset.del = i;
    del.className = 'theme-del';
    del.textContent = '×';
    del.setAttribute('aria-label', `„${m.name}“ löschen`);
    chip.append(use, del);
    return chip;
  }));
  const full = s.saved.length >= theme.MAX_SAVED;
  const btnSave = panel.querySelector('[data-save]');
  btnSave.textContent = full ? 'Voll (8)' : 'Speichern';
  btnSave.disabled = full;
}

function render() {
  if (!panel) return;
  const s = theme.get();
  panel.querySelectorAll('[data-mode]').forEach((b) => { const on = b.dataset.mode === s.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  panel.querySelectorAll('[data-preset]').forEach((b) => { const on = b.dataset.preset === s.id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  panel.querySelectorAll('[data-mix]').forEach((i) => { i.value = s[i.dataset.mix]; });
  renderSaved(s);
}

function open(yes, focus = false) {
  if (yes && !panel) build();
  if (!panel) return;
  panel.hidden = !yes;
  btn.setAttribute('aria-expanded', yes);
  if (!yes) return;
  render();
  const r = btn.getBoundingClientRect();
  panel.style.top = `${Math.max(8, r.bottom + 8)}px`;
  panel.style.right = `${Math.max(8, Math.min(document.documentElement.clientWidth - r.right, document.documentElement.clientWidth - panel.offsetWidth - 8))}px`;
  panel.style.maxHeight = `${window.innerHeight - r.bottom - 16}px`;
  if (focus) (panel.querySelector('[data-mode].on') || panel.querySelector('button')).focus({ preventScroll: true });
}

// Tastatur: Das Menü steht im Dokument ganz hinten. Tab am Ende (oder rückwärts am Anfang) führt zurück zum Farbknopf.
function tabOut(e) {
  if (e.key !== 'Tab' || !panel || panel.hidden) return;
  const all = [...panel.querySelectorAll('button:not(:disabled), input')].filter((x) => x.offsetParent !== null);
  const at = document.activeElement;
  if (at === btn && !e.shiftKey) (e.preventDefault(), all[0].focus());
  else if (panel.contains(at) && ((e.shiftKey && at === all[0]) || (!e.shiftKey && at === all[all.length - 1]))) (e.preventDefault(), open(false), btn.focus());
}

if (theme && btn) {
  btn.addEventListener('click', () => open(!panel || panel.hidden, true));
  document.addEventListener('keydown', tabOut);
  document.addEventListener('pointerdown', (e) => { if (panel && !panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !panel.hidden) { open(false); btn.focus(); } });
  window.addEventListener('resize', () => { if (panel && !panel.hidden) open(true); });
}
