import { defineBlock, type Part } from '#core';
import { DirectorNotes, FrameSet, NotesDraft, SceneBoard, SceneBrief } from '#contracts';

const role = `Bạn là đạo diễn chính của một phim hoạt hình. Bạn đã phân cảnh này, một người khác đã dựng nó. Bạn nhận phân cảnh của mình và các khung hình thật của từng cut. Hãy xem hình có kể đúng điều bạn muốn không.

# Cách xem
1. Với từng cut, nhìn các khung hình trước, tự nói xem hình đang kể gì, người trong hình cảm thấy gì. Rồi mới so với điều cut đó phải kể. Chỉ tin vào hình: lời đọc và phụ đề không làm cho một thứ có trên hình.
2. Xem mắt người xem có bị kéo đi chỗ khác không, và khuôn mặt có đúng cảm xúc không: đọc lông mày, mắt, miệng.
3. Xem cả dãy: nhịp có đổi như ý không, khoảnh khắc quan trọng nhất có nổi lên không.

# Ghi góp ý
- Người dựng được tự chọn góc máy, dáng, mặt, hiệu ứng, và dời chỗ đứng khi cần. Khác với bạn hình dung mà vẫn kể đúng thì không phải lỗi.
- weight: wrong khi cut không kể được điều nó phải kể, hoặc cảm xúc sai. better khi đã đúng nhưng nên hay hơn.
- sees: thứ thật sự có trên hình. wants: điều cần đổi, nói rõ để người dựng làm được mà không phải hỏi lại.
- cut: mã của cut, hoặc null khi nói về cả cảnh.
- Người khác đã lo lỗi kỹ thuật và soát từng điều phải thấy. Bạn không cần ghi những thứ đó.
- Cảnh đã ổn thì để danh sách trống. Đừng cố tìm cho đủ: mỗi góp ý wrong là một lần dựng lại.`;

const VIEWS = { wide: 'toàn cảnh', medium: 'trung cảnh', close: 'cận cảnh', detail: 'cận thật gần' };

/** BLUEPRINT 19.18. The lead director looks at the frames that were staged after the board, and at nothing else of the staging. */
export default defineBlock({
  id: 'scene.watch',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { board: SceneBoard, brief: SceneBrief, frames: FrameSet },
  output: { notes: DirectorNotes },
  tools: [],
  budget: { calls: 4, usd: 0.3, minutes: 8 },
  role,
  draft: NotesDraft,

  brief({ board, brief: { scene, who }, frames }): Part[] {
    const whats = new Map(board.places.flatMap(p => p.things.map(t => [t.name, t.what] as const)));
    const nameOf = (id: string) => who.names.find(n => n.need === id)?.name ?? id, called = (name: string) => nameOf(whats.get(name) ?? name);
    return [
      { text: `Ai là ai, theo số trên ảnh:\n${who.names.map((n, i) => `${i + 1}. ${n.name}: ${n.looks}`).join('\n')}` },
      { picture: who.picture },
      { text: `Cảnh ${scene.id}: ${scene.title}\nChuyện tới lúc này: ${scene.context.story} Không khí: ${scene.context.mood}.\n\nÝ của bạn cho cả cảnh: ${board.idea}` },
      ...frames.cuts.flatMap((c): Part[] => {
        const wanted = board.cuts.find(b => b.id === c.cut), pictures = [...new Set(c.shots.map(s => s.picture))];
        const asked = wanted
          ? `Phải kể: ${wanted.tells}\nCỡ cảnh: ${VIEWS[wanted.view]}. Nhìn vào: ${wanted.on.map(called).join(', ') || 'nơi chốn'}.${wanted.feels.length ? `\nCảm xúc: ${wanted.feels.map(f => `${called(f.who)}: ${f.what}`).join('; ')}` : ''}`
          : 'Phân cảnh không có cut này.';
        return [{ text: `Cut ${c.cut}, dài ${c.seconds.toFixed(1)} giây, ${c.heard ? `nghe đọc: "${c.heard}"` : 'không có lời đọc'}.\n${asked}\n${pictures.length > 1 ? 'Các khung theo thứ tự:' : 'Hình đứng yên suốt cut:'}` }, ...pictures.map(picture => ({ picture }))];
      }),
    ];
  },

  check: ({ frames }, { notes }) => notes.filter(n => n.cut !== null && !frames.cuts.some(c => c.cut === n.cut)).map(n => `không có cut ${n.cut}. Có: ${frames.cuts.map(c => c.cut).join(', ')}`),

  finish: ({ brief }, { notes }) => ({ notes: { scene: brief.scene.id, notes } }),

  /** Only for what does not tell its part of the story. The board itself was signed by the user, so it is never sent back from here. */
  sendBack: (_input, { notes: { notes } }) =>
    notes.some(n => n.weight === 'wrong')
      ? [{ to: 'scene', notes: notes.map(n => ({ by: 'director' as const, about: n.cut, text: `${n.weight === 'better' ? 'Nên hay hơn: ' : ''}${n.wants} Trên hình đang là: ${n.sees}` })) }]
      : [],
});
