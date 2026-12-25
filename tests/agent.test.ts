// An agent job from question to accepted work, with a scripted model in place of a paid one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, Lost, ModelThinker, OutOfBudget, Purse, Runner, SentBack, Store, SUBMIT, type Answer, type Ask, type Model, type Thinker, type Tool } from '#core';

const Word = contract('Word', 1, z.object({ text: z.string().min(1) }));
const Rhyme = contract('Rhyme', 1, z.object({ word: z.string(), with: z.string(), looked: z.number() }));

const lookUp: Tool = {
  name: 'words.look_up',
  version: 1,
  offer: { about: 'Tra từ', input: z.object({ ending: z.string().min(2) }) },
  call: async ({ ending }: { ending: string }) => [{ text: ending === 'ây' ? 'mây, cây' : 'không có' }],
};

const rhyme = defineBlock({
  id: 'word.rhyme',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { word: Word },
  output: { rhyme: Rhyme },
  tools: ['words.look_up'],
  budget: { calls: 4, usd: 0.1, minutes: 1 },
  role: 'Tìm một từ cùng vần.',
  draft: z.object({ with: z.string() }),
  brief: ({ word }) => [{ text: word.text }],
  check: ({ word }, draft, { calls }) => [...(draft.with === word.text ? ['trùng từ đã cho'] : []), ...(calls.length ? [] : ['chưa tra từ nào'])],
  finish: ({ word }, draft, { calls }) => ({ rhyme: { word: word.text, with: draft.with, looked: calls.length } }),
});

type Step = Partial<Answer> | ((ask: Ask) => Partial<Answer>) | Error;
const call = (name: string, input: unknown): Partial<Answer> => ({ kind: 'calls', calls: [{ id: `${name}-id`, name, input }] });

/** Answers from a list, one cent each, and remembers what it was asked. */
function scripted(steps: Step[], price = 0.01, id = 'kịch bản/1') {
  const asked: Ask[] = [];
  const model: Model = {
    id,
    afford: (_, usd) => (usd < price ? null : { usd: price, tokens: 100 }),
    async answer(ask) {
      asked.push(structuredClone({ ...ask, offers: [] }));
      const step = steps[asked.length - 1];
      if (!step) throw Error('kịch bản đã hết');
      if (step instanceof Error) throw step;
      return { kind: 'said', raw: asked.length, text: '', calls: [], usd: price, size: 10, usage: {}, ...(typeof step === 'function' ? step(ask) : step) };
    },
  };
  return { model, asked };
}

function setup(model: Model, { usd = 1, store = new Store(':memory:') } = {}) {
  const purse = new Purse('lượt chạy này', usd);
  return { store, purse, runner: new Runner({ store, tools: [lookUp], limits: { network: 2 }, thinkerFor: () => new ModelThinker(model, purse) }) };
}

const input = { word: { text: 'bay' } };

test('money set aside for a call under way is waited for, not taken for spent', async () => {
  const talk = [call('words.look_up', { ending: 'ây' }), call('submit', { with: 'mây' })], under: { now: number; most: number } = { now: 0, most: 0 };
  // Holds four cents for a call that costs one, so only two fit side by side.
  const model: Model = {
    id: 'dè dặt/1',
    afford: (_, usd) => (usd < 0.04 ? null : { usd: 0.04, tokens: 100 }),
    async answer(ask) {
      under.most = Math.max(under.most, ++under.now);
      await new Promise(r => setTimeout(r, 5));
      under.now--;
      return { kind: 'calls', raw: 0, text: '', calls: [], usd: 0.01, size: 10, usage: {}, ...talk[ask.turns.length >> 1] };
    },
  };
  const purse = new Purse('lượt chạy này', 0.115);
  const runner = new Runner({ store: new Store(':memory:'), tools: [lookUp], limits: { network: 9 }, thinkerFor: () => new ModelThinker(model, purse) });
  const got = await runner.runEach(rhyme, ['bay', 'cay', 'hay', 'say'].map(text => ({ word: { text } })));
  assert.ok(got.every(r => r.ok), JSON.stringify(got));
  assert.equal(under.most, 2);
  assert.equal(purse.spent.toFixed(2), '0.08');
  // What is left now is too little for good, and nobody waits for more.
  const late = await runner.runEach(rhyme, [{ word: { text: 'tay' } }]);
  assert.ok(!late[0]!.ok && /hết ngân sách: trần 0.115 USD, đã tiêu 0.0800/.test(late[0]!.error));
});

test('the thinker uses tools, is told its mistakes, hands in again, and finished work is not paid for twice', async () => {
  const { model, asked } = scripted([call('submit', { with: 'bay' }), call('words.look_up', { ending: 'ây' }), call('submit', { with: 'mây' })]);
  const { runner, store, purse } = setup(model);
  const first = await runner.run(rhyme, input);
  assert.deepEqual(first, { key: first.key, outputs: { rhyme: { word: 'bay', with: 'mây', looked: 1 } }, reused: false, draft: { with: 'mây' } });
  assert.deepEqual(asked.map(a => a.turns.length), [1, 3, 5]);
  const [, , refused] = asked[1]!.turns;
  assert.ok(refused?.from === 'tools' && refused.replies[0]!.failed);
  assert.match(JSON.stringify(refused), /trùng từ đã cho.*chưa tra từ nào.*Còn 3 lượt/s);
  assert.equal(purse.spent.toFixed(2), '0.03');
  assert.deepEqual(store.events(runner.runId).map(e => e.kind), ['started', 'asked', 'used', 'asked', 'used', 'asked', 'used', 'done']);

  assert.deepEqual(await runner.run(rhyme, input), { ...first, reused: true });
  assert.equal(asked.length, 3);
});

test('another model, other instructions or a remark make it new work; the remark comes with the old draft', async () => {
  const store = new Store(':memory:');
  const win = [call('words.look_up', { ending: 'ây' }), call('submit', { with: 'mây' })];
  const { draft } = await setup(scripted(win).model, { store }).runner.run(rhyme, input);
  const again = scripted(win, 0.01, 'kịch bản/2');
  assert.equal((await setup(again.model, { store }).runner.run(rhyme, input)).reused, false);
  assert.equal((await setup(scripted(win).model, { store }).runner.run(defineBlock({ ...rhyme, role: 'Khác.' }), input)).reused, false);

  const redone = scripted([call('words.look_up', { ending: 'ây' }), call('submit', { with: 'cây' })]);
  const redo = { notes: [{ by: 'user' as const, about: null, text: 'Đổi từ khác, đừng dùng mây' }], draft };
  assert.deepEqual((await setup(redone.model, { store }).runner.run(rhyme, input, redo)).outputs.rhyme.with, 'cây');
  assert.match(JSON.stringify(redone.asked[0]!.turns[0]), /đừng dùng mây.*with.*mây/s);
});

test('bad calls are answered, not thrown', async () => {
  const { model, asked } = scripted([call('rm.rf', {}), call('words.look_up', { ending: 'y' }), { kind: 'said', text: 'Từ cùng vần là mây.' }]);
  await assert.rejects(setup(model).runner.run(rhyme, input), /kịch bản đã hết/);
  assert.match(JSON.stringify(asked[1]!.turns.at(-1)), /Không có công cụ \\"rm.rf\\"/);
  assert.match(JSON.stringify(asked[2]!.turns.at(-1)), /Sai định dạng: ending/);
  assert.match(JSON.stringify(asked[3]!.turns.at(-1)), /Bài chưa được nộp/);
});

test('ceilings: no permission, one job, the whole run and the number of calls', async () => {
  const none = scripted([call('submit', { with: 'mây' })]);
  await assert.rejects(setup(none.model, { usd: 0 }).runner.run(rhyme, input), (e: Error) => e instanceof OutOfBudget && /lượt chạy này chưa được phép tiêu tiền/.test(e.message));
  assert.equal(none.asked.length, 0);

  const talk = Array.from({ length: 9 }, () => ({ kind: 'said' }) as const);
  await assert.rejects(setup(scripted(talk, 0.04).model).runner.run(rhyme, input), /một việc word.rhyme hết ngân sách: trần 0.1 USD, đã tiêu 0.0800/);
  await assert.rejects(setup(scripted(talk, 0.04).model, { usd: 0.05 }).runner.run(rhyme, input), /lượt chạy này hết ngân sách: trần 0.05/);
  await assert.rejects(setup(scripted(talk, 0.001).model).runner.run(rhyme, input), /hết 4 lượt gọi model/);
});

test('jobs side by side cannot pass the ceiling of the run together', async () => {
  const { model, asked } = scripted(Array.from({ length: 40 }, () => ({ kind: 'said' }) as const), 0.03);
  const { runner, purse } = setup(model, { usd: 0.1 });
  await runner.runEach(rhyme, ['a', 'b', 'c', 'd', 'e', 'f'].map(text => ({ word: { text } })));
  assert.equal(asked.length, 3);
  assert.ok(purse.spent <= 0.1);
});

test('a spoilt answer is asked once more; a broken call is written down at its highest price', async () => {
  const spoilt = { kind: 'spoilt', trouble: 'sai khuôn' } as const;
  const { model } = scripted([spoilt, call('words.look_up', { ending: 'ây' }), call('submit', { with: 'mây' })]);
  assert.equal((await setup(model).runner.run(rhyme, input)).outputs.rhyme.with, 'mây');
  await assert.rejects(setup(scripted([spoilt, spoilt]).model).runner.run(rhyme, input), /sai khuôn/);
  // An answer that broke off on its way is asked for again too, and what it may have cost is kept.
  const lost = setup(scripted([new Lost('đứt'), call('words.look_up', { ending: 'ây' }), call('submit', { with: 'mây' })]).model);
  assert.equal((await lost.runner.run(rhyme, input)).outputs.rhyme.with, 'mây');
  assert.equal(lost.purse.spent.toFixed(2), '0.03');
  await assert.rejects(setup(scripted([{ kind: 'gave up', trouble: 'từ chối' }]).model).runner.run(rhyme, input), /từ chối/);

  const { runner, purse, store } = setup(scripted([Error('đứt mạng')]).model);
  await assert.rejects(runner.run(rhyme, input), /đứt mạng/);
  assert.equal(purse.spent, 0.01);
  assert.deepEqual(store.events(runner.runId).map(e => [e.kind, e.data.usd]), [['started', undefined], ['asked', 0.01], ['failed', undefined]]);
});

const Line = contract('Line', 1, z.object({ words: z.array(z.string()).min(1) }));
/** Puts words in a row, one at a time. */
const row = defineBlock({
  id: 'word.row',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { word: Word },
  output: { line: Line },
  tools: ['words.look_up'],
  budget: { calls: 3, usd: 0.1, minutes: 1 },
  role: 'Xếp từ.',
  draft: z.object({ words: z.array(z.string()).min(1, 'chưa có từ nào') }),
  brief: ({ word }) => [{ text: word.text }],
  bench(_, desk, earlier) {
    const words = [...(earlier?.words ?? [])];
    const put: Tool = {
      name: 'row.put', version: 1, offer: { about: 'Thêm một từ', input: z.object({ word: z.string() }) },
      async call({ word }: { word: string }) {
        const known = await desk.tool<{ text: string }[]>('words.look_up', { ending: word.slice(-2) });
        words.push(word);
        return [{ text: `${words.join(' ')} (${known[0]!.text})` }];
      },
    };
    const stop: Tool = { name: 'row.refuse', version: 1, offer: { about: 'Trả lại từ đã cho', input: z.object({}) }, call: async () => Promise.reject(new SentBack('word', [{ by: 'director', about: null, text: 'từ khó' }])) };
    return { tools: [put, stop], draft: () => ({ words: [...words] }) };
  },
  check: (_, { words }) => (words.includes('sai') ? ['có từ sai'] : []),
  finish: (_, draft) => ({ line: draft }),
});
const puts = (...words: string[]): Partial<Answer> => ({ kind: 'calls', calls: words.map((word, i) => ({ id: `p${i}`, name: 'row.put', input: { word } })) });

test('work on a bench is built up in the order asked for, and sent-back work goes on from there', async () => {
  const { model, asked } = scripted([call(SUBMIT, {}), puts('mây', 'cây', 'bay'), call(SUBMIT, {})]), { runner } = setup(model);
  const { outputs, draft } = await runner.run(row, input);
  assert.deepEqual(outputs.line.words, ['mây', 'cây', 'bay']);
  assert.match(JSON.stringify(asked[1]!.turns), /chưa có từ nào/);
  assert.match(JSON.stringify(asked[2]!.turns), /mây cây bay \(không có\)/);
  const second = scripted([puts('may'), call(SUBMIT, {})]);
  const again = await setup(second.model).runner.run(row, input, { notes: [{ by: 'user', about: null, text: 'thêm một từ' }], draft });
  assert.deepEqual(again.outputs.line.words, ['mây', 'cây', 'bay', 'may']);
  assert.match(JSON.stringify(second.asked[0]!.turns), /thêm một từ.*nằm sẵn trên bàn/);
});

test('things asked of a bench at the same time are done one after the other', async () => {
  const last = z.object({ words: z.array(z.string()) });
  /** Reads what lies there, waits, and writes it back with one word more: two of these at once would lose a word. */
  const slow = defineBlock({
    id: 'word.slow', version: 1, kind: 'agent', executors: ['ide'], input: { word: Word }, output: { line: Line }, tools: [], budget: { calls: 3, usd: 0.1, minutes: 1 }, role: 'Xếp từ.', draft: last,
    brief: () => [],
    bench() {
      let words: string[] = [];
      const put: Tool = { name: 'row.put', version: 1, offer: { about: 'Thêm một từ', input: z.object({ word: z.string() }) }, async call({ word }: { word: string }) {
        const next = [...words, word];
        await new Promise(done => setTimeout(done, 5));
        words = next;
        return [{ text: words.join(' ') }];
      } };
      return { tools: [put], draft: () => ({ words }) };
    },
    check: () => [],
    finish: (_, draft) => ({ line: draft }),
  });
  const together: Thinker = { id: 'ide:tay', executor: 'ide', think: async job => void (await Promise.all([...['mây', 'cây', 'bay'].map(word => job.use('row.put', { word })), job.use(SUBMIT, {})])) };
  const { outputs } = await new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => together }).run(slow, input);
  assert.deepEqual(outputs.line.words, ['mây', 'cây', 'bay']);
});

test('when calls, money or time run out, what lies on the bench is handed in, if it is good enough', async () => {
  const run = (steps: Step[], usd?: number) => setup(scripted(steps).model, { usd }).runner.run(row, input).then(r => r.outputs.line.words.join(' '));
  assert.equal(await run([puts('mây'), puts('cây'), puts('bay')]), 'mây cây bay');
  assert.equal(await run([puts('mây'), puts('cây')], 0.02), 'mây cây');
  await assert.rejects(run([puts('mây'), puts('sai'), puts('bay')]), OutOfBudget);
  await assert.rejects(run([{}, {}, {}]), OutOfBudget, 'bàn trống thì không có gì để nộp');
});

test('what a thinker still owes its work is asked of it, but not once it may not go on', async () => {
  const looked = defineBlock({ ...row, owed: (_input, _draft, { calls }) => (calls.at(-1)?.tool === 'words.look_up' ? [] : ['chưa tra lại từ cuối']) });
  const { model, asked } = scripted([puts('mây'), call(SUBMIT, {}), call('words.look_up', { ending: 'ây' }), call(SUBMIT, {})]), longer = { ...looked, budget: { ...row.budget, calls: 4 } };
  assert.deepEqual((await setup(model).runner.run(longer, input)).outputs.line.words, ['mây']);
  assert.match(JSON.stringify(asked[2]!.turns), /Chưa nộp được, còn việc phải làm trước:.*chưa tra lại từ cuối/);
  const late = setup(scripted([puts('mây'), call(SUBMIT, {}), puts('cây')]).model).runner.run(looked, input);
  assert.deepEqual((await late).outputs.line.words, ['mây', 'cây']);
  // What is wrong with the work itself is wrong at any time.
  await assert.rejects(setup(scripted([puts('mây'), puts('sai'), puts('cây')]).model).runner.run(looked, input), OutOfBudget);
});

test('a thinker may end its job by sending earlier work back', async () => {
  const { runner } = setup(scripted([puts('mây'), call('row.refuse', {})]).model);
  await assert.rejects(runner.run(row, input), (e: unknown) => e instanceof SentBack && e.to === 'word');
});
