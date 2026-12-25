import type { ExamGiven, FaceSheet, FaceWords, Mood } from '#contracts';
import type { Question } from '#core';

/** What a face may be called, or what has to be told of it. Settled by eye, and only for faces nobody would argue about. */
type Want = Mood[] | RegExp;
const HAPPY: Mood[] = ['vui', 'đắc ý'], CALM: Mood[] = ['vui', 'bình thản'], SAD: Mood[] = ['buồn', 'lo'], AFRAID: Mood[] = ['sợ', 'lo'], ANGRY: Mood[] = ['giận'], CRYING: Mood[] = ['khóc'];

/** Faces by their number. The three sets stand for the three ways of drawing in the library, and for 2.046 of its 3.537 sets. */
const cases: [about: string, id: string, set: string, faces: Record<number, Want>][] = [
  ['mẫu 1, mắt hạt đậu', 'psd_001ccdd67e36e9c863ef', '表情豆豆眼', {
    3: ANGRY, 12: AFRAID, 17: /kính/, 21: ANGRY, 27: CRYING, 29: ANGRY, 30: CRYING, 35: /tim/, 36: CALM, 50: ANGRY, 51: AFRAID, 52: ['mệt', 'buồn'], 53: SAD, 64: ['ngượng'], 65: /hề|mũi đỏ/, 66: HAPPY, 68: /xoáy|xoắn|xoay/, 72: HAPPY,
    // Called "surprised", and here it is.
    73: ['ngạc nhiên', 'vui'],
  }],
  ['mẫu 2, mắt to màu hồng', 'psd_001d84481e0fe0ddafac', '表情', {
    2: ANGRY, 5: AFRAID, 17: CRYING, 18: ANGRY, 28: ['mệt', 'buồn'], 29: SAD, 31: ['ngượng'], 35: HAPPY, 39: /kính/, 46: CRYING, 51: /tim/, 58: ANGRY, 69: ['ngạc nhiên', 'vui'], 71: HAPPY, 74: CALM,
  }],
  ['mẫu 4, nhiều kiểu mắt', 'psd_02edea1d0f1a4bc15225', '表情', {
    4: /xoáy|xoắn|xoay/, 6: ['sợ', 'ngạc nhiên', 'lo'], 8: ANGRY, 12: HAPPY, 17: CRYING, 18: ANGRY, 23: ANGRY, 29: SAD, 65: /tim/, 81: AFRAID, 85: /lửa/, 102: ANGRY, 111: CRYING, 117: /kính/, 122: CALM,
    // Called "surprised" and "unwell", and painted with angry brows.
    68: ANGRY, 31: ANGRY,
    // Nobody may grow a moustache or other eyes from one cut to the next.
    44: /ria|râu/, 53: /ria|râu/, 45: /đỏ|hồng|cam/, 96: /tím/,
  }],
];

export default async function exam({ faces }: ExamGiven): Promise<Question<{ sheet: typeof FaceSheet }, { words: typeof FaceWords }>[]> {
  return Promise.all(cases.map(async ([about, id, set, wanted]) => {
    const sheet = await faces(id, set), number = new Map(sheet.pages.flatMap(p => p.faces).map(f => [f.path, f.n]));
    return {
      about: `${about}: ${Object.keys(wanted).length} mặt được chấm`,
      input: { sheet },
      mistakes: ({ words }) => words.faces.flatMap(({ path, name, moods, shows }) => {
        const n = number.get(path)!, want = wanted[n], said = `ô ${n} (${name}): "${shows}" [${moods.join(', ')}]`;
        if (!want) return [];
        if (want instanceof RegExp) return want.test(shows.toLowerCase()) ? [] : [`${said}, lời phải có ${want}`];
        return moods.some(m => want.includes(m)) ? [] : [`${said}, phải là ${want.join(' hay ')}`];
      }),
    };
  }));
}
