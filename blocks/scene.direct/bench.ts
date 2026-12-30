import { z } from 'zod';
import { hashOf, SentBack, type Bench, type Desk, type Part, type Tool } from '#core';
import { CutId, FPS, Mark, MOODS, MusicDraft, NeedId, type Box, type FrameSet, type ScenePack, type ScenePlan, type SceneState, type Taken } from '#contracts';
import type { SoundInfo } from '#assets';
import type { Film, FrameJob, Frames, Grip, SheetJob, Spot } from '#engine';
import { ActionByNumber, beatOf, byNumber, changed, Changes, clearFrom, compiled, CutSketch, heardIn, inOrder, momentsOf, named, numbered, Sketch, spanOf, StageByNumber, stagesAt, type SketchByNumber, type TimedCut } from '#sketch';
import { fewOf, inWords, moodsOf, ofMood } from './faces.ts';
import { cardsOf, isUndressed, meantBy, newcomers, recast, undressed } from './locks.ts';
import { notesOn, wrongIn, type Draft } from './rules.ts';

const Text = z.string().trim().min(1);
const Moment = z.number().min(0).max(1);
/** Pictures on one sheet that can still be judged. */
const ON_ONE = 9;
const pagesOf = <T>(all: T[], size = ON_ONE): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
/** Times the director may look at the whole scene and mend it. The look after the last mending ends the work. */
const ROUNDS = 3;

type Tools = Pick<Desk, 'tool'>;
/** Which way a thing held at a spot points, by the eighth of a turn from straight up. */
const TOWARD = ['lên', 'phải-lên', 'phải', 'phải-xuống', 'xuống', 'trái-xuống', 'trái', 'trái-lên'] as const;
const gripWords = (g: Grip): string => `${g.n}: ${g.kind === 'tay' ? `có thể là bàn tay, bên ${g.side} hình` : g.kind === 'ngực' ? 'giữa ngực, chỗ ôm đồ vào người' : `một điểm dọc theo vật, vật chĩa ${TOWARD[Math.round((g.tilt ?? 0) / 45) % 8]}`}`;

/** What there is to draw of a draft. */
export interface Drawn {
  cuts: TimedCut[];
  marks: Mark[];
}

/** The cuts written so far, as if the beats without a cut did not exist. */
function filmOf({ cuts, marks }: Drawn, pack: ScenePack): Film {
  const beats = new Set(cuts.map(c => c.beat));
  return { cuts, cast: Object.fromEntries(pack.cast.map(c => [c.need.id, c.asset])), marks, timing: { ...pack.timing, beats: pack.timing.beats.filter(b => beats.has(b.beat)) } };
}
const draw = (desk: Tools, drawn: Drawn, pack: ScenePack, shots: FrameJob['shots'], sheet: boolean, beats: FrameJob['beats'] = pack.scene.beats): Promise<Frames> =>
  desk.tool<Frames>('frames.draw', { film: filmOf(drawn, pack), beats, shots, sheet } satisfies FrameJob);

/** Every cut, large, at the moments that show all there is in it. */
export async function framesOf(desk: Tools, { cuts, marks }: Drawn, pack: ScenePack): Promise<FrameSet> {
  const heard = heardIn(cuts, pack), film = cuts.map(c => ({ ...c, moments: momentsOf(c) }));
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
    const mine = cuts.filter(c => c.beat === beat.id), shown = new Set(mine.flatMap(c => [c.place, ...c.things.filter(t => seen[c.id]!.includes(t.name)).map(t => t.what)]));
    if (!mine.length) return [];
    return beat.mustSee.filter(m => m.level === 'must').flatMap(m => m.uses.filter(id => !shown.has(id)).map(id => `${m.id} (${m.what}): "${id}" không lọt vào khung hình lúc nào trong ${beat.id}`));
  });
}

/** The plan as others read it: every cut with its length, every sound with its file. */
export async function planOf(desk: Tools, { cuts, marks, music }: Drawn & Pick<Draft, 'music'>, pack: ScenePack): Promise<ScenePlan> {
  const known = await soundsOf(desk), taken = new Map<string, Promise<string>>();
  const fileOf = (name: string) => taken.get(name) ?? taken.set(name, desk.tool<string>('sounds.take', { name })).get(name)!;
  const withFiles = <T extends { name: string }>(list: T[]) => Promise.all(list.map(async s => ({ ...s, file: await fileOf(s.name) })));
  return {
    scene: pack.scene.id,
    cuts: await Promise.all(cuts.map(async c => ({ ...c, sounds: await withFiles(c.sounds) }))),
    marks,
    music: (await withFiles(music)).map(m => ({ ...m, kind: known.find(s => s.name === m.name)?.kind === 'place' ? 'place' : 'music' })),
  };
}

export const soundsOf = (desk: Tools): Promise<SoundInfo[]> => desk.tool('sounds.list', {});

/** How often the whole scene was looked at after a change, and whether it changed since. */
export function looksOf(calls: Desk['calls']): { looks: number; changed: boolean } {
  let looks = 0, changed = true, touched = false;
  for (const { tool, input } of calls) {
    if (['stage.put', 'action.put', 'cut.put', 'plan.set_effects', 'plan.change', 'plan.drop'].includes(tool)) changed = touched = true;
    else if (tool === 'cast.mark' && input.spots?.length) changed = true;
    else if (tool === 'plan.overview' && changed) looks++, changed = false;
  }
  return { looks, changed: changed && touched };
}

/** Spots marked in an earlier scene, on pictures that are in this one too. */
export const knownMarks = ({ cast }: ScenePack, before: SceneState | null): Mark[] =>
  (before?.marks ?? []).filter(m => cast.some(c => c.need.id === m.what && c.asset.pictures.some(p => p.name === m.picture)));

/** What nobody has to read, because leaving it out means the same. */
const PLAIN: Record<string, unknown> = { tilt: 0, opacity: 1, life: 'still', dx: 0, dy: 0, closer: 1, plus: 0, nth: 1, at: 0, until: 1, volume: 1, strength: 1, held: true, over: 'picture', enter: 'cut', how: 'ease' };
const terse = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(terse);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([key, v]) => v !== null && v !== false && !(Array.isArray(v) && !v.length) && PLAIN[key] !== v).map(([key, v]) => [key, terse(v)]));
};
/** An action says all it says: letting go is `on: null`. */
const inFull = ({ start, ...action }: SketchByNumber['actions'][number]) => ({ ...action, start: terse(start) });
const written = ({ stages, actions, cuts, effects, sounds, music }: SketchByNumber): string =>
  [...stages.map(s => `Sân khấu: ${JSON.stringify(terse(s))}`), ...actions.map(a => `Hành động: ${JSON.stringify(inFull(a))}`), ...cuts.map(c => `Cut: ${JSON.stringify(terse(c))}`), ...effects.map((e, i) => `effects.${i}: ${JSON.stringify(terse(e))}`), ...sounds.map((s, i) => `sounds.${i}: ${JSON.stringify(terse(s))}`), ...music.map((m, i) => `music.${i}: ${JSON.stringify(terse(m))}`)].join('\n');

const WIDE = { from: { x: 640, y: 360, zoom: 1 }, to: null, how: 'ease' } as const;
/** A place as it is through the whole scene, seen from one spot: a cut for every beat. */
const wideOf = (sketch: Sketch, place: string, pack: ScenePack): TimedCut[] =>
  compiled({ ...sketch, cuts: pack.scene.beats.map(b => ({ id: `${b.id}.1`, start: null, place, camera: WIDE, enter: 'cut', tweaks: [], words: [], effects: [] })) }, pack).cuts;

/** Where a frame of the scene falls. */
function shotAt(cuts: TimedCut[], frame: number): { cut: string; moment: number } {
  let start = 0;
  for (const { id, frames } of cuts) {
    if (frame < start + frames) return { cut: id, moment: Math.round((1000 * (frame - start)) / (frames - 1)) / 1000 };
    start += frames;
  }
  return { cut: cuts.at(-1)!.id, moment: 1 };
}

/** The ids of cuts that look otherwise than before, and of those that came or went. */
function differing(before: TimedCut[], after: TimedCut[]): string[] {
  const seen = (cuts: TimedCut[]) => new Map(cuts.map(c => [c.id, hashOf({ ...c, sounds: [] })])), [old, now] = [seen(before), seen(after)];
  return [...new Set([...old.keys(), ...now.keys()])].filter(id => old.get(id) !== now.get(id)).sort((a, b) => inOrder({ id: a }, { id: b }));
}

const withThese = <T>(old: T[], given: T[], key: (one: T) => string): T[] => [...old.map(o => given.find(g => key(g) === key(o)) ?? o), ...given.filter(g => !old.some(o => key(o) === key(g)))];

/** Where the director works. It says once what is there and what happens, then where to look from, and sees all of it (BLUEPRINT 9.2). */
export function openBench({ pack, before }: { pack: ScenePack; before: SceneState | null }, desk: Desk, earlier: Draft | undefined): Omit<Required<Bench<Draft>>, 'says'> & Pick<Bench, 'says'> {
  const { cast } = pack, swapped = earlier ? recast(earlier, cast) : [], added = earlier ? newcomers(earlier, pack) : [];
  const { cast: _, ...kept } = earlier ? undressed(earlier, swapped, cast) : { cast: {}, stages: [], actions: [], effects: [], sounds: [], cuts: [], marks: knownMarks(pack, before), music: [] };
  let now: Sketch = kept, film = compiled(now, pack, true).cuts;
  // Nothing is wrong with a cut nobody had a word for, so it stays shut.
  const old = film.map(c => c.id), said = desk.notes.length ? meantBy(desk.notes, film) : new Set<string>();
  const open = new Set(film.filter(c => said.has(c.id) || isUndressed(c) || added.some(a => a.beats.includes(c.beat))).map(c => c.id));
  const shut = () => old.filter(id => !open.has(id) && film.some(c => c.id === id));

  const seconds = (frames: number) => `${(frames / FPS).toFixed(1)} giây`;
  const whenIs = (frame: number): string => {
    let start = 0;
    for (const { beat, frames } of pack.timing.beats) {
      if (frame < start + frames) return `${beat} giây ${((frame - start) / FPS).toFixed(1)}`;
      start += frames;
    }
    return 'cuối cảnh';
  };
  const plan = (): string => {
    const left = pack.scene.beats.filter(b => !now.cuts.some(c => beatOf(c.id) === b.id)).map(b => b.id);
    return `Trên bàn: ${now.stages.length} sân khấu, ${now.actions.length} hành động, cut ${film.map(c => `${c.id} (${seconds(c.frames)})`).join(', ') || 'chưa có'}.${left.length ? ` Chưa có cut: ${left.join(', ')}.` : ' Mọi beat đều có cut.'}`;
  };
  /** How a stage stands at a frame, a line for each thing. */
  const stood = (frame: number, places?: string[]): string => stagesAt(now, pack, frame).filter(s => !places || places.includes(s.place)).map(({ place, things }) =>
    `Sân khấu ${place} lúc ${whenIs(frame)}:\n${things.map(t => {
      const { picture, face } = numbered(t, cast, t.what), where = t.on !== null && t.spot !== null ? `ở "${t.spot}" của ${t.on}` : `(${Math.round(t.x)}, ${Math.round(t.y)})${t.on ? ` dính vào ${t.on}` : ''}`;
      return `- ${t.name}: hình ${picture}${face ? `, mặt ${face}` : ''}, ${where}, cỡ ${Math.round(t.size)}`;
    }).join('\n') || '- trống'}`).join('\n');
  /** How long a cut is, how close its camera is, and what is read over it. */
  const listen = (id: string): string => {
    const { frames, camera: { from, to } } = film.find(c => c.id === id)!;
    return `${id}: ${seconds(frames)}, ${to ? `máy phóng từ ${from.zoom} tới ${to.zoom} lần` : `máy không đi, phóng ${from.zoom} lần`}. Nghe đọc: ${heardIn(film, pack).get(id) || '(không có lời)'}`;
  };
  const need = (id: string) => {
    if (!film.some(c => c.id === id)) throw Error(`Chưa có cut ${id}. ${plan()}`);
  };
  /** Mending has an end, or a director that is never content would never hand in. What cannot be handed in may always be mended. */
  const mayMend = async () => {
    if (looksOf(desk.calls).looks > ROUNDS && !wrongIn(now, pack, await soundsOf(desk)).length) throw Error(`Đã hết ${ROUNDS} vòng sửa. Gọi submit để nộp bản đang có trên bàn.`);
  };
  const asPictures = (pictures: string[]): Part[] => pictures.map(picture => ({ picture }));
  const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Promise<Part[]>, loose = false): Tool => ({ name, version: 1, offer: { about, input, loose }, call });

  interface Showing {
    /** Cuts to show at every moment that counts, and to be told what is read over them. Others that changed are shown by their middles. */
    whole?: string[];
    /** Seen from afar, before the cuts. */
    first?: (sketch: Sketch) => Promise<Part[]>;
    says?: () => string[];
  }
  /** Puts the scene on the table as it would be then, or refuses and leaves it as it was, and shows what looks otherwise now. */
  const settle = async (asked: SketchByNumber, { whole = [], first, says }: Showing): Promise<Part[]> => {
    const refuse = (wrong: string[]) => {
      if (wrong.length) throw Error(`Chưa ghi gì:\n- ${[...new Set(wrong)].slice(0, 12).join('\n- ')}`);
    };
    const { sketch, wrong } = named(asked, cast);
    refuse(wrong);
    // What was wrong before may be put right one by one.
    const known = await soundsOf(desk), had = wrongIn(now, pack, known, true), left = wrongIn(sketch, pack, known, true);
    refuse(left.filter(w => !had.includes(w)));
    const next = compiled(sketch, pack, true).cuts, touched = differing(film, next), closed = film.length ? touched.filter(id => shut().includes(id)) : [];
    if (closed.length) throw Error(`Chưa ghi gì: làm vậy thì ${closed.join(', ')} cũng đổi, mà các cut đó đang khóa vì không ai góp ý. Chỉ muốn đổi trong một cut thì dùng tweaks của cut đó. Thật sự phải đổi thì gọi plan.open kèm lý do`);

    const drawn = { cuts: next, marks: sketch.marks }, ready = next.filter(c => !isUndressed(c)).map(c => c.id), pictures: string[] = [], cropped: Frames['cropped'] = [];
    const large = whole.filter(id => ready.includes(id)).flatMap(id => momentsOf(next.find(c => c.id === id)!).map(moment => ({ cut: id, moment })));
    const middles = touched.filter(id => ready.includes(id) && !whole.includes(id)), few = middles.slice(0, ON_ONE);
    for (const page of [...pagesOf(large, large.length <= 8 ? 4 : ON_ONE), ...(few.length ? [few.map(cut => ({ cut, moment: 0.5 }))] : [])]) {
      const done = await draw(desk, drawn, pack, page, true);
      pictures.push(...done.pictures);
      cropped.push(...done.cropped);
    }
    refuse(cropped.map(c => `${c.cut}: mép khung cắt mất chữ "${c.text}"`));
    const afar = first && !left.length ? await first(sketch) : [];
    [now, film] = [sketch, next];

    const shown = film.filter(c => [...whole, ...middles].includes(c.id)), told = (list: (c: TimedCut) => string[]) => [...new Set(shown.flatMap(c => list(c).map(line => `${c.id}: ${line}`)))];
    const notes = told(c => notesOn(c, pack)), worn = shown.map(c => ({ id: c.id, faces: facesIn(c, pack) })).filter(c => c.faces.length);
    return [
      { text: [
        plan(),
        ...(left.length ? [`Còn phải sửa mới nộp được:\n- ${left.slice(0, 12).join('\n- ')}`] : []),
        ...(left.length ? [] : (says?.() ?? [])),
        ...whole.map(listen),
        ...(middles.length ? [`Cut khác cũng đổi hình: ${middles.join(', ')}${middles.length > few.length ? `. Chỉ hiện ${few.length} cut đầu` : ''}`] : []),
        ...(worn.length ? [`Mặt đang dùng:\n${worn.map(c => `- ${c.id}: ${c.faces.map(f => `${f.who} ${f.n}`).join(', ')}`).join('\n')}\nNgười đã tả chúng từ hình viết:\n- ${[...new Set(worn.flatMap(c => c.faces.map(f => `"${f.who}" mặt số ${f.n}: ${f.told}`)))].join('\n- ')}`] : []),
        ...(notes.length ? [`Số đo để bạn cân nhắc, không phải lỗi:\n- ${notes.join('\n- ')}`] : []),
      ].join('\n') },
      ...afar, ...asPictures(pictures),
    ];
  };

  /** Actions as they go by, seen from afar. */
  const strip = async (sketch: Sketch, ids: string[]): Promise<Part[]> => {
    const parts: Part[] = [], each = ids.length === 1 ? 6 : ids.length <= 3 ? 3 : 2;
    for (const { place } of sketch.stages) {
      const wide = wideOf(sketch, place, pack), here = sketch.actions.filter(a => ids.includes(a.id) && placeOf(sketch, a) === place);
      const shots = here.flatMap(a => {
        const [from, until] = spanOf(sketch, pack, a.id), count = until - from < 2 ? 1 : each;
        return Array.from({ length: count }, (_, i) => ({ id: a.id, frame: Math.min(pack.timing.frames - 1, Math.round(count === 1 ? from + 6 : from + ((until - from) * i) / (count - 1))) }));
      });
      for (const page of pagesOf(shots)) {
        const { pictures } = await draw(desk, { cuts: wide, marks: sketch.marks }, pack, page.map(s => shotAt(wide, s.frame)), true, []);
        parts.push({ text: `Cả nơi ${place}, các ô từ trái sang phải, trên xuống dưới: ${page.map((s, i) => `${i + 1}. ${s.id}, ${whenIs(s.frame)}`).join('; ')}` }, ...asPictures(pictures));
      }
    }
    return parts;
  };
  const lastOf = (ids: string[]) => Math.max(0, ...ids.map(id => spanOf(now, pack, id)[1]));
  const told = () => byNumber(now, cast);

  const tools = [
    tool('stage.put', 'Bày một nơi: nền, và mọi người, đồ vật ở đó khi cảnh bắt đầu. Khai một lần, mọi cut ở nơi này dùng chung, và chúng giữ nguyên tới khi có hành động đổi chúng. Gọi lại cùng nơi thì bày lại từ đầu. Nhận lại ảnh toàn nơi kèm thước tọa độ.', StageByNumber, async stage => {
      await mayMend();
      const then = before?.places.find(p => p.place === stage.place)?.things.filter(t => !stage.things.some(s => s.name === t.name)).map(t => t.name) ?? [];
      return settle({ ...told(), stages: withThese(told().stages, [stage], s => s.place) }, {
        first: async sketch => {
          const wide = wideOf(sketch, stage.place, pack);
          return asPictures((await draw(desk, { cuts: wide, marks: sketch.marks }, pack, [{ cut: wide[0]!.id, moment: 0, ruler: true }], false, [])).pictures);
        },
        says: () => (then.length ? [`Cuối cảnh trước còn ở đây mà bây giờ không có: ${then.join(', ')}`] : []),
      });
    }, true),
    tool('action.put', 'Ghi một hay nhiều hành động: ai, bắt đầu ở chữ nào trong lời đọc hoặc sau hành động nào, kéo dài mấy giây, đổi gì. Kết quả giữ nguyên về sau, qua mọi cut. Cùng id thì thay hành động cũ. Nhận lại dải hình của chúng nhìn từ xa, và trạng thái sân khấu sau đó.', z.object({ actions: z.array(ActionByNumber).min(1).max(40) }), async ({ actions }) => {
      await mayMend();
      const ids = actions.map(a => a.id);
      return settle({ ...told(), actions: withThese(told().actions, actions, a => a.id) }, { first: sketch => strip(sketch, ids), says: () => [stood(lastOf(ids), [...new Set(now.actions.filter(a => ids.includes(a.id)).map(a => placeOf(now, a)))])] });
    }, true),
    tool('cut.put', 'Đặt máy quay: một hay nhiều cut, mỗi cut bắt đầu ở chữ nào, nhìn vào ai, cỡ khung nào, kèm chữ vẽ và hiệu ứng riêng của nó. Cut không dời được gì trên sân khấu. Cùng id thì thay cut cũ. Nên ghi trọn các cut của một hay vài beat trong một lần gọi. Nhận lại ảnh của từng cut ở những lúc đáng xem.', z.object({ cuts: z.array(CutSketch).min(1).max(12) }), async ({ cuts }) => {
      await mayMend();
      return settle({ ...told(), cuts: withThese(told().cuts, cuts, c => c.id).sort(inOrder) }, { whole: cuts.map(c => c.id) });
    }, true),
    tool('plan.set_effects', 'Đặt hiệu ứng của nơi chốn chạy qua nhiều cut, như mưa, sương, đèn, thay toàn bộ danh sách cũ. Hiệu ứng của riêng một cut thì ghi trong cut đó.', z.object({ effects: Sketch.shape.effects.unwrap() }), async ({ effects }) => {
      await mayMend();
      return settle({ ...told(), effects }, {});
    }, true),
    tool('plan.set_sounds', 'Đặt âm thanh của cả cảnh. sounds: tiếng động ngắn, mỗi tiếng bắt đầu ở một chữ hoặc sau một hành động. music: nhạc nền và tiếng nền; "until" là cut cuối còn nghe, null là đến hết cảnh, nhạc tự nhỏ đi khi có lời đọc. Danh sách nào được gửi thì thay toàn bộ danh sách cũ đó.', z.object({ sounds: Sketch.shape.sounds.unwrap().optional(), music: MusicDraft.optional() }), async ({ sounds, music }) => settle({ ...told(), ...(sounds && { sounds }), ...(music && { music }) }, {}), true),
    tool('plan.change', 'Đổi vài chỗ của những gì đã ghi, mọi thứ khác giữ nguyên. Một lần gọi đổi được nhiều chỗ ở sân khấu, hành động và cut. Mọi cut chịu ảnh hưởng tự đổi theo, và bạn nhận lại ảnh giữa của chúng. Có một lỗi thì không chỗ nào bị đổi.', z.object({ changes: Changes }), async ({ changes }) => {
      await mayMend();
      const made = changed(told(), changes);
      if (made.wrong.length) throw Error(`Chưa đổi gì:\n- ${made.wrong.join('\n- ')}`);
      return settle(made.sketch, {});
    }, true),
    tool('plan.drop', 'Bỏ các hành động và các cut khỏi bàn, theo id.', z.object({ actions: z.array(Text).default([]), cuts: z.array(CutId).default([]) }), async ({ actions, cuts }) => {
      await mayMend();
      const none = [...actions.filter(id => !now.actions.some(a => a.id === id)), ...cuts.filter(id => !now.cuts.some(c => c.id === id))];
      if (none.length) throw Error(`Trên bàn không có ${none.join(', ')}`);
      return settle({ ...told(), actions: told().actions.filter(a => !actions.includes(a.id)), cuts: told().cuts.filter(c => !cuts.includes(c.id)) }, {});
    }),
    tool('plan.open', 'Mở khóa những cut không ai góp ý, khi chúng phải đổi theo chỗ bị góp ý. Chỉ cần lúc sửa bài cũ.', z.object({ cuts: z.array(CutId).min(1), why: Text }), async ({ cuts }) => {
      cuts.forEach(need);
      cuts.forEach(id => open.add(id));
      return [{ text: `Đã mở ${cuts.join(', ')}. Chỉ đổi đúng điều vừa nêu.` }];
    }),
    tool('plan.read', 'Đọc lại nguyên văn mọi thứ đang nằm trên bàn. Trường để mặc định thì không in ra.', z.object({}), async () => [{ text: `${plan()}\n${written(told())}${film.some(isUndressed) ? '\nSố 0 là hình hay mặt của tranh cũ, không còn nữa: chọn số mới trong cast.look. Mọi thứ khác giữ nguyên.' : ''}` }]),
    tool('plan.view', 'Xem một thời điểm của một cut ở cỡ lớn, kèm trạng thái sân khấu lúc đó. moment từ 0 đến 1. ruler: vẽ thêm thước tọa độ của nơi chốn.', z.object({ cut: CutId, moment: Moment, ruler: z.boolean().default(false) }), async ({ cut: id, moment, ruler }) => {
      need(id);
      const at = film.findIndex(c => c.id === id), cut = film[at]!, start = pack.timing.beats.slice(0, pack.timing.beats.findIndex(b => b.beat === cut.beat)).reduce((sum, b) => sum + b.frames, 0) + film.slice(0, at).filter(c => c.beat === cut.beat).reduce((sum, c) => sum + c.frames, 0);
      const text = [JSON.stringify(terse(now.cuts.find(c => c.id === id))), stood(start + Math.round(moment * (cut.frames - 1)), [cut.place])].join('\n');
      if (isUndressed(cut)) return [{ text: `${text}\nSố 0 là hình hay mặt của tranh cũ, không còn nữa: chọn số mới trong cast.look rồi mới có ảnh.` }];
      return [{ text }, ...asPictures((await draw(desk, { cuts: film, marks: now.marks }, pack, [{ cut: id, moment, ruler }], false)).pictures)];
    }),
    tool('plan.overview', 'Xem cả cảnh: ảnh giữa của mọi cut theo thứ tự. Dùng để soát mạch, nhịp và bố trí. Phải xem sau lần sửa cuối thì mới nộp được.', z.object({}), async () => {
      if (!film.length) throw Error(plan());
      const bare = film.filter(isUndressed).map(c => c.id);
      if (bare.length) throw Error(`Chưa xem cả cảnh được: ${bare.join(', ')} còn dùng hình của tranh cũ. Chọn hình mới trước`);
      const unseen = cast.filter(({ need }) => pack.scene.present.includes(need.id) && !film.some(c => c.things.some(t => t.what === need.id))).map(c => c.need.name);
      const drawn = { cuts: film, marks: now.marks }, missed = await outOfSight(desk, drawn, pack);
      const { looks, changed } = looksOf(desk.calls), left = ROUNDS + 1 - (changed || !looks ? looks + 1 : looks);
      const rounds = left > 0 ? `Còn ${left} vòng sửa: sửa chỗ yếu nhất rồi xem lại cả cảnh, hoặc nộp nếu đã ổn.` : 'Đã hết vòng sửa: gọi submit để nộp.';
      const parts: Part[] = [{ text: [plan(), rounds, ...film.map(c => listen(c.id)), ...(unseen.length ? [`Có mặt mà chưa cut nào cho thấy: ${unseen.join(', ')}`] : []), ...(missed.length ? [`Đo vị trí thì thấy còn thiếu (bỏ qua nếu hình khác đã vẽ sẵn thứ đó):\n- ${missed.join('\n- ')}`] : [])].join('\n') }];
      for (const page of pagesOf(film)) parts.push(...asPictures((await draw(desk, drawn, pack, page.map(c => ({ cut: c.id, moment: 0.5 })), true)).pictures));
      return parts;
    }),
    tool('cast.look', 'Xem mọi hình (dáng) hoặc mọi mặt của một vai hay đồ vật. Số ở góc mỗi ô là số để ghi vào "picture" và "face". Vai có quá nhiều mặt thì cho thấy trước vài mặt của mỗi cảm xúc; ghi thêm mood để xem hết các mặt của một cảm xúc.', z.object({ need: NeedId, show: z.enum(['pictures', 'faces']), mood: z.enum(MOODS).optional() }), async ({ need: id, show, mood }) => {
      const asset = pack.cast.find(c => c.need.id === id)?.asset;
      if (!asset) throw Error(`Cảnh không có "${id}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      if (!asset[show].length) return [{ text: 'Mặt đã vẽ liền vào hình. Để face là null.' }];
      if (show === 'pictures') {
        const pictures = await desk.tool<string[]>('cast.sheet', { asset, show } satisfies SheetJob);
        return [{ text: `${asset.pictures.length} hình, đánh số từ trái sang phải, trên xuống dưới, trên ${pictures.length} ảnh.` }, ...asPictures(pictures)];
      }
      const { faces } = asset, wearing = [...now.stages, ...(before?.places ?? [])].flatMap(s => s.things).filter(t => t.what === id).flatMap(t => t.face ?? []);
      const only = mood ? ofMood(faces, mood) : fewOf(faces, new Set(wearing)), told = only.flatMap(i => (faces[i]!.word ? [`${i + 1}. ${inWords(faces[i]!.word!)}`] : []));
      if (!only.length) throw Error(`"${id}" không có mặt nào "${mood}". Có: ${moodsOf(faces) || 'chưa ai tả các mặt này'}`);
      const pictures = await desk.tool<string[]>('cast.sheet', { asset, show, only } satisfies SheetJob), all = only.length === faces.length;
      return [{ text: [
        `${all ? `${faces.length} mặt` : `${only.length} trong ${faces.length} mặt`}, từ trái sang phải, trên xuống dưới, trên ${pictures.length} ảnh. Số ở góc ô là số của mặt.`,
        ...(all || mood ? [] : [`Cả bộ có: ${moodsOf(faces)}. Chưa thấy mặt hợp thì gọi lại, ghi thêm mood.`]),
        ...(told.length ? [`Lời tả viết từ hình:\n${told.join('\n')}`] : []),
      ].join('\n') }, ...asPictures(pictures)];
    }),
    tool('cast.mark', 'Đánh dấu chỗ gắn trên một hình của một vai hay đồ vật: bàn tay của một dáng, cán của thanh kiếm. Để spots trống thì xem hình đó phóng to, trên đó code đã đánh số những điểm có thể là chỗ gắn. Ghi spots thì mỗi chỗ chọn một số trên hình và một hướng; chỗ đó thay chỗ cùng tên trên hình đó, và bạn thấy lại nó trên hình.', z.object({ need: NeedId, picture: z.number().int().min(1), spots: z.array(z.object({ spot: Mark.shape.spot, at: z.number().int().min(1), toward: z.enum(TOWARD).optional() })).max(8).default([]) }), async ({ need: id, picture: number, spots }) => {
      const asset = pack.cast.find(c => c.need.id === id)?.asset, picture = asset?.pictures[number - 1];
      if (!asset) throw Error(`Cảnh không có "${id}". Có: ${pack.cast.map(c => c.need.id).join(', ')}`);
      if (!picture) throw Error(`"${id}" không có hình số ${number}. Có từ 1 đến ${asset.pictures.length}, xem bằng cast.look`);
      const here = (m: Mark) => m.what === id && m.picture === picture.name;
      const { grips, picture: shown } = await desk.tool<{ grips: Grip[]; picture: string }>('cast.grips', { asset, picture: picture.name });
      if (!spots.length) {
        const known = now.marks.filter(here).map(m => `${m.spot} (${m.x}, ${m.y})`).join(', ');
        return [{ text: [`Hình số ${number} của "${id}", phóng to. Điểm có thể là chỗ gắn, code tìm từ hình:`, ...grips.map(gripWords), `Ghi spots, mỗi chỗ một số: {"spot":"tay-phai","at":<số>,"toward":"lên"}. toward là hướng vật cầm ở đó chĩa ra: ${TOWARD.join(', ')}.${asset.card.kind === 'character' ? '' : ' Ở đồ vật, bỏ toward thì vật chĩa về đầu xa hơn.'}`, ...(known ? [`Đã đánh dấu: ${known}.`] : [])].join('\n') }, { picture: shown }];
      }
      await mayMend();
      const chosen = spots.map(s => {
        const grip = grips.find(g => g.n === s.at);
        if (!grip) throw Error(`Chưa đánh dấu: hình này không có điểm số ${s.at}, chỉ có ${grips.map(g => g.n).join(', ')}. Gọi cast.mark không có spots để xem lại`);
        if (s.spot.startsWith('tay') && grip.kind !== 'tay') throw Error(`Chưa đánh dấu: điểm số ${s.at} là ${gripWords(grip).replace(/^\d+: /, '')}, không phải bàn tay. "${s.spot}" phải là một bàn tay`);
        const side = s.spot === 'tay-phai' ? 'phải' : s.spot === 'tay-trai' ? 'trái' : null;
        if (side && grip.side !== side) throw Error(`Chưa đánh dấu: điểm số ${s.at} nằm bên ${grip.side} hình, mà "${s.spot}" là bàn tay bên ${side} hình như đang thấy. Chọn một điểm bên ${side}`);
        return { spot: s.spot, x: grip.x, y: grip.y, tilt: s.toward ? TOWARD.indexOf(s.toward) * 45 : (grip.tilt ?? 0) };
      });
      const marks = [...now.marks.filter(m => !here(m) || !chosen.some(s => s.spot === m.spot)), ...chosen.map(s => ({ ...s, what: id, picture: picture.name }))];
      const holding = film.filter(c => shut().includes(c.id) && c.things.some(t => t.what === id && [t.picture, ...t.steps.map(s => s.picture)].includes(picture.name)) && now.marks.some(m => here(m) && chosen.some(s => s.spot === m.spot))).map(c => c.id);
      if (holding.length) throw Error(`Chưa đánh dấu: ${holding.join(', ')} đang khóa mà dùng chỗ này. Thật sự phải dời thì gọi plan.open kèm lý do`);
      // Kept for the user to approve once, after which every film has it. A spot the user put is not moved.
      await desk.tool('hands.mark', { asset, picture: picture.name, spots: chosen }).catch((error: Error) => {
        throw Error(`Chưa đánh dấu: ${error.message}`);
      });
      now = { ...now, marks };
      film = compiled(now, pack, true).cuts;
      const known = now.marks.filter(here).map(({ spot, x, y, tilt }): Spot => ({ spot, x, y, tilt }));
      return [{ text: `Hình số ${number} của "${id}": ${known.map(s => `${s.spot} (${s.x}, ${s.y}) hướng ${s.tilt}`).join('; ')}.` }, { picture: await desk.tool<string>('cast.spots', { asset, picture: picture.name, spots: known }) }];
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
    ...(added.length ? [`Vừa có thêm tranh: ${added.map(a => `${a.need}${a.beats.length ? ` (${a.beats.join(', ')})` : ''}`).join(', ')}. Bản cũ dựng lúc chưa có nên chưa cho thấy. Đưa vào các beat ghi trong ngoặc, sửa cả dáng, hiệu ứng, máy quay ở đó nếu trước kia phải làm thay cho món thiếu. Cho nó hiện ra bằng một hành động trong beat ấy, hoặc bày sẵn trên sân khấu rồi mở thêm các cut khác thấy nó.`] : []),
    ...(swapped.length ? [`Đã thay tranh: ${swapped.join(', ')}. Máy quay, vị trí, thời điểm, hiệu ứng vẫn giữ; hình và mặt cũ đã bị gỡ ra (số 0), chỗ gắn cũng vậy.`] : []),
    `Cut đang mở: ${old.filter(id => open.has(id)).join(', ') || 'không có'}. Đang khóa: ${shut().join(', ') || 'không có'}. Gọi plan.read để đọc nguyên văn.`,
  ].join('\n');
  return { tools, says, draft: () => ({ ...now, cast: cardsOf(cast) }) };
}

/** The place an action happens at. */
const placeOf = ({ stages }: Pick<Sketch, 'stages'>, { place, who }: Sketch['actions'][number]): string => place ?? stages.find(s => s.things.some(t => t.name === who))!.place;

/** Every face worn in a cut and what it shows. */
const facesIn = (cut: TimedCut, { cast }: ScenePack): { who: string; n: number; told: string }[] => cut.things.flatMap(t => {
  const faces = cast.find(c => c.need.id === t.what)?.asset.faces ?? [], worn = new Set([t.face, ...t.steps.map(s => s.face)]);
  return faces.flatMap(({ name, word }, i) => (word && worn.has(name) ? [{ who: t.name, n: i + 1, told: inWords(word) }] : []));
});
