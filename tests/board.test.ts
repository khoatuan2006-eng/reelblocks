// The lead director: boarding a scene, and looking at what was staged after the board. A made-up cast, no model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contract, defineBlock, Flow, Runner, Store, WorkDesk, type Part } from '#core';
import { boardFrames, wordsOf, type BoardCut, type BoardDraft, type ExamGiven, type ExampleScene, type SceneBoard, type SceneState } from '#contracts';
import { castSheetTool, framesDrawTool } from '#engine';
import { z } from 'zod';
import board from '../blocks/scene.board/block.ts';
import boardExam from '../blocks/scene.board/exam/exam.ts';
import { cameraFor, sketchOf, standingAt, wrongOnBoard } from '../blocks/scene.board/rules.ts';
import watch from '../blocks/scene.watch/block.ts';
import watchExam from '../blocks/scene.watch/exam/exam.ts';
import { colorAt, files, pack, timing } from './helpers/stage.ts';

const lan = { name: 'lan', what: 'lan', picture: 'đứng', x: 400, y: 600, size: 400, mirror: false, on: null };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 480, y: 420, size: 90, mirror: false, on: 'lan' };
const cut = (id: string, more: Partial<BoardCut> = {}): BoardCut => ({ id, from: 1, place: 'phong', view: 'wide', on: ['lan'], tells: 'Lan đứng đó', feels: [], moves: [], ...more });
const draft = (cuts: BoardCut[], things: BoardDraft['places'][number]['things'] = [lan, thu]): BoardDraft => ({ idea: 'Từ yên tới căng', places: [{ place: 'phong', picture: 'phòng', things }], cuts });

test('cuts start at the word they are for, and together are as long as the beat', () => {
  // b1 is 60 frames, read in its first second. b2 is 41.
  const told = (cuts: Pick<BoardCut, 'id' | 'from'>[], given = pack) => [...boardFrames(cuts, given)].map(([id, { frames, heard }]) => [id, frames, heard]);
  assert.deepEqual(told([cut('b1.1'), cut('b1.2', { from: 3 }), cut('b2.1')]), [['b1.1', 13, 'Lan cầm'], ['b1.2', 47, 'phong thư.'], ['b2.1', 41, '"Ai bảo anh đến đây?" cô hỏi.']]);
  for (const froms of [[1], [1, 2], [1, 2, 3, 4], [1, 4]]) assert.equal(told(froms.map((from, i) => cut(`b1.${i + 1}`, { from }))).reduce((sum, [, frames]) => sum + (frames as number), 0), 60);
  // The quiet before an opening mark belongs to the cut before.
  const [first, second] = pack.scene.beats, [read1, read2] = timing.beats, quoted = { ...pack, scene: { ...pack.scene, beats: [{ ...first!, quote: 'Lan nói: "Đợi."' }, second!] }, timing: { ...timing, beats: [{ ...read1!, seconds: 1.6, marks: [[0, 0], [4, 0.2], [10, 1.02]] as [number, number][] }, read2!] } };
  assert.deepEqual(told([cut('b1.1'), cut('b1.2', { from: 3 })], quoted), [['b1.1', 30, 'Lan nói:'], ['b1.2', 30, '"Đợi."']]);
  assert.deepEqual(wordsOf(' Một  hai\n"ba" ').map(w => w.word), ['Một', 'hai', '"ba"']);
});

test('objective problems of a board are named', () => {
  const wrong = (d: BoardDraft) => wrongOnBoard(d, pack).join(' | '), good = [cut('b1.1'), cut('b2.1')];
  assert.equal(wrong(draft(good)), '');
  assert.match(wrong(draft([cut('b1.1')])), /b2 chưa có cut nào/);
  assert.match(wrong(draft([...good, cut('b9.1')])), /không có beat b9/);
  assert.match(wrong(draft([cut('b1.1', { from: 2 }), cut('b2.1')])), /b1.1 là cut đầu của b1 nên phải bắt đầu ở từ 1/);
  assert.match(wrong(draft([...good, cut('b1.2')])), /b1.2 phải bắt đầu sau b1.1/);
  assert.match(wrong(draft([...good, cut('b1.2', { from: 5 })])), /b1 chỉ có 4 từ/);
  assert.match(wrong(draft([cut('b1.1', { place: 'pho' }), cut('b2.1')])), /chưa bố trí nơi "pho"/);
  assert.match(wrong(draft([cut('b1.1', { on: ['minh'], feels: [{ who: 'ai', what: 'vui' }] }), cut('b2.1')])), /on: ở phong không có "minh".*feels: ở phong không có "ai"/);
  assert.match(wrong(draft(good, [lan, lan])), /hai vật cùng tên "lan"/);
  assert.match(wrong(draft(good, [lan, { ...thu, on: 'minh' }])), /không có "minh"/);
  assert.match(wrong(draft(good, [{ ...lan, on: 'thu' }, thu])), /"lan" gắn vòng tròn/);
  assert.match(wrong(draft(good, [{ ...lan, picture: 'ngồi' }])), /không có hình này/);
  assert.match(wrong(draft(good, [lan, { ...thu, what: 'phong' }])), /không có vai hay đồ vật "phong"/);
  const quick = { ...pack, timing: { ...timing, beats: [{ ...timing.beats[0]!, frames: 2, seconds: 0.05 }, timing.beats[1]!] } };
  assert.match(wrongOnBoard(draft([...good, cut('b1.2', { from: 2 })]), quick).join(), /b1.1 không còn khung hình nào/);
});

test('who has moved stays there, and what they hold went along', () => {
  const walks = draft([cut('b1.1', { moves: [{ who: 'lan', x: 700, y: 650 }] }), cut('b2.1')]), at = (i: number) => standingAt(walks, walks.cuts[i]!).map(t => [t.name, t.x, t.y]);
  assert.deepEqual([at(0), at(1)], [[['lan', 400, 600], ['thu', 480, 420]], [['lan', 700, 650], ['thu', 780, 470]]]);
  // Someone who comes in from outside is walked in, and is there afterwards.
  const comes = draft([cut('b1.1', { moves: [{ who: 'lan', x: 500, y: 600 }] }), cut('b2.1')], [{ ...lan, x: -200 }]), [first, second] = sketchOf(comes, pack);
  assert.deepEqual([first!.things[0]!.x, first!.things[0]!.steps.map(s => s.x), second!.things[0]!.x], [-200, [500], 500]);
});

test('the sketch comes nearer with the view, and never looks past the edge', () => {
  const look = (view: BoardCut['view'], on: string[], things = [lan, thu]) => cameraFor(cut('b1.1', { view, on }), things, pack), zooms = (['wide', 'medium', 'close', 'detail'] as const).map(v => look(v, ['lan']).zoom);
  assert.deepEqual(zooms, [...zooms].sort((a, b) => a - b));
  assert.equal(new Set(zooms).size, 4);
  assert.deepEqual(look('close', []), { x: 640, y: 360, zoom: 1 });
  for (const x of [-200, 0, 1280, 1500]) {
    const { x: middle, zoom } = look('detail', ['lan'], [{ ...lan, x }]);
    assert.ok(middle - 640 / zoom >= -0.01 && middle + 640 / zoom <= 1280.01);
  }
});

function studio() {
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [framesDrawTool(files), castSheetTool(files)], limits: { render: 1, look: 1 }, thinkerFor: () => desk });
  const open = async <T>(running: Promise<T>) => {
    running.catch(() => {});
    await new Promise(r => setImmediate(r));
    const work = desk.next()!, use = async (tool: string, input: unknown = {}) => {
      const { parts, failed } = await desk.use(work.id, tool, input);
      return { failed, text: parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n'), pictures: parts.flatMap(p => ('picture' in p ? [p.picture] : [])) };
    };
    return { work, use, running };
  };
  return { runner, open };
}
const wordsIn = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');
const laid = { place: 'phong', picture: 1, things: [{ ...lan, picture: 1 }, { ...thu, picture: 1 }] };

test('the lead boards a scene, has to look at the sketch, and hands both in', async () => {
  const { runner, open } = studio(), before: SceneState = { marks: [], places: [{ place: 'phong', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: 'giơ tay', face: 'cười', x: 1, y: 1, size: 9, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }, { name: 'thu', what: 'thu', picture: 'thư', face: null, x: -7, y: 13, size: 90, mirror: false, tilt: 0, on: 'lan', spot: 'tay', grip: null, behind: false }] }] };
  const { work, use, running } = await open(runner.run(board, { pack, before })), told = [wordsIn(work.parts)];
  assert.match(told[0]!, /\[1\] Lan cầm phong thư\./);
  assert.match(told[0]!, /Trong lòng LAN: Đang giấu phong thư/);
  assert.match(told[0]!, /Bố trí cuối ở phong[^]*"picture":2/);
  // What is in a hand is written down as its distance from that hand, which is no place in the room.
  assert.match(told[0]!, /"name":"thu"[^\n]*"on":"lan"[^\n]*"held":true/);
  assert.doesNotMatch(told[0]!, /-7|"spot"/);

  assert.match((await use('submit')).text, /Bài chưa đủ/);
  assert.match((await use('board.put_cut', cut('b1.1'))).text, /Gọi board.put_place trước/);
  assert.match((await use('board.put_place', { ...laid, picture: 4 })).text, /không có hình số 4, chỉ có từ 1 đến 1/);
  await use('board.set_idea', { idea: 'Từ yên tới căng' });
  await use('board.put_place', laid);
  assert.match((await use('board.sketch')).text, /Chưa vẽ được[^]*b1 chưa có cut nào/);
  told.push((await use('board.put_cut', cut('b1.1', { on: ['thu'], view: 'detail' }))).text, (await use('board.put_cut', cut('b2.1', { on: [] }))).text);
  assert.match(told[1]!, /b1\.1 \(2\.0 giây\) nghe đọc: Lan cầm phong thư\.\nChưa phân cảnh: b2\./);
  assert.match((await use('submit')).text, /chưa xem ảnh phác/);
  const seen = await use('board.sketch');
  assert.equal(seen.pictures.length, 1);
  assert.match(seen.text, /Còn 2 vòng sửa[^]*Có mặt mà chưa cut nào nhìn vào: lan/);
  // Someone the cuts speak of is taken away: that is told, and it cannot be handed in.
  assert.match((await use('board.put_place', { ...laid, things: [laid.things[0]] })).text, /Các cut sau phải sửa theo:\n- b1.1: on: ở phong không có "thu"/);
  assert.match((await use('submit')).text, /không có "thu"/);
  await use('board.put_place', laid);
  told.push((await use('board.show')).text, (await use('cast.look', { need: 'lan' })).text);
  assert.match((await use('submit')).text, /chưa xem ảnh phác/);
  await use('board.sketch');
  // Pictures are only ever numbers: their names may say something else.
  assert.doesNotMatch(told.join('\n'), /"đứng"|giơ tay|cười/);
  assert.equal((await use('submit')).failed, false);

  const { outputs } = await running;
  assert.deepEqual([outputs.board.scene, outputs.board.cuts.map(c => c.id), outputs.board.places[0]!.things[0]!.picture], ['S01', ['b1.1', 'b2.1'], 'đứng']);
  assert.deepEqual(outputs.sketch.cuts.map(c => [c.cut, c.seconds, c.shots.length, c.faces]), [['b1.1', 2, 1, []], ['b2.1', 41 / 30, 1, []]]);
  assert.deepEqual([await colorAt(outputs.sketch.cuts[0]!.shots[0]!.picture, 640, 360), await colorAt(outputs.sketch.cuts[1]!.shots[0]!.picture, 480, 420)], ['thư', 'thư']);
});

test('mending the board has an end, and work sent back goes on from the earlier board', async () => {
  const { runner, open } = studio(), earlier = draft([cut('b1.1'), cut('b2.1')]);
  const { work, use, running } = await open(runner.run(board, { pack, before: null }, { notes: [{ by: 'user', about: 'b2.1', text: 'Nhìn gần hơn' }], draft: earlier }));
  assert.match(wordsIn(work.parts), /Nhìn gần hơn/);
  for (const view of ['medium', 'close', 'detail'] as const) {
    assert.equal((await use('board.put_cut', cut('b2.1', { view }))).failed, false);
    await use('board.sketch');
  }
  assert.match((await use('board.put_cut', cut('b2.1'))).text, /Đã hết 2 vòng sửa/);
  assert.equal((await use('submit')).failed, false);
  assert.deepEqual((await running).outputs.board.cuts.map(c => c.view), ['wide', 'detail']);
});

const boarded: SceneBoard = { scene: 'S01', ...draft([cut('b1.1', { tells: 'Phong thư trong tay Lan', feels: [{ who: 'lan', what: 'lo sợ' }] }), cut('b2.1')]) };
const picture = pack.cast[1]!.asset.pictures[0]!.picture;
const frames = { scene: 'S01', cuts: ['b1.1', 'b2.1'].map(id => ({ cut: id, beat: id.split('.')[0]!, seconds: 2, heard: 'Lan cầm', shots: [0, 0.5, 1].map(moment => ({ moment, picture })), faces: [] })) };
const brief = { scene: pack.scene, who: { picture, names: pack.cast.map(({ need }) => ({ need: need.id, name: need.name, looks: need.looks })) }, absent: [] };

test('the lead looks at frames against the board, and sends back only what does not tell its part', async () => {
  const { runner, open } = studio(), note = (weight: string, about: string | null = 'b1.1') => ({ cut: about, weight, sees: 'Tay không', wants: 'Cho thấy phong thư.' });
  const { work, use, running } = await open(runner.run(watch, { board: boarded, brief, frames }));
  assert.match(wordsIn(work.parts), /Cut b1\.1[^]*Phải kể: Phong thư trong tay Lan\nCỡ cảnh: toàn cảnh\. Nhìn vào: LAN\.\nCảm xúc: LAN: lo sợ/);
  assert.match((await use('submit', { notes: [note('wrong', 'b7.1')] })).text, /không có cut b7.1/);
  assert.equal((await use('submit', { notes: [note('wrong'), note('better', null)] })).failed, false);
  const { notes } = (await running).outputs, back = (all: typeof notes.notes) => watch.sendBack!({ board: boarded, brief, frames }, { notes: { ...notes, notes: all } });
  assert.deepEqual(back(notes.notes), [{ to: 'scene', notes: [{ by: 'director', about: 'b1.1', text: 'Cho thấy phong thư. Trên hình đang là: Tay không' }, { by: 'director', about: null, text: 'Nên hay hơn: Cho thấy phong thư. Trên hình đang là: Tay không' }] }]);
  assert.deepEqual([back([]), back([notes.notes[1]!])], [[], []]);
});

test('two who judge the same frames give one round of mending, and it ends with the best try', async () => {
  const Work = contract('Work', 1, z.object({ try: z.number() })), Said = contract('Said', 1, z.object({ bad: z.number() }));
  // The first try has one fault, all later ones have two. Each judge finds something every time.
  let made = 0;
  const common = { version: 1, kind: 'agent' as const, executors: ['ide' as const], tools: [], budget: { calls: 1, usd: 0, minutes: 1 }, role: '', check: () => [] };
  const maker = defineBlock({ ...common, id: 'work.make', input: {}, output: { work: Work }, draft: z.object({ try: z.number() }), brief: () => [{ text: 'make' }], finish: (_, d) => ({ work: d }) });
  const judge = (id: string, by: 'reviewer' | 'director', scored: boolean) => defineBlock({
    ...common, id, input: { work: Work }, output: { said: Said }, draft: z.object({ bad: z.number() }), brief: ({ work }) => [{ text: `judge ${work.try}` }], finish: (_, d) => ({ said: d }),
    sendBack: (_, { said }) => [{ to: 'work', notes: [{ by, about: null, text: `${id} ${said.bad}` }] }], ...(scored && { faults: (_: unknown, { said }: { said: { bad: number } }) => said.bad }),
  });
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => desk });
  const flow = new Flow({ id: 'two', version: 1, nodes: {
    make: { block: 'work.make@1', in: {} },
    watch: { block: 'work.watch@1', in: { work: 'make.work' }, sendBack: { work: 'make' }, max: 1 },
    review: { block: 'work.review@1', in: { work: 'make.work' }, sendBack: { work: 'make' }, max: 2 },
  } }, { 'work.make': maker, 'work.watch': judge('work.watch', 'director', false), 'work.review': judge('work.review', 'reviewer', true) });
  const told: string[] = [];
  let over = false;
  const running = flow.run(runner, {}).finally(() => (over = true));
  while (!over) {
    const work = desk.next(), said = work ? wordsIn(work.parts) : '';
    if (!work) await new Promise(r => setTimeout(r, 2));
    else if (said.startsWith('make')) told.push(said), await desk.use(work.id, 'submit', { try: ++made });
    else await desk.use(work.id, 'submit', { bad: /judge 1/.test(said) ? 1 : 2 });
  }
  const { steps } = await running;
  assert.match(told[1]!, /work.watch 1[^]*work.review 1|work.review 1[^]*work.watch 1/);
  // Three would do. When both send back at once the flow counts the round for one of them only, so there may be a fourth.
  assert.ok(made >= 3 && made <= 4, `${made} lần dựng`);
  assert.deepEqual(steps.map(s => [s.at, s.state]), [['make', 'done'], ['watch', 'done'], ['review', 'done']]);
  assert.deepEqual(steps[0]!.outputs, { work: { try: 1 } });
});

/** An example scene with a cast that has every picture and nothing else. */
function given(): ExamGiven {
  const example = async (name = 'bookshop') => {
    const { scene, cast, beats, cuts } = JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
    const pictures = (need: string) => [...new Set(['phòng', '站立', ...cuts.flatMap((c: any) => c.things.filter((t: any) => t.what === need).map((t: any) => t.picture))])].map(name => ({ name }));
    const full = cuts.map((c: any) => ({ covers: [], words: [], ...c, placePicture: 'phòng', things: c.things.map((t: any) => ({ mirror: false, on: null, steps: [], ...t })) }));
    return { scene, cuts: full, brief, pack: { scene, cast: cast.map((c: any) => ({ need: c.need, asset: { pictures: pictures(c.need.id), faces: [] } })), timing: { ...timing, beats }, absent: [] }, show: async () => frames } as unknown as ExampleScene;
  };
  return { example } as unknown as ExamGiven;
}

test('the exams let good work pass and catch the bad', async () => {
  const questions = await watchExam(given()), answer = async (i: number, notes: object[]) => questions[i]!.mistakes({ notes: { scene: 'S01', notes } } as never);
  const at = (cut: string) => ({ cut, weight: 'wrong', sees: 'x', wants: 'y' });
  assert.deepEqual([await answer(0, []), await answer(1, [at('b3.1')]), await answer(2, [at('b4.1')]), await answer(3, [at('b3.2')])], [[], [], [], []]);
  for (const [i, notes] of [[0, [at('b1.1')]], [1, []], [2, [at('b1.1')]], [3, []]] as const) assert.equal((await answer(i, [...notes])).length, 1);

  // The board behind the good staging is itself a good answer.
  const [shop, left, gate] = await boardExam(given()), good = questions[0]!.input.board;
  assert.deepEqual(wrongOnBoard(good, shop!.input.pack), []);
  const judged = async (q: typeof shop, b: SceneBoard) => q!.mistakes({ board: b, sketch: frames });
  assert.deepEqual(await judged(shop, good), []);
  assert.match((await judged(left, good)).join(), /sau quầy trái, nhận x 1110/);
  assert.match((await judged(shop, { ...good, cuts: good.cuts.map(c => ({ ...c, view: 'wide', feels: [] })) })).join(), /chưa đủ ba cỡ cảnh.*không có cận cảnh.*Lan cảm thấy gì/);
  const stand = (name: string, x: number) => ({ ...lan, name, what: name, picture: '站立', x }), school = (moves: BoardCut['moves']): SceneBoard => ({
    scene: 'S01', idea: 'x', places: [{ place: 'cong-truong', picture: 'phòng', things: [stand('minh', 460), stand('lan', 1480)] }],
    cuts: [cut('b1.1', { on: ['minh'] }), cut('b2.1', { on: ['minh'], view: 'medium' }), cut('b3.1', { on: ['lan'], view: 'close', moves })].map(c => ({ ...c, place: 'cong-truong' })),
  });
  assert.deepEqual([await judged(gate, school([{ who: 'lan', x: 790, y: 670 }])), await judged(gate, school([]))], [[], ['Lan không chạy tới']]);
});
