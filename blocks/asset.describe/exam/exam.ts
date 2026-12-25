import type { AssetCard, AssetCards, AssetIndex, AssetSheet, ExamGiven } from '#contracts';
import type { Question } from '#core';

type Say = (cards: AssetCard[]) => string[];

const all = (card: AssetCard): string => [card.name, card.looks, card.era, ...card.knownAs, ...card.words].join(' | ').toLowerCase();
const one = (kind: AssetCard['kind'], face: AssetCard['faceSource'], ...must: RegExp[]): Say => cards => [
  ...(cards.length === 1 ? [] : [`cần 1 thẻ, nhận ${cards.length}`]),
  ...(cards[0]!.kind === kind ? [] : [`loại phải là ${kind}, nhận ${cards[0]!.kind}`]),
  ...(cards[0]!.faceSource === face ? [] : [`nguồn mặt phải là ${face}, nhận ${cards[0]!.faceSource}`]),
  ...must.filter(m => !m.test(all(cards[0]!))).map(m => `thẻ không nhắc tới ${m}: ${cards[0]!.name}. ${cards[0]!.looks}`),
];
const known = (who: RegExp): Say => ([card]) => (card!.knownAs.some(k => who.test(k)) ? [] : [`không nhận ra ${who}: ${card!.knownAs.join(', ') || 'để trống'}`]);
const both = (...says: Say[]): Say => cards => says.flatMap(s => s(cards));

/** What is truly on these pictures was settled by eye. */
const cases: Record<string, [about: string, say: Say]> = {
  psd_d9f9ec36d6b506d8e6d6: ['绿衣服路人: thân hình nộm xám, cổ máy', one('character', 'shared', /nộm|ma-nơ-canh|manơcanh|hình nhân|không phải người|khuôn mẫu|robot|người máy/, /xám/, /xanh/)],
  psd_005a8980c0769a7586a8: ['天使路人: hình nộm xám có cánh', one('character', 'shared', /xám/, /cánh/)],
  psd_0d8580d685549e4d99ee: ['大圣: Tôn Ngộ Không, mặt để trống', both(one('character', 'own', /giáp/), known(/ngộ không|đại thánh|孙悟空|大圣/i))],
  psd_01a82ed1d575b263f811: ['唐僧: Đường Tăng', both(one('character', 'own', /sư|tăng/), known(/đường tăng|唐僧|tam tạng|唐三藏/i))],
  psd_dd672560f3ce860c2763: ['拉苏: mắt vẽ liền vào dáng', one('character', 'baked', /vest|com lê|âu phục|suit/, /cà vạt|cà-vạt/)],
  // Between the headband and the mask there is bare skin, and the file has no face to put there.
  psd_2055365aa7b9fca749bd: ['卡卡西: Kakashi, che miệng, chỗ mắt để trống mà file không có mặt', both(one('character', 'none', /mặt nạ|khẩu trang|khăn|che/), known(/kakashi|卡卡西/i))],
  // Bare heads out of the library, 2026-12-25. Only the eyes decide: a face laid over painted ones gives four, and without one a masked man has none.
  psd_04911843ef7e5948c68d: ['汉唐皇帝: có ria, chỗ mắt để trống', one('character', 'own', /ria|râu/)],
  psd_3fd032e2d08cfd086480: ['Q版面具男: mắt vẽ sẵn trên mặt nạ kín', one('character', 'baked', /mặt nạ/)],
  psd_e7ee9be9fcb8c0b7dd64: ['鬼新娘②: khăn đỏ trùm kín đầu', one('character', 'baked', /khăn|trùm/)],
  psd_bd29128264fb439c7544: ['何大春: mắt và miệng vẽ sẵn, dù file có bộ mặt', one('character', 'baked')],
  psd_2e0c9e304efa0ee06c93: ['持国天王: mắt vẽ sẵn rất nhỏ, miệng lẫn trong râu', one('character', 'baked')],
  psd_1eca665f0c6ca1af5fc8: ['单眼独角: chỉ có một mắt, vẽ sẵn', one('character', 'baked')],
  psd_50b1bfdf7797c0fe7d49: ['油女志辉: mắt khuất sau kính đen', one('character', 'baked', /kính/)],
  psd_8ae5fe5e284a88bb7c7f: ['少年卡卡西: khăn che miệng, chỗ mắt để trống', one('character', 'own', /khăn|khẩu trang|mặt nạ|che/)],
  psd_5b3ca73f47b56aed954a: ['桃地再不斩: băng quấn che miệng, chỗ mắt để trống', one('character', 'own', /băng|khăn|vải|che/)],
  psd_8d6895231923718e089d: ['秘书: đeo kính trong, sau kính không có mắt', one('character', 'own', /kính/)],

  psd_b8c54ebd1be268d67257: ['豹子: một con báo ba dáng', one('character', 'baked', /báo/, /đốm/)],
  psd_a8cc2f7da2a9615acf33: ['Q版雪乃三视图: một cô gái ba góc nhìn', one('character', 'baked', /nữ|cô gái|cô bé/, /chibi|đồng phục/)],
  psd_e61134ecbbdf13208531: ['【新表情】豆豆眼: chỉ có mặt rời', one('faces', null)],
  psd_ce434a6d55bca4559a37: [
    'sáu chìa khóa xe, một phong thư, một micro',
    cards => {
      const letters = cards.filter(c => /phong thư|bức thư|lá thư|phong bì/.test(all(c))), keys = cards.filter(c => /chìa/.test(all(c)));
      return [
        ...(cards.length === 8 ? [] : [`cần 8 thẻ, nhận ${cards.length}`]),
        ...(cards.every(c => c.kind === 'prop') ? [] : ['cả tám đều là prop']),
        ...(letters.length === 1 && letters[0]!.id.endsWith('#7') ? [] : [`phong thư phải là ô 7, nhận ${letters.map(c => c.id).join(', ') || 'không có'}`]),
        ...(letters.every(c => /sáp|niêm|đỏ/.test(all(c))) ? [] : ['phong thư phải được tả là có dấu sáp đỏ']),
        ...(keys.length === 6 ? [] : [`cần 6 chìa khóa, nhận ${keys.length}`]),
      ];
    },
  ],
  psd_542dca0e81d21bbc3c48: ['刀气: luồng đao khí, không phải thanh đao', one('effect', null, /khí|vệt|chém/)],
  psd_2ad334ed28af10b48fd7: ['水滴结晶（动态）: các khung của một chuyển động', cards => [...(cards.length === 1 ? [] : [`cần 1 thẻ, nhận ${cards.length}`]), ...(cards[0]!.layers.length > 20 || cards.length > 1 ? [] : ['thẻ phải giữ cả những khung không vẽ ra'])]],
  psd_29b264714e886c79e465: ['120救护车: xe cứu thương', one('prop', null, /cứu thương/)],
  psd_a4879872da707f211a5a: ['古代比武场: võ đài cổ', one('place', null, /võ|đấu/, /cổ/, /ngoài trời|bầu trời|trời/)],
  psd_3ea03fb34aa89c528ea1: ['孤岛上的人物: đảo nhỏ giữa biển, có người đứng', one('place', null, /đảo|mỏm đá|tảng đá/, /biển/)],
};

export default async function exam({ look }: ExamGiven): Promise<Question<{ index: typeof AssetIndex; sheet: typeof AssetSheet }, { cards: typeof AssetCards }>[]> {
  return Promise.all(Object.entries(cases).map(async ([id, [about, say]]) => ({ about, input: await look(id), mistakes: ({ cards }) => say(cards.cards) })));
}
