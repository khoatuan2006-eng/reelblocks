import { z } from 'zod';
import { problemsOf } from '#core';
import { SketchByNumber } from './sketch.ts';

const Change = z.object({
  at: z.string().trim().min(1).describe('Đường tới trường cần đổi. Nơi gọi bằng mã, vật bằng name, hành động và cut bằng id, danh sách khác đếm từ 0: stages.phong.things.lan.y, actions.lan-di.x, actions.lan-di.start.word, cuts.b1.2.camera.from.shot, cuts.b1.2.words.0.x, effects.0.strength'),
  to: z.json().optional().describe('Giá trị mới'),
  by: z.number().optional().describe('Cộng thêm vào con số đang có, âm là bớt'),
}).refine(c => (c.to === undefined) !== (c.by === undefined), 'mỗi chỗ ghi đúng một trong hai: to hoặc by');
export type Change = z.infer<typeof Change>;
export const Changes = z.array(Change).min(1).max(60);

type Held = Record<string, unknown>;
const isHeld = (value: unknown): value is Held => typeof value === 'object' && value !== null;
/** What the members of a list are told apart by. Their number shifts when one is added before them. */
const idOf = (one: unknown): unknown => (isHeld(one) ? one.id ?? (Object.hasOwn(one, 'things') ? one.place : one.name !== undefined && (Object.hasOwn(one, 'what') || Object.hasOwn(one, 'hide')) ? one.name : undefined) : undefined);
const inside = (holder: unknown, key: string): unknown =>
  Array.isArray(holder) ? (holder.find(one => idOf(one) === key) ?? (/^\d+$/.test(key) ? holder[Number(key)] : undefined)) : isHeld(holder) && Object.hasOwn(holder, key) ? holder[key] : undefined;

/** The sketch with every change made, and what could not be. It keeps all that no change names. */
export function changed(sketch: SketchByNumber, changes: Change[]): { sketch: SketchByNumber; wrong: string[] } {
  const next = structuredClone(sketch), wrong: string[] = [], paths: { at: string; keys: string[] }[] = [];
  for (const { at, to, by } of changes) {
    // The id of a cut has a dot of its own.
    const path = at.match(/\bb\d+\.\d+|[^.]+/g) ?? [], keys = path.slice(0, -1), last = path.at(-1)!;
    let holder: unknown = next, hint = '';
    for (const key of keys) {
      const found = inside(holder, key);
      if (found === undefined && Array.isArray(holder)) hint = `. Có: ${holder.map((one, i) => idOf(one) ?? i).join(', ') || 'không có gì'}`;
      holder = found;
    }
    if (!isHeld(holder) || Array.isArray(holder)) wrong.push(`không có "${at}"${hint}`);
    else if (by === undefined) (holder[last] = to), paths.push({ at, keys: path });
    else if (typeof holder[last] === 'number') holder[last] = holder[last] + by;
    else wrong.push(`"${at}": "by" chỉ cộng vào một con số đang có`);
  }
  const read = SketchByNumber.safeParse(next);
  if (!wrong.length && !read.success) wrong.push(problemsOf(read.error));
  // A name that nobody knows is dropped on reading.
  if (read.success) wrong.push(...paths.filter(({ keys }) => keys.reduce(inside, read.data as unknown) === undefined).map(({ at }) => `không có "${at}"`));
  return { sketch: read.data ?? next, wrong };
}
