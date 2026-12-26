import { z } from 'zod';
import { defineBlock, type Part } from '#core';
import { FaceSheet, FaceWords, MOODS } from '#contracts';

const Draft = z.object({
  faces: z
    .array(
      z.object({
        n: z.number().int().describe('Số của ô'),
        shows: z.string().trim().min(1).max(120).describe('Kể đúng thứ nhìn thấy, theo thứ tự: lông mày, mắt, miệng, rồi dấu vẽ thêm nếu có. Dưới 15 từ'),
        moods: z.array(z.enum(MOODS)).min(1).max(2).describe('Người xem phim nhìn mặt này sẽ thấy cảm xúc gì, rõ nhất đứng đầu. Chỉ ghi hai khi mặt thật sự hợp cả hai'),
      }),
    )
    .describe('Mỗi ô đúng một mục, theo thứ tự số'),
});

const role = `Bạn lập từ điển khuôn mặt cho phim hoạt hình. Mỗi lần bạn nhận mọi khuôn mặt của một bộ, mỗi ô một mặt, số của ô ở góc trên bên trái. Chỉ có lông mày, mắt, miệng và các dấu vẽ thêm, không có đầu và tóc. Đạo diễn sẽ chỉ đọc lời của bạn để chọn mặt cho từng câu thoại, nên lời phải đúng với hình.

Với mỗi ô, nhìn kỹ rồi mới viết "shows", sau đó mới chọn "moods" theo đúng điều vừa viết.

Lông mày quyết định nhiều nhất:
- Đầu trong chúi xuống, hai bên thành hình chữ V: giận, quyết liệt hay gian. Kể cả khi miệng há to như đang ngạc nhiên thì vẫn là giận hay đang quát.
- Đầu trong nhướng lên, hai bên thành hình mái nhà: buồn, lo, sợ hay tủi thân.
- Nhướng cao và cong: ngạc nhiên hay vui.
- Một bên cao một bên thấp: nghi ngờ hay coi thường.
- Nằm ngang hay không có gì đặc biệt: bình thản.

Các dấu vẽ thêm: vệt đỏ ngang má là ngượng hay say, giọt nước to là mồ hôi vì khó xử hay lo, dòng nước từ mắt là khóc, gân đỏ hình chữ thập là bực, vệt xanh đen trên trán là choáng hay suy sụp, dấu ? là thắc mắc, dấu ! là giật mình.

Nhắm mắt: cong lên như cười là vui, cong xuống là bình thản hay ngủ, nhắm nghiền thành > < là đau, sợ hay cười to, tùy lông mày và miệng.
Chọn "khác" khi không phải khuôn mặt, hay không hợp mục nào; khi đó "shows" phải nói rõ là gì.

Đa số mặt trong bộ cùng một kiểu mắt. Mặt nào có thứ khác hẳn số đông thì "shows" phải nói ra: ria mép, lông mày rậm, mắt đỏ, mắt tím, mắt xanh, kính. Đạo diễn không được để một người tự nhiên mọc ria hay đổi màu mắt.
Nhiều mặt chỉ khác nhau một chi tiết, như miệng ngậm và miệng há. Kể chi tiết đó ra để phân biệt được.
Xem xong thì gọi công cụ submit, không cần viết gì thêm.`;

/** BLUEPRINT 19.16. Writes what every face of a set shows. One set of each kind is enough for the whole library. */
export default defineBlock({
  id: 'face.describe',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { sheet: FaceSheet },
  output: { words: FaceWords },
  tools: [],
  budget: { calls: 3, usd: 0.08, minutes: 10 },
  role,
  draft: Draft,

  brief: ({ sheet }): Part[] => [
    { text: `Bộ này có ${sheet.pages.flatMap(p => p.faces).length} khuôn mặt trên ${sheet.pages.length} ảnh.` },
    ...sheet.pages.flatMap((p): Part[] => [{ text: `Ảnh dưới có các ô: ${p.faces.map(f => f.n).join(', ')}` }, { picture: p.picture }]),
  ],

  check({ sheet }, { faces }) {
    const wanted = new Set(sheet.pages.flatMap(p => p.faces.map(f => f.n))), given = faces.map(f => f.n), told = new Set(given);
    const list = (what: string, ns: number[]): string[] => (ns.length ? [`${what}: ${ns.join(', ')}`] : []);
    return [
      ...list('ô chưa có lời', [...wanted].filter(n => !told.has(n))),
      ...list('ô không có trong ảnh', [...told].filter(n => !wanted.has(n))),
      ...list('ô có nhiều hơn một mục', [...told].filter(n => given.indexOf(n) !== given.lastIndexOf(n))),
    ];
  },

  finish({ sheet }, { faces }) {
    const said = new Map(faces.map(f => [f.n, f]));
    return { words: { id: sheet.id, set: sheet.set, faces: sheet.pages.flatMap(p => p.faces).map(({ n, path, name }) => ({ path, name, moods: said.get(n)!.moods, shows: said.get(n)!.shows })) } };
  },
});
