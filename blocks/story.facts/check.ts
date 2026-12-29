import type { StorySource } from '#contracts';
import type { DraftNeed, DraftScene, StoryDraft } from './draft.ts';

export const span = (from: number, to: number): string => (from === to ? `câu ${from}` : `câu ${from}–${to}`);
export const sceneId = (i: number): string => `S${String(i + 1).padStart(2, '0')}`;

/** Objective problems of the list of needs by itself. */
export function wrongNeeds(needs: DraftNeed[]): string[] {
  const roles = new Set(needs.filter(n => n.kind === 'role').map(n => n.id)), twice = needs.map(n => n.id).filter((id, i, all) => all.indexOf(id) !== i);
  return [
    ...(twice.length ? [`"needs" trùng mã: ${[...new Set(twice)].join(', ')}`] : []),
    ...needs.filter(n => n.usedBy !== null && !roles.has(n.usedBy)).map(n => `${n.id}: usedBy "${n.usedBy}" không phải một role trong "needs"`),
  ];
}

/** Objective problems of one scene. `first` is the number its first beat has in the whole story. */
export function wrongIn({ beats, present, context }: DraftScene, sentences: string[], needs: DraftNeed[], first = 1): string[] {
  const kinds = new Map(needs.map(n => [n.id, n.kind])), wrong: string[] = [];
  let next = beats[0]!.from;
  for (const [i, { from, to, speaker, mustSee }] of beats.entries()) {
    const beat = `b${first + i} (${span(from, to)})`;
    if (from > to) wrong.push(`${beat}: câu đầu đứng sau câu cuối`);
    else if (to > sentences.length) wrong.push(`${beat}: truyện chỉ có ${sentences.length} câu`);
    else {
      if (from > next) wrong.push(`${beat}: bỏ sót ${span(next, from - 1)} ở ngay trước`);
      if (from < next) wrong.push(`${beat}: phải bắt đầu từ câu ${next}, vì các câu trước đã dùng rồi`);
      if (!/[\p{L}\p{N}]/u.test(sentences.slice(from - 1, to).join(''))) wrong.push(`${beat}: không có chữ nào để đọc, hãy gộp vào beat bên cạnh`);
      next = Math.max(next, to + 1);
    }
    if (speaker !== null && kinds.get(speaker) !== 'role') wrong.push(`${beat}: người nói "${speaker}" không phải một role trong "needs"`);
    for (const id of new Set(mustSee.flatMap(m => m.uses))) if (!kinds.has(id)) wrong.push(`${beat}: dùng "${id}" mà "needs" không có`);
  }
  for (const id of present) if (kinds.get(id) !== 'role') wrong.push(`"present" có "${id}", không phải một role trong "needs"`);
  const acting = [...new Set([...present, ...beats.flatMap(b => [b.speaker ?? [], ...b.mustSee.map(m => m.uses)].flat())])].filter(id => kinds.get(id) === 'role'), told = context.people.map(p => p.who);
  const silent = acting.filter(id => !told.includes(id)), twice = told.filter((id, i) => told.indexOf(id) !== i);
  // The director stages what somebody feels, and is not told the story.
  if (silent.length) wrong.push(`"context.people" chưa nói gì về: ${silent.join(', ')}`);
  if (twice.length) wrong.push(`"context.people" nói hai lần về: ${[...new Set(twice)].join(', ')}`);
  for (const id of new Set(told)) if (!acting.includes(id)) wrong.push(`"context.people" có "${id}", không phải một vai có mặt trong cảnh`);
  // scene.pack cannot build a scene that happens nowhere.
  if (!beats.some(b => b.mustSee.some(m => m.uses.some(id => kinds.get(id) === 'place')))) wrong.push('chưa có nơi chốn nào trong "uses"');
  return wrong;
}

/** Every objective problem of the whole work at once, each named the way the user and the model will find it. */
export function problemsIn(sentences: string[], { needs, scenes }: StoryDraft): string[] {
  const wrong = wrongNeeds(needs), used = new Set<string>();
  let next = 1, first = 1;
  for (const [i, scene] of scenes.entries()) {
    const id = sceneId(i), { from } = scene.beats[0]!;
    if (from > next) wrong.push(`${id}: bỏ sót ${span(next, from - 1)} ở ngay trước`);
    if (from < next) wrong.push(`${id}: phải bắt đầu từ câu ${next}, vì các câu trước đã dùng rồi`);
    wrong.push(...wrongIn(scene, sentences, needs, first).map(w => `${id} ${w}`));
    first += scene.beats.length;
    next = Math.max(next, ...scene.beats.filter(b => b.from <= b.to && b.to <= sentences.length).map(b => b.to + 1));
    for (const id of [...scene.present, ...scene.beats.flatMap(b => [b.speaker ?? [], ...b.mustSee.map(m => m.uses)].flat())]) used.add(id);
  }
  if (next <= sentences.length) wrong.push(`bỏ sót ${span(next, sentences.length)} ở cuối truyện`);

  // Each need is searched for and paid for.
  const idle = [...new Set(needs.map(n => n.id))].filter(id => !used.has(id));
  if (idle.length) wrong.push(`không cảnh nào dùng tới: ${idle.join(', ')}. Thêm vào đúng chỗ, hoặc bỏ khỏi "needs"`);
  return wrong;
}

/** An id of an earlier episode brings its picture along, so it has to stand for the same thing. */
export const wrongKnown = (known: StorySource['known'] = [], needs: DraftNeed[]): string[] =>
  needs.flatMap(n => {
    const same = known.find(k => k.id === n.id), named = known.find(k => k.kind === n.kind && k.name.toLowerCase() === n.name.toLowerCase());
    if (same && same.kind !== n.kind) return [`${n.id}: tập trước mã này là ${same.kind} "${same.name}", hãy đặt mã khác`];
    if (!same && named) return [`${n.id}: tập trước đã có "${named.name}" với mã ${named.id}. Cùng một thứ thì dùng mã đó, khác thì đặt tên khác`];
    return [];
  });
