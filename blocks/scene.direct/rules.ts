import type { SoundInfo } from '#assets';
import { misplaced, type Mark, type ScenePack, type Taken, type Thing } from '#contracts';
import { beatOf, compiled, handsOver, heardIn, inOrder, inTime, laidOut, type Sketch, type TimedCut } from '#sketch';

export interface Draft extends Sketch {
  /** The card that played each need when this was staged. */
  cast: Record<string, string>;
}
/** Words are the author's. Only marks, spaces and capitals may differ. */
const bare = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[“”"«»'‘’]/g, '').replace(/\s+/g, ' ').replace(/^[\s.…,!?;:–-]+|[\s.…,!?;:–-]+$/g, '');

/** Objective problems: things that do not exist, or that cannot be drawn or were never written. `partly`: it is still being written, so beats may lack a cut. */
export function wrongIn(sketch: Sketch, pack: ScenePack, sounds: readonly SoundInfo[], partly = false): string[] {
  const { cast, scene } = pack, { cuts, wrong } = compiled(sketch, pack, partly), stages = laidOut(sketch, pack);
  const known = (names: string[], name: string | null, where: string): string[] => (name === null || names.includes(name) ? [] : [`${where}: sân khấu không có "${name}". Có: ${names.join(', ') || 'không có gì'}`]);
  const bed = sketch.music.flatMap(m => [
    ...unheard(m.name, false, sounds),
    ...[m.from, m.until].filter(id => id !== null && !sketch.cuts.some(c => c.id === id)).map(id => `nhạc "${m.name}": không có cut ${id}`),
    ...(m.until && inOrder({ id: m.until }, { id: m.from }) < 0 ? [`nhạc "${m.name}" tắt trước khi bật`] : []),
  ]);
  return [...new Set([
    ...stages.flatMap(({ place, placePicture, covers, things }) => {
      const asset = cast.find(c => c.need.id === place), names = things.map(t => t.name);
      return [
        ...(asset?.need.kind === 'place' ? missing(asset.asset, 'pictures', placePicture, `${place}, placePicture`) : [`"${place}" không phải nơi chốn của cảnh. Có: ${cast.filter(c => c.need.kind === 'place').map(c => c.need.id).join(', ')}`]),
        ...wrongThings(things, cast, sketch.marks, pack.timing.frames),
        ...covers.flatMap(c => known(names, c.over, 'covers.over')),
      ];
    }),
    ...wrong,
    ...sketch.cuts.flatMap(({ id, place, words }) => {
      const quote = scene.beats.find(b => b.id === beatOf(id))?.quote, names = stages.find(s => s.place === place)?.things.map(t => t.name);
      return words.flatMap(w => [
        ...(names ? known(names, w.by, `${id}, chữ "${w.text}"`) : []),
        ...(quote !== undefined && w.kind !== 'sound' && w.kind !== 'sign' && !bare(quote).includes(bare(w.text)) ? [`${id}: bong bóng "${w.text}" không có trong lời truyện của ${beatOf(id)}. Chép đúng nguyên văn`] : []),
        ...(w.until <= w.at ? [`${id}: chữ "${w.text}" tắt trước khi hiện`] : []),
      ]);
    }),
    ...cuts.flatMap(({ id, things }) => sketch.cuts.find(c => c.id === id)!.effects.flatMap(e => misplaced(e, things).map(w => `${id}: ${w}`))),
    // One of the place may outlast what it is about, so it is held against all that happens there.
    ...sketch.effects.flatMap(({ start: _, lasts: __, place, ...e }) => {
      const all = stages.filter(s => place === undefined || s.place === place).map(s => misplaced({ ...e, at: 0, until: 1 }, s.things));
      return all.some(w => !w.length) ? [] : (all[0] ?? []);
    }),
    ...sketch.sounds.flatMap(s => unheard(s.name, true, sounds)),
    ...bed,
  ])];
}

/** Problems of what is on one stage. `end`: the last time a step may have. */
export function wrongThings(things: Thing[], cast: ScenePack['cast'], marks: readonly Mark[], end = 1): string[] {
  const wrong: string[] = [], names = things.map(t => t.name);
  const known = (name: string | null, where: string) => name !== null && !names.includes(name) && wrong.push(`${where}: sân khấu không có "${name}". Có: ${names.join(', ')}`);
  for (const thing of things) {
    const who = `"${thing.name}"`, actor = cast.find(c => c.need.id === thing.what);
    if (names.indexOf(thing.name) !== names.lastIndexOf(thing.name)) wrong.push(`hai vật cùng tên ${who}`);
    if (!actor) {
      wrong.push(`${who}: cảnh không có "${thing.what}". Có: ${cast.map(c => c.need.id).join(', ')}`);
      continue;
    }
    for (const picture of [thing.picture, ...thing.steps.flatMap(s => s.picture ?? [])]) wrong.push(...missing(actor.asset, 'pictures', picture, who));
    for (const face of [thing.face, ...thing.steps.flatMap(s => s.face ?? [])]) if (face !== null) wrong.push(...missing(actor.asset, 'faces', face, who));
    known(thing.on, `${who}.on`);
    for (const { on } of thing.steps) known(on ?? null, `${who}, hành động đổi on`);
    wrong.push(...unheld(thing, things, cast, marks, end));
    if (circles(thing, things)) wrong.push(`${who} gắn vòng tròn vào chính nó`);
  }
  return [...new Set(wrong)];
}

const missing = (asset: Taken, kind: 'pictures' | 'faces', name: string, where: string): string[] => {
  if (asset[kind].some(p => p.name === name)) return [];
  // Happens when the asset was changed after this was written. Its names are not listed: they mislead (numbers.ts).
  return [`${where}: tranh đang dùng không có ${kind === 'faces' ? 'mặt' : 'hình'} "${name}". ${asset[kind].length ? 'Chọn lại số trong cast.look' : 'Mặt đã vẽ liền vào hình: để face là null'}`];
};

/** Everything that holds a thing at some time. */
const holders = ({ on, steps }: Thing): string[] => [on, ...steps.map(s => s.on ?? null)].filter(name => name !== null);

function circles(thing: Thing, all: Thing[]): boolean {
  const seen = new Set<string>(), left = holders(thing);
  for (let name = left.pop(); name !== undefined; name = left.pop()) {
    if (name === thing.name) return true;
    if (!seen.has(name)) left.push(...(seen.add(name), all.filter(t => t.name === name).flatMap(holders)));
  }
  return false;
}

/** What keeps a thing from being held the way it is written. */
function unheld(thing: Thing, all: Thing[], cast: ScenePack['cast'], marks: readonly Mark[], end: number): string[] {
  const who = `"${thing.name}"`, wrong: string[] = [], spans: { on: string; spot: string; from: number; until: number }[] = [];
  if (thing.spot !== null && thing.on === null) return [`${who} có spot thì phải có on`];
  if (thing.on !== null && thing.spot === null && all.some(t => t.name === thing.on && (t.spot !== null || t.steps.some(s => s.spot !== undefined)))) wrong.push(`${who} dính vào "${thing.on}" là thứ được cầm ở một chỗ gắn, nên cũng phải có spot`);
  let now = { on: thing.on, spot: thing.spot, from: 0 };
  const close = (until: number) => now.on !== null && now.spot !== null && spans.push({ on: now.on, spot: now.spot, from: now.from, until });
  for (const { at, on, spot } of inTime(thing.steps).filter(handsOver)) {
    close(at);
    now = { on: on === undefined ? now.on : on, spot: spot ?? null, from: at };
    if (now.on === null && spot !== undefined) return [...wrong, `${who} đang không ở trên ai: muốn gắn vào thì ghi cả on lẫn spot`];
  }
  close(end);
  const unmarked = (what: string, pictures: string[], spot: string, how: string) => {
    const asset = cast.find(c => c.need.id === what)?.asset;
    const numbers = [...new Set(pictures)].filter(p => !marks.some(m => m.what === what && m.picture === p && m.spot === spot)).map(p => (asset?.pictures.findIndex(o => o.name === p) ?? -1) + 1).filter(n => n > 0);
    if (numbers.length) wrong.push(`${who} ${how} "${spot}", mà hình số ${numbers.join(', ')} của "${what}" chưa đánh dấu chỗ đó. Đánh dấu bằng cast.mark`);
  };
  for (const { on, spot, from, until } of spans) {
    const holder = all.find(t => t.name === on);
    if (!holder) continue;
    const worn = [{ picture: holder.picture, at: 0 }, ...inTime(holder.steps).flatMap(({ picture, at }) => (picture === undefined ? [] : [{ picture, at }]))];
    unmarked(holder.what, worn.filter(({ at }, i) => (at < until || at <= from) && (worn[i + 1]?.at ?? end + 1) > from).map(w => w.picture), spot, `ở chỗ`);
  }
  if (thing.grip !== null) unmarked(thing.what, [thing.picture, ...thing.steps.flatMap(s => s.picture ?? [])], thing.grip, 'được cầm ở');
  return wrong;
}

/** A short noise has its time, music and the sound of a place run on under several cuts. */
export function unheard(name: string, short: boolean, sounds: readonly SoundInfo[]): string[] {
  const sound = sounds.find(s => s.name === name);
  if (!sound) return [`không có âm thanh "${name}". Xem sounds.look`];
  if ((sound.kind === 'hit') === short) return [];
  return [short ? `"${name}" là nhạc hay tiếng nền: đặt vào music` : `"${name}" là tiếng động ngắn: đặt vào sounds`];
}

/** Measured, never blocking: what a glance at the picture may miss. */
export function notesOn(cut: TimedCut, film: TimedCut[], pack: ScenePack): string[] {
  const bareFaced = cut.things.filter(t => t.face === null && !t.steps.some(s => s.face) && pack.cast.find(c => c.need.id === t.what)?.asset.faces.length).map(t => `"${t.name}" đang không có mặt, chỉ hợp khi quay lưng hay bị che`);
  const silent = !cut.caption && !cut.words.some(w => w.kind !== 'sound' && w.kind !== 'sign') && heardIn(film, pack).get(cut.id);
  return [...bareFaced, ...(silent ? [`phụ đề tắt mà không có bong bóng nào, nên người xem không đọc được: "${silent}"`] : [])];
}
