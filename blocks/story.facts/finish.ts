import type { Scene, StoryFacts } from '#contracts';
import type { StoryDraft } from './draft.ts';

/** Lines of the story that go along with a need, for whoever looks for its picture. */
const QUOTES = 3;

/** Turns an accepted draft into facts: numbers become the author's own words, and everything gets its id. */
export function factsFrom(sentences: string[], draft: StoryDraft): StoryFacts {
  let n = 0;
  const scenes: Scene[] = draft.scenes.map(({ title, beats }, i) => ({
    id: `S${String(i + 1).padStart(2, '0')}`,
    title,
    beats: beats.map(({ from, to, speaker, mustSee }) => {
      const id = `b${++n}`;
      return { id, quote: sentences.slice(from - 1, to).join(''), speaker, mustSee: mustSee.map((m, k) => ({ id: `${id}.m${k + 1}`, ...m, uses: [...new Set(m.uses)] })) };
    }),
  }));
  const beats = scenes.flatMap(s => s.beats);
  return {
    needs: draft.needs.map(need => ({
      ...need,
      neededFor: beats.flatMap(b => b.mustSee.filter(m => m.uses.includes(need.id)).map(m => m.id)),
      quotes: beats.filter(b => b.speaker === need.id || b.mustSee.some(m => m.uses.includes(need.id))).slice(0, QUOTES).map(b => b.quote),
    })),
    scenes,
  };
}
