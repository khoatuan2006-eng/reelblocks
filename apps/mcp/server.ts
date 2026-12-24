// The door for an IDE: four tools around the work desk of the command that is running (BLUEPRINT 6). An IDE starts this
// by itself, see ide-workspace/.mcp.json. It speaks MCP over stdin and stdout, one JSON message per line.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { createInterface } from 'node:readline';
import type { Part } from '#core';

type Shown = Part & { path?: string };
type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

const DESK = `http://127.0.0.1:${process.env.REELBLOCKS_WORK_PORT ?? 4310}`, WAIT = Number(process.env.REELBLOCKS_WAIT_MS ?? 25_000);
// The rules of the box come with the box: an IDE that may not open files is told them all the same.
const RULES = readFileSync(new URL('../../ide-workspace/AGENTS.md', import.meta.url), 'utf8');
const id = { type: 'string', description: 'Mã việc, do work_next trả về' };
const tools = [
  { name: 'work_next', description: 'Nhận một việc đang chờ: vai trò, đề bài kèm ảnh, và những công cụ được dùng cho việc đó. Chưa có việc thì đợi một lúc rồi trả lời là chưa có.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Chỉ ghi khi người gọi nêu sẵn mã việc' } } } },
  { name: 'work_tool', description: 'Gọi một công cụ của việc đang làm. Ảnh trả về là để nhìn: hãy xem rồi mới sửa tiếp hoặc nộp.', inputSchema: { type: 'object', properties: { id, tool: { type: 'string' }, input: { type: 'object' } }, required: ['id', 'tool', 'input'] } },
  { name: 'work_submit', description: 'Nộp bài. Bài sai thì nhận lại danh sách lỗi để sửa rồi nộp lại.', inputSchema: { type: 'object', properties: { id, input: { type: 'object' } }, required: ['id', 'input'] } },
  { name: 'work_status', description: 'Những việc đang mở và số lần mỗi việc bị từ chối.', inputSchema: { type: 'object', properties: {} } },
];

async function desk(path: string, body: object = {}): Promise<any> {
  const answer = await fetch(DESK + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!answer) throw Error('Chưa có lệnh nào đang chờ. Người dùng chạy một lệnh có --ide trước, ví dụ: npm run film -- --example --ide=<tên model>');
  const data = (await answer.json()) as any;
  if (!answer.ok) throw Error(data.error);
  return data;
}

const show = (parts: Shown[]): Content[] =>
  parts.map(p => ('text' in p ? { type: 'text', text: p.text } : { type: 'image', data: readFileSync(p.path!).toString('base64'), mimeType: extname(p.path!) === '.png' ? 'image/png' : 'image/jpeg' }));

async function call(name: string, given: any): Promise<{ content: Content[]; isError?: boolean }> {
  if (name === 'work_next') {
    for (const until = Date.now() + WAIT; ; await new Promise(r => setTimeout(r, 500))) {
      const work = await desk('/next', { id: given.id });
      if (work) return { content: [{ type: 'text', text: `Việc ${work.id} (${work.block})\n\n${work.role}\n\nCông cụ của việc này, gọi bằng work_tool, riêng submit thì gọi work_submit:\n${JSON.stringify(work.tools)}` }, ...show(work.parts)] };
      if (Date.now() >= until) return { content: [{ type: 'text', text: 'Chưa có việc mới. Có thể lệnh đang tính, hoặc đang chờ người dùng duyệt.' }] };
    }
  }
  if (name === 'work_status') return { content: [{ type: 'text', text: JSON.stringify(await desk('/status')) }] };
  if (name !== 'work_tool' && name !== 'work_submit') throw Error(`không có công cụ ${name}`);
  const { parts, failed } = await desk('/tool', { id: given.id, tool: name === 'work_submit' ? 'submit' : given.tool, input: given.input ?? {} });
  return { content: show(parts), isError: failed };
}

const methods: Record<string, (params: any) => unknown> = {
  initialize: ({ protocolVersion }) => ({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'reelblocks', version: '1.0.0' }, instructions: RULES }),
  ping: () => ({}),
  'tools/list': () => ({ tools }),
  // What went wrong is for the model to read, so it is an answer and not a protocol error.
  'tools/call': ({ name, arguments: given }) => call(name, given ?? {}).catch((e: Error) => ({ content: [{ type: 'text', text: e.message }], isError: true })),
};

createInterface({ input: process.stdin }).on('line', async line => {
  const tell = (more: object, to: unknown) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: to, ...more })}\n`);
  let message: any;
  try {
    message = JSON.parse(line);
  } catch {
    return tell({ error: { code: -32700, message: 'không phải JSON' } }, null);
  }
  if (message.id === undefined) return;
  const method = methods[message.method];
  tell(method ? { result: await method(message.params ?? {}) } : { error: { code: -32601, message: `không có ${message.method}` } }, message.id);
});
