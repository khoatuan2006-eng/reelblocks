import type { Contract, Question } from '#core';
import type { Cut, ExamGiven, FrameSet, ScenePack, ScenePlan, SceneState } from '#contracts';

type Asked = Question<{ pack: typeof ScenePack; before: Contract<SceneState | null> }, { plan: typeof ScenePlan; frames: typeof FrameSet; state: typeof SceneState }>;

/**
 * What the example scene cannot do without. A staging may pass this and still be dull: only looking at the frames tells
 * (BLUEPRINT 13.2), so print them too when a new model or guide is tried.
 */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const { pack } = await example(), faces = (need: string) => pack.cast.find(c => c.need.id === need)!.asset.faces;

  const wrongIn = ({ cuts }: ScenePlan): string[] => {
    const of = (beat: string) => cuts.filter(c => c.beat === beat), shows = (c: Cut, need: string) => c.things.some(t => t.what === need);
    const wrong = pack.scene.beats.flatMap(b => {
      const needed = [...new Set(b.mustSee.filter(m => m.level === 'must').flatMap(m => m.uses))].filter(id => pack.cast.find(c => c.need.id === id)?.need.kind !== 'place');
      const places = [...new Set(b.mustSee.flatMap(m => m.uses))].filter(id => !needed.includes(id) && pack.cast.find(c => c.need.id === id)?.need.kind === 'place');
      return [...needed.filter(id => !of(b.id).some(c => shows(c, id))).map(id => `${b.id} không có ${id}`), ...places.filter(id => !of(b.id).some(c => c.place === id)).map(id => `${b.id} không ở ${id}`)];
    });
    if (!of('b3').some(c => c.things.some(t => t.what === 'but' && t.steps.some(s => (s.y ?? 0) > t.y + 40)))) wrong.push('b3: bút không rơi');
    if (!of('b4').some(c => shows(c, 'minh') && shows(c, 'lan'))) wrong.push('b4: không có cut nào thấy cả hai người');
    if (!of('b4').some(c => c.caption || c.words.some(w => w.by !== null))) wrong.push('b4: không đọc được câu hỏi của Lan');
    if (new Set(cuts.map(c => Math.round(c.camera.from.zoom * 3))).size < 3) wrong.push('mọi cut gần như cùng một cỡ cảnh');
    for (const thing of cuts.flatMap(c => c.things)) {
      const own = faces(thing.what);
      if (!own.length) continue;
      if (thing.face === null) wrong.push(`${thing.name} mất mặt`);
      else if (own.find(f => f.name === thing.face)?.set !== own[0]!.set) wrong.push(`${thing.name} đổi sang bộ mặt khác: ${thing.face}`);
    }
    return [...new Set(wrong)];
  };

  /** Lan was last seen behind the other counter, on the left. */
  const before: SceneState = { places: [{ place: 'tiem-sach', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: '站立', face: '微笑', x: 90, y: 606, size: 440, mirror: false, tilt: 0, on: null }] }] };
  const first = (plan: ScenePlan) => plan.cuts.flatMap(c => c.things).find(t => t.what === 'lan');
  return [
    { about: 'cảnh mẫu, chưa có cảnh trước', input: { pack, before: null }, mistakes: ({ plan }) => wrongIn(plan) },
    { about: 'cảnh mẫu, Lan đang đứng sau quầy trái', input: { pack, before }, mistakes: ({ plan }) => [...wrongIn(plan), ...(Math.abs((first(plan)?.x ?? 999) - 90) < 150 ? [] : [`Lan phải bắt đầu sau quầy trái, nhận x ${first(plan)?.x}`])] },
  ];
}
