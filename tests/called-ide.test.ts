// An IDE the command calls by itself: one call for a job, one more for whoever stopped halfway, and never a job left open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { contract, defineBlock, Runner, Store, WorkDesk } from '#core';
import { CalledIde, NoLine, type Call } from '../apps/cli/called-ide.ts';
import { claudeSaid, claudeEnv } from '../apps/cli/claude-code.ts';

const Word = contract('Word', 1, z.object({ text: z.string() }));
const block = defineBlock({
  id: 'word.look', version: 1, kind: 'agent', executors: ['ide'], input: { word: Word }, output: { word: Word }, tools: [], budget: { calls: 1, usd: 0, minutes: 1 }, role: 'Bạn nhìn chữ.',
  draft: z.object({ text: z.string() }), brief: ({ word }) => [{ text: word.text }], check: () => [], finish: (_, draft) => ({ word: draft }),
});

function called(call: (desk: WorkDesk) => Call) {
  const desk = new WorkDesk('thử'), said: string[] = [], ide = new CalledIde(desk, call(desk), 'Antigravity', line => said.push(line));
  const run = (...words: string[]) => new Runner({ store: new Store(':memory:'), tools: [], limits: { called: 2 }, thinkerFor: () => ide }).runEach(block, words.map(text => ({ word: { text } })));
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

test('a line that is cut is waited for and is not one of the two calls, but not beyond the time of the job', async () => {
  let calls = 0;
  const desk = new WorkDesk('thử'), said: string[] = [], run = (kind: typeof block, call: Call) => new Runner({ store: new Store(':memory:'), tools: [], limits: { called: 1 }, thinkerFor: () => new CalledIde(desk, call, 'Antigravity', line => said.push(line), [1, 2]) }).run(kind, { word: { text: 'a' } });
  const cut = await run(block, async id => {
    if (++calls <= 4) throw new NoLine('loadCodeAssist: EOF');
    await desk.use(id, 'submit', { text: 'xong' });
    return '';
  });
  assert.deepEqual([cut.outputs.word.text, calls], ['xong', 5]);
  assert.equal(said.filter(s => /mất kết nối/.test(s)).length, 1);
  await assert.rejects(run({ ...block, budget: { ...block.budget, minutes: 0.001 } }, async () => { throw new NoLine('EOF'); }), /chưa nộp bài sau 0\.001 phút\. Mất kết nối: EOF/);
  assert.deepEqual(desk.status(), []);
});

test('when its time is up, what lies on the bench is handed in, if it is good enough', async () => {
  const late = defineBlock({
    ...block, id: 'word.row', budget: { calls: 1, usd: 0, minutes: 0.001 },
    bench: () => {
      const words: string[] = [];
      return { tools: [{ name: 'row.put', version: 1, offer: { about: 'Thêm', input: z.object({ text: z.string() }) }, call: async ({ text }: { text: string }) => (words.push(text), [{ text }]) }], draft: () => ({ text: words.join(' ') }) };
    },
    check: (_, { text }) => (/sai/.test(text) ? ['có từ sai'] : []), owed: () => ['chưa nhìn lại'],
  });
  const desk = new WorkDesk('thử'), said: string[] = [];
  const never = (word: string, stop?: () => void): Call => async (id, signal) => {
    await desk.use(id, 'row.put', { text: word });
    stop?.();
    return new Promise(end => (signal.aborted ? end('') : signal.addEventListener('abort', () => end(''))));
  };
  const run = (kind: typeof late | typeof block, ide: CalledIde) => new Runner({ store: new Store(':memory:'), tools: [], limits: { called: 1 }, thinkerFor: () => ide }).run(kind, { word: { text: 'a' } });
  assert.equal((await run(late, new CalledIde(desk, never('mây'), 'Antigravity', line => said.push(line)))).outputs.word.text, 'mây');
  assert.match(said.join('\n'), /chưa nộp bài sau 0\.001 phút\. Đã nộp bản đang có trên bàn/);
  await assert.rejects(run(late, new CalledIde(desk, never('sai'), 'Antigravity', () => {})), /sau 0\.001 phút\. Bản trên bàn cũng chưa dùng được: [^]*có từ sai/);
  await assert.rejects(run({ ...block, budget: late.budget }, new CalledIde(desk, async (_, signal) => new Promise(end => signal.addEventListener('abort', () => end(''))), 'Antigravity', () => {})), /chưa nộp bài sau 0\.001 phút$/);
  // Stopped by the user in the middle: half a scene must not be taken for a finished one.
  const ide: CalledIde = new CalledIde(desk, never('mây', () => ide.close()), 'Antigravity', () => {});
  await assert.rejects(run({ ...late, budget: block.budget }, ide), /Lệnh đã dừng/);
  assert.deepEqual(desk.status(), []);
});

test('closing the command ends the calls', async () => {
  const { ide, run } = called(() => (_, signal) => new Promise(end => (signal.aborted ? end('đã dừng') : signal.addEventListener('abort', () => end('đã dừng')))));
  const running = run('a');
  await new Promise(r => setTimeout(r, 5));
  ide.close();
  assert.ok(!(await running)[0]!.ok);
});

test('Claude signs in as the user, at its own address, whatever this command was given', () => {
  assert.deepEqual(claudeEnv({ PATH: 'x', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'https://la', ANTHROPIC_AUTH_TOKEN: 't', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', GEMINI_API_KEY: 'g', DEEPSEEK_API_KEY: 'd', REELBLOCKS_WORK_PORT: '4320' }), { PATH: 'x', REELBLOCKS_WORK_PORT: '4320' });
});

test('what Claude said last is told, and only a cut line is waited for', () => {
  assert.equal(claudeSaid(JSON.stringify({ is_error: false, result: 'Đã nộp.' }), ''), 'Đã nộp.');
  assert.equal(claudeSaid(JSON.stringify({ is_error: true, result: "You've hit your session limit" }), 'hỏng'), "You've hit your session limit");
  assert.equal(claudeSaid('', 'không có model này'), 'không có model này');
  assert.throws(() => claudeSaid(JSON.stringify({ is_error: true, result: 'API Error: Connection error.' }), 'hỏng'), NoLine);
  assert.throws(() => claudeSaid(JSON.stringify({ is_error: true, result: 'API Error: 529 Overloaded' }), 'hỏng'), NoLine);
});
