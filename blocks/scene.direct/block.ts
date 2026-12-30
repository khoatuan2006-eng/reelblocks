import { z } from 'zod';
import { defineBlock, maybe, type Part } from '#core';
import { FPS, FrameSet, phrasesOf, ScenePack, ScenePlan, SceneState, secondOf } from '#contracts';
import { framesOf, knownMarks, looksOf, openBench, planOf, soundsOf } from './bench.ts';
import { compiled, CutSketch, numbered, numberOfMark, Sketch, stagesAt, standing } from '#sketch';
import { role } from './role.ts';
import { wrongIn } from './rules.ts';

/** BLUEPRINT 19.10. Stages one scene by looking at what it stages. */
export default defineBlock({
  id: 'scene.direct',
  version: 14,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { pack: ScenePack, before: maybe(SceneState) },
  startsFrom: ['before'],
  output: { plan: ScenePlan, frames: FrameSet, state: SceneState },
  tools: ['frames.draw', 'frames.seen', 'cast.sheet', 'cast.spots', 'cast.grips', 'hands.mark', 'sounds.list', 'sounds.take'],
  budget: { calls: 40, usd: 1.2, minutes: 20 },
  role,
  draft: Sketch.extend({ cuts: z.array(CutSketch).min(1, 'chưa có cut nào'), cast: z.record(z.string(), z.string()).default({}) }),
  bench: openBench,

  brief: ({ pack, before }) => [...story(pack), ...cast(pack), ...past(pack, before)],

  async check({ pack }, draft, desk) {
    return wrongIn(draft, pack, await soundsOf(desk));
  },

  owed: (_input, _draft, { calls }) => (looksOf(calls).changed ? ['Bạn đã sửa mà chưa nhìn lại cả cảnh. Gọi plan.overview, xem kỹ ảnh trả về, rồi mới nộp.'] : []),

  async finish({ pack, before }, sketch, desk) {
    const { marks, music } = sketch, drawn = { cuts: compiled(sketch, pack).cuts, marks }, scene = pack.scene.id;
    const last = new Map(stagesAt(sketch, pack, pack.timing.frames - 1).map(({ place, things }) => [place, { place, scene, things: standing({ things }) }]));
    return { plan: await planOf(desk, { ...drawn, music }, pack), frames: await framesOf(desk, drawn, pack), state: { marks: [...(before?.marks ?? []).filter(m => !marks.some(n => n.what === m.what && n.picture === m.picture && n.spot === m.spot)), ...marks], places: [...(before?.places ?? []).filter(p => !last.has(p.place)), ...last.values()] } };
  },
});

function story({ scene, timing, cast, absent }: ScenePack): Part[] {
  const nameOf = (id: string) => cast.find(c => c.need.id === id)?.need.name ?? absent.find(a => a.need === id)?.name ?? id;
  const { context } = scene, inside = context.people.map(p => `- ${nameOf(p.who)}: ${p.inside}`);
  const beats = scene.beats.map(b => {
    const read = timing.beats.find(t => t.beat === b.id)!;
    const heard = phrasesOf(b.quote).map(({ text, letter }) => `${(read.before / FPS + secondOf(read, b.quote, letter)).toFixed(1)} ${text}`);
    const sights = b.mustSee.map(m => `- ${m.level === 'must' ? 'phải thấy' : 'nên thấy'} (${{ object: 'vật', action: 'hành động', expression: 'biểu cảm' }[m.kind]}): ${m.what}${m.uses.length ? ` [${m.uses.join(', ')}]` : ''}`);
    return `${b.id} · dài ${(read.frames / FPS).toFixed(1)} giây · ${b.speaker ? `${nameOf(b.speaker)} nói` : 'người dẫn đọc'}:\n"${b.quote.trim()}"\nMốc đọc, giây tính từ đầu beat: ${heard.join(' | ')}\n${sights.join('\n')}`;
  });
  return [{ text: [`Cảnh ${scene.id}: ${scene.title}`, `Chuyện tới lúc này: ${context.story}\nKhông khí: ${context.mood}${inside.length ? `\nTrong lòng từng người:\n${inside.join('\n')}` : ''}`, `Có mặt: ${scene.present.map(nameOf).join(', ') || 'không có ai'}`, ...beats, ...(absent.length ? [`Kho không có tranh cho: ${absent.map(a => a.name).join(', ')}. Đừng lấy thứ khác thay vào.`] : [])].join('\n\n') }];
}

function cast({ cast }: ScenePack): Part[] {
  const kinds = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' };
  return cast.flatMap(({ need, asset }): Part[] => {
    const sets = Map.groupBy(asset.faces.map((f, i) => ({ set: f.set, number: i + 1 })), f => f.set), some = asset.pictures.length;
    const spread = (numbers: number[]) => (numbers.length === 1 ? `chỉ có số ${numbers[0]}` : numbers.at(-1)! - numbers[0]! === numbers.length - 1 ? `số ${numbers[0]}–${numbers.at(-1)}` : `số ${numbers.join(', ')}`);
    const text = [
      `${need.id} · ${kinds[need.kind]}: ${need.name}. ${asset.card.looks}`,
      `${need.kind === 'role' ? 'Dáng' : 'Hình'}: ${some === 1 ? 'chỉ có số 1' : `số 1–${some}`}`,
      ...[...sets.values()].map((faces, i) => `Mặt${sets.size > 1 ? `, bộ ${i + 1}` : ''}: ${spread(faces.map(f => f.number))}`),
      ...(need.kind === 'role' && !asset.faces.length ? ['Mặt đã vẽ liền vào dáng: để face là null.'] : []),
    ].join('\n');
    return [{ text }, { picture: asset.card.seen[0]!.picture }];
  });
}

function past(pack: ScenePack, before: SceneState | null): Part[] {
  const { cast } = pack, spots = Map.groupBy(knownMarks(pack, before), m => `${m.what} hình số ${numberOfMark(m, cast)}`);
  const known = (before?.places ?? []).filter(p => cast.some(c => c.need.id === p.place));
  const marked = [...spots].map(([where, all]) => `- ${where}: ${all.map(m => m.spot).join(', ')}`);
  const things = (some: typeof known[number]['things']) => some.map(t => JSON.stringify(numbered(t, cast, t.what))).join('\n');
  // S00 is how the episode before this one ended. Time may have passed since, and whoever is not in this scene has gone.
  const told = known.map(p => p.scene === 'S00'
    ? `Bố trí cuối tập trước ở ${p.place}. Chuyện đi tiếp ngay từ đó thì mở đầu đúng như vậy: ai ở bên nào, cầm gì, quay mặt về đâu. Đã sang lúc khác thì xếp theo chuyện:\n${things(p.things.filter(t => cast.some(c => c.need.id === t.what)))}`
    : `Bố trí cuối ở ${p.place} (cảnh ${p.scene}), hãy bắt đầu từ đây:\n${things(p.things)}`);
  return [...told.map(text => ({ text })), ...(marked.length ? [{ text: `Chỗ gắn đã đánh dấu sẵn, dùng luôn được, không cần đánh dấu lại:\n${marked.join('\n')}` }] : [])];
}
