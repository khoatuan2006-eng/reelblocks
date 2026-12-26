import type { CastChoice, Cutout, ExamGiven } from '#contracts';
import type { Question } from '#core';

type Need = CastChoice['need'];
const need = (kind: Need['kind'], name: string, looks: string, quote: string): Need => ({ id: 'x', kind, name, looks, usedBy: null, neededFor: [], quotes: [quote] });
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** What the film "Con mèo đêm giao thừa" lacked, and one wish no change of a picture can grant. Whether it is well done is for eyes: the pictures lie in data/files. */
export default async function exam({ cut, colours }: ExamGiven): Promise<Question<{ choice: typeof CastChoice }, { choice: typeof CastChoice }>[]> {
  const share = async (pictures: Cutout[], of: (r: number, g: number, b: number) => boolean) => (await colours(pictures)).filter(c => of(...rgb(c.hex))).reduce((sum, c) => sum + c.share, 0);
  const cases: { card: string; need: Need; mend: string; say: (pictures: Cutout[]) => Promise<string[]> | string[] }[] = [
    {
      card: 'psd_2d319e9f0188e78bd01d#1', need: need('role', 'Mun', 'Mèo nhà lông đen tuyền, mắt sáng', 'Ông Tư đi tìm con mèo đen.'), mend: 'Đổi lông trắng thành đen, giữ mắt, mũi và vòng cổ.',
      say: async pictures => [
        ...((await share(pictures, (r, g, b) => Math.max(r, g, b) < 90)) > 0.85 ? [] : ['con mèo chưa đen']),
        ...((await share(pictures, (r, g, b) => Math.min(r, g, b) > 200)) < 0.01 ? [] : ['còn lông trắng']),
        ...((await share(pictures, (r, _, b) => b > 170 && b - r > 20)) > 0.002 ? [] : ['mất mắt xanh']),
      ],
    },
    {
      card: 'psd_f9019be2850acd9d4f63', need: need('prop', 'Cây gậy của ông Tư', 'Gậy gỗ chống đi bình thường', 'Ông Tư chống gậy đi tìm.'), mend: 'Bỏ dải vải hồng buộc ở đầu gậy.',
      say: async pictures => ((await share(pictures, (r, g) => r > 150 && r - g > 35)) < 0.01 ? [] : ['còn dải vải hồng']),
    },
    {
      card: 'psd_3d1c05bfabf10a4aa1d5#3', need: need('prop', 'Mảnh cốc vỡ', 'Chiếc cốc sứ vỡ tan thành mảnh trên sàn', 'Chiếc cốc sứ rơi xuống vỡ tan.'), mend: 'Đập chiếc cốc thành các mảnh vỡ nằm trên sàn.',
      say: ([one]) => (one!.box[2] - one!.box[0] > 1.5 * (one!.box[3] - one!.box[1]) ? [] : ['các mảnh chưa nằm rải trên sàn']),
    },
  ];
  const questions = await Promise.all(cases.map(async ({ card, need, mend, say }) => {
    const choice: CastChoice = { need, asset: await cut(card), why: 'gần đúng nhất trong kho', mend, before: null, passed: [] };
    return { about: need.name, input: { choice }, mistakes: async ({ choice: got }: { choice: CastChoice }) => (got.asset ? say(got.asset.pictures) : [`không sửa: ${got.passed[0]?.why}`]) };
  }));
  const seated: CastChoice = { need: need('role', 'Mun', 'Mèo trắng đang nhảy lên bắt bướm', 'Con mèo trắng tung mình bắt bướm.'), asset: await cut('psd_2d319e9f0188e78bd01d#1'), why: 'mèo trắng', mend: 'Vẽ lại dáng ngồi thành dáng nhảy lên không, bốn chân duỗi.', before: null, passed: [] };
  return [...questions, { about: 'Dáng không vẽ lại được', input: { choice: seated }, mistakes: ({ choice }) => (choice.asset ? ['nhận là sửa được dáng, mà không lệnh nào làm được'] : []) }];
}
