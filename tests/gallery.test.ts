import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store, type Part } from '#core';
import { AssetIndex, AssetSheet, LibraryFile, type AssetCard, type StoryFacts } from '#contracts';
import { AssetShelf, Gallery, chosenTool, currentSheets, galleryTool, previews } from '#knowledge';
import { meanings } from './helpers/meaning.ts';
import asks from '../blocks/casting.asks/block.ts';

const picture = (n: number) => n.toString(16).padStart(64, '0') + '.jpg';
const id = (n: number) => 'psd_' + n.toString(16).padStart(20, '0');
type Readable = Extract<AssetIndex, { status: 'ok' }>;

function sample(n: number, count = 1): [Readable, AssetSheet] {
  const items = Array.from({ length: count }, (_, i) => ({ path: String(i), name: 'layer ' + i, box: [0, 0, 20, 20] as [number, number, number, number] }));
  return [
    { id: id(n), name: n === 42 ? '茶杯，钢笔' : 'item ' + n, shape: count > 1 ? 'sheet' : 'single', status: 'ok', items,
      faces: [], poses: [], faceSets: [], faceSource: null, sampleFace: null, canvas: [600, 60] },
    { id: id(n), pages: [{ picture: picture(n), width: 600, height: 60,
      cells: items.map((item, i) => ({ n: i + 1, name: item.name, at: [i * 20, 0, i * 20 + 20, 20], layers: [item.path], shows: count > 1 ? 'item' : 'whole' })) }] },
  ];
}

test('a current sheet is tied to the exact PSD revision', () => {
  const store = new Store(':memory:'), [index, sheet] = sample(5);
  const file = { id: index.id, name: index.name, bytes: 123, modified: 77 };
  const input = store.putArtifact(LibraryFile.type, file);
  store.finishJob({ key: 'i', block: 'asset.index@2', run: 'r', inputs: { file: input } }, { index: { type: AssetIndex.type, data: index } });
  const ref = store.putArtifact(AssetIndex.type, index);
  store.finishJob({ key: 's', block: 'asset.sheet@3', run: 'r', inputs: { index: ref } }, { sheet: { type: AssetSheet.type, data: sheet } });
  assert.equal([...currentSheets(store, [file])].length, 1);
  assert.deepEqual([...currentSheets(store, [{ ...file, modified: 78 }])], []);
  store.close();
});

test('hybrid retrieval finds an unlabelled cell, merges duplicate hits and does not re-embed in a film', async () => {
  const store = new Store(':memory:'), names = meanings(), shelf = new AssetShelf(store, names);
  const inventory = [...Array.from({ length: 26 }, (_, i) => sample(i)), sample(42, 2)];
  const visualHit = previews(...inventory[3]!)[0]!, cup = previews(...inventory.at(-1)!)[1]!;
  let embedded = 0;
  const vision = meanings([['cup', visualHit.key], ['pen', cup.key]], (inputs, as) => { if (as === 'told') embedded += inputs.length; });
  const gallery = new Gallery(() => inventory, shelf, names, vision, 'r1');
  const query = { kind: 'prop' as const, chinese: ['茶杯'], english: ['cup'] };
  await assert.rejects(gallery.search(query), /vision/);
  await gallery.prepare(() => {});
  await gallery.prepare(() => {});
  const cards = await gallery.search(query);
  assert.equal(embedded, 28);
  assert.equal(cards.length, 20);
  assert.equal(new Set(cards.map(c => c.id)).size, 20);
  assert.ok(cards.some(c => c.file === id(42)));
  assert.equal(cards[0]!.file, id(3));
  assert.equal((await gallery.search({ ...query, english: ['pen'] }))[0]!.id, id(42) + '#2');
  let tiles = 0;
  const result = await galleryTool(gallery, async crops => (tiles = crops.length, picture(99))).call(query) as Part[];
  assert.equal(tiles, 20);
  assert.deepEqual(result[1], { picture: picture(99) });
  let described = 0;
  const chosen = chosenTool(gallery, async (index, sheet) => {
    described++;
    assert.deepEqual(index.items.map(i => i.path), ['1']);
    assert.deepEqual(sheet.pages[0]!.cells.map(c => c.n), [2]);
    return [cup.card];
  });
  assert.equal((await chosen.call({ id: cup.card.id }) as AssetCard).id, cup.card.id);
  assert.equal(described, 1);
  assert.equal(embedded, 28);
  shelf.close(); names.close(); vision.close(); store.close();
});

test('a search looks on the named shelves only, page by page to the end, and says where else a name is kept', async () => {
  const store = new Store(':memory:'), names = meanings(), shelf = new AssetShelf(store, names);
  const inventory = Array.from({ length: 60 }, (_, i) => sample(i)), key = (n: number) => previews(...inventory[n]!)[0]!.key;
  // The picture model likes the first thirty. The animals are the last twenty-five.
  const vision = meanings([['cat', ...inventory.slice(0, 30).map((_, i) => key(i))]]);
  const animals = inventory.slice(35).map(([index]) => index.id);
  const groups = { names: ['động vật', 'đồ vật'], of: (file: string) => (animals.includes(file) ? 'động vật' : 'đồ vật') };
  const gallery = new Gallery(() => inventory, shelf, names, vision, 'g', groups);
  await gallery.prepare(() => {});
  const ask = { kind: 'prop' as const, chinese: ['item 3'], english: ['cat'], groups: ['động vật'] };
  const first = await gallery.search({ ...ask, page: 1 }), second = await gallery.search({ ...ask, page: 2 });
  assert.deepEqual([first.length, second.length], [20, 5]);
  assert.deepEqual([...first, ...second].map(c => c.file).sort(), animals.sort());
  const tool = galleryTool(gallery, async () => picture(99)), told = async (more = {}) => (await tool.call({ ...ask, page: 1, ...more }) as { text: string }[])[0]!.text;
  assert.match(await told(), /động vật: 25 hình, trang 1\/2/);
  assert.match(await told(), /item 3: 11 file \(item 3 \[đồ vật\]/);
  await assert.rejects(told({ kind: 'place' }), /Kệ động vật không có/);
  await assert.rejects(told({ page: 3 }), /chỉ có 2 trang/);
  const valid = (more: object) => tool.offer!.input.safeParse({ ...ask, page: 1, ...more }).success;
  assert.deepEqual([valid({}), valid({ groups: [] }), valid({ groups: ['mèo'] })], [true, false, false]);
  shelf.close(); names.close(); vision.close(); store.close();
});

test('each search says how many files of the whole library bear each name, so that what is not there is known at once', async () => {
  const store = new Store(':memory:'), names = meanings(), shelf = new AssetShelf(store, names), vision = meanings();
  const inventory = [...Array.from({ length: 30 }, (_, i) => sample(i)), sample(42, 2)];
  const gallery = new Gallery(() => inventory, shelf, names, vision, 'n');
  await gallery.prepare(() => {});
  const [{ text }] = await galleryTool(gallery, async () => picture(99)).call({ kind: 'prop', chinese: ['黑猫', '茶杯', 'item 1'], english: ['cat'] }) as [{ text: string }];
  assert.match(text, /黑猫: 0 file/);
  assert.match(text, /茶杯: 1 file \(茶杯，钢笔\)/);
  assert.match(text, /item 1: 11 file \(item 1, item 10, item 11, item 12, item 13…\)/);
  shelf.close(); names.close(); vision.close(); store.close();
});

test('only what can be seen in a picture is required of it; an action, a face or things put together are optional, however much the story needs it', async () => {
  const needs = (['place', 'prop'] as const).map((kind, i) => ({ kind, id: i ? 'binh' : 'phong', name: kind, looks: 'x', purpose: 'đặt bình lên kệ', neededFor: [], quotes: [], usedBy: null }));
  const story: StoryFacts = { needs, scenes: [{ id: 'S01', title: 'A', context: { mood: 'yên', story: 'A', people: [] }, present: [], beats: [
    { id: 'b1', quote: 'abc', speaker: null, mustSee: [
      { id: 'b1.m1', kind: 'action', level: 'must', what: 'Đặt lên kệ', uses: ['phong', 'binh'] },
      { id: 'b1.m2', kind: 'object', level: 'nice', what: 'Bình màu lam', uses: ['binh'] },
      { id: 'b1.m3', kind: 'object', level: 'must', what: 'Bình có quai', uses: ['binh'] },
      { id: 'b1.m4', kind: 'expression', level: 'must', what: 'Mặt vẽ trên bình đang cười', uses: ['binh'] },
    ] },
    { id: 'b2', quote: 'def', speaker: null, mustSee: [{ id: 'b2.m1', kind: 'object', level: 'must', what: 'Bình nằm trong phòng', uses: ['phong', 'binh'] }] },
  ] }] };
  const result = await asks.run({ story, kept: [] }, { tool: async () => assert.fail() });
  assert.deepEqual(result.asks.map(a => [a.need.purpose, a.need.must, a.need.nice]), [
    ['đặt bình lên kệ', [], ['Đặt lên kệ', 'Bình nằm trong phòng']], ['đặt bình lên kệ', ['Bình có quai'], ['Đặt lên kệ', 'Bình màu lam', 'Mặt vẽ trên bình đang cười', 'Bình nằm trong phòng']],
  ]);
});

test('a strong filename hit retains the other items even when the vision model prefers a sibling', async () => {
  const store = new Store(':memory:'), names = meanings(), shelf = new AssetShelf(store, names);
  const sheet = sample(42, 8), items = previews(...sheet);
  const inventory = [...Array.from({ length: 28 }, (_, i) => sample(i)), sheet];
  const vision = meanings([['ink', items[0]!.key, ...inventory.slice(0, 24).map(pair => previews(...pair)[0]!.key)]]);
  const gallery = new Gallery(() => inventory, shelf, names, vision, 'many');
  await gallery.prepare(() => {});
  const hits = await gallery.search({ kind: 'prop', chinese: ['钢笔'], english: ['ink'] });
  assert.equal(hits.filter(h => h.file === id(42)).length, 8);
  assert.equal(hits.length, 20);
  shelf.close(); names.close(); vision.close(); store.close();
});
