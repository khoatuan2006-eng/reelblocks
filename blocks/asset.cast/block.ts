import { z } from 'zod';
import { defineBlock, type Desk } from '#core';
import { Acts, AssetNeed, CardId, CastChoice, Kept, type AssetCard, type Taken } from '#contracts';

const Text = z.string().trim().min(1);

const Draft = z.strictObject({
  card: CardId.nullable().describe('Mã thẻ được chọn, hoặc null khi kho không có thứ đúng'),
  faces: z
    .object({ card: CardId, set: Text })
    .nullable()
    .describe('Chỉ dùng khi nhân vật được chọn "chưa có mặt, phải mượn một bộ mặt chung": thẻ loại faces và tên bộ mặt của nó. Còn lại để null.'),
  why: Text.describe('Vì sao chọn, hoặc vì sao không có thứ nào đúng. Nói bằng điều nhìn thấy trên hình.'),
  passed: z.array(z.object({ card: CardId, why: Text })).describe('Các ứng viên sát nhất đã xem mà không chọn, và vì sao. Không mở món nào thì để trống.'),
});

const role = `Bạn chọn diễn viên, bối cảnh và đạo cụ cho phim hoạt hình dựng từ truyện chữ. Mỗi lần bạn nhận một thứ mà truyện cần có hình, và phải tìm trong kho tranh có sẵn thứ hợp nhất với nó.

Cách làm:
1. Đọc nhu cầu và lời truyện. Nghĩ xem người xem sẽ trông đợi thấy gì: là ai, thời nào, tuổi, dáng vẻ, trang phục.
2. Gọi assets.discover với kind phù hợp. Luôn hỏi tên file bằng tiếng Trung (chinese), hình bằng tiếng Anh (english). Ảnh nhiều món được tách theo từng ô. Kho xếp theo kệ như thư viện. Chọn kệ (groups) trước, ví dụ con mèo thật ở kệ "động vật": chỉ món trên kệ đó được xem, món sát nhất ở trang 1, lật page để xem tiếp. Mỗi lượt có sổ tra tên, ghi tên đã hỏi đang ở kệ nào. Tên có ở kệ khác thì sang kệ đó. Ngay lượt đầu ghi đủ tên riêng, tên đồng nghĩa và tên chung.
3. Nhìn bảng khoảng 20 hình đánh số rồi mở ứng viên tốt nhất bằng assets.view. Có thể dùng assets.compare để so riêng các mã. Chỉ đưa vào passed những mã đã mở bằng view hay compare. Tin vào hình hơn tên file. Khi phải mượn mặt thì tìm với kind faces.
4. Chọn theo mục đích sử dụng. Đáp ứng những điều phải có trước, ưu tiên điều nên có giữa các ứng viên phù hợp. Submit mã đã xem hoặc null. Chỉ món được chọn mới cần viết thẻ chi tiết.

Thế nào là đúng:
- Người xem nhìn vào phải tin đó chính là thứ truyện nói tới. Nhân vật có tên tuổi thì phải ra đúng nhân vật ấy. Nhân vật do truyện đặt ra thì hợp giới tính, tuổi, thời đại, thân phận là được.
- Người thường phải là người thường: không dùng hình nộm, robot, bóng đen hay thân hình một màu để đóng người.
- Vai "phải diễn nét mặt" thì cần người đổi được nét mặt: thẻ có bộ mặt riêng, hoặc mượn được một bộ mặt chung. Thẻ ghi "mặt vẽ liền" chỉ có một vẻ mặt suốt phim, nên chỉ lấy khi trong kho không còn ai khác hợp giới tính, tuổi và thời đại. Trang phục hay kiểu dáng kém khớp hơn một chút mà diễn được thì vẫn hơn. Lấy người mặt vẽ liền thì nói rõ điều đó ở "why".
- Đồ vật có tên riêng hoặc hình dáng riêng thì phải ra đúng vật đó. Món cùng loại không thay được: thanh kiếm khác không phải là thanh kiếm ấy, vệt chém không phải là thanh kiếm.
- Đồ vật phải đúng trạng thái truyện cần: tờ thư đã mở khác phong thư còn niêm, cốc vỡ khác cốc nguyên.
- Nơi chốn phải hợp thời đại và giờ trong ngày, và có chỗ cho nhân vật đứng. Nơi chốn chỉ lấy thẻ loại place, còn vai và đồ vật thì không: place là tranh nền phủ kín khung hình.
- Thời tiết không cần có sẵn trong tranh nơi chốn: mưa, tuyết, sương, gió, lá rơi, tia nắng đều được vẽ thêm bằng hiệu ứng. Truyện cần cổng trường trong mưa thì cổng trường khô ráo là đúng. Trong những nơi đúng như nhau, lấy nơi đã vẽ sẵn thời tiết ấy, rồi tới nơi trời âm u. Hiệu ứng chỉ thêm được chứ không xóa được: trời tạnh thì không lấy tranh đã vẽ mưa.
- Ánh sáng và hơi nóng của vật cũng do đạo diễn vẽ thêm: hoa phát sáng, kiếm tỏa hào quang, bát canh bốc hơi. Vật đúng hình mà không sáng, không bốc hơi thì vẫn là đúng, đừng loại vì điều đó. Chỉ xét chính vật ấy có đúng là thứ truyện nói tới không.

Chỉ lấy tranh có sẵn trong kho, dùng được ngay cho mục đích và các điều phải có. Không đổi màu, xóa chi tiết, ghép đồ, làm vỡ hay vẽ thêm để biến món khác thành thứ cần tìm. Ví dụ, Mun phải có lông đen thì không lấy mèo trắng để đổi màu. Thiếu riêng một điều nên có vẫn được chọn.
Khi đã thấy thứ rõ ràng đúng thì nộp luôn.
Kho không có thì dừng sớm. Xem đúng kệ một lần, không hình nào đúng điều phải có và sổ tra tên không chỉ sang kệ khác, thì nộp null ngay. Đừng tìm lại bằng từ khác, đừng lật thêm trang, đừng mở món gần giống. Món nằm trong file nhiều đồ có thể không có tên, nên với đồ vật thì tin vào hình.
Nếu không có, trả card và faces đều là null và ghi lý do. Không chọn tạm món sai.
Khi nhận góp ý, tìm lại theo yêu cầu của người dùng trong phạm vi tranh có sẵn. Nếu họ chỉ một thẻ, hãy mở thẻ đó để kiểm tra. Vẫn áp dụng giới hạn trên khi chọn lại.`;

/** BLUEPRINT 19.6. Finds what plays one need of the story, by looking and not by name, or says the library has nothing. */
export default defineBlock({
  id: 'asset.cast',
  version: 13,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { need: AssetNeed, acts: Acts, kept: Kept },
  output: { choice: CastChoice },
  tools: ['assets.discover', 'assets.compare', 'assets.view', 'assets.card', 'assets.chosen', 'assets.cut'],
  finishAfterThink: true,
  budget: { calls: 12, usd: 0.3, minutes: 10 },
  role,
  draft: Draft,

  // Someone who looked otherwise in every episode would be nobody. The user may still ask for another.
  skip: ({ need, kept }) => (kept ? { choice: { need, asset: kept, why: 'Dùng lại từ tập trước.', mend: null, before: null, passed: [] } } : undefined),

  brief({ need, acts }) {
    const kind = { role: 'Vai', place: 'Nơi chốn', prop: 'Đạo cụ' }[need.kind];
    return [
      {
        text: [
          `${kind}: ${need.name}`,
          `Truyện tả: ${need.looks}`,
          `Mục đích: ${need.purpose ?? need.quotes[0] ?? need.looks}`,
          `Phải có: ${need.must?.join(' • ') || 'Theo mô tả'}`,
          `Nên có: ${need.nice?.join(' • ') || 'Không yêu cầu thêm'}`,
          ...(need.usedBy ? [`Thuộc về vai: ${need.usedBy}`] : []),
          ...(acts.length ? [`Phải diễn nét mặt:\n${acts.map(a => `- ${a}`).join('\n')}`] : []),
          ...(need.quotes.length ? [`Lời truyện có nhắc tới:\n${need.quotes.map(q => `- ${q}`).join('\n')}`] : []),
        ].join('\n'),
      },
    ];
  },

  async check({ need }, { card: id, faces, passed }, desk) {
    const viewed = new Set(desk.calls.filter(c => c.tool === 'assets.view').flatMap(c => c.input.ids as string[]));
    const looked = new Set([...viewed, ...desk.calls.filter(c => c.tool === 'assets.compare').flatMap(c => c.input.ids as string[])]);
    const unseen = passed.filter(p => !looked.has(p.card)).map(p => `${p.card} trong "passed" chưa từng được xem`);
    if (!desk.calls.some(c => c.tool === 'assets.discover' && c.input.kind === need.kind) && !desk.notes.length) {
      unseen.push('Phải tìm bằng assets.discover đúng kind trước khi nộp');
    }
    if (new Set(passed.map(p => p.card)).size !== passed.length || passed.some(p => p.card === id)) {
      unseen.push('Các mã trong passed phải khác nhau và khác món được chọn');
    }
    if (id === null) {
      return [
        ...unseen,
        ...(faces ? ['không chọn thẻ nào thì "faces" phải là null'] : []),
      ];
    }
    if (!viewed.has(id)) return [...unseen, `chưa mở ${id} bằng assets.view nên chưa được chọn`];
    const card = await cardOf(desk, id);
    const wrong = (): string[] => {
      if (card.kind === 'faces') return [`${id} chỉ có mặt rời, không đóng được "${need.name}"`];
      if (!('preview' in card) && (need.kind === 'place') !== (card.kind === 'place')) return [need.kind === 'place' ? `${id} không phải thẻ place: đặt làm nơi chốn thì khung hình bị hở` : `${id} là tranh nền phủ kín khung hình, không đóng được "${need.name}"`];
      if (need.kind === 'role' && card.faceSource === 'none') return [`${id} có đầu trống mà không ghép mặt được`];
      return [];
    };
    return [...unseen, ...wrong(), ...(await wrongFaces(desk, card, faces))];
  },

  async finish({ need }, { card, faces, why, passed }, desk) {
    if (card) {
      const chosen = await desk.tool<AssetCard>('assets.chosen', { id: card });
      if (chosen.id !== card || chosen.kind === 'faces' || (need.kind === 'place') !== (chosen.kind === 'place')) {
        throw Error('Thẻ đã tả không khớp món đã chọn: ' + chosen.name);
      }
      if (need.kind === 'role' && chosen.faceSource === 'none') throw Error('Không có mặt để diễn: ' + chosen.name);
      if (chosen.faceSource === 'shared' && !faces) throw Error('Thiếu bộ mặt chung cho ' + chosen.name);
    }
    const asset = card === null ? null : await desk.tool<Taken>('assets.cut', { card, faces });
    if (asset && asset.card.id !== card) throw Error('Hình tách từ kho không khớp thẻ đã chọn: ' + card);
    const others = await Promise.all(passed.map(async p => {
      const { name, seen } = await cardOf(desk, p.card);
      return { ...p, name, seen: seen[0]! };
    }));
    return { choice: { need, asset, why, mend: null, before: null, passed: others } };
  },
});

const cardOf = (desk: Desk, id: string): Promise<AssetCard> => desk.tool('assets.card', { id });

async function wrongFaces(desk: Desk, card: AssetCard, faces: z.infer<typeof Draft>['faces']): Promise<string[]> {
  if (card.faceSource !== 'shared') return faces ? [`${card.id} không cần mượn mặt nên "faces" phải là null`] : [];
  if (!faces) return [`${card.id} chưa có mặt: phải chọn một bộ mặt chung ở "faces" (tìm với kind "faces")`];
  const from = await cardOf(desk, faces.card).catch(() => undefined);
  if (from?.kind !== 'faces') return [`${faces.card} không phải thẻ loại faces`];
  return from.faceSets.includes(faces.set) ? [] : [`${faces.card} không có bộ mặt "${faces.set}". Có: ${from.faceSets.join(', ')}`];
}
