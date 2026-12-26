import type { Question } from '#core';
import type { CutDraft, DirectorNotes, ExamGiven, FrameSet, SceneBoard, SceneBrief, Thing } from '#contracts';

type Asked = Question<{ board: typeof SceneBoard; brief: typeof SceneBrief; frames: typeof FrameSet }, { notes: typeof DirectorNotes }>;
type Wanted = Pick<SceneBoard['cuts'][number], 'from' | 'view' | 'on' | 'tells'> & { feels?: string };

/** What each cut of the good bookshop staging is there for. */
const WANTED: Record<string, Wanted> = {
  'b1.1': { from: 1, view: 'wide', on: [], tells: 'Mưa rào đổ xuống con phố nhỏ' },
  'b2.1': { from: 1, view: 'wide', on: ['minh'], tells: 'Minh vừa bước vào tiệm sách, Lan ở sau quầy bên phải' },
  'b2.2': { from: 9, view: 'medium', on: ['minh'], tells: 'Minh giũ nước mưa trên người' },
  'b2.3': { from: 16, view: 'medium', on: ['minh'], tells: 'Minh nhìn quanh những kệ sách' },
  'b3.1': { from: 1, view: 'medium', on: ['lan'], tells: 'Lan giật mình, chiếc bút rơi khỏi tay', feels: 'hoảng hốt, lông mày nhướn, mắt mở to, không giận' },
  'b3.2': { from: 11, view: 'close', on: ['lan', 'thu'], tells: 'Lan ôm phong thư dán sáp đỏ trước ngực', feels: 'lo sợ, dè chừng, không giận' },
  'b4.1': { from: 1, view: 'close', on: ['lan'], tells: 'Lan hỏi nhỏ', feels: 'nửa cảnh giác, nửa mong chờ' },
  'b4.2': { from: 6, view: 'medium', on: ['minh', 'lan'], tells: 'Hai người đối diện nhau qua quầy gỗ' },
};

/** The good staging must be let through, and what tells another story than the board must not. */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const { scene, brief, cuts, show } = await example('bookshop');
  const board: SceneBoard = {
    scene: scene.id, idea: 'Từ cơn mưa ồn ã vào chỗ yên tĩnh, rồi cái giật mình của Lan làm lộ ra phong thư. Quan trọng nhất là khuôn mặt Lan khi cô ôm phong thư và cất tiếng hỏi.',
    places: [...new Set(cuts.map(c => c.place))].map(place => {
      const first = new Map(cuts.filter(c => c.place === place).flatMap(c => c.things).reverse().map(t => [t.name, t]));
      return { place, picture: cuts.find(c => c.place === place)!.placePicture, things: [...first.values()].map(({ name, what, picture, x, y, size, mirror, on }) => ({ name, what, picture, x, y, size, mirror, on })) };
    }),
    cuts: cuts.map(({ id, place }) => (({ feels, ...wanted }) => ({ id, place, ...wanted, feels: feels ? [{ who: 'lan', what: feels }] : [], moves: [] }))(WANTED[id]!)),
  };
  const things = (change: (thing: Thing, cut: CutDraft) => Thing[]) => cuts.map(c => {
    const now = c.things.flatMap(t => change(t, c)), names = now.map(t => t.name);
    return { ...c, things: now.map(t => ({ ...t, on: names.includes(t.on ?? '') ? t.on : null })), covers: c.covers.filter(m => names.includes(m.over)), words: c.words.map(w => ({ ...w, by: names.includes(w.by ?? '') ? w.by : null })) };
  });
  const wrongAt = (beat: string) => ({ notes }: DirectorNotes) => (notes.some(n => n.weight === 'wrong' && (n.cut === null || n.cut.startsWith(beat))) ? [] : [`không chê cut nào của ${beat}, chỉ có: ${notes.map(n => `${n.cut} ${n.wants}`).join(' | ') || 'không góp ý nào'}`]);
  const cases: [string, CutDraft[], (notes: DirectorNotes) => string[]][] = [
    ['bản dựng tốt', cuts, ({ notes }) => notes.filter(n => n.weight === 'wrong').map(n => `bản tốt mà bị chê ở ${n.cut}: ${n.wants}`)],
    ['Lan giật mình bằng một khuôn mặt giận', things((t, c) => [c.id.startsWith('b3.') && t.what === 'lan' ? { ...t, face: '惊讶', steps: t.steps.map(({ face: _, ...s }) => s) } : t]), wrongAt('b3')],
    ['Lan không có ở cut phải nhìn vào Lan', things((t, c) => (c.id === 'b4.1' && t.what === 'lan' ? [] : [t])), wrongAt('b4')],
    ['cận cảnh phong thư mà không có thư', things((t, c) => (c.id === 'b3.2' && t.what === 'phong-thu' ? [] : [t])), wrongAt('b3')],
  ];
  return Promise.all(cases.map(async ([about, staged, mistakes]): Promise<Asked> => ({ about, input: { board, brief, frames: await show(staged) }, mistakes: ({ notes }) => mistakes(notes) })));
}
