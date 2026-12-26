// Drawing a scene: where things land, what covers what, and what follows what.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CutDraft, type Beat, type Taken } from '#contracts';
import { facesAt, thingAt } from '../packages/engine/stage.ts';
import { castSheetTool, framesDrawTool, type FrameJob, type Frames } from '#engine';
import { Theatre } from '../packages/engine/draw.ts';
import { captionAt } from '../packages/engine/words.ts';
import { momentsOf, notesOn, standing, timed } from '../blocks/scene.direct/rules.ts';
import { colorAt, cut, files, pack, pixelAt, prop, role, room } from './helpers/stage.ts';

const tool = framesDrawTool(files), cast: Record<string, Taken> = { lan: role, phong: room, thu: prop };
async function shoot(drafts: object[], moment: number, options: { ruler?: boolean; sheet?: boolean; beats?: Beat[] } = {}): Promise<Frames & { at(x: number, y: number): Promise<string> }> {
  const cuts = timed(drafts.map(d => CutDraft.parse(d)), pack);
  const film = { cuts, cast, marks: [], timing: pack.timing };
  const frames = (await tool.call({ film, beats: options.beats ?? [], shots: [{ cut: cuts.at(-1)!.id, moment, ruler: options.ruler }], sheet: options.sheet ?? false } satisfies FrameJob)) as Frames;
  return { ...frames, at: (x, y) => colorAt(frames.pictures[0]!, x, y) };
}
const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 500, y: 400, size: 100 };

test('a role stands with its feet at (x, y) and is as tall as its size; a prop is centred', async () => {
  const { at } = await shoot([cut('b1.1', { things: [lan, { ...thu, x: 900, y: 300 }] })], 0);
  assert.deepEqual(await Promise.all([at(400, 590), at(400, 610), at(310, 500), at(290, 500), at(400, 260), at(400, 190)]), ['thân', 'phòng', 'thân', 'phòng', 'mặt', 'phòng']);
  assert.deepEqual(await Promise.all([at(900, 300), at(855, 300), at(845, 300), at(900, 330)]), ['thư', 'thư', 'phòng', 'phòng'], 'cạnh dài 100, cạnh ngắn 50');
});

test('the camera frames the place and moves nothing in it', async () => {
  const { at } = await shoot([cut('b1.1', { things: [{ ...thu, x: 900, y: 300 }], camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 900, y: 300, zoom: 2 } } })], 1);
  assert.deepEqual(await Promise.all([at(640, 360), at(640 + 95, 360), at(640 + 105, 360)]), ['thư', 'thư', 'phòng']);
});

test('it is known where every face is in the picture, and whose', () => {
  const faces = (things: object[], camera: object = { from: { x: 640, y: 360, zoom: 1 } }) => {
    const cuts = timed([CutDraft.parse(cut('b1.1', { things, camera }))], pack);
    return facesAt({ cuts, cast, marks: [], timing: pack.timing }, cuts[0]!, 0, 30).map(f => [f.who, f.face, ...f.box]);
  };
  // 40 wide on a body 200 tall that stands 400 tall here.
  assert.deepEqual(faces([lan, { ...thu, x: 900 }]), [['lan', 'cười', 360, 220, 440, 300]]);
  assert.deepEqual(faces([lan], { from: { x: 400, y: 360, zoom: 2 } }), [['lan', 'cười', 560, 80, 720, 240]]);
  assert.deepEqual([faces([{ ...lan, face: null }]), faces([{ ...lan, x: 1400 }]), faces([{ ...lan, opacity: 0 }])], [[], [], []], 'quay lưng, ngoài khung, đã mờ hết');
});

test('steps move a thing in time, a new pose keeps the feet, and a thing on another goes along, mirrored too', async () => {
  const walk = { ...lan, steps: [{ at: 0, until: 0.5, how: 'steady', x: 800 }, { at: 0.5, until: 0.5, picture: 'giơ tay' }] };
  const half = await shoot([cut('b1.1', { things: [walk, { ...thu, on: 'lan' }] })], 0.25);
  assert.deepEqual(await Promise.all([half.at(600, 590), half.at(700, 400), half.at(490, 590)]), ['thân', 'thư', 'phòng'], 'thư đi cùng người, vẫn cách 100');
  const late = await shoot([cut('b1.1', { things: [walk] })], 1);
  assert.deepEqual(await Promise.all([late.at(800, 590), late.at(905, 590)]), ['giơ tay', 'giơ tay']);
  const turned = await shoot([cut('b1.1', { things: [{ ...lan, steps: [{ at: 0, until: 0, mirror: true }] }, { ...thu, on: 'lan' }] })], 1);
  assert.deepEqual(await Promise.all([turned.at(300, 400), turned.at(520, 400)]), ['thư', 'phòng'], 'người quay thì thư sang tay bên kia');
});

test('how things stand at the end of a cut, held ones too, is what the stage shows there', () => {
  const box = { ...thu, name: 'hop', x: 300, y: 500, size: 60 }, walks = { at: 0, until: 0.8, how: 'steady', x: 800, y: 560 };
  const cases: Record<string, object[]> = {
    'người đi, vật theo tay': [{ ...lan, steps: [walks] }, { ...thu, on: 'lan' }],
    'người lớn dần và nghiêng': [{ ...lan, tilt: 5, steps: [walks, { at: 0.2, until: 1, size: 520, tilt: -20 }] }, { ...thu, tilt: 12, on: 'lan' }],
    'người quay lại': [{ ...lan, tilt: 8, steps: [walks, { at: 0.5, until: 0.5, mirror: true, tilt: 15 }] }, { ...thu, tilt: 30, on: 'lan' }],
    'vật tự động đậy trên vật khác': [{ ...lan, steps: [walks] }, { ...thu, tilt: 10, on: 'lan', steps: [{ at: 0.3, until: 0.9, x: 450, tilt: -40, size: 140 }] }, { ...box, on: 'thu', mirror: true }],
  };
  const draw = (draft: object, local: (frames: number) => number) => {
    const [one] = timed([CutDraft.parse(draft)], pack), film = { cuts: [one!], cast, marks: [], timing: pack.timing };
    return one!.things.map(t => thingAt(film, one!, 0, t.name, local(one!.frames)).matrix);
  };
  for (const [about, things] of Object.entries(cases)) {
    const ends = CutDraft.parse(cut('b1.1', { things })), next = cut('b1.1', { things: standing(ends) });
    const [then, now] = [draw(ends, n => n - 1), draw(next, () => 0)];
    // Told in whole pixels and degrees, so a point 100 pixels away may be off by a few.
    then.forEach((m, i) => m.forEach((v, k) => assert.ok(Math.abs(v - now[i]![k]!) < (k < 4 ? 0.03 : 12), `${about}, vật ${i}, số ${k}: ${v} và ${now[i]![k]}`)));
    assert.deepEqual(notesOn(CutDraft.parse({ ...next, id: 'b2.1' }), [ends, CutDraft.parse({ ...next, id: 'b2.1' })], null, pack), [], about);
  }
});

test('who walked out or faded is not there any more, nor is what they held, and coming back is pointed out', () => {
  const after = (steps: object[]) => CutDraft.parse(cut('b1.1', { things: [{ ...lan, steps }, { ...thu, on: 'lan' }, { ...thu, name: 'ban' }] }));
  const out = after([{ at: 0, until: 1, x: -400 }]), names = (c: CutDraft) => standing(c).map(t => t.name);
  assert.deepEqual([names(out), names(after([{ at: 0, until: 1, opacity: 0 }])), names(after([{ at: 0, until: 1, x: 60 }]))], [['ban'], ['ban'], ['lan', 'thu', 'ban']]);
  const back = CutDraft.parse(cut('b2.1', { things: [lan, { ...thu, name: 'ban' }] })), stays = CutDraft.parse(cut('b2.1', { things: [{ ...thu, name: 'ban' }] }));
  assert.deepEqual(notesOn(back, [out, back], null, pack), ['"lan" đã rời khỏi hình ở cuối b1.1 mà lại có ở đầu b2.1']);
  assert.deepEqual(notesOn(stays, [out, stays], null, pack), []);
  // Lan stands at 400 to the end. Whether she is missed depends on where the next cut looks.
  const stood = CutDraft.parse(cut('b1.1')), look = (x: number) => CutDraft.parse(cut('b2.1', { things: [], camera: { from: { x, y: 360, zoom: 2 } } }));
  assert.deepEqual([notesOn(look(960), [stood, look(960)], null, pack), notesOn(look(500), [stood, look(500)], null, pack)], [[], ['"lan" có ở cuối b1.1 nhưng không có ở b2.1']]);
});

test('a cut is looked at as often as it takes to see all of it, and no more', () => {
  const moments = (more: object) => momentsOf(timed([CutDraft.parse(cut('b1.1', more))], pack)[0]!);
  const say = (at: number, until: number) => ({ kind: 'sound', text: 'RẦM', x: 300, y: 300, at, until });
  assert.deepEqual(moments({}), [0, 0.5, 1]);
  assert.deepEqual(moments({ words: [say(0, 1), say(0.3, 0.9)], things: [{ ...lan, steps: [{ at: 0.1, until: 0.2, x: 700 }, { at: 0.25, until: 0.4, x: 300 }] }] }), [0, 0.5, 1], 'chỉ đi lại thì ba lúc là đủ');
  const flash = moments({ effects: [{ name: 'lightning', at: 0.2, until: 0.4 }] });
  assert.ok(flash.length === 4 && flash[1]! > 0.2 && flash[1]! < 0.4, String(flash));
  assert.equal(moments({ words: [say(0.1, 0.4)], effects: [{ name: 'lightning', at: 0.15, until: 0.45 }] }).length, 4, 'hai thứ cùng lúc chung một ảnh');
  assert.equal(moments({ words: [say(0.05, 0.25), say(0.7, 0.9)] }).length, 5);
  assert.deepEqual(moments({ things: [{ ...lan, steps: [{ at: 0.6, until: 0.6, face: null }, { at: 0.8, until: 0.8, face: 'cười' }] }] }), [0, 0.5, 0.7, 1]);
});

test('a bolt of lightning is looked at while it burns, whenever it strikes', async () => {
  for (const enter of ['cut', 'black']) for (const [at, until] of [[0.2, 0.4], [0.35, 0.6], [0.45, 0.8], [0.05, 0.95]] as const) {
    const struck = cut('b1.1', { enter, things: [], effects: [{ name: 'lightning', at, until, x: 640, y: 600, size: 560 }] }), moments = momentsOf(timed([CutDraft.parse(struck)], pack)[0]!);
    const lit = await Promise.all(moments.map(async m => {
      const { at: colour } = await shoot([struck], m), row = await Promise.all(Array.from({ length: 121 }, (_, i) => colour(580 + i, 320)));
      return row.some(c => c !== 'phòng');
    }));
    assert.ok(lit.includes(true), `${enter}, ${at} tới ${until}, xem ở ${moments}`);
  }
});

test('later things cover earlier ones, and a part of the place can cover a thing', async () => {
  const things = [lan, { ...thu, x: 400, y: 550 }], covers = [{ over: 'lan', points: [[200, 500], [600, 500], [600, 720], [200, 720]] }];
  const open = await shoot([cut('b1.1', { things })], 0), covered = await shoot([cut('b1.1', { things, covers })], 0);
  assert.deepEqual([await open.at(400, 550), await open.at(330, 550)], ['thư', 'thân']);
  assert.deepEqual(await Promise.all([covered.at(330, 550), covered.at(330, 450), covered.at(400, 550)]), ['phòng', 'thân', 'thư'], 'vật ghi sau vẫn nằm trên mảng che');
});

test('the silhouette hides the face, and see-through things show no seams', async () => {
  const dark = await shoot([cut('b1.1', { effects: [{ name: 'silhouette', over: 'things', names: ['lan'], color: 'black' }] })], 0.5);
  assert.deepEqual([await dark.at(400, 260), await dark.at(400, 500)], ['đen', 'đen']);
  const faint = await shoot([cut('b1.1', { things: [{ ...lan, opacity: 0.5 }] })], 0.5);
  const [red, , blue] = await pixelAt(faint.pictures[0]!, 400, 260);
  assert.ok(red! > 180 && blue! < 75, `thân xanh không được lộ qua mặt: ${red}, ${blue}`);
});

test('rain fills a cut to its last frame, and comes softly when it starts in the middle', async () => {
  const wet = async (moment: number, effect: object = {}) => {
    const { pictures } = await shoot([cut('b1.1', { things: [], effects: [{ name: 'rain', strength: 2, ...effect }] })], moment);
    const image = await loadImage(files.pathOf(pictures[0]!)), ctx = createCanvas(1280, 720).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, 1280, 720);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += Math.abs(data[i]! - 128);
    return sum;
  };
  const [first, middle, last, coming] = await Promise.all([wet(0), wet(0.5), wet(1), wet(0.52, { at: 0.5 })]);
  assert.ok(first! > middle! * 0.7 && last! > middle! * 0.7, `${first} ${middle} ${last}`);
  assert.ok(coming! < middle! * 0.6, `${coming} so với ${middle}`);
});

test('cuts enter from black, by dissolving and by wiping, and moment 0 is when nothing is left of that', async () => {
  const stage = new Theatre(files), pixel = async (enter: string, n: number, x: number) => {
    const cuts = timed([cut('b1.1', { things: [{ ...thu, x: 640, y: 360, size: 1200 }] }), cut('b2.1', { enter, things: [] })].map(d => CutDraft.parse(d)), pack);
    return [...(await stage.frame({ cuts, cast, marks: [], timing: pack.timing }, n, 1280)).getContext('2d').getImageData(x, 360, 1, 1).data.slice(0, 3)];
  };
  const [old, black, both, left, right, done] = await Promise.all([pixel('black', 59, 640), pixel('black', 70, 640), pixel('dissolve', 66, 640), pixel('wipe-right', 66, 100), pixel('wipe-right', 66, 1100), pixel('dissolve', 80, 640)]);
  assert.deepEqual([old, done, left, right], [[255, 255, 0], [128, 128, 128], [128, 128, 128], [255, 255, 0]]);
  assert.ok(black!.every(v => v < 40), String(black));
  assert.ok(both![2]! > 40 && both![2]! < 90, String(both));
  assert.equal(await (await shoot([cut('b1.1', { enter: 'black', things: [] })], 0)).at(640, 360), 'phòng');
});

test('words cut off by the edge are reported, captions and rulers are drawn', async () => {
  const words = (x: number) => [{ kind: 'speech', text: 'Ai bảo anh đến đây?', x, y: 100 }];
  assert.deepEqual((await shoot([cut('b2.1', { words: words(60) })], 0.5)).cropped, [{ cut: 'b2.1', text: 'Ai bảo anh đến đây?' }]);
  const good = await shoot([cut('b2.1', { words: words(640) })], 0.5);
  assert.deepEqual([good.cropped, await good.at(502, 100)], [[], 'trắng']);
  const read = await shoot([cut('b1.1', { things: [] })], 0.5, { beats: pack.scene.beats }), silent = await shoot([cut('b1.1', { things: [], caption: false })], 0.5, { beats: pack.scene.beats });
  const marks = async (shot: typeof read) => (await Promise.all(Array.from({ length: 40 }, (_, i) => shot.at(540 + i * 5, 678)))).filter(c => c !== 'phòng').length;
  assert.ok((await marks(read)) > 10);
  assert.equal(await marks(silent), 0);
  const ruled = (await shoot([cut('b1.1', { things: [] })], 0.5, { ruler: true })).pictures[0]!;
  assert.ok((await pixelAt(ruled, 300, 360))[0]! > 160, 'thước có vạch ở x 300');
});

test('captions show whole phrases at a glance, never cutting a number', () => {
  const quote = 'Minh đẩy cửa bước vào tiệm sách cũ, giũ nước mưa khỏi vai áo và nhìn quanh.\n';
  assert.deepEqual([0, 34, 36, 75].map(letters => captionAt(quote, letters).join('/')), ['Minh đẩy cửa bước vào tiệm sách cũ,', 'Minh đẩy cửa bước vào tiệm sách cũ,', 'giũ nước mưa khỏi vai áo và nhìn quanh.', 'giũ nước mưa khỏi vai áo và nhìn quanh.']);
  assert.deepEqual(captionAt('Lúc 8:30, có 3.000 người.', 20), ['Lúc 8:30, có 3.000 người.']);
  assert.equal(captionAt('từ '.repeat(40), 0).length, 2);
});

test('a wrong name is said plainly', async () => {
  await assert.rejects(shoot([cut('b1.1', { things: [{ ...lan, face: 'khóc' }] })], 0), /"lan" không có mặt "khóc"/);
});

test('the sheet of a cast shows every pose and every face', async () => {
  const sheet = castSheetTool(files), sizes = await Promise.all((['pictures', 'faces'] as const).map(async show => ((await sheet.call({ asset: role, show })) as string[]).length));
  assert.deepEqual(sizes, [1, 1]);
});
