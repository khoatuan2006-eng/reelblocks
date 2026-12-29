// Pictures the user adds for what the library lacks (BLUEPRINT 7.3). They stay with the results, never in the library.
import { createHash } from 'node:crypto';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import type { Files } from '#core';
import type { AssetNeed, Taken } from '#contracts';

/** Longest side that is kept, in pixels: more than a frame can show of it. */
const LONGEST = { prop: 1600, place: 2560 };
/** How far from the colour of the ground still belongs to it, and up to where an edge is half ground. Out of 441. */
const GROUND = 36, EDGE = 140;

/** One picture, from wherever the user has it, as an asset for one need. */
export async function ownAsset(files: Files, need: AssetNeed, bytes: Uint8Array): Promise<Taken> {
  const { kind } = need;
  if (kind === 'role') throw Error('Chưa nhận ảnh cho nhân vật, vì nhân vật cần nhiều dáng và nét mặt.');
  const image = await loadImage(Buffer.from(bytes)).catch(() => null);
  if (!image?.width || !image.height) throw Error('Không đọc được ảnh này. Hãy dùng ảnh PNG, JPG hoặc WebP.');
  const less = Math.min(1, LONGEST[kind] / Math.max(image.width, image.height)), full = createCanvas(Math.max(1, Math.round(image.width * less)), Math.max(1, Math.round(image.height * less))), ctx = full.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, full.width, full.height);
  const canvas = kind === 'prop' ? trimmed(cutOut(full)) : full, { width, height } = canvas, picture = files.put(canvas.toBuffer('image/png'), 'png');
  return {
    card: {
      id: `own_${createHash('sha256').update(`${need.id} ${picture}`).digest('hex')}`, file: picture, fileName: 'ảnh người dùng thêm', kind, name: need.name,
      looks: 'Ảnh do người dùng thêm. Nhìn hình để biết nó ra sao.', era: 'không rõ', art: 'ảnh người dùng thêm', knownAs: [], words: [], layers: [],
      seen: [{ picture, n: 1, at: [0, 0, width, height] }], poses: 0, faces: 0, faceSets: [], faceSource: null,
    },
    canvas: [width, height], pictures: [{ name: 'ảnh', picture, box: [0, 0, width, height] }], faces: [], worn: [],
  };
}

/** Takes the ground away, if it is not clear already. Only what can be reached from the edge is ground: white inside the thing stays. */
function cutOut(canvas: Canvas): Canvas {
  const { width, height } = canvas, ctx = canvas.getContext('2d'), image = ctx.getImageData(0, 0, width, height), { data } = image, all = width * height;
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, all - width + x);
  for (let y = 0; y < height; y++) border.push(y * width, y * width + width - 1);
  if (border.filter(p => data[4 * p + 3]! < 128).length > border.length / 2) return canvas;

  const middle = (c: number) => border.map(p => data[4 * p + c]!).sort((a, b) => a - b)[border.length >> 1]!, ground = [middle(0), middle(1), middle(2)];
  const far = (p: number) => Math.hypot(data[4 * p]! - ground[0]!, data[4 * p + 1]! - ground[1]!, data[4 * p + 2]! - ground[2]!);
  const reached = border.filter(p => far(p) < GROUND);
  if (reached.length < border.length * 0.85) throw Error('Ảnh đồ vật cần có nền trong suốt hoặc nền một màu, để tách được món đồ ra.');
  const gone = new Uint8Array(all);
  for (const p of reached) gone[p] = 1;
  const beside = (p: number) => [p % width ? p - 1 : -1, (p + 1) % width ? p + 1 : -1, p - width, p + width].filter(n => n >= 0 && n < all);
  for (let p; (p = reached.pop()) !== undefined; ) for (const n of beside(p)) if (!gone[n] && far(n) < GROUND) (gone[n] = 1), reached.push(n);
  const edge = Array.from({ length: all }, (_, p) => p).filter(p => !gone[p] && far(p) < EDGE && beside(p).some(n => gone[n]));
  for (const p of edge) {
    // The colour of an edge is part ground. That part becomes see-through, or a pale line would run round the thing.
    const part = Math.max(0.05, far(p) / EDGE);
    for (let c = 0; c < 3; c++) data[4 * p + c] = Math.max(0, Math.min(255, (data[4 * p + c]! - ground[c]! * (1 - part)) / part));
    data[4 * p + 3] = Math.round(data[4 * p + 3]! * part);
  }
  for (let p = 0; p < all; p++) if (gone[p]) data[4 * p + 3] = 0;
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Without the empty room around it, so that its size on the stage is the size of the thing. */
function trimmed(canvas: Canvas): Canvas {
  const { width, height } = canvas, { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[4 * (y * width + x) + 3]! > 24) (left = Math.min(left, x)), (top = Math.min(top, y)), (right = Math.max(right, x + 1)), (bottom = Math.max(bottom, y + 1));
  if (!right) throw Error('Ảnh trống: tách nền xong thì không còn gì.');
  const cut = createCanvas(right - left, bottom - top);
  cut.getContext('2d').drawImage(canvas, -left, -top);
  return cut;
}
