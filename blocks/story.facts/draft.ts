import { z } from 'zod';
import { NeedId } from '#contracts';

const Text = z.string().trim().min(1);
const Sentence = z.number().int().min(1);

/** What the model writes: numbers instead of the author's words, and no ids of its own for scenes, beats and sights. */
export const StoryDraft = z.object({
  needs: z.array(
    z.object({
      id: NeedId.describe('Mã ngắn, chữ thường không dấu, nối bằng gạch ngang: "truong-lao"'),
      kind: z.enum(['role', 'place', 'prop']),
      name: Text,
      purpose: Text.describe('Mục đích trong phim. Cần dùng hình để làm gì, tương tác với ai hoặc vật nào.').optional(),
      looks: Text.describe('Điều nhìn thấy được, để người khác tìm tranh'),
      usedBy: NeedId.nullable().describe('Mã vai mang hoặc mặc món này. Không thuộc về ai thì null'),
    }),
  ),
  scenes: z
    .array(
      z.object({
        title: Text,
        context: z.object({
          story: Text.describe('Chuyện đã xảy ra tới lúc này và cảnh này kể điều gì, một đến ba câu'),
          mood: Text.describe('Không khí của cảnh, vài chữ'),
          people: z.array(z.object({ who: NeedId, inside: Text.describe('Là gì của những người kia, đang muốn gì, cảm thấy gì, đổi ở chỗ nào') })).describe('Mỗi vai có mặt đúng một mục'),
        }),
        present: z.array(NeedId).describe('Mã của mọi vai đang ở nơi này trong cảnh này, kể cả người chỉ đứng đó, chỉ nghe, hay vừa được gọi và ở trong tầm mắt'),
        beats: z
          .array(
            z.object({
              from: Sentence.describe('Số của câu đầu'),
              to: Sentence.describe('Số của câu cuối, tính cả câu đó'),
              speaker: NeedId.nullable().describe('Mã vai đang nói. Lời kể thì null'),
              mustSee: z
                .array(
                  z.object({
                    kind: z.enum(['object', 'action', 'expression']),
                    what: Text,
                    uses: z.array(NeedId).describe('Mã của mọi vai, nơi chốn, đồ vật có trong điều này'),
                    level: z.enum(['must', 'nice']),
                  }),
                )
                .min(1)
                .max(4),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export type StoryDraft = z.infer<typeof StoryDraft>;
export type DraftNeed = StoryDraft['needs'][number];
export type DraftScene = StoryDraft['scenes'][number];
