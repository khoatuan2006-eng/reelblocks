import type { Question } from '#core';
import type { CastingLock, ExamGiven, GapAnswer, Scene, SceneBrief, ScenePack, TimingLock } from '#contracts';

type Asked = Question<{ scene: typeof Scene; casting: typeof CastingLock; timing: typeof TimingLock }, { pack: typeof ScenePack; brief: typeof SceneBrief }>;

const same = (what: string, got: unknown, want: unknown): string[] => (JSON.stringify(got) === JSON.stringify(want) ? [] : [`${what}: cần ${JSON.stringify(want)}, nhận ${JSON.stringify(got)}`]);

/** The example scene, whole and with its letter missing from the library. */
export default async function exam({ example }: ExamGiven): Promise<Asked[]> {
  const { scene, casting, timing } = await example(), all = casting.choices.map(c => c.need.id), rest = all.filter(id => id !== 'phong-thu');
  const lacking = (answer: GapAnswer): CastingLock => ({
    choices: casting.choices.map(c => (c.need.id === 'phong-thu' ? { ...c, asset: null } : c)),
    gaps: [{ need: 'phong-thu', lost: [{ mustSee: 'b3.m3', scene: scene.id, what: 'Lan ôm phong thư', answer }] }],
    nowhere: [],
    remarks: [],
  });
  const letter = (pack: ScenePack) => pack.scene.beats[2]!.mustSee[2]!;
  const names = (pack: ScenePack, brief: SceneBrief, want: string[]) => [...same('trong gói', pack.cast.map(c => c.need.id), want), ...same('trong ảnh nhận diện', brief.who.names.map(n => n.need), want), ...same('hai bên cùng một cảnh', brief.scene, pack.scene)];
  const stranger = { ...casting.choices[1]!, need: { ...casting.choices[1]!.need, id: 'nguoi-la' } };
  /** Named by nothing that must be seen: until 2026-12-24 the director never heard of such a one. */
  const listener: Scene = { ...scene, present: [...scene.present, 'nguoi-la'] };

  const stiff: CastingLock = { ...casting, choices: casting.choices.map(c => (c.need.kind === 'role' && c.asset ? { ...c, asset: { ...c.asset, faces: [] } } : c)) };
  const levels = (s: Scene, of: boolean) => s.beats.flatMap(b => b.mustSee.filter(m => (m.kind === 'expression') === of).map(m => m.level));

  return [
    { about: 'mặt vẽ liền thì nét mặt chỉ còn là nên có', input: { scene, casting: stiff, timing }, mistakes: ({ pack }) => [...same('nét mặt', new Set(levels(pack.scene, true)).has('must'), false), ...same('điều khác', levels(pack.scene, false), levels(scene, false))] },
    { about: 'đủ mọi thứ', input: { scene, casting, timing }, mistakes: ({ pack, brief }) => [...names(pack, brief, all), ...same('cảnh', pack.scene, scene), ...same('thiếu', pack.absent, [])] },
    { about: 'vai của cảnh khác không lọt vào', input: { scene, casting: { ...casting, choices: [stranger, ...casting.choices] }, timing }, mistakes: ({ pack, brief }) => names(pack, brief, all) },
    { about: 'người chỉ đứng nghe vẫn có trong gói', input: { scene: listener, casting: { ...casting, choices: [...casting.choices, stranger] }, timing }, mistakes: ({ pack, brief }) => names(pack, brief, [...all, 'nguoi-la']) },
    { about: 'người có mặt mà không có hình thì không ai bị đòi phải thấy', input: { scene: listener, casting: { ...casting, choices: [...casting.choices, { ...stranger, asset: null }] }, timing }, mistakes: ({ pack, brief }) => [...names(pack, brief, all), ...same('có mặt', pack.scene.present, scene.present), ...same('thiếu', pack.absent.map(a => a.need), ['nguoi-la'])] },
    { about: 'thiếu phong thư, có cũng được', input: { scene, casting: lacking({ level: 'nice' }), timing }, mistakes: ({ pack, brief }) => [...names(pack, brief, rest), ...same('mức', letter(pack).level, 'nice'), ...same('còn dùng', letter(pack).uses, ['lan']), ...same('thiếu', pack.absent.map(a => a.need), ['phong-thu'])] },
    { about: 'thiếu phong thư, cho thấy thứ khác', input: { scene, casting: lacking({ instead: 'Lan khoanh tay che ngực áo' }), timing }, mistakes: ({ pack }) => [...same('mức', letter(pack).level, 'must'), ...same('điều phải thấy', letter(pack).what, 'Lan khoanh tay che ngực áo')] },
  ];
}
