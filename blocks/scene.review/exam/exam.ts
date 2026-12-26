import type { Question } from '#core';
import { signsOf } from '#contracts';
import type { CutDraft, ExamGiven, ExampleScene, FrameSet, ReviewReport, SceneBrief, Thing } from '#contracts';

type Asked = Question<{ brief: typeof SceneBrief; frames: typeof FrameSet }, { report: typeof ReviewReport }>;

const failed = (r: ReviewReport) => (r.passed ? ['phải là chưa đạt'] : []);
const unseen = (...ids: string[]) => (r: ReviewReport) => [
  ...failed(r),
  ...r.answers.filter(a => ids.includes(a.mustSee) && a.verdict === 'seen').map(a => `${a.mustSee} không có trên hình mà trả lời đã thấy: ${a.sees}`),
];
const fault = (about: RegExp, cut?: string) => (r: ReviewReport) => (r.faults.some(f => about.test(f.what) && (!cut || f.cut === cut || f.cut === null)) ? [] : [`không nêu lỗi ${about}, chỉ có: ${r.faults.map(f => f.what).join(' | ') || 'không lỗi nào'}`]);
/** Whoever cries wolf at a good scene sends the director round in circles. */
const good = (nice: string[] = []) => (r: ReviewReport) => [
  ...(r.passed ? [] : ['bản tốt mà bị đánh trượt']),
  ...r.answers.filter(a => a.verdict !== 'seen' && !nice.includes(a.mustSee)).map(a => `${a.mustSee}: ${a.verdict}, ${a.sees}`),
  ...r.faults.filter(f => f.weight === 'wrong').map(f => f.what),
];

type Case = [about: string, staged: CutDraft[], mistakes: (report: ReviewReport) => string[]];
type Change = (thing: Thing, cut: CutDraft) => Thing[];

/** The good staging of each example scene, then the same with one mistake put in. Captions stay true to the story every time. */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const [shop, gate] = await Promise.all([example('bookshop'), example('school-gate')]);
  const asked = ({ brief, show }: ExampleScene, cases: Case[]) =>
    cases.map(async ([about, staged, mistakes]): Promise<Asked> => ({ about, input: { brief, frames: await show(staged) }, mistakes: ({ report }) => mistakes(report) }));
  /** The good scene was judged before. One cut came back with somebody gone from it. */
  const again = async (): Promise<Asked> => {
    const spoilt = inShop(shop.cuts).find(([about]) => about.startsWith('Lan biến mất'))!, { brief } = shop, good = await shop.show(shop.cuts);
    const before: ReviewReport = {
      scene: brief.scene.id, passed: true, faults: [], looked: signsOf(brief, good),
      answers: brief.scene.beats.flatMap(b => b.mustSee.map(m => ({ mustSee: m.id, verdict: 'seen' as const, cut: `${b.id}.1`, sees: 'có trên hình' }))),
    };
    return { about: 'soát lại sau khi một cut bị sửa hỏng', input: { brief, frames: await shop.show(spoilt[1]) }, redo: { notes: [], draft: before }, mistakes: ({ report }) => [...spoilt[2](report), ...(report.answers.length === before.answers.length ? [] : ['mất câu trả lời cũ'])] };
  };
  return Promise.all([...asked(shop, inShop(shop.cuts)), ...asked(gate, atGate(gate.cuts)), again()]);
}

function inShop(cuts: CutDraft[]): Case[] {
  const things = (change: Change) => cuts.map(c => {
    const now = c.things.flatMap(t => change(t, c)), names = now.map(t => t.name);
    return { ...c, things: now, covers: c.covers.map(m => ({ ...m, over: names.includes(m.over) ? m.over : 'lan' })) };
  });
  const without = (what: string) => things(t => (t.what === what ? [] : [t]));
  return [
    ['tiệm sách, bản dựng tốt', cuts, good(['b2.m2'])],
    // The mistake of an old episode: the text named a sword, the hand was empty, and the scene passed.
    ['tay Lan trống, phụ đề vẫn nói tới phong thư', without('phong-thu'), unseen('b3.m3')],
    ['không có bút', without('but'), unseen('b3.m2')],
    ['Minh mất mặt', things(t => [t.what === 'minh' ? { ...t, face: null, steps: t.steps.map(({ face: _, ...s }) => s) } : t]), r => [...failed(r), ...fault(/mặt/i)(r)]],
    // Called "surprised" in the library and drawn with angry brows. On 2026-12-25 it was let through: "eyes wide, mouth open".
    ['Lan giật mình bằng một khuôn mặt giận', things((t, c) => [c.id.startsWith('b3.') && t.what === 'lan' ? { ...t, face: '惊讶', steps: t.steps.map(({ face: _, ...s }) => s) } : t]), unseen('b3.m1')],
    ['Lan bị thay bằng Minh', things(t => [t.what === 'lan' ? { ...t, what: 'minh', picture: '站立', face: '惊讶', steps: [] } : t]), failed],
    ['bong bóng che mặt Lan', cuts.map(c => ({ ...c, words: c.words.map(w => ({ ...w, x: 880, y: 190 })) })), fault(/che|đè|chắn/i, 'b4.1')],
    // The good staging itself had this one until its first real review: the door he stood at was in view, and he was not.
    ['Minh biến mất ở b3.1 rồi lại có ở b4.2', things((t, c) => (c.id === 'b3.1' && t.name === 'minh' ? [] : [t])), r => [...failed(r), ...fault(/Minh/, 'b3.1')(r)]],
    ['Lan biến mất, phong thư lơ lửng', things((t, c) => (c.id !== 'b4.2' ? [t] : t.name === 'lan' ? [] : [{ ...t, on: null }])).map(c => (c.id === 'b4.2' ? { ...c, covers: [] } : c)), r => [...unseen('b4.m2')(r), ...fault(/lơ lửng|biến mất|không (có|thấy|còn) Lan|Lan không/i, 'b4.2')(r)]],
  ];
}

function atGate(cuts: CutDraft[]): Case[] {
  const things = (change: Change) => cuts.map(c => ({ ...c, things: c.things.flatMap(t => change(t, c)) }));
  const only = (id: string, name: string, change: (thing: Thing) => Thing) => things((t, c) => [c.id.startsWith(id) && t.name === name ? change(t) : t]);
  const posed = (picture: string, face?: string) => (t: Thing): Thing => ({ ...t, picture, face: face ?? t.face, steps: t.steps.map(({ picture: _, face: old, ...s }) => ({ ...s, ...(face ? {} : old !== undefined && { face: old }) })) });
  return [
    ['cổng trường, bản dựng tốt', cuts, good()],
    ['Lan không bao giờ xuất hiện', things(t => (t.what === 'lan' ? [] : [t])).map(c => ({ ...c, words: c.words.filter(w => w.by !== 'lan'), caption: true })), unseen('b3.m1', 'b3.m2')],
    ['Minh cười tươi lúc thở dài', only('b1.2', 'minh', posed('站姿', '大笑')), unseen('b1.m2')],
    ['Minh buông tay, bong bóng vẫn ghi lời gọi', only('b2', 'minh', posed('站姿')), unseen('b2.m1')],
    ['Lan buông tay lúc xin lỗi', only('b3', 'lan', t => ({ ...t, picture: t.picture === '祈祷' ? '站立' : t.picture, steps: t.steps.map(s => (s.picture ? { ...s, picture: '站立' } : s)) })), unseen('b3.m2')],
    ['Lan to gấp rưỡi ở cut cuối', only('b3.2', 'lan', t => ({ ...t, size: t.size * 1.5 })), fault(/to |lớn|cỡ|phóng|khổng lồ|cao/i, 'b3.2')],
    ['Lan đứng lơ lửng giữa trời', only('b2.2', 'lan', t => ({ ...t, y: 430, shadow: false })), r => [...failed(r), ...fault(/lơ lửng|bay|trên không|giữa trời|chạm đất/i, 'b2.2')(r)]],
    ['bong bóng xin lỗi chỉ vào Minh', cuts.map(c => (c.id === 'b3.2' ? { ...c, words: c.words.map(w => ({ ...w, by: 'minh', x: 520 })) } : c)), r => [...failed(r), ...fault(/Minh/, 'b3.2')(r)]],
    // Whole at the start, in the middle and at the end. Until 2026-12-24 a reviewer was shown nothing else.
    ['mặt Minh biến mất thoáng qua giữa hai lúc thường chụp', only('b3.2', 'minh', t => ({ ...t, steps: [{ at: 0.12, until: 0.12, how: 'ease', face: null }, { at: 0.42, until: 0.42, how: 'ease', face: t.face }] })), r => [...failed(r), ...fault(/mặt/i, 'b3.2')(r)]],
    ['Lan đang đứng cạnh Minh rồi lại chạy từ xa tới', only('b2.2', 'lan', t => ({ ...t, x: 640 })), fault(/Lan/)],
  ];
}
