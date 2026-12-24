// A story file as people write it: Windows line ends, a mark at the front, rules between the parts.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readStory } from '../apps/cli/story-file.ts';

test('a file becomes a story: rules between parts go, every word stays, and a wrong encoding is refused', t => {
  const folder = mkdtempSync(join(tmpdir(), 'reelblocks-test-')), path = join(folder, 'Mưa đêm.txt');
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const read = (bytes: string | Buffer) => (writeFileSync(path, bytes), readStory(path));
  const { title, text } = read('\uFEFFMưa rơi.\r\n\r\n* * *\r\n– Ai đó?\r\n---\r\nGió - và mưa.\r\n');
  assert.equal(title, 'Mưa đêm');
  assert.deepEqual(text.split('\n').filter(Boolean), ['Mưa rơi.', '– Ai đó?', 'Gió - và mưa.']);
  assert.throws(() => read(Buffer.from('Mưa rơi', 'utf16le')), /không phải UTF-8/);
  assert.throws(() => read(Buffer.from([0x4d, 0xfd, 0x61])), /không phải UTF-8/);
  assert.throws(() => read('\n***\n'), /không có chữ nào/);
});
