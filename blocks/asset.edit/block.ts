import { z } from 'zod';
import { defineBlock, type Desk, type Part, type Tool } from '#core';
import { CastChoice, EditStep, type AssetCard, type Cutout, type Taken } from '#contracts';

const Text = z.string().trim().min(1);
const Steps = z.object({ steps: z.array(EditStep).min(1).max(12) });
/** What `cast.sheet` draws for an asset with one picture. */
const ALONE: AssetCard['seen'][number]['at'] = [0, 0, 1280, 560];

const Draft = z.object({
  done: z.boolean().describe('true: lần thử cuối đã ra đúng thứ cần. false: không sửa ra được.'),
  name: Text.nullable().describe('Tên của món sau khi sửa. null khi done là false.'),
  looks: Text.nullable().describe('Tả món sau khi sửa trông thế nào, đúng như trên hình. null khi done là false.'),
  did: Text.describe('Đã sửa gì, hoặc vì sao không sửa được. Một câu, nói với người dùng.'),
});

const role = `Bạn sửa hình cho phim hoạt hình. Người chọn tài nguyên đã lấy trong kho một món gần đúng và ghi cần sửa gì. Bạn sửa cho đúng lời đó, và chỉ điều đó. Bạn không vẽ: bạn ra lệnh, code làm.

Bốn lệnh:
- recolour: đổi màu. Nét viền là một màu riêng: tô thân thành màu tối thì đổi luôn nét viền thành màu tối hơn thân trong cùng bước, nếu không nét sẽ chìm mất. Màu đen đẹp là đen hơi ngả, như #2c2a36, với nét #0e0d12.
- erase: bỏ một chi tiết, khoét trong suốt hoặc tô đè bằng màu xung quanh. Khoét thì để lại lỗ, nên chi tiết nằm trên thân thì phải tô đè.
- add: ghép một món khác trong kho. Tìm bằng assets.search, mở bằng assets.view rồi mới ghép.
- shatter: đập một món còn nguyên thành các mảnh nằm trên sàn. Muốn đổi màu thì đổi trước.

Cách làm:
1. Gọi edit.look với picture null: bạn thấy mọi hình có đánh số, kèm bảng màu. Chi tiết nhỏ thì gọi lại với số của hình đó để thấy lớn, có thước.
2. Gọi edit.try với đủ các bước. Lần nào cũng bắt đầu lại từ hình gốc, nên mỗi lần phải gửi trọn các bước.
3. Nhìn kỹ kết quả ở mọi hình: màu có lem sang mắt, mũi, vòng cổ không; nét có còn thấy không; món ghép có đúng cỡ và đúng chỗ không. Chưa ổn thì sửa bước rồi thử lại. Màu lem thì giảm tolerance, còn sót thì tăng.
4. Gọi submit. Lần thử cuối là thứ được lấy.

Người xem nhìn vào phải tin món đó vốn được vẽ như vậy. Không ra được như thế thì nộp done là false và nói vì sao: hình sửa hỏng còn tệ hơn không có. Đừng sửa thêm điều không ai nhờ.`;

/** BLUEPRINT 19.19. Changes the pictures of an asset that is nearly right: another colour, a detail gone, a thing added, a thing broken. */
export default defineBlock({
  id: 'asset.edit',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { choice: CastChoice },
  output: { choice: CastChoice },
  tools: ['assets.search', 'assets.view', 'assets.card', 'assets.cut', 'pictures.colours', 'pictures.edit', 'cast.sheet', 'cast.spots'],
  budget: { calls: 14, usd: 0.3, minutes: 10 },
  role,
  draft: Draft,

  skip: ({ choice }) => (choice.mend && choice.asset ? undefined : { choice }),

  brief({ choice: { need, asset, mend, why } }) {
    return [{ text: [`Truyện cần: ${need.name}. ${need.looks}`, ...(need.quotes.length ? [`Lời truyện:\n${need.quotes.map(q => `- ${q}`).join('\n')}`] : []), `Đã lấy: "${asset!.card.name}". ${asset!.card.looks}`, `Vì sao lấy: ${why}`, `Cần sửa: ${mend}`].join('\n\n') }];
  },

  bench({ choice: { asset } }, desk) {
    const given = asset!, all = given.pictures;
    const shown = async (pictures: Cutout[], picture: number | null): Promise<Part[]> => {
      const now = { ...given, pictures };
      if (picture === null) return (await desk.tool<string[]>('cast.sheet', { asset: now, show: 'pictures' })).map(picture => ({ picture }));
      return [{ picture: await desk.tool<string>('cast.spots', { asset: now, picture: pictures[picture - 1]!.name, spots: [] }) }];
    };
    const known = (picture: number | null) => {
      if (picture !== null && picture > all.length) throw Error(`Không có hình số ${picture}, chỉ có ${all.length} hình`);
    };
    const look = z.object({ picture: z.number().int().min(1).nullable().default(null).describe('null: mọi hình trên một ảnh. Một số: hình đó, lớn và có thước.') });
    const tool = <I extends z.ZodType>(name: string, about: string, input: I, call: (input: z.output<I>) => Promise<Part[]>, loose = false): Tool => ({ name, version: 1, offer: { about, input, loose }, call });
    return {
      tools: [
        tool('edit.look', 'Xem hình gốc, kèm bảng màu chính của nó. Xem một hình thì có thước để đọc chỗ.', look, async ({ picture }) => {
          known(picture);
          const colours = await desk.tool<{ hex: string; share: number }[]>('pictures.colours', { pictures: picture === null ? all : [all[picture - 1]!] });
          return [{ text: `${all.length} hình. Màu chính: ${colours.map(c => `${c.hex} ${Number((c.share * 100).toFixed(1))}%`).join(', ')}` }, ...(await shown(all, picture))];
        }),
        tool('edit.try', 'Làm trọn các bước trên hình gốc rồi cho xem kết quả của mọi hình, và hình đầu ở cỡ lớn có thước. Hình gốc vẫn còn nguyên.', Steps, async ({ steps }) => {
          const after = await changed(desk, given, steps);
          return [{ text: 'Kết quả, mọi hình rồi tới hình đầu ở cỡ lớn:' }, ...(await shown(after, null)), ...(await shown(after, 1))];
        }, true),
      ],
    };
  },

  check(_, { done, name, looks }, desk) {
    if (!done) return [];
    return [...(lastTry(desk) ? [] : ['chưa thử lần nào bằng edit.try nên chưa có gì để nộp']), ...(name && looks ? [] : ['đã sửa xong thì phải ghi "name" và "looks" của món sau khi sửa'])];
  },

  async finish({ choice }, { done, name, looks, did }, desk) {
    const before = choice.asset!, { id, name: old, seen } = before.card;
    // A picture that is still wrong is not slipped in. The user hears of it, and may take it as it is.
    if (!done) return { choice: { ...choice, asset: null, passed: [{ card: id, name: old, why: `Không sửa được: ${did}`, seen: seen[0]! }, ...choice.passed] } };
    const pictures = await changed(desk, before, lastTry(desk)!), asset: Taken = { ...before, pictures };
    const [picture] = await desk.tool<string[]>('cast.sheet', { asset: { ...asset, pictures: pictures.slice(0, 1) }, show: 'pictures' });
    // Whoever looks at the scene later knows a thing by this card, so it has to tell of the new one.
    asset.card = { ...before.card, name: name!, looks: looks!, seen: [{ picture: picture!, n: 1, at: ALONE }] };
    return { choice: { ...choice, asset, before, why: `${choice.why} Đã sửa: ${did}` } };
  },
});

const lastTry = (desk: Desk): EditStep[] | undefined => desk.calls.findLast(c => c.tool === 'edit.try')?.input.steps;

/** The pictures after these steps. The same steps always give the same pictures. */
async function changed(desk: Desk, asset: Taken, steps: EditStep[]): Promise<Cutout[]> {
  const viewed = new Set(desk.calls.filter(c => c.tool === 'assets.view').flatMap(c => c.input.ids as string[]));
  for (const [i, step] of steps.entries()) {
    if ('within' in step && step.within && step.picture === null && asset.pictures.length > 1) throw Error(`Bước ${i + 1}: có "within" thì phải ghi "picture", vì cùng một khung là chỗ khác nhau trên mỗi hình`);
    if (step.do === 'shatter' && i < steps.length - 1) throw Error(`Bước ${i + 1}: shatter phải là bước cuối`);
    if (step.do === 'add' && !viewed.has(step.card)) throw Error(`Bước ${i + 1}: chưa mở ${step.card} bằng assets.view nên chưa được ghép`);
  }
  const ready = await Promise.all(steps.map(async (step, i) => {
    if (step.do !== 'add') return step;
    const { pictures } = await desk.tool<Taken>('assets.cut', { card: step.card, faces: null }), art = pictures[step.source - 1];
    if (!art) throw Error(`Bước ${i + 1}: ${step.card} không có hình số ${step.source}, chỉ có ${pictures.length}`);
    return { ...step, art };
  }));
  return desk.tool<Cutout[]>('pictures.edit', { pictures: asset.pictures, steps: ready });
}
