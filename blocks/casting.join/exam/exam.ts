import type { AssetNeed, CastChoice, CastingLock, ExamGiven, StoryFacts } from '#contracts';
import type { Contract, Question } from '#core';

const need = (id: string, kind: AssetNeed['kind'], usedBy: string | null = null): AssetNeed => ({ id, kind, name: id, looks: id, usedBy, neededFor: [], quotes: [] });
const sight = (id: string, what: string, uses: string[], level: 'must' | 'nice' = 'must') => ({ id, kind: 'action' as const, what, uses, level });
const place = (id: string): AssetNeed => need(id, 'place');
const missing = (n: AssetNeed): CastChoice => ({ need: n, asset: null, why: 'kho không có', mend: null, before: null, passed: [] });

/** The casting of an old episode went on without the sword that two of its scenes are about (BLUEPRINT 13.1). */
const context = { story: 'Kisame chặn đường.', mood: 'căng thẳng', people: [] };
const story: StoryFacts = {
  needs: [need('kisame', 'role'), need('naruto', 'role'), need('sakura', 'role'), place('rung'), place('cau'), need('samehada', 'prop', 'kisame'), need('kunai', 'prop', 'naruto')],
  scenes: [
    { id: 'S03', title: 'Rút đao', context, present: ['kisame'], beats: [{ id: 'b11', quote: 'Lời kể một.', speaker: null, mustSee: [sight('b11.m1', 'Samehada trong tay Kisame', ['samehada', 'kisame', 'rung']), sight('b11.m3', 'Kisame khinh thường', ['kisame'], 'nice')] }] },
    { id: 'S04', title: 'Va chạm', context, present: ['kisame', 'naruto', 'sakura'], beats: [{ id: 'b15', quote: 'Lời kể hai.', speaker: null, mustSee: [sight('b15.m1', 'Samehada và kunai va vào nhau', ['samehada', 'kunai', 'cau'])] }] },
  ],
};

/** The example lends real pictures, so that something can be there. */
export default async function exam({ example }: ExamGiven): Promise<Question<{ story: typeof StoryFacts; choices: Contract<CastChoice[]> }, { casting: typeof CastingLock }>[]> {
  const { choices } = (await example()).casting, lent = (kind: AssetNeed['kind']) => choices.find(c => c.need.kind === kind)!.asset;
  const having = (...ids: string[]) => story.needs.map(n => (ids.includes(n.id) ? { ...missing(n), asset: lent(n.kind) } : missing(n)));
  const same = (what: string, got: unknown, want: unknown): string[] => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: cần ${JSON.stringify(want)}, nhận ${JSON.stringify(got)}`]);
  const acts: StoryFacts = { ...story, scenes: story.scenes.map(s => ({ ...s, beats: s.beats.map(b => ({ ...b, mustSee: [...b.mustSee, { ...sight(`${b.id}.m9`, 'Kisame sững sờ', ['kisame']), kind: 'expression' as const }] })) })) };
  const stiff = having('kisame', 'rung', 'cau').map(c => (c.asset ? { ...c, asset: { ...c.asset, faces: [] } } : c));
  return [
    { about: 'vai phải diễn mà mặt vẽ liền', input: { story: acts, choices: stiff }, mistakes: ({ casting }) => (casting.remarks.some(r => /^kisame chỉ có nét mặt vẽ sẵn.*sững sờ/.test(r)) ? [] : [`không báo trước: ${casting.remarks.join(' | ')}`]) },
    { about: 'cảnh không có nơi chốn nào có hình', input: { story, choices: having('kisame', 'naruto', 'rung') }, mistakes: ({ casting }) => same('không dựng được', casting.nowhere, ['S04']) },
    { about: 'người chỉ có mặt mà không có hình', input: { story, choices: having('kisame', 'naruto', 'rung', 'cau') }, mistakes: ({ casting }) => [...same('không dựng được', casting.nowhere, []), ...(casting.remarks.some(r => /^sakura có mặt ở S04 /.test(r)) ? [] : [`không báo sakura thiếu hình: ${casting.remarks.join(' | ')}`])] },
    {
      about: 'thiếu Samehada ở hai cảnh, kunai ở một cảnh',
      input: { story, choices: story.needs.map(missing) },
      mistakes({ casting }) {
        const scenes = (id: string) => casting.gaps.find(g => g.need === id)?.lost.map(l => l.scene).join() ?? 'không báo';
        return [['samehada', 'S03,S04'], ['kunai', 'S04'], ['kisame', 'S03'], ['naruto', 'không báo']].filter(([id, want]) => scenes(id!) !== want).map(([id, want]) => `${id}: cần ${want}, nhận ${scenes(id!)}`);
      },
    },
  ];
}
