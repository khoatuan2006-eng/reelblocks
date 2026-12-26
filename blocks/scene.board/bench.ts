import { z } from 'zod';
import type { Bench, Desk, Part, Tool } from '#core';
import { BoardCut, boardFrames, CutId, FPS, Layout, NeedId, wordsOf, type BoardDraft as Draft, type FrameSet, type ScenePack, type Taken } from '#contracts';
import type { FrameJob, Frames } from '#engine';
import { inOrder, secondsOf, sketchOf, wrongInCut, wrongInPlace, wrongOnBoard } from './rules.ts';

/** Cuts on one picture of the sketch. */
const ON_ONE = 9;
/** Times the board may be mended after it was looked at. */
const ROUNDS = 2;

const Numbered = z.number().int().min(1);
/** The director never sees the names of pictures: they may promise something else than what is painted (BLUEPRINT 9.2). */
const PlaceByNumber = Layout.extend({ picture: Numbered, things: z.array(Layout.shape.things.element.extend({ picture: Numbered })).max(24) });

type Tools = Pick<Desk, 'tool'>;

async function draw(desk: Tools, draft: Draft, pack: ScenePack, ids: string[], sheet: boolean): Promise<string[]> {
  const drawn = sketchOf(draft, pack), beats = new Set(drawn.map(c => c.beat));
  const film: FrameJob['film'] = { cuts: drawn.map(c => ({ ...c, sounds: [] })), cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])), marks: [], timing: { ...pack.timing, beats: pack.timing.beats.filter(b => beats.has(b.beat)) } };
  return (await desk.tool<Frames>('frames.draw', { film, beats: pack.scene.beats, shots: ids.map(cut => ({ cut, moment: 0.5 })), sheet } satisfies FrameJob)).pictures;
}

/** One frame for every cut. Its faces are only stand-ins, so none is told of. */
export async function sketched(desk: Tools, draft: Draft, pack: ScenePack): Promise<FrameSet> {
  const drawn = sketchOf(draft, pack), pictures = await draw(desk, draft, pack, drawn.map(c => c.id), false), told = boardFrames(draft.cuts, pack);
  return { scene: pack.scene.id, cuts: drawn.map((c, i) => ({ cut: c.id, beat: c.beat, seconds: c.frames / FPS, heard: told.get(c.id)!.heard, shots: [{ moment: 0.5, picture: pictures[i]! }], faces: [] })) };
}

/** How often the sketch was looked at after a change, and whether the board changed since. */
export function looksOf(calls: Desk['calls']): { looks: number; changed: boolean } {
  let looks = 0, changed = true, touched = false;
  for (const { tool } of calls) {
    if (tool === 'board.put_place' || tool === 'board.put_cut' || tool === 'board.drop_cut') changed = touched = true;
    else if (tool === 'board.sketch' && changed) looks++, changed = false;
  }
  return { looks, changed: changed && touched };
}

/** Where the lead director works. A cut is a few words here; the pictures come for all of them at once. */
export function openBench(pack: ScenePack, desk: Desk, earlier: Draft | undefined): Omit<Required<Bench<Draft>>, 'says'> {
  let draft: Draft = earlier ?? { idea: '', places: [], cuts: [] };
  const numberOf = (what: string, name: string) => (pack.cast.find(c => c.need.id === what)?.asset.pictures.findIndex(p => p.name === name) ?? -1) + 1;
  const plan = (): string => {
    const told = boardFrames(draft.cuts, pack), lines = draft.cuts.map(c => `${c.id} (${secondsOf(told.get(c.id)?.frames ?? 0)}) nghe đọc: ${told.get(c.id)?.heard || '(không có lời)'}`), open = pack.scene.beats.filter(b => !draft.cuts.some(c => c.id.startsWith(`${b.id}.`))).map(b => b.id);
    return `Đã bố trí: ${draft.places.map(p => p.place).join(', ') || 'chưa nơi nào'}.\nTrên bàn:\n${lines.join('\n') || 'chưa có cut nào'}\n${open.length ? `Chưa phân cảnh: ${open.join(', ')}.` : 'Mọi beat đều có cut.'}`;
  };
  /** Mending has an end. What cannot be handed in may always be mended. */
  const mayMend = () => {
    if (looksOf(desk.calls).looks > ROUNDS && !wrongOnBoard(draft, pack).length) throw Error(`Đã hết ${ROUNDS} vòng sửa. Gọi submit để nộp bản đang có trên bàn.`);
  };
  const refuse = (what: string, wrong: string[]) => {
    if (wrong.length) throw Error(`Chưa ghi ${what}:\n- ${wrong.join('\n- ')}`);
  };
  const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Promise<Part[]>): Tool => ({ name, version: 1, offer: { about, input }, call });

  const tools = [
    tool('board.set_idea', 'Ghi một hai câu: cảnh đi từ đâu tới đâu, khoảnh khắc nào quan trọng nhất.', z.object({ idea: z.string().trim().min(1) }), async ({ idea }) => {
      draft = { ...draft, idea };
      return [{ text: 'Đã ghi.' }];
    }),
    tool('board.put_place', 'Ghi bố trí của một nơi chốn lúc cảnh tới đó lần đầu, thay bố trí cũ nếu đã có. Có lỗi thì không được ghi.', PlaceByNumber, async asked => {
      mayMend();
      const missing: string[] = [], nameOf = (what: string, number: number, where: string): string => {
        const asset = pack.cast.find(c => c.need.id === what)?.asset, found = asset?.pictures[number - 1];
        if (asset && !found) missing.push(`${where}: không có hình số ${number}, chỉ có từ 1 đến ${asset.pictures.length}`);
        return found?.name ?? `số ${number}`;
      };
      const layout: Layout = { ...asked, picture: nameOf(asked.place, asked.picture, asked.place), things: asked.things.map(t => ({ ...t, picture: nameOf(t.what, t.picture, `"${t.name}"`) })) };
      refuse(asked.place, missing);
      const next: Draft = { ...draft, places: [...draft.places.filter(p => p.place !== asked.place), layout] };
      refuse(asked.place, wrongInPlace(layout, next, pack));
      draft = next;
      // Cuts written before may name someone who is not there any more. They stay, and are told.
      const lost = draft.cuts.filter(c => c.place === asked.place).flatMap(c => wrongInCut(c, draft, pack).map(w => `${c.id}: ${w}`));
      return [{ text: [`Đã bố trí ${asked.place}.`, ...(lost.length ? [`Các cut sau phải sửa theo:\n- ${lost.join('\n- ')}`] : [])].join('\n') }];
    }),
    tool('board.put_cut', 'Ghi một cut, thay cut cùng mã nếu đã có. Nhận lại độ dài và lời nghe được của mọi cut. Có lỗi thì không được ghi.', BoardCut, async cut => {
      mayMend();
      refuse(cut.id, wrongInCut(cut, draft, pack));
      draft = { ...draft, cuts: [...draft.cuts.filter(c => c.id !== cut.id), cut].sort(inOrder) };
      return [{ text: plan() }];
    }),
    tool('board.drop_cut', 'Bỏ một cut.', z.object({ id: CutId }), async ({ id }) => {
      if (!draft.cuts.some(c => c.id === id)) throw Error(`Chưa có cut ${id}`);
      mayMend();
      draft = { ...draft, cuts: draft.cuts.filter(c => c.id !== id) };
      return [{ text: plan() }];
    }),
    tool('board.show', 'Đọc lại nguyên văn phân cảnh đang có trên bàn, để sửa tiếp từ đó.', z.object({}), async () => [
      { text: JSON.stringify({ ...draft, places: draft.places.map(p => ({ ...p, picture: numberOf(p.place, p.picture), things: p.things.map(t => ({ ...t, picture: numberOf(t.what, t.picture) })) })) }) },
    ]),
    tool('board.sketch', 'Vẽ ảnh phác của cả cảnh, mỗi cut một khung giữa, theo thứ tự. Phải xem sau lần sửa cuối thì mới nộp được.', z.object({}), async () => {
      const wrong = wrongOnBoard(draft, pack);
      if (wrong.length) throw Error(`Chưa vẽ được:\n- ${wrong.join('\n- ')}`);
      const { looks, changed } = looksOf(desk.calls), left = ROUNDS + 1 - (changed || !looks ? looks + 1 : looks);
      const unseen = pack.scene.present.filter(id => !draft.cuts.some(c => c.on.some(name => draft.places.some(p => p.place === c.place && p.things.some(t => t.name === name && t.what === id)))));
      const parts: Part[] = [{ text: [plan(), left > 0 ? `Còn ${left} vòng sửa: sửa chỗ yếu nhất rồi xem lại, hoặc nộp nếu đã ổn.` : 'Đã hết vòng sửa: gọi submit để nộp.', ...(unseen.length ? [`Có mặt mà chưa cut nào nhìn vào: ${unseen.join(', ')}`] : []), 'Mặt trong ảnh là mặt tạm.'].join('\n') }];
      for (let from = 0; from < draft.cuts.length; from += ON_ONE) parts.push(...(await draw(desk, draft, pack, draft.cuts.slice(from, from + ON_ONE).map(c => c.id), true)).map(picture => ({ picture })));
      return parts;
    }),
    tool('cast.look', 'Xem mọi hình (dáng) của một vai, đồ vật hay nơi chốn. Số ở góc mỗi ô là số để ghi vào "picture".', z.object({ need: NeedId }), async ({ need }) => {
      const asset = pack.cast.find(c => c.need.id === need)?.asset;
      if (!asset) throw Error(`Cảnh không có "${need}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      const pictures = await desk.tool<string[]>('cast.sheet', { asset, show: 'pictures' } satisfies { asset: Taken; show: 'pictures' });
      return [{ text: `${asset.pictures.length} hình, đánh số từ trái sang phải, trên xuống dưới.` }, ...pictures.map(picture => ({ picture }))];
    }),
  ];
  return { tools, draft: () => draft };
}

/** The lines of a beat with its words counted, a number before every fifth. */
export const counted = (quote: string): string => wordsOf(quote).map(({ word }, i) => (i % 5 === 0 ? `[${i + 1}] ${word}` : word)).join(' ');
