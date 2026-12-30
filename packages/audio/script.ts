import { Failed, run } from '#core';
import { Unspeakable, type Speech } from './voice.ts';

/** Asks a voice service through its Python script: a job in, one line with the words and then the sound out. Ends with 2 when asking again cannot help. */
export async function answerOf(python: string, script: string, job: object): Promise<Speech> {
  try {
    const said = await run(python, ['-I', script], async to => void to.write(JSON.stringify(job))), end = said.indexOf('\n');
    return { sound: said.subarray(end + 1), words: JSON.parse(said.subarray(0, end).toString('utf8')) };
  } catch (error) {
    if (error instanceof Failed) throw error.code === 2 ? new Unspeakable(error.said) : Error(error.said);
    throw new Unspeakable(error instanceof Error ? error.message : String(error));
  }
}
