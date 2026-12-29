// Sound and video as files: what is heard when, and what a finished film holds.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Runner, Store, type Thinker, type Tool } from '#core';
import { CutDraft, type ScenePack, type ScenePlan, type SceneVideo } from '#contracts';
import { filmBeatTool, filmJoinTool, filmSceneTool, partOf, type BeatFilm, type Film } from '#engine';
import { hum } from '../apps/cli/example.ts';
import sceneRender from '../blocks/scene.render/block.ts';
import videoRender from '../blocks/video.render/block.ts';
import { timed } from '#sketch';
import { Theatre } from '../packages/engine/draw.ts';
import { Crew, piecesOf } from '../packages/engine/crew.ts';
import { loudness, mixed, RATE, type Mix, type Sound } from '../packages/engine/sound.ts';
import { cut, files, pack } from './helpers/stage.ts';

/** A plain note, as loud in both ears. */
const note = (seconds: number, size = 0.1, pitch = 1000): Sound => Float32Array.from({ length: Math.round(seconds * RATE) * 2 }, (_, i) => size * Math.sin((2 * Math.PI * pitch * (i >> 1)) / RATE));
const part = (sound: Sound, from: number, until: number): Sound => sound.slice(Math.round(from * RATE) * 2, Math.round(until * RATE) * 2);
const level = (sound: Sound, from: number, until: number): number => loudness(part(sound, from, until)).overall;
const near = (got: number, want: number, about: string) => assert.ok(Math.abs(got - want) < 0.7, `${about}: ${got.toFixed(1)}, cần ${want}`);
const empty: Mix = { seconds: 4, voices: [], hits: [], beds: [] };

test('loudness is what BS.1770 says it is', () => {
  // Its own yardstick: a full 997 Hz note in one ear is -3.01, so one of 0.1 in both is -20.
  near(loudness(note(3)).overall, -20, 'nốt thường');
  near(loudness(note(3, 0.01)).overall, -40, 'nốt nhỏ');
  const pauses = new Float32Array(RATE * 2 * 6);
  pauses.set(note(2), 0);
  near(loudness(pauses).overall, -20, 'quãng lặng không tính');
  near(loudness(note(0.1)).loudest, -26, 'tiếng ngắn nghe nhỏ hơn');
  assert.equal(loudness(new Float32Array(RATE)).overall, -70);
});

test('voices are as loud as each other, however they were recorded', () => {
  for (const size of [0.01, 0.4]) near(loudness(mixed({ ...empty, voices: [{ sound: note(3, size), at: 0.5 }] })).overall, -15, `giọng thu ở ${size}`);
});

test('music steps back under a voice and returns after it, but not in a short breath', () => {
  // Heard alone the music would be the same everywhere, so what changes is the stepping back.
  const music = { sound: note(2, 0.3), kind: 'music', from: 0, until: 10, volume: 1 } as const;
  const out = mixed({ ...empty, seconds: 10, voices: [{ sound: new Float32Array(RATE * 2 * 2), at: 3 }, { sound: new Float32Array(RATE * 2), at: 5.4 }], beds: [music] });
  near(level(out, 1, 2.6), -25, 'chưa ai nói');
  near(level(out, 3.2, 4.8), -31, 'đang nói');
  near(level(out, 4.9, 5.5), -31, 'lấy hơi');
  near(level(out, 7, 8.8), -25, 'nói xong');
  assert.ok(level(out, 9.8, 10) < -35, 'tắt dần ở cuối');
});

test('a short sound runs on without a hole, and a hit falls where it was put', () => {
  const out = mixed({ ...empty, beds: [{ sound: note(0.8), kind: 'place', from: 0, until: 4, volume: 1 }], hits: [{ sound: note(0.3), at: 2, volume: 1 }] });
  for (let t = 0.5; t < 1.9; t += 0.1) assert.ok(level(out, t, t + 0.1) > -42, `có lỗ ở ${t.toFixed(1)}`);
  assert.ok(level(out, 2, 2.3) > level(out, 1.5, 1.8) + 8 && level(out, 2.5, 2.8) < level(out, 2, 2.3) - 8);
});

test('nothing is ever too loud to fit', () => {
  const out = mixed({ ...empty, voices: [{ sound: note(3), at: 0 }], hits: Array.from({ length: 6 }, () => ({ sound: note(1), at: 1, volume: 2 })) });
  assert.ok(out.every(v => Math.abs(v) <= 0.86));
});

const noThinker = () => ({}) as Thinker;
const runner = () => new Runner({ store: new Store(':memory:'), tools: [filmBeatTool(files, ':memory:'), filmSceneTool(files), filmJoinTool(files)], limits: { render: 1, look: 1 }, thinkerFor: noThinker });
const voiced = (seconds: number): ScenePack => ({ ...pack, timing: { ...pack.timing, beats: pack.timing.beats.map(b => ({ ...b, file: files.put(hum(seconds), 'wav') })) } });
const plan = (more: object = {}): ScenePlan => ({
  scene: 'S01',
  cuts: timed([cut('b1.1', { caption: false }), cut('b2.1', { caption: false, things: [], ...more })].map(c => CutDraft.parse(c)), pack).map(c => ({ ...c, sounds: [] })),
  marks: [],
  music: [],
});
// A temporary folder of its own, or the films that other tests make at the same time are counted too.
const own = join(files.folder, 'tam');
mkdirSync(own);
Object.assign(process.env, { TEMP: own, TMP: own, TMPDIR: own });
const leftOver = () => readdirSync(tmpdir()).filter(n => n.startsWith('reelblocks-film-')).length;

/** One pixel of frame `n`, read back from the video. */
function seen(file: string, n: number, x: number, y: number): number[] {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', files.pathOf(file), '-vf', `select=eq(n\\,${n}),crop=2:2:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  return [...stdout.subarray(0, 3)];
}
function heard(file: string): Sound {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', files.pathOf(file), '-f', 'f32le', '-ar', String(RATE), '-ac', '2', 'pipe:1'], { maxBuffer: 1e8 });
  return new Float32Array(new Uint8Array(stdout).buffer);
}
const like = (got: number[], want: number[], about: string) => assert.ok(got.length === 3 && got.every((v, i) => Math.abs(v - want[i]!) < 14), `${about}: ${got}`);

test('a scene becomes a video with every frame in its place, and scenes join into a film', async () => {
  const before = leftOver(), run = runner();
  const talk = voiced(0.8), late = { ...talk, timing: { ...talk.timing, beats: talk.timing.beats.map(b => ({ ...b, before: 15 })) } };
  const { video } = (await run.run(sceneRender, { pack: late, plan: plan() })).outputs;
  assert.equal(video.frames, 101);
  assert.ok(Math.abs(video.loudness + 15) < 2, String(video.loudness));
  // Each voice waits half a second in its own beat; the second beat starts at 2 seconds.
  const sound = heard(video.file);
  for (const [from, until, speaks] of [[0, 0.45, false], [0.55, 1.25, true], [1.4, 2.45, false], [2.55, 3.25, true]] as const) assert.equal(loudness(part(sound, from, until)).loudest > -50, speaks, `${from} đến ${until} giây`);
  // The blue body stands at (400, 590) of 1280 x 720, up to the last frame of the first cut and not one longer.
  like(seen(video.file, 59, 600, 880), [0, 0, 255], 'khung cuối của cut đầu');
  like(seen(video.file, 60, 600, 880), [128, 128, 128], 'khung đầu của cut sau');

  const film = (await run.run(videoRender, { scenes: [video, { ...video, scene: 'S02' }] })).outputs.video;
  assert.deepEqual([film.frames, film.scenes], [202, [{ scene: 'S01', from: 0, frames: 101 }, { scene: 'S02', from: 101, frames: 101 }]]);
  like(seen(film.file, 101 + 59, 600, 880), [0, 0, 255], 'cảnh sau khớp từng khung');
  like(seen(film.file, 101 + 60, 600, 880), [128, 128, 128], 'cảnh sau khớp từng khung');
  assert.equal(leftOver(), before, 'dọn hết file tạm');
});

test('a scene that cannot be right is refused, with the reason', async () => {
  const refused = (given: { pack: ScenePack; plan: ScenePlan }, why: RegExp) => assert.rejects(runner().run(sceneRender, given), why);
  const good = plan(), short = { ...good, cuts: good.cuts.map((c, i) => (i ? { ...c, frames: c.frames - 1 } : c)) };
  await refused({ pack: voiced(1), plan: { ...good, scene: 'S02' } }, /là của S02/);
  await refused({ pack: voiced(1), plan: short }, /không dài bằng lời đọc ở b2/);
  await refused({ pack, plan: good }, /ffmpeg hỏng/);
  const silent = files.put(hum(1).map((v, i) => (i < 44 ? v : 0)), 'wav');
  await refused({ pack: { ...pack, timing: { ...pack.timing, beats: pack.timing.beats.map(b => ({ ...b, file: silent })) } }, plan: good }, /không có tiếng/);
  const lost = plan({ things: [{ name: 'lan', what: 'lan', picture: 'bay', face: null, x: 1, y: 1, size: 400 }] });
  await refused({ pack: voiced(1), plan: lost }, /khung 6\d: /);
});

test('a film is not made of nothing, nor of the same scene twice', async () => {
  const one: SceneVideo = { scene: 'S01', file: files.put(new Uint8Array([1]), 'mp4'), frames: 10, loudness: -15 };
  await assert.rejects(runner().run(videoRender, { scenes: [] }), /Chưa có cảnh/);
  await assert.rejects(runner().run(videoRender, { scenes: [one, one] }), /hai lần: S01/);
});

test('only the beats whose pictures changed are drawn again, and a beat that comes in softly goes by the one before it', async () => {
  const beat = filmBeatTool(files, ':memory:'), drawn: string[] = [];
  const watched: Tool = { ...beat, call: async input => { const made = await beat.call(input) as BeatFilm; if (!made.reused) drawn.push(input.beat); return made; } };
  const run = new Runner({ store: new Store(':memory:'), tools: [watched, filmSceneTool(files)], limits: { render: 1, look: 1 }, thinkerFor: noThinker }), talk = voiced(0.8);
  const redrawn = async (plan: ScenePlan) => { drawn.length = 0; await run.run(sceneRender, { pack: talk, plan }); return [...drawn]; };
  const alter = (from: ScenePlan, beat: string, change: object): ScenePlan => ({ ...from, cuts: from.cuts.map(c => (c.beat === beat ? { ...c, ...change } : c)) });
  const first = plan(), look = { camera: { from: { x: 600, y: 360, zoom: 1.2 }, to: null, how: 'ease' } }, soft = alter(first, 'b2', { enter: 'dissolve' });
  assert.deepEqual(await redrawn(first), ['b1', 'b2']);
  assert.deepEqual(await redrawn(alter(first, 'b2', look)), ['b2']);
  assert.deepEqual(await redrawn(alter(first, 'b1', look)), ['b1']);
  assert.deepEqual(await redrawn(alter(first, 'b1', { sounds: [{ name: 'gõ', at: 0.5, volume: 1, file: files.put(hum(0.2), 'wav') }] })), [], 'thêm tiếng thì hình giữ nguyên');
  assert.deepEqual(await redrawn(soft), ['b2']);
  assert.deepEqual(await redrawn(alter(soft, 'b1', look)), ['b2'], 'b1 kiểu này đã vẽ rồi, còn b2 mờ dần từ nó');
});

test('a beat by itself is drawn exactly as within its scene', async () => {
  const talk = voiced(0.8), cuts = plan({ caption: true, enter: 'dissolve', things: [{ name: 'lan', what: 'lan', picture: 'đứng', face: null, x: 500, y: 590, size: 400, life: 'breathe' }] }).cuts.map(({ sounds: _, ...c }) => c);
  const film: Film = { cuts, marks: [], timing: talk.timing, cast: Object.fromEntries(talk.cast.map(c => [c.need.id, c.asset])) }, { beats } = talk.scene;
  const stage = new Theatre(files, { blinks: true });
  for (const [beat, frames] of [['b1', [0, 30, 59]], ['b2', [60, 63, 80, 100]]] as const) {
    const { film: part, from, until } = partOf(film, beat);
    assert.deepEqual([from, until], beat === 'b1' ? [0, 60] : [60, 101]);
    for (const n of frames) assert.ok(Buffer.from((await stage.frame(film, n, 480, beats)).data()).equals(Buffer.from((await stage.frame(part, n, 480, beats)).data())), `${beat}, khung ${n}`);
  }
  assert.deepEqual(partOf({ ...film, cuts: cuts.map(c => ({ ...c, enter: 'cut' })) }, 'b2').film.cuts.map(c => c.id).includes('b1.1'), false, 'không chuyển mờ thì không dính tới beat trước');
});

test('a place that is kept for the next frame looks as if it were drawn anew', async () => {
  const tint = { name: 'tint', color: 'red', over: 'place', at: 0.3, until: 1 }, turn = { from: { x: 600, y: 360, zoom: 1.2 }, to: { x: 640, y: 360, zoom: 1.4 }, how: 'ease' };
  const film = (more: object): Film => ({ cuts: plan(more).cuts.map(({ sounds: _, ...c }) => c), marks: [], timing: pack.timing, cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])) });
  const drawn = async (stage: Theatre, some: Film, n: number) => Buffer.from((await stage.frame(some, n, 480)).data()), kept = new Theatre(files);
  // Before the colour, while it comes, and when it is all there; then the same under a camera that moves, and back.
  for (const [some, frames] of [[film({ effects: [tint] }), [61, 62, 63, 73, 74, 75, 95, 96, 97]], [film({ effects: [tint], camera: turn }), [95, 96]], [film({}), [96, 97, 98]]] as const) {
    for (const n of frames) assert.ok((await drawn(kept, some, n)).equals(await drawn(new Theatre(files), some, n)), `khung ${n}`);
  }
  assert.ok(!(await drawn(kept, film({ effects: [tint] }), 62)).equals(await drawn(kept, film({ effects: [tint] }), 96)), 'có đổi màu');
});

test('the pieces of a beat are cut small enough to share out, and none is left out', () => {
  assert.deepEqual(piecesOf(10, 20, 3), [[10, 20]]);
  assert.deepEqual(piecesOf(0, 100, 3), [[0, 17], [17, 34], [34, 51], [51, 68], [68, 85], [85, 100]]);
  const long = piecesOf(5, 905, 3);
  assert.ok(long.every(([from, until], i) => until - from <= 60 && from === (i ? long[i - 1]![1] : 5)) && long.at(-1)![1] === 905);
});

test('the painters stay for the next beat, also after one that could not be drawn, and leave when nothing comes', async () => {
  const good = plan(), film: Film = { cuts: good.cuts, marks: [], timing: pack.timing, cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])) };
  const crew = new Crew(files.folder, { idle: 300, size: 2 }), out = (n: number) => join(own, `doan-${n}.mp4`), job = { film, beats: [], from: 0, until: 40 };
  const parts = await crew.film(job, n => out(n)), first = crew.painters;
  assert.ok(parts.length > 1 && first.length === 2);
  const lost = { ...film, cuts: film.cuts.map(c => ({ ...c, things: [{ ...film.cuts[0]!.things[0]!, picture: 'bay' }] })) };
  await assert.rejects(crew.film({ ...job, film: lost }, n => out(n + 10)), /^Error: khung \d+: .*bay/);
  await crew.film(job, n => out(n + 20));
  assert.deepEqual(crew.painters, first);
  await new Promise(r => setTimeout(r, 1500));
  assert.deepEqual(crew.painters, []);
  // Called back when there is work again.
  await crew.film(job, n => out(n + 30));
  assert.equal(crew.painters.length, 2);
  // One that died while it had nothing to do is not given work.
  const [gone] = crew.painters;
  process.kill(gone!);
  await new Promise(r => setTimeout(r, 200));
  await crew.film(job, n => out(n + 40));
  assert.ok(!crew.painters.includes(gone!));
  crew.close();
  assert.deepEqual(crew.painters, []);
});
