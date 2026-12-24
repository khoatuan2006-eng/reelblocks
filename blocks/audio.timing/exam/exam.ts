import type { Scene, TimingLock, Voice } from '#contracts';
import type { Question } from '#core';

const lines: [quote: string, speaker: string | null][] = [
  ['Trời mưa to. Con mèo nhỏ nép vào góc tường.\n\n', null],
  ['"Ai đó?" cô bé hỏi khẽ...', 'lan'],
  ['"Ra đây nào!"\n\n', 'lan'],
  ['Mèo con ngẩng đầu lên, đôi mắt tròn xoe nhìn cô bé.', null],
];
const scene: Scene = { id: 'S01', title: 'Mèo con', beats: lines.map(([quote, speaker], i) => ({ id: `b${i + 1}`, quote, speaker, mustSee: [{ id: `b${i + 1}.m1`, kind: 'action', what: 'Con mèo', uses: [], level: 'must' }] })) };
const voice = (id: string, speed: number): Voice => ({ id, speed, pad: 10 });

/** Vietnamese is read at some ten to twenty letters a second. Far slower means silence was counted as speech, far faster that words are missing. */
const sensible = ({ beats, voice: { speed } }: TimingLock): string[] =>
  beats.flatMap((b, i) => {
    const pace = lines[i]![0].trim().length / b.seconds / speed;
    return pace > 7 && pace < 24 ? [] : [`${b.beat}: ${pace.toFixed(1)} chữ cái mỗi giây, nghe không giống người đọc`];
  });
const waits = ({ beats }: TimingLock): string[] => {
  const got = beats.map(b => `${b.before}+${b.after}`).join(' ');
  return got === '6+0 0+10 0+4 0+0' ? [] : [`nghỉ trước và sau từng beat là ${got}`];
};

/** Asks the real service, so it needs the network. */
export default function exam(): Question<{ scene: typeof Scene; voice: typeof Voice }, { timing: typeof TimingLock }>[] {
  return [voice('edge.vi-VN-HoaiMyNeural', 1), voice('edge.vi-VN-HoaiMyNeural', 1.25), voice('edge.vi-VN-NamMinhNeural', 1)].map(voice => ({
    about: `${voice.id}, tốc độ ${voice.speed}`,
    input: { scene, voice },
    mistakes: ({ timing }) => [...sensible(timing), ...waits(timing)],
  }));
}
