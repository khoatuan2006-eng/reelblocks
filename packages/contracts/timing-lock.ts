import { z } from 'zod';
import { contract, type Of } from '#core';
import { BeatId, SceneId } from './story-facts.ts';

/** Every film runs at this rate, so lengths can be counted in frames. */
export const FPS = 30;

/** A stored picture or sound: see `Files` in #core. */
export const FileName = z.string().regex(/^[0-9a-f]{64}\.[a-z0-9]+$/);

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
  1,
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
