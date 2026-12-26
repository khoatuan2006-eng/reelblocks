import { hashOf, type Contract, type Question } from '#core';
import type { Cut, ExamGiven, FrameSet, ScenePack, ScenePlan, SceneState } from '#contracts';

type Asked = Question<{ pack: typeof ScenePack; before: Contract<SceneState | null> }, { plan: typeof ScenePlan; frames: typeof FrameSet; state: typeof SceneState }>;

const shows = (c: Cut, need: string) => c.things.some(t => t.what === need);
/** Every picture a thing takes in some cuts. */
const posesOf = (cuts: Cut[], need: string) => cuts.flatMap(c => c.things.filter(t => t.what === need).flatMap(t => [t.picture, ...t.steps.flatMap(s => s.picture ?? [])]));
const readable = (cuts: Cut[]) => cuts.some(c => c.caption || c.words.some(w => w.by !== null));

/**
 * What the example scenes cannot do without. A staging may pass this and still be dull: only looking at the frames tells
 * (BLUEPRINT 13.2), so print them too when a new model or guide is tried.
 */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const [shop, gate] = await Promise.all([example('bookshop'), example('school-gate')]);

  /** Holds for any scene: what must be seen has what it takes, faces stay their own, and the eye gets a change. */
  const lacking = ({ scene, cast }: ScenePack, { cuts }: ScenePlan): string[] => {
    const isPlace = (id: string) => cast.find(c => c.need.id === id)?.need.kind === 'place';
    const wrong = scene.beats.flatMap(b => {
      const mine = cuts.filter(c => c.beat === b.id), uses = [...new Set(b.mustSee.filter(m => m.level === 'must').flatMap(m => m.uses))];
      return uses.filter(id => !mine.some(c => (isPlace(id) ? c.place === id : shows(c, id)))).map(id => `${b.id} không ${isPlace(id) ? 'ở' : 'có'} ${id}`);
    });
    wrong.push(...scene.present.filter(id => !cuts.some(c => shows(c, id))).map(id => `không cut nào cho thấy ${id}`));
    if (new Set(cuts.map(c => Math.round(c.camera.from.zoom * 3))).size < 3) wrong.push('mọi cut gần như cùng một cỡ cảnh');
    for (const thing of cuts.flatMap(c => c.things)) {
      const own = cast.find(c => c.need.id === thing.what)!.asset.faces;
      if (!own.length) continue;
      if (thing.face === null) wrong.push(`${thing.name} mất mặt`);
      else if (own.find(f => f.name === thing.face)?.set !== own[0]!.set) wrong.push(`${thing.name} đổi sang bộ mặt khác: ${thing.face}`);
    }
    return [...new Set(wrong)];
  };

  /** Lan's faces with the brows drawn together. The library calls one of them "surprised". */
  const angry = ['瞪眼', '认真', '怒视', '争吵', '生气', '严肃', '难受', '惊讶', '嫌弃', '紫眼皱眉', '眼睛冒火', '咬牙切齿', '三角眼', '红眼张嘴', '蓝眼自信', '大小眼 2', '蓝眼说话'];
  const facesOf = (cuts: Cut[], need: string) => cuts.flatMap(c => c.things.filter(t => t.what === need).flatMap(t => [t.face, ...t.steps.map(s => s.face)])).filter(f => typeof f === 'string');

  const inShop = (plan: ScenePlan): string[] => {
    const of = (beat: string) => plan.cuts.filter(c => c.beat === beat), wrong = lacking(shop.pack, plan);
    if (!of('b3').some(c => c.things.some(t => t.what === 'but' && t.steps.some(s => (s.y ?? 0) > t.y + 40)))) wrong.push('b3: bút không rơi');
    for (const face of new Set(facesOf(of('b3'), 'lan').filter(f => angry.includes(f)))) wrong.push(`b3: Lan giật mình mà mặt "${face}" là mặt giận`);
    if (!of('b4').some(c => shows(c, 'minh') && shows(c, 'lan'))) wrong.push('b4: không có cut nào thấy cả hai người');
    if (!readable(of('b4'))) wrong.push('b4: không đọc được câu hỏi của Lan');
    return wrong;
  };

  const waving = (cuts: Cut[]) => (posesOf(cuts, 'minh').some(p => /打招呼|抬手|伸手|伸展/.test(p)) ? [] : ['b2: Minh không giơ tay vẫy']);
  const atGate = (plan: ScenePlan): string[] => {
    const of = (beat: string) => plan.cuts.filter(c => c.beat === beat), wrong = [...lacking(gate.pack, plan), ...waving(of('b2'))];
    const runs = of('b3').some(c => c.things.some(t => t.what === 'lan' && t.steps.some(s => Math.abs((s.x ?? t.x) - t.x) > 100)));
    if (!runs && !posesOf(of('b3'), 'lan').includes('逃跑')) wrong.push('b3: Lan không chạy');
    if (!posesOf(of('b3'), 'lan').some(p => /祈祷|拱手/.test(p))) wrong.push('b3: Lan không chắp tay');
    if (!of('b3').some(c => shows(c, 'minh') && shows(c, 'lan'))) wrong.push('b3: không có cut nào thấy cả hai người');
    for (const beat of ['b2', 'b3']) if (!readable(of(beat))) wrong.push(`${beat}: không đọc được lời thoại`);
    return wrong;
  };

  /** Lan was last seen behind the other counter, on the left. */
  const before: SceneState = { marks: [], places: [{ place: 'tiem-sach', scene: 'S00', things: [{ name: 'lan', what: 'lan', picture: '站立', face: '微笑', x: 90, y: 606, size: 440, mirror: false, tilt: 0, on: null, spot: null, grip: null, behind: false }] }] };
  const first = (plan: ScenePlan) => plan.cuts.flatMap(c => c.things).find(t => t.what === 'lan');

  /** The good staging, but with his arms down while he is said to wave. */
  const still = gate.cuts.map(c => (c.id.startsWith('b2.') ? { ...c, things: c.things.map(t => (t.what === 'minh' ? { ...t, picture: '站姿', steps: t.steps.map(({ picture: _, ...s }) => s) } : t)) } : c));
  const others = ({ cuts }: ScenePlan) => hashOf(cuts.filter(c => c.beat !== 'b2'));

  /** Every camera, and all of the cuts she is not in. */
  const looksAside = ({ cuts }: ScenePlan) => hashOf(cuts.map(c => (shows(c, 'lan') ? { id: c.id, camera: c.camera } : c)));

  return [
    { about: 'tiệm sách, chưa có cảnh trước', input: { pack: shop.pack, before: null }, mistakes: ({ plan }) => inShop(plan) },
    { about: 'tiệm sách, Lan đang đứng sau quầy trái', input: { pack: shop.pack, before }, mistakes: ({ plan }) => [...inShop(plan), ...(Math.abs((first(plan)?.x ?? 999) - 90) < 150 ? [] : [`Lan phải bắt đầu sau quầy trái, nhận x ${first(plan)?.x}`])] },
    { about: 'cổng trường, Lan được gọi rồi chạy tới', input: { pack: gate.pack, before: null }, mistakes: ({ plan }) => atGate(plan) },
    {
      about: 'cổng trường, bị trả lại vì Minh không vẫy tay',
      input: { pack: gate.pack, before: null },
      redo: { notes: [{ by: 'reviewer', about: 'b2.1', text: 'Phải thấy "Minh vẫy tay gọi lớn" (b2.m1) nhưng không thấy. Trên hình là: Minh đứng buông hai tay, chỉ có bong bóng ghi lời gọi' }], draft: { cuts: still, music: gate.music } },
      mistakes: ({ plan }) => [...atGate(plan), ...(others(plan) === others(gate.plan) ? [] : ['cut của beat không bị góp ý cũng bị đổi'])],
    },
    {
      // On 2026-12-26 a role was played by somebody else, and all nine cuts of a scene that was nearly right were staged anew.
      about: 'cổng trường, vai Lan vừa đổi người đóng',
      input: { pack: gate.pack, before: null },
      redo: { notes: [], draft: { cuts: gate.cuts, music: gate.music, cast: { lan: `psd_${'0'.repeat(20)}` } } },
      mistakes: ({ plan }) => [...atGate(plan), ...(looksAside(plan) === looksAside(gate.plan) ? [] : ['máy quay hoặc cut không có Lan cũng bị đổi'])],
    },
  ];
}
