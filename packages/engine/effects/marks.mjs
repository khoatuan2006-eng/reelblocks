// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.
import { roundRect } from './helpers.mjs';

export function drawEmote(ctx, fx, { Path2DCtor }, baseScale) {
  if (fx.opacity <= 0.001 || fx.scale <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = fx.opacity;
  // transformOrigin: '50% 80%' on 76x76 box at (left, top)
  const ox = fx.left + 38, oy = fx.top + 76 * 0.8;
  ctx.translate(ox, oy);
  ctx.rotate((fx.rotateDeg * Math.PI) / 180);
  ctx.scale(fx.scale, fx.scale);
  ctx.translate(-38, -76 * 0.8);

  ctx.shadowColor = 'rgba(15,23,42,0.85)';
  ctx.shadowOffsetX = 2 * baseScale;
  ctx.shadowOffsetY = 3 * baseScale;
  ctx.shadowBlur = 0;

  if (fx.preset === 'shock') {
    const p = new Path2DCtor('M 32 10 L 44 10 L 41 44 L 35 44 Z');
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.fill(p);
    ctx.stroke(p);
    ctx.beginPath();
    ctx.arc(38, 57, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ef4444';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, 18); ctx.lineTo(23, 23);
    ctx.moveTo(60, 18); ctx.lineTo(53, 23);
    ctx.stroke();
  } else if (fx.preset === 'question') {
    const q = new Path2DCtor('M 25 24 C 25 11, 51 11, 51 24 C 51 33, 38 34, 38 44');
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 11;
    ctx.stroke(q);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5.5;
    ctx.stroke(q);
    ctx.beginPath();
    ctx.arc(38, 58, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 3.8;
    ctx.fill();
    ctx.stroke();
  } else if (fx.preset === 'anger') {
    const a = new Path2DCtor('M 20 30 Q 32 30 32 18 M 56 30 Q 44 30 44 18 M 20 46 Q 32 46 32 58 M 56 46 Q 44 46 44 58');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 9.5;
    ctx.stroke(a);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4.8;
    ctx.stroke(a);
  } else if (fx.preset === 'sweat') {
    ctx.translate(0, Math.min(12, fx.local * 0.35));
    const sw = new Path2DCtor('M 38 10 C 38 10, 56 34, 56 47 C 56 58, 48 65, 38 65 C 28 65, 20 58, 20 47 C 20 34, 38 10, 38 10 Z');
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4.2;
    ctx.lineJoin = 'round';
    ctx.fill(sw);
    ctx.stroke(sw);
    ctx.shadowColor = 'transparent';
    ctx.save();
    ctx.translate(32, 46);
    ctx.rotate((-14 * Math.PI) / 180);
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.5, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fill();
    ctx.restore();
  } else if (fx.preset === 'spark') {
    const s1 = new Path2DCtor('M 38 8 L 44 30 L 66 36 L 44 42 L 38 64 L 32 42 L 10 36 L 32 30 Z');
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.fill(s1);
    ctx.stroke(s1);
    ctx.shadowColor = 'transparent';
    const s2 = new Path2DCtor('M 59 10 L 61 17 L 68 19 L 61 21 L 59 28 L 57 21 L 50 19 L 57 17 Z');
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.fill(s2);
    ctx.stroke(s2);
  } else if (fx.preset === 'silence') {
    roundRect(ctx, 8, 20, 60, 34, 16);
    ctx.fillStyle = '#fffdf5';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4;
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    for (let di = 0; di < 3; di++) {
      ctx.globalAlpha = fx.opacity * ((Math.floor(fx.local / 6) % 3) >= di ? 1 : 0.25);
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(24 + di * 14, 37, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
