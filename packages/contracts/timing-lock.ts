import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { BeatId, SceneId } from './story-facts.ts';

/** Every film runs at this rate, so lengths can be counted in frames. */
export const FPS = 30;

const frames = z.number().int().nonnegative();

const voiceShape = z.object({
  /** Which service and which speaker: "capcut.mai", "edge.vi-VN-HoaiMyNeural". */
  id: z.string().regex(/^[a-z]+\.[A-Za-z0-9-]+$/),
  speed: z.number().min(0.5).max(2),
  /** Frames of quiet kept after every beat, so the next one does not run into it. */
  pad: frames.max(60),
});
export const Voice = contract('Voice', 1, voiceShape);
export type Voice = Of<typeof Voice>;

/** When each beat of one scene is heard. frames = before + sound + pad + after. */
export const TimingLock = contract(
  'TimingLock',
  2,
  z.object({
    scene: SceneId,
    fps: z.literal(FPS),
    voice: voiceShape,
    beats: z
      .array(
        z.object({
          beat: BeatId,
          file: FileName,
          seconds: z.number().positive(),
          /** At which second of the file the voice comes to which letter of `spoken(quote)`. Empty: nobody knows, and it is taken to read evenly. */
          marks: z.array(z.tuple([z.number().int().nonnegative(), z.number().nonnegative()])),
          before: frames,
          sound: frames.min(1),
          after: frames,
          frames: frames.min(1),
        }),
      )
      .min(1),
    frames: frames.min(1),
  }),
);
export type TimingLock = Of<typeof TimingLock>;

/** A quote the way it is given to the voice. Letters of a beat are counted in this. */
export const spoken = (quote: string): string => quote.replace(/\s+/g, ' ').trim();

/** The phrases of a quote, each with the place of its first letter. */
export function phrasesOf(quote: string): { text: string; letter: number }[] {
  let next = 0;
  return spoken(quote).split(/(?<=[,.!?;:…]["”»’)]*) /).map(text => ({ text, letter: (next += text.length + 1) - text.length - 1 }));
}

type Read = Pick<TimingLock['beats'][number], 'seconds' | 'marks'>;
const wayThrough = ({ seconds, marks }: Read, letters: number): (readonly [number, number])[] => [[0, 0], ...marks, [letters, seconds]];

/** How many letters of its quote were read after so many seconds of a beat's sound. */
export const lettersBy = (read: Read, quote: string, second: number): number => along(wayThrough(read, spoken(quote).length).map(([letter, at]) => [at, letter]), second);
/** The second of a beat's sound at which a letter of its quote is read. */
export const secondOf = (read: Read, quote: string, letter: number): number => along(wayThrough(read, spoken(quote).length), letter);

/** Straight from each point to the next. */
function along(points: (readonly [number, number])[], x: number): number {
  const next = points.findIndex(([at]) => at > x);
  if (next < 0) return points.at(-1)![1];
  const [x0, y0] = points[Math.max(0, next - 1)]!, [x1, y1] = points[next]!;
  return x1 > x0 ? y0 + ((x - x0) / (x1 - x0)) * (y1 - y0) : y1;
}
