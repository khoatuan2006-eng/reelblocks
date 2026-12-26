import { defineBlock } from '#core';
import { CastingLock, Scene, SceneBrief, ScenePack, TimingLock, type MustSee } from '#contracts';

/** BLUEPRINT 19.9. Gathers what one scene needs, and parts what the reviewer may see from what the director gets. */
export default defineBlock({
  id: 'scene.pack',
  version: 4,
  kind: 'code',
  input: { scene: Scene, casting: CastingLock, timing: TimingLock },
  output: { pack: ScenePack, brief: SceneBrief },
  tools: ['pictures.tile'],

  async run({ scene, casting, timing }, { tool }) {
    const told = timing.beats.map(b => b.beat), beats = scene.beats.map(b => b.id);
    if (timing.scene !== scene.id || told.join() !== beats.join()) throw Error(`Lời đọc là của ${timing.scene} (${told.join(', ')}), còn cảnh ${scene.id} có ${beats.join(', ')}`);

    const used = new Set([...scene.present, ...scene.beats.flatMap(b => [...(b.speaker ? [b.speaker] : []), ...b.mustSee.flatMap(m => m.uses)])]);
    const strange = [...used].filter(id => !casting.choices.some(c => c.need.id === id));
    if (strange.length) throw Error(`${scene.id} cần thứ chưa qua casting: ${strange.join(', ')}`);
    const mine = casting.choices.filter(c => used.has(c.need.id));
    const cast = mine.flatMap(c => (c.asset ? [{ need: c.need, asset: c.asset }] : [])), absent = mine.filter(c => !c.asset).map(c => ({ need: c.need.id, name: c.need.name }));
    if (!cast.some(c => c.need.kind === 'place')) throw Error(`${scene.id} chưa có nơi chốn nào có hình, nên không dựng được`);

    const open: string[] = [];
    /** Changes a sight that lacks something the way the user said (BLUEPRINT 7.3). */
    const settle = (sight: MustSee): MustSee => {
      const uses = sight.uses.filter(id => cast.some(c => c.need.id === id)), instead = new Set<string>();
      const lost = sight.level === 'must' ? sight.uses.filter(id => !uses.includes(id)) : [];
      for (const need of lost) {
        const answer = casting.gaps.find(g => g.need === need)?.lost.find(l => l.scene === scene.id && l.mustSee === sight.id)?.answer;
        if (!answer) open.push(`${sight.id} thiếu ${need}`);
        else if ('instead' in answer) instead.add(answer.instead);
      }
      // Something named to be seen instead has to be seen, also when another thing the sight lacks was let go.
      if (instead.size) return { ...sight, uses, what: [...instead].join('; ') };
      // The user signed a face that cannot change (casting.join says so at the gate): nobody is sent round in circles for it.
      const stiff = sight.kind === 'expression' && uses.some(id => cast.some(c => c.need.id === id && c.need.kind === 'role' && !c.asset.faces.length));
      return { ...sight, uses, level: lost.length || stiff ? 'nice' : sight.level };
    };
    const settled: Scene = { ...scene, present: scene.present.filter(id => cast.some(c => c.need.id === id)), beats: scene.beats.map(b => ({ ...b, mustSee: b.mustSee.map(settle) })) };
    if (open.length) throw Error(`${scene.id} còn chỗ thiếu chưa được quyết: ${open.join(', ')}`);

    const picture = await tool<string>('pictures.tile', { tiles: cast.map(c => c.asset.card.seen[0]!) });
    return {
      pack: { scene: settled, timing, cast, absent },
      brief: { scene: settled, who: { picture, names: cast.map(({ need, asset }) => ({ need: need.id, name: need.name, looks: asset.card.looks })) } },
    };
  },
});
