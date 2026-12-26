// asset.describe through the IDE's door: what is asked, what is refused, and what code adds to the answer.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Files, Runner, Store, WorkDesk } from '#core';
import type { AssetIndex, AssetSheet } from '#contracts';
import describe from '../blocks/asset.describe/block.ts';
import { serveWork } from '../apps/cli/work-server.ts';

const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-describe-')));
const picture = files.put(new Uint8Array([1]), 'jpg'), id = 'psd_' + 'a'.repeat(20);
type Index = Extract<AssetIndex, { status: 'ok' }>;
const index = (shape: Index['shape'], more: Partial<Index> = {}): Index => ({
  status: 'ok', id, name: '信，刀', canvas: [100, 100], shape, poses: [], faces: [], faceSets: [], faceSource: null, sampleFace: null, items: [], ...more,
});
const layer = (path: string) => ({ path, name: `元件 ${path}`, box: [0, 0, 1, 1] as [number, number, number, number] });
const sheet = (...cells: AssetSheet['pages'][0]['cells']): AssetSheet => ({ id, pages: [{ picture, width: 10, height: 10, cells }] });
const at = (n: number): [number, number, number, number] => [n, 0, n + 1, 10];
const item = (n: number, path: string) => ({ n, shows: 'item' as const, name: `元件 ${path}`, at: at(n), layers: [path] });
const thing = (name: string, cells: number[], more: { kind?: string; [key: string]: unknown } = {}) => ({ cells, kind: 'prop', name, looks: 'Tả.', era: 'cổ', art: 'chibi', knownAs: [], words: ['từ'], ...(more.kind === 'character' ? { body: 'person', head: 'Chỗ mắt có da trơn.', eyes: 'blank' } : { body: null, head: null, eyes: null }), ...more });

/** `drawn`: what measuring the bare head says. */
function open(drawn: boolean | null = null, asked: unknown[] = []) {
  const measure = { name: 'psd.drawn', version: 1, call: async (job: unknown) => (asked.push(job), drawn) };
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [measure], limits: { network: 1 }, thinkerFor: () => desk });
  return { desk, run: (index: AssetIndex, sheet: AssetSheet) => runner.run(describe, { index, sheet }) };
}
const seen = (n: number) => ({ picture, n, at: at(n) });
const settled = () => new Promise(r => setImmediate(r));

test('every item cell belongs to exactly one card, and all mistakes come back at once', async () => {
  const { desk, run } = open();
  const five = index('sheet', { items: ['0', '1', '2', '3', '4'].map(layer) });
  // Layer 2 was left out of the picture, as in a long animation: it goes with the cell before it.
  const answer = run(five, sheet(item(1, '0'), item(2, '1'), item(3, '3'), item(4, '4')));
  await settled();
  const work = desk.next()!;
  assert.equal(desk.next(), undefined);
  assert.match(JSON.stringify(work.parts), /信，刀.*4 ô.*4\. món: 元件 4/s);
  assert.deepEqual(work.tools.map(t => t.name), ['submit']);

  const refused = await desk.use(work.id, 'submit', { things: [thing('thư', [1, 9]), thing('đao', [1, 2], { eyes: 'blank' }), thing('người', [3], { kind: 'character', body: null, eyes: null }), thing('trống', [])] });
  assert.ok(refused.failed);
  const why = (refused.parts[0] as { text: string }).text;
  for (const part of [/"đao" không phải character[^;\n]*: "eyes"/, /"người" là character[^;\n]*: "body", "eyes"/, /"trống" chưa ghi ô/, /không có trong ảnh: 9/, /chưa thuộc mục nào: 4/, /trong nhiều mục: 1/]) assert.match(why, part);
  assert.deepEqual(desk.status(), [{ id: work.id, block: 'asset.describe', taken: true, refused: 1 }]);

  assert.equal((await desk.use(work.id, 'submit', { things: [thing('đao', [4, 2]), thing('thư', [1]), thing('sói', [3], { kind: 'character', eyes: 'drawn' })] })).failed, false);
  const { cards } = (await answer).outputs.cards;
  assert.deepEqual(cards.map(c => [c.id, c.layers, c.seen, c.faceSource]), [
    [`${id}#2`, ['1', '2', '4'], [2, 4].map(seen), null],
    [`${id}#1`, ['0'], [seen(1)], null],
    [`${id}#3`, ['3'], [seen(3)], 'baked'],
  ]);
  assert.deepEqual(desk.status(), []);
});

test('counts come from the index, and the eyes on the bare head decide whether a face goes over it', async () => {
  const cells = [{ n: 1, shows: 'pose' as const, name: '站立', at: at(1), layers: ['0'] }, { n: 2, shows: 'head' as const, name: '', at: at(2), layers: ['0'] }];
  for (const [faceSource, eyes, want] of [['own', 'blank', 'own'], ['own', 'drawn', 'baked'], ['own', 'hidden', 'baked'], ['shared', 'blank', 'shared'], ['unseen', 'blank', 'none'], ['unseen', 'hidden', 'baked']] as const) {
    const { desk, run } = open();
    const answer = run(index('character', { faceSource, poses: [layer('0')] }), sheet(...cells));
    await settled();
    const { id: job } = desk.next()!, who = thing('Lan', [], { kind: 'character', eyes, body: 'dummy' });
    assert.match(JSON.stringify((await desk.use(job, 'submit', { things: [who, who] })).parts), /cần đúng 1 mục, nhận 2/);
    await desk.use(job, 'submit', { things: [who] });
    const [card] = (await answer).outputs.cards.cards;
    assert.deepEqual([card!.id, card!.faceSource, card!.poses, card!.layers, card!.seen], [id, want, 1, [], [seen(1), seen(2)]]);
    assert.equal(card!.looks, 'Hình nộm, không phải người thường. Tả.');
    assert.ok(!('eyes' in card!) && !('head' in card!) && !('body' in card!));
  }
});

test('a head that is surely bare gets a face, even if the thinker saw eyes on it', async () => {
  const face = { ...layer('1/0'), set: '表情' };
  const cells = [{ n: 1, shows: 'face' as const, name: '微笑', at: at(1), layers: ['0', '1/0'] }, { n: 2, shows: 'head' as const, name: '', at: at(2), layers: ['0'] }];
  // A plain veil looks as bare as skin does, so `hidden` is believed.
  for (const [drawn, eyes, want] of [[false, 'drawn', 'own'], [false, 'hidden', 'baked'], [true, 'drawn', 'baked'], [true, 'blank', 'own'], [null, 'drawn', 'baked']] as const) {
    const asked: unknown[] = [], { desk, run } = open(drawn, asked);
    const answer = run(index('character', { faceSource: 'own', poses: [layer('0')], faces: [face], faceSets: [{ name: '表情', shift: [3, 4] }] }), sheet(...cells));
    await settled();
    await desk.use(desk.next()!.id, 'submit', { things: [thing('Lan', [], { kind: 'character', eyes })] });
    assert.equal((await answer).outputs.cards.cards[0]!.faceSource, want, `${drawn} ${eyes}`);
    assert.deepEqual(asked, [{ id, body: '0', face: { path: '1/0', shift: [3, 4], box: [0, 0, 1, 1] } }]);
  }
});

test('a file of nothing but faces is called that, and nothing else is, because code lends its faces to bodies', async () => {
  const answered = async (poses: string[], kind: string, more = {}) => {
    const { desk, run } = open(), answer = run(index('character', { faceSource: 'own', poses: poses.map(layer), faces: [{ ...layer('9'), set: '表情' }] }), sheet({ n: 1, shows: 'face', name: '微笑', at: at(1), layers: ['9'] }));
    answer.catch(() => {});
    await settled();
    const { id: job } = desk.next()!, { failed, parts } = await desk.use(job, 'submit', { things: [thing('mặt', [], { kind, ...more })] });
    return failed ? JSON.stringify(parts) : 'nhận';
  };
  assert.deepEqual([await answered([], 'faces'), await answered(['0'], 'character')], ['nhận', 'nhận']);
  assert.match(await answered([], 'character', { eyes: 'drawn' }), /chỉ có mặt rời.*phải là faces/);
  assert.match(await answered(['0'], 'faces'), /không phải faces/);
  assert.match(await answered(['0'], 'character', { art: 'nét bút chì' }), /Sai định dạng/);
});

test('the local server gives an IDE the four doors and nothing else', async () => {
  const { desk, run } = open(), server = await serveWork(desk, files, 0);
  const port = (server.address() as AddressInfo).port;
  const post = async (path: string, body: object = {}, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
    return { status: response.status, body: (await response.json()) as any };
  };
  try {
    assert.equal((await post('/next')).body, null);
    const answer = run(index('single', { items: [layer('0')] }), sheet(item(1, '0')));
    await settled();
    const { body: work } = await post('/next');
    assert.equal(work.parts[1].path, files.pathOf(picture));
    assert.equal((await post('/tool', { id: work.id, tool: 'approve', input: {} })).body.failed, true);
    assert.equal((await post('/tool', { id: 'viec-9', tool: 'submit', input: {} })).status, 400);
    assert.equal((await post('/approve')).status, 404);
    assert.equal((await post('/status', {}, { 'content-type': 'text/plain' })).status, 405);
    assert.equal((await post('/tool', { id: work.id, tool: 'submit', input: { things: [thing('thư', [])] } })).body.failed, false);
    assert.equal((await answer).outputs.cards.cards[0]!.name, 'thư');

    const dropped = run(index('single', { name: 'khác', items: [layer('0')] }), sheet(item(1, '0')));
    const failure = assert.rejects(dropped, /không nhìn ra/);
    await settled();
    await post('/giveup', { id: (await post('/next')).body.id, why: 'không nhìn ra' });
    await failure;
  } finally {
    server.close();
  }
});
