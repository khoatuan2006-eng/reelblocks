import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, limitersOf, Runner, Store, type Tool } from '#core';

const Word = contract('Word', 1, z.object({ text: z.string().min(1) }));
const Size = contract('Size', 1, z.object({ n: z.number().int() }));

const lengthTool = (version = 1, seen: { calls: number; now: number; most: number } = { calls: 0, now: 0, most: 0 }): Tool => ({
  name: 'text.length',
  version,
  needs: 'cpu',
  async call(text: string) {
    seen.calls++;
    seen.most = Math.max(seen.most, ++seen.now);
    await new Promise(r => setTimeout(r, 5));
    seen.now--;
    return text.length;
  },
});

const measure = defineBlock({
  id: 'word.measure',
  version: 1,
  kind: 'code',
  input: { word: Word },
  output: { size: Size },
  tools: ['text.length'],
  run: async ({ word }, { tool }) => ({ size: { n: await tool<number>('text.length', word.text) } }),
  check: (_, { size }) => (size.n > 8 ? ['từ quá dài'] : []),
});

const setup = (tool = lengthTool(), store = new Store(':memory:')) => ({ store, runner: new Runner({ store, tools: [tool], limits: { cpu: 2 } }) });

test('same input is not worked on twice; a new block or tool version is', async () => {
  const seen = { calls: 0, now: 0, most: 0 }, { store, runner } = setup(lengthTool(1, seen));
  const input = { word: { text: 'chào' } };
  const first = await runner.run(measure, input);
  assert.deepEqual(first, { key: first.key, outputs: { size: { n: 4 } }, reused: false });
  assert.deepEqual(await runner.run(measure, input), { ...first, reused: true });
  assert.equal(seen.calls, 1);
  assert.equal((await runner.run(defineBlock({ ...measure, version: 2 }), input)).reused, false);
  assert.equal((await setup(lengthTool(2, seen), store).runner.run(measure, input)).reused, false);
  assert.equal(seen.calls, 3);
});

test('a saved result that no longer fits its contract is an error, not an answer', async () => {
  const { runner } = setup(), input = { word: { text: 'chào' } };
  await runner.run(measure, input);
  const grown = contract('Size', 1, z.object({ n: z.number().int(), unit: z.string() }));
  await assert.rejects(runner.run(defineBlock({ ...measure, output: { size: grown }, run: async () => ({ size: { n: 4, unit: 'chữ' } }), check: () => [] }), input), /kết quả đã lưu "size" không đúng kiểu Size@1/);
});

test('a result that breaks its type or its check is refused, logged and not kept', async () => {
  const { store, runner } = setup();
  const wrong = defineBlock({ ...measure, id: 'word.wrong', run: async () => ({ size: { n: 1.5 } }) });
  await assert.rejects(runner.run(wrong, { word: { text: 'a' } }), /đầu ra "size" không đúng kiểu Size@1/);
  for (let i = 0; i < 2; i++) await assert.rejects(runner.run(measure, { word: { text: 'dài quá mức' } }), /từ quá dài/);
  await assert.rejects(runner.run(measure, { word: { text: '' } }), /đầu vào "word" không đúng kiểu Word@1/);
  assert.deepEqual(store.events(runner.runId).map(e => e.kind), ['started', 'failed', 'started', 'failed', 'started', 'failed', 'failed']);
});

test('a block gets only the tools it declared', async () => {
  const { runner } = setup();
  const sneaky = defineBlock({ ...measure, id: 'word.sneaky', tools: [] });
  await assert.rejects(runner.run(sneaky, { word: { text: 'a' } }), /gọi công cụ chưa khai báo: text.length/);
  const lost = defineBlock({ ...measure, id: 'word.lost', tools: ['no.such'] });
  await assert.rejects(runner.run(lost, { word: { text: 'a' } }), /không có công cụ này/);
});

test('runEach keeps order, survives a bad item and respects the resource limit', async () => {
  const seen = { calls: 0, now: 0, most: 0 }, { runner } = setup(lengthTool(1, seen));
  const words = ['a', 'bb', 'một từ rất dài', 'dddd', 'eeeee', 'ffffff'];
  const results = await runner.runEach(measure, words.map(text => ({ word: { text } })), { parallel: 6 });
  assert.deepEqual(results.map(r => (r.ok ? r.outputs.size.n : 'lỗi')), [1, 2, 'lỗi', 4, 5, 6]);
  assert.equal(seen.most, 2);
});

test('runners that share counters do not use more of the machine together than one may alone', async () => {
  const seen = { calls: 0, now: 0, most: 0 }, tool = lengthTool(1, seen), limits = limitersOf({ cpu: 2 });
  const runners = Array.from({ length: 3 }, () => new Runner({ store: new Store(':memory:'), tools: [tool], limits }));
  const words = ['a', 'bb', 'ccc', 'dddd'].map(text => ({ word: { text } }));
  const all = await Promise.all(runners.map(r => r.runEach(measure, words)));
  assert.ok(all.flat().every(r => r.ok));
  assert.deepEqual([seen.calls, seen.most], [12, 2]);
});
