import { FPS, lettersBy, secondOf, spoken, VIEW, type Beat } from '#contracts';
import { at, facesAt, lookAt, thingAt, through, type Film, type Shot } from './stage.ts';
import { boxOf, bubbleOf, captionAt, GLANCE, merged, type Bubble, type Point } from './words.ts';

/** What there is to know of a beat to show its words. */
export type Told = Pick<Beat, 'id' | 'quote' | 'speaker'>;

/** What shows of the words at one frame: in a bubble or along the bottom, never both. */
export type Reading =
  | { caption: string[]; bubble?: undefined }
  /** `local` counts from the first frame of `frames`, though it may have been in an earlier cut. `last`: it stays to the end of its beat. */
  | { bubble: Bubble & { head: Point; local: number; frames: number; last: boolean }; caption?: undefined };

interface Turn {
  text: string;
  /** Said by the speaker of the beat, and not told about it. */
  said: boolean;
  /** The place of its first letter in `spoken(quote)`. */
  letter: number;
}

/** A quote as it goes from what is said to what is told and back, by its quotation marks. */
export function turnsOf(quote: string): Turn[] {
  const turns: Turn[] = [];
  let said = false, letter = 0;
  for (const part of spoken(quote).split(/(["“”«»])/)) {
    if (/^["“”«»]$/.test(part)) said = part === '"' ? !said : part === '“' || part === '«';
    else if (/[\p{L}\p{N}]/u.test(part)) turns.push({ said, text: part.trim(), letter: letter + part.length - part.trimStart().length });
    letter += part.length;
  }
  return turns;
}

/** What is said, in pieces short enough to read at a glance: whole sentences, or else whole phrases, or else as many words. */
export function piecesOf(text: string): string[] {
  const short = (part: string, ...ends: RegExp[]): string[] => (part.length <= GLANCE ? [part] : ends.length ? merged(part.split(ends[0]!).flatMap(p => short(p, ...ends.slice(1)))) : evenly(part));
  return short(text, /(?<=[.!?…]) /, /(?<=[,;:]) /);
}

/** A long run of words in parts of much the same length. */
function evenly(text: string): string[] {
  const parts: string[] = [], words = text.split(' ');
  // One more than would just do, as words do not end where they should.
  const most = Math.min(GLANCE, text.length / Math.ceil(text.length / (GLANCE - 6)) + 4);
  for (const word of words) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= most) parts[parts.length - 1] = `${last} ${word}`;
    else parts.push(word);
  }
  return parts;
}

type Edges = [left: number, top: number, right: number, bottom: number];
/** Where a bubble may be: clear of the edges, and of the very bottom, which looks like a caption. */
const ROOM: Edges = [24, 20, VIEW.width - 24, 690];
const WIDTHS = [260, 320, 400];
/** Kept free around a head. */
const APART = 14;

interface Placed {
  name: string;
  bubble: Bubble;
  pieces: string[];
}

/** For every view of a beat the bubble of each turn, or null where none can be. */
type Places = Map<Shot, (Placed | null)[]>;

/** A view that changes this few frames from where somebody begins to speak was meant to change right there. */
const TOGETHER = 8;
/** The start of a cut next to frame `n`, or `n` when none is. */
function nearest(film: Film, n: number): number {
  let start = 0;
  return film.cuts.map(c => (start += c.frames) - c.frames).find(s => Math.abs(s - n) <= TOGETHER) ?? n;
}

/** Finds where the words go. Holds what it found, so keep one for as long as frames of a film are wanted. */
export class Talk {
  readonly #placed = new WeakMap<Film, Map<string, Places>>();

  at(film: Film, n: number, beats: readonly Told[]): Reading | null {
    let start = 0;
    const read = film.timing.beats.find(b => n < start + b.frames || ((start += b.frames), false)), beat = read && beats.find(b => b.id === read.beat);
    if (!read || !beat || n < start + read.before) return null;
    const { quote } = beat, turns = turnsOf(quote), heard = n - start - read.before, letters = lettersBy(read, quote, heard / FPS);
    /** The frame of the film at which each turn begins, and the end of the last. */
    const begins = [...turns.map((t, i) => (i ? nearest(film, start + read.before + Math.ceil(secondOf(read, quote, t.letter) * FPS)) : start + read.before)), start + read.frames];
    const now = begins.findLastIndex(b => b <= n), turn = turns[now];
    let from = 0;
    const cut = film.cuts.find(c => n < from + c.frames || ((from += c.frames), false));
    if (!turn || !cut) return null;
    const places = this.#places(film, beat, turns, begins), place = places.get(cut)?.[now];
    if (place) {
      const { name, bubble, pieces } = place, said = letters - turn.letter;
      let ends = 0;
      const piece = pieces.findIndex(p => said < (ends += p.length + 1)), head = at(through(lookAt(cut, n - from)), thingAt(film, cut, from, name, n - from).head);
      return { bubble: { ...bubble, lines: bubble.all[piece < 0 ? pieces.length - 1 : piece]!, head, local: n - begins[now]!, frames: begins[now + 1]! - begins[now]!, last: now === turns.length - 1 } };
    }
    if (heard > read.sound) return null;
    // A beat without any bubble is read below as it stands in the story.
    const caption = [...places.values()].every(some => some.every(p => !p)) ? captionAt(quote, letters) : captionAt(turn.said ? `“${turn.text}”` : turn.text, letters - turn.letter);
    return caption.length ? { caption } : null;
  }

  /** The heads in the picture, hair and hats too. */
  heads(film: Film, cut: Shot, start: number, local: number): Edges[] {
    return facesAt(film, cut, start, local).map(({ box: [l, t, r, b] }) => [l - (r - l) * 0.45, t - (b - t) * 1.2, r + (r - l) * 0.45, b + (b - t) * 0.25]);
  }

  #places(film: Film, { id, speaker }: Told, turns: Turn[], begins: number[]): Places {
    const known = this.#placed.get(film) ?? this.#placed.set(film, new Map()).get(film)!, before = known.get(id);
    if (before) return before;
    const places: Places = new Map();
    let start = 0;
    for (const cut of film.cuts) {
      const bubbles = turns.map((turn, i) => {
        const first = Math.max(0, begins[i]! - start), last = Math.min(cut.frames, begins[i + 1]! - start) - 1;
        return turn.said && speaker !== null && first <= last ? this.#place(film, cut, start, speaker, turn.text, [0, 0.25, 0.5, 0.75, 1].map(p => Math.round(first + (last - first) * p))) : null;
      });
      places.set(cut, bubbles);
      start += cut.frames;
    }
    known.set(id, places);
    return places;
  }

  /** One place for all the frames given, by whoever speaks and off everyone's head. The same film gives the same place, whichever process asks. */
  #place(film: Film, cut: Shot, start: number, speaker: string, text: string, frames: number[]): Placed | null {
    const faces = frames.map(f => facesAt(film, cut, start, f)), who = cut.things.find(t => t.what === speaker && faces.every(some => some.some(f => f.who === t.name)));
    if (!who) return null;
    const taken = [...frames.flatMap(f => this.heads(film, cut, start, f)), ...cut.words.map(boxOf)], [l, t, r, b] = faces[2]!.find(f => f.who === who.name)!.box, x0 = (l + r) / 2, y0 = (t + b) / 2;
    const pieces = piecesOf(text), kind = pieces.length === 1 && text.length < 20 && text.endsWith('!') ? 'shout' : 'speech';
    let best: Bubble | null = null, least = Infinity;
    for (const width of WIDTHS) {
      const size = bubbleOf(kind, pieces, width), [w, h] = [size.w / 2, size.h / 2];
      for (let x = ROOM[0] + w; x <= ROOM[2] - w; x += 20) {
        for (let y = ROOM[1] + h; y <= ROOM[3] - h; y += 15) {
          const over = taken.reduce((sum, [left, top, right, bottom]) => sum + Math.max(0, Math.min(x + w, right + APART) - Math.max(x - w, left - APART)) * Math.max(0, Math.min(y + h, bottom + APART) - Math.max(y - h, top - APART)), 0);
          // Near the face, rather above than below it, and rather narrow; over a head only where there is no other room.
          const cost = (over && 500 + over * 0.05) + Math.hypot(Math.max(0, Math.abs(x - x0) - w), Math.max(0, Math.abs(y - y0) - h)) + Math.max(0, y - y0) * 0.6 + (width - WIDTHS[0]!) * 0.1;
          if (cost < least) (least = cost), (best = { ...size, x, y });
        }
      }
    }
    return best && { name: who.name, bubble: best, pieces };
  }
}
