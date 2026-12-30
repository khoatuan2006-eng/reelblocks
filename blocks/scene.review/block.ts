import { defineBlock, type Part } from '#core';
import { FrameSet, ReviewDraft, ReviewReport, SceneBrief, signsOf, type Scene } from '#contracts';
import { evidenceOf, leftToJudge } from './again.ts';
import { openBench } from './closer.ts';

const role = `Bạn là người xem khó tính, soát một cảnh phim hoạt hình dựng từ truyện chữ trước khi nó tới tay khán giả. Bạn nhận lời đọc của cảnh, danh sách những điều người xem phải thấy, một ảnh cho biết ai là ai, rồi các khung hình của từng cut theo thứ tự: đầu, giữa, cuối, và thêm những lúc có thứ chỉ hiện thoáng qua. Mỗi khung ghi giây của nó, tính từ đầu cut. Bạn cũng được cho biết bối cảnh của truyện, để xét người trong hình có cảm thấy đúng điều truyện muốn không. Bạn không dựng cảnh này và không biết người dựng định làm gì. Chỉ tin vào hình.

Phần 1, "answers": trả lời từng điều phải thấy, không bỏ sót điều nào.
- Chỉ tính hình trong chính đoạn lời (beat) đang hỏi. Ví dụ b6.m2 phải dẫn một cut của b6, dù ở b7 vẫn nhìn thấy vật đó. Mỗi đoạn có danh sách cut được dẫn.
- seen: có thật trên hình, và một người chưa đọc truyện cũng nhận ra. Ghi cut thấy rõ nhất trong đoạn đó.
- not seen: không có trên hình, hoặc hình cho thấy điều khác.
- unsure: có gì đó giống vậy nhưng không chắc.
- Với not seen hoặc unsure, ghi cut của đoạn đang hỏi nếu biết chỗ cần sửa. Nếu chưa xác định được, để cut là null. Lỗi nối hai đoạn ghi riêng ở faults.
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

Khi cảnh được dựng lại, chỉ trả lời các điều đang hỏi. Ảnh ghi “chỉ để đối chiếu” được dùng làm bằng chứng cho answers, không ghi thêm faults ở đó. Soát các cut mở và chỗ nối với cut bên cạnh. Đừng trả sửa chỉ để làm đẹp hơn.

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
  version: 7,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { brief: SceneBrief, frames: FrameSet },
  output: { report: ReviewReport },
  tools: ['pictures.tile'],
  budget: { calls: 5, usd: 0.5, minutes: 10 },
  role,
  draft: ReviewDraft,
  bench: ({ brief, frames }, desk) => openBench(frames, desk, leftToJudge(brief, frames, desk.before as ReviewReport | undefined).visible),

  brief({ brief, frames }, before): Part[] {
    const { scene, who } = brief, { open, visible, asked } = leftToJudge(brief, frames, before as ReviewReport | undefined);
    const nameOf = (id: string) => who.names.find(n => n.need === id)?.name ?? id;
    const beats = scene.beats.map(b => {
      const cuts = frames.cuts.filter(c => c.beat === b.id).map(c => c.cut);
      const questions = b.mustSee.filter(m => asked.includes(m.id)).map(m => `- ${m.id}${m.level === 'nice' ? ' (nên có)' : ''}: ${m.what}`);
      const line = `${b.id} · ${b.speaker ? `${nameOf(b.speaker)} nói` : 'người dẫn đọc'}: "${b.quote.trim()}"`;
      return [line, ...(questions.length ? [`Cut được dẫn trong ${b.id}: ${cuts.join(', ') || 'không có'}`, ...questions] : ['(đã trả lời ở lần soát trước)'])].join('\n');
    });
    return [
      { text: `Ai là ai, theo số trên ảnh:\n${who.names.map((n, i) => `${i + 1}. ${n.name} [${n.need}]: ${n.looks}`).join('\n')}` },
      { picture: who.picture },
      { text: [`Cảnh ${scene.id}: ${scene.title}`, `Bối cảnh, không phải điều phải thấy: ${scene.context.story} Không khí: ${scene.context.mood}.\n${scene.context.people.map(p => `- ${nameOf(p.who)}: ${p.inside}`).join('\n')}`, `Có mặt: ${scene.present.map(nameOf).join(', ') || 'không có ai'}`, ...beats].join('\n\n') },
      ...frames.cuts.flatMap((c): Part[] => {
        if (!visible.has(c.cut)) return [{ text: `Cut ${c.cut}: đã soát ở lần trước và không đổi.` }];
        const pictures = [...Map.groupBy(c.shots, s => s.picture)], at = pictures.map(([, same]) => same.map(s => (s.moment * c.seconds).toFixed(1)).join(' và '));
        return [
          ...(!open.has(c.cut) ? [{ text: `Cut ${c.cut} chỉ để đối chiếu khi trả lời, không chấm lại lỗi ở cut này.` }] : []),
          { text: `Cut ${c.cut}, dài ${c.seconds.toFixed(1)} giây, ${c.heard ? `nghe đọc: "${c.heard}"` : 'không có lời đọc'}. ${pictures.length > 1 ? `Các khung ở giây ${at.join('; ')}:` : 'Hình đứng yên suốt cut:'}` },
          ...pictures.map(([picture]) => ({ picture })),
        ];
      }),
    ];
  },

  check({ brief, frames }, { answers, faults }, { before }) {
    const { asked, open } = leftToJudge(brief, frames, before as ReviewReport | undefined), needs = brief.who.names.map(n => n.need);
    const { owner, beat: cuts, matches } = evidenceOf(brief, frames);
    const count = (id: string) => answers.filter(a => a.mustSee === id).length;
    return [
      ...asked.filter(id => count(id) !== 1).map(id => (count(id) ? `${id} được trả lời ${count(id)} lần` : `chưa trả lời ${id}`)),
      ...answers.filter(a => !asked.includes(a.mustSee)).map(a => `không ai hỏi ${a.mustSee}`),
      ...answers.filter(a => a.verdict === 'seen' && a.cut === null).map(a => `${a.mustSee}: đã thấy thì phải ghi thấy ở cut nào`),
      ...[...answers, ...faults].filter(x => x.cut !== null && !cuts.has(x.cut)).map(x => `không có cut ${x.cut}`),
      ...answers.flatMap(({ mustSee, cut, verdict }) => {
        if (cut === null || !cuts.has(cut) || !owner.has(mustSee) || matches(mustSee, cut)) return [];
        const beat = owner.get(mustSee), allowed = frames.cuts.filter(c => c.beat === beat).map(c => c.cut);
        return [`${mustSee} thuộc ${beat}, còn ${cut} thuộc ${cuts.get(cut)}. Xem lại ${allowed.join(', ')}. ${verdict === 'seen' ? 'Nếu không thấy ở đó, đổi kết luận.' : 'Để cut là null nếu chưa rõ chỗ cần sửa.'}`];
      }),
      ...faults.filter(f => f.cut !== null && cuts.has(f.cut) && !open.has(f.cut)).map(f => `${f.cut} đã soát ở lần trước và không đổi, đừng chấm lại`),
      ...faults.filter(f => f.mend === 'asset' && !needs.includes(f.need ?? '')).map(f => `lỗi "${f.what}" thuộc về tranh thì "need" phải là một trong: ${needs.join(', ')}`),
    ];
  },

  /** Once, not until it is sure: a second look finds a face misread in a small picture, a third only wears out what was right. */
  owed({ brief, frames }, { answers, faults }, { calls, before }) {
    const { visible } = leftToJudge(brief, frames, before as ReviewReport | undefined);
    const doubt = faults.length > 0 || answers.some(a => a.verdict === 'unsure') || frames.cuts.some(c => visible.has(c.cut) && c.faces.length);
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
  sendBack({ brief, frames }, { report: { answers, faults, passed } }) {
    if (passed) return [];
    const note = (about: string | null, text: string) => ({ by: 'reviewer' as const, about, text });
    const asked = new Map(brief.scene.beats.flatMap(b => b.mustSee.map(m => [m.id, m] as const)));
    const { matches } = evidenceOf(brief, frames);
    const unseen = answers.filter(a => a.verdict !== 'seen' && asked.get(a.mustSee)?.level === 'must').map(a => {
      const about = a.cut && matches(a.mustSee, a.cut) ? a.cut : a.mustSee;
      return note(about, `Phải thấy "${asked.get(a.mustSee)!.what}" (${a.mustSee}) nhưng ${a.verdict === 'unsure' ? 'không chắc là có' : 'không thấy'}. Trên hình là: ${a.sees}`);
    });
    const staging = [...unseen, ...faults.filter(f => f.mend === 'scene' && f.weight === 'wrong').map(f => note(f.cut, f.what))];
    const assets = faults.filter(f => f.mend === 'asset' && f.weight === 'wrong').map(f => note(f.need, f.what));
    return [...(assets.length ? [{ to: 'asset', notes: assets }] : []), ...(staging.length ? [{ to: 'scene', notes: staging }] : [])];
  },
});
