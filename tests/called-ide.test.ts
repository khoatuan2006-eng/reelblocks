// An IDE the command calls by itself: one call for a job, one more for whoever stopped halfway, and never a job left open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, Runner, Store, WorkDesk } from '#core';
import { CalledIde, type Call } from '../apps/cli/antigravity.ts';

const Word = contract('Word', 1, z.object({ text: z.string() }));
const block = defineBlock({
  id: 'word.look', version: 1, kind: 'agent', executors: ['ide'], input: { word: Word }, output: { word: Word }, tools: [], budget: { calls: 1, usd: 0, minutes: 1 }, role: 'Bạn nhìn chữ.',
  draft: z.object({ text: z.string() }), brief: ({ word }) => [{ text: word.text }], check: () => [], finish: (_, draft) => ({ word: draft }),
});

function called(call: (desk: WorkDesk) => Call) {
  const desk = new WorkDesk('thử'), said: string[] = [], ide = new CalledIde(desk, call(desk), line => said.push(line));
  const run = (...words: string[]) => new Runner({ store: new Store(':memory:'), tools: [], limits: { agy: 2 }, thinkerFor: () => ide }).runEach(block, words.map(text => ({ word: { text } })));
  return { desk, ide, said, run };
}

test('every job gets a call of its own, no more than two at a time, and a call that is not needed any more is ended', async () => {
  let now = 0, most = 0;
  const signals: AbortSignal[] = [];
  const { run, said, desk } = called(desk => async (id, signal) => {
    signals.push(signal);
    most = Math.max(most, ++now);
    await new Promise(r => setTimeout(r, 5));
    now--;
    await desk.use(id, 'submit', { text: `${(desk.read(id).parts[0] as { text: string }).text}!` });
    // Goes on talking after it handed in.
    return new Promise(end => signal.addEventListener('abort', () => end('')));
  });
  const words = (await run('a', 'b', 'c')).map(r => (r.ok ? r.outputs.word.text : r.error));
  assert.deepEqual(words, ['a!', 'b!', 'c!']);
  assert.deepEqual([most, signals.length, signals.every(s => s.aborted), desk.status()], [2, 3, true, []]);
  assert.equal(said.filter(s => /xong word\.look/.test(s)).length, 3);
});

test('one who stops halfway is called once more, and then the job fails with what they said', async () => {
  let calls = 0;
  const second = called(desk => async id => (++calls === 2 && (await desk.use(id, 'submit', { text: 'xong' })), 'mệt'));
  assert.ok((await second.run('a'))[0]!.ok);
  const never = called(() => async () => 'hết hạn mức'), [result] = await never.run('a');
  assert.ok(!result!.ok && /dừng 2 lần mà chưa nộp bài.*hết hạn mức/.test(result!.error));
  assert.deepEqual(never.desk.status(), []);
});

test('closing the command ends the calls', async () => {
  const { ide, run } = called(() => (_, signal) => new Promise(end => (signal.aborted ? end('đã dừng') : signal.addEventListener('abort', () => end('đã dừng')))));
  const running = run('a');
  await new Promise(r => setTimeout(r, 5));
  ide.close();
  assert.ok(!(await running)[0]!.ok);
});
