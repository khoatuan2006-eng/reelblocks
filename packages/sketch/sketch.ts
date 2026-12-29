import { z } from 'zod';
import { BeatId, CutDraft, CutId, Effect, handedOn, Look, Mark, MusicDraft, NeedId, Sound, Spot, stepShape, Thing, ThingName, Words } from '#contracts';

const Text = z.string().trim().min(1);
const Seconds = z.number().min(0).max(600);

/** A time of the scene: a word of a beat as it is read, or the end of an action. Another voice reads at another pace, and it all goes along. */
const OfBeat = z.object({
  beat: BeatId,
  /** One word or a few, as they stand in the beat. Null: the start of the beat. */
  word: Text.nullable().default(null),
  /** Which one, when they are read more than once. */
  nth: z.number().int().min(1).default(1),
  /** So many seconds later. */
  plus: z.number().min(-60).max(600).default(0),
});
export const Time = z.union([OfBeat, z.object({ after: ThingName, plus: OfBeat.shape.plus })]);
export type Time = z.infer<typeof Time>;

/** A place and all that is there when the scene begins, said once. It stays that way until an action changes it. */
const Stage = z.object({
  place: NeedId,
  placePicture: Text,
  /** From the back to the front. What comes later in the scene is there with opacity 0, or beyond the edge. */
  things: z.array(Thing.omit({ steps: true })).max(24),
  covers: CutDraft.shape.covers,
});

const actionShape = stepShape.omit({ at: true, until: true }).extend({
  id: ThingName,
  who: ThingName,
  /** Only needed when more than one stage has somebody of that name. */
  place: NeedId.optional(),
  start: Time,
  /** 0: at once. */
  lasts: Seconds.default(0),
  life: Thing.shape.life.unwrap().optional(),
});
const handed = handedOn as unknown as [(s: object) => boolean, string];
/** Something that happens on a stage, whoever is looking. What it leaves behind lasts. */
export const Action = actionShape.refine(...handed);
export type Action = z.infer<typeof Action>;

/** What a camera has in its picture: a point of the place, or whoever it is to look at, wherever they are by then. */
const Aim = z.union([Look, z.object({
  on: z.array(ThingName).min(1).max(8),
  /** `full`: from head to foot. `medium`: from the hips up. `close`: from the chest up. `detail`: nothing but the face. */
  shot: z.enum(['full', 'medium', 'close', 'detail']),
  /** Off its middle, in units of the place, and so many times closer. */
  dx: Spot.default(0),
  dy: Spot.default(0),
  closer: z.number().min(0.25).max(4).default(1),
})]);
export type Aim = z.infer<typeof Aim>;

/** Only for one cut. The stage does not hear of it. */
const Tweak = z.object({ name: ThingName, hide: z.boolean().default(false), dx: Spot.default(0), dy: Spot.default(0), grow: z.number().min(0.1).max(10).default(1) });
export type Tweak = z.infer<typeof Tweak>;

/** One unbroken view of a stage. It moves nothing there. */
export const CutSketch = z.object({
  id: CutId,
  /** Null: with its beat, as the first cut of each does. It lasts until the next one begins. */
  start: OfBeat.omit({ beat: true }).nullable().default(null),
  place: NeedId,
  camera: CutDraft.shape.camera.extend({ from: Aim, to: Aim.nullable().default(null) }),
  enter: CutDraft.shape.enter,
  tweaks: z.array(Tweak).max(24).default([]),
  /** Bubbles, and effects that belong to the view and not to the place. Moments go from 0 to 1 over the cut. */
  words: z.array(Words).max(6).default([]),
  effects: z.array(Effect).max(10).default([]),
  caption: CutDraft.shape.caption,
});
export type CutSketch = z.infer<typeof CutSketch>;

/** One scene as its director tells it: what is there, what happens, and from where it is seen. */
export const Sketch = z.object({
  stages: z.array(Stage).min(1).max(8),
  actions: z.array(Action).max(200).default([]),
  /** Effects of the place, whichever cuts are on by then. */
  effects: z.array(Effect.omit({ at: true, until: true }).extend({ place: NeedId.optional(), start: Time, lasts: Seconds })).max(60).default([]),
  sounds: z.array(Sound.omit({ at: true }).extend({ start: Time })).max(100).default([]),
  cuts: z.array(CutSketch).min(1),
  marks: z.array(Mark).default([]),
  music: MusicDraft.default([]),
});
export type Sketch = z.infer<typeof Sketch>;

export const sketchOf = (told: unknown): Sketch => Sketch.parse(told);

/** Counted from 1, as on the sheets of an asset. 0 is a picture that is not there any more. */
const Numbered = z.number().int().min(0);
export const StageByNumber = Stage.extend({
  placePicture: Numbered,
  things: z.array(Thing.omit({ steps: true }).extend({ picture: Numbered, face: Numbered.nullable().default(null) })).max(24),
});
export const ActionByNumber = actionShape.extend({ picture: Numbered.optional(), face: Numbered.nullable().optional() }).refine(...handed);
/** The same with numbers for names, for whoever has to choose by looking. It may lack anything while it is being written. */
export const SketchByNumber = Sketch.extend({ stages: z.array(StageByNumber).max(8), actions: z.array(ActionByNumber).max(200).default([]), cuts: z.array(CutSketch).default([]) });
export type SketchByNumber = z.infer<typeof SketchByNumber>;
