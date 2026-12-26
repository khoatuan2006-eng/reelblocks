// Looks made by the programs of pixi-filters 5.3.0 (MIT, licence in `shaders/filters`).
import type { Canvas } from '@napi-rs/canvas';
import { patched, shaded, shaderAt, type Area, type Uniform } from './gpu.ts';
import type { Running } from './layers.ts';
import { covered, lifted, sheet, softened } from './sheets.ts';

interface Asked {
  amount: number;
  run: Running;
  /** Pixels in a unit of the place. */
  unit: number;
  width: number;
  height: number;
}
const middle = ({ width, height }: Asked) => [width / 2, height / 2], reach = ({ width, height }: Asked) => Math.min(width, height) / 2, int = (value: number) => ({ int: value });
const EDGES = [-1, -1, -1, -1, 8, -1, -1, -1, -1];

/** Which program each look uses, and with what. */
const FILTERS: Record<string, (asked: Asked) => [program: string, uniforms: Record<string, Uniform>]> = {
  ascii: ({ unit }) => ['ascii', { pixelSize: 9 * unit }],
  bevel: ({ unit, amount }) => ['bevel', { transformX: 2.6 * unit * amount, transformY: 2.6 * unit * amount, lightColor: [1, 1, 1], lightAlpha: 0.75, shadowColor: [0, 0, 0], shadowAlpha: 0.6 }],
  bulge: a => ['bulge', { radius: reach(a) * 1.1, strength: Math.min(1, 0.7 * a.amount), center: [0.5, 0.5] }],
  pinch: a => ['bulge', { radius: reach(a) * 1.1, strength: -Math.min(1, 0.7 * a.amount), center: [0.5, 0.5] }],
  crt: ({ unit, amount, run }) => ['crt', { curvature: 1.4, lineWidth: 3 * unit, lineContrast: 0.32 * amount, verticalLine: false, noise: 0.16 * amount, noiseSize: 1.5 * unit, vignetting: 0.28, vignettingAlpha: Math.min(1, 0.9 * amount), vignettingBlur: 0.3, seed: (run.frame % 97) / 97 + 0.01, time: run.frame * 0.5 }],
  dots: ({ unit }) => ['dots', { angle: 5, scale: 0.9 / unit, grayscale: false }],
  emboss: ({ amount }) => ['emboss', { strength: 5 * amount }],
  'god-rays': ({ amount, run, width, height }) => ['god-rays', { light: [Math.cos(0.52), Math.sin(0.52)], parallel: true, aspect: height / width, gain: 0.55, lacunarity: 2.5, time: run.frame * 0.02, alpha: 1.7 * amount }],
  'motion-blur': ({ amount, unit }) => ['motion-blur', { uVelocity: [46 * amount * unit, 0], uKernelSize: int(25), uOffset: 0 }],
  'spin-blur': a => ['spin-blur', { uRadian: 0.22 * a.amount, uCenter: middle(a), uRadius: -1, uKernelSize: int(25) }],
  'zoom-blur': a => ['zoom-blur', { uCenter: middle(a), uStrength: 0.22 * a.amount, uInnerRadius: reach(a) * 0.25, uRadius: -1 }],
  /** The lower half turns into water that mirrors the upper. */
  reflection: ({ amount, unit, run }) => ['reflection', { mirror: true, boundary: 0.62, amplitude: [0, 7 * amount * unit], waveLength: [40 * unit, 100 * unit], alpha: [1, 1], time: run.frame * 0.16 }],
  'pulse-wave': a => ['pulse-wave', { center: middle(a), amplitude: 26 * a.amount * a.unit, wavelength: 150 * a.unit, brightness: 1.25, speed: 1, radius: -1, time: (((a.run.local % 40) + 1) / 40) * Math.hypot(a.width, a.height) * 0.62 }],
  twirl: a => ['twirl', { radius: reach(a), angle: 2.6 * a.amount * Math.sin(a.run.local * 0.09 + 0.5), offset: middle(a) }],
  'color-cycle': ({ amount, run }) => ['color-cycle', { uHue: run.frame * 0.12, uAlpha: Math.min(1, amount), uColorize: false, uSaturation: 0.15, uLightness: 0 }],
  edges: ({ unit, width, height }) => ['convolve', { texelSize: [unit / width, unit / height], matrix: EDGES }],
};

/** A layer as one of these looks leaves it, or null when it is not one of them. `area` is where on the canvas there is something to change. */
export function filteredBy(name: string, layer: Canvas, area: Area, amount: number, run: Running, unit: number): Canvas | null {
  const [, , width, height] = area, asked: Asked = { amount, run, unit, width, height }, seen = (from: Canvas, program: string, uniforms: Record<string, Uniform>) => patched(from, area, shaded(from, area, shaderAt(`filters/${program}.frag`), uniforms));
  if (name === 'tilt-shift') {
    // Sharp along the middle, and softer the further up or down.
    const once = (from: Canvas, delta: number[]) => seen(from, 'tilt-shift', { blur: 26 * amount * unit, gradientBlur: height * 0.5, start: [0, height * 0.5], end: [width, height * 0.5], delta, texSize: [width, height] });
    return once(once(layer, [1, 0]), [0, 1]);
  }
  if (name === 'bloom') {
    const bright = softened(seen(layer, 'bright', { threshold: 0.5 }), 11 * unit);
    return sheet(layer, ctx => {
      ctx.drawImage(layer, 0, 0);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(1, 0.85 * amount);
      ctx.drawImage(bright, 0, 0);
    });
  }
  const filter = FILTERS[name];
  if (!filter) return null;
  const [program, uniforms] = filter(asked), made = seen(name === 'ascii' ? lifted(layer, 1.4) : layer, program, uniforms);
  // Letters and edges are light on nothing: they need a dark ground.
  return name === 'ascii' || name === 'edges' ? sheet(layer, ctx => {
    ctx.drawImage(covered(layer, '#070a12', name === 'ascii' ? 0.8 : 0.94), 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(made, 0, 0);
  }) : made;
}
