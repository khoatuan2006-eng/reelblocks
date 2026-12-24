import { z } from 'zod';
import { SentBack, type Bench, type Desk, type Part, type Tool } from '#core';
import { CutDraft, CutId, FPS, MusicDraft, NeedId, type FrameSet, type ScenePack, type ScenePlan, type SceneState, type Taken } from '#contracts';
import type { SoundInfo } from '#assets';
import type { FrameJob, Frames } from '#engine';
import { framed, heardIn, inOrder, notesOn, timed, unheard, wrongIn, type Draft } from './rules.ts';

const Text = z.string().trim().min(1);
const Moment = z.number().min(0).max(1);
/** Cuts on one overview picture. */
const ON_ONE = 9;

type Tools = Pick<Desk, 'tool'>;

/** Draws moments of the cuts written so far, as if the beats without a cut did not exist. */
function draw(desk: Tools, cuts: CutDraft[], pack: ScenePack, shots: FrameJob['shots'], sheet: boolean): Promise<Frames> {
  const film = timed(cuts, pack), beats = new Set(film.map(c => c.beat));
  return desk.tool<Frames>('frames.draw', {
    film: { cuts: film, cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])), timing: { ...pack.timing, beats: pack.timing.beats.filter(b => beats.has(b.beat)) } },
    beats: pack.scene.beats, shots, sheet,
  } satisfies FrameJob);
}

/** Start, middle and end of every cut, large. */
export async function framesOf(desk: Tools, cuts: CutDraft[], pack: ScenePack): Promise<FrameSet> {
  const film = timed(cuts, pack), heard = heardIn(cuts, pack), { pictures } = await draw(desk, cuts, pack, film.flatMap(c => [0, 0.5, 1].map(moment => ({ cut: c.id, moment }))), false);
  return { scene: pack.scene.id, cuts: film.map((c, i) => ({ cut: c.id, beat: c.beat, seconds: c.frames / FPS, heard: heard.get(c.id)!, first: pictures[3 * i]!, middle: pictures[3 * i + 1]!, last: pictures[3 * i + 2]! })) };
}

/** The plan as others read it: every cut with its length, every sound with its file. */
export async function planOf(desk: Tools, { cuts, music }: Draft, pack: ScenePack): Promise<ScenePlan> {
  const known = await soundsOf(desk), taken = new Map<string, Promise<string>>();
  const fileOf = (name: string) => taken.get(name) ?? taken.set(name, desk.tool<string>('sounds.take', { name })).get(name)!;
  const withFiles = <T extends { name: string }>(list: T[]) => Promise.all(list.map(async s => ({ ...s, file: await fileOf(s.name) })));
  return {
    scene: pack.scene.id,
    cuts: await Promise.all(timed(cuts, pack).map(async c => ({ ...c, sounds: await withFiles(c.sounds) }))),
    music: (await withFiles(music)).map(m => ({ ...m, kind: known.find(s => s.name === m.name)?.kind === 'place' ? 'place' : 'music' })),
  };
}

export const soundsOf = (desk: Tools): Promise<SoundInfo[]> => desk.tool('sounds.list', {});

/** Where the director works: cuts are written and seen one at a time (BLUEPRINT 9.2). */
export function openBench({ pack, before }: { pack: ScenePack; before: SceneState | null }, desk: Desk, earlier: Draft | undefined): Bench<Draft> {
  let cuts = [...(earlier?.cuts ?? [])], music = earlier?.music ?? [];
  const seconds = (frames: number) => `${(frames / FPS).toFixed(1)} giây`;
  const plan = (): string => {
    const lines = timed(cuts, pack).map(c => `${c.id} (${seconds(c.frames)})`), open = pack.scene.beats.filter(b => !cuts.some(c => c.id.startsWith(`${b.id}.`))).map(b => b.id);
    return `Trên bàn: ${lines.join(', ') || 'chưa có cut nào'}.${open.length ? ` Chưa dựng: ${open.join(', ')}.` : ' Mọi beat đều có cut.'}`;
  };
  const listen = (id: string): string => `${id} nghe đọc: ${heardIn(cuts, pack).get(id) || '(không có lời)'}`;
  const need = (id: string) => {
    if (!cuts.some(c => c.id === id)) throw Error(`Chưa có cut ${id}. ${plan()}`);
  };
  const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Promise<Part[]>, loose = false): Tool => ({ name, version: 1, offer: { about, input, loose }, call });

  const tools = [
    tool('plan.put_cut', 'Ghi một cut lên bàn, thay cut cùng mã nếu đã có. Nhận lại ảnh đầu, giữa, cuối của cut và ảnh giữa có thước tọa độ của bối cảnh. Có lỗi thì cut không được ghi.', CutDraft, async asked => {
      const { cut, moved } = framed(asked);
      const wrong = wrongIn(cut, pack, await soundsOf(desk));
      const next = [...cuts.filter(c => c.id !== cut.id), cut].sort(inOrder);
      const short = timed(next, pack).filter(c => c.frames < 1);
      if (short.length) wrong.push(`không đủ khung hình cho ${short.map(c => c.id).join(', ')}: tăng share hoặc bớt cut`);
      if (wrong.length) throw Error(`Chưa ghi ${cut.id}:\n- ${wrong.join('\n- ')}`);
      const { pictures, cropped } = await draw(desk, next, pack, [{ moment: 0 }, { moment: 0.5 }, { moment: 1 }, { moment: 0.5, ruler: true }].map(shot => ({ cut: cut.id, ...shot })), true);
      if (cropped.length) throw Error(`Chưa ghi ${cut.id}: mép khung cắt mất chữ ${cropped.map(c => `"${c.text}"`).join(', ')}`);
      cuts = next;
      const notes = [...moved, ...notesOn(cut, cuts, before, pack)];
      return [{ text: [plan(), listen(cut.id), ...(notes.length ? [`Số đo để bạn cân nhắc, không phải lỗi:\n- ${notes.join('\n- ')}`] : [])].join('\n') }, ...pictures.map(picture => ({ picture }))];
    }, true),
    tool('plan.drop_cut', 'Bỏ một cut khỏi bàn.', z.object({ id: CutId }), async ({ id }) => {
      need(id);
      cuts = cuts.filter(c => c.id !== id);
      return [{ text: plan() }];
    }),
    tool('plan.set_music', 'Đặt nhạc nền và tiếng nền của cả cảnh, thay toàn bộ danh sách cũ. "until" là cut cuối còn nghe, null là đến hết cảnh. Nhạc tự nhỏ đi khi có lời đọc.', z.object({ music: MusicDraft }), async given => {
      const known = await soundsOf(desk), wrong = given.music.flatMap(m => unheard(m.name, false, known));
      if (wrong.length) throw Error(`Chưa đặt nhạc: ${wrong.join('; ')}`);
      music = given.music;
      return [{ text: `Đã đặt ${music.length} lớp nhạc.` }];
    }, true),
    tool('plan.view', 'Xem một thời điểm của một cut ở cỡ lớn. moment từ 0 đến 1. ruler: vẽ thêm thước tọa độ của bối cảnh.', z.object({ cut: CutId, moment: Moment, ruler: z.boolean().default(false) }), async ({ cut, moment, ruler }) => {
      need(cut);
      return (await draw(desk, cuts, pack, [{ cut, moment, ruler }], false)).pictures.map(picture => ({ picture }));
    }),
    tool('plan.overview', 'Xem cả cảnh: ảnh giữa của mọi cut theo thứ tự. Dùng để soát mạch, nhịp và bố trí trước khi nộp.', z.object({}), async () => {
      if (!cuts.length) throw Error(plan());
      const pages = Array.from({ length: Math.ceil(cuts.length / ON_ONE) }, (_, i) => cuts.slice(i * ON_ONE, (i + 1) * ON_ONE));
      const unseen = pack.cast.filter(({ need }) => pack.scene.present.includes(need.id) && !cuts.some(c => c.things.some(t => t.what === need.id))).map(c => c.need.name);
      const drawn: Part[] = [{ text: [plan(), ...cuts.map(c => listen(c.id)), ...(unseen.length ? [`Có mặt mà chưa cut nào cho thấy: ${unseen.join(', ')}`] : [])].join('\n') }];
      for (const page of pages) drawn.push(...(await draw(desk, cuts, pack, page.map(c => ({ cut: c.id, moment: 0.5 })), true)).pictures.map(picture => ({ picture })));
      return drawn;
    }),
    tool('cast.look', 'Xem mọi hình (dáng) hoặc mọi mặt của một vai hay đồ vật, đánh số kèm tên để ghi vào "picture" và "face".', z.object({ need: NeedId, show: z.enum(['pictures', 'faces']) }), async ({ need: id, show }) => {
      const asset = pack.cast.find(c => c.need.id === id)?.asset;
      if (!asset) throw Error(`Cảnh không có "${id}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      if (!asset[show].length) return [{ text: 'Mặt đã vẽ liền vào hình. Để face là null.' }];
      const pictures = await desk.tool<string[]>('cast.sheet', { asset, show } satisfies { asset: Taken; show: 'pictures' | 'faces' });
      return [{ text: asset[show].map((p, i) => `${i + 1} ${p.name}`).join(' · ') }, ...pictures.map(picture => ({ picture }))];
    }),
    tool('cast.refuse', 'Dừng việc vì tài nguyên đã chọn cho một vai, nơi chốn hay đồ vật không dùng được. Việc sẽ quay về khâu chọn tài nguyên. Chỉ dùng khi không cách dựng nào cứu được.', z.object({ need: NeedId, why: Text }), async ({ need: id, why }) => {
      if (!pack.cast.some(c => c.need.id === id)) throw Error(`Cảnh không có "${id}"`);
      throw new SentBack('asset', [{ by: 'director', about: id, text: why }]);
    }),
    tool('sounds.look', 'Danh sách nhạc nền, tiếng nền của nơi chốn, và tiếng động ngắn.', z.object({}), async () => {
      const all = await soundsOf(desk), list = (kind: SoundInfo['kind']) => all.filter(s => s.kind === kind).map(s => `${s.name} (${Math.round(s.seconds * 10) / 10}s)`).join(', ') || 'không có';
      return [{ text: `Nhạc nền: ${list('music')}\nTiếng nền của nơi chốn: ${list('place')}\nTiếng động ngắn: ${list('hit')}` }];
    }),
  ];
  return { tools, draft: () => ({ cuts, music }) };
}
