// flows/film.flow.json with every real block, from a story in plain text to one video. The four agents and the voice are
// played by code; the user's four decisions are made here, in a store that is thrown away.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { voiceTool } from '#audio';
import { Flow, Runner, Store, type AgentJob, type Part, type Ports, type Step, type Thinker, type Tool } from '#core';
import type { LibraryFile, StorySource, Taken, TimingLock, Video, Voice } from '#contracts';
import { castSheetTool, castSpotsTool, filmJoinTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { hum } from '../apps/cli/example.ts';
import { shelf } from '../apps/cli/shelf.ts';
import { cut, files, handed, prop, role, room } from './helpers/stage.ts';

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
const letter = { name: 'thu', what: 'thu', picture: 'thư', x: 480, y: 420, size: 90, on: 'lan' }, lan = cut('b1.1').things[0]!;

function studio() {
  const thought: string[] = [], spoken: string[] = [];
  const cardOf = (id: string) => Object.values(library).find(t => t.card.id === id)!;
  const seeing = (name: string): Tool => ({ name, version: 1, call: async (): Promise<Part[]> => [{ text: 'hình' }], offer: { about: name, input: z.object({ ids: z.array(z.string()) }) } });
  const voices = voiceTool({ services: { thu: async text => (spoken.push(text), { sound: await hum(text.length / 20) }) }, files, cachePath: ':memory:' });
  const tools: Tool[] = [
    { name: 'sounds.list', version: 1, call: async () => [] },
    { name: 'sounds.take', version: 1, call: async () => assert.fail() },
    { name: 'library.search', version: 1, call: async (): Promise<Part[]> => [{ text: 'tên' }], offer: { about: 'tìm', input: z.object({ need: z.string() }) } },
    { name: 'library.file', version: 1, call: async ({ id }) => { const file = [good, broken].find(f => f.id === id); return file ? { file, described: false } : null; } },
    { name: 'psd.read', version: 1, call: async ({ id }) => (id === broken.id ? { error: 'file cụt' } : { canvas: [100, 100], layers: [{ path: '0', name: 'thư', kind: 'pixel', box: [10, 10, 90, 90], visible: true, opacity: 255, blend: 'normal', clipped: false }] }) },
    { name: 'psd.draw', version: 1, call: async () => ({ file: prop.pictures[0]!.picture, blank: [] }) },
    { name: 'psd.drawn', version: 1, call: async () => null },
    { name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture },
    seeing('assets.search'), seeing('assets.compare'), seeing('assets.view'),
    { name: 'assets.card', version: 1, call: async ({ id }) => cardOf(id).card },
    { name: 'assets.cut', version: 1, call: async ({ card }) => cardOf(card) },
    { name: 'pictures.colours', version: 1, call: async () => assert.fail() }, { name: 'pictures.edit', version: 1, call: async () => assert.fail() },
    { name: 'faces.wanting', version: 1, call: async () => [] }, { name: 'faces.words', version: 1, call: async () => ({}) },
    framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), filmSceneTool(files), filmJoinTool(files), voices,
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
      if (job.block.id === 'asset.scout') {
        for (const { id } of draft.needs) await use('library.search', { need: id });
        return use('submit', { finds: draft.needs.map(n => ({ need: n.id, files: n.kind === 'prop' ? [good.id, broken.id] : [] })) });
      }
      if (job.block.id === 'asset.describe') return use('submit', { things: [{ cells: [], kind: 'prop', name: 'Phong bì', looks: 'Phong bì trắng.', era: 'nay', art: 'chibi', knownAs: [], words: ['信封'], body: null, head: null, eyes: null }] });
      if (job.block.id === 'asset.cast') {
        const { id } = library[draft.needs.find(n => said.includes(`: ${n.name}\n`))!.id]!.card;
        await use('assets.view', { ids: [id] });
        return use('submit', { card: id, faces: null, mend: null, why: 'hợp', passed: [] });
      }
      if (job.block.id === 'scene.direct') {
        const cuts = /\bb3\b/.test(said) ? [cut('b3.1', { caption: false })] : [cut('b1.1', { caption: false, things: [lan, letter] }), cut('b2.1', { caption: false })];
        for (const c of cuts) await use('plan.put_cut', handed(c));
        await use('plan.overview');
        return use('submit');
      }
      const asked = [...said.matchAll(/^- ((b\d+)\.m\d+)/gm)];
      await use('frames.closer');
      return use('submit', { answers: asked.map(([, mustSee, beat]) => ({ mustSee, verdict: 'seen', cut: `${beat}.1`, sees: 'có trên hình' })), faults: [] });
    },
  };
  const store = new Store(':memory:');
  return { thought, spoken, open: () => new Runner({ store, tools, limits: { render: 1, tts: 2 }, thinkerFor: () => thinker }) };
}

test('a story in plain text becomes a film once the user has signed the story, the cast and both scenes', async () => {
  const flow = new Flow(JSON.parse(readFileSync(new URL('../flows/film.flow.json', import.meta.url), 'utf8')), shelf), { thought, spoken, open } = studio();
  const signed: string[] = [];
  let waited = false;
  let end: { done: boolean; steps: Step[] };
  for (;;) {
    // A new runner every time, as when the command is started again.
    const runner = open();
    end = await flow.run(runner, { source, voice });
    assert.deepEqual(end.steps.flatMap(s => (s.error ? [`${s.at}: ${s.error}`] : [])), waited ? [`sheet/${broken.id}: 信 là file hỏng, không vẽ được: file cụt`] : [], 'một file hỏng không làm dừng phim');
    waited = true;
    const waiting = end.steps.filter(s => s.state === 'waiting');
    if (!waiting.length) break;
    assert.equal(waiting.length, 1);
    signed.push(waiting[0]!.at);
    runner.decide(waiting[0]!.gate!.key, { approve: null });
  }
  assert.deepEqual([end.done, signed], [true, ['okStory', 'okCasting', 'scene/S01/okScene', 'scene/S02/okScene']]);
  assert.deepEqual(end.steps.map(s => s.at), [
    'facts', 'okStory', 'scout', ...['index', 'sheet', 'describe'].flatMap(n => [`${n}/${good.id}`, `${n}/${broken.id}`]), 'asks', 'cast/lan', 'cast/phong', 'cast/thu', 'edit/lan', 'edit/phong', 'edit/thu', 'join', 'okCasting', 'faceList', 'faces', 'timing/S01', 'timing/S02',
    ...['S01', 'S02'].flatMap(id => ['pack', 'direct', 'review', 'render', 'okScene'].map(n => `scene/${id}/${n}`)), 'video',
  ]);
  // Nothing done once is done or paid for again.
  assert.deepEqual(Object.fromEntries([...Map.groupBy(thought, t => t)].map(([id, all]) => [id, all.length])), { 'story.facts': 1, 'asset.scout': 1, 'asset.describe': 1, 'asset.cast': 3, 'scene.direct': 2, 'scene.review': 2 });
  assert.deepEqual(spoken.sort(), ['"Ai bảo anh đến đây?" cô hỏi.', 'Lan cầm phong thư.', 'Tối hôm ấy, Lan vẫn ngồi đó...']);

  const outputs = (at: string) => end.steps.find(s => s.at === at)!.outputs!, { video } = outputs('video') as { video: Video };
  const locks = ['S01', 'S02'].map(id => (outputs(`timing/${id}`) as { timing: TimingLock }).timing);
  assert.deepEqual(video.scenes, [{ scene: 'S01', from: 0, frames: locks[0]!.frames }, { scene: 'S02', from: locks[0]!.frames, frames: locks[1]!.frames }]);
  assert.equal(video.frames, locks[0]!.frames + locks[1]!.frames);
  assert.equal(locks[1]!.beats[0]!.after, 10, 'câu cuối bỏ lửng nên được nghỉ thêm');
  assert.ok(video.loudness > -20, String(video.loudness));
});
