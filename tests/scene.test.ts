// The blocks of one scene: packing, directing at the bench, and reviewing. A made-up cast, no model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, SentBack, Store, WorkDesk, type Part, type Tool } from '#core';
import { CutDraft, type CastingLock, type FrameSet, type SceneBrief, type SceneState } from '#contracts';
import { castSheetTool, castSpotsTool, framesDrawTool, framesSeenTool } from '#engine';
import type { SoundInfo } from '#assets';
import direct from '../blocks/scene.direct/block.ts';
import { framesOf } from '../blocks/scene.direct/bench.ts';
import { cutNumbered, named } from '../blocks/scene.direct/numbers.ts';
import { cardsOf, meantBy } from '../blocks/scene.direct/locks.ts';
import { framed, heardIn, notesOn, timed, wrongIn, wrongOverall } from '../blocks/scene.direct/rules.ts';
import packBlock from '../blocks/scene.pack/block.ts';
import review from '../blocks/scene.review/block.ts';
import { colorAt, cut, files, handed, pack, role, room, scene, timing } from './helpers/stage.ts';

const read = (id: string, more: object = {}): CutDraft => CutDraft.parse(cut(id, more));
const sounds: SoundInfo[] = [{ name: 'giấy', kind: 'hit', seconds: 1 }, { name: 'đêm', kind: 'music', seconds: 90 }];
const wrong = (more: object) => wrongIn(read('b1.1', more), pack, sounds).join(' | ');
const lan = cut('b1.1').things[0]!;

test('frames of a beat are handed out by share, to the last one', () => {
  const lengths = (...shares: number[]) => timed([...shares.map((share, i) => read(`b1.${i + 1}`, { share })), read('b2.1')], pack).map(c => c.frames);
  assert.deepEqual([lengths(1), lengths(1, 1, 1), lengths(1, 2), lengths(5, 1, 1)], [[60, 41], [20, 20, 20, 41], [20, 40, 41], [43, 8, 9, 41]]);
  const order = timed(['b2.1', 'b1.10', 'b1.9'].map(id => read(id)), pack).map(c => c.id);
  assert.deepEqual(order, ['b1.9', 'b1.10', 'b2.1']);
});

test('each cut knows which words are read over it', () => {
  // b1 is 2 seconds long and read in the first 1; with marks its last word waits until 0.9.
  const cuts = [read('b1.1'), read('b1.2'), read('b2.1')], told = (marks: [number, number][]) => [...heardIn(cuts, { ...pack, timing: { ...timing, beats: [{ ...timing.beats[0]!, seconds: 1.6, marks }, timing.beats[1]!] } }).values()];
  assert.deepEqual(told([]), ['Lan cầm phong', 'thư.', '"Ai bảo anh đến đây?" cô hỏi.']);
  assert.deepEqual(told([[0, 0], [4, 1.1], [8, 1.2], [14, 1.4]]), ['Lan', 'cầm phong thư.', '"Ai bảo anh đến đây?" cô hỏi.']);
  // A pause lies before the opening mark of a line, and the line is heard after it.
  const [first, second] = pack.scene.beats, [read1, read2] = timing.beats, paused = { ...pack, scene: { ...pack.scene, beats: [{ ...first!, quote: 'Lan nói: "Đợi."' }, second!] }, timing: { ...timing, beats: [{ ...read1!, before: 0, seconds: 1.6, marks: [[0, 0], [4, 0.2], [10, 1.02]] as [number, number][] }, read2!] } };
  assert.deepEqual([...heardIn(cuts, paused).values()].slice(0, 2), ['Lan nói:', '"Đợi."']);
});

test('objective problems of a cut are named, with what would do instead', () => {
  assert.equal(wrong({}), '');
  assert.match(wrong({ place: 'lan' }), /"lan" không phải nơi chốn.*Có: phong/);
  assert.match(wrong({ things: [{ ...lan, picture: 'ngồi' }] }), /không có hình "ngồi". Chọn lại số trong cast.look/);
  assert.match(wrong({ things: [{ ...lan, steps: [{ at: 0.5, until: 0.5, face: 'khóc' }] }] }), /không có mặt "khóc"/);
  assert.match(wrong({ things: [{ ...lan, what: 'kiem' }] }), /cảnh không có "kiem"/);
  assert.match(wrong({ things: [{ ...lan, on: 'thu' }] }), /không có "thu"/);
  assert.match(wrong({ things: [{ ...lan, on: 'b' }, { ...lan, name: 'b', on: 'lan' }] }), /vòng tròn/);
  assert.match(wrong({ effects: [{ name: 'aura' }] }), /aura phải đặt lên vật/);
  assert.match(wrong({ effects: [{ name: 'rain', over: 'things', names: ['lan'] }] }), /rain chỉ đặt lên cả khung/);
  assert.match(wrong({ sounds: [{ name: 'mưa' }] }), /không có âm thanh "mưa"/);
  assert.match(wrong({ sounds: [{ name: 'đêm' }] }), /đặt bằng plan.set_music/);
  assert.match(wrongOverall({ cuts: [read('b1.1')], marks: [], music: [{ name: 'giấy', from: 'b1.2', until: null, volume: 1 }] }, pack, sounds).join(), /b2 chưa có cut nào,"giấy" là tiếng động ngắn.*,nhạc "giấy": không có cut b1.2/);
});

test('a camera pointed past the edge of the place stops at the edge, and says so', () => {
  const { cut: kept, moved } = framed(read('b1.1', { camera: { from: { x: 300, y: 360, zoom: 2 }, to: { x: 1250, y: 700, zoom: 4 } } }));
  assert.deepEqual([kept.camera.from, kept.camera.to], [{ x: 320, y: 360, zoom: 2 }, { x: 1120, y: 630, zoom: 4 }]);
  assert.match(moved.join('|'), /from dời từ \(300, 360\) tới \(320, 360\).*\|camera.to/);
  assert.deepEqual(framed(kept).moved, []);
});

test('bubbles hold only words of the story, drawn noises and signs may hold any', () => {
  const says = (kind: string, text: string) => wrongIn(read('b2.1', { words: [{ kind, text, x: 640, y: 100 }] }), pack, []).length;
  assert.deepEqual([says('speech', 'AI BẢO ANH ĐẾN ĐÂY!'), says('whisper', '…đến đây'), says('speech', 'Ai cho anh vào?'), says('thought', 'Mình sợ'), says('sound', 'RẦM'), says('sign', 'Chín giờ tối')], [0, 0, 1, 1, 0, 0]);
});

test('what changed between cuts of one place is measured, not forbidden', () => {
  const left = read('b1.1', { things: [{ ...lan, steps: [{ at: 0, until: 1, x: 700 }] }] }), stays = read('b1.2', { things: [{ ...lan, x: 700 }] }), jumps = read('b1.2', { things: [{ ...lan, x: 200, face: null }] });
  assert.deepEqual(notesOn(stays, [left, stays], null, pack), []);
  assert.match(notesOn(jumps, [left, jumps], null, pack).join('|'), /không có mặt.*cuối b1.1 ở \(700, 600\) cỡ 400, đầu b1.2 ở \(200, 600\)/);
  const before: SceneState = { marks: [], places: [{ place: 'phong', scene: 'S00', things: [{ name: 'minh', what: 'minh', picture: 'đứng', face: null, x: 1, y: 1, size: 9, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] };
  assert.match(notesOn(left, [left], before, pack).join(), /"minh" có ở cuối cảnh trước nhưng không có ở b1.1/);
});

const fileOf = (name: string) => files.put(Buffer.from(name), 'mp3');
function studio() {
  const desk = new WorkDesk('thử'), shelf: Tool[] = [
    { name: 'sounds.list', version: 1, call: async () => sounds },
    { name: 'sounds.take', version: 1, call: async ({ name }) => fileOf(name) },
  ];
  const tile: Tool = { name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture };
  const runner = new Runner({ store: new Store(':memory:'), tools: [...shelf, tile, framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files)], limits: { render: 1 }, thinkerFor: () => desk });
  const open = async <T>(running: Promise<T>) => {
    running.catch(() => {});
    await new Promise(r => setImmediate(r));
    const work = desk.next()!, use = async (tool: string, input: unknown = {}) => {
      const { parts, failed } = await desk.use(work.id, tool, tool === 'plan.put_cut' ? handed(input as CutDraft) : input);
      return { failed, text: parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n'), pictures: parts.flatMap(p => ('picture' in p ? [p.picture] : [])) };
    };
    return { work, use, running };
  };
  return { runner, open };
}
const wordsOf = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');

test('the director writes cut by cut, sees each, and hands in what lies on the bench', async () => {
  const { runner, open } = studio(), { work, use, running } = await open(runner.run(direct, { pack, before: null }));
  assert.match(wordsOf(work.parts), /phải thấy \(vật\): phong thư trong tay Lan \[lan, thu, phong\]/);
  assert.match(wordsOf(work.parts), /Có mặt: LAN\n/);
  assert.match(wordsOf(work.parts), /Chuyện tới lúc này: Có người lạ tới tìm Lan\.\nKhông khí: căng\nTrong lòng từng người:\n- LAN: Đang giấu phong thư, sợ bị hỏi\./);
  assert.match(wordsOf(work.parts), /b2 · dài 1\.4 giây · LAN nói:\n.*\nMốc đọc, giây tính từ đầu beat: 0\.0 "Ai bảo anh đến đây\?" \| 0\.8 cô hỏi\./);

  assert.match((await use('submit')).text, /chưa có cut nào/);
  const first = await use('plan.put_cut', cut('b1.1', { things: [lan, { name: 'thu', what: 'thu', picture: 'thư', x: 480, y: 420, size: 90, on: 'lan' }], sounds: [{ name: 'giấy' }] }));
  assert.deepEqual([first.failed, first.pictures.length], [false, 1]);
  assert.match(first.text, /b1.1 \(2.0 giây\).*Chưa dựng: b2\.\nb1\.1 nghe đọc: Lan cầm phong thư\./);
  assert.match((await use('submit')).text, /b2 chưa có cut nào/);
  const cropped = await use('plan.put_cut', cut('b2.1', { words: [{ kind: 'speech', text: 'Ai bảo anh đến đây?', x: 30, y: 100 }] }));
  assert.ok(cropped.failed && /mép khung cắt mất chữ/.test(cropped.text));
  assert.match((await use('plan.put_cut', cut('b2.1'))).text, /"thu" có ở cuối b1.1 nhưng không có ở b2.1/);
  assert.deepEqual([(await use('plan.overview')).pictures.length, (await use('plan.view', { cut: 'b2.1', moment: 1, ruler: true })).pictures.length, (await use('cast.look', { need: 'lan', show: 'faces' })).text], [1, 1, '1 mặt, đánh số từ trái sang phải, trên xuống dưới, trên 1 ảnh.']);
  assert.ok((await use('plan.set_music', { music: [{ name: 'gì đó', from: 'b1.1' }] })).failed);
  await use('plan.set_music', { music: [{ name: 'đêm', from: 'b1.1' }] });
  await use('plan.put_cut', cut('b2.1', { share: 2 }));
  assert.match((await use('submit')).text, /Chưa nộp được[^]*chưa nhìn lại cả cảnh. Gọi plan.overview/);
  await use('plan.overview');
  assert.equal((await use('submit')).failed, false);

  const { outputs: { plan, frames, state } } = await running;
  assert.deepEqual([plan.cuts.map(c => [c.id, c.beat, c.frames]), plan.music[0]!.file, plan.cuts[0]!.sounds[0]!.file], [[['b1.1', 'b1', 60], ['b2.1', 'b2', 41]], fileOf('đêm'), fileOf('giấy')]);
  assert.equal(await colorAt(frames.cuts[0]!.shots[1]!.picture, 480, 420), 'thư');
  assert.deepEqual(state.places.map(p => [p.place, p.scene, p.things.map(t => t.name)]), [['phong', 'S01', ['lan']]]);
});

test('the director chooses by number, and is never told a name that says something else than the picture', async () => {
  const { runner, open } = studio(), before: SceneState = { marks: [], places: [{ place: 'phong', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: 'giơ tay', face: 'cười', x: 1, y: 1, size: 9, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] };
  const { work, use, running } = await open(runner.run(direct, { pack, before })), told: string[] = [wordsOf(work.parts)];
  running.catch(() => {});
  const full = cut('b1.1', { things: [{ ...lan, steps: [{ at: 0.4, until: 0.4, picture: 'giơ tay', face: null }] }] });
  for (const [tool, input] of [['cast.look', { need: 'lan', show: 'pictures' }], ['cast.look', { need: 'lan', show: 'faces' }], ['plan.put_cut', full], ['plan.view', { cut: 'b1.1', moment: 0 }]] as const) told.push((await use(tool, input)).text);
  assert.doesNotMatch(told.join('\n'), /đứng|giơ tay|cười/);
  assert.match(told[0]!, /Dáng: số 1–2\nMặt: chỉ có số 1/);
  assert.match(told[0]!, /Bố trí cuối ở phong[^]*"picture":2,"face":1/);
  assert.deepEqual((({ id, placePicture, things: [t] }) => [id, placePicture, t.picture, t.face, t.steps[0].picture, t.steps[0].face])(JSON.parse(told.at(-1)!)), ['b1.1', 1, 1, 1, 2, null]);

  const asked = CutDraft.parse(full), numbers = cutNumbered(asked, pack.cast);
  assert.deepEqual(named(numbers, pack.cast), { cut: asked, wrong: [] });
  const [first] = numbers.things;
  assert.deepEqual(named({ ...numbers, placePicture: 2, things: [{ ...first!, picture: 3, face: 9 }, { ...first!, name: 'thu', what: 'thu', picture: 1, face: 1, steps: [] }] }, pack.cast).wrong, [
    'placePicture: không có hình số 2. Có từ 1 đến 1, xem bằng cast.look',
    '"lan": không có hình số 3. Có từ 1 đến 2, xem bằng cast.look',
    '"lan": không có mặt số 9. Có từ 1 đến 1, xem bằng cast.look',
    '"thu": không có mặt số 1. Mặt đã vẽ liền vào hình: để face là null',
  ].sort((a, b) => Number(b.startsWith('"')) - Number(a.startsWith('"'))));
});

test('what comes and goes between start, middle and end is drawn too, and what never comes into view is said', async () => {
  const { runner, open } = studio(), { use, running } = await open(runner.run(direct, { pack, before: null }));
  const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 900, y: 300, size: 200, opacity: 0, steps: [{ at: 0.1, until: 0.1, opacity: 1 }, { at: 0.3, until: 0.3, opacity: 0 }] };
  assert.equal((await use('plan.put_cut', cut('b1.1', { things: [lan, thu] }))).pictures.length, 2, 'bốn lúc một ảnh, ảnh có thước để riêng');
  await use('plan.put_cut', cut('b2.1'));
  assert.doesNotMatch((await use('plan.overview')).text, /thiếu/);
  await use('submit');
  const { outputs: { frames, state } } = await running, [first] = frames.cuts;
  assert.deepEqual(first!.shots.map(s => s.moment), [0, 0.2, 0.5, 1]);
  const dark = await framesOf(runner, { cuts: [cut('b1.1', { enter: 'black' }), cut('b2.1')].map(c => CutDraft.parse(c)), marks: [] }, pack);
  assert.deepEqual(dark.cuts[0]!.shots.map(s => Math.round(s.moment * 59)), [20, 30, 59], 'giờ ghi trên khung là giờ thật của khung');
  assert.deepEqual(await Promise.all(first!.shots.map(s => colorAt(s.picture, 900, 300))), ['phòng', 'thư', 'phòng', 'phòng']);
  assert.deepEqual(state.places[0]!.things.map(t => t.name), ['lan'], 'thứ đã mờ hết thì không còn ở đó');

  const again = await open(runner.run(direct, { pack, before: { marks: [], places: [] } }));
  await again.use('plan.put_cut', cut('b1.1', { things: [lan, { ...thu, steps: [], opacity: 1, x: 1500 }], caption: false }));
  assert.match((await again.use('plan.overview')).text, /b1\.m1 \(phong thư trong tay Lan\): "thu" không lọt vào khung hình lúc nào trong b1/);
  assert.match((await again.use('plan.put_cut', cut('b1.1', { caption: false }))).text, /phụ đề tắt mà không có bong bóng nào, nên người xem không đọc được: "Lan cầm phong thư\."/);
});

test('work sent back lies on the bench again, and an asset that cannot do sends the job to casting', async () => {
  const { runner, open } = studio(), first = await open(runner.run(direct, { pack, before: null }));
  for (const id of ['b1.1', 'b2.1']) await first.use('plan.put_cut', cut(id));
  await first.use('plan.overview');
  await first.use('submit');
  const { draft } = await first.running;
  const again = await open(runner.run(direct, { pack, before: null }, { notes: [{ by: 'user', about: 'b2.1', text: 'Cho Lan sang phải' }], draft }));
  assert.match(wordsOf(again.work.parts), /\[b2.1\] Cho Lan sang phải[^]*nằm sẵn trên bàn/);
  await again.use('plan.put_cut', cut('b2.1', { things: [{ ...lan, x: 900 }] }));
  await again.use('plan.overview');
  await again.use('submit');
  assert.deepEqual((await again.running).outputs.plan.cuts.map(c => c.things[0]!.x), [400, 900]);

  const third = await open(runner.run(direct, { pack, before: { marks: [], places: [] } }));
  await assert.rejects(third.use('cast.refuse', { need: 'lan', why: 'không có dáng ngồi' }));
  await assert.rejects(third.running, (e: unknown) => e instanceof SentBack && e.to === 'asset' && e.notes[0]!.about === 'lan');
});

test('the director looks and mends three times, and then hands in what lies there', async () => {
  const { runner, open } = studio(), { use, running } = await open(runner.run(direct, { pack, before: null }));
  const put = (id: string, x: number) => use('plan.put_cut', cut(id, { things: [{ ...lan, x }] }));
  // Looking again at what did not change is no new round.
  await put('b1.1', 400);
  const seen = [(await use('plan.overview')).text, (await use('plan.overview')).text];
  for (const x of [410, 420, 430]) {
    assert.equal((await put('b1.1', x)).failed, false);
    seen.push((await use('plan.overview')).text);
  }
  assert.deepEqual(seen.map(t => /Còn (\d) vòng sửa/.exec(t)?.[1] ?? 'hết'), ['3', '3', '2', '1', 'hết']);
  // It cannot be handed in with a beat missing, so that may still be mended. Nothing else.
  assert.equal((await put('b2.1', 400)).failed, false);
  assert.match((await put('b1.1', 440)).text, /Đã hết 3 vòng sửa\. Gọi submit/);
  assert.match((await use('plan.drop_cut', { id: 'b1.1' })).text, /Đã hết 3 vòng sửa/);
  assert.match((await use('submit')).text, /chưa nhìn lại cả cảnh/);
  await use('plan.overview');
  await use('submit');
  assert.deepEqual((await running).outputs.plan.cuts.map(c => c.things[0]!.x), [430, 400]);
});

const casting = (answer: CastingLock['gaps'][number]['lost'][number]['answer'], more: Partial<CastingLock> = {}): CastingLock => ({
  choices: [...pack.cast.map(c => ({ need: c.need, asset: c.need.id === 'thu' ? null : c.asset, why: 'x', mend: null, before: null, passed: [] }))],
  gaps: [{ need: 'thu', lost: [{ mustSee: 'b1.m1', scene: 'S01', what: 'phong thư', answer }] }], nowhere: [], remarks: [], ...more,
});

test('a scene is packed with what the user said about its gaps, and not at all while a gap is open', async () => {
  const { runner } = studio(), sight = async (lock: CastingLock) => (await runner.run(packBlock, { scene, casting: lock, timing })).outputs.pack;
  await assert.rejects(sight(casting(null)), /b1.m1 thiếu thu/);
  const nice = await sight(casting({ level: 'nice' })), other = await sight(casting({ instead: 'Lan nhìn ra cửa' }));
  assert.deepEqual([nice.scene.beats[0]!.mustSee[0]!.level, nice.scene.beats[0]!.mustSee[0]!.uses, nice.absent], ['nice', ['lan', 'phong'], [{ need: 'thu', name: 'THU' }]]);
  assert.deepEqual([other.scene.beats[0]!.mustSee[0]!.what, other.scene.beats[0]!.mustSee[0]!.level], ['Lan nhìn ra cửa', 'must']);
  // The sight lacks two things, each asked about by itself. Whichever is answered first, what is to be seen instead stays.
  const two = (...answers: CastingLock['gaps'][number]['lost'][number]['answer'][]) => {
    const lock = casting(null), gap = lock.gaps[0]!;
    return sight({ ...lock, choices: lock.choices.map(c => (c.need.id === 'lan' ? { ...c, asset: null } : c)), gaps: ['lan', 'thu'].map((need, i) => ({ need, lost: gap.lost.map(l => ({ ...l, answer: answers[i]! })) })) });
  };
  for (const [answers, want] of [[[{ instead: 'Cửa mở' }, { level: 'nice' }], ['must', 'Cửa mở']], [[{ level: 'nice' }, { instead: 'Bàn trống' }], ['must', 'Bàn trống']], [[{ instead: 'Cửa mở' }, { instead: 'Bàn trống' }], ['must', 'Cửa mở; Bàn trống']]] as const) {
    const { mustSee: [m] } = (await two(...answers)).scene.beats[0]!;
    assert.deepEqual([m!.level, m!.what, m!.uses], [...want, ['phong']]);
  }
  await assert.rejects(runner.run(packBlock, { scene, casting: casting({ level: 'nice' }), timing: { ...timing, beats: timing.beats.slice(1) } }), /Lời đọc là của S01 \(b2\)/);
  const homeless = casting({ level: 'nice' });
  await assert.rejects(sight({ ...homeless, choices: homeless.choices.map(c => (c.need.id === 'phong' ? { ...c, asset: null } : c)) }), /chưa có nơi chốn nào/);
  const { brief } = (await runner.run(packBlock, { scene, casting: casting({ level: 'nice' }), timing })).outputs;
  assert.deepEqual(brief.who.names.map(n => n.need), ['lan', 'phong']);
});

test('the reviewer sees frames and the story only; code decides whether the scene passes', async () => {
  const picture = role.pictures[0]!.picture, brief: SceneBrief = { scene, who: { picture, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] } };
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
  const [first, second] = [role.pictures[0]!.picture, room.pictures[0]!.picture], brief: SceneBrief = { scene, who: { picture: first, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] } };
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

test('the director marks a spot once, and whatever is held there is in the hand in every pose and in the next scene', async () => {
  const { runner, open } = studio(), first = await open(runner.run(direct, { pack, before: null }));
  const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 0, y: 0, size: 100, on: 'lan', spot: 'tay' }, raises = { ...lan, steps: [{ at: 0.5, until: 0.5, picture: 'giơ tay' }] };
  const refused = await first.use('plan.put_cut', cut('b1.1', { things: [raises, thu] }));
  assert.ok(refused.failed && /"thu" ở chỗ "tay", mà hình số 1, 2 của "lan" chưa đánh dấu chỗ đó/.test(refused.text), refused.text);
  const looked = await first.use('cast.mark', { need: 'lan', picture: 1 });
  assert.deepEqual([looked.failed, looked.pictures.length, looked.text], [false, 1, 'Hình số 1 của "lan": chưa đánh dấu chỗ nào.']);
  assert.match((await first.use('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', x: 600, y: 200 }] })).text, /"tay" \(600, 200\) nằm ngoài hình. Hình này từ \(100, 100\) tới \(200, 300\)/);
  await first.use('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', x: 190, y: 190 }] });
  assert.equal((await first.use('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', x: 200, y: 200 }] })).text, 'Hình số 1 của "lan": tay (200, 200) hướng 0.', 'ghi lại thì thay chỗ cũ');
  await first.use('cast.mark', { need: 'lan', picture: 2, spots: [{ spot: 'tay', x: 260, y: 120, tilt: 90 }] });
  assert.equal((await first.use('plan.put_cut', cut('b1.1', { things: [raises, thu] }))).failed, false);
  await first.use('plan.put_cut', cut('b2.1', { things: [{ ...lan, picture: 'giơ tay' }, thu] }));
  await first.use('plan.overview');
  await first.use('cast.mark', { need: 'lan', picture: 2, spots: [{ spot: 'tay', x: 250, y: 120, tilt: 90 }] });
  assert.match((await first.use('submit')).text, /chưa nhìn lại cả cảnh/, 'dời chỗ gắn là đổi hình');
  await first.use('plan.overview');
  await first.use('submit');
  const { outputs: { plan, frames, state } } = await first.running;
  assert.deepEqual([plan.marks.map(m => [m.what, m.picture, m.spot, m.x]), state.marks.length], [[['lan', 'đứng', 'tay', 200], ['lan', 'giơ tay', 'tay', 250]], 2]);
  assert.deepEqual([await colorAt(frames.cuts[0]!.shots[0]!.picture, 500, 400), await colorAt(frames.cuts[0]!.shots.at(-1)!.picture, 600, 240)], ['thư', 'thư']);
  assert.deepEqual(state.places[0]!.things.map(t => [t.name, t.on, t.spot]), [['lan', null, null], ['thu', 'lan', 'tay']]);

  const next = await open(runner.run(direct, { pack, before: state }));
  assert.match(wordsOf(next.work.parts), /Chỗ gắn đã đánh dấu từ cảnh trước[^]*- lan hình số 1: tay\n- lan hình số 2: tay/);
  assert.equal((await next.use('plan.put_cut', cut('b1.1', { things: [lan, thu] }))).failed, false);
  next.running.catch(() => {});
});

test('a remark opens the cuts it is about and no others', () => {
  const cuts = [read('b1.1'), read('b1.2', { things: [] }), read('b2.1', { things: [] })], ids = (about: string | null, text: string) => [...meantBy([{ by: 'user', about, text }], cuts)].join();
  assert.deepEqual([
    ids('b1.2', 'Phải thấy "x" (b2.m1)'), ids('b1.m1', 'Trên hình là: tay không ở b2.1'), ids('b2', 'xấu'), ids(null, 'ở cut 1.2 bị tối'), ids(null, 'b1.10 tối'), ids(null, 'b2 tối'), ids('lan', 'thiếu tay'), ids(null, 'tối quá'),
  ], ['b1.2', 'b1.1,b1.2,b2.1', 'b2.1', 'b1.2', 'b1.1,b1.2', 'b2.1', 'b1.1', 'b1.1,b1.2,b2.1']);
});

test('only what was remarked on may be changed; another cut takes a reason', async () => {
  const { runner, open } = studio(), draft = { cuts: [read('b1.1'), read('b2.1')], marks: [], music: [], cast: cardsOf(pack.cast) };
  const { work, use, running } = await open(runner.run(direct, { pack, before: null }, { notes: [{ by: 'reviewer', about: 'b2.1', text: 'tối' }], draft }));
  assert.match(wordsOf(work.parts), /Cut đang mở: b2\.1\. Đang khóa: b1\.1\./);
  for (const [tool, input] of [['plan.put_cut', cut('b1.1', { caption: false })], ['plan.drop_cut', { id: 'b1.1' }], ['plan.put_cut', cut('b1.2')]] as const) assert.match((await use(tool, input)).text, /đang khóa/);
  assert.equal((await use('plan.put_cut', cut('b2.1', { caption: false }))).failed, false);
  await use('plan.open', { id: 'b1.1', why: 'để khớp chỗ đứng' });
  assert.equal((await use('plan.put_cut', cut('b1.1', { caption: false }))).failed, false);
  running.catch(() => {});
});

test('when a role is played by another, the staging stays and only its looks are chosen again', async () => {
  const { runner, open } = studio(), old = read('b1.1', { camera: { from: { x: 700, y: 300, zoom: 1.5 } }, things: [{ ...lan, picture: 'dáng cũ', face: 'mặt cũ', steps: [{ at: 0.5, until: 0.7, x: 500, picture: 'dáng khác' }] }] }), other = read('b2.1', { things: [] });
  const draft = { cuts: [old, other], marks: [{ what: 'lan', picture: 'dáng cũ', spot: 'tay', x: 1, y: 1, tilt: 0 }], music: [], cast: { ...cardsOf(pack.cast), lan: `psd_${'9'.repeat(20)}` } };
  const { work, use, running } = await open(runner.run(direct, { pack, before: null }, { notes: [], draft }));
  assert.match(wordsOf(work.parts), /Đã thay tranh: lan\.[^]*Cut đang mở: b1\.1\. Đang khóa: b2\.1\./);
  const seen = await use('plan.view', { cut: 'b1.1', moment: 0.5 });
  assert.match(seen.text, /"zoom":1\.5[^]*Số 0 là hình hay mặt của tranh cũ/);
  assert.match((await use('submit')).text, /b1\.1/);
  assert.match((await use('plan.overview')).text, /b1\.1 còn dùng hình của tranh cũ/);
  assert.equal((await use('plan.put_cut', { ...old, things: [{ ...old.things[0]!, picture: 'đứng', face: 'cười', steps: [{ ...old.things[0]!.steps[0]!, picture: 'giơ tay' }] }] })).failed, false);
  await use('plan.overview');
  await use('submit');
  const { plan } = (await running).outputs, [first] = plan.cuts;
  assert.deepEqual([first!.camera.from.zoom, first!.things[0]!.steps[0]!.x, first!.things[0]!.picture, plan.marks.length], [1.5, 500, 'đứng', 0]);
});

test('a director reads what faces show, by their numbers', async () => {
  const word = { moods: ['vui' as const], shows: 'mắt cong, cười hở răng' }, known = { ...pack, cast: pack.cast.map(c => (c.need.id === 'lan' ? { ...c, asset: { ...c.asset, faces: c.asset.faces.map(f => ({ ...f, word })) } } : c)) };
  const { runner, open } = studio(), { use, running } = await open(runner.run(direct, { pack: known, before: null }));
  assert.match((await use('cast.look', { need: 'lan', show: 'faces' })).text, /1\. vui \(mắt cong, cười hở răng\)/);
  assert.match((await use('plan.put_cut', cut('b1.1'))).text, /"lan" mặt số 1: vui/);
  running.catch(() => {});
});

test('a scene that comes back is judged where it changed and at the joins there; the rest still holds', async () => {
  const [a, b] = [role.pictures[0]!.picture, room.pictures[0]!.picture], beats = [1, 2, 3, 4].map(n => ({ ...scene.beats[0]!, id: `b${n}`, mustSee: [{ ...scene.beats[0]!.mustSee[0]!, id: `b${n}.m1` }] }));
  const brief: SceneBrief = { scene: { ...scene, beats }, who: { picture: a, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] } };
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
