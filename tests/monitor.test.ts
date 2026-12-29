// What the page tells of the work: the same story whoever does it, also of a film that is over.
import assert from 'node:assert/strict';
import { globSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, Files, Flow, Runner, Store, WorkDesk, type Thinker, type Tool } from '#core';
import { shelf } from '../apps/cli/shelf.ts';
import { jobOf, logOf, pastOf } from '../apps/ui/past.ts';
import { openGateRoom } from '../apps/ui/server.ts';

const Word = contract('Word', 1, z.object({ text: z.string() }));
const big: Tool = { name: 'word.big', version: 1, offer: { about: 'phóng to', input: z.object({ times: z.number() }) }, call: async ({ times }: { times: number }) => [{ text: `to ${times} lần` }, { picture: 'a.png' }] };
const agent = { kind: 'agent' as const, version: 3, executors: ['api' as const, 'ide' as const], budget: { calls: 9, usd: 0, minutes: 1 }, role: 'Nói.', draft: z.object({ text: z.string() }), brief: () => [], input: { word: Word }, output: { word: Word } };
const look = defineBlock({ ...agent, id: 'word.look', tools: ['word.big'], check: (_, { text }) => (text === 'đúng' ? [] : ['chưa đúng']), finish: (_, draft) => ({ word: draft }) });
const tick = () => new Promise(r => setImmediate(r));

test('the log of a job reads the same whether a model or an IDE did it', async () => {
  const told = async (thinker: Thinker, meanwhile: () => Promise<void> = async () => {}) => {
    const store = new Store(':memory:'), working = new Runner({ store, tools: [big], limits: {}, thinkerFor: () => thinker }).run(look, { word: { text: 'a' } });
    await meanwhile();
    const { key } = await working, log = logOf(store, key, 0) as any[];
    assert.deepEqual(logOf(store, key, log.at(-2).seq), log.slice(-1), 'chỉ hỏi phần mới');
    assert.deepEqual((jobOf(store, key) as any).outputs.word.data, { text: 'đúng' });
    return log.map(({ kind, tool, input, parts, failed }) => ({ kind, ...(tool && { tool, input, failed, said: parts.map((p: object) => Object.keys(p)[0]) }) }));
  };
  const steps: [string, unknown][] = [['word.big', { times: 3 }], ['submit', { text: 'sai' }], ['submit', { text: 'đúng' }]];
  const api = await told({ id: 'thử/1', executor: 'api', async think(job) { for (const [tool, input] of steps) await job.use(tool, input); } });
  const desk = new WorkDesk('thử'), ide = await told(desk, async () => {
    await tick();
    const { id } = desk.next()!;
    for (const [tool, input] of steps) await desk.use(id, tool, input);
  });
  assert.deepEqual(api, [
    { kind: 'started' }, { kind: 'used', tool: 'word.big', input: { times: 3 }, failed: false, said: ['text', 'picture'] },
    { kind: 'used', tool: 'submit', input: { text: 'sai' }, failed: true, said: ['text'] }, { kind: 'used', tool: 'submit', input: { text: 'đúng' }, failed: false, said: ['text'] }, { kind: 'done' },
  ]);
  assert.deepEqual(ide.filter(e => e.kind !== 'taken'), api);
  assert.equal(ide[1]!.kind, 'taken');
});

test('work that was done before is still found under its old name', async () => {
  const say = defineBlock({ ...agent, id: 'word.say', budget: { calls: 1, usd: 0, minutes: 1 }, executors: ['api'], tools: [], check: () => [], finish: (_, draft) => ({ word: draft }) });
  const copy = defineBlock({ id: 'word.copy', version: 2, kind: 'code', input: { word: Word }, output: { word: Word }, tools: [], run: async input => input });
  const runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => ({ id: 'thử/1', executor: 'api', think: async job => void (await job.use('submit', { text: 'xong' })) }) });
  const input = { word: { text: 'a' } };
  // Taken from the runner as it was before it told its doings. If these change, every film pays for all its work again.
  assert.deepEqual([(await runner.run(say, input)).key, (await runner.run(say, input, { notes: [{ by: 'user', about: null, text: 'Ngắn hơn' }], draft: { text: 'cũ' } })).key, (await runner.run(copy, input)).key], [
    'dcfa005880aaaa8c5ec480ebceb8c7bfea56faafb52f1c9b24ae0e791c8e4dce', 'ddb3cac07f109c5f92d7fa486a18c56a44fd25c13737a520b8f265b2075452bb', '3df805988246838d91572fc51be33dfc62d192b40e01da97dad74643138c70ef',
  ]);
});

test('a log that cannot be written does not stop the work', async () => {
  const store = new Store(':memory:'), log = store.log.bind(store), warn = console.warn, warned: string[] = [];
  store.log = (run, kind, block, data) => { if (kind === 'used') throw Error('đĩa đầy'); return log(run, kind, block, data); };
  console.warn = text => void warned.push(text);
  try {
    const { outputs } = await new Runner({ store, tools: [big], limits: {}, thinkerFor: () => ({ id: 'x', executor: 'api', think: async job => void (await job.use('submit', { text: 'đúng' })) }) }).run(look, { word: { text: 'a' } });
    assert.equal(outputs.word.text, 'đúng');
  } finally {
    console.warn = warn;
  }
  assert.match(warned.join(), /đĩa đầy/);
});

test('an IDE is not there, free, at work, or silent', async () => {
  const desk = new WorkDesk('thử'), min = 60_000;
  assert.equal(desk.presence().state, 'nobody');
  assert.equal(desk.next(), undefined);
  assert.equal(desk.presence(Date.now() + 9 * min).state, 'free', 'không có việc thì im lặng là thường');
  const working = new Runner({ store: new Store(':memory:'), tools: [big], limits: {}, thinkerFor: () => desk }).run(look, { word: { text: 'a' } });
  await tick();
  const { id } = desk.next()!;
  assert.deepEqual([1, 4].map(m => desk.presence(Date.now() + m * min).state), ['busy', 'silent']);
  await desk.use(id, 'submit', { text: 'đúng' });
  await working;
  assert.equal(desk.presence().state, 'free');
});

const lines = { id: 'thơ', version: 1, nodes: { one: { block: 'word.look@3', in: { word: '$run.word' } }, two: { block: 'word.look@3', in: { word: 'one.word' } } } };

test('a film that is over is told from the log alone, and what broke off is not said to be running', async () => {
  const store = new Store(':memory:'), flow = new Flow(lines, { 'word.look': look } as any);
  const runner = new Runner({ store, tools: [big], limits: {}, thinkerFor: () => ({ id: 'x', executor: 'api', think: async job => void (await job.use('submit', { text: 'đúng' })) }) });
  const past = pastOf(store, () => flow.drawn), film = (id: string | null = null) => past.film(id) as any;
  assert.throws(() => film(), /không có phim/);
  runner.note('film', 'thơ', { id: 'f1', title: 'Bài thơ' });
  await flow.run(runner, { word: { text: 'a' } });
  assert.deepEqual(past.films().map(f => [f.id, f.title]), [['f1', 'Bài thơ']]);
  assert.deepEqual(film().steps.map((s: any) => [s.at, s.state, s.tries.length]), [['one', 'done', 1], ['two', 'done', 1]]);
  assert.deepEqual((jobOf(store, film().steps[1].key) as any).inputs.word.data, { text: 'đúng' });

  const cut = new Runner({ store, tools: [], limits: {} });
  cut.note('film', 'thơ', { id: 'f2', title: 'Dở dang' });
  cut.note('step', 'one', { state: 'running', key: 'k' });
  assert.equal(film().steps[0].state, 'stopped');
  assert.equal(film('f1').steps[0].state, 'done');
});

test('while a film of before is shown, nothing can be decided', async () => {
  const store = new Store(':memory:'), runner = new Runner({ store, tools: [], limits: {} });
  runner.note('film', 'thơ', { id: 'f1', title: 'Bài thơ' });
  const room = await openGateRoom({ files: new Files(mkdtempSync(join(tmpdir(), 'reelblocks-test-'))), store, port: 0, past: pastOf(store, () => []) });
  after(() => room.close());
  const { origin, searchParams } = new URL(room.door), headers = { cookie: `reelblocks=${searchParams.get('key')}`, 'content-type': 'application/json' };
  for (const path of ['/state', '/job?key=x', '/log?key=x']) assert.equal((await fetch(origin + path)).status, 403, path);
  assert.equal((await (await fetch(`${origin}/state`, { headers })).json()).title, 'Bài thơ');
  for (const path of ['/decide', '/again']) assert.equal((await fetch(origin + path, { method: 'POST', headers, body: JSON.stringify({ key: 'x', approve: null }) })).status, 403, path);
});

test('the page speaks in words, not in the marks blocks use', async () => {
  const page = '../apps/ui/dom.js', { tidy, whoOf } = await import(page);
  assert.equal(tidy('Ở cuối cut b3.1 (giây 2.2) và sang b3.2'), 'Ở cuối cut 3.1 (giây 2.2) và sang cut 3.2');
  assert.equal(tidy('S02: b4 thiếu b4.m2'), 'cảnh 2: đoạn 4 thiếu điều 2 của đoạn 4');
  assert.equal(tidy('Minh giũ áo ở cảnh 2'), 'Minh giũ áo ở cảnh 2');
  assert.deepEqual([whoOf('ide/gemini-4-neon-medium'), whoOf('gemini-x/high')], ['IDE (gemini-4-neon-medium)', 'gemini-x qua API']);
});

test('every node of every flow has a place on the map', async () => {
  const page = '../apps/ui/map.js', { PLACES } = await import(page);
  for (const name of ['film', 'scene']) {
    const { drawn } = new Flow(JSON.parse(readFileSync(new URL(`../flows/${name}.flow.json`, import.meta.url), 'utf8')), shelf);
    for (const node of drawn) assert.ok(PLACES[node.name.split('.').at(-1)!], `${node.name} chưa có chỗ trong apps/ui/map.js`);
  }
});

test('every tool an AI may use has a name in the words of the user', async () => {
  const page = '../apps/ui/side.js', { DOINGS } = await import(page), root = new URL('../', import.meta.url);
  const code = globSync('{blocks,packages}/**/*.ts', { cwd: root }).map(f => readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8')).join('\n');
  const names = [...code.matchAll(/\btool\('([\w.]+)', '|name: '([\w.]+)',\s*version: .+,\s*(?:needs: '\w+',\s*)?offer:/g)].map(m => m[1] ?? m[2]!);
  for (const one of ['cast.mark', 'board.sketch', 'frames.closer', 'assets.compare', 'library.search']) assert.ok(names.includes(one), `phép dò sót ${one}`);
  assert.deepEqual([...new Set(names)].filter(n => !DOINGS[n]), [], 'chưa có tên trong apps/ui/side.js');
});

test('the scene gate lays out what the scene has to show, each at the cut where its words begin', async () => {
  const page = '../apps/ui/shows.js', { sightsOf } = await import(page);
  const brief = { scene: { beats: [
    { id: 'b1', mustSee: [{ id: 'b1.m1', what: 'Mưa rơi', level: 'nice' }, { id: 'b1.m2', what: 'Minh giũ áo', level: 'must' }] },
    { id: 'b2', mustSee: [{ id: 'b2.m1', what: 'Lan mong chờ', level: 'must' }] },
  ] } };
  const frames = { cuts: [{ cut: 'b1.1', beat: 'b1' }, { cut: 'b1.2', beat: 'b1' }, { cut: 'b2.1', beat: 'b2' }] };
  assert.deepEqual(sightsOf(brief, frames), [
    { what: 'Mưa rơi', cut: 'b1.1', must: false }, { what: 'Minh giũ áo', cut: 'b1.1', must: true }, { what: 'Lan mong chờ', cut: 'b2.1', must: true },
  ]);
});
