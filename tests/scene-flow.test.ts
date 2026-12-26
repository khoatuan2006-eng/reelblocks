// The shelf of real blocks, joined by flows/scene.flow.json and run from a scene and its voice to a video. The director
// and the reviewer are played by code, but the reviewer looks at the pixels it is given.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Flow, Runner, Store, type AgentJob, type Part, type Ports, type Step, type Thinker, type Tool } from '#core';
import type { SceneVideo, TimingLock } from '#contracts';
import { castSheetTool, castSpotsTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { hum } from '../apps/cli/example.ts';
import { shelf } from '../apps/cli/shelf.ts';
import { colorAt, cut, files, handed, pack, room, scene, timing } from './helpers/stage.ts';

const lan = cut('b1.1').things[0]!, letter = { name: 'thu', what: 'thu', picture: 'thư', x: 480, y: 420, size: 90, on: 'lan' };
const tools: Tool[] = [
  { name: 'sounds.list', version: 1, call: async () => [] },
  { name: 'sounds.take', version: 1, call: async () => assert.fail() },
  { name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture },
  framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), filmSceneTool(files),
];
const given = {
  scene, before: null,
  casting: { choices: pack.cast.map(c => ({ ...c, why: 'x', mend: null, before: null, passed: [] })), gaps: [], nowhere: [], remarks: [] },
  timing: { ...timing, beats: timing.beats.map(b => ({ ...b, file: files.put(hum(1), 'wav') })) } satisfies TimingLock,
};
const text = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');

/** `spoilt` is what the reviewer finds wrong with the drawing of Lan, if anything. */
function crew(spoilt?: string) {
  const told: string[] = [];
  const thinker: Thinker = {
    id: 'thử', executor: 'api',
    async think(job: AgentJob<Ports, Ports>) {
      const use = async (tool: string, input: unknown = {}) => {
        const reply = await job.use(tool, input);
        assert.ok(!reply.failed, text(reply.parts));
      };
      if (job.block.id === 'scene.review') {
        const pictures = job.opening.flatMap(p => ('picture' in p ? [p.picture] : [])).slice(1);
        const there = (await Promise.all(pictures.map(p => colorAt(p, 480, 420)))).includes('thư');
        await use('frames.closer');
        return use('submit', {
          answers: [{ mustSee: 'b1.m1', verdict: there ? 'seen' : 'not seen', cut: there ? 'b1.1' : null, sees: there ? 'thư trong tay' : 'tay không' }, { mustSee: 'b2.m1', verdict: 'seen', cut: 'b2.1', sees: 'mặt nhìn thẳng' }],
          faults: spoilt ? [{ cut: 'b1.1', weight: 'wrong', mend: 'asset', need: 'lan', what: spoilt }] : [],
        });
      }
      const said = text(job.opening);
      told.push(said);
      if (!/nằm sẵn trên bàn/.test(said)) for (const id of ['b1.1', 'b2.1']) await use('plan.put_cut', handed(cut(id, { caption: false })));
      if (/không thấy/.test(said)) await use('plan.put_cut', handed(cut('b1.1', { caption: false, things: [lan, letter] })));
      if (/sang phải/.test(said)) await use('plan.put_cut', handed(cut('b2.1', { caption: false, things: [{ ...lan, x: 900 }] })));
      await use('plan.overview');
      await use('submit');
    },
  };
  return { told, thinker };
}
const flow = new Flow(JSON.parse(readFileSync(new URL('../flows/scene.flow.json', import.meta.url), 'utf8')), shelf);
const at = (steps: Step[], name: string) => steps.find(s => s.at === name)!;

test('a scene goes from its words to a video: mended after the review, mended again for the user, then approved', async () => {
  const store = new Store(':memory:'), { told, thinker } = crew(), open = () => new Runner({ store, tools, limits: { render: 1 }, thinkerFor: () => thinker });
  let runner = open(), end = await flow.run(runner, given);
  assert.deepEqual(end.steps.flatMap(s => s.error ?? []), []);
  assert.deepEqual([told.length, at(end.steps, 'okScene').state, at(end.steps, 'render').state], [2, 'waiting', 'done']);
  assert.match(told[1]!, /Phải thấy "phong thư trong tay Lan".*không thấy.*tay không/);
  assert.equal((at(end.steps, 'review').outputs as any).report.passed, true);

  const gate = at(end.steps, 'okScene').gate!;
  assert.deepEqual([gate.directions, Object.keys(gate.given).sort()], [['scene'], ['brief', 'frames', 'item', 'plan', 'report']]);
  runner.decide(gate.key, { sendBack: 'scene', notes: [{ by: 'user', about: 'b2.1', text: 'Cho Lan sang phải.' }] });
  runner = open();
  end = await flow.run(runner, given);
  assert.deepEqual(end.steps.flatMap(s => s.error ?? []), []);
  assert.equal(told.length, 3);

  // Another plan is another gate: the first decision does not count for it.
  const next = at(end.steps, 'okScene').gate!;
  assert.notEqual(next.key, gate.key);
  runner.decide(next.key, { approve: null });
  end = await flow.run(open(), given);
  assert.deepEqual([end.done, told.length], [true, 3]);
  // What was signed is the very film that was shown.
  const { file, frames } = (at(end.steps, 'okScene').outputs as { item: SceneVideo }).item;
  assert.equal(file, (next.given.item as SceneVideo).file);
  assert.equal(frames, 101);
  const pixel = (n: number, x: number, y: number) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', files.pathOf(file), '-vf', `select=eq(n\\,${n}),crop=2:2:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']).stdout.subarray(0, 3)].map(v => (v < 64 ? 0 : v < 192 ? 128 : 255)).join();
  // 1280 x 720 on the stage is 1920 x 1080 in the video.
  assert.deepEqual([pixel(20, 720, 630), pixel(80, 1350, 800), pixel(80, 600, 800)], ['255,255,0', '0,0,255', '128,128,128'], 'thư ở cut 1, Lan đứng bên phải ở cut 2');
});

test('a fault that nobody in this flow can mend goes on to the user, with the report', async () => {
  const { told, thinker } = crew('thiếu một tay'), end = await flow.run(new Runner({ store: new Store(':memory:'), tools, limits: { render: 1 }, thinkerFor: () => thinker }), given);
  const { state, gate } = at(end.steps, 'okScene');
  assert.deepEqual([told.length, state, (gate!.given.report as any).passed, (gate!.given.report as any).faults[0].what], [2, 'waiting', false, 'thiếu một tay']);
});
