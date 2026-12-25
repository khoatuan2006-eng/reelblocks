// Light around a shape that is not simply the shape made larger.
import { createCanvas, type Canvas, type SKRSContext2D as Context } from '@napi-rs/canvas';
import { HEX, mix, seeThrough } from './colors.ts';
import { swell, type Running } from './layers.ts';
import { jitter } from './stage.ts';

/** Points on the edge of a shape, each with the way out of it, and the box around them. In pixels. */
function edgeOf(shape: Canvas): { points: [x: number, y: number, outX: number, outY: number][]; box: [number, number, number, number] } | null {
  const w = 192, less = shape.width / w, h = Math.ceil(shape.height / less), small = createCanvas(w, h), on = small.getContext('2d');
  on.imageSmoothingQuality = 'medium';
  on.drawImage(shape, 0, 0, shape.width / less, shape.height / less);
  const { data } = on.getImageData(0, 0, w, h), full = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h && data[4 * (y * w + x) + 3]! > 100 ? 1 : 0);
  const points: [number, number, number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const outX = full(x - 1, y) - full(x + 1, y), outY = full(x, y - 1) - full(x, y + 1);
    if (full(x, y) && (outX || outY)) points.push([(x + 0.5) * less, (y + 0.5) * less, outX, outY]);
  }
  if (!points.length) return null;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { points, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

/** Small bolts that jump out of a shape and back. */
export function drawSparks(ctx: Context, shape: Canvas, run: Running, unit: number): void {
  const edge = edgeOf(shape), { strength } = run.effect, color = run.effect.color === 'white' ? HEX.blue : HEX[run.effect.color];
  if (!edge) return;
  const beat = 2 * Math.floor(run.frame / 2), { points } = edge, bolts = Math.round(16 * strength);
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < bolts; i++) {
      const [x, y, outX, outY] = points[Math.floor(((jitter(i + 3, beat) + 1) / 2) * (points.length - 1))]!, long = (26 + 22 * Math.abs(jitter(i + 60, beat))) * unit, away = Math.atan2(outY, outX) + 0.9 * jitter(i + 120, beat);
      ctx.moveTo(x, y);
      for (let j = 1; j <= 4; j++) {
        const far = (long * j) / 4, off = 9 * unit * jitter(i * 5 + j + 200, beat);
        ctx.lineTo(x + far * Math.cos(away) - off * Math.sin(away), y + far * Math.sin(away) + off * Math.cos(away));
      }
    }
    ctx.stroke();
  };
  ctx.globalAlpha = swell(run);
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [wide, paint] of [[9, seeThrough(color, 0.35)], [4.5, color], [1.8, mix(color, '#ffffff', 0.85)]] as const) (ctx.lineWidth = wide * unit), (ctx.strokeStyle = paint), path();
}

/** Beams from behind a shape, turning slowly. */
export function drawRays(ctx: Context, shape: Canvas, run: Running, unit: number): void {
  const edge = edgeOf(shape), { strength } = run.effect, color = run.effect.color === 'white' ? HEX.yellow : HEX[run.effect.color];
  if (!edge) return;
  const [x0, y0, x1, y1] = edge.box, x = (x0 + x1) / 2, y = y0 + (y1 - y0) * 0.42, far = Math.max(x1 - x0, y1 - y0) * 0.5 + 260 * unit, many = 14;
  const fill = ctx.createRadialGradient(x, y, 0, x, y, far);
  fill.addColorStop(0, seeThrough(mix(color, '#ffffff', 0.5), 0.95));
  fill.addColorStop(0.5, seeThrough(color, 0.6));
  fill.addColorStop(1, seeThrough(color, 0));
  ctx.fillStyle = fill;
  ctx.globalAlpha = Math.min(1, strength) * swell(run);
  ctx.beginPath();
  for (let i = 0; i < many; i++) {
    const way = (2 * Math.PI * i) / many + run.frame * 0.008, half = (Math.PI / many) * (i % 2 ? 0.34 : 0.55);
    ctx.moveTo(x, y);
    ctx.lineTo(x + far * Math.cos(way - half), y + far * Math.sin(way - half));
    ctx.lineTo(x + far * Math.cos(way + half), y + far * Math.sin(way + half));
    ctx.closePath();
  }
  ctx.fill();
}
