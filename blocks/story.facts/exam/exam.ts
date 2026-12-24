import type { AssetNeed, Beat, StoryFacts, StorySource } from '#contracts';
import type { Question } from '#core';

type Say = (story: StoryFacts) => string[];

const bare = (text: string): string => text.replace(/\s/g, '');
const nameOf = (story: StoryFacts, id: string): string => story.needs.find(n => n.id === id)?.name ?? id;
const named = (story: StoryFacts, kind: AssetNeed['kind'], name: RegExp): AssetNeed[] => story.needs.filter(n => n.kind === kind && name.test(n.name));
const sceneWith = (story: StoryFacts, words: string) => story.scenes.find(s => s.beats.some(b => b.quote.includes(words)));
const beatWith = (story: StoryFacts, words: string): Beat | undefined => sceneWith(story, words)?.beats.find(b => b.quote.includes(words));

/** Exactly one need, whatever the story calls it. */
const one = (kind: AssetNeed['kind'], name: RegExp): Say => story => {
  const found = named(story, kind, name);
  return found.length === 1 ? [] : [`cần đúng một ${kind} khớp ${name}, nhận ${found.map(n => n.name).join(', ') || 'không có'}`];
};
const never = (kind: AssetNeed['kind'], name: RegExp, why: string): Say => story => named(story, kind, name).map(n => `${n.name} không được là ${kind}: ${why}`);
/** Who speaks these words; null is the narrator. */
const says = (words: string, who: RegExp | null): Say => story => {
  const id = beatWith(story, words)?.speaker ?? null, name = id && nameOf(story, id);
  return (who && name ? who.test(name) : !who && !name) ? [] : [`"${words}" là lời của ${who ?? 'người kể'}, nhận ${name ?? 'người kể'}`];
};
/** What the beat must show uses all of these. */
const shows = (words: string, ...names: RegExp[]): Say => story => {
  const used = (beatWith(story, words)?.mustSee ?? []).filter(m => m.level === 'must').flatMap(m => m.uses.map(id => nameOf(story, id)));
  return names.filter(name => !used.some(u => name.test(u))).map(name => `beat có "${words}" phải thấy ${name}, nhận ${used.join(', ') || 'không có gì'}`);
};
const apart = (words: string, later: string): Say => story => (sceneWith(story, words) === sceneWith(story, later) ? [`"${words}" và "${later}" phải ở hai cảnh khác nhau`] : []);
const owned = (thing: RegExp, owner: RegExp): Say => story => named(story, 'prop', thing).filter(n => !n.usedBy || !owner.test(nameOf(story, n.usedBy))).map(n => `${n.name} phải thuộc về ${owner}`);

/** Letters of a beat, some 18 seconds of reading. One picture idea does not carry longer than that. */
const LONGEST = 230;

/** True of every story: not a word lost, every scene happens somewhere, and no beat drags on. */
const always = (source: StorySource): Say => story => [
  ...(bare(story.scenes.flatMap(s => s.beats.map(b => b.quote)).join('')) === bare(source.text) ? [] : ['lời truyện bị đổi, mất hoặc đảo thứ tự']),
  ...story.scenes.filter(s => !s.beats.some(b => b.mustSee.some(m => m.uses.some(id => story.needs.some(n => n.id === id && n.kind === 'place'))))).map(s => `${s.id} không diễn ra ở nơi nào`),
  ...story.scenes.flatMap(s => s.beats.filter(b => b.quote.trim().length > LONGEST).map(b => `${b.id} dài ${b.quote.trim().length} chữ cái, phải chia nhỏ`)),
];

const tale = (title: string, ...paragraphs: string[]): StorySource => ({ title, text: paragraphs.join('\n\n') });

/** The traps of BLUEPRINT 13.1, set again with people and words made up for this exam. */
const cases: [StorySource, Say[]][] = [
  [
    tale(
      'Trận đấu trên cầu đá',
      'Đêm không trăng. Trên cây cầu đá bắc qua vực, Vũ rút thanh đoản đao bên hông.',
      'Đối diện cậu, Hắc Sa hạ cây rìu Cự Xỉ khổng lồ xuống. Mặt cầu nứt toác.',
      '"Ngươi không qua được đây đâu." Hắc Sa nhếch mép.',
      'Vũ kết ấn. Thủy Long Trảm! Một con rồng nước từ dưới vực lao vọt lên.',
      'Hắc Sa vung Cự Xỉ, chém đôi con rồng nước.',
      '"Phong Ấn Thuật của sư phụ, giờ ta mới dùng tới." Vũ nói khẽ.',
    ),
    [
      one('role', /^vũ/i),
      one('role', /hắc sa/i),
      one('prop', /cự xỉ|rìu/i),
      owned(/cự xỉ|rìu/i, /hắc sa/i),
      never('role', /thủy long trảm|phong ấn|cự xỉ/i, 'đó là chiêu thức hoặc vũ khí'),
      never('prop', /thủy long trảm|phong ấn/i, 'đó là chiêu thức'),
      never('role', /sư phụ/i, 'chỉ được nhắc tới'),
      says('Đêm không trăng', null),
      says('Ngươi không qua được', /hắc sa/i),
      says('giờ ta mới dùng tới', /^vũ/i),
      shows('chém đôi con rồng nước', /hắc sa/i, /cự xỉ|rìu/i),
    ],
  ],
  [
    tale(
      'Kiếm khách trên núi tuyết',
      'Nhà văn Trần Mặc từng viết: trong thiên hạ, không ai gặp Cô Phong đến lần thứ hai.',
      'Cô Phong là một kiếm khách già. Ông sống một mình trong túp lều tranh trên đỉnh núi tuyết.',
      'Mỗi sáng ông quét tuyết trước cửa. Thanh kiếm gỉ treo trên vách, ba mươi năm chưa rút.',
      'Một hôm, có cậu bé đến gõ cửa xin học kiếm.',
      'Ông lắc đầu, đưa cho cậu cây chổi.',
    ),
    [
      one('role', /cô phong/i),
      one('role', /cậu bé/i),
      never('role', /trần mặc|nhà văn/i, 'tác giả được trích lời, không xuất hiện'),
      one('prop', /kiếm/i),
      one('prop', /chổi/i),
      shows('đưa cho cậu cây chổi', /cô phong/i, /cậu bé/i, /chổi/i),
    ],
  ],
  [
    tale(
      'Chén trà ở cổng trấn',
      'Thiếu chủ nhà họ Bạch tên là Bạch Dạ. Người trong trấn quen gọi cậu là Tiểu Bạch.',
      'Chiều ấy, Tiểu Bạch dắt con ngựa ô qua cổng trấn.',
      'Bà Tư bán trà vẫy tay gọi: "Thiếu chủ, vào uống chén trà đã!"',
      'Bạch Dạ mỉm cười ngồi xuống. Quán không có lấy một ngọn đèn.',
      'Cậu nâng chén trà, bàn tay khẽ run.',
    ),
    [
      one('role', /bạch|thiếu chủ/i),
      one('role', /bà tư/i),
      one('prop', /chén|trà/i),
      never('prop', /đèn/i, 'truyện nói là không có'),
      says('vào uống chén trà đã', /bà tư/i),
      shows('dắt con ngựa ô', /bạch|thiếu chủ/i, /ngựa/i),
      shows('Cậu nâng chén trà', /bạch|thiếu chủ/i, /chén|trà/i),
    ],
  ],
  [
    tale(
      'Người khách trong mưa',
      'Mưa rào bất chợt đổ xuống con phố nhỏ. Minh đẩy cửa bước vào tiệm sách cũ, giũ nước mưa khỏi vai áo và nhìn quanh những kệ gỗ yên tĩnh.',
      'Sau quầy gỗ, Lan giật mình đánh rơi chiếc bút, tay ôm chặt phong thư dán sáp đỏ. "Ai bảo anh đến đây?" cô hỏi nhỏ, ánh mắt vừa cảnh giác vừa mong chờ.',
    ),
    [
      one('role', /minh/i),
      one('role', /lan/i),
      one('prop', /bút/i),
      one('prop', /thư/i),
      one('place', /tiệm|sách/i),
      says('Ai bảo anh đến đây', /lan/i),
      shows('đẩy cửa bước vào', /minh/i, /tiệm|sách/i),
      shows('đánh rơi chiếc bút', /lan/i, /bút/i, /thư/i),
    ],
  ],
  [
    tale(
      'Chiếc ba lô đỏ',
      'Sáng sớm, bến xe vắng tanh. Hà ngồi trên ghế đá, ôm chiếc ba lô đỏ.',
      '"Chị đi thật à?" Nam hỏi.',
      '"Ừ."',
      '"Bao giờ chị về?"',
      '"Khi nào mẹ hết giận."',
      'Xe lăn bánh. Nam chạy theo đến tận ngã ba.',
      'Mười năm sau, trong căn bếp cũ, mẹ đặt chiếc ba lô đỏ lên bàn.',
      '"Nó gửi về đấy." Mẹ nói, mắt nhìn ra cửa.',
    ),
    [
      one('role', /^(chị )?hà/i),
      one('role', /nam/i),
      one('role', /mẹ/i),
      one('prop', /ba lô/i),
      says('Chị đi thật à', /nam/i),
      says('"Ừ."', /hà/i),
      says('Bao giờ chị về', /nam/i),
      says('Khi nào mẹ hết giận', /hà/i),
      says('Nó gửi về đấy', /mẹ/i),
      apart('Xe lăn bánh', 'Mười năm sau'),
      shows('Mười năm sau', /mẹ/i, /ba lô/i),
    ],
  ],
  [
    tale(
      'Phiên chợ cuối năm',
      'Phiên chợ cuối năm họp từ lúc trời còn tối. Dưới gốc đa, ông Sáu bày mấy con tò he lên chiếc mẹt tre. Thằng Tí đứng nhìn mãi không chịu đi, tay nắm chặt tờ bạc lẻ. Nó chỉ vào con rồng xanh rồi lại rụt tay về. Ông Sáu cười, nhấc con rồng khỏi mẹt và đặt vào tay nó. "Tết này ông cho!" Thằng Tí ngẩn người, rồi cúi đầu thật thấp. Khi nó ngẩng lên, ông đã quay sang nặn một con gà trống cho cô bé đứng bên cạnh.',
    ),
    [
      one('role', /sáu/i),
      one('role', /tí/i),
      one('prop', /rồng/i),
      never('role', /rồng|gà trống/i, 'đó là con tò he'),
      says('Phiên chợ cuối năm họp', null),
      says('Tết này ông cho', /sáu/i),
      shows('đặt vào tay nó', /sáu/i, /tí/i, /rồng/i),
    ],
  ],
  [
    tale(
      'Chiếc đồng hồ trên gác',
      'Tôi mở cánh cửa căn gác, bụi bay mù mịt.',
      'Chiếc đồng hồ quả lắc vẫn đứng ở góc phòng. Ngoại mất đã ba năm, không ai lên dây cho nó nữa.',
      '"Con thử đi." Bố đứng sau lưng tôi, đưa cho tôi chiếc chìa khóa đồng.',
      'Tôi vặn ba vòng. Quả lắc khẽ lay, rồi tích tắc, tích tắc.',
      'Tối hôm đó, cả nhà ngồi quanh mâm cơm dưới bếp. Trên gác, đồng hồ điểm bảy tiếng.',
    ),
    [
      one('role', /tôi|người kể|nhân vật chính/i),
      one('role', /^(ông )?bố/i),
      never('role', /^(bà |ông )?ngoại/i, 'đã mất, chỉ được nhắc tới'),
      one('prop', /đồng hồ/i),
      one('prop', /chìa khóa/i),
      says('Tôi mở cánh cửa', null),
      says('Tôi vặn ba vòng', null),
      says('Con thử đi', /bố/i),
      shows('đưa cho tôi chiếc chìa khóa', /bố/i, /chìa khóa/i),
      apart('tích tắc, tích tắc', 'Tối hôm đó'),
    ],
  ],
];

export default function exam(): Question<{ source: typeof StorySource }, { story: typeof StoryFacts }>[] {
  return cases.map(([source, say]) => ({ about: source.title, input: { source }, mistakes: ({ story }) => [always(source), ...say].flatMap(s => s(story)) }));
}
