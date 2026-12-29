import type { BeatFilm, BeatFilmJob, Made, SceneFilmJob } from '#engine';
import { defineBlock } from '#core';
import { ScenePack, ScenePlan, SceneVideo } from '#contracts';

/** Quieter than this and nobody hears it. */
const HEARD = -40;

/** BLUEPRINT 19.12. Draws one scene beat by beat, then lays its sound under it. Only beats whose pictures changed are drawn again. */
export default defineBlock({
  id: 'scene.render',
  version: 2,
  kind: 'code',
  input: { pack: ScenePack, plan: ScenePlan },
  output: { video: SceneVideo },
  tools: ['film.beat', 'film.scene'],

  async run({ pack: { scene, timing, cast }, plan }, { tool }) {
    if (plan.scene !== scene.id) throw Error(`Bản dựng là của ${plan.scene}, còn gói là của ${scene.id}`);
    const planned = scene.beats.map(b => [b.id, plan.cuts.filter(c => c.beat === b.id).reduce((sum, c) => sum + c.frames, 0)] as const);
    const off = planned.filter(([beat, frames]) => frames !== timing.beats.find(t => t.beat === beat)?.frames);
    if (off.length) throw Error(`${scene.id}: hình không dài bằng lời đọc ở ${off.map(([beat]) => beat).join(', ')}`);
    if ([...new Set(plan.cuts.map(c => c.beat))].join() !== scene.beats.map(b => b.id).join()) throw Error(`${scene.id}: các cut không theo thứ tự đoạn của truyện`);
    const film = { cuts: plan.cuts, marks: plan.marks, timing, cast: Object.fromEntries(cast.map(c => [c.need.id, c.asset])) }, clips: string[] = [];
    // One after another: each of them already keeps the whole machine busy.
    for (const { id: beat } of scene.beats) clips.push((await tool<BeatFilm>('film.beat', { film, beat, beats: scene.beats } satisfies BeatFilmJob)).file);
    const made = await tool<Made>('film.scene', { clips, plan, timing } satisfies SceneFilmJob);
    return { video: { scene: scene.id, ...made } };
  },

  check({ pack }, { video }) {
    return [...(video.frames === pack.timing.frames ? [] : [`video có ${video.frames} khung hình, cần ${pack.timing.frames}`]), ...(video.loudness > HEARD ? [] : [`video không có tiếng (${video.loudness} LUFS)`])];
  },
});
