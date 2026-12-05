// THE EPIC PENCIL – single source of truth for the hero's look.
// Every scene calls drawPencil(); geometry, colours and proportions never change.
import { INK, C, clamp, lerp, fillStroke, glow, sparkle } from './lib.js';

const R = 62;             // body radius
const TOP = -330;         // top of body (below the dome)
const CONE = 200;         // start of the tip cone
const NIB0 = 340, NIB1 = 376;
const LW = 9;             // outline width

export const PENCIL = { R, TOP, CONE, NIB1, tipY: NIB1, height: NIB1 - TOP + 32 };

const BODY_LIGHT = '#ffffff';
const BODY_MID = '#f3f5f9';
const BODY_SHADE = '#d4dbe6';
const BODY_DEEP = '#b4bfcf';

// arm: { ang, len, bend, hand: 'fist'|'point'|'open'|'thumb', handRot }
function arm(ctx, side, a, glowing) {
  const sx = side * (R - 6), sy = -58;
  const len = a.len ?? 150;
  const ex = sx + Math.cos(a.ang) * len, ey = sy + Math.sin(a.ang) * len;
  const bend = (a.bend ?? 0.25) * len * side;
  const mx = (sx + ex) / 2 - Math.sin(a.ang) * bend, my = (sy + ey) / 2 + Math.cos(a.ang) * bend;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = 15;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
  const ta = Math.atan2(ey - my, ex - mx) + (a.handRot ?? 0);
  hand(ctx, ex, ey, ta, a.hand || 'fist', side, glowing);
  return [ex, ey];
}

function hand(ctx, x, y, ang, kind, side, glowing) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const glove = '#ffffff';
  const lw = 7;
  // cuff
  ctx.beginPath(); ctx.ellipse(-4, 0, 9, 17, 0, 0, Math.PI * 2); fillStroke(ctx, '#e9edf3', lw);
  if (kind === 'point') {
    ctx.beginPath(); ctx.roundRect(14, -10, 56, 20, 10); fillStroke(ctx, glove, lw);
    ctx.beginPath(); ctx.arc(18, 3, 24, 0, Math.PI * 2); fillStroke(ctx, glove, lw);
    ctx.beginPath(); ctx.moveTo(10, 14 * side); ctx.quadraticCurveTo(22, 22 * side, 32, 14 * side); ctx.lineWidth = 5; ctx.stroke();
  } else if (kind === 'open') {
    for (let i = 0; i < 4; i++) {
      const fa = (-0.75 + i * 0.5) * side * -1;
      ctx.save(); ctx.rotate(fa);
      ctx.beginPath(); ctx.roundRect(18, -8, 40, 16, 8); fillStroke(ctx, glove, lw);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(16, 0, 25, 0, Math.PI * 2); fillStroke(ctx, glove, lw);
    ctx.save(); ctx.rotate(-1.4 * side);
    ctx.beginPath(); ctx.roundRect(14, -8, 32, 16, 8); fillStroke(ctx, glove, lw);
    ctx.restore();
  } else if (kind === 'thumb') {
    ctx.beginPath(); ctx.arc(18, 0, 25, 0, Math.PI * 2); fillStroke(ctx, glove, lw);
    ctx.save(); ctx.translate(18, 0); ctx.rotate(-Math.PI / 2 * side);
    ctx.beginPath(); ctx.roundRect(8, -9, 44, 18, 9); fillStroke(ctx, glove, lw);
    ctx.restore();
    ctx.lineWidth = 5;
    for (const k of [-8, 2, 12]) { ctx.beginPath(); ctx.moveTo(30, k * side); ctx.lineTo(38, k * side); ctx.stroke(); }
  } else { // fist
    ctx.beginPath(); ctx.arc(18, 0, 26, 0, Math.PI * 2); fillStroke(ctx, glove, lw);
    ctx.lineWidth = 5;
    for (const k of [-10, 0, 10]) { ctx.beginPath(); ctx.moveTo(32, k); ctx.lineTo(42, k); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(8, -14 * side); ctx.quadraticCurveTo(24, -20 * side, 30, -8 * side); ctx.stroke();
  }
  if (glowing) glow(ctx, 30, 0, 70, 'rgba(160,200,255,0.7)');
  ctx.restore();
}

function cape(ctx, o) {
  const ph = o.capePhase ?? 0;
  const wind = o.wind ?? 0;          // -1..1 sideways push
  const lift = clamp(o.capeLift ?? 0); // 0..1 flight: cape streams back along the body (+y)
  const ax = R * 1.08, ay = -116;
  const len = 330 + lift * 260;
  const spread = lerp(2.4, 1.5, lift);
  const amp = 18 + lift * 26;
  const pts = [];
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = lerp(-R * spread, R * spread, u) + wind * 150 + Math.sin(ph * 5 + u * 6) * amp * (0.6 + lift);
    const y = ay + len + Math.sin(ph * 6 + u * 9) * amp - Math.abs(wind) * 40 * (u - 0.5) * Math.sign(wind);
    pts.push([x, y]);
  }
  const sideWave = Math.sin(ph * 6) * 14 * lift;
  ctx.beginPath();
  ctx.moveTo(-ax, ay);
  ctx.bezierCurveTo(-ax - 70 + wind * 40 + sideWave, ay + 90 + lift * 80, pts[0][0] - 20, pts[0][1] - 140, pts[0][0], pts[0][1]);
  for (let i = 1; i <= N; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i];
    ctx.quadraticCurveTo((px + x) / 2, (py + y) / 2 + 24, x, y);
  }
  ctx.bezierCurveTo(pts[N][0] + 20, pts[N][1] - 140, ax + 70 + wind * 40 - sideWave, ay + 90 + lift * 80, ax, ay);
  ctx.closePath();
  const g = ctx.createLinearGradient(-R * 3, 0, R * 3, 0);
  g.addColorStop(0, C.blueDark); g.addColorStop(0.45, C.blue); g.addColorStop(1, '#1d3399');
  fillStroke(ctx, g, LW);
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(10,20,70,0.55)'; ctx.lineWidth = 6;
  for (const u of [0.15, 0.35, 0.65, 0.85]) {
    const i = Math.round(u * N);
    ctx.beginPath(); ctx.moveTo(lerp(-ax, ax, u) * 1.2, ay + 70); ctx.quadraticCurveTo(pts[i][0] * 0.9, (ay + pts[i][1]) / 2, pts[i][0], pts[i][1] - 10); ctx.stroke();
  }
  ctx.restore();
}

function collar(ctx) {
  ctx.beginPath();
  ctx.moveTo(-R - 6, -128);
  ctx.quadraticCurveTo(0, -112, R + 6, -128);
  ctx.lineTo(R + 6, -104);
  ctx.quadraticCurveTo(0, -86, -R - 6, -104);
  ctx.closePath();
  const g = ctx.createLinearGradient(-R, 0, R, 0);
  g.addColorStop(0, '#3a5be0'); g.addColorStop(0.6, C.blue); g.addColorStop(1, C.blueDark);
  fillStroke(ctx, g, 7);
}

function maskTails(ctx, o) {
  const ph = o.capePhase ?? 0;
  const dir = o.tailDir ?? 1; // which side the tails blow to
  for (const k of [0, 1]) {
    ctx.beginPath();
    const y0 = -214 + k * 18;
    ctx.moveTo(dir * (R - 4), y0 - 10);
    const L = 120 + k * 30;
    const x1 = dir * (R + L * 0.5), y1 = y0 - 10 + Math.sin(ph * 7 + k) * 22;
    const x2 = dir * (R + L), y2 = y0 + 18 + k * 18 + Math.sin(ph * 7 + 1.5 + k) * 30;
    ctx.quadraticCurveTo(x1, y1, x2, y2);
    ctx.lineTo(x2 - dir * 10, y2 + 22);
    ctx.quadraticCurveTo(x1, y1 + 30, dir * (R - 4), y0 + 14);
    ctx.closePath();
    fillStroke(ctx, k ? C.blueDark : C.blue, 7);
  }
}

function bodyPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(-R, TOP);
  ctx.bezierCurveTo(-R, TOP - 30, R, TOP - 30, R, TOP);
  ctx.lineTo(R, CONE);
  ctx.bezierCurveTo(R, CONE + 60, 26, NIB0 - 30, 15, NIB0);
  ctx.lineTo(-15, NIB0);
  ctx.bezierCurveTo(-26, NIB0 - 30, -R, CONE + 60, -R, CONE);
  ctx.closePath();
}

function face(ctx, o) {
  const look = o.look || [0, 0];
  const blink = clamp(o.blink ?? 0);
  const brow = o.brow ?? 'hero';
  const mouth = clamp(o.mouth ?? 0);
  const smile = o.smile ?? 0.6;
  // mask band follows the cylinder (curved edges)
  ctx.beginPath();
  ctx.moveTo(-R + 1, -238);
  ctx.quadraticCurveTo(0, -226, R - 1, -238);
  ctx.lineTo(R - 1, -176);
  ctx.quadraticCurveTo(0, -160, -R + 1, -176);
  ctx.closePath();
  const mg = ctx.createLinearGradient(-R, 0, R, 0);
  mg.addColorStop(0, '#3a5be0'); mg.addColorStop(0.6, C.blue); mg.addColorStop(1, C.blueDark);
  fillStroke(ctx, mg, 7);
  // eyes
  for (const s of [-1, 1]) {
    const ex = s * 26, ey = -203;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ex, ey, 18, 22 * (1 - blink * 0.92), 0, 0, Math.PI * 2);
    fillStroke(ctx, '#fff', 5);
    if (blink < 0.7) {
      ctx.clip();
      ctx.beginPath(); ctx.arc(ex + look[0] * 7, ey + 3 + look[1] * 7, 10.5, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
      ctx.beginPath(); ctx.arc(ex + look[0] * 7 - 4, ey - 2 + look[1] * 7, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    }
    ctx.restore();
  }
  // brows
  ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = 10;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    if (brow === 'happy') { ctx.moveTo(s * 12, -252); ctx.quadraticCurveTo(s * 28, -266, s * 46, -254); }
    else if (brow === 'surprised') { ctx.moveTo(s * 12, -262); ctx.quadraticCurveTo(s * 28, -278, s * 46, -264); }
    else { ctx.moveTo(s * 10, -244); ctx.lineTo(s * 46, -258); } // hero: determined
    ctx.stroke();
  }
  // cheeks
  ctx.fillStyle = 'rgba(255,120,140,0.28)';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 42, -150, 12, 7, 0, 0, Math.PI * 2); ctx.fill(); }
  // mouth
  const mw = 24 + mouth * 6 + smile * 6;
  if (mouth < 0.08) {
    ctx.beginPath(); ctx.moveTo(-mw, -150 - smile * 4); ctx.quadraticCurveTo(0, -150 + 16 * smile, mw, -150 - smile * 4);
    ctx.lineWidth = 7; ctx.stroke();
  } else {
    const mh = 8 + mouth * 30;
    ctx.beginPath();
    ctx.moveTo(-mw, -152);
    ctx.quadraticCurveTo(0, -152 + 6 * smile - 4, mw, -152);
    ctx.quadraticCurveTo(mw * 0.9, -152 + mh, 0, -152 + mh + 4);
    ctx.quadraticCurveTo(-mw * 0.9, -152 + mh, -mw, -152);
    ctx.closePath();
    ctx.save();
    fillStroke(ctx, '#5b1022', 6);
    ctx.clip();
    ctx.beginPath(); ctx.ellipse(0, -152 + mh + 2, mw * 0.55, mh * 0.42, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff7a8a'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(-mw * 0.6, -153, mw * 1.2, 5);
    ctx.restore();
  }
}

function emblem(ctx, o) {
  const y = -40;
  const gl = o.emblemGlow ?? 0;
  if (gl > 0) glow(ctx, 0, y, 120 + gl * 60, `rgba(255,220,80,${0.6 * gl})`);
  ctx.beginPath(); ctx.arc(0, y, 34, 0, Math.PI * 2); fillStroke(ctx, C.blue, 7);
  ctx.beginPath(); ctx.arc(0, y, 26, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(6, -24 + y); ctx.lineTo(-12, 3 + y); ctx.lineTo(1, 3 + y); ctx.lineTo(-7, 24 + y); ctx.lineTo(13, -5 + y); ctx.lineTo(0, -5 + y);
  ctx.closePath();
  fillStroke(ctx, gl > 0.5 ? '#fff6c2' : C.yellow, 4);
}

// main entry
export function drawPencil(ctx, o = {}) {
  ctx.save();
  ctx.translate(o.x ?? 0, o.y ?? 0);
  ctx.rotate(o.rot ?? 0);
  const s = o.s ?? 1;
  ctx.scale(s * (o.sx ?? 1), s * (o.sy ?? 1));
  if ((o.aura ?? 0) > 0) {
    glow(ctx, 0, 0, 560, `rgba(120,170,255,${0.55 * o.aura})`);
    glow(ctx, 0, -60, 300, `rgba(255,255,255,${0.5 * o.aura})`);
  }
  if (o.cape !== false) cape(ctx, o);
  maskTails(ctx, o);
  const armsBehind = o.armsBehind;
  if (armsBehind) { if (o.armL) arm(ctx, -1, o.armL); if (o.armR) arm(ctx, 1, o.armR); }

  // body
  bodyPath(ctx);
  const g = ctx.createLinearGradient(-R, 0, R, 0);
  g.addColorStop(0, '#e4ecff'); g.addColorStop(0.12, BODY_LIGHT); g.addColorStop(0.5, BODY_MID); g.addColorStop(1, BODY_SHADE);
  ctx.fillStyle = g; ctx.fill();
  ctx.save();
  ctx.clip();
  // cel shadow side
  ctx.fillStyle = BODY_SHADE;
  ctx.beginPath(); ctx.moveTo(R * 0.42, TOP - 40); ctx.quadraticCurveTo(R * 0.36, 0, R * 0.42, NIB1); ctx.lineTo(R + 4, NIB1); ctx.lineTo(R + 4, TOP - 40); ctx.fill();
  ctx.fillStyle = BODY_DEEP;
  ctx.beginPath(); ctx.moveTo(R * 0.8, TOP - 40); ctx.lineTo(R * 0.78, NIB1); ctx.lineTo(R + 4, NIB1); ctx.lineTo(R + 4, TOP - 40); ctx.fill();
  // blue rim light on the left
  ctx.fillStyle = 'rgba(120,160,255,0.35)';
  ctx.fillRect(-R, TOP - 40, 9, NIB1 - TOP + 40);
  // specular highlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.roundRect(-R * 0.62, TOP + 10, 13, CONE - TOP - 40, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.roundRect(-R * 0.32, TOP + 30, 5, 120, 3); ctx.fill();
  // tip cone shading (slightly translucent matte tip)
  ctx.fillStyle = 'rgba(200,208,222,0.55)';
  ctx.beginPath(); ctx.moveTo(-R, CONE + 6); ctx.quadraticCurveTo(0, CONE + 22, R, CONE + 6); ctx.lineTo(R, NIB1); ctx.lineTo(-R, NIB1); ctx.fill();
  ctx.strokeStyle = 'rgba(16,19,26,0.35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-R, CONE + 4); ctx.quadraticCurveTo(0, CONE + 20, R, CONE + 4); ctx.stroke();
  // thin band near the top
  ctx.strokeStyle = 'rgba(16,19,26,0.28)'; ctx.lineWidth = 3;
  for (const yy of [TOP + 36, TOP + 46]) { ctx.beginPath(); ctx.moveTo(-R, yy); ctx.quadraticCurveTo(0, yy + 10, R, yy); ctx.stroke(); }
  ctx.restore();
  bodyPath(ctx);
  fillStroke(ctx, null, LW);
  // nib
  ctx.beginPath();
  ctx.moveTo(-15, NIB0); ctx.lineTo(15, NIB0); ctx.quadraticCurveTo(14, NIB1, 0, NIB1 + 2); ctx.quadraticCurveTo(-14, NIB1, -15, NIB0); ctx.closePath();
  fillStroke(ctx, '#868d99', 7);
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(-8, NIB0 + 5, 4, 18);
  if ((o.tipGlow ?? 0) > 0) {
    glow(ctx, 0, NIB1, 90 + 50 * o.tipGlow, `rgba(140,190,255,${0.9 * o.tipGlow})`);
    glow(ctx, 0, NIB1, 40, `rgba(255,255,255,${o.tipGlow})`);
    sparkle(ctx, 0, NIB1 + 4, 34 * o.tipGlow, '#fff', (o.capePhase ?? 0) * 3);
  }

  face(ctx, o);
  emblem(ctx, o);
  if (o.cape !== false) {
    collar(ctx);
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * R * 0.78, -108, 10, 0, Math.PI * 2); fillStroke(ctx, C.yellow, 5); }
  }
  if (!armsBehind) { if (o.armL) arm(ctx, -1, o.armL, o.glowL); if (o.armR) arm(ctx, 1, o.armR, o.glowR); }
  ctx.restore();
}

// world position of the nib for a given pose (for effects and drawing sync)
export function nibPos(o) {
  const s = o.s ?? 1, rot = o.rot ?? 0;
  const ly = (NIB1 + 2) * s * (o.sy ?? 1);
  return [(o.x ?? 0) - Math.sin(rot) * ly, (o.y ?? 0) + Math.cos(rot) * ly];
}
export function handPos(o, side) {
  const a = side < 0 ? o.armL : o.armR;
  const s = o.s ?? 1, rot = o.rot ?? 0;
  const len = a.len ?? 150;
  const lx = side * (R - 6) + Math.cos(a.ang) * (len + 40), ly = -58 + Math.sin(a.ang) * (len + 40);
  const X = lx * s * (o.sx ?? 1), Y = ly * s * (o.sy ?? 1);
  return [(o.x ?? 0) + X * Math.cos(rot) - Y * Math.sin(rot), (o.y ?? 0) + X * Math.sin(rot) + Y * Math.cos(rot)];
}

// standard poses
export const POSE = {
  hero: { armL: { ang: Math.PI * 0.62, len: 120, bend: -0.5, hand: 'fist' }, armR: { ang: -Math.PI * 0.32, len: 150, bend: 0.3, hand: 'fist' } },
  wave: { armL: { ang: Math.PI * 0.62, len: 120, bend: -0.5, hand: 'fist' }, armR: { ang: -Math.PI * 0.42, len: 150, bend: 0.2, hand: 'open' } },
  pointR: { armL: { ang: Math.PI * 0.62, len: 120, bend: -0.5, hand: 'fist' }, armR: { ang: -0.12, len: 175, bend: 0.12, hand: 'point' } },
  pointL: { armL: { ang: Math.PI + 0.12, len: 175, bend: -0.12, hand: 'point' }, armR: { ang: Math.PI * 0.38, len: 120, bend: 0.5, hand: 'fist' } },
  thumbs: { armL: { ang: Math.PI * 0.62, len: 120, bend: -0.5, hand: 'fist' }, armR: { ang: -0.6, len: 140, bend: 0.3, hand: 'thumb' } },
  fly: { armL: { ang: Math.PI * 0.75, len: 120, bend: -0.2, hand: 'fist' }, armR: { ang: -Math.PI * 0.5, len: 165, bend: 0.05, hand: 'fist' } },
  cheer: { armL: { ang: -Math.PI * 0.68, len: 150, bend: -0.2, hand: 'fist' }, armR: { ang: -Math.PI * 0.32, len: 150, bend: 0.2, hand: 'fist' } },
};
