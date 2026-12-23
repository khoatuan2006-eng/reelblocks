import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PsdLayer } from '#assets';
import { classify } from '../blocks/asset.index/classify.ts';
import block from '../blocks/asset.index/block.ts';

const CANVAS: [number, number] = [900, 1200], FULL: PsdLayer['box'] = [0, 0, 900, 1200];
const layer = (path: string, name: string, more: Partial<PsdLayer> = {}): PsdLayer => ({ path, name, kind: 'pixel', box: [100, 100, 300, 300], visible: true, ...more });
const group = (path: string, name: string, more: Partial<PsdLayer> = {}) => layer(path, name, { kind: 'group', ...more });
const stage = layer('0', '背景', { box: FULL, opaque: 1, flat: true });
const file = { id: 'psd_' + '0'.repeat(20), name: 'thử' };
const read = (...layers: PsdLayer[]) => {
  const index = classify(file, { canvas: CANVAS, truncated: false, layers });
  assert.equal(index.status, 'ok');
  return index as Extract<typeof index, { status: 'ok' }>;
};

test('a character: poses, faces with their set, hidden layers included, loose parts kept', () => {
  const i = read(group('0', '动作'), layer('0/0', '站立'), layer('0/1', '坐姿', { visible: false }), group('1', '表情豆豆眼', { box: [0, 0, 0, 0] }), layer('1/0', '微笑', { visible: false }), layer('2', '猴脸'));
  assert.equal(i.shape, 'character');
  assert.deepEqual(i.poses.map(p => [p.path, p.name]), [['0/0', '站立'], ['0/1', '坐姿']]);
  assert.deepEqual(i.faces.map(f => [f.path, f.name, f.set]), [['1/0', '微笑', '表情豆豆眼']]);
  assert.equal(i.faceSource, 'own');
  assert.deepEqual(i.items.map(x => x.name), ['猴脸']);
});

test('poses are found when their group is missing or named otherwise', () => {
  const faces = [group('1', '表情'), layer('1/0', '微笑')];
  const names = (...layers: PsdLayer[]) => {
    const i = read(...layers);
    return [i.shape, i.poses.map(p => p.name).join(), i.faces.length, i.items.length];
  };
  assert.deepEqual(names(group('0', '动作表情'), layer('0/0', '站立'), ...faces), ['character', '站立', 1, 0], 'nhóm dáng có chữ 表情 trong tên');
  assert.deepEqual(names(group('0', '组 1'), layer('0/0', '站立'), layer('0/1', '坐姿'), ...faces), ['character', '站立,坐姿', 1, 0]);
  assert.deepEqual(names(stage, layer('2', '元件 1'), layer('3', '元件 2'), ...faces), ['character', '元件 1,元件 2', 1, 0]);
  assert.deepEqual(names(layer('0', '站立'), layer('1', '坐姿')), ['character', '站立,坐姿', 0, 0], 'không có nhóm nào');
  assert.deepEqual(names(stage, ...faces, group('2', '红色女瞳孔'), layer('2/0', '微笑')), ['character', '', 2, 0], 'bộ mặt dùng chung: chỉ có mặt');
  const inside = [group('0', '动作'), layer('0/0', '站立'), group('0/1', '表情'), layer('0/1/0', '微笑'), layer('0/1/1', '生气')];
  assert.deepEqual(names(...inside), ['character', '站立', 2, 0], 'nhóm mặt nằm trong nhóm dáng');
});

test('faces lying loose with no pose at all are a shared set, not a pile of items', () => {
  const i = read(stage, layer('1', '微笑'), layer('2', '生气'), layer('3', '大哭'));
  assert.deepEqual([i.shape, i.faces.map(f => f.set), i.items.length], ['character', ['表情', '表情', '表情'], 0]);
  assert.equal(read(stage, layer('1', '微笑'), layer('2', '贴纸')).shape, 'sheet', 'một cái tên thì chưa đủ');
});

test('a second set left at its template spot is lined up with the main one; one placed by hand is not moved', () => {
  const at = (path: string, name: string, x: number, y: number) => layer(path, name, { box: [x, y, x + 100, y + 80] });
  const sets = (main: string, x = 363) =>
    read(group('0', '动作'), layer('0/0', '站立'), group('1', '表情豆豆眼'), at('1/0', '微笑', x, 162), at('1/1', '生气', x, 160), group('2', main), at('2/0', '生气', 351, 222), at('2/1', '微笑', 351, 224)).faceSets;
  assert.deepEqual(sets('表情'), [{ name: '表情', shift: [0, 0] }, { name: '表情豆豆眼', shift: [-12, 62] }]);
  assert.deepEqual(sets('表情', 300)[1]!.shift, [0, 0], 'họa sĩ đã đặt tay');
  assert.ok(sets('蓝色表情').every(s => s.shift.join() === '0,0'), 'không có bộ chính thì không biết dời về đâu');
});

test('one sample face means shared faces, anchored on its ink; no face layer stays an open question', () => {
  const ink: PsdLayer['box'] = [399, 148, 582, 291];
  const shared = read(group('0', '动作'), layer('0/0', '站立'), layer('1', '表情_通用', { ink }));
  assert.equal(shared.faceSource, 'shared');
  assert.deepEqual(shared.sampleFace, { path: '1', name: '表情_通用', box: ink });
  assert.deepEqual(shared.items, [], 'mặt mẫu không phải là một món');
  assert.equal(read(group('0', '动作'), layer('0/0', '站立')).faceSource, 'unseen');
});

test('the plain backdrop is not a scene and not an item', () => {
  assert.deepEqual([read(stage, layer('1', '元件 1')).shape, read(stage, layer('1', 'a'), layer('2', 'b')).shape], ['single', 'sheet']);
  assert.equal(read(stage).shape, 'empty');
  assert.equal(read().shape, 'merged');
});

test('outside a scene a group is only a folder: every layer in it is an item', () => {
  const i = read(stage, group('1', '贴纸'), layer('1/0', 'a', { visible: false }), layer('1/1', 'b'));
  assert.deepEqual([i.shape, i.items.map(x => x.path)], ['sheet', ['1/0', '1/1']]);
  const scene = read(stage, group('1', '新建组', { box: FULL }), layer('1/0', 'a', { box: FULL }), layer('1/1', 'b'));
  assert.deepEqual([scene.shape, scene.items.map(x => x.path)], ['scene', ['1']], 'trong tranh nền, nhóm là một phần của tranh');
});

test('a scene fills the canvas with something solid; an effect on transparency does not', () => {
  assert.equal(read(stage, layer('1', '图层 1', { box: FULL, opaque: 1, flat: false }), layer('2', 'cây')).shape, 'scene');
  assert.equal(read(stage, layer('1', '水之呼吸', { box: FULL, opaque: 0.4, flat: false })).shape, 'single');
  const painted = (path: string, opaque?: number) => layer(path, `图层 ${path}`, { box: FULL, ...(opaque === undefined ? {} : { opaque, flat: false }) });
  assert.equal(read(stage, painted('1', 0.3), painted('2', 0.6), painted('3')).shape, 'scene', 'một cảnh vẽ thành nhiều lớp');
  assert.equal(read(painted('0', 0.4), layer('1', '元件 2')).shape, 'sheet', 'chỉ một lớp rộng bằng khung thì chưa đủ');
  const hidden = group('1', '新建组', { box: [0, 0, 0, 0] });
  assert.equal(read(stage, hidden, layer('1/0', 'tường', { box: FULL, visible: false })).shape, 'scene', 'nhóm ẩn vẫn đo được');
});

test('a damaged file becomes a finding, not a failed job', async () => {
  const input = { file: { ...file, bytes: 0, modified: 0 } };
  const out = await block.run(input, { tool: async <T>() => ({ error: 'file bị cụt' }) as T });
  assert.deepEqual(out.index, { status: 'unreadable', ...file, reason: 'file bị cụt' });
  assert.deepEqual(block.check!(input, out), []);
});
