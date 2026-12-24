import { z } from 'zod';
import { defineBlock, maybe, type Part } from '#core';
import { CutDraft, FPS, FrameSet, MusicDraft, phrasesOf, ScenePack, ScenePlan, SceneState, secondOf } from '#contracts';
import { framesOf, openBench, planOf, soundsOf } from './bench.ts';
import { role } from './role.ts';
import { inOrder, standing, wrongOverall } from './rules.ts';

/** BLUEPRINT 19.10. Stages one scene by looking at what it stages. */
export default defineBlock({
  id: 'scene.direct',
  version: 3,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { pack: ScenePack, before: maybe(SceneState) },
  output: { plan: ScenePlan, frames: FrameSet, state: SceneState },
  tools: ['frames.draw', 'frames.seen', 'cast.sheet', 'sounds.list', 'sounds.take'],
  budget: { calls: 40, usd: 1.2, minutes: 20 },
  role,
  draft: z.object({ cuts: z.array(CutDraft).min(1, 'chưa có cut nào'), music: MusicDraft }),
  bench: openBench,

  brief: ({ pack, before }) => [...story(pack), ...cast(pack), ...past(pack, before)],

  async check({ pack }, draft, desk) {
    return wrongOverall(draft, pack, await soundsOf(desk));
  },

  async finish({ pack, before }, { cuts: drafts, music }, desk) {
    const scene = pack.scene.id;
    const last = new Map([...drafts].sort(inOrder).map(c => [c.place, { place: c.place, scene, things: standing(c) }]));
    return { plan: await planOf(desk, { cuts: drafts, music }, pack), frames: await framesOf(desk, drafts, pack), state: { places: [...(before?.places ?? []).filter(p => !last.has(p.place)), ...last.values()] } };
  },
});

function story({ scene, timing, cast, absent }: ScenePack): Part[] {
  const nameOf = (id: string) => cast.find(c => c.need.id === id)?.need.name ?? id;
  const beats = scene.beats.map(b => {
    const read = timing.beats.find(t => t.beat === b.id)!;
    const heard = phrasesOf(b.quote).map(({ text, letter }) => `${(read.before / FPS + secondOf(read, b.quote, letter)).toFixed(1)} ${text}`);
    const sights = b.mustSee.map(m => `- ${m.level === 'must' ? 'phải thấy' : 'nên thấy'} (${{ object: 'vật', action: 'hành động', expression: 'biểu cảm' }[m.kind]}): ${m.what}${m.uses.length ? ` [${m.uses.join(', ')}]` : ''}`);
    return `${b.id} · dài ${(read.frames / FPS).toFixed(1)} giây · ${b.speaker ? `${nameOf(b.speaker)} nói` : 'người dẫn đọc'}:\n"${b.quote.trim()}"\nMốc đọc, giây tính từ đầu beat: ${heard.join(' | ')}\n${sights.join('\n')}`;
  });
  return [{ text: [`Cảnh ${scene.id}: ${scene.title}`, `Có mặt: ${scene.present.map(nameOf).join(', ') || 'không có ai'}`, ...beats, ...(absent.length ? [`Kho không có tranh cho: ${absent.map(a => a.name).join(', ')}. Đừng lấy thứ khác thay vào.`] : [])].join('\n\n') }];
}

function cast({ cast }: ScenePack): Part[] {
  const kinds = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' };
  return cast.flatMap(({ need, asset }): Part[] => {
    const sets = Map.groupBy(asset.faces, f => f.set), pictures = asset.pictures.map(p => p.name);
    const text = [
      `${need.id} · ${kinds[need.kind]}: ${need.name}. ${asset.card.looks}`,
      `${need.kind === 'role' ? 'Dáng' : 'Hình'}: ${pictures.join(', ')}`,
      ...[...sets].map(([set, faces]) => `Mặt${sets.size > 1 ? `, bộ ${set}` : ''}: ${faces.map(f => f.name).join(', ')}`),
      ...(need.kind === 'role' && !asset.faces.length ? ['Mặt đã vẽ liền vào dáng: để face là null.'] : []),
    ].join('\n');
    return [{ text }, { picture: asset.card.seen[0]!.picture }];
  });
}

function past({ cast }: ScenePack, before: SceneState | null): Part[] {
  const known = (before?.places ?? []).filter(p => cast.some(c => c.need.id === p.place));
  return known.map(p => ({ text: `Bố trí cuối ở ${p.place} (cảnh ${p.scene}), hãy bắt đầu từ đây:\n${p.things.map(t => JSON.stringify(t)).join('\n')}` }));
}
