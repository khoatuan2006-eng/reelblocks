import { defineBlock, maybe } from '#core';
import { type Mark, ScenePack, SceneState } from '#contracts';

/** BLUEPRINT 19.23. Hands a director the spots already marked on the pictures of a scene, so that nobody marks a hand by eye twice. */
export default defineBlock({
  id: 'scene.hands',
  version: 1,
  kind: 'code',
  input: { pack: ScenePack, before: maybe(SceneState) },
  output: { state: SceneState },
  tools: ['hands.read'],

  async run({ pack, before }, { tool }) {
    const kept = await tool<Mark[]>('hands.read', { cast: pack.cast });
    // What the user marked stands over what a director marked in an earlier scene.
    const left = (before?.marks ?? []).filter(m => !kept.some(k => k.what === m.what && k.picture === m.picture && k.spot === m.spot));
    return { state: { marks: [...left, ...kept], places: before?.places ?? [] } };
  },
});
