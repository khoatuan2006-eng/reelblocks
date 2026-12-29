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
        ok: { block: 'gate.approve@4', in: { item: 'write.line', verdict: 'judge.verdict' }, sendBack: { line: 'write' } },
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

test('the first item may go on from something given, and every other from the one before it', async () => {
  const f = lined(), given = { id: 'w0', text: 'xưa' }, heard: unknown[] = [];
  f.nodes.verse.nodes.write.in.last = '$prev.write.line | $run.last';
  const hearing = defineBlock({ ...write, brief: ({ last }) => (heard.push(last), []) }), { thinker } = player((block, nth) => (block === 'line.write' ? { text: `câu ${nth}` } : { good: true }));
  const flow = new Flow(f, { ...all, 'line.write': hearing }), words = { words: [{ id: 'w1', text: 'a' }, { id: 'w2', text: 'b' }] }, go = (last: unknown) => flow.run(new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker }), { words, last });
  await go(given);
  assert.deepEqual([heard[0], (heard.at(-1) as { id: string }).id], [given, 'w1']);
  heard.length = 0;
  await go(null);
  assert.equal(heard[0], null);
  await assert.rejects(go({ id: 5 }), /cần "last" kiểu Line/);
  for (const wire of ['$each | $run.last', '$prev.write.line | list.words', '$prev.write.line | $run.a.b']) assert.throws(() => (f.nodes.verse.nodes.write.in.last = wire, new Flow(f, all)), /không hiểu/);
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

test('a flow stops at a gate, goes on after it, and nothing is asked twice', async () => {
  const store = new Store(':memory:'), { thinker, asked } = player((block, n) => (block === 'line.write' ? { text: `câu ${n}` } : { good: true }));
  const flow = new Flow(lined(), all), open = () => new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
  let runner = open(), end = await flow.run(runner, { words });
  assert.deepEqual([end.done, at(end.steps, 'done'), at(end.steps, 'waiting')], [false, ['list', 'verse/w1/write', 'verse/w1/judge', 'verse/w2/write', 'verse/w2/judge'], ['verse/w1/ok', 'verse/w2/ok']]);
  assert.deepEqual(at(end.steps, 'blocked'), ['poem']);
  approve(runner);
  // As after closing the program: only the store is left.
  runner = open();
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

test('an automatic repair that changes nothing reaches the user with the original failed review, without a second judgement', async () => {
  const store = new Store(':memory:'), one = { words: { words: [words.words[0]!] } };
  const keeping = defineBlock({ ...judge, keeps: ({ verdict }) => verdict, faults: (_, { verdict }) => verdict.good ? 0 : 100 });
  const flow = new Flow(lined(), { ...all, 'line.judge': keeping });
  const { thinker, asked } = player((name, n) => name === 'line.write' ? { text: n <= 2 ? 'cũ' : 'mới' } : { good: n > 1 });
  const open = () => new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
  try {
    const first = await flow.run(open(), one);
    const gate = first.steps.find(s => s.at === 'verse/w1/ok')!.gate!;
    assert.deepEqual(at(first.steps, 'waiting'), ['verse/w1/ok']);
    assert.deepEqual(gate.given.verdict, { good: false });
    assert.deepEqual(asked, ['line.write', 'line.judge', 'line.write']);
    const later = open();
    await flow.run(later, one);
    assert.equal(later.waiting[0]!.key, gate.key);
    assert.equal(asked.length, 3);
    later.decide(gate.key, { sendBack: 'line', notes: [{ by: 'user', about: null, text: 'Thử cách khác' }] });
    const next = await flow.run(later, one);
    const changed = next.steps.find(s => s.at === 'verse/w1/ok')!.gate!;
    assert.notEqual(changed.key, gate.key);
    assert.deepEqual(changed.given.verdict, { good: true });
    assert.deepEqual(asked.slice(3), ['line.write', 'line.judge']);
  } finally { store.close(); }
});

test('when nothing may be sent back any more, the user gets the try with least wrong in it, not the last', async () => {
  // Faults of the 1st, 2nd and 3rd try, and which of them the user should see.
  const counted = defineBlock({ ...judge, faults: ({ line }) => Number(/\d+$/.exec(line.text)![0]) });
  for (const [faults, best] of [[[3, 1, 2], 1], [[1, 3, 2], 1], [[3, 2, 1], 1], [[2, 2, 2], 2]] as const) {
    const store = new Store(':memory:'), { thinker, asked } = player((name, n) => (name === 'line.write' ? { text: `bản ${n} lỗi ${faults[(n - 1) % 3]}` } : { good: false }));
    const flow = new Flow(lined(), { ...all, 'line.judge': counted }), one = { words: [words.words[0]!] }, open = () => new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
    const shown = (steps: Step[]) => (steps.find(s => s.at === 'verse/w1/ok')!.gate!.given.item as { text: string }).text;
    let runner = open(), end = await flow.run(runner, { words: one });
    const nth = faults.lastIndexOf(best as never) + 1;
    assert.deepEqual([at(end.steps, 'waiting'), shown(end.steps), asked.length], [['verse/w1/ok'], `bản ${nth} lỗi ${best}`, 6], 'lấy lại bản cũ không tốn lượt nào');

    // The user speaks of what they saw, and what was made before they spoke is not brought back.
    runner.decide(runner.waiting[0]!.key, { sendBack: 'line', notes: [{ by: 'user', about: null, text: 'Bớt buồn đi.' }] });
    runner = open();
    end = await flow.run(runner, { words: one });
    assert.match(shown(end.steps), /^bản [456] /);
    assert.equal(asked.length, 12);
    approve(runner);
    assert.ok((await flow.run(open(), { words: one })).done);
  }
});

test('a try made from other things is not brought back', async () => {
  // The judge sends the first line back and, the second time, the word it was made from.
  const both = defineBlock({ ...judge, sendBack: ({ line }, { verdict }) => (verdict.good ? [] : [{ to: /nắng/.test(line.text) ? 'line' : 'word', notes: [{ by: 'reviewer', about: 'w1', text: `chưa hay: ${line.text}` }] }]), faults: ({ line }) => Number(/\d+$/.exec(line.text)![0]) });
  const pick = defineBlock({ ...agent, id: 'word.pick', input: { word: Word }, output: { word: Word }, draft: z.object({ text: z.string() }), brief: () => [], check: () => [], finish: ({ word }, { text }) => ({ word: { ...word, text } }) });
  const f = lined();
  f.nodes.pick = { block: 'word.pick@1', each: 'list.words.words', in: { word: '$each' } };
  f.nodes.verse.nodes.write.in.word = 'pick[$key].word';
  f.nodes.verse.nodes.judge.sendBack = { line: 'write', word: 'pick' };
  f.nodes.verse.nodes.judge.max = 1;
  const { thinker } = player((name, n) => (name === 'word.pick' ? { text: `từ ${n}` } : name === 'line.write' ? { text: `mưa bản ${n} lỗi ${n}` } : { good: false }));
  const end = await new Flow(f, { ...all, 'line.judge': both, 'word.pick': pick }).run(new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker }), { words: { words: [words.words[0]!] } });
  assert.equal((end.steps.find(s => s.at === 'verse/w1/ok')!.gate!.given.item as { text: string }).text, 'mưa bản 2 lỗi 2');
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
  assert.deepEqual([at(good.first.steps, 'waiting'), good.asked.filter(a => a === 'word.pick').length], [['verse/w1/ok', 'verse/w2/ok'], 4], 'mỗi từ xấu được chọn lại đúng một lần');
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

test('finished work is not done over because what it only started from is otherwise now', async () => {
  const { thinker, asked } = player((_, n) => ({ text: `câu ${n}` })), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker });
  const starting = defineBlock({ ...write, startsFrom: ['last'] }), word = words.words[0]!, from = (text: string) => ({ word, last: { id: 'w0', text } });
  const first = await runner.run(starting, from('cũ'));
  assert.deepEqual(await runner.run(starting, from('mới')), { ...first, reused: true });
  assert.equal((await runner.run(starting, { ...from('mới'), word: words.words[1]! })).reused, false);
  assert.equal(asked.length, 2);
});

test('work made before is gone on from when what it is made of changes, also after the program was closed', async () => {
  const told: string[] = [], store = new Store(':memory:'), memory = store.memoryOf('phim');
  const { thinker } = player((name, n, said) => (name === 'line.write' ? (told.push(said), { text: `bản ${told.length}` }) : { good: true }));
  const bench = defineBlock({ ...write, startsFrom: ['last'], bench: (_, __, earlier) => ({ tools: [], says: `có ${earlier?.text ?? 'gì đâu'}` }) });
  const f = lined();
  delete f.nodes.verse.nodes.ok;
  f.nodes.poem.in.lines = 'verse[*].write.line';
  const flow = new Flow(f, { ...all, 'line.write': bench }), go = async (first: string) => {
    const end = await flow.run(new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker }), { words: { words: [{ id: 'w1', text: first }, words.words[1]!] } }, () => {}, { memory });
    return [(end.steps.find(s => s.at === 'poem')!.outputs as any).poem.text, told.length];
  };
  assert.deepEqual(await go('mưa'), ['bản 1/bản 2', 2]);
  assert.deepEqual(await go('bão'), ['bản 3/bản 2', 3]);
  assert.match(told[2]!, /một thứ dùng trong bài bị đổi[^]*có bản 1/);
  assert.deepEqual(await go('bão'), ['bản 3/bản 2', 3], 'chạy lại thì không làm lại');
  assert.deepEqual(await go('mưa'), ['bản 1/bản 2', 3], 'bỏ thay đổi thì lấy lại bản cũ');
});

test('a flow can be held between two scenes, never within one', async () => {
  const { thinker } = player(name => (name === 'line.write' ? { text: 'câu' } : { good: true })), f = lined();
  delete f.nodes.verse.nodes.ok;
  f.nodes.poem.in.lines = 'verse[*].write.line';
  let hold = false;
  const flow = new Flow(f, all), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker });
  const end = await flow.run(runner, { words }, s => { if (s.at === 'verse/w1/write') hold = true; }, { hold: () => hold });
  assert.deepEqual([end.done, at(end.steps, 'done')], [false, ['list', 'verse/w1/write', 'verse/w1/judge']]);
});

test('a scene begins as soon as what it goes on from is made and judged, while the one before it is still being filmed', async () => {
  const { thinker } = player(name => (name === 'line.write' ? { text: 'câu' } : { good: true })), told: string[] = [];
  let filmed = () => {};
  const second = new Promise<void>(r => (filmed = r));
  // The first film ends only once the second scene was written: waiting for one another would never end.
  const film = defineBlock({ id: 'line.film', version: 1, kind: 'code', input: { line: Line }, output: { line: Line }, tools: [], run: async ({ line }) => (line.id === 'w1' && (await second), { line }) });
  const f = lined();
  f.nodes.verse.nodes.film = { block: 'line.film@1', in: { line: 'write.line' } };
  delete f.nodes.verse.nodes.ok;
  f.nodes.poem.in.lines = 'verse[*].film.line';
  const runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => thinker });
  const run = new Flow(f, { ...all, 'line.film': film }).run(runner, { words }, s => { told.push(`${s.at} ${s.state}`); if (s.at === 'verse/w2/write' && s.state === 'done') filmed(); });
  const late = setTimeout(() => (told.push('cảnh sau đứng chờ'), filmed()), 3000);
  assert.equal((await run).done, true);
  clearTimeout(late);
  assert.ok(!told.includes('cảnh sau đứng chờ'));
  assert.ok(told.indexOf('verse/w1/judge done') < told.indexOf('verse/w2/write running'), 'người chấm còn có thể trả bài lại');
});

test('a judge hears what it found the time before, and a replaced thing keeps the work made around it', async () => {
  const drawn = z.object({ text: z.string() }), told: unknown[] = [], made: string[] = [];
  const pick = defineBlock({ ...agent, id: 'word.pick', input: { word: Word }, output: { word: Word }, draft: drawn, brief: () => [], check: () => [], finish: ({ word }, { text }) => ({ word: { ...word, text } }) });
  const keeping = defineBlock({ ...judge, brief: (_, before) => (told.push(before), []), keeps: ({ verdict }: { verdict: { good: boolean } }) => verdict });
  const f = lined();
  f.nodes.pick = { block: 'word.pick@1', each: 'list.words.words', in: { word: '$each' } };
  f.nodes.verse.nodes.write.in.word = 'pick[$key].word';
  f.nodes.verse.nodes.ok.sendBack = { line: 'write', word: 'pick' };
  const { thinker } = player((name, n, said) => (name === 'line.write' ? (made.push(said), { text: `bản ${n}` }) : name === 'word.pick' ? { text: `từ ${n}` } : { good: n > 1 }));
  const flow = new Flow(f, { ...all, 'line.judge': keeping, 'word.pick': pick }), store = new Store(':memory:'), one = { words: { words: [words.words[0]!] } }, open = () => new Runner({ store, tools: [], limits: {}, thinkerFor: () => thinker });
  let runner = open(), end = await flow.run(runner, one);
  assert.deepEqual([told, made.length, at(end.steps, 'waiting')], [[undefined, { good: false }], 2, ['verse/w1/ok']]);
  runner.decide(runner.waiting[0]!.key, { sendBack: 'word', notes: [{ by: 'user', about: 'w1', text: 'từ khác' }] });
  end = await flow.run((runner = open()), one);
  assert.deepEqual([made.length, at(end.steps, 'waiting')], [3, ['verse/w1/ok']]);
  assert.match(made[2]!, /một thứ dùng trong bài bị đổi[^]*bản 2/);
  assert.doesNotMatch(made[2]!, /Góp ý/);
  assert.deepEqual(told.at(-1), { good: true });
});
