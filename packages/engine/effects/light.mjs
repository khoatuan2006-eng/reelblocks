// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.
import { roundRect } from './helpers.mjs';

export function drawRadialEllipseFill(ctx, cx, cy, rx, ry, stops) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / Math.max(1, rx));
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  ctx.fillStyle = grad;
  // Fill transformed space covering whole 1920x1080
  const maxR = Math.max(rx, 2400);
  ctx.fillRect(-maxR, -maxR, maxR * 2, maxR * 2);
  ctx.restore();
}

export function drawMood(ctx, fx) {
  if (!fx.memoryStyle) {
    ctx.save();
    ctx.globalAlpha = fx.opacity;
    ctx.fillStyle = fx.tint;
    ctx.fillRect(0, 0, 1920, 1080);
    drawRadialEllipseFill(ctx, 960, 540, 1358, 764, [
      [0, 'rgba(0,0,0,0)'],
      [0.48, 'rgba(0,0,0,0)'],
      [1, fx.vignette],
    ]);
    ctx.restore();
    return;
  }

  // Warm / Cold CapCut-style flashback mood grading
  ctx.save();
  ctx.globalAlpha = fx.gradeOp;
  ctx.fillStyle = fx.tint;
  ctx.fillRect(0, 0, 1920, 1080);
  drawRadialEllipseFill(ctx, 960, 518, fx.isWarm ? 1300 : 1220, fx.isWarm ? 710 : 670, [
    [0, 'rgba(0,0,0,0)'],
    [fx.isWarm ? 0.42 : 0.34, 'rgba(0,0,0,0)'],
    [fx.isWarm ? 0.66 : 0.58, fx.haloColor],
    [1, fx.vignette],
  ]);
  drawRadialEllipseFill(ctx, 154, 108, 845, 845, [
    [0, fx.edgeLeak],
    [0.44, 'rgba(0,0,0,0)'],
  ]);
  if (fx.isWarm) {
    drawRadialEllipseFill(ctx, 1766, 950, 883, 883, [
      [0, fx.edgeLeak],
      [0.46, 'rgba(0,0,0,0)'],
    ]);
  }
  const topBot = ctx.createLinearGradient(0, 0, 0, 1080);
  topBot.addColorStop(0, fx.frameTint);
  topBot.addColorStop(fx.isWarm ? 0.18 : 0.22, 'rgba(0,0,0,0)');
  topBot.addColorStop(fx.isWarm ? 0.82 : 0.78, 'rgba(0,0,0,0)');
  topBot.addColorStop(1, fx.frameTint);
  ctx.fillStyle = topBot;
  ctx.fillRect(0, 0, 1920, 1080);
  ctx.restore();

  // Scratches, dust specks, orbs, soft inner frame
  ctx.save();
  for (const s of fx.scratches) {
    ctx.globalAlpha = fx.baseOp * s.op;
    ctx.strokeStyle = fx.scratchColor;
    ctx.lineWidth = s.w;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y1);
    ctx.lineTo(s.x, s.y2);
    ctx.stroke();
  }
  for (const d of fx.dustSpecks) {
    ctx.globalAlpha = fx.baseOp * d.op;
    ctx.fillStyle = d.isDark ? fx.grainDark : fx.grainLight;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const o of fx.orbs) {
    ctx.globalAlpha = fx.baseOp * o.op;
    ctx.fillStyle = fx.haloColor;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = fx.baseOp;
  ctx.strokeStyle = fx.isWarm ? 'rgba(255,244,214,0.24)' : 'rgba(148,163,184,0.18)';
  ctx.lineWidth = 2;
  roundRect(ctx, 24, 24, 1872, 1032, 22);
  ctx.stroke();
  ctx.restore();
}

export function drawLighting(ctx, fx) {
  if (fx.opacity <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = fx.opacity;
  if (fx.preset === 'spotlight') {
    drawRadialEllipseFill(ctx, fx.x, fx.y, fx.radius, Math.round(fx.radius * 1.2), [
      [0, 'rgba(255,250,235,0.04)'],
      [0.55, 'rgba(15,23,42,0.22)'],
      [0.94, `rgba(2,6,23,${fx.darkness})`],
      [1, `rgba(2,6,23,${fx.darkness})`],
    ]);
    ctx.globalCompositeOperation = 'screen';
    const cone = ctx.createLinearGradient(0, 0, 0, 1080);
    cone.addColorStop(0, fx.color);
    cone.addColorStop(0.75, 'rgba(254,243,199,0.08)');
    cone.addColorStop(1, 'rgba(254,243,199,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(fx.x - 130, 0);
    ctx.lineTo(fx.x + 130, 0);
    ctx.lineTo(fx.x + fx.radius * 0.76, 1080);
    ctx.lineTo(fx.x - fx.radius * 0.76, 1080);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  if (fx.preset === 'point') {
    drawRadialEllipseFill(ctx, fx.x, fx.y, fx.radius * 1.5, fx.radius * 1.5, [
      [0.15, 'rgba(0,0,0,0)'],
      [0.85, `rgba(2,6,23,${fx.darkness})`],
      [1, `rgba(2,6,23,${fx.darkness})`],
    ]);
    ctx.globalCompositeOperation = 'screen';
    drawRadialEllipseFill(ctx, fx.x, fx.y, fx.radius, fx.radius, [
      [0, fx.color],
      [0.72, 'rgba(0,0,0,0)'],
    ]);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = fx.wash;
  ctx.fillRect(0, 0, 1920, 1080);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (fx.preset === 'sunset') {
    drawRadialEllipseFill(ctx, 345, 130, 1300, 750, [[0, fx.topGlow], [0.68, 'rgba(0,0,0,0)']]);
  } else if (fx.preset === 'night') {
    drawRadialEllipseFill(ctx, 960, 86, 1200, 700, [[0, fx.topGlow], [0.64, 'rgba(0,0,0,0)']]);
  } else {
    drawRadialEllipseFill(ctx, 960, 540, 1100, 620, [[0.35, 'rgba(0,0,0,0)'], [1, fx.topGlow]]);
  }
  ctx.restore();

  drawRadialEllipseFill(ctx, 960, 540, 1100, 620, [[0.52, 'rgba(0,0,0,0)'], [1, fx.vignette]]);
  ctx.restore();
}
