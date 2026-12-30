// Only the user passes a gate, and what was signed is exactly what was shown.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, SentBack, Store, Waiting } from '#core';
import { CastingLock, StoryFacts } from '#contracts';
import gate from '../blocks/gate.approve/block.ts';

const story = (change: (s: StoryFacts) => void = () => {}): StoryFacts => {
  const s: StoryFacts = {
    needs: [
      { id: 'lan', kind: 'role', name: 'Lan', looks: 'Cô bé', usedBy: null, neededFor: ['b1.m1'], quotes: [] },
      { id: 'bep', kind: 'place', name: 'Bếp', looks: 'Bếp củi', usedBy: null, neededFor: ['b1.m1'], quotes: [] },
      { id: 'den', kind: 'prop', name: 'Đèn', looks: 'Đèn dầu', usedBy: 'lan', neededFor: ['b1.m1'], quotes: [] },
    ],
    scenes: [{ id: 'S01', title: 'Mở đầu', context: { story: 'Trời vừa tối.', mood: 'yên', people: [{ who: 'lan', inside: 'Sợ bóng tối.' }] }, present: ['lan'], beats: [{ id: 'b1', quote: 'Lan thắp đèn.', speaker: null, mustSee: [{ id: 'b1.m1', kind: 'action', what: 'Lan thắp đèn', uses: ['lan', 'den', 'bep'], level: 'must' }] }] }],
  };
  change(s);
  return s;
};
const open = (store = new Store(':memory:')) => new Runner({ store, tools: [], limits: {} });
async function stopAt(runner: Runner, item: StoryFacts): Promise<string> {
  await assert.rejects(runner.run(gate(StoryFacts), { item }), Waiting);
  return runner.waiting.at(-1)!.key;
}

test('a gate waits, then lets exactly the approved item through, also after a restart', async () => {
  const store = new Store(':memory:'), runner = open(store);
  runner.decide(await stopAt(runner, story()), { approve: null });
  assert.deepEqual(runner.waiting, []);
  assert.deepEqual((await open(store).run(gate(StoryFacts), { item: story() })).outputs.item, story());
  await stopAt(runner, story(s => (s.scenes[0]!.title = 'Tên khác')));
  assert.deepEqual(store.events(runner.runId).map(e => e.kind), ['waiting', 'decided', 'waiting']);
});

test('sending back carries the remarks word for word, and the user may change their mind', async () => {
  const runner = open(), key = await stopAt(runner, story()), notes = [{ by: 'user' as const, about: 'b1', text: 'Thiếu cảnh trời tối.' }];
  assert.throws(() => runner.decide(key, { sendBack: 'author', notes: [] }), /phải ghi góp ý/);
  runner.decide(key, { sendBack: 'author', notes });
  await assert.rejects(runner.run(gate(StoryFacts), { item: story() }), (e: SentBack) => e instanceof SentBack && e.to === 'author' && e.notes[0]!.text === notes[0]!.text);
  runner.decide(key, { approve: null });
  await runner.run(gate(StoryFacts), { item: story() });
  assert.throws(() => runner.decide('mã lạ', { approve: null }), /Không có gì đang chờ/);
});

test('nothing is changed at a gate: it is approved as it was shown, or sent back', async () => {
  const runner = open(), key = await stopAt(runner, story());
  assert.throws(() => runner.decide(key, { approve: { item: story(s => (s.scenes[0]!.title = 'Tên khác')) } }), /không sửa ngay tại cổng được/);
});

test('the user is asked about a casting only when a scene has no place to be in, and that cannot be signed', async () => {
  const store = new Store(':memory:'), runner = open(store), casting: CastingLock = { choices: [], gaps: [{ need: 'thu', lost: [{ mustSee: 'b1.m1', scene: 'S01', what: 'phong thư' }] }], nowhere: [], remarks: [] };
  assert.deepEqual((await runner.run(gate(CastingLock), { item: casting })).outputs.item, casting);
  assert.deepEqual(runner.waiting, []);
  const { key: passed } = await runner.run(gate(CastingLock), { item: casting });
  assert.deepEqual([store.events(runner.runId), store.decision(passed)], [[], undefined], 'không ai ký nên không ghi là đã duyệt');
  assert.ok(store.findJob(passed), 'trang phim vẫn mở ra xem được');
  // It did not wait, but the user may still say something about it.
  runner.decide(passed, { sendBack: 'asset', notes: [{ by: 'user', about: 'lan', text: 'Tóc phải ngắn.' }] });
  await assert.rejects(open(store).run(gate(CastingLock), { item: casting }), (e: unknown) => e instanceof SentBack && e.to === 'asset');
  await assert.rejects(runner.run(gate(CastingLock), { item: { ...casting, nowhere: ['S02'] } }), Waiting);
  assert.equal(runner.waiting.length, 1);
  const { key } = runner.waiting[0]!;
  assert.throws(() => runner.decide(key, { approve: null }), /S02 chưa có nơi chốn nào có hình/);
  runner.decide(key, { sendBack: 'asset', notes: [{ by: 'user', about: 'gac', text: 'Dùng căn phòng nào cũ cũng được.' }] });
});

test('what lies beside the item is signed too', async () => {
  const runner = open(), casting: CastingLock = { choices: [], gaps: [], nowhere: [], remarks: [] }, block = gate(StoryFacts, { beside: CastingLock });
  await assert.rejects(runner.run(block, { item: story(), beside: casting }), Waiting);
  runner.decide(runner.waiting[0]!.key, { approve: null });
  await runner.run(block, { item: story(), beside: casting });
  await assert.rejects(runner.run(block, { item: story(), beside: { ...casting, remarks: ['Phong cách lệch nhau'] } }), Waiting);
});
