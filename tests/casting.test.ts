// The card shelf, asset.cast through the IDE's door, and casting.join. No library and no model.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { z } from 'zod';
import { Files, Runner, Store, WorkDesk, type Part, type Tool } from '#core';
import { AssetCards, AssetIndex, type AssetCard, type AssetNeed, type Box, type CastChoice, LibraryFile, type StoryFacts, type Taken } from '#contracts';
import { assetsCutTool, type CutJob } from '#assets';
import { AssetShelf, assetsSearchTool, libraryFileTool, LibraryNames, librarySearchTool } from '#knowledge';
import asksOf from '../blocks/casting.asks/block.ts';
import cast from '../blocks/asset.cast/block.ts';
import scout from '../blocks/asset.scout/block.ts';
import join from '../blocks/casting.join/block.ts';
import { meanings } from './helpers/meaning.ts';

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
  card('8', { kind: 'place', name: 'Sân đình', looks: 'Sân gạch.' }),
];
function shelve(...written: AssetCard[][]) {
  const store = new Store(':memory:'), shelf = new AssetShelf(store, meanings([['khỉ', 'vượn'], ['đao', 'gươm']]));
  const write = (cards: AssetCard[], key: string) =>
    store.finishJob({ key, block: 'asset.describe@1', run: 'thử', inputs: {} }, { cards: { type: AssetCards.type, data: { id: cards[0]!.file, cards } } });
  written.forEach((c, i) => write(c, `k${i}`));
  return { shelf, write, store };
}
const library = (...names: string[]): LibraryFile[] => names.map((name, i) => ({ id: `psd_${String(i).padStart(20, '0')}`, name, bytes: i, modified: 1 }));
/** Notes down what opening the files of the library showed. */
function opened(store: Store, files: LibraryFile[], shapes: Record<string, string | null>) {
  for (const { id, name } of files.filter(f => f.name in shapes)) {
    const one = { id, name }, shape = shapes[name];
    const index = shape === null ? { status: 'unreadable', ...one, reason: 'cụt' } : { status: 'ok', ...one, shape };
    store.finishJob({ key: `index ${id}`, block: 'asset.index@2', run: 'thử', inputs: {} }, { index: { type: AssetIndex.type, data: index } });
  }
}

test('cards are found by words and by meaning, whatever the marks, and copies count once', async () => {
  const { shelf, write } = shelve(...cards.map(c => [c]), [{ ...card('7', { name: 'Bản chép của đao', words: ['đại đao'] }), seen: cards[3]!.seen }]);
  const names = async (phrases: string[], kinds?: AssetCard['kind'][]) => (await shelf.find(phrases, kinds)).map(c => c.name);
  assert.equal((await names(['悟空']))[0], 'Tôn Ngộ Không giáp vàng');
  assert.equal((await names(['ton ngo khong']))[0], 'Tôn Ngộ Không giáp vàng');
  assert.deepEqual((await names(['đại đao'], ['prop'])).length, 1, 'hai file cùng một hình chỉ hiện một lần');
  assert.deepEqual(await names(['刀'], ['effect']), ['Luồng đao khí']);
  assert.equal((await names(['thanh gươm'], ['prop', 'character']))[0], 'Thanh đao bản lớn', 'không trùng chữ nào vẫn ra theo nghĩa');
  assert.equal(shelf.size, 8);
  write([card('4', { name: 'Cái chổi', words: ['quét nhà'] })], 'viết lại');
  assert.deepEqual([shelf.card(file('4'))!.name, shelf.size], ['Cái chổi', 8], 'thẻ mới của một file thay thẻ cũ');
});

test('a text is worked out once, also for two searches at a time and for the next command', async () => {
  const told: string[] = [], folder = mkdtempSync(path.join(tmpdir(), 'reelblocks-')), cache = path.join(folder, 'm.sqlite');
  const open = () => meanings([['đèn', '灯']], (texts, as) => as === 'told' && told.push(...texts), cache);
  try {
    const first = open(), [near] = (await Promise.all([first.near(['đèn dầu'], ['书', '灯']), first.near(['x'], ['灯', '书', '灯'])]))[0]!;
    assert.ok(near![1]! > near![0]! + 0.5, 'cùng nghĩa thì gần nhau dù khác thứ tiếng');
    first.close();
    const second = open();
    await second.near(['đèn'], ['灯', '信']);
    second.close();
    assert.deepEqual(told.sort(), ['书', '信', '灯'].sort());
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const watches = [['đồng hồ', '手表', '腕表'], ['thư', '信']];
test('files are found by the meaning of their names, each thing of a name by itself, and only sound ones of a fitting shape', async () => {
  const files = library('项链礼物，戒指，手表，U盘', '老式手表店', '手表2', '手表的人', '手表2', '椅子', '手表坏了');
  files[4]!.bytes = files[2]!.bytes;
  const store = new Store(':memory:'), names = new LibraryNames(files, new AssetShelf(store, meanings(watches)), meanings(watches));
  opened(store, files, { '项链礼物，戒指，手表，U盘': 'sheet', 老式手表店: 'scene', 手表2: 'single', 手表的人: 'character', 手表坏了: null });
  const found = async (kind: AssetNeed['kind'], most: number, ...ask: string[]) => (await names.near(ask, kind, most)).map(f => f.map(({ file }) => file.name));
  assert.deepEqual((await found('prop', 2, 'đồng hồ'))[0]!.sort(), ['手表2', '项链礼物，戒指，手表，U盘'].sort(), 'bản chép chỉ kể một lần, file hỏng và cảnh nền thì không');
  assert.deepEqual(await found('place', 1, 'đồng hồ', 'cái ghế'), [['老式手表店'], ['老式手表店']], 'mỗi câu hỏi một danh sách');
  assert.deepEqual((await found('prop', 9, '椅子'))[0]![0], '椅子', 'file chưa ai mở vẫn được kể');
  assert.notEqual(names.state, new LibraryNames(files.slice(1), new AssetShelf(store, meanings()), meanings()).state);
  const [part] = (await librarySearchTool(names).call({ need: 'dong-ho', kind: 'place', ask: ['đồng hồ', '手表'] })) as Part[];
  assert.equal((part as { text: string }).text, `Tìm cho dong-ho:\n«đồng hồ»\n- ${files[1]!.id} 老式手表店 [cảnh nền]\n- ${files[5]!.id} 椅子 [chưa mở]\n«手表» không ra thêm file nào`);
});

test('the scout hands on files that exist, the best for everyone first, and may leave a need empty only after a search', async () => {
  const files = library('a', 'b', 'c', 'd'), [a, b, c, d] = files.map(f => f.id) as [string, string, string, string];
  const { shelf, store } = shelve(), names = new LibraryNames(files, shelf, meanings()), desk = new WorkDesk('thử');
  // b was looked at as it is now. c was too, but then another file was put in its place.
  for (const [i, file] of [files[1]!, { ...files[2]!, bytes: 99 }].entries()) {
    const index = { type: AssetIndex.type, data: { id: file.id, bytes: file.bytes } };
    store.finishJob({ key: `mo-${i}`, block: 'asset.index@2', run: 'thử', inputs: { file: store.putArtifact(LibraryFile.type, file) } }, { index });
    store.finishJob({ key: `ta-${i}`, block: 'asset.describe@1', run: 'thử', inputs: { index: store.putArtifact(index.type, index.data) } }, { cards: { type: AssetCards.type, data: { id: file.id, cards: [{ ...card('1', {}), id: file.id, file: file.id }] } } });
  }
  const needs = [need({ id: 'lan', name: 'Lan', looks: 'Cô bé' }), need({ id: 'den', kind: 'prop', name: 'Đèn', usedBy: 'lan', quotes: ['Lan thắp đèn.'] }), need({ id: 'bep', kind: 'place', name: 'Bếp' })];
  const story: StoryFacts = { needs, scenes: [{ id: 'S01', title: 'Một', context, present: ['lan'], beats: [{ id: 'b1', quote: 'a', speaker: null, mustSee: [{ id: 'b1.m1', kind: 'object', what: 'x', uses: ['lan', 'den', 'bep'], level: 'must' }] }] }] };
  const done = new Runner({ store: new Store(':memory:'), tools: [librarySearchTool(names), libraryFileTool(names)], limits: {}, thinkerFor: () => desk }).run(scout, { story });
  await new Promise(r => setImmediate(r));
  const { id } = desk.status()[0]!, said = (r: { parts: Part[] }) => r.parts.map(p => ('text' in p ? p.text : '')).join('\n');
  assert.match(said({ parts: scout.brief({ story }) }), /- den \[prop: đồ vật\] Đèn, của Lan\..* Lời truyện: "Lan thắp đèn\."/);
  const submit = (finds: Record<string, string[]>) => desk.use(id, 'submit', { finds: Object.entries(finds).map(([need, files]) => ({ need, files })) });
  const refused = said(await submit({ lan: [a, `psd_${'f'.repeat(20)}`], den: [], ghe: [] }));
  for (const wrong of [/bep phải có đúng một mục/, /không cần thứ nào mang mã ghe/, /den để trống mà chưa tìm/, /kho không có file psd_ffff/]) assert.match(refused, wrong);
  await desk.use(id, 'library.search', { need: 'bep', kind: 'place', ask: ['厨房'] });
  assert.equal((await submit({ den: [d, b], lan: [a, b, c], bep: [] })).failed, false);
  const { files: all, fresh } = (await done).outputs;
  assert.deepEqual([all.map(f => f.id), fresh.map(f => f.id)], [[a, d, b, c], [a, d, c]], 'mỗi file chỉ lấy một lần, file đã có thẻ thì khỏi tả lại, trừ khi nó đã bị thay');
});

test('a long story gets files for every need, the last one too', async () => {
  const files = library(...Array.from({ length: 200 }, (_, i) => `f${i}`)), names = new LibraryNames(files, new AssetShelf(new Store(':memory:'), meanings()), meanings()), desk = new WorkDesk('thử');
  const needs = Array.from({ length: 50 }, (_, i) => need({ id: `vat-${i}`, kind: 'prop' })), first = (i: number) => files[4 * i]!.id;
  const done = new Runner({ store: new Store(':memory:'), tools: [librarySearchTool(names), libraryFileTool(names)], limits: {}, thinkerFor: () => desk }).run(scout, { story: { needs, scenes: [{ id: 'S01', title: 'Một', context, present: [], beats: [{ id: 'b1', quote: 'a', speaker: null, mustSee: [{ id: 'b1.m1', kind: 'object', what: 'x', uses: ['vat-0'], level: 'must' }] }] }] } });
  await new Promise(r => setImmediate(r));
  assert.equal((await desk.use(desk.status()[0]!.id, 'submit', { finds: needs.map((n, i) => ({ need: n.id, files: files.slice(4 * i, 4 * i + 4).map(f => f.id) })) })).failed, false);
  const got = (await done).outputs.files.map(f => f.id);
  assert.equal(got.length, 150);
  assert.deepEqual(needs.map((_, i) => got.includes(first(i))), needs.map(() => true));
});

const context = { story: 'Chuyện mới bắt đầu.', mood: 'yên', people: [] };
const need = (more: Partial<AssetNeed> = {}): AssetNeed => ({ id: 'ngo-khong', kind: 'role', name: 'Tôn Ngộ Không', looks: 'Khỉ mặc giáp', usedBy: null, neededFor: [], quotes: ['Ngộ Không vung gậy.'], ...more });
const taken = (c: AssetCard): Taken => ({ card: c, canvas: [10, 10], pictures: [{ name: 'đứng', picture: picture('a'), box: [0, 0, 5, 5] }], faces: [], worn: [] });

/** One scene in which this need has to act what is given. */
const storyOf = (n: AssetNeed, ...acts: string[]): StoryFacts => ({ needs: [n], scenes: [{ id: 'S01', title: 'Một', context, present: [], beats: [{ id: 'b1', quote: 'a', speaker: null, mustSee: (acts.length ? acts : ['thấy']).map((what, i) => ({ id: `b1.m${i + 1}`, kind: acts.length ? 'expression' : 'object', what, uses: [n.id], level: 'must' })) }] }] });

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
    const result = runner.run(cast, { need: n, acts: [] });
    result.catch(() => {});
    await new Promise(r => setImmediate(r));
    // The runner's own desk, past the JSON schema that these stand-in tools cannot give.
    const id = desk.status().at(-1)!.id;
    const use = async (tool: string, input: unknown) => (await desk.use(id, tool, input)).parts.map(p => ('text' in p ? p.text : 'ảnh')).join('\n');
    return { use, submit: (more: object) => use('submit', { card: null, faces: null, mend: null, why: 'vì hình', passed: [], ...more }), choice: async () => (await result).outputs.choice };
  };
  return { start, cuts };
}

test('nothing unseen can be chosen; the chosen one is cut out by code', async () => {
  const { start, cuts } = office(), job = await start(need());
  assert.match(await job.use('assets.search', { phrases: ['孙悟空'], kinds: ['character'], page: 1 }), /3 thẻ gần nhất trong 7 thẻ.*\n- psd_1+ \[character\] Tôn Ngộ Không giáp vàng \(孙悟空\).*có bộ mặt riêng/);
  assert.match(await job.submit({ card: file('1') }), /chưa mở psd_1+ bằng assets.view/);
  await job.use('assets.view', { ids: [file('1')] });
  assert.match(await job.submit({ card: file('1'), faces: { card: file('5'), set: '黑眼表情' }, passed: [{ card: file('2'), why: 'là nộm' }] }), /psd_2+ trong "passed" chưa từng được xem\n- psd_1+ không cần mượn mặt/);
  await job.use('assets.compare', { ids: [file('2')] });
  assert.equal(await job.submit({ card: file('1'), passed: [{ card: file('2'), why: 'là nộm' }] }), 'Đã nhận bài.');
  const choice = await job.choice();
  assert.deepEqual([choice.need.id, choice.asset?.card.id, choice.passed], ['ngo-khong', file('1'), [{ card: file('2'), why: 'là nộm', name: 'Hình nộm áo xanh', seen: cards[1]!.seen[0] }]]);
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

test('weather is painted over a place, so neither the scout nor the caster looks for it in the picture', () => {
  for (const { role } of [cast, scout]) assert.match(role, /mưa, tuyết, sương.*hiệu ứng/i);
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

test('a place is played by a place and by nothing else, since it has to fill the picture', async () => {
  const { start } = office(), yard = await start(need({ id: 'san', kind: 'place', name: 'Sân đình' })), sword = await start(need({ id: 'dao', kind: 'prop', name: 'Đao' }));
  for (const job of [yard, sword]) await job.use('assets.view', { ids: [file('4'), file('8')] });
  assert.match(await yard.submit({ card: file('4') }), /không phải thẻ place/);
  assert.match(await sword.submit({ card: file('8') }), /tranh nền phủ kín.*"Đao"/);
  assert.deepEqual([await yard.submit({ card: file('8') }), await sword.submit({ card: file('4') })], ['Đã nhận bài.', 'Đã nhận bài.']);
});

/** A library of files whose layers are only boxes. What was asked of the drawing worker is noted down. */
function cutting(card: AssetCard, index: object, faces?: { card: AssetCard; index: object }) {
  const folder = mkdtempSync(path.join(tmpdir(), 'reelblocks-cut-test-')), asked: (string | null)[][] = [], shapes = new Map<string, any>();
  const whole = { status: 'ok', canvas: [1000, 1000], poses: [], faces: [], faceSets: [], sampleFace: null, items: [] };
  for (const one of [{ card, index }, ...(faces ? [faces] : [])]) shapes.set(one.card.file, { card: one.card, index: { ...whole, ...one.index } });
  const boxOf = (id: string, layer: string | null): Box | null => {
    const { poses, faces, items } = shapes.get(id).index;
    return layer === null ? [0, 0, 1000, 1000] : [...poses, ...faces, ...items].find(l => l.path === layer).box;
  };
  const workers = {
    ask: async ({ id, layers }: { id: string; layers: (string | null)[] }) => {
      asked.push(layers);
      return { canvas: [1000, 1000], cuts: layers.map((l, i) => { const box = boxOf(id, l), at = path.join(folder, `${i}.png`); writeFileSync(at, `${id}${l}`); return box![2] > box![0] ? { file: at, box, ink: box } : null; }) };
    },
  };
  const tool = assetsCutTool({ library: { files: [], pathOf: id => id }, workers: workers as never, files: new Files(folder), shelf: { card: id => [...shapes.values()].find(s => s.card.id === id)?.card, index: id => shapes.get(id)?.index } });
  return { asked, cut: (more: Partial<CutJob> = {}) => tool.call({ card: card.id, faces: null, ...more }) as Promise<Taken> };
}
const layer = (path: string, name: string, box: Box) => ({ path, name, box });

test('a place is cut out whole, but one of several places in a file only by itself', async () => {
  const items = [layer('0', 'sân', [0, 0, 400, 300]), layer('1', 'bếp', [500, 500, 900, 800])];
  const one = cutting(card('8', { kind: 'place', name: 'Sân đình' }), { items }), two = cutting(card('8', { kind: 'place', id: `${file('8')}#2`, name: 'Bếp', layers: ['1'] }), { items });
  assert.deepEqual([(await one.cut()).pictures.map(p => p.name), one.asked], [['Sân đình'], [[null]]]);
  assert.deepEqual([(await two.cut()).pictures.map(p => [p.name, p.box]), two.asked], [[['bếp', [500, 500, 900, 800]]], [['1']]]);
});

test('a character is cut into poses, faces moved to the head, and what it wears; names never repeat', async () => {
  const poses = [layer('0/1', '跑', [0, 0, 500, 900]), layer('0/2', '站立', [100, 0, 400, 900]), layer('0/3', '跑', [0, 0, 0, 0]), layer('0/4', '跑', [0, 0, 600, 900])];
  const faces = [layer('1/1', '生气', [10, 10, 50, 40]), layer('1/2', '微笑', [10, 10, 50, 40]), layer('2/1', '微笑', [310, 10, 350, 40])].map((l, i) => ({ ...l, set: i < 2 ? '表情' : '黑眼表情' }));
  const index = { poses, faces, faceSets: [{ name: '表情', shift: [200, 100] }, { name: '黑眼表情', shift: [-100, 100] }], items: [layer('3', 'kính', [200, 100, 260, 120])] };
  const { pictures, faces: worn, worn: glasses } = await cutting(card('1', { kind: 'character', faceSource: 'own', poses: 4 }), index).cut();
  assert.deepEqual(pictures.map(p => p.name), ['站立', '跑', '跑 2'], 'dáng đứng đầu tiên, lớp trống bị bỏ');
  assert.deepEqual(worn.map(f => [f.name, f.set, f.box]), [['微笑', '表情', [210, 110, 250, 140]], ['生气', '表情', [210, 110, 250, 140]], ['微笑 2', '黑眼表情', [210, 110, 250, 140]]]);
  assert.deepEqual(glasses.map(g => g.name), ['kính']);
});

test('borrowed faces sit where the sample face was, at its size, and keep step with one another', async () => {
  const theirs = { poses: [], faces: [layer('0', '微笑', [100, 100, 200, 160]), layer('1', '大哭', [100, 100, 200, 220])].map(l => ({ ...l, set: '黑眼表情' })) };
  const body = card('2', { kind: 'character', faceSource: 'shared', poses: 1 }), lent = card('5', { kind: 'faces', faceSets: ['黑眼表情'] });
  const { cut } = cutting(body, { poses: [layer('0', '站立', [0, 0, 500, 900])], sampleFace: layer('1', '表情', [200, 50, 400, 170]) }, { card: lent, index: theirs });
  const { faces } = await cut({ faces: { card: lent.id, set: '黑眼表情' } });
  assert.deepEqual(faces.map(f => [f.name, f.box]), [['微笑', [200, 50, 400, 170]], ['大哭', [200, 50, 400, 290]]]);
  await assert.rejects(cut({ faces: { card: lent.id, set: 'x' } }), /không có bộ mặt "x"/);
});

test('casting.join lists each must-see that lost its asset, and leaves taste to the user', async () => {
  const see = (id: string, uses: string[], level: 'must' | 'nice' = 'must') => ({ id, kind: 'object' as const, what: `thấy ${id}`, uses, level });
  const story: StoryFacts = {
    needs: [need(), need({ id: 'bat-gioi', name: 'Bát Giới' }), need({ id: 'gay', kind: 'prop', name: 'Gậy' }), need({ id: 'quat', kind: 'prop', name: 'Quạt' })],
    scenes: [
      { id: 'S01', title: 'Một', context, present: ['ngo-khong'], beats: [{ id: 'b1', quote: 'a', speaker: null, mustSee: [see('b1.m1', ['ngo-khong', 'gay']), see('b1.m2', ['quat'], 'nice')] }] },
      { id: 'S02', title: 'Hai', context, present: ['bat-gioi'], beats: [{ id: 'b2', quote: 'b', speaker: null, mustSee: [see('b2.m1', ['gay'])] }] },
    ],
  };
  const choice = (n: AssetNeed, asset: AssetCard | null): CastChoice => ({ need: n, asset: asset && taken(asset), why: 'x', mend: null, before: null, passed: [] });
  const [monkey, pig, stick, fan] = story.needs as [AssetNeed, AssetNeed, AssetNeed, AssetNeed];
  const runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {} });
  const choices = [choice(fan, null), choice(stick, null), choice(pig, { ...cards[0]!, art: 'tả thực' }), choice(monkey, cards[0]!)];
  const { casting } = (await runner.run(join, { story, choices })).outputs;
  assert.deepEqual(casting.choices.map(c => c.need.id), ['ngo-khong', 'bat-gioi', 'gay', 'quat']);
  assert.deepEqual(casting.gaps, [{ need: 'gay', lost: [{ mustSee: 'b1.m1', scene: 'S01', what: 'thấy b1.m1', answer: null }, { mustSee: 'b2.m1', scene: 'S02', what: 'thấy b2.m1', answer: null }] }]);
  assert.equal(casting.remarks.length, 2);
  assert.deepEqual(casting.nowhere, ['S01', 'S02'], 'cảnh không có nơi chốn nào có hình');
  const absent = (await runner.run(join, { story, choices: [...choices.slice(0, 2), choice(pig, null), choices[3]!] })).outputs.casting;
  assert.match(absent.remarks.join('|'), /^Bát Giới có mặt ở S02 nhưng không có hình/);
  await assert.rejects(runner.run(join, { story, choices: choices.slice(1) }), /chưa có câu trả lời cho: quat/);
});

test('the caster is told what a role has to act, and the user is told when the one chosen cannot', async () => {
  const lan = need({ id: 'lan', name: 'Lan' }), story = storyOf(lan, 'hụt hẫng', 'mỉm cười'), code = () => new Runner({ store: new Store(':memory:'), tools: [], limits: {} });
  const told = async (s: StoryFacts) => (await code().run(asksOf, { story: s })).outputs.asks.flatMap(({ need, acts }) => cast.brief({ need, acts })).map(p => ('text' in p ? p.text : '')).join('\n');
  assert.match(await told(story), /Phải diễn nét mặt:\n- hụt hẫng\n- mỉm cười/);
  assert.doesNotMatch(await told(storyOf(lan)), /Phải diễn/);
  const choice = (faces: Taken['faces']): CastChoice => ({ need: lan, asset: { ...taken(cards[0]!), faces }, why: 'x', mend: null, before: null, passed: [] });
  const remarks = async (s: StoryFacts, faces: Taken['faces']) => (await new Runner({ store: new Store(':memory:'), tools: [], limits: {} }).run(join, { story: s, choices: [choice(faces)] })).outputs.casting.remarks.join('|');
  assert.match(await remarks(story, []), /Lan chỉ có nét mặt vẽ sẵn trong tranh.*hụt hẫng; mỉm cười/);
  assert.equal(await remarks(story, [{ name: 'cười', picture: picture('a'), box: [0, 0, 5, 5], set: 'x' }]), '');
  assert.equal(await remarks(storyOf(lan), []), '');
});
