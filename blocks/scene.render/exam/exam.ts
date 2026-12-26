import type { Question } from '#core';
import type { ExamGiven, ScenePack, ScenePlan, SceneVideo } from '#contracts';

type Asked = Question<{ pack: typeof ScenePack; plan: typeof ScenePlan }, { video: typeof SceneVideo }>;

/** The example scene with all its sounds, and a part of it with nothing but the voice. */
export default async function exam({ example, astray }: ExamGiven): Promise<Asked[]> {
  const { pack, plan, approved } = await example(), looks = await approved(), whole = plan.cuts.reduce((sum, c) => sum + c.frames, 0);
  const only = 'b1', beat = pack.timing.beats.find(b => b.beat === only)!;
  const part: ScenePack = { ...pack, scene: { ...pack.scene, beats: pack.scene.beats.filter(b => b.id === only) }, timing: { ...pack.timing, beats: [beat], frames: beat.frames } };
  const heard = (video: SceneVideo, frames: number, about: string): string[] => [
    ...(video.frames === frames ? [] : [`${about}: cần ${frames} khung hình, nhận ${video.frames}`]),
    // Online players turn everything to about -14.
    ...(Math.abs(video.loudness + 15) <= 2 ? [] : [`${about}: ${video.loudness} LUFS, cần gần -15`]),
  ];
  return [
    { about: 'cả cảnh, đủ nhạc và tiếng động', input: { pack, plan }, mistakes: async ({ video }) => [...heard(video, whole, 'cả cảnh'), ...(await astray(video.file, looks))] },
    { about: 'một nhịp, chỉ có lời đọc', input: { pack: part, plan: { ...plan, music: [], cuts: plan.cuts.filter(c => c.beat === only).map(c => ({ ...c, sounds: [] })) } }, mistakes: async ({ video }) => [...heard(video, beat.frames, 'một nhịp'), ...(await astray(video.file, looks.filter(l => l.cut.startsWith(`${only}.`))))] },
  ];
}
