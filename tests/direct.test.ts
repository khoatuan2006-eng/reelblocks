// The director at its bench: it says what is there and what happens, points cameras, and sees all of it. A made-up cast, no model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, SentBack, Store, WorkDesk, type Part, type Tool } from '#core';
import type { SoundInfo } from '#assets';
import type { SceneState } from '#contracts';
import { castGripsTool, castSheetTool, castSpotsTool, framesDrawTool, framesSeenTool } from '#engine';
import { changed, CutSketch, named, SketchByNumber, sketchOf } from '#sketch';
import { HandBook, handsMarkTool, handsReadTool } from '#knowledge';
import direct from '../blocks/scene.direct/block.ts';
import sceneHands from '../blocks/scene.hands/block.ts';
import { fewOf } from '../blocks/scene.direct/faces.ts';
import { cardsOf } from '../blocks/scene.direct/locks.ts';
import { wrongIn, type Draft } from '../blocks/scene.direct/rules.ts';
import { colorAt, files, lanHere, pack, role, room, stage, view } from './helpers/stage.ts';

const handTools = (book = new HandBook(':memory:')) => [handsReadTool(book), handsMarkTool(book)];

const sounds: SoundInfo[] = [{ name: 'giấy', kind: 'hit', seconds: 1 }, { name: 'đêm', kind: 'music', seconds: 90 }];
const letter = { name: 'thu', what: 'thu', picture: 1, x: 480, y: 420, size: 90, on: 'lan' };
const told = (more: object = {}) => SketchByNumber.parse({ stages: [stage()], cuts: [view('b1.1'), view('b2.1')], ...more });
const draftOf = (more: object = {}): Draft => {
  const { sketch, wrong } = named(told(more), pack.cast);
  assert.deepEqual(wrong, []);
  return { ...sketchOf(sketch), cast: cardsOf(pack.cast) };
};
const wrong = (more: object) => { const { sketch, wrong } = named(told(more), pack.cast); return [...wrong, ...wrongIn(sketch, pack, sounds)].join(' | '); };

const fileOf = (name: string) => files.put(Buffer.from(name), 'mp3');
function studio(book = new HandBook(':memory:')) {
  const desk = new WorkDesk('thử'), tools: Tool[] = [
    { name: 'sounds.list', version: 1, call: async () => sounds },
    { name: 'sounds.take', version: 1, call: async ({ name }) => fileOf(name) },
    framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), castGripsTool(files), ...handTools(book),
  ];
  const runner = new Runner({ store: new Store(':memory:'), tools, limits: { render: 1, look: 1 }, thinkerFor: () => desk });
  return async (before: SceneState | null = null, redo?: { notes: { by: 'user'; about: string | null; text: string }[]; draft: unknown }, given = pack) => {
    const running = runner.run(direct, { pack: given, before }, redo);
    running.catch(() => {});
    await new Promise(r => setImmediate(r));
    const work = desk.next()!, use = async (tool: string, input: unknown = {}) => {
      const { parts, failed } = await desk.use(work.id, tool, input);
      return { failed, text: wordsOf(parts), pictures: parts.flatMap(p => ('picture' in p ? [p.picture] : [])) };
    };
    const ok = async (tool: string, input: unknown = {}) => { const reply = await use(tool, input); assert.equal(reply.failed, false, reply.text); return reply; };
    const no = async (tool: string, input: unknown, why: RegExp) => { const { failed, text } = await use(tool, input); assert.ok(failed, `${tool} phải bị từ chối: ${text}`); assert.match(text, why); };
    return { said: wordsOf(work.parts), use, ok, no, running, handIn: async () => { await ok('plan.overview'); await ok('submit'); return running; } };
  };
}
const wordsOf = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');

test('objective problems are named, with what would do instead', () => {
  assert.equal(wrong({}), '');
  assert.match(wrong({ stages: [stage(), { ...stage([]), place: 'lan' }] }), /"lan" không phải nơi chốn.*Có: phong/);
  assert.match(wrong({ stages: [stage([{ ...lanHere, picture: 9 }])] }), /"lan": không có hình số 9\. Có từ 1 đến 2, xem bằng cast\.look/);
  assert.match(wrong({ actions: [{ id: 'khoc', who: 'lan', start: { beat: 'b1' }, face: 9 }] }), /hành động khoc: không có mặt số 9/);
  assert.match(wrong({ stages: [stage([lanHere, { ...letter, face: 1 }])] }), /"thu": không có mặt số 1\. Mặt đã vẽ liền vào hình/);
  assert.match(wrong({ stages: [stage([{ ...lanHere, what: 'kiem' }])] }), /cảnh không có "kiem"/);
  assert.match(wrong({ stages: [stage([{ ...lanHere, on: 'thu' }])] }), /không có "thu"/);
  assert.match(wrong({ stages: [stage([{ ...lanHere, on: 'b' }, { ...lanHere, name: 'b', on: 'lan' }])] }), /vòng tròn/);
  assert.match(wrong({ cuts: [view('b1.1', { effects: [{ name: 'aura' }] }), view('b2.1')] }), /b1\.1: hiệu ứng aura phải đặt lên vật/);
  assert.match(wrong({ effects: [{ name: 'rain', over: 'things', names: ['lan'], start: { beat: 'b1' }, lasts: 1 }] }), /rain chỉ đặt lên cả khung/);
  assert.match(wrong({ sounds: [{ name: 'mưa', start: { beat: 'b1' } }] }), /không có âm thanh "mưa"/);
  assert.match(wrong({ sounds: [{ name: 'đêm', start: { beat: 'b1' } }] }), /đặt vào music/);
  assert.match(wrong({ cuts: [view('b1.1')], music: [{ name: 'giấy', from: 'b1.2' }] }), /b2 chưa có cut nào.*"giấy" là tiếng động ngắn.*nhạc "giấy": không có cut b1.2/);
});

test('only noises and signs are written, what is read shows by itself', () => {
  const kinds = ['speech', 'sound', 'sign'].map(kind => CutSketch.safeParse(view('b2.1', { words: [{ kind, text: 'RẦM', x: 640, y: 100 }] })).success);
  assert.deepEqual(kinds, [false, true, true]);
});

test('a small change names its way, and what cannot be made is said', () => {
  const before = told({ stages: [stage([lanHere, letter])], actions: [{ id: 'di', who: 'lan', start: { beat: 'b1' }, lasts: 1, x: 700 }], cuts: [view('b1.1'), view('b2.1', { camera: { from: { on: ['lan'], shot: 'full' } } })] });
  const say = (...changes: object[]) => changed(before, changes as never), refuses = (change: object) => say(change).wrong.join();
  const { sketch, wrong } = say({ at: 'stages.phong.things.thu.y', by: -12 }, { at: 'actions.di.x', to: 820 }, { at: 'actions.di.y', to: 610 }, { at: 'cuts.b2.1.camera.from.shot', to: 'close' }, { at: 'cuts.b2.1.camera.to', to: { on: ['lan'], shot: 'detail' } });
  assert.deepEqual(wrong, []);
  assert.deepEqual([sketch.stages[0]!.things[1]!.y, sketch.actions[0]!.x, sketch.actions[0]!.y, (sketch.cuts[1]!.camera.from as { shot: string }).shot, (sketch.cuts[1]!.camera.to as { shot: string }).shot], [408, 820, 610, 'close', 'detail']);
  assert.deepEqual(sketch.cuts[0], before.cuts[0]);
  assert.match(refuses({ at: 'stages.phong.things.minh.y', to: 1 }), /không có "stages\.phong\.things\.minh\.y"\. Có: lan, thu/);
  assert.match(refuses({ at: 'stages.phong.things.lan.why', to: 1 }), /không có "stages\.phong\.things\.lan\.why"/);
  assert.match(refuses({ at: 'cuts.b1.1.enter', by: 1 }), /"by" chỉ cộng vào một con số/);
  assert.match(refuses({ at: 'cuts.b2.1.camera.from.shot', to: 'xa' }), /cuts\.1\.camera\.from\.shot/, 'nói đúng chỗ sai, không chỉ "Invalid input"');
});

test('the director sets a stage, tells what happens, points cameras, sees all of it and hands in', async () => {
  const { said, use, ok, no, handIn } = await studio()();
  assert.match(said, /phải thấy \(vật\): phong thư trong tay Lan \[lan, thu, phong\][^]*b2 · dài 1\.4 giây · LAN nói/);
  assert.match((await use('submit')).text, /chưa có cut nào/);
  await no('cut.put', { cuts: [view('b1.1')] }, /chưa bày sân khấu "phong"/);
  assert.equal((await ok('stage.put', stage([lanHere, letter]))).pictures.length, 1);
  // From afar, at six times, though no camera is there yet.
  const walks = await ok('action.put', { actions: [{ id: 'di', who: 'lan', start: { beat: 'b1', word: 'phong thư' }, lasts: 1, how: 'walk', x: 700 }] });
  assert.equal(walks.pictures.length, 1);
  assert.match(walks.text, /1\. di, b1 giây 0\.4;.*6\. di, b1 giây 1\.4/);
  assert.match(walks.text, /Sân khấu phong lúc b1 giây 1\.4:\n- lan: hình 1, mặt 1, \(700, 600\), cỡ 400\n- thu: hình 1, \(780, 420\) dính vào lan/);

  const first = await ok('cut.put', { cuts: [view('b1.1')] });
  assert.match(first.text, /b1.1 \(2.0 giây\).*Chưa có cut: b2\.\nb1\.1: 2\.0 giây, máy không đi, phóng 1 lần\. Nghe đọc: Lan cầm phong thư\./);
  assert.match((await use('submit')).text, /b2 chưa có cut nào/);
  await no('cut.put', { cuts: [view('b2.1', { words: [{ kind: 'sign', text: 'Chín giờ tối', x: 30, y: 100 }] })] }, /mép khung cắt mất chữ/);
  await ok('cut.put', { cuts: [view('b2.1')] });
  await no('plan.set_sounds', { music: [{ name: 'gì đó', from: 'b1.1' }] }, /không có âm thanh/);
  await ok('plan.set_sounds', { music: [{ name: 'đêm', from: 'b1.1' }], sounds: [{ name: 'giấy', start: { after: 'di' } }] });
  assert.match((await use('submit')).text, /chưa nhìn lại cả cảnh. Gọi plan.overview/);

  const { outputs: { plan, frames, state } } = await handIn();
  assert.deepEqual([plan.cuts.map(c => [c.id, c.beat, c.frames]), plan.music[0]!.file, plan.cuts[0]!.sounds[0]!.file], [[['b1.1', 'b1', 60], ['b2.1', 'b2', 41]], fileOf('đêm'), fileOf('giấy')]);
  assert.deepEqual([await colorAt(frames.cuts[0]!.shots[0]!.picture, 480, 420), await colorAt(frames.cuts[1]!.shots[0]!.picture, 780, 420)], ['thư', 'thư'], 'chỗ mới còn nguyên ở cut sau');
  assert.deepEqual(state.places.map(p => [p.place, p.scene, p.things.map(t => [t.name, t.x])]), [['phong', 'S01', [['lan', 700], ['thu', 780]]]]);
});

test('the director chooses by number, and is never told a name that says something else than the picture', async () => {
  const before: SceneState = { marks: [], places: [{ place: 'phong', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: 'giơ tay', face: 'cười', x: 1, y: 1, size: 9, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] };
  const { said, ok, no } = await studio()(before), heard = [said];
  for (const [tool, input] of [
    ['cast.look', { need: 'lan', show: 'pictures' }], ['cast.look', { need: 'lan', show: 'faces' }], ['stage.put', stage()],
    ['action.put', { actions: [{ id: 'gio', who: 'lan', start: { beat: 'b1' }, picture: 2, face: null }] }], ['cut.put', { cuts: [view('b1.1')] }], ['plan.view', { cut: 'b1.1', moment: 1 }], ['plan.read', {}],
  ] as const) heard.push((await ok(tool, input)).text);
  assert.doesNotMatch(heard.join('\n'), /đứng|giơ tay|cười/);
  assert.match(said, /Dáng: số 1–2\nMặt: chỉ có số 1[^]*Bố trí cuối tập trước ở phong[^]*"picture":2,"face":1/);
  // Whoever is not in this scene has no picture here, so there is no number to tell.
  const crowd = { ...before, places: [{ ...before.places[0]!, things: [...before.places[0]!.things, { ...before.places[0]!.things[0]!, name: 'minh', what: 'minh' }] }] };
  assert.doesNotMatch((await studio()(crowd)).said, /minh/);
  assert.match((await studio()({ ...before, places: [{ ...before.places[0]!, scene: 'S01' }] })).said, /Bố trí cuối ở phong \(cảnh S01\), hãy bắt đầu từ đây:/);
  assert.match(heard.at(-1)!, /Hành động: \{.*"id":"gio","who":"lan",.*"picture":2,"face":null,"start":\{"beat":"b1"\}\}/);
  await no('stage.put', stage([{ ...lanHere, picture: 3 }]), /"lan": không có hình số 3/);
});

test('what is refused leaves the table as it was, and what others stand on cannot be pulled away', async () => {
  const { ok, no } = await studio()();
  await ok('stage.put', stage([lanHere, letter]));
  await ok('action.put', { actions: [{ id: 'mat', who: 'thu', start: { beat: 'b1' }, opacity: 0 }] });
  await ok('cut.put', { cuts: [view('b1.1'), view('b2.1')] });
  const was = (await ok('plan.read')).text;
  await no('stage.put', stage([lanHere]), /hành động mat: sân khấu không có "thu"/);
  await no('plan.change', { changes: [{ at: 'stages.phong.things.lan.x', to: 500 }, { at: 'cuts.b2.1.place', to: 'bep' }] }, /b2\.1: chưa bày sân khấu "bep"/);
  await no('plan.drop', { cuts: ['b3.1'] }, /không có b3\.1/);
  assert.equal((await ok('plan.read')).text, was);
  // One change on the stage shows in every cut that sees it.
  const moved = await ok('plan.change', { changes: [{ at: 'stages.phong.things.lan.x', to: 500 }] });
  assert.match(moved.text, /Cut khác cũng đổi hình: b1\.1, b2\.1/);
  assert.equal(moved.pictures.length, 1);
});

test('only what was remarked on may be changed, however the change is made', async () => {
  const draft = draftOf({ actions: [{ id: 'di', who: 'lan', start: { beat: 'b2' }, lasts: 0.5, x: 700 }] }), notes = [{ by: 'user' as const, about: 'b2.1', text: 'Lan đi xa quá' }];
  const { said, ok, no, handIn } = await studio()(null, { notes, draft });
  assert.match(said, /\[b2.1\] Lan đi xa quá[^]*nằm sẵn trên bàn[^]*Cut đang mở: b2\.1\. Đang khóa: b1\.1\./);
  await no('plan.change', { changes: [{ at: 'stages.phong.things.lan.x', to: 500 }] }, /b1\.1 cũng đổi.*đang khóa/);
  await no('cut.put', { cuts: [view('b1.2', { start: { word: 'thư' } })] }, /đang khóa/);
  await no('plan.drop', { cuts: ['b1.1'] }, /đang khóa/);
  await ok('plan.change', { changes: [{ at: 'actions.di.x', to: 600 }] });
  await ok('plan.open', { cuts: ['b1.1'], why: 'để thấy lời' });
  await ok('plan.change', { changes: [{ at: 'cuts.b1.1.enter', to: 'black' }] });
  const { plan } = (await handIn()).outputs;
  assert.deepEqual([plan.cuts[0]!.enter, plan.cuts[1]!.things[0]!.steps[0]!.x], ['black', 600]);
});

test('an asset that cannot do sends the job to casting', async () => {
  const { use, running } = await studio()();
  await assert.rejects(use('cast.refuse', { need: 'lan', why: 'không có dáng ngồi' }));
  await assert.rejects(running, (e: unknown) => e instanceof SentBack && e.to === 'asset' && e.notes[0]!.about === 'lan');
});

test('the director looks and mends three times, and then hands in what lies there', async () => {
  const { use, ok, no, handIn } = await studio()(), move = (x: number) => ({ changes: [{ at: 'stages.phong.things.lan.x', to: x }] });
  await ok('stage.put', stage());
  await ok('cut.put', { cuts: [view('b1.1')] });
  // Looking again at what did not change is no new round.
  const seen = [(await use('plan.overview')).text, (await use('plan.overview')).text];
  for (const x of [410, 420, 430]) await ok('plan.change', move(x)), seen.push((await use('plan.overview')).text);
  assert.deepEqual(seen.map(t => /Còn (\d) vòng sửa/.exec(t)?.[1] ?? 'hết'), ['3', '3', '2', '1', 'hết']);
  // It cannot be handed in with a beat missing, so that may still be mended. Nothing else.
  await ok('cut.put', { cuts: [view('b2.1')] });
  await no('plan.change', move(440), /Đã hết 3 vòng sửa\. Gọi submit/);
  assert.deepEqual((await handIn()).outputs.plan.cuts.map(c => c.things[0]!.x), [430, 430]);
});

test('a spot is marked once by picking one of the points found on the picture, and what is held there is in the hand in every pose and in the next scene', async () => {
  const open = studio(), first = await open(), thu = { ...letter, x: 0, y: 0, size: 100, spot: 'tay' }, raises = { actions: [{ id: 'gio', who: 'lan', start: { beat: 'b1', plus: 1 }, picture: 2 }] };
  await first.no('stage.put', stage([lanHere, thu]), /"thu" ở chỗ "tay", mà hình số 1 của "lan" chưa đánh dấu chỗ đó/);
  const seen = await first.ok('cast.mark', { need: 'lan', picture: 1 }), pick = (text: string, what: RegExp) => Number(what.exec(text)![1]);
  assert.equal(seen.pictures.length, 1, 'hình phóng to có đánh số');
  const [right, left, chest] = [/(\d+): có thể là bàn tay, bên phải/, /(\d+): có thể là bàn tay, bên trái/, /(\d+): giữa ngực/].map(r => pick(seen.text, r));
  await first.no('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', at: 99 }] }, /không có điểm số 99/);
  await first.no('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay-phai', at: chest }] }, /không phải bàn tay/);
  await first.no('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay-phai', at: left }] }, /nằm bên trái hình/);
  await first.ok('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', at: right }] });
  await first.ok('stage.put', stage([lanHere, thu]));
  await first.no('action.put', raises, /hình số 2 của "lan" chưa đánh dấu/);
  const raised = pick((await first.ok('cast.mark', { need: 'lan', picture: 2 })).text, /(\d+): có thể là bàn tay, bên phải/);
  await first.ok('cast.mark', { need: 'lan', picture: 2, spots: [{ spot: 'tay', at: raised, toward: 'phải' }] });
  await first.ok('action.put', raises);
  await first.ok('cut.put', { cuts: [view('b1.1'), view('b2.1')] });
  await first.ok('plan.overview');
  await first.ok('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay', at: left }] });
  assert.match((await first.use('submit')).text, /chưa nhìn lại cả cảnh/, 'dời chỗ gắn là đổi hình');
  const { outputs: { plan, frames, state } } = await first.handIn();
  assert.deepEqual(plan.marks.map(m => [m.what, m.picture, m.spot, m.tilt]), [['lan', 'giơ tay', 'tay', 90], ['lan', 'đứng', 'tay', 0]]);
  // Lan stands on (400, 600) twice as large as her canvas, whose feet are at (150, 300): the letter is where the hand is.
  const screen = (picture: string): [number, number] => { const m = plan.marks.find(k => k.picture === picture)!; return [Math.round(400 + (m.x - 150) * 2), Math.round(600 + (m.y - 300) * 2)]; };
  assert.deepEqual([await colorAt(frames.cuts[0]!.shots[0]!.picture, ...screen('đứng')), await colorAt(frames.cuts[1]!.shots.at(-1)!.picture, ...screen('giơ tay'))], ['thư', 'thư']);
  assert.deepEqual(state.places[0]!.things.map(t => [t.name, t.on, t.spot]), [['lan', null, null], ['thu', 'lan', 'tay']]);
  const next = await open(state, undefined, { ...pack, scene: { ...pack.scene, title: 'Cảnh sau' } });
  assert.match(next.said, /Chỗ gắn đã đánh dấu sẵn[^]*- lan hình số \d: tay\n- lan hình số \d: tay/);
  await next.ok('stage.put', stage([lanHere, thu]));
});

test('a hand the user marked once holds in every film: the director uses it as it is, and cannot move it', async () => {
  const book = new HandBook(':memory:'), thu = { ...letter, x: 0, y: 0, size: 100, spot: 'tay' }, raises = { actions: [{ id: 'gio', who: 'lan', start: { beat: 'b1', plus: 1 }, picture: 2 }] };
  book.put(role, 'đứng', [{ spot: 'tay', x: 200, y: 200, tilt: 0 }], 'user');
  book.put(role, 'giơ tay', [{ spot: 'tay', x: 250, y: 120, tilt: 90 }], 'user');
  const { state } = (await new Runner({ store: new Store(':memory:'), tools: handTools(book), limits: {}, thinkerFor: () => assert.fail() }).run(sceneHands, { pack, before: null })).outputs;
  assert.deepEqual(state.marks.map(m => [m.what, m.picture, m.spot]), [['lan', 'đứng', 'tay'], ['lan', 'giơ tay', 'tay']]);
  const film = await studio(book)(state);
  assert.match(film.said, /Chỗ gắn đã đánh dấu sẵn[^]*- lan hình số 1: tay\n- lan hình số 2: tay/);
  await film.ok('stage.put', stage([lanHere, thu]));
  await film.ok('action.put', raises);
  await film.no('cast.mark', { need: 'lan', picture: 2, spots: [{ spot: 'tay', at: 1 }] }, /Người dùng đã đánh dấu "tay"/);
  const left = Number(/(\d+): có thể là bàn tay, bên trái/.exec((await film.ok('cast.mark', { need: 'lan', picture: 1 })).text)![1]);
  await film.ok('cast.mark', { need: 'lan', picture: 1, spots: [{ spot: 'tay-trai', at: left }] });
  await film.ok('cut.put', { cuts: [view('b1.1'), view('b2.1')] });
  const { outputs: { plan, frames } } = await film.handIn();
  assert.deepEqual([await colorAt(frames.cuts[0]!.shots[0]!.picture, 500, 400), await colorAt(frames.cuts[1]!.shots.at(-1)!.picture, 600, 240)], ['thư', 'thư']);
  assert.deepEqual(plan.marks.find(m => m.spot === 'tay' && m.picture === 'giơ tay')?.x, 250);
  // What the director marked waits for the user, and no other film gets it until then.
  assert.deepEqual(book.of(role.card.id).map(m => [m.picture, m.spot, m.by]), [['đứng', 'tay', 'user'], ['giơ tay', 'tay', 'user'], ['đứng', 'tay-trai', 'director']]);
  assert.equal(book.forCast(pack.cast).length, 2);
});

test('when a role is played by another, the staging stays and only its looks are chosen again, one by one if need be', async () => {
  const thu = { ...letter, on: null }, more = { stages: [stage([lanHere, thu])], actions: [{ id: 'gio', who: 'lan', start: { beat: 'b1', plus: 1 }, lasts: 0.3, picture: 2, x: 500 }], cuts: [view('b1.1', { camera: { from: { x: 700, y: 300, zoom: 1.5 } } }), view('b2.1')], marks: [{ what: 'lan', picture: 'đứng', spot: 'tay', x: 1, y: 1, tilt: 0 }] };
  const made = draftOf(more), draft = { ...made, cast: { ...made.cast, lan: `psd_${'9'.repeat(20)}` } };
  const { said, use, ok, handIn } = await studio()(null, { notes: [], draft });
  assert.match(said, /Đã thay tranh: lan\.[^]*Cut đang mở: b1\.1, b2\.1/);
  assert.match((await ok('plan.view', { cut: 'b1.1', moment: 0.5 })).text, /"zoom":1\.5[^]*Số 0 là hình hay mặt của tranh cũ/);
  assert.match((await use('plan.overview')).text, /b1\.1, b2\.1 còn dùng hình của tranh cũ/);
  assert.match((await ok('plan.change', { changes: [{ at: 'stages.phong.things.lan.picture', to: 1 }, { at: 'stages.phong.things.lan.face', to: 1 }] })).text, /Còn phải sửa/);
  assert.ok((await use('submit')).failed);
  assert.doesNotMatch((await ok('plan.change', { changes: [{ at: 'actions.gio.picture', to: 2 }] })).text, /Còn phải sửa/);
  const [first] = (await handIn()).outputs.plan.cuts;
  assert.deepEqual([first!.camera.from.zoom, first!.things[0]!.steps[0]!.x, first!.things[0]!.picture, first!.things[0]!.face], [1.5, 500, 'đứng', 'cười']);
});

test('a thing the library lacked before is told, and the cuts of the beats that want it are open', async () => {
  const wants = { ...pack, scene: { ...pack.scene, beats: pack.scene.beats.map((b, i) => ({ ...b, mustSee: b.mustSee.map(m => ({ ...m, uses: [...m.uses.filter(id => id !== 'thu'), ...(i ? ['thu'] : [])] })) })) } };
  const made = draftOf({ stages: [stage([lanHere])] }), { thu: _, ...cast } = made.cast;
  assert.match((await studio()(null, { notes: [], draft: { ...made, cast } }, wants)).said, /Vừa có thêm tranh: thu \(b2\)[^]*Cut đang mở: b2\.1\. Đang khóa: b1\.1/);
  // Nothing is new to a draft that has it already, nor to one that does not say who played in it.
  for (const cast of [made.cast, {}]) assert.doesNotMatch((await studio()(null, { notes: [], draft: { ...made, cast } }, wants)).said, /Vừa có thêm tranh/);
});

test('what must be seen and never comes into view is said, and faces are told by what they show', async () => {
  const word = { moods: ['vui' as const], shows: 'mắt cong, cười hở răng' }, known = { ...pack, cast: pack.cast.map(c => (c.need.id === 'lan' ? { ...c, asset: { ...c.asset, faces: c.asset.faces.map(f => ({ ...f, word })) } } : c)) };
  const { ok } = await studio()(null, undefined, known);
  assert.match((await ok('cast.look', { need: 'lan', show: 'faces' })).text, /1\. vui \(mắt cong, cười hở răng\)/);
  await ok('stage.put', stage([lanHere, { ...letter, on: null, x: 1500 }]));
  const { text } = await ok('cut.put', { cuts: [view('b1.1'), view('b2.1')] });
  assert.match(text, /b1\.1: lan 1\n- b2\.1: lan 1\n[^]*"lan" mặt số 1: vui \(mắt cong/);
  assert.equal(text.match(/mắt cong/g)!.length, 1, 'hai cut cùng một mặt thì chỉ tả một lần');
  assert.match((await ok('plan.overview')).text, /b1\.m1 \(phong thư trong tay Lan\): "thu" không lọt vào khung hình lúc nào trong b1/);
  assert.equal(room.pictures.length, 1);
});

test('of many faces the director first sees some of every mood, and may ask for all of one mood', async () => {
  const [plain] = role.faces, faces = Array.from({ length: 100 }, (_, i) => ({ ...plain!, name: `m${i}`, word: { moods: [i < 90 ? 'vui' as const : i < 99 ? 'buồn' as const : 'giận' as const], shows: `nét ${i + 1}.` } }));
  const few = fewOf(faces, new Set(['m80']));
  assert.equal(few.length, 40);
  assert.deepEqual(few, [...few].sort((a, b) => a - b));
  assert.ok([...Array(9).keys()].every(i => few.includes(90 + i)) && few.includes(99) && few.includes(80), 'cảm xúc hiếm, và mặt đang mang, không bị bỏ');
  const odd = faces.map((f, i) => (i >= 90 && i < 95 ? { ...f, word: { ...f.word, moods: ['khác' as const] } } : f));
  assert.ok(fewOf(odd, new Set()).every(i => i < 90 || i >= 95), 'mặt hề, mặt nạ chỉ hiện khi không còn mặt nào khác');
  assert.equal(fewOf(faces.map(f => ({ ...f, word: { ...f.word, moods: ['khác' as const] } })), new Set()).length, 40);
  assert.equal(fewOf(faces.slice(0, 48), new Set()).length, 48, 'ít thì xem hết');
  assert.equal(fewOf(faces.map(({ word: _, ...f }) => f), new Set()).length, 100, 'chưa ai tả thì không biết bỏ mặt nào');

  const { ok, no } = await studio()(null, undefined, { ...pack, cast: pack.cast.map(c => (c.need.id === 'lan' ? { ...c, asset: { ...c.asset, faces } } : c)) });
  const first = await ok('cast.look', { need: 'lan', show: 'faces' }), sad = await ok('cast.look', { need: 'lan', show: 'faces', mood: 'buồn' });
  assert.deepEqual([first.text.match(/nét \d+/g)!.length, first.pictures.length, sad.text.match(/nét \d+/g)!.length, sad.pictures.length], [40, 1, 9, 1]);
  assert.match(first.text, /40 trong 100 mặt[^]*vui 90, buồn 9, giận 1/);
  assert.match(sad.text, /^91\. buồn/m);
  await no('cast.look', { need: 'lan', show: 'faces', mood: 'đau' }, /không có mặt nào "đau".*vui 90/);
  assert.match((await ok('stage.put', stage([{ ...lanHere, face: 57 }]))).text, /Trên bàn/, 'số của mặt không đổi, và mặt chưa thấy vẫn dùng được');
});
