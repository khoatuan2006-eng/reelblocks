import { z } from 'zod';
import { Hex } from './picture-edit.ts';

const coord = z.number().min(-4096).max(4096);
const size = coord.positive();
const paint = { fill: Hex.optional(), stroke: Hex.optional(), width: size.max(100).default(2) };
const shape = z.union([
  z.strictObject({ rect: z.tuple([coord, coord, size, size]), radius: coord.nonnegative().default(0), ...paint }),
  z.strictObject({ ellipse: z.tuple([coord, coord, size, size]), ...paint }),
  z.strictObject({ path: z.string().max(4096).regex(/^M[MLHVQCZmlhvqcz0-9., +\-]+$/), ...paint }),
]).refine(s => s.fill || s.stroke, 'Cần fill hoặc stroke');

export const Drawing = z.strictObject({
  width: z.number().int().min(1).max(2048),
  height: z.number().int().min(1).max(2048),
  layers: z.array(z.strictObject({
    name: z.string().regex(/^[a-z][a-z0-9-]{0,48}$/),
    shapes: z.array(shape).min(1).max(100),
  })).min(1).max(64),
}).refine(d => new Set(d.layers.map(l => l.name)).size === d.layers.length, 'Tên lớp phải khác nhau')
  .refine(d => d.layers.flatMap(l => l.shapes).length <= 400, 'Tối đa 400 hình');
export type Drawing = z.infer<typeof Drawing>;
export interface GeneratedPicture {
  source: string;
  picture: string;
  canvas: [number, number];
  box: [number, number, number, number];
}

