/**
 * The story cut after every sentence. Put together again the pieces are the story to the last space, so a cut in an
 * odd place loses nothing: it is only one more spot where a beat may end.
 */
export const sentencesOf = (text: string): string[] => text.match(/\s*\S[^]*?(?:[.!?…]["'”’»)\]]*\s+|\r?\n\s*|$)/g) ?? [];

/** The numbered story as the model reads it. An empty line is a new paragraph. */
export const numbered = (sentences: string[]): string => sentences.map((s, i) => `${i + 1}. ${s.trim().replace(/\s+/g, ' ')}${/\n/.test(s.slice(s.trimEnd().length)) ? '\n' : ''}`).join('\n').trimEnd();
