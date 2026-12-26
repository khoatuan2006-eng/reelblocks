import { spoken, type Scene, type TimingLock, type Voice } from '#contracts';
import type { Question } from '#core';

const lines: [quote: string, speaker: string | null][] = [
  ['Trời mưa to. Con mèo nhỏ nép vào góc tường.\n\n', null],
  ['"Ai đó?" cô bé hỏi khẽ...', 'lan'],
  ['"Ra đây nào!"\n\n', 'lan'],
  ['Mèo con ngẩng đầu lên, đôi mắt tròn xoe nhìn cô bé.', null],
];
const scene: Scene = { id: 'S01', title: 'Mèo con', context: { story: 'Chuyện mới bắt đầu.', mood: 'yên', people: [] }, present: ['lan'], beats: lines.map(([quote, speaker], i) => ({ id: `b${i + 1}`, quote, speaker, mustSee: [{ id: `b${i + 1}.m1`, kind: 'action', what: 'Con mèo', uses: [], level: 'must' }] })) };
const voice = (id: string, speed: number): Voice => ({ id, speed, pad: 10 });

/** Vietnamese is read at some ten to twenty letters a second. Far slower means silence was counted as speech, far faster that words are missing. */
const sensible = ({ beats, voice: { speed } }: TimingLock): string[] =>
  beats.flatMap((b, i) => {
    const pace = lines[i]![0].trim().length / b.seconds / speed;
    return pace > 7 && pace < 24 ? [] : [`${b.beat}: ${pace.toFixed(1)} chữ cái mỗi giây, nghe không giống người đọc`];
  });
/** Every word has its moment, one after the other, and a full stop is heard as a pause. */
const told = ({ beats, voice: { speed } }: TimingLock): string[] => [
  ...beats.flatMap(({ beat, marks, seconds }, i) => {
    const words = spoken(lines[i]![0]).match(/\p{L}+/gu)!.length, rising = marks.every(([letter, at], k) => k === 0 ? at === 0 : letter > marks[k - 1]![0] && at > marks[k - 1]![1]);
    return marks.length === words && rising && marks.at(-1)![1] < seconds ? [] : [`${beat}: mốc đọc không khớp ${words} từ: ${JSON.stringify(marks)}`];
  }),
  ...(() => {
    const at = (word: string) => beats[0]!.marks.find(([letter]) => letter === spoken(lines[0]![0]).indexOf(word))![1] * speed, pause = at('Con') - at('to');
    return pause > 0.4 ? [] : [`b1: giữa "to." và "Con" chỉ có ${pause.toFixed(2)} giây`];
  })(),
];
const waits = ({ beats }: TimingLock): string[] => {
  const got = beats.map(b => `${b.before}+${b.after}`).join(' ');
  return got === '6+0 0+10 0+4 0+0' ? [] : [`nghỉ trước và sau từng beat là ${got}`];
};

/** Asks the real service, so it needs the network. */
export default function exam(): Question<{ scene: typeof Scene; voice: typeof Voice }, { timing: typeof TimingLock }>[] {
  return [voice('edge.vi-VN-HoaiMyNeural', 1), voice('edge.vi-VN-HoaiMyNeural', 1.25), voice('edge.vi-VN-NamMinhNeural', 1)].map(voice => ({
    about: `${voice.id}, tốc độ ${voice.speed}`,
    input: { scene, voice },
    mistakes: ({ timing }) => [...sensible(timing), ...told(timing), ...waits(timing)],
  }));
}
