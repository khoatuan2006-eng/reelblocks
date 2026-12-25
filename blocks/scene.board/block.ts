import { defineBlock, maybe, type Part } from '#core';
import { BoardDraft, FrameSet, SceneBoard, ScenePack, SceneState } from '#contracts';
import { counted, looksOf, openBench, sketched } from './bench.ts';
import { role } from './role.ts';
import { inOrder, secondsOf, wrongOnBoard } from './rules.ts';

/** BLUEPRINT 19.17. The lead director: what each cut of a scene is there for, before anybody stages it. */
export default defineBlock({
  id: 'scene.board',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { pack: ScenePack, before: maybe(SceneState) },
  output: { board: SceneBoard, sketch: FrameSet },
  tools: ['frames.draw', 'cast.sheet'],
  budget: { calls: 20, usd: 0.4, minutes: 10 },
  role,
  draft: BoardDraft,
  bench: ({ pack }, desk, earlier) => openBench(pack, desk, earlier),

  brief: ({ pack, before }) => [...story(pack), ...cast(pack), ...past(pack, before)],

  check: ({ pack }, draft) => wrongOnBoard(draft, pack),

  owed: (_input, _draft, { calls }) => (looksOf(calls).changed ? ['Bạn đã sửa mà chưa xem ảnh phác. Gọi board.sketch, xem kỹ ảnh trả về, rồi mới nộp.'] : []),

  async finish({ pack }, draft, desk) {
    return { board: { scene: pack.scene.id, ...draft, cuts: [...draft.cuts].sort(inOrder) }, sketch: await sketched(desk, draft, pack) };
  },
});

function story({ scene, timing, cast, absent }: ScenePack): Part[] {
  const nameOf = (id: string) => cast.find(c => c.need.id === id)?.need.name ?? absent.find(a => a.need === id)?.name ?? id;
  const beats = scene.beats.map(b => {
    const sights = b.mustSee.map(m => `- ${m.level === 'must' ? 'phải thấy' : 'nên thấy'}: ${m.what}${m.uses.length ? ` [${m.uses.join(', ')}]` : ''}`);
    return `${b.id} · dài ${secondsOf(timing.beats.find(t => t.beat === b.id)!.frames)} · ${b.speaker ? `${nameOf(b.speaker)} nói` : 'người dẫn đọc'}. Số trong ngoặc vuông là thứ tự của từ đứng ngay sau nó:\n${counted(b.quote)}\n${sights.join('\n')}`;
  });
  return [{ text: [
    `Cảnh ${scene.id}: ${scene.title}`,
    `Chuyện tới lúc này: ${scene.context.story}\nKhông khí: ${scene.context.mood}\n${scene.context.people.map(p => `- Trong lòng ${nameOf(p.who)}: ${p.inside}`).join('\n')}`,
    `Có mặt: ${scene.present.map(nameOf).join(', ') || 'không có ai'}`,
    ...beats,
    ...(absent.length ? [`Kho không có tranh cho: ${absent.map(a => a.name).join(', ')}. Đừng lấy thứ khác thay vào.`] : []),
  ].join('\n\n') }];
}

function cast({ cast }: ScenePack): Part[] {
  const kinds = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' };
  return cast.flatMap(({ need, asset }): Part[] => [{ text: `${need.id} · ${kinds[need.kind]}: ${need.name}. ${asset.card.looks} Có ${asset.pictures.length} hình.` }, { picture: asset.card.seen[0]!.picture }]);
}

/** At a spot, x and y count from that spot and not in the place, so they are left out. */
function past({ cast }: ScenePack, before: SceneState | null): Part[] {
  return (before?.places ?? []).filter(p => cast.some(c => c.need.id === p.place)).map(p => {
    const things = p.things.map(({ face: _, tilt: __, spot, grip: ___, behind: ____, x, y, ...t }) => ({ ...t, ...(spot === null ? { x, y } : { held: true }), picture: (cast.find(c => c.need.id === t.what)?.asset.pictures.findIndex(x => x.name === t.picture) ?? -1) + 1 })).filter(t => t.picture > 0);
    return { text: `Bố trí cuối ở ${p.place} (cảnh ${p.scene}), hãy bắt đầu từ đây:\n${things.map(t => JSON.stringify(t)).join('\n') || 'không có ai'}${things.some(t => 'held' in t) ? '\nThứ có held đang được cầm hay đeo trên người ở on: tự ghi x, y theo chỗ đó trên dáng.' : ''}` };
  });
}
