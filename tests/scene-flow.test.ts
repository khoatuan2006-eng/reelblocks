// The shelf of real blocks, joined by flows/scene.flow.json and run from a scene and its voice to a video. The director
// is played by code. Nobody but the user judges what it made.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Flow, Runner, Store, type AgentJob, type Part, type Ports, type Step, type Thinker, type Tool } from '#core';
import type { SceneVideo, TimingLock } from '#contracts';
import { castGripsTool, castSheetTool, castSpotsTool, filmBeatTool, filmSceneTool, framesDrawTool, framesSeenTool } from '#engine';
import { HandBook, handsMarkTool, handsReadTool } from '#knowledge';
import { hum } from '../apps/cli/example.ts';
import { shelf } from '../apps/cli/shelf.ts';
import { colorAt, files, lanHere, pack, room, scene, stage, timing, view } from './helpers/stage.ts';

const handTools = (book = new HandBook(':memory:')) => [handsReadTool(book), handsMarkTool(book)];

const letter = { name: 'thu', what: 'thu', picture: 1, x: 480, y: 420, size: 90, on: 'lan' };
const tools: Tool[] = [
  { name: 'sounds.list', version: 1, call: async () => [] },
  { name: 'sounds.take', version: 1, call: async () => assert.fail() },
  { name: 'pictures.tile', version: 1, call: async () => room.pictures[0]!.picture },
  framesDrawTool(files), framesSeenTool, castSheetTool(files), castSpotsTool(files), castGripsTool(files), ...handTools(), filmBeatTool(files, ':memory:'), filmSceneTool(files),
];
const given = {
  scene, before: null,
  casting: { choices: pack.cast.map(c => ({ ...c, why: 'x', mend: null, before: null, passed: [] })), gaps: [], nowhere: [], remarks: [] },
  timing: { ...timing, beats: timing.beats.map(b => ({ ...b, file: files.put(hum(1), 'wav') })) } satisfies TimingLock,
};
const text = (parts: Part[]) => parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n');

function crew() {
  const told: string[] = [];
  const thinker: Thinker = {
    id: 'thử', executor: 'api',
    async think(job: AgentJob<Ports, Ports>) {
      const use = async (tool: string, input: unknown = {}) => {
        const reply = await job.use(tool, input);
        assert.ok(!reply.failed, text(reply.parts));
      };
      const said = text(job.opening);
      told.push(said);
      if (!/nằm sẵn trên bàn/.test(said)) await use('stage.put', stage()), await use('cut.put', { cuts: ['b1.1', 'b2.1'].map(id => view(id)) });
      if (/chưa thấy thư/.test(said)) await use('stage.put', stage([lanHere, letter]));
      if (/sang phải/.test(said)) await use('action.put', { actions: [{ id: 'sang-phai', who: 'lan', start: { beat: 'b2' }, x: 900 }] });
      await use('plan.overview');
      await use('submit');
    },
  };
  return { told, thinker };
}
const flow = new Flow(JSON.parse(readFileSync(new URL('../flows/scene.flow.json', import.meta.url), 'utf8')), shelf);
const at = (steps: Step[], name: string) => steps.find(s => s.at === name)!;

test('a scene goes from its words to a video, and waits for nobody: it is mended only when the user says so', async () => {
  const store = new Store(':memory:'), { told, thinker } = crew(), open = () => new Runner({ store, tools, limits: { render: 1, look: 1 }, thinkerFor: () => thinker });
  let runner = open(), end = await flow.run(runner, given);
  assert.deepEqual(end.steps.flatMap(s => s.error ?? []), []);
  assert.deepEqual([told.length, at(end.steps, 'okScene').state, at(end.steps, 'render').state], [1, 'done', 'done'], 'dựng một lần là xong');
  assert.deepEqual([end.done, runner.waiting], [true, []]);

  const gate = at(end.steps, 'okScene').gate!;
  assert.deepEqual([gate.directions, Object.keys(gate.given).sort()], [['scene'], ['brief', 'frames', 'item', 'plan']]);
  runner.decide(gate.key, { sendBack: 'scene', notes: [{ by: 'user', about: 'b1.1', text: 'chưa thấy thư' }, { by: 'user', about: 'b2.1', text: 'Cho Lan sang phải.' }] });
  runner = open();
  end = await flow.run(runner, given);
  assert.deepEqual(end.steps.flatMap(s => s.error ?? []), []);
  assert.equal(told.length, 2);

  // Another plan is another gate: the remarks on the first do not count for it.
  const next = at(end.steps, 'okScene').gate!;
  assert.notEqual(next.key, gate.key);
  assert.equal(store.decision(next.key), undefined, 'không ai ký nên không ghi là đã duyệt');
  end = await flow.run(open(), given);
  assert.deepEqual([end.done, told.length], [true, 2]);
  // What went on is the very film that is shown.
  const { file, frames } = (at(end.steps, 'okScene').outputs as { item: SceneVideo }).item;
  assert.equal(file, (next.given.item as SceneVideo).file);
  assert.equal(frames, 101);
  const pixel = (n: number, x: number, y: number) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', files.pathOf(file), '-vf', `select=eq(n\\,${n}),crop=2:2:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']).stdout.subarray(0, 3)].map(v => (v < 64 ? 0 : v < 192 ? 128 : 255)).join();
  // 1280 x 720 on the stage is 1920 x 1080 in the video.
  assert.deepEqual([pixel(20, 720, 630), pixel(80, 1350, 800), pixel(80, 600, 800)], ['255,255,0', '0,0,255', '128,128,128'], 'thư ở cut 1, Lan đứng bên phải ở cut 2');
});
