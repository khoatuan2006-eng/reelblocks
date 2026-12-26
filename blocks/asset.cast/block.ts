import { z } from 'zod';
import { defineBlock, type Desk } from '#core';
import { Acts, AssetNeed, CardId, CastChoice, type AssetCard, type Taken } from '#contracts';

const Text = z.string().trim().min(1);
const NEAREST = 2;

const Draft = z.object({
  card: CardId.nullable().describe('Mã thẻ được chọn, hoặc null khi kho không có thứ đúng'),
  faces: z
    .object({ card: CardId, set: Text })
    .nullable()
    .describe('Chỉ dùng khi nhân vật được chọn "chưa có mặt, phải mượn một bộ mặt chung": thẻ loại faces và tên bộ mặt của nó. Còn lại để null.'),
  mend: Text.nullable().describe('Cần sửa gì trên hình để thành đúng thứ truyện cần, hoặc null khi hình đã đúng hay không chọn thẻ nào.'),
  why: Text.describe('Vì sao chọn, hoặc vì sao không có thứ nào đúng. Nói bằng điều nhìn thấy trên hình.'),
  passed: z.array(z.object({ card: CardId, why: Text })).describe('Các ứng viên sát nhất đã xem mà không chọn, và vì sao. Khi card là null thì ghi ít nhất 2 thẻ gần nhất.'),
});

const role = `Bạn chọn diễn viên, bối cảnh và đạo cụ cho phim hoạt hình dựng từ truyện chữ. Mỗi lần bạn nhận một thứ mà truyện cần có hình, và phải tìm trong kho tranh có sẵn thứ hợp nhất với nó.

Cách làm:
1. Đọc nhu cầu và lời truyện. Nghĩ xem người xem sẽ trông đợi thấy gì: là ai, thời nào, tuổi, dáng vẻ, trang phục.
2. Tìm bằng assets.search với nhiều cách gọi: tên riêng, tên tiếng Trung, ngoại hình, loại vật. Thẻ do người khác viết nên họ có thể dùng từ khác bạn. Lần đầu chưa thấy thì đổi từ, bỏ bớt điều kiện, tìm theo loại rộng hơn.
3. Xem hình. Dùng assets.compare để loại nhanh, rồi assets.view để xem kỹ những thẻ đáng chọn. Tin vào hình, không tin vào tên.
4. Chọn, rồi gọi submit.

Thế nào là đúng:
- Người xem nhìn vào phải tin đó chính là thứ truyện nói tới. Nhân vật có tên tuổi thì phải ra đúng nhân vật ấy. Nhân vật do truyện đặt ra thì hợp giới tính, tuổi, thời đại, thân phận là được.
- Người thường phải là người thường: không dùng hình nộm, robot, bóng đen hay thân hình một màu để đóng người.
- Vai "phải diễn nét mặt" thì cần người đổi được nét mặt: thẻ có bộ mặt riêng, hoặc mượn được một bộ mặt chung. Thẻ ghi "mặt vẽ liền" chỉ có một vẻ mặt suốt phim, nên chỉ lấy khi trong kho không còn ai khác hợp giới tính, tuổi và thời đại. Trang phục hay kiểu dáng kém khớp hơn một chút mà diễn được thì vẫn hơn. Lấy người mặt vẽ liền thì nói rõ điều đó ở "why".
- Đồ vật có tên riêng hoặc hình dáng riêng thì phải ra đúng vật đó. Món cùng loại không thay được: thanh kiếm khác không phải là thanh kiếm ấy, vệt chém không phải là thanh kiếm.
- Đồ vật phải đúng trạng thái truyện cần: tờ thư đã mở khác phong thư còn niêm, cốc vỡ khác cốc nguyên.
- Nơi chốn phải hợp thời đại và giờ trong ngày, và có chỗ cho nhân vật đứng. Nơi chốn chỉ lấy thẻ loại place, còn vai và đồ vật thì không: place là tranh nền phủ kín khung hình.
- Thời tiết không cần có sẵn trong tranh nơi chốn: mưa, tuyết, sương, gió, lá rơi, tia nắng đều được vẽ thêm bằng hiệu ứng. Truyện cần cổng trường trong mưa thì cổng trường khô ráo là đúng. Trong những nơi đúng như nhau, lấy nơi đã vẽ sẵn thời tiết ấy, rồi tới nơi trời âm u. Hiệu ứng chỉ thêm được chứ không xóa được: trời tạnh thì không lấy tranh đã vẽ mưa.

Hình sửa được. Có người khác sửa hình theo lời bạn ghi ở "mend", và chỉ làm được bốn việc: đổi màu, bỏ bớt một chi tiết, ghép thêm một món khác có trong kho, đập một món còn nguyên thành mảnh vỡ.
- Kho không có thứ đúng sẵn, mà có một món cùng loại chỉ sai đúng ở những điều đó, thì chọn nó và ghi ở "mend" cần sửa gì. Ví dụ: truyện cần mèo đen, kho có mèo trắng: "Đổi lông trắng thành đen, giữ mắt, mũi và vòng cổ".
- Đúng sẵn luôn hơn phải sửa. Kiểu dáng, tư thế, khuôn mặt, tuổi, chất liệu, chữ viết và nét vẽ thì không sửa được. Đồ vật có tên riêng cũng không làm ra từ món khác.
- Đừng sửa điều truyện không đòi: hình đã đúng thì mend là null.

Kho không có thứ đúng mà cũng không sửa ra được thì trả card là null. Đó là câu trả lời tốt: người dùng sẽ được báo để bổ sung. Lấy tạm một thứ na ná thì phim sai mà không ai biết.
Khi đã thấy thứ rõ ràng đúng thì nộp luôn, không cần tìm thêm.
Khi bài bị trả lại, lời của người dùng đứng trên mọi điều ở trên: họ bảo lấy thứ khác thay được thì tìm thứ đó, họ chỉ đúng một thẻ thì mở thẻ đó ra xem rồi chọn nó, chỗ nào khác truyện mà sửa được thì vẫn ghi ở mend, trừ khi họ bảo giữ nguyên. Họ góp ý về hình đã sửa thì ghi lại mend theo lời họ.`;

/** BLUEPRINT 19.6. Finds what plays one need of the story, by looking and not by name, or says the library has nothing. */
export default defineBlock({
  id: 'asset.cast',
  version: 6,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { need: AssetNeed, acts: Acts },
  output: { choice: CastChoice },
  tools: ['assets.search', 'assets.compare', 'assets.view', 'assets.card', 'assets.cut'],
  budget: { calls: 12, usd: 0.3, minutes: 10 },
  role,
  draft: Draft,

  brief({ need, acts }) {
    const kind = { role: 'Vai', place: 'Nơi chốn', prop: 'Đạo cụ' }[need.kind];
    return [
      {
        text: [
          `${kind}: ${need.name}`,
          `Truyện tả: ${need.looks}`,
          ...(need.usedBy ? [`Thuộc về vai: ${need.usedBy}`] : []),
          ...(acts.length ? [`Phải diễn nét mặt:\n${acts.map(a => `- ${a}`).join('\n')}`] : []),
          ...(need.quotes.length ? [`Lời truyện có nhắc tới:\n${need.quotes.map(q => `- ${q}`).join('\n')}`] : []),
        ].join('\n'),
      },
    ];
  },

  async check({ need }, { card: id, faces, mend, passed }, desk) {
    const viewed = new Set(desk.calls.filter(c => c.tool === 'assets.view').flatMap(c => c.input.ids as string[]));
    const looked = new Set([...viewed, ...desk.calls.filter(c => c.tool === 'assets.compare').flatMap(c => c.input.ids as string[])]);
    const unseen = passed.filter(p => !looked.has(p.card)).map(p => `${p.card} trong "passed" chưa từng được xem`);
    if (id === null) {
      return [
        ...unseen,
        ...(mend ? ['không chọn thẻ nào thì "mend" phải là null'] : []),
        ...(faces ? ['không chọn thẻ nào thì "faces" phải là null'] : []),
        ...(passed.length >= NEAREST ? [] : [`không chọn được thì ghi vào "passed" ít nhất ${NEAREST} thẻ gần nhất đã xem`]),
      ];
    }
    if (!viewed.has(id)) return [...unseen, `chưa mở ${id} bằng assets.view nên chưa được chọn`];
    const card = await cardOf(desk, id);
    const wrong = (): string[] => {
      if (card.kind === 'faces') return [`${id} chỉ có mặt rời, không đóng được "${need.name}"`];
      if ((need.kind === 'place') !== (card.kind === 'place')) return [need.kind === 'place' ? `${id} không phải thẻ place: đặt làm nơi chốn thì khung hình bị hở` : `${id} là tranh nền phủ kín khung hình, không đóng được "${need.name}"`];
      if (need.kind === 'role' && card.faceSource === 'none') return [`${id} có đầu trống mà không ghép mặt được`];
      return [];
    };
    return [...unseen, ...wrong(), ...(await wrongFaces(desk, card, faces))];
  },

  async finish({ need }, { card, faces, mend, why, passed }, desk) {
    const asset = card === null ? null : await desk.tool<Taken>('assets.cut', { card, faces });
    const others = await Promise.all(passed.map(async p => {
      const { name, seen } = await cardOf(desk, p.card);
      return { ...p, name, seen: seen[0]! };
    }));
    return { choice: { need, asset, why, mend, before: null, passed: others } };
  },
});

const cardOf = (desk: Desk, id: string): Promise<AssetCard> => desk.tool('assets.card', { id });

async function wrongFaces(desk: Desk, card: AssetCard, faces: z.infer<typeof Draft>['faces']): Promise<string[]> {
  if (card.faceSource !== 'shared') return faces ? [`${card.id} không cần mượn mặt nên "faces" phải là null`] : [];
  if (!faces) return [`${card.id} chưa có mặt: phải chọn một bộ mặt chung ở "faces" (tìm với kinds ["faces"])`];
  const from = await cardOf(desk, faces.card).catch(() => undefined);
  if (from?.kind !== 'faces') return [`${faces.card} không phải thẻ loại faces`];
  return from.faceSets.includes(faces.set) ? [] : [`${faces.card} không có bộ mặt "${faces.set}". Có: ${from.faceSets.join(', ')}`];
}
