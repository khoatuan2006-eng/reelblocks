// The blocks of one scene but its director: packing and reviewing. A made-up cast, no model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, Store, WorkDesk, type Part, type Tool } from '#core';
import { CutDraft, type CastingLock, type FrameSet, type SceneBrief } from '#contracts';
import { meantBy } from '../blocks/scene.direct/locks.ts';
import { framed, heardIn, timed } from '#sketch';
import packBlock from '../blocks/scene.pack/block.ts';
import review from '../blocks/scene.review/block.ts';
import { cut, pack, role, room, scene, timing } from './helpers/stage.ts';

const read = (id: string, more: object = {}): CutDraft => CutDraft.parse(cut(id, more));

test('frames of a beat are handed out by share, to the last one', () => {
  const lengths = (...shares: number[]) => timed([...shares.map((share, i) => read(`b1.${i + 1}`, { share })), read('b2.1')], pack).map(c => c.frames);
  assert.deepEqual([lengths(1), lengths(1, 1, 1), lengths(1, 2), lengths(5, 1, 1)], [[60, 41], [20, 20, 20, 41], [20, 40, 41], [43, 8, 9, 41]]);
  const order = timed(['b2.1', 'b1.10', 'b1.9'].map(id => read(id)), pack).map(c => c.id);
  assert.deepEqual(order, ['b1.9', 'b1.10', 'b2.1']);
});

test('each cut knows which words are read over it', () => {
  // b1 is 2 seconds long and read in the first 1; with marks its last word waits until 0.9.
  const cuts = [read('b1.1'), read('b1.2'), read('b2.1')], told = (marks: [number, number][]) => [...heardIn(timed(cuts, pack), { ...pack, timing: { ...timing, beats: [{ ...timing.beats[0]!, seconds: 1.6, marks }, timing.beats[1]!] } }).values()];
  assert.deepEqual(told([]), ['Lan cầm phong', 'thư.', '"Ai bảo anh đến đây?" cô hỏi.']);
  assert.deepEqual(told([[0, 0], [4, 1.1], [8, 1.2], [14, 1.4]]), ['Lan', 'cầm phong thư.', '"Ai bảo anh đến đây?" cô hỏi.']);
  // A pause lies before the opening mark of a line, and the line is heard after it.
  const [first, second] = pack.scene.beats, [read1, read2] = timing.beats, paused = { ...pack, scene: { ...pack.scene, beats: [{ ...first!, quote: 'Lan nói: "Đợi."' }, second!] }, timing: { ...timing, beats: [{ ...read1!, before: 0, seconds: 1.6, marks: [[0, 0], [4, 0.2], [10, 1.02]] as [number, number][] }, read2!] } };
  assert.deepEqual([...heardIn(timed(cuts, paused), paused).values()].slice(0, 2), ['Lan nói:', '"Đợi."']);
});

test('a camera pointed past the edge of the place stops at the edge, and says so', () => {
  const { cut: kept, moved } = framed(read('b1.1', { camera: { from: { x: 300, y: 360, zoom: 2 }, to: { x: 1250, y: 700, zoom: 4 } } }));
  assert.deepEqual([kept.camera.from, kept.camera.to], [{ x: 320, y: 360, zoom: 2 }, { x: 1120, y: 630, zoom: 4 }]);
  assert.match(moved.join('|'), /from dời từ \(300, 360\) tới \(320, 360\).*\|camera.to/);
  assert.deepEqual(framed(kept).moved, []);
});

const wordsOf = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');

const casting: CastingLock = {
  choices: pack.cast.map(c => ({ need: c.need, asset: c.need.id === 'thu' ? null : c.asset, why: 'x', mend: null, before: null, passed: [] })),
  gaps: [{ need: 'thu', lost: [{ mustSee: 'b1.m1', scene: 'S01', what: 'phong thư' }] }], nowhere: [], remarks: [],
};

test('what the library lacks is no longer a must, nobody is asked, and the user is told of it beside the scene', async () => {
  const runner = new Runner({ store: new Store(':memory:'), tools: [{ name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture }], limits: {} }), packed = async (lock: CastingLock) => (await runner.run(packBlock, { scene, casting: lock, timing })).outputs;
  const { pack: got, brief } = await packed(casting), [sight] = got.scene.beats[0]!.mustSee, lacking = [{ need: 'thu', name: 'THU' }];
  assert.deepEqual([sight!.level, sight!.uses, got.absent, brief.absent], ['nice', ['lan', 'phong'], lacking, lacking]);
  assert.deepEqual(brief.who.names.map(n => n.need), ['lan', 'phong']);
  await assert.rejects(runner.run(packBlock, { scene, casting, timing: { ...timing, beats: timing.beats.slice(1) } }), /Lời đọc là của S01 \(b2\)/);
  await assert.rejects(packed({ ...casting, choices: casting.choices.map(c => (c.need.id === 'phong' ? { ...c, asset: null } : c)) }), /chưa có nơi chốn nào/);
});

test('the reviewer sees frames and the story only; code decides whether the scene passes', async () => {
  const picture = role.pictures[0]!.picture, brief: SceneBrief = { scene, who: { picture, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] }, absent: [] };
  const frames: FrameSet = { scene: 'S01', cuts: [{ cut: 'b1.1', beat: 'b1', seconds: 2, heard: 'Lan cầm phong thư.', shots: [{ moment: 0, picture }, { moment: 0.5, picture }, { moment: 1, picture: room.pictures[0]!.picture }], faces: [] }] };
  const shown = review.brief({ brief, frames }).slice(-3);
  assert.match(wordsOf(review.brief({ brief, frames })), /Bối cảnh, không phải điều phải thấy: Có người lạ tới tìm Lan\. Không khí: căng\.\n- Lan: Đang giấu phong thư/);
  assert.match(wordsOf(shown), /nghe đọc: "Lan cầm phong thư\."\. Các khung ở giây 0\.0 và 1\.0; 2\.0:/);
  assert.equal(shown.filter(p => 'picture' in p).length, 2, 'hai lúc giống hệt nhau chỉ gửi một ảnh');
  const desk = new WorkDesk('thử');
  const tile: Tool = { name: 'pictures.tile', version: 1, call: async () => picture };
  const judge = async (answers: object[], faults: object[] = []) => {
    const running = new Runner({ store: new Store(':memory:'), tools: [tile], limits: {}, thinkerFor: () => desk }).run(review, { brief, frames });
    await new Promise(r => setImmediate(r));
    const work = desk.next()!;
    await desk.use(work.id, 'frames.closer', {});
    const reply = await desk.use(work.id, 'submit', { answers, faults });
    if (reply.failed) return running.catch(() => {}), desk.giveUp(work.id, 'thôi'), wordsOf(reply.parts);
    return (await running).outputs.report.passed;
  };
  const m1 = { mustSee: 'b1.m1', verdict: 'seen', cut: 'b1.1', sees: 'thư trong tay' }, m2 = { mustSee: 'b2.m1', verdict: 'not seen', cut: null, sees: 'mặt cười' };
  assert.equal(await judge([m1, m2]), true, 'điều "nên có" không chặn');
  assert.equal(await judge([{ ...m1, verdict: 'unsure' }, m2]), false);
  assert.equal(await judge([m1, m2], [{ cut: 'b1.1', weight: 'wrong', mend: 'scene', need: null, what: 'mất mặt' }]), false);
  assert.equal(await judge([m1, m2], [{ cut: null, weight: 'better', mend: 'scene', need: null, what: 'hơi tối' }]), true);
  assert.match(String(await judge([m1])), /chưa trả lời b2.m1/);
  assert.match(String(await judge([{ ...m1, cut: null }, m2])), /phải ghi thấy ở cut nào/);
  assert.match(String(await judge([{ ...m1, cut: 'b9.1' }, m2])), /không có cut b9.1/);
  assert.match(String(await judge([m1, m2], [{ cut: null, weight: 'wrong', mend: 'asset', need: null, what: 'sai người' }])), /"need" phải là một trong: lan/);
});

test('the reviewer looks once more, close by, at every face and at what it is in doubt about', async () => {
  const [first, second] = [role.pictures[0]!.picture, room.pictures[0]!.picture], brief: SceneBrief = { scene, who: { picture: first, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] }, absent: [] };
  const shots = [{ moment: 0, picture: first }, { moment: 1, picture: second }];
  const frames: FrameSet = { scene: 'S01', cuts: [{ cut: 'b1.1', beat: 'b1', seconds: 2, heard: '', shots, faces: [{ shot: 1, box: [600, 300, 700, 400] }, { shot: 0, box: [0, 0, 40, 40] }] }, { cut: 'b2.1', beat: 'b2', seconds: 2, heard: '', shots, faces: [] }] };
  const asked: { picture: string; at: number[] }[][] = [], desk = new WorkDesk('thử');
  const tile: Tool = { name: 'pictures.tile', version: 1, call: async ({ tiles }) => (asked.push(tiles), first) };
  const open = async (given: FrameSet) => {
    const running = new Runner({ store: new Store(':memory:'), tools: [tile], limits: {}, thinkerFor: () => desk }).run(review, { brief, frames: given });
    await new Promise(r => setImmediate(r));
    const { id } = desk.next()!;
    return { running, use: async (tool: string, input: unknown) => (({ failed, parts }) => ({ failed, text: wordsOf(parts) }))(await desk.use(id, tool, input)) };
  };
  const answers = [{ mustSee: 'b1.m1', verdict: 'seen', cut: 'b1.1', sees: 'thư trong tay' }, { mustSee: 'b2.m1', verdict: 'seen', cut: 'b2.1', sees: 'mặt nghiêm' }], fault = { cut: 'b1.1', weight: 'wrong', mend: 'scene', need: null, what: 'mất tay' };

  const { running, use } = await open(frames);
  assert.match((await use('submit', { answers, faults: [] })).text, /Chưa nộp được[^]*frames\.closer/);
  assert.match((await use('frames.closer', { spots: [{ cut: 'b9.1', second: 0, x: 0, y: 0 }] })).text, /Không có cut b9\.1/);
  const seen = await use('frames.closer', { spots: [{ cut: 'b2.1', second: 1.8, x: 1, y: 0.5 }] });
  assert.match(seen.text, /Các khuôn mặt, theo số trên ảnh: 1\. b1\.1 giây 0\.0; 2\. b1\.1 giây 2\.0\nNhững chỗ bạn hỏi, theo số trên ảnh: 1\. b2\.1 giây 2\.0\nCác cut xếp theo thứ tự, mỗi cut một khung giữa, theo số trên ảnh: 1\. b1\.1; 2\. b2\.1/);
  // A face with room around it, never past the edge of the frame.
  assert.deepEqual(asked.slice(-3), [[{ picture: first, at: [0, 0, 100, 100] }, { picture: second, at: [540, 240, 760, 460] }], [{ picture: second, at: [900, 170, 1280, 550] }], frames.cuts.map(() => ({ picture: first, at: [0, 0, 1280, 720] }))]);
  assert.match((await use('frames.closer', {})).text, /đã xem lại rồi/);
  assert.equal((await use('submit', { answers, faults: [] })).failed, false);
  assert.equal((await running).outputs.report.passed, true);

  // Nobody in the picture and nothing in doubt: there is nothing to look at again.
  const empty = { ...frames, cuts: frames.cuts.map(c => ({ ...c, faces: [] })) }, sure = await open(empty), unsure = await open(empty);
  assert.equal((await sure.use('submit', { answers, faults: [] })).failed, false);
  assert.match((await unsure.use('submit', { answers, faults: [fault] })).text, /frames\.closer/);
  unsure.running.catch(() => {});

  const weigh = (answers: object[], faults: object[]) => review.faults!({ brief, frames }, { report: { answers, faults } } as never);
  assert.deepEqual([weigh(answers, []), weigh(answers, [fault]), weigh([{ ...answers[0], verdict: 'unsure' }, { ...answers[1], verdict: 'not seen' }], [{ ...fault, weight: 'better' }])], [0, 100, 101], 'điều "nên có" không tính là lỗi');
});

test('a remark opens the cuts it is about and no others', () => {
  const cuts = [read('b1.1'), read('b1.2', { things: [] }), read('b2.1', { things: [] })], ids = (about: string | null, text: string) => [...meantBy([{ by: 'user', about, text }], cuts)].join();
  assert.deepEqual([
    ids('b1.2', 'Phải thấy "x" (b2.m1)'), ids('b1.m1', 'Trên hình là: tay không ở b2.1'), ids('b2', 'xấu'), ids(null, 'ở cut 1.2 bị tối'), ids(null, 'b1.10 tối'), ids(null, 'b2 tối'), ids('lan', 'thiếu tay'), ids(null, 'tối quá'),
  ], ['b1.2', 'b1.1,b1.2,b2.1', 'b2.1', 'b1.2', 'b1.1,b1.2', 'b2.1', 'b1.1', 'b1.1,b1.2,b2.1']);
});

test('a scene that comes back is judged where it changed and at the joins there; the rest still holds', async () => {
  const [a, b] = [role.pictures[0]!.picture, room.pictures[0]!.picture], beats = [1, 2, 3, 4].map(n => ({ ...scene.beats[0]!, id: `b${n}`, mustSee: [{ ...scene.beats[0]!.mustSee[0]!, id: `b${n}.m1` }] }));
  const brief: SceneBrief = { scene: { ...scene, beats }, who: { picture: a, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] }, absent: [] };
  const framesWith = (last: string): FrameSet => ({ scene: 'S01', cuts: beats.map(({ id }, i) => ({ cut: `${id}.1`, beat: id, seconds: 2, heard: '', shots: [{ moment: 0, picture: i === 3 ? last : a }], faces: [] })) });
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [{ name: 'pictures.tile', version: 1, call: async () => a }], limits: {}, thinkerFor: () => desk });
  const seen = (n: number) => ({ mustSee: `b${n}.m1`, verdict: 'seen', cut: `b${n}.1`, sees: `lần này ${n}` }), dim = (n: number, what = 'tối') => ({ cut: `b${n}.1`, weight: 'better', mend: 'scene', need: null, what });
  const judge = async (last: string, before: unknown, answers: object[], faults: object[] = []) => {
    const running = runner.run(review, { brief, frames: framesWith(last) }, before === undefined ? undefined : { notes: [], draft: before });
    running.catch(() => {});
    await new Promise(r => setImmediate(r));
    const work = desk.next()!;
    await desk.use(work.id, 'frames.closer', {});
    const reply = await desk.use(work.id, 'submit', { answers, faults });
    return { said: wordsOf(work.parts), refused: reply.failed ? wordsOf(reply.parts) : '', id: work.id, report: reply.failed ? undefined : (await running).outputs.report };
  };
  const first = (await judge(a, undefined, [1, 2, 3, 4].map(seen), [dim(1), dim(4)])).report!;
  const second = await judge(b, first, [seen(3), seen(4)]);
  assert.match(second.said, /Cut b1\.1: đã soát[^]*Cut b2\.1: đã soát[^]*Cut b3\.1, dài/);
  assert.deepEqual([second.report!.answers.map(x => x.mustSee), second.report!.faults.map(f => f.cut)], [['b1.m1', 'b2.m1', 'b3.m1', 'b4.m1'], ['b1.1']], 'lỗi ở cut đã sửa thì hết, lỗi ở cut chưa sửa thì còn');
  // A fault in a cut that stayed may be mended in the one it speaks of.
  const joined = await judge(b, { ...first, faults: [dim(1, 'khác với b4.1')] }, [seen(1), seen(3), seen(4)]);
  assert.equal(joined.refused, '');
  const stray = await judge(b, { ...first, faults: [] }, [seen(3), seen(4)], [dim(2)]);
  assert.match(stray.refused, /b2\.1 đã soát ở lần trước/);
  desk.giveUp(stray.id, 'thôi');
});
