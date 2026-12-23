// The exam of story.facts is written before the block. Here good answers have to pass it and every trap has to be caught.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StoryFacts } from '#contracts';
import exam from '../blocks/story.facts/exam/exam.ts';

type Needs = Record<string, [kind: 'role' | 'place' | 'prop', name: string, usedBy?: string]>;
/** First paragraph, last paragraph, speaker, and what is used by what must be seen. */
type Told = [from: number, to: number, speaker: string | null, uses: string[]];

const question = (about: string) => exam().find(q => q.about === about)!;
function answer(about: string, needs: Needs, scenes: Told[][]): StoryFacts {
  const paragraphs = question(about).input.source.text.split('\n\n');
  let n = 0;
  return StoryFacts.schema.parse({
    needs: Object.entries(needs).map(([id, [kind, name, usedBy = null]]) => ({ id, kind, name, looks: name, usedBy, neededFor: [], quotes: [] })),
    scenes: scenes.map((beats, i) => ({
      id: `S0${i + 1}`,
      title: 'Cảnh',
      beats: beats.map(([from, to, speaker, uses]) => {
        const id = `b${++n}`;
        return { id, quote: paragraphs.slice(from - 1, to).join('\n\n'), speaker, mustSee: [{ id: `${id}.m1`, kind: 'action', what: 'Việc trong truyện', uses, level: 'must' }] };
      }),
    })),
  });
}

const good: Record<string, () => StoryFacts> = {
  'Trận đấu trên cầu đá': () =>
    answer('Trận đấu trên cầu đá', { vu: ['role', 'Vũ'], 'hac-sa': ['role', 'Hắc Sa'], 'cu-xi': ['prop', 'Rìu Cự Xỉ', 'hac-sa'], cau: ['place', 'Cầu đá bắc qua vực'] }, [
      [[1, 1, null, ['vu', 'cau']], [2, 2, null, ['hac-sa', 'cu-xi']], [3, 3, 'hac-sa', ['hac-sa']], [4, 4, null, ['vu']], [5, 5, null, ['hac-sa', 'cu-xi']], [6, 6, 'vu', ['vu']]],
    ]),
  'Kiếm khách trên núi tuyết': () =>
    answer('Kiếm khách trên núi tuyết', { 'co-phong': ['role', 'Cô Phong'], be: ['role', 'Cậu bé'], kiem: ['prop', 'Thanh kiếm gỉ'], choi: ['prop', 'Cây chổi'], leu: ['place', 'Túp lều tranh trên núi tuyết'] }, [
      [[1, 2, null, ['co-phong', 'leu']], [3, 3, null, ['co-phong', 'kiem']], [4, 4, null, ['be']], [5, 5, null, ['co-phong', 'be', 'choi']]],
    ]),
  'Chén trà ở cổng trấn': () =>
    answer('Chén trà ở cổng trấn', { bach: ['role', 'Bạch Dạ'], tu: ['role', 'Bà Tư bán trà'], ngua: ['role', 'Con ngựa ô'], tra: ['prop', 'Chén trà'], cong: ['place', 'Cổng trấn'], quan: ['place', 'Quán trà'] }, [
      [[1, 2, null, ['bach', 'ngua', 'cong']], [3, 3, 'tu', ['tu', 'quan']], [4, 5, null, ['bach', 'tra']]],
    ]),
  'Người khách trong mưa': () =>
    answer('Người khách trong mưa', { minh: ['role', 'Minh'], lan: ['role', 'Lan'], but: ['prop', 'Bút'], thu: ['prop', 'Phong thư dán sáp đỏ'], tiem: ['place', 'Tiệm sách cũ'] }, [[[1, 1, null, ['minh', 'tiem']], [2, 2, 'lan', ['lan', 'but', 'thu']]]]),
  'Chiếc ba lô đỏ': () =>
    answer('Chiếc ba lô đỏ', { ha: ['role', 'Hà'], nam: ['role', 'Nam'], me: ['role', 'Mẹ'], 'ba-lo': ['prop', 'Ba lô đỏ', 'ha'], ben: ['place', 'Bến xe'], bep: ['place', 'Căn bếp cũ'] }, [
      [[1, 1, null, ['ha', 'ba-lo', 'ben']], [2, 2, 'nam', ['nam']], [3, 3, 'ha', ['ha']], [4, 4, 'nam', ['nam']], [5, 5, 'ha', ['ha']], [6, 6, null, ['nam']]],
      [[7, 7, null, ['me', 'ba-lo', 'bep']], [8, 8, 'me', ['me']]],
    ]),
};
const need = (id: string, kind: 'role' | 'place' | 'prop', name: string): StoryFacts['needs'][number] => ({ id, kind, name, looks: name, usedBy: null, neededFor: [], quotes: [] });

test('a good answer to every story passes', () => {
  assert.deepEqual(exam().map(q => q.about).sort(), Object.keys(good).sort());
  for (const [about, make] of Object.entries(good)) assert.deepEqual(question(about).mistakes({ story: make() }), [], about);
});

test('every trap is caught, and named', () => {
  const caught = (about: string, spoil: (s: StoryFacts) => void, why: RegExp) => {
    const story = good[about]!();
    spoil(story);
    const mistakes = question(about).mistakes({ story });
    assert.ok(mistakes.length && mistakes.every(m => why.test(m)), `${about}, ${why}: ${mistakes.join(' | ') || 'không bắt được'}`);
  };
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
  caught('Người khách trong mưa', s => (beats(s)[1]!.quote = beats(s)[1]!.quote.replace('cô hỏi nhỏ', 'cô khẽ hỏi')), /lời truyện bị đổi/);
  caught('Người khách trong mưa', s => (beats(s)[1]!.mustSee[0]!.uses = ['lan', 'thu']), /bút/);
  caught('Chiếc ba lô đỏ', s => (beats(s)[4]!.speaker = 'nam'), /Khi nào mẹ hết giận/);
  caught('Chiếc ba lô đỏ', s => (s.scenes = [{ ...s.scenes[0]!, beats: beats(s) }]), /hai cảnh khác nhau/);
});
