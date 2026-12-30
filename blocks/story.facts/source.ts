import type { StorySource } from '#contracts';
/**
 * The story cut after every sentence. Put together again the pieces are the story to the last space, so a cut in an
 * odd place loses nothing: it is only one more spot where a beat may end.
 */
export const sentencesOf = (text: string): string[] => text.match(/\s*\S[^]*?(?:[.!?…]["'”’»)\]]*\s+|\r?\n\s*|$)/g) ?? [];

/** The numbered story as the model reads it. An empty line is a new paragraph. */
export const numbered = (sentences: string[]): string => sentences.map((s, i) => `${i + 1}. ${s.trim().replace(/\s+/g, ' ')}${/\n/.test(s.slice(s.trimEnd().length)) ? '\n' : ''}`).join('\n').trimEnd();

/** What the reader is told of the episodes before. Nothing for a story of its own. */
export const earlier = (known: StorySource['known']): string =>
  known
    ? `\n\nĐây là một tập trong loạt phim. Các tập trước đã có hình cho những thứ sau:\n${known.map(k => `- ${k.id} (${k.kind}) ${k.name}: ${k.looks}`).join('\n')}\nTruyện có lại đúng người ấy, nơi ấy hay món ấy thì ghi vào needs với đúng mã, kind và tên trên đây, dù tập này gọi bằng tên khác: hình cũ sẽ được dùng lại. Thứ tập này không cần thì đừng ghi. Thứ khác hẳn, hoặc món cũ đã đổi hẳn hình dạng, thì đặt mã và tên mới.`
    : '';
