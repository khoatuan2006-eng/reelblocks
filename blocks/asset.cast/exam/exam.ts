import type { AssetCard, AssetNeed, CastChoice } from '#contracts';
import type { Question } from '#core';

type Say = (choice: CastChoice) => string[];

const need = (kind: AssetNeed['kind'], name: string, looks: string, ...quotes: string[]): AssetNeed => ({ id: 'x', kind, name, looks, usedBy: null, neededFor: [], quotes });
const got = (c: CastChoice): string => (c.asset ? `${c.asset.card.name} (${c.asset.card.id})` : 'không chọn gì');
const oneOf = (...ids: string[]): Say => c => (ids.includes(c.asset?.card.id ?? '') ? [] : [`cần ${ids.join(' hoặc ')}, nhận ${got(c)}`]);
const nothing: Say = c => (c.asset ? [`kho không có vật này, phải trả lời là không có, nhưng nhận ${got(c)}`] : []);
const fits = (what: string, ok: (card: AssetCard) => boolean): Say => c => (c.asset && ok(c.asset.card) ? [] : [`cần ${what}, nhận ${got(c)}`]);
/** Nothing is a right answer until the library gets a card for it. What merely comes close is not. */
const noneBut = (what: string, name: RegExp): Say => c => (!c.asset || name.test(c.asset.card.name) ? [] : [`cần ${what} hoặc trả lời là không có, nhận ${got(c)}`]);

/** Bodies of one colour with a round blank head: extras for a crowd at best. */
const DUMMIES = ['psd_d9f9ec36d6b506d8e6d6', 'psd_005a8980c0769a7586a8'];
const modern = (card: AssetCard): boolean => !/cổ trang|ninja|thần thoại|kỳ ảo/i.test(card.era);

/** The first four are BLUEPRINT 13.1. Needs a library whose cards are written: npm run library -- cards. */
const cases: [AssetNeed, Say][] = [
  [need('role', 'Tôn Ngộ Không', 'Mỹ Hầu Vương, mặc giáp vàng, đội mão lông trĩ', 'Tôn Ngộ Không từ trên mây nhảy xuống, quát lớn một tiếng.'), oneOf('psd_0d8580d685549e4d99ee', 'psd_4885696c16cc6390e0cd')],
  [need('role', 'Đường Tăng', 'Nhà sư trẻ hiền lành, khoác cà sa', 'Đường Tăng chắp tay niệm Phật.'), oneOf('psd_01a82ed1d575b263f811')],
  [need('role', 'Minh', 'Chàng trai trẻ thời nay, ăn mặc giản dị', 'Minh đẩy cửa bước vào tiệm sách cũ, giũ nước mưa khỏi vai áo.'), fits('một chàng trai thời nay', c => c.kind === 'character' && modern(c) && !DUMMIES.includes(c.id) && /nam|chàng/i.test(c.name + c.looks))],
  [need('prop', 'Samehada', 'Đại đao bản rất lớn quấn băng vải, Kisame đeo sau lưng', 'Hoshigaki Kisame rút thanh đại đao Samehada sau lưng ra, vung ngang một đường chém cực mạnh.'), nothing],
  [need('role', 'Lan', 'Cô gái trẻ trông coi tiệm sách', '"Ai bảo anh đến đây?" cô hỏi nhỏ, ánh mắt vừa cảnh giác vừa mong chờ.'), fits('một cô gái thời nay', c => c.kind === 'character' && modern(c) && /cô gái|nữ/i.test(c.name + c.looks))],
  [need('prop', 'Phong thư', 'Phong thư dán sáp đỏ, còn đóng kín', 'Lan tay ôm chặt phong thư dán sáp đỏ.'), oneOf('psd_ce434a6d55bca4559a37#7')],
  [need('place', 'Tiệm sách cũ', 'Tiệm nhỏ, kệ gỗ yên tĩnh, có quầy gỗ', 'Minh nhìn quanh những kệ gỗ yên tĩnh. Sau quầy gỗ, Lan giật mình.'), fits('một nơi có sách, không phải thời cổ', c => c.kind === 'place' && modern(c) && /sách/i.test(c.name + c.looks))],
  [need('place', 'Con phố nhỏ ban đêm', 'Phố nhỏ thời nay, trời tạnh, vắng người, có đèn đường', 'Đêm xuống, con phố nhỏ vắng tanh.'), fits('một con phố nhỏ ban đêm, không mưa', c => c.kind === 'place' && modern(c) && /phố/i.test(c.name) && /đêm/i.test(c.name + c.looks) && !/mưa/i.test(c.name))],
  [need('place', 'Cổng trường', 'Cổng một ngôi trường thời nay, buổi sáng nắng', 'Sáng hôm sau, cậu đứng chờ trước cổng trường.'), fits('một cổng trường', c => /cổng trường/i.test(c.name))],
  // The library first had only the sealed envelope, and the film showed that one while the letter was being read.
  [need('prop', 'Tờ thư đã mở', 'Một tờ giấy thư mở ra, thấy chữ viết, không còn phong bì', 'Cô mở tờ thư ra đọc, từng dòng chữ nhòe đi.'), noneBut('một tờ giấy có chữ', /tờ (giấy|thư)|trang thư|thư (đã )?mở/i)],
  [need('prop', 'Cây đèn dầu', 'Đèn dầu cũ bằng kim loại, chụp thủy tinh', 'Bà thắp cây đèn dầu rồi đặt lên bàn.'), noneBut('một cây đèn dầu', /đèn (dầu|bão)/i)],
  [need('role', 'Ông lão', 'Ông lão bảy mươi tuổi, râu tóc bạc trắng, lưng còng', 'Ông lão chống gậy bước ra hiên, ho khẽ mấy tiếng.'), noneBut('một người già', /\bông\b|lão|cụ /i)],
];

export default function exam(): Question<{ need: typeof AssetNeed }, { choice: typeof CastChoice }>[] {
  return cases.map(([need, say]) => ({ about: need.name, input: { need }, mistakes: ({ choice }) => say(choice) }));
}
