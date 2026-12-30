import { MOODS, type FaceWord, type Mood, type Taken } from '#contracts';

type Faces = readonly Pick<Taken['faces'][number], 'name' | 'word'>[];

/** Faces shown before anyone asks for more. One picture holds as many. */
const FEW = 40;
/** So few more that all of them are shown. */
const NEARLY = 48;

export const inWords = ({ moods, shows }: FaceWord): string => `${moods.join(' hoặc ')} (${shows})`;

/** Which faces to show first, counted from 0: some of every mood in turn, so that a rare one is not lost among a hundred smiles, and all that are worn. */
export function fewOf(faces: Faces, worn: ReadonlySet<string>): number[] {
  const all = faces.map((_, i) => i);
  if (faces.length <= NEARLY || faces.some(f => !f.word)) return all;
  const few = new Set(all.filter(i => worn.has(faces[i]!.name))), queues = MOODS.filter(mood => mood !== 'khác').map(mood => all.filter(i => faces[i]!.word!.moods[0] === mood));
  const add = (i: number | undefined) => i !== undefined && few.size < FEW && few.add(i);
  while (few.size < FEW && queues.some(q => q.length)) for (const queue of queues) add(queue.shift());
  // Clowns and masks come last.
  all.forEach(add);
  return [...few].sort((a, b) => a - b);
}

/** The faces that show a mood, counted from 0. */
export const ofMood = (faces: Faces, mood: Mood): number[] => faces.flatMap(({ word }, i) => (word?.moods.includes(mood) ? [i] : []));

/** How many faces there are of every mood. */
export const moodsOf = (faces: Faces): string => MOODS.map(mood => [mood, ofMood(faces, mood).length] as const).filter(([, n]) => n).map(([mood, n]) => `${mood} ${n}`).join(', ');
