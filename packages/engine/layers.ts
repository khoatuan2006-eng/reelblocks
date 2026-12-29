// What effects do to one layer by itself, before it joins the picture.
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import type { Effect } from '#contracts';
import { HEX } from './colors.ts';
import { covered, sheet, softened } from './sheets.ts';
import { drawRays, drawSparks } from './shine.ts';
import { jitter, type Matrix } from './stage.ts';

/** An effect at one frame of its cut. */
export interface Running {
  effect: Effect;
  /** Counted from where it starts. */
  local: number;
  frames: number;
  p: number;
  /** Counted over the scene. */
  frame: number;
}

/** Comes and goes softly instead of blinking. What lasts to the edge of a cut is already there, and goes on: rain does not stop for a cut. */
export const swell = ({ effect, local, frames }: Running): number => {
  const soft = Math.min(8, frames / 4);
  return Math.max(0, Math.min(1, effect.at === 0 ? 1 : (local + 1) / soft, effect.until === 1 ? 1 : (frames - local + 1) / soft));
};

/** In units of the place, at strength 1. */
const LINE = 4, GLOW = 22;

/** How far they reach past a shape, in pixels, or null for what may go anywhere. */
export const reachOf = ({ name, strength }: Effect, unit: number): number | null =>
  name === 'electric' || name === 'rays' ? null : 2 + (name === 'glow' ? (3 * GLOW) / 2 : LINE) * strength * unit;

/** What these effects add around a shape, to be laid under it. */
export function around(shape: Canvas, run: Running, unit: number): Canvas {
  const { name, color, strength } = run.effect, there = swell(run), flat = covered(shape, HEX[color], 1);
  if (name === 'electric' || name === 'rays') return sheet(shape, ctx => (name === 'rays' ? drawRays : drawSparks)(ctx, shape, run, unit));
  if (name === 'glow') {
    const light = softened(flat, (GLOW * strength * unit) / 2);
    return sheet(shape, ctx => {
      ctx.globalAlpha = 0.9 * there;
      ctx.drawImage(light, 0, 0);
      ctx.drawImage(light, 0, 0);
    });
  }
  const far = LINE * strength * unit, steps = 16;
  const line = sheet(shape, ctx => {
    for (let i = 0; i < steps; i++) ctx.drawImage(flat, far * Math.cos((2 * Math.PI * i) / steps), far * Math.sin((2 * Math.PI * i) / steps));
  });
  return there >= 1 ? line : sheet(shape, ctx => ((ctx.globalAlpha = there), ctx.drawImage(line, 0, 0)));
}

/** Width of the noise that things dissolve by, in units of the place, and how soft its spots end. */
const NOISE = 256, SOFT = 0.06;
let ranks: Float32Array | undefined;

/** Smooth noise that repeats without a seam. Every value from 0 to 1 is there equally often, so that half of it is half of a layer. */
function noise(): Float32Array {
  if (ranks) return ranks;
  // Waves in every direction. Each fits a whole number of times, and none follows a row or a column more than another does.
  const waves = Array.from({ length: 48 }, (_, i) => {
    const way = Math.PI * jitter(i, 0), many = 11 + 7 * jitter(i, 2);
    return [Math.round(many * Math.cos(way)), Math.round(many * Math.sin(way)), Math.PI * jitter(i, 4)] as const;
  });
  const values = Float32Array.from({ length: NOISE * NOISE }, (_, n) => waves.reduce((sum, [x, y, from]) => sum + Math.cos((2 * Math.PI * (x * (n % NOISE) + y * Math.floor(n / NOISE))) / NOISE + from), 0));
  const order = Uint32Array.from(values.keys()).sort((a, b) => values[a]! - values[b]!);
  ranks = new Float32Array(values.length);
  order.forEach((n, rank) => (ranks![n] = rank / values.length));
  return ranks;
}

/** What is left of a layer that is there only by `opacity`: some spots whole, the others gone. `place` leads from the place into the layer, so that the spots stay put under a moving camera and are the same for everybody. */
export function dissolved(layer: Canvas, opacity: number, place: Matrix): Canvas {
  const tile = createCanvas(NOISE, NOISE), on = tile.getContext('2d'), image = on.createImageData(NOISE, NOISE);
  noise().forEach((rank, n) => (image.data[4 * n + 3] = 255 * Math.min(1, Math.max(0, (opacity * (1 + SOFT) - rank) / SOFT))));
  on.putImageData(image, 0, 0);
  return sheet(layer, ctx => {
    ctx.drawImage(layer, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.setTransform(...place);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
    ctx.fillRect(-20000, -20000, 40000, 40000);
  });
}
