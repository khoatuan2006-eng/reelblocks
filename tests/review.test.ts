// A script controls the reviewer. No model, no PSD, no real approvals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, Store, type Thinker } from '#core';
import { ReviewReport, signsOf, type FrameSet, type SceneBrief, type Scene } from '#contracts';
import review from '../blocks/scene.review/block.ts';
import { leftToJudge } from '../blocks/scene.review/again.ts';
import { meantBy } from '../blocks/scene.direct/locks.ts';
import { cut, role, room, scene } from './helpers/stage.ts';

const picture = role.pictures[0]!.picture, changed = room.pictures[0]!.picture;
const beats: Scene['beats'] = [5, 6, 7, 8].map(n => ({
  ...scene.beats[0]!, id: 'b' + n, mustSee: [{ ...scene.beats[0]!.mustSee[0]!, id: 'b' + n + '.m1', level: 'must' }],
}));
const brief: SceneBrief = { scene: { ...scene, beats }, who: { picture, names: [{ need: 'lan', name: 'Lan', looks: 'cô gái' }] }, absent: [] };
const frames: FrameSet = { scene: brief.scene.id, cuts: ['b5.1', 'b6.1', 'b6.2', 'b6.3', 'b7.1', 'b8.1'].map(cut => ({
  cut, beat: cut.split('.')[0]!, seconds: 1, heard: 'lời', shots: [{ moment: 0, picture }], faces: [],
})) };
const input = { brief, frames };
const correct = ReviewReport.schema.parse({
  scene: frames.scene, passed: true, faults: [], looked: signsOf(brief, frames),
  answers: beats.map(b => ({ mustSee: b.id + '.m1', verdict: 'seen', cut: b.id + '.1', sees: 'đủ hình' })),
});
const failure = (cut: string | null, verdict: 'seen' | 'unsure' | 'not seen') => ({
  answers: correct.answers.map(a => a.mustSee === 'b6.m1' ? { ...a, verdict, cut } : a), faults: [],
});
const desk = { calls: [], notes: [], tool: async <T>(): Promise<T> => assert.fail('unexpected tool') };

test('review rejects cross-beat evidence for all verdicts and accepts a corrected answer in the same job', async () => {
  let calls = 0;
  const thinker: Thinker = { id: 'fake', executor: 'ide', async think(job) {
    calls++;
    for (const verdict of ['seen', 'unsure', 'not seen'] as const) {
      const result = await job.use('submit', failure('b7.1', verdict));
      assert.equal(result.failed, true);
      assert.match(JSON.stringify(result.parts), /b6\.m1.*b7\.1.*b6\.1, b6\.2, b6\.3/);
      assert.equal(job.done, undefined);
    }
    assert.equal((await job.use('submit', failure('b6.3', 'seen'))).failed, false);
  } };
  const store = new Store(':memory:');
  try {
    const runner = new Runner({ store, tools: [{ name: 'pictures.tile', version: 1, call: async () => picture }], limits: {}, thinkerFor: () => thinker });
    const { outputs } = await runner.run(review, input);
    assert.equal(outputs.report.passed, true);
    assert.equal(outputs.report.answers[1]!.cut, 'b6.3');
    assert.equal(calls, 1);
    assert.deepEqual(review.sendBack!(input, outputs), []);
  } finally { store.close(); }
});

test('unlocated missing evidence opens its beat only, with minor suggestions left for the user', async () => {
  for (const verdict of ['not seen', 'unsure'] as const) {
    const draft = review.draft.parse({ ...failure(null, verdict), faults: [
      { weight: 'better', cut: 'b8.1', mend: 'scene', need: null, what: 'có thể sáng hơn' },
    ] });
    assert.deepEqual(await review.check(input, draft, desk), []);
    const outputs = await review.finish(input, draft, desk);
    assert.equal(outputs.report.passed, false);
    assert.equal(outputs.report.faults.length, 1);
    const [back] = review.sendBack!(input, outputs);
    assert.deepEqual(back!.notes.map(n => n.about), ['b6.m1']);
    const cuts = frames.cuts.map(c => cut(c.cut));
    assert.deepEqual([...meantBy(back!.notes, cuts)], ['b6.1', 'b6.2', 'b6.3']);
  }
});

test('a partial recheck shows the full beat for citations, preserves closed faults, and allows continuity checks', async () => {
  const updated = structuredClone(input);
  updated.frames.cuts[3]!.shots[0]!.picture = changed; // b6.3, away from b6.1
  const before = structuredClone(correct);
  before.faults.push({ cut: 'b6.1', weight: 'better', mend: 'scene', need: null, what: 'sáng hơn' });
  const left = leftToJudge(brief, updated.frames, before);
  assert.deepEqual([...left.open], ['b6.2', 'b6.3', 'b7.1']);
  assert.deepEqual([...left.visible], ['b6.1', 'b6.2', 'b6.3', 'b7.1']);
  assert.deepEqual(left.asked, ['b6.m1', 'b7.m1']);
  const parts = review.brief(updated, before);
  assert.equal(parts.filter(p => 'picture' in p).length, 5);
  assert.match(JSON.stringify(parts), /b6\.1 chỉ để đối chiếu/);
  const draft = { answers: correct.answers.filter(a => left.asked.includes(a.mustSee)), faults: [] };
  const check = (d: Parameters<typeof review.check>[1]) => review.check(updated, d, { ...desk, before });
  assert.deepEqual(await check(draft), []);
  assert.match((await check({ ...draft, faults: before.faults })).join(), /đã soát/);
  assert.match((await check({ ...draft, answers: draft.answers.map(a => ({ ...a, cut: 'b8.1' })) })).join(), /thuộc b8/);
  const joined = { ...before.faults[0]!, cut: 'b6.3', what: 'vị trí khác b7.1' };
  assert.deepEqual(await check({ ...draft, faults: [joined] }), []);
  const out = await review.finish(updated, draft, { ...desk, before });
  assert.deepEqual(out.report.answers, correct.answers);
  assert.deepEqual(out.report.faults, before.faults);
  assert.equal(out.report.passed, true);
});

test('an earlier report with bad citations cannot be carried across a revision', () => {
  const next = structuredClone(frames);
  next.cuts.at(-1)!.seconds = 2;
  const before = { ...correct, ...failure('b7.1', 'seen') };
  const left = leftToJudge(brief, next, before);
  assert.deepEqual(left.asked, ['b6.m1', 'b7.m1', 'b8.m1']);
  assert.ok(left.visible.has('b6.1') && !left.open.has('b6.1'));
  assert.deepEqual(left.answers, [correct.answers[0]]);
});

test('deleting the cited cut reopens the join and its beat, without repeating the rest of the scene', async () => {
  const next = structuredClone(frames);
  next.cuts.splice(1, 1); // remove b6.1, which was the evidence for b6.m1
  const left = leftToJudge(brief, next, correct);
  assert.deepEqual([...left.open], ['b5.1', 'b6.2']);
  assert.deepEqual([...left.visible], ['b5.1', 'b6.2', 'b6.3']);
  assert.deepEqual(left.asked, ['b5.m1', 'b6.m1']);
  assert.deepEqual(left.answers, correct.answers.slice(2));
  const fixed = { answers: failure('b6.3', 'seen').answers.slice(0, 2), faults: [] };
  const subject = { brief, frames: next }, revision = { ...desk, before: correct };
  assert.deepEqual(await review.check(subject, fixed, revision), []);
  const { report } = await review.finish(subject, fixed, revision);
  assert.deepEqual(report.answers, failure('b6.3', 'seen').answers);
  assert.equal(report.passed, true);
});
