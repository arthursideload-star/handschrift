// THE PENCIL SUPERHERO – all scenes. renderFrame(ctx, t) is deterministic.
import {
  W, H, INK, C, clamp, lerp, inv, easeOut, easeIn, easeInOut, easeOutBack, easeOutElastic, pop, fade, rng, noise1, shake,
  rrect, fillStroke, halftone, halftoneVignette, speedLines, streaks, starburst, glow, comicText, framedImage, coverRect, sparkle,
} from './lib.js';
import { drawPencil, POSE, nibPos, handPos } from './pencil.js';
import { drawStudent, drawRoom, drawDesk, paperTower, sheet, deskTablet } from './student.js';

let A, VO;
export function init(assets, vo) { A = assets; VO = vo; }

const mouthAt = (spk, t) => { const a = VO['mouth' + spk]; const i = Math.round(t * VO.fps); return a[clamp(i, 0, a.length - 1)] || 0; };
const blinkAt = (t, seed = 0) => { const p = (t + seed * 1.37) % 3.1; return p < 0.12 ? Math.sin((p / 0.12) * Math.PI) : 0; };
const wordT = (key, idx) => VO.lines.find((l) => l.key === key).words[idx].t0;

// ---------------- shared pieces ----------------
function raysBg(ctx, t, c1, c2, cx = W / 2, cy = 820, spin = 0.05) {
  ctx.fillStyle = c1; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * spin);
  ctx.fillStyle = c2;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 2400, Math.sin(a) * 2400);
    ctx.lineTo(Math.cos(a + Math.PI / n) * 2400, Math.sin(a + Math.PI / n) * 2400);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  halftoneVignette(ctx, cx, cy, 'rgba(16,19,26,0.22)', 10, 24, 420);
}

// generic tablet (no logos). Returns screen rect.
const TAB = { x: 46, y: 285, w: 988, h: 1030, r: 48, bez: 26 };
function tablet(ctx, drawScreen, { tilt = 0, scale = 1, cx = W / 2, cy = TAB.y + TAB.h / 2, url = true, glowAmt = 0 } = {}) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(tilt); ctx.scale(scale, scale); ctx.translate(-W / 2, -(TAB.y + TAB.h / 2));
  if (glowAmt > 0) glow(ctx, W / 2, TAB.y + TAB.h / 2, 760, `rgba(160,200,255,${0.5 * glowAmt})`);
  rrect(ctx, TAB.x + 16, TAB.y + 20, TAB.w, TAB.h, TAB.r); ctx.fillStyle = INK; ctx.fill();
  rrect(ctx, TAB.x, TAB.y, TAB.w, TAB.h, TAB.r); fillStroke(ctx, '#1f222b', 10);
  const sx = TAB.x + TAB.bez, sy = TAB.y + TAB.bez, sw = TAB.w - TAB.bez * 2, sh = TAB.h - TAB.bez * 2;
  ctx.save();
  rrect(ctx, sx, sy, sw, sh, 22); ctx.clip();
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(sx, sy, sw, sh);
  let top = sy;
  if (url) {
    ctx.fillStyle = '#e9e6dd'; ctx.fillRect(sx, sy, sw, 70);
    rrect(ctx, sx + 150, sy + 14, sw - 300, 42, 21); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#5b6170'; ctx.font = '600 26px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔒 deinehandschrift.com', sx + sw / 2, sy + 36);
    top = sy + 70;
  }
  drawScreen(ctx, { x: sx, y: top, w: sw, h: sh - (top - sy) });
  // glass sheen
  const g = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = g; ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();
  rrect(ctx, sx, sy, sw, sh, 22); ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.stroke();
  ctx.beginPath(); ctx.arc(TAB.x + TAB.w / 2, TAB.y + 13, 5, 0, Math.PI * 2); ctx.fillStyle = '#3a3e4a'; ctx.fill();
  ctx.restore();
}

// title chip "SUPERKRAFT #n"
function chip(ctx, t, t0, text, y = 205, color = C.red) {
  const k = pop(t, t0, 0.3);
  if (k <= 0) return;
  ctx.save(); ctx.translate(W / 2, y); ctx.scale(k, k); ctx.rotate(-0.03);
  ctx.font = '54px Bangers';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  const w = ctx.measureText(text).width + 70;
  rrect(ctx, -w / 2 + 8, -38 + 8, w, 76, 14); ctx.fillStyle = INK; ctx.fill();
  rrect(ctx, -w / 2, -38, w, 76, 14); fillStroke(ctx, color, 7);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 3);
  ctx.restore();
}

// big comic burst word with starburst behind
function burst(ctx, t, t0, lines, { x = W / 2, y = 260, size = 120, fill = C.yellow, bg = C.red, dur = 2.2, rot = -0.05, out = 0.25 } = {}) {
  if (t < t0 || t > t0 + dur) return;
  const k = pop(t, t0, 0.32);
  const o = t > t0 + dur - out ? 1 - (t - (t0 + dur - out)) / out : 1;
  const wob = Math.sin((t - t0) * 18) * 0.012 * (1 - clamp((t - t0) / 0.6));
  ctx.save();
  ctx.globalAlpha = o;
  ctx.translate(x, y); ctx.rotate(rot + wob); ctx.scale(k, k);
  ctx.font = `${size}px Bangers`;
  const wmax = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const hh = lines.length * size * 0.9;
  if (bg) starburst(ctx, 0, 0, Math.max(wmax * 0.48, hh * 0.7), Math.max(wmax * 0.62, hh * 0.95), 16, bg, 9, (t - t0) * 0.15, Math.round(t0 * 10));
  lines.forEach((l, i) => comicText(ctx, l, 0, (i - (lines.length - 1) / 2) * size * 0.92, { size, fill, lw: 15, shadow: 8 }));
  ctx.restore();
}

function sfx(ctx, t, t0, word, x, y, { size = 90, fill = '#fff', rot = -0.1, dur = 0.7 } = {}) {
  if (t < t0 || t > t0 + dur) return;
  const k = pop(t, t0, 0.2);
  const o = 1 - clamp((t - t0 - dur * 0.6) / (dur * 0.4));
  comicText(ctx, word, x, y, { size, fill, lw: 13, shadow: 7, rot, scale: k, alpha: o });
}

// comic slash wipe: progress p 0..1, draws `next` inside a diagonal band that covers the frame
function slashWipe(ctx, p, next, color = '#fff') {
  const ang = -0.35;
  const span = 2600;
  const x = lerp(-span * 0.6, span * 0.6, easeInOut(p));
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(ang);
  ctx.beginPath(); ctx.rect(-span, -span, span + x, span * 2); ctx.restore();
  ctx.save(); ctx.clip();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  next();
  ctx.restore();
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(ang);
  ctx.fillStyle = color; ctx.fillRect(x - 40, -span, 80, span * 2);
  ctx.fillStyle = INK; ctx.fillRect(x + 40, -span, 14, span * 2); ctx.fillRect(x - 54, -span, 14, span * 2);
  ctx.restore();
}

function fallingPapers(ctx, t, seed, n, front = false) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    let px0 = r() * W;
    if (front) px0 = r() < 0.5 ? 40 + r() * 200 : 860 + r() * 200; // keep the face free
    const sp = 60 + r() * 50, ph = r() * 6;
    let px = px0 + Math.sin(t * 1.3 + ph) * 50, py = ((r() * 1200 + t * sp) % 1300) - 350;
    let rot = Math.sin(t * 2 + ph) * 0.6;
    if (t > LAND_T) { const k = easeOut(clamp((t - LAND_T) / 1.2)); px += (px0 < 700 ? -1 : 1) * k * 900; py -= k * 400; rot += k * 4; }
    sheet(ctx, px, py, front ? 120 : 90, front ? 150 : 115, rot);
  }
}

// ---------------- SCENE 1: the epic entrance (0 – 5.95) ----------------
const LAND_T = 3.02, FLASH_T = 2.45, DY = 240, DESK = 1150 + 240;
function pencilS1(t) {
  const base = { capePhase: t, brow: 'hero', blink: blinkAt(t), mouth: mouthAt('P', t), smile: 0.7 };
  const land = { x: 800, y: DESK - 378 * 0.74, s: 0.74 };
  if (t < LAND_T) {
    const p = inv(FLASH_T + 0.05, LAND_T, t);
    const e = easeIn(p);
    const x = lerp(1400, land.x, e), y = lerp(-300, land.y, e);
    return { ...base, ...POSE.fly, x, y, s: land.s * lerp(1.25, 1, p), rot: lerp(-2.25, -0.5, e), capeLift: 1, tailDir: 1, look: [-1, 0.5], aura: 1, motion: true };
  }
  const dt = t - LAND_T;
  const sq = dt < 0.5 ? Math.sin(Math.min(dt / 0.5, 1) * Math.PI * 2.5) * Math.exp(-dt * 6) : 0;
  const pose = t > wordT('s1_hero', 4) - 0.1 ? POSE.thumbs : t > 3.25 ? POSE.wave : POSE.hero;
  const bob = Math.sin(t * 2.6) * 6;
  return {
    ...base, ...pose, x: land.x, y: land.y + bob, s: land.s, sy: 1 - sq * 0.12, sx: 1 + sq * 0.1, rot: lerp(-0.5, 0.06, easeOutBack(clamp(dt / 0.35))),
    capeLift: clamp(1 - dt * 3), wind: -0.2, tailDir: 1, look: [-0.8, 0.2], aura: lerp(1, 0.35, clamp(dt)), brow: t > wordT('s1_hero', 4) ? 'happy' : 'hero',
    smile: t > wordT('s1_hero', 4) ? 1 : 0.7, emblemGlow: fade(t, wordT('s1_hero', 4) - 0.1, wordT('s1_hero', 4) + 0.1, 5.4, 5.8),
  };
}

function scene1(ctx, t) {
  const lit = clamp((t - FLASH_T) / 0.3);
  const [shx, shy] = shake(t, LAND_T, 0.35, 22);
  ctx.save();
  // slow push-in before the flash, slight pull-back after
  const z = t < FLASH_T ? lerp(1.0, 1.07, easeInOut(t / FLASH_T)) : lerp(1.07, 1.0, easeOut(clamp((t - FLASH_T) / 0.5)));
  ctx.translate(W / 2 + shx, H * 0.6 + shy); ctx.scale(z, z); ctx.translate(-W / 2, -H * 0.6);
  ctx.save(); ctx.translate(0, DY);
  drawRoom(ctx, t, 0);
  // night lighting / lamp
  glow(ctx, 900, 820, 520, 'rgba(255,190,90,0.20)');
  // falling papers behind the student (before flash: drifting; at landing: blown away)
  fallingPapers(ctx, t, 77, 7);
  // paper towers
  paperTower(ctx, 150, 1150, 210, 44, 3, 0.4);
  paperTower(ctx, 335, 1150, 150, 22, 8, -0.3);
  paperTower(ctx, 980, 1150, 180, 30, 5, -0.5);
  // student
  const stExpr = t < LAND_T - 0.1 ? 'annoyed' : 'surprised';
  drawStudent(ctx, {
    x: 520, y: 740, s: 1.0, expr: stExpr, mouth: mouthAt('S', t), tilt: t < FLASH_T ? -0.06 + Math.sin(t * 1.5) * 0.02 : 0.04,
    blink: stExpr === 'annoyed' ? 0 : blinkAt(t, 2), look: t < FLASH_T ? [0, 0.6] : [0.8, -0.2], sweat: fade(t, 1.3, 1.6, 2.3, 2.5),
  });
  drawDesk(ctx, 0);
  // stuff on the desk
  sheet(ctx, 250, 1196, 160, 70, -0.15); sheet(ctx, 860, 1205, 150, 64, 0.2);
  deskTablet(ctx, 540, 1200, 1, t);
  fallingPapers(ctx, t, 31, 3, true);
  ctx.restore();
  // darkness before the flash
  if (lit < 1) { ctx.fillStyle = `rgba(5,8,25,${0.35 * (1 - lit)})`; ctx.fillRect(0, 0, W, H); }
  // hero light after the flash
  if (t > FLASH_T) {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    glow(ctx, 800, 960, 900, `rgba(90,140,255,${0.45 * lit})`);
    ctx.restore();
  }
  // impact ring on the desk
  if (t > LAND_T && t < LAND_T + 0.6) {
    const k = (t - LAND_T) / 0.6;
    ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 16 * (1 - k) + 2;
    ctx.beginPath(); ctx.ellipse(800, DESK, 80 + k * 420, 18 + k * 70, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    for (let i = 0; i < 10; i++) { const a = Math.PI + (i / 9) * Math.PI; ctx.save(); ctx.globalAlpha = 1 - k; sparkle(ctx, 800 + Math.cos(a) * (60 + k * 300), DESK - 10 + Math.sin(a) * (20 + k * 160), 22 * (1 - k), C.yellow, i); ctx.restore(); }
  }
  // the pencil
  const p = pencilS1(t);
  if (t > FLASH_T) {
    if (p.motion) {
      // light trail + motion ghosts
      const dir = Math.atan2(DESK - 280 + 300, 800 - 1400);
      streaks(ctx, t, dir, { n: 30, color: 'rgba(255,255,255,0.75)', speed: 5200, len: 700 });
      for (let k = 4; k >= 1; k--) {
        const tt = t - k * 0.025;
        if (tt < FLASH_T) continue;
        ctx.save(); ctx.globalAlpha = 0.12 * (5 - k); drawPencil(ctx, pencilS1(tt)); ctx.restore();
      }
    }
    drawPencil(ctx, p);
  }
  ctx.restore();
  // flash
  if (t > FLASH_T - 0.12 && t < FLASH_T + 0.45) {
    const k = t < FLASH_T ? (t - (FLASH_T - 0.12)) / 0.12 : 1 - (t - FLASH_T) / 0.45;
    ctx.fillStyle = `rgba(255,255,255,${clamp(k)})`; ctx.fillRect(0, 0, W, H);
    glow(ctx, 1000, 120, 900, `rgba(255,240,180,${clamp(k)})`);
  }
  if (t > FLASH_T - 0.4 && t < FLASH_T) { // twinkle before flash
    const k = (t - (FLASH_T - 0.4)) / 0.4;
    sparkle(ctx, 960, 160, 30 + k * 160, '#fff', k * 3);
  }
  sfx(ctx, t, FLASH_T + 0.12, 'WUSCH!', 300, 470, { size: 110, rot: -0.18, fill: '#fff', dur: 0.6 });
  sfx(ctx, t, LAND_T, 'BAMM!', 300, 1290, { size: 110, rot: -0.12, fill: C.yellow, dur: 0.6 });
  // title
  const TT = LAND_T - 0.04;
  if (t > TT && t < 5.95) {
    const k = clamp((t - TT) / 0.26);
    const sc = k < 1 ? lerp(2.4, 0.92, easeOut(k)) : 0.92 + 0.08 * easeOutElastic(clamp((t - TT - 0.26) / 0.5));
    const outK = clamp((t - 5.62) / 0.3);
    const [jx, jy] = shake(t, TT, 0.4, 14);
    ctx.save();
    ctx.translate(W / 2 + jx - outK * 1200, 340 + jy);
    ctx.globalAlpha = clamp(k * 3);
    ctx.rotate(-0.06);
    ctx.scale(sc, sc);
    starburst(ctx, 0, 0, 300, 420, 18, C.red, 10, t * 0.1, 4);
    starburst(ctx, 0, 0, 255, 345, 18, C.yellow, 0, -t * 0.12, 9);
    comicText(ctx, 'DER BESTE', 0, -70, { size: 112, fill: '#fff', lw: 16, shadow: 9 });
    comicText(ctx, 'GOODNOTES HACK!', 0, 50, { size: 122, fill: C.yellow, lw: 18, shadow: 10, gradient: [[0, '#fff27a'], [1, C.yellowDeep]] });
    ctx.restore();
  }
}

// ---------------- tablet scenes (5.95 – 27.95) ----------------
function pencilTab(t, o) {
  return { capePhase: t, blink: blinkAt(t, 1), mouth: mouthAt('P', t), smile: 0.8, brow: 'hero', look: [-0.6, 0], wind: 0.25, tailDir: 1, ...o };
}

// SCENE 2: text -> handwriting (5.95 – 11.0)
const S2 = (() => {
  const sx = TAB.x + TAB.bez, sy = TAB.y + TAB.bez + 70, sw = TAB.w - TAB.bez * 2;
  const taW = 600, taH = taW * 362 / 512;
  const ta = { x: sx + (sw - taW) / 2, y: sy + 26, w: taW, h: taH };
  const cropH = 320, pw = sw - 40, ph = pw * cropH / 980;
  const pg = { x: sx + 20, y: ta.y + taH + 70, w: pw, h: ph, cropH };
  return { ta, pg, rows: 4 };
})();
function scene2(ctx, t) {
  raysBg(ctx, t, '#2b4acb', '#3657dd');
  const zapT = wordT('s2_text', 4); // "Texte"
  const revealEnd = zapT + 1.2;
  const outT = 9.35;
  const zoomOut = easeInOut(clamp((t - outT) / 0.7));
  const pIn = easeOutBack(clamp((t - 5.95) / 0.45));
  const rp = clamp((t - zapT) / (revealEnd - zapT));
  tablet(ctx, (c, s) => {
    if (zoomOut < 1) {
      c.save(); c.globalAlpha = 1 - zoomOut;
      const { ta, pg } = S2;
      c.drawImage(A.textarea, ta.x, ta.y, ta.w, ta.h);
      c.fillStyle = C.blue; c.font = '74px Bangers'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('▼', ta.x + ta.w / 2, ta.y + ta.h + 36);
      // result: real page of the app, revealed row by row by the beam
      const img = A.page01;
      c.save(); c.translate(pg.x, pg.y);
      rrect(c, 0, 0, pg.w, pg.h, 12); c.fillStyle = '#fff'; c.fill();
      c.save(); rrect(c, 0, 0, pg.w, pg.h, 12); c.clip();
      // empty ruled paper: tile an empty band of the same page (same line phase)
      const band = 92; // px in the source between two lines (≈ line spacing)
      const srcY = 1000 - ((1000 - 0) % band);
      for (let yy = 0; yy < pg.cropH; yy += band) c.drawImage(img, 0, srcY + (yy % band), img.width, band, 0, yy * pg.w / img.width, pg.w, band * pg.w / img.width);
      if (rp > 0) {
        const rows = S2.rows, rowH = pg.h / rows;
        for (let i = 0; i < rows; i++) {
          const k = clamp(rp * rows - i);
          if (k <= 0) continue;
          c.save(); c.beginPath(); c.rect(0, i * rowH, pg.w * k, rowH); c.clip();
          c.drawImage(img, 0, 0, img.width, pg.cropH, 0, 0, pg.w, pg.h);
          c.restore();
          if (k < 1) { glow(c, pg.w * k, i * rowH + rowH / 2, 120, 'rgba(120,180,255,0.9)'); sparkle(c, pg.w * k, i * rowH + rowH / 2, 30, '#fff', t * 9); }
        }
      }
      c.restore(); c.restore();
      rrect(c, pg.x, pg.y, pg.w, pg.h, 12); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
      c.restore();
    }
    if (zoomOut > 0) {
      const img = A.writeFull;
      c.save(); c.globalAlpha = zoomOut;
      const z = lerp(1.9, 1.0, zoomOut) * (1 + (t - outT) * 0.015);
      const cw = img.width / z, ch = cw * s.h / s.w;
      const fx = lerp(0.82, 0.5, zoomOut), fy = lerp(0.12, 0.0, zoomOut);
      c.drawImage(img, (img.width - cw) * fx, Math.max(0, (img.height - ch) * fy), cw, Math.min(ch, img.height), s.x, s.y, s.w, Math.min(s.h, img.height * s.w / cw));
      c.restore();
    }
  }, { scale: lerp(0.6, 1, pIn), tilt: lerp(0.2, 0, pIn) - 0.015 });
  chip(ctx, t, 6.05, 'SUPERKRAFT #1', 150);
  comicText(ctx, 'TEXT ➜ HANDSCHRIFT', W / 2, 238, { size: 70, fill: '#fff', lw: 12, shadow: 6, scale: pop(t, 6.3, 0.3), rot: -0.02 });
  const enter = easeOutBack(clamp((t - 5.95) / 0.5));
  const zap = t > zapT - 0.15 && t < revealEnd;
  const p = pencilTab(t, {
    ...(t > outT + 0.3 ? POSE.thumbs : POSE.pointL), x: lerp(1300, 950, enter), y: 1235 + Math.sin(t * 2.4) * 8, s: 0.55, rot: 0.14,
    glowL: zap, aura: zap ? 0.6 : 0.15, brow: t > outT + 0.3 ? 'happy' : 'hero', look: [-1, -0.4],
  });
  if (p.armL && p.armL.hand === 'point') p.armL = { ...p.armL, ang: Math.PI + 0.55 };
  if (zap) {
    const [hx, hy] = handPos(p, -1);
    const { pg } = S2; const rows = S2.rows;
    const i = Math.min(rows - 1, Math.floor(rp * rows)); const k = rp * rows - i;
    const tx = pg.x + pg.w * k, ty = pg.y + (i + 0.5) * pg.h / rows;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = 'rgba(140,190,255,0.9)'; ctx.lineWidth = 34 + Math.sin(t * 50) * 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.stroke();
    ctx.restore();
    glow(ctx, hx, hy, 90, 'rgba(255,255,255,0.9)');
  }
  drawPencil(ctx, p);
  sfx(ctx, t, wordT('s2_text', 8), 'ZACK!', 260, 1360, { size: 130, fill: C.yellow, rot: -0.12, dur: 0.9 });
}

// SCENE 3a: own handwriting (11.0 – 15.4)
function scene3a(ctx, t) {
  raysBg(ctx, t, '#ffcf3a', '#ffdd6b');
  const d0 = 11.45, d1 = 13.25;
  const nF = A.draw.length;
  const fi = clamp(Math.floor(inv(d0, d1, t) * (nF - 1) + 0.0001), 0, nF - 1);
  // crop of the real "Meine Schrift" screen around the pad
  const crop = { x: 0, y: 220, w: 1580, h: 1580 };
  let screenRect;
  tablet(ctx, (c, s) => {
    screenRect = s;
    const sc = s.w / crop.w;
    c.drawImage(A.draw[fi], crop.x, crop.y, crop.w, crop.h, s.x, s.y, s.w, crop.h * sc);
  });
  chip(ctx, t, 11.1, 'SUPERKRAFT #2', 205, C.blue);
  burst(ctx, t, wordT('s3_font', 4) - 0.05, ['SUPER', 'HANDSCHRIFT!'], { y: 520, size: 96, bg: C.red, dur: 1.7, rot: -0.04 });
  // pencil draws: tip follows the real recorded pen positions
  const tip = A.tips.tips[fi];
  const sc = screenRect.w / crop.w;
  const tipX = screenRect.x + (tip.x - crop.x) * sc, tipY = screenRect.y + (tip.y - crop.y) * sc;
  const drawing = t > d0 - 0.3 && t < d1 + 0.2;
  const s = 0.5, rot = 0.42;
  const L = (376 + 2) * s;
  let px = tipX + Math.sin(rot) * L, py = tipY - Math.cos(rot) * L;
  if (!drawing || !tip.down) { px = t < d0 ? lerp(1250, 760, easeOut(clamp((t - 11.0) / 0.45))) : px; }
  if (t > d1 + 0.2) { const k = easeInOut(clamp((t - d1 - 0.2) / 0.5)); px = lerp(px, 880, k); py = lerp(py, 1180, k); }
  const p = pencilTab(t, { ...(t > d1 + 0.4 ? POSE.thumbs : POSE.hero), x: px, y: py, s, rot: t > d1 + 0.2 ? lerp(rot, 0.12, clamp((t - d1 - 0.2) / 0.5)) : rot, tipGlow: drawing && tip.down ? 0.7 : 0, look: [-0.5, 0.8], brow: t > d1 + 0.4 ? 'happy' : 'hero' });
  drawPencil(ctx, p);
  // "saved in your account" chip
  const k = pop(t, wordT('s3_font', 7) - 0.1, 0.3);
  if (k > 0) {
    ctx.save(); ctx.translate(330, 1180); ctx.scale(k, k); ctx.rotate(-0.04);
    rrect(ctx, -230 + 7, -42 + 7, 460, 84, 42); ctx.fillStyle = INK; ctx.fill();
    rrect(ctx, -230, -42, 460, 84, 42); fillStroke(ctx, '#fff', 7);
    ctx.fillStyle = INK; ctx.font = '800 34px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('☁ im Konto gespeichert', 0, 2);
    ctx.restore();
  }
}

// SCENE 3b: full control (15.4 – 19.1)
const CTRL_T = () => [15.4, wordT('s3_ctrl', 0), wordT('s3_ctrl', 1), wordT('s3_ctrl', 2), wordT('s3_ctrl', 4), 17.45, wordT('s3_ctrl', 6)];
const CTRL_LABEL = ['', 'GRÖSSE', 'NEIGUNG', 'STIFT', 'PAPIER', 'PAPIERFARBE', 'SCHREIBSCHRIFT'];
function scene3b(ctx, t) {
  raysBg(ctx, t, '#ff7a45', '#ff9466');
  const T = CTRL_T();
  let n = 0; for (let i = 0; i < T.length; i++) if (t >= T[i]) n = i;
  const since = t - T[n];
  const bump = n > 0 ? 1 + 0.03 * Math.exp(-since * 10) * Math.sin(since * 40) : 1;
  tablet(ctx, (c, s) => {
    // real control (active state) on top
    const ci = A.ctrl[n];
    const cw = s.w - 120, chh = cw * ci.height / ci.width;
    const k = n > 0 ? easeOutBack(clamp(since / 0.25), 2) : 1;
    c.save(); c.translate(s.x + s.w / 2, s.y + 40 + chh / 2); c.scale(k, k);
    rrect(c, -cw / 2 - 20, -chh / 2 - 16, cw + 40, chh + 32, 18); c.fillStyle = '#fffdf6'; c.fill(); c.lineWidth = 4; c.strokeStyle = n > 0 ? C.blue : '#ccc'; c.stroke();
    c.drawImage(ci, -cw / 2, -chh / 2, cw, chh);
    c.restore();
    // real page result
    const pg = A.pages[n];
    const cropH = 600;
    const pw = s.w - 40, ph = pw * cropH / pg.width;
    const py = s.y + 40 + chh + 50;
    c.save(); c.translate(s.x + 20 + pw / 2, py + ph / 2); c.scale(bump, bump);
    c.drawImage(pg, 0, 0, pg.width, cropH, -pw / 2, -ph / 2, pw, ph);
    c.restore();
    if (n > 0 && since < 0.12) { c.fillStyle = `rgba(255,255,255,${0.7 * (1 - since / 0.12)})`; c.fillRect(s.x, py, s.w, ph); }
    rrect(c, s.x + 20, py, pw, ph, 10); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
  });
  chip(ctx, t, 15.45, 'SUPERKRAFT #3', 205, C.blue);
  // label sticker of the current change
  if (n > 0 && n < 6) comicText(ctx, CTRL_LABEL[n] + '!', 300, 1290, { size: 84, fill: '#fff', lw: 13, shadow: 7, rot: -0.08, scale: pop(t, T[n], 0.22) });
  burst(ctx, t, T[6] - 0.02, ['VOLLE', 'KONTROLLE!'], { y: 1235, size: 92, bg: C.blue, fill: C.yellow, dur: 1.25, rot: 0.04 });
  if (n > 0) sfx(ctx, t, T[n], 'KLICK!', 830, 560, { size: 62, fill: C.yellow, rot: 0.15, dur: 0.4 });
  const p = pencilTab(t, { ...POSE.pointL, x: 905, y: 1150 + Math.sin(t * 3) * 8, s: 0.5, rot: 0.1 + (n > 0 ? Math.exp(-since * 8) * 0.12 : 0), look: [-1, -0.6], glowL: n > 0 && since < 0.2 });
  drawPencil(ctx, p);
}

// SCENE 3c: mindmap (19.1 – 22.6)
function scene3c(ctx, t) {
  raysBg(ctx, t, '#22b07d', '#3cc795');
  const zapT = wordT('s3_mind', 3); // "zaubere"
  const rev = easeOut(clamp((t - zapT) / 0.7));
  tablet(ctx, (c, s) => {
    const mt = A.mindText;
    const iw = 300, ih = iw * mt.height / mt.width;
    c.drawImage(mt, s.x + 30, s.y + 26, iw, ih);
    rrect(c, s.x + 30, s.y + 26, iw, ih, 10); c.lineWidth = 3; c.strokeStyle = '#999'; c.stroke();
    c.fillStyle = C.blue; c.font = '120px Bangers'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('➜', s.x + iw + 150, s.y + 26 + ih / 2);
    c.font = '800 34px Inter'; c.fillStyle = '#5b6170';
    c.fillText('Stichpunkte', s.x + iw + 150, s.y + 26 + ih / 2 + 90);
    // result: real coloured mindmap (top part of the page), revealed from the centre
    const mp = A.mindPage;
    const crop = { x: 0, y: 0, w: 980, h: 330 };
    const pw = s.w - 30, ph = pw * crop.h / crop.w;
    const py = s.y + 26 + ih + 40;
    c.save();
    c.translate(s.x + 15, py);
    rrect(c, 0, 0, pw, ph, 10); c.fillStyle = '#fff'; c.fill();
    if (rev > 0) {
      const cx = pw * 0.505, cy = ph * (90 / 330);
      c.save(); c.beginPath(); c.arc(cx, cy, rev * pw * 1.05, 0, Math.PI * 2); c.clip();
      c.drawImage(mp, crop.x, crop.y, crop.w, crop.h, 0, 0, pw, ph);
      c.restore();
      if (rev < 1) for (let i = 0; i < 10; i++) { const a = i * 0.63 + t * 2; sparkle(c, cx + Math.cos(a) * rev * pw * 0.6, cy + Math.sin(a) * rev * ph * 0.8, 22, C.yellow, a); }
    }
    c.restore();
    rrect(c, s.x + 15, py, pw, ph, 10); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
  });
  chip(ctx, t, 19.15, 'SUPERKRAFT #4', 205, C.blue);
  burst(ctx, t, wordT('s3_mind', 5) - 0.05, ['MINDMAP-MODUS', 'AKTIVIERT!'], { y: 1250, size: 78, bg: C.red, fill: C.yellow, dur: 1.0, rot: -0.04 });
  // bonus cards: timeline + table (real exports)
  const cards = [[A.timelinePage, 'ZEITSTRAHL', 21.65, -0.08, 290, 1180], [A.tablePage, 'TABELLE', 21.95, 0.07, 790, 1230]];
  for (const [img, label, t0, rot, x, cy] of cards) {
    const k = easeOutBack(clamp((t - t0) / 0.3), 1.8);
    if (k <= 0) continue;
    ctx.save(); ctx.translate(x, cy); ctx.rotate(rot); ctx.scale(k, k);
    const w = 460, h = 290;
    const cr = coverRect(img, w, h, 0.5, 0);
    framedImage(ctx, img, -w / 2, -h / 2, w, h, { ...cr, r: 14, lw: 7, shadow: 10 });
    comicText(ctx, label, 0, h / 2 + 10, { size: 64, fill: C.yellow, lw: 11, shadow: 6 });
    ctx.restore();
  }
  const zap = t > zapT - 0.1 && t < zapT + 0.7;
  const p = pencilTab(t, { ...(zap ? POSE.cheer : POSE.pointL), x: 915, y: 1120 + Math.sin(t * 3) * 8, s: 0.5, rot: 0.08, aura: zap ? 0.8 : 0.15, glowL: zap, glowR: zap, look: [-1, 0.2], brow: zap ? 'happy' : 'hero' });
  if (t < 21.6) drawPencil(ctx, p);
  else { const k = easeIn(clamp((t - 21.6) / 0.4)); drawPencil(ctx, { ...p, ...POSE.fly, x: lerp(915, 1300, k), y: lerp(1120, 700, k), rot: lerp(0.08, 1.0, k), capeLift: k }); }
}

// SCENE 4a: export (22.6 – 27.95)
function scene4a(ctx, t) {
  raysBg(ctx, t, '#2b4acb', '#3657dd');
  const tBild = wordT('s4_export', 3), tPdf = wordT('s4_export', 4), tTap = wordT('s4_export', 6), tGn = wordT('s4_export', 8);
  const fileT = tGn + 0.15, openT = fileT + 0.55, eraseT = openT + 0.35, eraseEnd = eraseT + 0.85;
  // part 1: export bar + page in the tablet
  let barRect;
  const showOpen = t > openT;
  tablet(ctx, (c, s) => {
    if (!showOpen) {
      const eb = A.exportBar;
      const bw = s.w - 30, bh = bw * eb.height / eb.width;
      const by = s.y + 30;
      c.fillStyle = '#f4f2ec'; c.fillRect(s.x, s.y, s.w, s.h);
      c.drawImage(eb, s.x + 15, by, bw, bh);
      barRect = { x: s.x + 15, y: by, w: bw, h: bh };
      const pg = A.page01; const cropH = 760;
      const pw = s.w - 40, ph = pw * cropH / pg.width;
      c.drawImage(pg, 0, 0, pg.width, cropH, s.x + 20, by + bh + 30, pw, ph);
      rrect(c, s.x + 20, by + bh + 30, pw, ph, 10); c.lineWidth = 3; c.strokeStyle = '#999'; c.stroke();
      // button highlights (real button positions in export_bar.png, 984 px wide)
      const btn = { bild: [122, 243], pdf: [502, 627], gn: [644, 982] };
      const hl = (rng, t0, col) => {
        const k = fade(t, t0 - 0.05, t0 + 0.05, t0 + 0.45, t0 + 0.6);
        if (k <= 0) return;
        const x0 = barRect.x + rng[0] / 984 * bw, x1 = barRect.x + rng[1] / 984 * bw;
        c.save(); c.globalAlpha = k; rrect(c, x0 - 6, barRect.y - 6, x1 - x0 + 12, bh + 12, 18); c.lineWidth = 9; c.strokeStyle = col; c.stroke(); c.restore();
      };
      hl(btn.bild, tBild, C.red); hl(btn.pdf, tPdf, C.red);
      const g = clamp((t - tTap) / 0.15);
      if (g > 0) {
        const x0 = barRect.x + btn.gn[0] / 984 * bw, x1 = barRect.x + btn.gn[1] / 984 * bw;
        c.save(); rrect(c, x0 - 8, barRect.y - 8, x1 - x0 + 16, bh + 16, 20); c.lineWidth = 11; c.strokeStyle = C.yellow; c.stroke();
        glow(c, (x0 + x1) / 2, barRect.y + bh / 2, 240, `rgba(255,220,80,${0.6 * g})`); c.restore();
      }
      c.font = '600 24px Inter'; c.fillStyle = '#5b6170'; c.textAlign = 'center';
      c.fillText('GoodNotes-Export: neu & experimentell', s.x + s.w / 2, s.y + s.h - 26);
    } else {
      // the exported page, opened (real PNG export of the app)
      const eb = A.exportBild;
      c.fillStyle = '#fff'; c.fillRect(s.x, s.y, s.w, s.h);
      const zk = easeInOut(clamp((t - openT) / 0.4));
      const sc = lerp(s.w / eb.width, s.w / 1000, zk);
      const ox = s.x - lerp(0, 660, zk) * sc, oy = s.y - lerp(60, 100, zk) * sc;
      c.drawImage(eb, 0, 0, eb.width, eb.height, ox, oy, eb.width * sc, eb.height * sc);
      // eraser: copy an empty band with the same line phase over the word "Gleichneit"
      const er = { x0: 1268, x1: 1612, y0: 296, y1: 394 };
      const ek = clamp((t - eraseT) / (eraseEnd - eraseT));
      if (ek > 0) {
        const xe = lerp(er.x0, er.x1, ek);
        c.drawImage(eb, er.x0, er.y0 + 240, xe - er.x0, er.y1 - er.y0, ox + er.x0 * sc, oy + er.y0 * sc, (xe - er.x0) * sc, (er.y1 - er.y0) * sc);
        const ex = ox + xe * sc, ey = oy + (er.y0 + er.y1) / 2 * sc;
        if (ek < 1) eraser(c, ex, ey - 10, t);
        for (let i = 0; i < 6; i++) { const r = rng(i * 13 + Math.floor(t * 30)); c.fillStyle = '#f2a0b0'; c.beginPath(); c.arc(ex - r() * 50, ey + 30 + r() * 40, 4 + r() * 4, 0, Math.PI * 2); c.fill(); }
      }
      c.font = '600 24px Inter'; c.fillStyle = '#5b6170'; c.textAlign = 'center';
      c.fillText('jeder Strich einzeln radierbar', s.x + s.w / 2, s.y + s.h - 26);
    }
  }, { url: !showOpen });
  chip(ctx, t, 22.7, 'LETZTE SUPERKRAFT', 205, C.red);
  sfx(ctx, t, tTap, 'KLICK!', 760, 330, { size: 80, fill: C.yellow, rot: 0.12, dur: 0.6 });
  // file card flies out and opens
  if (t > fileT && t < openT + 0.1) {
    const k = clamp((t - fileT) / (openT - fileT));
    const x = lerp(760, W / 2, easeInOut(k)), y = lerp(420, 800, easeInOut(k)) - Math.sin(k * Math.PI) * 160;
    const sc = lerp(0.5, 2.6, easeIn(k));
    ctx.save(); ctx.translate(x, y); ctx.rotate(lerp(0.3, 0, k) + Math.sin(k * 12) * 0.05); ctx.scale(sc, sc);
    ctx.globalAlpha = k > 0.9 ? 1 - (k - 0.9) / 0.1 : 1;
    fileIcon(ctx);
    ctx.restore();
  }
  if (showOpen) {
    comicText(ctx, 'RADIERBAR!', W / 2, 1300, { size: 112, fill: C.yellow, lw: 15, shadow: 8, rot: -0.05, scale: pop(t, eraseT + 0.2, 0.3) });
    sfx(ctx, t, eraseT + 0.1, 'RATZ!', 860, 520, { size: 84, fill: '#ff8fa8', rot: 0.18, dur: 0.8 });
  }
  // pencil: points at the buttons, taps GoodNotes
  const tapK = easeInOut(clamp((t - (tTap - 0.4)) / 0.35));
  const back = easeInOut(clamp((t - (tTap + 0.35)) / 0.4));
  let x = 905, y = 1120, rot = 0.1, pose = POSE.pointL;
  x = lerp(x, 880, tapK); y = lerp(y, 640, tapK);
  if (back > 0) { x = lerp(880, 930, back); y = lerp(640, 1150, back); }
  if (showOpen) pose = POSE.cheer;
  const p = pencilTab(t, { ...pose, armL: pose === POSE.pointL ? { ...pose.armL, ang: lerp(Math.PI + 0.12, Math.PI + 0.75, tapK * (1 - back)) } : pose.armL, x, y: y + Math.sin(t * 3) * 6, s: 0.48, rot, look: [-1, -0.5], brow: showOpen ? 'happy' : 'hero', glowL: Math.abs(t - tTap) < 0.15 });
  drawPencil(ctx, p);
}

function eraser(c, x, y, t) {
  c.save(); c.translate(x, y); c.rotate(-0.5 + Math.sin(t * 30) * 0.08);
  rrect(c, -40, -70, 80, 140, 14); fillStroke(c, '#ff9fb2', 6);
  c.beginPath(); c.rect(-40, -70, 80, 50); fillStroke(c, C.blue, 6);
  c.restore();
}

function fileIcon(ctx) {
  ctx.beginPath(); ctx.moveTo(-70, -95); ctx.lineTo(40, -95); ctx.lineTo(80, -55); ctx.lineTo(80, 95); ctx.lineTo(-70, 95); ctx.closePath();
  ctx.save(); ctx.translate(8, 8); ctx.fillStyle = INK; ctx.fill(); ctx.restore();
  fillStroke(ctx, '#fff', 6);
  ctx.beginPath(); ctx.moveTo(40, -95); ctx.lineTo(40, -55); ctx.lineTo(80, -55); fillStroke(ctx, '#dfe5f0', 5);
  ctx.strokeStyle = C.blue; ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-50, -40 + i * 22); ctx.bezierCurveTo(-20, -50 + i * 22, 10, -30 + i * 22, 50 - i * 12, -40 + i * 22); ctx.stroke(); }
  rrect(ctx, -62, 48, 134, 34, 8); ctx.fillStyle = C.blue; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 20px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('.goodnotes', 5, 66);
}

// SCENE 4b: back in the room – notes ready (27.95 – 31.3)
function scene4b(ctx, t) {
  ctx.save(); ctx.translate(0, DY);
  drawRoom(ctx, t, 1);
  glow(ctx, 540, 700, 700, 'rgba(255,255,255,0.35)');
  paperTower(ctx, 170, 1150, 200, 8, 3, 0.2);
  const wow = wordT('s4_wow', 0);
  const happy = t > 28.0;
  drawStudent(ctx, {
    x: 420, y: 740, s: 1.0, expr: 'happy', mouth: mouthAt('S', t), tilt: Math.sin(t * 2) * 0.03,
    sparkleEyes: t > wow - 0.1 ? 1 : 0, armsUp: easeOutBack(clamp((t - (wow - 0.15)) / 0.3)),
  });
  drawDesk(ctx, 1);
  deskTablet(ctx, 420, 1200, 0.6, t, 'done');
  ctx.restore();
  // real exported page floating as a "done" card
  const k = easeOutBack(clamp((t - 28.25) / 0.4), 1.6);
  if (k > 0) {
    ctx.save(); ctx.translate(330, 330); ctx.rotate(-0.08); ctx.scale(k, k);
    const eb = A.exportBild; const w = 460, h = 330;
    framedImage(ctx, eb, -w / 2, -h / 2, w, h, { sx: 0, sy: 80, sw: eb.width, sh: eb.width * h / w, r: 12, lw: 7, shadow: 10 });
    ctx.restore();
    comicText(ctx, 'FERTIG!', 360, 540, { size: 92, fill: '#3ad18b', lw: 13, shadow: 7, rot: -0.12, scale: pop(t, 28.45, 0.3) });
  }
  const p = pencilTab(t, { ...(t > 29.3 ? POSE.thumbs : POSE.wave), x: 850, y: DESK - 378 * 0.74 - 30 + Math.sin(t * 2.6) * 8, s: 0.74, rot: -0.04, brow: 'happy', smile: 1, look: [-0.9, 0.1], aura: 0.2, wind: -0.2 });
  drawPencil(ctx, p);
  burst(ctx, t, wow - 0.03, ['KRASS!'], { x: 700, y: 730, size: 120, bg: C.yellow, fill: '#fff', dur: 1.0, rot: 0.06 });
}

// SCENE 5: superhero finale (31.3 – 38.0)
function scene5(ctx, t) {
  const tt = t - 31.3;
  raysBg(ctx, t, C.blueDark, C.blue, W / 2, 900, 0.08);
  speedLines(ctx, W / 2, 900, t, { n: 60, color: 'rgba(255,255,255,0.35)', inner: 520, spin: 0.02 });
  glow(ctx, W / 2, 900, 700, 'rgba(255,220,90,0.35)');
  // the real website behind the hero
  const wk = easeOutBack(clamp((tt - 0.1) / 0.5), 1.4);
  if (wk > 0) {
    ctx.save(); ctx.translate(W / 2 - 55, 830); ctx.rotate(-0.07); ctx.scale(wk, wk);
    const img = A.writeFull; const w = 880, h = 606;
    framedImage(ctx, img, -w / 2, -h / 2, w, h, { sx: 0, sy: 0, sw: img.width, sh: img.width * h / w, r: 26, lw: 9, shadow: 16 });
    ctx.restore();
  }
  // pencil flies in to centre
  const fk = easeOutBack(clamp((tt - 0.05) / 0.55), 1.2);
  const flying = tt < 0.5;
  const pose = t > wordT('s5_cta', 4) - 0.1 ? POSE.pointL : t > 32.5 ? POSE.cheer : POSE.hero;
  const p = {
    ...pose, capePhase: t, blink: blinkAt(t, 3), mouth: mouthAt('P', t), smile: 1, brow: 'happy', look: [0, 0.1],
    x: lerp(-300, 912, fk), y: lerp(1500, 800, fk) + Math.sin(t * 2.4) * 10, s: 0.7, rot: flying ? lerp(0.9, 0, fk) : Math.sin(t * 1.7) * 0.03,
    capeLift: flying ? 1 - fk : 0, wind: 0.1, aura: 0.9, emblemGlow: 0.5 + 0.5 * Math.sin(t * 5), tailDir: 1,
  };
  if (pose === POSE.pointL) p.armL = { ang: Math.PI * 0.62, len: 175, bend: -0.1, hand: 'point' };
  drawPencil(ctx, p);
  // claim
  const t1 = wordT('s5_claim', 0) - 0.04, t2 = wordT('s5_claim', 2) - 0.04;
  comicText(ctx, 'DEIN TEXT.', W / 2, 250, { size: 140, fill: '#fff', lw: 18, shadow: 10, rot: -0.05, scale: pop(t, t1, 0.3) });
  comicText(ctx, 'DEINE HANDSCHRIFT.', W / 2, 400, { size: 124, fill: C.yellow, lw: 17, shadow: 10, rot: -0.05, scale: pop(t, t2, 0.3), gradient: [[0, '#fff27a'], [1, C.yellowDeep]] });
  // domain banner
  const dk = pop(t, 33.55, 0.35);
  if (dk > 0) {
    ctx.save(); ctx.translate(W / 2, 1265); ctx.rotate(-0.03); ctx.scale(dk, dk);
    rrect(ctx, -440 + 10, -66 + 10, 880, 132, 66); ctx.fillStyle = INK; ctx.fill();
    rrect(ctx, -440, -66, 880, 132, 66); fillStroke(ctx, '#fff', 9);
    ctx.fillStyle = C.blue; ctx.font = '900 70px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('deinehandschrift.com', 0, 4);
    ctx.restore();
    const shine = clamp((t - 33.9) / 0.6);
    if (shine > 0 && shine < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(ctx, lerp(120, 960, shine), 1265, 120, 'rgba(255,255,255,0.6)'); ctx.restore(); }
  }
  // CTA
  const ck = pop(t, wordT('s5_cta', 4) - 0.05, 0.3);
  if (ck > 0) {
    comicText(ctx, 'LINK IN BIO!', W / 2, 1110, { size: 96, fill: C.yellow, lw: 14, shadow: 8, rot: 0.03, scale: ck * (1 + 0.03 * Math.sin(t * 8)) });
  }
  const sk = pop(t, 34.0, 0.3);
  if (sk > 0) {
    ctx.save(); ctx.globalAlpha = clamp(sk);
    ctx.font = '700 30px Inter'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText('kostenlos · im Browser · mit deiner eigenen Schrift', W / 2, 1365);
    ctx.font = '500 22px Inter'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('Nicht verbunden mit Apple oder GoodNotes.', W / 2, 1405);
    ctx.restore();
  }
}

// ---------------- subtitles (TikTok style: short word groups, one row) ----------------
let CHUNKS = null;
function buildChunks(ctx) {
  CHUNKS = [];
  ctx.font = '900 62px Inter';
  const space = 26;
  for (const line of VO.lines) {
    let cur = [], wsum = 0;
    const flush = () => { if (cur.length) CHUNKS.push({ line, words: cur }); cur = []; wsum = 0; };
    line.words.forEach((w, i) => {
      const ww = ctx.measureText(w.w).width;
      if (cur.length && (wsum + ww > 880 || cur.length >= 4)) flush();
      cur.push({ ...w, ww }); wsum += ww + space;
      if (/[.!?:]$/.test(w.w) || (/,$/.test(w.w) && wsum > 380)) flush();
    });
    flush();
  }
  CHUNKS.forEach((c, i) => {
    c.t0 = c.words[0].t0 - 0.06;
    const next = CHUNKS[i + 1];
    c.t1 = next && next.line === c.line ? next.words[0].t0 - 0.06 : c.line.end + 0.25;
  });
}
function subtitles(ctx, t) {
  if (!CHUNKS) buildChunks(ctx);
  const ch = CHUNKS.find((c) => t >= c.t0 && t < c.t1);
  if (!ch) return;
  const y = 1490;
  ctx.save();
  ctx.font = '900 62px Inter';
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.textAlign = 'center';
  const space = 26;
  const total = ch.words.reduce((a, w) => a + w.ww, 0) + space * (ch.words.length - 1);
  const k = easeOutBack(clamp((t - ch.t0) / 0.14), 2);
  ctx.translate(W / 2, y); ctx.scale(lerp(0.85, 1, k), lerp(0.85, 1, k)); ctx.translate(-W / 2, -y);
  let x = W / 2 - total / 2;
  for (const w of ch.words) {
    const cur = t >= w.t0 - 0.03;
    const sc = cur ? 1 + 0.04 * Math.exp(-(t - w.t0) * 14) : 1;
    ctx.save();
    ctx.translate(x + w.ww / 2, y); ctx.scale(sc, sc);
    ctx.lineWidth = 16; ctx.strokeStyle = INK; ctx.strokeText(w.w, 0, 0);
    const isLast = ch.words.filter((q) => t >= q.t0 - 0.03).pop() === w;
    ctx.fillStyle = isLast ? C.yellow : '#fff';
    ctx.fillText(w.w, 0, 0);
    ctx.restore();
    x += w.ww + space;
  }
  ctx.restore();
}

// ---------------- timeline ----------------
const SCENES = [
  [0, 5.95, scene1], [5.95, 11.0, scene2], [11.0, 15.4, scene3a], [15.4, 19.1, scene3b], [19.1, 22.6, scene3c], [22.6, 27.95, scene4a], [27.95, 31.3, scene4b], [31.3, 99, scene5],
];
const TRANS = { // start of scene index -> [duration, kind]
  1: [0.32, 'slash'], 2: [0.18, 'flash'], 3: [0.18, 'flash'], 4: [0.18, 'flash'], 5: [0.18, 'flash'], 6: [0.34, 'slash'], 7: [0.32, 'slash'],
};

export function renderFrame(ctx, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  let i = SCENES.findIndex(([a, b]) => t >= a && t < b);
  if (i < 0) i = SCENES.length - 1;
  const [a, , fn] = SCENES[i];
  const tr = TRANS[i];
  if (tr && t < a + tr[0] && i > 0) {
    const p = (t - a) / tr[0];
    if (tr[1] === 'slash') {
      SCENES[i - 1][2](ctx, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      slashWipe(ctx, p, () => fn(ctx, t), i === 7 ? C.yellow : '#fff');
    } else {
      fn(ctx, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(0, 0, W, H);
    }
  } else fn(ctx, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  subtitles(ctx, t);
  // subtle film grain/halftone unifier
  ctx.fillStyle = halftone(ctx, 'rgba(0,0,0,0.035)', 6, 1);
  ctx.fillRect(0, 0, W, H);
}
