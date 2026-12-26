import { defineBlock } from '#core';
import { CastingLock, FaceTasks, type FaceSet } from '#contracts';

/** BLUEPRINT 19.20. Which faces of the cast still have to be looked at before anybody picks one of them. */
export default defineBlock({
  id: 'face.list',
  version: 1,
  kind: 'code',
  input: { casting: CastingLock },
  output: { tasks: FaceTasks },
  tools: ['faces.wanting'],

  async run({ casting }, { tool }) {
    const sets = new Map<string, FaceSet>();
    for (const { need, asset } of casting.choices) {
      // The first set is the one its wearer keeps through the film.
      const main = need.kind === 'role' ? asset?.faces[0] : undefined;
      if (main?.from && !sets.has(main.from.file)) sets.set(main.from.file, { id: main.from.file, set: main.set });
    }
    return { tasks: sets.size ? await tool<FaceTasks>('faces.wanting', { sets: [...sets.values()] }) : [] };
  },
});
