// How a layer looks: its colours, and what it is seen through.
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { HEX, seeThrough } from './colors.ts';
import { buildMoodFilterCss } from './effects/index.mjs';
import { filteredBy } from './filters.ts';
import type { Area } from './gpu.ts';
import { swell, type Running } from './layers.ts';
import { covered, filtered, lifted, sheet, softened, tinted } from './sheets.ts';
import { jitter } from './stage.ts';

/** In units of the place, at strength 1. */
const BLUR = 6;
const MOODS = { memory: 'flashback', 'cold-memory': 'flashback-cold' } as const;


interface Way {
  /** Strength at this frame, at most 1, and as it is. */
  part: number;
  amount: number;
  run: Running;
  unit: number;
  full: boolean;
}

/** `top` over `under`, there by `part`. Both are of the same shape. */
const blended = (under: Canvas, top: Canvas, part: number): Canvas => part >= 1 ? top : sheet(under, ctx => {
  ctx.globalAlpha = 1 - part;
  ctx.drawImage(under, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = part;
  ctx.drawImage(top, 0, 0);
});
/** Drawn on a layer, and nowhere beside it. */
const within = (layer: Canvas, draw: (ctx: ReturnType<Canvas['getContext']>) => void): Canvas => sheet(layer, ctx => {
  ctx.drawImage(layer, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  draw(ctx);
});
/** Parts of a layer drawn elsewhere. Behind one that fills the picture it stays as it was, or its edges would come loose. */
const displaced = (layer: Canvas, full: boolean, draw: (ctx: ReturnType<Canvas['getContext']>) => void): Canvas => sheet(layer, ctx => {
  if (full) ctx.drawImage(layer, 0, 0);
  draw(ctx);
});

/** Red on one side and blue on the other. */
function split(layer: Canvas, far: number, full: boolean): Canvas {
  const one = (color: string) => tinted(layer, color, 1);
  const parts = sheet(layer, ctx => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(one('#ff0000'), -far, 0);
    ctx.drawImage(one('#00ff00'), 0, 0);
    ctx.drawImage(one('#0000ff'), far, 0);
  });
  return displaced(layer, full, ctx => ctx.drawImage(parts, 0, 0));
}

/** A layer with every pixel worked out from its light, which is from 0 to 1. */
function repainted(layer: Canvas, paint: (light: number, x: number, y: number) => number): Canvas {
  const { width, height } = layer, image = layer.getContext('2d').getImageData(0, 0, width, height), { data } = image;
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (data[i + 3]) {
    const times = paint((0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!) / 255, x, y);
    data[i] = data[i]! * times, data[i + 1] = data[i + 1]! * times, data[i + 2] = data[i + 2]! * times;
  }
  return sheet(layer, ctx => ctx.putImageData(image, 0, 0));
}

/** Dots on a slanted grid, larger where it is darker. What is light has none. */
function halftone(layer: Canvas, unit: number): Canvas {
  const turn = Math.PI / Math.max(4, 6 * unit), { width, height } = layer, wave = Float32Array.from({ length: width + 2 * height }, (_, n) => Math.cos((n - height) * turn));
  return repainted(lifted(layer, 0.7), (light, x, y) => {
    const dot = 0.5 + 0.25 * (wave[x + y + height]! + wave[x - y + height]!), over = (0.85 - light) * 0.75 - (1 - dot);
    return 1 - 0.55 * Math.min(1, Math.max(0, over * 5 + 0.5)) * (light < 0.85 ? 1 : 0);
  });
}

/** Few steps of light, like a printed poster. The colours stay what they are. */
const poster = (layer: Canvas): Canvas => filtered(repainted(layer, light => (light > 0.02 ? Math.max(0.1, Math.round(light * 4) / 4) / light : 1)), 'saturate(1.35)');

const OTHERS: Record<string, (layer: Canvas, way: Way) => Canvas> = {
  sepia: (l, { part }) => blended(l, tinted(lifted(filtered(l, 'grayscale(1)'), 0.35), '#edc896', 1), part),
  vivid: (l, { amount }) => filtered(l, `saturate(${(1 + 0.9 * amount).toFixed(3)}) contrast(${(1 + 0.12 * amount).toFixed(3)})`),
  poster: (l, { part }) => blended(l, poster(l), part),
  halftone: (l, { part, unit }) => blended(l, halftone(l, unit), part),
  /** A pencil leaves marks only where light changes within a short way. */
  sketch: (l, { part, unit }) => {
    const gray = filtered(l, 'grayscale(1)'), soft = filtered(softened(gray, 5 * unit), 'invert(1)');
    return blended(l, within(gray, ctx => {
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.drawImage(soft, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(l, 0, 0);
    }), part);
  },
  pixelate: (l, { amount, unit }) => {
    const cell = Math.max(1, 11 * amount * unit), small = createCanvas(Math.ceil(l.width / cell), Math.ceil(l.height / cell)), on = small.getContext('2d');
    on.imageSmoothingQuality = 'medium';
    on.drawImage(l, 0, 0, l.width / cell, l.height / cell);
    return sheet(l, ctx => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, small.width * cell, small.height * cell);
    });
  },
  'rgb-split': (l, { amount, unit, full }) => split(l, 7 * amount * unit, full),
  glitch: (l, { amount, unit, full, run }) => {
    const beat = 2 * Math.floor(run.frame / 3), far = 36 * amount * unit, torn = split(l, 5 * amount * unit, full);
    return displaced(torn, full, ctx => {
      for (let y = 0, i = 0; y < l.height; i++) {
        const high = Math.ceil((8 + 34 * Math.abs(jitter(i + 5, beat))) * unit), off = jitter(i + 90, beat);
        ctx.drawImage(torn, 0, y, l.width, high, Math.abs(off) > 0.55 ? far * off : 0, y, l.width, high);
        y += high;
      }
    });
  },
  wavy: (l, { amount, unit, full, run }) => displaced(l, full, ctx => {
    const high = Math.max(1, Math.round(2 * unit));
    for (let y = 0; y < l.height; y += high) ctx.drawImage(l, 0, y, l.width, high, 6 * amount * unit * Math.sin(y / (17 * unit) + run.frame * 0.22), y, l.width, high);
  }),
  dizzy: (l, { amount, unit, full, run }) => displaced(l, full, ctx => {
    const far = 16 * amount * unit;
    for (const [i, alpha] of [1, 0.5, 0.33].entries()) {
      const way = run.frame * 0.11 + (i * 2 * Math.PI) / 3;
      ctx.globalAlpha = alpha;
      ctx.drawImage(l, far * Math.cos(way), far * 0.5 * Math.sin(way));
    }
  }),
  hologram: (l, { part, unit, run }) => blended(l, within(tinted(lifted(filtered(l, 'grayscale(1)'), 0.7), run.effect.color === 'white' ? HEX.blue : HEX[run.effect.color], 0.85), ctx => {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    const gap = 5 * unit;
    for (let y = ((run.frame * 0.4 * unit) % gap) - gap; y < l.height; y += gap) ctx.fillRect(0, y, l.width, gap * 0.4);
  }), part),
  /** One bright band that runs across. */
  glint: (l, { part, unit, run }) => within(l, ctx => {
    const wide = 90 * unit, x = -l.height * 0.4 - wide + (l.width + l.height * 0.4 + 2 * wide) * run.p, fill = ctx.createLinearGradient(x - wide, 0, x + wide, 0), color = HEX[run.effect.color];
    for (const [at, alpha] of [[0, 0], [0.45, 0.75], [0.55, 0.75], [1, 0]] as const) fill.addColorStop(at, seeThrough(color, alpha * part));
    ctx.transform(1, 0, -0.4, 1, l.height * 0.4, 0);
    ctx.fillStyle = fill;
    ctx.fillRect(x - wide, 0, 2 * wide, l.height);
  }),
};

/** A layer as its looks leave it, one after the other. `unit` is how many pixels a unit of the place takes. `area` is where the thing on it is; null when the layer reaches every edge of the picture, and has to go on doing so. */
export function looked(layer: Canvas, runs: readonly Running[], unit: number, area: Area | null = null): Canvas {
  const full = area === null, where = area ?? ([0, 0, layer.width, layer.height] as const);
  return runs.reduce((now, run) => {
    const { name, color, strength } = run.effect, amount = strength * swell(run), part = Math.min(1, amount);
    if (amount <= 0) return now;
    if (name === 'memory' || name === 'cold-memory') return filtered(now, buildMoodFilterCss({ preset: MOODS[name], opacity: part }));
    if (name === 'negative') return filtered(now, 'grayscale(1) contrast(3) invert(1)');
    if (name === 'darken') return covered(now, '#05070d', 0.6 * part);
    if (name === 'brighten') return lifted(now, 0.6 * amount);
    if (name === 'gray') return filtered(now, `grayscale(${part.toFixed(3)})`);
    if (name === 'tint') return tinted(now, HEX[color], Math.min(1, 0.75 * amount));
    if (name === 'blur') return softened(now, BLUR * amount * unit);
    return OTHERS[name]?.(now, { part, amount, run, unit, full }) ?? filteredBy(name, now, where, amount, run, unit) ?? now;
  }, layer);
}
