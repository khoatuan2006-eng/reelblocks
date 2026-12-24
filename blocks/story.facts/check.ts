import type { StoryDraft } from './draft.ts';

/** Every objective problem of a draft at once, each named the way the user and the model will find it. */
export function problemsIn(sentences: string[], { needs, scenes }: StoryDraft): string[] {
  const kinds = new Map(needs.map(n => [n.id, n.kind])), wrong: string[] = [];
  const span = (from: number, to: number) => (from === to ? `câu ${from}` : `câu ${from}–${to}`);

  const twice = needs.map(n => n.id).filter((id, i, all) => all.indexOf(id) !== i);
  if (twice.length) wrong.push(`"needs" trùng mã: ${[...new Set(twice)].join(', ')}`);
  for (const { id, usedBy } of needs) if (usedBy !== null && kinds.get(usedBy) !== 'role') wrong.push(`${id}: usedBy "${usedBy}" không phải một role trong "needs"`);

  let next = 1, n = 0;
  const used = new Set<string>();
  for (const [i, { beats }] of scenes.entries()) {
    const scene = `S${String(i + 1).padStart(2, '0')}`;
    for (const { from, to, speaker, mustSee } of beats) {
      const beat = `${scene} b${++n} (${span(from, to)})`;
      if (from > to) wrong.push(`${beat}: câu đầu đứng sau câu cuối`);
      else if (to > sentences.length) wrong.push(`${beat}: truyện chỉ có ${sentences.length} câu`);
      else {
        if (from > next) wrong.push(`${beat}: bỏ sót ${span(next, from - 1)} ở ngay trước`);
        if (from < next) wrong.push(`${beat}: phải bắt đầu từ câu ${next}, vì các câu trước đã dùng rồi`);
        if (!/[\p{L}\p{N}]/u.test(sentences.slice(from - 1, to).join(''))) wrong.push(`${beat}: không có chữ nào để đọc, hãy gộp vào beat bên cạnh`);
        next = Math.max(next, to + 1);
      }
      if (speaker !== null && kinds.get(speaker) !== 'role') wrong.push(`${beat}: người nói "${speaker}" không phải một role trong "needs"`);
      else if (speaker !== null) used.add(speaker);
      for (const id of new Set(mustSee.flatMap(m => m.uses))) {
        if (kinds.has(id)) used.add(id);
        else wrong.push(`${beat}: dùng "${id}" mà "needs" không có`);
      }
    }
    // scene.pack cannot build a scene that happens nowhere.
    if (!beats.some(b => b.mustSee.some(m => m.uses.some(id => kinds.get(id) === 'place')))) wrong.push(`${scene}: chưa có nơi chốn nào trong "uses"`);
  }
  if (next <= sentences.length) wrong.push(`bỏ sót ${span(next, sentences.length)} ở cuối truyện`);

  // Each need is searched for and paid for.
  const idle = [...kinds.keys()].filter(id => !used.has(id));
  if (idle.length) wrong.push(`không beat nào dùng tới: ${idle.join(', ')}. Thêm vào "uses" đúng chỗ, hoặc bỏ khỏi "needs"`);
  return wrong;
}
