// The voice tool with a make-believe service, through the real ffmpeg, and audio.timing on top of it. No network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { capcut, edge, inTheText, Unspeakable, voiceTool, type Service } from '#audio';
import { Files, Runner, Store } from '#core';
import { lettersBy, phrasesOf, secondOf, type Scene, type TimingLock, type Voice } from '#contracts';
import timing from '../blocks/audio.timing/block.ts';

const folder = mkdtempSync(join(tmpdir(), 'reelblocks-test-')), files = new Files(join(folder, 'files'));
after(() => rmSync(folder, { recursive: true, force: true }));

/** A note of `heard` seconds with silence around it, the way services answer. */
function note(heard: number, before = 0.2, behind = 1.2): Buffer {
  const rate = 24000, count = Math.round((before + heard + behind) * rate), wav = Buffer.alloc(44 + 2 * count);
  wav.write('RIFF', 0), wav.writeUInt32LE(36 + 2 * count, 4), wav.write('WAVEfmt ', 8), wav.writeUInt32LE(16, 16), wav.writeUInt16LE(1, 20), wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24), wav.writeUInt32LE(2 * rate, 28), wav.writeUInt16LE(2, 32), wav.writeUInt16LE(16, 34), wav.write('data', 36), wav.writeUInt32LE(2 * count, 40);
  for (let i = Math.round(before * rate); i < (before + heard) * rate; i++) wav.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + 2 * i);
  return wav;
}
/** Says a tenth of a second per letter, and fails as many times as it is told to. */
function service(fails: Error[] = []) {
  const asked: string[] = [], slept: number[] = [];
  const speak: Service = async (text, speaker) => {
    asked.push(`${speaker}: ${text}`);
    const error = fails.shift();
    if (error) throw error;
    return { sound: note(text.length / 10), words: [...text.matchAll(/\p{L}+/gu)].map(w => [w[0], 0.2 + w.index / 10]) };
  };
  const open = (cachePath = ':memory:') => voiceTool({ services: { thu: speak }, files, cachePath, sleep: async ms => void slept.push(ms) });
  return { asked, slept, open };
}
const near = (a: number, b: number, off = 0.03) => assert.ok(Math.abs(a - b) <= off, `${a} khác ${b}`);
const say = { text: 'Trời mưa to', voice: 'thu.Lan', speed: 1 };

test('the silence a service adds is cut away, and what is left is measured on the file', async () => {
  const { open } = service(), tool = open(), { file, seconds } = (await tool.call(say)) as { file: string; seconds: number };
  near(seconds, 1.1 + 0.03 + 0.08);
  const heard = spawnSync('ffmpeg', ['-v', 'error', '-i', files.pathOf(file), '-f', 's16le', '-ac', '1', '-ar', '24000', 'pipe:1']).stdout;
  near(heard.length / 2 / 24000, seconds, 0.001);
  assert.ok(Math.max(...new Int16Array(heard.buffer.slice(heard.byteOffset, heard.byteOffset + heard.length))) > 7000);
  tool.close();
});

test('a line is asked for once: not again for another pace, another run or a twin beside it', async () => {
  const { asked, open } = service(), kept = join(folder, 'voices.sqlite'), tool = open(kept);
  const [a, b] = (await Promise.all([tool.call(say), tool.call({ ...say, text: ' Trời  mưa\nto ' })])) as { file: string; seconds: number }[];
  assert.deepEqual(a, b);
  const fast = (await tool.call({ ...say, speed: 1.25 })) as { file: string; seconds: number };
  near(fast.seconds, a!.seconds / 1.25);
  tool.close();
  const later = open(kept);
  assert.deepEqual(await later.call({ ...say, speed: 1.25 }), fast);
  assert.deepEqual(asked, ['Lan: Trời mưa to']);
  await later.call({ ...say, voice: 'thu.Minh' });
  // Whoever clears the folder of files gets the line read again, not the name of a file that is gone.
  rmSync(files.pathOf(a!.file));
  assert.deepEqual(await later.call(say), a);
  assert.ok(files.has(a!.file));
  assert.deepEqual(asked, ['Lan: Trời mưa to', 'Minh: Trời mưa to', 'Lan: Trời mưa to']);
  later.close();
});

test('the file knows when each word is read, at any pace, and a service that does not say so is read evenly', async () => {
  const tool = service().open(), marksOf = async (more: object = {}) => ((await tool.call({ ...say, ...more })) as { marks: [number, number][] }).marks;
  assert.deepEqual(await marksOf(), [[0, 0], [5, 0.5], [9, 0.9]]);
  (await marksOf({ speed: 2 })).forEach(([letter, second], i) => assert.deepEqual([letter, Math.round(second * 1000)], [[0, 0], [5, 250], [9, 450]][i]));
  const quiet = voiceTool({ services: { thu: async text => ({ sound: note(text.length / 10) }) }, files, cachePath: ':memory:' });
  assert.deepEqual(((await quiet.call(say)) as { marks: unknown[] }).marks, []);

  const quote = 'Trời\n mưa, to', slow = { seconds: 4, marks: [[0, 0], [5, 3]] as [number, number][] }, even = { seconds: 4, marks: [] };
  assert.deepEqual(phrasesOf(quote), [{ text: 'Trời mưa,', letter: 0 }, { text: 'to', letter: 10 }]);
  assert.deepEqual([secondOf(slow, quote, 5), secondOf(slow, quote, 10), lettersBy(slow, quote, 3), lettersBy(slow, quote, 1.5), lettersBy(slow, quote, 9)].map(n => Math.round(n * 100) / 100), [3, 3.71, 5, 2.5, 12]);
  assert.deepEqual([secondOf(even, quote, 6), lettersBy(even, quote, 2)], [2, 6]);
});

test('a passing trouble is waited out longer and longer; a lasting one is told, and never answered in another voice', async () => {
  const passing = service([Error('mạng đứt'), Error('mạng đứt')]), tool = passing.open();
  await tool.call(say);
  assert.deepEqual([passing.asked.length, passing.slept], [3, [2000, 4000]]);

  // Measured: Edge hangs up on two of three calls for hours. A film has dozens of lines, so one of them meets a long run of it.
  const evening = service(Array.from({ length: 12 }, () => Error('mạng đứt')));
  await evening.open().call(say);
  assert.deepEqual([evening.asked.length, Math.max(...evening.slept)], [13, 10_000]);

  const down = service(Array.from({ length: 40 }, () => Error('quá tải')));
  await assert.rejects(down.open().call(say), /thu\.Lan không đọc được «Trời mưa to»: quá tải \(đã thử 20 lần\)/);
  assert.ok(down.asked.length === 20 && down.asked.every(a => a.startsWith('Lan: ')));

  const never = service([new Unspeakable('không có giọng này')]);
  await assert.rejects(never.open().call(say), /không có giọng này$/);
  assert.equal(never.asked.length, 1);
  await assert.rejects(tool.call({ ...say, voice: 'la.Lan' }), /Không có dịch vụ giọng "la". Có: thu/);
  const mute = voiceTool({ services: { thu: async () => ({ sound: note(0) }) }, files, cachePath: ':memory:' });
  await assert.rejects(mute.call(say), /không có tiếng nào/);
});

test('the Edge door tells what cannot be helped from what may pass', async () => {
  await assert.rejects(edge('khong-co-python')('Xin chào.', 'vi-VN-HoaiMyNeural'), (e: Error) => e instanceof Unspeakable && /Không chạy được/.test(e.message));
  // Refused before anything is sent, or edge-tts is not here at all: either way it is told without using up the tries.
  // Asked through the tool, as films do: once in a while a Python that starts on a busy machine fails by itself.
  const tool = voiceTool({ services: { edge: edge() }, files, cachePath: ':memory:', sleep: async () => {} });
  await assert.rejects(tool.call({ ...say, voice: 'edge.bậy' }), (e: Error) => /edge\.bậy không đọc được/.test(e.message) && !/đã thử/.test(e.message));
  tool.close();
});

test('words heard in small letters, with their pauses, are found again in the text, and a number read out loses no word after it', () => {
  // The shape of a real answer of CapCut's Mai.
  const heard: [string, number][] = [['năm', 0.01], ['ba', 0.2], ['trăm', 0.4], ['，', 0.6], ['ông', 0.7], ['ta', 0.9], ['sp', 1.1], ['là', 1.3], ['ba', 1.5]];
  assert.deepEqual(inTheText('Năm 300, Ông ta... "Là ba!"', heard), [['Năm', 0.01], ['Ông', 0.7], ['ta', 0.9], ['Là', 1.3], ['ba', 1.5]]);
  // The first sound is where the text begins, also when it is a number.
  assert.deepEqual(inTheText('300 năm', [['ba', 0.1], ['trăm', 0.3], ['năm', 0.5]]), [['', 0.1], ['năm', 0.5]]);
  assert.deepEqual(inTheText('Đi thôi', []), []);
});

test('the CapCut door knows its voices by name, and tells what cannot be helped', async () => {
  await assert.rejects(capcut()('Xin chào.', 'khong-co'), (e: Error) => e instanceof Unspeakable && /không có giọng khong-co\. Có: mai/.test(e.message));
  await assert.rejects(capcut('khong-co-python')('Xin chào.', 'mai'), (e: Error) => e instanceof Unspeakable && /Không chạy được/.test(e.message));
});

const beat = (n: number, quote: string, speaker: string | null = null): Scene['beats'][number] => ({ id: `b${n}`, quote, speaker, mustSee: [{ id: `b${n}.m1`, kind: 'action', what: 'Mưa rơi', uses: [], level: 'must' }] });
const scene: Scene = { id: 'S01', title: 'Mưa', context: { story: 'Chuyện mới bắt đầu.', mood: 'yên', people: [] }, present: ['lan'], beats: [beat(4, 'Mưa rơi...'), beat(5, '"Đi thôi!"\n\n'), beat(6, 'Rồi nắng lên!'), beat(7, 'Chạy mau!', 'lan'), beat(8, '"Khoan đã…"'), beat(9, 'Ừ')] };
const voice: Voice = { id: 'thu.Lan', speed: 1, pad: 10 };

test('every beat lasts as long as it is heard, with the rests the words ask for', async () => {
  const { asked, open } = service(), tool = open(), runner = new Runner({ store: new Store(':memory:'), tools: [tool], limits: { tts: 3 } });
  const lock: TimingLock = (await runner.run(timing, { scene, voice })).outputs.timing;
  assert.deepEqual(lock.beats.map(b => [b.beat, b.before, b.after]), [['b4', 6, 10], ['b5', 0, 4], ['b6', 0, 0], ['b7', 0, 4], ['b8', 0, 10], ['b9', 0, 0]]);
  for (const b of lock.beats) assert.ok(b.sound >= Math.max(6, b.seconds * 30) && b.sound < b.seconds * 30 + 2 && b.frames === b.before + b.sound + 10 + b.after, JSON.stringify(b));
  assert.equal(lock.frames, lock.beats.reduce((sum, b) => sum + b.frames, 0));

  // What must be seen has nothing to do with the voice.
  const again = structuredClone(scene);
  again.beats[0]!.mustSee[0]!.what = 'Mưa to';
  assert.deepEqual((await runner.run(timing, { scene: again, voice })).outputs.timing, lock);
  assert.equal(asked.length, 6);
});
