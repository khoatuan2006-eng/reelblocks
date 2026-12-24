import { defineBlock, listOf } from '#core';
import { CastChoice, CastingLock, StoryFacts, type AssetCard } from '#contracts';

/** BLUEPRINT 19.7. Gathers what was cast and lists every sight that must be seen but that nothing can play. */
export default defineBlock({
  id: 'casting.join',
  version: 2,
  kind: 'code',
  input: { story: StoryFacts, choices: listOf(CastChoice) },
  output: { casting: CastingLock },
  tools: [],

  async run({ story, choices }) {
    const byNeed = new Map(choices.map(c => [c.need.id, c]));
    const unanswered = story.needs.filter(n => !byNeed.has(n.id)), unknown = choices.filter(c => !story.needs.some(n => n.id === c.need.id));
    if (unanswered.length) throw Error(`chưa có câu trả lời cho: ${unanswered.map(n => n.id).join(', ')}`);
    if (unknown.length) throw Error(`truyện không cần: ${unknown.map(c => c.need.id).join(', ')}`);

    const musts = story.scenes.flatMap(s => s.beats.flatMap(b => b.mustSee.filter(m => m.level === 'must').map(m => ({ scene: s.id, ...m }))));
    const gaps = story.needs.flatMap(({ id }) => {
      const lost = byNeed.get(id)!.asset ? [] : musts.filter(m => m.uses.includes(id)).map(m => ({ mustSee: m.id, scene: m.scene, what: m.what, answer: null }));
      return lost.length ? [{ need: id, lost }] : [];
    });
    const pictured = new Set(choices.filter(c => c.need.kind === 'place' && c.asset).map(c => c.need.id));
    const nowhere = story.scenes.filter(s => !s.beats.some(b => b.mustSee.some(m => m.uses.some(id => pictured.has(id))))).map(s => s.id);
    return { casting: { choices: story.needs.map(n => byNeed.get(n.id)!), gaps, nowhere, remarks: [...faceless(story, choices, gaps), ...twice(choices), ...styles(choices)] } };
  },
});

/** Someone who only stands by leaves no gap, so nothing is asked about them. */
const faceless = ({ needs, scenes }: StoryFacts, choices: CastChoice[], gaps: CastingLock['gaps']): string[] =>
  needs.filter(n => n.kind === 'role' && !choices.find(c => c.need.id === n.id)!.asset).flatMap(n => {
    const asked = new Set(gaps.find(g => g.need === n.id)?.lost.map(l => l.scene)), there = scenes.filter(s => s.present.includes(n.id) && !asked.has(s.id)).map(s => s.id);
    return there.length ? [`${n.name} có mặt ở ${there.join(', ')} nhưng không có hình, nên các cảnh đó sẽ dựng mà không có họ`] : [];
  });

const twice = (choices: CastChoice[]): string[] =>
  [...Map.groupBy(choices.filter(c => c.asset && c.need.kind === 'role'), c => c.asset!.card.id)]
    .filter(([, same]) => same.length > 1)
    .map(([, same]) => `Cùng một nhân vật "${same[0]!.asset!.card.name}" đóng các vai: ${same.map(c => c.need.name).join(', ')}`);

function styles(choices: CastChoice[]): string[] {
  const groups = Map.groupBy(choices.flatMap(c => (c.asset ? [{ name: c.need.name, art: artOf(c.asset.card) }] : [])), c => c.art);
  if (groups.size < 2) return [];
  return [`Phong cách vẽ không giống nhau: ${[...groups].map(([art, them]) => `${art} (${them.map(t => t.name).join(', ')})`).join('; ')}`];
}

const artOf = (card: AssetCard): string => card.art.trim().toLowerCase();
