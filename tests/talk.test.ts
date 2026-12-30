// Who is read aloud where: in a bubble by the head of whoever speaks, or along the bottom.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CutDraft, type TimingLock } from '#contracts';
import { framesDrawTool, type FrameJob, type Frames } from '#engine';
import { timed } from '#sketch';
import type { Film } from '../packages/engine/stage.ts';
import { piecesOf, Talk, turnsOf, type Told } from '../packages/engine/talk.ts';
import { colorAt, cut, files, pack, prop, role, room } from './helpers/stage.ts';

const lan = { name: 'lan', what: 'lan', picture: 'đứng', face: 'cười', x: 400, y: 600, size: 400 };
/** One beat, a cut for each `more`, read evenly over all of its frames but the last ten. */
function scene(quote: string, frames: number, ...more: object[]): { film: Film; beats: Told[] } {
  const timing = { ...pack.timing, frames, beats: [{ ...pack.timing.beats[0]!, seconds: (frames - 10) / 30, sound: frames - 10, frames }] } as TimingLock;
  const cuts = timed(more.map((m, i) => CutDraft.parse(cut(`b1.${i + 1}`, { things: [lan], ...m }))), { ...pack, timing });
  return { film: { cuts, cast: { lan: role, phong: room, thu: prop }, marks: [], timing }, beats: [{ id: 'b1', quote, speaker: 'lan' }] };
}
const all = ({ film, beats }: ReturnType<typeof scene>) => Array.from({ length: film.timing.frames }, (_, n) => new Talk().at(film, n, beats));
const LONG = '"Hôm qua ta đã đợi ngươi dưới gốc cây suốt cả đêm. Vì sao ngươi không tới? Ta rất lo cho ngươi, cứ sợ ngươi gặp chuyện trên đường về nhà."';

test('what is said is told from what is told about it, by the quotation marks', () => {
  const told = (quote: string) => turnsOf(quote).map(t => [t.said, t.text, t.letter]);
  assert.deepEqual(told('"Ai bảo anh đến đây?" cô hỏi. “Đi đi!”\n'), [[true, 'Ai bảo anh đến đây?', 1], [false, 'cô hỏi.', 22], [true, 'Đi đi!', 31]]);
  assert.deepEqual(told('Lan cầm phong thư.'), [[false, 'Lan cầm phong thư.', 0]]);
  assert.deepEqual(told('Cô nói: "Không".'), [[false, 'Cô nói:', 0], [true, 'Không', 9]], 'dấu chấm trơ trọi không phải lời');
});

test('a long line is told in pieces that are read at a glance, by sentences first', () => {
  assert.deepEqual(piecesOf('Đi đi! Ta không muốn gặp ngươi.'), ['Đi đi! Ta không muốn gặp ngươi.']);
  assert.deepEqual(piecesOf('Hôm qua ta đã đợi ngươi dưới gốc cây, suốt cả đêm. Vì sao?'), ['Hôm qua ta đã đợi ngươi dưới gốc cây,', 'suốt cả đêm. Vì sao?']);
  const words = 'một hai ba bốn năm sáu bảy tám chín mười '.repeat(3).trim(), pieces = piecesOf(words);
  assert.equal(pieces.join(' '), words);
  assert.ok(pieces.every(p => p.length <= 44 && p.length > 20), pieces.join(' | '));
});

test('while somebody speaks the bubble stays where it is, as large as it is, and only its words change', () => {
  const read = all(scene(LONG, 240, {})), bubbles = read.flatMap(r => r?.bubble ?? []);
  assert.equal(bubbles.length, 240, 'có từ đầu tới hết đoạn, cả lúc nghỉ sau câu');
  assert.equal(new Set(bubbles.map(b => [b.x, b.y, b.w, b.h].join())).size, 1);
  const shown = [...new Set(bubbles.map(b => b.lines.join(' ')))];
  assert.equal(shown.join(' '), LONG.replaceAll('"', ''));
  assert.ok(shown.length >= 3 && read.every(r => !r?.caption));
});

test('a bubble keeps clear of every head and of the edges, however the camera moves', () => {
  const minh = { ...lan, name: 'minh', x: 700 };
  for (const more of [{}, { things: [lan, minh] }, { things: [{ ...lan, x: 1100 }] }, { camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 440, y: 330, zoom: 1.4 } } }]) {
    const some = scene(LONG, 240, more), { x, y, w, h } = new Talk().at(some.film, 100, some.beats)!.bubble!;
    assert.ok(x - w / 2 >= 0 && y - h / 2 >= 0 && x + w / 2 <= 1280 && y + h / 2 <= 690);
    for (const n of [0, 120, 239]) for (const [l, t, r, b] of new Talk().heads(some.film, some.film.cuts[0]!, 0, n)) {
      assert.ok(x + w / 2 <= l || x - w / 2 >= r || y + h / 2 <= t || y - h / 2 >= b, `đè lên đầu ở khung ${n}: ${JSON.stringify(more)}`);
    }
  }
});

test('what is told, and what is said by nobody who is seen, runs along the bottom, never in both places', () => {
  const quote = '"Ai bảo anh đến đây?" cô hỏi. "Đi đi!"', both = all(scene(quote, 130, {}));
  assert.deepEqual([...new Set(both.map(r => (r?.bubble ? `nói: ${r.bubble.lines.join(' ')}` : r?.caption ? `kể: ${r.caption.join(' ')}` : 'im')))], ['nói: Ai bảo anh đến đây?', 'kể: cô hỏi.', 'nói: Đi đi!']);
  for (const away of [{ things: [] }, { things: [{ ...lan, x: 1500 }] }, { things: [{ ...lan, face: null }] }]) {
    const read = all(scene(quote, 130, away));
    assert.ok(read.every(r => !r?.bubble) && read[5]!.caption!.join(' ').includes('Ai bảo anh đến đây?'), JSON.stringify(away));
  }
  const nobody = scene(quote, 130, {});
  assert.ok(new Talk().at(nobody.film, 5, [{ ...nobody.beats[0]!, speaker: null }])!.caption);
  assert.equal(new Talk().at(nobody.film, 5, []), null, 'hình phẳng thì không có chữ');
});

test('a bubble opens once, is there at once in the next cut, and finds a new place for another view', () => {
  const some = scene(LONG, 240, {}, { things: [{ ...lan, x: 900 }] }), read = all(some), next = read[some.film.cuts[0]!.frames]!.bubble!;
  assert.deepEqual([read[0]!.bubble!.local, read[10]!.bubble!.local, next.local > 60], [0, 10, true]);
  assert.notEqual(next.x, read[0]!.bubble!.x);
});

test('the bubble is drawn, white and with its words', async () => {
  const some = scene(LONG, 240, {}), { x, y, w, h } = new Talk().at(some.film, 120, some.beats)!.bubble!;
  const { pictures } = (await framesDrawTool(files).call({ ...some, shots: [{ cut: 'b1.1', moment: 0.5 }], sheet: false } as FrameJob)) as Frames;
  assert.equal(await colorAt(pictures[0]!, Math.round(x), Math.round(y - h / 2 + 8)), 'trắng');
  const inside = await Promise.all(Array.from({ length: 60 }, (_, i) => colorAt(pictures[0]!, Math.round(x - w / 2 + 20 + (i * (w - 40)) / 60), Math.round(y))));
  assert.ok(inside.some(c => c !== 'trắng'), 'có chữ');
});

test('nothing flashes by where a view changes just before or after somebody begins to speak, and no line is told ahead of its bubble', () => {
  const quote = 'Lan đứng dậy, lắc đầu. "Đừng tới đây nữa." Cô quay đi.', letters = quote.length;
  // The speech begins after 24 letters of a beat read evenly, and the second view some frames off that.
  for (const off of [-5, -1, 0, 1, 5]) {
    const some = scene(quote, 190, { things: [] }, {}), first = Math.round((180 * 24) / letters) + off;
    some.film.cuts[0]!.frames = first, some.film.cuts[1]!.frames = 190 - first;
    const shown: [string, number][] = [];
    for (const r of all(some)) {
      const now = r?.bubble ? `nói: ${r.bubble.lines.join(' ')}` : r?.caption ? `kể: ${r.caption.join(' ')}` : 'im';
      if (shown.at(-1)?.[0] === now) shown.at(-1)![1]++;
      else shown.push([now, 1]);
    }
    assert.deepEqual(shown.map(s => s[0]), ['kể: Lan đứng dậy, lắc đầu.', 'nói: Đừng tới đây nữa.', 'kể: Cô quay đi.', 'im'], `lệch ${off} khung`);
  }
});
