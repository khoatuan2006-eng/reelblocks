// What covers the whole picture. Drawn on 1920 x 1080.
import type { SKRSContext2D as Context } from '@napi-rs/canvas';
import { mix, seeThrough } from './colors.ts';
import { swell, type Running } from './layers.ts';
import { between, chance, colorOf } from './shapes.ts';

const WIDE = 1920, TALL = 1080;

/** Darkness that comes in from the edges and leaves the middle free up to `free`. */
function edges(ctx: Context, color: string, alpha: number, free = 0.45): void {
  ctx.save();
  ctx.translate(WIDE / 2, TALL / 2);
  ctx.scale(1, TALL / WIDE);
  const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, WIDE * 0.72);
  fill.addColorStop(free, seeThrough(color, 0));
  fill.addColorStop(1, seeThrough(color, Math.min(1, alpha)));
  ctx.fillStyle = fill;
  ctx.fillRect(-WIDE, -WIDE, 2 * WIDE, 2 * WIDE);
  ctx.restore();
}

/** Everything but what an eye sees that is open this far, from 0 to 1. */
function lids(ctx: Context, open: number): void {
  const high = TALL * 0.95 * open, soft = 70 * Math.min(1, open * 3);
  for (const [grow, alpha] of [[soft, 0.35], [soft * 0.6, 0.45], [soft * 0.25, 0.6], [0, 1]] as const) {
    ctx.fillStyle = `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.rect(0, 0, WIDE, TALL);
    const h = Math.max(0, high - grow);
    ctx.moveTo(-500, TALL / 2);
    ctx.quadraticCurveTo(WIDE / 2, TALL / 2 - 2 * h, WIDE + 500, TALL / 2);
    ctx.quadraticCurveTo(WIDE / 2, TALL / 2 + 2 * h, -500, TALL / 2);
    ctx.fill('evenodd');
  }
}
/** Straight from point to point. */
const along = (p: number, points: readonly (readonly [number, number])[]): number => {
  const next = points.findIndex(([at]) => at >= p);
  if (next <= 0) return points[next === 0 ? 0 : points.length - 1]![1];
  const [a, from] = points[next - 1]!, [b, to] = points[next]!, t = (p - a) / (b - a);
  return from + (to - from) * t * t * (3 - 2 * t);
};

const WHOLE: Record<string, (ctx: Context, run: Running, there: number) => void> = {
  vignette: (ctx, run, there) => edges(ctx, colorOf(run, '#000000'), 0.95 * run.effect.strength * there, 0.38),
  letterbox(ctx, run, there) {
    const high = 128 * Math.min(1.6, run.effect.strength) * there;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, WIDE, high);
    ctx.fillRect(0, TALL - high, WIDE, high);
  },
  /** Eyes open, fall shut, and open for good. */
  waking: (ctx, { p }) => p < 1 && lids(ctx, along(p, [[0, 0], [0.22, 0.32], [0.38, 0.04], [0.62, 0.62], [0.72, 0.3], [1, 1.35]])),
  fainting: (ctx, { p }) => lids(ctx, along(p, [[0, 1.35], [0.3, 0.28], [0.45, 0.6], [0.9, 0], [1, 0]])),
  'old-film'(ctx, run, there) {
    const beat = Math.floor(run.frame / 2), { strength } = run.effect;
    ctx.globalAlpha = there;
    ctx.fillStyle = `rgba(112,66,20,${0.16 * Math.min(1.5, strength)})`;
    ctx.fillRect(0, 0, WIDE, TALL);
    ctx.fillStyle = `rgba(${chance(beat, 1) > 0.5 ? '255,250,230' : '20,12,4'},${0.1 * chance(beat, 2) * strength})`;
    ctx.fillRect(0, 0, WIDE, TALL);
    for (let i = 0; i < 5 * strength; i++) if (chance(i + beat * 7, 3) > 0.35) {
      const x = chance(i + Math.floor(beat / 6) * 13, 4) * WIDE + 5 * chance(i + beat, 5);
      ctx.fillStyle = i % 2 ? 'rgba(255,248,230,0.5)' : 'rgba(30,20,10,0.4)';
      ctx.fillRect(x, 0, between(1.5, 4, chance(i, 6)), TALL);
    }
    for (let i = 0; i < 26 * strength; i++) {
      const own = i + beat * 31, r = between(1.5, 7, chance(own, 7) ** 3);
      ctx.fillStyle = i % 3 ? 'rgba(24,14,6,0.7)' : 'rgba(255,248,230,0.8)';
      ctx.beginPath();
      ctx.ellipse(chance(own, 8) * WIDE, chance(own, 9) * TALL, r, r * between(0.6, 2.4, chance(own, 10)), chance(own, 11) * 3, 0, 2 * Math.PI);
      ctx.fill();
    }
    edges(ctx, '#1c0f04', 0.85, 0.5);
  },
  underwater(ctx, run, there) {
    const color = colorOf(run, '#0891b2'), t = run.frame;
    ctx.globalAlpha = there * Math.min(1, run.effect.strength);
    const fill = ctx.createLinearGradient(0, 0, 0, TALL);
    fill.addColorStop(0, seeThrough(mix(color, '#ffffff', 0.35), 0.34));
    fill.addColorStop(1, seeThrough(mix(color, '#02121f', 0.65), 0.72));
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, WIDE, TALL);
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 7; i++) {
      const x = between(-200, WIDE + 200, (i + 0.5) / 7) + 60 * Math.sin(t * 0.02 + i * 2), wide = between(50, 130, chance(i, 1)), beam = ctx.createLinearGradient(0, 0, 0, TALL * 0.9);
      beam.addColorStop(0, `rgba(207,250,254,${0.26 + 0.14 * Math.sin(t * 0.05 + i * 1.7)})`);
      beam.addColorStop(1, 'rgba(207,250,254,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x - wide * 0.5, 0), ctx.lineTo(x + wide * 0.5, 0), ctx.lineTo(x + wide * 1.6 - 220, TALL), ctx.lineTo(x - wide * 1.6 - 220, TALL);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(224,250,255,0.3)';
    ctx.lineWidth = 7;
    for (let row = 0; row < 5; row++) {
      ctx.beginPath();
      for (let x = -40; x <= WIDE + 40; x += 40) ctx.lineTo(x, 30 + row * 44 + 16 * Math.sin(x * 0.012 + t * 0.06 + row * 1.9) + 9 * Math.sin(x * 0.031 - t * 0.04 + row));
      ctx.stroke();
    }
  },
  /** Ice that grows in from the edges. */
  frost(ctx, run, there) {
    const color = colorOf(run, '#e0f2fe'), grown = Math.min(1, 0.35 + 0.65 * (run.effect.at === 0 && run.effect.until === 1 ? run.p * 2 : there)) * Math.min(1.5, run.effect.strength);
    ctx.globalAlpha = there;
    edges(ctx, color, 0.8 * grown, 0.5);
    const branch = (x: number, y: number, way: number, long: number, deep: number, seed: number) => {
      const ex = x + long * Math.cos(way), ey = y + long * Math.sin(way);
      ctx.moveTo(x, y), ctx.lineTo(ex, ey);
      if (deep) for (const at of [0.35, 0.6, 0.82]) for (const side of [-1, 1]) branch(x + (ex - x) * at, y + (ey - y) * at, way + side * between(0.8, 1.1, chance(seed, 3)), long * (1 - at) * 0.62, deep - 1, seed + 1);
    };
    ctx.lineCap = 'round';
    for (const [wide, paint] of [[8, seeThrough('#7dd3fc', 0.35)], [3, seeThrough('#ffffff', 0.9)]] as const) {
      ctx.lineWidth = wide, ctx.strokeStyle = paint;
      ctx.beginPath();
      for (let i = 0; i < 38; i++) {
        const round = (i + chance(i, 1)) / 38 * 2 * (WIDE + TALL), [x, y] = round < WIDE ? [round, 0] : round < WIDE + TALL ? [WIDE, round - WIDE] : round < 2 * WIDE + TALL ? [2 * WIDE + TALL - round, TALL] : [0, 2 * (WIDE + TALL) - round];
        // Longer near the corners.
        const corner = Math.abs(x / WIDE - 0.5) + Math.abs(y / TALL - 0.5);
        branch(x!, y!, Math.atan2(TALL / 2 - y!, WIDE / 2 - x!) + 0.9 * (chance(i, 2) - 0.5), between(70, 330, (corner - 0.5) * 2) * grown, 2, i * 5);
      }
      ctx.stroke();
    }
  },
  /** Lines that hang from above, as over somebody whose heart sinks. */
  gloom(ctx, run, there) {
    const color = colorOf(run, '#312e81');
    ctx.globalAlpha = there * Math.min(1, run.effect.strength);
    const fill = ctx.createLinearGradient(0, 0, 0, TALL * 0.9);
    fill.addColorStop(0, seeThrough(mix(color, '#000000', 0.3), 0.85));
    fill.addColorStop(1, seeThrough(color, 0.12));
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, WIDE, TALL);
    ctx.fillStyle = seeThrough(mix(color, '#000000', 0.75), 0.75);
    for (let i = 0; i < 96; i++) {
      const x = (i + 0.7 * chance(i, 1)) * (WIDE / 96), long = TALL * between(0.16, 0.5, chance(i, 2)) * (1 + 0.06 * Math.sin(run.frame * 0.1 + i)), wide = between(2, 6, chance(i, 3));
      ctx.beginPath(), ctx.moveTo(x - wide, 0), ctx.lineTo(x + wide, 0), ctx.lineTo(x, long), ctx.fill();
    }
  },
  /** Two knocks, then nothing for a while. */
  heartbeat(ctx, run, there) {
    const at = (run.local % 30) / 30, knock = Math.max(0, 1 - Math.abs(at - 0.1) / 0.1) + 0.7 * Math.max(0, 1 - Math.abs(at - 0.36) / 0.13);
    edges(ctx, colorOf(run, '#b91c1c'), (0.35 + 0.65 * Math.min(1, knock)) * there * run.effect.strength, 0.5 - 0.16 * Math.min(1, knock));
  },
  /** Seen through a camera that is running. */
  recording(ctx, run, there) {
    ctx.globalAlpha = there;
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    for (let y = 0; y < TALL; y += 6) ctx.fillRect(0, y, WIDE, 2);
    ctx.strokeStyle = ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (const [x, y, sx, sy] of [[80, 70, 1, 1], [WIDE - 80, 70, -1, 1], [80, TALL - 70, 1, -1], [WIDE - 80, TALL - 70, -1, -1]] as const) ctx.moveTo(x + 110 * sx, y), ctx.lineTo(x, y), ctx.lineTo(x, y + 90 * sy);
    ctx.moveTo(WIDE / 2 - 28, TALL / 2), ctx.lineTo(WIDE / 2 + 28, TALL / 2), ctx.moveTo(WIDE / 2, TALL / 2 - 28), ctx.lineTo(WIDE / 2, TALL / 2 + 28);
    ctx.stroke();
    ctx.font = 'bold 46px "Baloo 2", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC', 178, 130);
    const seconds = run.frame / 30, two = (n: number) => String(Math.floor(n)).padStart(2, '0');
    ctx.textAlign = 'right';
    ctx.fillText(`00:${two(seconds / 60)}:${two(seconds % 60)}:${two(run.frame % 30)}`, WIDE - 115, 130);
    if (run.frame % 30 < 20) ctx.fillStyle = '#ef4444', ctx.beginPath(), ctx.arc(140, 128, 19, 0, 2 * Math.PI), ctx.fill();
  },
};

/** Whether it is one of these. */
export function drawWhole(ctx: Context, run: Running): boolean {
  const draw = WHOLE[run.effect.name];
  draw?.(ctx, run, swell(run));
  return draw !== undefined;
}
