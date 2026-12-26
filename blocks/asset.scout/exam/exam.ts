import type { AssetNeed, LibraryFile, StoryFacts } from '#contracts';
import type { Contract, Question } from '#core';

/** What the story needs, and what the name of a right file has to say. */
type Sought = [AssetNeed['kind'], string, string, RegExp, string?];

/**
 * People and things made up for this exam; the names are those of the project's library. Each line is a thing that the
 * library surely has, so not coming home with any of them means it was missed.
 */
const stories: [string, Sought[]][] = [
  [
    'truyện thời nay',
    [
      ['role', 'Ông Tư', 'Ông lão ngoài bảy mươi, lưng hơi còng, áo sơ mi bạc màu', /老人|老头|爷爷|大爷|老翁|老伯/, 'Ông Tư chậm rãi lên dây chiếc đồng hồ.'],
      ['role', 'Bé Na', 'Cô bé chừng bảy tuổi, tóc buộc hai bên', /女孩|女童|萝莉/, 'Bé Na chạy ra cổng trường.'],
      ['role', 'Con mèo trắng', 'Mèo nhà lông trắng', /猫/, 'Con mèo trắng cuộn tròn trên vali.'],
      ['prop', 'Đồng hồ đeo tay', 'Đồng hồ kim, dây da cũ', /手表/, 'Ông Tư chậm rãi lên dây chiếc đồng hồ.'],
      ['prop', 'Cây đèn dầu', 'Đèn dầu hỏa, bóng thủy tinh', /煤油灯/, 'Ngọn đèn dầu leo lét.'],
      ['prop', 'Chiếc vali', 'Vali da màu nâu, góc sờn', /行李箱|手提箱|皮箱/, 'Con mèo trắng cuộn tròn trên vali.'],
      ['prop', 'Chìa khóa', 'Chìa khóa cửa nhà', /钥匙/, 'Ông đặt chìa khóa vào tay Na.'],
      ['place', 'Cổng trường', 'Cổng trường tiểu học, ban ngày', /学校.*门|校门/, 'Bé Na chạy ra cổng trường.'],
      ['place', 'Sân ga', 'Sân ga xe lửa vắng, đèn mờ, ban đêm', /火车.*站台|站台|火车站/, 'Sân ga không còn một bóng người.'],
      ['place', 'Căn bếp', 'Bếp nhỏ ở quê', /厨房/, 'Trong bếp, nồi nước đã sôi.'],
      ['place', 'Tiệm sách cũ', 'Tiệm nhỏ, kệ gỗ, ánh sáng tối', /书店|图书/, 'Tiệm sách sắp đóng cửa.'],
    ],
  ],
  [
    'truyện thần thoại',
    [
      ['role', 'Tôn Ngộ Không', 'Mỹ Hầu Vương, mặc giáp vàng, đội mão lông trĩ', /悟空|大圣|美猴王/, 'Ngộ Không nhảy khỏi đám mây.'],
      ['role', 'Đường Tăng', 'Nhà sư trẻ, khoác cà sa', /唐僧/, 'Đường Tăng chắp tay.'],
      ['role', 'Nhà vua', 'Vua trung niên, long bào vàng', /皇帝|帝王/, 'Nhà vua bước xuống ngai.'],
      ['place', 'Điện vua', 'Đại điện trong cung, cột đỏ, có ngai', /宫殿|皇宫|大殿/, 'Cả đại điện im phăng phắc.'],
      ['place', 'Quán trọ', 'Quán trọ gỗ hai tầng thời xưa', /客栈/, 'Hai thầy trò ghé quán trọ.'],
      ['place', 'Đường núi', 'Đường mòn men sườn núi', /山路|山间|山道/, 'Đường núi mỗi lúc một dốc.'],
      ['prop', 'Đèn lồng', 'Đèn lồng giấy đỏ', /灯笼/, 'Chủ quán treo đèn lồng.'],
      ['prop', 'Thanh kiếm', 'Kiếm thẳng, chuôi gỗ', /剑/, 'Nhà vua đặt thanh kiếm lên án.'],
    ],
  ],
];

const facts = (sought: Sought[]): StoryFacts => {
  const needs = sought.map(([kind, name, looks, , quote], i): AssetNeed => ({ id: `thu-${i + 1}`, kind, name, looks, usedBy: null, neededFor: [`b${i + 1}.m1`], quotes: quote ? [quote] : [] }));
  const beats = needs.map((n, i) => ({ id: `b${i + 1}`, quote: n.quotes[0] ?? n.name, speaker: null, mustSee: [{ id: `b${i + 1}.m1`, kind: 'object' as const, what: n.name, uses: [n.id], level: 'must' as const }] }));
  return { needs, scenes: [{ id: 'S01', title: 'Đề thi', context: { story: 'Chuyện mới bắt đầu.', mood: 'yên', people: [] }, present: needs.filter(n => n.kind === 'role').map(n => n.id), beats }] };
};

export default function exam(): Question<{ story: typeof StoryFacts }, { files: Contract<LibraryFile[]> }>[] {
  return stories.map(([about, sought]) => ({
    about,
    input: { story: facts(sought) },
    mistakes: ({ files }) => sought.filter(([, , , right]) => !files.some(f => right.test(f.name))).map(([, name]) => `bỏ sót ${name}, đưa về: ${files.map(f => f.name.slice(0, 14)).join(' | ')}`),
  }));
}
