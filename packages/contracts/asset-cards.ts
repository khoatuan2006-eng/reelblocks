import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { FileId } from './library-file.ts';

const Text = z.string().trim().min(1);

/** A whole file, "psd_…", or one thing of a file that holds several, "psd_…#3". */
export const CardId = z.string().regex(/^psd_[0-9a-f]{20}(#[1-9]\d*)?$/);

/**
 * character: a person, animal or creature that acts
 * faces:     only loose faces, for bodies of other files
 * place:     somewhere a scene can happen
 * prop:      a thing
 * effect:    light, fire, smoke, splashes, slashes, auras
 * graphic:   lettering, frames, icons, interface
 */
const CardKind = z.enum(['character', 'faces', 'place', 'prop', 'effect', 'graphic']);
export type CardKind = z.infer<typeof CardKind>;

/**
 * own:    faces of this file, moved by `faceSets.shift`
 * shared: a face of the shared sets, put where `sampleFace` is
 * baked:  painted into every pose, or hidden by a mask. Another face on top would spoil it
 * none:   a blank head, and nothing in the file tells where a face goes
 */
const FaceSource = z.enum(['own', 'shared', 'baked', 'none']);

const Card = z.object({
  id: CardId,
  file: FileId,
  /** The file's own name, which often says more than its picture. */
  fileName: z.string(),
  kind: CardKind,
  name: Text,
  looks: Text,
  era: Text,
  art: Text,
  /** Who or what it surely is. Empty when that is only a guess. */
  knownAs: z.array(Text),
  /** Other words to find it by, in Vietnamese and Chinese. */
  words: z.array(Text),
  /** Layers of the things of a file that holds several. Empty: the whole file. */
  layers: z.array(z.string()),
  /** For looking at it again: its pictures and its cells on them. */
  seen: z.array(z.object({ picture: FileName, cells: z.array(z.number().int().positive()).min(1) })).min(1),
  poses: z.number().int().nonnegative(),
  faces: z.number().int().nonnegative(),
  /** Null for everything but a character. */
  faceSource: FaceSource.nullable(),
});
export type AssetCard = z.infer<typeof Card>;

/** What one PSD offers a film, as seen by eye. */
export const AssetCards = contract('AssetCards', 1, z.object({ file: FileId, cards: z.array(Card).min(1) }));
export type AssetCards = Of<typeof AssetCards>;
