import type { Contract, Question } from '#core';
import { boardFrames, type ExamGiven, type FrameSet, type SceneBoard, type ScenePack, type SceneState } from '#contracts';

type Asked = Question<{ pack: typeof ScenePack; before: Contract<SceneState | null> }, { board: typeof SceneBoard; sketch: typeof FrameSet }>;

/**
 * What no board of the example scenes can do without. One that passes may still be dull: only looking at the sketch tells
 * (BLUEPRINT 13.2).
 */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const [shop, gate] = await Promise.all([example('bookshop'), example('school-gate')]);

  const whatIs = (board: SceneBoard, name: string) => board.places.flatMap(p => p.things).find(t => t.name === name)?.what;
  const watched = (board: SceneBoard, beat: string) => board.cuts.filter(c => c.id.startsWith(`${beat}.`)).flatMap(c => [c.place, ...c.on.map(n => whatIs(board, n))]);
  /** Holds for any scene: whoever is there is looked at, what must be seen has its place, and the eye gets a change. */
  const lacking = (pack: ScenePack, board: SceneBoard): string[] => {
    const { scene, cast } = pack;
    const wrong = scene.beats.flatMap(b => {
      const mine = board.cuts.filter(c => c.id.startsWith(`${b.id}.`)), there = new Set(mine.flatMap(c => [c.place, ...(board.places.find(p => p.place === c.place)?.things ?? []).map(t => t.what)]));
      const uses = new Set(b.mustSee.filter(m => m.level === 'must').flatMap(m => m.uses));
      return [...uses].filter(id => cast.some(c => c.need.id === id) && !there.has(id)).map(id => `${b.id} không có ${id}`);
    });
    const looked = new Set(scene.beats.flatMap(b => watched(board, b.id)));
    wrong.push(...scene.present.filter(id => !looked.has(id)).map(id => `không cut nào nhìn vào ${id}`));
    if (new Set(board.cuts.map(c => c.view)).size < 3) wrong.push('chưa đủ ba cỡ cảnh');
    for (const [id, { frames }] of boardFrames(board.cuts, pack)) if (frames < 12) wrong.push(`${id} chỉ dài ${frames} khung hình`);
    return wrong;
  };
  const near = (board: SceneBoard, beat: string, what: string) => board.cuts.some(c => c.id.startsWith(`${beat}.`) && ['close', 'detail'].includes(c.view) && c.on.some(n => whatIs(board, n) === what));

  const inShop = (board: SceneBoard): string[] => [
    ...lacking(shop.pack, board),
    ...(near(board, 'b3', 'lan') || near(board, 'b4', 'lan') ? [] : ['không có cận cảnh nào của Lan lúc giật mình hay lúc hỏi']),
    ...(board.cuts.some(c => c.id.startsWith('b3.') && c.feels.some(f => whatIs(board, f.who) === 'lan')) ? [] : ['b3: không nói Lan cảm thấy gì']),
  ];
  const atGate = (board: SceneBoard): string[] => {
    const start = board.places.flatMap(p => p.things).find(t => t.what === 'lan'), runs = board.cuts.filter(c => /^b[23]\./.test(c.id)).flatMap(c => c.moves).filter(m => whatIs(board, m.who) === 'lan');
    return [...lacking(gate.pack, board), ...(start && runs.some(m => Math.abs(m.x - start.x) > 100) ? [] : ['Lan không chạy tới'])];
  };

  /** Lan was last seen behind the other counter, on the left. */
  const before: SceneState = { marks: [], places: [{ place: 'tiem-sach', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: '站立', face: '微笑', x: 90, y: 606, size: 440, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] };
  const lanIn = (board: SceneBoard) => board.places.find(p => p.place === 'tiem-sach')?.things.find(t => t.what === 'lan')?.x;

  return [
    { about: 'tiệm sách, chưa có cảnh trước', input: { pack: shop.pack, before: null }, mistakes: ({ board }) => inShop(board) },
    { about: 'tiệm sách, Lan đang đứng sau quầy trái', input: { pack: shop.pack, before }, mistakes: ({ board }) => [...inShop(board), ...(Math.abs((lanIn(board) ?? 999) - 90) < 150 ? [] : [`Lan phải bắt đầu sau quầy trái, nhận x ${lanIn(board)}`])] },
    { about: 'cổng trường, Lan được gọi rồi chạy tới', input: { pack: gate.pack, before: null }, mistakes: ({ board }) => atGate(board) },
  ];
}
