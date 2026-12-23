import type { Contract, Question } from '#core';
import type { ExamGiven, SceneVideo, Video } from '#contracts';

type Asked = Question<{ scenes: Contract<SceneVideo[]> }, { video: typeof Video }>;

/** The example scene told twice, as two scenes. */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const first = await (await example()).film(), second = { ...first, scene: 'S02' };
  return [
    {
      about: 'hai cảnh nối nhau',
      input: { scenes: [first, second] },
      mistakes: ({ video }) => [
        ...(video.frames === 2 * first.frames ? [] : [`cần ${2 * first.frames} khung hình, nhận ${video.frames}`]),
        ...(video.scenes.map(s => `${s.scene}@${s.from}`).join() === `${first.scene}@0,S02@${first.frames}` ? [] : [`mốc cảnh sai: ${JSON.stringify(video.scenes)}`]),
        ...(Math.abs(video.loudness - first.loudness) <= 1 ? [] : [`tiếng đổi từ ${first.loudness} thành ${video.loudness} LUFS`]),
      ],
    },
  ];
}
