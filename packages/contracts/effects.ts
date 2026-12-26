import { z } from 'zod';
import type { Thing } from './scene-plan.ts';

/** A moment of a cut: 0 is its start, 1 its end. */
export const Moment = z.number().min(0).max(1);
export const Spot = z.number().min(-4000).max(8000);
export const Size = z.number().min(4).max(6000);
export const Tilt = z.number().min(-360).max(360);
/** Names a thing on stage. The same name in another cut is the same thing. */
export const ThingName = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'tên chỉ gồm chữ thường không dấu, số và gạch nối');

export const COLORS = ['white', 'yellow', 'orange', 'red', 'purple', 'blue', 'green', 'black'] as const;
export const Color = z.enum(COLORS);
export type Color = z.infer<typeof Color>;

/** By what they lie on. `air` and `spot` are in the scene and may be behind a thing; `look` changes how any layer looks. */
export const EFFECTS = {
  air: ['rain', 'dust', 'smoke', 'sparks', 'embers', 'wind', 'mist', 'sunbeams', 'leaves', 'snow', 'petals', 'falling-leaves', 'feathers', 'ash', 'confetti', 'fireflies', 'bubbles', 'hearts', 'sparkles', 'bokeh', 'fog'],
  /** At (x, y) of the place. */
  spot: ['impact', 'slash', 'cross-slash', 'claw', 'shockwave', 'debris', 'lightning', 'lamp', 'spotlight', 'explosion', 'fire', 'splash', 'poof', 'magic-circle', 'ripple', 'firework', 'lens-flare', 'crack', 'iris'],
  /** Only over the whole picture. */
  whole: ['sunset', 'night', 'alarm', 'tension', 'danger', 'speed-lines', 'focus-lines', 'flash', 'shake', 'vignette', 'letterbox', 'waking', 'fainting', 'old-film', 'underwater', 'frost', 'gloom', 'heartbeat', 'recording'],
  look: ['memory', 'cold-memory', 'negative', 'darken', 'brighten', 'tint', 'gray', 'blur', 'sepia', 'vivid', 'pixelate', 'poster', 'halftone', 'sketch', 'rgb-split', 'glitch', 'wavy', 'dizzy', 'hologram', 'glint', 'ascii', 'bulge', 'pinch', 'crt', 'dots', 'emboss', 'god-rays', 'motion-blur', 'spin-blur', 'zoom-blur', 'reflection', 'pulse-wave', 'twirl', 'color-cycle', 'edges', 'tilt-shift', 'bloom'],
  /** Around the outline that some things have together. */
  around: ['aura', 'outline', 'glow', 'electric', 'rays'],
  body: ['trail', 'silhouette', 'bevel'],
  /** How things go or come, when they do. */
  fade: ['dissolve', 'atom', 'blinds', 'blown-away', 'burn-away', 'cards', 'clock', 'cubism', 'defocus', 'develop', 'dither', 'equalizer', 'filament', 'flower', 'glitch-fade', 'hatch-fade', 'heart-wipe', 'honeycomb', 'ink-blots', 'liquid-fill', 'load-in', 'luminance', 'marble', 'lava', 'pixel-fade', 'plasma', 'pointillism', 'polka', 'powder', 'scan-in', 'scatter', 'scratch-off', 'shred', 'slice-open', 'spiral', 'squares', 'static-fade', 'swirl-away', 'torsion', 'water-drop', 'whirlwind'],
  /** By the head of each. */
  mark: ['shock', 'question', 'anger', 'sweat', 'idea', 'silence', 'love', 'sleep', 'music', 'seeing-stars', 'sigh', 'steam', 'storm-cloud', 'baffled'],
} as const;
export type EffectKind = keyof typeof EFFECTS;

export const Effect = z.object({
  name: z.enum([...EFFECTS.air, ...EFFECTS.spot, ...EFFECTS.whole, ...EFFECTS.look, ...EFFECTS.around, ...EFFECTS.body, ...EFFECTS.fade, ...EFFECTS.mark]),
  /** `others` is the place and every thing but `names`. */
  over: z.enum(['picture', 'place', 'things', 'others']).default('picture'),
  names: z.array(ThingName).max(24).default([]),
  /** Whether what they hold goes with `names`. */
  held: z.boolean().default(true),
  /** Drawn right behind this thing. Null: before all of them. */
  behind: ThingName.nullable().default(null),
  at: Moment.default(0),
  until: Moment.default(1),
  x: Spot.default(640),
  y: Spot.default(360),
  angle: Tilt.default(-22),
  size: Size.default(300),
  /** White is also the colour a thing has by itself: pink petals, orange fire. */
  color: Color.default('white'),
  strength: z.number().min(0).max(2).default(1),
});
export type Effect = z.infer<typeof Effect>;

export const kindOf = (name: Effect['name']): EffectKind => (Object.keys(EFFECTS) as EffectKind[]).find(kind => (EFFECTS[kind] as readonly string[]).includes(name))!;

type Held = Pick<Thing, 'name' | 'on'>;

/** The layers an effect lies on, one by one, in the order of `things`. None for one over the whole picture. */
export function layersOf({ name, over, names, held }: Pick<Effect, 'name' | 'over' | 'names' | 'held'>, things: readonly Held[]): { place: boolean; names: string[] } {
  const holders = (thing: Held): string[] => {
    const found = [thing.name];
    for (let at = things.find(t => t.name === thing.on); at && !found.includes(at.name); at = things.find(t => t.name === at!.on)) found.push(at.name);
    return found;
  };
  // A letter in the hand of someone startled is not startled.
  const meant = (thing: Held) => (held && kindOf(name) !== 'mark' ? holders(thing) : [thing.name]).some(n => names.includes(n));
  if (over === 'picture' || over === 'place') return { place: over === 'place', names: [] };
  return { place: over === 'others', names: things.filter(t => meant(t) === (over === 'things')).map(t => t.name) };
}

/** When a thing fades away or comes out of nothing. */
export function fadeOf({ opacity, steps }: Pick<Thing, 'opacity' | 'steps'>): { at: number; until: number } | null {
  let now = opacity;
  for (const step of [...steps].sort((a, b) => a.at - b.at)) {
    if (step.opacity === undefined) continue;
    if (now < 0.05 !== step.opacity < 0.05) return { at: step.at, until: step.until };
    now = step.opacity;
  }
  return null;
}

/** Objective reasons why an effect cannot be drawn as it is written. */
export function misplaced(effect: Effect, things: readonly Thing[]): string[] {
  const wrong: string[] = [], { name, over, names, behind, at, until } = effect, kind = kindOf(name), about = `hiệu ứng ${name}`;
  if (['air', 'spot', 'whole'].includes(kind) && over !== 'picture') wrong.push(`${about} chỉ đặt lên cả khung: để over là "picture"`);
  if (['around', 'body', 'fade', 'mark'].includes(kind) && over !== 'things') wrong.push(`${about} phải đặt lên vật: để over là "things" và ghi tên vào names`);
  if (behind !== null && kind !== 'air' && kind !== 'spot') wrong.push(`${about} không nằm sau vật được: để behind là null`);
  const listed = over === 'things' || over === 'others';
  if (listed && !names.length) wrong.push(`${about}: over là "${over}" thì names phải có ít nhất một tên`);
  if (!listed && names.length) wrong.push(`${about}: over là "${over}" thì names phải trống`);
  for (const one of [...names, ...(behind === null ? [] : [behind])]) if (!things.some(t => t.name === one)) wrong.push(`${about}: trong cut không có "${one}". Có: ${things.map(t => t.name).join(', ') || 'không có gì'}`);
  if (until < at) wrong.push(`${about} tắt trước khi bật`);
  if (kind === 'fade') for (const thing of things) if (names.includes(thing.name) && !fadeOf(thing)) wrong.push(`${about}: "${thing.name}" không ẩn hay hiện trong cut này`);
  return wrong;
}
