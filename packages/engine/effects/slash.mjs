// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.
import { clamp01, hash01, interpolateClamp, makePath, steppedJitter } from './helpers.mjs';

export function drawSlashWave(ctx, ov, helpers, baseScale) {
  const { style, colors, cx, cy, angle, p, local, dur, frame } = ov;
  const Path2DCtor = helpers.Path2DCtor;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  if (style === 'shockwave' || style === 'burst-ring') {
    const easeOut = 1 - Math.pow(1 - p, 3);
    const r = 40 + 940 * easeOut;
    const op = interpolateClamp(p, [0, 0.12, 0.7, 1], [0.95, 1, 0.55, 0]);
    ctx.globalAlpha = op;
    ctx.save();
    ctx.shadowColor = colors.edge;
    ctx.shadowBlur = 18 * baseScale;
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = Math.max(3, 22 * (1 - p));
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = op * 0.8;
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = Math.max(2, 10 * (1 - p));
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = colors.core;
    ctx.lineWidth = Math.max(1.5, 8 * (1 - p));
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2); ctx.stroke();

    if (style === 'burst-ring') {
      ctx.lineCap = 'round';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + hash01(2400 + i) * 0.18;
        const r1 = r * 0.52, r2 = r * (0.92 + hash01(2450 + i) * 0.28);
        ctx.strokeStyle = i % 2 === 0 ? colors.core : colors.accent;
        ctx.lineWidth = (2.5 + hash01(2490 + i) * 3) * (1 - p * 0.6);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (style === 'claw-slash') {
    const offsets = [-98, 0, 98];
    for (let i = 0; i < offsets.length; i++) {
      const off = offsets[i], delay = i * 2;
      const bp = clamp01((local - delay) / Math.max(1, dur - delay));
      if (local < delay || bp >= 1) continue;
      const sweep = 1 - Math.pow(1 - bp, 2.5);
      const fade = interpolateClamp(bp, [0, 0.18, 0.6, 1], [0.92, 1, 0.5, 0]);
      const len = 2100 * Math.min(1, sweep * 1.4);
      const x0 = -1050, x1 = x0 + len, xm = (x0 + x1) / 2;
      const th = Math.max(3, (1 - bp * 0.7) * 38);
      const curve = -54;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(cx, cy);
      ctx.rotate(angle * Math.PI / 180);
      ctx.save();
      ctx.shadowColor = colors.edge;
      ctx.shadowBlur = 18 * baseScale;
      ctx.fillStyle = colors.edge;
      ctx.fill(makePath(Path2DCtor, `M ${x0} ${off} Q ${xm} ${off + curve - th} ${x1} ${off + 12} Q ${xm} ${off + curve + th * 0.45} ${x0} ${off} Z`));
      ctx.restore();
      ctx.fillStyle = colors.core;
      ctx.fill(makePath(Path2DCtor, `M ${x0 + 80} ${off} Q ${xm} ${off + curve - th * 0.42} ${Math.max(x0 + 90, x1 - 80)} ${off + 10} Q ${xm} ${off + curve + th * 0.16} ${x0 + 80} ${off} Z`));
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  const drawBlade = (bladeAngle, delayFrames, seedOffset) => {
    const bp = clamp01((local - delayFrames) / Math.max(1, dur - delayFrames));
    if (local < delayFrames || bp >= 1) return;
    const sweep = 1 - Math.pow(1 - bp, 2.6);
    const fade = interpolateClamp(bp, [0, 0.16, 0.58, 1], [0.95, 1, 0.52, 0]);
    const len = 2200 * Math.min(1, sweep * 1.45);
    const xStart = -1100, xEnd = xStart + len, mid = (xStart + xEnd) / 2;
    const thick = Math.max(4, (1 - bp * 0.72) * 54);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(cx, cy);
    ctx.rotate(bladeAngle * Math.PI / 180);
    ctx.save();
    ctx.shadowColor = colors.edge;
    ctx.shadowBlur = 22 * baseScale;
    ctx.fillStyle = colors.edge;
    ctx.fill(makePath(Path2DCtor, `M ${xStart} 0 Q ${mid} ${-thick} ${xEnd} 0 Q ${mid} ${thick * 0.48} ${xStart} 0 Z`));
    ctx.restore();
    ctx.fillStyle = colors.core;
    ctx.fill(makePath(Path2DCtor, `M ${xStart + 60} 0 Q ${mid} ${-thick * 0.42} ${Math.max(xStart + 70, xEnd - 60)} 0 Q ${mid} ${thick * 0.2} ${xStart + 60} 0 Z`));
    for (let i = 0; i < 12; i++) {
      const t = (i + 0.5) / 12;
      const sx = xStart + len * t + steppedJitter(seedOffset + i, frame, 2) * 24;
      const sy = (hash01(seedOffset + 50 + i) - 0.5) * 140 * sweep;
      const sr = 2.5 + hash01(seedOffset + 90 + i) * 5;
      ctx.globalAlpha = fade * 0.85 * (1 - bp * 0.5);
      ctx.fillStyle = i % 2 === 0 ? colors.core : colors.accent;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  };
  drawBlade(angle, 0, 2600);
  if (style === 'cross-slash') drawBlade(-angle, 3, 2800);
  ctx.restore();
}
