import type { AssetIndex, ExamGiven, FaceSet, FaceSheet } from '#contracts';
import type { Question } from '#core';

/** Counted by eye on the pictures. The second one has two layers called `眩晕`, which are two faces. */
const cases: [about: string, id: string, set: string, faces: number, twice?: string][] = [
  ['蓝色西装男: bộ mắt hạt đậu, bộ thứ hai của file', 'psd_001ccdd67e36e9c863ef', '表情豆豆眼', 73],
  ['卡文迪许: 122 mặt nhiều kiểu mắt', 'psd_02edea1d0f1a4bc15225', '表情', 122, '眩晕'],
  ['Q版表情金眼: file chỉ có mặt', 'psd_00311b4dc705e8918330', '表情', 97],
];

export default async function exam({ index }: ExamGiven): Promise<Question<{ index: typeof AssetIndex; of: typeof FaceSet }, { sheet: typeof FaceSheet }>[]> {
  return Promise.all(cases.map(async ([about, id, set, many, twice]) => ({
    about,
    input: { index: await index(id), of: { id, set } },
    mistakes: ({ sheet }) => {
      const faces = sheet.pages.flatMap(p => p.faces), wrong: string[] = [];
      if (faces.length !== many) wrong.push(`cần ${many} mặt, nhận ${faces.length}`);
      if (faces.some((f, i) => f.n !== i + 1)) wrong.push('số ô phải liền nhau từ 1');
      if (new Set(faces.map(f => f.path)).size !== faces.length) wrong.push('một lớp nằm ở hai ô');
      if (twice && faces.filter(f => f.name === twice).length !== 2) wrong.push(`phải có đủ hai mặt cùng tên ${twice}`);
      return wrong;
    },
  })));
}
