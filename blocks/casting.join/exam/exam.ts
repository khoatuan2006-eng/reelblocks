import type { AssetNeed, CastChoice, CastingLock, StoryFacts } from '#contracts';
import type { Contract, Question } from '#core';

const need = (id: string, kind: AssetNeed['kind'], usedBy: string | null = null): AssetNeed => ({ id, kind, name: id, looks: id, usedBy, neededFor: [], quotes: [] });
const sight = (id: string, what: string, uses: string[], level: 'must' | 'nice' = 'must') => ({ id, kind: 'action' as const, what, uses, level });
const missing = (n: AssetNeed): CastChoice => ({ need: n, asset: null, why: 'kho không có', passed: [] });

/** The casting of an old episode went on without the sword that two of its scenes are about (BLUEPRINT 13.1). */
const story: StoryFacts = {
  needs: [need('kisame', 'role'), need('naruto', 'role'), need('samehada', 'prop', 'kisame'), need('kunai', 'prop', 'naruto')],
  scenes: [
    { id: 'S03', title: 'Rút đao', beats: [{ id: 'b11', quote: 'Lời kể một.', speaker: null, mustSee: [sight('b11.m1', 'Samehada trong tay Kisame', ['samehada', 'kisame']), sight('b11.m3', 'Kisame khinh thường', ['kisame'], 'nice')] }] },
    { id: 'S04', title: 'Va chạm', beats: [{ id: 'b15', quote: 'Lời kể hai.', speaker: null, mustSee: [sight('b15.m1', 'Samehada và kunai va vào nhau', ['samehada', 'kunai'])] }] },
  ],
};

export default function exam(): Question<{ story: typeof StoryFacts; choices: Contract<CastChoice[]> }, { casting: typeof CastingLock }>[] {
  return [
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
