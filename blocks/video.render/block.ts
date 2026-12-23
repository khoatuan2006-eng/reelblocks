import type { Made } from '#engine';
import { defineBlock, listOf } from '#core';
import { FPS, SceneVideo, Video } from '#contracts';

/** BLUEPRINT 19.13. Joins the approved scenes, in the order given, into the film. */
export default defineBlock({
  id: 'video.render',
  version: 1,
  kind: 'code',
  input: { scenes: listOf(SceneVideo) },
  output: { video: Video },
  tools: ['film.join'],

  async run({ scenes }, { tool }) {
    const twice = scenes.map(s => s.scene).filter((id, i, all) => all.indexOf(id) !== i);
    if (!scenes.length) throw Error('Chưa có cảnh nào để ghép');
    if (twice.length) throw Error(`Cảnh bị ghép hai lần: ${twice.join(', ')}`);
    const { file, frames, loudness } = await tool<Made>('film.join', { scenes: scenes.map(s => s.file) });
    let from = 0;
    return { video: { file, frames, loudness, seconds: frames / FPS, scenes: scenes.map(({ scene, frames }) => ({ scene, frames, from: (from += frames) - frames })) } };
  },

  check({ scenes }, { video }) {
    const want = scenes.reduce((sum, s) => sum + s.frames, 0), quietest = Math.min(...scenes.map(s => s.loudness));
    return [...(video.frames === want ? [] : [`phim có ${video.frames} khung hình, các cảnh cộng lại ${want}`]), ...(video.loudness > quietest - 3 ? [] : [`tiếng bị mất khi ghép: ${video.loudness} LUFS, cảnh nhỏ tiếng nhất ${quietest}`])];
  },
});
