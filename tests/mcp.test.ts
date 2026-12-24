// An IDE's whole way in: a real MCP process around a real desk.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { contract, defineBlock, Runner, Store, WorkDesk, type Tool } from '#core';
import { serveWork } from '../apps/cli/work-server.ts';
import { files, role } from './helpers/stage.ts';

const Word = contract('Word', 1, z.object({ text: z.string() }));
const block = defineBlock({
  id: 'word.look', version: 1, kind: 'agent', executors: ['ide'], input: { word: Word }, output: { word: Word }, tools: ['word.big'], budget: { calls: 1, usd: 0, minutes: 1 }, role: 'Bạn nhìn chữ.',
  draft: z.object({ text: z.string() }), brief: ({ word }) => [{ text: `chữ là ${word.text}` }, { picture: role.pictures[0]!.picture }],
  check: (_, { text }) => (text === 'đúng' ? [] : ['chưa đúng']), finish: (_, draft) => ({ word: draft }),
});
const big: Tool = { name: 'word.big', version: 1, offer: { about: 'phóng to', input: z.object({ times: z.number() }) }, call: async ({ times }: { times: number }) => [{ text: `to ${times} lần` }] };

const work = new WorkDesk('thử'), server = await serveWork(work, files, 0);
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('../apps/mcp/server.ts', import.meta.url))], { env: { ...process.env, REELBLOCKS_WORK_PORT: String((server.address() as { port: number }).port), REELBLOCKS_WAIT_MS: '10' }, stdio: ['pipe', 'pipe', 'inherit'] });
after(() => (child.kill(), server.closeAllConnections(), server.close()));
const lines = createInterface({ input: child.stdout });
let count = 0;
async function ask(method: string, params: object = {}): Promise<any> {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: ++count, method, params })}\n`);
  const [line] = await once(lines, 'line'), answer = JSON.parse(line);
  assert.equal(answer.id, count);
  return answer.result ?? answer;
}
const use = (name: string, given: object = {}) => ask('tools/call', { name, arguments: given });

test('an IDE takes a job, sees its pictures, uses its tools, is told its mistakes, and hands in', async () => {
  const hello = await ask('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(hello.protocolVersion, '2025-06-18');
  assert.match(hello.instructions, /work_next/);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.deepEqual((await ask('tools/list')).tools.map((t: any) => t.name), ['work_next', 'work_tool', 'work_submit', 'work_status']);
  assert.match((await use('work_next')).content[0].text, /Chưa có việc mới/);

  const running = new Runner({ store: new Store(':memory:'), tools: [big], limits: {}, thinkerFor: () => work }).run(block, { word: { text: 'nhỏ' } });
  running.catch(() => {});
  await new Promise(r => setImmediate(r));
  const { content } = await use('work_next'), id = /viec-\d+/.exec(content[0].text)![0];
  assert.match(content[0].text, /Bạn nhìn chữ\.[^]*word\.big/);
  assert.deepEqual([content[1].text, content[2].type, content[2].mimeType, content[2].data.slice(0, 5)], ['chữ là nhỏ', 'image', 'image/png', 'iVBOR']);
  assert.equal((await use('work_tool', { id, tool: 'word.big', input: { times: 3 } })).content[0].text, 'to 3 lần');
  assert.equal((await use('work_tool', { id, tool: 'psd.read', input: {} })).isError, true);
  const refused = await use('work_submit', { id, input: { text: 'sai' } });
  assert.ok(refused.isError && /chưa đúng/.test(refused.content[0].text));
  assert.match((await use('work_status')).content[0].text, /"refused":2/);
  assert.ok(!(await use('work_submit', { id, input: { text: 'đúng' } })).isError);
  assert.equal((await running).outputs.word.text, 'đúng');
});

test('a job laid down for one who is told its id is handed to nobody else', async () => {
  const running = new Runner({ store: new Store(':memory:'), tools: [big], limits: {}, thinkerFor: () => ({ id: 'ide/thử', executor: 'ide', think: job => work.put(job).done }) }).run(block, { word: { text: 'riêng' } });
  await new Promise(r => setImmediate(r));
  const [{ id }] = JSON.parse((await use('work_status')).content[0].text);
  assert.match((await use('work_next')).content[0].text, /Chưa có việc mới/);
  assert.equal((await use('work_next', { id })).content[1].text, 'chữ là riêng');
  assert.ok((await use('work_next', { id: 'viec-99' })).isError);
  assert.ok(!(await use('work_submit', { id, input: { text: 'đúng' } })).isError);
  assert.equal((await running).outputs.word.text, 'đúng');
});

test('there is no other way in', async () => {
  assert.ok((await use('approve', { key: 'x' })).isError);
  assert.equal((await ask('resources/list')).error.code, -32601);
});
