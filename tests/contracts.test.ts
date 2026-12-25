import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Files } from '#core';
import { StoryFacts, TimingLock } from '#contracts';

const beat = {
  id: 'b11',
  quote: 'Kisame rút thanh đại đao ra.',
  speaker: 'kisame',
  mustSee: [{ id: 'b11.m1', kind: 'object', what: 'Samehada trong tay Kisame', uses: ['samehada', 'kisame'], level: 'must' }],
};
const need = { id: 'samehada', kind: 'prop', name: 'Samehada', looks: 'Đại đao bản lớn', usedBy: 'kisame', neededFor: ['b11.m1'], quotes: ['thanh đại đao'] };
const facts = (change: object = {}) => ({ needs: [need], scenes: [{ id: 'S03', title: 'Trong quán', context: { story: 'Kisame vừa vào quán.', mood: 'căng', people: [{ who: 'kisame', inside: 'Khinh người.' }] }, present: ['kisame'], beats: [{ ...beat, ...change }] }] });
const accepts = (value: unknown) => StoryFacts.schema.safeParse(value).success;

test('story facts follow the blueprint sample', () => {
  assert.ok(accepts(facts()));
  assert.ok(accepts(facts({ speaker: null })), 'lời kể không có người nói');
  assert.ok(!accepts(facts({ mustSee: [] })), 'beat nào cũng phải có điều phải thấy');
  assert.ok(!accepts(facts({ mustSee: Array(5).fill(beat.mustSee[0]) })), 'tối đa bốn điều');
  assert.ok(!accepts(facts({ quote: '  ' })));
  const kept = StoryFacts.schema.parse(facts({ quote: ' Kisame cười. ' }));
  assert.equal(kept.scenes[0]!.beats[0]!.quote, ' Kisame cười. ', 'lời truyện giữ nguyên văn');
});

test('a timing lock needs real sound for every beat', () => {
  const timed = { beat: 'b11', file: `${'a'.repeat(64)}.mp3`, seconds: 2, marks: [[0, 0], [7, 0.4]], before: 6, sound: 60, after: 0, frames: 76 };
  const lock = (change: object = {}) => ({ scene: 'S03', fps: 30, voice: { id: 'capcut.mai', speed: 1.5, pad: 10 }, beats: [{ ...timed, ...change }], frames: 76 });
  const ok = (value: unknown) => TimingLock.schema.safeParse(value).success;
  assert.ok(ok(lock()));
  assert.ok(!ok(lock({ seconds: 0 })));
  assert.ok(ok(lock({ marks: [] })), 'dịch vụ không cho biết mốc đọc');
  assert.ok(!ok(lock({ file: 'C:/giong.mp3' })), 'không nhận đường dẫn ổ đĩa');
});

test('files are kept once under the hash of their content', () => {
  const folder = mkdtempSync(join(tmpdir(), 'reelblocks-files-'));
  try {
    const files = new Files(folder), bytes = new TextEncoder().encode('tiếng');
    const name = files.put(bytes, 'mp3');
    assert.equal(files.put(bytes, 'mp3'), name);
    assert.deepEqual(readdirSync(folder), [name]);
    assert.deepEqual(new Uint8Array(readFileSync(files.pathOf(name))), bytes);
    assert.throws(() => files.pathOf('../bi-mat.txt'), /không hợp lệ/);
    assert.throws(() => files.pathOf(`${'0'.repeat(64)}.mp3`), /thiếu file/);
    assert.throws(() => files.put(bytes, '../x'), /Đuôi file/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
