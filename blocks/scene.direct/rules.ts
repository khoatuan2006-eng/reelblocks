import type { SoundInfo } from '#assets';
import { EFFECTS, FPS, secondOf, spoken, VIEW, type Cut, type CutDraft, type MusicDraft, type ScenePack, type SceneState, type Taken, type Thing } from '#contracts';

export interface Draft {
  cuts: CutDraft[];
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

/** How things stand when a cut is over. */
export const standing = (cut: Pick<CutDraft, 'things'>): Place =>
  cut.things.map(thing => {
    const { name, what, picture, face, x, y, size, mirror, tilt, on } = thing, now = { name, what, picture, face, x, y, size, mirror, tilt, on };
    for (const { picture, face, x, y, size, mirror, tilt } of [...thing.steps].sort((a, b) => a.at - b.at)) {
      Object.assign(now, Object.fromEntries(Object.entries({ picture, face, x, y, size, mirror, tilt }).filter(([, v]) => v !== undefined)));
    }
    return now;
  });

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
export function wrongIn(cut: CutDraft, { scene, cast, timing }: ScenePack, sounds: readonly SoundInfo[]): string[] {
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
  const all = asset[kind].map(p => p.name);
  if (all.includes(name)) return [];
  return [`${where}: không có ${kind === 'faces' ? 'mặt' : 'hình'} "${name}". ${all.length ? `Có: ${all.slice(0, 40).join(', ')}${all.length > 40 ? '… (xem cast.look)' : ''}` : 'Mặt đã vẽ liền vào hình: để face là null'}`];
};

function circles(thing: Thing, all: Thing[]): boolean {
  const seen = new Set<string>();
  for (let at: Thing | undefined = thing; at?.on; at = all.find(t => t.name === at!.on)) {
    if (seen.has(at.name)) return true;
    seen.add(at.name);
  }
  return false;
}

/** A short noise belongs to a cut, music and the sound of a place run on under several. */
export function unheard(name: string, inCut: boolean, sounds: readonly SoundInfo[]): string[] {
  const sound = sounds.find(s => s.name === name);
  if (!sound) return [`không có âm thanh "${name}". Xem sounds.look`];
  if ((sound.kind === 'hit') === inCut) return [];
  return [inCut ? `"${name}" là nhạc hay tiếng nền, đặt bằng plan.set_music` : `"${name}" là tiếng động ngắn, đặt vào sounds của một cut`];
}

/** Objective problems of the scene as a whole. */
export function wrongOverall({ cuts, music }: Draft, pack: ScenePack, sounds: readonly SoundInfo[]): string[] {
  const ids = new Set(cuts.map(c => c.id));
  return [
    ...pack.scene.beats.filter(b => !cuts.some(c => beatOf(c.id) === b.id)).map(b => `${b.id} chưa có cut nào`),
    ...cuts.flatMap(c => wrongIn(c, pack, sounds).map(w => `${c.id}: ${w}`)),
    ...timed(cuts, pack).filter(c => c.frames < 1).map(c => `${c.id} không còn khung hình nào: tăng share hoặc bỏ bớt cut của ${c.beat}`),
    ...music.flatMap(m => [
      ...unheard(m.name, false, sounds),
      ...[m.from, m.until].filter(id => id !== null && !ids.has(id)).map(id => `nhạc "${m.name}": không có cut ${id}`),
      ...(m.until && inOrder({ id: m.until }, { id: m.from }) < 0 ? [`nhạc "${m.name}" tắt trước khi bật`] : []),
    ]),
  ];
}

/** Measured, never blocking: what a glance at the picture may miss. */
export function notesOn(cut: CutDraft, cuts: CutDraft[], before: SceneState | null, { cast }: ScenePack): string[] {
  const faceless = cut.things.filter(t => t.face === null && cast.find(c => c.need.id === t.what)?.asset.faces.length).map(t => `"${t.name}" đang không có mặt, chỉ hợp khi quay lưng hay bị che`);
  const sorted = [...cuts].sort(inOrder), here = sorted.findIndex(c => c.id === cut.id);
  const last = sorted.slice(0, here).findLast(c => c.place === cut.place), next = sorted.slice(here + 1).find(c => c.place === cut.place);
  const old = last ? { from: `cuối ${last.id}`, things: standing(last) } : { from: `cuối cảnh trước`, things: before?.places.find(p => p.place === cut.place)?.things ?? [] };
  return [...faceless, ...moves(old, { to: cut.id, things: cut.things }), ...(next ? moves({ from: `cuối ${cut.id}`, things: standing(cut) }, { to: next.id, things: next.things }) : [])];
}

function moves(old: { from: string; things: Place }, now: { to: string; things: readonly Place[number][] }): string[] {
  return old.things.flatMap(a => {
    const b = now.things.find(t => t.name === a.name);
    if (!b) return [`"${a.name}" có ở ${old.from} nhưng không có ở ${now.to}`];
    const far = Math.hypot(b.x - a.x, b.y - a.y) > 30, grown = Math.abs(b.size / a.size - 1) > 0.1;
    return far || grown ? [`"${a.name}": ${old.from} ở (${a.x}, ${a.y}) cỡ ${a.size}, đầu ${now.to} ở (${b.x}, ${b.y}) cỡ ${b.size}`] : [];
  });
}
