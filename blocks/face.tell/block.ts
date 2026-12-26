import { defineBlock } from '#core';
import { CastingLock, type FaceWord, type Taken } from '#contracts';

/** BLUEPRINT 19.21. Puts what is known of every face beside it, so that a director reads what a face shows and does not guess. */
export default defineBlock({
  id: 'face.tell',
  version: 1,
  kind: 'code',
  input: { casting: CastingLock },
  output: { casting: CastingLock },
  tools: ['faces.words'],

  async run({ casting }, { tool }) {
    const known = new Map<string, Promise<Record<string, FaceWord>>>();
    const wordsOf = (id: string, set: string) => known.get(`${id}/${set}`) ?? known.set(`${id}/${set}`, tool<Record<string, FaceWord>>('faces.words', { id, set })).get(`${id}/${set}`)!;
    const told = async (asset: Taken): Promise<Taken> => ({
      ...asset,
      faces: await Promise.all(asset.faces.map(async ({ word: _, ...face }) => {
        const word = face.from && (await wordsOf(face.from.file, face.set))[face.from.path];
        return word ? { ...face, word } : face;
      })),
    });
    return { casting: { ...casting, choices: await Promise.all(casting.choices.map(async c => ({ ...c, asset: c.asset && (await told(c.asset)) }))) } };
  },
});
