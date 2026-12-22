// "Meine Schrift": draw each character a few times with Apple Pencil / mouse.
import { GROUPS as ALL_GROUPS, EXTRA_GROUPS, EXTRA_HINT, HINTS, PAIRS, PAIR_HINT } from './charset.js';
import { simplify, roundStroke, toQuads, cleanStroke } from './geom.js';
import { toast } from './util.js';

// Visible glyph area in glyph units (baseline 0, cap line -1).
const VIEW_CHAR = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 };
const VIEW_PAIR = { x0: -0.35, x1: 2.65, y0: -1.45, y1: 0.75 }; // Buchstabenpaare brauchen mehr Breite
// Gezeichnet wird in Runden: erst jedes Zeichen einmal (dann kann man schon schreiben), dann jedes dreimal, dann – wer
// mag – bis zu zehnmal. So ist die Schrift nach einer Runde benutzbar statt erst nach dreimal so vielen Zeichen.
const ROUNDS = [1, 3, 10];
const TARGET_VARIANTS = 3;
const MAX_VARIANTS = 10;
// Characters that reach up to the top line (capitals, digits, ascenders) vs. small letters.
const TALL = new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789bdfhklß']);
const SMALL = new Set([...'acemnorsuvwxzäöü']);
/** Zone, die das Zeichen füllen soll: -1 bis zur oberen Linie, -0.5 bis zur Mittellinie, null = keine Vorgabe. */
const zoneOf = (ch) => ([...ch].some((c) => TALL.has(c)) ? -1 : [...ch].every((c) => SMALL.has(c)) || PAIRS.includes(ch) ? -0.5 : null);

export function createEditor({ getFont, saveFont, onChange }) {
  const pad = document.getElementById('pad');
  const ctx = pad.getContext('2d');
  const curEl = document.getElementById('cur-char');
  const hintEl = document.getElementById('cur-hint');
  const variantsEl = document.getElementById('variants');
  const charsetEl = document.getElementById('charset');
  const progressEl = document.getElementById('font-progress');
  const roundEl = document.getElementById('cur-round');
  const autoNext = document.getElementById('auto-next');

  // 'print' = Druckschrift (all characters), 'cursive' = Schreibschrift (letters only;
  // digits and punctuation come from the Druckschrift)
  let mode = 'print';
  let GROUPS = ALL_GROUPS;
  let ALL_CHARS = GROUPS.flatMap((g) => [...g.chars]);
  let current = ALL_CHARS[0];
  let strokes = []; // strokes being drawn (glyph units)
  let active = null;
  let penSeen = false;
  let dpr = 1;
  let VIEW = VIEW_CHAR;
  let wanted = null; // { chars, done } – nur diese Zeichen zeichnen (z. B. die im Text fehlenden), danach done()

  // ---------- coordinate mapping
  const view = () => {
    const r = pad.getBoundingClientRect();
    const sx = r.width / (VIEW.x1 - VIEW.x0);
    const sy = r.height / (VIEW.y1 - VIEW.y0);
    const s = Math.min(sx, sy);
    const ox = (r.width - (VIEW.x1 - VIEW.x0) * s) / 2;
    const oy = (r.height - (VIEW.y1 - VIEW.y0) * s) / 2;
    return { r, s, ox, oy };
  };
  const toGlyph = (e) => {
    const v = view();
    return [(e.clientX - v.r.left - v.ox) / v.s + VIEW.x0, (e.clientY - v.r.top - v.oy) / v.s + VIEW.y0];
  };
  const toPx = (x, y, v) => [(x - VIEW.x0) * v.s + v.ox, (y - VIEW.y0) * v.s + v.oy];

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const r = pad.getBoundingClientRect();
    pad.width = Math.round(r.width * dpr);
    pad.height = Math.round(r.height * dpr);
    draw();
  }

  // ---------- drawing
  function draw() {
    const v = view();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.r.width, v.r.height);
    const line = (y, color, width, dash) => {
      const [x1, py] = toPx(VIEW.x0, y, v);
      const [x2] = toPx(VIEW.x1, y, v);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x1, py);
      ctx.lineTo(x2, py);
      ctx.stroke();
      ctx.restore();
    };
    // shade the zone the character should fill: tall ones up to the top line
    const zone = zoneOf(current);
    if (zone != null) {
      const [zx0, zy0] = toPx(VIEW.x0, zone, v);
      const [zx1, zy1] = toPx(VIEW.x1, 0, v);
      ctx.save();
      ctx.fillStyle = zone === -1 ? 'rgba(43, 74, 203, 0.07)' : 'rgba(29, 122, 70, 0.07)';
      ctx.fillRect(zx0, zy0, zx1 - zx0, zy1 - zy0);
      ctx.restore();
    }
    line(-1, zone === -1 ? '#8fa3d9' : '#c9d3df', zone === -1 ? 2 : 1.2);
    line(-0.5, '#d6dde6', 1.2, [6, 6]);
    line(0, '#7f97b2', 2.2);
    line(0.5, '#d6dde6', 1.2, [2, 5]);
    // left guide
    const [gx] = toPx(0, 0, v);
    ctx.save();
    ctx.strokeStyle = '#eef1f5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, v.r.height);
    ctx.stroke();
    ctx.restore();
    // ghost of the character
    ctx.save();
    ctx.fillStyle = 'rgba(40, 60, 90, 0.06)';
    const family =
      mode === 'cursive'
        ? '"Snell Roundhand", "Apple Chancery", "Brush Script MT", "Segoe Script", cursive'
        : '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
    let size = v.s * 1.05;
    // size the example so it fills exactly the shaded zone (capitals up to the top line)
    if (zone != null) {
      ctx.font = `${size}px ${family}`;
      const asc = ctx.measureText(current).actualBoundingBoxAscent;
      if (asc > 0) size *= (-zone * v.s) / asc;
    }
    ctx.font = `${size}px ${family}`;
    ctx.textBaseline = 'alphabetic';
    const [tx, ty] = toPx(0.05, 0, v);
    ctx.fillText(current === '¨' ? '¨' : current, tx, ty);
    ctx.restore();
    // ink
    ctx.strokeStyle = '#1b2a4a';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) drawStroke(s, v);
    if (active) drawStroke(active, v);
  }

  function drawStroke(s, v) {
    ctx.lineWidth = Math.max(2, v.s * 0.035);
    const q = toQuads(s);
    ctx.beginPath();
    const [sx, sy] = toPx(q.start[0], q.start[1], v);
    ctx.moveTo(sx, sy);
    for (const [cx, cy, x, y] of q.segs) {
      const [a, b] = toPx(cx, cy, v);
      const [c, d] = toPx(x, y, v);
      ctx.quadraticCurveTo(a, b, c, d);
    }
    ctx.stroke();
  }

  // ---------- pointer input
  pad.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && penSeen) return; // palm rejection
    e.preventDefault();
    try {
      pad.setPointerCapture(e.pointerId);
    } catch (_) {
      /* pointer already gone */
    }
    const [x, y] = toGlyph(e);
    active = [x, y, pressureOf(e)];
    active.pointerId = e.pointerId;
    active.t = e.timeStamp;
    draw();
  });
  pad.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== active.pointerId) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      // iPad Safari repeats older coalesced points – only take newer ones.
      if (ev.timeStamp <= active.t) continue;
      active.t = ev.timeStamp;
      const [x, y] = toGlyph(ev);
      const n = active.length;
      if (Math.hypot(x - active[n - 3], y - active[n - 2]) < 0.004) continue;
      active.push(x, y, pressureOf(ev));
    }
    draw();
  });
  const end = (e) => {
    if (!active || e.pointerId !== active.pointerId) return;
    const s = roundStroke(simplify(cleanStroke(active), 0.0035), 4);
    strokes.push(s);
    active = null;
    draw();
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  function pressureOf(e) {
    if (e.pointerType === 'pen' && e.pressure > 0) return Math.round(e.pressure * 1000) / 1000;
    return 0.5;
  }

  // ---------- actions
  async function saveVariant() {
    if (!strokes.length) {
      toast('Erst das Zeichen schreiben, dann speichern.');
      return;
    }
    const font = getFont();
    if ((font.glyphs[current] || []).length >= MAX_VARIANTS) {
      toast(`${MAX_VARIANTS} Varianten reichen. Lösch eine, wenn du sie ersetzen willst.`);
      return;
    }
    const roundBefore = round().i;
    (font.glyphs[current] ||= []).push({ s: strokes });
    strokes = [];
    await saveFont();
    renderVariants();
    renderCharset();
    draw();
    onChange();
    if (wanted) return nextWanted();
    if (!autoNext.checked) return;
    if (isExtra(current)) {
      if (font.glyphs[current].length >= TARGET_VARIANTS) select(nextChar(1));
      return;
    }
    const now = round();
    if (now.i !== roundBefore) select(firstOpen() || current);
    else if (font.glyphs[current].length >= now.goal) select(nextChar(1, true));
  }

  // Runde = das kleinste Ziel, das noch nicht jedes Zeichen erreicht hat
  function round() {
    const g = getFont().glyphs;
    const count = (c) => (g[c] || []).length;
    for (const [i, goal] of ROUNDS.entries()) {
      const open = ALL_CHARS.filter((c) => count(c) < goal).length;
      if (open) return { i, goal, open };
    }
    return { i: ROUNDS.length, goal: MAX_VARIANTS, open: 0 };
  }
  let lastRound = null;
  function renderRound() {
    const r = round();
    if (lastRound && lastRound.mode === mode && r.i === lastRound.i + 1) celebrate(r);
    lastRound = { mode, i: r.i };
    if (!roundEl) return;
    const left = r.open === 1 ? 'noch 1 Zeichen' : `noch ${r.open} Zeichen`;
    roundEl.textContent = wanted
      ? `Für deinen Text: noch ${wanted.chars.length} Zeichen`
      : [`Runde 1: jedes Zeichen einmal, ${left}`, `Runde 2: jedes dreimal, ${left}`, `Extra: bis zu ${MAX_VARIANTS} Varianten, dann wiederholt sich fast nichts`][r.i] || 'Alles gezeichnet';
  }
  function celebrate(r) {
    if (r.i === 1) toast('Runde 1 geschafft: Du kannst jetzt mit deiner Schrift schreiben. Mit Runde 2 sieht sie noch echter aus.', 'ok', 7000);
    else if (r.i === 2) toast('Runde 2 geschafft: Von jedem Zeichen gibt es drei Varianten. Mehr ist freiwillig.', 'ok', 7000);
  }

  /** Nur bestimmte Zeichen zeichnen; ist das letzte gespeichert, geht es mit done() zurück. */
  function queue(chars, done) {
    if (!chars.length) return done?.();
    wanted = { chars: [...chars], done };
    select(wanted.chars[0]);
  }
  function nextWanted() {
    const g = getFont().glyphs;
    wanted.chars = wanted.chars.filter((c) => !(g[c] || []).length);
    if (wanted.chars.length) return select(wanted.chars[0]);
    const { done } = wanted;
    wanted = null;
    renderRound();
    done?.();
  }

  function undo() {
    strokes.pop();
    draw();
  }

  function clear() {
    strokes = [];
    draw();
  }

  // freiwillige Formelzeichen: nur in der Druckschrift, nicht im Fortschritt und nicht beim automatischen Weiterspringen
  // (Buchstabenpaare wie „ch“ und „sch“ gibt es in beiden Schriften)
  const extraGroups = () => (mode === 'print' ? EXTRA_GROUPS : EXTRA_GROUPS.filter((g) => g.pairs));
  const extras = () => extraGroups().flatMap((g) => [...g.chars]);
  const isExtra = (ch) => !ALL_CHARS.includes(ch) && extras().includes(ch);

  function nextChar(dir, skipDone = false) {
    const font = getFont();
    const list = skipDone || !isExtra(current) ? ALL_CHARS : [...ALL_CHARS, ...extras()];
    const goal = Math.max(1, round().goal);
    let i = list.indexOf(current);
    if (i < 0) i = dir > 0 ? -1 : list.length;
    for (let k = 0; k < list.length; k++) {
      i = (i + dir + list.length) % list.length;
      if (!skipDone || (font.glyphs[list[i]] || []).length < goal) return list[i];
    }
    return list[(Math.max(0, list.indexOf(current)) + dir + list.length) % list.length];
  }

  function select(ch) {
    if (wanted && !wanted.chars.includes(ch)) wanted = null; // selbst ein anderes Zeichen gewählt
    current = ch;
    strokes = [];
    const pair = PAIRS.includes(ch);
    VIEW = pair ? VIEW_PAIR : VIEW_CHAR;
    curEl.classList.toggle('pair', pair);
    curEl.textContent = ch === ' ' ? '␣' : ch;
    hintEl.textContent =
      (pair ? PAIR_HINT : null) ||
      (mode === 'cursive' && ch !== '¨'
        ? `Schreibschrift: ${/[A-ZÄÖÜ]/.test(ch) ? 'Großbuchstabe bis zur oberen Linie. ' : ''}Fang unten links mit dem Anstrich an und hör rechts mit dem Abstrich auf – wie im Heft. Die App verbindet die Buchstaben selbst.`
        : null) ||
      HINTS[ch] ||
      (isExtra(ch) ? EXTRA_HINT : null) ||
      (/[A-ZÄÖÜ]/.test(ch)
        ? 'Großbuchstabe: von der dicken Grundlinie bis ganz nach oben zur oberen Linie – deutlich größer als die Kleinbuchstaben.'
        : TALL.has(ch)
          ? 'Hohes Zeichen: von der Grundlinie bis zur oberen Linie.'
          : SMALL.has(ch)
            ? 'Kleinbuchstabe: zwischen der gestrichelten Mittellinie und der dicken Grundlinie.'
            : 'Schreib das Zeichen so, wie du es immer schreibst. Die dicke Linie ist die Grundlinie.');
    renderVariants();
    renderCharset();
    draw();
  }

  function renderVariants() {
    const list = getFont().glyphs[current] || [];
    variantsEl.innerHTML = '';
    if (!list.length) {
      variantsEl.innerHTML = `<p class="muted small">Noch nicht gezeichnet. Je mehr Varianten, desto weniger wiederholt sich deine Schrift (bis zu ${MAX_VARIANTS}).</p>`;
      return;
    }
    list.forEach((variant, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'variant';
      const c = document.createElement('canvas');
      c.width = 132;
      c.height = 132;
      thumb(c, variant.s);
      const del = document.createElement('button');
      del.className = 'variant-del';
      del.title = 'Variante löschen';
      del.textContent = '×';
      del.onclick = async () => {
        list.splice(idx, 1);
        if (!list.length) delete getFont().glyphs[current];
        await saveFont();
        renderVariants();
        renderCharset();
        onChange();
      };
      wrap.append(c, del);
      variantsEl.append(wrap);
    });
  }

  function thumb(canvas, glyphStrokes) {
    const c = canvas.getContext('2d');
    const s = canvas.width / (VIEW.x1 - VIEW.x0);
    const top = (canvas.height - (VIEW.y1 - VIEW.y0) * s) / 2;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.strokeStyle = '#c5d0dc';
    c.lineWidth = 1;
    const by = (0 - VIEW.y0) * s + top;
    c.beginPath();
    c.moveTo(0, by);
    c.lineTo(canvas.width, by);
    c.stroke();
    c.strokeStyle = '#1b2a4a';
    c.lineWidth = 2.2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const st of glyphStrokes) {
      const q = toQuads(st);
      c.beginPath();
      c.moveTo((q.start[0] - VIEW.x0) * s, (q.start[1] - VIEW.y0) * s + top);
      for (const [cx, cy, x, y] of q.segs) c.quadraticCurveTo((cx - VIEW.x0) * s, (cy - VIEW.y0) * s + top, (x - VIEW.x0) * s, (y - VIEW.y0) * s + top);
      c.stroke();
    }
  }

  function renderCharset() {
    const font = getFont();
    charsetEl.innerHTML = '';
    let done = 0;
    for (const g of [...GROUPS, ...extraGroups()]) {
      const h = document.createElement('h4');
      h.textContent = g.name;
      if (g.optional) h.className = 'optional';
      const grid = document.createElement('div');
      grid.className = 'charset-grid';
      for (const ch of g.chars) {
        const n = (font.glyphs[ch] || []).length;
        if (n && !g.optional) done++;
        const b = document.createElement('button');
        b.className = 'char' + (g.pairs ? ' wide' : '') + (ch === current ? ' current' : '') + (n >= TARGET_VARIANTS ? ' done' : n ? ' partial' : '');
        b.innerHTML = `<span>${ch === '¨' ? '¨' : escapeHtml(ch)}</span>${n ? `<i>${n}</i>` : ''}`;
        b.title = n ? `${n} Variante(n)` : g.pairs ? 'freiwillig: in einem Zug geschrieben' : g.optional ? 'freiwillig – sonst Ersatzform' : 'noch nicht gezeichnet';
        b.onclick = () => select(ch);
        grid.append(b);
      }
      charsetEl.append(h, grid);
    }
    progressEl.innerHTML = `<b>${done}</b> von ${ALL_CHARS.length} Zeichen gezeichnet`;
    progressEl.style.setProperty('--p', `${(done / ALL_CHARS.length) * 100}%`);
    renderRound();
  }

  document.getElementById('pad-save').onclick = saveVariant;
  document.getElementById('pad-undo').onclick = undo;
  document.getElementById('pad-clear').onclick = clear;
  document.getElementById('prev-char').onclick = () => select(nextChar(-1));
  document.getElementById('next-char').onclick = () => select(nextChar(1));

  window.addEventListener('keydown', (e) => {
    if (!document.getElementById('tab-font').classList.contains('active')) return;
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'Enter') { e.preventDefault(); saveVariant(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Escape') clear();
    else if (e.key === 'ArrowRight') select(nextChar(1));
    else if (e.key === 'ArrowLeft') select(nextChar(-1));
  });

  new ResizeObserver(resize).observe(pad);

  // Weiterzeichnen: das erste Zeichen, das in der laufenden Runde noch fehlt
  const firstOpen = () => {
    const { goal, i } = round();
    return i >= ROUNDS.length - 1 ? null : ALL_CHARS.find((c) => (getFont().glyphs[c] || []).length < goal);
  };

  let shown = false;
  return {
    queue,
    show() {
      if (!shown) {
        shown = true;
        select(firstOpen() || current);
      }
      resize();
      renderCharset();
      renderVariants();
    },
    refresh() {
      renderCharset();
      renderVariants();
      draw();
    },
    select,
    /** Switch between Druckschrift and Schreibschrift (getFont must follow). */
    setMode(m) {
      mode = m === 'cursive' ? 'cursive' : 'print';
      wanted = null;
      GROUPS = mode === 'cursive' ? ALL_GROUPS.slice(0, 3) : ALL_GROUPS; // letters, umlauts, ß
      ALL_CHARS = GROUPS.flatMap((g) => [...g.chars]);
      select(firstOpen() || ALL_CHARS[0]);
    },
  };
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
