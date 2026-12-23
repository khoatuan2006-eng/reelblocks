// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.
import { hash01, steppedJitter } from './helpers.mjs';

export function drawLines(ctx, ov) {
  ctx.save();
  ctx.globalAlpha = ov.opacity;
  ctx.strokeStyle = ov.color;
  ctx.lineCap = 'round';
  const { preset, frame } = ov;
  if (preset.kind === 'speed-horiz') {
    const half = Math.floor(preset.rays / 2);
    for (let i = 0; i < preset.rays; i++) {
      const isTop = i < half;
      const lane = isTop ? i : i - half;
      const yBase = isTop ? (24 + lane * (220 / Math.max(1, half))) : (760 + lane * (240 / Math.max(1, preset.rays - half)));
      const y = yBase + steppedJitter(700 + i, frame, preset.step) * 10;
      const len = 260 + hash01(730 + i) * 460;
      const span = 1920 + len;
      const shift = ((frame * 58 * (0.8 + hash01(760 + i) * 0.5)) + hash01(790 + i) * span) % span;
      const x1 = 1920 - shift;
      const w = preset.strokeWidth * (0.65 + 0.6 * hash01(810 + i));
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x1 + len, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const jitterAngle = steppedJitter(41, frame, preset.step) * 6;
  const cx = 960, cy = 540, outerR = 1180;
  for (let i = 0; i < preset.rays; i++) {
    const a = ((i / preset.rays) * 360 + jitterAngle) * Math.PI / 180;
    const rIn = preset.innerRadius + steppedJitter(300 + i, frame, preset.step) * 70;
    ctx.lineWidth = preset.strokeWidth * (0.7 + 0.6 * Math.abs(steppedJitter(400 + i, frame, preset.step)));
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
    ctx.stroke();
  }
  ctx.restore();
}
