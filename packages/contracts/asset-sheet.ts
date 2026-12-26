import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { Box, FileId } from './library-file.ts';

const Cell = z.object({
  /** Drawn in the corner of the cell. Unique in the whole sheet. */
  n: z.number().int().positive(),
  /**
   * whole: the picture as its artist saved it
   * pose:  the character wearing a face and its loose parts
   * head:  the head before any face is put on it. Eyes seen here are painted into the poses, and a face would double them
   * face:  one face, close up
   * item:  one layer of `items`
   */
  shows: z.enum(['whole', 'pose', 'head', 'face', 'item']),
  name: z.string(),
  /** Where the cell is on the picture, so that it can be cut out again. */
  at: Box,
  /** Paths of the layers drawn, lowest first. Empty for `whole`. */
  layers: z.array(z.string()),
});

/** What to look at to know what one PSD shows. Usually one picture; a file with many items takes several. */
export const AssetSheet = contract(
  'AssetSheet',
  2,
  z.object({
    id: FileId,
    pages: z
      .array(z.object({ picture: FileName, width: z.number().int().positive(), height: z.number().int().positive(), cells: z.array(Cell).min(1) }))
      .min(1),
  }),
);
export type AssetSheet = Of<typeof AssetSheet>;
export type SheetCell = z.infer<typeof Cell>;
