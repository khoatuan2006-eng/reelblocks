import { z } from 'zod';
import type { Bench, Part, Tool } from '#core';
import { NeedId } from '#contracts';
import { sceneId, span, wrongIn, wrongNeeds } from './check.ts';
import { StoryDraft, type DraftNeed, type DraftScene } from './draft.ts';

/** Letters a narrator reads in a second, about. */
const PACE = 13;
/** Seconds after which one picture idea wears thin. */
const LONG = 16;
/** They stand before a name and name nobody. */
const TITLES = new Set(['Bà', 'Ông', 'Cô', 'Chú', 'Bác', 'Dì', 'Anh', 'Chị', 'Em', 'Cậu', 'Thằng', 'Con', 'Người', 'Thầy', 'Lão']);

const firstOf = (s: DraftScene): number => s.beats[0]!.from;
const lastOf = (s: DraftScene): number => s.beats.at(-1)!.to;

/** Where a story is laid out scene by scene. A mistake in a long one is mended by itself, without typing the rest again. */
export function openBench(sentences: string[], earlier: StoryDraft | undefined): Omit<Required<Bench<StoryDraft>>, 'says'> {
  let needs: DraftNeed[] = earlier?.needs ?? [], scenes: DraftScene[] = earlier?.scenes ?? [];
  const beatsBefore = (scene: DraftScene): number => scenes.slice(0, scenes.indexOf(scene)).reduce((sum, s) => sum + s.beats.length, 0);

  const table = (): string => {
    const open: string[] = [];
    let next = 1;
    for (const [from, to] of [...scenes.map(s => [firstOf(s), lastOf(s)] as const), [sentences.length + 1, 0] as const]) {
      if (next < from) open.push(span(next, from - 1));
      next = to + 1;
    }
    const lines = scenes.map((s, i) => `${sceneId(i)} "${s.title}" (${span(firstOf(s), lastOf(s))}, ${s.beats.length} beat)`);
    return `Trên bàn: ${needs.length} thứ cần có hình; ${lines.join(', ') || 'chưa có cảnh nào'}.${open.length ? ` Chưa có: ${open.join(', ')}.` : ' Mọi câu đều đã có chỗ.'}`;
  };

  /** Measured, never blocking: what is easily missed in a long text. */
  const notesOn = (scene: DraftScene): string[] => {
    const id = sceneId(scenes.indexOf(scene)), first = beatsBefore(scene) + 1;
    const slow = scene.beats.flatMap(({ from, to }, i) => {
      const seconds = Math.round(sentences.slice(from - 1, to).join('').trim().length / PACE);
      return seconds > LONG ? [`b${first + i} (${span(from, to)}) đọc lên khoảng ${seconds} giây. Có chia nhỏ được không?`] : [];
    });
    const there = new Set([...scene.present, ...scene.beats.flatMap(b => [b.speaker, ...b.mustSee.flatMap(m => m.uses)])]);
    const absent = needs.filter(n => n.kind === 'role' && !there.has(n.id)).flatMap(n => {
      const at = Array.from({ length: lastOf(scene) - firstOf(scene) + 1 }, (_, i) => firstOf(scene) + i).filter(k => says(sentences[k - 1]!, n.name));
      return at.length ? [`${n.name} được nhắc ở câu ${at.join(', ')} mà không có mặt ở ${id}. Đang ở đó, hay vừa được gọi trong tầm mắt, thì thêm "${n.id}" vào "present". Chỉ được nhắc tới thì bỏ qua`] : [];
    });
    return [...slow, ...absent];
  };
  const reply = (notes: string[] = []): Part[] => [{ text: [table(), ...(notes.length ? [`Số đo để bạn cân nhắc, không phải lỗi:\n- ${notes.join('\n- ')}`] : [])].join('\n') }];
  const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Part[]): Tool => ({ name, version: 1, offer: { about, input }, call: async given => call(given) });

  const tools = [
    tool('story.put_needs', 'Ghi những thứ cần có hình. Mã đã có thì được thay, mã mới thì thêm vào. "drop" là các mã muốn bỏ.', z.object({ needs: StoryDraft.shape.needs, drop: z.array(NeedId) }), given => {
      const ids = given.needs.map(n => n.id), twice = ids.filter((id, i) => ids.indexOf(id) !== i);
      const next = [...new Map([...needs.filter(n => !given.drop.includes(n.id)), ...given.needs].map(n => [n.id, n])).values()];
      const wrong = [...(twice.length ? [`trùng mã: ${[...new Set(twice)].join(', ')}`] : []), ...wrongNeeds(next)];
      if (wrong.length) throw Error(`Chưa ghi:\n- ${wrong.join('\n- ')}`);
      needs = next;
      return reply();
    }),
    tool('story.put_scene', 'Ghi một cảnh cùng mọi beat của nó, sau khi đã ghi những thứ nó dùng. Cảnh cũ nào có chung câu với cảnh này thì bị thay. Nhận lại chỗ còn trống và vài số đo. Có lỗi thì cảnh không được ghi.', StoryDraft.shape.scenes.element, scene => {
      const wrong = wrongIn(scene, sentences, needs);
      if (wrong.length) throw Error(`Chưa ghi cảnh "${scene.title}" (b1 là beat đầu của cảnh này):\n- ${wrong.join('\n- ')}`);
      scenes = [...scenes.filter(s => lastOf(s) < firstOf(scene) || firstOf(s) > lastOf(scene)), scene].sort((a, b) => firstOf(a) - firstOf(b));
      return reply(notesOn(scene));
    }),
    tool('story.show', 'Xem lại toàn bộ bài đang nằm trên bàn, kèm mã của từng cảnh và beat.', z.object({}), () => {
      const things = needs.map(n => `- ${n.id} [${n.kind}] ${n.name}${n.usedBy ? `, của ${n.usedBy}` : ''}: ${n.looks}`);
      const told = scenes.flatMap((s, i) => [
        `\n${sceneId(i)}. ${s.title}. Có mặt: ${s.present.join(', ') || 'không ghi ai'}`,
        `Tới lúc này: ${s.context.story} Không khí: ${s.context.mood}. ${s.context.people.map(p => `${p.who}: ${p.inside}`).join(' ')}`,
        ...s.beats.map((b, k) => `b${beatsBefore(s) + k + 1} (${span(b.from, b.to)})${b.speaker ? `, ${b.speaker} nói` : ''}: ${b.mustSee.map(m => `${m.what} [${m.kind}, ${m.level}: ${m.uses.join(', ')}]`).join('; ')}`),
      ]);
      return [{ text: [table(), ...things, ...told].join('\n') }];
    }),
  ];
  return { tools, draft: () => ({ needs, scenes }) };
}

/** Whether a sentence says the name, or the part of it that is a name by itself: "Tư" of "Bà Tư bán trà". */
function says(sentence: string, name: string): boolean {
  const own = name.split(/\s+/).filter(w => /^\p{Lu}\p{L}+$/u.test(w) && !TITLES.has(w));
  return own.some(w => new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'u').test(sentence));
}
