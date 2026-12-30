import { defineBlock } from '#core';
import { CastAsks, KeptAssets, StoryFacts } from '#contracts';

/** BLUEPRINT 19.22. One question for the caster per need, with what a role has to act. Nothing else of the story goes along, so that mending a beat casts nobody anew. */
export default defineBlock({
  id: 'casting.asks',
  version: 4,
  kind: 'code',
  input: { story: StoryFacts, kept: KeptAssets },
  output: { asks: CastAsks },
  tools: [],

  async run({ story: { needs, scenes }, kept }) {
    const sights = scenes.flatMap(s => s.beats.flatMap(b => b.mustSee));
    const asks = needs.map(need => {
      const relevant = sights.filter(m => m.uses.includes(need.id));
      // A still picture can only be refused for what is drawn in it. What someone does or feels helps to choose, and so does
      // what is seen of several things together: the director still tells the one and puts the other together.
      const must = [...new Set(relevant.filter(m => m.level === 'must' && m.kind === 'object' && m.uses.every(id => id === need.id)).map(m => m.what))];
      const nice = [...new Set(relevant.map(m => m.what).filter(what => !must.includes(what)))];
      const purpose = need.purpose ?? relevant[0]?.what ?? need.quotes[0] ?? need.looks;
      const acts = need.kind === 'role' ? relevant.filter(m => m.kind === 'expression').map(m => m.what) : [];
      return { id: need.id, need: { ...need, purpose, must, nice }, acts, kept: kept.find(k => k.need === need.id && k.kind === need.kind)?.asset ?? null };
    });
    return { asks };
  },
});
