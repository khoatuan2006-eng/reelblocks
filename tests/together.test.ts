// Effects and things that are held, made apart from each other: an effect goes by who holds a thing at that moment, and by the order things are drawn in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { CutDraft, type Mark, type Taken } from '#contracts';
import { timed } from '../blocks/scene.direct/rules.ts';
import { Theatre } from '../packages/engine/draw.ts';
import { cut, files, pack, prop, role, room } from './helpers/stage.ts';

const cast: Record<string, Taken> = { lan: role, minh: role, phong: room, thu: prop }, stage = new Theatre(files);
/** The hand is 100 to the right of the middle and 200 above the feet: half of what it holds shows beside the body. */
const marks: Mark[] = ['lan', 'minh'].map(what => ({ what, picture: 'đứng', spot: 'tay', x: 200, y: 200, tilt: 0 }));
const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 }, minh = { ...lan, name: 'minh', what: 'minh', x: 900 };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 0, y: 0, size: 100, on: 'lan', spot: 'tay' };

async function frame(things: object[], effects: object[], moment = 0.5): Promise<(x: number, y: number) => string> {
  const cuts = timed([CutDraft.parse(cut('b1.1', { things, effects }))], pack), canvas = await stage.frame({ cuts, cast, marks, timing: pack.timing }, Math.round(moment * (cuts[0]!.frames - 1)), 1280);
  const flat = createCanvas(canvas.width, canvas.height), ctx = flat.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  return (x, y) => String([...ctx.getImageData(x, y, 1, 1).data].slice(0, 3));
}
const YELLOW = '255,255,0';

test('an effect on somebody leaves a thing alone once it is in other hands, and takes it up with the new ones', async () => {
  const given = { ...thu, steps: [{ at: 0.4, until: 0.5, on: 'minh', spot: 'tay' }] }, dark = (who: string) => [{ name: 'silhouette', over: 'things', names: [who], color: 'black' }];
  const letter = async (who: string, moment: number, x: number) => (await frame([lan, minh, given], dark(who), moment))(x, 400) === YELLOW;
  assert.deepEqual([await letter('lan', 0.2, 530), await letter('lan', 0.9, 1030)], [false, true], 'Lan tối: thư tối khi còn trên tay Lan, sáng khi đã sang Minh');
  assert.deepEqual([await letter('minh', 0.2, 530), await letter('minh', 0.9, 1030)], [true, false], 'Minh tối: ngược lại');
});

test('rain behind somebody is behind what they carry on their back too', async () => {
  const things = [lan, { ...thu, behind: true }], [wet, dry] = [await frame(things, [{ name: 'rain', behind: 'lan', strength: 2 }]), await frame(things, [])];
  let drops = 0, seen = 0;
  for (let x = 505; x < 546; x++) for (let y = 385; y < 415; y++) if (dry(x, y) === YELLOW) seen++, (drops += Number(wet(x, y) !== YELLOW));
  assert.ok(seen > 300, `thấy ${seen} điểm của thư`);
  assert.equal(drops, 0, 'không giọt nào trên vật đeo sau lưng');
});

test('light around somebody lies under what they carry on their back', async () => {
  const at = await frame([lan, { ...thu, behind: true }], [{ name: 'outline', over: 'things', names: ['lan'], color: 'green', strength: 2 }]);
  assert.deepEqual([at(515, 400), at(530, 400)], [YELLOW, YELLOW]);
});
