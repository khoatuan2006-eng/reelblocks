import type { Contract, Question } from '#core';
import type { ExamGiven, SceneVideo, Video } from '#contracts';

type Asked = Question<{ scenes: Contract<SceneVideo[]> }, { video: typeof Video }>;

/** The example scene told twice, as two scenes. */
export default async function exam({ example, astray }: ExamGiven): Promise<Asked[]> {
  const { film, approved } = await example(), [first, looks] = await Promise.all([film(), approved()]), second = { ...first, scene: 'S02' };
  return [
    {
      about: 'hai cảnh nối nhau',
      input: { scenes: [first, second] },
      mistakes: async ({ video }) => [
        ...(video.frames === 2 * first.frames ? [] : [`cần ${2 * first.frames} khung hình, nhận ${video.frames}`]),
        ...(video.scenes.map(s => `${s.scene}@${s.from}`).join() === `${first.scene}@0,S02@${first.frames}` ? [] : [`mốc cảnh sai: ${JSON.stringify(video.scenes)}`]),
        ...(await astray(video.file, [...looks, ...looks.map(l => ({ ...l, frame: l.frame + first.frames }))])),
        ...(Math.abs(video.loudness - first.loudness) <= 1 ? [] : [`tiếng đổi từ ${first.loudness} thành ${video.loudness} LUFS`]),
      ],
    },
  ];
}
