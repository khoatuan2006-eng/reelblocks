// What is held: it sits at a marked spot in every pose, is let go and taken again, and never jumps or changes its size by that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CutDraft, type Mark, type ScenePack, type SceneState, type Taken } from '#contracts';
import { framesDrawTool, type FrameJob, type Frames } from '#engine';
import { thingAt, type Film } from '../packages/engine/stage.ts';
import { momentsOf, notesOn, standing, timed, wrongIn } from '../blocks/scene.direct/rules.ts';
import { colorAt, cut, files, pack, prop, role, room } from './helpers/stage.ts';

const cast: Record<string, Taken> = { lan: role, minh: role, phong: room, thu: prop };
const both: ScenePack = { ...pack, cast: [...pack.cast, { need: { ...pack.cast[0]!.need, id: 'minh' }, asset: role }] };
/** On a body 400 tall with its feet at (400, 600), the hand is at (500, 400) standing, and at (620, 240) with the arm up. */
const marks: Mark[] = [
  { what: 'lan', picture: 'đứng', spot: 'tay', x: 200, y: 200, tilt: 0 },
  { what: 'lan', picture: 'giơ tay', spot: 'tay', x: 260, y: 120, tilt: 90 },
  { what: 'lan', picture: 'đứng', spot: 'lung', x: 150, y: 180, tilt: 0 },
  { what: 'minh', picture: 'đứng', spot: 'tay', x: 200, y: 200, tilt: 0 },
  { what: 'thu', picture: 'thư', spot: 'mep', x: 500, y: 525, tilt: 0 },
  { what: 'thu', picture: 'thư', spot: 'goc', x: 500, y: 525, tilt: 90 },
];
const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 };
const thu = { name: 'thu', what: 'thu', picture: 'thư', x: 0, y: 0, size: 100, on: 'lan', spot: 'tay' };

const filmOf = (things: object[]): Film => ({ cuts: timed([CutDraft.parse(cut('b1.1', { things }))], pack), cast, marks, timing: pack.timing });
/** Middle, longer side and turn of a thing, in whole units. */
function lies(things: object[], moment: number, name = 'thu'): [x: number, y: number, size: number, tilt: number] {
  const film = filmOf(things), one = thingAt(film, film.cuts[0]!, 0, name, moment * 59), [a, b] = one.matrix;
  return [...one.head, Math.hypot(a, b) * 100, (Math.atan2(b, a) * 180) / Math.PI].map(v => Math.round(v) + 0) as [number, number, number, number];
}
const shoot = async (things: object[], moment: number, more: object = {}) => {
  const film = { ...filmOf([]), cuts: timed([CutDraft.parse(cut('b1.1', { things, ...more }))], pack) };
  const { pictures } = (await framesDrawTool(files).call({ film, beats: [], shots: [{ cut: 'b1.1', moment }], sheet: false } satisfies FrameJob)) as Frames;
  return (x: number, y: number) => colorAt(pictures[0]!, x, y);
};

test('what sits at a spot is there in every pose, turned the way the spot points', () => {
  assert.deepEqual(lies([lan, thu], 0), [500, 400, 100, 0]);
  const raises = { ...lan, steps: [{ at: 0.5, until: 0.5, picture: 'giơ tay' }] };
  assert.deepEqual([lies([raises, thu], 0.4), lies([raises, thu], 0.6)], [[500, 400, 100, 0], [620, 240, 100, 90]].map(v => v), 'theo tay sang dáng mới');
  assert.deepEqual(lies([lan, { ...thu, x: 10, y: -20, tilt: 30 }], 0), [510, 380, 100, 30], 'lệch khỏi chỗ gắn');
  assert.deepEqual(lies([lan, { ...thu, spot: 'lung' }], 0), [400, 360, 100, 0]);
});

test('its own grip is what lies at the spot, however it is turned', () => {
  assert.deepEqual(lies([lan, { ...thu, grip: 'mep' }], 0), [550, 400, 100, 0]);
  assert.deepEqual(lies([lan, { ...thu, grip: 'mep', tilt: 90 }], 0), [500, 450, 100, 90]);
});

test('it walks, turns round and grows with its holder', () => {
  const walks = { at: 0, until: 0.5, how: 'steady', x: 800 };
  assert.deepEqual(lies([{ ...lan, steps: [walks] }, thu], 0.25), [700, 400, 100, 0]);
  assert.deepEqual(lies([{ ...lan, steps: [{ at: 0, until: 0.5, size: 800 }] }, thu], 1), [600, 200, 200, 0]);
  const [x, y] = lies([{ ...lan, steps: [{ at: 0.2, until: 0.2, mirror: true }] }, thu], 1);
  assert.deepEqual([x, y], [300, 400], 'quay mặt thì vật sang tay bên kia');
  assert.deepEqual(lies([{ ...lan, mirror: true }, thu], 0).slice(0, 2), [300, 400], 'quay mặt từ đầu cut cũng vậy');
});

test('let go in the middle of a walk, it goes on from where it is and comes to rest where it is told', () => {
  const walks = { ...lan, steps: [{ at: 0, until: 1, how: 'steady', x: 800 }] };
  const drops = { ...thu, steps: [{ at: 0.5, until: 0.8, how: 'fall', on: null, x: 650, y: 590, tilt: 80 }] };
  const [before, after] = [lies([walks, drops], 0.4999), lies([walks, drops], 0.5)];
  before.forEach((v, i) => assert.ok(Math.abs(v - after[i]!) <= 7, `quá một khung hình bước đi lúc tháo: ${before} rồi ${after}`));
  assert.deepEqual([lies([walks, drops], 0.8), lies([walks, drops], 1)], [[650, 590, 100, 80], [650, 590, 100, 80]], 'người đi tiếp, vật ở lại');
});

test('whoever holds it may take another pose at the very moment it changes hands', () => {
  const raises = { ...lan, steps: [{ at: 0.5, until: 0.5, picture: 'giơ tay' }] }, draws = { ...thu, spot: 'lung', steps: [{ at: 0.5, until: 0.5, spot: 'tay' }] };
  assert.deepEqual([lies([raises, draws], 0.48), lies([raises, draws], 0.7)], [[400, 360, 100, 0], [620, 240, 100, 90]]);
  assert.deepEqual(wrongIn(CutDraft.parse(cut('b1.1', { things: [raises, draws] })), both, [], marks), []);
  const lets = [raises, { ...thu, steps: [{ at: 0.5, until: 0.9, on: null, x: 900, y: 600, tilt: 0 }] }];
  assert.deepEqual([lies(lets, 0.48), lies(lets, 0.5)], [[500, 400, 100, 0], [500, 400, 100, 0]], 'rơi từ tay của dáng cũ');
  const turns = [{ ...lan, steps: [{ at: 0.5, until: 0.5, mirror: true }] }, lets[1]!], film = filmOf(turns), next = filmOf(standing(CutDraft.parse(cut('b1.1', { things: turns }))));
  assert.deepEqual(...([[film, 59], [next, 0]] as const).map(([f, n]) => thingAt(f, f.cuts[0]!, 0, 'thu', n).matrix.map(v => Math.round(v * 100) + 0)) as [number[], number[]]);
});

test('taken up, handed over and put on the back, it glides there and keeps its real size', () => {
  const lying = { ...thu, on: null, spot: null, x: 900, y: 600 };
  const takes = [lan, { ...lying, steps: [{ at: 0.2, until: 0.6, how: 'steady', on: 'lan', spot: 'tay' }] }];
  assert.deepEqual([lies(takes, 0.2), lies(takes, 0.4), lies(takes, 0.6), lies(takes, 1)], [[900, 600, 100, 0], [700, 500, 100, 0], [500, 400, 100, 0], [500, 400, 100, 0]]);
  const small = { ...lan, name: 'minh', what: 'minh', x: 1000, size: 200 }, grown = { ...lan, steps: [{ at: 0, until: 0.2, size: 800 }] };
  const gives = [grown, small, { ...thu, steps: [{ at: 0.5, until: 0.7, on: 'minh', spot: 'tay' }] }];
  assert.deepEqual([lies(gives, 0.4), lies(gives, 0.7)], [[600, 200, 200, 0], [1050, 500, 200, 0]], 'sang người nhỏ hơn mà không co lại');
  const sheathes = [lan, { ...thu, steps: [{ at: 0.5, until: 0.5, spot: 'lung' }] }];
  assert.deepEqual([lies(sheathes, 0.4), lies(sheathes, 0.5)], [[500, 400, 100, 0], [400, 360, 100, 0]]);
  const thrown = [lan, { ...thu, steps: [{ at: 0.1, until: 0.4, on: null, x: 900, y: 600, tilt: 0 }, { at: 0.6, until: 0.8, on: 'lan', spot: 'tay' }] }];
  assert.deepEqual([lies(thrown, 0.5), lies(thrown, 0.9)], [[900, 600, 100, 0], [500, 400, 100, 0]], 'ném ra rồi nhặt lại');
});

test('given to someone who faces the other way, it turns round on the way instead of flipping at once', () => {
  const faces = { ...lan, name: 'minh', what: 'minh', x: 900, mirror: true }, film = (grip: string | null) => filmOf([lan, faces, { ...thu, grip, steps: [{ at: 0.2, until: 0.8, how: 'steady', on: 'minh', spot: 'tay' }] }]);
  for (const grip of [null, 'goc']) {
    const all = film(grip), along = Array.from({ length: 60 }, (_, n) => thingAt(all, all.cuts[0]!, 0, 'thu', n)).map(({ matrix: [a, b], head: [x, y] }) => [a * 100, b * 100, x, y]);
    along.slice(1).forEach((now, i) => now.forEach((v, k) => assert.ok(Math.abs(v - along[i]![k]!) < 20, `${grip}, khung ${i + 1}: ${along[i]} rồi ${now}`)));
  }
});

test('it is drawn right before its holder or right behind, and what covers the holder covers it too', async () => {
  const chest = { ...thu, spot: 'lung' }, order = [chest, lan];
  assert.equal(await (await shoot(order, 0))(400, 360), 'thư', 'thứ tự trong danh sách không quyết định');
  assert.equal(await (await shoot([lan, { ...chest, behind: true }], 0))(400, 360), 'thân');
  const draws = [lan, { ...chest, behind: true, steps: [{ at: 0.5, until: 0.5, spot: 'tay', behind: false }] }];
  assert.equal(await (await shoot(draws, 1))(490, 400), 'thư');
  const counter = { covers: [{ over: 'lan', points: [[0, 300], [1280, 300], [1280, 720], [0, 720]] }] };
  assert.equal(await (await shoot([lan, chest], 0, counter))(400, 360), 'phòng');
});

test('a cut that cannot be drawn so is not taken, and it is said why', () => {
  const wrong = (things: object[], known = marks) => wrongIn(CutDraft.parse(cut('b1.1', { things })), both, [], known).join('|');
  const raises = { ...lan, steps: [{ at: 0.5, until: 0.5, picture: 'giơ tay' }] };
  assert.equal(wrong([raises, thu]), '');
  assert.match(wrong([raises, { ...thu, spot: 'lung' }]), /"thu".*"lung".*hình số 2 của "lan".*cast\.mark/);
  assert.equal(wrong([raises, { ...thu, spot: 'lung', steps: [{ at: 0.4, until: 0.4, spot: 'tay' }] }]), '', 'đổi dáng sau khi đã sang tay');
  assert.match(wrong([lan, { ...thu, grip: 'can' }]), /"can".*hình số 1 của "thu"/);
  assert.match(wrong([lan, { ...thu, on: null }]), /"thu" có spot thì phải có on/);
  assert.match(wrong([lan, { ...thu, steps: [{ at: 0, until: 0, on: 'ma', spot: 'tay' }] }]), /không có "ma"/);
  assert.match(wrong([lan, { ...thu, on: null, spot: null, steps: [{ at: 0, until: 0, spot: 'tay' }] }]), /"thu" đang không ở trên ai/);
  assert.match(wrong([lan, thu, { ...thu, name: 'tem', spot: null, on: 'thu' }]), /"tem".*cũng phải có spot/);
  assert.match(wrong([{ ...lan, steps: [{ at: 0, until: 0, on: 'thu', spot: 'mep' }] }, thu]), /vòng tròn/);
  for (const step of [{ on: null }, { on: null, x: 1, y: 1 }, { on: 'lan' }]) assert.throws(() => CutDraft.parse(cut('b1.1', { things: [lan, { ...thu, steps: [{ at: 0, until: 0, ...step }] }] })), /nơi vật dừng lại/);
});

test('the next cut and the next scene know who holds what, and at which spot', () => {
  const walks = { ...lan, steps: [{ at: 0, until: 0.8, x: 700, size: 480 }] };
  const end = (things: object[]) => standing(CutDraft.parse(cut('b1.1', { things })));
  const held = end([walks, thu])[1]!;
  assert.deepEqual([held.on, held.spot, held.x, held.y, held.size], ['lan', 'tay', 0, 0, 120]);
  const cases: Record<string, object[]> = {
    'cầm suốt': [walks, thu],
    'tháo ra': [walks, { ...thu, steps: [{ at: 0.9, until: 1, on: null, x: 640, y: 580, tilt: 45 }] }],
    'nhặt lên': [walks, { ...thu, on: null, spot: null, x: 900, y: 600, steps: [{ at: 0.85, until: 1, on: 'lan', spot: 'tay', tilt: 20 }] }],
    'người quay lại rồi thả': [{ ...lan, steps: [{ at: 0.1, until: 0.1, mirror: true }] }, { ...thu, steps: [{ at: 0.5, until: 0.9, on: null, x: 640, y: 580, tilt: 45 }] }],
  };
  for (const [about, things] of Object.entries(cases)) {
    const film = filmOf(things), next = filmOf(end(things));
    const [then, now] = [thingAt(film, film.cuts[0]!, 0, 'thu', 59), thingAt(next, next.cuts[0]!, 0, 'thu', 0)];
    then.matrix.forEach((v, k) => assert.ok(Math.abs(v - now.matrix[k]!) < (k < 4 ? 0.03 : 12), `${about}, số ${k}: ${v} và ${now.matrix[k]}`));
    const [a, b] = [CutDraft.parse(cut('b1.1', { things })), CutDraft.parse(cut('b2.1', { things: end(things) }))];
    assert.deepEqual(notesOn(b, [a, b], null, pack), [], about);
  }
  assert.deepEqual(end([{ ...lan, steps: [{ at: 0, until: 1, x: -400 }] }, thu]).map(t => t.name), [], 'người đi khỏi thì vật đi theo');
  assert.deepEqual(end([{ ...lan, steps: [{ at: 0.5, until: 1, x: -400 }] }, { ...thu, steps: [{ at: 0.2, until: 0.4, on: null, x: 500, y: 590, tilt: 0 }] }]).map(t => t.name), ['thu'], 'đã tháo thì ở lại');
  const moved = CutDraft.parse(cut('b2.1', { things: [lan, { ...thu, spot: 'lung' }] })), first = CutDraft.parse(cut('b1.1', { things: [lan, thu] }));
  assert.match(notesOn(moved, [first, moved], null, pack).join(), /"thu": cuối b1\.1 ở "tay" của "lan" cỡ 100, đầu b2\.1 ở "lung" của "lan" cỡ 100/);
  const before: SceneState = { marks, places: [{ place: 'phong', scene: 'S00', things: end([lan, thu]) }] };
  assert.deepEqual(notesOn(first, [first], before, pack), []);
});

test('the moment something changes hands is looked at', () => {
  const quick = [lan, { ...thu, steps: [{ at: 0.6, until: 0.62, on: null, x: 900, y: 600, tilt: 0 }, { at: 0.8, until: 0.82, on: 'lan', spot: 'tay' }] }];
  const moments = momentsOf(timed([CutDraft.parse(cut('b1.1', { things: quick }))], pack)[0]!);
  assert.ok(moments.some(m => m >= 0.62 && m <= 0.8), String(moments));
});
