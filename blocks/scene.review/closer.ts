import { z } from 'zod';
import type { Bench, Desk, Part, Tool } from '#core';
import { CutId, VIEW, type Box, type FrameSet, type ReviewDraft } from '#contracts';

/** On one picture there are four in a row, each large enough to read a face in. */
const ON_ONE = 8;
/** Whole frames, three in a row, large enough to tell who is there. */
const CUTS_ON_ONE = 6;
/** Side of a spot, in pixels of a frame. */
const SPOT = 380;

interface Tile {
  about: string;
  picture: string;
  at: Box;
}

/** A square of `side` around a point, moved to lie inside the frame. */
function square(x: number, y: number, side: number): Box {
  const size = Math.round(Math.min(side, VIEW.height)), left = Math.round(Math.min(Math.max(0, x - size / 2), VIEW.width - size)), top = Math.round(Math.min(Math.max(0, y - size / 2), VIEW.height - size));
  return [left, top, left + size, top + size];
}

/** What a reviewer gets to check its answers against: every face and the places it is in doubt about, close by, and all cuts in a row. */
export function openBench(frames: FrameSet, desk: Pick<Desk, 'tool' | 'calls'>, open: ReadonlySet<string>): Bench<z.infer<typeof ReviewDraft>> {
  const Spot = z.object({
    cut: CutId,
    second: z.number().min(0).describe('giây của khung hình, như đã ghi cạnh ảnh'),
    x: z.number().min(0).max(1).describe('giữa chỗ cần xem, tính theo bề ngang khung hình: 0 là mép trái, 1 là mép phải'),
    y: z.number().min(0).max(1).describe('tính theo bề cao khung hình: 0 là mép trên, 1 là mép dưới'),
  });

  const faces = (): Tile[] => frames.cuts.filter(c => open.has(c.cut)).flatMap(c => [...c.faces].sort((a, b) => a.shot - b.shot).map(({ shot, box: [left, top, right, bottom] }) => {
    const { picture, moment } = c.shots[shot]!;
    return { about: `${c.cut} giây ${(moment * c.seconds).toFixed(1)}`, picture, at: square((left + right) / 2, (top + bottom) / 2, Math.max(100, (right - left) * 2.2)) };
  }));
  const near = ({ cut, second, x, y }: z.infer<typeof Spot>): Tile => {
    const found = frames.cuts.find(c => c.cut === cut);
    if (!found) throw Error(`Không có cut ${cut}. Có: ${frames.cuts.map(c => c.cut).join(', ')}`);
    const away = (moment: number) => Math.abs(moment * found.seconds - second), shot = found.shots.reduce((a, b) => (away(b.moment) < away(a.moment) ? b : a));
    return { about: `${cut} giây ${(shot.moment * found.seconds).toFixed(1)}`, picture: shot.picture, at: square(x * VIEW.width, y * VIEW.height, SPOT) };
  };
  /** Seen one by one, a cut does not tell who is missing from it. */
  const inARow = (): Tile[] => (frames.cuts.length < 2 ? [] : frames.cuts.map(({ cut, shots }) => {
    const middle = shots.reduce((a, b) => (Math.abs(b.moment - 0.5) < Math.abs(a.moment - 0.5) ? b : a));
    return { about: cut, picture: middle.picture, at: [0, 0, VIEW.width, VIEW.height] };
  }));
  const pages = async (title: string, tiles: Tile[], most = ON_ONE): Promise<Part[]> => {
    const parts: Part[] = [];
    for (let from = 0; from < tiles.length; from += most) {
      const page = tiles.slice(from, from + most);
      parts.push({ text: `${title}, theo số trên ảnh: ${page.map((t, i) => `${i + 1}. ${t.about}`).join('; ')}` }, { picture: await desk.tool<string>('pictures.tile', { tiles: page.map(({ picture, at }) => ({ picture, at })) }) });
    }
    return parts;
  };

  const closer: Tool = {
    name: 'frames.closer',
    version: 1,
    offer: {
      about: 'Xem lại trước khi nộp, chỉ gọi được một lần. Trả về mọi khuôn mặt trong cảnh, phóng to; những chỗ ghi trong "spots", là chỗ của từng lỗi bạn định ghi và từng điều bạn chưa chắc; và mọi cut xếp cạnh nhau theo thứ tự.',
      input: z.object({ spots: z.array(Spot).max(ON_ONE).default([]) }),
    },
    async call({ spots }: { spots: z.infer<typeof Spot>[] }): Promise<Part[]> {
      if (desk.calls.length) throw Error('Bạn đã xem lại rồi. Sửa câu trả lời nếu cần, rồi nộp bằng submit.');
      const parts = [...(await pages('Các khuôn mặt', faces())), ...(await pages('Những chỗ bạn hỏi', spots.map(near))), ...(await pages('Các cut xếp theo thứ tự, mỗi cut một khung giữa', inARow(), CUTS_ON_ONE))];
      return [...parts, { text: `${parts.length ? 'So từng câu trả lời với các ảnh này' : 'Không có gì để phóng to'}, rồi nộp bằng submit.` }];
    },
  };
  return { tools: [closer] };
}
