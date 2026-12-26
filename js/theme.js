// Farbdesigns und Dunkelmodus. Läuft als klassisches Skript im <head> (vor dem ersten Zeichnen, sonst blitzt es hell).
// „Standard hell“ setzt keine einzige Variable: dann gelten die Werte aus den CSS-Dateien, also das bisherige Aussehen.
// Die Wahl liegt nur auf diesem Gerät (localStorage). Das Blatt und alle Exporte bleiben davon unberührt.
(function () {
  var KEY = 'handschrift.theme';
  var K = ['bg', 'panel', 'line', 'ink', 'muted', 'accent'];
  function pal(s) { var a = s.split(' '), o = {}; K.forEach(function (k, i) { o[k] = '#' + a[i]; }); return o; }
  var THEMES = [
    ['std', 'Standard', 'f4f2ec fffefb e4e0d6 1d2433 5f6673 2b4acb', '121214 1c1c1f 2e2e33 ececea a1a1aa 8ea2ff'],
    ['klar', 'Klar', 'f2f2f7 ffffff e5e5ea 1c1c1e 636366 0066cc', '000000 1c1c1e 38383a ffffff aeaeb2 3d9bff'],
    ['notiz', 'Notizbuch', 'f7f7f5 ffffff e9e9e7 37352f 6b6a66 1f6fbf', '191919 222222 333333 e6e6e6 9b9b9b 4a9ee8'],
    ['nacht', 'Nachtblau', 'f6f8fa ffffff d1d9e0 1f2328 59636e 0969da', '0d1117 161b22 30363d e6edf3 8b949e 4493f8'],
    ['wald', 'Wald', 'f1f5ee fdfefb dbe4d5 1c2a1e 566658 2f6b3a', '101512 1a211c 2c372e e6efe4 9db09f 86d693'],
    ['beere', 'Beere', 'fbf0f4 fffdfe efd9e1 33131f 745562 b4175a', '161113 211a1d 3a2c32 f4e8ec bda4ad ff8fbb'],
    ['sonne', 'Sonne', 'fdf2e9 fffdfa f1dccb 34180a 76584a b4470c', '161210 211b17 3a2e26 f5ebe4 bba799 ffa267'],
    ['lila', 'Lavendel', 'f3f1fb fefdff e1ddf2 201a3a 625c7c 6440c4', '131218 1d1b25 322f40 ebe8f8 a9a3c4 b7a1ff']
  ].map(function (t) { return { id: t[0], name: t[1], light: pal(t[2]), dark: pal(t[3]) }; });
  var DEFAULTS = { id: 'std', mode: 'auto', accent: '#2b4acb', tone: '#c9a44c', tint: 10 };
  var MAX_SAVED = 8;

  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function mix(a, b, t) {
    var y = rgb(b);
    return '#' + rgb(a).map(function (v, i) { return Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0'); }).join('');
  }
  function lum(h) {
    var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var state = load();

  // Nur bekannte Werte übernehmen: der Speicher kann alt oder verändert sein
  function clean(s) {
    var o = {}, hex = /^#[0-9a-f]{6}$/i;
    s = s || {};
    o.id = s.id === 'mix' || THEMES.some(function (t) { return t.id === s.id; }) ? s.id : DEFAULTS.id;
    o.mode = s.mode === 'light' || s.mode === 'dark' ? s.mode : 'auto';
    o.accent = hex.test(s.accent) ? s.accent : DEFAULTS.accent;
    o.tone = hex.test(s.tone) ? s.tone : DEFAULTS.tone;
    o.tint = typeof s.tint === 'number' && s.tint >= 0 && s.tint <= 30 ? s.tint : DEFAULTS.tint;
    // eigene gespeicherte Mischungen
    o.saved = (Array.isArray(s.saved) ? s.saved : []).filter(function (m) {
      return m && typeof m.name === 'string' && hex.test(m.accent) && hex.test(m.tone) && typeof m.tint === 'number' && m.tint >= 0 && m.tint <= 30;
    }).slice(0, MAX_SAVED).map(function (m) { return { name: m.name.slice(0, 24), accent: m.accent, tone: m.tone, tint: m.tint }; });
    return o;
  }
  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return clean(null); }
  }
  function isDark() { return state.mode === 'dark' || (state.mode === 'auto' && !!media && media.matches); }

  function palette(dark) {
    var t = THEMES.filter(function (x) { return x.id === state.id; })[0];
    if (t) return t[dark ? 'dark' : 'light'];
    // Eigene Mischung: Grautöne mit dem Hintergrund-Ton einfärben, Akzent bei Bedarf anpassen, bis er lesbar ist
    var k = state.tint / 100;
    var b = THEMES[0][dark ? 'dark' : 'light'];
    var base = dark ? b : { bg: '#f6f6f6', panel: '#ffffff', line: '#e0e0e0', ink: '#1d1d22', muted: '#5c5c66' };
    var p = { bg: mix(base.bg, state.tone, k), panel: mix(base.panel, state.tone, k * 0.4), line: mix(base.line, state.tone, k), ink: base.ink, muted: base.muted };
    var a = state.accent;
    for (var i = 0; i < 24 && (contrast(a, p.panel) < 4.5 || contrast(a, p.bg) < 4); i++) a = mix(a, dark ? '#ffffff' : '#000000', 0.08);
    p.accent = a;
    return p;
  }

  function variables(dark) {
    var p = palette(dark);
    var warn = dark ? '#e8b04b' : '#9a5b00', ok = dark ? '#5fd08f' : '#1d7a46', danger = dark ? '#ff8a80' : '#b3261e';
    var s = dark ? 0.14 : 0.09;
    return {
      bg: p.bg, panel: p.panel, line: p.line, ink: p.ink, muted: p.muted, accent: p.accent,
      'accent-ink': contrast('#ffffff', p.accent) >= contrast('#111111', p.accent) ? '#ffffff' : '#111111',
      ok: ok, warn: warn, danger: danger,
      field: dark ? mix(p.panel, p.ink, 0.04) : '#ffffff',
      'field-on': dark ? mix(p.panel, p.ink, 0.16) : '#ffffff',
      'line-strong': mix(p.line, p.ink, 0.14),
      soft: mix(p.bg, p.ink, 0.06), 'soft-2': mix(p.bg, p.ink, 0.08),
      'text-2': mix(p.ink, p.panel, 0.2), 'text-3': mix(p.ink, p.panel, 0.12),
      hover: mix(p.panel, p.ink, 0.07), tint: mix(p.panel, p.bg, 0.65),
      'warn-bg': mix(p.panel, warn, s), 'warn-line': mix(p.panel, warn, 0.4), 'warn-ink': mix(warn, p.ink, 0.35),
      'ok-bg': mix(p.panel, ok, s), 'ok-line': mix(p.panel, ok, 0.4),
      'err-bg': mix(p.panel, danger, s), 'err-line': mix(p.panel, danger, 0.4), 'err-ink': mix(danger, p.ink, 0.35),
      mark: dark ? '#6e5710' : '#ffe08a',
      topbar: 'rgba(' + rgb(p.bg).join(',') + ',0.92)',
      shadow: dark ? '0 1px 2px rgba(0,0,0,.4), 0 6px 24px rgba(0,0,0,.35)' : '0 1px 2px rgba(30,30,20,.06), 0 6px 24px rgba(30,30,20,.06)'
    };
  }

  var applied = [];
  function apply() {
    var root = document.documentElement, dark = isDark();
    applied.forEach(function (n) { root.style.removeProperty('--' + n); });
    var v = variables(dark);
    applied = [];
    if (state.id !== 'std' || dark) {
      Object.keys(v).forEach(function (n) { root.style.setProperty('--' + n, v[n]); applied.push(n); });
    }
    root.style.colorScheme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = v.bg;
  }

  function set(patch) {
    var next = {};
    Object.keys(state).forEach(function (k) { next[k] = state[k]; });
    Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    state = clean(next);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* privater Modus: gilt dann bis zum Neuladen */ }
    apply();
  }

  window.HSTheme = {
    THEMES: THEMES,
    get: function () { return Object.assign({}, state); },
    set: set,
    // alles auf Anfang, auch die Farbregler; gespeicherte Mischungen bleiben
    reset: function () { set(DEFAULTS); },
    MAX_SAVED: MAX_SAVED,
    isDark: isDark,
    colors: function () { return variables(isDark()); },
    mix: mix,
    contrast: contrast
  };

  apply();
  if (media && media.addEventListener) media.addEventListener('change', function () { if (state.mode === 'auto') apply(); });
  // Zweiter offener Tab zieht mit
  window.addEventListener('storage', function (e) { if (e.key === KEY) { state = load(); apply(); } });
})();
