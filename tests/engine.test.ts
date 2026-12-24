// Drawing a scene: where things land, what covers what, and what follows what.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CutDraft, type Beat, type Taken } from '#contracts';
import { castSheetTool, framesDrawTool, type FrameJob, type Frames } from '#engine';
import { Theatre } from '../packages/engine/draw.ts';
import { captionAt } from '../packages/engine/words.ts';
import { timed } from '../blocks/scene.direct/rules.ts';
import { colorAt, cut, files, pack, pixelAt, prop, role, room } from './helpers/stage.ts';

const tool = framesDrawTool(files), cast: Record<string, Taken> = { lan: role, phong: room, thu: prop };
async function shoot(drafts: object[], moment: number, options: { ruler?: boolean; sheet?: boolean; beats?: Beat[] } = {}): Promise<Frames & { at(x: number, y: number): Promise<string> }> {
  const cuts = timed(drafts.map(d => CutDraft.parse(d)), pack);
  const film = { cuts, cast, timing: pack.timing };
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

test('steps move a thing in time, a new pose keeps the feet, and a thing on another goes along, mirrored too', async () => {
  const walk = { ...lan, steps: [{ at: 0, until: 0.5, how: 'steady', x: 800 }, { at: 0.5, until: 0.5, picture: 'giơ tay' }] };
  const half = await shoot([cut('b1.1', { things: [walk, { ...thu, on: 'lan' }] })], 0.25);
  assert.deepEqual(await Promise.all([half.at(600, 590), half.at(700, 400), half.at(490, 590)]), ['thân', 'thư', 'phòng'], 'thư đi cùng người, vẫn cách 100');
  const late = await shoot([cut('b1.1', { things: [walk] })], 1);
  assert.deepEqual(await Promise.all([late.at(800, 590), late.at(905, 590)]), ['giơ tay', 'giơ tay']);
  const turned = await shoot([cut('b1.1', { things: [{ ...lan, steps: [{ at: 0, until: 0, mirror: true }] }, { ...thu, on: 'lan' }] })], 1);
  assert.deepEqual(await Promise.all([turned.at(300, 400), turned.at(520, 400)]), ['thư', 'phòng'], 'người quay thì thư sang tay bên kia');
});

test('later things cover earlier ones, and a part of the place can cover a thing', async () => {
  const things = [lan, { ...thu, x: 400, y: 550 }], covers = [{ over: 'lan', points: [[200, 500], [600, 500], [600, 720], [200, 720]] }];
  const open = await shoot([cut('b1.1', { things })], 0), covered = await shoot([cut('b1.1', { things, covers })], 0);
  assert.deepEqual([await open.at(400, 550), await open.at(330, 550)], ['thư', 'thân']);
  assert.deepEqual(await Promise.all([covered.at(330, 550), covered.at(330, 450), covered.at(400, 550)]), ['phòng', 'thân', 'thư'], 'vật ghi sau vẫn nằm trên mảng che');
});

test('the silhouette hides the face, and see-through things show no seams', async () => {
  const dark = await shoot([cut('b1.1', { effects: [{ name: 'silhouette', on: 'lan', color: 'black' }] })], 0.5);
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
    return [...(await stage.frame({ cuts, cast, timing: pack.timing }, n, 1280)).getContext('2d').getImageData(x, 360, 1, 1).data.slice(0, 3)];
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
