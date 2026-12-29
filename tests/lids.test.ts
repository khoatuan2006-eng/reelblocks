// Blinking: which faces may, what they look like then, and when it happens.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas, loadImage, type Canvas, type SKRSContext2D as Context } from '@napi-rs/canvas';
import { CutDraft, type Box, type Taken } from '#contracts';
import { Theatre } from '../packages/engine/draw.ts';
import { guides, lidsOf, sleepOf } from '../packages/engine/lids.ts';
import { thingAt, type Film } from '../packages/engine/stage.ts';
import { timed } from '#sketch';
import { cut, files, pack, role, room } from './helpers/stage.ts';

const W = 120, H = 90, INK = '#101010', EYES = [35, 85] as const, box: Box = [90, 105, 210, 195];
const line = (ctx: Context, points: number[][], width = 5, color = INK) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x!, y!);
  ctx.stroke();
};
/** An iris inside a dark rim, wide open. */
const open = (ctx: Context) => {
  for (const x of EYES) {
    for (const [color, w, h] of [[INK, 14, 18], ['#4080ff', 9, 12]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, 45, w, h, 0, 0, 7);
      ctx.fill();
    }
  }
};
const flat = (ctx: Context) => EYES.forEach(x => line(ctx, [[x - 15, 48], [x + 15, 48]]));
const brows = (ctx: Context, y = 12) => EYES.forEach(x => line(ctx, [[x - 13, y], [x + 13, y]], 4));
const face = (...draw: ((ctx: Context) => void)[]) => {
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  line(ctx, [[52, 80], [68, 80]], 3);
  for (const one of draw) one(ctx);
  return canvas;
};
const mask = async (canvas: Canvas) => ({ image: await loadImage(canvas.toBuffer('image/png')), box });
const colour = (canvas: Canvas, x: number, y: number) => ((d: Uint8ClampedArray) => (d[3]! < 100 ? '' : d[2]! > 200 && d[0]! < 100 ? 'tròng mắt' : d[0]! > 200 && d[1]! < 90 ? 'đỏ' : d[0]! > 200 ? 'hồng' : 'đen'))(canvas.getContext('2d').getImageData(x, y, 1, 1).data);

const calm = face(open, brows), asleep = face(flat, c => brows(c, 10));
const blinked = async (drawn: Canvas) => lidsOf(await mask(drawn), (await mask(calm).then(async rest => sleepOf(rest, [await mask(asleep)])))!);

test('a blink puts shut eyes where the open ones were, and leaves brows, mouth and signs alone', async () => {
  const vein = (c: Context) => line(c, [[30, 62], [40, 70]], 4, '#e01830'), lids = (await blinked(face(open, brows, vein)))!;
  assert.deepEqual([colour(lids.shut, 35, 35), colour(lids.shut, 35, 48), colour(lids.shut, 35, 12), colour(lids.shut, 60, 80), colour(lids.shut, 36, 67)], ['', 'đen', 'đen', 'đen', 'đỏ']);
  assert.deepEqual([colour(lids.half, 35, 30), colour(lids.half, 35, 50), colour(lids.half, 35, 12)], ['', 'tròng mắt', 'đen'], 'mắt khép dần từ trên xuống');
  assert.deepEqual(lids.box, box);
});

test('a face holds still when its eyes are not plainly open, or a blink would take something away', async () => {
  const crossed = (c: Context) => (line(c, [[22, 30], [48, 45], [22, 60]], 7), line(c, [[98, 30], [72, 45], [98, 60]], 7));
  const blush = (c: Context) => ((c.fillStyle = 'rgba(255,150,160,0.9)'), c.fillRect(8, 55, 104, 14));
  const cases = {
    'đã nhắm': face(flat, brows), 'nhắm một mắt': face(c => (c.save(), c.beginPath(), c.rect(0, 0, 60, H), c.clip(), open(c), c.restore()), c => line(c, [[70, 48], [100, 48]]), brows),
    'hai mắt chữ X': face(crossed, brows), 'lông mày chạm mắt': face(open, c => brows(c, 27)), 'má đỏ dính vào mắt': face(blush, open, brows), 'không có mắt': face(brows),
  };
  for (const [about, drawn] of Object.entries(cases)) assert.equal(await blinked(drawn), null, about);
});

test('shut eyes are believed only when they are drawn shut, whatever the face is called', async () => {
  assert.equal(sleepOf(await mask(calm), [await mask(face(open, brows))]), null);
  assert.ok(sleepOf(await mask(calm), [await mask(face(open, brows)), await mask(asleep)]), 'thử tiếp mặt sau');
  const { calm: rest, shut } = guides(['生气', '微笑', '闭眼 开口', '闭眼无奈', '大笑'].map(name => ({ name })));
  assert.deepEqual([rest!.name, shut.map(s => s.name)], ['微笑', ['闭眼 开口', '闭眼无奈']]);
});

const put = (name: string, canvas: Canvas) => ({ name, picture: files.put(canvas.toBuffer('image/png'), 'png'), box, set: 'chính' });
const lan: Taken = { ...role, faces: [put('微笑', calm), put('生气', face(open, c => brows(c, 16))), put('闭眼', asleep)] };
const film = (thing: object): Film => {
  const cuts = timed([CutDraft.parse(cut('b1.1', { caption: false, things: [{ name: 'lan', what: 'lan', picture: 'đứng', face: '微笑', x: 640, y: 700, size: 600, ...thing }] })), CutDraft.parse(cut('b2.1', { things: [] }))], pack);
  return { cuts, cast: { lan, phong: room }, marks: [], timing: pack.timing };
};
const seen = (f: Film, local: number, start = 0) => thingAt(f, f.cuts[0]!, start, 'lan', local);

test('a face gives way to another behind shut eyes, and is there from its own frame on', () => {
  const f = film({ steps: [{ at: 0.5, until: 0.5, face: '生气' }] }), change = Math.ceil(0.5 * (f.cuts[0]!.frames - 1));
  const around = [-3, -2, -1, 0, 1, 2, 3].map(d => seen(f, change + d));
  assert.deepEqual(around.map(s => s.blink?.lid ?? null), [null, 'half', 'shut', 'shut', 'shut', 'half', null]);
  assert.deepEqual(around.map(s => s.parts[1]!.name), ['微笑', '微笑', '微笑', '生气', '生气', '生气', '生气']);
  assert.equal(seen(film({ steps: [{ at: 0, until: 0, face: '生气' }] }), 0).blink, null, 'đổi ngay đầu cut thì không ai thấy mặt cũ');
  assert.equal(seen(film({ steps: [{ at: 0.5, until: 0.5, face: '微笑' }] }), change).blink, null, 'vẫn mặt đó');
});

test('whoever is alive blinks now and then, the same way every time, and what is still never does', () => {
  const starts = (thing: object) => Array.from({ length: 3000 }, (_, n) => n).filter(n => n > 0 && seen(film(thing), 30, n).blink && !seen(film(thing), 30, n - 1).blink);
  const all = starts({ life: 'breathe' }), gaps = all.slice(1).map((n, i) => n - all[i]!);
  assert.ok(gaps.length > 20 && Math.min(...gaps) >= 36 && Math.max(...gaps) <= 156, gaps.join());
  assert.ok(new Set(gaps).size > 8, 'không đều như máy');
  assert.deepEqual(starts({ life: 'breathe' }), all);
  assert.deepEqual([starts({ life: 'still' }), starts({ life: 'breathe', face: null })], [[], []]);
});

test('a video shows the blink, a still picture never does', async () => {
  const f = film({ steps: [{ at: 0.5, until: 0.5, face: '生气' }] }), change = Math.ceil(0.5 * (f.cuts[0]!.frames - 1));
  // The eye at (35, 35) of the face, on a body 200 tall that stands 600 tall at (640, 700).
  const at = async (stage: Theatre, n: number) => [...(await stage.frame(f, n, 1280)).getContext('2d').getImageData(640 + (90 + 35 - 150) * 3, 700 + (105 + 38 - 300) * 3, 1, 1).data.slice(0, 3)].join();
  const [still, moving] = [new Theatre(files), new Theatre(files, { blinks: true })];
  assert.deepEqual([await at(still, change), await at(moving, change), await at(moving, change + 5)], ['64,128,255', '0,0,255', '64,128,255'], 'tròng mắt, da mặt, tròng mắt');
});

test('two people drawn with the same face each blink, though it lies elsewhere on them', async () => {
  const f = film({ steps: [{ at: 0.5, until: 0.5, face: '生气' }] }), change = Math.ceil(0.5 * (f.cuts[0]!.frames - 1));
  const moved = { ...lan, faces: lan.faces.map(m => ({ ...m, box: [m.box[0] + 40, m.box[1] + 60, m.box[2] + 40, m.box[3] + 60] as Box })) }, other: Film = { ...f, cast: { ...f.cast, lan: moved } };
  const drawn = async (stage: Theatre, some: Film) => Buffer.from((await stage.frame(some, change, 480)).data()), one = new Theatre(files, { blinks: true });
  await drawn(one, f);
  const alone = await drawn(new Theatre(files, { blinks: true }), other);
  assert.ok(!alone.equals(await drawn(new Theatre(files), other)), 'có chớp');
  assert.ok((await drawn(one, other)).equals(alone));
});
