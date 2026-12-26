// Marks by a head. Drawn about (0, 0), some 90 across.
import type { SKRSContext2D as Context } from '@napi-rs/canvas';
import { HEX, INK, mix } from './colors.ts';
import type { Running } from './layers.ts';
import { chance, colorOf, stamp } from './shapes.ts';

const LINE = 3.5;
/** Letters with a drawn line around them. */
function letters(ctx: Context, text: string, x: number, y: number, size: number, fill: string, turn = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.font = `bold ${size}px "Baloo 2", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2 * LINE;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
/** Small things that rise one after another and fade. */
const rising = (run: Running, many: number, lasts: number, draw: (p: number, i: number) => void) => {
  for (let i = 0; i < many; i++) {
    const t = run.local / lasts - i / many, first = t < 0;
    if (!first || run.effect.at === 0) draw(((t % 1) + 1) % 1, i);
  }
};
const fade = (p: number) => Math.min(1, p * 6, (1 - p) * 3);

const MARKS: Record<string, (ctx: Context, run: Running) => void> = {
  love(ctx, run) {
    const color = colorOf(run, '#f43f5e'), beat = 1 + 0.12 * Math.max(0, Math.sin(run.local * 0.4));
    stamp(ctx, 'heart', { x: 0, y: 6, size: 62 * beat, turn: 0.12, fill: color, ink: LINE });
    stamp(ctx, 'dot', { x: -13 * beat, y: -8 * beat, size: 11, fill: mix(color, '#ffffff', 0.75) });
    rising(run, 2, 40, (p, i) => stamp(ctx, 'heart', { x: (i ? 30 : -26) + 8 * Math.sin(p * 9), y: -20 - 56 * p, size: 24, fill: color, alpha: fade(p), ink: LINE * 0.8 }));
  },
  sleep: (ctx, run) => rising(run, 3, 66, (p) => {
    ctx.save();
    ctx.globalAlpha *= fade(p);
    letters(ctx, 'Z', -22 + 52 * p + 7 * Math.sin(p * 8), 34 - 84 * p, 24 + 28 * p, colorOf(run, '#bfdbfe'), 0.2 * Math.sin(p * 6));
    ctx.restore();
  }),
  music(ctx, run) {
    rising(run, 3, 54, (p, i) => {
      const color = run.effect.color === 'white' ? [HEX.yellow, HEX.blue, '#f472b6'][i]! : HEX[run.effect.color];
      ctx.save();
      ctx.globalAlpha *= fade(p);
      ctx.translate(-26 + 26 * i + 12 * Math.sin(p * 7 + i), 34 - 78 * p);
      ctx.rotate(0.22 * Math.sin(p * 9 + i));
      for (const [grow, paint] of [[LINE, INK], [0, color]] as const) {
        ctx.fillStyle = ctx.strokeStyle = paint;
        ctx.lineWidth = 5 + 2 * grow;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath(), ctx.ellipse(-5, 12, 9 + grow, 7 + grow, -0.35, 0, 2 * Math.PI), ctx.fill();
        ctx.beginPath(), ctx.moveTo(2, 11), ctx.lineTo(2, -20), ctx.quadraticCurveTo(14, -16, 13, -3), ctx.stroke();
      }
      ctx.restore();
    });
  },
  sigh(ctx, run) {
    const color = colorOf(run, '#f1f5f9');
    rising(run, 2, 44, p => {
      ctx.save();
      ctx.globalAlpha *= fade(p);
      stamp(ctx, 'cloud', { x: -24 + 58 * p, y: 26 - 22 * p, size: 34 + 38 * p, fill: color, ink: LINE });
      ctx.restore();
    });
  },
  steam(ctx, run) {
    const color = colorOf(run, '#fecaca');
    for (const side of [-1, 1]) rising(run, 3, 24, (p, i) => stamp(ctx, 'cloud', { x: side * (12 + 34 * p), y: 24 - 62 * p + 5 * Math.sin(i), size: 22 + 30 * p, turn: side * 0.4, fill: color, alpha: fade(p), ink: LINE }));
  },
  'storm-cloud'(ctx, run) {
    const color = colorOf(run, '#64748b'), lit = run.local % 26 < 7;
    for (let i = 0; i < 5; i++) {
      const p = (run.local / 16 + chance(i, 1)) % 1;
      ctx.strokeStyle = HEX.blue, ctx.lineWidth = 3.5, ctx.lineCap = 'round', ctx.globalAlpha = 1;
      ctx.beginPath(), ctx.moveTo(-30 + 15 * i, 4 + 36 * p), ctx.lineTo(-33 + 15 * i, 14 + 36 * p), ctx.stroke();
    }
    if (lit) {
      ctx.beginPath();
      for (const [x, y] of [[4, 0], [-10, 26], [0, 26], [-8, 50], [16, 18], [5, 18], [14, 0]] as const) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.lineJoin = 'round', ctx.lineWidth = 2 * LINE, ctx.strokeStyle = INK, ctx.stroke();
      ctx.fillStyle = HEX.yellow, ctx.fill();
    }
    stamp(ctx, 'cloud', { x: 0, y: -14, size: 90, fill: color, ink: LINE });
  },
  baffled(ctx, run) {
    const color = colorOf(run, HEX.yellow), knock = Math.sin(run.local * 0.5) * 0.06;
    letters(ctx, '!', -15, 0, 78, color === HEX.yellow ? HEX.red : color, -0.14 + knock);
    letters(ctx, '?', 19, 0, 74, color, 0.14 - knock);
  },
};

/** Whether it is one of these. */
export function drawMark(ctx: Context, run: Running): boolean {
  const draw = MARKS[run.effect.name], grown = Math.min(1, (run.local + 1) / 6);
  if (!draw) return false;
  ctx.scale(0.5 + 0.5 * grown, 0.5 + 0.5 * grown);
  ctx.globalAlpha = Math.min(1, (run.frames - run.local + 1) / 5);
  draw(ctx, run);
  return true;
}

/** Stars that go round above a head. (0, 0) is the top of the head. */
export function drawSeeingStars(ctx: Context, run: Running): void {
  ctx.globalAlpha = Math.min(1, (run.local + 1) / 6, (run.frames - run.local + 1) / 5);
  const stars = Array.from({ length: 5 }, (_, i) => run.frame * 0.11 + (2 * Math.PI * i) / 5).sort((a, b) => Math.sin(a) - Math.sin(b));
  for (const way of stars) stamp(ctx, 'star', { x: 66 * Math.cos(way), y: -62 + 15 * Math.sin(way), size: 25 + 8 * Math.sin(way), turn: way, fill: colorOf(run, HEX.yellow), ink: LINE * 0.85 });
}
