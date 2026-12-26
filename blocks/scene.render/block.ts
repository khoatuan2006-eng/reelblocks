import type { Made, SceneFilmJob } from '#engine';
import { defineBlock } from '#core';
import { ScenePack, ScenePlan, SceneVideo } from '#contracts';

/** Quieter than this and nobody hears it. */
const HEARD = -40;

/** BLUEPRINT 19.12. Draws one scene with its sound. A scene is drawn again only when its own plan, words or cast change. */
export default defineBlock({
  id: 'scene.render',
  version: 1,
  kind: 'code',
  input: { pack: ScenePack, plan: ScenePlan },
  output: { video: SceneVideo },
  tools: ['film.scene'],

  async run({ pack: { scene, timing, cast }, plan }, { tool }) {
    if (plan.scene !== scene.id) throw Error(`Bản dựng là của ${plan.scene}, còn gói là của ${scene.id}`);
    const planned = scene.beats.map(b => [b.id, plan.cuts.filter(c => c.beat === b.id).reduce((sum, c) => sum + c.frames, 0)] as const);
    const off = planned.filter(([beat, frames]) => frames !== timing.beats.find(t => t.beat === beat)?.frames);
    if (off.length) throw Error(`${scene.id}: hình không dài bằng lời đọc ở ${off.map(([beat]) => beat).join(', ')}`);
    const made = await tool<Made>('film.scene', { plan, timing, beats: scene.beats, cast: Object.fromEntries(cast.map(c => [c.need.id, c.asset])) } satisfies SceneFilmJob);
    return { video: { scene: scene.id, ...made } };
  },

  check({ pack }, { video }) {
    return [...(video.frames === pack.timing.frames ? [] : [`video có ${video.frames} khung hình, cần ${pack.timing.frames}`]), ...(video.loudness > HEARD ? [] : [`video không có tiếng (${video.loudness} LUFS)`])];
  },
});
