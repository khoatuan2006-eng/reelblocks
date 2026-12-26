// Faces: every one of a set is drawn, whoever looks is told no names, and copies of a set are known by their proportions.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Files, Runner, Store, WorkDesk, type Tool } from '#core';
import type { DrawJob } from '#assets';
import type { AssetIndex, FaceSheet } from '#contracts';
import type { AssetCard, CastingLock, Taken } from '#contracts';
import { FaceBook, facesWantingTool, facesWordsTool } from '#knowledge';
import faceList from '../blocks/face.list/block.ts';
import faceTell from '../blocks/face.tell/block.ts';
import faceDescribe from '../blocks/face.describe/block.ts';
import faceSheet from '../blocks/face.sheet/block.ts';

type Index = Extract<AssetIndex, { status: 'ok' }>;
type Size = [name: string, width: number, height: number];
const idOf = (n: number) => `psd_${String(n).padStart(20, '0')}`;
const SIZES: Size[] = [['惊讶', 100, 80], ['微笑', 90, 60], ['生气', 110, 70], ['大哭', 120, 90], ['害怕', 95, 85], ['眩晕', 100, 100], ['眩晕', 60, 40]];
/** A file with one or more sets of faces, one after the other. */
function file(n: number, sets: Record<string, Size[]>): Index {
  const faces = Object.entries(sets).flatMap(([set, sizes], s) => sizes.map(([name, w, h], i) => ({ path: `${s}/${i}`, name, set, box: [10, 20, 10 + w, 20 + h] as [number, number, number, number] })));
  return { status: 'ok', id: idOf(n), name: `file ${n}`, canvas: [900, 1200], shape: 'character', poses: [], faces, faceSets: Object.keys(sets).map(name => ({ name, shift: [0, 0] })), faceSource: 'own', sampleFace: null, items: [] };
}
const scaled = (by: number, sizes = SIZES): Size[] => sizes.map(([name, w, h]) => [name, Math.round(w * by), Math.round(h * by)]);
const settled = () => new Promise(r => setImmediate(r));

test('every face of one set gets a numbered cell with the same part of the canvas, twelve on a picture', async () => {
  const jobs: DrawJob[] = [], many = Array.from({ length: 14 }, (_, i): Size => [`mặt ${i}`, 100, 80]);
  const draw: Tool = { name: 'psd.draw', version: 1, call: async (job: DrawJob) => (jobs.push(job), { file: `${'a'.repeat(64)}.jpg`, blank: job.cells.some(c => c.n === 5) ? [5] : [] }) };
  const run = (set: string) => new Runner({ store: new Store(':memory:'), tools: [draw], limits: {} }).run(faceSheet, { index: file(1, { 表情: many, 表情豆豆眼: SIZES }), of: { id: idOf(1), set } });
  const { pages } = (await run('表情')).outputs.sheet;
  assert.deepEqual(pages.map(p => p.faces.length), [11, 2], 'ô trống thì bỏ');
  assert.deepEqual(pages.flatMap(p => p.faces.map(f => f.n)), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.equal(new Set(jobs.flatMap(j => j.cells.map(c => JSON.stringify(c.crop)))).size, 1);
  assert.ok(jobs.flatMap(j => j.cells).every(c => c.layers!.length === 1 && c.layers![0]!.path.startsWith('0/')), 'chỉ mặt của bộ đó, không có tóc che');
  await assert.rejects(run('không có'), /không có bộ mặt "không có"/);
});

test('the names stay with the code, and every face gets its words once', async () => {
  const files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-faces-'))), picture = files.put(new Uint8Array([1]), 'jpg');
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: { network: 1 }, thinkerFor: () => desk });
  const sheet: FaceSheet = { id: idOf(1), set: '表情', pages: [{ picture, faces: [{ n: 1, path: '0/0', name: '惊讶' }, { n: 2, path: '0/1', name: '微笑' }] }, { picture, faces: [{ n: 4, path: '0/3', name: '大哭' }] }] };
  const answer = runner.run(faceDescribe, { sheet });
  await settled();
  const work = desk.next()!, face = (n: number, ...moods: string[]) => ({ n, shows: `mặt số ${n}`, moods });
  assert.doesNotMatch(JSON.stringify(work.parts), /惊讶|微笑|大哭|表情/);
  assert.match(JSON.stringify(work.parts), /3 khuôn mặt trên 2 ảnh.*các ô: 1, 2.*các ô: 4/s);
  const refused = await desk.use(work.id, 'submit', { faces: [face(1, 'giận'), face(1, 'vui'), face(3, 'vui'), face(4, 'khóc')] });
  for (const part of [/chưa có lời: 2/, /không có trong ảnh: 3/, /nhiều hơn một mục: 1/]) assert.match(JSON.stringify(refused.parts), part);
  assert.ok((await desk.use(work.id, 'submit', { faces: [face(1, 'hốt hoảng'), face(2, 'vui'), face(4, 'khóc')] })).failed, 'cảm xúc là danh sách đóng');
  assert.equal((await desk.use(work.id, 'submit', { faces: [face(4, 'khóc'), face(1, 'giận', 'ngạc nhiên'), face(2, 'vui')] })).failed, false);
  assert.deepEqual((await answer).outputs.words.faces, [
    { path: '0/0', name: '惊讶', moods: ['giận', 'ngạc nhiên'], shows: 'mặt số 1' }, { path: '0/1', name: '微笑', moods: ['vui'], shows: 'mặt số 2' }, { path: '0/3', name: '大哭', moods: ['khóc'], shows: 'mặt số 4' },
  ]);
});

test('what was said of one set is read for its copies, but never for a face that differs', () => {
  const seen = file(1, { 表情: SIZES }), said = { id: seen.id, set: '表情', faces: seen.faces.map(f => ({ path: f.path, name: f.name, moods: ['vui'], shows: `lời ${f.path}` })) };
  let results: unknown[] = [];
  const book = new FaceBook({ stateOf: () => String(results.length), results: () => results } as unknown as Store, id => (id === seen.id ? seen : undefined));
  const copy = file(2, { khác: [...scaled(1.7).slice(1), ...scaled(1.7).slice(0, 1)] }), stranger = file(3, { 表情: SIZES.map(([name], i): Size => [name, 40 + 25 * i, 90]) });
  const repainted = file(4, { 表情: [...Array.from({ length: 8 }, (_, i): Size => [`thêm ${i}`, 50, 50]), ...scaled(0.8)].map(([name, w, h]): Size => (name === '生气' ? [name, w, h * 2] : [name, w, h])) });

  assert.deepEqual(book.unknown([copy, seen, stranger, file(5, { 表情: scaled(1.2) })]).map(k => [k.of.id, k.sets]), [[copy.id, 3], [stranger.id, 1]], 'mỗi mẫu một bộ, mẫu nhiều đứng đầu');
  assert.equal(book.read(copy, 'khác').size, 0);
  results = [said];
  const words = book.read(copy, 'khác');
  assert.equal(words.size, SIZES.length);
  assert.deepEqual(copy.faces.map(f => words.get(f.path)!.shows), [1, 2, 3, 4, 5, 6, 0].map(i => `lời 0/${i}`), 'hai mặt cùng tên không lẫn nhau');
  assert.equal(book.read(stranger, '表情').size, 0);
  assert.deepEqual(repainted.faces.filter(f => !book.read(repainted, '表情').has(f.path)).map(f => f.name).filter(n => !n.startsWith('thêm')), ['生气']);
  assert.deepEqual(book.unknown([copy, seen, stranger]).map(k => k.of.id), [stranger.id]);
});

test('the faces of the cast are described once, and each then says what it shows', async () => {
  const mine = file(1, { 表情: SIZES }), picture = `${'a'.repeat(64)}.png`;
  let results: unknown[] = [];
  const book = new FaceBook({ stateOf: () => String(results.length), results: () => results } as unknown as Store, id => (id === mine.id ? mine : undefined));
  const card: AssetCard = { id: mine.id, file: mine.id, fileName: 'x', kind: 'character', name: 'x', looks: 'x', era: 'x', art: 'x', knownAs: [], words: [], layers: [], seen: [{ picture, n: 1, at: [0, 0, 1, 1] }], poses: 1, faces: 7, faceSets: ['表情'], faceSource: 'own' };
  const worn: Taken = { card, canvas: [900, 1200], pictures: [{ name: 'đứng', picture, box: [0, 0, 9, 9] }], faces: mine.faces.map((f, i) => ({ name: `${f.name} ${i}`, picture, box: f.box, set: f.set, from: { file: mine.id, path: f.path } })), worn: [] };
  const choice = (id: string) => ({ need: { id, kind: 'role' as const, name: id, looks: id, usedBy: null, neededFor: [], quotes: [] }, asset: worn, why: 'x', mend: null, before: null, passed: [] });
  const casting: CastingLock = { choices: [choice('lan'), choice('mai')], gaps: [], nowhere: [], remarks: [] };
  const store = new Store(':memory:'), run = () => new Runner({ store, tools: [facesWantingTool(book), facesWordsTool(book)], limits: {} });

  assert.deepEqual((await run().run(faceList, { casting })).outputs.tasks.map(t => [t.id, t.of.set]), [[mine.id, '表情']], 'hai vai chung một bộ thì tả một lần');
  assert.ok((await run().run(faceTell, { casting })).outputs.casting.choices[0]!.asset!.faces.every(f => f.word === undefined));
  results = [{ id: mine.id, set: '表情', faces: mine.faces.map(f => ({ path: f.path, name: f.name, moods: ['vui'], shows: `lời ${f.path}` })) }];
  assert.deepEqual(book.wanting([{ id: mine.id, set: '表情' }]), []);
  const told = (await run().run(faceTell, { casting })).outputs.casting.choices[1]!.asset!.faces;
  assert.deepEqual(told.map(f => f.word?.shows), mine.faces.map(f => `lời ${f.path}`), 'có lời mới thì không dùng lại kết quả cũ');
});
