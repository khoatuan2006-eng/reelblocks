// A scene told as one stage, actions along the words that are read, and cuts that only look. A made-up cast, no model.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mark, Taken } from '#contracts';
import { changedBeats, compiled, sketchOf, stagesAt, type Sketch } from '#sketch';
import type { Film } from '#engine';
import { Theatre } from '../packages/engine/draw.ts';
import { lookAt, thingAt } from '../packages/engine/stage.ts';
import { files, pack as alone, role } from './helpers/stage.ts';

const pack = { ...alone, cast: [...alone.cast, { need: { ...alone.cast[0]!.need, id: 'minh', name: 'MINH' }, asset: role }] };
const cast: Record<string, Taken> = Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset]));
const marks: Mark[] = ['lan', 'minh'].flatMap(what => [['đứng', 200, 200, 90], ['giơ tay', 250, 130, 0]].map(([picture, x, y, tilt]) => ({ what, picture, spot: 'tay', x, y, tilt }) as Mark));
const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 300, y: 600, size: 400 }, minh = { ...lan, name: 'minh', what: 'minh', x: 1000 };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 0, y: 0, size: 100, on: 'lan', spot: 'tay' };
const wide = { from: { x: 640, y: 360, zoom: 1 } };
const look = (id: string, start: object | null = null, more: object = {}) => ({ id, start, place: 'phong', camera: wide, ...more });
const sketch = (actions: object[], cuts: object[] = [look('b1.1'), look('b2.1')], more: object = {}): Sketch =>
  sketchOf({ stages: [{ place: 'phong', placePicture: 'phòng', things: [lan, minh, thu] }], actions, cuts, marks, ...more });
const made = (s: Sketch) => {
  const { cuts, wrong } = compiled(s, pack);
  assert.deepEqual(wrong, []);
  return { cuts, film: { cuts, cast, marks, timing: pack.timing } satisfies Film };
};
const wrong = (s: Sketch) => compiled(s, pack).wrong.join(' | ');
/** Where a thing is at a frame of the scene, whatever cut that falls into. */
function lies({ cuts }: Film, name: string, n: number): number[] {
  let start = 0;
  for (const cut of cuts) {
    if (n < start + cut.frames) { const { matrix, opacity } = thingAt({ cuts, cast, marks, timing: pack.timing }, cut, start, name, n - start); return [...matrix, opacity]; }
    start += cut.frames;
  }
  throw Error('hết cảnh');
}
/** The start of a cut, in frames of its beat. */
const at = (frames: number) => ({ plus: frames / 30 });

const walks = { id: 'di', who: 'lan', start: { beat: 'b1', word: 'cầm' }, lasts: 2.2, how: 'walk', x: 700, size: 460 };
const raises = { id: 'gio', who: 'lan', start: { beat: 'b1', plus: 1 }, picture: 'giơ tay' };
const drops = { id: 'roi', who: 'thu', start: { after: 'gio', plus: 0.2 }, lasts: 1, how: 'fall', on: null, x: 640, y: 590, tilt: 80 };

test('an action begins at a word that is read, or after another one, and says so when it cannot', () => {
  const quick = (start: object) => { const { cuts } = made(sketch([{ id: 'x', who: 'lan', start, x: 900 }])); let from = 0; for (const c of cuts) { const s = c.things[0]!.steps.find(s => s.at >= 0); if (s) return from + Math.round(s.at * (c.frames - 1)); from += c.frames; } return -1; };
  // One second for 18 letters: "cầm" is the fifth of them.
  assert.deepEqual([quick({ beat: 'b1' }), quick({ beat: 'b1', word: 'cầm' }), quick({ beat: 'b1', word: 'Phong thư' }), quick({ beat: 'b2', plus: 0.5 })], [0, 7, 13, 75]);
  assert.match(wrong(sketch([{ ...walks, start: { beat: 'b1', word: 'kiếm' } }])), /di.*"kiếm" không có trong lời đọc của b1/);
  assert.match(wrong(sketch([{ ...walks, start: { beat: 'b1', word: 'cầm', nth: 2 } }])), /lần thứ 2/);
  assert.match(wrong(sketch([{ ...walks, start: { beat: 'b9' } }])), /không có beat b9/);
  assert.match(wrong(sketch([{ ...walks, start: { after: 'ma' } }])), /không có hành động "ma"/);
  assert.match(wrong(sketch([{ ...walks, id: 'a', start: { after: 'b' } }, { ...walks, id: 'b', start: { after: 'a' } }])), /chờ nhau vòng tròn/);
  assert.match(wrong(sketch([{ ...walks, who: 'ma' }])), /sân khấu không có "ma"/);
  assert.match(wrong(sketch([{ ...walks, start: { beat: 'b2', plus: 9 } }])), /sau khi cảnh đã hết/);
});

test('wherever it is cut, the same thing is at the same place at the same moment', () => {
  const faces = { id: 'cuoi', who: 'minh', start: { beat: 'b1', plus: 1.5 }, lasts: 1.3, how: 'hop', x: 850, y: 640 };
  const actions = [walks, raises, faces, { id: 'mo', who: 'minh', start: { beat: 'b2' }, lasts: 0.5, opacity: 0.4 }], s = sketch(actions);
  const whole = made(sketch(actions));
  for (const cuts of [[look('b1.1'), look('b1.2', at(20)), look('b1.3', at(45)), look('b2.1'), look('b2.2', at(11))], [look('b1.1'), look('b1.2', at(31)), look('b2.1'), look('b2.2', at(2)), look('b2.3', at(39))]]) {
    const { film } = made({ ...s, ...sketch(actions, cuts) });
    for (const name of ['lan', 'minh', 'thu']) for (let n = 0; n < 101; n++) {
      const [a, b] = [lies(whole.film, name, n), lies(film, name, n)];
      a.forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < 0.01, `${name}, khung ${n}, số ${i}: ${v} và ${b[i]}`));
    }
  }
});

test('what is let go in one cut goes on falling in the next, from the hand it left', () => {
  // The cut falls in the middle of the fall, and later while nothing moves any more.
  const actions = [walks, raises, drops], whole = made(sketch(actions, [look('b1.1'), look('b2.1')])).film;
  for (const cutAt of [37, 40, 50, 58]) {
    const film = made(sketch(actions, [look('b1.1'), look('b1.2', at(cutAt)), look('b2.1'), look('b2.2', at(20))])).film;
    for (let n = 0; n < 101; n++) lies(whole, 'thu', n).forEach((v, i) => assert.ok(Math.abs(v - lies(film, 'thu', n)[i]!) < 1.5, `cắt ở ${cutAt}, khung ${n}, số ${i}`));
  }
});

test('the picture itself is the same too', async () => {
  const actions = [walks, raises, { ...raises, id: 'mat', start: { beat: 'b1', plus: 0.8 }, picture: undefined, face: null }], stage = new Theatre(files, { blinks: true });
  const [one, two] = [made(sketch(actions)).film, made(sketch(actions, [look('b1.1'), look('b1.2', at(26)), look('b2.1'), look('b2.2', at(9))])).film];
  for (const n of [10, 25, 26, 30, 59, 60, 69, 100]) assert.ok(Buffer.from((await stage.frame(one, n, 480)).data()).equals(Buffer.from((await stage.frame(two, n, 480)).data())), `khung ${n}`);
});

test('a cut may show things its own way, and the next one finds the stage as it was', () => {
  const s = sketch([drops, raises], [look('b1.1'), look('b2.1', null, { tweaks: [{ name: 'thu', dx: 100, grow: 2 }, { name: 'minh', hide: true }] }), look('b2.2', at(20))]);
  const { film, cuts } = made(s), plain = made(sketch([drops, raises], [look('b1.1'), look('b2.1'), look('b2.2', at(20))])).film;
  // Its centre 100 further, and twice as large.
  const [mine, other] = [thingAt(film, cuts[1]!, 60, 'thu', 15), thingAt(plain, plain.cuts[1]!, 60, 'thu', 15)];
  assert.ok(Math.abs(mine.head[0] - other.head[0] - 100) < 1 && Math.abs(Math.hypot(mine.matrix[0], mine.matrix[1]) / Math.hypot(other.matrix[0], other.matrix[1]) - 2) < 0.01);
  assert.deepEqual(cuts.map(c => c.things.map(t => t.name)), [['lan', 'minh', 'thu'], ['lan', 'thu'], ['lan', 'minh', 'thu']]);
  assert.deepEqual(cuts[2], plain.cuts[2]);
  // Whoever is enlarged takes along what is stuck to them.
  const stuck = sketch([], [look('b1.1', null, { tweaks: [{ name: 'lan', dx: 50, grow: 1.5 }] }), look('b2.1')], { stages: [{ place: 'phong', placePicture: 'phòng', things: [lan, { ...thu, spot: null, x: 300, y: 400 }] }] });
  assert.deepEqual((({ x, y, size }) => [x, y, size])(made(stuck).cuts[0]!.things[1]!), [350, 300, 150]);
});

test('a shot of somebody leaves air over their head, each size is clearly closer than the one before, and nobody small is blown up', () => {
  const seen = (shot: string, who = lan, closer = 1) => {
    const { x, y, zoom } = made(sketch([], [look('b1.1', null, { camera: { from: { on: ['lan'], shot, closer } } }), look('b2.1')], { stages: [{ place: 'phong', placePicture: 'phòng', things: [who, minh, thu] }] })).cuts[0]!.camera.from;
    return { x, zoom, top: y - 360 / zoom, high: 720 / zoom };
  };
  const top = 200, sizes = ['full', 'medium', 'close'].map(shot => seen(shot));
  for (const closer of [0.9, 1.2]) { const { top: edge, high } = seen('close', lan, closer); assert.ok(top - edge > 0.05 * high, `gần ${closer}: ${edge}`); }
  for (const { top: edge, high } of sizes) assert.ok(top - edge > 0.05 * high && top - edge < 0.12 * high, `${edge} ${high}`);
  const [full, medium, close, detail] = [...sizes, seen('detail')].map(s => s!.zoom);
  assert.ok(medium! / full! > 1.4 && close! / medium! > 1.4 && detail! / close! > 1.4, `${full} ${medium} ${close} ${detail}`);
  assert.ok(sizes[2]!.high > 0.5 * 400, 'cận cảnh thấy từ ngực lên');
  assert.equal(seen('close', { ...lan, size: 150 }).zoom, 4);
});

test('a camera is told whom to look at and how close, and finds them wherever they have got to', () => {
  const cuts = [look('b1.1', null, { camera: { from: { on: ['lan'], shot: 'close' } } }), look('b2.1', null, { camera: { from: { on: ['lan'], shot: 'close' }, to: { on: ['lan', 'minh'], shot: 'full' } } })];
  const { film, cuts: [first, second] } = made(sketch([{ ...walks, lasts: 0.5 }], cuts)), head = (n: number, cut = second!) => thingAt(film, cut, 60, 'lan', n).head;
  assert.ok(first!.camera.from.zoom > 2.5 && Math.abs(first!.camera.from.x - 300) < 5, JSON.stringify(first!.camera));
  assert.ok(Math.abs(second!.camera.from.x - head(0)[0]) < 5, 'Lan đã đi tới 700');
  const { x, zoom } = lookAt(second!, 40), half = 640 / zoom;
  assert.ok(x - half <= 700 - 60 && x + half >= 1000 + 60 && zoom < second!.camera.from.zoom, 'thấy cả hai người');
  const held = made(sketch([], [look('b1.1', null, { camera: { from: { on: ['thu'], shot: 'detail' } } }), look('b2.1')]));
  const letter = thingAt(held.film, held.cuts[0]!, 0, 'thu', 0).head;
  assert.ok(Math.hypot(held.cuts[0]!.camera.from.x - letter[0], held.cuts[0]!.camera.from.y - letter[1]) < 3, 'vật đang cầm ở tay');
  assert.match(wrong(sketch([], [look('b1.1', null, { camera: { from: { on: ['ma'], shot: 'full' } } }), look('b2.1')])), /b1\.1.*không có "ma"/);
});

test('cuts share out their beat by the words they begin at', () => {
  assert.deepEqual(made(sketch([], [look('b1.1'), look('b1.2', { word: 'phong thư' }), look('b2.1')])).cuts.map(c => [c.id, c.beat, c.frames]), [['b1.1', 'b1', 13], ['b1.2', 'b1', 47], ['b2.1', 'b2', 41]]);
  assert.match(wrong(sketch([], [look('b1.1', { word: 'cầm' }), look('b2.1')])), /b1\.1 là cut đầu của b1 nên phải bắt đầu từ đầu beat/);
  assert.match(wrong(sketch([], [look('b1.1'), look('b1.2', { word: 'thư' }), look('b1.3', { word: 'cầm' }), look('b2.1')])), /b1\.3 bắt đầu trước hoặc ngay lúc b1\.2/);
  assert.match(wrong(sketch([], [look('b1.1')])), /b2 chưa có cut nào/);
  assert.match(wrong(sketch([], [look('b1.1', null, { place: 'bep' }), look('b2.1')])), /b1\.1.*chưa bày sân khấu "bep"/);
});

test('noises and effects of the scene go to the cuts they are heard and seen in', () => {
  const more = { effects: [{ start: { beat: 'b1', plus: 1.5 }, lasts: 1, name: 'debris', x: 640, y: 590 }], sounds: [{ start: { after: 'roi' }, name: 'vỡ' }] };
  const { cuts } = made(sketch([raises, drops], [look('b1.1'), look('b1.2', at(50)), look('b2.1'), look('b2.2', at(20))], more));
  // From frame 45 to 75, and a noise at 36 + 30 = 66.
  assert.deepEqual(cuts.map(c => c.effects.map(e => [Math.round(e.at * (c.frames - 1)), Math.round(e.until * (c.frames - 1))])), [[[45, 75]], [[-5, 25]], [[-15, 15]], []]);
  assert.deepEqual(cuts.map(c => c.sounds.map(s => Math.round(s.at * c.frames))), [[], [], [6], []]);
});

test('a change is followed only as far as it is seen', () => {
  const cuts = [look('b1.1'), look('b2.1')], back = { id: 've', who: 'lan', start: { beat: 'b1', plus: 1.6 }, x: 300, size: 400 };
  const before = made(sketch([{ ...walks, lasts: 0.5 }], cuts)).cuts, beats = (actions: object[], all = cuts) => changedBeats(before, made(sketch(actions, all)).cuts);
  assert.deepEqual(beats([{ ...walks, lasts: 0.5 }]), []);
  assert.deepEqual(beats([{ ...walks, lasts: 0.5, x: 800 }]), ['b1', 'b2'], 'chỗ đứng mới được kế thừa');
  assert.deepEqual(beats([{ ...walks, lasts: 0.7 }]), ['b1'], 'đi chậm hơn nhưng tới cùng chỗ');
  assert.deepEqual(changedBeats(made(sketch([back], cuts)).cuts, made(sketch([walks, back].map(a => ({ ...a, lasts: 0.2 })), cuts)).cuts), ['b1'], 'trở về chỗ cũ trước khi hết beat');
  const soft = [look('b1.1'), look('b2.1', null, { enter: 'dissolve' })];
  assert.deepEqual(changedBeats(made(sketch([], soft)).cuts, made(sketch([], [look('b1.1', null, { caption: false }), soft[1]!])).cuts), ['b1', 'b2'], 'mờ dần từ hình đã đổi');
  assert.deepEqual(changedBeats(made(sketch([], cuts)).cuts, made(sketch([], cuts, { sounds: [{ start: { beat: 'b1' }, name: 'gõ' }] })).cuts), [], 'tiếng không đổi hình');
});

test('it is known how the stage stands at any time', () => {
  const s = sketch([walks, raises, drops]), read = (n: number) => stagesAt(s, pack, n)[0]!.things.map(({ name, picture, x, on, spot }) => [name, picture, Math.round(x), on, spot]);
  assert.deepEqual(read(0), [['lan', 'đứng', 300, null, null], ['minh', 'đứng', 1000, null, null], ['thu', 'thư', 0, 'lan', 'tay']]);
  assert.deepEqual(read(100), [['lan', 'giơ tay', 700, null, null], ['minh', 'đứng', 1000, null, null], ['thu', 'thư', 640, null, null]]);
  const gone = sketch([{ id: 'mat', who: 'minh', start: { beat: 'b1' }, opacity: 0 }]);
  assert.deepEqual(stagesAt(gone, pack, 50)[0]!.things.map(t => t.name), ['lan', 'thu']);
  assert.deepEqual(made(gone).cuts.map(c => c.things.map(t => t.name)), [['lan', 'minh', 'thu'], ['lan', 'thu']]);
});

test('life changes with an action, and lasts', () => {
  const { cuts } = made(sketch([{ id: 'noi', who: 'lan', start: { beat: 'b1', plus: 1 }, life: 'talk' }]));
  assert.deepEqual([cuts[0]!.things[0]!.life, cuts[0]!.things[0]!.steps[0]!.life, cuts[1]!.things[0]!.life], ['still', 'talk', 'talk']);
});
