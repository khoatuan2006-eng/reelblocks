// flows/film.flow.json with every real block, from a story in plain text to one video. The agents and the voice are
// played by code; the user's decisions are made here, in a store that is thrown away.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { voiceTool } from '#audio';
import { Flow, Runner, Store, type AgentJob, type Part, type Ports, type Step, type Thinker, type Tool } from '#core';
import type { CastingLock, LibraryFile, SceneState, StorySource, Taken, TimingLock, Video, Voice } from '#contracts';
import { castGripsTool, castSheetTool, castSpotsTool, filmBeatTool, filmJoinTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { HandBook, handsMarkTool, handsReadTool } from '#knowledge';
import { hum } from '../apps/cli/example.ts';
import { endingBefore, endingOf, endingsAfter, keptAfter, knownOf } from '../apps/cli/series.ts';
import { shelf } from '../apps/cli/shelf.ts';
import { files, lanHere, prop, role, room, stage, view } from './helpers/stage.ts';

const handTools = (book = new HandBook(':memory:')) => [handsReadTool(book), handsMarkTool(book)];

const source: StorySource = { title: 'Bức thư', text: 'Lan cầm phong thư.\n\n"Ai bảo anh đến đây?" cô hỏi.\n\nTối hôm ấy, Lan vẫn ngồi đó...' };
const voice: Voice = { id: 'thu.Lan', speed: 1, pad: 10 };
const see = (kind: string, what: string, ...uses: string[]) => ({ kind, what, uses, level: 'must' });
const draft = {
  needs: [
    { id: 'lan', kind: 'role', name: 'Lan', looks: 'Cô gái trẻ', usedBy: null },
    { id: 'phong', kind: 'place', name: 'Căn phòng', looks: 'Phòng nhỏ', usedBy: null },
    { id: 'thu', kind: 'prop', name: 'Phong thư', looks: 'Thư dán sáp', usedBy: 'lan' },
  ],
  scenes: [
    { title: 'Lá thư', context: { story: 'Lan nhận được thư.', mood: 'hồi hộp', people: [{ who: 'lan', inside: 'Dè chừng.' }] }, present: ['lan'], beats: [{ from: 1, to: 1, speaker: null, mustSee: [see('object', 'phong thư trong tay Lan', 'lan', 'thu', 'phong')] }, { from: 2, to: 3, speaker: 'lan', mustSee: [see('expression', 'Lan cảnh giác', 'lan')] }] },
    { title: 'Tối hôm ấy', context: { story: 'Lan đã đọc thư.', mood: 'lặng', people: [{ who: 'lan', inside: 'Buồn.' }] }, present: [], beats: [{ from: 4, to: 4, speaker: null, mustSee: [see('action', 'Lan ngồi trong phòng', 'lan', 'phong')] }] },
  ],
};
const good: LibraryFile = { id: `psd_${'d'.repeat(20)}`, name: '信封', bytes: 1, modified: 1 }, broken: LibraryFile = { ...good, id: `psd_${'e'.repeat(20)}`, name: '信' };
const library: Record<string, Taken> = { lan: role, phong: room, thu: prop };
const letter = { name: 'thu', what: 'thu', picture: 1, x: 480, y: 420, size: 90, on: 'lan' };

const castingOf = (steps: Step[]) => steps.find(s => s.at === 'join')!.outputs!.casting as CastingLock;

function studio(lacks: string[] = []) {
  const thought: string[] = [], spoken: string[] = [];
  const cardOf = (id: string) => Object.values(library).find(t => t.card.id === id)!;
  const seeing = (name: string): Tool => ({ name, version: 1, call: async (): Promise<Part[]> => [{ text: 'hình' }], offer: { about: name, input: z.object({ ids: z.array(z.string()) }) } });
  const voices = voiceTool({ services: { thu: async text => (spoken.push(text), { sound: await hum(text.length / 20) }) }, files, cachePath: ':memory:' });
  const tools: Tool[] = [
    { name: 'sounds.list', version: 1, call: async () => [] },
    { name: 'sounds.take', version: 1, call: async () => assert.fail() },
    { name: 'assets.discover', version: 1, call: async (): Promise<Part[]> => [{ picture: room.pictures[0]!.picture }], offer: { about: 'tìm', input: z.object({ kind: z.string() }) } },
    { name: 'library.search', version: 1, call: async (): Promise<Part[]> => [{ text: 'tên' }], offer: { about: 'tìm', input: z.object({ need: z.string() }) } },
    { name: 'library.file', version: 1, call: async ({ id }) => { const file = [good, broken].find(f => f.id === id); return file ? { file, described: false } : null; } },
    { name: 'psd.read', version: 1, call: async ({ id }) => (id === broken.id ? { error: 'file cụt' } : { canvas: [100, 100], layers: [{ path: '0', name: 'thư', kind: 'pixel', box: [10, 10, 90, 90], visible: true, opacity: 255, blend: 'normal', clipped: false }] }) },
    { name: 'psd.draw', version: 1, call: async () => ({ file: prop.pictures[0]!.picture, blank: [] }) },
    { name: 'psd.drawn', version: 1, call: async () => null },
    { name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture },
    seeing('assets.search'), seeing('assets.compare'), seeing('assets.view'),
    { name: 'assets.chosen', version: 1, call: async ({ id }) => cardOf(id).card },
    { name: 'assets.card', version: 1, call: async ({ id }) => cardOf(id).card },
    { name: 'assets.cut', version: 1, call: async ({ card }) => cardOf(card) },
    { name: 'pictures.colours', version: 1, call: async () => assert.fail() }, { name: 'pictures.edit', version: 1, call: async () => assert.fail() },
    { name: 'faces.wanting', version: 1, call: async () => [] }, { name: 'faces.words', version: 1, call: async () => ({}) },
    framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), castGripsTool(files), ...handTools(), filmBeatTool(files, ':memory:'), filmSceneTool(files), filmJoinTool(files), voices,
  ];
  const thinker: Thinker = {
    id: 'thử', executor: 'api',
    async think(job: AgentJob<Ports, Ports>) {
      const said = job.opening.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');
      const use = async (tool: string, input: unknown = {}) => {
        const reply = await job.use(tool, input);
        assert.ok(!reply.failed, reply.parts.map(p => ('text' in p ? p.text : '')).join());
      };
      thought.push(job.block.id);
      if (job.block.id === 'story.facts') {
        await use('story.put_needs', { needs: draft.needs, drop: [] });
        for (const s of draft.scenes) await use('story.put_scene', s);
        return use('submit');
      }
      if (job.block.id === 'asset.cast') {
        const wanted = draft.needs.find(n => said.includes(`: ${n.name}\n`))!;
        if (lacks.includes(wanted.id)) return await use('assets.discover', { kind: wanted.kind }), use('submit', { card: null, faces: null, why: 'không có', passed: [] });
        const { id } = library[draft.needs.find(n => said.includes(`: ${n.name}\n`))!.id]!.card;
        await use('assets.discover', { kind: draft.needs.find(n => said.includes(`: ${n.name}\n`))!.kind });
        await use('assets.view', { ids: [id] });
        return use('submit', { card: id, faces: null, why: 'hợp', passed: [] });
      }
      if (job.block.id === 'scene.direct') {
        const last = /\bb3\b/.test(said), news = /Vừa có thêm tranh: (.*?)\. /.exec(said)?.[1];
        if (news) {
          thought.push(`thêm ${news}`);
          await use('plan.open', { cuts: ['b2.1'], why: 'thư nằm sẵn trên sân khấu' });
          await use('stage.put', stage([lanHere, letter]));
          await use('plan.overview');
          return use('submit');
        }
        await use('stage.put', stage(last || lacks.includes('thu') ? [lanHere] : [lanHere, letter]));
        await use('cut.put', { cuts: (last ? ['b3.1'] : ['b1.1', 'b2.1']).map(id => view(id)) });
        await use('plan.overview');
        return use('submit');
      }
      assert.fail(`không ai mong ${job.block.id} được gọi`);
    },
  };
  const store = new Store(':memory:');
  return { thought, spoken, store, open: () => new Runner({ store, tools, limits: { render: 1, look: 1, tts: 2 }, thinkerFor: () => thinker }) };
}

test('a story in plain text becomes a film, and nobody is asked anything on the way', async () => {
  const flow = new Flow(JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8')), shelf), { thought, spoken, open } = studio();
  const runner = open(), end = await flow.run(runner, { source, voice, added: [], kept: [], before: null });
  assert.deepEqual(end.steps.flatMap(s => (s.error ? [`${s.at}: ${s.error}`] : [])), [], 'phim không lập lại chỉ mục PSD');
  assert.deepEqual([end.done, runner.waiting], [true, []]);
  assert.deepEqual(end.steps.map(s => s.at), [
    'facts', 'asks', 'cast/lan', 'cast/phong', 'cast/thu', 'join', 'okCasting', 'faceList', 'faces', 'timing/S01', 'timing/S02',
    ...['S01', 'S02'].flatMap(id => ['pack', 'hands', 'direct', 'render', 'okScene'].map(n => `scene/${id}/${n}`)), 'video',
  ]);
  // Nothing done once is done or paid for again.
  assert.deepEqual(Object.fromEntries([...Map.groupBy(thought, t => t)].map(([id, all]) => [id, all.length])), { 'story.facts': 1, 'asset.cast': 3, 'scene.direct': 2 });
  assert.deepEqual(spoken.sort(), ['"Ai bảo anh đến đây?" cô hỏi.', 'Lan cầm phong thư.', 'Tối hôm ấy, Lan vẫn ngồi đó...']);

  const outputs = (at: string) => end.steps.find(s => s.at === at)!.outputs!, { video } = outputs('video') as { video: Video };
  const locks = ['S01', 'S02'].map(id => (outputs(`timing/${id}`) as { timing: TimingLock }).timing);
  assert.deepEqual(video.scenes, [{ scene: 'S01', from: 0, frames: locks[0]!.frames }, { scene: 'S02', from: locks[0]!.frames, frames: locks[1]!.frames }]);
  assert.equal(video.frames, locks[0]!.frames + locks[1]!.frames);
  assert.equal(locks[1]!.beats[0]!.after, 10, 'câu cuối bỏ lửng nên được nghỉ thêm');
  assert.ok(video.loudness > -20, String(video.loudness));

  // What the next episode goes on from: where they stood last, as before its first scene, and not what was left behind earlier.
  const { state } = outputs('scene/S02/direct') as { state: SceneState }, far = { place: 'nha-cu', scene: 'S01', things: [] };
  const ending = endingOf(end.steps.map(s => (s.at === 'scene/S02/direct' ? { ...s, outputs: { ...s.outputs, state: { ...state, places: [far, ...state.places] } } } : s)))!;
  assert.deepEqual(ending.places.map(p => [p.place, p.scene, p.things.map(t => t.name)]), [['phong', 'S00', ['lan']]]);
  assert.deepEqual(ending.marks, state.marks);
  assert.equal(endingOf(end.steps.filter(s => !s.at.startsWith('scene/'))), null);
});

test('a picture the user adds goes into the scene that lacked it, without a word from the caster, and no other scene is touched', async () => {
  const flow = new Flow(JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8')), shelf), { thought, store, open } = studio(['thu']), memory = store.memoryOf('phim');
  const go = async (added: { need: string; asset: Taken }[]) => {
    const from = thought.length, { done, steps } = await flow.run(open(), { source, voice, added, kept: [], before: null }, () => {}, { memory });
    assert.deepEqual([done, steps.flatMap(s => s.error ?? [])], [true, []]);
    return { asked: thought.slice(from), film: (steps.find(s => s.at === 'video')!.outputs as { video: Video }).video.file };
  };
  const without = await go([]), withIt = await go([{ need: 'thu', asset: prop }]);
  assert.deepEqual(withIt.asked, ['scene.direct', 'thêm thu (b1)']);
  assert.notEqual(withIt.film, without.film);
  assert.deepEqual(await go([{ need: 'thu', asset: prop }]), { asked: [], film: withIt.film });
  assert.deepEqual(await go([]), { asked: [], film: without.film });
});
test('a later episode plays with what the one before it was cast with, and only what is new is looked for', async () => {
  // As far as the casting goes. Nothing is drawn.
  const file = JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8')), { facts, asks, cast, join, okCasting } = file.nodes;
  const flow = new Flow({ ...file, nodes: { facts, asks, cast, join, okCasting } }, shelf), { thought, open } = studio();
  const first = await flow.run(studio().open(), { source, voice, added: [], kept: [], before: null }), kept = keptAfter([], castingOf(first.steps)).filter(k => k.need !== 'thu');
  assert.deepEqual(kept.map(k => [k.need, k.kind, k.name, k.asset.card.id]), [['lan', 'role', 'Lan', role.card.id], ['phong', 'place', 'Căn phòng', room.card.id]]);
  const next = { ...source, title: 'Bức thư 2', known: knownOf(kept) }, runner = open(), given = { source: next, voice, added: [], kept };
  const second = await flow.run(runner, given), { choices } = castingOf(second.steps);
  assert.deepEqual([second.done, thought], [true, ['story.facts', 'asset.cast']]);
  assert.deepEqual(choices.map(c => [c.asset?.card.id, c.why]), [[role.card.id, 'Dùng lại từ tập trước.'], [room.card.id, 'Dùng lại từ tập trước.'], [prop.card.id, 'hợp']]);

  // The user may still want another one: then it is looked for after all.
  const gate = second.steps.find(s => s.at === 'okCasting')!.gate!;
  runner.decide(gate.key, { sendBack: 'asset', notes: [{ by: 'user', about: 'lan', text: 'người khác' }] });
  const third = await flow.run(runner, given);
  assert.deepEqual([third.done, castingOf(third.steps).choices.map(c => c.why)], [true, ['hợp', 'Dùng lại từ tập trước.', 'hợp']]);
});

test('what a series is cast with is kept by the last episode that used it, and what the library lacked is not', () => {
  const need = (id: string) => ({ id, kind: 'prop' as const, name: id, looks: 'x', usedBy: null, neededFor: [], quotes: [] }), choice = (id: string, asset: Taken | null) => ({ need: need(id), asset, why: 'x', mend: null, before: null, passed: [] });
  const casting = (...choices: ReturnType<typeof choice>[]) => ({ choices, gaps: [], nowhere: [], remarks: [] });
  const one = keptAfter([], casting(choice('kiem', prop), choice('ngoc', null))), two = keptAfter(one, casting(choice('kiem', role), choice('ao', prop)));
  assert.deepEqual(one.map(k => k.need), ['kiem']);
  assert.deepEqual(two.map(k => [k.need, k.asset.card.id]), [['kiem', role.card.id], ['ao', prop.card.id]]);
});

test('an episode goes on from the one before it, also when an earlier one is made again', () => {
  const at = (x: number): SceneState => ({ marks: [], places: [{ place: 'phong', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: 'đứng', face: null, x, y: 1, size: 9, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] });
  const two = endingsAfter(endingsAfter([], 'Tập 1', at(1)), 'Tập 2', at(2)), again = endingsAfter(two, 'Tập 1', at(5));
  assert.equal(endingBefore([], 'Tập 1'), null);
  assert.deepEqual(endingBefore(again, 'Tập 3'), at(2));
  assert.deepEqual([endingBefore(again, 'Tập 2'), endingBefore(again, 'Tập 1')], [at(5), null], 'sửa chữ trong truyện rồi làm lại thì không nối vào chính nó');
});
