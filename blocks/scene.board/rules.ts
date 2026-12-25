import { boardFrames, type BoardDraft as Draft, CutDraft, FPS, VIEW, wordsOf, type BoardCut, type Layout, type ScenePack } from '#contracts';

type Stood = Layout['things'][number];
export type Sketched = Omit<CutDraft, 'share' | 'sounds'> & { beat: string; frames: number };

export const beatOf = (cut: string): string => cut.split('.')[0]!;
const numbers = (id: string): [number, number] => id.slice(1).split('.').map(Number) as [number, number];
export const inOrder = (a: { id: string }, b: { id: string }): number => numbers(a.id)[0] - numbers(b.id)[0] || numbers(a.id)[1] - numbers(b.id)[1];

const layoutOf = ({ places }: Pick<Draft, 'places'>, place: string): Stood[] => places.find(p => p.place === place)?.things ?? [];

/** Where everything is once some have moved. What is held goes along. */
function moved(things: Stood[], moves: BoardCut['moves']): Stood[] {
  const by = (thing: Stood, seen: string[] = []): [number, number] => {
    const move = moves.find(m => m.who === thing.name);
    if (move) return [move.x - thing.x, move.y - thing.y];
    const holder = things.find(t => t.name === thing.on);
    return holder && !seen.includes(holder.name) ? by(holder, [...seen, thing.name]) : [0, 0];
  };
  return things.map(t => (([dx, dy]) => ({ ...t, x: t.x + dx, y: t.y + dy }))(by(t)));
}

/** How things stand when a cut begins: the way its place was laid out, and all that moved there in the cuts before. */
export const standingAt = (draft: Draft, cut: BoardCut): Stood[] =>
  draft.cuts.filter(c => c.place === cut.place && inOrder(c, cut) < 0).sort(inOrder).reduce((things, c) => moved(things, c.moves), layoutOf(draft, cut.place));

/** A plain camera for the sketch only. Who stages the cut looks for a better one. */
export function cameraFor(cut: BoardCut, before: Stood[], { cast }: ScenePack): { x: number; y: number; zoom: number } {
  const wide = { x: VIEW.width / 2, y: VIEW.height / 2, zoom: 1 }, watched = [...before, ...moved(before, cut.moves)].filter(t => cut.on.includes(t.name));
  if (cut.view === 'wide' || !watched.length) return wide;
  const boxes = watched.map(({ what, x, y, size }) => {
    if (cast.find(c => c.need.id === what)?.need.kind !== 'role') return { left: x - size, right: x + size, top: y - size, bottom: y + size };
    // How much of someone is seen, from above the head down: to the knees, to the chest, the face.
    const down = { medium: 0.75, close: 0.45, detail: 0.32 }[cut.view as 'medium' | 'close' | 'detail'];
    return { left: x - size * 0.25, right: x + size * 0.25, top: y - size * 1.08, bottom: y - size * (1.08 - down) };
  });
  const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right)), top = Math.min(...boxes.map(b => b.top)), bottom = Math.max(...boxes.map(b => b.bottom));
  const zoom = Math.min(6, Math.max(1, Math.min(VIEW.width / (right - left), VIEW.height / (bottom - top))));
  const inside = (value: number, full: number) => Math.min(full - full / 2 / zoom, Math.max(full / 2 / zoom, value));
  return { x: inside((left + right) / 2, VIEW.width), y: inside((top + bottom) / 2, VIEW.height), zoom };
}

/** The board as cuts that can be drawn. Everyone wears their first face: the real one is found by whoever stages the cut. */
export function sketchOf(draft: Draft, pack: ScenePack): Sketched[] {
  const frames = boardFrames(draft.cuts, pack);
  return [...draft.cuts].sort(inOrder).map(cut => {
    const before = standingAt(draft, cut), { share: _, sounds: __, ...drawn } = CutDraft.parse({
      id: cut.id, share: 1, place: cut.place, placePicture: draft.places.find(p => p.place === cut.place)!.picture, camera: { from: cameraFor(cut, before, pack) }, caption: false,
      things: before.map(t => ({
        ...t, face: pack.cast.find(c => c.need.id === t.what)?.asset.faces[0]?.name ?? null,
        steps: cut.moves.filter(m => m.who === t.name).map(({ x, y }) => ({ at: 0, until: 1, how: 'steady', x, y })),
      })),
    });
    return { ...drawn, beat: beatOf(cut.id), frames: frames.get(cut.id)!.frames };
  });
}

/** Objective problems with how one place is laid out. */
export function wrongInPlace({ place, picture, things }: Layout, draft: Draft, { cast }: ScenePack): string[] {
  const wrong: string[] = [], find = (id: string) => cast.find(c => c.need.id === id), names = things.map(t => t.name), at = find(place);
  if (at?.need.kind !== 'place') return [`"${place}" không phải nơi chốn của cảnh. Có: ${cast.filter(c => c.need.kind === 'place').map(c => c.need.id).join(', ')}`];
  if (!at.asset.pictures.some(p => p.name === picture)) wrong.push(`${place}: tranh đang dùng không có hình này, chọn lại số`);
  for (const t of things) {
    const who = `"${t.name}"`, need = find(t.what);
    if (names.indexOf(t.name) !== names.lastIndexOf(t.name)) wrong.push(`${place}: hai vật cùng tên ${who}`);
    if (!need || need.need.kind === 'place') wrong.push(`${who}: cảnh không có vai hay đồ vật "${t.what}". Có: ${cast.filter(c => c.need.kind !== 'place').map(c => c.need.id).join(', ')}`);
    else if (!need.asset.pictures.some(p => p.name === t.picture)) wrong.push(`${who}: tranh đang dùng không có hình này, chọn lại số trong cast.look`);
    const other = draft.places.filter(p => p.place !== place).flatMap(p => p.things).find(o => o.name === t.name && o.what !== t.what);
    if (other) wrong.push(`${who} ở nơi khác là "${other.what}", ở đây là "${t.what}": một tên chỉ dùng cho một thứ`);
    if (t.on !== null && !names.includes(t.on)) wrong.push(`${who}.on: ở ${place} không có "${t.on}"`);
    for (let holder = things.find(o => o.name === t.on), left = things.length; holder; holder = things.find(o => o.name === holder!.on)) {
      if (holder !== t && left-- > 0) continue;
      wrong.push(`${who} gắn vòng tròn vào chính nó`);
      break;
    }
  }
  return [...new Set(wrong)];
}

/** Objective problems of one cut, looked at by itself. */
export function wrongInCut(cut: BoardCut, draft: Draft, { scene }: ScenePack): string[] {
  const beat = scene.beats.find(b => b.id === beatOf(cut.id)), wrong: string[] = [];
  if (!beat) return [`cảnh này không có beat ${beatOf(cut.id)}. Có: ${scene.beats.map(b => b.id).join(', ')}`];
  const words = wordsOf(beat.quote).length;
  if (cut.from > words) wrong.push(`${beat.id} chỉ có ${words} từ, không bắt đầu ở từ ${cut.from} được`);
  if (!draft.places.some(p => p.place === cut.place)) return [...wrong, `chưa bố trí nơi "${cut.place}". Gọi board.put_place trước`];
  const there = layoutOf(draft, cut.place).map(t => t.name);
  for (const [field, names] of [['on', cut.on], ['feels', cut.feels.map(f => f.who)], ['moves', cut.moves.map(m => m.who)]] as const) {
    for (const name of new Set(names.filter(n => !there.includes(n)))) wrong.push(`${field}: ở ${cut.place} không có "${name}". Có: ${there.join(', ') || 'không có gì'}`);
  }
  if (new Set(cut.moves.map(m => m.who)).size < cut.moves.length) wrong.push('moves: một vật chỉ ghi một lần');
  return wrong;
}

/** Objective problems of the whole board. */
export function wrongOnBoard(draft: Draft, pack: ScenePack): string[] {
  const wrong = [
    ...draft.places.flatMap(p => wrongInPlace(p, draft, pack)),
    ...draft.cuts.flatMap(c => wrongInCut(c, draft, pack).map(w => `${c.id}: ${w}`)),
    ...pack.scene.beats.filter(b => !draft.cuts.some(c => beatOf(c.id) === b.id)).map(b => `${b.id} chưa có cut nào`),
  ];
  for (const beat of pack.scene.beats) {
    const mine = draft.cuts.filter(c => beatOf(c.id) === beat.id).sort(inOrder);
    if (mine[0] && mine[0].from !== 1) wrong.push(`${mine[0].id} là cut đầu của ${beat.id} nên phải bắt đầu ở từ 1`);
    wrong.push(...mine.slice(1).flatMap((c, i) => (c.from > mine[i]!.from ? [] : [`${c.id} phải bắt đầu sau ${mine[i]!.id}: từ ${c.from} không đứng sau từ ${mine[i]!.from}`])));
  }
  if (!wrong.length) for (const [id, { frames }] of boardFrames(draft.cuts, pack)) if (frames < 1) wrong.push(`${id} không còn khung hình nào: cho cut kế tiếp bắt đầu muộn hơn, hoặc bỏ bớt cut`);
  return wrong;
}

export const secondsOf = (frames: number): string => `${(frames / FPS).toFixed(1)} giây`;
