import { z } from 'zod';
import { contract, type Of } from '#core';

export const FileId = z.string().regex(/^psd_[0-9a-f]{20}$/);

/** One PSD of the library as it is on disk now. A new size or date makes it a new input, so its index is redone. */
export const LibraryFile = contract(
  'LibraryFile',
  1,
  z.object({
    id: FileId,
    name: z.string(),
    bytes: z.number().int().nonnegative(),
    modified: z.number().int(),
  }),
);
export type LibraryFile = Of<typeof LibraryFile>;

/** left, top, right, bottom in pixels. */
export const Box = z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int()]);
export type Box = z.infer<typeof Box>;
