// From what a director tells of a scene to cuts that are ready to be drawn.
import { hashOf } from '#core';
import { FPS, secondOf, spoken, VIEW, type Mark, type Scene, type ScenePack, type Step, type Taken, type Thing } from '#contracts';
import { stoodAt, within } from './carry.ts';
import { beatOf, framed, inOrder, type TimedCut } from './cuts.ts';
import { gauge } from './measure.ts';
import type { Aim, Sketch, Time, Tweak } from './sketch.ts';
import { along, handsOver } from './things.ts';

type Told = Pick<ScenePack, 'scene' | 'timing' | 'cast'>;
interface Laid {
  place: string;
  placePicture: string;
  covers: Sketch['stages'][number]['covers'];
  /** With every action as a step, in frames of the scene. */
  things: Thing[];
}

/** Every beat with its first frame. */
function beatsOf({ timing }: Told): Map<string, { from: number; frames: number }> {
  let from = 0;
  return new Map(timing.beats.map(({ beat, frames }) => [beat, { from: (from += frames) - frames, frames }]));
}

const bare = (word: string): string => word.normalize('NFC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** The letter at which some words of a quote begin. */
function letterOf({ id, quote }: Scene['beats'][number], word: string, nth: number): number {
  const read = [...spoken(quote).matchAll(/\S+/g)].map(({ 0: w, index }) => ({ word: bare(w), letter: index + Math.max(0, w.search(/[\p{L}\p{N}]/u)) })).filter(w => w.word);
  const sought = spoken(word).split(' ').map(bare).filter(Boolean), found = read.filter((_, i) => sought.length && sought.every((w, k) => read[i + k]?.word === w));
  if (!found.length) throw Error(`"${word}" không có trong lời đọc của ${id}`);
  if (!found[nth - 1]) throw Error(`"${word}" chỉ được đọc ${found.length} lần trong ${id}, không có lần thứ ${nth}`);
  return found[nth - 1]!.letter;
}

/** Tells the frame of any time of a scene. */
function clockOf({ actions }: Pick<Sketch, 'actions'>, told: Told): (time: Time) => number {
  const beats = beatsOf(told), known = new Map<string, number>(), asked = new Set<string>();
  const endOf = (id: string): number => {
    const action = actions.find(a => a.id === id);
    if (!action) throw Error(`không có hành động "${id}"`);
    if (known.has(id)) return known.get(id)!;
    if (asked.has(id)) throw Error(`${[...asked].join(', ')} chờ nhau vòng tròn`);
    asked.add(id);
    try {
      const end = frameOf(action.start) + Math.round(action.lasts * FPS);
      known.set(id, end);
      return end;
    } finally {
      asked.delete(id);
    }
  };
  const frameOf = (time: Time): number => {
    if ('after' in time) return onScene(endOf(time.after) + Math.round(time.plus * FPS));
    const beat = told.scene.beats.find(b => b.id === time.beat), here = beats.get(time.beat);
    if (!beat || !here) throw Error(`cảnh không có beat ${time.beat}`);
    const read = told.timing.beats.find(t => t.beat === time.beat)!;
    return onScene(here.from + Math.round((time.word === null ? 0 : read.before + secondOf(read, beat.quote, letterOf(beat, time.word, time.nth)) * FPS) + time.plus * FPS));
  };
  const onScene = (frame: number): number => {
    if (frame < 0) throw Error('bắt đầu trước cả đầu cảnh');
    if (frame >= told.timing.frames) throw Error('bắt đầu sau khi cảnh đã hết');
    return frame;
  };
  return frameOf;
}

/** The place meant by something that may leave it out. */
function placeFor({ stages }: Pick<Sketch, 'stages'>, names: string[], place?: string): string {
  const having = stages.filter(s => (place === undefined || s.place === place) && names.every(n => s.things.some(t => t.name === n)));
  if (!having.length) throw Error(place !== undefined && !stages.some(s => s.place === place) ? `chưa bày sân khấu "${place}"` : `sân khấu không có ${names.map(n => `"${n}"`).join(', ')}`);
  if (having.length > 1) throw Error(`có ở nhiều nơi (${having.map(s => s.place).join(', ')}): ghi thêm place`);
  return having[0]!.place;
}

/** Runs what may refuse, and puts down why. */
const noting = (wrong: string[]) => <T>(about: string, work: () => T): T | undefined => {
  try {
    return work();
  } catch (error) {
    wrong.push(`${about}: ${(error as Error).message}`);
    return undefined;
  }
};

/** Every stage with all that happens on it. */
function laid(sketch: Pick<Sketch, 'stages' | 'actions'>, clock: (time: Time) => number, wrong: string[]): Laid[] {
  const note = noting(wrong), seen = new Set<string>();
  const steps = sketch.actions.flatMap(action => note(`hành động ${action.id}`, () => {
    if (seen.has(action.id)) throw Error('hai hành động cùng mã');
    seen.add(action.id);
    const { id: _, who, place, start, lasts, ...change } = action, at = clock(start);
    const step: Step = { ...change, at, until: at + Math.round(lasts * FPS) };
    const known = placeFor(sketch, [who], place), other = step.on;
    if (typeof other === 'string') placeFor(sketch, [other], known);
    return [{ who, place: known, step }];
  }) ?? []);
  return sketch.stages.map(({ place, placePicture, covers, things }) => ({ place, placePicture, covers, things: things.map(t => ({ ...t, steps: steps.filter(s => s.place === place && s.who === t.name).map(s => s.step) })) }));
}

/** The things of a cut the way that cut alone wants them. */
function tweaked(things: Thing[], tweaks: Tweak[]): Thing[] {
  let now = things;
  for (const { name, dx, dy, grow } of tweaks) {
    const before = now.find(t => t.name === name);
    if (!before) throw Error(`sân khấu không có "${name}"`);
    const after = { ...before, x: before.x + dx, y: before.y + dy, size: before.size * grow };
    const stuck = (t: Thing): boolean => t.spot === null && t.on !== null && (t.on === name || now.some(h => h.name === t.on && stuck(h)));
    const moved = (t: Thing): Thing => ({
      ...t, ...(t.name === name ? { x: after.x, y: after.y, size: after.size } : (({ x, y, size }) => ({ x, y, size }))(along(t, before, after))),
      steps: t.steps.map(s => {
        // In somebody's hand it is where that hand is.
        const off = !handsOver(s) || s.on === null;
        const place = { x: s.x ?? 0, y: s.y ?? 0 }, there = t.name === name ? { x: place.x + dx, y: place.y + dy } : along({ ...t, ...place }, before, after);
        return { ...s, ...(off && s.x !== undefined && { x: there.x }), ...(off && s.y !== undefined && { y: there.y }), ...(s.size !== undefined && { size: s.size * grow }) };
      }),
    });
    now = now.map(t => (t.name === name || stuck(t) ? moved(t) : t));
  }
  const hidden = tweaks.filter(t => t.hide).map(t => t.name);
  return now.map(t => (hidden.includes(t.name) ? { ...t, opacity: 0, steps: t.steps.map(({ opacity: _, ...s }) => s) } : t));
}

/** Whoever is not there for the whole of a cut is left out of it, unless something in it goes by them. */
function present(things: Thing[], used: Set<string>): Thing[] {
  const gone = (t: Thing) => t.opacity < 0.05 && !t.steps.some(s => s.opacity !== undefined);
  let left = things;
  for (let before = -1; before !== left.length; ) {
    before = left.length;
    left = left.filter(t => !gone(t) || used.has(t.name) || left.some(o => o !== t && (o.on === t.name || o.steps.some(s => s.on === t.name))));
  }
  return left;
}

interface Rect { left: number; top: number; right: number; bottom: number }

/** How high the picture of a shot is, by the height of a role or the longer side of a prop. The heads here are large, so a face needs more room than a real one. */
const SHOTS = { full: { role: 1.25, prop: 4 }, medium: { role: 0.85, prop: 2.8 }, close: { role: 0.56, prop: 1.8 }, detail: { role: 0.38, prop: 1.2 } } as const;
/** The part of the picture left free over a head. */
const AIR = 0.08;
/** Anybody small stays small: closer than this only their lines grow thick. A detail, or a prop, may go as far as a camera can. */
const CLOSEST = 4;

/** Where a camera has to look for somebody, once the stage stands still. */
function rectOf(name: string, shot: keyof typeof SHOTS, things: Thing[], cast: ScenePack['cast'], marks: readonly Mark[]): Rect {
  const assetOf = (t: Thing): Taken => {
    const asset = cast.find(c => c.need.id === t.what)?.asset;
    if (!asset) throw Error(`cảnh không có "${t.what}"`);
    return asset;
  };
  const turned = (x: number, y: number, tilt: number, mirror: boolean): [number, number] => {
    const a = (tilt * Math.PI) / 180, w = mirror ? -x : x;
    return [w * Math.cos(a) - y * Math.sin(a), w * Math.sin(a) + y * Math.cos(a)];
  };
  /** Where it is in the place, whoever holds it. */
  const put = (t: Thing): Pick<Thing, 'x' | 'y' | 'size' | 'tilt' | 'mirror'> => {
    const holder = t.spot === null ? undefined : things.find(h => h.name === t.on);
    if (!holder) return t;
    const h = put(holder), { pivot, length } = gauge(assetOf(holder), holder.picture), mark = marks.find(m => m.what === holder.what && m.picture === holder.picture && m.spot === t.spot);
    if (!mark) return { ...t, ...h, size: t.size };
    const unit = h.size / length, [x, y] = turned((mark.x - pivot[0]) * unit + t.x, (mark.y - pivot[1]) * unit + t.y, h.tilt, h.mirror);
    return { x: h.x + x, y: h.y + y, size: t.size, tilt: h.tilt + mark.tilt + t.tilt, mirror: h.mirror !== t.mirror };
  };
  const thing = things.find(t => t.name === name);
  if (!thing) throw Error(`sân khấu không có "${name}"`);
  const asset = assetOf(thing), { x, y, size, tilt, mirror } = put(thing), { role, prop } = SHOTS[shot], stands = asset.card.kind === 'character';
  const { pivot, length, head, foot } = gauge(asset, thing.picture), unit = size / length, [hx, hy] = stands ? turned((head[0] - pivot[0]) * unit, (head[1] - pivot[1]) * unit, tilt, mirror) : [0, 0];
  const high = size * (stands ? role : prop), wide = high * (stands ? 0.6 : 1);
  // A detail is all face. Any other shot goes down from the top of the head, whatever is worn on it.
  const crown = (head[1] - (foot[1] - length)) * unit, middle = y + hy + (stands && shot !== 'detail' ? high * (0.5 - AIR) - crown : 0);
  return { left: x + hx - wide / 2, right: x + hx + wide / 2, top: middle - high / 2, bottom: middle + high / 2 };
}

function lookOf(aim: Aim, things: Thing[], cast: ScenePack['cast'], marks: readonly Mark[]): { x: number; y: number; zoom: number } {
  if (!('on' in aim)) return aim;
  const all = aim.on.map(name => rectOf(name, aim.shot, things, cast, marks));
  const [left, top, right, bottom] = [Math.min(...all.map(r => r.left)), Math.min(...all.map(r => r.top)), Math.max(...all.map(r => r.right)), Math.max(...all.map(r => r.bottom))];
  const zoom = Math.min(VIEW.width / (right - left), VIEW.height / (bottom - top)) * aim.closer;
  const bodily = aim.shot !== 'detail' && aim.on.some(name => cast.find(c => c.need.id === things.find(t => t.name === name)?.what)?.asset.card.kind === 'character');
  const near = Math.min(bodily ? CLOSEST : 6, Math.max(1, zoom));
  // Going closer takes from below, never from the air over a head.
  const up = bodily ? Math.max(0, bottom - top - VIEW.height / near) * (0.5 - AIR) : 0;
  return { x: Math.round((left + right) / 2 + aim.dx), y: Math.round((top + bottom) / 2 - up + aim.dy), zoom: Math.round(100 * near) / 100 };
}

/** Cuts ready to be drawn, or all that keeps the sketch from becoming them. `partly`: beats may still be without a cut, and are left out. */
export function compiled(sketch: Sketch, told: Told, partly = false): { cuts: TimedCut[]; wrong: string[] } {
  const wrong: string[] = [], note = noting(wrong), clock = clockOf(sketch, told), beats = beatsOf(told);
  const places = sketch.stages.map(s => s.place), twice = places.filter((p, i) => places.indexOf(p) !== i);
  if (twice.length) wrong.push(`sân khấu "${twice[0]}" được bày hai lần`);
  const stages = laid(sketch, clock, wrong), sorted = [...sketch.cuts].sort(inOrder), ids = sorted.map(c => c.id);
  for (const id of new Set(ids.filter((c, i) => ids.indexOf(c) !== i))) wrong.push(`hai cut cùng mã ${id}`);
  for (const id of new Set(ids.map(beatOf))) if (!beats.has(id)) wrong.push(`cảnh không có beat ${id}`);

  const spans = [...beats].flatMap(([beat, { from, frames }]) => {
    const mine = sorted.filter(c => beatOf(c.id) === beat);
    if (!mine.length && !partly) wrong.push(`${beat} chưa có cut nào`);
    const starts = mine.map(c => note(c.id, () => (c.start === null ? from : clock({ beat, ...c.start }))));
    if (starts[0] !== undefined && starts[0] !== from) wrong.push(`${mine[0]!.id} là cut đầu của ${beat} nên phải bắt đầu từ đầu beat: để start là null`);
    return mine.flatMap((cut, i) => {
      const start = starts[i], end = i + 1 < mine.length ? starts[i + 1] : from + frames;
      if (start === undefined || end === undefined) return [];
      if (end <= start) wrong.push(i + 1 < mine.length ? `${mine[i + 1]!.id} bắt đầu trước hoặc ngay lúc ${cut.id}` : `${cut.id} bắt đầu khi ${beat} đã hết`);
      else if (end - start < 2) wrong.push(`${cut.id} chỉ có một khung hình`);
      return end - start < 2 ? [] : [{ cut, beat, start, frames: end - start }];
    });
  });

  const effects = sketch.effects.flatMap(({ place, start, lasts, ...effect }) => note(`hiệu ứng ${effect.name}`, () => {
    const from = clock(start), names = [...effect.names, ...(effect.behind === null ? [] : [effect.behind])];
    if (place === undefined && !names.length && sketch.stages.length > 1) throw Error('có nhiều nơi: ghi thêm place');
    return [{ ...effect, place: placeFor(sketch, names, place), from, until: from + Math.round(lasts * FPS) }];
  }) ?? []);
  const sounds = sketch.sounds.flatMap(({ start, ...sound }) => note(`tiếng ${sound.name}`, () => [{ ...sound, from: clock(start) }]) ?? []);

  const cuts = spans.flatMap(({ cut, beat, start, frames }) => note(cut.id, (): TimedCut[] => {
    const stage = stages.find(s => s.place === cut.place), end = start + frames;
    if (!stage) throw Error(`chưa bày sân khấu "${cut.place}"`);
    const own = effects.filter(e => e.place === cut.place && e.from < end && e.until >= start).map(({ place: _, from, until, ...e }) => ({ ...e, at: (from - start) / (frames - 1), until: (until - start) / (frames - 1) }));
    const all = [...own, ...cut.effects], used = new Set([...all.flatMap(e => [...e.names, ...(e.behind === null ? [] : [e.behind])]), ...cut.words.flatMap(w => w.by ?? []), ...stage.covers.map(c => c.over)]);
    const lookAt = (aim: Aim, frame: number) => lookOf(aim, 'on' in aim ? tweaked(stoodAt(stage.things, frame), cut.tweaks) : [], told.cast, sketch.marks);
    const things = present(tweaked(within(stage.things, start, frames), cut.tweaks), used), { start: _, tweaks: __, camera, ...rest } = cut;
    const { cut: view } = framed({ camera: { ...camera, from: lookAt(camera.from, start), to: camera.to && lookAt(camera.to, end - 1) } });
    return [{ ...rest, ...view, beat, frames, placePicture: stage.placePicture, covers: stage.covers, things, effects: all, sounds: sounds.filter(s => s.from >= start && s.from < end).map(({ from, ...s }) => ({ ...s, at: (from - start) / frames })) }];
  }) ?? []);
  return { cuts: wrong.length ? [] : cuts, wrong: [...new Set(wrong)] };
}

/** The stages with every action on them as a step, in frames of the scene. */
export function laidOut(sketch: Pick<Sketch, 'stages' | 'actions'>, told: Told): Laid[] {
  return laid(sketch, clockOf(sketch, told), []);
}

/** The first and the last frame of an action. */
export function spanOf(sketch: Pick<Sketch, 'actions'>, told: Told, id: string): [from: number, until: number] {
  const { start, lasts } = sketch.actions.find(a => a.id === id)!, from = clockOf(sketch, told)(start);
  return [from, Math.min(told.timing.frames - 1, from + Math.round(lasts * FPS))];
}

/** Every stage as it is at a frame of the scene. Who has faded away is not there any more. */
export function stagesAt(sketch: Pick<Sketch, 'stages' | 'actions'>, told: Told, frame: number): { place: string; things: Thing[] }[] {
  const wrong: string[] = [], stages = laid(sketch, clockOf(sketch, told), wrong);
  if (wrong.length) throw Error(wrong.join('; '));
  return stages.map(({ place, things }) => ({ place, things: present(stoodAt(things, frame).map(t => ({ ...t, steps: [] })), new Set()) }));
}

const same = (a: unknown, b: unknown): boolean => hashOf(a) === hashOf(b);

/** The beats that look otherwise than before. One that comes in softly goes by the last cut before it, too. */
export function changedBeats(before: TimedCut[], after: TimedCut[]): string[] {
  const seen = (cuts: TimedCut[], beat: string) => {
    const first = cuts.findIndex(c => c.beat === beat), mine = cuts.filter(c => c.beat === beat);
    return [mine[0]?.enter !== 'cut' && first > 0 ? cuts[first - 1] : null, ...mine].map(c => c && { ...c, sounds: [] });
  };
  return [...new Set([...before, ...after].map(c => c.beat))].filter(beat => !same(seen(before, beat), seen(after, beat)));
}
