import { z } from 'zod';
import { CardId } from './asset-cards.ts';
import { Box } from './library-file.ts';

export const Hex = z.string().regex(/^#[0-9a-f]{6}$/, 'màu phải có dạng #rrggbb, chữ thường');
const Nth = z.number().int().min(1), Whole = z.number().int();
const picture = Nth.nullable().describe('Số của hình cần sửa. null: mọi hình.');
const within = Box.nullable().describe('Chỉ sửa trong khung [trái, trên, phải, dưới], theo thước của edit.look. null: cả hình. Có khung thì phải ghi "picture".');
const tolerance = z.number().min(1).max(60).default(15).describe('Màu lệch bao nhiêu vẫn tính là cùng màu, 1 tới 60. Nét vẽ phẳng thì 15 là vừa.');

/** One change to the pictures of an asset. Places are in pixels of its canvas (BLUEPRINT 19.19). */
export const EditStep = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('recolour'), colours: z.array(z.strictObject({ from: Hex, to: Hex })).min(1).max(8), tolerance, picture, within }).describe('Đổi màu. Sáng tối của từng chỗ được giữ. Các màu trong một bước đổi cùng lúc.'),
  z.strictObject({ do: z.literal('erase'), colours: z.array(Hex).max(8).describe('Chỉ bỏ những màu này. Để trống: bỏ hết trong khung.'), tolerance, picture, within, fill: Hex.nullable().describe('null: khoét thành trong suốt. Có màu: tô đè bằng màu đó.') }).describe('Bỏ một chi tiết.'),
  z.strictObject({ do: z.literal('add'), card: CardId, source: Nth.default(1).describe('Lấy hình số mấy của thẻ đó.'), at: z.tuple([Whole, Whole]).describe('Tâm của món ghép vào, theo thước của edit.look.'), width: Whole.min(2).describe('Bề ngang của nó, cùng thước.'), tilt: z.number().min(-180).max(180).default(0).describe('Xoay theo chiều kim đồng hồ, tính bằng độ.'), under: z.boolean().default(false).describe('true: nằm dưới hình đang có.'), picture }).describe('Ghép thêm một món khác trong kho.'),
  z.strictObject({ do: z.literal('shatter'), pieces: z.number().int().min(3).max(12), picture }).describe('Đập một món còn nguyên thành các mảnh nằm trên sàn. Phải là bước cuối.'),
]);
export type EditStep = z.infer<typeof EditStep>;
