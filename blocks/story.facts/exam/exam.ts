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
/** The scene of these words has them there, or it has not. */
const there = (words: string, who: RegExp): Say => story => (presentAt(story, words).some(n => who.test(n)) ? [] : [`ở cảnh có "${words}" phải có mặt ${who}, nhận ${presentAt(story, words).join(', ') || 'không ai'}`]);
const away = (words: string, who: RegExp, why: string): Say => story => presentAt(story, words).filter(n => who.test(n)).map(n => `${n} không có mặt ở cảnh có "${words}": ${why}`);
const presentAt = (story: StoryFacts, words: string): string[] => (sceneWith(story, words)?.present ?? []).map(id => nameOf(story, id));
/** The director of the scene of these words is told this, though the lines of the scene do not say it. */
const tells = (words: string, what: string, ...about: RegExp[]): Say => story => {
  const { story: past = '', people = [] } = sceneWith(story, words)?.context ?? {}, told = [past, ...people.map(p => p.inside)].join(' ');
  return about.filter(a => !a.test(told)).map(a => `bối cảnh của cảnh có "${words}" phải cho biết ${what} (${a}), nhận: ${told}`);
};
/** What somebody there feels, by its right name. */
const feels = (words: string, who: RegExp, ...feelings: RegExp[]): Say => story => {
  const inside = (sceneWith(story, words)?.context.people ?? []).filter(p => who.test(nameOf(story, p.who))).map(p => p.inside).join(' ');
  return feelings.filter(f => !f.test(inside)).map(f => `ở cảnh có "${words}" phải nói ${who} cảm thấy ${f}, nhận: ${inside || 'không gì cả'}`);
};
/** One thing that looks different later on needs a picture for each. */
const states = (name: RegExp, count: number, why: string): Say => story => {
  const found = named(story, 'prop', name).map(n => n.name);
  return found.length >= count ? [] : [`cần ${count} đồ vật khớp ${name} vì ${why}, nhận ${found.join(', ') || 'không có'}`];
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

/** The traps of BLUEPRINT 13.1 and of the first whole film, set again with people and words made up for this exam. */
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
      feels('đánh rơi chiếc bút', /lan/i, /giật mình|hoảng|sợ|bất ngờ|lo/i, /cảnh giác|dè chừng|đề phòng|nghi/i, /mong|chờ|hy vọng|hi vọng/i),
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
      tells('Mười năm sau', 'Hà đã bỏ đi vì mẹ giận', /hà|con gái/i, /giận/i),
      feels('Mười năm sau', /mẹ/i, /nhớ|mong|chờ|buồn|hối|day dứt|thương/i),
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
  [
    tale(
      'Hẹn trước cổng trường',
      'Sáng hôm sau, Minh đứng chờ trước cổng trường. Cậu nhìn đồng hồ, thở dài.',
      'Cậu rút điện thoại gọi cho mẹ. Đầu dây bên kia không ai nhấc máy.',
      '"Lan ơi, ở đây!" Minh bỗng vẫy tay gọi lớn.',
    ),
    [
      one('role', /minh/i),
      one('role', /lan/i),
      never('role', /mẹ/i, 'ở đầu dây bên kia, không xuất hiện'),
      one('place', /cổng|trường/i),
      one('prop', /đồng hồ/i),
      one('prop', /điện thoại/i),
      there('Lan ơi, ở đây', /lan/i),
      says('Lan ơi, ở đây', /minh/i),
      shows('vẫy tay gọi lớn', /minh/i),
    ],
  ],
  [
    tale(
      'Tin từ cha',
      'Lan nhận phong thư dán sáp đỏ từ tay người đưa thư.',
      'Cô ngồi xuống bậc thềm, bóc lớp sáp, rút tờ thư ra đọc. Nét chữ của cha nghiêng nghiêng, nhòe đi vì nước mưa.',
      '"Cha sắp về rồi!" Lan reo lên với con mèo đang nằm cạnh.',
    ),
    [
      one('role', /lan/i),
      one('role', /đưa thư/i),
      one('role', /mèo/i),
      never('role', /cha/i, 'chưa về, chỉ được nhắc tới'),
      states(/thư/i, 2, 'phong thư còn niêm và tờ thư đã mở là hai hình khác nhau'),
      there('Cha sắp về rồi', /mèo/i),
      says('Cha sắp về rồi', /lan/i),
      shows('rút tờ thư ra đọc', /lan/i, /thư/i),
    ],
  ],
  [
    tale(
      'Chuyến tàu đêm',
      'Chín giờ tối, sân ga chỉ còn vài ngọn đèn vàng. Duy kéo chiếc va li nâu chạy dọc theo con tàu.',
      '"Còn một phút nữa là tàu chạy!" Bác soát vé giục.',
      'Duy nhảy lên bậc cửa vừa lúc còi hú. Con tàu rùng mình chuyển bánh.',
      'Trong toa số năm, một bà cụ ngồi bên cửa sổ, ôm chiếc giỏ tre trong lòng. Duy đặt va li lên giá rồi ngồi xuống đối diện.',
      '"Cháu về đâu?" Bà cụ hỏi.',
      '"Dạ, cháu về ga Đá Trắng. Ông nội cháu ốm."',
      'Bà cụ gật đầu, mở giỏ lấy ra một quả cam đưa cho Duy. Quả cam còn nguyên cuống lá xanh.',
      'Nửa đêm, tàu dừng ở một ga nhỏ trên núi. Sương trắng phủ kín đường ray. Duy bước xuống sân ga, hít một hơi thật sâu.',
      'Một con chó gầy từ trong sương đi ra, nhìn cậu không chớp mắt. Duy bóc quả cam, chia cho nó một múi. Nó ngửi rồi quay đi.',
      '"Lên tàu thôi cháu ơi!" Bà cụ thò đầu ra cửa sổ gọi.',
      'Khi Duy trở lại toa số năm, bà cụ đã ngủ. Chiếc giỏ tre lăn dưới chân ghế. Cậu nhặt lên, khẽ đặt lại vào lòng bà.',
      'Trong giỏ có một tấm ảnh cũ. Duy giật mình. Người đàn ông trẻ trong ảnh giống hệt ông nội.',
      'Sáng sớm, tàu vào ga Đá Trắng. Nắng trải vàng trên mái ngói. Ông nội chống gậy đứng đợi ở cuối sân ga.',
      '"Ông khỏe rồi ạ?" Duy chạy tới ôm chầm lấy ông.',
      '"Ông khỏe. Có người nhắn là hôm nay cháu về." Ông cười, mắt nhìn qua vai cậu.',
      'Duy quay lại. Cửa sổ toa số năm trống không. Trên ghế chỉ còn một quả cam nằm lăn lóc.',
    ),
    [
      one('role', /duy/i),
      one('role', /bà cụ/i),
      one('role', /ông nội/i),
      one('role', /chó/i),
      one('place', /toa/i),
      one('prop', /va li/i),
      one('prop', /giỏ/i),
      one('prop', /ảnh/i),
      apart('Con tàu rùng mình', 'một bà cụ ngồi bên cửa sổ'),
      apart('đưa cho Duy', 'Nửa đêm'),
      apart('Nó ngửi rồi quay đi', 'bà cụ đã ngủ'),
      apart('giống hệt ông nội', 'Sáng sớm'),
      says('Còn một phút nữa', /soát vé/i),
      says('Cháu về đâu', /bà cụ/i),
      says('Dạ, cháu về ga', /duy/i),
      says('Lên tàu thôi', /bà cụ/i),
      says('Có người nhắn', /ông nội/i),
      there('Lên tàu thôi', /bà cụ/i),
      away('một bà cụ ngồi bên cửa sổ', /ông nội/i, 'chỉ được nhắc tới'),
      away('Người đàn ông trẻ trong ảnh', /ông nội/i, 'chỉ có trong tấm ảnh'),
      away('Cửa sổ toa số năm trống không', /bà cụ/i, 'đã biến mất'),
      shows('chia cho nó một múi', /duy/i, /chó/i, /cam/i),
    ],
  ],
];

export default function exam(): Question<{ source: typeof StorySource }, { story: typeof StoryFacts }>[] {
  return cases.map(([source, say]) => ({ about: source.title, input: { source }, mistakes: ({ story }) => [always(source), ...say].flatMap(s => s(story)) }));
}
