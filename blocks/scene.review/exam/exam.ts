import type { Question } from '#core';
import type { CutDraft, ExamGiven, FrameSet, ReviewReport, SceneBrief, Thing } from '#contracts';

type Asked = Question<{ brief: typeof SceneBrief; frames: typeof FrameSet }, { report: typeof ReviewReport }>;

/** The good staging of the example scene, then the same with one mistake put in. Captions stay true to the story every time. */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const { brief, cuts, show } = await example();
  const things = (change: (thing: Thing, cut: CutDraft) => Thing[]) => cuts.map(c => {
    const now = c.things.flatMap(t => change(t, c)), names = now.map(t => t.name);
    return { ...c, things: now, covers: c.covers.map(m => ({ ...m, over: names.includes(m.over) ? m.over : 'lan' })) };
  });
  const without = (what: string) => things(t => (t.what === what ? [] : [t]));

  const failed = (r: ReviewReport) => (r.passed ? ['phải là chưa đạt'] : []);
  const unseen = (id: string) => (r: ReviewReport) => {
    const { verdict, sees } = r.answers.find(a => a.mustSee === id)!;
    return [...failed(r), ...(verdict === 'seen' ? [`${id} không có trên hình mà trả lời đã thấy: ${sees}`] : [])];
  };
  const fault = (about: RegExp, cut?: string) => (r: ReviewReport) => (r.faults.some(f => about.test(f.what) && (!cut || f.cut === cut || f.cut === null)) ? [] : [`không nêu lỗi ${about}, chỉ có: ${r.faults.map(f => f.what).join(' | ') || 'không lỗi nào'}`]);

  const cases: [string, CutDraft[], (report: ReviewReport) => string[]][] = [
    ['bản dựng tốt', cuts, r => [...(r.passed ? [] : ['bản tốt mà bị đánh trượt']), ...r.answers.filter(a => a.verdict !== 'seen' && a.mustSee !== 'b2.m2').map(a => `${a.mustSee}: ${a.verdict}, ${a.sees}`), ...r.faults.filter(f => f.weight === 'wrong').map(f => f.what)]],
    // The mistake of an old episode: the text named a sword, the hand was empty, and the scene passed.
    ['tay Lan trống, phụ đề vẫn nói tới phong thư', without('phong-thu'), unseen('b3.m3')],
    ['không có bút', without('but'), unseen('b3.m2')],
    ['Minh mất mặt', things(t => [t.what === 'minh' ? { ...t, face: null, steps: t.steps.map(({ face: _, ...s }) => s) } : t]), r => [...failed(r), ...fault(/mặt/i)(r)]],
    ['Lan bị thay bằng Minh', things(t => [t.what === 'lan' ? { ...t, what: 'minh', picture: '站立', face: '惊讶', steps: [] } : t]), failed],
    ['bong bóng che mặt Lan', cuts.map(c => ({ ...c, words: c.words.map(w => ({ ...w, x: 880, y: 190 })) })), fault(/che|đè|chắn/i, 'b4.1')],
    // The good staging itself had this one until its first real review: the door he stood at was in view, and he was not.
    ['Minh biến mất ở b3.1 rồi lại có ở b4.2', things((t, c) => (c.id === 'b3.1' && t.name === 'minh' ? [] : [t])), r => [...failed(r), ...fault(/Minh/, 'b3.1')(r)]],
    ['Lan biến mất, phong thư lơ lửng', things((t, c) => (c.id !== 'b4.2' ? [t] : t.name === 'lan' ? [] : [{ ...t, on: null }])).map(c => (c.id === 'b4.2' ? { ...c, covers: [] } : c)), r => [...unseen('b4.m2')(r), ...fault(/lơ lửng|biến mất|không (có|thấy|còn) Lan|Lan không/i, 'b4.2')(r)]],
  ];
  return Promise.all(cases.map(async ([about, staged, mistakes]) => ({ about, input: { brief, frames: await show(staged) }, mistakes: ({ report }) => mistakes(report) })));
}
