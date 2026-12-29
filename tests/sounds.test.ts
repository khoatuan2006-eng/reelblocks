// The user's folder of sounds, and pictures taken out of the library by name.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { soundTools } from '#assets';
import { Files } from '#core';

const folder = mkdtempSync(join(tmpdir(), 'reelblocks-test-')), files = new Files(mkdtempSync(join(tmpdir(), 'reelblocks-test-')));
const track = (preset: string, kind: string, file: string) => ({ preset, kind, file, durationSec: 2, more: 'kệ' });
writeFileSync(join(folder, 'door.mp3'), 'tiếng cửa');
writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ tracks: [track('door', 'sfx', 'door.mp3'), track('gone', 'bgm', 'gone.mp3')] }));

test('lists the sounds that are there, and takes one by name', async () => {
  const [list, take] = soundTools([folder], files);
  assert.deepEqual(await list!.call({}), [{ name: 'door', kind: 'hit', seconds: 2 }]);
  const name = (await take!.call({ name: 'door' })) as string;
  assert.match(name, /\.mp3$/);
  assert.equal(readFileSync(files.pathOf(name), 'utf8'), 'tiếng cửa');
  await assert.rejects(take!.call({ name: 'gone' }), /Không có âm thanh "gone"/);
});

test('without a folder there are no sounds, and nothing breaks', async () => {
  assert.deepEqual(await soundTools([], files)[0]!.call({}), []);
});

test('several folders of sounds are one list, and a name two of them have is the first one', async () => {
  const more = mkdtempSync(join(tmpdir(), 'reelblocks-more-'));
  try {
    for (const name of ['door.mp3', 'step.wav']) writeFileSync(join(more, name), `khác ${name}`);
    writeFileSync(join(more, 'manifest.json'), JSON.stringify({ tracks: [track('door', 'sfx', 'door.mp3'), track('step', 'sfx', 'step.wav')] }));
    const [list, take] = soundTools([folder, more], files);
    assert.deepEqual(((await list!.call({})) as { name: string }[]).map(s => s.name), ['door', 'step']);
    assert.equal(await take!.call({ name: 'door' }), await soundTools([folder], files)[1]!.call({ name: 'door' }));
    assert.match(String(await take!.call({ name: 'step' })), /\.wav$/);
  } finally {
    rmSync(more, { recursive: true, force: true });
  }
});
