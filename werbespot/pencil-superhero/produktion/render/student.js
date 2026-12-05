// The student + his room (same comic language as the pencil).
import { INK, C, W, H, clamp, lerp, rng, fillStroke, glow, halftone, rrect, sparkle } from './lib.js';

const SKIN = '#f6c9a2', SKIN_SH = '#e2a77e', HAIR = '#3b2a22', HAIR_HI = '#5a4234';
const HOOD = '#e4572e', HOOD_SH = '#b8401f', HOOD_HI = '#f07a52';

// o: { x, y, s, expr: 'annoyed'|'surprised'|'happy', mouth 0..1, tilt, look:[dx,dy], blink, sweat 0..1, sparkleEyes 0..1, armsUp 0..1 }
export function drawStudent(ctx, o) {
  const expr = o.expr || 'annoyed';
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(o.s ?? 1, o.s ?? 1);
  // torso (hoodie) – drawn first, head on top
  ctx.save();
  ctx.translate(0, 150);
  ctx.beginPath();
  ctx.moveTo(-70, -30);
  ctx.bezierCurveTo(-200, -10, -250, 90, -260, 420);
  ctx.lineTo(260, 420);
  ctx.bezierCurveTo(250, 90, 200, -10, 70, -30);
  ctx.closePath();
  const g = ctx.createLinearGradient(-260, 0, 260, 0);
  g.addColorStop(0, HOOD_HI); g.addColorStop(0.55, HOOD); g.addColorStop(1, HOOD_SH);
  fillStroke(ctx, g, 9);
  // hood collar
  ctx.beginPath(); ctx.moveTo(-120, -20); ctx.quadraticCurveTo(0, 90, 120, -20); ctx.quadraticCurveTo(150, 30, 100, 60); ctx.quadraticCurveTo(0, 130, -100, 60); ctx.quadraticCurveTo(-150, 30, -120, -20); ctx.closePath();
  fillStroke(ctx, HOOD_SH, 8);
  // strings
  ctx.strokeStyle = '#fff3e8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 28, 70); ctx.quadraticCurveTo(s * 34, 140, s * 26, 190); ctx.stroke(); }
  ctx.strokeStyle = INK; ctx.lineWidth = 3;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 28 - 4, 70); ctx.quadraticCurveTo(s * 34 - 4, 140, s * 26 - 4, 190); ctx.stroke(); }
  // pocket hint
  ctx.strokeStyle = 'rgba(16,19,26,0.4)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-120, 330); ctx.quadraticCurveTo(0, 300, 120, 330); ctx.stroke();
  ctx.restore();
  // arms
  const up = clamp(o.armsUp ?? 0);
  for (const s of [-1, 1]) {
    ctx.save();
    const sx = s * 200, sy = 230;
    const hx = s * lerp(150, 250, up), hy = lerp(470, 60, up);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(s * 270, lerp(400, 200, up), hx, hy);
    ctx.lineWidth = 78; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.stroke();
    ctx.lineWidth = 62; ctx.strokeStyle = s < 0 ? HOOD : HOOD_SH; ctx.stroke();
    ctx.beginPath(); ctx.arc(hx, hy + (up > 0.5 ? -30 : 20), 38, 0, Math.PI * 2); fillStroke(ctx, SKIN, 8);
    ctx.restore();
  }
  // neck
  ctx.beginPath(); ctx.roundRect(-40, 90, 80, 80, 20); fillStroke(ctx, SKIN_SH, 8);
  // head
  ctx.save();
  ctx.rotate(o.tilt ?? 0);
  // ears
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 118, 10, 22, 32, 0, 0, Math.PI * 2); fillStroke(ctx, s > 0 ? SKIN_SH : SKIN, 8); }
  ctx.beginPath();
  ctx.moveTo(-112, -60);
  ctx.bezierCurveTo(-118, 60, -80, 128, 0, 132);
  ctx.bezierCurveTo(80, 128, 118, 60, 112, -60);
  ctx.bezierCurveTo(100, -150, -100, -150, -112, -60);
  ctx.closePath();
  const hg = ctx.createLinearGradient(-112, 0, 112, 0);
  hg.addColorStop(0, '#fbd8b8'); hg.addColorStop(0.6, SKIN); hg.addColorStop(1, SKIN_SH);
  fillStroke(ctx, hg, 9);
  // hair
  ctx.beginPath();
  ctx.moveTo(-122, -20);
  ctx.bezierCurveTo(-140, -110, -110, -170, -60, -178);
  ctx.lineTo(-40, -210); ctx.lineTo(-10, -180); ctx.lineTo(20, -220); ctx.lineTo(40, -178); ctx.lineTo(80, -200); ctx.lineTo(82, -165);
  ctx.bezierCurveTo(130, -150, 140, -80, 122, -20);
  ctx.bezierCurveTo(110, -70, 80, -80, 60, -70);
  ctx.lineTo(40, -95); ctx.lineTo(20, -66); ctx.lineTo(-10, -100); ctx.lineTo(-30, -64); ctx.lineTo(-60, -92); ctx.lineTo(-80, -60);
  ctx.bezierCurveTo(-100, -60, -115, -40, -122, -20);
  ctx.closePath();
  fillStroke(ctx, HAIR, 9);
  ctx.strokeStyle = HAIR_HI; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-70, -150); ctx.quadraticCurveTo(-40, -165, -10, -150); ctx.stroke();
  // eyes
  const look = o.look || [0, 0];
  const blink = clamp(o.blink ?? 0);
  for (const s of [-1, 1]) {
    const ex = s * 46, ey = 0;
    if (expr === 'happy' && !(o.sparkleEyes > 0)) {
      ctx.beginPath(); ctx.moveTo(ex - 24, ey + 8); ctx.quadraticCurveTo(ex, ey - 22, ex + 24, ey + 8);
      ctx.lineWidth = 9; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.stroke();
      continue;
    }
    const ry = expr === 'surprised' ? 34 : 29;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ex, ey, expr === 'surprised' ? 28 : 25, ry * (1 - blink * 0.9), 0, 0, Math.PI * 2);
    fillStroke(ctx, '#fff', 6);
    ctx.clip();
    const pr = expr === 'surprised' ? 9 : 13;
    ctx.beginPath(); ctx.arc(ex + look[0] * 8, ey + 4 + look[1] * 8, pr, 0, Math.PI * 2); ctx.fillStyle = '#3a2516'; ctx.fill();
    ctx.beginPath(); ctx.arc(ex + look[0] * 8, ey + 4 + look[1] * 8, pr * 0.55, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
    ctx.beginPath(); ctx.arc(ex + look[0] * 8 - 4, ey - 1 + look[1] * 8, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    if (expr === 'annoyed') { // heavy lids
      ctx.fillStyle = SKIN_SH; ctx.fillRect(ex - 40, ey - 50, 80, 44);
      ctx.beginPath(); ctx.moveTo(ex - 30, ey - 6); ctx.lineTo(ex + 30, ey - 6); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(ex, ey, expr === 'surprised' ? 28 : 25, ry * (1 - blink * 0.9), 0, 0, Math.PI * 2);
    ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke();
    if (o.sparkleEyes > 0) sparkle(ctx, ex - 8, ey - 6, 14 * o.sparkleEyes, '#fff', 0.3);
  }
  // brows
  ctx.strokeStyle = INK; ctx.lineWidth = 11; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    if (expr === 'annoyed') { ctx.moveTo(s * 20, -42); ctx.lineTo(s * 72, -36); }
    else if (expr === 'surprised') { ctx.moveTo(s * 20, -60); ctx.quadraticCurveTo(s * 46, -78, s * 74, -60); }
    else { ctx.moveTo(s * 20, -52); ctx.quadraticCurveTo(s * 46, -66, s * 74, -50); }
    ctx.stroke();
  }
  // nose
  ctx.beginPath(); ctx.moveTo(-6, 34); ctx.quadraticCurveTo(10, 46, -2, 56); ctx.lineWidth = 6; ctx.stroke();
  // mouth
  const m = clamp(o.mouth ?? 0);
  ctx.lineWidth = 7;
  if (expr === 'surprised') {
    ctx.beginPath(); ctx.ellipse(0, 88, 16 + m * 4, 20 + m * 6, 0, 0, Math.PI * 2); fillStroke(ctx, '#5b1022', 7);
  } else if (expr === 'happy') {
    const h = 26 + m * 18;
    ctx.beginPath(); ctx.moveTo(-46, 76); ctx.quadraticCurveTo(0, 84, 46, 76); ctx.quadraticCurveTo(36, 76 + h, 0, 80 + h); ctx.quadraticCurveTo(-36, 76 + h, -46, 76); ctx.closePath();
    ctx.save(); fillStroke(ctx, '#5b1022', 7); ctx.clip();
    ctx.fillStyle = '#fff'; ctx.fillRect(-46, 74, 92, 12);
    ctx.beginPath(); ctx.ellipse(0, 80 + h, 24, 14, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff7a8a'; ctx.fill();
    ctx.restore();
  } else if (m > 0.08) {
    const h = 10 + m * 26;
    ctx.beginPath(); ctx.moveTo(-34, 86); ctx.quadraticCurveTo(0, 74, 34, 86); ctx.quadraticCurveTo(26, 86 + h, 0, 88 + h); ctx.quadraticCurveTo(-26, 86 + h, -34, 86); ctx.closePath();
    fillStroke(ctx, '#5b1022', 7);
  } else {
    ctx.beginPath(); ctx.moveTo(-30, 92); ctx.quadraticCurveTo(-10, 82, 4, 88); ctx.quadraticCurveTo(18, 94, 30, 86); ctx.stroke();
  }
  // sweat drop
  if ((o.sweat ?? 0) > 0) {
    ctx.save(); ctx.globalAlpha = clamp(o.sweat);
    ctx.translate(112, -70 + (1 - o.sweat) * -20);
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(22, 4, 0, 16); ctx.quadraticCurveTo(-22, 4, 0, -30); ctx.closePath();
    fillStroke(ctx, '#8fd3ff', 6);
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

// paper sheet (with ruled lines)
export function sheet(ctx, x, y, w, h, rot, tone = '#fffdf7') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); fillStroke(ctx, tone, 5);
  ctx.strokeStyle = 'rgba(80,110,170,0.45)'; ctx.lineWidth = 2;
  for (let yy = -h / 2 + 16; yy < h / 2 - 6; yy += 12) { ctx.beginPath(); ctx.moveTo(-w / 2 + 8, yy); ctx.lineTo(w / 2 - 8, yy); ctx.stroke(); }
  ctx.restore();
}

export function paperTower(ctx, x, yBottom, w, n, seed, tilt = 0) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const y = yBottom - i * 11;
    const off = Math.sin(i * 0.7 + seed) * 10 + (r() - 0.5) * 10 + tilt * i;
    ctx.save(); ctx.translate(x + off, y); ctx.rotate((r() - 0.5) * 0.06);
    ctx.beginPath(); ctx.rect(-w / 2, -10, w, 14); fillStroke(ctx, i % 5 === 0 ? '#fff6e0' : '#fffdf7', 4);
    ctx.restore();
  }
  // top sheet with writing
  const topY = yBottom - n * 11;
  sheet(ctx, x + Math.sin(n * 0.7 + seed) * 10 + tilt * n, topY - 2, w + 10, 26, 0.02);
}

// the room; light: 0 = night, 1 = bright daylight; flash glow handled by scenes
export function drawRoom(ctx, t, light = 0, cam = { x: 0, y: 0, z: 1 }) {
  ctx.save();
  // wall
  const g = ctx.createLinearGradient(0, -300, 0, H);
  g.addColorStop(0, light > 0.5 ? '#ffe2b8' : '#18214d');
  g.addColorStop(1, light > 0.5 ? '#f6c98f' : '#0b1028');
  ctx.fillStyle = g; ctx.fillRect(0, -600, W, H + 1200);
  ctx.fillStyle = halftone(ctx, light > 0.5 ? 'rgba(200,120,40,0.16)' : 'rgba(120,150,255,0.10)', 22, 4);
  ctx.fillRect(0, -600, W, H + 1200);
  // window
  ctx.save();
  ctx.translate(150, 260);
  ctx.beginPath(); ctx.rect(-110, -150, 260, 300); fillStroke(ctx, light > 0.5 ? '#8fd0ff' : '#0a1640', 10);
  if (light > 0.5) {
    ctx.beginPath(); ctx.arc(60, -60, 46, 0, Math.PI * 2); fillStroke(ctx, C.yellow, 6);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-30, 60, 60, 22, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(70, -70, 34, 0, Math.PI * 2); fillStroke(ctx, '#fff3c4', 6);
    ctx.beginPath(); ctx.arc(84, -80, 30, 0, Math.PI * 2); ctx.fillStyle = '#0a1640'; ctx.fill();
    const r = rng(9);
    for (let i = 0; i < 9; i++) sparkle(ctx, -90 + r() * 220, -130 + r() * 260, 6 + r() * 6 * (0.6 + 0.4 * Math.sin(t * 3 + i)), '#fff', 0);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(20, -150); ctx.lineTo(20, 150); ctx.moveTo(-110, 0); ctx.lineTo(150, 0); ctx.stroke();
  ctx.restore();
  // poster
  ctx.save(); ctx.translate(820, 300); ctx.rotate(0.05);
  ctx.beginPath(); ctx.rect(-110, -140, 220, 280); fillStroke(ctx, light > 0.5 ? '#fff' : '#2a3466', 8);
  ctx.fillStyle = light > 0.5 ? C.blue : '#43508c';
  ctx.font = '64px Bangers'; ctx.textAlign = 'center'; ctx.fillText('MATHE', 0, -40); ctx.fillText('!!!', 0, 40);
  ctx.restore();
  ctx.restore();
}

export function drawDesk(ctx, light = 0) {
  // desk top
  ctx.beginPath(); ctx.moveTo(-40, 1150); ctx.lineTo(W + 40, 1150); ctx.lineTo(W + 40, 1250); ctx.lineTo(-40, 1250); ctx.closePath();
  fillStroke(ctx, light > 0.5 ? '#c98a5a' : '#6b4630', 10);
  ctx.beginPath(); ctx.rect(-40, 1250, W + 80, 700);
  fillStroke(ctx, light > 0.5 ? '#9e6a43' : '#4a2f20', 10);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 6;
  for (const y of [1180, 1215]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + 6); ctx.stroke(); }
}

// tablet lying on the desk (generic, no logos)
export function deskTablet(ctx, x, y, glowAmt, t, content) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.moveTo(-200, 30); ctx.lineTo(200, 30); ctx.lineTo(160, -40); ctx.lineTo(-160, -40); ctx.closePath();
  fillStroke(ctx, '#20232b', 9);
  ctx.beginPath(); ctx.moveTo(-182, 22); ctx.lineTo(182, 22); ctx.lineTo(148, -32); ctx.lineTo(-148, -32); ctx.closePath();
  ctx.fillStyle = content === 'done' ? '#fafaf5' : '#cfe0ff'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,120,0.5)'; ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) { const yy = -22 + i * 12; const k = (yy + 32) / 54; ctx.beginPath(); ctx.moveTo(-140 - 30 * k, yy); ctx.lineTo(100 + 40 * k - i * 30, yy); ctx.stroke(); }
  ctx.restore();
  if (glowAmt > 0) glow(ctx, x, y - 60, 420, `rgba(150,190,255,${0.35 * glowAmt})`);
}
