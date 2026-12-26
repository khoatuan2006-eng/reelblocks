import { z } from 'zod';
import { defineBlock, listOf } from '#core';
import { FileId, LibraryFile, NeedId, StoryFacts } from '#contracts';
import type { Found } from '#knowledge';

/** Files for one need. */
const EACH = 6;
/** Every new file costs one look of a model, once and for all films. A long story may take more, or its last needs would get none. */
const MOST = 40, SURE = 3;

const Draft = z.object({
  finds: z
    .array(
      z.object({
        need: NeedId,
        files: z.array(FileId).max(EACH).describe(`Tối đa ${EACH} mã file đáng mở ra xem, hợp nhất đứng đầu. Để trống khi đã tìm mà không tên nào đáng mở`),
      }),
    )
    .describe('Mỗi thứ truyện cần có đúng một mục'),
});

const role = `Bạn đi tìm tranh cho phim hoạt hình dựng từ truyện chữ. Kho có hàng nghìn file tranh mà phần lớn chưa ai mở, chỉ biết mỗi tên file. Với mỗi thứ truyện cần có hình, bạn chọn ra những file có thể là nó.

Sau bạn, từng file được mở ra, một người xem hình và tả lại, rồi người chọn vai nhìn hình mới quyết định. Bạn chỉ đọc tên nên không chốt gì cả. Bỏ sót file đúng thì phim thiếu hình, đưa thừa một file thì chỉ tốn một lần xem.

# Cách làm
1. Đọc hết danh sách. Nghĩ xem người ta sẽ đặt tên file là gì cho mỗi thứ.
2. Tìm bằng library.search. Nó so nghĩa chứ không so chữ và hiểu nhiều thứ tiếng, nhưng tên file hầu hết là tiếng Trung, nên hỏi bằng tiếng Trung thì sát nhất. Mỗi thứ hỏi vài cách: tên thường gọi, tên khác, thứ cùng loại. Một lượt gọi được nhiều lần tìm, nên tìm cho nhiều thứ cùng lúc.
3. Đọc các tên trả về. Thứ nào chưa thấy tên hợp thì hỏi lại bằng cách khác: loại rộng hơn, nơi hay có nó, tên riêng viết kiểu khác.
4. Gọi submit.

# Chọn file nào
- Tên file có dấu phẩy là một file gồm nhiều món: "戒指，手表，U盘" có cả chiếc đồng hồ. File như vậy cũng đáng mở.
- Vai có tên tuổi thì tìm đúng nhân vật ấy. Vai do truyện đặt ra thì tìm người hợp giới tính, tuổi, thời đại, thân phận.
- Nơi chốn thì để ý thời đại và giờ trong ngày. Thời tiết thì không cần có trong tên: mưa, tuyết, sương được vẽ thêm bằng hiệu ứng, nên tìm đúng nơi trước, nơi đó khô ráo cũng lấy.
- Đồ vật ở trạng thái đặc biệt, như tờ thư đã mở hay cốc vỡ, thì tìm đúng trạng thái đó trước, rồi tới vật cùng tên.
- Kết quả luôn có đủ số dòng, kể cả khi kho không có. Tên không dính dáng gì thì đừng lấy.`;

/**
 * BLUEPRINT 19.14. Finds the files worth looking at for what the story needs, by the meaning of their names. They are
 * then opened and described by a model that sees them. Without it "the library has none" often means "nobody has looked".
 */
export default defineBlock({
  id: 'asset.scout',
  version: 3,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { story: StoryFacts },
  /** `fresh`: those of the files that nobody has described yet. The others are on the shelf already. */
  output: { files: listOf(LibraryFile), fresh: listOf(LibraryFile) },
  tools: ['library.search', 'library.file'],
  budget: { calls: 8, usd: 0.15, minutes: 15 },
  role,
  draft: Draft,

  brief({ story }) {
    const kinds = { role: 'vai', place: 'nơi chốn', prop: 'đồ vật' }, called = new Map(story.needs.map(n => [n.id, n.name]));
    const lines = story.needs.map(n => {
      const said = n.quotes.length ? ` Lời truyện: ${n.quotes.slice(0, 2).map(q => `"${q}"`).join(' ')}` : '';
      return `- ${n.id} [${n.kind}: ${kinds[n.kind]}] ${n.name}${n.usedBy ? `, của ${called.get(n.usedBy)}` : ''}. ${n.looks}.${said}`;
    });
    return [{ text: [`Truyện cần ${story.needs.length} thứ có hình:`, ...lines].join('\n') }];
  },

  async check({ story }, { finds }, desk) {
    const wanted = story.needs.map(n => n.id), asked = new Set(desk.calls.filter(c => c.tool === 'library.search').map(c => c.input.need));
    const ids = [...new Set(finds.flatMap(f => f.files))], found = await Promise.all(ids.map(id => desk.tool<Found | null>('library.file', { id })));
    return [
      ...wanted.filter(id => finds.filter(f => f.need === id).length !== 1).map(id => `${id} phải có đúng một mục trong "finds"`),
      ...finds.filter(f => !wanted.includes(f.need)).map(f => `truyện không cần thứ nào mang mã ${f.need}`),
      ...finds.filter(f => wanted.includes(f.need) && !f.files.length && !asked.has(f.need)).map(f => `${f.need} để trống mà chưa tìm lần nào`),
      ...ids.filter((_, i) => !found[i]).map(id => `kho không có file ${id}`),
    ];
  },

  async finish({ story }, { finds }, { tool }) {
    const byNeed = new Map(finds.map(f => [f.need, f.files]));
    // The best one for every need comes before the second best for any.
    const inTurn = Array.from({ length: EACH }, (_, i) => story.needs.flatMap(n => byNeed.get(n.id)![i] ?? [])).flat();
    const files = await Promise.all([...new Set(inTurn)].slice(0, Math.max(MOST, SURE * story.needs.length)).map(id => tool<Found | null>('library.file', { id })));
    const found = files.filter(f => f !== null);
    return { files: found.map(f => f.file), fresh: found.filter(f => !f.described).map(f => f.file) };
  },
});
