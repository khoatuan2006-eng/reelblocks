// Small shapes that effects are made of, about (0, 0) and 1 across, and the numbers that scatter them.
import type { SKRSContext2D as Context } from '@napi-rs/canvas';
import { HEX, INK } from './colors.ts';
import type { Running } from './layers.ts';
import { jitter } from './stage.ts';

/** Between 0 and 1, always the same for the same two numbers. */
export const chance = (i: number, about: number): number => (jitter(i, 2 * about) + 1) / 2;
export const between = (from: number, to: number, part: number): number => from + (to - from) * part;
/** The colour asked for, or its own. */
export const colorOf = ({ effect }: Running, own: string): string => (effect.color === 'white' ? own : HEX[effect.color]);

export const shapes = {
  dot: (ctx: Context) => ctx.arc(0, 0, 0.5, 0, 2 * Math.PI),
  petal(ctx: Context) {
    ctx.moveTo(0, 0.5);
    ctx.bezierCurveTo(-0.5, 0.2, -0.4, -0.4, -0.1, -0.5);
    ctx.lineTo(0, -0.36);
    ctx.lineTo(0.1, -0.5);
    ctx.bezierCurveTo(0.4, -0.4, 0.5, 0.2, 0, 0.5);
  },
  leaf(ctx: Context) {
    ctx.moveTo(0, 0.6);
    ctx.lineTo(0, 0.42);
    ctx.bezierCurveTo(-0.42, 0.25, -0.3, -0.25, 0, -0.5);
    ctx.bezierCurveTo(0.3, -0.25, 0.42, 0.25, 0, 0.42);
  },
  feather(ctx: Context) {
    ctx.moveTo(0, 0.62);
    ctx.quadraticCurveTo(-0.24, 0.2, -0.16, -0.25);
    ctx.quadraticCurveTo(-0.08, -0.52, 0.06, -0.55);
    ctx.quadraticCurveTo(0.24, -0.2, 0.14, 0.12);
    ctx.lineTo(0.04, 0.14);
    ctx.lineTo(0.11, 0.24);
    ctx.quadraticCurveTo(0.06, 0.42, 0, 0.62);
  },
  heart(ctx: Context) {
    ctx.moveTo(0, 0.45);
    ctx.bezierCurveTo(-0.75, -0.05, -0.42, -0.62, 0, -0.25);
    ctx.bezierCurveTo(0.42, -0.62, 0.75, -0.05, 0, 0.45);
  },
  /** Four thin points. */
  glint(ctx: Context) {
    for (let i = 0; i < 8; i++) {
      const way = (Math.PI * i) / 4, r = i % 2 ? 0.09 : 0.5;
      ctx.lineTo(r * Math.sin(way), -r * Math.cos(way));
    }
    ctx.closePath();
  },
  star(ctx: Context) {
    for (let i = 0; i < 10; i++) {
      const way = (Math.PI * i) / 5, r = i % 2 ? 0.23 : 0.5;
      ctx.lineTo(r * Math.sin(way), -r * Math.cos(way));
    }
    ctx.closePath();
  },
  paper: (ctx: Context) => ctx.rect(-0.5, -0.28, 1, 0.56),
  cloud(ctx: Context) {
    for (const [x, y, r] of [[-0.3, 0.05, 0.19], [-0.08, -0.1, 0.25], [0.2, -0.03, 0.21], [0.33, 0.09, 0.15], [0, 0.1, 0.18]] as const) ctx.moveTo(x + r, y), ctx.arc(x, y, r, 0, 2 * Math.PI);
  },
  drop(ctx: Context) {
    ctx.moveTo(0, -0.5);
    ctx.bezierCurveTo(0.1, -0.2, 0.32, 0, 0.32, 0.2);
    ctx.arc(0, 0.2, 0.32, 0, Math.PI);
    ctx.bezierCurveTo(-0.32, 0, -0.1, -0.2, 0, -0.5);
  },
};
export type Shape = keyof typeof shapes;

/** One shape. `ink` is how wide its drawn line is, in pixels of the same canvas; the line lies outside. */
export function stamp(ctx: Context, shape: Shape, { x, y, size, turn = 0, wide = 1, fill, alpha = 1, ink = 0 }: { x: number; y: number; size: number; turn?: number; wide?: number; fill: string | CanvasGradient; alpha?: number; ink?: number }): void {
  if (size <= 0 || alpha <= 0) return;
  const before = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size * wide || 0.001, size);
  ctx.beginPath();
  shapes[shape](ctx);
  ctx.globalAlpha = before * Math.min(1, alpha);
  if (ink) {
    ctx.lineWidth = (2 * ink) / size;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}
