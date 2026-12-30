import assert from 'node:assert/strict';
import { z } from 'zod';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Files, Runner, Store, WorkDesk, type Tool } from '#core';
import { CastChoice, Drawing } from '#contracts';
import { picturesGenerateTool, castSheetTool } from '#engine';
import generate from '../blocks/asset.generate/block.ts';
import exam from '../blocks/asset.generate/exam/exam.ts';

const plate = { width: 120, height: 80, layers: [
  { name: 'dia', shapes: [{ ellipse: [60, 40, 50, 25], fill: '#eeeeee' }] },
  { name: 'ca', shapes: [{ path: 'M30 40Q60 10 80 40Q60 70 30 40Z', fill: '#ff9900' }] },
] };

test('generate only handles missing props and keeps the vector used for the preview', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'generate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = new Files(dir), desk = new WorkDesk('test');
  const tools: Tool[] = [picturesGenerateTool(files), castSheetTool(files),
    ...['assets.search', 'assets.reference'].map(name => ({ name, version: 1, offer: { about: name, input: z.object({}) }, call: async () => [{ text: 'psd_12345678901234567890' }] }))];
  const runner = new Runner({ store: new Store(':memory:'), tools, limits: { render: 1, look: 1 }, thinkerFor: () => desk });
  const q = exam()[0]!, { choice } = q.input;
  const other = { ...choice, need: { ...choice.need, kind: 'role' as const } };
  assert.deepEqual((await runner.run(generate, { choice: other })).outputs.choice, other);
  const pending = runner.run(generate, q.input);
  await new Promise(r => setImmediate(r));
  const use = (tool: string, input: unknown) => desk.use(desk.status().at(-1)!.id, tool, input);
  assert.match(JSON.stringify(await use('generate.try', plate)), /assets.search/);
  await use('assets.search', {});
  assert.match(JSON.stringify(await use('generate.try', plate)), /assets.reference/);
  await use('assets.reference', {});
  const good = { done: true, looks: 'Đĩa trắng, cá cam', why: 'Vẽ cả đĩa và cá' };
  assert.match(JSON.stringify(await use('submit', good)), /generate.try/);
  assert.match(JSON.stringify(await use('generate.try', { ...plate, layers: [{ name: 'xa', shapes: [{ rect: [500, 500, 10, 10], fill: '#aabbcc' }] }] })), /trống/);
  const preview = await use('generate.try', plate);
  await use('submit', good);
  const result = (await pending).outputs;
  assert.deepEqual(await q.mistakes(result), []);
  const got = CastChoice.schema.parse(result.choice), asset = got.asset!;
  assert.deepEqual(preview.parts, [{ picture: asset.pictures[0]!.picture }]);
  assert.deepEqual(asset.pictures[0]!.box, [10, 15, 110, 65]);
  assert.match(readFileSync(files.pathOf(asset.card.file), 'utf8'), /id="dia".*id="ca"/);
  assert.deepEqual((await runner.run(generate, { choice: got })).outputs.choice, got);
  const failed = runner.run(generate, exam()[1]!.input);
  await new Promise(r => setImmediate(r));
  await use('submit', { done: false, looks: null, why: 'Thiếu góc nhìn' });
  assert.equal((await failed).outputs.choice.asset, null);
});

test('drawing rejects ambiguous layer ids and arbitrary SVG markup', () => {
  assert.equal(Drawing.safeParse({ ...plate, layers: [...plate.layers, plate.layers[0]] }).success, false);
  assert.equal(Drawing.safeParse({ ...plate, layers: [{ name: 'x', shapes: [{ path: 'M0 0"/><image/>', stroke: '#000000' }] }] }).success, false);
});

