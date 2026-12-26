// "Meine Schrift": draw each character a few times with Apple Pencil / mouse.
import { GROUPS as ALL_GROUPS, EXTRA_GROUPS, EXTRA_HINT, HINTS, PAIRS, PAIR_HINT } from './charset.js';
import { simplify, roundStroke, toQuads, cleanStroke } from './geom.js';
import { variantKey } from './schriftformat.js';
import { toast, setOn } from './util.js';

// Visible glyph area in glyph units (baseline 0, cap line -1).
const VIEW_CHAR = { x0: -0.35, x1: 1.85, y0: -1.45, y1: 0.75 };
const VIEW_PAIR = { x0: -0.35, x1: 2.65, y0: -1.45, y1: 0.75 }; // Buchstabenpaare brauchen mehr Breite
// Drei Felder nebeneinander: schmaler, damit die Buchstaben groß genug bleiben
const VIEW_ROW = { x0: -0.22, x1: 1.4, y0: -1.3, y1: 0.62 };
const VIEW_ROW_PAIR = { x0: -0.25, x1: 2.45, y0: -1.3, y1: 0.62 };
const TARGET_VARIANTS = 3;
const MAX_VARIANTS = 10;

// Gezeichnet wird in kleinen Schritten. Zuerst der Schnelltest: nur die Buchstaben aus diesem Satz, damit man nach
// zwei, drei Minuten seine eigene Schrift sieht. Danach der Rest in Gruppen.
export const TEST_TEXT = 'Das ist meine Handschrift';
const TEST_CHARS = [...new Set([...TEST_TEXT.replace(/ /g, '')])];
// Danach das Häufigste zuerst (deutsche Texte): Wer früh aufhört, hat trotzdem schon fast alles, was ein Text braucht.
// Nur die Reihenfolge beim Zeichnen: Übersicht, Schreibblatt und gespeicherte Zeichen richten sich weiter nach GROUPS.
const STEP_PLAN = [
  ['Kleinbuchstaben', 'ulgobkwzvpjyxq'],
  ['Umlaute & Satzzeichen', '.,üäöß-?!:"'],
  ['Ziffern', '1023456789'],
  ['Großbuchstaben', 'SEAIBGMWKFNRTVLPZUJOCQXY'],
];
export const stepsFor = (groups) => {
  const all = groups.flatMap((g) => [...g.chars]);
  const steps = [{ name: 'Schnelltest', chars: TEST_CHARS }, ...STEP_PLAN.map(([name, chars]) => ({ name, chars: [...chars] }))];
  const rest = all.filter((c) => !steps.some((x) => x.chars.includes(c)));
  return [...steps, { name: 'Seltene Zeichen', chars: rest }]
    .map((x) => ({ ...x, chars: x.chars.filter((c) => all.includes(c)) }))
    .filter((x) => x.chars.length);
};
const PAUSE = 1100; // ms nach dem letzten Strich, dann geht es von selbst weiter
const PAUSE_UNSURE = 2600; // … wenn noch ein Strich fehlen könnte (i-Punkt, t-Balken)
const PREFS = 'handschrift.malen';

// Characters that reach up to the top line (capitals, digits, ascenders) vs. small letters.
const TALL = new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789bdfhklß']);
const SMALL = new Set([...'acemnorsuvwxzäöü']);
/** Zone, die das Zeichen füllen soll: -1 bis zur oberen Linie, -0.5 bis zur Mittellinie, null = keine Vorgabe. */
const zoneOf = (ch) => ([...ch].some((c) => TALL.has(c)) ? -1 : [...ch].every((c) => SMALL.has(c)) || PAIRS.includes(ch) ? -0.5 : null);

export function createEditor({ getFont, saveFont, onChange, onTestDone, onMilestone }) {
  const pad = document.getElementById('pad');
  const ctx = pad.getContext('2d');
  const curEl = document.getElementById('cur-char');
  const hintEl = document.getElementById('cur-hint');
  const variantsEl = document.getElementById('variants');
  const charsetEl = document.getElementById('charset');
  const progressEl = document.getElementById('font-progress');
  const roundEl = document.getElementById('cur-round');
  const autoNext = document.getElementById('auto-next');
  const saveBtn = document.getElementById('pad-save');
  const fieldsEl = document.getElementById('pad-fields');
  const cellsEl = document.getElementById('pad-cells');
  const stepsEl = document.getElementById('draw-steps');
  const testEl = document.getElementById('draw-test');

  // 'print' = Druckschrift (all characters), 'cursive' = Schreibschrift (letters only;
  // digits and punctuation come from the Druckschrift)
  let mode = 'print';
  let GROUPS = ALL_GROUPS;
  let ALL_CHARS = GROUPS.flatMap((g) => [...g.chars]);
  let STEPS = stepsFor(GROUPS);
  let ORDER = STEPS.flatMap((x) => x.chars); // Reihenfolge beim Zeichnen
  let current = ORDER[0];
  let strokes = []; // gerade gezeichnet: { cell, s } (s in glyph units)
  let history = []; // zuletzt gespeichert, für „Rückgängig“ über das Zeichen hinaus: { ch, mode, keys, strokes, fields }
  let timer = 0; // läuft nach dem letzten Strich, dann wird gespeichert
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(PREFS)) || {};
  } catch (_) {
    /* privater Modus */
  }
  // „row“ = drei Felder nebeneinander, „one“ = ein großes Feld (auf dem Handy sind drei Felder für den Finger zu klein)
  let fields = saved.fields || (window.innerWidth < 600 ? 'one' : 'row');
  autoNext.checked = saved.auto !== false;
  const remember = () => {
    try {
      localStorage.setItem(PREFS, JSON.stringify({ fields, auto: autoNext.checked }));
    } catch (_) {
      /* privater Modus */
    }
  };
  const have = (c) => (getFont().glyphs[c] || []).length;
  /** Felder für das aktuelle Zeichen: so viele, wie zu drei Varianten noch fehlen. */
  let cells = 1;
  const cellCount = (c) => (fields === 'one' ? 1 : have(c) >= TARGET_VARIANTS ? Math.min(TARGET_VARIANTS, Math.max(1, MAX_VARIANTS - have(c))) : TARGET_VARIANTS - have(c));
  let active = null;
  let penSeen = false;
  let dpr = 1;
  let VIEW = VIEW_CHAR;
  let wanted = null; // { chars, done } – nur diese Zeichen zeichnen (z. B. die im Text fehlenden), danach done()

  // ---------- coordinate mapping
  const view = () => {
    const r = pad.getBoundingClientRect();
    const cw = r.width / cells;
    const s = Math.min(cw / (VIEW.x1 - VIEW.x0), r.height / (VIEW.y1 - VIEW.y0));
    const ox = (cw - (VIEW.x1 - VIEW.x0) * s) / 2;
    const oy = (r.height - (VIEW.y1 - VIEW.y0) * s) / 2;
    return { r, s, ox, oy, cw };
  };
  const cellAt = (e) => {
    const v = view();
    return Math.min(cells - 1, Math.max(0, Math.floor((e.clientX - v.r.left) / v.cw)));
  };
  const toGlyph = (e, cell) => {
    const v = view();
    return [(e.clientX - v.r.left - cell * v.cw - v.ox) / v.s + VIEW.x0, (e.clientY - v.r.top - v.oy) / v.s + VIEW.y0];
  };
  const toPx = (x, y, v) => [(x - VIEW.x0) * v.s + v.ox + v.cell * v.cw, (y - VIEW.y0) * v.s + v.oy];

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
    for (let c = 0; c < cells; c++) drawCell({ ...v, cell: c });
    // Trennlinien zwischen den Feldern
    ctx.fillStyle = '#d9dfe8';
    for (let c = 1; c < cells; c++) ctx.fillRect(Math.round(c * v.cw) - 1, 0, 2, v.r.height);
    ctx.strokeStyle = '#1b2a4a';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const { cell, s } of strokes) drawStroke(s, { ...v, cell });
    if (active) drawStroke(active, { ...v, cell: active.cell });
  }

  function drawCell(v) {
    const pad0 = cells > 1 ? v.cw * 0.05 : 0;
    const line = (y, color, width, dash) => {
      const py = toPx(0, y, v)[1];
      const x1 = cells > 1 ? v.cell * v.cw + pad0 : toPx(VIEW.x0, y, v)[0];
      const x2 = cells > 1 ? (v.cell + 1) * v.cw - pad0 : toPx(VIEW.x1, y, v)[0];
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
      let [zx0, zy0] = toPx(VIEW.x0, zone, v);
      let [zx1, zy1] = toPx(VIEW.x1, 0, v);
      if (cells > 1) (zx0 = v.cell * v.cw + pad0), (zx1 = (v.cell + 1) * v.cw - pad0);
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
    clearTimeout(timer);
    const cell = cellAt(e);
    const [x, y] = toGlyph(e, cell);
    active = [x, y, pressureOf(e)];
    active.cell = cell;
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
      const [x, y] = toGlyph(ev, active.cell);
      const n = active.length;
      if (Math.hypot(x - active[n - 3], y - active[n - 2]) < 0.004) continue;
      active.push(x, y, pressureOf(ev));
    }
    draw();
  });
  const end = (e) => {
    if (!active || e.pointerId !== active.pointerId) return;
    const s = roundStroke(simplify(cleanStroke(active), 0.0035), 4);
    strokes.push({ cell: active.cell, s });
    active = null;
    draw();
    renderCells();
    planSave();
  };

  // ---------- von selbst weiter: sind alle Felder voll und der Stift ruht kurz, wird gespeichert
  const filled = () => new Set(strokes.map((x) => x.cell)).size;
  function planSave() {
    clearTimeout(timer);
    if (!autoNext.checked || filled() < cells) return;
    const count = (c) => strokes.filter((x) => x.cell === c).length;
    // Vergleich mit den anderen Feldern bzw. gespeicherten Varianten: hat eines davon mehr Striche, fehlt hier vielleicht noch einer
    const most = Math.max(0, ...(getFont().glyphs[current] || []).map((g) => g.s.length), ...Array.from({ length: cells }, (_, c) => count(c)));
    const last = strokes[strokes.length - 1].cell;
    timer = setTimeout(() => !active && save(), count(last) < most || (most < 2 && /[ijtfäöüxAEFGHIKQTXÄÖÜ!?:;%"=+*]/.test(current)) ? PAUSE_UNSURE : PAUSE);
  }
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  function pressureOf(e) {
    if (e.pointerType === 'pen' && e.pressure > 0) return Math.round(e.pressure * 1000) / 1000;
    return 0.5;
  }

  // ---------- actions
  /** Gezeichnetes als Varianten ablegen (jedes Feld eine). Gibt zurück, ob etwas gespeichert wurde. */
  function commit() {
    clearTimeout(timer);
    if (!strokes.length) return false;
    const font = getFont();
    const list = [];
    for (let c = 0; c < cells; c++) {
      const own = strokes.filter((x) => x.cell === c).map((x) => x.s);
      if (own.length) list.push({ s: own });
    }
    const room = MAX_VARIANTS - have(current);
    if (list.length > room) {
      toast(`${MAX_VARIANTS} Varianten reichen. Lösch eine, wenn du sie ersetzen willst.`);
      list.length = Math.max(0, room);
    }
    if (list.length) {
      (font.glyphs[current] ||= []).push(...list);
      // js/anim.js lässt den Buchstaben ins Kästchen fliegen: Bildschirmpunkte jetzt merken, gleich ist das Feld leer
      const v = view();
      const char = current;
      const lines = strokes.map((x) => {
        const pts = [];
        for (let i = 0; i < x.s.length; i += 3) {
          const [px, py] = toPx(x.s[i], x.s[i + 1], { ...v, cell: x.cell });
          pts.push([px + v.r.left, py + v.r.top]);
        }
        return pts;
      });
      setTimeout(() => document.dispatchEvent(new CustomEvent('handschrift:glyph-saved', { detail: { char, lines } })));
      history.push({ ch: current, mode, keys: list.map(variantKey), strokes, fields });
      if (history.length > 30) history.shift();
    }
    strokes = [];
    saveFont();
    onChange();
    return list.length > 0;
  }

  /** „Weiter“ bzw. „Speichern“ (oder von selbst nach einer kurzen Pause). */
  function save() {
    const testOpen = openIn(STEPS[0]);
    const stepBefore = stepOf(current);
    const openBefore = stepBefore ? openIn(stepBefore) : 0;
    const before0 = level();
    const ok = commit();
    if (!ok && fields === 'one') {
      toast('Erst das Zeichen schreiben, dann speichern.');
      return;
    }
    if (wanted) {
      nextWanted();
      if (!wanted) reached(before0);
      return;
    }
    // Einzeln: beim selben Zeichen bleiben, bis es drei Varianten hat
    if (fields === 'one' && have(current) < TARGET_VARIANTS) return refresh();
    const before = current;
    select(isExtra(current) ? nextChar(1) : nextOpen() || nextChar(1));
    if (current !== before) {
      pad.classList.remove('pad-next');
      void pad.offsetWidth; // Animation neu starten
      pad.classList.add('pad-next');
    }
    if (testOpen && !openIn(STEPS[0])) onTestDone?.();
    else if (reached(before0)) return;
    else if (openBefore && stepBefore !== STEPS[0] && !openIn(stepBefore)) toast(`${stepBefore.name}: geschafft.`, 'ok', 5000);
  }

  // ---------- Etappen: 1 = alle Kleinbuchstaben, 2 = alle Zeichen (je mindestens einmal gezeichnet)
  const level = () => (!ALL_CHARS.every(have) ? Number([...ALL_GROUPS[0].chars].every(have)) : 2);
  /** Gerade eine Etappe geschafft? Dann melden (js/main.js zeigt den Dialog, jede Etappe nur einmal). */
  function reached(before) {
    const now = level();
    return now > before && !!onMilestone?.(now === 2 ? 'alle' : 'klein');
  }

  // ---------- Schritte (Schnelltest, Kleinbuchstaben, …)
  const openIn = (step) => step.chars.filter((c) => have(c) < TARGET_VARIANTS).length;
  const stepOf = (c) => STEPS.find((x) => x.chars.includes(c));
  /** nächstes Zeichen, dem noch Varianten fehlen: erst im selben Schritt, dann weiter hinten, dann von vorn */
  function nextOpen() {
    const step = stepOf(current);
    const rest = (list) => {
      const i = list.indexOf(current);
      return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((c) => have(c) < TARGET_VARIANTS);
    };
    return (step && rest(step.chars)) || rest(ORDER);
  }

  function renderSteps() {
    const step = stepOf(current);
    stepsEl.innerHTML = '';
    for (const [i, x] of STEPS.entries()) {
      const open = openIn(x);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `draw-step${open ? '' : ' done'}${x === step ? ' on' : ''}`;
      b.innerHTML = `<b>${open ? i + 1 : '✓'}</b><span>${escapeHtml(x.name)}</span><i>${x.chars.length - open}/${x.chars.length}</i>`;
      if (x === step) b.setAttribute('aria-current', 'step');
      b.onclick = () => select(x.chars.find((c) => have(c) < TARGET_VARIANTS) || x.chars[0]);
      stepsEl.append(b);
    }
    const on = stepsEl.querySelector('.on');
    if (on) stepsEl.scrollLeft = on.offsetLeft - stepsEl.offsetLeft - 8;
    const open = step ? openIn(step) : 0;
    const left = open === 1 ? 'noch 1 Zeichen' : `noch ${open} Zeichen`;
    roundEl.textContent = wanted
      ? `Für deinen Text: noch ${wanted.chars.length} Zeichen`
      : !step ? 'Freiwillig'
        : have(current) >= TARGET_VARIANTS ? `Fertig. Mehr Varianten sind freiwillig (bis zu ${MAX_VARIANTS}).`
          : step === STEPS[0] ? `Schnelltest: ${left}, dann siehst du deine Schrift` : `${step.name}: ${left}`;
    renderTest(step === STEPS[0] && !wanted);
  }

  /** Der Satz des Schnelltests: gezeichnete Buchstaben in eigener Schrift, offene grau. */
  function renderTest(on) {
    testEl.hidden = !on;
    if (!on) return;
    const glyphs = getFont().glyphs;
    const seen = {};
    testEl.querySelector('.draw-test-line').innerHTML = TEST_TEXT.split(' ').map((word) => `<span class="dt-word">${[...word].map((ch) => {
      const list = glyphs[ch];
      if (!list?.length) return `<span class="dt-open${ch === current ? ' now' : ''}">${ch}</span>`;
      const g = list[(seen[ch] = (seen[ch] ?? -1) + 1) % list.length].s;
      let x0 = Infinity, x1 = -Infinity;
      for (const s of g) for (let i = 0; i < s.length; i += 3) (x0 = Math.min(x0, s[i])), (x1 = Math.max(x1, s[i]));
      const w = Math.max(0.12, x1 - x0) + 0.16;
      const d = g.map((s) => {
        const q = toQuads(s);
        const f = (n) => n.toFixed(3);
        return `M${f(q.start[0])} ${f(q.start[1])}${q.segs.map(([a, b, x, y]) => `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`).join('')}`;
      }).join('');
      return `<svg class="${ch === current ? 'now' : ''}" viewBox="${(x0 - 0.08).toFixed(3)} -1.2 ${w.toFixed(3)} 1.7" style="width:${(w / 1.7).toFixed(3)}em" aria-hidden="true"><path d="${d}"/></svg>`;
    }).join('')}</span>`).join(' ');
  }

  /** Nur bestimmte Zeichen zeichnen; ist das letzte gespeichert, geht es mit done() zurück. */
  function queue(chars, done) {
    if (!chars.length) return done?.();
    commit();
    wanted = { chars: [...chars], done };
    select(wanted.chars[0]);
  }
  function nextWanted() {
    // Einzeln: auch hier drei Varianten, bevor es weitergeht
    if (fields === 'one' && have(current) && have(current) < TARGET_VARIANTS) return refresh();
    const skipped = !have(current); // „Weiter“ ohne zu zeichnen: ans Ende stellen
    wanted.chars = wanted.chars.filter((c) => !have(c));
    if (skipped && wanted.chars.length > 1) wanted.chars.push(wanted.chars.shift());
    if (wanted.chars.length) return select(wanted.chars[0]);
    const { done } = wanted;
    wanted = null;
    refresh();
    done?.();
  }

  function undo() {
    clearTimeout(timer);
    if (strokes.length) strokes.pop();
    else if (history.length && history[history.length - 1].mode === mode) {
      // letztes gespeichertes Zeichen zurückholen und dort weitermachen
      const h = history.pop();
      // genau diese Varianten, nicht „die letzten“: Aus einem anderen Tab oder Gerät kann inzwischen etwas dazugekommen sein
      const list = (getFont().glyphs[h.ch] || []).filter((v) => !h.keys.includes(variantKey(v)));
      if (list.length) getFont().glyphs[h.ch] = list;
      else delete getFont().glyphs[h.ch];
      saveFont();
      onChange();
      if (wanted && !wanted.chars.includes(h.ch)) wanted.chars.unshift(h.ch);
      select(h.ch);
      if (h.fields === fields) strokes = h.strokes.slice(0, -1);
    }
    draw();
    renderCells();
  }

  function clear() {
    clearTimeout(timer);
    strokes = [];
    draw();
    renderCells();
  }

  /** Über jedem beschriebenen Feld ein ×, um nur dieses Feld zu leeren. */
  function renderCells() {
    cellsEl.innerHTML = '';
    if (cells < 2) return;
    for (const c of new Set(strokes.map((x) => x.cell))) {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = 'Dieses Feld leeren';
      b.setAttribute('aria-label', `Feld ${c + 1} leeren`);
      b.textContent = '×';
      b.style.left = `${((c + 1) / cells) * 100}%`;
      b.onclick = () => {
        strokes = strokes.filter((x) => x.cell !== c);
        clearTimeout(timer);
        draw();
        renderCells();
      };
      cellsEl.append(b);
    }
  }

  function setFields(f) {
    if (f !== 'one' && f !== 'row') return;
    commit();
    fields = f;
    remember();
    select(current);
  }

  // freiwillige Formelzeichen: nur in der Druckschrift, nicht im Fortschritt und nicht beim automatischen Weiterspringen
  // (Buchstabenpaare wie „ch“ und „sch“ gibt es in beiden Schriften)
  const extraGroups = () => (mode === 'print' ? EXTRA_GROUPS : EXTRA_GROUPS.filter((g) => g.pairs));
  const extras = () => extraGroups().flatMap((g) => [...g.chars]);
  const isExtra = (ch) => !ALL_CHARS.includes(ch) && extras().includes(ch);

  function nextChar(dir) {
    const list = isExtra(current) ? [...ORDER, ...extras()] : ORDER;
    const i = list.indexOf(current);
    return list[(i + dir + list.length) % list.length];
  }

  function select(ch) {
    if (wanted && !wanted.chars.includes(ch)) wanted = null; // selbst ein anderes Zeichen gewählt
    commit(); // angefangene Felder nicht verlieren
    current = ch;
    const pair = PAIRS.includes(ch);
    cells = cellCount(ch);
    VIEW = fields === 'row' ? (pair ? VIEW_ROW_PAIR : VIEW_ROW) : pair ? VIEW_PAIR : VIEW_CHAR;
    pad.classList.toggle('row', fields === 'row');
    pad.dataset.cells = cells;
    fieldsEl.querySelectorAll('button').forEach((b) => setOn(b, b.dataset.v === fields));
    saveBtn.textContent = fields === 'row' ? 'Weiter ›' : 'Speichern ✓';
    renderCells();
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
      variantsEl.innerHTML = `<p class="muted small">Schreib jedes Zeichen dreimal, so wie immer. Kleine Unterschiede sind gut, dann sieht deine Schrift echt aus.</p>`;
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
        history = []; // die Reihenfolge stimmt nicht mehr
        select(current);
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
        b.dataset.char = ch;
        b.onclick = () => select(ch);
        grid.append(b);
      }
      charsetEl.append(h, grid);
    }
    progressEl.innerHTML = `<b>${done}</b> von ${ALL_CHARS.length} Zeichen gezeichnet`;
    progressEl.style.setProperty('--p', `${(done / ALL_CHARS.length) * 100}%`);
    renderSteps();
  }

  function refresh() {
    // Neues aus der Cloud kann mitten im Schreiben ankommen: Die Felder bleiben, solange etwas darin steht
    if (!strokes.length && !active) {
      cells = cellCount(current);
      pad.dataset.cells = cells;
    }
    renderCells();
    renderCharset();
    renderVariants();
    draw();
  }

  saveBtn.onclick = save;
  fieldsEl.onclick = (e) => setFields(e.target.closest('button')?.dataset.v);
  autoNext.onchange = () => {
    remember();
    clearTimeout(timer);
  };
  document.addEventListener('visibilitychange', () => document.hidden && !active && commit() && refresh());
  document.getElementById('pad-undo').onclick = undo;
  document.getElementById('pad-clear').onclick = clear;
  document.getElementById('prev-char').onclick = () => select(nextChar(-1));
  document.getElementById('next-char').onclick = () => select(nextChar(1));

  window.addEventListener('keydown', (e) => {
    if (!document.getElementById('tab-font').classList.contains('active')) return;
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Escape') clear();
    else if (e.key === 'ArrowRight') select(nextChar(1));
    else if (e.key === 'ArrowLeft') select(nextChar(-1));
  });

  new ResizeObserver(resize).observe(pad);

  // Weiterzeichnen: das erste Zeichen, dem noch Varianten fehlen
  const firstOpen = () => ORDER.find((c) => have(c) < TARGET_VARIANTS);

  let shown = false;
  return {
    queue,
    /** Beim Verlassen des Reiters: angefangene Felder speichern. */
    leave() {
      if (commit()) refresh();
    },
    /** Angefangenes verwerfen („Alles löschen“). */
    discard() {
      clearTimeout(timer);
      strokes = [];
      history = [];
      wanted = null;
    },
    show() {
      if (!shown) {
        shown = true;
        select(firstOpen() || current);
      }
      resize();
      refresh();
    },
    refresh,
    select,
    /** Switch between Druckschrift and Schreibschrift (getFont must follow). */
    setMode(m) {
      mode = m === 'cursive' ? 'cursive' : 'print';
      history = [];
      wanted = null;
      GROUPS = mode === 'cursive' ? ALL_GROUPS.slice(0, 3) : ALL_GROUPS; // letters, umlauts, ß
      ALL_CHARS = GROUPS.flatMap((g) => [...g.chars]);
      STEPS = stepsFor(GROUPS);
      ORDER = STEPS.flatMap((x) => x.chars);
      select(firstOpen() || ORDER[0]);
    },
  };
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
