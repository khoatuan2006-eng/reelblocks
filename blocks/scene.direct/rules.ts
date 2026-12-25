import type { SoundInfo } from '#assets';
import { EFFECTS, entryOf, FPS, secondOf, spoken, VIEW, type Cut, type CutDraft, type Mark, type MusicDraft, type ScenePack, type SceneState, type Taken, type Thing } from '#contracts';

export interface Draft {
  cuts: CutDraft[];
  /** The spots by which things are held, on every picture they were marked on. */
  marks: Mark[];
  music: MusicDraft;
}
export type TimedCut = Omit<Cut, 'sounds'> & Pick<CutDraft, 'sounds'>;
type Place = SceneState['places'][number]['things'];

export const beatOf = (cut: string): string => cut.split('.')[0]!;
const numbers = (id: string): [number, number] => id.slice(1).split('.').map(Number) as [number, number];
export const inOrder = (a: { id: string }, b: { id: string }): number => numbers(a.id)[0] - numbers(b.id)[0] || numbers(a.id)[1] - numbers(b.id)[1];

/** Hands every beat's frames out to its cuts by their shares, to the last frame. Beats without a cut are left out. */
export function timed(cuts: CutDraft[], { timing }: ScenePack): TimedCut[] {
  return timing.beats.flatMap(({ beat, frames }) => {
    const mine = cuts.filter(c => beatOf(c.id) === beat).sort(inOrder), total = mine.reduce((sum, c) => sum + c.share, 0);
    let given = 0, passed = 0;
    return mine.map(({ share, ...cut }) => {
      passed += share;
      const until = Math.round((frames * passed) / total), own = until - given;
      given = until;
      return { ...cut, beat, frames: own };
    });
  });
}

/** The words that are read while each cut is on, by the id of the cut. */
export function heardIn(cuts: CutDraft[], pack: ScenePack): Map<string, string> {
  const film = timed(cuts, pack);
  return new Map(pack.timing.beats.flatMap(read => {
    const mine = film.filter(c => c.beat === read.beat), quote = pack.scene.beats.find(b => b.id === read.beat)!.quote;
    const words = [...spoken(quote).matchAll(/\S+/g)].map(({ 0: word, index }) => ({ word, at: read.before + secondOf(read, quote, index + Math.max(0, word.search(/[\p{L}\p{N}]/u))) * FPS }));
    let end = 0;
    return mine.map(({ id, frames }): [string, string] => {
      const start = end;
      end += frames;
      return [id, words.filter(w => w.at >= start && w.at < end).map(w => w.word).join(' ')];
    });
  }));
}

const inTime = (steps: Thing['steps']): Thing['steps'] => [...steps].sort((a, b) => a.at - b.at);
/** Whether a step lets a thing go, or puts it at another spot. */
const handsOver = ({ on, spot }: Partial<Thing['steps'][number]>): boolean => on !== undefined || spot !== undefined;

type Settled = Place[number] & { opacity: number };

/** A thing when its own steps up to `by` are done. The same sums as in the engine, which tests hold it to. */
function settled({ steps, name, what, picture, face, x, y, size, mirror, tilt, opacity, on, spot, grip, behind }: Thing, all: Thing[], by = 1): Settled {
  const now: Settled = { name, what, picture, face, x, y, size, mirror, tilt, opacity, on, spot, grip, behind };
  for (const { at, until: _, how: __, ...change } of inTime(steps).filter(s => s.until <= by)) {
    if (handsOver(change)) {
      const just = Math.max(0, at - 1e-6), real = now.size * grown(now.on, all, just), holder = change.on === undefined ? now.on : change.on;
      if (holder === null) Object.assign(now, { size: real, mirror: now.mirror !== flipped(now, all, just), spot: null });
      else Object.assign(now, { on: holder, x: 0, y: 0, tilt: 0, mirror: false, size: real / grown(holder, all, at) });
    }
    Object.assign(now, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)));
  }
  return now;
}

/** How many times its written size a holder has become. */
function grown(name: string | null, all: Thing[], by: number): number {
  const holder = all.find(t => t.name === name);
  if (!holder) return 1;
  const then = settled(holder, all, by);
  return (then.size * grown(then.on, all, by)) / holder.size;
}

/** Whether what is held is seen the other way round because of its holder. A spot turns with the picture it is on, a body only when it turns round. */
function flipped({ on, spot }: Settled, all: Thing[], by: number): boolean {
  const holder = all.find(t => t.name === on);
  if (!holder) return false;
  const then = settled(holder, all, by);
  return (then.mirror !== flipped(then, all, by)) !== (spot === null && holder.mirror);
}

/** Takes something along with what it sticks to, the way the stage does: turned, grown and flipped about the same point. */
function along<T extends Place[number]>(one: T, before: Thing, after: Place[number]): T {
  const grown = after.size / before.size, flipped = after.mirror !== before.mirror, turn = (by: number, [x, y]: readonly [number, number]) => {
    const a = (by * Math.PI) / 180;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as const;
  };
  const [x, y] = turn(-before.tilt, [one.x - before.x, one.y - before.y]), [dx, dy] = turn(after.tilt, [x * grown * (flipped ? -1 : 1), y * grown]);
  const tilt = flipped ? after.tilt + before.tilt - one.tilt : after.tilt - before.tilt + one.tilt;
  return { ...one, x: after.x + dx, y: after.y + dy, size: Math.max(4, one.size * grown), mirror: one.mirror !== flipped, tilt: tilt % 360 };
}

/** How things stand when a cut is over. What is held went along with its holder, and who left is not there any more. */
export function standing({ things }: Pick<CutDraft, 'things'>): Place {
  const end = (thing: Thing): Place[number] | null => {
    let now = settled(thing, things);
    const whole = (left: Place[number]) => ({ ...left, x: Math.round(left.x), y: Math.round(left.y), size: Math.round(left.size), tilt: Math.round(left.tilt) });
    if (now.spot !== null) {
      const holder = things.find(t => t.name === now.on), { opacity, ...left } = now;
      return opacity < 0.05 || !holder || !end(holder) ? null : whole({ ...left, size: left.size * grown(left.on, things, 1) });
    }
    for (let holder = now.on === null ? undefined : things.find(t => t.name === now.on); holder; holder = things.find(t => t.name === holder!.on)) {
      const then = settled(holder, things);
      now = { ...along(now, holder, then), opacity: now.opacity * then.opacity };
    }
    const { opacity, ...left } = now, { x, y, size } = left;
    return opacity < 0.05 || x < -size / 2 || x > VIEW.width + size / 2 || y < -size / 2 || y > VIEW.height + size ? null : whole(left);
  };
  return things.flatMap(thing => end(thing) ?? []);
}

/** The moment at which nothing is left of the cut before. Earlier ones are drawn as this one. */
export const clearFrom = (cut: Pick<TimedCut, 'enter' | 'frames'>): number => Math.round((1000 * entryOf(cut)) / Math.max(1, cut.frames - 1)) / 1000;

/** Frames something takes to show fully, and to go. */
const FADING = 6;

/**
 * Moments that together show all there is in a cut: its start, middle and end, and as few more as it takes to see whatever
 * comes and goes between them. A reviewer cannot find fault with what it was never shown.
 */
export function momentsOf({ things, words, effects, frames, enter }: Pick<TimedCut, 'things' | 'words' | 'effects' | 'frames' | 'enter'>): number[] {
  const moments = [0, 0.5, 1], soft = FADING / Math.max(1, frames - 1), clear = clearFrom({ enter, frames }), drawn = [clear, 0.5, 1];
  const passing = [...words, ...effects].map(({ at, until }): [number, number] => [at + soft, until === 1 ? 1 : until - soft]);
  // A new pose or face is there at once, a fading only when it is done; each stays until the next one of its kind.
  const looks = things.flatMap(({ steps }) => (['picture', 'face', 'opacity'] as const).flatMap(key => {
    const turns = inTime(steps).filter(s => s[key] !== undefined);
    return turns.map((s, i): [number, number] => [key === 'opacity' ? s.until : s.at, turns[i + 1]?.at ?? 1]);
  }));
  const hands = things.flatMap(({ steps }) => {
    const turns = inTime(steps).filter(handsOver);
    return turns.map((s, i): [number, number] => [s.until, turns[i + 1]?.at ?? 1]);
  });
  const spans = [...passing, ...looks, ...hands]
    .map(([from, to]): [number, number] => (from <= to ? [from, to] : [(from + to) / 2, (from + to) / 2]))
    .flatMap(([from, to]): [number, number][] => (to <= clear || drawn.some(m => m >= from && m <= to) ? [] : [[Math.max(from, clear), to]]));
  // The one that ends first needs a moment of its own; whatever else is there by then shares it.
  for (let left = spans.sort((a, b) => a[1] - b[1]); left.length; ) {
    const end = left[0]![1], together = left.filter(([from]) => from <= end);
    moments.push(Math.round(500 * (Math.max(...together.map(([from]) => from)) + end)) / 1000);
    left = left.filter(span => !together.includes(span));
  }
  return [...new Set(moments)].sort((a, b) => a - b);
}

/** Words are the author's. Only marks, spaces and capitals may differ. */
const bare = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[“”"«»'‘’]/g, '').replace(/\s+/g, ' ').replace(/^[\s.…,!?;:–-]+|[\s.…,!?;:–-]+$/g, '');

/** The same cut with its camera kept inside the place, and what had to move for that: nothing is drawn past the edge. */
export function framed(cut: CutDraft): { cut: CutDraft; moved: string[] } {
  const moved: string[] = [];
  const keep = <L extends CutDraft['camera']['from'] | null>(end: string, look: L): L => {
    if (!look) return look;
    const inside = (value: number, full: number) => Math.round(Math.min(full - full / 2 / look.zoom, Math.max(full / 2 / look.zoom, value)));
    const [x, y] = [inside(look.x, VIEW.width), inside(look.y, VIEW.height)];
    if (Math.hypot(x - look.x, y - look.y) > 1) moved.push(`camera.${end} dời từ (${look.x}, ${look.y}) tới (${x}, ${y}) để không lộ mép bối cảnh. Muốn nhìn sát mép hơn thì tăng zoom`);
    return { ...look, x, y };
  };
  return { cut: { ...cut, camera: { ...cut.camera, from: keep('from', cut.camera.from), to: keep('to', cut.camera.to) } }, moved };
}

/** Objective problems of one cut: things that do not exist, or that cannot be drawn or were never written. */
export function wrongIn(cut: CutDraft, { scene, cast, timing }: ScenePack, sounds: readonly SoundInfo[], marks: readonly Mark[] = []): string[] {
  const wrong: string[] = [], beat = scene.beats.find(b => b.id === beatOf(cut.id));
  if (!beat) return [`cảnh này không có beat ${beatOf(cut.id)}. Có: ${scene.beats.map(b => b.id).join(', ')}`];
  const find = (need: string) => cast.find(c => c.need.id === need), names = cut.things.map(t => t.name);
  const known = (name: string | null, where: string) => name !== null && !names.includes(name) && wrong.push(`${where}: trong cut không có "${name}". Có: ${names.join(', ') || 'không có gì'}`);

  const place = find(cut.place);
  if (place?.need.kind !== 'place') wrong.push(`place "${cut.place}" không phải nơi chốn của cảnh. Có: ${cast.filter(c => c.need.kind === 'place').map(c => c.need.id).join(', ')}`);
  else wrong.push(...missing(place.asset, 'pictures', cut.placePicture, 'placePicture'));

  for (const thing of cut.things) {
    const who = `"${thing.name}"`, actor = find(thing.what);
    if (names.indexOf(thing.name) !== names.lastIndexOf(thing.name)) wrong.push(`hai vật cùng tên ${who}`);
    if (!actor) {
      wrong.push(`${who}: cảnh không có "${thing.what}". Có: ${cast.map(c => c.need.id).join(', ')}`);
      continue;
    }
    for (const picture of [thing.picture, ...thing.steps.flatMap(s => s.picture ?? [])]) wrong.push(...missing(actor.asset, 'pictures', picture, who));
    for (const face of [thing.face, ...thing.steps.flatMap(s => s.face ?? [])]) if (face !== null) wrong.push(...missing(actor.asset, 'faces', face, who));
    known(thing.on, `${who}.on`);
    for (const { on } of thing.steps) known(on ?? null, `${who}.steps.on`);
    wrong.push(...unheld(thing, cut.things, cast, marks));
    if (circles(thing, cut.things)) wrong.push(`${who} gắn vòng tròn vào chính nó`);
  }
  for (const { over } of cut.covers) known(over, 'covers.over');
  for (const effect of cut.effects) {
    const onThing = (EFFECTS.thing as readonly string[]).includes(effect.name);
    if (onThing && effect.on === null) wrong.push(`hiệu ứng ${effect.name} phải có "on"`);
    if (!onThing && effect.on !== null) wrong.push(`hiệu ứng ${effect.name} không gắn vào vật được: để "on" là null`);
    known(effect.on, `hiệu ứng ${effect.name}`);
  }
  for (const words of cut.words) {
    known(words.by, `chữ "${words.text}"`);
    if (words.kind !== 'sound' && words.kind !== 'sign' && !bare(beat.quote).includes(bare(words.text))) wrong.push(`bong bóng "${words.text}" không có trong lời truyện của ${beat.id}. Chép đúng nguyên văn`);
    if (words.until <= words.at) wrong.push(`chữ "${words.text}" tắt trước khi hiện`);
  }
  for (const { name } of cut.sounds) wrong.push(...unheard(name, true, sounds));
  const longest = timing.beats.find(b => b.beat === beat.id)!.frames;
  if (longest < 2) wrong.push(`${beat.id} quá ngắn để dựng`);
  return [...new Set(wrong)];
}

const missing = (asset: Taken, kind: 'pictures' | 'faces', name: string, where: string): string[] => {
  if (asset[kind].some(p => p.name === name)) return [];
  // Happens when the asset was changed after the cut was written. Its names are not listed: they mislead (numbers.ts).
  return [`${where}: tranh đang dùng không có ${kind === 'faces' ? 'mặt' : 'hình'} "${name}". ${asset[kind].length ? 'Chọn lại số trong cast.look' : 'Mặt đã vẽ liền vào hình: để face là null'}`];
};

/** Everything that holds a thing at some time in the cut. */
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
function unheld(thing: Thing, all: Thing[], cast: ScenePack['cast'], marks: readonly Mark[]): string[] {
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
  close(1);
  const unmarked = (what: string, pictures: string[], spot: string, how: string) => {
    const asset = cast.find(c => c.need.id === what)?.asset;
    const numbers = [...new Set(pictures)].filter(p => !marks.some(m => m.what === what && m.picture === p && m.spot === spot)).map(p => (asset?.pictures.findIndex(o => o.name === p) ?? -1) + 1).filter(n => n > 0);
    if (numbers.length) wrong.push(`${who} ${how} "${spot}", mà hình số ${numbers.join(', ')} của "${what}" chưa đánh dấu chỗ đó. Đánh dấu bằng cast.mark`);
  };
  for (const { on, spot, from, until } of spans) {
    const holder = all.find(t => t.name === on);
    if (!holder) continue;
    const worn = [{ picture: holder.picture, at: 0 }, ...inTime(holder.steps).flatMap(({ picture, at }) => (picture === undefined ? [] : [{ picture, at }]))];
    unmarked(holder.what, worn.filter(({ at }, i) => (at < until || at <= from) && (worn[i + 1]?.at ?? 2) > from).map(w => w.picture), spot, `ở chỗ`);
  }
  if (thing.grip !== null) unmarked(thing.what, [thing.picture, ...thing.steps.flatMap(s => s.picture ?? [])], thing.grip, 'được cầm ở');
  return wrong;
}

/** A short noise belongs to a cut, music and the sound of a place run on under several. */
export function unheard(name: string, inCut: boolean, sounds: readonly SoundInfo[]): string[] {
  const sound = sounds.find(s => s.name === name);
  if (!sound) return [`không có âm thanh "${name}". Xem sounds.look`];
  if ((sound.kind === 'hit') === inCut) return [];
  return [inCut ? `"${name}" là nhạc hay tiếng nền, đặt bằng plan.set_music` : `"${name}" là tiếng động ngắn, đặt vào sounds của một cut`];
}

/** Objective problems of the scene as a whole. */
export function wrongOverall({ cuts, marks, music }: Draft, pack: ScenePack, sounds: readonly SoundInfo[]): string[] {
  const ids = new Set(cuts.map(c => c.id));
  return [
    ...pack.scene.beats.filter(b => !cuts.some(c => beatOf(c.id) === b.id)).map(b => `${b.id} chưa có cut nào`),
    ...cuts.flatMap(c => wrongIn(c, pack, sounds, marks).map(w => `${c.id}: ${w}`)),
    ...timed(cuts, pack).filter(c => c.frames < 1).map(c => `${c.id} không còn khung hình nào: tăng share hoặc bỏ bớt cut của ${c.beat}`),
    ...music.flatMap(m => [
      ...unheard(m.name, false, sounds),
      ...[m.from, m.until].filter(id => id !== null && !ids.has(id)).map(id => `nhạc "${m.name}": không có cut ${id}`),
      ...(m.until && inOrder({ id: m.until }, { id: m.from }) < 0 ? [`nhạc "${m.name}" tắt trước khi bật`] : []),
    ]),
  ];
}

/** Measured, never blocking: what a glance at the picture may miss. */
export function notesOn(cut: CutDraft, cuts: CutDraft[], before: SceneState | null, pack: ScenePack): string[] {
  const faceless = cut.things.filter(t => t.face === null && pack.cast.find(c => c.need.id === t.what)?.asset.faces.length).map(t => `"${t.name}" đang không có mặt, chỉ hợp khi quay lưng hay bị che`);
  const sorted = [...cuts].sort(inOrder), here = sorted.findIndex(c => c.id === cut.id);
  const last = sorted.slice(0, here).findLast(c => c.place === cut.place), next = sorted.slice(here + 1).find(c => c.place === cut.place);
  const silent = !cut.caption && !cut.words.some(w => w.kind !== 'sound' && w.kind !== 'sign') && heardIn(cuts, pack).get(cut.id);
  const old = last ? leaving(last) : { from: `cuối cảnh trước`, things: before?.places.find(p => p.place === cut.place)?.things ?? [], gone: [] };
  return [
    ...faceless,
    ...(silent ? [`phụ đề tắt mà không có bong bóng nào, nên người xem không đọc được: "${silent}"`] : []),
    ...moves(old, cut, pack),
    ...(next ? moves(leaving(cut), next, pack) : []),
  ];
}

interface Left {
  from: string;
  things: Place;
  /** Names of those who were there and went. */
  gone: string[];
}
const leaving = (cut: CutDraft): Left => {
  const things = standing(cut);
  return { from: `cuối ${cut.id}`, things, gone: cut.things.map(t => t.name).filter(name => !things.some(t => t.name === name)) };
};

/** Who a thing goes along with, when it is held at a spot: its numbers say how far off that it is. */
function carrier<T extends Place[number]>(one: T, all: T[]): T {
  const holder = one.spot === null ? undefined : all.find(t => t.name === one.on);
  return holder ? carrier(holder, all) : one;
}

/** Whether the camera of a cut ever looks where a thing stands. */
function inView({ x, y, size, what }: Place[number], { camera: { from, to } }: CutDraft, { cast }: ScenePack): boolean {
  const standsUp = cast.find(c => c.need.id === what)?.need.kind === 'role', wide = size * (standsUp ? 0.3 : 0.5), top = y - size * (standsUp ? 1 : 0.5), bottom = y + (standsUp ? 0 : size * 0.5);
  return [from, to ?? from].some(look => {
    const [w, h] = [VIEW.width / 2 / look.zoom, VIEW.height / 2 / look.zoom];
    return x + wide > look.x - w && x - wide < look.x + w && bottom > look.y - h && top < look.y + h;
  });
}

function moves(old: Left, now: CutDraft, pack: ScenePack): string[] {
  const inside = (t: Thing) => (({ x }) => x > 0 && x < VIEW.width)(carrier(t, now.things)), where = (t: Place[number]) => (t.spot === null ? `ở (${t.x}, ${t.y})` : `ở "${t.spot}" của "${t.on}"`);
  const back = now.things.filter(t => old.gone.includes(t.name) && inside(t)).map(t => `"${t.name}" đã rời khỏi hình ở ${old.from} mà lại có ở đầu ${now.id}`);
  return [...back, ...old.things.flatMap(a => {
    const b = now.things.find(t => t.name === a.name);
    if (!b) return inView(carrier(a, old.things), now, pack) ? [`"${a.name}" có ở ${old.from} nhưng không có ở ${now.id}`] : [];
    const far = a.spot !== null || b.spot !== null ? a.on !== b.on || a.spot !== b.spot : Math.hypot(b.x - a.x, b.y - a.y) > 30, grown = Math.abs(b.size / a.size - 1) > 0.1;
    return far || grown ? [`"${a.name}": ${old.from} ${where(a)} cỡ ${a.size}, đầu ${now.id} ${where(b)} cỡ ${b.size}`] : [];
  })];
}
