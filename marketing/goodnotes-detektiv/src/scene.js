// Szenen-Engine für „Der GoodNotes-Detektiv“ (1080 × 1920, 30 fps).
// render(t) setzt den kompletten Bildzustand für den Zeitpunkt t (Sekunden). Alles wird aus t berechnet,
// es laufen keine CSS-Animationen → jedes Bild ist reproduzierbar und kann einzeln gerendert werden.
// Daten kommen über window.__DATA = { vo: timeline_vo.json, font: demo-schrift.json }.
(function () {
  'use strict';
  const W = 1080, H = 1920, FPS = 30;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const P = (t, a, b) => clamp((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const eio = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const eo = (k) => 1 - Math.pow(1 - k, 3);
  const ei = (k) => k * k * k;
  const back = (k) => { const c1 = 1.8, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const wob = (t, f, ph = 0) => Math.sin(t * f + ph) * 0.6 + Math.sin(t * f * 2.31 + ph * 1.7) * 0.4;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const SRC_W = 2360;
  const CAP = (seq, i) => `../captures/${seq}/${String(i).padStart(4, '0')}.png`;
  const C = { ink: '#0b0f1a', amber: '#ffc15e', blue: '#2b4acb', coat: '#24345a', coatShade: '#16213d', coatHi: '#36507f', glove: '#4b3024', gloveHi: '#7a5240', brass: '#dcaa3e', brassHi: '#f8de8f', brassShade: '#9a7224', wood: '#5b3a22', woodHi: '#8a5a36', red: '#d6332b', cream: '#f4f2ec' };

  let pending = [];
  const stage = document.getElementById('stage');

  // ---------- kleine DOM-Helfer
  function h(tag, attrs, parent, html) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'style' && typeof attrs[k] === 'object') Object.assign(e.style, attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  const px = (v) => v + 'px';
  function place(e, x, y, w, hh) { e.style.left = px(x); e.style.top = px(y); if (w != null) e.style.width = px(w); if (hh != null) e.style.height = px(hh); }
  function tf(e, x, y, s = 1, r = 0, o) { e.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`; if (o != null) e.style.opacity = o; }
  function show(e, on) { e.style.display = on ? '' : 'none'; }
  // Kamera: Weltpunkt (wx,wy) landet auf Bildpunkt (sx,sy)
  function camSet(cam, wx, wy, s, sx = 540, sy = 960, rot = 0) { cam.style.transform = `translate(${sx}px,${sy}px) rotate(${rot}deg) scale(${s}) translate(${-wx}px,${-wy}px)`; }
  function camKeys(t, keys) { // keys: [t, wx, wy, s, sx, sy] – stückweise mit easeInOut
    if (t <= keys[0][0]) return keys[0].slice(1);
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (t <= b[0]) { const k = eio(P(t, a[0], b[0])); return a.slice(1).map((v, j) => lerp(v, b[j + 1], k)); }
    }
    return keys[keys.length - 1].slice(1);
  }
  function pathKeys(t, keys) { // [t, x, y, ...] linear mit eio pro Segment
    return camKeys(t, keys);
  }

  // Bildausschnitt aus einer Aufnahme (CSS-Pixel der App, Quelle hat 2× Auflösung)
  function crop(parent, x, y, w, hh, srcW = SRC_W, scaleSrc = 2) {
    const el = h('div', { class: 'crop' }, parent);
    place(el, x, y, w, hh);
    const img = h('img', { alt: '' }, el);
    const o = {
      el, img, cur: '',
      set(src, r) {
        const s = w / (r[2] * scaleSrc);
        img.style.width = px(srcW * s);
        img.style.left = px(-r[0] * scaleSrc * s);
        img.style.top = px(-r[1] * scaleSrc * s);
        if (o.cur !== src) { o.cur = src; img.src = src; pending.push(img.decode().catch(() => {})); }
      },
    };
    return o;
  }

  // ---------- Stimme: Mundbewegung aus der Lautstärke-Hüllkurve
  const VO = window.__DATA.vo;
  const FONT = window.__DATA.font;
  function voAt(t, who) {
    for (const l of VO.lines) {
      if (who && l.who !== who) continue;
      if (t >= l.start && t < l.start + l.dur) {
        const i = Math.floor((t - l.start) * FPS), e = l.env;
        return (e[clamp(i, 0, e.length - 1)] + e[clamp(i - 1, 0, e.length - 1)]) / 2;
      }
    }
    return 0;
  }
  function blinkAt(t, off = 0) {
    const p = 3.1, k = Math.round((t - off) / p);
    const tb = off + k * p + (hash(k + off) - 0.5) * 0.8;
    return clamp(1 - Math.abs(t - tb) / 0.075);
  }

  // ---------- Detektiv-Instanzen
  const DBASE = { x: 0, y: 0, scale: 1, rot: 0, headRot: 0, headX: 0, headY: 0, lookX: 0, lookY: 0, blink: 0, brow: 0, browTilt: 0, farSh: 12, farEl: -10, nearSh: -14, nearEl: 18, breathe: 0 };
  const POSE = {
    idle: { farSh: 8, farEl: -25, nearSh: -10, nearEl: 25 },
    inspect: { nearSh: 50, nearEl: 70, headRot: -4, lookX: -1, brow: -0.4, browTilt: 0.9 },
    point: { farSh: 95, farEl: -5, farHand: 'point' },
    pointUp: { farSh: 128, farEl: -12, farHand: 'point' },
    aha: { farSh: 30, farEl: 125, farHand: 'point', brow: 0.9 },
    lensCam: { nearSh: -25, nearEl: -130 },
    armsDown: { farSh: 6, farEl: -8, nearSh: -6, nearEl: 8 },
  };
  function mixPose(a, b, k) {
    const o = Object.assign({}, a);
    for (const key in b) {
      const vb = b[key];
      if (typeof vb === 'number') o[key] = lerp(a[key] != null ? a[key] : (DBASE[key] || 0), vb, k);
      else o[key] = k >= 0.5 ? vb : (a[key] != null ? a[key] : vb);
    }
    return o;
  }
  function makeDet(parent, prefix, s) {
    const wrap = h('div', { class: 'abs det' }, parent);
    wrap.innerHTML = Detective.create(prefix);
    const svg = wrap.querySelector('svg');
    svg.setAttribute('width', 600 * s);
    svg.setAttribute('height', 1000 * s);
    return {
      wrap, svg, s,
      atHead(hx, hy) { place(wrap, hx - 296 * s, hy - 230 * s); },
      pose(o, t) {
        const talk = o.talk || 0;
        Detective.pose(svg, prefix, Object.assign({ breathe: t * 2.2, talkPhase: t * 9.5 }, o, { talk }));
      },
      lensRect() { const l = svg.querySelector('#' + prefix + '-lens'); return l.getBoundingClientRect(); },
    };
  }
  function makeStudent(parent, prefix, s) {
    const wrap = h('div', { class: 'abs' }, parent);
    wrap.innerHTML = Student.create(prefix);
    const svg = wrap.querySelector('svg');
    svg.setAttribute('width', 520 * s);
    svg.setAttribute('height', 760 * s);
    return { wrap, svg, pose: (o) => Student.pose(svg, prefix, o) };
  }

  // ---------- Lupe (Hand des Detektivs in Nahaufnahmen) mit echter Vergrößerung des Inhalts darunter
  let lensN = 0;
  function makeLens(parent, contentRoot, R = 120, anchor = [1300, 2200]) {
    const id = 'lp' + (lensN++);
    const root = h('div', { class: 'layer' }, parent);
    const view = h('div', { class: 'layer' }, root);
    const inner = h('div', { class: 'abs', style: { left: '0px', top: '0px', transformOrigin: '0 0' } }, view);
    if (contentRoot) {
      const c = contentRoot.cloneNode(true);
      c.removeAttribute('id');
      c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
      c.classList.add('inlens');
      inner.appendChild(c);
    }
    const sv = h('div', { class: 'layer' }, root);
    sv.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><radialGradient id="${id}-g" cx=".32" cy=".28" r=".95"><stop offset="0" stop-color="#ffffff" stop-opacity=".25"/><stop offset=".45" stop-color="#cfeeff" stop-opacity=".05"/><stop offset="1" stop-color="#0b0f1a" stop-opacity=".22"/></radialGradient></defs>
      <path class="sl" fill="${C.coat}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>
      <path class="slh" fill="none" stroke="${C.coatHi}" stroke-width="9" stroke-linecap="round" opacity=".9"/>
      <path class="fo" fill="none" stroke="${C.coatShade}" stroke-width="7" stroke-linecap="round"/>
      <path class="cf" fill="${C.coatShade}" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round"/>
      <g class="mg">
        <rect x="${R + 18}" y="-19" width="215" height="38" rx="17" fill="${C.wood}" stroke="${C.ink}" stroke-width="6"/>
        <path d="M ${R + 34} -8 L ${R + 220} -8" stroke="${C.woodHi}" stroke-width="5" stroke-linecap="round"/>
        <rect x="${R + 8}" y="-25" width="34" height="50" rx="7" fill="${C.brass}" stroke="${C.ink}" stroke-width="5"/>
        <g transform="translate(${R + 140},0)">
          <path d="M -58 -34 C -64 -6, -60 30, -36 48 C -10 64, 40 60, 58 34 C 72 12, 66 -26, 44 -42 C 18 -58, -40 -58, -58 -34 Z" fill="${C.glove}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>
          <path d="M -30 -40 C -14 -30, -12 -10, -26 4 M -2 -44 C 12 -32, 12 -10, 0 4 M 26 -40 C 38 -28, 38 -8, 26 4" fill="none" stroke="#2e1c15" stroke-width="5" stroke-linecap="round"/>
          <path d="M -44 -30 C -40 -40, -30 -46, -20 -46" fill="none" stroke="${C.gloveHi}" stroke-width="5" stroke-linecap="round"/>
        </g>
        <circle r="${R}" fill="url(#${id}-g)"/>
        <circle r="${R + 13}" fill="none" stroke="${C.ink}" stroke-width="34"/>
        <circle r="${R + 13}" fill="none" stroke="${C.brass}" stroke-width="20"/>
        <path d="M ${-R * 0.92} ${-R * 0.36} A ${R + 13} ${R + 13} 0 0 1 ${-R * 0.3} ${-R * 0.98}" fill="none" stroke="${C.brassHi}" stroke-width="6" stroke-linecap="round"/>
        <path d="M ${R * 0.75} ${R * 0.78} A ${R + 13} ${R + 13} 0 0 1 ${R * 0.2} ${R * 1.06}" fill="none" stroke="${C.brassShade}" stroke-width="6" stroke-linecap="round"/>
        <path d="M ${-R * 0.62} ${-R * 0.34} C ${-R * 0.5} ${-R * 0.6}, ${-R * 0.24} ${-R * 0.74}, ${R * 0.02} ${-R * 0.78}" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".7"/>
        <path d="M ${-R * 0.72} ${-R * 0.08} L ${-R * 0.71} ${-R * 0.2}" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".55"/>
      </g></svg>`;
    const fo = sv.querySelector('.fo'), sl = sv.querySelector('.sl'), slh = sv.querySelector('.slh'), cf = sv.querySelector('.cf'), mg = sv.querySelector('.mg');
    return {
      root, R,
      update(cx, cy, mag = 1.8, sc = 1, on = true, anc = anchor) {
        show(root, on);
        if (!on) return;
        const ang = Math.atan2(anc[1] - cy, anc[0] - cx);
        const deg = (ang * 180) / Math.PI;
        mg.setAttribute('transform', `translate(${cx},${cy}) rotate(${deg}) scale(${sc})`);
        view.style.clipPath = `circle(${R * sc}px at ${cx}px ${cy}px)`;
        inner.style.transform = `translate(${cx - mag * cx}px,${cy - mag * cy}px) scale(${mag})`;
        // Ärmel von der Hand zum Bildrand
        const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
        const hx = cx + dx * (R + 175) * sc, hy = cy + dy * (R + 175) * sc;
        const w0 = 60 * sc, w1 = 125 * sc;
        const L = Math.hypot(anc[0] - hx, anc[1] - hy) + 300;
        const ex = hx + dx * L, ey = hy + dy * L;
        sl.setAttribute('d', `M ${hx + nx * w0} ${hy + ny * w0} L ${ex + nx * w1} ${ey + ny * w1} L ${ex - nx * w1} ${ey - ny * w1} L ${hx - nx * w0} ${hy - ny * w0} Z`);
        slh.setAttribute('d', `M ${hx + dx * 70 * sc + nx * w0 * 0.55} ${hy + dy * 70 * sc + ny * w0 * 0.55} L ${ex + nx * w1 * 0.6} ${ey + ny * w1 * 0.6}`);
        let fd = '';
        for (let k = 1; k <= 3; k++) { const q = 150 * k * sc, ww = (w0 + (w1 - w0) * (q / L)) * 0.7; fd += `M ${hx + dx * q + nx * ww} ${hy + dy * q + ny * ww} Q ${hx + dx * (q + 30 * sc)} ${hy + dy * (q + 30 * sc)} ${hx + dx * (q + 8 * sc) - nx * ww * 0.3} ${hy + dy * (q + 8 * sc) - ny * ww * 0.3} `; }
        fo.setAttribute('d', fd);
        const c0 = 6 * sc, c1 = 46 * sc, wc0 = 66 * sc, wc1 = 72 * sc;
        cf.setAttribute('d', `M ${hx + dx * c0 + nx * wc0} ${hy + dy * c0 + ny * wc0} L ${hx + dx * c1 + nx * wc1} ${hy + dy * c1 + ny * wc1} L ${hx + dx * c1 - nx * wc1} ${hy + dy * c1 - ny * wc1} L ${hx + dx * c0 - nx * wc0} ${hy + dy * c0 - ny * wc0} Z`);
      },
    };
  }

  // ---------- Comic-Schriftzüge (SVG-Text mit dicker Kontur)
  function burstPts(n, r0, r1, seed) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? r0 * (0.92 + hash(seed + i) * 0.16) : r1 * (0.86 + hash(seed + i * 3) * 0.28);
      pts.push((Math.cos(a) * r).toFixed(1) + ',' + (Math.sin(a) * r * 0.72).toFixed(1));
    }
    return pts.join(' ');
  }
  function makeBurst(parent, text, o = {}) {
    const fs = o.fs || 150, fill = o.fill || C.red, bg = o.bg || '#ffe14a';
    const el = h('div', { class: 'abs', style: { left: '0px', top: '0px', width: '0px', height: '0px' } }, parent);
    const bw = o.bw || fs * text.length * 0.42 + 120;
    el.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
      ${o.noBurst ? '' : `<polygon points="${burstPts(o.spikes || 14, bw * 0.5, bw * 0.72, o.seed || 3)}" fill="${C.ink}" transform="translate(10,14)"/>
      <polygon points="${burstPts(o.spikes || 14, bw * 0.5, bw * 0.72, o.seed || 3)}" fill="${bg}" stroke="${C.ink}" stroke-width="8" stroke-linejoin="round"/>
      <polygon points="${burstPts(o.spikes || 14, bw * 0.34, bw * 0.46, (o.seed || 3) + 9)}" fill="#fff" opacity=".55"/>`}
      <text x="0" y="${fs * 0.34}" text-anchor="middle" font-family="Bangers" font-size="${fs}" letter-spacing="${fs * 0.04}" fill="${C.ink}" stroke="${C.ink}" stroke-width="${fs * 0.16}" stroke-linejoin="round" transform="translate(${fs * 0.05},${fs * 0.06})">${text}</text>
      <text x="0" y="${fs * 0.34}" text-anchor="middle" font-family="Bangers" font-size="${fs}" letter-spacing="${fs * 0.04}" fill="${fill}" stroke="${C.ink}" stroke-width="${fs * 0.09}" stroke-linejoin="round" paint-order="stroke">${text}</text>
    </svg>`;
    return el;
  }
  // Einschlag-Animation: groß → Zielgröße mit Nachwippen, danach leichtes Zittern
  function slam(el, t, t0, x, y, rot = -8, s = 1, t1 = 1e9, dur = 0.2) {
    if (t < t0 || t > t1 + 0.25) { show(el, false); return; }
    show(el, true);
    const k = P(t, t0, t0 + dur);
    let sc = k < 1 ? lerp(2.3, 1, eo(k)) : 1 + Math.sin((t - t0 - dur) * 30) * 0.03 * Math.exp(-(t - t0 - dur) * 6);
    let o = clamp(k * 3);
    if (t > t1) { const q = P(t, t1, t1 + 0.25); sc *= 1 - q * 0.4; o *= 1 - q; }
    tf(el, x, y, sc * s, rot + (1 - eo(k)) * 12, o);
  }
  function popIn(el, t, t0, x, y, rot = 0, s = 1, t1 = 1e9, dur = 0.28) {
    if (t < t0 || t > t1 + 0.25) { show(el, false); return; }
    show(el, true);
    const k = P(t, t0, t0 + dur);
    let sc = back(k), o = clamp(k * 4);
    if (t > t1) { const q = P(t, t1, t1 + 0.25); sc *= 1 - q * 0.3; o *= 1 - q; }
    tf(el, x, y, Math.max(0.001, sc) * s, rot, o);
  }

  // ---------- Szenen-Gerüst
  const scenes = [];
  function scene(id, a, b) {
    const el = h('div', { class: 'scene', id }, stage);
    const sc = { id, a, b, el, update: () => {} };
    scenes.push(sc);
    return sc;
  }
  const fx = h('div', { id: 'fx' }, null);

  // =====================================================================
  // SZENE 1a – Das Zimmer: Schüler, wackelnder Stapel, Zettel, „EIN NEUER FALL.“  (0 – 2,95 s)
  // =====================================================================
  {
    const S = scene('s1', 0, 2.95);
    const cam = h('div', { class: 'cam' }, S.el);
    const back = h('div', { class: 'layer' }, cam);
    let blinds = '';
    for (let i = 0; i < 6; i++) { const y = 420 + i * 120; blinds += `<polygon points="0,${y + 260} 1080,${y - 160} 1080,${y - 110} 0,${y + 320}"/>`; }
    let city = '';
    for (let i = 0; i < 9; i++) { const x = 580 + i * 46, hh = 60 + hash(i) * 110; city += `<rect x="${x}" y="${660 - hh}" width="40" height="${hh}"/>`; }
    let cityWin = '';
    for (let i = 0; i < 26; i++) { const x = 586 + Math.floor(hash(i + 40) * 9) * 46 + (i % 3) * 11, y = 520 + hash(i + 70) * 120; cityWin += `<rect x="${x}" y="${y}" width="6" height="9"/>`; }
    let ticks = '';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ticks += `<line x1="${Math.cos(a) * 52}" y1="${Math.sin(a) * 52}" x2="${Math.cos(a) * 62}" y2="${Math.sin(a) * 62}"/>`; }
    back.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id="s1wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c284c"/><stop offset="1" stop-color="#0b1124"/></linearGradient>
        <linearGradient id="s1win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#36598f"/><stop offset="1" stop-color="#132650"/></linearGradient>
        <radialGradient id="s1moon"><stop offset="0" stop-color="#eaf5ff"/><stop offset=".3" stop-color="#bcdcff" stop-opacity=".55"/><stop offset="1" stop-color="#86d8ff" stop-opacity="0"/></radialGradient>
        <linearGradient id="s1top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a5134"/><stop offset="1" stop-color="#523522"/></linearGradient>
        <pattern id="s1ht" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2.2" fill="#000" opacity=".28"/></pattern>
        <clipPath id="s1wc"><rect x="584" y="224" width="392" height="432"/></clipPath>
      </defs>
      <rect width="1080" height="1920" fill="url(#s1wall)"/>
      <g stroke="#86d8ff" stroke-width="3" opacity=".05">${Array.from({ length: 19 }, (_, i) => `<line x1="${i * 60}" y1="0" x2="${i * 60}" y2="1920"/>`).join('')}</g>
      <rect width="1080" height="1920" fill="url(#s1ht)" opacity=".5"/>
      <rect x="560" y="200" width="440" height="480" rx="6" fill="${C.ink}"/>
      <g clip-path="url(#s1wc)">
        <rect x="584" y="224" width="392" height="432" fill="url(#s1win)"/>
        <circle cx="900" cy="320" r="130" fill="url(#s1moon)"/><circle cx="900" cy="320" r="36" fill="#eef6ff"/>
        <g fill="#0a1430">${city}</g><g fill="#ffd27a" opacity=".8">${cityWin}</g>
        <path id="s1-rain" stroke="#cfe9ff" stroke-width="2.5" opacity=".6" fill="none"/>
        <rect id="s1-winflash" x="584" y="224" width="392" height="432" fill="#eaf4ff" opacity="0"/>
        <path id="s1-bolt" d="M 690 224 L 664 330 L 696 334 L 650 470 L 724 312 L 690 308 L 716 224 Z" fill="#fff" opacity="0"/>
      </g>
      <path d="M 780 224 V 656 M 584 440 H 976" stroke="${C.ink}" stroke-width="16"/>
      <rect x="540" y="672" width="480" height="26" rx="5" fill="#26314d" stroke="${C.ink}" stroke-width="5"/>
      <g id="s1-blinds" fill="#a8dcff" opacity=".07">${blinds}</g>
      <g transform="translate(160,300)">
        <circle r="78" fill="#efe9da" stroke="${C.ink}" stroke-width="9"/>
        <g stroke="${C.ink}" stroke-width="5" stroke-linecap="round">${ticks}</g>
        <line id="s1-hh" x1="0" y1="0" x2="0" y2="-34" stroke="${C.ink}" stroke-width="9" stroke-linecap="round"/>
        <line id="s1-hm" x1="0" y1="0" x2="0" y2="-54" stroke="${C.red}" stroke-width="5" stroke-linecap="round"/>
        <circle r="7" fill="${C.ink}"/>
      </g>
      <polygon points="390,1122 1080,1122 1080,1218 352,1218" fill="url(#s1top)" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>
      <path d="M 400 1130 L 1080 1130" stroke="#a4744c" stroke-width="5" opacity=".7"/>
    </svg>`;
    const rain = back.querySelector('#s1-rain'), bolt = back.querySelector('#s1-bolt'), winflash = back.querySelector('#s1-winflash');
    const hh = back.querySelector('#s1-hh'), hm = back.querySelector('#s1-hm');

    // Zettel an der Wand
    const note = h('div', { class: 'note' }, cam, '<div class="tape"></div>DIE LÖSUNG<br>LIEGT DIREKT<br>VOR DIR.');
    place(note, 392, 742, 258, 220);
    Object.assign(note.style, { fontSize: '33px', paddingTop: '34px', transform: 'rotate(-4deg)' });

    // Schüler
    const st = makeStudent(cam, 'st1', 1.3);
    place(st.wrap, -70, 520);

    // Stapel aus Mappen und Heften
    const stack = h('div', { class: 'layer' }, cam);
    const ITEMS = [
      ['MATHE', '#c9433b', 250, 64], ['BIO', '#3f8f5a', 226, 56], ['DEUTSCH', '#2b4acb', 244, 60], ['GESCHICHTE', '#e2b33c', 262, 62],
      ['ENGLISCH', '#8a4fbf', 232, 54], ['CHEMIE', '#e07b39', 246, 58], ['PHYSIK', '#2f7d8c', 222, 52], ['ERDKUNDE', '#b8813f', 240, 56], ['REFERAT!', '#f4f2ec', 218, 60],
    ];
    let y = 1124, items = '';
    ITEMS.forEach(([lab, col, w, hgt], i) => {
      y -= hgt;
      const dark = col === '#f4f2ec' || col === '#e2b33c';
      items += `<g class="it" data-i="${i}" data-y="${y}">
        <rect x="${-w / 2 + 8}" y="${y - 6}" width="${w - 16}" height="10" fill="#fbf8ef" stroke="${C.ink}" stroke-width="3"/>
        <rect x="${-w / 2}" y="${y}" width="${w}" height="${hgt}" rx="6" fill="${col}" stroke="${C.ink}" stroke-width="5"/>
        <rect x="${-w / 2}" y="${y}" width="${w}" height="${hgt * 0.32}" rx="6" fill="#fff" opacity=".14"/>
        <text x="0" y="${y + hgt * 0.7}" text-anchor="middle" font-family="Bangers" font-size="${hgt * 0.58}" letter-spacing="2" fill="${dark ? C.ink : '#fff'}">${lab}</text></g>`;
    });
    stack.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920"><g id="s1-stack" transform="translate(812,0)">${items}</g></svg>`;
    const itemEls = [...stack.querySelectorAll('.it')];
    const stackG = stack.querySelector('#s1-stack');

    // Tablet auf Ständer (Rückseite schräg, Bildschirm-Licht aufs Gesicht)
    const tab = h('div', { class: 'layer' }, cam);
    tab.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><radialGradient id="s1glow" cx="400" cy="880" r="260" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#bfe9ff" stop-opacity=".45"/><stop offset="1" stop-color="#86d8ff" stop-opacity="0"/></radialGradient></defs>
      <circle cx="400" cy="900" r="260" fill="url(#s1glow)" style="mix-blend-mode:screen"/>
      <polygon points="470,980 560,1122 520,1122 444,1000" fill="#2a2f3d" stroke="${C.ink}" stroke-width="5"/>
      <polygon points="408,968 470,958 540,1112 478,1124" fill="#e9f6ff" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
      <polygon points="418,976 466,968 530,1106 482,1114" fill="#cfeaff"/>
      <g stroke="#7a9bb8" stroke-width="4" stroke-linecap="round" opacity=".8"><line x1="430" y1="992" x2="462" y2="987"/><line x1="440" y1="1014" x2="478" y2="1008"/><line x1="450" y1="1036" x2="488" y2="1030"/><line x1="460" y1="1058" x2="498" y2="1052"/></g>
    </svg>`;

    // Lampe + Lichtkegel
    const lamp = h('div', { class: 'layer' }, cam);
    lamp.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><linearGradient id="s1cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a" stop-opacity=".55"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></linearGradient></defs>
      <polygon id="s1-cone" points="960,850 640,1124 1080,1124 1060,870" fill="url(#s1cone)" style="mix-blend-mode:screen"/>
      <ellipse cx="1040" cy="1118" rx="62" ry="16" fill="#2a2f3d" stroke="${C.ink}" stroke-width="6"/>
      <path d="M 1040 1110 L 1078 930 L 1010 830" fill="none" stroke="${C.ink}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 1040 1110 L 1078 930 L 1010 830" fill="none" stroke="#3a4157" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 965 810 L 1050 780 L 1070 870 L 940 890 Z" fill="#c9433b" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
      <ellipse cx="1005" cy="882" rx="44" ry="12" fill="#fff4cf" stroke="${C.ink}" stroke-width="4" transform="rotate(-12 1005 882)"/>
    </svg>`;

    // Tischfront (vor den Beinen des Schülers)
    const front = h('div', { class: 'layer' }, cam);
    front.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><linearGradient id="s1front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f281b"/><stop offset="1" stop-color="#1c120c"/></linearGradient></defs>
      <polygon points="352,1218 1080,1218 1080,1920 352,1920" fill="url(#s1front)" stroke="${C.ink}" stroke-width="6"/>
      <rect x="430" y="1270" width="560" height="150" rx="10" fill="none" stroke="#24170f" stroke-width="8"/>
      <rect x="660" y="1335" width="100" height="18" rx="9" fill="#a4744c" stroke="${C.ink}" stroke-width="4"/>
      <path d="M 352 1222 L 1080 1222" stroke="#7a5134" stroke-width="6"/>
    </svg>`;

    // Licht/Schatten über allem
    const shade = h('div', { class: 'layer', style: { background: 'radial-gradient(ellipse 60% 45% at 78% 58%, rgba(255,190,90,.22), rgba(0,0,0,0) 70%), radial-gradient(ellipse 80% 70% at 45% 50%, rgba(0,0,0,0) 40%, rgba(0,0,0,.55) 100%)', mixBlendMode: 'normal' } }, cam);

    // Titel „EIN NEUER FALL.“
    const title = h('div', { class: 'abs', style: { left: '0px', top: '0px' } }, fx);
    title.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
      <polygon points="-640,-150 640,-190 640,150 -640,190" fill="${C.ink}"/>
      <polygon points="-640,-150 640,-190 640,-176 -640,-136" fill="${C.amber}"/>
      <polygon points="-640,176 640,136 640,150 -640,190" fill="${C.amber}"/>
      <text x="0" y="58" text-anchor="middle" font-family="Bangers" font-size="190" letter-spacing="8" fill="${C.amber}" stroke="${C.ink}" stroke-width="14" stroke-linejoin="round" paint-order="stroke">EIN NEUER FALL.</text>
    </svg>`;
    S.title = title;

    const FLASHES = [[0.0, 0.5, 0.1], [0.14, 0.32, 0.07], [2.35, 1.0, 0.11], [2.47, 0.22, 0.05]];
    S.flash = (t) => FLASHES.reduce((s, [t0, a, d]) => s + (t >= t0 ? a * Math.exp(-(t - t0) / d) : 0), 0);

    S.update = (t) => {
      // Regen
      let d = '';
      for (let i = 0; i < 44; i++) {
        const x = 584 + ((i * 97) % 392), len = 26 + hash(i) * 40;
        const yy = 224 + ((hash(i + 9) * 432 + t * 1300) % 470) - 20;
        d += `M ${x} ${yy} l -7 ${len} `;
      }
      rain.setAttribute('d', d);
      const f = S.flash(t);
      winflash.setAttribute('opacity', clamp(f * 0.85).toFixed(3));
      bolt.setAttribute('opacity', f > 0.4 ? 1 : 0);
      hh.setAttribute('transform', `rotate(${330 + t * 25})`);
      hm.setAttribute('transform', `rotate(${(t * 300) % 360})`);
      // Stapel wackelt, oberste Mappe rutscht ab
      const sw = Math.sin(t * 2.7) * 1.3 + Math.sin(t * 6.1) * 0.5;
      stackG.setAttribute('transform', `translate(812,0) rotate(${sw} 0 1124)`);
      itemEls.forEach((g, i) => {
        let dx = Math.sin(t * 2.7 + i * 0.6) * i * 1.6 + (hash(i) - 0.5) * 16;
        let tr = `translate(${dx},0)`;
        if (i === itemEls.length - 1) {
          const k = P(t, 0.95, 1.5);
          const yy = +g.dataset.y;
          tr = `translate(${dx + ei(k) * 340 + k * 40},${ei(k) * 900}) rotate(${k * 70} 0 ${yy})`;
        }
        g.setAttribute('transform', tr);
      });
      // Schüler
      const talk = voAt(t, 'student');
      st.pose({ mood: 'stress', arm: 'up', talk, blink: blinkAt(t, 0.9), lookX: t > 1.6 ? -0.2 : 0.4, lookY: t > 1.6 ? -0.3 : 0.2, t, headRot: Math.sin(t * 5) * 2 * (talk > 0.1 ? 1 : 0.3), bob: Math.sin(t * 3) * 2 });
      // Kamera
      let [wx, wy, s, sx, sy] = camKeys(t, [
        [0, 560, 920, 1.22, 540, 940], [0.7, 560, 940, 1.0, 540, 960], [1.55, 545, 930, 1.05, 540, 960], [2.3, 521, 852, 2.45, 540, 760], [2.95, 521, 852, 2.6, 540, 760],
      ]);
      const sh = t > 2.35 ? Math.exp(-(t - 2.35) / 0.25) : 0;
      sx += Math.sin(t * 87) * 16 * sh; sy += Math.cos(t * 73) * 12 * sh;
      camSet(cam, wx, wy, s, sx, sy);
      // Titel
      slam(title, t, 2.33, 540, 560, -5, 1, 3.05, 0.16);
    };
  }

  // =====================================================================
  // SZENE 1b – Die Tür: Der Detektiv tritt aus dem Licht  (2,85 – 5,55 s)
  // =====================================================================
  {
    const S = scene('s1b', 2.85, 5.6);
    const cam = h('div', { class: 'cam' }, S.el);
    const bg = h('div', { class: 'layer' }, cam);
    let dust = '';
    for (let i = 0; i < 40; i++) dust += `<circle class="dust" data-i="${i}" r="${1.5 + hash(i) * 3}" fill="#fff3cf"/>`;
    bg.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs>
        <radialGradient id="s1bdoor" cx="540" cy="760" r="620" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff1c9"/><stop offset=".45" stop-color="#ffcf7a"/><stop offset="1" stop-color="#c47a2c"/></radialGradient>
        <linearGradient id="s1bspill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></linearGradient>
        <pattern id="s1bht" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2.3" fill="#000" opacity=".3"/></pattern>
      </defs>
      <rect width="1080" height="1920" fill="#0d1430"/>
      <rect width="1080" height="1920" fill="url(#s1bht)" opacity=".6"/>
      <rect x="300" y="250" width="480" height="1270" fill="url(#s1bdoor)" stroke="${C.ink}" stroke-width="10"/>
      <polygon points="300,250 210,300 210,1580 300,1520" fill="#3a2519" stroke="${C.ink}" stroke-width="8" stroke-linejoin="round"/>
      <circle cx="232" cy="900" r="10" fill="${C.brass}" stroke="${C.ink}" stroke-width="4"/>
      <rect x="282" y="232" width="516" height="34" fill="#1c2645" stroke="${C.ink}" stroke-width="7"/>
      <rect x="0" y="1520" width="1080" height="400" fill="#0a0f22"/>
      <polygon points="300,1520 780,1520 1060,1920 20,1920" fill="url(#s1bspill)"/>
      <g id="s1b-dust" opacity=".7">${dust}</g>
    </svg>`;
    const dustEls = [...bg.querySelectorAll('.dust')];
    const det = makeDet(cam, 'd1', 1.25);
    det.atHead(540, 600);
    det.wrap.style.transformOrigin = `${300 * 1.25}px ${980 * 1.25}px`;
    const shade = h('div', { class: 'layer', style: { background: 'radial-gradient(ellipse 70% 55% at 50% 40%, rgba(0,0,0,0) 45%, rgba(0,0,0,.6) 100%)' } }, cam);
    const capt = h('div', { class: 'caption', style: { fontSize: '62px' } }, S.el, 'DER GOODNOTES-DETEKTIV');
    place(capt, 0, 0);
    const glint = h('div', { class: 'abs' }, S.el);
    glint.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0"><path d="M 0 -70 L 12 -12 L 70 0 L 12 12 L 0 70 L -12 12 L -70 0 L -12 -12 Z" fill="#fff" stroke="${C.amber}" stroke-width="4"/></svg>`;
    S.update = (t) => {
      // Staub im Gegenlicht
      dustEls.forEach((c, i) => {
        const x = 320 + hash(i * 3) * 440 + Math.sin(t * 0.8 + i) * 20;
        const yy = 300 + ((hash(i * 7) * 1200 - t * 40 * (0.5 + hash(i))) % 1200 + 1200) % 1200;
        c.setAttribute('cx', x); c.setAttribute('cy', yy);
      });
      // Auftritt: Silhouette → Licht
      const kIn = eo(P(t, 2.85, 3.35));
      const sc = lerp(0.9, 1, kIn);
      const lit = eio(P(t, 3.08, 3.5));
      det.wrap.style.transform = `translateY(${(1 - kIn) * -30 + Math.abs(Math.sin(P(t, 2.85, 3.35) * Math.PI * 2)) * -10}px) scale(${sc})`;
      det.wrap.style.filter = `brightness(${lerp(0.03, 1, lit)}) drop-shadow(0 0 ${lerp(14, 0, lit)}px rgba(255,193,94,${(0.95 * (1 - lit)).toFixed(2)}))`;
      const talk = voAt(t, 'detective');
      const kLens = eio(P(t, 3.95, 4.4));
      let pz = mixPose(Object.assign({}, POSE.idle), POSE.lensCam, kLens);
      pz = Object.assign(pz, { talk, brow: 0.25 + kLens * 0.15, mouth: 'smile', blink: blinkAt(t, 0.3), lookX: 0.15, headRot: Math.sin(t * 1.3) * 1.5 });
      det.pose(pz, t);
      const [wx, wy, s] = camKeys(t, [[2.85, 540, 900, 1.0], [5.6, 540, 820, 1.08]]);
      camSet(cam, wx, wy, s, 540, 900);
      // Name-Kasten
      const kc = eo(P(t, 3.25, 3.55)), kco = ei(P(t, 5.25, 5.45));
      tf(capt, lerp(-760, 56, kc) - kco * 800, 286, 1, -3);
      // Glanz auf der Lupe
      const gk = P(t, 4.45, 4.85);
      if (gk > 0 && gk < 1) {
        const r = det.lensRect();
        show(glint, true);
        tf(glint, r.left + r.width * 0.32, r.top + r.height * 0.3, Math.sin(gk * Math.PI) * 1.1, gk * 90);
      } else show(glint, false);
    };
  }

  // =====================================================================
  // SZENE 2 – Die Ermittlung: Lupe über getipptem Text, Geheimtinte auf dem Zettel  (5,33 – 12,8 s)
  // =====================================================================
  {
    const S = scene('s2', 5.33, 12.8);
    const cam = h('div', { class: 'cam' }, S.el);
    const root = h('div', { class: 'layer', id: 's2-root' }, cam);
    // Holztisch
    let grain = '';
    for (let i = 0; i < 34; i++) { const y0 = i * 60 + hash(i) * 30; grain += `<path d="M -20 ${y0} C 300 ${y0 + 30 * Math.sin(i)}, 700 ${y0 - 30}, 1100 ${y0 + 20 * Math.cos(i)}" />`; }
    const desk = h('div', { class: 'layer' }, root);
    desk.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <rect width="1080" height="1920" fill="#5a3a26"/>
      <g fill="none" stroke="#3c2416" stroke-width="5" opacity=".45">${grain}</g>
      <g fill="none" stroke="#7d5234" stroke-width="3" opacity=".35">${grain}</g>
      <ellipse cx="960" cy="1500" rx="60" ry="26" fill="none" stroke="#3c2416" stroke-width="5" opacity=".5"/>
    </svg>`;
    // Tablet von oben mit langweiligem getippten Text
    const ipad = h('div', { class: 'abs' }, root);
    place(ipad, 46, 300, 630, 830);
    Object.assign(ipad.style, { background: '#14161b', borderRadius: '48px', border: '6px solid #0b0f1a', padding: '26px', transform: 'rotate(-3deg)', boxShadow: '0 30px 50px rgba(0,0,0,.55)' });
    ipad.innerHTML = `<div style="width:100%;height:100%;background:#fdfdfd;border-radius:20px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#222">
      <div style="height:74px;background:#f0f0f0;border-bottom:2px solid #ddd;display:flex;align-items:center;padding:0 26px;font-size:26px;color:#666;font-weight:700">Notizen · Bio</div>
      <div style="padding:26px 30px;font-size:35px;line-height:50px;font-weight:400">
        <div style="font-weight:700;font-size:38px;margin-bottom:10px">Fotosynthese</div>
        <div class="typed">Fotosynthese: Pflanzen machen aus Licht, Wasser und Kohlendioxid Zucker und Sauerstoff.<span class="cur" style="display:inline-block;width:3px;height:38px;background:#2b4acb;vertical-align:-6px;margin-left:3px"></span></div>
        <div style="margin-top:26px">Chlorophyll fängt das Licht ein.</div>
        <div style="margin-top:30px;height:16px;width:92%;background:#e4e4e4;border-radius:8px"></div>
        <div style="margin-top:22px;height:16px;width:80%;background:#e4e4e4;border-radius:8px"></div>
        <div style="margin-top:22px;height:16px;width:86%;background:#e4e4e4;border-radius:8px"></div>
      </div></div>`;
    const cursor = ipad.querySelector('.cur');
    // Zettel mit Geheimtinte
    const note = h('div', { class: 'note' }, root, '<div class="tape"></div>DIE LÖSUNG<br>LIEGT DIREKT<br>VOR DIR.<div class="inkonly" style="margin-top:16px;font-size:31px;letter-spacing:-0.5px">deinehandschrift.com</div>');
    place(note, 616, 782, 372, 316);
    Object.assign(note.style, { fontSize: '40px', paddingTop: '34px', transform: 'rotate(7deg)' });
    const ink = note.querySelector('.inkonly');
    // Licht
    h('div', { class: 'layer', style: { background: 'radial-gradient(ellipse 70% 55% at 70% 25%, rgba(255,200,110,.28), rgba(0,0,0,0) 65%), radial-gradient(ellipse 90% 75% at 45% 45%, rgba(0,0,0,0) 45%, rgba(0,0,0,.6) 100%)' } }, root);
    const lens = makeLens(cam, root, 122, [1320, 2250]);
    // Gesicht des Detektivs im Bildfenster oben rechts
    const pan = h('div', { class: 'panel', style: { background: 'radial-gradient(circle at 40% 30%, #34477e, #111a35 75%)' } }, S.el);
    place(pan, 640, 268, 400, 410);
    const det = makeDet(pan, 'd2', 1.12);
    det.atHead(205, 250);
    const bub = h('div', { class: 'abs' }, S.el);
    bub.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0"><circle cx="60" cy="-150" r="20" fill="#fff" stroke="${C.ink}" stroke-width="7"/><circle cx="96" cy="-196" r="12" fill="#fff" stroke="${C.ink}" stroke-width="6"/><path d="M -150 -70 C -150 -120, 150 -120, 150 -70 L 150 40 C 150 90, -150 90, -150 40 Z" fill="#fff" stroke="${C.ink}" stroke-width="8"/><text x="0" y="12" text-anchor="middle" font-family="Bangers" font-size="84" letter-spacing="4" fill="${C.ink}">HMM…</text></svg>`;
    const clue = makeBurst(S.el, 'CLUE!', { fs: 170, seed: 5 });
    S.lens = lens;
    S.update = (t) => {
      cursor.style.opacity = Math.floor(t * 2.2) % 2 ? 0 : 1;
      // Geheimtinte entwickelt sich auf dem echten Zettel
      const dev = eio(P(t, 11.0, 11.7));
      ink.style.opacity = dev;
      // Lupenweg
      const [lx, ly, lsc, lmag] = pathKeys(t, [
        [5.33, 1180, 1500, 1, 1.75], [5.78, 200, 482, 1, 1.75], [6.55, 560, 488, 1, 1.75], [6.75, 200, 535, 1, 1.75], [7.4, 545, 545, 1, 1.75],
        [8.0, 400, 690, 1.08, 1.75], [8.85, 420, 700, 1.08, 1.75], [9.6, 770, 880, 1, 1.6], [10.2, 800, 925, 1, 1.5], [10.55, 802, 990, 1, 1.35],
        [10.95, 806, 992, 1, 1.35], [11.4, 520, 1210, 0.9, 1.5], [12.05, 530, 1200, 0.9, 1.5], [12.5, 800, 990, 1.25, 1.4],
      ]);
      const jit = Math.sin(t * 7) * 3;
      lens.update(lx + jit, ly + Math.cos(t * 6) * 3, lmag, lsc, true, [1240, 2300]);
      // Kamera: Ruck bei „Aha!“, dann Fahrt auf den Zettel
      let [wx, wy, s, sx, sy] = camKeys(t, [[5.33, 540, 960, 1, 540, 960], [10.55, 540, 960, 1, 540, 960], [10.75, 560, 980, 1.08, 540, 960], [11.1, 600, 990, 1.12, 540, 960], [12.5, 800, 985, 1.6, 540, 820], [12.8, 800, 985, 1.9, 540, 820]]);
      const sh = t > 10.55 ? Math.exp(-(t - 10.55) / 0.2) : 0;
      sx += Math.sin(t * 80) * 14 * sh; sy += Math.cos(t * 67) * 10 * sh;
      camSet(cam, wx, wy, s, sx, sy);
      // Gesichtsfenster
      const kp = back(P(t, 5.55, 5.85)), kpo = ei(P(t, 12.15, 12.4));
      tf(pan, 0, -kpo * 500, Math.max(0.001, kp), lerp(8, -2, clamp(kp)), clamp(kp * 3));
      pan.style.transformOrigin = '100% 0';
      const talk = voAt(t, 'detective');
      let pz = Object.assign({}, POSE.armsDown, { mag: false, lookX: -0.85, lookY: 0.55, brow: -0.35, browTilt: 0.7, mouth: 'closed', headRot: -3 });
      if (t > 7.6) pz = Object.assign(pz, { brow: 0.55, browTilt: 1, lookX: -0.6, lookY: 0.3 });
      if (t > 8.85) pz = Object.assign(pz, { brow: -0.2, browTilt: 0.6, lookX: -0.4, lookY: 0.75 });
      const kA = eo(P(t, 10.5, 10.75));
      if (kA > 0) pz = mixPose(pz, Object.assign({}, POSE.aha, { lookX: -0.3, lookY: 0.4, brow: 0.95, browTilt: 0.2, mouth: 'o' }), kA);
      if (t > 12.1) pz.mouth = 'smile';
      det.pose(Object.assign(pz, { talk, blink: blinkAt(t, 0.7) }), t);
      popIn(bub, t, 5.55, 845, 760, 3, 0.72, 6.9);
      slam(clue, t, 10.58, 320, 700, -10, 1, 11.55);
    };
  }

  // =====================================================================
  // SZENE 3 – Beweis #1: die echte Website, Tippen → Handschrift  (12,45 – 18,9 s)
  // =====================================================================
  {
    const S = scene('s3', 12.45, 18.9);
    const cam = h('div', { class: 'cam' }, S.el);
    const bg = h('div', { class: 'layer' }, cam);
    bg.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><radialGradient id="s3bg" cx="540" cy="760" r="1100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2a3b72"/><stop offset=".6" stop-color="#141d3d"/><stop offset="1" stop-color="#090d1d"/></radialGradient>
      <pattern id="s3ht" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="2.6" fill="#86d8ff" opacity=".12"/></pattern></defs>
      <rect width="1080" height="1920" fill="url(#s3bg)"/>
      <g id="s3-rays" opacity=".07" fill="#ffc15e">${Array.from({ length: 16 }, (_, i) => { const a0 = (i / 16) * Math.PI * 2, a1 = a0 + 0.12; return `<polygon points="540,760 ${540 + Math.cos(a0) * 1800},${760 + Math.sin(a0) * 1800} ${540 + Math.cos(a1) * 1800},${760 + Math.sin(a1) * 1800}"/>`; }).join('')}</g>
      <rect width="1080" height="1920" fill="url(#s3ht)"/>
    </svg>`;
    const rays = bg.querySelector('#s3-rays');
    const tag = h('div', { class: 'tag', style: { fontSize: '66px' } }, S.el, 'BEWEIS #1');
    place(tag, 0, 0);
    const pill = h('div', { class: 'abs', style: { background: '#fffefb', color: C.blue, border: `6px solid ${C.ink}`, borderRadius: '60px', padding: '10px 40px 12px', fontSize: '52px', boxShadow: '8px 8px 0 rgba(0,0,0,.5)', whiteSpace: 'nowrap', fontFamily: 'ComicNeue', fontWeight: 700 } }, S.el, 'deinehandschrift.com');
    place(pill, 0, 0);
    // Tablet quer mit der echten App
    const ipad = h('div', { class: 'abs', style: { background: '#121318', border: `6px solid ${C.ink}`, borderRadius: '46px', boxShadow: '0 30px 60px rgba(0,0,0,.6)' } }, cam);
    place(ipad, 32, 500, 1016, 714);
    const scr = crop(ipad, 18, 18, 968, 672);
    scr.el.style.borderRadius = '18px';
    // Split-Panels: getippt ↔ Handschrift
    const p1 = h('div', { class: 'panel' }, S.el); place(p1, 60, 470, 960, 360);
    const c1 = crop(p1, 0, 0, 946, 346);
    const l1 = h('div', { class: 'plabel' }, p1, 'GETIPPT'); place(l1, 14, 260);
    const arrow = h('div', { class: 'abs' }, S.el);
    arrow.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0"><path d="M -46 -60 L 46 -60 L 46 0 L 90 0 L 0 80 L -90 0 L -46 0 Z" fill="${C.amber}" stroke="${C.ink}" stroke-width="8" stroke-linejoin="round"/></svg>`;
    const p2 = h('div', { class: 'panel' }, S.el); place(p2, 60, 950, 960, 250);
    const c2 = crop(p2, 0, 0, 946, 236);
    const l2 = h('div', { class: 'plabel', style: { background: C.blue } }, p2, 'HANDSCHRIFT'); place(l2, 14, 160);
    // Verwandlungs-Karte (Comic-Effekt): getippte Zeile → Handschrift unter der Lupe
    const tcam = h('div', { class: 'cam' }, S.el);
    const troot = h('div', { class: 'layer' }, tcam);
    const card = h('div', { class: 'abs', style: { background: '#fffefb', border: `7px solid ${C.ink}`, borderRadius: '14px', boxShadow: '14px 14px 0 rgba(0,0,0,.5)', overflow: 'hidden' } }, troot);
    place(card, 50, 560, 980, 430);
    const ROWS = [[402, 236, 455, 66], [855, 236, 272, 66]]; // CSS-Rechtecke aus typing/0047 (nur Zeile 1 getippt)
    const SC = 2.04;
    const rowEls = ROWS.map((r, i) => {
      const y0 = 40 + i * 190, w = r[2] * SC, hh = r[3] * SC, x0 = 30;
      const ty = h('div', { class: 'abs typedline', style: { fontFamily: 'Arial,Helvetica,sans-serif', fontWeight: 400, fontSize: '66px', color: '#222', whiteSpace: 'nowrap', transformOrigin: '0 50%' } }, card, i === 0 ? 'Fotosynthese: Pflanzen machen' : 'aus Licht, Wasser');
      place(ty, x0, y0 + 30);
      const hw = h('div', { class: 'abs hwline' }, card);
      place(hw, x0, y0, w, hh);
      const cr = crop(hw, 0, 0, w, hh);
      cr.el.style.background = 'transparent';
      cr.set(CAP('typing', 47), r);
      return { ty, hw, x0, w, y0, hh };
    });
    const label = h('div', { class: 'abs', style: { fontFamily: 'Marker', fontSize: '58px', color: C.amber, textShadow: '4px 4px 0 #0b0f1a, -2px -2px 0 #0b0f1a, 2px -2px 0 #0b0f1a, -2px 2px 0 #0b0f1a', whiteSpace: 'nowrap' } }, S.el, 'in DEINER eigenen Schrift!');
    place(label, 0, 0);
    const tlens = makeLens(tcam, troot, 115, [1350, 1500]);
    let sparks = '';
    for (let i = 0; i < 10; i++) sparks += `<path class="sp" d="M 0 -18 L 4 -4 L 18 0 L 4 4 L 0 18 L -4 4 L -18 0 L -4 -4 Z" fill="#fff6c8" stroke="${C.amber}" stroke-width="2"/>`;
    const spk = h('div', { class: 'layer' }, tcam);
    spk.innerHTML = `<svg width="1080" height="1920">${sparks}</svg>`;
    const spEls = [...spk.querySelectorAll('.sp')];
    S.update = (t) => {
      rays.setAttribute('transform', `rotate(${t * 6} 540 760)`);
      popIn(tag, t, 12.85, 56, 268, -3, 1, 18.6);
      popIn(pill, t, 12.7, 540 - 330, 380, 0, 1, 13.75);
      // Phase A: Tablet mit der App
      const kB = eio(P(t, 13.6, 13.95));
      const fi = Math.round(lerp(0, 88, P(t, 13.95, 16.45)));
      show(ipad, t < 14.2);
      tf(ipad, 0, kB * -120, lerp(1, 0.75, kB), 0, 1 - kB);
      ipad.style.transformOrigin = '540px 360px';
      if (t < 14.2) scr.set(CAP('typing', fi), [0, 0, 1180, 820]);
      // Phase B: Panels
      const onB = t >= 13.6 && t < 16.85;
      show(p1, onB); show(p2, onB); show(arrow, onB);
      if (onB) {
        const k1 = eo(P(t, 13.65, 13.95)), k2 = eo(P(t, 13.75, 14.05)), ko = ei(P(t, 16.5, 16.8));
        tf(p1, lerp(-1100, 0, k1) - ko * 1200, 0, 1, lerp(-6, -1, k1));
        tf(p2, lerp(1100, 0, k2) + ko * 1200, 0, 1, lerp(6, 1, k2));
        popIn(arrow, t, 13.95, 540, 878, 0, 1, 16.5, 0.25);
        c1.set(CAP('typing', fi), [30, 182, 320, 117]);
        // Ausschnitt folgt der Schreibstelle (Zeile 1 bis Zeichen 47, dann Zeile 2)
        const endX = fi <= 47 ? 410 + (1118 - 410) * fi / 47 : 410 + (994 - 410) * (fi - 47) / 41;
        let camX = clamp(endX - 400, 398, 1126 - 480);
        if (fi > 47 && fi < 55) camX = lerp(646, 398, eio((fi - 47) / 8));
        c2.set(CAP('typing', fi), [camX, 222, 480, 118]);
      }
      // Phase C: Verwandlung
      const onC = t >= 16.5;
      show(tcam, onC); show(label, onC);
      if (onC) {
        const kc = back(P(t, 16.55, 16.85));
        tf(card, 0, (1 - clamp(kc)) * 300, Math.max(0.001, lerp(0.7, 1, kc)), 0, clamp(kc * 3));
        card.style.transformOrigin = '490px 215px';
        // Lupe fährt Zeile 1, dann Zeile 2 ab
        const lx = t < 17.45 ? lerp(10, 1050, eio(P(t, 16.75, 17.45))) : lerp(10, 650, eio(P(t, 17.5, 17.95)));
        const row = t < 17.47 ? 0 : 1;
        const rowY = 560 + 7 + rowEls[row].y0 + rowEls[row].hh / 2;
        const on = t > 16.7 && t < 18.25;
        const ly = lerp(rowY - 10, rowY, 0.5) + Math.sin(t * 9) * 4;
        tlens.update(lx, ly, 1.45, 1, on, [1350, 1500]);
        rowEls.forEach((r, i) => {
          const cardX = 50 + 7 + r.x0;
          let cut; // Bildschirm-x bis wohin Handschrift sichtbar ist
          if (i === 0) cut = t < 16.75 ? -1 : t > 17.45 ? 9999 : lx;
          else cut = t < 17.5 ? -1 : t > 17.95 ? 9999 : lx;
          const vis = clamp((cut - cardX) / r.w) * r.w;
          r.hw.style.clipPath = `inset(0 ${Math.max(0, r.w - vis)}px 0 0)`;
          // getippter Text: auf Breite der Handschrift gestaucht, rechts vom Schnitt sichtbar
          const tw = r.ty.scrollWidth || 1;
          r.ty.style.transform = `scaleX(${r.w / tw})`;
          r.ty.style.clipPath = `inset(0 0 0 ${Math.max(0, (vis / r.w) * tw)}px)`;
        });
        spEls.forEach((e, i) => {
          const life = (t * 3 + hash(i)) % 1;
          const ok = on;
          e.setAttribute('transform', `translate(${lx + (hash(i * 5) - 0.5) * 200},${ly + (hash(i * 9) - 0.5) * 220 - life * 60}) scale(${ok ? Math.sin(life * Math.PI) * 1.2 : 0}) rotate(${life * 90})`);
        });
        popIn(label, t, 17.75, 120, 1040, -4, 1, 18.6);
      }
      camSet(cam, 540, 960, 1 + P(t, 12.45, 18.9) * 0.03);
    };
  }

  // =====================================================================
  // SZENE 4 – Weitere Spuren: Beweistafel mit vier Karten  (18,62 – 29,55 s)
  // =====================================================================
  {
    const S = scene('s4', 18.62, 29.55);
    const cam = h('div', { class: 'cam' }, S.el);
    const bg = h('div', { class: 'layer' }, cam);
    let scraps = '';
    for (let i = 0; i < 14; i++) scraps += `<rect x="${hash(i) * 1000 - 40}" y="${200 + hash(i + 3) * 1500}" width="${120 + hash(i + 5) * 160}" height="${90 + hash(i + 7) * 120}" fill="#e8dcc0" opacity=".07" transform="rotate(${(hash(i + 11) - 0.5) * 30} 540 960)"/>`;
    bg.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><radialGradient id="s4bg" cx="540" cy="800" r="1100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3a3f5c"/><stop offset=".7" stop-color="#1b2036"/><stop offset="1" stop-color="#0c0f1c"/></radialGradient>
      <pattern id="s4ht" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2.2" fill="#000" opacity=".25"/></pattern></defs>
      <rect width="1080" height="1920" fill="url(#s4bg)"/>${scraps}
      <rect width="1080" height="1920" fill="url(#s4ht)"/>
    </svg>`;
    const head = h('div', { class: 'tag', style: { fontSize: '66px' } }, S.el, 'WEITERE SPUREN');
    place(head, 0, 0);
    const strings = h('div', { class: 'layer' }, cam);
    strings.innerHTML = `<svg width="1080" height="1920"><g fill="none" stroke="#d6332b" stroke-width="7" stroke-linecap="round">${[0, 1, 2].map((i) => `<path class="str" data-i="${i}"/>`).join('')}</g></svg>`;
    const strEls = [...strings.querySelectorAll('.str')];
    const deck = h('div', { class: 'layer' }, cam);
    const SLOT = [[292, 640, -4], [790, 630, 3], [292, 1030, 2.5], [790, 1020, -3]];
    const SLOT_S = 0.44;
    function makeCard(contentH, caption) {
      const el = h('div', { class: 'card' }, deck);
      const hh = contentH + 150;
      place(el, 0, 0, 1000, hh);
      const content = h('div', { class: 'abs', style: { left: '20px', top: '20px', width: '960px', height: contentH + 'px', overflow: 'hidden', border: `4px solid ${C.ink}`, borderRadius: '6px', background: '#fffefb' } }, el);
      h('div', { class: 'cap' }, el, caption);
      h('div', { class: 'pin' }, el);
      const st = h('div', { class: 'rstamp', style: { fontSize: '96px' } }, el, 'CHECK!');
      place(st, 640, 16);
      return { el, content, st, hh };
    }
    // Karte 1: eigene Buchstaben zeichnen
    const k1 = makeCard(588, 'Eigene Buchstaben');
    const k1c = crop(k1.content, 0, 0, 952, 580);
    const k1p = crop(k1.content, 16, 588 - 104, 560, 86); k1p.el.style.border = `4px solid ${C.ink}`; k1p.el.style.borderRadius = '8px'; k1p.el.style.boxShadow = '6px 6px 0 rgba(0,0,0,.35)';
    // Karte 2: Druck/Schreibschrift
    const k2 = makeCard(352, 'Druck- & Schreibschrift');
    const k2c = crop(k2.content, 0, 0, 952, 180);
    const k2t = crop(k2.content, 160, 196, 620, 136); k2t.el.style.border = `4px solid ${C.ink}`; k2t.el.style.borderRadius = '10px';
    const k2tap = h('div', { class: 'abs', style: { width: '90px', height: '90px', borderRadius: '50%', border: `8px solid ${C.amber}`, marginLeft: '-45px', marginTop: '-45px' } }, k2.content);
    // Karte 3: Größe, Abstände, Papier
    const k3 = makeCard(356, 'Größe · Abstände · Papier');
    const k3c = crop(k3.content, 0, 0, 952, 352);
    const k3i = crop(k3.content, 18, 0, 470, 0); k3i.el.style.border = `4px solid ${C.ink}`; k3i.el.style.borderRadius = '10px'; k3i.el.style.boxShadow = '6px 6px 0 rgba(0,0,0,.35)';
    // Karte 4: Mindmap
    const k4 = makeCard(280, 'Mindmaps');
    const k4c = crop(k4.content, 0, 0, 952, 277);
    const cards = [k1, k2, k3, k4];
    const found = makeBurst(S.el, 'FOUND!', { fs: 180, seed: 8, bg: '#ffe14a', fill: C.blue });
    // Zeiten: rein, Fokus-Ende, Stempel
    const TIM = [[18.78, 21.2, 20.95], [21.5, 23.25, 22.91], [23.5, 26.85, 26.35], [27.15, 28.72, 28.5]];
    function cardPos(i, t) {
      const c = cards[i];
      const [tin, tout] = TIM[i];
      const fy = Math.max(400 + c.hh / 2, 760);
      const kin = eo(P(t, tin, tin + 0.32));
      const kout = eio(P(t, tout, tout + 0.38));
      const [sx0, sy0, sr] = SLOT[i];
      let x = lerp(1600, 540, kin), y = lerp(fy + 300, fy, kin), r = lerp(24, -1, kin), s = 1;
      x = lerp(x, sx0, kout); y = lerp(y, sy0, kout); r = lerp(r, sr, kout); s = lerp(1, SLOT_S, kout);
      if (kout >= 1) r = sr + Math.sin(t * 1.4 + i) * 0.6;
      return { x, y, r, s, vis: t >= tin, slotted: kout >= 1 };
    }
    function pinPos(i, t) {
      const p = cardPos(i, t), c = cards[i];
      const a = (p.r * Math.PI) / 180, dy = (-c.hh / 2 - 2) * p.s;
      return [p.x - Math.sin(a) * dy, p.y + Math.cos(a) * dy];
    }
    S.update = (t) => {
      popIn(head, t, 18.85, 56, 268, -3, 1, 29.3);
      // Inhalte
      const fD = t < 19.15 ? 0 : t < 20.55 ? Math.min(13, Math.floor(lerp(0, 14, P(t, 19.15, 20.45)))) : 14;
      k1c.set(CAP('draw', fD), fD === 14 ? [12, 154, 800, 488] : [12, 172, 800, 488]);
      k1p.set(CAP('draw', fD), fD === 14 ? [817, 191, 326, 50] : [817, 209, 326, 50]);
      const fS = t < 22.15 ? 0 : 1;
      k2c.set(CAP('script', fS), [398, 228, 728, 138]);
      k2t.set(CAP('script', fS), [30, 637, 320, 70]);
      const tap = P(t, 22.05, 22.5);
      show(k2tap, tap > 0 && tap < 1);
      k2tap.style.left = px(160 + 470); k2tap.style.top = px(196 + 90);
      k2tap.style.transform = `scale(${0.4 + tap * 1.4})`; k2tap.style.opacity = 1 - tap;
      let fL;
      if (t < 23.7) fL = 0; else if (t < 24.42) fL = Math.round(lerp(0, 17, P(t, 23.7, 24.42)));
      else if (t < 25.18) fL = Math.round(lerp(18, 36, P(t, 24.45, 25.15)));
      else fL = t < 25.45 ? 37 : t < 25.7 ? 38 : t < 25.95 ? 39 : 40;
      k3c.set(CAP('sliders', fL), [390, 195, 760, 281]);
      if (fL <= 17) { k3i.el.style.display = ''; place(k3i.el, 18, 352 - 116, 470, 96); k3i.set(CAP('sliders', fL), [30, 715, 320, 65]); }
      else if (fL >= 37) { k3i.el.style.display = ''; place(k3i.el, 18, 352 - 144, 470, 126); k3i.set(CAP('sliders', fL), [30, 510, 320, 86]); }
      else k3i.el.style.display = 'none';
      const fM = t < 27.35 ? 0 : t < 28.28 ? Math.min(7, Math.floor(lerp(0, 8, P(t, 27.35, 28.2)))) : 8;
      k4c.set(CAP('mindmap', fM), [388, 188, 762, 222]);
      // Karten bewegen (die aktive liegt oben)
      const order = [0, 1, 2, 3].sort((a, b) => (cardPos(a, t).slotted ? 0 : 1) - (cardPos(b, t).slotted ? 0 : 1) || a - b);
      order.forEach((i, z) => {
        const c = cards[i], p = cardPos(i, t);
        show(c.el, p.vis);
        c.el.style.zIndex = z;
        c.el.style.left = px(p.x - 500); c.el.style.top = px(p.y - c.hh / 2);
        c.el.style.transform = `rotate(${p.r}deg) scale(${p.s})`;
        const ks = P(t, TIM[i][2], TIM[i][2] + 0.18);
        show(c.st, ks > 0);
        c.st.style.transform = `rotate(-12deg) scale(${lerp(2.2, 1, eo(ks))})`;
        c.st.style.opacity = clamp(ks * 2) * 0.92;
      });
      // rote Fäden zwischen den Pins
      strEls.forEach((e, i) => {
        const tStart = TIM[i + 1][1] + 0.3;
        const k = eio(P(t, tStart, tStart + 0.35));
        if (k <= 0) { e.setAttribute('d', ''); return; }
        const [x0, y0] = pinPos(i, t), [x1, y1] = pinPos(i + 1, t);
        const xe = lerp(x0, x1, k), ye = lerp(y0, y1, k);
        e.setAttribute('d', `M ${x0} ${y0} Q ${(x0 + xe) / 2} ${(y0 + ye) / 2 + 40} ${xe} ${ye}`);
      });
      slam(found, t, 28.86, 540, 835, -8, 0.82, 29.6);
      const [wx, wy, s] = camKeys(t, [[18.62, 540, 960, 1], [28.85, 540, 960, 1], [29.4, 540, 820, 0.94]]);
      camSet(cam, wx, wy, s, 540, t > 28.85 ? lerp(960, 900, P(t, 28.85, 29.4)) : 960);
    };
  }

  // =====================================================================
  // SZENE 5 – Fall gelöst: Export „GoodNotes radierbar“, Radieren, Erleichterung  (29,28 – 34,8 s)
  // =====================================================================
  {
    const S = scene('s5', 29.28, 34.8);
    const cam = h('div', { class: 'cam' }, S.el);
    const bg = h('div', { class: 'layer' }, cam);
    bg.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><radialGradient id="s5bg" cx="540" cy="700" r="1100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#31477f"/><stop offset=".65" stop-color="#162042"/><stop offset="1" stop-color="#0a0e1f"/></radialGradient>
      <linearGradient id="s5spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2c8" stop-opacity=".22"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0"/></linearGradient>
      <pattern id="s5ht" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="2.5" fill="#86d8ff" opacity=".1"/></pattern></defs>
      <rect width="1080" height="1920" fill="url(#s5bg)"/><polygon points="420,0 660,0 1000,1500 80,1500" fill="url(#s5spot)"/>
      <rect width="1080" height="1920" fill="url(#s5ht)"/>
    </svg>`;
    const tag = h('div', { class: 'tag', style: { fontSize: '66px' } }, S.el, 'DAS BESTE:');
    place(tag, 0, 0);
    // Panel A: echte Export-Leiste
    const pA = h('div', { class: 'panel' }, cam); place(pA, 60, 430, 960, 318);
    const cA = crop(pA, 0, 0, 946, 304);
    const ripple = h('div', { class: 'abs', style: { width: '120px', height: '120px', borderRadius: '50%', border: `10px solid ${C.amber}`, marginLeft: '-60px', marginTop: '-60px' } }, cam);
    // Panel B: echte Download-Meldung
    const pB = h('div', { class: 'panel' }, cam); place(pB, 60, 790, 960, 198);
    const cB = crop(pB, 0, 0, 946, 184);
    // zeigender Handschuh
    const finger = h('div', { class: 'abs' }, cam);
    finger.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
      <path d="M 60 40 L 520 470 L 420 560 L -20 120 Z" fill="${C.coat}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
      <path d="M 40 60 L 110 0 L 150 40 L 80 104 Z" fill="${C.coatShade}" stroke="${C.ink}" stroke-width="6"/>
      <path d="M -10 -40 C -40 -30, -50 10, -30 40 C -10 66, 40 70, 60 40 C 80 10, 70 -30, 40 -46 Z" fill="${C.glove}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
      <path d="M -30 -20 L -88 -78 C -100 -90, -84 -106, -72 -94 L -14 -40" fill="${C.glove}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
    </svg>`;
    // Datei-Chip
    const chip = h('div', { class: 'abs', style: { background: '#fffefb', border: `6px solid ${C.ink}`, borderRadius: '18px', padding: '14px 26px', fontSize: '40px', color: C.ink, whiteSpace: 'nowrap', boxShadow: '8px 8px 0 rgba(0,0,0,.45)' } }, cam,
      `<span style="display:inline-block;width:34px;height:44px;background:${C.blue};border:4px solid ${C.ink};border-radius:6px;vertical-align:-10px;margin-right:16px"></span>Handschrift-…-1.goodnotes`);
    // Comic-Tablet mit der echten exportierten Seite (seite.png)
    const tab = h('div', { class: 'abs', style: { background: '#16171d', border: `7px solid ${C.ink}`, borderRadius: '44px', boxShadow: '0 30px 60px rgba(0,0,0,.6)' } }, cam);
    place(tab, 90, 470, 900, 560);
    const pg = crop(tab, 20, 20, 846, 506, 1680, 1);
    pg.el.style.borderRadius = '14px';
    pg.set('../captures/export/seite.png', [0, 40, 1680, 1005]);
    const er = crop(tab, 20, 20, 846, 506, 1680, 1);
    er.el.style.background = 'transparent';
    er.set('../captures/export/seite_radiert.png', [0, 40, 1680, 1005]);
    const PS = 846 / 1680; // Seite → Bildschirm
    const WORD = [793, 171, 1073, 244]; // „Sauerstoff.“ in seite.png
    const eraser = h('div', { class: 'abs' }, cam);
    eraser.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
      <g transform="rotate(-28)"><rect x="-40" y="-110" width="80" height="150" rx="14" fill="#ff8fa3" stroke="${C.ink}" stroke-width="7"/>
      <rect x="-40" y="-50" width="80" height="40" fill="${C.blue}" stroke="${C.ink}" stroke-width="6"/>
      <path d="M -30 -100 L -30 -60" stroke="#ffd0da" stroke-width="7" stroke-linecap="round"/></g></svg>`;
    let crumbs = '';
    for (let i = 0; i < 12; i++) crumbs += `<circle class="cr" r="${3 + hash(i) * 4}" fill="#ff8fa3" stroke="${C.ink}" stroke-width="2"/>`;
    const crumbL = h('div', { class: 'layer' }, cam); crumbL.innerHTML = `<svg width="1080" height="1920">${crumbs}</svg>`;
    const crEls = [...crumbL.querySelectorAll('.cr')];
    const rlabel = h('div', { class: 'abs', style: { fontFamily: 'Marker', fontSize: '64px', color: C.amber, textShadow: '4px 4px 0 #0b0f1a,-2px -2px 0 #0b0f1a,2px -2px 0 #0b0f1a,-2px 2px 0 #0b0f1a', whiteSpace: 'nowrap' } }, cam, 'radierbar!');
    // Schüler – erleichtert
    const st = makeStudent(cam, 'st5', 1.05);
    const confL = h('div', { class: 'layer' }, S.el);
    const solved = makeBurst(S.el, 'CASE SOLVED!', { fs: 132, seed: 12, bg: '#ffe14a', fill: C.red, bw: 900 });
    let conf = '';
    const CC = ['#ffc15e', '#2b4acb', '#d6332b', '#3f8f5a', '#ffffff', '#86d8ff'];
    for (let i = 0; i < 36; i++) conf += `<rect class="cf" width="${14 + hash(i) * 14}" height="${8 + hash(i + 1) * 8}" fill="${CC[i % 6]}" stroke="${C.ink}" stroke-width="2"/>`;
    confL.innerHTML = `<svg width="1080" height="1920">${conf}</svg>`;
    const cfEls = [...confL.querySelectorAll('.cf')];
    S.update = (t) => {
      popIn(tag, t, 29.45, 56, 268, -3, 1, 30.5);
      // Phase A/B
      const kA = eo(P(t, 29.3, 29.55)), kAo = ei(P(t, 30.4, 30.68));
      show(pA, t < 30.7);
      tf(pA, 0, lerp(400, 0, kA) - kAo * 900, 1, lerp(5, -1, kA), clamp(kA * 2));
      cA.set(CAP('export', t < 29.75 ? 0 : 1), [560, 112, 600, 193]);
      const tapX = 60 + 7 + (1075 - 560) * 1.577, tapY = 430 + 7 + (153 - 112) * 1.577;
      const fk = eio(P(t, 29.5, 29.9));
      const press = t > 29.9 && t < 30.05 ? 0.92 : 1;
      show(finger, t < 30.45);
      tf(finger, lerp(1300, tapX + 80, fk) + (t > 30.05 ? (t - 30.05) * 900 : 0), lerp(1300, tapY + 80, fk) + (t > 30.05 ? (t - 30.05) * 900 : 0), press, 0);
      const rk = P(t, 29.95, 30.4);
      show(ripple, rk > 0 && rk < 1);
      ripple.style.left = px(tapX); ripple.style.top = px(tapY);
      ripple.style.transform = `scale(${0.3 + rk * 1.6})`; ripple.style.opacity = 1 - rk;
      const kB = back(P(t, 30.05, 30.3)), kBo = ei(P(t, 30.5, 30.75));
      show(pB, t >= 30.05 && t < 30.8);
      tf(pB, 0, -kBo * 900, Math.max(0.001, kB), 0, clamp(kB * 3));
      pB.style.transformOrigin = '50% 50%';
      cB.set(CAP('export', 2), [290, 690, 600, 115]);
      // Datei fliegt ins Tablet
      const kc = P(t, 30.4, 30.78);
      show(chip, kc > 0 && kc < 1);
      tf(chip, lerp(170, 300, kc), lerp(880, 700, kc) - Math.sin(kc * Math.PI) * 160, lerp(1, 0.5, ei(kc)), kc * -20);
      const kt = eo(P(t, 30.45, 30.75));
      show(tab, t > 30.45);
      tf(tab, 0, (1 - kt) * 1100, 1, (1 - kt) * 8);
      const open = P(t, 30.72, 30.9);
      pg.el.style.filter = `brightness(${lerp(3, 1, open)})`;
      // Radieren
      const ek = P(t, 31.0, 31.78);
      const wx0 = 110 + WORD[0] * PS, wx1 = 110 + (WORD[2] + 10) * PS;
      const wy = 490 + ((WORD[1] + WORD[3]) / 2 - 40) * PS;
      const ex = lerp(wx0 - 10, wx1 + 10, ek);
      const ey = wy + Math.sin(ek * Math.PI * 9) * 16;
      show(eraser, t > 30.9 && t < 32.1);
      tf(eraser, ex + 26, ey - 18 + (t < 31.0 ? (31.0 - t) * 900 : 0) - (t > 31.8 ? (t - 31.8) * 1000 : 0), 1, Math.sin(ek * Math.PI * 9) * 6);
      const vis = t < 31.0 ? 0 : clamp((ex - (110 + WORD[0] * PS - 4)) / ((WORD[2] - WORD[0] + 14) * PS));
      er.el.style.clipPath = `inset(0 ${(1 - vis) * 100}% 0 0)`;
      er.el.style.clipPath = `inset(0 ${846 - ((WORD[0] - 6) * PS + vis * (WORD[2] - WORD[0] + 18) * PS)}px 0 0)`;
      crEls.forEach((c, i) => {
        const life = (ek * 4 + hash(i)) % 1;
        const on = ek > 0 && ek < 1;
        c.setAttribute('transform', `translate(${on ? ex - 30 + (hash(i * 3) - 0.5) * 60 - life * 40 : -99},${ey + 20 + life * 90 + (hash(i * 5) - 0.2) * 20})`);
      });
      popIn(rlabel, t, 31.25, 560, 640, -6, 1, 32.4);
      // Kamera: Zoom aufs Wort
      const [cx, cy, s, sx, sy] = camKeys(t, [[29.28, 540, 960, 1, 540, 960], [30.8, 540, 960, 1, 540, 960], [31.05, (wx0 + wx1) / 2, wy, 1.75, 540, 760], [31.85, (wx0 + wx1) / 2 + 20, wy, 1.75, 540, 760], [32.15, 540, 960, 1, 540, 960], [34.8, 540, 960, 1.04, 540, 960]]);
      const shk = t > 32.02 ? Math.exp(-(t - 32.02) / 0.22) : 0;
      camSet(cam, cx, cy, s, sx + Math.sin(t * 83) * 14 * shk, sy + Math.cos(t * 71) * 10 * shk);
      // Erleichterung
      const ks = eo(P(t, 32.55, 32.95));
      show(st.wrap, t > 32.5);
      place(st.wrap, lerp(-600, -40, ks), 760);
      tf(tab, lerp(0, 220, eio(P(t, 32.55, 32.95))), (1 - kt) * 1100 + lerp(0, 300, eio(P(t, 32.55, 32.95))), lerp(1, 0.62, eio(P(t, 32.55, 32.95))), (1 - kt) * 8 + lerp(0, 4, eio(P(t, 32.55, 32.95))));
      tab.style.transformOrigin = '450px 280px';
      st.pose({ mood: 'relief', arm: t > 33.0 ? 'cheer' : 'down', talk: 0, blink: blinkAt(t, 0.2), lookX: 0.6, lookY: -0.2, t, bob: t > 33.0 ? -Math.abs(Math.sin((t - 33) * 6)) * 14 : 0 });
      slam(solved, t, 32.02, 540, 380, -6, 0.8, 34.6, 0.18);
      cfEls.forEach((c, i) => {
        const k = P(t, 32.02, 34.8);
        const a = hash(i) * Math.PI * 2, v = 600 + hash(i + 2) * 700;
        const x = 540 + Math.cos(a) * v * k, y = 330 + Math.sin(a) * v * 0.6 * k + 900 * k * k;
        c.setAttribute('transform', k > 0 ? `translate(${x},${y}) rotate(${k * 720 * (hash(i + 4) - 0.5)})` : 'translate(-99,-99)');
      });
    };
  }

  // =====================================================================
  // SZENE 6 – Call-to-Action  (34,45 – 39,9 s)
  // =====================================================================
  {
    const S = scene('s6', 34.45, 40.5);
    const bg = h('div', { class: 'layer' }, S.el);
    bg.innerHTML = `<svg width="1080" height="1920" viewBox="0 0 1080 1920">
      <defs><pattern id="s6ht" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="3" fill="#2b4acb" opacity=".08"/></pattern>
      <radialGradient id="s6bg" cx="540" cy="700" r="1100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#ebe5d6"/></radialGradient></defs>
      <rect width="1080" height="1920" fill="url(#s6bg)"/>
      <g id="s6-rays" opacity=".06" fill="#2b4acb">${Array.from({ length: 18 }, (_, i) => { const a0 = (i / 18) * Math.PI * 2, a1 = a0 + 0.1; return `<polygon points="540,640 ${540 + Math.cos(a0) * 1800},${640 + Math.sin(a0) * 1800} ${540 + Math.cos(a1) * 1800},${640 + Math.sin(a1) * 1800}"/>`; }).join('')}</g>
      <rect width="1080" height="1920" fill="url(#s6ht)"/>
    </svg>`;
    const rays = bg.querySelector('#s6-rays');
    function bigText(txt, fs, fill) {
      const e = h('div', { class: 'abs' }, S.el);
      e.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
        <text x="0" y="0" text-anchor="middle" font-family="Bangers" font-size="${fs}" letter-spacing="${fs * 0.03}" fill="${C.ink}" stroke="${C.ink}" stroke-width="${fs * 0.14}" stroke-linejoin="round" transform="translate(8,9)">${txt}</text>
        <text x="0" y="0" text-anchor="middle" font-family="Bangers" font-size="${fs}" letter-spacing="${fs * 0.03}" fill="${fill}" stroke="${C.ink}" stroke-width="${fs * 0.08}" stroke-linejoin="round" paint-order="stroke">${txt}</text></svg>`;
      return e;
    }
    const t1 = bigText('DEIN FALL:', 196, C.amber);
    const t2 = bigText('DEINE HANDSCHRIFT.', 142, C.blue);
    // liniertes Kärtchen mit der Adresse in Handschrift (Demo-Schrift, Strich für Strich)
    const paper = h('div', { class: 'abs', style: { background: 'repeating-linear-gradient(#fffefb 0 58px, #c9d6ea 58px 61px)', border: `6px solid ${C.ink}`, borderRadius: '10px', boxShadow: '12px 12px 0 rgba(0,0,0,.35)' } }, S.el);
    place(paper, 80, 690, 920, 220);
    const hwSvg = (() => {
      const G = FONT.glyphs, txt = 'deinehandschrift.com';
      let x = 0; const strokes = [];
      [...txt].forEach((ch, i) => {
        const vs = G[ch]; if (!vs) { x += 0.4; return; }
        const v = vs[i % vs.length];
        let mn = 1e9, mx = -1e9;
        v.s.forEach((s) => { for (let j = 0; j < s.length; j += 3) { mn = Math.min(mn, s[j]); mx = Math.max(mx, s[j]); } });
        v.s.forEach((s) => { const pts = []; for (let j = 0; j < s.length; j += 3) pts.push([x - mn + s[j], s[j + 1]]); strokes.push(pts); });
        x += mx - mn + 0.09;
      });
      const cap = Math.min(92, 820 / x), ox = (920 - x * cap) / 2, oy = 110 + cap * 0.5;
      const d = strokes.map((pts) => {
        const p = pts.map(([a, b]) => [ox + a * cap, oy + b * cap]);
        let s = `M ${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
        for (let i = 1; i < p.length - 1; i++) { const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; s += ` Q ${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`; }
        if (p.length > 1) s += ` L ${p[p.length - 1][0].toFixed(1)} ${p[p.length - 1][1].toFixed(1)}`;
        return s;
      });
      return d;
    })();
    const hw = h('div', { class: 'abs', style: { left: '0px', top: '0px' } }, paper);
    hw.innerHTML = `<svg width="920" height="220" viewBox="0 0 920 220">${hwSvg.map((d) => `<path d="${d}" fill="none" stroke="#1f3a8f" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
    const hwPaths = [...hw.querySelectorAll('path')];
    const lens_ = hwPaths.map((p) => p.getTotalLength());
    const totalL = lens_.reduce((a, b) => a + b, 0);
    hwPaths.forEach((p, i) => { p.style.strokeDasharray = `${lens_[i] + 1} ${lens_[i] + 1}`; });
    const pen = h('div', { class: 'abs' }, paper);
    pen.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0"><g transform="rotate(35)"><rect x="-9" y="-150" width="18" height="140" rx="6" fill="#f4f2ec" stroke="${C.ink}" stroke-width="5"/><path d="M -9 -12 L 0 6 L 9 -12 Z" fill="${C.ink}"/></g></svg>`;
    const pill = h('div', { class: 'abs', style: { background: C.blue, color: '#fff', border: `7px solid ${C.ink}`, borderRadius: '70px', padding: '14px 50px 18px', fontSize: '64px', boxShadow: '10px 10px 0 rgba(0,0,0,.4)', whiteSpace: 'nowrap', fontFamily: 'ComicNeue', fontWeight: 700 } }, S.el, 'deinehandschrift.com');
    const jetzt = h('div', { class: 'abs', style: { background: C.ink, color: '#fff', padding: '12px 34px 14px', borderRadius: '14px', fontSize: '54px', whiteSpace: 'nowrap', boxShadow: '8px 8px 0 rgba(0,0,0,.3)' } }, S.el, 'Jetzt selbst ausprobieren!');
    const bio = h('div', { class: 'abs', style: { left: '0px', top: '0px' } }, S.el);
    bio.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0">
      <g transform="rotate(-4)"><rect x="-210" y="-58" width="420" height="116" rx="18" fill="${C.amber}" stroke="${C.ink}" stroke-width="8"/>
      <text x="0" y="26" text-anchor="middle" font-family="Bangers" font-size="76" letter-spacing="4" fill="${C.ink}">LINK IN BIO</text></g>
      <path d="M -120 70 C -170 120, -190 160, -200 210 M -200 210 L -232 168 M -200 210 L -158 186" fill="none" stroke="${C.ink}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const det = makeDet(S.el, 'd6', 0.98);
    det.atHead(800, 1318);
    const wink = h('div', { class: 'abs' }, S.el);
    wink.innerHTML = `<svg width="10" height="10" style="position:absolute;left:0;top:0"><path d="M 0 -40 L 8 -8 L 40 0 L 8 8 L 0 40 L -8 8 L -40 0 L -8 -8 Z" fill="#fff" stroke="${C.amber}" stroke-width="4"/></svg>`;
    // Linsenblende (Übergang)
    const ring = h('div', { class: 'abs', style: { left: '0px', top: '0px' } }, stage);
    ring.innerHTML = `<svg width="1080" height="1920" style="position:absolute;left:0;top:0"><circle class="r1" fill="none" stroke="${C.ink}" stroke-width="56"/><circle class="r2" fill="none" stroke="${C.brass}" stroke-width="32"/></svg>`;
    const r1 = ring.querySelector('.r1'), r2 = ring.querySelector('.r2');
    S.ring = ring;
    S.update = (t) => {
      rays.setAttribute('transform', `rotate(${t * 5} 540 640)`);
      // Linsenblende von S5 → S6
      const kw = eio(P(t, 34.45, 34.82));
      const rad = lerp(0, 1250, kw);
      S.el.style.clipPath = kw < 1 ? `circle(${rad}px at 540px 960px)` : 'none';
      show(ring, kw > 0 && kw < 1);
      [r1, r2].forEach((r) => { r.setAttribute('cx', 540); r.setAttribute('cy', 960); r.setAttribute('r', rad + 10); });
      slam(t1, t, 34.72, 540, 440, -3, 1, 99, 0.18);
      slam(t2, t, 35.72, 540, 625, -2, 1, 99, 0.18);
      // Handschrift schreibt sich
      const pk = P(t, 36.8, 37.85);
      let acc = 0, penAt = null;
      hwPaths.forEach((p, i) => {
        const a = acc / totalL, b = (acc + lens_[i]) / totalL;
        const k = clamp((pk - a) / (b - a));
        p.style.strokeDashoffset = (lens_[i] + 1) * (1 - k);
        if (k > 0 && k < 1) penAt = p.getPointAtLength(lens_[i] * k);
        acc += lens_[i];
      });
      popIn(paper, t, 36.55, 0, 0, -1.5, 1, 99, 0.3);
      paper.style.transformOrigin = '460px 110px';
      show(pen, !!penAt);
      if (penAt) tf(pen, penAt.x, penAt.y, 1, 0);
      show(pill, true); show(jetzt, true);
      const pw = pill.offsetWidth, ph = pill.offsetHeight;
      popIn(pill, t, 37.9, 540 - pw / 2, 990 - ph / 2, 0, 1, 99, 0.3);
      pill.style.transformOrigin = `${pw / 2}px ${ph / 2}px`;
      const jw = jetzt.offsetWidth;
      popIn(jetzt, t, 37.1, 540 - jw / 2, 1092, -1.5, 1, 99, 0.25);
      jetzt.style.transformOrigin = `${jw / 2}px 40px`;
      popIn(bio, t, 38.55, 300, 1290, 0, 1, 99, 0.3);
      // Detektiv
      const talk = voAt(t, 'detective');
      const kin = eo(P(t, 34.6, 35.0));
      det.wrap.style.transform = `translate(${(1 - kin) * 500}px,0)`;
      let pz = Object.assign({}, POSE.armsDown, { mouth: 'smile', brow: 0.35, lookX: -0.5, lookY: -0.2 });
      pz = mixPose(pz, POSE.pointUp, eio(P(t, 36.9, 37.25)));
      pz = mixPose(pz, Object.assign({}, POSE.point, { farSh: 100, farEl: -6 }), eio(P(t, 38.45, 38.75)));
      const wk = t > 39.15 && t < 39.62 ? Math.sin(P(t, 39.15, 39.62) * Math.PI) : 0;
      det.pose(Object.assign(pz, { talk, blink: Math.max(wk, blinkAt(t, 0.5)), lookX: wk > 0 ? 0.2 : -0.5 }), t);
      const wkk = P(t, 39.2, 39.6);
      if (wkk > 0 && wkk < 1) { show(wink, true); tf(wink, 843, 1290, Math.sin(wkk * Math.PI) * 1.1, wkk * 120); } else show(wink, false);
    };
  }

  // =====================================================================
  // Untertitel (Karaoke, aus den Wortzeiten der Sprachaufnahmen)
  // =====================================================================
  const subs = h('div', { id: 'subs' }, null);
  function buildSubs(withCta) {
    const out = [];
    for (const l of VO.lines) {
      if (l.id === 'D7' && !withCta) continue; // Der Call-to-Action steht im Video groß im Bild
      let chunk = [], len = 0;
      l.words.forEach((w, i) => {
        chunk.push(w); len += w.w.length + 1;
        const punct = /[.!?…–:,]$/.test(w.w);
        if ((len >= 15 && punct) || len >= 24 || i === l.words.length - 1) {
          out.push({ who: l.who, words: chunk.map((x) => ({ w: x.w, s: l.start + x.s, e: l.start + x.e })) });
          chunk = []; len = 0;
        }
      });
    }
    out.forEach((c, i) => {
      c.start = c.words[0].s - 0.06;
      const nxt = out[i + 1];
      c.end = Math.min(c.words[c.words.length - 1].e + 0.4, nxt ? nxt.words[0].s - 0.06 : 1e9);
    });
    return out;
  }
  const SUBS = buildSubs(false);
  window.SUBTITLES = buildSubs(true).map((c) => ({ start: c.start, end: c.end, text: c.words.map((w) => w.w).join(' '), who: c.who }));
  let subCur = -1;
  function renderSubs(t) {
    const i = SUBS.findIndex((c) => t >= c.start && t < c.end);
    if (i !== subCur) {
      subCur = i;
      subs.innerHTML = '';
      if (i >= 0) {
        const c = SUBS[i];
        subs.className = c.who === 'student' ? 'student' : '';
        const ln = h('div', { class: 'ln' }, subs);
        c.words.forEach((w, j) => { const s = h('span', { class: 'w' }, ln, w.w.replace(/</g, '&lt;')); if (j < c.words.length - 1) ln.appendChild(document.createTextNode(' ')); c.words[j].el = s; });
      }
    }
    if (i >= 0) {
      const c = SUBS[i];
      const k = P(t, c.start, c.start + 0.14);
      subs.style.transform = `translateY(${(1 - eo(k)) * 24}px) scale(${lerp(0.92, 1, eo(k))})`;
      subs.style.opacity = k;
      c.words.forEach((w, j) => {
        const nextS = j < c.words.length - 1 ? c.words[j + 1].s : w.e + 0.2;
        const on = t >= w.s && t < nextS;
        w.el.className = 'w ' + (on ? 'on' : t >= w.s ? 'done' : 'todo');
        w.el.style.transform = on ? `scale(${1 + 0.1 * (1 - P(t, w.s, w.s + 0.16))})` : '';
      });
    }
  }

  // ---------- Overlays (Korn, Vignette, Blitz)
  stage.appendChild(fx);
  stage.appendChild(subs);
  const vign = h('div', { id: 'vignette' }, stage);
  const grain = h('div', { id: 'grain' }, stage);
  const flash = h('div', { id: 'flash' }, stage);
  const streak = h('div', { class: 'layer', style: { background: 'repeating-linear-gradient(90deg, rgba(255,255,255,.0) 0 40px, rgba(255,255,255,.35) 40px 44px, rgba(255,255,255,0) 44px 90px)', pointerEvents: 'none', display: 'none' } }, stage);
  const grains = [];
  for (let g = 0; g < 4; g++) {
    const cv = document.createElement('canvas'); cv.width = 540; cv.height = 960;
    const cx = cv.getContext('2d'); const im = cx.createImageData(540, 960);
    let seed = 1234 + g * 977;
    for (let i = 0; i < im.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const v = 128 + ((seed / 2147483647) - 0.5) * 200; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    cx.putImageData(im, 0, 0); grains.push(`url(${cv.toDataURL()})`);
  }

  // ---------- Szenen-Sichtbarkeit und Übergänge
  const SC = Object.fromEntries(scenes.map((s) => [s.id, s]));
  function transitions(t) {
    // 1a → 1b: harter Schnitt auf dem Blitz
    // 1b → 2: Reißschwenk
    const kw = P(t, 5.33, 5.55);
    if (kw > 0 && kw < 1) {
      const e = eio(kw);
      SC.s1b.el.style.transform = `translateX(${-e * 1080}px)`; SC.s1b.el.style.filter = `blur(${Math.sin(kw * Math.PI) * 14}px)`;
      SC.s2.el.style.transform = `translateX(${(1 - e) * 1080}px)`; SC.s2.el.style.filter = `blur(${Math.sin(kw * Math.PI) * 14}px)`;
      show(streak, true); streak.style.opacity = Math.sin(kw * Math.PI) * 0.8; streak.style.transform = `translateX(${-kw * 600}px)`;
    } else {
      SC.s1b.el.style.transform = ''; SC.s1b.el.style.filter = ''; SC.s2.el.style.transform = ''; SC.s2.el.style.filter = '';
      show(streak, false);
    }
    // 2 → 3: Kreis aus der Lupe
    const kl = eio(P(t, 12.45, 12.8));
    if (t >= 12.45 && t < 12.8) {
      const lr = SC.s2.lens.root.querySelector('.mg').getBoundingClientRect();
      const st = stage.getBoundingClientRect();
      const cx = lr.left - st.left + lr.width / 2, cy = lr.top - st.top + lr.height / 2;
      SC.s3.el.style.clipPath = `circle(${lerp(lr.width * 0.42, 2300, kl)}px at ${cx}px ${cy}px)`;
    } else SC.s3.el.style.clipPath = 'none';
    // 3 → 4: diagonale Wischblende
    const kd = eio(P(t, 18.62, 18.9));
    if (kd > 0 && kd < 1) { const x = lerp(2200, -900, kd); SC.s4.el.style.clipPath = `polygon(${x}px 0, 2400px 0, 2400px 1920px, ${x - 700}px 1920px)`; }
    else SC.s4.el.style.clipPath = 'none';
    // 4 → 5: Panel schiebt sich von unten herein
    const kp = eo(P(t, 29.28, 29.5));
    if (kp > 0 && kp < 1) SC.s5.el.style.transform = `translateY(${(1 - kp) * 1920}px) rotate(${(1 - kp) * 4}deg)`;
    else SC.s5.el.style.transform = '';
  }

  window.render = async function (t) {
    pending = [];
    for (const s of scenes) {
      const on = t >= s.a && t < s.b;
      show(s.el, on);
      if (on) s.update(t);
    }
    // Titel aus Szene 1 liegt im fx-Layer und braucht ein Update, auch wenn 1a schon aus ist
    if (!(t >= SC.s1.a && t < SC.s1.b)) slam(SC.s1.title, t, 2.33, 540, 560, -5, 1, 3.05, 0.16);
    transitions(t);
    // Blitz: Gewitter in Szene 1, kurze Weißblitze bei Schnitten
    let f = t < 3.0 ? SC.s1.flash(t) * 0.45 : 0;
    f += Math.exp(-Math.max(0, t - 2.85) / 0.08) * (t >= 2.85 ? 0.6 : 0);
    f += t >= 32.02 ? 0.5 * Math.exp(-(t - 32.02) / 0.1) : 0;
    f += t >= 10.55 ? 0.35 * Math.exp(-(t - 10.55) / 0.08) : 0;
    flash.style.opacity = clamp(f).toFixed(3);
    renderSubs(t);
    // Untertitel-Position je Szene
    subs.style.left = t >= 34.45 ? '40px' : '60px';
    subs.style.width = t >= 34.45 ? '640px' : '820px';
    subs.style.top = t >= 34.45 ? '1330px' : '1290px';
    grain.style.backgroundImage = grains[Math.floor(t * FPS) % 4];
    vign.style.opacity = t >= 34.6 ? 0.35 : 1;
    await Promise.all(pending);
    await document.fonts.ready;
  };

  // Ton-Ereignisse für die Klangspur (render.mjs schreibt sie nach out/cues.json)
  window.CUES = {
    thunder: [0.0, 2.35], flash: [0.0, 2.35], rainStop: 5.45,
    folderFall: 1.0, folderLand: 1.5, riser: [1.5, 2.33], titleHit: 2.35,
    door: 2.85, steps: [3.0, 3.35], glint: 4.5,
    whoosh: [5.36, 12.45, 13.62, 16.52, 18.66, 18.8, 21.5, 23.5, 27.15, 29.3, 34.45],
    lensHum: [[5.6, 10.5]], hmm: 5.55, sting: 7.66, reveal: 10.25, clue: 10.58, sparkle: [11.05, 17.75, 39.2],
    pop: [12.7, 12.85, 13.95, 18.85, 29.45, 30.05, 30.75, 31.25, 36.55, 37.9, 38.55],
    typing: [13.95, 16.45], pen: [[16.75, 17.45], [17.5, 17.95], [19.15, 20.45], [36.8, 37.85]],
    click: [20.6, 22.1, 29.95], stamp: [20.95, 22.91, 26.35, 28.58], found: 28.6,
    ticks: [[23.7, 25.15]], paper: [25.2, 25.45, 25.7, 25.95], pluck: [21.55, 23.6, 27.2],
    mmPop: [27.35, 27.47, 27.58, 27.7, 27.82, 27.93, 28.05, 28.28],
    ding: 30.08, erase: [31.0, 31.78], solved: 32.02, cheer: 33.0, cta1: 34.72, cta2: 35.72, end: 39.55,
  };
  window.SCENES = scenes.map((s) => ({ id: s.id, a: s.a, b: s.b }));
})();
