import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { AssetIndex } from './asset-index.ts';
import { FileId } from './library-file.ts';

/** One set of faces of one file. */
export const FaceSet = contract('FaceSet', 1, z.object({ id: FileId, set: z.string().min(1) }));
export type FaceSet = Of<typeof FaceSet>;

/** Every face of a set, numbered. Whoever looks is told no names: a face called "surprised" may be painted angry. */
export const FaceSheet = contract(
  'FaceSheet',
  1,
  z.object({
    id: FileId,
    set: z.string().min(1),
    pages: z.array(z.object({ picture: FileName, faces: z.array(z.object({ n: z.number().int().positive(), path: z.string(), name: z.string() })).min(1) })).min(1),
  }),
);
export type FaceSheet = Of<typeof FaceSheet>;

/** What a face can be used for. A closed list, so that code can put faces of one mood together. */
export const MOODS = ['bình thản', 'vui', 'buồn', 'khóc', 'giận', 'sợ', 'ngạc nhiên', 'ngượng', 'coi thường', 'nghi ngờ', 'lo', 'đau', 'mệt', 'đắc ý', 'nham hiểm', 'khác'] as const;
export type Mood = (typeof MOODS)[number];

export const FaceWord = z.object({ moods: z.array(z.enum(MOODS)).min(1).max(2), shows: z.string().trim().min(1) });
export type FaceWord = z.infer<typeof FaceWord>;

/** What each face of a set shows, as seen by eye. True for every set of the same kind (BLUEPRINT 7.4). */
export const FaceWords = contract(
  'FaceWords',
  1,
  z.object({
    id: FileId,
    set: z.string().min(1),
    faces: z.array(z.object({ path: z.string(), name: z.string(), ...FaceWord.shape })).min(1),
  }),
);
export type FaceWords = Of<typeof FaceWords>;

/** Sets of faces the cast wears and nobody has described yet, one of a file. */
export const FaceTasks = contract('FaceTasks', 1, z.array(z.object({ id: FileId, index: AssetIndex.schema, of: FaceSet.schema })));
export type FaceTasks = Of<typeof FaceTasks>;
