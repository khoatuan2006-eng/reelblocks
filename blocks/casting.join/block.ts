import { defineBlock, listOf } from '#core';
import { AddedAssets, CastChoice, CastingLock, StoryFacts, type AssetCard } from '#contracts';

/** BLUEPRINT 19.7. Gathers what was cast and lists every sight that must be seen but that nothing can play. */
export default defineBlock({
  id: 'casting.join',
  version: 7,
  kind: 'code',
  input: { story: StoryFacts, choices: listOf(CastChoice), added: AddedAssets },
  output: { casting: CastingLock },
  tools: [],

  async run({ story, choices: cast, added }) {
    const own = new Map(added.map(a => [a.need, a.asset]));
    const choices = cast.map(c => (own.has(c.need.id) ? { ...c, asset: own.get(c.need.id)!, why: 'Bạn đã thêm ảnh này.', mend: null, before: null } : c));
    const byNeed = new Map(choices.map(c => [c.need.id, c]));
    const unanswered = story.needs.filter(n => !byNeed.has(n.id)), unknown = choices.filter(c => !story.needs.some(n => n.id === c.need.id));
    if (unanswered.length) throw Error(`chưa có câu trả lời cho: ${unanswered.map(n => n.id).join(', ')}`);
    if (unknown.length) throw Error(`truyện không cần: ${unknown.map(c => c.need.id).join(', ')}`);

    const musts = story.scenes.flatMap(s => s.beats.flatMap(b => b.mustSee.filter(m => m.level === 'must').map(m => ({ scene: s.id, ...m }))));
    const gaps = story.needs.flatMap(({ id }) => {
      const lost = byNeed.get(id)!.asset ? [] : musts.filter(m => m.uses.includes(id)).map(m => ({ mustSee: m.id, scene: m.scene, what: m.what }));
      return lost.length ? [{ need: id, lost }] : [];
    });
    const pictured = new Set(choices.filter(c => c.need.kind === 'place' && c.asset).map(c => c.need.id));
    const nowhere = story.scenes.filter(s => !s.beats.some(b => b.mustSee.some(m => m.uses.some(id => pictured.has(id))))).map(s => s.id);
    return { casting: { choices: story.needs.map(n => byNeed.get(n.id)!), gaps, nowhere, remarks: [...faceless(story, choices, gaps), ...stiff(story, choices), ...twice(choices), ...styles(choices)] } };
  },
});

/** Someone who only stands by leaves no gap, so it is remarked on. */
const faceless = ({ needs, scenes }: StoryFacts, choices: CastChoice[], gaps: CastingLock['gaps']): string[] =>
  needs.filter(n => n.kind === 'role' && !choices.find(c => c.need.id === n.id)!.asset).flatMap(n => {
    const asked = new Set(gaps.find(g => g.need === n.id)?.lost.map(l => l.scene)), there = scenes.filter(s => s.present.includes(n.id) && !asked.has(s.id)).map(s => s.id);
    return there.length ? [`${n.name} có mặt ở ${there.join(', ')} nhưng không có hình, nên các cảnh đó sẽ dựng mà không có họ`] : [];
  });

/** Known from the start, before a scene is staged in vain. */
const stiff = ({ needs, scenes }: StoryFacts, choices: CastChoice[]): string[] =>
  needs.filter(n => n.kind === 'role' && choices.find(c => c.need.id === n.id)!.asset?.faces.length === 0).flatMap(n => {
    const acts = scenes.flatMap(s => s.beats.flatMap(b => b.mustSee.filter(m => m.kind === 'expression' && m.level === 'must' && m.uses.includes(n.id)).map(m => m.what)));
    return acts.length ? [`${n.name} chỉ có nét mặt vẽ sẵn trong tranh, không đổi được, mà truyện cần: ${acts.join('; ')}. Phim kể những chỗ đó bằng dáng và cử chỉ`] : [];
  });

const twice = (choices: CastChoice[]): string[] =>
  [...Map.groupBy(choices.filter(c => c.asset && c.need.kind === 'role'), c => c.asset!.card.id)]
    .filter(([, same]) => same.length > 1)
    .map(([, same]) => `Cùng một nhân vật "${same[0]!.asset!.card.name}" đóng các vai: ${same.map(c => c.need.name).join(', ')}`);

function styles(choices: CastChoice[]): string[] {
  const groups = Map.groupBy(choices.flatMap(c => (c.asset && !c.asset.card.id.startsWith('own_') ? [{ name: c.need.name, art: artOf(c.asset.card) }] : [])), c => c.art);
  if (groups.size < 2) return [];
  return [`Phong cách vẽ không giống nhau: ${[...groups].map(([art, them]) => `${art} (${them.map(t => t.name).join(', ')})`).join('; ')}`];
}

const artOf = (card: AssetCard): string => card.art.trim().toLowerCase();
