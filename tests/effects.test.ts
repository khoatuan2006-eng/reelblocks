// Effects: what each may lie on, what it does to one layer, and how the layers come together in a frame.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { CutDraft, Effect, EFFECTS, fadeOf, layersOf, misplaced, type Taken, type Thing } from '#contracts';
import { Theatre } from '../packages/engine/draw.ts';
import { drawForeground } from '../packages/engine/effects/index.mjs';
import { faded } from '../packages/engine/fades.ts';
import { around, dissolved, type Running } from '../packages/engine/layers.ts';
import { looked } from '../packages/engine/looks.ts';
import { boxAround, thingAt } from '../packages/engine/stage.ts';
import { timed } from '#sketch';
import { cut, files, pack, prop, role, room } from './helpers/stage.ts';

const thing = (name: string, more: object = {}) => ({ name, on: null, opacity: 1, steps: [], ...more }) as unknown as Thing;
const things = [thing('lan'), thing('thu', { on: 'lan' }), thing('minh')];

test('an effect lies on the whole picture, on the place, on some things, or on all but some', () => {
  const over = (more: object) => layersOf(Effect.parse({ name: 'blur', ...more }), things);
  assert.deepEqual(over({ over: 'place' }), { place: true, names: [] });
  assert.deepEqual(over({ over: 'things', names: ['lan'] }), { place: false, names: ['lan', 'thu'] }, 'thứ cầm trên tay đi theo');
  assert.deepEqual(over({ over: 'things', names: ['minh', 'lan'], held: false }), { place: false, names: ['lan', 'minh'] });
  assert.deepEqual(over({ over: 'others', names: ['lan'] }), { place: true, names: ['minh'] });
  assert.deepEqual(over({ over: 'others', names: ['lan'], held: false }), { place: true, names: ['thu', 'minh'] });
  assert.deepEqual(over({ name: 'shock', over: 'things', names: ['lan'] }), { place: false, names: ['lan'] }, 'dấu không lên phong thư');
  assert.deepEqual(over({}), { place: false, names: [] }, 'cả khung không phải là từng layer');
});

test('an effect where it cannot lie is refused, with the reason', () => {
  const wrong = (more: object) => misplaced(Effect.parse(more), things).join(' | ');
  const fine = [{ name: 'rain', behind: 'lan' }, { name: 'lightning', behind: 'minh' }, { name: 'night' }, { name: 'blur', over: 'place' }, { name: 'gray', over: 'others', names: ['lan'] }, { name: 'outline', over: 'things', names: ['lan', 'minh'] }];
  assert.deepEqual(fine.map(wrong), fine.map(() => ''));
  assert.match(wrong({ name: 'rain', over: 'things', names: ['lan'] }), /rain.*picture/);
  assert.match(wrong({ name: 'aura' }), /aura.*things/);
  assert.match(wrong({ name: 'night', behind: 'lan' }), /night.*behind/);
  assert.match(wrong({ name: 'blur', over: 'things' }), /names/);
  assert.match(wrong({ name: 'blur', names: ['lan'] }), /names/);
  assert.match(wrong({ name: 'blur', over: 'things', names: ['ma'] }), /"ma".*lan, thu, minh/);
  assert.match(wrong({ name: 'rain', behind: 'ma' }), /"ma"/);
  assert.match(wrong({ name: 'rain', at: 0.6, until: 0.4 }), /tắt trước khi bật/);
  assert.match(wrong({ name: 'dissolve', over: 'things', names: ['lan'] }), /"lan" không ẩn hay hiện/);
});

test('dissolving only changes how somebody comes or goes', () => {
  const step = (at: number, until: number, opacity: number) => ({ at, until, opacity });
  assert.deepEqual(fadeOf(thing('a', { steps: [step(0.2, 0.5, 0)] })), { at: 0.2, until: 0.5 });
  assert.deepEqual(fadeOf(thing('a', { opacity: 0, steps: [step(0.1, 0.3, 1)] })), { at: 0.1, until: 0.3 });
  assert.deepEqual([fadeOf(thing('a')), fadeOf(thing('a', { steps: [step(0, 1, 0.5)] }))], [null, null]);
  const goes = [thing('lan', { steps: [step(0.2, 0.5, 0)] }), thing('thu', { on: 'lan' })];
  assert.deepEqual(misplaced(Effect.parse({ name: 'dissolve', over: 'things', names: ['lan'] }), goes), []);
});

test('no effect is listed twice', () => {
  const all = Object.values(EFFECTS).flat();
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, 159);
});

/** 200 x 200 with a square of 100 in the middle, on nothing. */
function square(color: string): Canvas {
  const canvas = createCanvas(200, 200), ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(50, 50, 100, 100);
  return canvas;
}
const run = (more: object): Running => ({ effect: Effect.parse(more), local: 15, frames: 30, p: 0.5, frame: 15 });
const pixel = (c: Canvas, x: number, y: number) => [...c.getContext('2d').getImageData(x, y, 1, 1).data];
const bytes = (c: Canvas) => Buffer.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
const alphas = (c: Canvas) => Buffer.from(bytes(c).filter((_, i) => i % 4 === 3));

test('looks change the colours of a layer and leave its outline', () => {
  const grey = pixel(looked(square('#ff0000'), [run({ name: 'gray' })], 1), 100, 100);
  assert.ok(Math.max(...grey.slice(0, 3)) - Math.min(...grey.slice(0, 3)) <= 1, String(grey));
  const [r, , b] = pixel(looked(square('#ffffff'), [run({ name: 'tint', color: 'blue' })], 1), 100, 100);
  assert.ok(b! > r! + 80, `${r} ${b}`);
  assert.deepEqual(pixel(looked(square('#000000'), [run({ name: 'tint', color: 'blue' })], 1), 100, 100), [0, 0, 0, 255], 'nét đen vẫn đen');
  const lit = (name: string) => pixel(looked(square('#808080'), [run({ name })], 1), 100, 100)[0]!;
  assert.ok(lit('darken') < 90 && lit('brighten') > 160, `${lit('darken')} ${lit('brighten')}`);
  const moving = ['blur', 'pixelate', 'rgb-split', 'glitch', 'wavy', 'dizzy', 'hologram', 'bulge', 'pinch', 'god-rays', 'motion-blur', 'spin-blur', 'zoom-blur', 'reflection', 'pulse-wave', 'twirl', 'tilt-shift', 'bloom'];
  for (const name of EFFECTS.look) if (!moving.includes(name)) assert.ok(alphas(looked(square('#cc8844'), [run({ name, color: 'red' })], 1)).equals(alphas(square('#cc8844'))), name);
  assert.ok(!bytes(looked(square('#cc8844'), [run({ name: 'vivid' })], 1)).equals(bytes(square('#cc8844'))));
  for (const name of EFFECTS.look) assert.ok(bytes(looked(square('#cc8844'), [run({ name, strength: 0 })], 1)).equals(bytes(square('#cc8844'))), `${name}, mạnh 0`);
});

test('brightening burns nothing out: skin stays skin, a black line stays black', () => {
  const lit = (color: string, strength = 1) => pixel(looked(square(color), [run({ name: 'brighten', strength })], 1), 100, 100);
  const [r, , b] = lit('#ffe1cd');
  assert.ok(r! - b! > 15, `da: ${lit('#ffe1cd')}`);
  assert.ok(new Set(lit('#dedcf0').slice(0, 3)).size > 1 && Math.max(...lit('#dedcf0').slice(0, 3)) < 255, `váy: ${lit('#dedcf0')}`);
  assert.deepEqual(lit('#000000', 2), [0, 0, 0, 255]);
});

test('what dissolves shows no straight seams', () => {
  const full = createCanvas(256, 256);
  full.getContext('2d').fillRect(0, 0, 256, 256);
  const a = alphas(dissolved(full, 0.5, [1, 0, 0, 1, 0, 0])), jump = (step: number, other: number) => Array.from({ length: 255 }, (_, i) => Array.from({ length: 256 }, (_, j) => Math.abs(a[i * step + j * other]! - a[(i + 1) * step + j * other]!)).reduce((x, y) => x + y) / 256);
  for (const [name, jumps] of [['dọc', jump(1, 256)], ['ngang', jump(256, 1)]] as const) assert.ok(Math.max(...jumps) < 3 * (jumps.reduce((x, y) => x + y) / 255), `${name}: ${Math.max(...jumps)} so với ${jumps.reduce((x, y) => x + y) / 255}`);
});

test('a poster keeps skin the colour of skin', () => {
  const [r, g, b] = pixel(looked(square('#f2c9a8'), [run({ name: 'poster' })], 1), 100, 100);
  assert.ok(r! > g! && g! > b!, `${r} ${g} ${b}`);
});

test('blurring softens an outline and never the edge of the picture', () => {
  const soft = looked(square('#ff0000'), [run({ name: 'blur' })], 2), full = createCanvas(200, 200);
  assert.ok(pixel(soft, 50, 100)[3]! > 60 && pixel(soft, 50, 100)[3]! < 200, String(pixel(soft, 50, 100)));
  full.getContext('2d').fillRect(0, 0, 200, 200);
  assert.ok(alphas(looked(full, [run({ name: 'blur', strength: 2 })], 2)).every(a => a > 250), 'nền mờ không được lộ mép');
});

test('an outline hugs the shape and a glow fades away from it', () => {
  // Laid under the shape as large as it is, whatever size they were made in.
  const laid = (name: string) => {
    const canvas = createCanvas(200, 200);
    canvas.getContext('2d').drawImage(around(square('#ef4444'), run({ name, color: 'red' }), 1), 0, 0, 200, 200);
    return canvas;
  };
  const line = laid('outline'), glow = laid('glow');
  assert.deepEqual([pixel(line, 48, 100), pixel(line, 10, 100)[3]], [[239, 68, 68, 255], 0]);
  const [near, far] = [pixel(glow, 44, 100)[3]!, pixel(glow, 34, 100)[3]!];
  assert.ok(near > far && far > 0 && near < 255, `${near} ${far}`);
});

test('a layer dissolves in spots, the same ones for everybody', () => {
  const left = (opacity: number, color = '#ff0000') => alphas(dissolved(square(color), opacity, [1, 0, 0, 1, 0, 0])), sum = (a: Buffer) => a.reduce((s, v) => s + v, 0) / 255 / 10000;
  assert.deepEqual([sum(left(1)), sum(left(0))], [1, 0]);
  assert.ok(sum(left(0.5)) > 0.35 && sum(left(0.5)) < 0.65, String(sum(left(0.5))));
  assert.ok(left(0.5).equals(left(0.5, '#0000ff')), 'nếu không, người sau hiện ra qua người trước');
  const whole = left(0.5).filter(a => a > 250).length / 10000;
  assert.ok(whole > 0.3, `còn nguyên hoặc mất hẳn, không nhạt đều: ${whole}`);
});

// Lan is blue with a red face, 200 wide and 400 tall; the letter is yellow; the place is grey.
const cast: Record<string, Taken> = { lan: role, phong: room, thu: prop };
const stage = new Theatre(files);
const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 }, minh = { ...lan, name: 'minh', x: 580 };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 400, y: 450, size: 100, on: 'lan' };
async function frame(more: object, moment = 0.5, drafts: object[] = []): Promise<(x: number, y: number) => number[]> {
  const cuts = timed([cut('b1.1', more), ...drafts].map(d => CutDraft.parse(d)), pack), n = Math.round(moment * (cuts[0]!.frames - 1));
  const canvas = await stage.frame({ cuts, cast, marks: [], timing: pack.timing }, n, 1280);
  return (x, y) => pixel(canvas, x, y).slice(0, 3);
}
const [BLUE, RED, YELLOW, GREY] = [[0, 0, 255], [255, 0, 0], [255, 255, 0], [128, 128, 128]];

test('rain can fall behind somebody', async () => {
  const things = [lan], wet = async (effect: object) => {
    const at = await frame({ things, effects: [{ name: 'rain', strength: 2, ...effect }] }), changed = (x0: number, x1: number, y0: number, y1: number, was: number[]) => {
      let count = 0;
      for (let x = x0; x < x1; x += 2) for (let y = y0; y < y1; y += 2) if (String(at(x, y)) !== String(was)) count++;
      return count;
    };
    return [changed(310, 490, 310, 590, BLUE), changed(700, 1200, 100, 300, GREY)];
  };
  const [behind, before] = [await wet({ behind: 'lan' }), await wet({})];
  assert.equal(behind[0], 0, 'không giọt nào trên người');
  assert.ok(behind[1]! > 20 && before[0]! > 20, `${behind} ${before}`);
});

test('the place can be darkened alone, with the counter that stands before somebody', async () => {
  const covers = [{ over: 'lan', points: [[200, 500], [600, 500], [600, 720], [200, 720]] }];
  const at = await frame({ things: [lan], covers, effects: [{ name: 'darken', over: 'place' }] });
  assert.deepEqual([at(400, 400), at(400, 260)], [BLUE, RED]);
  assert.ok(at(900, 300)[0]! < 80);
  assert.deepEqual(at(400, 550), at(900, 300), 'mảng che tối bằng nền');
});

test('all but one can lose their colour, and what that one holds keeps it', async () => {
  const at = await frame({ things: [lan, minh, thu].map(t => (t.name === 'minh' ? { ...t, x: 800 } : t)), effects: [{ name: 'gray', over: 'others', names: ['lan'] }] });
  assert.deepEqual([at(400, 260), at(400, 450), at(400, 560)], [RED, YELLOW, BLUE]);
  const [r, g, b] = at(800, 560);
  assert.ok(Math.abs(r! - b!) <= 1 && Math.abs(r! - g!) <= 1 && b! < 60, String(at(800, 560)));
});

test('a group has one outline, and nobody changes place for it', async () => {
  const things = [lan, { ...thu, on: null, x: 480 }, minh], effects = [{ name: 'outline', over: 'things', names: ['lan', 'minh'], color: 'green' }];
  const at = await frame({ things, effects }), bare = await frame({ things }), green = ([r, g, b]: number[]) => g! > 180 && r! < 120 && b! < 180;
  assert.ok(green(at(298, 500)) && green(at(682, 500)), `${at(298, 500)} ${at(682, 500)}`);
  // They overlap from 480 to 500: a line there would run through them.
  for (let x = 304; x < 676; x += 2) assert.deepEqual(at(x, 560), bare(x, 560), `x ${x}`);
  assert.deepEqual(at(450, 450), YELLOW, 'thư vẫn nằm trên Lan');
});

test('what lies on a layer follows it under a camera', async () => {
  const wide = async (zoom: number) => {
    const at = await frame({ things: [lan], camera: { from: { x: 400, y: 400, zoom } }, effects: [{ name: 'outline', over: 'things', names: ['lan'], color: 'green' }] });
    let count = 0;
    for (let x = 640 - 100 * zoom - 30; x < 640 - 100 * zoom; x++) if (at(x, 500)[1]! > 170 && at(x, 500)[0]! < 120) count++;
    return count;
  };
  const [near, close] = [await wide(1), await wide(2)];
  assert.ok(near >= 3 && near <= 5 && close >= 7 && close <= 9, `${near} ${close}`);
});

test('somebody dissolves in spots, together with the shadow', async () => {
  const steps = [{ at: 0, until: 1, how: 'steady', opacity: 0 }], effects = [{ name: 'dissolve', over: 'things', names: ['lan'] }];
  const at = await frame({ things: [{ ...lan, steps, shadow: true }], effects }), seen = { whole: 0, gone: 0, between: 0 };
  for (let x = 310; x < 490; x += 3) for (let y = 310; y < 580; y += 3) seen[String(at(x, y)) === String(BLUE) ? 'whole' : String(at(x, y)) === String(GREY) ? 'gone' : 'between']++;
  assert.ok(seen.whole > 1500 && seen.gone > 1500 && seen.between < 1600, JSON.stringify(seen));
  const under = (await frame({ things: [{ ...lan, shadow: true }] }))(400, 606)[0]!;
  assert.ok(at(400, 606)[0]! > under + 10, `${at(400, 606)} ${under}`);
});

test('light around a thing is made on no more of the picture than it needs', () => {
  const cuts = timed([CutDraft.parse(cut('b1.1', { things: [lan, minh, { ...thu, on: null, x: 5000 }] }))], pack), film = { cuts, cast, marks: [], timing: pack.timing };
  const [one, two, away] = ['lan', 'minh', 'thu'].map(name => thingAt(film, cuts[0]!, 0, name, 0)), screen = { width: 1280, height: 720 };
  assert.deepEqual(boxAround([one!], [1, 0, 0, 1, 0, 0], 10, screen), [290, 190, 220, 420]);
  assert.deepEqual(boxAround([one!, two!], [1, 0, 0, 1, 0, 0], 10, screen), [290, 190, 400, 420]);
  assert.deepEqual(boxAround([one!], [2, 0, 0, 2, 0, 0], 10, screen), [590, 390, 420, 330], 'không vượt mép khung hình');
  assert.equal(boxAround([away!], [1, 0, 0, 1, 0, 0], 10, screen), null);
});

test('an aura fades out softly all round, with no straight edge where it was cut off', async () => {
  for (const [size, zoom] of [[100, 1], [400, 1], [400, 2]] as const) {
    const things = [{ ...lan, x: 640, y: 420 + size / 4, size }], camera = { from: { x: 640, y: 400, zoom } };
    const at = await frame({ things, camera, effects: [{ name: 'aura', over: 'things', names: ['lan'], color: 'yellow', strength: 2 }] }), side = (n: number) => at(640 - (size * zoom) / 4 - n, 380)[0]!;
    const steps = Array.from({ length: 200 }, (_, i) => side(i + 4));
    assert.ok(steps[0]! > 150 && steps.at(-1)! <= 129, `${size}: ${steps[0]} ${steps.at(-1)}`);
    assert.ok(steps.slice(1).every((v, i) => Math.abs(v - steps[i]!) < 30), `${size}: ${steps}`);
  }
});

test('each mark, tint and silhouette goes to whom it is meant for', async () => {
  const at = await frame({ things: [lan, { ...minh, x: 900 }, thu], effects: [{ name: 'silhouette', over: 'things', names: ['lan'], color: 'black' }, { name: 'tint', over: 'things', names: ['minh'], color: 'red', strength: 2 }] });
  assert.deepEqual([at(400, 560), at(400, 450)], [[11, 13, 18], [11, 13, 18]], 'thư trên tay cũng tối');
  assert.ok(at(900, 560)[2]! < 100 && at(900, 560)[0]! < 5, String(at(900, 560)));
  const marked = async (effects: object[]) => (await frame({ things: [lan, { ...minh, x: 900 }], effects }));
  const [both, bare] = [await marked([{ name: 'shock', over: 'things', names: ['lan', 'minh'] }]), await marked([])];
  for (const x of [400, 900]) assert.ok(Array.from({ length: 60 }, (_, i) => String(both(x + 28 + i, 220)) !== String(bare(x + 28 + i, 220))).includes(true), `dấu của người ở ${x}`);
});

test('every effect draws, the same each time, and goes on through a change of cuts', async () => {
  const steps = [{ at: 0.2, until: 0.9, opacity: 0 }];
  for (const [kind, names] of Object.entries(EFFECTS)) for (const name of names) {
    const over = kind === 'around' || kind === 'body' || kind === 'fade' || kind === 'mark' ? { over: 'things', names: ['lan'] } : {};
    const cuts = timed([CutDraft.parse(cut('b1.1', { things: [{ ...lan, steps: kind === 'fade' ? steps : [] }], effects: [{ name, ...over, color: 'red' }] }))], pack), film = { cuts, cast, marks: [], timing: pack.timing };
    const [one, two, bare] = [await stage.frame(film, 30, 640), await stage.frame(film, 30, 640), await stage.frame({ ...film, cuts: [{ ...cuts[0]!, effects: [] }] }, 30, 640)];
    assert.ok(bytes(one).equals(bytes(two)), `${name}: hai lần vẽ khác nhau`);
    // One who stands still leaves no trail, and nothing here is pale enough to grow vivid or between two steps of light.
    if (name !== 'trail' && name !== 'vivid' && name !== 'poster') assert.ok(!bytes(one).equals(bytes(bare)), `${name}: không thấy gì`);
  }
  const effects = [{ name: 'darken', over: 'place' }], cuts = timed([cut('b1.1', { things: [], effects }), cut('b2.1', { things: [], enter: 'dissolve', effects })].map(d => CutDraft.parse(d)), pack);
  const mixed = pixel(await stage.frame({ cuts, cast, marks: [], timing: pack.timing }, 66, 1280), 900, 300)[0]!;
  assert.ok(mixed < 80, String(mixed));
});

test('what moves a layer about never opens the edge of the picture', () => {
  const full = createCanvas(200, 200);
  full.getContext('2d').fillRect(0, 0, 200, 200);
  // Light through lines is see-through by nature.
  for (const name of EFFECTS.look) if (name !== 'hologram') assert.ok(alphas(looked(full, [run({ name, strength: 2 })], 2)).every(a => a > 250), name);
});

test('white leaves an effect its own colour, any other paints it', async () => {
  const seen = async (color: string) => {
    const at = await frame({ things: [], effects: [{ name: 'poof', x: 640, y: 360, size: 500, color }] });
    return at(640, 345);
  };
  const [white, red] = [await seen('white'), await seen('red')];
  assert.ok(Math.min(...white) > 180 && red[0]! > 180 && red[1]! < 120, `${white} ${red}`);
});

test('eyes are shut when somebody wakes up or has fainted, and wide open at the other end', async () => {
  const lit = async (name: string, moment: number) => (await frame({ things: [], effects: [{ name }] }, moment))(640, 360)[0]!;
  assert.deepEqual([await lit('waking', 0), await lit('waking', 1), await lit('fainting', 0), await lit('fainting', 1)], [0, 128, 128, 0]);
});

test('whatever way a layer goes, it starts from nothing, ends whole and never leaves its area', () => {
  const layer = square('#cc8844'), area = [30, 30, 140, 140] as const, way = (name: Effect['name'], opacity: number) => bytes(faded(name, layer, opacity, [1, 0, 0, 1, 0, 0], area));
  const apart = (a: Buffer, b: Buffer) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length;
  for (const name of EFFECTS.fade) {
    const [none, whole, ...between] = [0, 1, 0.2, 0.5, 0.8].map(opacity => way(name, opacity)) as [Buffer, Buffer, ...Buffer[]];
    assert.ok(none.reduce((sum, v) => sum + v, 0) / none.length < 1, `${name}: lúc đầu đã có`);
    assert.ok(apart(whole, bytes(layer)) < 2, `${name}: lúc cuối chưa đủ, lệch ${apart(whole, bytes(layer))}`);
    assert.ok(between.some(half => apart(half, whole) > 0.5 && apart(half, none) > 0.5), `${name}: giữa chừng không thấy gì`);
    for (const half of between) for (let i = 0; i < 200; i++) assert.equal(half[4 * (200 * i + 10) + 3], 0, `${name}: tràn ra ngoài`);
  }
});

test('leaves, sunbeams and mist are never blurred frame by frame, yet move and have soft edges', () => {
  for (const preset of ['leaves-edge', 'sunbeams', 'mist-low']) {
    const at = (frame: number, opacity = 1) => {
      const canvas = createCanvas(1920, 1080), ctx = canvas.getContext('2d');
      const watched = new Proxy(ctx, {
        get: (on, key) => { const value = Reflect.get(on, key, on); return typeof value === 'function' ? value.bind(on) : value; },
        set: (on, key, value) => { assert.notEqual(key, 'filter', `${preset}: làm mờ cả khung hình thì mỗi khung mất tới một giây`); return Reflect.set(on, key, value, on); },
      });
      drawForeground(watched, { preset, opacity, frame });
      return Buffer.from(canvas.data());
    };
    const first = at(0), solid = new Set<number>();
    for (let i = 3; i < first.length; i += 4) solid.add(first[i]!);
    assert.ok(Math.max(...solid) > 40, `${preset}: phải thấy được`);
    assert.ok(solid.size > 25, `${preset}: mép phải mềm`);
    assert.ok(first.equals(at(0)), `${preset}: cùng một khung thì cùng một hình`);
    assert.ok(!first.equals(at(60)), `${preset}: phải cử động`);
    assert.ok(at(0, 0).equals(Buffer.alloc(first.length)), `${preset}: tắt hẳn thì không còn gì`);
  }
});
