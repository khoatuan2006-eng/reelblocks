// The Gemini adapter against a stand-in server on this machine: what is sent, how answers are read, what they cost, and when keys change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { z } from 'zod';
import { Files, Lost, Unbilled, type Ask, type Turn } from '#core';
import { Gemini, GeminiLine, openModels, type GeminiSettings, type ModelsConfig } from '#models';

const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-gemini-')));
const config: ModelsConfig = JSON.parse(readFileSync(new URL('../config/models.json', import.meta.url), 'utf8'));

type Said = { status: number; error: object } | object[] | 'gone';
/** What the server says next, in order. The last one is said again and again. */
let next: Said[] = [], got: { url: string; key: string; body: any }[] = [], warned: string[] = [];
beforeEach(() => void ((next = []), (got = []), (warned = [])));
const server = createServer((request, response) => {
  let body = '';
  request.on('data', d => (body += d));
  request.on('end', () => {
    got.push({ url: request.url!, key: String(request.headers['x-goog-api-key']), body: JSON.parse(body) });
    const said = next.length > 1 ? next.shift()! : next[0]!;
    if (said === 'gone') return void request.socket.destroy();
    if (!Array.isArray(said)) return void response.writeHead(said.status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: said.error }));
    response.writeHead(200, { 'content-type': 'text/event-stream' }).end(said.map(c => `data: ${JSON.stringify(c)}\r\n\r\n`).join(''));
  });
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const lineOf = (keys: string | undefined) => new GeminiLine({ keys: () => keys, host, step: 1, say: line => void warned.push(line) });
const gemini = ({ keys = 'khoa-a', model = 'gemini-3.8-flash' } = {}) => {
  const settings: GeminiSettings = { model, effort: 'medium', maxTokens: 12000 };
  return new Gemini({ settings, price: config.usdPerMillionTokens[model]!, files, line: lineOf(keys) });
};
const picture = files.put(new Uint8Array([1, 2, 3]), 'png');
const ask: Ask = {
  role: 'Nhìn ảnh.',
  offers: [
    { name: 'plan.edit_cut', about: 'Sửa một cut', input: z.object({ cut: z.string().min(1) }) },
    { name: 'submit', about: 'Nộp', input: z.object({}) },
  ],
  turns: [{ from: 'user', parts: [{ text: 'Đây là ảnh' }, { picture }] }],
  long: false,
  known: 0,
};
const never = new AbortController().signal;
const chunk = (parts: object[], finishReason?: string, usageMetadata?: object) => ({ candidates: [{ content: { role: 'model', parts }, finishReason }], usageMetadata });
const usage = { promptTokenCount: 10, candidatesTokenCount: 5 };
const fine = [chunk([{ text: 'Xong.' }], 'STOP', usage)];
const answer = (model = gemini(), more: Partial<Ask> = {}) => model.answer({ ...ask, ...more }, 5000, never);

test('sends role, tools and picture; reads calls and the price', async () => {
  const signed = { functionCall: { id: 'g1', name: 'plan_edit_cut', args: { cut: 'c1' } }, thoughtSignature: 'c2lnbg==' };
  next = [[chunk([{ text: 'Tôi ' }]), chunk([{ text: 'sửa.' }]), chunk([signed], 'STOP', { promptTokenCount: 33000, cachedContentTokenCount: 30000, candidatesTokenCount: 100, thoughtsTokenCount: 300 })]];
  const first = await answer();
  assert.equal(first.kind, 'calls');
  assert.equal(first.text, 'Tôi sửa.');
  assert.deepEqual(first.calls, [{ id: 'g1', name: 'plan.edit_cut', input: { cut: 'c1' } }]);
  assert.equal(first.usd.toFixed(6), ((3000 * 1.5 + 30000 * 0.15 + 400 * 7.5) / 1e6).toFixed(6), 'phần suy nghĩ tính như phần viết ra');
  assert.equal(first.size, 33400);

  const { url, key, body } = got[0]!;
  assert.equal(url, '/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse', 'khóa không nằm trong địa chỉ');
  assert.equal(key, 'khoa-a');
  assert.deepEqual(body.systemInstruction, { parts: [{ text: 'Nhìn ảnh.' }] });
  assert.deepEqual(body.generationConfig, { maxOutputTokens: 5000, thinkingConfig: { thinkingLevel: 'MEDIUM' } });
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: 'Đây là ảnh' }, { inlineData: { mimeType: 'image/png', data: 'AQID' } }] }]);
  assert.equal(body.toolConfig.functionCallingConfig.mode, 'ANY');
  const [edit, submit] = body.tools[0].functionDeclarations;
  assert.deepEqual([edit.name, edit.parametersJsonSchema.required], ['plan_edit_cut', ['cut']]);
  assert.deepEqual(submit, { name: 'submit', description: 'Nộp' }, 'công cụ không cần gì thì không gửi khuôn rỗng');

  // The talk goes on: signed parts come back untouched, and pictures keep their place among the words.
  const turns: Turn[] = [...ask.turns, { from: 'model', raw: first.raw }, { from: 'tools', replies: [{ call: 'g1', failed: false, parts: [{ text: 'trước' }, { picture }, { text: 'sau' }] }] }];
  next = [fine];
  assert.equal((await answer(gemini(), { turns, known: 33400 })).kind, 'said');
  const [, model, tools] = got[1]!.body.contents;
  assert.deepEqual(model, { role: 'model', parts: [{ text: 'Tôi ' }, { text: 'sửa.' }, signed] });
  const { response, parts, ...of } = tools.parts[0].functionResponse;
  assert.deepEqual(of, { id: 'g1', name: 'plan_edit_cut' });
  assert.deepEqual(response, { output: ['trước', { $ref: parts[0].inlineData.displayName }, 'sau'] });
  assert.equal(parts[0].inlineData.data, 'AQID');
});

test('calls without an id find their way back, and a refused call is marked', async () => {
  next = [[chunk([{ functionCall: { name: 'submit' } }, { functionCall: { name: 'submit' } }], 'STOP', usage)]];
  const { calls, raw } = await answer();
  assert.deepEqual(calls.map(c => c.input), [{}, {}]);
  assert.notEqual(calls[0]!.id, calls[1]!.id);
  next = [fine];
  await answer(gemini(), { turns: [...ask.turns, { from: 'model', raw }, { from: 'tools', replies: calls.map(c => ({ call: c.id, failed: true, parts: [{ text: 'lỗi' }] })) }] });
  assert.deepEqual(got[1]!.body.contents[2].parts[0], { functionResponse: { name: 'submit', response: { error: ['lỗi'] } } });
});

test('an answer that did not end well runs no tools', async () => {
  const cut = [{ functionCall: { id: 'g1', name: 'submit', args: {} } }];
  for (const [stop, kind, why] of [['MAX_TOKENS', 'gave up', /bị cắt/], ['SAFETY', 'gave up', /từ chối/], ['MALFORMED_FUNCTION_CALL', 'spoilt', /MALFORMED/]] as const) {
    next = [[chunk(cut, stop, usage)]];
    const { kind: ended, trouble } = await answer();
    assert.equal(ended, kind);
    assert.match(trouble!, why);
  }
  next = [[chunk([], 'STOP', usage)]];
  assert.equal((await answer()).kind, 'spoilt');
  next = [[chunk([{ text: '' }], 'MAX_TOKENS', usage)]];
  assert.match((await answer()).trouble!, /không ra gì/);
  // Broken off, but how much was written is known.
  next = [[chunk(cut, undefined, usage)]];
  const short = await answer();
  assert.deepEqual([short.kind, short.usd.toFixed(6)], ['spoilt', ((10 * 1.5 + 5 * 7.5) / 1e6).toFixed(6)]);
  next = [[{ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' }, usageMetadata: { promptTokenCount: 900 } }]];
  const blocked = await answer();
  assert.deepEqual([blocked.kind, blocked.usd], ['gave up', 0]);
  // Cut off half way: it may have been charged, so it must not pass for free.
  for (const half of [[chunk([{ text: 'Tôi' }])], [chunk([{ text: 'Tôi' }]), { error: { message: 'hỏng' } }]]) {
    next = [half];
    await assert.rejects(answer(), (e: Error) => e instanceof Lost && /giữa chừng/.test(e.message));
  }
});

const badKey = (said: string) => ({ status: 400, error: { message: said, details: [{ reason: 'API_KEY_INVALID' }] } });

test('a dead key is put aside for good, and never shown', async () => {
  const model = gemini({ keys: 'khoa-a, khoa-b\nkhoa-c khoa-b' });
  next = [badKey('khóa khoa-a hết hạn'), { status: 403, error: { message: 'Your API key was reported as leaked.' } }, fine];
  assert.equal((await answer(model)).kind, 'said');
  await answer(model);
  assert.deepEqual(got.map(g => g.key), ['khoa-a', 'khoa-b', 'khoa-c', 'khoa-c']);
  assert.equal(warned.length, 2);
  assert.match(warned[0]!, /thứ 1 .*khóa \[khóa\] hết hạn/);

  next = [badKey('hỏng khoa-c')];
  await assert.rejects(answer(model), (e: Error) => e instanceof Unbilled && /không nhận khóa nào/.test(e.message) && !e.message.includes('khoa-c'));
  await assert.rejects(answer(model), /không nhận khóa nào/, 'không gọi lại bằng khóa đã hỏng');
  assert.equal(got.length, 5);
  for (const keys of [undefined, ' , ']) await assert.rejects(lineOf(keys).send('gemini-3.8-flash', {}, never), (e: Error) => e instanceof Unbilled && /GEMINI_API_KEY/.test(e.message));
});

test('a used-up quota is waited out with the same key', async () => {
  const full = (details: object[]) => ({ status: 429, error: { message: 'hết lượt', details } });
  next = [full([{ retryDelay: '0.01s' }]), 'gone', { status: 503, error: { message: 'bận' } }, fine];
  assert.equal((await answer(gemini({ keys: 'khoa-a,khoa-b' }))).kind, 'said');
  assert.deepEqual(got.map(g => g.key), ['khoa-a', 'khoa-a', 'khoa-a', 'khoa-a']);

  const tries = async (said: Said, why: RegExp) => {
    got = [];
    next = [said];
    await assert.rejects(answer(gemini({ keys: 'khoa-a,khoa-b' })), (e: Error) => e instanceof Unbilled && why.test(e.message));
    assert.ok(got.every(g => g.key === 'khoa-a'));
    return got.length;
  };
  assert.equal(await tries(full([{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel' }] }]), /trong ngày/), 1);
  assert.equal(await tries(full([{ retryDelay: '3600s' }]), /429/), 1);
  assert.equal(await tries(full([]), /429/), 5);
  assert.equal(await tries({ status: 400, error: { message: 'sai yêu cầu' } }, /400: sai yêu cầu/), 1);
  assert.equal(await tries({ status: 402, error: { message: 'hết tiền' } }, /402: hết tiền/), 1);
});

test('a broken connection is free before the answer starts, and never after', async () => {
  const gone = createServer();
  await new Promise<void>(r => gone.listen(0, '127.0.0.1', r));
  const { port } = gone.address() as AddressInfo;
  await new Promise(r => gone.close(r));
  await assert.rejects(new GeminiLine({ keys: () => 'khoa-a', host: `http://127.0.0.1:${port}`, step: 1 }).send('m', {}, never), (e: Error) => e instanceof Unbilled && /ECONNREFUSED/.test(e.message));
  // Cut off in the middle of an answer: that may have been charged.
  const cut = createServer((_, response) => void response.writeHead(200).write('data: {"candi', () => response.socket!.destroy()));
  await new Promise<void>(r => cut.listen(0, '127.0.0.1', r));
  const { port: broken } = cut.address() as AddressInfo;
  await assert.rejects(new GeminiLine({ keys: () => 'khoa-a', host: `http://127.0.0.1:${broken}`, step: 1 }).send('m', {}, never), (e: Error) => e instanceof Lost && /giữa câu trả lời/.test(e.message));
  cut.close();
});

test('limits that Gemini has no word for are told in the description', async () => {
  const input = z.object({ id: z.string().regex(/^psd_/).describe('Mã file'), size: z.number().min(1).max(9).default(3), kind: z.literal('a'), at: z.array(z.object({ x: z.number().positive() })).min(1), who: z.string().min(1).nullable().describe('Ai nói'), how: z.enum(['a', 'b']).nullable() });
  next = [fine];
  await answer(gemini(), { offers: [{ name: 'plan.put_cut', about: 'Ghi', input, loose: true }] });
  const { body } = got[0]!, form = body.tools[0].functionDeclarations[0].parametersJsonSchema;
  assert.equal(body.toolConfig.functionCallingConfig.mode, 'AUTO');
  assert.deepEqual(form.properties.id, { type: 'string', description: 'Mã file. pattern: "^psd_"' });
  assert.deepEqual(form.properties.size, { type: 'number', minimum: 1, maximum: 9, description: 'default: 3' });
  assert.deepEqual(form.properties.kind, { type: 'string', enum: ['a'] });
  assert.deepEqual(form.properties.at.items.properties.x, { type: 'number', description: 'exclusiveMinimum: 0' });
  assert.deepEqual(form.properties.who, { type: ['string', 'null'], description: 'Ai nói. minLength: 1' });
  assert.equal(form.properties.how.anyOf.length, 2);
  assert.deepEqual([form.required, form.$schema], [['id', 'kind', 'at', 'who', 'how'], undefined]);
});

test('the answer is as long as the money allows, never longer', () => {
  const model = gemini();
  const rich = model.afford(ask, 1)!, tight = model.afford(ask, 0.03)!;
  assert.equal(rich.tokens, 12000);
  assert.ok(tight.tokens < 12000 && tight.usd <= 0.03 && tight.usd > 0.0299);
  assert.equal(model.afford(ask, 0.005), null);
  const more = model.afford({ ...ask, turns: [{ from: 'user', parts: [...ask.turns.flatMap(t => (t.from === 'user' ? t.parts : [])), { picture }] }] }, 1)!;
  assert.equal(Math.round(((more.usd - rich.usd) / 1.5) * 1e6), 1120 + 20);
});

test('config names a model, a price and an adapter for every agent block', () => {
  const modelFor = openModels(config, files);
  for (const block of Object.keys(config.blocks)) assert.match(modelFor(block).id, /^gemini-/);
  assert.throws(() => modelFor('no.such'), /chưa gán model/);
  const other = (model: string) => openModels({ ...config, blocks: { a: { model, effort: 'medium', maxTokens: 9 } }, usdPerMillionTokens: { ...config.usdPerMillionTokens, 'gpt-x': { in: 1, cacheRead: 1, out: 1 } } }, files)('a');
  assert.equal(other('claude-haiku-5-5').id, 'claude-haiku-5-5/medium');
  assert.throws(() => other('gpt-x'), /chưa có bộ nối/);
});
