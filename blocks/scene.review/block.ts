import { defineBlock, type Part } from '#core';
import { FrameSet, ReviewDraft, ReviewReport, SceneBrief, signsOf, type Scene } from '#contracts';
import { leftToJudge } from './again.ts';
import { openBench } from './closer.ts';

const role = `Bạn là người xem khó tính, soát một cảnh phim hoạt hình dựng từ truyện chữ trước khi nó tới tay khán giả. Bạn nhận lời đọc của cảnh, danh sách những điều người xem phải thấy, một ảnh cho biết ai là ai, rồi các khung hình của từng cut theo thứ tự: đầu, giữa, cuối, và thêm những lúc có thứ chỉ hiện thoáng qua. Mỗi khung ghi giây của nó, tính từ đầu cut. Bạn cũng được cho biết bối cảnh của truyện, để xét người trong hình có cảm thấy đúng điều truyện muốn không. Bạn không dựng cảnh này và không biết người dựng định làm gì. Chỉ tin vào hình.

Phần 1, "answers": trả lời từng điều phải thấy, không bỏ sót điều nào.
- seen: có thật trên hình, và một người chưa đọc truyện cũng nhận ra. Ghi cut thấy rõ nhất.
- not seen: không có trên hình, hoặc hình cho thấy điều khác.
- unsure: có gì đó giống vậy nhưng không chắc.
- "sees": tả thứ thật sự có trên hình ở đó, không chép lại điều được hỏi. Tay cầm gì thì nói cầm gì, tay không thì nói tay không. Lời đọc hay phụ đề nói tới một thứ không làm cho thứ đó có trên hình.
- Điều được hỏi có cảm xúc thì trong "sees" tả lông mày, mắt, miệng trước, rồi mới nói khuôn mặt đó là cảm xúc gì. Lông mày chụm xuống là giận hoặc khó chịu, dù miệng há ra; hoảng hốt thì lông mày nhướn lên, mắt mở to. Mặt là cảm xúc khác với điều được hỏi thì là not seen, dù dáng và hiệu ứng có đúng.

Phần 2, "faults": những lỗi khác một người xem sẽ nhận ra. Không có thì để trống, đừng cố tìm cho đủ.
- Điều được hỏi ở phần 1 mà không thấy thì đã tính ở đó rồi, đừng ghi lại thành lỗi. Điều "nên có" mà thiếu thì không phải là sai.
- Nhân vật mất mặt, mặt lệch khỏi đầu, sai người so với ảnh nhận diện, người bị cắt cụt vô lý, chân lơ lửng.
- Chữ che mặt, bong bóng chỉ sai người, chữ khó đọc.
- Vật cầm tay lơ lửng, vật to nhỏ vô lý, người đứng xuyên qua đồ đạc.
- Người đổi chỗ, đổi cỡ, biến mất giữa hai cut liền nhau mà truyện không nói.
- Người có mặt trong cảnh mà không cut nào cho thấy.
- Hình không khớp với lời đang nghe ở cut đó: lời nói một việc, hình là việc khác hoặc việc ấy đã qua.
- Mặt hoặc dáng trái với cảm xúc của câu, hoặc với điều bối cảnh nói về người đó lúc ấy. Các khung gần như giống hệt nhau suốt cảnh. Nhân vật phụ bị làm mờ hoặc giấu đi.
- weight: wrong là người xem thấy có gì đó sai. better là không sai nhưng nên đẹp hơn.
- mend: scene khi dựng lại là sửa được. asset khi chính tranh của một thứ không dùng được, và ghi mã của nó vào "need". user khi chỉ người dùng quyết được.
- "what": nói rõ sai ở đâu trên hình để người khác sửa được mà không phải hỏi lại.

Khi cảnh được dựng lại, cut nào không đổi thì đã được soát ở lần trước và không gửi lại hình. Đừng chấm lại chúng. Với các cut được gửi, hãy soát như mới xem lần đầu, và xem chỗ nối với cut bên cạnh.

Đừng kết luận cảnh đạt hay không: người khác sẽ tính từ câu trả lời của bạn.

# Cách làm
1. Xem hết các khung hình, nghĩ sẵn câu trả lời cho cả hai phần.
2. Gọi frames.closer đúng một lần: bạn nhận mọi khuôn mặt trong cảnh, phóng to, những chỗ bạn chỉ ra trong "spots", và mọi cut xếp cạnh nhau theo thứ tự. Hãy chỉ ra chỗ của từng lỗi định ghi và từng điều còn chưa chắc.
3. So từng câu trả lời với ảnh phóng to. Mặt là cảm xúc khác với bạn tưởng thì đổi câu trả lời; lỗi nhìn gần không còn là lỗi thì bỏ; thấy lỗi mới thì thêm. Rồi đi dọc các cut xếp cạnh nhau: người ở cut trước đứng chỗ nào, cut sau nhìn đúng chỗ đó mà không thấy họ, hoặc họ đã sang chỗ khác, thì là lỗi, trừ khi truyện nói họ đi. Khung hình không nhìn tới chỗ đó thì không phải lỗi. Điều đã đúng thì giữ nguyên, đừng đổi ý chỉ vì được xem lại.
4. Gọi submit.`;

const mustsOf = (scene: Scene): string[] => scene.beats.flatMap(b => b.mustSee.filter(m => m.level === 'must').map(m => m.id));

/** BLUEPRINT 19.11. Looks at the frames of a scene with fresh eyes. It never sees the plan or the director's reasons. */
export default defineBlock({
  id: 'scene.review',
  version: 6,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { brief: SceneBrief, frames: FrameSet },
  output: { report: ReviewReport },
  tools: ['pictures.tile'],
  budget: { calls: 5, usd: 0.5, minutes: 10 },
  role,
  draft: ReviewDraft,
  bench: ({ brief, frames }, desk) => openBench(frames, desk, leftToJudge(brief, frames, desk.before as ReviewReport | undefined).open),

  brief({ brief, frames }, before): Part[] {
    const { scene, who } = brief, { open, asked } = leftToJudge(brief, frames, before as ReviewReport | undefined);
    const nameOf = (id: string) => who.names.find(n => n.need === id)?.name ?? id;
    const beats = scene.beats.map(b => `${b.id} · ${b.speaker ? `${nameOf(b.speaker)} nói` : 'người dẫn đọc'}: "${b.quote.trim()}"\n${b.mustSee.filter(m => asked.includes(m.id)).map(m => `- ${m.id}${m.level === 'nice' ? ' (nên có)' : ''}: ${m.what}`).join('\n') || '(đã trả lời ở lần soát trước)'}`);
    return [
      { text: `Ai là ai, theo số trên ảnh:\n${who.names.map((n, i) => `${i + 1}. ${n.name} [${n.need}]: ${n.looks}`).join('\n')}` },
      { picture: who.picture },
      { text: [`Cảnh ${scene.id}: ${scene.title}`, `Bối cảnh, không phải điều phải thấy: ${scene.context.story} Không khí: ${scene.context.mood}.\n${scene.context.people.map(p => `- ${nameOf(p.who)}: ${p.inside}`).join('\n')}`, `Có mặt: ${scene.present.map(nameOf).join(', ') || 'không có ai'}`, ...beats].join('\n\n') },
      ...frames.cuts.flatMap((c): Part[] => {
        if (!open.has(c.cut)) return [{ text: `Cut ${c.cut}: đã soát ở lần trước và không đổi.` }];
        const pictures = [...Map.groupBy(c.shots, s => s.picture)], at = pictures.map(([, same]) => same.map(s => (s.moment * c.seconds).toFixed(1)).join(' và '));
        return [
          { text: `Cut ${c.cut}, dài ${c.seconds.toFixed(1)} giây, ${c.heard ? `nghe đọc: "${c.heard}"` : 'không có lời đọc'}. ${pictures.length > 1 ? `Các khung ở giây ${at.join('; ')}:` : 'Hình đứng yên suốt cut:'}` },
          ...pictures.map(([picture]) => ({ picture })),
        ];
      }),
    ];
  },

  check({ brief, frames }, { answers, faults }, { before }) {
    const { asked, open } = leftToJudge(brief, frames, before as ReviewReport | undefined), cuts = new Set(frames.cuts.map(c => c.cut)), needs = brief.who.names.map(n => n.need);
    const count = (id: string) => answers.filter(a => a.mustSee === id).length;
    return [
      ...asked.filter(id => count(id) !== 1).map(id => (count(id) ? `${id} được trả lời ${count(id)} lần` : `chưa trả lời ${id}`)),
      ...answers.filter(a => !asked.includes(a.mustSee)).map(a => `không ai hỏi ${a.mustSee}`),
      ...answers.filter(a => a.verdict === 'seen' && a.cut === null).map(a => `${a.mustSee}: đã thấy thì phải ghi thấy ở cut nào`),
      ...[...answers, ...faults].filter(x => x.cut !== null && !cuts.has(x.cut)).map(x => `không có cut ${x.cut}`),
      ...faults.filter(f => f.cut !== null && cuts.has(f.cut) && !open.has(f.cut)).map(f => `${f.cut} đã soát ở lần trước và không đổi, đừng chấm lại`),
      ...faults.filter(f => f.mend === 'asset' && !needs.includes(f.need ?? '')).map(f => `lỗi "${f.what}" thuộc về tranh thì "need" phải là một trong: ${needs.join(', ')}`),
    ];
  },

  /** Once, not until it is sure: a second look finds a face misread in a small picture, a third only wears out what was right. */
  owed({ frames }, { answers, faults }, { calls }) {
    const doubt = faults.length > 0 || answers.some(a => a.verdict === 'unsure') || frames.cuts.some(c => c.faces.length);
    return doubt && !calls.length ? ['Bạn chưa xem lại. Gọi frames.closer một lần, so câu trả lời với các khuôn mặt và những chỗ được phóng to, rồi nộp.'] : [];
  },

  finish({ brief, frames }, draft, { before }) {
    const { scene } = brief, left = leftToJudge(brief, frames, before as ReviewReport | undefined), order = scene.beats.flatMap(b => b.mustSee.map(m => m.id));
    const answers = [...left.answers, ...draft.answers].sort((a, b) => order.indexOf(a.mustSee) - order.indexOf(b.mustSee)), faults = [...left.faults, ...draft.faults];
    const passed = answers.every(a => a.verdict === 'seen' || !mustsOf(scene).includes(a.mustSee)) && !faults.some(f => f.weight === 'wrong');
    return { report: { scene: scene.id, answers, faults, passed, looked: signsOf(brief, frames) } };
  },

  keeps: ({ report }) => report,

  faults({ brief: { scene } }, { report: { answers, faults } }) {
    const wrong = faults.filter(f => f.weight === 'wrong').length + answers.filter(a => a.verdict !== 'seen' && mustsOf(scene).includes(a.mustSee)).length;
    return wrong * 100 + faults.filter(f => f.weight === 'better').length;
  },

  /** Nothing goes back from a scene that passed. What only the user can mend goes on to them. */
  sendBack({ brief: { scene } }, { report: { answers, faults, passed } }) {
    if (passed) return [];
    const note = (about: string | null, text: string) => ({ by: 'reviewer' as const, about, text });
    const asked = new Map(scene.beats.flatMap(b => b.mustSee.map(m => [m.id, m] as const)));
    const unseen = answers.filter(a => a.verdict !== 'seen' && asked.get(a.mustSee)?.level === 'must').map(a => note(a.cut ?? a.mustSee, `Phải thấy "${asked.get(a.mustSee)!.what}" (${a.mustSee}) nhưng ${a.verdict === 'unsure' ? 'không chắc là có' : 'không thấy'}. Trên hình là: ${a.sees}`));
    const staging = [...unseen, ...faults.filter(f => f.mend === 'scene').map(f => note(f.cut, f.weight === 'better' ? `Nên đẹp hơn: ${f.what}` : f.what))];
    const assets = faults.filter(f => f.mend === 'asset' && f.weight === 'wrong').map(f => note(f.need, f.what));
    const mendable = unseen.length > 0 || faults.some(f => f.mend === 'scene' && f.weight === 'wrong');
    return [...(assets.length ? [{ to: 'asset', notes: assets }] : []), ...(mendable ? [{ to: 'scene', notes: staging }] : [])];
  },
});
