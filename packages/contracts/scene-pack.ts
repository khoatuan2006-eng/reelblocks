import { z } from 'zod';
import { contract, hashOf, FileName, type Of } from '#core';
import { Taken } from './casting.ts';
import { CutId, type FrameSet } from './scene-plan.ts';
import { AssetNeed, MustSeeId, NeedId, Scene, SceneId } from './story-facts.ts';
import { TimingLock } from './timing-lock.ts';

const Text = z.string().trim().min(1);

const Absent = z.array(z.object({ need: NeedId, name: Text }));

/** All a director needs for one scene. What must be seen no longer counts on anything the library lacks. */
export const ScenePack = contract(
  'ScenePack',
  3,
  z.object({
    scene: Scene.schema,
    timing: TimingLock.schema,
    cast: z.array(z.object({ need: AssetNeed.schema, asset: Taken })).min(1),
    /** Wanted by this scene but not in the library. */
    absent: Absent,
  }),
);
export type ScenePack = Of<typeof ScenePack>;

/** All a reviewer may know: what is told, what must be seen, and who is who. Never how the director went about it. */
export const SceneBrief = contract(
  'SceneBrief',
  3,
  z.object({
    scene: Scene.schema,
    /** One picture with everyone and everything, numbered. */
    who: z.object({ picture: FileName, names: z.array(z.object({ need: NeedId, name: Text, looks: Text })).min(1) }),
    /** As in the pack: told to the user beside the scene. */
    absent: Absent,
  }),
);
export type SceneBrief = Of<typeof SceneBrief>;

const Answer = z.object({
  mustSee: MustSeeId,
  verdict: z.enum(['seen', 'not seen', 'unsure']),
  cut: CutId.nullable(),
  /** What is really in the picture there. */
  sees: Text,
});
const Fault = z.object({
  cut: CutId.nullable(),
  /** wrong: a viewer would notice something is off. better: it could be nicer. */
  weight: z.enum(['wrong', 'better']),
  /** Who can mend it: the staging, another asset, or the user. */
  mend: z.enum(['scene', 'asset', 'user']),
  /** The need whose asset has to change, for `asset`. */
  need: NeedId.nullable(),
  what: Text,
});
/** What a reviewer writes. */
export const ReviewDraft = z.object({ answers: z.array(Answer).min(1), faults: z.array(Fault) });
/** `passed` is worked out by code from what was written. */
export const ReviewReport = contract('ReviewReport', 2, ReviewDraft.extend({
  scene: SceneId,
  passed: z.boolean(),
  /** Every cut it is about, with a sign of what was seen and asked there. The same sign again: nothing to judge anew. */
  looked: z.array(z.object({ cut: CutId, sign: z.string() })),
}));
export type ReviewReport = Of<typeof ReviewReport>;

/** Of every cut: the same sign means the same pictures over the same words, asked about the same sights. */
export const signsOf = ({ scene }: SceneBrief, { cuts }: FrameSet): ReviewReport['looked'] =>
  cuts.map(({ faces: _, ...seen }) => ({ cut: seen.cut, sign: hashOf({ seen, asked: scene.beats.find(b => b.id === seen.beat)?.mustSee ?? [] }) }));
