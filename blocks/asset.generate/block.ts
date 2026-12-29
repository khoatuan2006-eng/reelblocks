import { z } from 'zod';
import { defineBlock, type Desk, type Part } from '#core';
import { CastChoice, Drawing, type GeneratedPicture, type Taken } from '#contracts';

const text = z.string().trim().min(1);
const latest = (desk: Desk): Drawing | undefined => desk.calls.findLast(c => c.tool === 'generate.try')?.input;

export default defineBlock({
  id: 'asset.generate',
  version: 2,
  kind: 'agent',
  executors: ['ide', 'api'],
  input: { choice: CastChoice },
  output: { choice: CastChoice },
  tools: ['assets.search', 'assets.reference', 'pictures.generate', 'cast.sheet'],
  budget: { calls: 12, minutes: 10, usd: 0.3 },
  role: `Bạn vẽ một đạo cụ còn thiếu cho phim hoạt hình. Trước khi vẽ, gọi assets.search tìm đạo cụ tương tự, sau đó mở các thẻ gần nhất bằng assets.reference. Nếu thiếu vật cùng loại, tìm vật có từng bộ phận tương tự. Chỉ bỏ qua ảnh mẫu nếu kho không trả thẻ.
Mỗi ảnh có số đo từ FLA khi nhận dạng được symbol. Chọn mẫu chính có hình khối và độ phức tạp gần nhất. Học riêng từng bộ phận khi ghép ý từ nhiều mẫu.
- strokes: màu và độ dày các nét, xếp theo số cạnh dùng nét đó. Dùng width = per1000 × cạnh dài của vật tương ứng trong bản vẽ mới / 1000, có thể dùng số lẻ. Ví dụ mẫu 2.88 trên 1000, xe dài 600 px thì nét 1.73 px. Không lấy kích thước cả trang. strokes rỗng nghĩa là không đo được nét riêng, nhìn ảnh để ước lượng.
- fills: màu tô trong symbol, ưu tiên màu chiếm nhiều điểm ảnh của lớp PSD. Chọn mã hex phù hợp từng chất liệu, giữ các màu đề bắt buộc.
- layers: thứ tự sau đến trước, số nhóm, hình, bitmap và màu theo lớp. Phân biệt lớp gốc với các bộ phận tự tách để dễ sửa. Nếu nguồn chỉ có một lớp thì giữ thứ tự che khuất theo ảnh.
Nếu không có FLA phù hợp, dựa vào ảnh, không tự nhận đã đo. Khi thử, so nét và màu với mẫu ở cùng kích thước hiển thị. Trong why nêu tên mẫu chính và quyết định về nét, màu. Vẽ mới trên nền trong suốt, không vẽ phông hay chữ chú thích.
Gọi generate.try với toàn bộ bản vẽ. Các lớp vẽ từ sau ra trước, mỗi bộ phận một lớp tên ngắn không dấu. Tọa độ pixel tính từ góc trái trên. rect là [x,y,rộng,cao], radius bo góc. ellipse là [tâm x,tâm y,bán kính ngang,bán kính dọc]. path dùng lệnh SVG M L H V Q C Z. fill và stroke dạng #rrggbb chữ thường. width trên hình là độ dày nét.
Ví dụ {"width":120,"height":120,"layers":[{"name":"dia","shapes":[{"ellipse":[60,60,54,24],"fill":"#eeeeee","stroke":"#242424"}]}]}.
Xem ảnh sau mỗi lần thử, sửa và gửi lại cả bản vẽ nếu cần. submit với done=true lấy lần thử thành công cuối. Nếu chưa vẽ đúng, nộp done=false kèm lý do.`,
  draft: z.object({ done: z.boolean(), looks: text.nullable(), why: text }),
  skip: ({ choice }) => choice.asset || choice.need.kind !== 'prop' ? { choice } : undefined,
  brief({ choice: { need, why, mend } }) {
    return [{ text: [need.name, need.looks, ...need.quotes, why, mend].filter(Boolean).join('\n') }];
  },
  bench(_, desk) {
    return { tools: [{
      name: 'generate.try', version: 1,
      offer: { about: 'Vẽ lại toàn bộ đạo cụ và xem PNG.', input: Drawing, loose: true },
      async call(input: Drawing): Promise<Part[]> {
        const search = desk.calls.findLast(c => c.tool === 'assets.search');
        if (!search) throw Error('Tìm mẫu bằng assets.search trước khi vẽ.');
        if (!desk.calls.some(c => c.tool === 'assets.reference')) {
          const found = await desk.tool<Part[]>('assets.search', search.input);
          if (found.some(p => 'text' in p && /psd_[0-9a-f]{20}/.test(p.text))) {
            throw Error('Mở mẫu bằng assets.reference để đọc ảnh và FLA trước khi vẽ.');
          }
        }
        const { picture } = await desk.tool<GeneratedPicture>('pictures.generate', input);
        return [{ picture }];
      },
    }] };
  },
  check(_, { done, looks }, desk) {
    if (!done) return [];
    if (!latest(desk)) return ['Cần xem thử bằng generate.try trước khi nộp'];
    return looks ? [] : ['Cần tả ảnh đã vẽ'];
  },
  async finish({ choice }, { done, looks, why }, desk) {
    if (!done) return { choice: { ...choice, why: choice.why + ' Chưa vẽ được: ' + why } };
    const drawing = latest(desk)!;
    const { source, picture, canvas, box } = await desk.tool<GeneratedPicture>('pictures.generate', drawing);
    const name = choice.need.name;
    const asset: Taken = {
      canvas, pictures: [{ name, picture, box }], faces: [], worn: [],
      card: {
        id: 'gen_' + source.split('.')[0], file: source, fileName: source,
        name, looks: looks!, art: 'Vector', era: 'Chưa xác định', kind: 'prop',
        layers: drawing.layers.map(l => l.name), knownAs: [], words: [], poses: 0, faces: 0,
        faceSets: [], faceSource: null, seen: [{ picture, n: 1, at: [0, 0, box[2] - box[0], box[3] - box[1]] }],
      },
    };
    const [sheet] = await desk.tool<string[]>('cast.sheet', { asset, show: 'pictures' });
    asset.card.seen = [{ picture: sheet!, n: 1, at: [0, 0, 1280, 560] }];
    return { choice: { ...choice, asset, mend: null, before: null, why: 'Vẽ mới: ' + why } };
  },
});

