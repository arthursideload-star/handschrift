// Paper templates. All measures in millimetres, y grows downwards.

export const PAPERS = {
  leer: { name: 'Leer', kind: 'blank', spacing: 9 },
  'liniert-eng': { name: 'Liniert – Eng (7 mm)', kind: 'lines', spacing: 7, top: 24 },
  liniert: { name: 'Liniert – Mittel (8,5 mm)', kind: 'lines', spacing: 8.5, top: 26 },
  'liniert-weit': { name: 'Liniert – Weit (10 mm)', kind: 'lines', spacing: 10, top: 28 },
  'kariert-eng': { name: 'Kariert – Eng (4 mm)', kind: 'grid', grid: 4, spacing: 8 },
  kariert: { name: 'Kariert – Mittel (5 mm)', kind: 'grid', grid: 5, spacing: 10 },
  'kariert-weit': { name: 'Kariert – Weit (7 mm)', kind: 'grid', grid: 7, spacing: 7 },
  'punkte-eng': { name: 'Gepunktet – Eng (4 mm)', kind: 'dots', grid: 4, spacing: 8 },
  punkte: { name: 'Gepunktet – Mittel (5 mm)', kind: 'dots', grid: 5, spacing: 10 },
  'punkte-weit': { name: 'Gepunktet – Weit (7 mm)', kind: 'dots', grid: 7, spacing: 7 },
  cornell: { name: 'Cornell', kind: 'lines', spacing: 8.5, top: 34, marginLeft: 62, cornell: true },
  // Older variants: still drawn, but only reachable through saved settings.
  'liniert-rand': { hidden: true, name: 'Liniert mit Rand', kind: 'lines', spacing: 8.5, top: 26, marginLeft: 24, marginRight: 14 },
  'kariert-rand': { hidden: true, name: 'Kariert mit Rand', kind: 'grid', grid: 5, spacing: 10, marginLeft: 25 },
  blanko: { hidden: true, name: 'Blanko', kind: 'blank', spacing: 9 },
};

// Old saved settings -> current keys (only used when loading).
export const LEGACY_PAPERS = { blanko: 'leer', 'liniert-rand': 'liniert', 'kariert-rand': 'kariert' };

// GoodNotes paper sizes (mm, portrait).
export const PAGE_SIZES = {
  standard: { name: 'Goodnotes Standard', w: 210, h: 280 },
  a7: { name: 'A7', w: 74, h: 105 },
  a6: { name: 'A6', w: 105, h: 148 },
  a5: { name: 'A5', w: 148, h: 210 },
  a4: { name: 'A4', w: 210, h: 297 },
  a3: { name: 'A3', w: 297, h: 420 },
  letter: { name: 'Letter', w: 215.9, h: 279.4 },
  tabloid: { name: 'Tabloid', w: 279.4, h: 431.8 },
};

export const PAPER_COLORS = {
  weiss: { name: 'Weiß', bg: '#ffffff', line: '#b9c8d8', margin: '#e8a0a0', dot: '#9fb2c6' },
  gelb: { name: 'Gelb', bg: '#fdf7e3', line: '#c7c3ad', margin: '#e3a39a', dot: '#b5ad90' },
  grau: { name: 'Grau', bg: '#f1f1ef', line: '#c4c6c9', margin: '#dba5a5', dot: '#a9acb0' },
  dunkel: { name: 'Dunkel', bg: '#26272b', line: '#4b4e56', margin: '#7c4b4f', dot: '#5b5f68' },
};

export const PAGE_A4 = { w: 210, h: 297 };

// Default distance (mm) of the handwriting from the page edges. Small on purpose:
// text that starts far inside the page has to be dragged to the edge in GoodNotes.
export const DEFAULT_MARGIN = 8;

// First ruled line. The paper keeps its header (like GoodNotes), but never more
// than one line above the page margin, so the text can start near the top.
function linesTop(def, spacing, margin) {
  if (def.cornell) return def.top;
  return Math.min(def.top, margin + spacing);
}

// A paper is a key of PAPERS or a definition object of the same shape. Papers
// detected in a GoodNotes template (gn-paper.js) carry `fixed: true`: their lines
// sit where the template draws them (top/bottom, offX/offY in mm) and are never moved.
const defOf = (paper) => (paper && typeof paper === 'object' ? paper : PAPERS[paper] || PAPERS.liniert);

// Text line distance on grid/dot paper: every 2nd row on small grids (the `spacing`
// in PAPERS), always a whole number of rows.
export const MIN_LINE_SPACING = 5; // mm; smaller manual values would give hundreds of lines per page

function gridSpacing(def, override) {
  const g = def.grid;
  const base = def.spacing || (g < 6 ? 2 * g : g);
  if (!override) return base;
  return Math.max(1, Math.round(override / g)) * g;
}

// First grid row/column in mm (template papers know theirs).
function gridStart(def, page) {
  if (def.fixed) return { x: def.offX, y: def.offY };
  const off = gridOffset(page, def.grid);
  return { x: off.x, y: off.y };
}

/**
 * The line distance (mm) that is really used for a manual value (0 / empty = automatic):
 * at least MIN_LINE_SPACING, grid papers snap to whole grid rows, template papers to
 * whole template lines. The UI label should show this value.
 */
export function effectiveLineSpacing(paper, value) {
  const def = defOf(paper);
  const v = Number(value) || 0;
  if (def.kind === 'grid' || def.kind === 'dots') return gridSpacing(def, v);
  if (def.kind === 'lines' && def.fixed && v) return Math.max(1, Math.round(v / def.spacing)) * def.spacing;
  if (!v) return def.spacing || 9;
  return Math.max(MIN_LINE_SPACING, v);
}

// Where text goes: baselines, margins.
export function paperGeometry(paper, page, spacingOverride, margin = DEFAULT_MARGIN) {
  const def = defOf(paper);
  const m = Math.max(2, Number(margin) || DEFAULT_MARGIN);
  const spacing = effectiveLineSpacing(paper, spacingOverride);
  const g = {
    spacing,
    left: def.marginLeft ? def.marginLeft + 3 : m,
    right: page.w - (def.marginRight ? def.marginRight + 3 : m),
    bottom: page.h - Math.max(6, m),
    firstBaseline: m + spacing,
  };
  if (def.kind === 'lines' && def.fixed) {
    // Template lines: write on them, starting with the first line below the margin.
    let y = def.top;
    while (y < m + def.spacing * 0.7 && y + def.spacing <= def.bottom) y += def.spacing;
    g.firstBaseline = y;
    g.bottom = Math.min(g.bottom, def.bottom + 0.01);
  } else if (def.kind === 'lines') {
    const top = linesTop(def, spacing, m);
    g.firstBaseline = top + (def.cornell ? 0 : spacing);
    if (def.cornell) g.bottom = page.h - 62;
  } else if (def.kind === 'grid' || def.kind === 'dots') {
    // Baselines on grid lines / dot rows, text starts at a grid column.
    const st = gridStart(def, page);
    let y = st.y;
    while (y < m + spacing * 0.7) y += def.grid;
    g.firstBaseline = y;
    if (!def.marginLeft) {
      let x = st.x;
      while (x < m - 0.01) x += def.grid;
      g.left = x;
    }
  }
  return g;
}

function gridOffset(page, step) {
  return { x: (page.w % step) / 2, y: (page.h % step) / 2 };
}

// Drawing operations for the paper, shared by canvas preview and PDF export.
export function paperOps(paper, colorKey, page, spacingOverride, margin = DEFAULT_MARGIN) {
  const def = defOf(paper);
  const col = PAPER_COLORS[colorKey] || PAPER_COLORS.weiss;
  const ops = [];
  const line = (x1, y1, x2, y2, color, width = 0.2) => ops.push({ t: 'line', x1, y1, x2, y2, color, width });
  if (def.kind === 'lines' && def.fixed) {
    for (let y = def.top; y <= def.bottom + 0.01; y += def.spacing) line(0, y, page.w, y, col.line, 0.22);
    if (def.marginLeft) line(def.marginLeft, 0, def.marginLeft, page.h, col.margin, 0.3);
  } else if (def.kind === 'lines') {
    const spacing = effectiveLineSpacing(paper, spacingOverride);
    const m = Math.max(2, Number(margin) || DEFAULT_MARGIN);
    const top = linesTop(def, spacing, m);
    // rule every text baseline: the text box ends at page.h - max(6, m)
    const last = Math.max(page.h - 10, page.h - Math.max(6, m)) + 0.01;
    for (let k = 0, y = top; y <= last; y = top + ++k * spacing) line(0, y, page.w, y, col.line, 0.22);
    if (def.marginLeft) line(def.marginLeft, 0, def.marginLeft, page.h, col.margin, 0.3);
    if (def.marginRight) line(page.w - def.marginRight, 0, page.w - def.marginRight, page.h, col.margin, 0.3);
    if (def.cornell) {
      line(0, top - spacing, page.w, top - spacing, col.margin, 0.3);
      line(0, page.h - 55, page.w, page.h - 55, col.margin, 0.3);
    }
  } else if (def.kind === 'grid') {
    const st = gridStart(def, page);
    for (let x = st.x % def.grid; x <= page.w; x += def.grid) line(x, 0, x, page.h, col.line, 0.15);
    for (let y = st.y % def.grid; y <= page.h; y += def.grid) line(0, y, page.w, y, col.line, 0.15);
    if (def.marginLeft) line(def.marginLeft, 0, def.marginLeft, page.h, col.margin, 0.3);
  } else if (def.kind === 'dots') {
    const st = gridStart(def, page);
    // own papers leave the outermost row/column free, template dots stay where they are
    const x0 = def.fixed ? st.x : st.x + def.grid;
    const y0 = def.fixed ? st.y : st.y + def.grid;
    for (let y = y0; y < page.h; y += def.grid) {
      for (let x = x0; x < page.w; x += def.grid) ops.push({ t: 'dot', x, y, r: 0.32, color: col.dot });
    }
  }
  return { bg: col.bg, ops };
}
