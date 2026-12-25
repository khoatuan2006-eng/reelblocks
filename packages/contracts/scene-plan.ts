import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { Box } from './library-file.ts';
import { BeatId, NeedId, SceneId } from './story-facts.ts';

/**
 * Places are 1280 x 720 units large, and so is every picture shown to a director or a reviewer. With the camera at
 * (640, 360) and zoom 1, a point of the place and the pixel it is seen at are the same numbers.
 */
export const VIEW = { width: 1280, height: 720 } as const;

const Text = z.string().trim().min(1);
/** A moment of a cut: 0 is its start, 1 its end. */
const Moment = z.number().min(0).max(1);
const Spot = z.number().min(-4000).max(8000);
const Size = z.number().min(4).max(6000);
const Tilt = z.number().min(-360).max(360);

export const CutId = z.string().regex(/^b\d+\.[1-9]\d*$/);
/** Names a thing on stage. The same name in another cut is the same thing. */
const ThingName = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'tên chỉ gồm chữ thường không dấu, số và gạch nối');

const Look = z.object({ x: Spot, y: Spot, zoom: z.number().min(1).max(6) });

const stepShape = z.object({
  at: Moment,
  /** Equal to `at`: at once. */
  until: Moment,
  how: z.enum(['steady', 'ease', 'rush', 'walk', 'run', 'hop', 'fall', 'pop']).default('ease'),
  picture: Text.optional(),
  face: Text.nullable().optional(),
  mirror: z.boolean().optional(),
  x: Spot.optional(),
  y: Spot.optional(),
  size: Size.optional(),
  tilt: Tilt.optional(),
  opacity: Moment.optional(),
  /** Another holder from `at` on, together with a spot of theirs. Null: let go, to come to rest at x, y and tilt. */
  on: ThingName.nullable().optional(),
  /** Alone: another spot of the same holder. */
  spot: ThingName.optional(),
  behind: z.boolean().optional(),
});
type StepShape = Omit<z.infer<typeof stepShape>, 'picture' | 'face'>;
const forward = [(s: StepShape) => s.until >= s.at, 'until phải từ at trở đi'] as const;
const handedOn = [
  (s: StepShape) => (s.on === null ? s.spot === undefined && s.x !== undefined && s.y !== undefined && s.tilt !== undefined : s.on === undefined || s.spot !== undefined),
  'on là null (tháo ra) thì phải ghi x, y, tilt là nơi vật dừng lại và không có spot; on là tên người cầm thì phải ghi spot',
] as const;
const Step = stepShape.refine(...forward).refine(...handedOn);
export type Step = z.infer<typeof Step>;

const Thing = z.object({
  name: ThingName,
  what: NeedId,
  /** One of the names the asset gives its pictures and faces. */
  picture: Text,
  face: Text.nullable().default(null),
  /** Where a role puts its feet, or the centre of a prop, in the place. At a spot: how far off that spot, before its holder moves. */
  x: Spot,
  y: Spot,
  /** Height of a role standing upright, or the longer side of a prop. Grows and shrinks with a holder. */
  size: Size,
  mirror: z.boolean().default(false),
  tilt: Tilt.default(0),
  opacity: Moment.default(1),
  /** Name of the thing it is held by or stuck to, whose every move it follows. */
  on: ThingName.nullable().default(null),
  /** The marked spot of `on` it sits at, found again in every pose. Null: it sticks to the body where it lies, as a wound does. */
  spot: ThingName.nullable().default(null),
  /** The marked spot of its own that is put there. Null: its centre. */
  grip: ThingName.nullable().default(null),
  /** At a spot: right behind its holder instead of right before them. */
  behind: z.boolean().default(false),
  life: z.enum(['still', 'breathe', 'talk', 'tremble', 'float']).default('still'),
  shadow: z.boolean().default(false),
  steps: z.array(Step).max(8).default([]),
});
export type Thing = z.infer<typeof Thing>;

/** A named spot on one picture of an asset, such as the right hand of a pose or the hilt of a sword, in pixels of the asset's canvas. */
export const Mark = z.object({
  what: NeedId,
  picture: Text,
  spot: ThingName,
  x: z.number(),
  y: z.number(),
  /** Which way it points. 0 is upright. */
  tilt: Tilt.default(0),
});
export type Mark = z.infer<typeof Mark>;

export const COLORS = ['white', 'yellow', 'orange', 'red', 'purple', 'blue', 'green', 'black'] as const;
const Color = z.enum(COLORS);
export type Color = z.infer<typeof Color>;

const Words = z.object({
  /** The first four are bubbles. `sound` is drawn noise ("RẦM"), `sign` a line on a plate, as for a place or a date. */
  kind: z.enum(['speech', 'shout', 'thought', 'whisper', 'sound', 'sign']),
  text: Text,
  /** Name of the thing that says it. The tail of the bubble points there. */
  by: ThingName.nullable().default(null),
  /** Centre, in pixels of the picture: words stay put while the camera moves. */
  x: Spot,
  y: Spot,
  /** Widest a line may get. A `sound` is drawn exactly this wide. */
  width: z.number().min(60).max(1200).default(360),
  tilt: Tilt.default(0),
  /** For `sound`. */
  color: Color.default('yellow'),
  at: Moment.default(0),
  until: Moment.default(1),
});
export type Words = z.infer<typeof Words>;

export const EFFECTS = {
  /** Over the whole picture. */
  screen: ['rain', 'dust', 'smoke', 'sparks', 'embers', 'wind', 'mist', 'sunbeams', 'leaves', 'sunset', 'night', 'alarm', 'tension', 'danger', 'memory', 'cold-memory', 'speed-lines', 'focus-lines', 'flash', 'negative', 'shake', 'darken'],
  /** At (x, y) of the place. */
  spot: ['impact', 'slash', 'cross-slash', 'claw', 'shockwave', 'debris', 'lightning', 'lamp', 'spotlight'],
  /** On the thing called `on`. */
  thing: ['aura', 'trail', 'silhouette', 'shock', 'question', 'anger', 'sweat', 'idea', 'silence'],
} as const;

const Effect = z.object({
  name: z.enum([...EFFECTS.screen, ...EFFECTS.spot, ...EFFECTS.thing]),
  at: Moment.default(0),
  until: Moment.default(1),
  x: Spot.default(640),
  y: Spot.default(360),
  angle: Tilt.default(-22),
  size: Size.default(300),
  on: ThingName.nullable().default(null),
  color: Color.default('white'),
  strength: z.number().min(0).max(2).default(1),
});
export type Effect = z.infer<typeof Effect>;

const Sound = z.object({ name: Text, at: Moment.default(0), volume: z.number().min(0).max(2).default(1) });

/** One unbroken view, as a director writes it. */
export const CutDraft = z.object({
  id: CutId,
  /** How much of its beat it takes, next to the other cuts of that beat. */
  share: z.number().positive().max(100),
  place: NeedId,
  placePicture: Text,
  camera: z.object({
    from: Look,
    /** Null: the camera stands still. */
    to: Look.nullable().default(null),
    how: z.enum(['steady', 'ease', 'rush']).default('ease'),
  }),
  /** How it follows the cut before it. */
  enter: z.enum(['cut', 'dissolve', 'black', 'white', 'wipe-left', 'wipe-right']).default('cut'),
  /** From the back to the front: a later thing covers an earlier one. */
  things: z.array(Thing).max(24),
  /** Parts of the place that stand before a thing, as a counter before a shopkeeper. They cover `over` and all things further back. */
  covers: z.array(z.object({ over: ThingName, points: z.array(z.tuple([Spot, Spot])).min(3).max(24) })).max(4).default([]),
  words: z.array(Words).max(6).default([]),
  effects: z.array(Effect).max(10).default([]),
  /** Whether the words being read run along the bottom. */
  caption: z.boolean().default(true),
  sounds: z.array(Sound).max(8).default([]),
});
export type CutDraft = z.infer<typeof CutDraft>;

/** Counted from 1, as on the sheets of an asset. */
const Numbered = z.number().int().min(1);
/** The same cut with numbers for names, for whoever has to choose by looking. */
export const CutByNumber = CutDraft.extend({
  placePicture: Numbered,
  things: z.array(Thing.extend({
    picture: Numbered,
    face: Numbered.nullable().default(null),
    steps: z.array(stepShape.extend({ picture: Numbered.optional(), face: Numbered.nullable().optional() }).refine(...forward).refine(...handedOn)).max(8).default([]),
  })).max(24),
});
export type CutByNumber = z.infer<typeof CutByNumber>;

const ENTERING: Record<CutDraft['enter'], number> = { cut: 0, dissolve: 14, black: 20, white: 16, 'wipe-left': 12, 'wipe-right': 12 };
/** Frames before nothing is left of the cut before it. */
export const entryOf = ({ enter, frames }: { enter: CutDraft['enter']; frames: number }): number => Math.min(ENTERING[enter], Math.floor(frames / 2));

const Music = z.object({
  name: Text,
  from: CutId,
  /** Its last cut. Null: to the end of the scene. */
  until: CutId.nullable().default(null),
  volume: z.number().min(0).max(2).default(1),
});
/** Music and sounds of a place, under everything else. */
export const MusicDraft = z.array(Music).max(6);
export type MusicDraft = z.infer<typeof MusicDraft>;

export const Cut = CutDraft.omit({ share: true, sounds: true }).extend({
  beat: BeatId,
  frames: z.number().int().positive(),
  sounds: z.array(Sound.extend({ file: FileName })),
});
export type Cut = z.infer<typeof Cut>;

/** How one scene is staged, cut by cut. */
export const ScenePlan = contract('ScenePlan', 2, z.object({ scene: SceneId, cuts: z.array(Cut).min(1), marks: z.array(Mark), music: z.array(Music.extend({ file: FileName, kind: z.enum(['music', 'place']) })) }));
export type ScenePlan = Of<typeof ScenePlan>;

/** Every cut as a viewer sees it: its start, middle and end, and more moments when something shows only between those. */
export const FrameSet = contract(
  'FrameSet',
  4,
  z.object({
    scene: SceneId,
    cuts: z.array(z.object({
      cut: CutId,
      beat: BeatId,
      seconds: z.number().positive(),
      /** The words read while the cut is on. */
      heard: z.string(),
      shots: z.array(z.object({ moment: Moment, picture: FileName })).min(1),
      /** Every face anyone wears in this cut, once, in the shot where it is largest: which shot, counted from 0, and where in its picture. */
      faces: z.array(z.object({ shot: z.number().int().nonnegative(), box: Box })),
    })).min(1),
  }),
);
export type FrameSet = Of<typeof FrameSet>;

const Standing = Thing.pick({ name: true, what: true, picture: true, face: true, x: true, y: true, size: true, mirror: true, tilt: true, on: true, spot: true, grip: true, behind: true });
/** What stands where and who holds what when a scene ends, for every place seen so far, and every spot marked. The next scene starts from here. */
export const SceneState = contract('SceneState', 2, z.object({ marks: z.array(Mark), places: z.array(z.object({ place: NeedId, scene: SceneId, things: z.array(Standing) })) }));
export type SceneState = Of<typeof SceneState>;
