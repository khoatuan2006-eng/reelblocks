// What happens at one point of a place. Drawn about (0, 0), 1000 across.
import type { SKRSContext2D as Context } from '@napi-rs/canvas';
import { HEX, INK, mix, seeThrough } from './colors.ts';
import { swell, type Running } from './layers.ts';
import { between, chance, colorOf, stamp } from './shapes.ts';

const TURN = 2 * Math.PI, LINE = 9;
/** Fast at first. */
const out = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
const gone = (p: number, from: number) => Math.min(1, Math.max(0, (1 - p) / (1 - from)));

function disc(ctx: Context, r: number, stops: [number, string][], x = 0, y = 0): void {
  if (r <= 0) return;
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  ctx.fillStyle = fill;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

/** A cloud of balls with one drawn line around all of them. */
function balls(ctx: Context, each: { x: number; y: number; r: number }[], fill: string, shade: string): void {
  for (const [grow, paint, dx, dy] of [[LINE, INK, 0, 0], [0, shade, 0, 0], [0, fill, -0.12, -0.16]] as const) for (const { x, y, r } of each) if (r > 0) stamp(ctx, 'dot', { x: x + dx * r, y: y + dy * r, size: 2 * (dx ? r * 0.84 : r + grow), fill: paint });
}

/** A jagged star with a different length for each point. */
function burst(ctx: Context, points: number, r: number, inner: number, seed: number, fill: string, ink = false): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const way = (Math.PI * i) / points, far = i % 2 ? r * inner : r * between(0.72, 1, chance(i, seed));
    ctx.lineTo(far * Math.cos(way), far * Math.sin(way));
  }
  ctx.closePath();
  if (ink) (ctx.lineWidth = 2 * LINE), (ctx.lineJoin = 'round'), (ctx.strokeStyle = INK), ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A tongue of fire that stands on (0, 0) and is 1 tall. */
function tongue(ctx: Context, lean: number, wide: number): void {
  ctx.beginPath();
  ctx.moveTo(-wide, 0);
  ctx.bezierCurveTo(-wide * 1.5, -0.45, -wide * 0.2 + lean * 0.4, -0.55, lean, -1);
  ctx.bezierCurveTo(wide * 0.5 + lean * 0.4, -0.6, wide * 1.5, -0.4, wide, 0);
  ctx.quadraticCurveTo(0, 0.14, -wide, 0);
  ctx.closePath();
}

const SPOTS: Record<string, (ctx: Context, run: Running) => void> = {
  explosion(ctx, run) {
    const { p, local } = run, color = colorOf(run, HEX.orange), grown = out(p * 2.2), fade = gone(p, 0.6);
    ctx.globalAlpha *= fade;
    balls(ctx, Array.from({ length: 13 }, (_, i) => {
      const way = (TURN * i) / 13 + chance(i, 1), far = between(230, 350, chance(i, 2)) * out(p * 1.4);
      return { x: far * Math.cos(way), y: far * Math.sin(way) - 60 * p, r: between(70, 130, chance(i, 3)) * Math.min(1, grown * 1.1) * between(1, 0.55, p) };
    }), '#6b7280', '#4b5563');
    const heat = gone(p, 0.35) ** 0.6, wobble = Math.floor(local / 2);
    for (const [r, paint, ink] of [[440, color, true], [330, mix(color, HEX.yellow, 0.7), false], [200, '#fffbe6', false]] as const) if (p < 0.8) burst(ctx, 13, r * grown * heat, 0.62, wobble % 4, paint, ink);
    for (let i = 0; i < 16; i++) {
      const way = chance(i, 7) * TURN, far = between(330, 500, chance(i, 8)) * out(p * 1.6);
      stamp(ctx, 'paper', { x: far * Math.cos(way), y: far * Math.sin(way) + 160 * p * p, size: between(18, 46, chance(i, 9)) * (1 - p), turn: way + local * 0.3, fill: i % 2 ? INK : color });
    }
  },
  /** Stands on the point and is as tall as its size. */
  fire(ctx, run) {
    const color = colorOf(run, '#f97316'), t = run.frame;
    ctx.globalAlpha *= swell(run);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    disc(ctx, 700, [[0, seeThrough(color, 0.45)], [1, seeThrough(color, 0)]], 0, -350);
    ctx.restore();
    const flames = [[-210, 0.55], [215, 0.6], [-105, 0.82], [120, 0.78], [0, 1]] as const;
    const each = (size: number, paint: string, ink: boolean) => flames.forEach(([x, tall], i) => {
      const high = 900 * tall * size * (1 + 0.13 * Math.sin(t * 0.42 + i * 2.1) + 0.07 * Math.sin(t * 0.83 + i));
      ctx.save();
      ctx.translate(x * between(1, 0.86, 1 - size), 0);
      ctx.scale(high, high);
      tongue(ctx, 0.13 * Math.sin(t * 0.3 + i * 1.7), 0.17);
      if (ink) (ctx.lineWidth = (2 * LINE) / high), (ctx.lineJoin = 'round'), (ctx.strokeStyle = INK), ctx.stroke();
      ctx.fillStyle = paint;
      ctx.fill();
      ctx.restore();
    });
    each(1, color, true);
    each(1, color, false);
    each(0.68, mix(color, HEX.yellow, 0.75), false);
    each(0.38, '#fffbe6', false);
    for (let i = 0; i < 12; i++) {
      const p = (t / 34 + chance(i, 1)) % 1;
      stamp(ctx, 'dot', { x: between(-240, 240, chance(i, 2)) + 40 * Math.sin(t * 0.12 + i), y: -250 - 850 * p, size: 24 * (1 - p), fill: mix(color, HEX.yellow, 0.5) });
    }
  },
  splash(ctx, run) {
    const { p } = run, color = colorOf(run, '#7dd3fc'), high = Math.sin(Math.PI * Math.min(1, p * 1.25));
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.lineWidth = 16 * (1 - p);
    ctx.strokeStyle = mix(color, '#ffffff', 0.5);
    for (const late of [0, 0.25]) if (p > late) ctx.beginPath(), ctx.arc(0, 0, 480 * out(p - late), 0, TURN), ctx.stroke();
    ctx.restore();
    const crown = (ink: number, paint: string) => {
      ctx.beginPath();
      const wide = 250 * out(p * 2) + 30, many = 7;
      ctx.moveTo(-wide * 0.8, 20);
      for (let i = 0; i < many; i++) {
        const from = -1 + (2 * i) / many, to = -1 + (2 * (i + 1)) / many, mid = (from + to) / 2, tall = between(230, 430, chance(i, 3)) * high * (1 - 0.35 * Math.abs(mid));
        ctx.quadraticCurveTo((from + 0.06) * wide, -tall * 0.4, mid * wide * 1.5, -tall);
        ctx.quadraticCurveTo((to - 0.04) * wide, -tall * 0.4, to * wide * 0.9, -tall * 0.22);
      }
      ctx.lineTo(wide * 0.8, 20);
      ctx.quadraticCurveTo(0, 70, -wide * 0.8, 20);
      if (ink) (ctx.lineWidth = 2 * ink), (ctx.lineJoin = 'round'), (ctx.strokeStyle = INK), ctx.stroke();
      ctx.fillStyle = paint;
      ctx.fill();
    };
    if (high > 0.04) crown(LINE, color);
    for (let i = 0; i < 16; i++) {
      const vx = between(-460, 460, chance(i, 5)), y = -between(500, 1250, chance(i, 6)) * p + 1250 * p * p;
      if (y < 30) stamp(ctx, 'drop', { x: vx * p * 1.1, y, size: between(34, 74, chance(i, 7)) * (1 - 0.4 * p), turn: Math.atan2(vx, 500) * (p < 0.4 ? 1 : -1), fill: mix(color, '#ffffff', 0.35), ink: LINE * 0.7 });
    }
  },
  poof(ctx, run) {
    const { p } = run, color = colorOf(run, '#f8fafc');
    ctx.globalAlpha *= gone(p, 0.55);
    balls(ctx, Array.from({ length: 13 }, (_, i) => {
      if (i === 12) return { x: 0, y: -70 * p, r: 230 * out(p * 5) * between(1, 0.45, p) };
      const way = (TURN * i) / 12, far = (i % 3 ? 300 : 170) * out(p * 1.7);
      return { x: far * Math.cos(way), y: far * 0.8 * Math.sin(way) - 70 * p, r: between(95, 160, chance(i, 1)) * out(p * 5) * between(1, 0.35, p) };
    }), color, mix(color, '#64748b', 0.35));
  },
  'magic-circle'(ctx, run) {
    const color = colorOf(run, HEX.purple), t = run.frame, shown = swell(run) * out((run.local + 1) / 14);
    ctx.globalAlpha *= shown;
    ctx.globalCompositeOperation = 'screen';
    disc(ctx, 520, [[0, seeThrough(color, 0.5)], [0.8, seeThrough(color, 0.2)], [1, seeThrough(color, 0)]]);
    ctx.globalCompositeOperation = 'source-over';
    ctx.scale(0.6 + 0.4 * shown, 0.6 + 0.4 * shown);
    const line = () => {
      ctx.beginPath();
      for (const r of [480, 440, 300, 130]) ctx.moveTo(r, 0), ctx.arc(0, 0, r, 0, TURN);
      for (const [r, step, turn] of [[440, 2, t * 0.012], [300, 1, -t * 0.02]] as const) for (let k = 0; k < step; k++) for (let i = 0; i <= 3; i++) {
        const way = turn + (TURN * i) / 3 + (Math.PI * k) / 3;
        ctx[i ? 'lineTo' : 'moveTo'](r * Math.cos(way), r * Math.sin(way));
      }
      for (let i = 0; i < 24; i++) {
        const way = (TURN * i) / 24 - t * 0.008;
        ctx.moveTo(448 * Math.cos(way), 448 * Math.sin(way));
        ctx.lineTo(472 * Math.cos(way + (i % 3) * 0.035), 472 * Math.sin(way + (i % 3) * 0.035));
      }
      ctx.stroke();
    };
    for (const [wide, paint] of [[26, seeThrough(color, 0.4)], [10, color], [4, mix(color, '#ffffff', 0.85)]] as const) (ctx.lineWidth = wide), (ctx.strokeStyle = paint), line();
  },
  /** Rings on water, seen from the side. */
  ripple(ctx, run) {
    const color = colorOf(run, '#bae6fd');
    ctx.globalAlpha *= swell(run);
    ctx.scale(1, 0.3);
    for (let i = 0; i < 4; i++) {
      const p = (run.local / 54 + i / 4) % 1;
      if (run.local / 54 + i / 4 < 1 && i < 3 && run.effect.at > 0) continue;
      ctx.beginPath();
      ctx.arc(0, 0, 20 + 480 * p, 0, TURN);
      ctx.lineWidth = 26 * (1 - p) + 4;
      ctx.strokeStyle = seeThrough(mix(color, '#ffffff', 0.4), 0.95 * (1 - p) * Math.min(1, p * 8));
      ctx.stroke();
    }
  },
  firework(ctx, run) {
    const { p } = run, color = colorOf(run, HEX.yellow), rise = 0.22;
    ctx.lineCap = 'round';
    if (p < rise) {
      const y = 900 * (1 - out(p / rise));
      ctx.lineWidth = 12;
      ctx.strokeStyle = seeThrough(color, 0.7);
      ctx.beginPath(), ctx.moveTo(0, y + 130), ctx.lineTo(0, y), ctx.stroke();
      return disc(ctx, 60, [[0, '#ffffff'], [0.3, color], [1, seeThrough(color, 0)]], 0, y);
    }
    const q = (p - rise) / (1 - rise);
    ctx.globalCompositeOperation = 'screen';
    disc(ctx, 520, [[0, seeThrough(color, 0.6 * (1 - q) ** 2)], [1, seeThrough(color, 0)]]);
    ctx.globalCompositeOperation = 'source-over';
    for (const [ring, paint] of [[1, color], [0.66, mix(color, '#ffffff', 0.6)], [0.34, mix(color, HEX.red, 0.5)]] as const) for (let i = 0; i < 22 * ring + 4; i++) {
      const many = Math.ceil(22 * ring + 4), way = (TURN * i) / many + ring, far = (at: number) => 480 * ring * out(at * 1.15), at = (s: number) => [far(s) * Math.cos(way), far(s) * Math.sin(way) + 150 * s * s] as const;
      const [x, y] = at(q), [x0, y0] = at(Math.max(0, q - 0.14));
      ctx.strokeStyle = seeThrough(paint, gone(q, 0.45));
      ctx.lineWidth = 11;
      ctx.beginPath(), ctx.moveTo(x0, y0), ctx.lineTo(x, y), ctx.stroke();
      stamp(ctx, 'glint', { x, y, size: 58 * (1 - q * 0.6), fill: '#ffffff', alpha: gone(q, 0.45) * (chance(i, Math.floor(run.local / 3)) > 0.3 ? 1 : 0.3) });
    }
  },
  /** What hits the glass of the picture. */
  crack(ctx, run) {
    const grown = out((run.local + 1) / 5), rays = 17;
    ctx.globalAlpha *= run.effect.until === 1 ? 1 : gone(run.p, 0.8);
    /** Where a crack is after so many of its bends. Each bends its own way. */
    const point = (i: number, bend: number): [number, number] => {
      const own = i % rays, far = between(150, 520, chance(own, 2) ** 1.4) * grown * (bend / 5) * between(0.85, 1.15, chance(own * 7 + bend, 5)), way = (TURN * own) / rays + 0.3 * (chance(own, 1) - 0.5) + 0.3 * (chance(own * 5 + bend, 3) - 0.5) * (bend > 0 ? 1 : 0);
      return [far * Math.cos(way), far * Math.sin(way)];
    };
    // Splinters round the hole, some clear and some not.
    for (let i = 0; i < rays; i++) if (chance(i, 6) > 0.35) {
      const last = chance(i, 7) > 0.7 ? 3 : 2;
      ctx.fillStyle = `rgba(255,255,255,${between(0.1, 0.5, chance(i, 8))})`;
      ctx.beginPath(), ctx.moveTo(...point(i, 0)), ctx.lineTo(...point(i, last)), ctx.lineTo(...point(i + 1, last - 1)), ctx.closePath(), ctx.fill();
    }
    /** Thin wedges, widest at the hole. */
    const wedges = (more: number) => {
      for (let i = 0; i < rays; i++) {
        const points = [0, 1, 2, 3, 4, 5].map(bend => point(i, bend)), sides = [1, -1].map(side => points.map(([x, y], bend): [number, number] => {
          const way = (TURN * i) / rays + Math.PI / 2, wide = side * (more + 5 * (1 - bend / 5));
          return [x + wide * Math.cos(way), y + wide * Math.sin(way)];
        }));
        ctx.beginPath();
        for (const [x, y] of [...sides[0]!, ...sides[1]!.reverse()]) ctx.lineTo(x, y);
        ctx.closePath(), ctx.fill();
        const [x, y] = point(i, 3), fork = (TURN * i) / rays + (chance(i, 9) > 0.5 ? 0.6 : -0.6), long = 150 * chance(i, 10) * grown;
        ctx.beginPath(), ctx.moveTo(x - more, y - more), ctx.lineTo(x + long * Math.cos(fork), y + long * Math.sin(fork)), ctx.lineTo(x + more + 3, y + more + 3), ctx.closePath(), ctx.fill();
      }
      for (let i = 0; i < rays; i++) if (chance(i, 11) > 0.45) {
        const [x0, y0] = point(i, 2), [x1, y1] = point(i + 1, 2);
        ctx.beginPath(), ctx.moveTo(x0, y0), ctx.lineTo(x1 + more, y1 + more), ctx.lineTo(x1 - more - 2, y1 - more - 2), ctx.closePath(), ctx.fill();
      }
    };
    ctx.fillStyle = 'rgba(15,23,42,0.7)', wedges(4);
    ctx.fillStyle = colorOf(run, '#ffffff'), wedges(0.8);
  },
};

/** Whether it is one of these. The canvas is 1920 x 1080 here, and `size` is counted in that. */
export function drawSpot(ctx: Context, run: Running, x: number, y: number, size: number): boolean {
  const { name, strength } = run.effect;
  if (name === 'iris') return iris(ctx, run, x, y, size), true;
  if (name === 'lens-flare') return flare(ctx, run, x, y, size), true;
  if (!SPOTS[name]) return false;
  ctx.translate(x, y);
  ctx.scale(size / 1000, size / 1000);
  ctx.globalAlpha = Math.min(1, strength);
  SPOTS[name](ctx, run);
  return true;
}

/** The picture closes to a circle, as at the end of an old cartoon. */
function iris(ctx: Context, run: Running, x: number, y: number, size: number): void {
  const closed = Math.min(1, run.p * 1.6), r = between(2300, size / 2, closed * closed * (3 - 2 * closed));
  ctx.fillStyle = colorOf(run, '#000000');
  ctx.beginPath();
  ctx.rect(0, 0, 1920, 1080);
  ctx.arc(x, y, r, 0, TURN, true);
  ctx.fill('evenodd');
}

function flare(ctx: Context, run: Running, x: number, y: number, size: number): void {
  const color = colorOf(run, '#fde68a'), r = size / 2;
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = Math.min(1, run.effect.strength) * swell(run) * (0.92 + 0.08 * Math.sin(run.frame * 0.2));
  disc(ctx, r * 1.5, [[0, '#ffffff'], [0.12, mix(color, '#ffffff', 0.5)], [0.4, seeThrough(color, 0.35)], [1, seeThrough(color, 0)]], x, y);
  for (const [turn, long] of [[0, 3.4], [Math.PI / 2, 1.6], [Math.PI / 4, 1.1], [-Math.PI / 4, 1.1]] as const) stamp(ctx, 'glint', { x, y, size: long * r, turn, wide: 0.16, fill: seeThrough(mix(color, '#ffffff', 0.6), 0.7) }), stamp(ctx, 'dot', { x, y, size: long * r, turn: turn + Math.PI / 2, wide: 0.012, fill: seeThrough(color, 0.7) });
  // Reflections lie on the line through the middle of the picture.
  for (const [at, big, tone] of [[0.55, 0.3, '#93c5fd'], [0.9, 0.14, '#fca5a5'], [1.35, 0.5, '#86efac'], [1.75, 0.22, '#c4b5fd'], [2.05, 0.8, '#fcd34d']] as const) {
    const gx = x + (960 - x) * at, gy = y + (540 - y) * at, wide = r * big;
    disc(ctx, wide, [[0, seeThrough(tone, 0.12)], [0.8, seeThrough(tone, 0.3)], [0.92, seeThrough(tone, 0.36)], [1, seeThrough(tone, 0)]], gx, gy);
  }
}
