// Blocks joined by data: what is refused before anything runs, what runs when, and how work goes back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, Flow, listOf, maybe, Runner, SentBack, Store, SUBMIT, type AgentJob, type BlockShelf, type Contract, type Ports, type Step, type Thinker } from '#core';
import { shelf as real } from '../apps/cli/shelf.ts';
import gate from '../blocks/gate.approve/block.ts';

// A little trade: words are made into lines, a judge reads each line, the user signs it, all lines become a poem.
const wordShape = z.object({ id: z.string(), text: z.string() });
const Word = contract('Word', 1, wordShape), Words = contract('Words', 1, z.object({ words: z.array(wordShape) })), Line = contract('Line', 1, z.object({ id: z.string(), text: z.string() }));
const Verdict = contract('Verdict', 1, z.object({ good: z.boolean() })), Poem = contract('Poem', 1, z.object({ text: z.string() }));
const agent = { version: 1, kind: 'agent' as const, executors: ['api' as const], tools: [], budget: { calls: 1, usd: 0, minutes: 1 }, role: 'Thử.' };

const write = defineBlock({
  ...agent, id: 'line.write', input: { word: Word, last: maybe(Line) }, output: { line: Line }, draft: z.object({ text: z.string() }),
  brief: () => [], check: () => [], finish: ({ word }, { text }) => ({ line: { id: word.id, text } }),
});
const judge = defineBlock({
  ...agent, id: 'line.judge', input: { line: Line }, output: { verdict: Verdict }, draft: z.object({ good: z.boolean() }),
  brief: () => [], check: () => [], finish: (_, verdict) => ({ verdict }),
  sendBack: ({ line }, { verdict }) => (verdict.good ? [] : [{ to: 'line', notes: [{ by: 'reviewer', about: null, text: `"${line.text}" chưa hay` }] }]),
});
const poem = defineBlock({ id: 'poem.join', version: 1, kind: 'code', input: { lines: listOf(Line) }, output: { poem: Poem }, tools: [], run: async ({ lines }) => ({ poem: { text: lines.map(l => l.text).join('/') } }) });
const signed = ({ item, ...show }: Ports) => gate(item as Contract, show);
const shelf: BlockShelf = { 'line.write': write, 'line.judge': judge, 'poem.join': poem, 'gate.approve': signed };
const file = () => ({
  id: 'poem', version: 1,
  nodes: {
    verse: {
      each: '$run.words' as string,
      nodes: {
        write: { block: 'line.write@1', in: { word: '$each', last: '$prev.write.line' } as Record<string, string>, sendBack: undefined as Record<string, string> | undefined, max: undefined as number | undefined },
        judge: { block: 'line.judge@1', in: { line: 'write.line' }, sendBack: { line: 'write' }, max: 2 as number | undefined },
        ok: { block: 'gate.approve@3', in: { item: 'write.line', verdict: 'judge.verdict' }, sendBack: { line: 'write' } },
      },
    },
    poem: { block: 'poem.join@1', in: { lines: 'verse[*].ok.item' } },
  } as Record<string, any>,
});
/** `$run.words` has no known type, so a list comes from a block here. */
const list = defineBlock({ id: 'word.list', version: 1, kind: 'code', input: { words: Words }, output: { words: Words }, tools: [], run: async input => input });
const lined = () => {
  const f = file();
  f.nodes = { list: { block: 'word.list@1', in: { words: '$run.words' } }, ...f.nodes };
  f.nodes.verse.each = 'list.words.words';
  return f;
};
const all: BlockShelf = { ...shelf, 'word.list': list };

test('a missing block is told once, not again by everything that hangs on it', () => {
  const film = JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8'));
  assert.equal(new Flow(film, real).id, 'film');
  const { 'story.facts': _, 'audio.timing': __, ...rest } = real;
  assert.throws(() => new Flow(film, rest), (e: Error) => /facts: chưa có block story.facts/.test(e.message) && /timing: chưa có block audio.timing/.test(e.message) && !/okStory|video/.test(e.message));
});

test('a flow that could not work is refused when it is loaded', () => {
  const refused = (change: (nodes: Record<string, any>) => void, why: RegExp) => {
    const f = lined();
    change(f.nodes);
    assert.throws(() => new Flow(f, all), why);
  };
  assert.doesNotThrow(() => new Flow(lined(), all));
  refused(n => (n.poem.in.lines = 'verse[*].judge.verdict'), /poem: "lines" cần Line@1\[\], nhưng .* là Verdict@1\[\]/);
  refused(n => (n.poem.in.lines = 'verse.ok.item'), /chạy nhiều lần, phải ghi verse\[\*\]/);
  refused(n => (n.poem.in.lines = 'verse[*].gone.item'), /không có node "gone"/);
  refused(n => delete n.poem.in.lines, /poem: thiếu đầu vào "lines"/);
  refused(n => (n.poem.in.more = 'list.words'), /không có đầu vào "more"/);
  refused(n => (n.poem.in.lines = 'nowhere.x'), /không có node "nowhere"/);
  refused(n => (n.poem.in.lines = 'list.lines'), /không có đầu ra "lines", chỉ có words/);
  refused(n => (n.verse.nodes.write.in.last = 'judge.verdict'), /nối thành vòng: .*write → .*judge/);
  refused(n => (n.verse.nodes.write.in.last = 'write.line'), /nối thành vòng/);
  refused(n => (n.verse.nodes.judge.max = undefined), /phải có "max"/);
  refused(n => (n.verse.nodes.judge.sendBack.line = 'poem'), /không phải block agent/);
  refused(n => (n.verse.nodes.judge.sendBack.line = 'gone'), /không có node này/);
  refused(n => (n.verse.each = 'list.words'), /không phải danh sách/);
  refused(n => (n.verse.nodes.ok.in.item = '$each'), /phải nối với cả một đầu ra/);
  refused(n => (n.poem.block = 'poem.join@2'), /viết cho poem.join@2, block đang là bản 1/);
  refused(n => (n.poem.blok = 1), /blok/);
});

/** Answers from a script, and remembers what it was asked. */
function player(answer: (block: string, input: any, redo: string) => unknown) {
  const asked: string[] = [];
  const thinker: Thinker = {
    id: 'thử', executor: 'api',
    async think(job: AgentJob) {
      const said = job.opening.map(p => ('text' in p ? p.text : '')).join('\n'), input = (job as any).block, name = input.id as string;
      asked.push(name);
      const reply = await job.use(SUBMIT, answer(name, asked.filter(a => a === name).length, said));
      assert.ok(!reply.failed, JSON.stringify(reply.parts));
    },
  };
  return { thinker, asked };
}
const words = { words: [{ id: 'w1', text: 'mưa' }, { id: 'w2', text: 'nắng' }] };
const at = (steps: Step[], state: Step['state']) => steps.filter(s => s.state === state).map(s => s.at);
const approve = (runner: Runner) => runner.waiting.forEach(p => runner.decide(p.key, { approve: null }));

test('a flow stops at a gate, goes on after it, one scene after the other, and nothing is asked twice', async () => {
  const store = new Store(':memory:'), { thinker, asked } = player((block, n) => (block === 'line.write' ? { text: `câu ${n}` } : { good: true }));
  const flow = new Flow(lined(), all), open = () => new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
  let runner = open(), end = await flow.run(runner, { words });
  assert.deepEqual([end.done, at(end.steps, 'done'), at(end.steps, 'waiting')], [false, ['list', 'verse/w1/write', 'verse/w1/judge'], ['verse/w1/ok']]);
  assert.deepEqual(at(end.steps, 'blocked').sort(), ['poem', 'verse/w2/judge', 'verse/w2/ok', 'verse/w2/write'], 'cảnh sau chờ cảnh trước được duyệt');
  approve(runner);
  // As after closing the program: only the store is left.
  runner = open();
  end = await flow.run(runner, { words });
  assert.deepEqual([at(end.steps, 'waiting'), asked.length], [['verse/w2/ok'], 4]);
  approve(runner);
  end = await flow.run(runner, { words });
  assert.deepEqual([end.done, (end.steps.find(s => s.at === 'poem')!.outputs as any).poem.text, asked.length], [true, 'câu 1/câu 2', 4]);
  await assert.rejects(flow.run(runner, {}), /cần "words" kiểu Words@1/);
});

test('the reviewer sends back a few times, then the user sees it anyway; the user has the last word', async () => {
  const seen: string[] = [], store = new Store(':memory:');
  const { thinker, asked } = player((block, n, said) => (block === 'line.write' ? (seen.push(said), { text: `bản ${n}` }) : { good: false }));
  const flow = new Flow(lined(), all), one = { words: [words.words[0]!] }, runner = new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
  let end = await flow.run(runner, { words: one });
  assert.deepEqual([at(end.steps, 'waiting'), asked.filter(a => a === 'line.write').length, asked.filter(a => a === 'line.judge').length], [['verse/w1/ok'], 3, 3], 'dựng 1 lần, sửa 2 lần');
  assert.match(seen[2]!, /"bản 2" chưa hay/);
  assert.ok(!/"bản 1"/.test(seen[2]!) && /bản 2/.test(seen[2]!), 'sửa tiếp trên bản gần nhất');

  runner.decide(runner.waiting[0]!.key, { sendBack: 'line', notes: [{ by: 'user', about: null, text: 'Bớt buồn đi.' }] });
  end = await flow.run(runner, { words: one });
  assert.match(seen[3]!, /Bớt buồn đi\./);
  assert.deepEqual([seen.length, at(end.steps, 'waiting')], [6, ['verse/w1/ok']], 'người dùng góp ý thì reviewer được đếm lại');

  // Everything is found again in the store, in the same order.
  const later = new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker }), before = asked.length;
  end = await flow.run(later, { words: one });
  assert.deepEqual([asked.length, at(end.steps, 'waiting')], [before, ['verse/w1/ok']]);
  approve(later);
  assert.ok((await flow.run(later, { words: one })).done);
});

test('work that comes back unchanged does not go round for ever', async () => {
  const { thinker } = player(block => (block === 'line.write' ? { text: 'y như cũ' } : { good: true }));
  const flow = new Flow(lined(), all), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker }), one = { words: [words.words[0]!] };
  await flow.run(runner, { words: one });
  runner.decide(runner.waiting[0]!.key, { sendBack: 'line', notes: [{ by: 'user', about: null, text: 'Khác đi.' }] });
  const end = await flow.run(runner, { words: one });
  assert.match(end.steps.find(s => s.at === 'verse/w1/ok')!.error!, /vẫn y như cũ/);
});

test('an agent that cannot go on sends the right item back, is not asked the same again, and gives up at last', async () => {
  // Outside the group: each word is chosen first, and writing may refuse a word.
  const pick = defineBlock({ ...agent, id: 'word.pick', input: { word: Word }, output: { word: Word }, draft: z.object({ text: z.string() }), brief: () => [], check: () => [], finish: ({ word }, { text }) => ({ word: { ...word, text } }) });
  const fussy = defineBlock({ ...write, finish: ({ word }, { text }) => (/xấu/.test(word.text) ? Promise.reject(new SentBack('word', [{ by: 'director', about: word.id, text: `không viết được với "${word.text}"` }])) : { line: { id: word.id, text } }) });
  const f = lined();
  f.nodes.pick = { block: 'word.pick@1', each: 'list.words.words', in: { word: '$each' } };
  f.nodes.verse.nodes.write.in.word = 'pick[$key].word';
  f.nodes.verse.nodes.write.sendBack = { word: 'pick' };
  f.nodes.verse.nodes.write.max = 1;
  const flow = new Flow(f, { ...all, 'word.pick': pick, 'line.write': fussy });

  const run = async (better: string) => {
    const store = new Store(':memory:'), { thinker, asked } = player((block, _, said) => (block === 'word.pick' ? { text: /không viết được/.test(said) ? better : 'xấu' } : block === 'line.write' ? { text: 'hay' } : { good: true }));
    const go = () => flow.run(new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker }), { words });
    const first = await go(), count = asked.length, again = await go();
    assert.equal(asked.length, count, 'chạy lại không hỏi lại điều đã biết');
    return { first, again, asked };
  };
  const good = await run('đẹp');
  assert.deepEqual([at(good.first.steps, 'waiting'), good.asked.filter(a => a === 'word.pick').length], [['verse/w1/ok'], 3], 'chỉ từ của cảnh đầu phải chọn lại');
  const bad = await run('vẫn xấu');
  assert.match(bad.again.steps.find(s => s.at === 'verse/w1/write')!.error!, /đã trả lại 1 lần mà vẫn chưa được.*không viết được với "vẫn xấu"/);
});

test('work that is only waited for may fail: the flow goes on, tells it, and is done without it', async () => {
  const f = lined(), order: string[] = [];
  f.nodes.pick = { block: 'word.pick@1', each: 'list.words.words', in: { word: '$each' } };
  f.nodes.poem = { block: 'poem.join@1', in: { lines: 'write[*].line' }, after: ['pick'] };
  f.nodes.write = { block: 'line.write@1', each: 'list.words.words', in: { word: '$each', last: '$run.last' }, after: ['pick'] };
  delete f.nodes.verse;
  const pick = defineBlock({ id: 'word.pick', version: 1, kind: 'code', input: { word: Word }, output: { word: Word }, tools: [], run: async ({ word }) => { order.push(word.id); if (word.id === 'w2') throw Error('hỏng'); return { word }; } });
  const { thinker } = player(() => (order.push('viết'), { text: 'hay' }));
  const blocks = { ...all, 'word.pick': pick }, go = () => new Flow(f, blocks).run(new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker }), { words, last: null });
  const end = await go();
  assert.deepEqual([end.done, at(end.steps, 'failed'), order.indexOf('viết')], [true, ['pick/w2'], words.words.length]);
  f.nodes.poem.after = ['verse'];
  assert.throws(go, /"after" chỉ đợi được node ngoài nhóm, không có "verse"/);
});

test('a failure stops only what depends on it', async () => {
  const { thinker } = player(() => { throw Error('mất mạng'); });
  const f = lined();
  const end = await new Flow(f, all).run(new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker }), { words });
  assert.deepEqual([at(end.steps, 'failed'), at(end.steps, 'done')], [['verse/w1/write'], ['list']]);
  assert.match(end.steps.find(s => s.state === 'failed')!.error!, /mất mạng/);
});

test('a list with nothing in it holds nobody up', async () => {
  const up = defineBlock({ id: 'word.up', version: 1, kind: 'code', input: { word: Word }, output: { line: Line }, tools: [], run: async ({ word }) => ({ line: { id: word.id, text: word.text.toUpperCase() } }) });
  const made = async (words: { id: string; text: string }[], after?: string[]) => {
    const nodes = { list: { block: 'word.list@1', in: { words: '$run.words' } }, up: { block: 'word.up@1', each: 'list.words.words', in: { word: '$each' } }, poem: { block: 'poem.join@1', in: { lines: after ? '$run.lines' : 'up[*].line' }, ...(after && { after }) } };
    const { done, steps } = await new Flow({ id: 'up', version: 1, nodes }, { ...all, 'word.up': up }).run(new Runner({ store: new Store(':memory:'), tools: [], limits: {} }), { words: { words }, lines: [] });
    return [done, steps.map(s => s.at)];
  };
  assert.deepEqual(await made([{ id: 'a', text: 'mưa' }]), [true, ['list', 'up/a', 'poem']]);
  assert.deepEqual(await made([]), [true, ['list', 'poem']]);
  assert.deepEqual(await made([], ['up']), [true, ['list', 'poem']], 'cũng không giữ chân node chạy sau nó');
});
