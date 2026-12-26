import { z } from 'zod';
import { SentBack, type Bench, type Desk, type Part, type Tool } from '#core';
import { CutByNumber, CutId, FPS, Mark, MusicDraft, NeedId, type Box, type CutDraft, type FaceWord, type FrameSet, type ScenePack, type ScenePlan, type SceneState, type Taken } from '#contracts';
import type { SoundInfo } from '#assets';
import type { Film, FrameJob, Frames, Spot } from '#engine';
import { cardsOf, isUndressed, meantBy, recast, undressed } from './locks.ts';
import { cutNumbered, named } from './numbers.ts';
import { beatOf, clearFrom, framed, heardIn, inOrder, momentsOf, notesOn, timed, unheard, wrongIn, wrongOverall, type Draft } from './rules.ts';

const Text = z.string().trim().min(1);
const Moment = z.number().min(0).max(1);
/** Cuts on one overview picture. */
const ON_ONE = 9;
/** Times the director may look at the whole scene and mend it. The look after the last mending ends the work. */
const ROUNDS = 3;

type Tools = Pick<Desk, 'tool'>;
/** What there is to draw of a draft. */
type Drawn = Pick<Draft, 'cuts' | 'marks'>;

/** The cuts written so far, as if the beats without a cut did not exist. */
function filmOf({ cuts, marks }: Drawn, pack: ScenePack): Film {
  const film = timed(cuts, pack), beats = new Set(film.map(c => c.beat));
  return { cuts: film, cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])), marks, timing: { ...pack.timing, beats: pack.timing.beats.filter(b => beats.has(b.beat)) } };
}
const draw = (desk: Tools, drawn: Drawn, pack: ScenePack, shots: FrameJob['shots'], sheet: boolean): Promise<Frames> =>
  desk.tool<Frames>('frames.draw', { film: filmOf(drawn, pack), beats: pack.scene.beats, shots, sheet } satisfies FrameJob);

/** Every cut, large, at the moments that show all there is in it. */
export async function framesOf(desk: Tools, { cuts, marks }: Drawn, pack: ScenePack): Promise<FrameSet> {
  const heard = heardIn(cuts, pack), film = timed(cuts, pack).map(c => ({ ...c, moments: momentsOf(c) }));
  const drawn = await draw(desk, { cuts, marks }, pack, film.flatMap(c => c.moments.map(moment => ({ cut: c.id, moment }))), false), pictures = drawn.pictures.values(), faces = drawn.faces.values();
  return {
    scene: pack.scene.id,
    cuts: film.map(c => ({
      cut: c.id, beat: c.beat, seconds: c.frames / FPS, heard: heard.get(c.id)!,
      shots: c.moments.map(moment => ({ moment: Math.max(moment, clearFrom(c)), picture: pictures.next().value! })),
      faces: largest(c.moments.map(() => faces.next().value!)),
    })),
  };
}

/** Every face of a cut once, from the shot where it is largest. */
function largest(shots: Frames['faces']): FrameSet['cuts'][number]['faces'] {
  const wide = ({ box: [left, , right] }: { box: Box }) => right - left, best = new Map<string, { shot: number; box: Box }>();
  for (const [shot, faces] of shots.entries()) for (const { who, face, box } of faces) {
    const key = `${who}/${face}`, known = best.get(key);
    if (!known || wide({ box }) > wide(known)) best.set(key, { shot, box });
  }
  return [...best.values()];
}

/** What must be seen in a beat and never comes into the picture while that beat is on, for beats that have a cut. */
async function outOfSight(desk: Tools, { cuts, marks }: Drawn, pack: ScenePack): Promise<string[]> {
  const seen = await desk.tool<Record<string, string[]>>('frames.seen', { film: filmOf({ cuts, marks }, pack) });
  return pack.scene.beats.flatMap(beat => {
    const mine = cuts.filter(c => beatOf(c.id) === beat.id), shown = new Set(mine.flatMap(c => [c.place, ...c.things.filter(t => seen[c.id]!.includes(t.name)).map(t => t.what)]));
    if (!mine.length) return [];
    return beat.mustSee.filter(m => m.level === 'must').flatMap(m => m.uses.filter(id => !shown.has(id)).map(id => `${m.id} (${m.what}): "${id}" không lọt vào khung hình lúc nào trong ${beat.id}`));
  });
}

/** The plan as others read it: every cut with its length, every sound with its file. */
export async function planOf(desk: Tools, { cuts, marks, music }: Omit<Draft, 'cast'>, pack: ScenePack): Promise<ScenePlan> {
  const known = await soundsOf(desk), taken = new Map<string, Promise<string>>();
  const fileOf = (name: string) => taken.get(name) ?? taken.set(name, desk.tool<string>('sounds.take', { name })).get(name)!;
  const withFiles = <T extends { name: string }>(list: T[]) => Promise.all(list.map(async s => ({ ...s, file: await fileOf(s.name) })));
  return {
    scene: pack.scene.id,
    cuts: await Promise.all(timed(cuts, pack).map(async c => ({ ...c, sounds: await withFiles(c.sounds) }))),
    marks,
    music: (await withFiles(music)).map(m => ({ ...m, kind: known.find(s => s.name === m.name)?.kind === 'place' ? 'place' : 'music' })),
  };
}

export const soundsOf = (desk: Tools): Promise<SoundInfo[]> => desk.tool('sounds.list', {});

/** How often the whole scene was looked at after a change, and whether it changed since. */
export function looksOf(calls: Desk['calls']): { looks: number; changed: boolean } {
  let looks = 0, changed = true, touched = false;
  for (const { tool, input } of calls) {
    if (tool === 'plan.put_cut' || tool === 'plan.drop_cut') changed = touched = true;
    else if (tool === 'cast.mark' && input.spots?.length) changed = true;
    else if (tool === 'plan.overview' && changed) looks++, changed = false;
  }
  return { looks, changed: changed && touched };
}

/** Spots marked in an earlier scene, on pictures that are in this one too. */
export const knownMarks = ({ cast }: ScenePack, before: SceneState | null): Mark[] =>
  (before?.marks ?? []).filter(m => cast.some(c => c.need.id === m.what && c.asset.pictures.some(p => p.name === m.picture)));

/** Where the director works: cuts are written and seen one at a time (BLUEPRINT 9.2). */
export function openBench({ pack, before }: { pack: ScenePack; before: SceneState | null }, desk: Desk, earlier: Draft | undefined): Omit<Required<Bench<Draft>>, 'says'> & Pick<Bench, 'says'> {
  const swapped = earlier ? recast(earlier, pack.cast) : [], kept = earlier && undressed(earlier, swapped, pack.cast);
  let cuts = [...(kept?.cuts ?? [])], marks = [...(kept?.marks ?? knownMarks(pack, before))], music = earlier?.music ?? [];
  // Nothing is wrong with a cut nobody had a word for, so it stays shut.
  const said = desk.notes.length ? meantBy(desk.notes, cuts) : new Set<string>(), old = new Set(cuts.map(c => c.id));
  const open = new Set([...cuts.filter(c => said.has(c.id) || isUndressed(c)).map(c => c.id)]);
  const shut = () => cuts.filter(c => old.has(c.id) && !open.has(c.id)).map(c => c.id);
  const mayTouch = async (id: string) => {
    const now = cuts.find(c => c.id === id), beside = cuts.filter(c => beatOf(c.id) === beatOf(id));
    // A new cut takes time from the others of its beat.
    const free = now ? !shut().includes(id) : !beside.length || beside.some(c => !shut().includes(c.id));
    if (free || (now && wrongIn(now, pack, await soundsOf(desk), marks).length)) return;
    throw Error(`${now ? id : `${beatOf(id)} (mọi cut của beat này)`} đang khóa: không ai góp ý về nó. Thật sự phải đổi thì gọi plan.open kèm lý do`);
  };
  const seconds = (frames: number) => `${(frames / FPS).toFixed(1)} giây`;
  const plan = (): string => {
    const lines = timed(cuts, pack).map(c => `${c.id} (${seconds(c.frames)})`), open = pack.scene.beats.filter(b => !cuts.some(c => c.id.startsWith(`${b.id}.`))).map(b => b.id);
    return `Trên bàn: ${lines.join(', ') || 'chưa có cut nào'}.${open.length ? ` Chưa dựng: ${open.join(', ')}.` : ' Mọi beat đều có cut.'}`;
  };
  /** Mending has an end, or a director that is never content would never hand in. What cannot be handed in may always be mended. */
  const mayMend = async () => {
    if (looksOf(desk.calls).looks > ROUNDS && !wrongOverall({ cuts, marks, music }, pack, await soundsOf(desk)).length) throw Error(`Đã hết ${ROUNDS} vòng sửa. Gọi submit để nộp bản đang có trên bàn.`);
  };
  const listen = (id: string): string => `${id} nghe đọc: ${heardIn(cuts, pack).get(id) || '(không có lời)'}`;
  const need = (id: string) => {
    if (!cuts.some(c => c.id === id)) throw Error(`Chưa có cut ${id}. ${plan()}`);
  };
  const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Promise<Part[]>, loose = false): Tool => ({ name, version: 1, offer: { about, input, loose }, call });

  const tools = [
    tool('plan.put_cut', 'Ghi một cut lên bàn, thay cut cùng mã nếu đã có. Nhận lại ảnh đầu, giữa, cuối của cut, thêm ảnh ở những lúc có thứ chỉ hiện thoáng qua, và ảnh giữa có thước tọa độ của bối cảnh. Có lỗi thì cut không được ghi.', CutByNumber, async asked => {
      await mayMend();
      await mayTouch(asked.id);
      const inNames = named(asked, pack.cast);
      if (inNames.wrong.length) throw Error(`Chưa ghi ${asked.id}:\n- ${[...new Set(inNames.wrong)].join('\n- ')}`);
      const { cut, moved } = framed(inNames.cut);
      const wrong = wrongIn(cut, pack, await soundsOf(desk), marks);
      const next = [...cuts.filter(c => c.id !== cut.id), cut].sort(inOrder);
      const short = timed(next, pack).filter(c => c.frames < 1);
      if (short.length) wrong.push(`không đủ khung hình cho ${short.map(c => c.id).join(', ')}: tăng share hoặc bớt cut`);
      if (wrong.length) throw Error(`Chưa ghi ${cut.id}:\n- ${wrong.join('\n- ')}`);
      const shots = momentsOf(timed(next, pack).find(c => c.id === cut.id)!).map((moment): FrameJob['shots'][number] => ({ cut: cut.id, moment })), ruler = { cut: cut.id, moment: 0.5, ruler: true };
      // Four go on one picture and can still be judged. When there are more, the one with the ruler gets a picture of its own.
      const { pictures, cropped } = await draw(desk, { cuts: next, marks }, pack, shots.length < 4 ? [...shots, ruler] : shots, true);
      if (cropped.length) throw Error(`Chưa ghi ${cut.id}: mép khung cắt mất chữ ${cropped.map(c => `"${c.text}"`).join(', ')}`);
      if (shots.length > 3) pictures.push(...(await draw(desk, { cuts: next, marks }, pack, [ruler], false)).pictures);
      cuts = next;
      const notes = [...moved, ...notesOn(cut, cuts, before, pack)], worn = facesIn(cut, pack);
      return [{ text: [plan(), listen(cut.id), ...(worn.length ? [`Mặt đang dùng, theo người đã tả chúng từ hình:\n- ${worn.join('\n- ')}`] : []), ...(notes.length ? [`Số đo để bạn cân nhắc, không phải lỗi:\n- ${notes.join('\n- ')}`] : [])].join('\n') }, ...pictures.map(picture => ({ picture }))];
    }, true),
    tool('plan.drop_cut', 'Bỏ một cut khỏi bàn.', z.object({ id: CutId }), async ({ id }) => {
      need(id);
      await mayMend();
      await mayTouch(id);
      cuts = cuts.filter(c => c.id !== id);
      return [{ text: plan() }];
    }),
    tool('plan.open', 'Mở khóa một cut không ai góp ý, khi nó phải đổi theo cut khác. Chỉ cần lúc sửa bài cũ.', z.object({ id: CutId, why: Text }), async ({ id }) => {
      need(id);
      open.add(id);
      return [{ text: `Đã mở ${id}. Chỉ đổi đúng điều vừa nêu.` }];
    }),
    tool('plan.set_music', 'Đặt nhạc nền và tiếng nền của cả cảnh, thay toàn bộ danh sách cũ. "until" là cut cuối còn nghe, null là đến hết cảnh. Nhạc tự nhỏ đi khi có lời đọc.', z.object({ music: MusicDraft }), async given => {
      const known = await soundsOf(desk), wrong = given.music.flatMap(m => unheard(m.name, false, known));
      if (wrong.length) throw Error(`Chưa đặt nhạc: ${wrong.join('; ')}`);
      music = given.music;
      return [{ text: `Đã đặt ${music.length} lớp nhạc.` }];
    }, true),
    tool('plan.view', 'Xem một thời điểm của một cut ở cỡ lớn, kèm nguyên văn cut đang nằm trên bàn để sửa tiếp từ đó. moment từ 0 đến 1. ruler: vẽ thêm thước tọa độ của bối cảnh.', z.object({ cut: CutId, moment: Moment, ruler: z.boolean().default(false) }), async ({ cut, moment, ruler }) => {
      need(cut);
      const now = cuts.find(c => c.id === cut)!, whole = { text: JSON.stringify(cutNumbered(now, pack.cast)) };
      if (isUndressed(now)) return [whole, { text: 'Số 0 là hình hay mặt của tranh cũ, không còn nữa: chọn số mới trong cast.look. Mọi thứ khác giữ nguyên. Ghi lại cut rồi mới có ảnh.' }];
      return [whole, ...(await draw(desk, { cuts, marks }, pack, [{ cut, moment, ruler }], false)).pictures.map(picture => ({ picture }))];
    }),
    tool('plan.overview', 'Xem cả cảnh: ảnh giữa của mọi cut theo thứ tự. Dùng để soát mạch, nhịp và bố trí. Phải xem sau lần sửa cuối thì mới nộp được.', z.object({}), async () => {
      if (!cuts.length) throw Error(plan());
      const bare = cuts.filter(isUndressed).map(c => c.id);
      if (bare.length) throw Error(`Chưa xem cả cảnh được: ${bare.join(', ')} còn dùng hình của tranh cũ. Chọn hình mới cho các cut đó trước`);
      const pages = Array.from({ length: Math.ceil(cuts.length / ON_ONE) }, (_, i) => cuts.slice(i * ON_ONE, (i + 1) * ON_ONE));
      const unseen = pack.cast.filter(({ need }) => pack.scene.present.includes(need.id) && !cuts.some(c => c.things.some(t => t.what === need.id))).map(c => c.need.name);
      const missed = await outOfSight(desk, { cuts, marks }, pack);
      const { looks, changed } = looksOf(desk.calls), left = ROUNDS + 1 - (changed || !looks ? looks + 1 : looks);
      const rounds = left > 0 ? `Còn ${left} vòng sửa: sửa chỗ yếu nhất rồi xem lại cả cảnh, hoặc nộp nếu đã ổn.` : 'Đã hết vòng sửa: gọi submit để nộp.';
      const drawn: Part[] = [{ text: [plan(), rounds, ...cuts.map(c => listen(c.id)), ...(unseen.length ? [`Có mặt mà chưa cut nào cho thấy: ${unseen.join(', ')}`] : []), ...(missed.length ? [`Đo vị trí thì thấy còn thiếu (bỏ qua nếu hình khác đã vẽ sẵn thứ đó):\n- ${missed.join('\n- ')}`] : [])].join('\n') }];
      for (const page of pages) drawn.push(...(await draw(desk, { cuts, marks }, pack, page.map(c => ({ cut: c.id, moment: 0.5 })), true)).pictures.map(picture => ({ picture })));
      return drawn;
    }),
    tool('cast.look', 'Xem mọi hình (dáng) hoặc mọi mặt của một vai hay đồ vật. Số ở góc mỗi ô là số để ghi vào "picture" và "face".', z.object({ need: NeedId, show: z.enum(['pictures', 'faces']) }), async ({ need: id, show }) => {
      const asset = pack.cast.find(c => c.need.id === id)?.asset;
      if (!asset) throw Error(`Cảnh không có "${id}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      if (!asset[show].length) return [{ text: 'Mặt đã vẽ liền vào hình. Để face là null.' }];
      const pictures = await desk.tool<string[]>('cast.sheet', { asset, show } satisfies { asset: Taken; show: 'pictures' | 'faces' });
      return [{ text: `${asset[show].length} ${show === 'faces' ? 'mặt' : 'hình'}, đánh số từ trái sang phải, trên xuống dưới, trên ${pictures.length} ảnh.${show === 'faces' ? toldFaces(asset) : ''}` }, ...pictures.map(picture => ({ picture }))];
    }),
    tool('cast.mark', 'Đánh dấu chỗ gắn trên một hình của một vai hay đồ vật: bàn tay của một dáng, cán của thanh kiếm. Để spots trống thì chỉ xem hình đó cỡ lớn, kèm thước để đọc x, y. Ghi spots thì các chỗ đó được ghi, thay chỗ cùng tên trên hình đó, và bạn thấy lại chúng trên hình.', z.object({ need: NeedId, picture: z.number().int().min(1), spots: z.array(Mark.omit({ what: true, picture: true })).max(8).default([]) }), async ({ need: id, picture: number, spots }) => {
      const asset = pack.cast.find(c => c.need.id === id)?.asset, picture = asset?.pictures[number - 1];
      if (!asset) throw Error(`Cảnh không có "${id}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      if (!picture) throw Error(`"${id}" không có hình số ${number}. Có từ 1 đến ${asset.pictures.length}, xem bằng cast.look`);
      if (spots.length) await mayMend();
      const [left, top, right, bottom] = picture.box, off = spots.filter(s => s.x < left || s.x > right || s.y < top || s.y > bottom);
      if (off.length) throw Error(`Chưa đánh dấu: ${off.map(s => `"${s.spot}" (${s.x}, ${s.y})`).join(', ')} nằm ngoài hình. Hình này từ (${Math.round(left)}, ${Math.round(top)}) tới (${Math.round(right)}, ${Math.round(bottom)}) theo thước của cast.mark`);
      const here = (m: Mark) => m.what === id && m.picture === picture.name;
      marks = [...marks.filter(m => !here(m) || !spots.some(s => s.spot === m.spot)), ...spots.map(s => ({ ...s, what: id, picture: picture.name }))];
      const known = marks.filter(here).map(({ spot, x, y, tilt }): Spot => ({ spot, x, y, tilt }));
      return [{ text: `Hình số ${number} của "${id}": ${known.map(s => `${s.spot} (${s.x}, ${s.y}) hướng ${s.tilt}`).join('; ') || 'chưa đánh dấu chỗ nào'}.` }, { picture: await desk.tool<string>('cast.spots', { asset, picture: picture.name, spots: known }) }];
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
  const says = earlier && [
    ...(swapped.length ? [`Đã thay tranh: ${swapped.join(', ')}. Các cut có chúng vẫn giữ máy quay, vị trí, thời điểm, hiệu ứng; hình và mặt cũ đã bị gỡ ra, chỗ gắn cũng vậy.`] : []),
    `Cut đang mở: ${cuts.map(c => c.id).filter(id => !shut().includes(id)).join(', ') || 'không có'}. Đang khóa: ${shut().join(', ') || 'không có'}.`,
  ].join('\n');
  return { tools, says, draft: () => ({ cuts, marks, music, cast: cardsOf(pack.cast) }) };
}

const inWords = ({ moods, shows }: FaceWord): string => `${moods.join(' hoặc ')} (${shows})`;

/** What is known of the faces of an asset, by their numbers. */
function toldFaces({ faces }: Taken): string {
  const told = faces.flatMap(({ word }, i) => (word ? [`${i + 1}. ${inWords(word)}`] : []));
  return told.length ? `\nLời tả viết từ hình:\n${told.join('\n')}` : '';
}

/** Every face worn in a cut and what it shows. */
const facesIn = (cut: CutDraft, { cast }: ScenePack): string[] => cut.things.flatMap(t => {
  const faces = cast.find(c => c.need.id === t.what)?.asset.faces ?? [], worn = new Set([t.face, ...t.steps.map(s => s.face)]);
  return faces.flatMap(({ name, word }, i) => (word && worn.has(name) ? [`"${t.name}" mặt số ${i + 1}: ${inWords(word)}`] : []));
});
