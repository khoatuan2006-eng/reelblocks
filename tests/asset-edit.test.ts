// asset.edit through the IDE's door, and what the caster, the join and the film flow do with it. The pictures are played by code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { Runner, Store, WorkDesk, type Part, type Tool } from '#core';
import type { AssetCard, AssetNeed, CastChoice, Cutout, EditStep, Taken } from '#contracts';
import edit from '../blocks/asset.edit/block.ts';

const picture = (c: string) => `${c.repeat(64)}.png`, id = (c: string) => `psd_${c.repeat(20)}`;
const card = (c: string, name: string): AssetCard => ({
  id: id(c), file: id(c), fileName: '猫', kind: 'prop', name, looks: `${name}.`, era: 'nay', art: 'viền đen', knownAs: [], words: [], layers: [],
  seen: [{ picture: picture(c), n: 1, at: [0, 0, 10, 10] }], poses: 0, faces: 0, faceSets: [], faceSource: null,
});
const taken = (c: AssetCard, letter: string): Taken => ({ card: c, canvas: [100, 100], pictures: ['ngồi', 'đi'].map(name => ({ name, picture: picture(letter), box: [0, 0, 50, 50] })), faces: [], worn: [] });
const white = card('1', 'Mèo trắng'), fish = card('2', 'Con cá');
const need: AssetNeed = { id: 'mun', kind: 'role', name: 'Mun', looks: 'Mèo đen', usedBy: null, neededFor: [], quotes: ['con mèo đen'] };
const choice = (mend: string | null): CastChoice => ({ need, asset: taken(white, 'a'), why: 'cùng là mèo nhà', mend, before: null, passed: [] });
const paint: EditStep = { do: 'recolour', colours: [{ from: '#ffffff', to: '#2c2a36' }], tolerance: 15, picture: null, within: null };
const lay: EditStep = { do: 'add', card: id('2'), source: 1, at: [20, 20], width: 10, tilt: 0, under: false, picture: 1 };

function studio() {
  const desk = new WorkDesk('thử'), jobs: { pictures: Cutout[]; steps: (EditStep & { art?: Cutout })[] }[] = [];
  const seeing = (name: string): Tool => ({ name, version: 1, call: async (): Promise<Part[]> => [{ picture: picture('9') }], offer: { about: name, input: z.object({ ids: z.array(z.string()) }) } });
  const tools: Tool[] = [
    seeing('assets.search'), seeing('assets.view'),
    { name: 'assets.card', version: 1, call: async ({ id: asked }) => [white, fish].find(c => c.id === asked) ?? Promise.reject(Error('Kho không có thẻ')) },
    { name: 'assets.cut', version: 1, call: async ({ card }) => taken([white, fish].find(c => c.id === card)!, 'f') },
    { name: 'pictures.colours', version: 1, call: async () => [{ hex: '#ffffff', share: 0.8 }] },
    { name: 'pictures.edit', version: 1, call: async job => (jobs.push(job), job.pictures.map((p: Cutout) => ({ ...p, picture: picture('b') }))) },
    { name: 'cast.sheet', version: 1, call: async () => [picture('c')] },
    { name: 'cast.spots', version: 1, call: async () => picture('d') },
  ];
  const runner = new Runner({ store: new Store(':memory:'), tools, limits: {}, thinkerFor: () => desk });
  const start = async (given: CastChoice) => {
    const result = runner.run(edit, { choice: given });
    result.catch(() => {});
    await new Promise(r => setImmediate(r));
    const use = async (tool: string, input: unknown) => (await desk.use(desk.status().at(-1)!.id, tool, input)).parts.map(p => ('text' in p ? p.text : 'ảnh')).join('\n');
    return { use, choice: async () => (await result).outputs.choice };
  };
  return { desk, runner, start, jobs };
}
const good = { done: true, name: 'Mèo đen đeo chuông', looks: 'Mèo nhà lông đen.', did: 'Đổi lông trắng thành đen' };

test('what needs no change goes through at once, and nobody is asked', async () => {
  const { desk, runner } = studio(), nobody = new Runner({ store: new Store(':memory:'), tools: [], limits: {} });
  for (const given of [choice(null), { ...choice(null), asset: null }]) assert.deepEqual((await runner.run(edit, { choice: given })).outputs.choice, given);
  assert.equal(desk.status().length, 0);
  await assert.rejects(nobody.run(edit, { choice: choice('đổi màu') }));
});

test('the changed pictures take the place of the old ones, with a card that says what is seen now', async () => {
  const { start, jobs } = studio(), job = await start(choice('Đổi lông trắng thành đen'));
  assert.match(await job.use('submit', good), /chưa thử/);
  assert.match(await job.use('edit.look', { picture: null }), /#ffffff 80%/);
  assert.match(await job.use('edit.try', { steps: [paint] }), /ảnh/);
  assert.equal(await job.use('submit', good), 'Đã nhận bài.');
  const got = await job.choice();
  assert.deepEqual([got.asset!.pictures.map(p => p.picture), got.asset!.card.name, got.asset!.card.looks, got.asset!.card.id], [[picture('b'), picture('b')], good.name, good.looks, white.id]);
  assert.deepEqual(got.asset!.card.seen, [{ picture: picture('c'), n: 1, at: [0, 0, 1280, 560] }], 'ảnh nhận dạng cũng là hình mới');
  assert.deepEqual([got.before, got.why], [taken(white, 'a'), 'cùng là mèo nhà Đã sửa: Đổi lông trắng thành đen']);
  assert.deepEqual(jobs.at(-1)!.pictures, taken(white, 'a').pictures, 'mỗi lần thử đều bắt đầu từ hình gốc');
});

test('a thing laid on must have been looked at, and the place given must belong to one picture', async () => {
  const { start, jobs } = studio(), job = await start(choice('Đặt cá'));
  assert.match(await job.use('edit.try', { steps: [lay] }), /chưa mở psd_2+ bằng assets.view/);
  await job.use('assets.view', { ids: [fish.id] });
  await job.use('edit.try', { steps: [lay] });
  assert.equal(jobs.at(-1)!.steps[0]!.art!.picture, picture('f'));
  assert.match(await job.use('edit.try', { steps: [{ ...lay, source: 9 }] }), /không có hình số 9/);
  assert.match(await job.use('edit.try', { steps: [{ ...paint, within: [0, 0, 9, 9] }] }), /phải ghi "picture"/);
  assert.match(await job.use('edit.try', { steps: [{ do: 'shatter', pieces: 5, picture: null }, paint] }), /bước cuối/);
});

test('what cannot be mended is told to the user, who may still take the old one', async () => {
  const { start } = studio(), job = await start(choice('Đổi dáng'));
  await job.use('submit', { done: false, name: null, looks: null, did: 'Dáng không vẽ lại được' });
  const got = await job.choice();
  assert.deepEqual([got.asset, got.before], [null, null]);
  assert.deepEqual(got.passed, [{ card: white.id, name: white.name, why: 'Không sửa được: Dáng không vẽ lại được', seen: white.seen[0] }]);
});

test('only the user and the director can take away what the user signed; nobody else judges a scene', () => {
  const { nodes } = JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8')), scene = nodes.scene.nodes;
  assert.deepEqual(Object.keys(scene), ['pack', 'hands', 'direct', 'render', 'okScene']);
  for (const node of [scene.direct, scene.okScene, nodes.okCasting]) assert.equal(node.sendBack.asset, 'cast');
  assert.equal(nodes.join.in.choices, 'cast[*].choice');
  assert.doesNotMatch(JSON.stringify(nodes), /asset\.(edit|generate)@/);
});
