// Drawing carried over from the old repository (BLUEPRINT 12.2). Works on a 1920 x 1080 canvas.

export function hash01(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export function interpolateClamp(x, input, output) {
  if (x <= input[0]) return output[0];
  if (x >= input[input.length - 1]) return output[input.length - 1];
  for (let i = 0; i < input.length - 1; i++) {
    const a = input[i], b = input[i + 1];
    if (x >= a && x <= b) {
      if (b === a) return output[i + 1];
      const t = (x - a) / (b - a);
      return output[i] + (output[i + 1] - output[i]) * t;
    }
  }
  return output[output.length - 1];
}

export function makePath(Path2DCtor, d) {
  return new Path2DCtor(d);
}

export function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawPolygonPts(ctx, pts) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Deterministic stepped pseudo-random in [-1, 1] for 2D comic jitter (changes every `step` frames). */
export function steppedJitter(seed, frame, step = 4) {
  const bucket = Math.floor(Math.max(0, frame) / Math.max(1, step));
  const x = Math.sin((bucket + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}
