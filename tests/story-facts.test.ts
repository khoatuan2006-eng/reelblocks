// story.facts without a model: the words of the author are never lost, mistakes are told all at once, and its exam is
// put to the test too: good answers pass, every trap is caught.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Runner, Store, WorkDesk } from '#core';
import type { StoryFacts } from '#contracts';
import { openBench } from '../blocks/story.facts/bench.ts';
import facts from '../blocks/story.facts/block.ts';
import { problemsIn, wrongKnown } from '../blocks/story.facts/check.ts';
import type { StoryDraft } from '../blocks/story.facts/draft.ts';
import exam from '../blocks/story.facts/exam/exam.ts';
import { factsFrom } from '../blocks/story.facts/finish.ts';
import { numbered, sentencesOf } from '../blocks/story.facts/source.ts';

type Needs = Record<string, [kind: 'role' | 'place' | 'prop', name: string, usedBy?: string]>;
/** First sentence, last sentence, speaker, and what is used by what must be seen. */
type Told = [from: number, to: number, speaker: string | null, uses: string[]];
type Acted = Told[] & { present?: string[]; story?: string; inside?: Record<string, string> };
/** A scene with someone in it who neither speaks nor does anything that must be seen. */
const beside = (present: string[], ...beats: Told[]): Acted => Object.assign(beats, { present });
/** What a scene is about, and what is in someone's heart. */
const about = (story: string, inside: Record<string, string>, beats: Acted): Acted => Object.assign(beats, { story, inside });
const drafted = (needs: Needs, ...scenes: Acted[]): StoryDraft => ({
  needs: Object.entries(needs).map(([id, [kind, name, usedBy = null]]) => ({ id, kind, name, looks: name, usedBy })),
  scenes: scenes.map(beats => {
    const there = new Set([...(beats.present ?? []), ...beats.flatMap(([, , speaker, uses]) => [speaker ?? [], uses].flat())].filter(id => needs[id]?.[0] === 'role'));
    return {
      title: 'Cảnh', present: beats.present ?? [], context: { story: beats.story ?? 'Chuyện tới đây.', mood: 'yên', people: [...there].map(who => ({ who, inside: beats.inside?.[who] ?? 'Bình thản.' })) },
      beats: [...beats].map(([from, to, speaker, uses]) => ({ from, to, speaker, mustSee: [{ kind: 'action', what: 'Việc trong truyện', uses, level: 'must' }] })),
    };
  }),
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
  assert.deepEqual(scenes.map(s => s.present), [['lan'], ['lan']], 'ai nói hay làm thì có mặt, dù không ghi');
  assert.deepEqual(needs[0]!.quotes.map(q => q.trim()), ['Lan thắp đèn. Đèn sáng.', '"Ai đó?" Lan hỏi.', 'Lan ngồi.'], 'ba beat đầu, kể cả beat chỉ nói');
});

test('all mistakes come back at once, each with its place', () => {
  const sentences = sentencesOf('Một. Hai. Ba.\n***\nNăm. Sáu.'), needs: Needs = { lan: ['role', 'Lan'], bep: ['place', 'Bếp'] };
  const wrong = (n: Needs, ...scenes: Acted[]) => problemsIn(sentences, drafted(n, ...scenes));
  assert.deepEqual(wrong(needs, [[1, 6, 'lan', ['bep']]]), []);
  assert.deepEqual(wrong(needs, [[1, 1, 'lan', ['bep']], [3, 5, null, ['lan']]]), ['S01 b2 (câu 3–5): bỏ sót câu 2 ở ngay trước', 'bỏ sót câu 6 ở cuối truyện']);
  assert.deepEqual(wrong(needs, [[1, 3, 'lan', ['bep']], [2, 6, null, ['lan']]]), ['S01 b2 (câu 2–6): phải bắt đầu từ câu 4, vì các câu trước đã dùng rồi']);
  assert.deepEqual(wrong(needs, [[1, 4, 'lan', ['bep']], [6, 5, null, ['lan']], [5, 9, null, ['lan']]]), ['S01 b2 (câu 6–5): câu đầu đứng sau câu cuối', 'S01 b3 (câu 5–9): truyện chỉ có 6 câu', 'bỏ sót câu 5–6 ở cuối truyện']);
  assert.deepEqual(wrong(needs, [[1, 3, 'lan', ['bep']], [4, 4, null, ['lan']], [5, 6, null, ['lan']]]), ['S01 b2 (câu 4): không có chữ nào để đọc, hãy gộp vào beat bên cạnh']);
  assert.deepEqual(wrong({ ...needs, den: ['prop', 'Đèn', 'bep'] }, [[1, 5, 'bep', ['bep']]], [[6, 6, null, ['lan', 'meo']]]), [
    'den: usedBy "bep" không phải một role trong "needs"',
    'S01 b1 (câu 1–5): người nói "bep" không phải một role trong "needs"',
    'S02 b2 (câu 6): dùng "meo" mà "needs" không có',
    'S02 chưa có nơi chốn nào trong "uses"',
    'không cảnh nào dùng tới: den. Thêm vào đúng chỗ, hoặc bỏ khỏi "needs"',
  ]);
  assert.deepEqual(wrong(needs, [[1, 3, null, ['bep']]], beside(['bep', 'lan'], [5, 6, null, ['bep']])), ['S02: bỏ sót câu 4 ở ngay trước', 'S02 "present" có "bep", không phải một role trong "needs"']);
  const one = drafted(needs, [[1, 6, 'lan', ['bep']]]), withPeople = (...who: string[]) => problemsIn(sentences, { ...one, scenes: [{ ...one.scenes[0]!, context: { ...one.scenes[0]!.context, people: who.map(w => ({ who: w, inside: 'Vui.' })) } }] });
  assert.deepEqual([withPeople('lan'), withPeople()], [[], ['S01 "context.people" chưa nói gì về: lan']]);
  assert.deepEqual(withPeople('lan', 'lan', 'bep'), ['S01 "context.people" nói hai lần về: lan', 'S01 "context.people" có "bep", không phải một vai có mặt trong cảnh']);
  const twice = one;
  assert.deepEqual(problemsIn(sentences, { ...twice, needs: [...twice.needs, twice.needs[0]!] }), ['"needs" trùng mã: lan']);
});

test('a story is laid out scene by scene, and one of them is done over without the rest', async () => {
  const text = `Lan thắp đèn. Bà Tư ngồi bên cửa. ${'Mưa rơi mãi trên mái ngói cũ kỹ của căn nhà. '.repeat(6)}\n\nSáng ra, vườn trống. "Lan ơi!" Nam gọi.`, sentences = sentencesOf(text);
  const { needs, scenes: [night, morning] } = drafted({ lan: ['role', 'Lan'], tu: ['role', 'Bà Tư bán trà'], nam: ['role', 'Nam'], bep: ['place', 'Bếp'], vuon: ['place', 'Vườn'] }, [[1, 2, null, ['lan', 'bep']], [3, 8, null, ['bep']]], [[9, 9, null, ['vuon']], [10, 11, 'nam', ['nam']]]);
  const { tools, draft } = openBench(sentences, undefined), use = async (name: string, input: unknown = {}) => ((await tools.find(t => t.name === name)!.call(input)) as { text: string }[])[0]!.text;
  await assert.rejects(use('story.put_scene', night), /Chưa ghi cảnh "Cảnh".*\n- b1 \(câu 1–2\): dùng "lan" mà "needs" không có/);
  await assert.rejects(use('story.put_needs', { needs: [...needs, { ...needs[0]!, usedBy: 'bep' }], drop: [] }), /trùng mã: lan\n- lan: usedBy "bep"/);
  assert.match(await use('story.put_needs', { needs, drop: [] }), /5 thứ cần có hình; chưa có cảnh nào\. Chưa có: câu 1–11\./);
  const first = await use('story.put_scene', night);
  assert.match(first, /S01 "Cảnh" \(câu 1–8, 2 beat\)\. Chưa có: câu 9–11\./);
  assert.match(first, /b2 \(câu 3–8\) đọc lên khoảng 2\d giây/);
  assert.match(first, /Bà Tư bán trà được nhắc ở câu 2 mà không có mặt ở S01/);
  assert.match(await use('story.put_scene', morning), /Mọi câu đều đã có chỗ.*\n.*\n- Lan được nhắc ở câu 10 mà không có mặt ở S02.*thêm "lan" vào "present"/);
  // Once the notes were read: the old woman is there, and so is Lan, who was called.
  const joined = (scene: StoryDraft['scenes'][number], who: string) => ({ ...scene, present: [who], context: { ...scene.context, people: [...scene.context.people, { who, inside: 'Lặng nghe.' }] } });
  assert.doesNotMatch(await use('story.put_scene', joined(night!, 'tu')), /được nhắc/);
  assert.doesNotMatch(await use('story.put_scene', joined(morning!, 'lan')), /Số đo/);
  assert.deepEqual([draft().scenes.length, problemsIn(sentences, draft())], [2, []]);
  // A scene that reaches into the next one takes its place, and what it held is open again.
  assert.match(await use('story.put_scene', { ...night!, beats: [...night!.beats, { ...morning!.beats[0]!, mustSee: night!.beats[0]!.mustSee }] }), /S01 "Cảnh" \(câu 1–9, 3 beat\)\. Chưa có: câu 10–11\./);
  assert.match(await use('story.show'), /Tới lúc này: Chuyện tới đây\. Không khí: yên\. lan: Bình thản\./);
  assert.match(await use('story.show'), /- tu \[role\] Bà Tư bán trà: .*\n[^]*S01\. Cảnh\. Có mặt: không ghi ai\n.*\nb1 \(câu 1–2\): Việc trong truyện \[action, must: lan, bep\]/);
  const again = openBench(sentences, draft());
  assert.deepEqual(again.draft(), draft(), 'bài bị trả lại nằm sẵn trên bàn');
});

/** What a careful reader hands in for each story of the exam. */
const good: Record<string, StoryDraft> = {
  'Hẹn trước cổng trường': drafted({ minh: ['role', 'Minh'], lan: ['role', 'Lan'], 'dong-ho': ['prop', 'Đồng hồ đeo tay', 'minh'], 'dien-thoai': ['prop', 'Điện thoại', 'minh'], cong: ['place', 'Cổng trường'] }, beside(['lan'],
    [1, 2, null, ['minh', 'dong-ho', 'cong']], [3, 4, null, ['minh', 'dien-thoai']], [5, 6, 'minh', ['minh']],
  )),
  'Tin từ cha': drafted({ lan: ['role', 'Lan'], 'dua-thu': ['role', 'Người đưa thư'], meo: ['role', 'Con mèo'], 'thu-niem': ['prop', 'Phong thư còn niêm'], 'thu-mo': ['prop', 'Tờ thư đã mở'], them: ['place', 'Bậc thềm trước nhà'] }, beside(['meo'],
    [1, 1, null, ['lan', 'dua-thu', 'thu-niem', 'them']], [2, 3, null, ['lan', 'thu-mo']], [4, 5, 'lan', ['lan']],
  )),
  'Chuyến tàu đêm': drafted({
    duy: ['role', 'Duy'], 'soat-ve': ['role', 'Bác soát vé'], 'ba-cu': ['role', 'Bà cụ'], cho: ['role', 'Con chó gầy'], 'ong-noi': ['role', 'Ông nội'],
    'va-li': ['prop', 'Va li nâu', 'duy'], gio: ['prop', 'Giỏ tre', 'ba-cu'], cam: ['prop', 'Quả cam'], anh: ['prop', 'Tấm ảnh cũ', 'ba-cu'],
    'san-ga': ['place', 'Sân ga đêm'], toa: ['place', 'Toa tàu số năm'], 'ga-nui': ['place', 'Ga nhỏ trên núi'], 'da-trang': ['place', 'Ga Đá Trắng'],
  },
    [[1, 2, null, ['duy', 'va-li', 'san-ga']], [3, 4, 'soat-ve', ['soat-ve']], [5, 6, null, ['duy']]],
    [[7, 8, null, ['ba-cu', 'gio', 'duy', 'toa']], [9, 10, 'ba-cu', ['ba-cu']], [11, 12, 'duy', ['duy']], [13, 14, null, ['ba-cu', 'cam', 'duy']]],
    [[15, 17, null, ['duy', 'ga-nui']], [18, 20, null, ['cho', 'duy', 'cam']], [21, 22, 'ba-cu', ['ba-cu']]],
    [[23, 25, null, ['duy', 'gio', 'ba-cu', 'toa']], [26, 28, null, ['anh', 'duy']]],
    [[29, 31, null, ['ong-noi', 'da-trang']], [32, 33, 'duy', ['duy', 'ong-noi']], [34, 36, 'ong-noi', ['ong-noi']], [37, 39, null, ['duy', 'toa', 'cam']]],
  ),
  'Trận đấu trên cầu đá': drafted({ vu: ['role', 'Vũ'], 'hac-sa': ['role', 'Hắc Sa'], 'cu-xi': ['prop', 'Rìu Cự Xỉ', 'hac-sa'], cau: ['place', 'Cầu đá bắc qua vực'] }, [
    [1, 2, null, ['vu', 'cau']], [3, 4, null, ['hac-sa', 'cu-xi']], [5, 6, 'hac-sa', ['hac-sa']], [7, 9, null, ['vu']], [10, 10, null, ['hac-sa', 'cu-xi']], [11, 12, 'vu', ['vu']],
  ]),
  'Kiếm khách trên núi tuyết': drafted({ 'co-phong': ['role', 'Cô Phong'], be: ['role', 'Cậu bé'], kiem: ['prop', 'Thanh kiếm gỉ'], choi: ['prop', 'Cây chổi'], leu: ['place', 'Túp lều tranh trên núi tuyết'] }, [
    [1, 3, null, ['co-phong', 'leu']], [4, 5, null, ['co-phong', 'kiem']], [6, 6, null, ['be']], [7, 7, null, ['co-phong', 'be', 'choi']],
  ]),
  'Chén trà ở cổng trấn': drafted({ bach: ['role', 'Bạch Dạ'], tu: ['role', 'Bà Tư bán trà'], ngua: ['role', 'Con ngựa ô'], tra: ['prop', 'Chén trà'], cong: ['place', 'Cổng trấn'], quan: ['place', 'Quán trà'] }, [
    [1, 3, null, ['bach', 'ngua', 'cong']], [4, 4, 'tu', ['tu', 'quan']], [5, 7, null, ['bach', 'tra']],
  ]),
  'Người khách trong mưa': drafted({ minh: ['role', 'Minh'], lan: ['role', 'Lan'], but: ['prop', 'Bút'], thu: ['prop', 'Phong thư dán sáp đỏ'], tiem: ['place', 'Tiệm sách cũ'], pho: ['place', 'Con phố nhỏ'] }, about('Minh tạt vào tránh mưa.', { lan: 'Hoảng hốt vì có người vào, rồi vừa dè chừng vừa mong chờ.' }, [
    [1, 1, null, ['pho']], [2, 2, null, ['minh', 'tiem']], [3, 3, null, ['lan', 'but', 'thu']], [4, 5, 'lan', ['lan']],
  ])),
  'Chiếc ba lô đỏ': drafted({ ha: ['role', 'Hà'], nam: ['role', 'Nam'], me: ['role', 'Mẹ'], 'ba-lo': ['prop', 'Ba lô đỏ', 'ha'], ben: ['place', 'Bến xe'], bep: ['place', 'Căn bếp cũ'] },
    [[1, 2, null, ['ha', 'ba-lo', 'ben']], [3, 4, 'nam', ['nam']], [5, 5, 'ha', ['ha']], [6, 6, 'nam', ['nam']], [7, 7, 'ha', ['ha']], [8, 9, null, ['nam']]],
    about('Mười năm trước Hà bỏ đi vì mẹ giận, từ đó chưa về.', { me: 'Nhớ con mà không nói ra.' }, [[10, 10, null, ['me', 'ba-lo', 'bep']], [11, 12, 'me', ['me']]]),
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
    const { needs, scenes } = good[about]!;
    for (const [tool, given] of [['story.put_needs', { needs, drop: [] }], ...scenes.map(s => ['story.put_scene', s]), ['submit', {}]] as [string, object][]) {
      const { parts, failed } = await desk.use(id, tool, given);
      assert.equal(failed, false, `${about}, ${tool}: ${parts.map(p => ('text' in p ? p.text : '')).join()}`);
    }
    assert.deepEqual(await mistakes((await running).outputs), [], about);
  }
});

test('every trap of the exam is caught, and named', async () => {
  const caught = async (about: string, spoil: (s: StoryFacts) => void, why: RegExp) => {
    const { input, mistakes } = question(about), story = factsFrom(sentencesOf(input.source.text), structuredClone(good[about]!));
    spoil(story);
    const found = await mistakes({ story });
    assert.ok(found.length && found.every(m => why.test(m)), `${about}, ${why}: ${found.join(' | ') || 'không bắt được'}`);
  };
  const need = (id: string, kind: 'role' | 'place' | 'prop', name: string): StoryFacts['needs'][number] => ({ id, kind, name, looks: name, usedBy: null, neededFor: [], quotes: [] });
  const beats = (s: StoryFacts) => s.scenes.flatMap(c => c.beats);

  await caught('Trận đấu trên cầu đá', s => s.needs.push(need('chieu', 'role', 'Thủy Long Trảm')), /chiêu thức/);
  await caught('Trận đấu trên cầu đá', s => s.needs.push(need('su-phu', 'role', 'Sư phụ')), /chỉ được nhắc tới/);
  await caught('Trận đấu trên cầu đá', s => (s.needs.find(n => n.id === 'cu-xi')!.usedBy = 'vu'), /phải thuộc về/);
  await caught('Trận đấu trên cầu đá', s => (beats(s)[2]!.speaker = 'vu'), /Ngươi không qua được/);
  await caught('Trận đấu trên cầu đá', s => (beats(s)[4]!.mustSee[0]!.level = 'nice'), /chém đôi con rồng nước/);
  await caught('Kiếm khách trên núi tuyết', s => s.needs.push(need('tran-mac', 'role', 'Trần Mặc')), /tác giả/);
  await caught('Kiếm khách trên núi tuyết', s => (beats(s)[0]!.mustSee[0]!.uses = ['co-phong']), /S01 không diễn ra ở nơi nào/);
  await caught('Chén trà ở cổng trấn', s => s.needs.push(need('tieu-bach', 'role', 'Tiểu Bạch')), /đúng một role/);
  await caught('Chén trà ở cổng trấn', s => s.needs.push(need('den', 'prop', 'Ngọn đèn')), /không có/);
  await caught('Người khách trong mưa', s => (beats(s)[3]!.quote = beats(s)[3]!.quote.replace('cô hỏi nhỏ', 'cô khẽ hỏi')), /lời truyện bị đổi/);
  await caught('Người khách trong mưa', s => (beats(s)[2]!.mustSee[0]!.uses = ['lan', 'thu']), /bút/);
  await caught('Chiếc ba lô đỏ', s => (beats(s)[4]!.speaker = 'nam'), /Khi nào mẹ hết giận/);
  await caught('Chiếc ba lô đỏ', s => (s.scenes = [{ ...s.scenes[1]!, beats: beats(s) }]), /hai cảnh khác nhau/);
  await caught('Người khách trong mưa', s => (s.scenes[0]!.context.people.find(p => p.who === 'lan')!.inside = 'Tức giận vì bị làm phiền.'), /phải nói \/lan\/i cảm thấy/);
  await caught('Chiếc ba lô đỏ', s => (s.scenes[1]!.context.story = 'Mẹ ở trong bếp.'), /Hà đã bỏ đi vì mẹ giận/);
  await caught('Phiên chợ cuối năm', s => {
    const [a, b, c, ...rest] = beats(s);
    s.scenes[0]!.beats = [{ ...a!, quote: a!.quote + b!.quote + c!.quote, mustSee: [...a!.mustSee, ...b!.mustSee, ...c!.mustSee] }, ...rest];
  }, /^b1 dài \d+ chữ cái/);
  await caught('Phiên chợ cuối năm', s => s.needs.push(need('ga', 'role', 'Con gà trống')), /tò he/);
  await caught('Chiếc đồng hồ trên gác', s => s.needs.push(need('ngoai', 'role', 'Bà ngoại')), /đã mất/);
  await caught('Chiếc đồng hồ trên gác', s => (beats(s)[2]!.speaker = 'toi'), /Tôi vặn ba vòng.*người kể/);
  await caught('Hẹn trước cổng trường', s => (s.scenes[0]!.present = ['minh']), /Lan ơi, ở đây.*phải có mặt/);
  await caught('Hẹn trước cổng trường', s => s.needs.push(need('me', 'role', 'Mẹ')), /đầu dây bên kia/);
  await caught('Tin từ cha', s => (s.needs = s.needs.filter(n => n.id !== 'thu-mo')), /cần 2 đồ vật|phải thấy \/thư/);
  await caught('Tin từ cha', s => (s.scenes[0]!.present = ['lan', 'dua-thu']), /phải có mặt \/mèo/);
  await caught('Chuyến tàu đêm', s => s.scenes[1]!.present.push('ong-noi'), /chỉ được nhắc tới/);
  await caught('Chuyến tàu đêm', s => s.scenes[4]!.present.push('ba-cu'), /đã biến mất/);
  await caught('Chuyến tàu đêm', s => (s.scenes = [...s.scenes.slice(0, 2), { ...s.scenes[2]!, beats: [...s.scenes[2]!.beats, ...s.scenes[3]!.beats] }, s.scenes[4]!]), /hai cảnh khác nhau/);
});

test('the reader of a later episode is told who already has a picture, and an id stands for one thing in all of them', () => {
  const known = [{ id: 'lan', kind: 'role' as const, name: 'Lan', looks: 'Cô gái tóc nâu' }], told = (source: object) => (facts.brief({ source: { title: 'T', text: 'Lan cười.', ...source } })[0] as { text: string }).text;
  assert.match(told({ known }), /- lan \(role\) Lan: Cô gái tóc nâu/);
  assert.equal(told({}), 'Truyện: T\n\n1. Lan cười.');
  const need = (id: string, kind: 'role' | 'prop', name: string) => ({ id, kind, name, looks: 'x', usedBy: null });
  assert.deepEqual(wrongKnown(known, [need('lan', 'role', 'Cô Lan'), need('hoa', 'prop', 'Hoa lan')]), []);
  assert.match(wrongKnown(known, [need('lan', 'prop', 'Hoa lan')])[0]!, /đặt mã khác/);
  assert.match(wrongKnown(known, [need('co-lan', 'role', 'lan')])[0]!, /với mã lan/);
  assert.deepEqual(wrongKnown(undefined, [need('lan', 'prop', 'Hoa lan')]), []);
});
