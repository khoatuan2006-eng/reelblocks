import { z } from 'zod';
import { contract, type Of } from '#core';
import { FileId } from './library-file.ts';

/** left, top, right, bottom on the PSD canvas. May reach outside it. */
const Box = z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int()]);

/** `path` finds the layer again in the file: "0/3" is the fourth child of the first top-level layer. */
const LayerRef = z.object({ path: z.string().regex(/^\d+(\/\d+)*$/), name: z.string(), box: Box });

/**
 * How the file is built. This is all its layers can prove; whether an item is a sword or a splash is for the eyes
 * of asset.describe.
 *   character: has a group of poses or of faces
 *   scene:     a picture that fills the canvas, in one layer or painted in several
 *   sheet:     several separate items
 *   single:    one item
 *   merged:    no layers, only the flattened picture
 *   empty:     nothing usable
 */
const Shape = z.enum(['character', 'scene', 'sheet', 'single', 'merged', 'empty']);

/**
 * own:    the file has its own set of faces
 * shared: the file has one sample face; `faceAnchor` says where a face of the shared sets goes
 * unseen: no face layer. The face may be painted into the pose or missing: only looking can tell (asset.describe)
 */
const FaceSource = z.enum(['own', 'shared', 'unseen']);

export type LayerRef = z.infer<typeof LayerRef>;
export type Shape = z.infer<typeof Shape>;
export type FaceSource = z.infer<typeof FaceSource>;

const Readable = z.object({
  status: z.literal('ok'),
  id: FileId,
  name: z.string(),
  canvas: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  shape: Shape,
  poses: z.array(LayerRef),
  faces: z.array(LayerRef.extend({ set: z.string() })),
  faceSource: FaceSource.nullable(),
  faceAnchor: Box.nullable(),
  /** Every other usable top-level layer: each prop of a sheet, each part of a scene, a character's loose parts. */
  items: z.array(LayerRef),
});

const Unreadable = z.object({ status: z.literal('unreadable'), id: FileId, name: z.string(), reason: z.string() });

/** What one PSD contains, read from its layers. It never says what a thing looks like: that is AssetCard. */
export const AssetIndex = contract('AssetIndex', 1, z.discriminatedUnion('status', [Readable, Unreadable]));
export type AssetIndex = Of<typeof AssetIndex>;
