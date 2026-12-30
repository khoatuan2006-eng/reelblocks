// A tiny made-up cast on plain-coloured pictures, so that a test can tell from one pixel what was drawn there.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Files } from '#core';
import { CutDraft, type AssetCard, type Box, type Cutout, type Scene, type ScenePack, type Taken, type TimingLock } from '#contracts';

export const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-test-')));

export function plain(name: string, color: string, box: Box): Cutout {
  const canvas = createCanvas(box[2] - box[0], box[3] - box[1]), ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { name, picture: files.put(canvas.toBuffer('image/png'), 'png'), box };
}

const card = (id: string, kind: AssetCard['kind'], picture: string): AssetCard => ({
  id: `psd_${id.repeat(20)}`, file: `psd_${id.repeat(20)}`, fileName: id, kind, name: id, looks: `Tả ${id}.`, era: 'nay', art: 'viền đen', knownAs: [], words: [], layers: [],
  seen: [{ picture, n: 1, at: [0, 0, 10, 10] }], poses: 0, faces: 0, faceSets: [], faceSource: null,
});

/** 100 wide and 200 tall on its canvas, feet at (150, 300), a red face on a blue body. */
const body = plain('đứng', '#0000ff', [100, 100, 200, 300]);
export const role: Taken = {
  card: card('a', 'character', body.picture), canvas: [300, 300],
  pictures: [body, plain('giơ tay', '#00ff00', [100, 100, 260, 300])], faces: [{ ...plain('cười', '#ff0000', [130, 110, 170, 150]), set: 'chính' }], worn: [],
};
const wall = plain('phòng', '#808080', [0, 0, 1920, 1080]);
export const room: Taken = { card: card('b', 'place', wall.picture), canvas: [1920, 1080], pictures: [wall], faces: [], worn: [] };
const letter = plain('thư', '#ffff00', [500, 500, 600, 550]);
export const prop: Taken = { card: card('c', 'prop', letter.picture), canvas: [1920, 1080], pictures: [letter], faces: [], worn: [] };

export const scene: Scene = {
  id: 'S01', title: 'Bức thư', context: { story: 'Có người lạ tới tìm Lan.', mood: 'căng', people: [{ who: 'lan', inside: 'Đang giấu phong thư, sợ bị hỏi.' }] }, present: ['lan'],
  beats: [
    { id: 'b1', quote: 'Lan cầm phong thư.', speaker: null, mustSee: [{ id: 'b1.m1', kind: 'object', what: 'phong thư trong tay Lan', uses: ['lan', 'thu', 'phong'], level: 'must' }] },
    { id: 'b2', quote: '"Ai bảo anh đến đây?" cô hỏi.', speaker: 'lan', mustSee: [{ id: 'b2.m1', kind: 'expression', what: 'Lan cảnh giác', uses: ['lan'], level: 'nice' }] },
  ],
};
const beat = (id: string, frames: number) => ({ beat: id, file: files.put(Buffer.from(id), 'mp3'), seconds: 1, marks: [], before: 0, sound: frames - 10, after: 0, frames });
export const timing: TimingLock = { scene: 'S01', fps: 30, voice: { id: 'edge.thu', speed: 1, pad: 10 }, beats: [beat('b1', 60), beat('b2', 41)], frames: 101 };
const need = (id: string, kind: 'role' | 'place' | 'prop') => ({ id, kind, name: id.toUpperCase(), looks: id, usedBy: null, neededFor: [], quotes: [] });
export const pack: ScenePack = { scene, timing, cast: [{ need: need('lan', 'role'), asset: role }, { need: need('phong', 'place'), asset: room }, { need: need('thu', 'prop'), asset: prop }], absent: [] };

/** A cut the way a director writes it: only what differs from the defaults. */
export const cut = (id: string, more: object = {}) => ({
  id, share: 1, place: 'phong', placePicture: 'phòng', camera: { from: { x: 640, y: 360, zoom: 1 } },
  things: [{ name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 }], ...more,
}) as unknown as CutDraft;

/** What a director hands in: pictures and faces by their numbers on the sheets. */
export const lanHere = { name: 'lan', what: 'lan', picture: 1, face: 1, x: 400, y: 600, size: 400 };
export const stage = (things: object[] = [lanHere], more: object = {}) => ({ place: 'phong', placePicture: 1, things, ...more });
export const view = (id: string, more: object = {}) => ({ id, place: 'phong', camera: { from: { x: 640, y: 360, zoom: 1 } }, ...more });

/** Red, green and blue of one pixel of a stored picture. */
export async function pixelAt(picture: string, x: number, y: number): Promise<number[]> {
  const image = await loadImage(files.pathOf(picture)), canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
}

/** The name of the plain colour there. */
export async function colorAt(picture: string, x: number, y: number): Promise<string> {
  const near = (await pixelAt(picture, x, y)).map(v => (v < 64 ? 0 : v < 192 ? 128 : 255)).join();
  return { '0,0,255': 'thân', '255,0,0': 'mặt', '128,128,128': 'phòng', '255,255,0': 'thư', '0,255,0': 'giơ tay', '0,0,0': 'đen', '255,255,255': 'trắng' }[near] ?? near;
}
