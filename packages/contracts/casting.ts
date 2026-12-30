import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { AssetCard, CardId } from './asset-cards.ts';
import { FaceWord } from './faces.ts';
import { Box, FileId } from './library-file.ts';
import { AssetNeed, MustSeeId, NeedId, SceneId } from './story-facts.ts';

const Text = z.string().trim().min(1);

/** One picture with a clear background. `box` is its place on the canvas, whose size may differ from its pixels. */
const Cutout = z.object({ name: z.string(), picture: FileName, box: Box });
export type Cutout = z.infer<typeof Cutout>;

/** An asset taken out of the library, ready to be staged. */
export const Taken = z.object({
  // Generated art is local to a film. Never accept its id in a library lookup.
  card: z.union([AssetCard, AssetCard.extend({
    id: z.string().regex(/^gen_[0-9a-f]{64}$/),
    file: FileName.regex(/\.svg$/),
    kind: z.literal('prop'),
  }), AssetCard.extend({
    // Added by the user, for this film. No library lookup knows it either.
    id: z.string().regex(/^own_[0-9a-f]{64}$/),
    file: FileName.regex(/\.png$/),
    kind: z.enum(['prop', 'place']),
  })]),
  canvas: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  /** The poses of a character, the views of a thing, or the one picture of a place. Names differ, also among `faces`. In both lists the usual one comes first. */
  pictures: z.array(Cutout).min(1),
  /** Faces that go over any pose, already moved to where the head is. */
  faces: z.array(Cutout.extend({
    set: z.string(),
    /** The layer it was cut from. */
    from: z.object({ file: FileId, path: z.string() }).optional(),
    /** What it shows, as seen by eye. Its name does not tell. */
    word: FaceWord.optional(),
  })),
  /** Masks, glasses, helmets: over the face, on every pose. */
  worn: z.array(Cutout),
});
export type Taken = z.infer<typeof Taken>;

/** A card that was looked at and turned down. `seen` is where to look at it, so the user can still take it. */
const Passed = z.object({ card: CardId, name: Text, why: Text, seen: AssetCard.shape.seen.element });

/** What plays one need of the story. No asset is a valid answer: a near miss would put a wrong thing into the film. */
export const CastChoice = contract(
  'CastChoice',
  4,
  z.object({
    need: AssetNeed.schema,
    asset: Taken.nullable(),
    why: Text,
    /** What has to be changed on its pictures before it fits. Null: nothing. */
    mend: Text.nullable(),
    /** The asset as the library has it, once `asset` is a changed copy of it. */
    before: Taken.nullable(),
    passed: z.array(Passed),
  }),
);
export type CastChoice = Of<typeof CastChoice>;

/** What the user added for needs the library has nothing for. */
export const AddedAssets = contract('AddedAssets', 1, z.array(z.object({ need: NeedId, asset: Taken })));
export type AddedAssets = Of<typeof AddedAssets>;

/** What the episodes of a series before this one were cast with. */
export const KeptAssets = contract('KeptAssets', 1, z.array(z.object({ need: NeedId, kind: z.enum(['role', 'place', 'prop']), name: Text, looks: Text, asset: Taken })));
export type KeptAssets = Of<typeof KeptAssets>;

/** Something the story must show and nothing can play. */
const Gap = z.object({
  need: NeedId,
  lost: z.array(z.object({ mustSee: MustSeeId, scene: SceneId, what: Text })).min(1),
});

export const CastingLock = contract(
  'CastingLock',
  6,
  z.object({
    choices: z.array(CastChoice.schema),
    gaps: z.array(Gap),
    /** Scenes none of whose places has a picture. They cannot be built, and are all the user is asked about a casting. */
    nowhere: z.array(SceneId),
    /** Worth knowing. They stop nothing. */
    remarks: z.array(Text),
  }),
);
export type CastingLock = Of<typeof CastingLock>;

/** What a role has to show on its face, in the words of the story. */
export const Acts = contract('Acts', 1, z.array(z.string()));
/** What an earlier episode had for this need, or null. */
export const Kept = contract('Kept', 1, Taken.nullable());
/** One question for the caster per need. */
export const CastAsks = contract('CastAsks', 3, z.array(z.object({ id: NeedId, need: AssetNeed.schema, acts: Acts.schema, kept: Kept.schema })));
