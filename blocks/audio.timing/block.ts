import type { Spoken } from '#audio';
import { defineBlock } from '#core';
import { FPS, Scene, TimingLock, Voice, type Beat } from '#contracts';

/** Frames. The first words of a scene wait for the picture to be there. */
const OPENING = 6;
/** Shorter than this nothing can be shown for it. */
const SHORTEST = 6;

/** How long the story itself asks to wait: after words that trail off, and after a shout. */
function restAfter({ quote, speaker }: Beat): number {
  const words = quote.trim(), bare = words.replace(/["'”’»)\]]+$/, '');
  if (/(\.\.\.|…)$/.test(bare)) return 10;
  return bare.endsWith('!') && (speaker !== null || bare !== words) ? 4 : 0;
}

/** BLUEPRINT 19.8. Has every beat of a scene read aloud and counts how many frames it lasts. The pictures follow the voice. */
export default defineBlock({
  id: 'audio.timing',
  version: 2,
  kind: 'code',
  input: { scene: Scene, voice: Voice },
  output: { timing: TimingLock },
  tools: ['voice.speak'],

  async run({ scene, voice }, { tool }) {
    const beats = await Promise.all(
      scene.beats.map(async (beat, i) => {
        const { file, seconds, marks } = await tool<Spoken>('voice.speak', { text: beat.quote, voice: voice.id, speed: voice.speed });
        const before = i ? 0 : OPENING, sound = Math.max(SHORTEST, Math.ceil(seconds * FPS)), after = restAfter(beat);
        return { beat: beat.id, file, seconds, marks, before, sound, after, frames: before + sound + voice.pad + after };
      }),
    );
    const timing: TimingLock = { scene: scene.id, fps: FPS, voice, beats, frames: beats.reduce((sum, b) => sum + b.frames, 0) };
    return { timing };
  },

  check({ scene, voice }, { timing }) {
    const told = timing.beats.map(b => b.beat).join(), asked = scene.beats.map(b => b.id).join();
    return [
      ...(told === asked ? [] : [`đọc ${told}, còn cảnh có ${asked}`]),
      ...timing.beats.filter(b => b.frames !== b.before + b.sound + voice.pad + b.after || b.sound < b.seconds * FPS).map(b => `${b.beat}: sai số khung hình`),
      ...(timing.frames === timing.beats.reduce((sum, b) => sum + b.frames, 0) ? [] : ['tổng số khung hình sai']),
    ];
  },
});
