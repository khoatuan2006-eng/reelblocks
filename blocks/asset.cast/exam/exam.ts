import type { Acts, AssetCard, AssetNeed, CastChoice } from '#contracts';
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

/** Told by what is drawn, not by what the file calls it: a sheet with lines of writing reads as a letter, one with a stamp on it as a contract. */
const openLetter: Say = c => {
  if (!c.asset) return [];
  const { name, looks } = c.asset.card, text = `${name} ${looks}`;
  return /tờ (giấy|thư)|trang thư/i.test(text) && /chữ/i.test(text) && !/con dấu|dấu tròn|phong (bì|thư)|sáp/i.test(text) ? [] : [`cần một tờ giấy có chữ, không phong bì, không con dấu, hoặc trả lời là không có, nhận ${got(c)}`];
};

/** The first four are BLUEPRINT 13.1. Needs a library whose cards are written: npm run library -- cards. */
const cases: [AssetNeed, Say][] = [
  [need('role', 'Tôn Ngộ Không', 'Mỹ Hầu Vương, mặc giáp vàng, đội mão lông trĩ', 'Tôn Ngộ Không từ trên mây nhảy xuống, quát lớn một tiếng.'), oneOf('psd_0d8580d685549e4d99ee', 'psd_4885696c16cc6390e0cd')],
  [need('role', 'Đường Tăng', 'Nhà sư trẻ hiền lành, khoác cà sa', 'Đường Tăng chắp tay niệm Phật.'), oneOf('psd_01a82ed1d575b263f811')],
  [need('role', 'Minh', 'Chàng trai trẻ thời nay, ăn mặc giản dị', 'Minh đẩy cửa bước vào tiệm sách cũ, giũ nước mưa khỏi vai áo.'), fits('một chàng trai thời nay', c => c.kind === 'character' && modern(c) && !DUMMIES.includes(c.id) && /nam|chàng/i.test(c.name + c.looks))],
  [need('prop', 'Samehada', 'Đại đao bản rất lớn quấn băng vải, Kisame đeo sau lưng', 'Hoshigaki Kisame rút thanh đại đao Samehada sau lưng ra, vung ngang một đường chém cực mạnh.'), nothing],
  [need('role', 'Lan', 'Cô gái trẻ trông coi tiệm sách', '"Ai bảo anh đến đây?" cô hỏi nhỏ, ánh mắt vừa cảnh giác vừa mong chờ.'), fits('một cô gái thời nay', c => c.kind === 'character' && modern(c) && /cô gái|nữ/i.test(c.name + c.looks))],
  [need('prop', 'Phong thư', 'Phong thư dán sáp đỏ, còn đóng kín', 'Lan tay ôm chặt phong thư dán sáp đỏ.'), oneOf('psd_ce434a6d55bca4559a37#7')],
  [need('place', 'Tiệm sách cũ', 'Tiệm nhỏ, kệ gỗ yên tĩnh, có quầy gỗ', 'Minh nhìn quanh những kệ gỗ yên tĩnh. Sau quầy gỗ, Lan giật mình.'), fits('một nơi có sách, không phải thời cổ', c => c.kind === 'place' && modern(c) && /sách/i.test(c.name + c.looks))],
  [need('place', 'Con phố nhỏ ban đêm', 'Phố nhỏ thời nay, trời tạnh, vắng người, có đèn đường', 'Đêm xuống, con phố nhỏ vắng tanh.'), fits('một con phố nhỏ ban đêm, không mưa', c => c.kind === 'place' && modern(c) && /phố|hẻm|ngõ/i.test(c.name) && /đêm/i.test(c.name + c.looks) && !/mưa/i.test(c.name))],
  [need('place', 'Cổng trường', 'Cổng một ngôi trường thời nay, buổi sáng nắng', 'Sáng hôm sau, cậu đứng chờ trước cổng trường.'), fits('một cổng trường', c => /cổng trường/i.test(c.name))],
  // No gate of the library stands in the rain. The rain is an effect, so a dry one is right and nothing is wrong.
  [need('place', 'Cổng trường mưa', 'Cổng một ngôi trường thời nay, trời đang mưa to, mặt đường ướt', 'Tan học, trời đổ mưa to. An đứng nép ở cổng trường.'), fits('một cổng trường, khô cũng được', c => /cổng trường/i.test(c.name))],
  // The library first had only the sealed envelope, and the film showed that one while the letter was being read.
  [need('prop', 'Tờ thư đã mở', 'Một tờ giấy thư mở ra, thấy chữ viết, không còn phong bì', 'Cô mở tờ thư ra đọc, từng dòng chữ nhòe đi.'), openLetter],
  [need('prop', 'Cây đèn dầu', 'Đèn dầu cũ bằng kim loại, chụp thủy tinh', 'Bà thắp cây đèn dầu rồi đặt lên bàn.'), noneBut('một cây đèn dầu', /đèn (dầu|bão)/i)],
  [need('role', 'Ông lão', 'Ông lão bảy mươi tuổi, râu tóc bạc trắng, lưng còng', 'Ông lão chống gậy bước ra hiên, ho khẽ mấy tiếng.'), noneBut('một người già', /\bông\b|lão|cụ /i)],
];

/** Neither the white house cat nor the purple, fanged creature in the library plays Mun. */
const otherCats = ['psd_2d319e9f0188e78bd01d#1', 'psd_af9c62f54c1dd6c18d93'];
const mun: Say = c => {
  if (!c.asset) return [];
  const { id, name, looks } = c.asset.card;
  const text = name + ' ' + looks;
  return !otherCats.includes(id) && /mèo/i.test(text) && /(?:mèo|lông)[^.,;]{0,24}đen/i.test(text) && !/mèo (rừng|hoang|dữ)/i.test(text)
    ? [] : [`cần mèo nhà có sẵn lông đen hoặc báo thiếu, nhận ${got(c)}`];
};
cases.push([need('role', 'Mun', 'Mèo nhà lông đen tuyền, mắt sáng, đuôi dài', 'Ông Tư chống gậy đi tìm con mèo đen.'), mun]);

/** An old man with one scowl painted into all of his 28 poses was cast on 2026-12-25 for a part that calls out, loses heart and is startled. */
const acting: [AssetNeed, Say, ...string[]] = [need('role', 'Ông Tư', 'Ông lão ngoài bảy mươi, tóc bạc, mặc áo khoác ấm, chống gậy', 'Ông Tư chống gậy đi tìm con mèo đen.', 'Ông Tư giật mình ngẩng lên, cây gậy rơi xuống đất.'), fits('một ông già đổi được nét mặt', c => c.kind === 'character' && /\bông\b|lão|cụ /i.test(c.name + c.looks) && ['own', 'shared'].includes(c.faceSource ?? '')), 'nét mặt chùng xuống, hụt hẫng', 'mắt mở to sửng sốt', 'mỉm cười nhẹ nhõm'];

export default function exam(): Question<{ need: typeof AssetNeed; acts: typeof Acts }, { choice: typeof CastChoice }>[] {
  return [...cases, acting].map(([need, say, ...acts]) => ({
    about: need.name,
    input: { need, acts: acts as string[] },
    mistakes: ({ choice }) => [
      ...say(choice),
      ...(choice.mend === null && choice.before === null ? [] : ['chỉ dùng nguyên hình có sẵn trong kho']),
    ],
  }));
}
