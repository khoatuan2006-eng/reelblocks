// The cuts of a scene and the frames, words and moments that belong to each.
import { entryOf, FPS, secondOf, spoken, VIEW, type Cut, type CutDraft, type ScenePack } from '#contracts';
import { handsOver, inTime } from './things.ts';

export type TimedCut = Omit<Cut, 'sounds'> & Pick<CutDraft, 'sounds'>;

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
export function heardIn(film: Pick<TimedCut, 'id' | 'beat' | 'frames'>[], pack: Pick<ScenePack, 'scene' | 'timing'>): Map<string, string> {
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
  // What goes on after the cut is seen while the cut is on, or not at all.
  const spans = [...passing, ...looks, ...hands]
    .filter(([from]) => from <= 1)
    .map(([from, to]): [number, number] => [from, Math.min(1, to)])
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

/** The same cut with its camera kept inside the place, and what had to move for that: nothing is drawn past the edge. */
export function framed<C extends Pick<CutDraft, 'camera'>>(cut: C): { cut: C; moved: string[] } {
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
