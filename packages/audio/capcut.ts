import { fileURLToPath } from 'node:url';
import { answerOf } from './script.ts';
import { Unspeakable, type Service, type Speech } from './voice.ts';

const SCRIPT = fileURLToPath(new URL('./capcut_speak.py', import.meta.url));

/** What CapCut calls each voice we use. */
const VOICES: Record<string, [voice: string, resource: string]> = {
  mai: ['BV562_streaming', '7483736254694035984'],
  'nam-tram': ['multi_male_felipe_uranus_bigtts', '7637456729696996628'],
  'alex-dai-de': ['BV560_streaming', '7483736167565758992'],
  'review-phim-4': ['multi_female_stokie_uranus_bigtts', '7637456729696996628'],
};

/** How many words of the text may be passed over to find the one that was heard. */
const AHEAD = 3;

/**
 * CapCut tells what it said, not what was written: small letters, pauses among the words, numbers spelled out. Gives the
 * words as they stand in the text. What is not found there is left out, but the first sound always marks the start.
 */
export function inTheText(text: string, heard: NonNullable<Speech['words']>): NonNullable<Speech['words']> {
  const written = text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  let next = 0;
  return heard.flatMap(([word, second], i): [string, number][] => {
    const at = written.slice(next, next + AHEAD).findIndex(w => w.toLowerCase() === word.toLowerCase());
    if (at < 0) return i ? [] : [['', second]];
    next += at + 1;
    return [[written[next - 1]!, second]];
  });
}

/** CapCut's reading voices, for example "mai". Free, needs the network, and no official door: it may close any day. */
export const capcut = (python = 'python'): Service => async (text, speaker) => {
  const known = VOICES[speaker];
  if (!known) throw new Unspeakable(`CapCut không có giọng ${speaker}. Có: ${Object.keys(VOICES).join(', ')}`);
  const { sound, words = [] } = await answerOf(python, SCRIPT, { text, voice: known[0], resource: known[1] });
  return { sound, words: inTheText(text, words) };
};
