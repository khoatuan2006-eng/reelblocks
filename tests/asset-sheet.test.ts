import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, Store, type Tool } from '#core';
import type { AssetIndex } from '#contracts';
import type { DrawJob } from '#assets';
import assetSheet from '../blocks/asset.sheet/block.ts';

type Index = Extract<AssetIndex, { status: 'ok' }>;
type Box = [number, number, number, number];

const POSE: Box = [300, 50, 600, 1150], FACE: Box = [380, 160, 500, 260];
const layer = (path: string, name: string, box: Box) => ({ path, name, box });
const base: Index = { status: 'ok', id: `psd_${'0'.repeat(20)}`, name: 'thử', canvas: [900, 1200], shape: 'sheet', poses: [], faces: [], faceSets: [], faceSource: null, sampleFace: null, items: [] };
const character = (change: Partial<Index> = {}): Index => ({
  ...base,
  shape: 'character',
  faceSource: 'own',
  poses: ['拱手', '坐姿', '站立'].map((name, i) => layer(`0/${i}`, name, POSE)),
  faces: [
    { ...layer('1/0', '微笑', [380, 40, 500, 140]), set: '表情豆豆眼' },
    { ...layer('2/0', '生气', FACE), set: '表情' },
    { ...layer('2/1', '微笑', FACE), set: '表情' },
  ],
  faceSets: [{ name: '表情', shift: [0, 0] }, { name: '表情豆豆眼', shift: [0, 120] }],
  ...change,
});

/** Runs the block with a tool that draws nothing and remembers what it was asked. */
async function draw(index: AssetIndex, blank: (job: DrawJob) => number[] = () => []) {
  const jobs: DrawJob[] = [];
  const tool: Tool = {
    name: 'psd.draw',
    version: 1,
    async call(job: DrawJob) {
      jobs.push(job);
      return { file: `${'a'.repeat(64)}.jpg`, blank: blank(job) };
    },
  };
  const { outputs } = await new Runner({ store: new Store(':memory:'), tools: [tool], limits: {} }).run(assetSheet, { index });
  return { jobs, pages: outputs.sheet.pages, cells: outputs.sheet.pages.flatMap(p => p.cells) };
}

test('poses wear a face of the main set, standing first; the bare head has a picture of its own', async () => {
  const { jobs, pages, cells } = await draw(character());
  assert.deepEqual(cells.map(c => [c.n, c.shows, c.name]), [
    [1, 'pose', '站立'], [2, 'pose', '坐姿'], [3, 'pose', '拱手'],
    [4, 'face', '表情/微笑'], [5, 'face', '表情豆豆眼/微笑'], [6, 'face', '表情/生气'], [7, 'head', ''],
  ]);
  assert.deepEqual(cells[0]!.layers, ['0/2', '2/1']);
  assert.deepEqual(pages.map(p => p.cells.length), [6, 1]);
  assert.deepEqual(cells[6]!.layers, ['0/2']);
  assert.deepEqual(jobs[0]!.cells[4]!.layers, [{ path: '0/2', shift: [0, 0] }, { path: '1/0', shift: [0, 120] }], 'bộ mặt để lệch phải được dời lên đầu');
});

test('a loose layer of a character is worn on every pose but does not cover the faces', async () => {
  const { cells } = await draw(character({ items: [layer('3', '面具', FACE)] }));
  for (const c of cells) assert.equal(c.layers.includes('3'), c.shows === 'pose', `ô ${c.n}`);
});

test('a face away from the head is refused', async () => {
  const faces = [{ ...layer('2/0', '微笑', [380, 900, 500, 1000]), set: '表情' }];
  await assert.rejects(draw(character({ faces, faceSets: [{ name: '表情', shift: [0, 0] }] })), /mặt không nằm trong vùng đầu/);
});

test('every item gets a numbered cell; many items take several pages, frames of an animation only one', async () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => layer(String(i), `món ${i}`, [0, 0, 50, 50]));
  const some = await draw({ ...base, items: items(39) });
  assert.deepEqual(some.pages.map(p => p.cells.length), [20, 19]);
  assert.deepEqual(some.cells.map(c => c.n), Array.from({ length: 39 }, (_, i) => i + 1));
  const frames = await draw({ ...base, items: items(95) });
  assert.equal(frames.cells.length, 20);
  assert.ok(Number(frames.cells.at(-1)!.layers[0]) > 80, 'khung hình phải trải đều cả đoạn');
});

test('blank cells are left out, and a sheet with nothing on it is an error', async () => {
  const items = [layer('0', 'kiếm', [0, 0, 50, 50]), layer('1', 'lớp rỗng', [0, 0, 50, 50])];
  assert.deepEqual((await draw({ ...base, items }, () => [2])).cells.map(c => c.name), ['kiếm']);
  await assert.rejects(draw({ ...base, items }, () => [1, 2]), /trống hoàn toàn/);
  await assert.rejects(draw({ status: 'unreadable', id: base.id, name: 'hỏng', reason: 'file rỗng, 0 byte' }), /file rỗng, 0 byte/);
});
