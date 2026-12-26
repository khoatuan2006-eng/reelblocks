import { z } from 'zod';
import { defineBlock, type Part } from '#core';
import { AssetCards, AssetIndex, AssetSheet, type AssetCard } from '#contracts';
import type { DrawnJob } from '#assets';

const Text = z.string().trim().min(1);
/** A closed list, so that code can tell when a cast does not match (casting.join). In free words every card would differ. */
const ART = ['hoạt hình viền đen tô mảng phẳng', 'chibi', 'tranh vẽ có khối và bóng', 'ảnh chụp hoặc tả thực', 'khác'] as const;
/** Written in front of the looks, because whoever casts a person must not miss it. */
const BODY = { person: '', animal: 'Con vật. ', creature: 'Sinh vật không phải người. ', robot: 'Người máy. ', dummy: 'Hình nộm, không phải người thường. ', shadow: 'Bóng người một màu. ' };

/** What the model says about one thing. Counts and layers are not asked for: code knows them. */
const Thing = z.object({
  cells: z.array(z.number().int()).describe('Số của mọi ô "món" vẽ thứ này. File chỉ có một thứ thì để trống.'),
  kind: z
    .enum(['character', 'faces', 'place', 'prop', 'effect', 'graphic'])
    .describe('character: người, thú, sinh vật. faces: chỉ có khuôn mặt rời, không có thân. place: nơi chốn, cảnh nền. prop: đồ vật. effect: lửa, khói, tia sáng, luồng khí, vết chém. graphic: chữ, khung, biểu tượng, giao diện.'),
  name: Text.describe('Tên gọi ngắn bằng tiếng Việt, đúng với thứ nhìn thấy'),
  looks: Text.describe('Ngoại hình, 1 đến 3 câu tiếng Việt'),
  era: Text.describe('Thời đại hoặc thế giới của nó: cổ trang Trung Hoa, hiện đại, kỳ ảo, tương lai, thời nào cũng dùng được…'),
  art: z.enum(ART).describe('Phong cách vẽ, chọn cái gần nhất. chibi: đầu rất to, thân ngắn, dù viền nét thế nào'),
  knownAs: z.array(Text).describe('Tên riêng của nhân vật, nơi chốn hay đồ vật có thật hoặc nổi tiếng, tiếng Việt và tiếng Trung. Chỉ ghi khi tên file hoặc hình cho thấy rõ là ai, là gì. Không chắc thì để trống.'),
  words: z.array(Text).describe('5 đến 12 từ khác mà người cần thứ này có thể gõ để tìm, cả tiếng Việt lẫn tiếng Trung'),
  body: z
    .enum(['person', 'animal', 'creature', 'robot', 'dummy', 'shadow'])
    .nullable()
    .describe('Chỉ dành cho character, loại khác để null. Xét da và thân, không xét quần áo. person: người, kể cả người có tai thú, cánh hay da màu lạ. animal: con vật. creature: yêu quái, quái vật. robot: người máy. dummy: hình nộm, ma-nơ-canh: đầu tròn trọc không tai không tóc, cả thân trơn một màu xám hay trắng, cổ hay khớp là vòng máy, dù có mặc quần áo. shadow: bóng đen, thân hình một màu không có chi tiết.'),
  head: Text.nullable().describe('Chỉ dành cho character, loại khác để null. Nhìn ô "đầu" (không có thì nhìn các ô dáng) rồi kể thứ thật sự thấy: ở chỗ hai mắt có gì, ở chỗ miệng có gì. Ví dụ: "chỗ mắt chỉ có da trơn, chỗ miệng là khẩu trang đen".'),
  eyes: z
    .enum(['drawn', 'hidden', 'blank'])
    .nullable()
    .describe('Chỉ dành cho character, loại khác để null. Trả lời theo điều vừa kể ở "head", chỉ xét mắt, không xét miệng. drawn: đã vẽ sẵn mắt, kể cả một mắt, chấm nhỏ hay mắt không có con ngươi. hidden: chỗ mắt bị kính đen, mặt nạ, khăn hay mũ trùm che kín, kể cả khi vải trùm trơn phủ cả đầu nên không thấy da. blank: chỗ mắt chỉ có da trơn, phải ghép mặt vào mới có mắt, kể cả khi đeo kính trong, tóc mái phủ một phần, hay miệng và mũi bị che.'),
});

const role = `Bạn lập thẻ cho một kho tranh dùng để dựng phim hoạt hình từ truyện chữ. Mỗi lần bạn nhận ảnh xem thử của một file. Người chọn vai và đạo cụ sẽ chỉ đọc thẻ của bạn để tìm, nên thẻ phải cho biết đúng thứ có trên hình.

Cách đọc ảnh xem thử: ảnh chia thành ô, số của ô nằm ở góc. Có các loại ô:
- toàn cảnh: cả file như họa sĩ lưu.
- dáng: nhân vật ở một dáng, đã được ghép sẵn một khuôn mặt.
- đầu: phần đầu của nhân vật khi CHƯA ghép mặt, luôn nằm riêng một ảnh. Chỉ ảnh này cho biết mắt đã vẽ liền vào thân hay chưa, nên chỉ nhìn nó để trả lời "head" và "eyes": mắt thấy ở các ô dáng và ô mặt là mắt ghép thêm. File không có ảnh này thì nhìn các ô dáng.
- mặt: một khuôn mặt phóng to.
- món: một lớp riêng của file.

Tả điều nhìn thấy, theo thứ tự quan trọng khi chọn:
- Nhân vật: giới tính và tuổi áng chừng, tóc, trang phục và màu, đồ đang cầm, thứ che mặt, nét nổi bật. Không phải người bình thường thì tả rõ khác ở đâu: màu da, đầu, cổ, khớp.
- Nơi chốn: trong nhà hay ngoài trời, là chỗ nào, ngày hay đêm, có những gì, còn chỗ trống cho nhân vật đứng hay không.
- Đồ vật: là gì, chất liệu, màu, hình dáng, kích cỡ nếu đoán được, mở hay đóng, nguyên hay vỡ.
- Hiệu ứng: hình dáng, màu, hướng.

Tên file là manh mối tốt, thường bằng tiếng Trung. Với file nhiều món, tên file có khi kể đủ tên từng món nhưng thứ tự chưa chắc trùng số ô, nên phải tự đối chiếu với hình. Tên lớp như "元件 12" hay "图层 3" do máy đặt, không có nghĩa. Khi tên và hình trái nhau thì tin vào hình.

File nhiều món: mỗi THỨ một mục trong "things". Cùng một thứ được vẽ nhiều lần, như một con vật ba dáng, một người ba góc nhìn, các khung của một chuyển động, thì gộp mọi ô của nó vào một mục. Các thứ khác nhau thì tách riêng, kể cả khi cùng loại: sáu chìa khóa của sáu hãng xe là sáu mục.
File không phải loại nhiều món: đúng một mục cho cả file.

Hình vẽ hỏng, trống hay không nhận ra được là gì thì vẫn lập thẻ và nói đúng như vậy trong "looks".
Xem xong thì gọi công cụ submit, không cần viết gì thêm.`;

/** BLUEPRINT 19.3. Looks at a file and writes what it shows, so that it can be found by meaning and not by file name. */
export default defineBlock({
  id: 'asset.describe',
  version: 5,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { index: AssetIndex, sheet: AssetSheet },
  output: { cards: AssetCards },
  tools: ['psd.drawn'],
  budget: { calls: 3, usd: 0.02, minutes: 10 },
  role,
  draft: z.object({ things: z.array(Thing).min(1) }),

  brief({ index, sheet }): Part[] {
    const shows = { whole: 'toàn cảnh', pose: 'dáng', head: 'đầu', face: 'mặt', item: 'món' };
    const sort = manyThings(index)
      ? `File nhiều món, có ${sheet.pages.flatMap(p => p.cells).filter(c => c.shows === 'item').length} ô "món".`
      : 'File này là một thứ: đúng một mục trong "things", "cells" để trống.';
    return [
      { text: `Tên file: ${index.name}\n${sort}` },
      ...sheet.pages.flatMap((p): Part[] => [{ picture: p.picture }, { text: `Các ô trong ảnh trên:\n${p.cells.map(c => `${c.n}. ${shows[c.shows]}: ${c.name}`).join('\n')}` }]),
    ];
  },

  check({ index, sheet }, { things }) {
    const bare = index.status === 'ok' && index.shape === 'character' && !index.poses.length;
    const problems = things.flatMap(t => {
      // Only such a file has faces that code can take out and lend to a body.
      if (bare !== (t.kind === 'faces')) return [bare ? `file này chỉ có mặt rời, không có thân nào, nên "${t.name}" phải là faces` : `"${t.name}" không phải faces: loại đó chỉ dành cho file toàn mặt rời`];
      const acts = t.kind === 'character', off = (['body', 'head', 'eyes'] as const).filter(k => (t[k] === null) === acts).map(k => `"${k}"`).join(', ');
      return off ? [`"${t.name}" ${acts ? 'là character nên phải trả lời' : 'không phải character nên phải để null'}: ${off}`] : [];
    });
    if (!manyThings(index)) return things.length === 1 ? problems : [...problems, `file này là một thứ nên cần đúng 1 mục, nhận ${things.length}`];
    const wanted = new Set(sheet.pages.flatMap(p => p.cells).filter(c => c.shows === 'item').map(c => c.n));
    const times = new Map<number, number>();
    for (const t of things) {
      if (!t.cells.length) problems.push(`"${t.name}" chưa ghi ô nào`);
      for (const n of new Set(t.cells)) times.set(n, (times.get(n) ?? 0) + 1);
    }
    const list = (what: string, ns: number[]): string[] => (ns.length ? [`${what}: ${ns.join(', ')}`] : []);
    return [
      ...problems,
      ...list('ô không có trong ảnh', [...times.keys()].filter(n => !wanted.has(n))),
      ...list('ô chưa thuộc mục nào', [...wanted].filter(n => !times.has(n))),
      ...list('ô nằm trong nhiều mục', [...times].filter(([, k]) => k > 1).map(([n]) => n)),
    ];
  },

  async finish({ index, sheet }, { things }, { tool }) {
    if (index.status !== 'ok') throw Error(`${index.name} là file hỏng`);
    const bare = await surelyBare(index, sheet, job => tool('psd.drawn', job));
    const many = manyThings(index), owner = ownersOf(index, sheet);
    const cards = things.map(({ cells, body, head: _, eyes, ...said }): AssetCard => {
      return {
        // Named by its first cell, so describing the file again gives the same thing the same id.
        id: many ? `${index.id}#${Math.min(...cells)}` : index.id,
        file: index.id,
        fileName: index.name,
        ...said,
        looks: BODY[body ?? 'person'] + said.looks,
        layers: many ? index.items.map(l => l.path).filter(path => cells.includes(owner.get(path)!)) : [],
        seen: sheet.pages.flatMap(p => p.cells.filter(c => !many || cells.includes(c.n)).map(({ n, at }) => ({ picture: p.picture, n, at }))),
        poses: index.poses.length,
        faces: index.faces.length,
        faceSets: index.faceSets.map(s => s.name),
        // Only the eyes decide. A face laid over drawn eyes gives four; without one a man with a covered mouth has none.
        faceSource: said.kind !== 'character' ? null : eyes === 'hidden' || (eyes === 'drawn' && !bare) ? 'baked' : index.faceSource === 'own' || index.faceSource === 'shared' ? index.faceSource : 'none',
      };
    });
    return { cards: { id: index.id, cards } };
  },
});

/**
 * Can the pixels alone tell that nothing is drawn where the face goes? Then a thinker that saw eyes there was wrong, and
 * the character would have kept one expression for a whole film. True for 7 characters in 10; the others take looking.
 * Eyes that are hidden stay hidden: a veil is as plain as skin.
 */
async function surelyBare(index: Extract<AssetIndex, { status: 'ok' }>, sheet: AssetSheet, drawn: (job: DrawnJob) => Promise<boolean | null>): Promise<boolean> {
  const cells = sheet.pages.flatMap(p => p.cells), body = cells.find(c => c.shows === 'head')?.layers[0], worn = cells.find(c => c.shows === 'face')?.layers.at(-1);
  const own = index.faces.find(f => f.path === worn), face = own ?? (index.sampleFace?.path === worn ? index.sampleFace : undefined);
  if (!body || !face) return false;
  const shift = index.faceSets.find(s => s.name === own?.set)?.shift ?? [0, 0];
  return (await drawn({ id: index.id, body, face: { path: face.path, shift, box: face.box } })) === false;
}

/**
 * The cell each layer goes with. A long animation shows only some of its frames; a frame that was left out belongs
 * with the drawn one before it.
 */
function ownersOf(index: Extract<AssetIndex, { status: 'ok' }>, sheet: AssetSheet): Map<string, number> {
  const drawn = new Map(sheet.pages.flatMap(p => p.cells.flatMap(c => (c.shows === 'item' ? c.layers.map((l): [string, number] => [l, c.n]) : []))));
  const owner = new Map<string, number>();
  let last = drawn.values().next().value!;
  for (const { path } of index.items) owner.set(path, (last = drawn.get(path) ?? last));
  return owner;
}

const manyThings = (index: AssetIndex): boolean => index.status === 'ok' && index.shape === 'sheet';
