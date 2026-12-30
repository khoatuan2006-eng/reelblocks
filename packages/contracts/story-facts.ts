import { z } from 'zod';
import { contract, type Of } from '#core';

/** Short readable names: "samehada", "truong-lao". */
export const NeedId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'mã chỉ gồm chữ thường không dấu, số và gạch nối, ví dụ co-gai-ban-tra. Chỉ mã mới bỏ dấu, tên và lời tả vẫn giữ đủ dấu');
export const SceneId = z.string().regex(/^S\d{2,}$/);
export const BeatId = z.string().regex(/^b\d+$/);
export const MustSeeId = z.string().regex(/^b\d+\.m\d+$/);
const Text = z.string().trim().min(1);
/** The author's words: not blank, and never altered, not even by trimming. */
const Verbatim = z.string().regex(/\S/);

const Kind = z.enum(['role', 'place', 'prop']);

/** The story exactly as its author wrote it. */
export const StorySource = contract('StorySource', 1, z.object({
  title: Text,
  text: Verbatim,
  /** What the episodes before this one gave a picture to. Left out for a story of its own. */
  known: z.array(z.object({ id: NeedId, kind: Kind, name: Text, looks: Text })).min(1).optional(),
}));
export type StorySource = Of<typeof StorySource>;

/** One thing the story needs a picture of. */
const needShape = z.object({
  id: NeedId,
  kind: Kind,
  name: Text,
  looks: Text,
  purpose: Text.optional(),
  must: z.array(Text).optional(),
  nice: z.array(Text).optional(),
  /** The role that carries or wears it, for a prop that belongs to someone. */
  usedBy: NeedId.nullable(),
  neededFor: z.array(MustSeeId),
  quotes: z.array(Verbatim),
});
export const AssetNeed = contract('AssetNeed', 2, needShape);
export type AssetNeed = Of<typeof AssetNeed>;

/** What a viewer has to see while the beat is read. The director stages it and the reviewer looks for it. */
const MustSee = z.object({
  id: MustSeeId,
  kind: z.enum(['object', 'action', 'expression']),
  what: Text,
  /** Ids of `needs`. */
  uses: z.array(NeedId),
  level: z.enum(['must', 'nice']),
});
export type MustSee = z.infer<typeof MustSee>;

const Beat = z.object({
  id: BeatId,
  /** Filled in by code, never typed by a model. */
  quote: Verbatim,
  /** The role that speaks, or null for the narrator. */
  speaker: NeedId.nullable(),
  mustSee: z.array(MustSee).min(1).max(4),
});
export type Beat = z.infer<typeof Beat>;

/** What the lines and the list of sights do not tell, and nobody can act without. */
const Context = z.object({
  /** What has happened up to here, and what this scene is about. */
  story: Text,
  mood: Text,
  /** Of everyone who is there: who they are to the others, what they want, what they feel and where that turns. */
  people: z.array(z.object({ who: NeedId, inside: Text })),
});

const sceneShape = z.object({
  id: SceneId,
  title: Text,
  context: Context,
  /** Every role that is there, also one that only stands by or is called to. Their pictures go to the director. */
  present: z.array(NeedId),
  beats: z.array(Beat).min(1),
});
export const Scene = contract('Scene', 3, sceneShape);
export type Scene = Of<typeof Scene>;

/** Everything the film must show, scene by scene. References between its parts are checked by story.facts. */
export const StoryFacts = contract('StoryFacts', 4, z.object({ needs: z.array(needShape), scenes: z.array(sceneShape).min(1) }));
export type StoryFacts = Of<typeof StoryFacts>;
