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

test('the user edits a story at the gate, but not its words, and never into a broken one', async () => {
  const runner = open(), key = await stopAt(runner, story());
  const refuse = (change: (s: StoryFacts) => void, why: RegExp) => assert.throws(() => runner.decide(key, { approve: { item: story(change) } }), why);
  refuse(s => (s.scenes[0]!.beats[0]!.quote = 'Lan tắt đèn.'), /không được đổi lời truyện/);
  refuse(s => s.scenes[0]!.beats[0]!.mustSee[0]!.uses.push('meo'), /b1\.m1: chưa có nhu cầu "meo"/);
  refuse(s => (s.scenes[0]!.beats[0]!.speaker = 'den'), /"den" không phải một vai/);
  refuse(s => s.scenes[0]!.present.push('den'), /S01: "den" không phải một vai/);
  refuse(s => (s.scenes[0]!.context.people[0]!.who = 'den'), /S01: bối cảnh nói về "den", không phải một vai/);
  refuse(s => s.needs.push(s.needs[0]!), /nhu cầu trùng mã: lan/);
  refuse(s => (s.scenes[0]!.beats[0]!.mustSee = []), /không đúng kiểu/);
  refuse(s => (s.scenes[0]!.beats[0]!.mustSee[0]!.uses = ['lan', 'den']), /S01: phải còn ít nhất một nơi chốn/);
  refuse(s => (s.scenes[0]!.present = []), /S01: Lan nói hoặc làm gì đó trong cảnh nên phải được ghi là có mặt/);
  const better = story(s => (s.scenes[0]!.beats[0]!.mustSee[0]!.what = 'Ngọn đèn sáng lên trong tay Lan'));
  runner.decide(key, { approve: { item: better } });
  assert.deepEqual((await runner.run(gate(StoryFacts), { item: story() })).outputs.item, better);
});

test('a casting that leaves a scene without a place cannot be signed, only sent back', async () => {
  const runner = open(), casting: CastingLock = { choices: [], gaps: [], nowhere: ['S02'], remarks: [] };
  await assert.rejects(runner.run(gate(CastingLock), { item: casting }), Waiting);
  const { key } = runner.waiting[0]!;
  assert.throws(() => runner.decide(key, { approve: null }), /S02 chưa có nơi chốn nào có hình/);
  assert.throws(() => runner.decide(key, { approve: { item: { ...casting, nowhere: [] } } }), /chỉ trả lời được các chỗ còn thiếu/);
  runner.decide(key, { sendBack: 'asset', notes: [{ by: 'user', about: 'gac', text: 'Dùng căn phòng nào cũ cũng được.' }] });
});

test('what lies beside the item is signed too', async () => {
  const runner = open(), casting: CastingLock = { choices: [], gaps: [], nowhere: [], remarks: [] }, block = gate(StoryFacts, { beside: CastingLock });
  await assert.rejects(runner.run(block, { item: story(), beside: casting }), Waiting);
  runner.decide(runner.waiting[0]!.key, { approve: null });
  await runner.run(block, { item: story(), beside: casting });
  await assert.rejects(runner.run(block, { item: story(), beside: { ...casting, remarks: ['Phong cách lệch nhau'] } }), Waiting);
});
