// What fills the air of a place. Drawn on 1920 x 1080. `amount` is how much of it there is.
import type { SKRSContext2D as Context } from '@napi-rs/canvas';
import { HEX, mix, seeThrough } from './colors.ts';
import { swell, type Running } from './layers.ts';
import { between, chance, colorOf, stamp, type Shape } from './shapes.ts';

const WIDE = 1920, TALL = 1080, PAD = 120;
const around = (value: number, size: number) => ((value % size) + size) % size;

interface Drift {
  shape: Shape;
  many: number;
  size: readonly [number, number];
  /** Pixels a frame, for the nearest. Down is more than 0. */
  fall: number;
  blow: number;
  sway: number;
  /** Radians a frame. */
  spin: number;
  /** Shows its thin side as it turns. */
  flat?: boolean;
  colors: string[];
  alpha?: number;
  ink?: boolean;
}
const DRIFTS: Record<string, Drift> = {
  snow: { shape: 'dot', many: 260, size: [7, 24], fall: 4.2, blow: -0.9, sway: 26, spin: 0, colors: ['#ffffff'], alpha: 0.92 },
  petals: { shape: 'petal', many: 70, size: [26, 58], fall: 3.4, blow: -3.2, sway: 40, spin: 0.045, flat: true, colors: ['#fbb6ce', '#f9a8d4', '#fecdd3'] },
  'falling-leaves': { shape: 'leaf', many: 40, size: [38, 80], fall: 3.8, blow: -2, sway: 64, spin: 0.04, flat: true, colors: ['#ea7a26', '#d9480f', '#f2b134', '#b45309'], ink: true },
  feathers: { shape: 'feather', many: 20, size: [40, 84], fall: 2.1, blow: -0.6, sway: 74, spin: 0.014, colors: ['#ffffff', '#eef2f7'], ink: true },
  ash: { shape: 'paper', many: 130, size: [12, 30], fall: 1.7, blow: 1.4, sway: 32, spin: 0.03, flat: true, colors: ['#d1d5db', '#9ca3af', '#e5e7eb', '#374151'], alpha: 0.95 },
  confetti: { shape: 'paper', many: 170, size: [22, 42], fall: 6.2, blow: 0.3, sway: 30, spin: 0.09, flat: true, colors: [HEX.red, HEX.yellow, HEX.blue, HEX.green, HEX.purple, HEX.orange] },
  hearts: { shape: 'heart', many: 30, size: [34, 86], fall: -3, blow: 0, sway: 28, spin: 0, colors: ['#f472b6', '#fb7185', '#ef4444'], ink: true },
};

function drift(ctx: Context, run: Running, name: string): void {
  const { shape, many, size, fall, blow, sway, spin, flat, colors, alpha = 1, ink } = DRIFTS[name]!, t = run.frame, mine = run.effect.color === 'white' ? colors : [HEX[run.effect.color], mix(HEX[run.effect.color], '#ffffff', 0.35)];
  for (let i = 0; i < many * run.effect.strength; i++) {
    // Most are far: smaller, slower and drawn first.
    const near = Math.min(1, i / (many * run.effect.strength)) ** 1.6, speed = between(0.45, 1, near), big = between(size[0], size[1], near), own = chance(i, 1) * 2 * Math.PI;
    const x = around(chance(i, 2) * (WIDE + 2 * PAD) + blow * speed * t + sway * Math.sin(t * 0.045 * speed + own), WIDE + 2 * PAD) - PAD, y = around(chance(i, 3) * (TALL + 2 * PAD) + fall * speed * t, TALL + 2 * PAD) - PAD;
    const turn = own * (spin ? 1 : 0) + spin * t * (chance(i, 4) > 0.5 ? 1 : -1);
    stamp(ctx, shape, { x, y, size: big, turn, wide: flat ? Math.cos(t * spin * 2.3 + own * 2) * 0.8 + (Math.cos(t * spin * 2.3 + own * 2) < 0 ? -0.2 : 0.2) : 1, fill: mine[i % mine.length]!, alpha: alpha * between(0.65, 1, near), ink: ink ? 2.2 : 0 });
  }
}

/** A light that is brightest in the middle. */
function glowing(ctx: Context, x: number, y: number, r: number, color: string, alpha: number): void {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  fill.addColorStop(0, seeThrough(mix(color, '#ffffff', 0.75), alpha));
  fill.addColorStop(0.18, seeThrough(color, alpha * 0.8));
  fill.addColorStop(1, seeThrough(color, 0));
  ctx.fillStyle = fill;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

const LIGHTS: Record<string, (ctx: Context, run: Running) => void> = {
  fireflies(ctx, run) {
    const t = run.frame;
    for (let i = 0; i < 34 * run.effect.strength; i++) {
      const own = chance(i, 1) * 6.28, x = chance(i, 2) * WIDE + 90 * Math.sin(t * 0.014 + own) + 40 * Math.sin(t * 0.037 + 2 * own), y = between(TALL * 0.2, TALL, chance(i, 3)) + 60 * Math.cos(t * 0.019 + own);
      glowing(ctx, x, y, between(24, 52, chance(i, 4)), colorOf(run, '#d9f99d'), 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.09 + own * 3)));
    }
  },
  sparkles(ctx, run) {
    for (let i = 0; i < 46 * run.effect.strength; i++) {
      // Each lights up and goes out at a place, then does so at another.
      const lasts = between(22, 46, chance(i, 1)), turn = Math.floor(run.frame / lasts + chance(i, 2)), p = (run.frame / lasts + chance(i, 2)) % 1, big = between(26, 84, chance(i, 3)) * Math.sin(Math.PI * p);
      const x = chance(i + 101 * turn, 4) * WIDE, y = chance(i + 101 * turn, 5) * TALL, color = colorOf(run, '#fde68a');
      glowing(ctx, x, y, big * 0.7, color, 0.5);
      stamp(ctx, 'glint', { x, y, size: big * 1.3, fill: mix(color, '#ffffff', 0.7) });
    }
  },
  bokeh(ctx, run) {
    const mine = run.effect.color === 'white' ? ['#fde68a', '#fdba74', '#fbcfe8', '#bae6fd'] : [HEX[run.effect.color]];
    for (let i = 0; i < 26 * run.effect.strength; i++) {
      const own = chance(i, 1) * 6.28, r = between(34, 120, chance(i, 2)), x = chance(i, 3) * WIDE + 50 * Math.sin(run.frame * 0.012 + own), y = around(chance(i, 4) * (TALL + 300) - run.frame * between(0.3, 0.9, chance(i, 5)), TALL + 300) - 150;
      const color = mine[i % mine.length]!, alpha = 0.2 + 0.12 * Math.sin(run.frame * 0.04 + own);
      stamp(ctx, 'dot', { x, y, size: 2 * r, fill: seeThrough(color, alpha) });
      stamp(ctx, 'dot', { x, y, size: 1.72 * r, fill: seeThrough(color, alpha * 0.55) });
    }
  },
};

function bubbles(ctx: Context, run: Running): void {
  const color = colorOf(run, '#bae6fd');
  for (let i = 0; i < 34 * run.effect.strength; i++) {
    const r = between(12, 52, chance(i, 1) ** 2), own = chance(i, 2) * 6.28, x = chance(i, 3) * WIDE + 30 * Math.sin(run.frame * 0.05 + own), y = TALL + 80 - around(chance(i, 4) * (TALL + 160) + run.frame * between(4.6, 2.2, r / 52), TALL + 160);
    const fill = ctx.createRadialGradient(x, y, r * 0.55, x, y, r);
    fill.addColorStop(0, seeThrough(color, 0.06));
    fill.addColorStop(1, seeThrough(color, 0.5));
    ctx.fillStyle = fill;
    ctx.strokeStyle = seeThrough(mix(color, '#ffffff', 0.6), 0.9);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(2.5, r * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.68, Math.PI * 1.08, Math.PI * 1.42);
    ctx.stroke();
  }
}

function fog(ctx: Context, run: Running): void {
  const color = colorOf(run, '#e5ebf2');
  for (let i = 0; i < 22; i++) {
    const r = between(260, 520, chance(i, 1)), x = around(chance(i, 2) * (WIDE + 2 * r) + run.frame * between(0.6, 2, chance(i, 3)), WIDE + 2 * r) - r, y = between(TALL * 0.15, TALL * 1.05, chance(i, 4));
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, alpha] of [[0, 0.34], [0.5, 0.2], [1, 0]] as const) fill.addColorStop(at, seeThrough(color, Math.min(1, alpha * run.effect.strength)));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.45);
    ctx.fillStyle = fill;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
  }
}

/** Whether it is one of these. */
export function drawAir(ctx: Context, run: Running): boolean {
  const { name } = run.effect, draw = DRIFTS[name] ? drift : LIGHTS[name] ?? { bubbles, fog }[name as string];
  if (!draw) return false;
  ctx.globalAlpha = swell(run);
  if (LIGHTS[name]) ctx.globalCompositeOperation = 'screen';
  draw(ctx, run, name);
  return true;
}
