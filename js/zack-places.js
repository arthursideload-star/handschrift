// Wo Zack steht. Ein „Platz“ rechnet aus dem aktuellen Layout aus, wohin Zack passt (Fußpunkt, Blickrichtung, ob er nur
// über eine Kante späht). Welche Plätze zu welchem Bereich gehören, steht unten in PLACES und ist leicht änderbar.
// Die Rechenfunktionen (placeBubble, pointAngle, boxFor) sind rein und werden in tests/zack.test.mjs geprüft.
import { RIG } from './zack-rig.js';

export const FOOT = 0.94; // Höhe des Fußpunkts (Schatten) in Anteilen der Figurenhöhe
const SC = RIG.scale;
const [PX, PY] = RIG.pivot;
const toBox = (y) => (PY + (y - PY) * SC) / 240; // Punkt der Figur (y in der viewBox) → Anteil der Figurenhöhe
const PEEK = toBox(RIG.poses.spaehen.cut); // bis hierhin ragt Zack über die Kante (Anteil der Höhe)
const HEAD_PEEK = 0.64; // dasselbe, wenn nur der Kopf gezeigt wird
const SHOULDER = [(PX + (RIG.poses.zeigen.ptrPivot[0] - PX) * SC) / 240, toBox(RIG.poses.zeigen.ptrPivot[1]) - 4 / 240]; // Schulter beim Zeigen

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Figurengröße in px: Ganzkörper 128, auf kurzen Querformat-Fenstern 96, auf schmalen nur der Kopf (76). */
export function figureSize(vw, vh) {
  if (vw <= 560) return { S: 76, head: true };
  if (vh <= 520 && vw > vh) return { S: 96, head: false };
  return { S: 128, head: false };
}

// ------------------------------------------------------------------ Plätze
// Ein Platz liefert { kind, fx, fy, face } oder null, wenn er hier nicht passt.
//   kind 'stand':  steht mit dem Fußpunkt (fx, fy)
//   kind 'peekB':  späht über die untere Fensterkante, fx = Mitte, fy = Kante
//   kind 'peekS':  Kopf schaut von der Seite herein, fy = Mitte, face 'right' = linker Rand
//   face: wohin er schaut/zeigt ('left' = gespiegelt)
const M = 10;
const stand = (fx, fy, face, extra) => ({ kind: 'stand', fx, fy, face, ...extra });

/** Erste sichtbare Seite der Vorschau im aktuellen Bereich (Papier). */
function paperRect(e) {
  const c = [...document.querySelectorAll('main > .tab.active .pages canvas')].find((x) => x.getBoundingClientRect().width > 80);
  return c ? c.getBoundingClientRect() : null;
}

const SPOTS = {
  // Ecken: die Klassiker
  br: (e) => stand(e.vw - e.S / 2 - M, e.vh - 4, 'left'),
  bl: (e) => stand(e.S / 2 + M, e.vh - 4, 'right'),
  // Über die untere Kante gespäht
  'peek-b1': (e) => ({ kind: 'peekB', fx: e.vw * 0.3, fy: e.vh, face: 'right' }),
  'peek-b2': (e) => ({ kind: 'peekB', fx: e.vw * 0.7, fy: e.vh, face: 'left' }),
  // Kopf schaut vom Rand herein
  'peek-l': (e) => ({ kind: 'peekS', fx: 0, fy: e.vh * 0.58, face: 'right' }),
  'peek-r': (e) => ({ kind: 'peekS', fx: e.vw, fy: e.vh * 0.5, face: 'left' }),
  // Auf dem Papier der Vorschau (unten links / rechts, da ist meist Platz)
  'paper-bl': (e) => {
    const r = paperRect(e);
    if (!r || r.width < e.S * 2.4) return null;
    return stand(r.left + e.S * 0.6 + 8, Math.min(r.bottom - 14, e.vh - 6), 'right', { anchored: true });
  },
  'paper-br': (e) => {
    const r = paperRect(e);
    if (!r || r.width < e.S * 2.4) return null;
    return stand(r.right - e.S * 0.6 - 8, Math.min(r.bottom - 14, e.vh - 6), 'left', { anchored: true });
  },
  // Unter der Ablagefläche des Arbeitsblatts, drauf zeigend
  'ws-drop': (e) => {
    const r = e.rect('#ws-drop');
    if (!r || r.width < 200) return null;
    return stand(r.left + r.width * 0.74, r.bottom + e.S * FOOT + 12, 'left', { anchored: true });
  },
  // Meine Schrift: in der Lücke zwischen Zeichenfläche und Zeichenliste
  'font-gap': (e) => {
    const a = e.rect('#pad'), b = e.rect('.charset-panel');
    if (!a || !b || b.left - a.right < e.S * 0.82) return null;
    return stand((a.right + b.left) / 2, Math.min(a.bottom - 14, e.vh - 6), 'left', { anchored: true });
  },
  // GoodNotes: rechts neben den Karten
  'gn-gap': (e) => {
    const rs = [...document.querySelectorAll('#tab-gn .panel')].map((p) => p.getBoundingClientRect()).filter((r) => r.width);
    const r = rs.sort((a, b) => b.right - a.right)[0];
    if (!r || e.vw - r.right < e.S * 0.9) return null;
    return stand((r.right + e.vw) / 2, e.vh - 6, 'left');
  },
};
export const SPOT_IDS = Object.keys(SPOTS);

/** Welche Plätze zu welchem Bereich gehören: home = Stammplatz (erster passender), roam = wohin er gelegentlich geht. */
export const PLACES = {
  write: { home: ['br'], roam: ['peek-b2', 'paper-bl', 'peek-r', 'bl'] },
  worksheet: { home: ['ws-drop', 'br'], roam: ['br', 'peek-b1', 'peek-r'] },
  timeline: { home: ['paper-bl', 'br'], roam: ['paper-br', 'peek-b2', 'peek-r'] },
  mindmap: { home: ['peek-b2', 'br'], roam: ['paper-br', 'peek-b1', 'peek-l'] },
  table: { home: ['paper-br', 'br'], roam: ['paper-bl', 'peek-b1', 'peek-r'] },
  font: { home: ['font-gap', 'br'], roam: ['peek-b2', 'br', 'peek-r'] },
  gn: { home: ['gn-gap', 'br'], roam: ['peek-r', 'peek-b2', 'br'] },
};
export const GENERIC = ['br', 'bl', 'peek-b1', 'peek-b2', 'peek-l', 'peek-r'];

// ------------------------------------------------------------------ Rechnen
/** Kasten (links, oben, Größe) der Figur und – beim Spähen – wie viel unten abgeschnitten wird. */
export function boxFor(spot, S, head) {
  if (spot.kind === 'peekB') {
    const cut = head ? HEAD_PEEK : PEEK;
    return { x: spot.fx - S / 2, y: spot.fy - cut * S, S, clip: S * (1 - cut) };
  }
  if (spot.kind === 'peekS') {
    // Kopf (nur Kopf-Ansicht) ragt zur Hälfte ins Bild
    return { x: spot.face === 'right' ? -S * 0.46 : spot.fx - S * 0.54, y: spot.fy - S / 2, S, clip: 0 };
  }
  return { x: spot.fx - S / 2, y: head ? spot.fy - S : spot.fy - FOOT * S, S, clip: 0 };
}

/** Sichtbarer Teil der Figur (für die Sprechblase). */
export function visibleRect(box, head) {
  const top = box.y + (head ? 0.04 : 0.04) * box.S;
  const bottom = box.y + box.S - box.clip - (box.clip ? 0 : head ? 0.02 * box.S : 0.03 * box.S);
  return { left: box.x + box.S * 0.12, right: box.x + box.S * 0.88, top, bottom };
}

/**
 * Wohin die Sprechblase kommt. Probiert oben, unten, rechts, links und nimmt die Lage mit den wenigsten Überschneidungen
 * (mit dem Rand des Fensters und mit `avoid`, dem Rechteck, auf das Zack zeigt). Alles relativ zum Kasten der Figur.
 * Rückgabe: { side, left, top, tx, ty } – side ist die Seite der Figur, auf der die Blase liegt; tx/ty = Lage der Spitze in der Blase.
 */
export function placeBubble(box, bw, bh, { vw, vh, avoid = null, topLimit = 6, head = false } = {}) {
  const m = 8, gapV = 8, gapH = 4;
  const vis = visibleRect(box, head);
  const cx = box.x + box.S / 2;
  const faceY = box.y + box.S * (head ? 0.5 : 0.42);
  const growLeft = cx > vw / 2;
  const hx = clamp(growLeft ? cx + 40 - bw : cx - 40, m, vw - bw - m);
  const vy = clamp(faceY - bh / 2, topLimit, vh - bh - m);
  const cands = [
    { side: 'up', L: hx, T: vis.top - bh - gapV, bias: 0 },
    { side: 'down', L: hx, T: vis.bottom + gapV, bias: 6 },
    { side: 'right', L: vis.right + gapH + 8, T: vy, bias: 10 },
    { side: 'left', L: vis.left - bw - gapH - 8, T: vy, bias: 10 },
  ];
  let best = null;
  for (const c of cands) {
    const over = Math.max(0, topLimit - c.T) + Math.max(0, c.T + bh - (vh - m)) + Math.max(0, m - c.L) + Math.max(0, c.L + bw - (vw - m));
    let hit = 0;
    if (avoid) {
      const ox = Math.max(0, Math.min(c.L + bw, avoid.right) - Math.max(c.L, avoid.left));
      const oy = Math.max(0, Math.min(c.T + bh, avoid.bottom) - Math.max(c.T, avoid.top));
      hit = (ox * oy) / 40;
    }
    c.score = over * 6 + hit + c.bias;
    if (!best || c.score < best.score) best = c;
  }
  const up = best.side === 'up' || best.side === 'down';
  return {
    side: best.side,
    left: best.L - box.x,
    top: best.T - box.y,
    tx: up ? clamp(cx - best.L - 8, 18, Math.max(18, bw - 34)) : 0,
    ty: up ? 0 : clamp(faceY - best.T - 8, 16, Math.max(16, bh - 32)),
  };
}

/** Winkel (Grad, 0 = waagerecht nach vorn, negativ = nach oben) für den Zeigearm vom Kasten der Figur zum Punkt (tx, ty). */
export function pointAngle(box, mirrored, tx, ty) {
  const sx = mirrored ? 1 - SHOULDER[0] : SHOULDER[0];
  const dx = (tx - (box.x + sx * box.S)) * (mirrored ? -1 : 1);
  const dy = ty - (box.y + SHOULDER[1] * box.S);
  return clamp((Math.atan2(dy, Math.max(dx, 1)) * 180) / Math.PI, -85, 85);
}

// ------------------------------------------------------------------ Prüfen und Wählen
const CONTROL = 'button, a, input, select, textarea, summary, label, [role="button"], [tabindex]:not([tabindex="-1"]), #pad, .tabs, .topbar, dialog, .tour';
// Auf dem Handy ist wenig Platz: dort steht Zack auch nicht auf Texten, Karten und der Export-Leiste
const TEXT = ', p, h1, h2, h3, h4, .notice, .export, .ctl-text, .ctl-set, .preview-bar, .fb-card, .gn-card, .site-footer';
/** Steht an dieser Stelle etwas Bedienbares (Knopf, Feld, …)? Dann soll Zack nicht davor stehen. */
export function blocked(box, skip, head = false) {
  const sel = head ? CONTROL + TEXT : CONTROL;
  for (const fy of head ? [0.05, 0.25, 0.5, 0.75, 0.98] : [0.18, 0.46, 0.78]) {
    for (const fx of head ? [0.1, 0.35, 0.65, 0.9] : [0.22, 0.5, 0.78]) {
      const x = box.x + box.S * fx, y = box.y + box.S * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      if (fy * box.S > box.S - box.clip) continue; // abgeschnittener Teil zählt nicht
      const top = document.elementsFromPoint(x, y).find((el) => !skip?.contains(el) && !el.closest('.zd'));
      if (top?.closest(sel)) return true;
    }
  }
  return false;
}

/** Liegt das Rechteck über etwas Bedienbarem? (Raster aus Punkten, für die Sprechblase am Handy) */
export function coversControl(r, skip) {
  for (let y = r.top + 6; y < r.bottom; y += 14) {
    for (let x = r.left + 6; x < r.right; x += 24) {
      const top = document.elementsFromPoint(x, y).find((el) => !skip?.contains(el) && !el.closest('.zd'));
      if (top?.closest(CONTROL)) return true;
    }
  }
  return false;
}

export function layoutEnv(skip) {
  const vw = document.documentElement.clientWidth || innerWidth;
  // Auf dem Handy liegt das Menü unten: Zack steht darauf statt davor
  const nav = document.querySelector('.tabs')?.getBoundingClientRect();
  const vh = nav && nav.height && nav.bottom >= innerHeight - 1 && nav.top > innerHeight / 2 ? Math.round(nav.top) : innerHeight;
  const dock = document.querySelector('main > .tab.active .export');
  const onDock = dock && getComputedStyle(dock).position === 'fixed' ? Math.round(dock.getBoundingClientRect().top) : 0;
  const { S, head } = figureSize(vw, vh);
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect();
  return {
    vw, vh: onDock > 0 ? Math.min(vh, onDock) : vh, S, head, skip,
    top: topbar && topbar.bottom > 0 ? topbar.bottom : 0,
    rect(sel) {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    },
  };
}

/**
 * Rechnet einen Platz aus. Rückgabe { id, spot, box, S, head } oder null, wenn er hier nicht geht (zu klein, verdeckt Knöpfe, …).
 * force: nimmt ihn in jedem Fall · ignoreBlocked: prüft nur, ob er ins Fenster passt (beim Scrollen)
 */
export function resolveSpot(id, spot, env, { force = false, ignoreBlocked = false } = {}) {
  if (!spot) return null;
  // Von der Seite schaut nur der Kopf herein
  const head = env.head || spot.kind === 'peekS';
  const S = spot.kind === 'peekS' ? (env.head ? 76 : 92) : env.S;
  const box = boxFor(spot, S, head);
  if (spot.kind === 'stand' && !force) {
    if (box.x < 2 || box.x + S > env.vw - 2 || box.y < env.top - 4 || box.y + S > env.vh + 6) return null;
  }
  if (!force && !ignoreBlocked && blocked(box, env.skip, env.head)) return null;
  return { id, spot, box, S, head };
}
export function resolve(id, env, opts) {
  const fn = SPOTS[id];
  return fn ? resolveSpot(id, fn(env), env, opts) : null;
}

/** Plätze rund um ein Ziel (Rechteck r): darunter, rechts, links, darüber – dorthin läuft Zack, wenn er darauf zeigt. */
export function nearSpots(r, env) {
  const { S } = env;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const sideY = clamp(cy + S * 0.5, env.top + S, env.vh - 6);
  return [
    { ...stand(cx + Math.min(r.width / 2, S * 0.5), r.bottom + FOOT * S + 10, 'left'), near: 'below' },
    { ...stand(r.right + S / 2 + 14, sideY, 'left'), near: 'right' },
    { ...stand(r.left - S / 2 - 14, sideY, 'right'), near: 'left' },
    { ...stand(cx, r.top - 12, cx < env.vw / 2 ? 'right' : 'left'), near: 'above' },
  ];
}

/** Erster passender Platz aus der Liste; zuletzt die Ecke unten rechts. Auf dem Handy null, wenn nichts frei ist (dann bleibt er weg). */
export function pick(ids, env) {
  for (const id of ids) {
    const r = resolve(id, env);
    if (r) return r;
  }
  if (!env.head) return resolve('br', env, { force: true });
  for (const id of GENERIC) {
    const r = resolve(id, env);
    if (r) return r;
  }
  return null;
}
