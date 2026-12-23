// The card shelf, asset.cast through the IDE's door, and casting.join. No library and no model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { Runner, Store, WorkDesk, type Part, type Tool } from '#core';
import { AssetCards, type AssetCard, type AssetNeed, type CastChoice, type StoryFacts, type Taken } from '#contracts';
import { AssetShelf, assetsSearchTool } from '#knowledge';
import cast from '../blocks/asset.cast/block.ts';
import join from '../blocks/casting.join/block.ts';

const picture = (c: string) => `${c.repeat(64)}.jpg`, file = (c: string) => `psd_${c.repeat(20)}`;
const card = (c: string, more: Partial<AssetCard>): AssetCard => ({
  id: file(c), file: file(c), fileName: '元件 1', kind: 'prop', name: 'Đồ', looks: 'Một món đồ.', era: 'cổ trang', art: 'viền đen', knownAs: [], words: [], layers: [],
  seen: [{ picture: picture(c), n: 1, at: [0, 0, 10, 10] }], poses: 0, faces: 0, faceSets: [], faceSource: null, ...more,
});
const cards = [
  card('1', { kind: 'character', name: 'Tôn Ngộ Không giáp vàng', knownAs: ['孙悟空'], words: ['khỉ'], fileName: '大圣', poses: 28, faceSource: 'own' }),
  card('2', { kind: 'character', name: 'Hình nộm áo xanh', words: ['người qua đường'], looks: 'Thân xám, cổ máy.', faceSource: 'shared', poses: 3 }),
  card('3', { kind: 'effect', name: 'Luồng đao khí', words: ['刀气', 'vết chém'] }),
  card('4', { name: 'Thanh đao bản lớn', words: ['đại đao', '大刀'] }),
  card('5', { kind: 'faces', name: 'Mặt chung', faceSets: ['黑眼表情'] }),
  card('6', { kind: 'character', name: 'Bóng người', faceSource: 'none', poses: 1 }),
];
function shelve(...written: AssetCard[][]) {
  const store = new Store(':memory:'), shelf = new AssetShelf(store);
  const write = (cards: AssetCard[], key: string) =>
    store.finishJob({ key, block: 'asset.describe@1', run: 'thử', inputs: {} }, { cards: { type: AssetCards.type, data: { id: cards[0]!.file, cards } } });
  written.forEach((c, i) => write(c, `k${i}`));
  return { shelf, write };
}

test('cards are found by meaning in both languages, whatever the marks, and copies count once', () => {
  const { shelf, write } = shelve(...cards.map(c => [c]), [{ ...card('7', { name: 'Bản chép của đao', words: ['đại đao'] }), seen: cards[3]!.seen }]);
  const names = (phrases: string[], kinds?: AssetCard['kind'][]) => shelf.find(phrases, kinds).map(c => c.name);
  assert.equal(names(['悟空'])[0], 'Tôn Ngộ Không giáp vàng');
  assert.equal(names(['ton ngo khong'])[0], 'Tôn Ngộ Không giáp vàng');
  assert.deepEqual(names(['đại đao'], ['prop']).length, 1, 'hai file cùng một hình chỉ hiện một lần');
  assert.deepEqual(names(['刀'], ['effect']), ['Luồng đao khí']);
  assert.deepEqual(names(['"* OR (']), []);
  assert.equal(shelf.size, 7);
  write([card('4', { name: 'Cái chổi', words: ['quét nhà'] })], 'viết lại');
  assert.deepEqual([shelf.card(file('4'))!.name, shelf.size], ['Cái chổi', 7], 'thẻ mới của một file thay thẻ cũ');
});

const need = (more: Partial<AssetNeed> = {}): AssetNeed => ({ id: 'ngo-khong', kind: 'role', name: 'Tôn Ngộ Không', looks: 'Khỉ mặc giáp', usedBy: null, neededFor: [], quotes: ['Ngộ Không vung gậy.'], ...more });
const taken = (c: AssetCard): Taken => ({ card: c, canvas: [10, 10], pictures: [{ name: 'đứng', picture: picture('a'), box: [0, 0, 5, 5] }], faces: [], worn: [] });

function office() {
  const { shelf } = shelve(...cards.map(c => [c])), desk = new WorkDesk('thử'), cuts: unknown[] = [];
  const seeing = (name: string): Tool => ({ name, version: 1, call: async (): Promise<Part[]> => [{ picture: picture('a') }], offer: { about: name, input: z.object({ ids: z.array(z.string()) }) } });
  const tools: Tool[] = [
    assetsSearchTool(shelf), seeing('assets.view'), seeing('assets.compare'),
    { name: 'assets.card', version: 1, call: async ({ id }) => shelf.card(id) ?? Promise.reject(Error(`Kho không có thẻ ${id}`)) },
    { name: 'assets.cut', version: 1, call: async job => (cuts.push(job), taken(shelf.card(job.card)!)) },
  ];
  const runner = new Runner({ store: new Store(':memory:'), tools, limits: {}, thinkerFor: () => desk });
  const start = async (n: AssetNeed) => {
    const result = runner.run(cast, { need: n });
    result.catch(() => {});
    await new Promise(r => setImmediate(r));
    // The runner's own desk, past the JSON schema that these stand-in tools cannot give.
    const id = desk.status().at(-1)!.id;
    const use = async (tool: string, input: unknown) => (await desk.use(id, tool, input)).parts.map(p => ('text' in p ? p.text : 'ảnh')).join('\n');
    return { use, submit: (more: object) => use('submit', { card: null, faces: null, why: 'vì hình', passed: [], ...more }), choice: async () => (await result).outputs.choice };
  };
  return { start, cuts };
}

test('nothing unseen can be chosen; the chosen one is cut out by code', async () => {
  const { start, cuts } = office(), job = await start(need());
  assert.match(await job.use('assets.search', { phrases: ['孙悟空'], kinds: ['character'], page: 1 }), /1 thẻ khớp trong 6 thẻ.*\n- psd_1+ \[character\] Tôn Ngộ Không giáp vàng \(孙悟空\).*có bộ mặt riêng/);
  assert.match(await job.submit({ card: file('1') }), /chưa mở psd_1+ bằng assets.view/);
  await job.use('assets.view', { ids: [file('1')] });
  assert.match(await job.submit({ card: file('1'), faces: { card: file('5'), set: '黑眼表情' }, passed: [{ card: file('2'), why: 'là nộm' }] }), /psd_2+ trong "passed" chưa từng được xem\n- psd_1+ không cần mượn mặt/);
  await job.use('assets.compare', { ids: [file('2')] });
  assert.equal(await job.submit({ card: file('1'), passed: [{ card: file('2'), why: 'là nộm' }] }), 'Đã nhận bài.');
  const choice = await job.choice();
  assert.deepEqual([choice.need.id, choice.asset?.card.id, choice.passed], ['ngo-khong', file('1'), [{ card: file('2'), why: 'là nộm', name: 'Hình nộm áo xanh' }]]);
  assert.deepEqual(cuts, [{ card: file('1'), faces: null }]);
});

test('"nothing fits" is a good answer once the nearest were looked at', async () => {
  const { start, cuts } = office(), job = await start(need({ id: 'samehada', kind: 'prop', name: 'Samehada' }));
  assert.match(await job.submit({}), /ít nhất 2 thẻ gần nhất/);
  await job.use('assets.compare', { ids: [file('3'), file('4')] });
  await job.submit({ passed: [{ card: file('3'), why: 'chỉ là vệt chém' }, { card: file('4'), why: 'đao khác' }] });
  assert.equal((await job.choice()).asset, null);
  assert.deepEqual(cuts, []);
});

test('a body without a face borrows one from a real set, and a faceless body never plays a role', async () => {
  const { start } = office(), job = await start(need({ id: 'dan-lang', name: 'Dân làng' }));
  await job.use('assets.view', { ids: [file('2'), file('5'), file('6')] });
  assert.match(await job.submit({ card: file('6') }), /đầu trống/);
  assert.match(await job.submit({ card: file('5') }), /chỉ có mặt rời/);
  assert.match(await job.submit({ card: file('2') }), /phải chọn một bộ mặt chung/);
  assert.match(await job.submit({ card: file('2'), faces: { card: file('4'), set: 'x' } }), /không phải thẻ loại faces/);
  assert.match(await job.submit({ card: file('2'), faces: { card: file('5'), set: 'x' } }), /không có bộ mặt "x". Có: 黑眼表情/);
  assert.equal(await job.submit({ card: file('2'), faces: { card: file('5'), set: '黑眼表情' } }), 'Đã nhận bài.');
});

test('casting.join lists each must-see that lost its asset, and leaves taste to the user', async () => {
  const see = (id: string, uses: string[], level: 'must' | 'nice' = 'must') => ({ id, kind: 'object' as const, what: `thấy ${id}`, uses, level });
  const story: StoryFacts = {
    needs: [need(), need({ id: 'bat-gioi', name: 'Bát Giới' }), need({ id: 'gay', kind: 'prop', name: 'Gậy' }), need({ id: 'quat', kind: 'prop', name: 'Quạt' })],
    scenes: [
      { id: 'S01', title: 'Một', beats: [{ id: 'b1', quote: 'a', speaker: null, mustSee: [see('b1.m1', ['ngo-khong', 'gay']), see('b1.m2', ['quat'], 'nice')] }] },
      { id: 'S02', title: 'Hai', beats: [{ id: 'b2', quote: 'b', speaker: null, mustSee: [see('b2.m1', ['gay'])] }] },
    ],
  };
  const choice = (n: AssetNeed, asset: AssetCard | null): CastChoice => ({ need: n, asset: asset && taken(asset), why: 'x', passed: [] });
  const [monkey, pig, stick, fan] = story.needs as [AssetNeed, AssetNeed, AssetNeed, AssetNeed];
  const runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {} });
  const choices = [choice(fan, null), choice(stick, null), choice(pig, { ...cards[0]!, art: 'tả thực' }), choice(monkey, cards[0]!)];
  const { casting } = (await runner.run(join, { story, choices })).outputs;
  assert.deepEqual(casting.choices.map(c => c.need.id), ['ngo-khong', 'bat-gioi', 'gay', 'quat']);
  assert.deepEqual(casting.gaps, [{ need: 'gay', lost: [{ mustSee: 'b1.m1', scene: 'S01', what: 'thấy b1.m1', answer: null }, { mustSee: 'b2.m1', scene: 'S02', what: 'thấy b2.m1', answer: null }] }]);
  assert.equal(casting.remarks.length, 2);
  await assert.rejects(runner.run(join, { story, choices: choices.slice(1) }), /chưa có câu trả lời cho: quat/);
});
