// The Claude adapter against a stand-in server on this machine: what is sent, how answers are read, what they cost.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { Files, Unbilled, type Ask, type Turn } from '#core';
import { Claude, openModels, type ModelsConfig } from '#models';

const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-claude-')));
const config: ModelsConfig = JSON.parse(readFileSync(new URL('../config/models.json', import.meta.url), 'utf8'));

let next: { status?: number; stop: string; content: object[]; usage: object }, got: any;
const server = createServer((request, response) => {
  let body = '';
  request.on('data', d => (body += d));
  request.on('end', () => {
    got = JSON.parse(body);
    if (next.status) return void response.writeHead(next.status, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'sai yêu cầu' } }));
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type: string, data: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: got.model, content: [], stop_reason: null, stop_sequence: null, usage: { ...next.usage, output_tokens: 1 } } });
    next.content.forEach((block: any, index) => {
      const { input, text, ...rest } = block;
      send('content_block_start', { index, content_block: { ...rest, ...(input && { input: {} }), ...(text !== undefined && { text: '' }) } });
      send('content_block_delta', { index, delta: input ? { type: 'input_json_delta', partial_json: JSON.stringify(input) } : { type: 'text_delta', text } });
      send('content_block_stop', { index });
    });
    send('message_delta', { delta: { stop_reason: next.stop, stop_sequence: null }, usage: next.usage });
    send('message_stop', {});
    response.end();
  });
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
after(() => server.close());

const client = new Anthropic({ apiKey: 'not-a-key', baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, maxRetries: 0 });
const claude = (block: string) => {
  const settings = config.blocks[block]!;
  return new Claude({ settings, price: config.usdPerMillionTokens[settings.model]!, files, client: () => client });
};
const picture = files.put(new Uint8Array([1, 2, 3]), 'png');
const ask: Ask = {
  role: 'Nhìn ảnh.',
  offers: [
    { name: 'plan.edit_cut', about: 'Sửa một cut', input: z.object({ cut: z.string().min(1) }) },
    { name: 'submit', about: 'Nộp', input: z.object({ kind: z.enum(['a', 'b']), who: z.string().nullable() }) },
  ],
  turns: [{ from: 'user', parts: [{ text: 'Đây là ảnh' }, { picture }] }],
  long: false,
  known: 0,
};
const never = new AbortController().signal;

test('sends tools, picture and cache marks; reads calls and the price', async () => {
  next = { stop: 'tool_use', content: [{ type: 'text', text: 'Tôi sửa.' }, { type: 'tool_use', id: 't1', name: 'plan_edit_cut', input: { cut: 'c1' } }], usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 30000, output_tokens: 400 } };
  const answer = await claude('scene.direct').answer(ask, 5000, never);
  assert.equal(answer.kind, 'calls');
  assert.deepEqual(answer.calls, [{ id: 't1', name: 'plan.edit_cut', input: { cut: 'c1' } }]);
  assert.equal(answer.usd.toFixed(6), ((1000 * 2 + 2000 * 2.5 + 30000 * 0.1 + 400 * 10) / 1e6).toFixed(6));
  assert.equal(answer.size, 33400);

  assert.equal(got.model, 'claude-sonnet-5-6');
  assert.equal(got.max_tokens, 5000);
  assert.deepEqual(got.output_config, { effort: 'medium' });
  assert.deepEqual(got.tools.map((t: any) => [t.name, t.strict, t.input_schema.additionalProperties]), [['plan_edit_cut', true, false], ['submit', true, false]]);
  assert.deepEqual(got.system[0].cache_control, { type: 'ephemeral' });
  assert.equal(got.cache_control, undefined);
  assert.deepEqual(got.messages[0].content[1].source, { type: 'base64', media_type: 'image/png', data: 'AQID' });
  for (const gone of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) assert.ok(!(gone in got), gone);

  const turns: Turn[] = [...ask.turns, { from: 'model', raw: answer.raw }, { from: 'tools', replies: [{ call: 't1', failed: true, parts: [{ text: 'lỗi' }, { picture }] }] }];
  next = { stop: 'end_turn', content: [{ type: 'text', text: 'Xong.' }], usage: { input_tokens: 10, output_tokens: 5 } };
  assert.equal((await claude('scene.direct').answer({ ...ask, turns, long: true, known: 33400 }, 5000, never)).kind, 'said');
  assert.deepEqual(got.cache_control, { type: 'ephemeral' });
  assert.deepEqual(got.messages[1].content, answer.raw);
  assert.deepEqual(got.messages[2].content[0].content.map((b: any) => b.type), ['text', 'image']);
  assert.equal(got.messages[2].content[0].is_error, true);
});

test('an answer that did not end well runs no tools', async () => {
  const cut = { type: 'tool_use', id: 't1', name: 'submit', input: { kind: 'a' } }, usage = { input_tokens: 10, output_tokens: 5 };
  for (const [stop, kind, why] of [['max_tokens', 'gave up', /bị cắt/], ['refusal', 'gave up', /từ chối/], ['schema_enforcement_failed', 'spoilt', /khuôn/]] as const) {
    next = { stop, content: [cut], usage };
    const answer = await claude('scene.review').answer(ask, 5000, never);
    assert.equal(answer.kind, kind);
    assert.match(answer.trouble!, why);
  }
  next = { status: 400, stop: '', content: [], usage };
  await assert.rejects(claude('scene.review').answer(ask, 5000, never), (e: Error) => e instanceof Unbilled && /lỗi 400/.test(e.message));
});

test('the answer is as long as the money allows, never longer', () => {
  const haiku = claude('asset.describe');
  const rich = haiku.afford(ask, 1)!, tight = haiku.afford(ask, 0.003)!;
  assert.equal(rich.tokens, 12000);
  assert.ok(tight.tokens < 12000 && tight.usd <= 0.003 && tight.usd > 0.0029);
  assert.equal(haiku.afford(ask, 0.001), null);
  const long = haiku.afford({ ...ask, known: 100_000 }, 1)!;
  assert.ok(long.usd > 5 * rich.usd, 'câu hỏi trên 100 nghìn token tính giá khác');
});

test('config names a model and a price for every agent block', () => {
  const modelFor = openModels(config, files);
  for (const block of Object.keys(config.blocks)) assert.match(modelFor(block).id, /^claude-/);
  assert.throws(() => modelFor('no.such'), /chưa gán model/);
});

test('a big form is sent without strict checking, and only then', async () => {
  next = { stop: 'end_turn', content: [], usage: { input_tokens: 1, output_tokens: 1 } };
  const input = z.object({ id: z.string(), size: z.number().min(1).default(3) });
  await claude('scene.direct').answer({ ...ask, offers: [{ name: 'plan.put_cut', about: 'Ghi', input, loose: true }, ask.offers[1]!] }, 5000, never);
  const [big, small] = got.tools;
  assert.deepEqual([big.strict, small.strict], [undefined, true]);
  assert.deepEqual([big.input_schema.required, big.input_schema.properties.size.minimum], [['id'], 1], 'phần có mặc định thì không bắt buộc');
});

test('a picture is counted by its size', async () => {
  const jpeg = (w: number, h: number) => files.put(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0]), 'jpg');
  const cost = (w: number, h: number) => claude('scene.review').afford({ ...ask, turns: [{ from: 'user', parts: [{ picture: jpeg(w, h) }] }] }, 9)!.usd;
  assert.equal(Math.round(((cost(1280, 720) - cost(28, 28)) / 2.5) * 1e6), 46 * 26 - 1);
  assert.equal(cost(4000, 4000), cost(8000, 8000), 'ảnh lớn được thu lại');
});
