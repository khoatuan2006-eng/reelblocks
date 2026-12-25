import { CastingLock, StoryFacts } from '#contracts';

type Rule = (before: any, after: any) => string[];

/**
 * What the user may change right at the gate, by type. An edited version did not pass the block that made the first
 * one, so what that block guaranteed is checked here again. Other types can only be approved or sent back.
 */
const rules: Record<string, Rule> = {
  /** Everything but the author's words. */
  [StoryFacts.type](before: StoryFacts, after: StoryFacts) {
    const words = (s: StoryFacts) => s.scenes.flatMap(c => c.beats.map(b => b.quote));
    const needs = new Map(after.needs.map(n => [n.id, n])), beats = after.scenes.flatMap(s => s.beats), sights = beats.flatMap(b => b.mustSee);
    const isRole = (id: string | null) => id === null || needs.get(id)?.kind === 'role';
    return [
      ...(same(words(before), words(after)) ? [] : ['không được đổi lời truyện, kể cả thứ tự']),
      ...repeated('cảnh', after.scenes.map(s => s.id)),
      ...repeated('beat', beats.map(b => b.id)),
      ...repeated('điều phải thấy', sights.map(m => m.id)),
      ...repeated('nhu cầu', after.needs.map(n => n.id)),
      ...beats.filter(b => !isRole(b.speaker)).map(b => `${b.id}: người nói "${b.speaker}" không phải một vai`),
      ...after.needs.filter(n => !isRole(n.usedBy)).map(n => `${n.id}: "${n.usedBy}" không phải một vai`),
      ...sights.flatMap(m => m.uses.filter(u => !needs.has(u)).map(u => `${m.id}: chưa có nhu cầu "${u}"`)),
      ...after.scenes.flatMap(s => s.present.filter(id => !isRole(id)).map(id => `${s.id}: "${id}" không phải một vai nên không ghi là có mặt được`)),
      ...after.scenes.flatMap(s => s.context.people.filter(p => !isRole(p.who)).map(p => `${s.id}: bối cảnh nói về "${p.who}", không phải một vai`)),
      // The director is told who is there. Someone who speaks or acts and is not there would be both.
      ...after.scenes.flatMap(s => [...new Set(s.beats.flatMap(b => [...(b.speaker ? [b.speaker] : []), ...b.mustSee.flatMap(m => m.uses)]))]
        .filter(id => needs.get(id)?.kind === 'role' && !s.present.includes(id))
        .map(id => `${s.id}: ${needs.get(id)!.name} nói hoặc làm gì đó trong cảnh nên phải được ghi là có mặt`)),
      // scene.pack cannot build such a scene, and would only say so after the casting was paid for.
      ...after.scenes.filter(s => !s.beats.some(b => b.mustSee.some(m => m.uses.some(u => needs.get(u)?.kind === 'place')))).map(s => `${s.id}: phải còn ít nhất một nơi chốn trong các điều phải thấy`),
    ];
  },

  /** Only the answers about what is missing. Another actor is asked for by sending the casting back. */
  [CastingLock.type](before: CastingLock, after: CastingLock) {
    const unanswered = (c: CastingLock) => ({ ...c, gaps: c.gaps.map(g => ({ ...g, lost: g.lost.map(l => ({ ...l, answer: null })) })) });
    return same(unanswered(before), unanswered(after)) ? [] : ['ở đây chỉ trả lời được các chỗ còn thiếu. Muốn đổi diễn viên thì trả lại kèm góp ý'];
  },
};

export function edits(type: string, before: unknown, after: unknown): string[] {
  if (same(before, after)) return [];
  return rules[type]?.(before, after) ?? [`${type} không sửa ngay tại cổng được, hãy trả lại kèm góp ý`];
}

/** What no approval can make work, changed or not: the film would only stop later, where nothing is left to answer. */
export function stuck(type: string, item: unknown): string[] {
  if (type !== CastingLock.type) return [];
  const { nowhere } = item as CastingLock;
  return nowhere.length ? [`${nowhere.join(', ')} chưa có nơi chốn nào có hình nên không dựng được. Hãy trả lại cho phần chọn tài nguyên, ghi rõ nơi nào thay được`] : [];
}

/** Both sides went through the same schema, so their keys stand in the same order. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const repeated = (what: string, ids: string[]): string[] => {
  const twice = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  return twice.length ? [`${what} trùng mã: ${twice.join(', ')}`] : [];
};
