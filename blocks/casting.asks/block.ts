import { defineBlock } from '#core';
import { CastAsks, StoryFacts } from '#contracts';

/** BLUEPRINT 19.22. One question for the caster per need, with what a role has to act. Nothing else of the story goes along, so that mending a beat casts nobody anew. */
export default defineBlock({
  id: 'casting.asks',
  version: 1,
  kind: 'code',
  input: { story: StoryFacts },
  output: { asks: CastAsks },
  tools: [],

  async run({ story: { needs, scenes } }) {
    const acted = scenes.flatMap(s => s.beats.flatMap(b => b.mustSee.filter(m => m.kind === 'expression')));
    return { asks: needs.map(need => ({ id: need.id, need, acts: need.kind === 'role' ? acted.filter(m => m.uses.includes(need.id)).map(m => m.what) : [] })) };
  },
});
