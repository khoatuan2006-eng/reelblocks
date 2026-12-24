// story.facts without a model: the words of the author are never lost, mistakes are told all at once, and its exam is
// put to the test too: good answers pass, every trap is caught.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, Store, WorkDesk } from '#core';
import type { StoryFacts } from '#contracts';
import facts from '../blocks/story.facts/block.ts';
import { problemsIn } from '../blocks/story.facts/check.ts';
import type { StoryDraft } from '../blocks/story.facts/draft.ts';
import exam from '../blocks/story.facts/exam/exam.ts';
import { factsFrom } from '../blocks/story.facts/finish.ts';
import { numbered, sentencesOf } from '../blocks/story.facts/source.ts';

type Needs = Record<string, [kind: 'role' | 'place' | 'prop', name: string, usedBy?: string]>;
/** First sentence, last sentence, speaker, and what is used by what must be seen. */
type Told = [from: number, to: number, speaker: string | null, uses: string[]];
const drafted = (needs: Needs, ...scenes: Told[][]): StoryDraft => ({
  needs: Object.entries(needs).map(([id, [kind, name, usedBy = null]]) => ({ id, kind, name, looks: name, usedBy })),
  scenes: scenes.map(beats => ({ title: 'Cảnh', beats: beats.map(([from, to, speaker, uses]) => ({ from, to, speaker, mustSee: [{ kind: 'action', what: 'Việc trong truyện', uses, level: 'must' }] })) })),
});

test('put together again the sentences are the story, whatever it is written like', () => {
  const stories = [
    '"Chị đi thật à?" Nam hỏi.\r\n\r\n"Ừ."\r\n— Đi nhé... Rồi thôi!\r\n***\r\nHết',
    'Một dòng.\nHai dòng không cách nhau\nBa dòng.',
    '\uFEFF  Mở đầu có dấu lạ. “Ngoặc cong!” «Ngoặc Pháp?» (Trong ngoặc.) Cuối.  \n\n',
    '"Không đóng ngoặc. Vẫn còn lời\n\nĐoạn sau.',
    '... Ba chấm trước. ?! Lạ',
    'TP. Hồ Chí Minh có 3.5 triệu xe, v.v. và nữa',
  ];
  for (const text of stories) {
    const sentences = sentencesOf(text);
    assert.equal(sentences.join(''), text);
    assert.ok(sentences.every(s => /\S/.test(s)), text);
  }
  assert.deepEqual(sentencesOf(stories[0]!).map(s => s.trim()), ['"Chị đi thật à?"', 'Nam hỏi.', '"Ừ."', '— Đi nhé...', 'Rồi thôi!', '***', 'Hết']);
  assert.equal(numbered(sentencesOf('Một. Hai.\n\nBa.')), '1. Một.\n2. Hai.\n\n3. Ba.');
});

test('numbers become words, ids run through the whole story, and needs know where they are needed', () => {
  const sentences = sentencesOf('Lan thắp đèn. Đèn sáng.\n\n"Ai đó?" Lan hỏi.\n\nSáng ra, vườn trống. Lan ngồi. Lan đứng.');
  const draft = drafted({ lan: ['role', 'Lan'], den: ['prop', 'Đèn', 'lan'], bep: ['place', 'Bếp'], vuon: ['place', 'Vườn'] }, [[1, 2, null, ['lan', 'den', 'bep', 'lan']], [3, 4, 'lan', ['bep']]], [[5, 5, null, ['vuon']], [6, 6, null, ['lan']], [7, 7, null, ['lan']]]);
  assert.deepEqual(problemsIn(sentences, draft), []);
  const { needs, scenes } = factsFrom(sentences, draft);
  assert.deepEqual(scenes.map(s => [s.id, s.beats.map(b => b.id)]), [['S01', ['b1', 'b2']], ['S02', ['b3', 'b4', 'b5']]]);
  assert.equal(scenes[0]!.beats[0]!.quote, 'Lan thắp đèn. Đèn sáng.\n\n');
  assert.deepEqual(scenes[0]!.beats[0]!.mustSee[0]!.uses, ['lan', 'den', 'bep']);
  assert.deepEqual(needs.map(n => [n.id, n.neededFor]), [['lan', ['b1.m1', 'b4.m1', 'b5.m1']], ['den', ['b1.m1']], ['bep', ['b1.m1', 'b2.m1']], ['vuon', ['b3.m1']]]);
  assert.deepEqual(needs[0]!.quotes.map(q => q.trim()), ['Lan thắp đèn. Đèn sáng.', '"Ai đó?" Lan hỏi.', 'Lan ngồi.'], 'ba beat đầu, kể cả beat chỉ nói');
});

test('all mistakes come back at once, each with its place', () => {
  const sentences = sentencesOf('Một. Hai. Ba.\n***\nNăm. Sáu.'), needs: Needs = { lan: ['role', 'Lan'], bep: ['place', 'Bếp'] };
  const wrong = (n: Needs, ...scenes: Told[][]) => problemsIn(sentences, drafted(n, ...scenes));
  assert.deepEqual(wrong(needs, [[1, 6, 'lan', ['bep']]]), []);
  assert.deepEqual(wrong(needs, [[1, 1, 'lan', ['bep']], [3, 5, null, ['lan']]]), ['S01 b2 (câu 3–5): bỏ sót câu 2 ở ngay trước', 'bỏ sót câu 6 ở cuối truyện']);
  assert.deepEqual(wrong(needs, [[1, 3, 'lan', ['bep']], [2, 6, null, ['lan']]]), ['S01 b2 (câu 2–6): phải bắt đầu từ câu 4, vì các câu trước đã dùng rồi']);
  assert.deepEqual(wrong(needs, [[1, 4, 'lan', ['bep']], [6, 5, null, ['lan']], [5, 9, null, ['lan']]]), ['S01 b2 (câu 6–5): câu đầu đứng sau câu cuối', 'S01 b3 (câu 5–9): truyện chỉ có 6 câu', 'bỏ sót câu 5–6 ở cuối truyện']);
  assert.deepEqual(wrong(needs, [[1, 3, 'lan', ['bep']], [4, 4, null, ['lan']], [5, 6, null, ['lan']]]), ['S01 b2 (câu 4): không có chữ nào để đọc, hãy gộp vào beat bên cạnh']);
  assert.deepEqual(wrong({ ...needs, den: ['prop', 'Đèn', 'bep'] }, [[1, 5, 'bep', ['bep']]], [[6, 6, null, ['lan', 'meo']]]), [
    'den: usedBy "bep" không phải một role trong "needs"',
    'S01 b1 (câu 1–5): người nói "bep" không phải một role trong "needs"',
    'S02 b2 (câu 6): dùng "meo" mà "needs" không có',
    'S02: chưa có nơi chốn nào trong "uses"',
    'không beat nào dùng tới: den. Thêm vào "uses" đúng chỗ, hoặc bỏ khỏi "needs"',
  ]);
  const twice = drafted(needs, [[1, 6, 'lan', ['bep']]]);
  assert.deepEqual(problemsIn(sentences, { ...twice, needs: [...twice.needs, twice.needs[0]!] }), ['"needs" trùng mã: lan']);
});

/** What a careful reader hands in for each story of the exam. */
const good: Record<string, StoryDraft> = {
  'Trận đấu trên cầu đá': drafted({ vu: ['role', 'Vũ'], 'hac-sa': ['role', 'Hắc Sa'], 'cu-xi': ['prop', 'Rìu Cự Xỉ', 'hac-sa'], cau: ['place', 'Cầu đá bắc qua vực'] }, [
    [1, 2, null, ['vu', 'cau']], [3, 4, null, ['hac-sa', 'cu-xi']], [5, 6, 'hac-sa', ['hac-sa']], [7, 9, null, ['vu']], [10, 10, null, ['hac-sa', 'cu-xi']], [11, 12, 'vu', ['vu']],
  ]),
  'Kiếm khách trên núi tuyết': drafted({ 'co-phong': ['role', 'Cô Phong'], be: ['role', 'Cậu bé'], kiem: ['prop', 'Thanh kiếm gỉ'], choi: ['prop', 'Cây chổi'], leu: ['place', 'Túp lều tranh trên núi tuyết'] }, [
    [1, 3, null, ['co-phong', 'leu']], [4, 5, null, ['co-phong', 'kiem']], [6, 6, null, ['be']], [7, 7, null, ['co-phong', 'be', 'choi']],
  ]),
  'Chén trà ở cổng trấn': drafted({ bach: ['role', 'Bạch Dạ'], tu: ['role', 'Bà Tư bán trà'], ngua: ['role', 'Con ngựa ô'], tra: ['prop', 'Chén trà'], cong: ['place', 'Cổng trấn'], quan: ['place', 'Quán trà'] }, [
    [1, 3, null, ['bach', 'ngua', 'cong']], [4, 4, 'tu', ['tu', 'quan']], [5, 7, null, ['bach', 'tra']],
  ]),
  'Người khách trong mưa': drafted({ minh: ['role', 'Minh'], lan: ['role', 'Lan'], but: ['prop', 'Bút'], thu: ['prop', 'Phong thư dán sáp đỏ'], tiem: ['place', 'Tiệm sách cũ'], pho: ['place', 'Con phố nhỏ'] }, [
    [1, 1, null, ['pho']], [2, 2, null, ['minh', 'tiem']], [3, 3, null, ['lan', 'but', 'thu']], [4, 5, 'lan', ['lan']],
  ]),
  'Chiếc ba lô đỏ': drafted({ ha: ['role', 'Hà'], nam: ['role', 'Nam'], me: ['role', 'Mẹ'], 'ba-lo': ['prop', 'Ba lô đỏ', 'ha'], ben: ['place', 'Bến xe'], bep: ['place', 'Căn bếp cũ'] },
    [[1, 2, null, ['ha', 'ba-lo', 'ben']], [3, 4, 'nam', ['nam']], [5, 5, 'ha', ['ha']], [6, 6, 'nam', ['nam']], [7, 7, 'ha', ['ha']], [8, 9, null, ['nam']]],
    [[10, 10, null, ['me', 'ba-lo', 'bep']], [11, 12, 'me', ['me']]],
  ),
  'Phiên chợ cuối năm': drafted({ sau: ['role', 'Ông Sáu'], ti: ['role', 'Thằng Tí'], rong: ['prop', 'Con rồng tò he'], cho: ['place', 'Phiên chợ dưới gốc đa'] }, [
    [1, 2, null, ['sau', 'cho']], [3, 4, null, ['ti', 'rong']], [5, 5, null, ['sau', 'ti', 'rong']], [6, 6, 'sau', ['sau']], [7, 8, null, ['ti', 'sau']],
  ]),
  'Chiếc đồng hồ trên gác': drafted({ toi: ['role', 'Tôi'], bo: ['role', 'Bố'], 'dong-ho': ['prop', 'Đồng hồ quả lắc'], chia: ['prop', 'Chìa khóa đồng', 'bo'], gac: ['place', 'Căn gác'], bep: ['place', 'Căn bếp'] },
    [[1, 3, null, ['toi', 'dong-ho', 'gac']], [4, 5, 'bo', ['bo', 'chia']], [6, 7, null, ['toi', 'dong-ho']]],
    [[8, 9, null, ['toi', 'bo', 'bep']]],
  ),
};
const question = (about: string) => exam().find(q => q.about === about)!;

test('good answers go through the block and pass the exam', async () => {
  assert.deepEqual(exam().map(q => q.about).sort(), Object.keys(good).sort());
  const desk = new WorkDesk('thử'), runner = new Runner({ store: new Store(':memory:'), tools: [], limits: {}, thinkerFor: () => desk });
  for (const { about, input, mistakes } of exam()) {
    const running = runner.run(facts, input);
    await new Promise(setImmediate);
    const { id, parts } = desk.next()!;
    assert.match((parts[0] as { text: string }).text, new RegExp(`^Truyện: ${about}\n\n1\\. `));
    assert.deepEqual((await desk.use(id, 'submit', good[about])).failed, false, about);
    assert.deepEqual(mistakes((await running).outputs), [], about);
  }
});

test('every trap of the exam is caught, and named', () => {
  const caught = (about: string, spoil: (s: StoryFacts) => void, why: RegExp) => {
    const { input, mistakes } = question(about), story = factsFrom(sentencesOf(input.source.text), structuredClone(good[about]!));
    spoil(story);
    const found = mistakes({ story });
    assert.ok(found.length && found.every(m => why.test(m)), `${about}, ${why}: ${found.join(' | ') || 'không bắt được'}`);
  };
  const need = (id: string, kind: 'role' | 'place' | 'prop', name: string): StoryFacts['needs'][number] => ({ id, kind, name, looks: name, usedBy: null, neededFor: [], quotes: [] });
  const beats = (s: StoryFacts) => s.scenes.flatMap(c => c.beats);

  caught('Trận đấu trên cầu đá', s => s.needs.push(need('chieu', 'role', 'Thủy Long Trảm')), /chiêu thức/);
  caught('Trận đấu trên cầu đá', s => s.needs.push(need('su-phu', 'role', 'Sư phụ')), /chỉ được nhắc tới/);
  caught('Trận đấu trên cầu đá', s => (s.needs.find(n => n.id === 'cu-xi')!.usedBy = 'vu'), /phải thuộc về/);
  caught('Trận đấu trên cầu đá', s => (beats(s)[2]!.speaker = 'vu'), /Ngươi không qua được/);
  caught('Trận đấu trên cầu đá', s => (beats(s)[4]!.mustSee[0]!.level = 'nice'), /chém đôi con rồng nước/);
  caught('Kiếm khách trên núi tuyết', s => s.needs.push(need('tran-mac', 'role', 'Trần Mặc')), /tác giả/);
  caught('Kiếm khách trên núi tuyết', s => (beats(s)[0]!.mustSee[0]!.uses = ['co-phong']), /S01 không diễn ra ở nơi nào/);
  caught('Chén trà ở cổng trấn', s => s.needs.push(need('tieu-bach', 'role', 'Tiểu Bạch')), /đúng một role/);
  caught('Chén trà ở cổng trấn', s => s.needs.push(need('den', 'prop', 'Ngọn đèn')), /không có/);
  caught('Người khách trong mưa', s => (beats(s)[3]!.quote = beats(s)[3]!.quote.replace('cô hỏi nhỏ', 'cô khẽ hỏi')), /lời truyện bị đổi/);
  caught('Người khách trong mưa', s => (beats(s)[2]!.mustSee[0]!.uses = ['lan', 'thu']), /bút/);
  caught('Chiếc ba lô đỏ', s => (beats(s)[4]!.speaker = 'nam'), /Khi nào mẹ hết giận/);
  caught('Chiếc ba lô đỏ', s => (s.scenes = [{ ...s.scenes[0]!, beats: beats(s) }]), /hai cảnh khác nhau/);
  caught('Phiên chợ cuối năm', s => {
    const [a, b, c, ...rest] = beats(s);
    s.scenes[0]!.beats = [{ ...a!, quote: a!.quote + b!.quote + c!.quote, mustSee: [...a!.mustSee, ...b!.mustSee, ...c!.mustSee] }, ...rest];
  }, /^b1 dài \d+ chữ cái/);
  caught('Phiên chợ cuối năm', s => s.needs.push(need('ga', 'role', 'Con gà trống')), /tò he/);
  caught('Chiếc đồng hồ trên gác', s => s.needs.push(need('ngoai', 'role', 'Bà ngoại')), /đã mất/);
  caught('Chiếc đồng hồ trên gác', s => (beats(s)[2]!.speaker = 'toi'), /Tôi vặn ba vòng.*người kể/);
});
