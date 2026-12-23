import { z } from 'zod';
import { contract, FileName, type Of } from '#core';
import { SceneId } from './story-facts.ts';

const frames = z.number().int().positive();

/** One scene to watch, with its sound. `loudness` is in LUFS, measured on the file. */
export const SceneVideo = contract('SceneVideo', 1, z.object({ scene: SceneId, file: FileName, frames, loudness: z.number() }));
export type SceneVideo = Of<typeof SceneVideo>;

/** The finished film. */
export const Video = contract('Video', 1, z.object({ file: FileName, frames, seconds: z.number().positive(), loudness: z.number(), scenes: z.array(z.object({ scene: SceneId, from: z.number().int().nonnegative(), frames })).min(1) }));
export type Video = Of<typeof Video>;
